/* The loaders and the game page play.html keep their mandatory script order and contracts.
 * The old LMexpress/LMexpress.html is a redirect to play.html since 2026-12-08 (public-url-contract.js).
 * No browser or external API calls: this tests the committed markup, not live captcha service. */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import assert = require('node:assert/strict');
import vm = require('node:vm');
import tsApi = require('typescript');
import sourceAst = require('./lib/source-ast');
import inlineFixture = require('./lib/inline-fixture');
import sourcePaths = require('./lib/source-paths');
import testHelpers = require('./lib/test-helpers');
import fakedom = require('./lib/fakedom');
import hostHelpers = require('./lib/host-helpers');

const { compileClassic } = require('../tools/build-typescript.js') as {
    compileClassic(ts: typeof tsApi, source: string, file: string): string;
};

/* developers/audit is outside the tests' rootDir: required at run time, typed here */
const inventory: { globMatcher(patterns: readonly string[]): (rel: string) => unknown } = require('../audit/inventory');

const root = path.resolve(__dirname, '../..');
/* _lmServerKey of stats/history-badges.js (loaded before the engine's UI and the modules): the server
 * token comparison server-search.js, auto-join.js and server-browser.js read at call time */
const { _lmServerKey } = hostHelpers.hostHelpers();

/* the scripts of the Spect unit in their page order, relative to engine/: 'spect/viewport-plan.js',
 * 'spect.js', ...; asserts that no other script sits between them */
function spectUnit(html: string): string[] {
    const srcs = [...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script\b[^>]*?\bsrc\s*=\s*(['"])(.*?)\1/gi)].map(m => m[2].split(/[?#]/)[0]);
    const hits = srcs.map((s, i) => (/\/LMexpress\/engine\/spect(?:\/[\w.-]+)?\.js$/.test(s) ? i : -1)).filter(i => i >= 0);
    assert(hits.length > 0 && hits.every((x, i) => i === 0 || x === hits[i - 1] + 1), 'the Spect unit (engine/spect.js, engine/spect/*.js) is one block of scripts');
    return hits.map(i => srcs[i].split('/LMexpress/engine/')[1]);
}

/* name: the page path in the repository (its generated regions are registered by it) */
function verify(html: string, name: string): void {
    const originalHtml = html;
    /* the registered combined reCAPTCHA callback, read before the comments (its region markers) go */
    const callback = inlineFixture.requiredInline(inlineFixture.readInlineFixtures(root, name, html), 'lm-startup-captcha-callback');
    html = html.replace(/<!--[\s\S]*?-->/g, '');
    const tags = [...html.matchAll(/<script\b([^>]*?)\bsrc\s*=\s*(['"])(.*?)\2[^>]*>/gi)].map(m => ({ attrs: m[0], src: m[3] }));
    function index(suffix: string): number {
        const hits = tags.map((t, i) => (t.src.split('?')[0].endsWith(suffix) ? i : -1)).filter(i => i >= 0);
        assert.equal(hits.length, 1, name + ': exactly one ' + suffix);
        return hits[0];
    }
    const order = ['/LMexpress/engine/skinregistry.js', '/LMexpress/engine/skinresolver.js', '/LMexpress/engine/ogario.v4.js', '/LMexpress/engine/captcha.js', '/LMexpress/LMexpress.js'].map(index);
    assert(order.every((x, i) => i === 0 || x > order[i - 1]), name + ': mandatory script order');
    for (const i of order) assert(!/\s(?:async|defer)(?:\s|=|>)/i.test(tags[i].attrs), name + ': ordered script became async');
    /* #80: the Spect unit (engine/spect.js and the engine/spect/*.js split out of it) is one ordered
     * block after captcha.js and before LMexpress.js, the same in every page */
    const unit = spectUnit(html);
    const at = tags.findIndex(t => t.src.split('?')[0].endsWith('/LMexpress/engine/' + unit[0]));
    assert(unit.indexOf('spect.js') >= 0 && at > order[3] && at + unit.length - 1 < order[4], name + ': Spect unit after captcha.js, before LMexpress.js');
    for (let i = 0; i < unit.length; i++) assert(!/\s(?:async|defer)(?:\s|=|>)/i.test(tags[at + i].attrs), name + ': Spect unit script became async');
    assert.deepEqual(unit, spectUnit(fs.readFileSync(path.join(root, 'play.html'), 'utf8')), name + ': the Spect unit of play.html');
    /* readiness: what makes a unit or a tile (factories.js: addBox, lmFullMapTilePlan with
     * addFullSpectator) and what reads them (fullmap-health.js) come after Spect and its static
     * state; the login helpers a unit calls (mb-login.js: MultiTokenReady) before the factories */
    const pos = (f: string): number => unit.indexOf(f);
    assert(pos('spect.js') < pos('spect/mb-login.js') && pos('spect/mb-login.js') < pos('spect/factories.js') && pos('spect/factories.js') < pos('spect/fullmap-health.js'),
        name + ': spect.js, then mb-login.js, factories.js, fullmap-health.js');
    /* the Spect methods merged into Spect.prototype (ARCH-A11, ARCH-A12) load right after spect.js */
    const merges = ['spect/unit-transform.js', 'spect/unit-own.js', 'spect/unit-socket.js', 'spect/unit-spawn.js', 'spect/unit-send.js'].map(pos);
    assert(merges.every((p, i) => p === pos('spect.js') + 1 + i), name + ': spect.js, then its unit-*.js prototype merges');
    /* 115 H01: one preload hint for PixiJS, the request the loader makes (render-pixi-init.ts _lmPixiUrl
     * through _lmLoader.load, whose script() sets no crossOrigin or integrity): another URL or mode downloads it twice */
    const pixiUrl = /_lmPixiUrl:\s*'([^']+)'/.exec(fs.readFileSync(path.join(root, 'LMexpress/engine/core/render/render-pixi-init.ts'), 'utf8'));
    const scriptFn = /\bscript: function \(src[\s\S]*?return s;/.exec(fs.readFileSync(path.join(root, 'LMexpress/engine/core/loader/feature-loaders.ts'), 'utf8'));
    assert(pixiUrl && scriptFn && !/crossOrigin|integrity|referrerPolicy/i.test(scriptFn[0]), 'render-pixi-init.ts _lmPixiUrl, feature-loaders.ts script() without crossOrigin or integrity');
    /* the other preloads are the modules LMexpress.js adds (#233, the lm-core-bundle region: verifyCoreBundle), also without crossorigin or integrity */
    const preloadLinks = [...html.matchAll(/<link\b[^>]*\bpreload\b[^>]*>/gi)].map(m => m[0]);
    const modulePreload = (l: string): boolean => /^<link rel="preload" as="script" href="https:\/\/www\.legendmod\.ml\/LMexpress\/modules\/[\w/-]+\.js">$/.test(l);
    assert.deepEqual(preloadLinks.filter(l => !modulePreload(l)), ['<link rel="preload" as="script" href="' + pixiUrl[1] + '">'],
        name + ': one PixiJS preload, equal to _lmPixiUrl, without crossorigin or integrity');
    const api = tags.filter(t => t.src.startsWith('https://www.google.com/recaptcha/api.js?'));
    assert.equal(api.length, 1, name + ': single captcha API request');
    assert(api[0].src.includes('onload=onloadRecaptcha'), name + ': combined callback');
    assert(callback.end < originalHtml.indexOf(api[0].attrs), name + ': callback defined before API');
    /* the served script, run with the two existing callbacks in one realm */
    const calls: string[] = [];
    const captchaContext = vm.createContext({
        onloadCallback: () => calls.push('v2'),
        onloadCallbackV3: () => calls.push('v3')
    });
    vm.runInContext(callback.code, captchaContext);
    vm.runInContext('onloadRecaptcha()', captchaContext);
    assert.deepEqual(calls, ['v2', 'v3'], name + ': both callbacks invoked once in order');
    console.log('ok ' + name + ': ordered skin resolver and single captcha loader');
}

/* A20: the registration sites of an engine file. Every engine/core and Spect script that play.html
 * loads is also a TypeScript source (typescript.sources.json), type-checked (tsconfig.check.json),
 * owned by the classic build-typescript.js generator (generated.json, by glob or path) and, for
 * engine/core, in the ogario.v4 readiness list (MODULES: the compatibility loader's batch and the
 * _lmCore_* flags it waits for). A split that skips one of them fails here, not on a later page load. */
interface Registrations {
    playHtml: string;
    sources: { sources: Array<{ source: string; output: string }> };
    tsconfig: { files?: string[] };
    generated: { generators: Array<{ id: string; outputs?: string[]; check?: string[] }> };
    engineTs: string;
}
function readRegistrations(): Registrations {
    function json<T>(rel: string): T { return JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8')); }
    return {
        playHtml: fs.readFileSync(path.join(root, 'play.html'), 'utf8'),
        sources: json('developers/typescript.sources.json'),
        tsconfig: json('developers/tsconfig.check.json'),
        generated: json('developers/tests/fixtures/generated.json'),
        engineTs: fs.readFileSync(path.join(root, 'LMexpress/engine/ogario.v4.ts'), 'utf8')
    };
}
/* the engine/core and Spect scripts of play.html, repository paths ('LMexpress/engine/core/...js') */
function engineScripts(html: string): string[] {
    /* a file of the core bundle (developers/tools/build-core-bundle.js) stands for the modules its data-lm-core names */
    return [...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script\b[^>]*?\bsrc\s*=\s*(['"])(.*?)\1[^>]*>/gi)]
        .flatMap(m => {
            const bundled = /\sdata-lm-core="([^"]*)"/.exec(m[0]);
            return bundled ? bundled[1].split(/\s+/).map(item => 'https://www.legendmod.ml/LMexpress/engine/core/' + item.slice(item.indexOf(':') + 1)) : [m[2]];
        })
        .map(m => m.split(/[?#]/)[0])
        .filter(s => /\/LMexpress\/engine\/(?:core\/.+|spect(?:\/[\w.-]+)?)\.js$/.test(s))
        .map(s => 'LMexpress/' + s.split('/LMexpress/')[1]);
}
/* one message per missing registration; empty when every site has every script */
function registrationGaps(r: Registrations): string[] {
    const scripts = engineScripts(r.playHtml);
    const gaps: string[] = [];
    if (!scripts.some(s => s.startsWith('LMexpress/engine/core/')) || !scripts.includes('LMexpress/engine/spect.js'))
        gaps.push('play.html: no engine/core or Spect scripts found');
    const sources = new Map(r.sources.sources.map(e => [e.output, e.source]));
    const checked = new Set((r.tsconfig.files || []).map(f => path.posix.normalize('developers/' + f)));
    const classic = r.generated.generators.filter(g => (g.check || [])[0] === 'developers/tools/build-typescript.js');
    const owned = inventory.globMatcher(classic.flatMap(g => g.outputs || []));
    const region = /\/\* lm-core-modules:begin \*\/([\s\S]*?)\/\* lm-core-modules:end \*\//.exec(r.engineTs);
    const modules = new Set([...(region ? region[1] : '').matchAll(/\['_lmCore_[a-z0-9_]+', '([a-z0-9_-]+\/[a-z0-9_-]+\.js)'\]/g)].map(m => m[1]));
    if (!modules.size) gaps.push('LMexpress/engine/ogario.v4.ts: no lm-core-modules MODULES rows');
    for (const js of scripts) {
        const ts = js.replace(/\.js$/, '.ts');
        if (sources.get(js) !== ts) gaps.push(js + ': not in developers/typescript.sources.json as ' + ts);
        if (!checked.has(ts)) gaps.push(ts + ': not in developers/tsconfig.check.json files');
        if (!owned(js)) gaps.push(js + ': no build-typescript.js output in developers/tests/fixtures/generated.json');
        if (js.startsWith('LMexpress/engine/core/') && !modules.has(js.slice('LMexpress/engine/core/'.length)))
            gaps.push(js + ': not in the ogario.v4 readiness list (lm-core-modules MODULES)');
    }
    return gaps;
}
function verifyRegistrations(): void {
    const head = readRegistrations();
    const scripts = engineScripts(head.playHtml);
    for (const s of ['LMexpress/engine/core/settings/render-backend-pref.js', 'LMexpress/engine/core/render/render-pixi-skin-upload.js', 'LMexpress/engine/spect/factories.js'])
        assert(scripts.includes(s), 'play.html loads ' + s);
    assert.deepEqual(registrationGaps(head), [], 'registration sites of the play.html engine scripts');
    /* in-memory fixtures: one site loses one script, and only that gap is reported */
    const clone = (): Registrations => structuredClone(head);
    const pref = 'LMexpress/engine/core/settings/render-backend-pref';
    const cases: Array<[string, (r: Registrations) => void, RegExp]> = [
        ['typescript.sources.json', r => { r.sources.sources = r.sources.sources.filter(e => e.output !== pref + '.js'); }, /render-backend-pref\.js: not in developers\/typescript\.sources\.json/],
        ['typescript.sources.json (Spect)', r => { r.sources.sources = r.sources.sources.filter(e => e.output !== 'LMexpress/engine/spect/factories.js'); }, /spect\/factories\.js: not in developers\/typescript\.sources\.json/],
        ['tsconfig.check.json', r => { r.tsconfig.files = (r.tsconfig.files || []).filter(f => f !== '../' + pref + '.ts'); }, /render-backend-pref\.ts: not in developers\/tsconfig\.check\.json/],
        ['generated.json', r => { for (const g of r.generated.generators) if (g.outputs) g.outputs = g.outputs.filter(o => o !== pref + '.js'); }, /render-backend-pref\.js: no build-typescript\.js output/],
        ['readiness list', r => { r.engineTs = r.engineTs.replace(/\n\s*\['_lmCore_render_pixi_skin_upload', 'render\/render-pixi-skin-upload\.js'\],/, ''); }, /render-pixi-skin-upload\.js: not in the ogario\.v4 readiness list/]
    ];
    for (const [label, drop, expected] of cases) {
        const r = clone();
        drop(r);
        const gaps = registrationGaps(r);
        assert.equal(gaps.length, 1, 'A20 fixture ' + label + ': one gap, got ' + JSON.stringify(gaps));
        assert.match(gaps[0] || '', expected, 'A20 fixture ' + label);
    }
    console.log('ok registrations: ' + scripts.length + ' play.html engine/core and Spect scripts in sources, tsconfig, generated.json and the readiness list; ' + cases.length + ' missing-site fixtures fail');
}

interface AddedScript {
    src: string;
    async?: boolean;
    onload?: (() => void) | null;
    onerror?: (() => void) | null;
    remove(): void;
}
interface LoaderFeatureApi {
    load(id: string, url?: string): Promise<unknown>;
    retry(id: string): Promise<unknown>;
    isLoaded(id: string): boolean;
}
interface LoaderWinCtx extends vm.Context {
    OgVer: string;
    location: { href: string };
    URL: typeof URL;
    Promise: typeof Promise;
    setTimeout?: (fn: () => void, ms: number) => number;
    clearTimeout?: (id: number) => void;
    window: LoaderWinCtx;
    me?: { dir: string; ver: string };
    _lmLoader?: LoaderFeatureApi;
    document: {
        currentScript: AddedScript;
        scripts: AddedScript[];
        createElement(): AddedScript;
        head: { appendChild(s: AddedScript): number };
    };
}

/* The script-loader bootstrap is one block, copied unchanged into every public loader (each can be
 * the first Legend Mod file a page loads); the feature loader loads each feature file once. */
function verifyLoaders(): Promise<void> {
    const files = ['LMexpress.js', 'lm_extended_ui.js', 'engine/ogario.v4.js', 'engine/core/loader/feature-loaders.js'];
    const read = (f: string): string => fs.readFileSync(path.join(root, 'LMexpress', f), 'utf8').replace(/\r\n/g, '\n');
    const block = (f: string): string => {
        const m = /\n {4}\/\* lm-loader bootstrap \(begin\)[\s\S]*?lm-loader bootstrap \(end\) \*\/\n/.exec(read(f));
        assert(m, f + ': has the loader bootstrap');
        return m[0];
    };
    const first = block(files[0]);
    for (const f of files) assert.equal(block(f), first, f + ': bootstrap identical to LMexpress.js');
    const added: AddedScript[] = [];
    const el = (src: string): AddedScript => ({
        src,
        remove() { added.splice(added.indexOf(this), 1); }
    });
    const win = { OgVer: '9.1', location: { href: 'https://example.test/play.html' }, URL, Promise } as unknown as LoaderWinCtx;
    let nextTimer = 0;
    const timers = new Map<number, () => void>();
    win.setTimeout = (fn: () => void, ms: number) => {
        assert.equal(ms, 20000, 'feature loader timeout is 20 s');
        timers.set(++nextTimer, fn);
        return nextTimer;
    };
    win.clearTimeout = (id: number) => { timers.delete(id); };
    const expire = (): void => {
        const first = timers.entries().next();
        assert(!first.done, 'expected a pending timeout timer');
        const [id, fn] = first.value;
        timers.delete(id);
        fn();
    };
    win.window = win;
    win.document = {
        currentScript: el('https://mirror.test/LMexpress/lm_extended_ui.js'),
        scripts: [],
        createElement: () => el(''),
        head: { appendChild: (s) => added.push(s) }
    };
    vm.runInNewContext('(function(){' + first + 'window.me = L.self(/\\/lm_extended_ui\\.js(?:[?#]|$)/i, "https://www.legendmod.ml/LMexpress/lm_extended_ui.js"); window.skip = 1; L.add(me.dir + "modules/", [["a.js", "skip"], "b.js"], me.ver);})()', win);
    assert.equal(win.me!.dir, 'https://mirror.test/LMexpress/');
    assert.equal(win.me!.ver, '', 'no ?v= version query (owner rule 2026-12-16), also with window.OgVer set');
    assert.deepEqual(added.map(s => s.src + ':' + s.async), ['https://mirror.test/LMexpress/modules/b.js:false'], 'flagged module skipped, ordered, plain URL');
    const api = /\n {4}if \(!L\.load\)[\s\S]*?\n {4,8}\}\)\(\);\n/.exec(read('engine/core/loader/feature-loaders.js'));
    assert(api, 'feature loader API found');
    added.length = 0;
    vm.runInNewContext('var L = window._lmLoader;' + api[0], win);
    const L = win._lmLoader!;
    const p1 = L.load('x', 'x.js');
    assert.equal(L.load('x', 'x.js'), p1, 'concurrent load shares one promise');
    assert.equal(added.length, 1, 'one script for two loads');
    const oldLoad = added[0].onload!;
    const oldError = added[0].onerror!;
    oldError();
    oldLoad();
    assert.equal(added[0].onload, null, 'settled feature detaches handlers');
    assert.equal(L.isLoaded('x'), false, 'late load cannot reverse failure');
    return p1.then(() => assert.fail('should fail'), () => {
        assert.equal(L.isLoaded('x'), false);
        const p3 = L.retry('x');
        assert.notEqual(p3, p1);
        assert.equal(added.length, 1, 'retry replaces the failed script');
        const currentLoad = added[0].onload!;
        const currentError = added[0].onerror!;
        oldLoad();
        oldError();
        assert.equal(L.isLoaded('x'), false, 'obsolete callbacks cannot settle retry');
        currentLoad();
        currentError();
        assert.equal(added[0].onerror, null, 'successful feature detaches handlers');
        return p3.then(() => {
            assert.equal(L.isLoaded('x'), true);
            assert.equal(L.load('x'), p3, 'loaded: same promise');
            assert.equal(added.length, 1);
            return L.load('x', 'other.js').then(() => assert.fail('conflicting URL must reject'), () => {
                assert.equal(L.load('x'), p3, 'conflicting request leaves loaded record intact');
                const before = added.length;
                return L.load('no-url').then(() => assert.fail('missing URL must reject'), () => {
                    assert.equal(added.length, before, 'missing URL never inserts script');
                    assert.equal(L.isLoaded('no-url'), false);
                    assert.equal(timers.size, 0, 'missing URL leaves no timer');
                    const recovered = L.load('no-url', 'valid.js');
                    assert.equal(added.length, before + 1);
                    added[added.length - 1].onload!();
                    return recovered;
                }).then(async () => {
                    assert.equal(timers.size, 0, 'completed load clears timer');
                    /* #136 LM-R01: stalled load -> timeout -> no duplicate script -> late success recovers */
                    const b0 = added.length;
                    const stalled = L.load('stalled', 'stalled.js');
                    assert.equal(L.load('stalled', 'stalled.js'), stalled);
                    assert.equal(added.length, b0 + 1);
                    const sEl = added[added.length - 1];
                    expire();
                    await assert.rejects(stalled, { name: 'LmFeatureLoadTimeout' });
                    assert.equal(L.isLoaded('stalled'), false);
                    assert.equal(timers.size, 0);
                    await assert.rejects(L.retry('stalled'), { name: 'LmFeatureLoadTimeout' });
                    assert.equal(added.length, b0 + 1, 'timed-out retry does not inject another script');
                    sEl.onload!();
                    assert.equal(L.isLoaded('stalled'), true, 'late onload moves timedout to loaded');
                    await L.load('stalled');
                    assert.equal(added.length, b0 + 1);

                    /* #136 LM-R01: timed-out -> late error -> explicit retry (one replacement), obsolete callbacks ignored */
                    const b1 = added.length;
                    const stalledErr = L.load('stalledErr', 'stalled-err.js');
                    const errEl = added[added.length - 1];
                    const lateLoad = errEl.onload!;
                    expire();
                    await assert.rejects(stalledErr, { name: 'LmFeatureLoadTimeout' });
                    errEl.onerror!();
                    lateLoad();
                    assert.equal(L.isLoaded('stalledErr'), false);
                    const retryAfterErr = L.retry('stalledErr');
                    assert.equal(added.length, b1 + 1, 'confirmed failure after timeout allows one replacement retry');
                    const replEl = added[added.length - 1];
                    lateLoad();
                    assert.equal(L.isLoaded('stalledErr'), false, 'obsolete callback cannot settle replacement');
                    replEl.onload!();
                    await retryAfterErr;
                    assert.equal(L.isLoaded('stalledErr'), true);
                    assert.equal(timers.size, 0);

                    /* #136 LM-R01: synchronous script completion leaves zero pending timers */
                    const origAppend = win.document.head.appendChild;
                    win.document.head.appendChild = (s) => { origAppend(s); s.onload!(); return added.length; };
                    try {
                        await L.load('syncOk', 'sync.js');
                    } finally {
                        win.document.head.appendChild = origAppend;
                    }
                    assert.equal(L.isLoaded('syncOk'), true);
                    assert.equal(timers.size, 0, 'synchronous completion arms no timer');

                    /* #136 LM-R01: team-panels.ts openhelper suppresses mirror on LmFeatureLoadTimeout, falls back on genuine error */
                    const tpSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/ui/team-panels.js'), 'utf8');
                    const tpBlock = /var openhelper = \(function \(\) \{\s*var loading = false;[\s\S]*?\}\)\(\);/.exec(tpSrc);
                    assert(tpBlock, 'team-panels.js openhelper block found');
                    for (const kind of ['timeout', 'error'] as const) {
                        const calls: string[] = [];
                        const toasts: string[] = [];
                        const tpCtx: Record<string, unknown> = {
                            window: null,
                            $: () => ({ length: 0 }),
                            lmMenuPanelsHide() { },
                            lmT: (k: string) => k,
                            toastr: { error: (m: string) => toasts.push(m) },
                            _lmLoader: {
                                load(id: string) {
                                    calls.push(id);
                                    if (id === 'legendHelper') {
                                        const e = new Error('load failed');
                                        if (kind === 'timeout') e.name = 'LmFeatureLoadTimeout';
                                        return Promise.reject(e);
                                    }
                                    return Promise.reject(new Error('mirror failed'));
                                }
                            }
                        };
                        tpCtx['window'] = tpCtx;
                        vm.runInNewContext(tpBlock[0], tpCtx);
                        (tpCtx['openhelper'] as () => void)();
                        await new Promise<void>((r) => setTimeout(r, 0));
                        assert.deepEqual(calls, kind === 'timeout' ? ['legendHelper'] : ['legendHelper', 'legendHelperMirror'],
                            'openhelper mirror behavior on ' + kind);
                        assert.deepEqual(toasts, ['game2.helperFailed'], 'openhelper clearing loading and notifying once on ' + kind);
                    }
                    console.log('ok loaders: one bootstrap in ' + files.length + ' files, dedupe, retry, terminal-state, 20 s timeout settlement and missing URL');
                });
            });
        });
    });
}

/* The .ts bootstrap and lm-required-failure copies are generated regions of feature-loaders.ts
 * (developers/loader/build.js --core): a hand edit of one copy, even a comment, fails here. */
function verifyLoaderSources(): void {
    const loader: { buildCoreSources(read?: (rel: string) => string): Record<string, string>; CORE_SOURCE_TARGETS: string[]; CORE_FAILURE_SOURCES: string[] } = require('../loader/build.js');
    const stale = Object.keys(loader.buildCoreSources());
    assert.deepEqual(stale, [], 'hand-edited loader region copies (edit engine/core/loader/feature-loaders.ts, run node developers/loader/build.js --core): ' + stale.join(', '));
    const disk = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
    const edited = (file: string, from: string, to: string) => (rel: string): string => {
        const text = disk(rel);
        if (rel !== file) return text;
        assert(text.includes(from), file + ': fixture anchor ' + from);
        return text.replace(from, to);
    };
    const cases: [string, string, string][] = [
        ['LMexpress/lm_extended_ui.ts', '/* one <script>;', '/* one  <script>;'],
        ['LMexpress/engine/ogario.v4.master.ts', "boot.initState = 'failed';", 'boot.initState = "failed";']
    ];
    for (const [file, from, to] of cases)
        assert.deepEqual(Object.keys(loader.buildCoreSources(edited(file, from, to))), [file], 'hand edit of ' + file + ' is detected');
    console.log('ok loader sources: ' + loader.CORE_SOURCE_TARGETS.length + ' bootstrap and ' + loader.CORE_FAILURE_SOURCES.length + ' failure .ts copies equal feature-loaders.ts; hand edits fail');
}

/* play.html loads LMmobile.js on phones by its plain URL (no ?v= version query: owner rule 2026-12-16).
 * Was mobileprefs.js. */
function verifyPhoneLoader(): Promise<void> {
    const page = fs.readFileSync(path.join(root, 'play.html'), 'utf8');
    const loader = inlineFixture.requiredInline(inlineFixture.readInlineFixtures(root, 'play.html', page), 'lm-startup-mobile-loader');
    const core = /src="([^"]*\/LMexpress\/engine\/ogario\.v4\.js)"/.exec(page);
    assert(core, 'play.html: the ogario.v4.js tag found');
    const added: Array<{ src?: string; onerror?: () => void }> = [];
    const doc = {
        querySelector: (sel: string) => (sel === 'script[src*="/LMexpress/engine/ogario.v4.js"]' ? { src: core[1] } : null),
        createElement: () => ({}),
        body: { appendChild: (el: { src?: string; onerror?: () => void }) => added.push(el) }
    };
    const mm = (q: string) => ({ matches: q === '(pointer: coarse)' });
    const toasts: string[] = [];
    const w0 = { matchMedia: mm, toastr: { error: (m: string) => toasts.push(m) } };
    vm.runInNewContext(loader.code, { document: doc, window: w0, matchMedia: mm, toastr: w0.toastr, lmT: (k: string) => k });
    const v = '';
    assert(added.length === 1 && added[0].src === 'https://www.legendmod.ml/LMmobile/LMmobile.js', 'play.html: a phone loads LMmobile.js by its plain URL');
    /* no feature loader (an older page world): the tag says so when it fails */
    added[0].onerror!();
    assert(toasts.join() === 'misc.mobile.loadFailed', 'play.html: LMmobile.js failing (no feature loader): the player is told');
    console.log('ok play.html: a phone loads LMmobile.js by its plain URL (no ?v=)');
    /* through the one feature loader: a failed download is tried once more, then the player is told */
    return (async () => {
        for (const fails of [0, 1, 2]) {
            const calls: Array<string[]> = [];
            const told: string[] = [];
            let n = 0;
            const L = {
                load: (id: string, url: string) => { calls.push(['load', id, url]); return ++n <= fails ? Promise.reject(new Error('x')) : Promise.resolve(); },
                retry: (id: string) => { calls.push(['retry', id]); return ++n <= fails ? Promise.reject(new Error('x')) : Promise.resolve(); }
            };
            const win = { matchMedia: mm, _lmLoader: L, toastr: { error: (m: string) => told.push(m) } };
            vm.runInNewContext(loader.code, { document: doc, window: win, matchMedia: mm, toastr: win.toastr, lmT: (k: string) => k });
            await new Promise<void>((r) => setTimeout(r, 0));
            const want = fails === 0 ? 'load' : 'load,retry';
            assert(calls.map((c) => c[0]).join() === want && calls[0][1] === 'mobile' && calls[0][2] === 'https://www.legendmod.ml/LMmobile/LMmobile.js' + v &&
                told.join() === (fails === 2 ? 'misc.mobile.loadFailed' : '') && added.length === 1,
                'play.html: LMmobile.js through _lmLoader, ' + fails + ' failure(s): ' + JSON.stringify([calls, told]));
        }
        console.log('ok play.html: LMmobile.js through the feature loader, one more try, then the player is told');
        /* Automatic hybrid detection: every device with a touchscreen (navigator.maxTouchPoints > 0) loads
         * LMmobile automatically with _lmTouchHybrid (phone-only UI stays off), regardless of any legacy
         * stored settings; a desktop without a touchscreen (maxTouchPoints === 0) never loads LMmobile. */
        const laptop = (q: string) => ({ matches: q === '(any-pointer: fine)' || q === '(pointer: fine)' });
        for (const c of [
            { touch: 10, stored: '{"touchControls":"on"}', want: true },
            { touch: 10, stored: '{"touchControls":"auto"}', want: true },
            { touch: 10, stored: null, want: true },
            { touch: 10, stored: '{broken', want: true },
            { touch: 0, stored: '{"touchControls":"on"}', want: false },
            { touch: 0, stored: null, want: false }
        ]) {
            const calls: string[] = [];
            const win: Record<string, unknown> = {
                matchMedia: laptop, toastr: { error() { } },
                _lmLoader: { load: (id: string) => { calls.push(id); return Promise.resolve(); }, retry: () => Promise.resolve() }
            };
            vm.runInNewContext(loader.code, {
                document: doc, window: win, matchMedia: laptop, toastr: win['toastr'], lmT: (k: string) => k,
                navigator: { maxTouchPoints: c.touch }, localStorage: { getItem: (k: string) => (k === 'ogarioSettings' ? c.stored : null) }
            });
            assert(calls.join() === (c.want ? 'mobile' : '') && !!win['_lmTouchHybrid'] === c.want,
                'play.html: touch laptop ' + JSON.stringify(c) + ': ' + JSON.stringify([calls, win['_lmTouchHybrid']]));
        }
        console.log('ok play.html: touchscreen laptops automatically load LMmobile in hybrid mode regardless of stored settings, never without a touchscreen');
        verifyPhoneDevices(loader.code, doc);
        verifyTouchLaptopHud();
    })();
}

/* #202 S Pen phones: a phone is a coarse pointer and nothing that hovers ((pointer: coarse) and not (any-hover: hover)).
 * Chromium on Android counts a phone's stylus as a fine pointer, so the older "no fine pointer" query gave Galaxy
 * Ultra / Note phones the hybrid (laptop) layout. The real play.html mobile loader and the same query in every copy
 * (LMmobile.js _lmmTouchOnly and phoneOnlyUi, runtime-globals.js isMobile, map-settings.js, app-hud.js). */
function verifyPhoneDevices(code: string, doc: object): void {
    type Dev = { pointer: 'coarse' | 'fine'; fine: boolean; hover: boolean; touch: number };
    const devices: Array<{ name: string; d: Dev; phone: boolean }> = [
        { name: 'phone', d: { pointer: 'coarse', fine: false, hover: false, touch: 5 }, phone: true },
        { name: 'S Pen phone (coarse, any-pointer fine, no any-hover)', d: { pointer: 'coarse', fine: true, hover: false, touch: 10 }, phone: true },
        { name: 'Windows pen tablet (coarse, fine, hovering pen)', d: { pointer: 'coarse', fine: true, hover: true, touch: 10 }, phone: false },
        { name: 'phone with a mouse attached', d: { pointer: 'coarse', fine: true, hover: true, touch: 5 }, phone: false },
        { name: 'Samsung DeX desktop (mouse)', d: { pointer: 'fine', fine: true, hover: true, touch: 5 }, phone: false }
    ];
    const media = (d: Dev) => (q: string) => ({
        matches: q === '(pointer: coarse)' ? d.pointer === 'coarse' : q === '(pointer: fine)' ? d.pointer === 'fine'
            : q === '(any-pointer: fine)' ? d.fine : q === '(any-hover: hover)' ? d.hover : q === '(hover: hover)' ? d.hover && d.pointer === 'fine' : false
    });
    const bad: string[] = [];
    for (const c of devices) {
        const calls: string[] = [];
        const mm = media(c.d);
        const win: Record<string, unknown> = { matchMedia: mm, toastr: { error() { } }, _lmLoader: { load: (id: string) => { calls.push(id); return Promise.resolve(); }, retry: () => Promise.resolve() } };
        vm.runInNewContext(code, { document: doc, window: win, matchMedia: mm, toastr: win['toastr'], lmT: (k: string) => k, navigator: { maxTouchPoints: c.d.touch } });
        /* every device here has a touchscreen: LMmobile loads; a phone without _lmTouchHybrid (phone mode) */
        if (calls.join() !== 'mobile' || !win['_lmTouchHybrid'] === !c.phone) bad.push(c.name + ': ' + JSON.stringify([calls, win['_lmTouchHybrid']]));
    }
    assert(bad.length === 0, 'play.html phone detection: ' + bad.join('; '));
    /* the copies of the query: the same text, the old fine-pointer query nowhere */
    const Q = "matchMedia('(pointer: coarse)').matches && !matchMedia('(any-hover: hover)').matches";
    const copies: Array<[string, number]> = [['LMmobile/LMmobile.js', 1], ['LMexpress/modules/boot/inline/mobile-loader.js', 1], ['LMexpress/engine/core/boot/runtime-globals.js', 1],
        ['LMexpress/engine/core/app/app-hud.js', 2]];
    const off: string[] = [];
    for (const [f, n] of copies) {
        const s = fs.readFileSync(path.join(root, f), 'utf8');
        if (s.split(Q).length - 1 !== n || /\(any-pointer: fine\)/.test(s)) off.push(f);
    }
    const ms = fs.readFileSync(path.join(root, 'LMexpress/engine/core/settings/map-settings.js'), 'utf8');
    if (!/window\.matchMedia\('\(pointer: coarse\)'\)\.matches && !window\.matchMedia\('\(any-hover: hover\)'\)\.matches/.test(ms) || /\(any-pointer: fine\)/.test(ms)) off.push('map-settings.js');
    const lm = fs.readFileSync(path.join(root, 'LMmobile/LMmobile.js'), 'utf8');
    if (!/function phoneOnlyUi\(\) \{[\s\S]{0,300}matchMedia\('\(any-hover: hover\)'\)\.matches/.test(lm) || !/hoverMq = [^\n]*matchMedia\('\(any-hover: hover\)'\)/.test(lm)) off.push('LMmobile.js phoneOnlyUi / its change listener');
    assert(off.length === 0, 'phone detection copies differ from ' + Q + ': ' + off.join(', '));
    console.log('ok #202 phone detection: a phone and an S Pen phone (fine pointer, no hover) are phones; a Windows pen tablet, a phone with a mouse and DeX desktop are hybrid; every copy uses the same query');
}

/* A touch laptop (LMmobile with _lmTouchHybrid) keeps its desktop HUD (#137 gap 18; never hide player UI):
 * the stylesheet it gets (css) styles only LMmobile's own elements (#lm-...), nothing hides, moves or
 * rescales the stats line, minimap, leaderboard, chat or popups; the phone HUD (phoneCss: the stats line
 * replaced by #lm-stats, the minimap at 0.5, the leaderboard at 0.75) stays on touch-only devices, and the
 * scripts that resize or replace HUD parts run on phones only. */
function verifyTouchLaptopHud(): void {
    const code = fs.readFileSync(path.join(root, 'LMmobile/LMmobile.js'), 'utf8').replace(/\r\n/g, '\n');
    const expr = (from: string, to: string): string => {
        const a = code.indexOf(from), b = code.indexOf(to, a);
        assert(a >= 0 && b > a, 'LMmobile.js: ' + from + ' ... ' + to + ' found');
        return String(vm.runInNewContext('(' + code.slice(a + from.length, b).trim().replace(/;$/, '') + ')'));
    };
    const phone = expr('var phoneCss =', 'var css = document.createElement');
    const base = expr('css.textContent =', "/* a touch laptop: the controls' styles");
    const ids = base.match(/#(?![0-9a-fA-F]{3,8}\b)[\w-]+/g) || [];
    const foreign = ids.filter((id) => id.indexOf('#lm-') !== 0);
    assert(ids.length > 10 && foreign.length === 0, 'LMmobile.js: the touch laptop stylesheet styles only LMmobile\'s own elements: ' + foreign.join(', '));
    assert(!/\.toast|#stats-hud|#minimap-hud|#leaderboard|#top5|#time-hud|#chat-box|#message|#target-|#helloContainer/.test(base),
        'LMmobile.js: the touch laptop stylesheet hides or moves no desktop HUD element');
    assert(/#stats-hud\{[^}]*display:none!important/.test(phone) && /#minimap-hud\{[^}]*scale\(calc\(0\.5 \* var\(--lm-ui-scale,1\)\)\)/.test(phone) && /#leaderboard-hud\{[^}]*scale\(calc\(0\.75 \* var\(--lm-ui-scale,1\)\)\)/.test(phone) && /#lm-stats\{/.test(phone),
        /* #219: their phone sizes times the interface scale (--lm-ui-scale, 1 at the default) */
        'LMmobile.js: phones keep their HUD layout (phoneCss)');
    assert(/if \(_lmmTouchOnly\) \{\s*css\.textContent \+= phoneCss;[\s\S]{0,200}?css\.setAttribute\('data-lm-phone', ''\);/.test(code), 'LMmobile.js: phoneCss (marked data-lm-phone) only on touch-only devices');
    /* app-hud's displayStats skips the folded stats line only under the phone stylesheet: a touch laptop's
     * #lm-mobile-css (controls only) left its shown desktop stats line frozen */
    const hud = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-hud.js'), 'utf8');
    assert(hud.indexOf("document.querySelector('#lm-mobile-css[data-lm-phone]')") >= 0 && hud.indexOf("document.getElementById('lm-mobile-css')") < 0,
        'app-hud.js: the stats line is skipped only under the phone stylesheet, not on a touch laptop');
    /* compactStats is called only on phones; tabletAware runs again on resize and returns at once on a touch laptop (#146 LM-C07) */
    assert(/if \(_lmmTouchOnly\)\s*\(function compactStats\(/.test(code), 'LMmobile.js: compactStats runs on phones only');
    for (const fn of ['tabletAware', 'fitLeaderboard', 'hudTaps'])
        assert(new RegExp('function ' + fn + '\\(\\) \\{\\s*(/\\*[^*]*\\*/\\s*)?if \\(!_lmmTouchOnly\\)\\s*return;').test(code), 'LMmobile.js: ' + fn + ' does nothing on a touch laptop');
    /* PointerEvent source discrimination prevents a 700 ms suppression of genuine mouse input right after touch */
    const emStart = code.indexOf('var _lmLastTouchAt = 0;'), emEnd = code.indexOf('window.lmIsEmulatedMouse =');
    const emEnd2 = code.indexOf('};', emEnd) + 2;
    assert(emStart > 0 && emEnd > emStart && emEnd2 > emEnd, 'LMmobile.js: lmIsEmulatedMouse block found');
    const listeners: Record<string, Array<(e: unknown) => void>> = {};
    let fakeNow = 1000;
    const emCtx: Record<string, unknown> = {
        window: null as unknown,
        PointerEvent: function PointerEvent() { },
        Date: { now: () => fakeNow },
        addEventListener: (t: string, fn: (e: unknown) => void) => { (listeners[t] || (listeners[t] = [])).push(fn); }
    };
    emCtx['window'] = emCtx;
    vm.runInNewContext(code.slice(emStart, emEnd2), emCtx);
    const fn = emCtx['lmIsEmulatedMouse'] as (e: unknown) => boolean;
    (listeners['touchstart'] || []).forEach(f => f({ isTrusted: true }));
    assert(fn({ isTrusted: true }) === true, 'LMmobile.js: synthetic mouse right after touch is blocked when no sourceCapabilities');
    fakeNow += 5;
    (listeners['pointermove'] || []).forEach(f => f({ isTrusted: true, pointerType: 'mouse' }));
    assert(fn({ isTrusted: true }) === false, 'LMmobile.js: real mouse pointermove clears touch suppression immediately (< 700 ms)');
    (listeners['pointerdown'] || []).forEach(f => f({ isTrusted: true, pointerType: 'touch' }));
    assert(fn({ isTrusted: true }) === true, 'LMmobile.js: subsequent touch pointerdown restores synthetic-mouse suppression');
    fakeNow += 800;
    assert(fn({ isTrusted: true }) === false, 'LMmobile.js: expired touch suppression allows mouse');
    assert(fn({ isTrusted: true, sourceCapabilities: { firesTouchEvents: true } }) === true, 'LMmobile.js: sourceCapabilities true wins');
    assert(fn({ isTrusted: true, sourceCapabilities: { firesTouchEvents: false } }) === false, 'LMmobile.js: sourceCapabilities false wins');
    console.log('ok LMmobile.js: a touch laptop keeps its desktop HUD (controls\' own styles only; ' + ids.length + ' #lm- selectors), phones keep theirs, and pointer/touch mouse switching has zero delay');
}

/* play.html's optional delt.io P2P helper never joins the in-order list (async = false) that the modules
 * LMexpress.js adds share: they waited for delt.io, and an unreachable delt.io stalled the start. Its two
 * files keep their order: the second is added when the first has loaded. */
function verifyP2pHelper(): void {
    const page = fs.readFileSync(path.join(root, 'play.html'), 'utf8');
    const helper = inlineFixture.requiredInline(inlineFixture.readInlineFixtures(root, 'play.html', page), 'lm-startup-p2p-helper');
    const added: Array<{ src?: string; async?: boolean; onload?: () => void }> = [];
    const doc = { createElement: () => ({}), head: { appendChild: (el: { src?: string }) => added.push(el) } };
    vm.runInNewContext(helper.code, { document: doc });
    assert.equal(added.length, 1, 'play.html: the P2P helper starts with one file');
    assert(/\/runtimechunk~P2PWebSocket\.js$/.test(added[0].src || ''), 'play.html: the P2P helper starts with its runtime chunk');
    added[0].onload!();
    assert.equal(added.length, 2, 'play.html: the second P2P helper file is added when the first has loaded');
    assert(/\/P2PWebSocket\.js$/.test(added[1].src || ''), 'play.html: P2PWebSocket.js comes second');
    assert(added.every((s) => s.async === true), 'play.html: the P2P helper scripts are async, never in the page\'s in-order list');
    console.log('ok play.html: the delt.io P2P helper loads async, in its own order, outside the in-order module list');
}

/* The extension's worker asks the server for play.html every time (no-cache), as the userscript does: from
 * the HTTP cache (max-age 600) a release published since was not seen for up to 10 minutes. */
function verifyExtensionFreshPage(): void {
    const code = fs.readFileSync(path.join(root, 'LMexpress/extension/background.js'), 'utf8');
    const on = { addListener() { } };
    type OnMessage = (req: unknown, sender: unknown, send: (r: unknown) => void) => unknown;
    const hook: { onMessage?: OnMessage } = {};
    const asked: Array<[string, { cache?: string }]> = [];
    const chrome = {
        runtime: { id: 'lmx', onInstalled: on, onStartup: on, getURL: (p: string) => 'chrome-extension://lmx/' + p,
            onMessage: { addListener(fn: OnMessage) { hook.onMessage = fn; } } },
        storage: { onChanged: on }
    };
    const fetchStub = (url: string, init: { cache?: string }) => { asked.push([url, init]); return new Promise(() => { }); };
    vm.runInNewContext(code, { chrome, fetch: fetchStub, URL, AbortController, setTimeout: () => 0, clearTimeout: () => { }, console, Promise });
    const onMessage = hook.onMessage;
    assert(onMessage, 'extension/background.js: a message listener');
    const sender = { id: 'lmx', url: 'https://agar.io/' };
    onMessage({ type: 'fetch', url: 'https://www.legendmod.ml/play.html?2' }, sender, () => { });
    onMessage({ type: 'fetch', url: 'https://www.legendmod.ml/LMexpress/engine/captcha.html' }, sender, () => { });
    assert.deepEqual(asked.map((a) => a[1].cache), ['no-cache', 'default'], 'extension/background.js: play.html is revalidated with the server, other pages use the cache');
    console.log('ok extension: the worker asks the server for play.html every time (no-cache)');
}

/* Features loaded on first use (feature-loaders.js lazy): none of them is downloaded at boot; the
 * calls made while the file loads run once, in order, after it; a failed download drops them, says
 * so, and the next call loads it again. */
function verifyLazy(): Promise<void> {
    const src = fs.readFileSync(path.join(root, 'LMexpress/engine/core/loader/feature-loaders.js'), 'utf8').replace(/\r\n/g, '\n');
    for (const id of ['replayStudio', 'replayStudioUI', 'practiceSim', 'practice', 'themeWorkshop']) {
        assert(src.indexOf("\n    L.load('" + id + "'") < 0, id + ': not loaded at boot');
        assert(src.indexOf("L.load('" + id + "'") > 0, id + ': still loaded by the feature loader');
    }
    const fn = /\n {4}function lazy\([\s\S]*?\n {4}\}\n/.exec(src);
    assert(fn, 'lazy() found');
    const errors: string[] = [];
    const actionErrors: string[] = [];
    const ran: string[] = [];
    const loads: Array<{ res(): void; rej(): void }> = [];
    const ctx: { toastr: { error(m: string): void }; lmT(k: string): string; console: { error(m: string): void; warn(): void }; window?: unknown } = {
        toastr: { error: (m: string) => errors.push(m) },
        lmT: (k: string) => k,
        console: { error: (m: string) => actionErrors.push(m), warn() { } }
    };
    ctx.window = ctx;
    type LazyFn = (loader: () => Promise<void>, isReady: () => boolean, run: (a?: string, b?: string) => void, failKey: string) => (a?: string, b?: string) => void;
    const lazy = vm.runInNewContext(fn[0] + 'lazy', ctx) as LazyFn;
    let ready = false;
    const stub = lazy(() => new Promise<void>((res, rej) => loads.push({ res, rej })), () => ready, (a, b) => ran.push(a + ':' + b), 'x.failed');
    const tick = (): Promise<void> => new Promise<void>((r) => setTimeout(r));
    stub('open');
    stub('view', 'dash');
    assert.equal(loads.length, 1, 'one download for the calls made while it loads');
    loads[0].rej();
    return tick().then(() => {
        assert.deepEqual(errors, ['x.failed'], 'a failed download says so');
        assert.equal(ran.length, 0, 'and drops the calls');
        stub('open');
        assert.equal(loads.length, 2, 'the next call loads it again');
        stub('view', 'dash');
        ready = true;
        loads[1].res();
        return tick();
    }).then(() => {
        assert.deepEqual(ran, ['open:undefined', 'view:dash'], 'queued calls run once, in order, after the load');
        stub('close');
        assert.equal(loads.length, 2, 'loaded: no new download');
        assert.equal(ran[2], 'close:undefined', 'loaded: runs at once');
        ready = false;
        stub('missing-api');
        loads[2].res();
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
        const throws = lazy(() => { attempts++; throw new Error('fixture'); }, () => false, () => { }, 'x.sync');
        throws('open');
        throws('open');
        assert.equal(attempts, 2, 'synchronous loader failure clears queue');
        assert.deepEqual(errors.slice(-2), ['x.sync', 'x.sync']);
        /* #253 RC-09: a queued action that throws after a good load is that action's error, not a failed
         * download: the later queued actions still run in order, prepare() settled true, no load-failed notice */
        const actRan: string[] = [];
        const rejects = lazy(() => Promise.resolve(), () => attempts > 2, (a) => { actRan.push(String(a)); if (a === 'first') throw new Error('fixture action'); }, 'x.action') as unknown as
            ReturnType<LazyFn> & { prepare(): Promise<boolean> };
        rejects('first');
        rejects('second');
        rejects('third');
        attempts++;
        const errsBefore = errors.length;
        const prep = rejects.prepare();
        return tick().then(() => prep).then((ok) => {
            assert.deepEqual(actRan, ['first', 'second', 'third'], '#253 RC-09: a throwing queued action does not drop the later ones');
            assert.equal(ok, true, '#253 RC-09: the load is still reported ready');
            assert.equal(errors.length, errsBefore, '#253 RC-09: a throwing action is no failed download (no load notice)');
            assert(actionErrors.some((m) => m.indexOf('x.action') >= 0 && m.indexOf('first') >= 0), '#253 RC-09: the action error is reported as that action\'s');
        });
    }).then(() => {
        /* DCE-25-A6-07: a reentrant action joins the existing queue, and
         * reentrant prepare settles with that drain rather than starting a load. */
        const order: string[] = [];
        let available = false, finish: (() => void) | undefined, loads = 0;
        let prep: Promise<boolean> | undefined;
        const reentrant = lazy(() => { loads++; return new Promise<void>(r => { finish = r; }); },
            () => available, (a) => {
                order.push(String(a));
                if (a === 'first') { reentrant('third'); prep = reentrant.prepare(); }
            }, 'x.reentrant') as ReturnType<LazyFn> & { prepare(): Promise<boolean> };
        reentrant('first'); reentrant('second');
        available = true;
        finish!();
        return tick().then(async () => {
            assert.deepEqual(order, ['first', 'second', 'third'], 'DCE-25-A6-07: reentrant queued action preserves FIFO');
            assert.equal(loads, 1, 'reentrant prepare shares the load');
            assert.equal(await prep, true, 'reentrant prepare settles true');
        });
    }).then(() => {
        /* #80 AY7.3: a failing notice (toastr.error throws) neither throws into the caller nor runs twice through .catch */
        let toastCalls = 0;
        const tctx: { toastr: { error(m: string): void }; lmT(k: string): string; console: { warn(): void }; window?: unknown } = {
            toastr: { error: () => { toastCalls++; throw new Error('fixture toast'); } }, lmT: (k: string) => k, console: { warn() { } }
        };
        tctx.window = tctx;
        const lazyT = vm.runInNewContext(fn![0] + 'lazy', tctx) as LazyFn;
        let syncThrew = false;
        try { lazyT(() => { throw new Error('fixture'); }, () => false, () => { }, 'x.t1')('open'); } catch (_e) { syncThrew = true; }
        lazyT(() => Promise.resolve(), () => false, () => { }, 'x.t2')('open');
        return tick().then(() => {
            assert(!syncThrew, 'a failing notice does not throw into the caller');
            assert.equal(toastCalls, 2, 'a failing notice is tried once per failure');
        });
    }).then(() => {
        /* #136 LM-R01: lazy queue bound (128) and timeout settlement release */
        const boundRan: string[] = [];
        let boundRes: (() => void) | null = null;
        let boundRej: ((e: Error) => void) | null = null;
        let boundReady = false;
        let attempts = 0;
        const boundStub = lazy(
            () => {
                attempts++;
                return new Promise<void>((res, rej) => { boundRes = res; boundRej = rej; });
            },
            () => boundReady,
            (a) => boundRan.push(String(a)),
            'x.bound'
        );
        for (let i = 0; i < 150; i++) boundStub('act-' + i);
        assert.equal(attempts, 1);
        const err = new Error('timeout');
        err.name = 'LmFeatureLoadTimeout';
        boundRej!(err);
        return tick().then(() => {
            assert.equal(boundRan.length, 0, 'timeout drops pending queued actions');
            assert.equal(errors[errors.length - 1], 'x.bound', 'timeout reports failure notice');
            for (let i = 0; i < 150; i++) boundStub('b-' + i);
            assert.equal(attempts, 2, 'subsequent call attempts fresh load after timeout release');
            boundReady = true;
            boundRes!();
            return tick();
        }).then(() => {
            assert.equal(boundRan.length, 128, 'lazy queue caps pending actions at 128');
            assert.equal(boundRan[0], 'b-0');
            assert.equal(boundRan[127], 'b-127');
        });
    }).then(() => {
        /* #218 218-R2: prepare() loads without an action, one promise per load, false on a failed
         * load (then the next prepare loads again), true once the API is there; calls made meanwhile still run */
        type Prepared = ReturnType<LazyFn> & { prepare(): Promise<boolean> };
        let n = 0;
        let pRes: (() => void) | null = null;
        let pRej: (() => void) | null = null;
        let pReady = false;
        const ranP: string[] = [];
        const feat = lazy(() => { n++; return new Promise<void>((res, rej) => { pRes = res; pRej = rej; }); }, () => pReady, (a) => ranP.push(String(a)), 'x.prep') as unknown as Prepared;
        const p1 = feat.prepare();
        assert.strictEqual(feat.prepare(), p1, 'prepare: one promise while it loads');
        assert.equal(n, 1, 'prepare: one download');
        pRej!();
        const syncFail = (lazy(() => { throw new Error('fixture'); }, () => false, () => { }, 'x.prepSync') as unknown as Prepared).prepare();
        return Promise.all([p1, syncFail]).then(([ok, okSync]) => {
            assert.equal(ok, false, 'prepare: a failed load settles false');
            assert.equal(okSync, false, 'prepare: a synchronous loader failure settles false');
            assert.equal(ranP.length, 0, 'prepare runs no action');
            const p3 = feat.prepare();
            assert.equal(n, 2, 'prepare: after a failure the next prepare loads again');
            feat('open');
            assert.equal(n, 2, 'a call while prepare loads shares its download');
            pReady = true;
            pRes!();
            return p3;
        }).then((ok) => {
            assert.equal(ok, true, 'prepare: true once the API is there');
            assert.deepEqual(ranP, ['open'], 'a call made while prepare loaded runs once');
            return feat.prepare();
        }).then((ok) => {
            assert.equal(ok, true, 'prepare: loaded, no new download');
            assert.equal(n, 2);
        });
    }).then(() => {
        /* #233 DLM-03: a press on a window whose file still downloads shows "Loading..." after 400 ms and takes it
         * away when the load ends (success or failure); none when the load is quick, none for prepare(), one timer */
        const timers: Array<{ fn: () => void; ms: number; live: boolean }> = [];
        const notes: string[] = [];
        let cleared = 0;
        const sctx: Record<string, unknown> = {
            toastr: { error() { }, info(m: string) { notes.push(m); return { note: m }; }, clear(n: unknown) { if (n) cleared++; } },
            lmT: (k: string) => k,
            setTimeout(fn: () => void, ms: number) { const t = { fn, ms, live: true }; timers.push(t); return t; },
            clearTimeout(t: { live: boolean }) { t.live = false; }
        };
        sctx['window'] = sctx;
        const lazyS = vm.runInNewContext(fn![0] + 'lazy', sctx) as LazyFn;
        const fire = () => timers.filter((t) => t.live).forEach((t) => { t.live = false; t.fn(); });
        let sReady = false, sRes: (() => void) | null = null, sRej: (() => void) | null = null;
        const sRan: string[] = [];
        const slow = lazyS(() => new Promise<void>((res, rej) => { sRes = res; sRej = rej; }), () => sReady, (a) => sRan.push(String(a)), 'x.slow');
        slow('open');
        slow('open');
        const oneTimer = timers.length === 1 && timers[0]!.ms === 400;
        fire();
        const shown = notes.length === 1 && notes[0] === 'misc.modInfo.loading';
        sReady = true;
        sRes!();
        return tick().then(() => {
            assert.ok(oneTimer && shown && cleared === 1 && sRan.length === 2, 'slow load: one 400 ms timer, one "Loading..." notice, taken away when the window opens');
            sReady = false;
            const quick = lazyS(() => Promise.resolve(), () => sReady, (a) => sRan.push(String(a)), 'x.quick');
            quick('open');
            sReady = true;
            return tick();
        }).then(() => {
            fire();
            assert.equal(notes.length, 1, 'quick load: its timer is cleared, no notice');
            const failing = lazyS(() => new Promise<void>((_res, rej) => { sRej = rej; }), () => false, () => { }, 'x.fail');
            failing('open');
            fire();
            sRej!();
            return tick();
        }).then(() => {
            assert.ok(notes.length === 2 && cleared === 2, 'failed load: the notice is taken away (the failure says so)');
            const before = timers.length;
            (lazyS(() => new Promise<void>(() => { }), () => false, () => { }, 'x.prep2') as unknown as { prepare(): Promise<boolean> }).prepare();
            assert.equal(timers.length, before, 'prepare(): no notice timer (its caller shows its own state)');
        });
    }).then(() => {
        /* #233 DLM-R01: a press made while prepare() loads (its queue still empty) shows the notice too: the
         * timer starts when the queue gets its first action; one notice per load, none for prepare() alone,
         * no second download, each action runs once, the notice is force-cleared when the load ends */
        type Prepared = ((a?: string) => void) & { prepare(): Promise<boolean> };
        const timers: Array<{ fn: () => void; ms: number; live: boolean }> = [];
        const notes: string[] = [];
        const clears: unknown[] = [];
        const errs: string[] = [];
        const rctx: Record<string, unknown> = {
            toastr: { error(m: string) { errs.push(m); }, info(m: string) { notes.push(m); return { note: m }; }, clear(n: unknown, o: unknown) { if (n) clears.push(o); } },
            lmT: (k: string) => k,
            setTimeout(f: () => void, ms: number) { const t = { fn: f, ms, live: true }; timers.push(t); return t; },
            clearTimeout(t: { live: boolean }) { t.live = false; }
        };
        rctx['window'] = rctx;
        const lazyR = vm.runInNewContext(fn![0] + 'lazy', rctx) as LazyFn;
        const live = () => timers.filter((t) => t.live).length;
        const noteCount = () => notes.length;
        const fire = () => timers.filter((t) => t.live).forEach((t) => { t.live = false; t.fn(); });
        let loadsR = 0, rReady = false, rRes: (() => void) | null = null;
        const rRan: string[] = [];
        const feat = lazyR(() => { loadsR++; return new Promise<void>((res) => { rRes = res; }); }, () => rReady, (a) => rRan.push(String(a)), 'x.r01') as unknown as Prepared;
        /* delayed success: prepare, then two presses (one timer), the notice, a press after it (no second timer or notice) */
        const p1 = feat.prepare();
        const prepOnly = live() === 0;
        feat('open');
        feat('view');
        const oneTimer = live() === 1 && timers[0]!.ms === 400;
        fire();
        feat('late');
        const noSecond = live() === 0 && notes.length === 1;
        rReady = true;
        rRes!();
        return p1.then((ok) => {
            assert.ok(prepOnly, 'prepare() alone: no notice timer');
            assert.ok(oneTimer, 'prepare() then a press: one 400 ms timer');
            assert.ok(noSecond, 'presses after the notice: no second timer or notice');
            assert.ok(ok && loadsR === 1, 'one download for prepare() and the presses');
            assert.deepEqual(rRan, ['open', 'view', 'late'], 'every queued press runs once, in order');
            assert.equal(clears.length, 1, 'the notice is cleared when the load ends');
            assert.equal((clears[0] as { force?: boolean } | undefined)?.force, true, 'cleared at once (force)');
            fire();
            assert.equal(notes.length, 1, 'no stale notice after the load');
            /* quick success: prepare, press, the load ends before the timer: no notice */
            rReady = false;
            const quick = lazyR(() => Promise.resolve(), () => rReady, (a) => rRan.push('q:' + a), 'x.r01q') as unknown as Prepared;
            const pq = quick.prepare();
            quick('open');
            rReady = true;
            return pq;
        }).then((ok) => {
            fire();
            assert.ok(ok && notes.length === 1 && rRan[rRan.length - 1] === 'q:open', 'quick load after prepare(): the press runs, no notice');
            /* delayed failure, then a retry */
            let fLoads = 0, fReady = false, fRes: (() => void) | null = null, fRej: (() => void) | null = null;
            const fRan: string[] = [];
            const fail = lazyR(() => { fLoads++; return new Promise<void>((res, rej) => { fRes = res; fRej = rej; }); }, () => fReady, (a) => fRan.push(String(a)), 'x.r01f') as unknown as Prepared;
            const pf = fail.prepare();
            fail('open');
            fire();
            const shownF = noteCount() === 2;
            fRej!();
            return pf.then((okF) => {
                assert.ok(shownF && okF === false, 'delayed failure: the notice was shown, prepare() settles false');
                assert.ok(clears.length === 2 && fRan.length === 0 && errs[errs.length - 1] === 'x.r01f', 'delayed failure: the notice is cleared, the press dropped, the failure said');
                fire();
                assert.equal(notes.length, 2, 'no stale notice after a failure');
                const pr = fail.prepare();
                fail('open');
                assert.ok(fLoads === 2 && live() === 1, 'retry: one new download, one new timer');
                fire();
                fReady = true;
                fRes!();
                return pr;
            }).then((okR) => {
                assert.ok(okR && notes.length === 3 && clears.length === 3, 'retry: one notice, cleared when it loads');
                assert.deepEqual(fRan, ['open'], 'retry: the press runs once');
            });
        });
    }).then(() => {
        console.log('ok lazy features: ordered queue, bound (128), timeout settlement, missing API, synchronous loader failure, action failure, failing notice, retry, prepare() and the loading notice (also for a press while prepare() loads)');
    });
}

/* #218 218-R2: Mod Info's Practice action on a cold load (legendhelper.js _lmMiPractice) only loads
 * it (lmPractice.prepare): Practice opens when the load ends only if the same open of Mod Info is
 * still shown; after a close or a close and reopen nothing opens; a second press while it loads
 * starts nothing; a failed load says so and the next press loads it again at once. */
async function verifyModInfoPractice(): Promise<void> {
    const src = fs.readFileSync(path.join(root, 'LMexpress/utils/legendhelper.js'), 'utf8').replace(/\r\n/g, '\n');
    /* the launch owner (218-R4) through the Practice action: the real _lmMiLaunchStop / Start / End, _lmMiDirectorOpen,
     * _lmMiDirector, _lmMiPracticeReady and _lmMiPractice */
    const fn = /\nfunction _lmMiLaunchStop\(\) \{[\s\S]*?\nfunction _lmMiPractice\(\) \{[\s\S]*?\n\}\n/.exec(src);
    assert(fn && fn[0].indexOf('\nfunction _lmMiDirector() {') > 0, 'the Mod Info launch functions found');
    const vars = /\nvar _lmMiSession = 0;/.test(src) && /\nvar _lmMiLaunch = 0;/.test(src) && /\nvar _lmMiLaunchAct = '';/.test(src) && !/_lmMiPracticeWait/.test(src);
    assert(vars, 'Mod Info session and launch state found');
    assert(!/_lmMiPracticeT|setTimeout\(wait/.test(src), 'no readiness polling timer left');
    /* Templates and the Quick guide are removed (owner, 2026-12-13): one page, no other view, no frame */
    assert(!/templatesIframe|_lmTemplateKeepPersonal|lm-mi-tpl|lm-mi-view|lm-mi-back|helper\.html|data-act="(templates|guide)"|\['(templates|guide)',/.test(src), 'no Templates or Quick guide left in Mod Info');
    assert.deepEqual((src.match(/\['[a-z]+', 'fa-/g) || []).map((s) => s.slice(2, -7)), ['director', 'practice', 'changelog', 'community'], 'the Mod Info actions');
    /* 218-R3: Esc asks the window stack, the focus to give back is taken before the menu is hidden */
    assert(/miUi\.windowControl\(\{\s*root: function \(\) \{ return document\.getElementById\('legendhelper'\); \}/.test(src), 'Mod Info Esc: the window controller asks LMWinStack.escFor (#266 FX-UI-19)');
    const openSrc = /\nfunction openLegendHelper\(\) \{[\s\S]*?\n\}\n/.exec(src);
    /* the shared modal Tab trap (modal-chrome.js LM.ui.trapFocus) is set on each open and released on close */
    const closeSrc = /\nfunction closeLegendHelper\(event\) \{[\s\S]*?\n\}\n/.exec(src);
    assert(openSrc && /_lmMiUntrap = lmUi\.trapFocus\(content, /.test(openSrc[0]) && closeSrc && /if \(_lmMiUntrap\) \{\s*_lmMiUntrap\(\);\s*_lmMiUntrap = null;\s*\}/.test(closeSrc[0]), 'Mod Info keeps Tab inside it (LM.ui.trapFocus) and releases it on close');
    assert(openSrc && openSrc[0].indexOf('_lmMiLastFocus =') >= 0 && openSrc[0].indexOf('_lmMiLastFocus =') < openSrc[0].indexOf('lmMenuPanelsHide()'), 'the focus is taken before the menu is hidden');
    /* 218-R4: an open, a reopen and a close retire a pending launch */
    const retire = /_lmMiSession\+\+;\s*_lmMiLaunch\+\+;\s*_lmMiLaunchAct = '';/;
    assert(openSrc && retire.test(openSrc[0]) && closeSrc && retire.test(closeSrc[0]), 'an open and a close retire the pending launch');
    type Ctx = { window: Record<string, unknown>; states: string[]; closes: number; opens: string[]; prepares: Array<(ok: boolean) => void>; retries: Array<(ok: boolean) => void>;
        _lmMiSession: number; press(): void; director(): void; reopen(): void };
    const ctx = { states: [] as string[], closes: 0, opens: [] as string[], prepares: [] as Array<(ok: boolean) => void>, retries: [] as Array<(ok: boolean) => void> } as unknown as Ctx;
    const lmPractice = Object.assign((a: string) => { ctx.opens.push(a); }, { prepare: () => new Promise<boolean>((res) => { ctx.prepares.push(res); }) });
    const directorApi = { open() { ctx.opens.push('director'); } };
    ctx.window = { lmPractice: lmPractice,
        _lmLoader: { retry: () => new Promise<void>((res, rej) => { ctx.retries.push((ok) => { if (ok) { ctx.window['LMDirector'] = directorApi; res(); } else rej(new Error('failed')); }); }) } };
    vm.runInNewContext('var _lmMiSession = 1; var _lmMiLaunch = 0; var _lmMiLaunchAct = "";' +
        'function _lmMiActState(id, k) { states.push(id + ":" + k); }' +
        'function closeLegendHelper() { closes++; _lmMiSession++; _lmMiLaunch++; _lmMiLaunchAct = ""; }' + fn![0] +
        /* openLegendHelper's launch step (checked above) */
        'reopen = function () { _lmMiSession++; _lmMiLaunch++; _lmMiLaunchAct = ""; };' +
        'press = _lmMiPractice; director = _lmMiDirector;', ctx);
    const tick = (): Promise<void> => new Promise<void>((r) => setTimeout(r));
    const unload = () => { delete ctx.window['LMPractice']; delete ctx.window['LMDirector']; };
    ctx.press();
    ctx.press();
    assert.equal(ctx.prepares.length, 1, 'a second press while it loads starts nothing');
    assert.deepEqual(ctx.states, ['practice:misc.modInfo.loading']);
    assert.equal(ctx.opens.length, 0, 'a cold press does not queue an open');
    ctx.reopen(); ctx.closes = 0; ctx._lmMiSession++; /* closed */
    ctx.window['LMPractice'] = { run() { } };
    ctx.prepares[0]!(true);
    await tick();
    assert.equal(ctx.opens.length, 0, 'closed before the load ended: Practice does not open later');
    assert.equal(ctx.closes, 0);
    unload();
    ctx.reopen(); /* opened again */
    ctx.press();
    assert.equal(ctx.prepares.length, 2, 'after a reopen a press loads again');
    ctx.prepares[1]!(false);
    await tick();
    assert.equal(ctx.states[ctx.states.length - 1], 'practice:misc.modInfo.unavailable', 'a failed load says so');
    ctx.press();
    assert.equal(ctx.prepares.length, 3, 'the next press after a failure loads it again at once');
    ctx.window['LMPractice'] = { run() { } };
    ctx.prepares[2]!(true);
    await tick();
    assert.equal(ctx.closes, 1, 'loaded in the same open: Mod Info closes');
    assert.deepEqual(ctx.opens, ['open'], 'and Practice opens once');
    ctx.reopen();
    ctx.press();
    assert.equal(ctx.prepares.length, 3, 'loaded: no load');
    assert.deepEqual(ctx.opens, ['open', 'open'], 'loaded: opens at once');
    /* 218-R4 (review 7657345252): only the latest launch of the shown first page opens a window */
    const reset = () => { unload(); ctx.reopen(); ctx.opens.length = 0; ctx.closes = 0; ctx.states.length = 0; ctx.prepares.length = 0; ctx.retries.length = 0; };
    /* 1. a second Director press while it loads starts no second load */
    reset();
    ctx.director(); ctx.director();
    assert.equal(ctx.retries.length, 1, 'a second Director press while it loads starts nothing');
    ctx.retries[0]!(true); await tick();
    assert.deepEqual([ctx.closes, ctx.opens], [1, ['director']], 'the Director opens once');
    /* 2. Practice, then Director; Practice's load ends first: only the Director (the latest) opens */
    reset();
    ctx.press(); ctx.director();
    assert.deepEqual(ctx.states, ['practice:misc.modInfo.loading', 'practice:', 'director:misc.modInfo.loading'], 'the Director press clears the Practice state');
    ctx.window['LMPractice'] = { run() { } }; ctx.prepares[0]!(true); await tick();
    assert.deepEqual([ctx.closes, ctx.opens], [0, []], 'the retired Practice load opens nothing');
    ctx.retries[0]!(true); await tick();
    assert.deepEqual([ctx.closes, ctx.opens], [1, ['director']], 'the Director, pressed last, opens');
    /* 3. Director, then Practice; the Director's load ends first: only Practice opens */
    reset();
    ctx.director(); ctx.press();
    ctx.retries[0]!(true); await tick();
    assert.deepEqual([ctx.closes, ctx.opens], [0, []], 'the retired Director load opens nothing');
    ctx.window['LMPractice'] = { run() { } }; ctx.prepares[0]!(true); await tick();
    assert.deepEqual([ctx.closes, ctx.opens], [1, ['open']], 'Practice, pressed last, opens');
    /* 4. a failed Director load, then a retry that loads */
    reset();
    ctx.director(); ctx.retries[0]!(false); await tick();
    assert.equal(ctx.states[ctx.states.length - 1], 'director:misc.modInfo.unavailable', 'a failed Director load says so');
    ctx.director();
    assert.equal(ctx.retries.length, 2, 'the next Director press loads again at once');
    ctx.retries[1]!(true); await tick();
    assert.deepEqual([ctx.closes, ctx.opens], [1, ['director']], 'the retry opens the Director');
    /* 5. closed and reopened while the Director loads: nothing opens */
    reset();
    ctx.director(); ctx.reopen(); ctx.retries[0]!(true); await tick();
    assert.deepEqual([ctx.closes, ctx.opens], [0, []], 'a reopen retires the pending Director');
    console.log('ok Mod Info Practice / Director (#218): load only on a cold press, no open after a close or reopen, one load per press, prompt retry; only the latest launch of the shown window opens (the other action, a close or a reopen retires it, both completion orders)');
}


/* #267 the lifecycle scope of a feature (utils/_namespace.js lmUtil.scope, the real code): one dispose undoes every step,
 * the last added first, a step that throws does not stop the next ones, a timer that ran is forgotten, nothing new
 * starts after dispose, and the next scope(id) after it is a new one */
function verifyFeatureScope(): void {
    const timers = new Map<number, () => void>();
    let nextId = 1;
    type Undo = () => void;
    type Scope = { readonly disposed: boolean; readonly size: number; add(u: Undo): Undo; timeout(f: Undo, ms: number): Undo; interval(f: Undo, ms: number): Undo;
        listen(t: unknown, type: string, f: Undo): Undo; event(e: unknown, name: string, f: Undo): Undo; dispose(): void;
        request(): { signal: AbortSignal | null; abort(): void; done(): void } };
    const win: { lmUtil?: { scope(id: string): Scope } } = {};
    testHelpers.loadNamespace(vm.createContext({
        window: win, console: { warn() { } }, AbortController,
        setTimeout: (fn: () => void) => { timers.set(nextId, fn); return nextId++; }, clearTimeout: (id: number) => { timers.delete(id); },
        setInterval: (fn: () => void) => { timers.set(nextId, fn); return nextId++; }, clearInterval: (id: number) => { timers.delete(id); }
    }));
    const order: string[] = [];
    const subs = new Set<string>();
    const ev = { on(n: string) { subs.add(n); return ev; }, off(n: string) { subs.delete(n); order.push('off:' + n); return ev; } };
    const page: Record<string, number> = {};
    const target = { addEventListener(t: string) { page[t] = (page[t] || 0) + 1; }, removeEventListener(t: string) { page[t]!--; order.push('rm:' + t); } };
    const s = win.lmUtil!.scope('demo');
    const same = win.lmUtil!.scope('demo') === s;
    s.event(ev, 'spawn', () => { });
    s.add(() => { order.push('throws'); throw new Error('x'); });
    s.listen(target, 'resize', () => { });
    let ran = 0;
    s.timeout(() => { ran++; }, 10);
    s.interval(() => { }, 10);
    const undoEarly = s.add(() => { order.push('early'); });
    undoEarly(); undoEarly();
    const t1 = timers.get(1)!;
    timers.delete(1);
    t1();
    const forgotten = s.size === 4 && ran === 1;
    s.dispose();
    s.dispose();
    const after = s.add(() => { order.push('late'); });
    after();
    s.listen(target, 'blur', () => { });
    const fresh = win.lmUtil!.scope('demo');
    assert(same && forgotten && order.join() === 'early,rm:resize,throws,off:spawn,late' && subs.size === 0 && page['resize'] === 0 && !page['blur'] &&
        timers.size === 0 && s.disposed && fresh !== s && !fresh.disposed,
        '#267 feature scope: one live scope per id; dispose undoes the steps last first, past a throwing one; a run timer is forgotten; nothing starts after dispose: ' +
        JSON.stringify({ same, forgotten, order, subs: subs.size, page, timers: timers.size }));
    /* a request held by a scope: dispose aborts the ones still in flight, done() lets one go, abort() ends one alone; after dispose one is aborted at once */
    const rs = win.lmUtil!.scope('demo.req'), r1 = rs.request(), r2 = rs.request(), r3 = rs.request();
    r2.done(); r3.abort();
    const held = (): number => rs.size;
    const r3Alone = r3.signal!.aborted && !r1.signal!.aborted && held() === 1;
    rs.dispose();
    const rLate = rs.request();
    assert(r3Alone && r1.signal!.aborted && !r2.signal!.aborted && held() === 0 && rLate.signal!.aborted,
        '#267 feature scope requests: dispose aborts the requests in flight, done() lets one go, abort() ends one alone: ' +
        JSON.stringify({ r3Alone, r1: r1.signal!.aborted, r2: r2.signal!.aborted, size: rs.size, late: rLate.signal!.aborted }));
    console.log('PASS #267 feature scope: one dispose undoes timers, page / LMEvents listeners, requests and other steps (last first, each alone), nothing after it');
}

/* Update notice: version.js, formerly a separate test process. */
function verifyUpdateNotice(): void {
    const src = fs.readFileSync(path.join(root, 'LMexpress/modules/boot/version.js'), 'utf8').replace(/\r\n/g, '\n');
    const check = (name: string, ok: unknown, info?: unknown): void => assert(ok, name + (info === undefined ? '' : ': ' + info));
    const a = src.indexOf('var LMX_LATEST = '), b = src.indexOf('LM.boot.LMX_LATEST');
    assert(a >= 0 && b > a, 'update notice owner found');

    /* one page load: owner is the single-owner record, ls agar.io's localStorage */
    function notice(version: string, loaderName: string | undefined, owner: string | null, ls?: Record<string, string>): { kind: string; html: string } {
        const shown: string[] = [];
        const ss: Record<string, string> = {};
        const store: Record<string, string> = Object.assign({}, ls || {});
        const ctx: vm.Context & { __kind?: string } = {
            performance: { timeOrigin: 1700000000123.5 },
            sessionStorage: {
                getItem: (k: string) => (k === 'lm-loader-owner' ? owner || null : k in ss ? ss[k] : null),
                setItem: (k: string, v: string) => { ss[k] = String(v); }
            },
            localStorage: { getItem: (k: string) => (k in store ? store[k] : null) },
            document: { documentElement: { getAttribute: () => null } },
            _lmOnLegendWebsite: () => false,
            _lmEscHtml: (s: unknown) => String(s),
            _lmxT: (k: string) => k,
            _lmxE: (k: string) => k,
            toastr: { info: (html: string) => { shown.push(html); return { css() { } }; } }
        };
        vm.createContext(ctx);
        vm.runInContext(src.slice(a, b) + '\nvar __kind = _lmxUpdateNotice(' + JSON.stringify(version) + ', ' + JSON.stringify(loaderName) + ');', ctx);
        return { kind: ctx.__kind || '', html: shown.join('') };
    }

    const us = notice('1.8.7', undefined, null);
    check('an old userscript (1.8.7) is told about 1.9', us.kind === 'userscript' && /LMexpress\.user\.js/.test(us.html), JSON.stringify(us));
    check('userscript 1.9 gets no notice', notice('1.9', 'userscript', 'userscript:1700000000123.5').kind === '');
    check('newer userscript gets no downgrade notice', notice('1.9.1', 'userscript', 'userscript:1700000000123.5').kind === '');
    const ext = notice('1.9.1', 'extension', null);
    check('the actual published store extension gets no notice', ext.kind === '' && ext.html === '', JSON.stringify(ext));
    const oldExt = notice('1.8.1', 'extension', null);
    check('an older extension is sent to its existing store listing, not a sideload', oldExt.kind === 'extension' && /chromewebstore\.google\.com\/detail\//.test(oldExt.html) && !/\.zip|lmx\.ex\.updateExtension/.test(oldExt.html));
    check('an extension older than the store (1.9.0) is told about it', notice('1.9.0', 'extension', 'extension:1700000000123.5').kind === 'extension');
    check('newer unpacked extensions never get a downgrade notice', ['1.9.2', '1.10.0'].every(v => notice(v, 'extension', null).kind === ''));
    const meta = JSON.parse(fs.readFileSync(path.join(root, 'knowledge/extension.json'), 'utf8')) as { publishedChromeVersion: string };
    check('published extension metadata and notification threshold agree', src.includes("extension: '" + meta.publishedChromeVersion + "'"));
    check('website visitors get no notice', notice('1.8', 'website', null).kind === '');
    console.log('ok loader update notices');
}

interface BarrierTag {
    src: string;
    charset: string;
    async: boolean;
    addEventListener(t: string, fn: () => void): void;
    removeEventListener(t: string, fn: () => void): void;
    fire(t: string): void;
}
interface BarrierLoaderCtx extends vm.Context {
    location: { href: string };
    URL: typeof URL;
    document: {
        currentScript: { src: string };
        scripts: BarrierTag[];
        head: { appendChild(el: BarrierTag): void };
        createElement(): BarrierTag;
    };
    window: BarrierLoaderCtx;
    LM?: { boot?: { requiredFailed?: string; initState?: string } };
    init?: { _lmStubFailed?: boolean };
}
interface PlayBootButton {
    type?: string;
    style: Record<string, string>;
    onclick: ((ev: { preventDefault(): void; stopPropagation(): void }) => void) | null;
    textContent: string;
}
interface PlayBootScriptTag {
    tagName: string;
    src: string;
    async: boolean;
    type?: string;
    hasAttribute(k: string): boolean;
}
interface PlayBootContext extends vm.Context {
    LM: { boot: { initState: string } };
    window: PlayBootContext;
    _lmBootStatus?: {
        loaded: number;
        pending: number;
        queued?: number;
        recovered?: number;
        recoveries: Array<{ path: string; originalFailure: string }>;
        failures: string[];
        stage: string;
        executionFailed: number;
        failed: number;
        reason?: string;
    };
    _lmBootRecover?: (path: string) => boolean;
    _lmBootLang?: number;
    _lmEngineBootReady?: boolean;
    document: {
        scripts: PlayBootScriptTag[];
        documentElement: { appendChild(): void };
        createElement(t: string): unknown;
        addEventListener(t: string, fn: (ev?: { type: string; target: unknown }) => void): void;
        removeEventListener(t: string, fn: (ev?: { type: string; target: unknown }) => void): void;
        getElementById(id: string): object | null;
    };
}

/* LM-R01 optional-subsystem audit: the MODULES of LMexpress.js no gameplay path waits for (OPTIONAL_MODULES and
 * the boot screen's optional list) and play.html's static tags marked data-optional; every reader checks them */
const OPTIONAL_EXTRA_MODULES = ['i18n/chat-translation.js', 'ui/leaderboard-skins.js', 'ui/skin-changer.js', 'ui/button-hover.js',
    'ui/copy-tools.js', 'server/agar-versions.js', 'shop/shop-loader.js'];
const OPTIONAL_STATIC_SCRIPTS = ['utils/foggy.js', 'vendor/DisMojiPicker.js', 'engine/quadtree.js', 'engine/wasm_quadtree.js',
    'engine/skinregistry.js', 'engine/skinresolver.js', 'engine/mergetimer.js', 'utils/ProLicenceUsersTableJS.js',
    'modules/voice/voice-chat.js', 'modules/boot/post-boot.js'];

type ScriptPolicy = (host: string, path: string) => 'required' | 'recoverable' | 'optional';
/* #253 ROOT-A10-01: the lm-script-policy region of a built script (the one declaration of required, recoverable and
 * optional scripts), run alone: its lmScriptPolicy. text: the region's body without its indentation. */
function scriptPolicyRegion(src: string, name: string): string {
    const m = /^( *)\/\* lm-script-policy:begin \*\/\r?\n([\s\S]*?)^\1\/\* lm-script-policy:end \*\//m.exec(src);
    assert(m && /function lmScriptPolicy\(/.test(m[2]!), name + ' holds the lm-script-policy region');
    return m![2]!.replace(/\r\n/g, '\n').split('\n').map((l) => l.slice(m![1]!.length)).join('\n');
}
function scriptPolicyOf(src: string, name: string): ScriptPolicy {
    return vm.runInNewContext(scriptPolicyRegion(src, name) + '\nlmScriptPolicy;', {}) as ScriptPolicy;
}
/* the module paths of LMexpress.js's MODULES */
function loaderModules(loaderSrc: string): string[] {
    const block = /var MODULES = \[([\s\S]*?)\n {4}\];/.exec(loaderSrc);
    assert(block, 'LMexpress.js has its MODULES list');
    return Array.from(block![1]!.matchAll(/^\s*\[?'([\w/.-]+\.js)'/gm), (m) => m[1]!);
}

/* #253 ROOT-A10-01: one declaration of which scripts the page needs. The boot screen (play.html's inline region),
 * LMexpress.js (the modules it does not wait for) and the loaders' ordered runner (shared.js, in the userscript and the
 * extension) run the same lmScriptPolicy, and they agree on every module of MODULES and every static tag of play.html.
 * The old runner had its own shorter list: it took 10 of LMexpress.js's 13 optional modules (voice, camera skins, the
 * shop loader ...) as required. */
function verifyScriptPolicy(): void {
    const files = ['LMexpress/LMexpress.js', 'play.html', 'developers/loader/shared.js', 'LMexpress/userscript-loader.js', 'LMexpress/extension/content.js'];
    const texts = files.map((f) => scriptPolicyRegion(fs.readFileSync(path.join(root, f), 'utf8'), f));
    for (let i = 1; i < files.length; i++) assert.equal(texts[i], texts[0], files[i] + ' holds the same lmScriptPolicy as ' + files[0]);
    const loaderSrc = fs.readFileSync(path.join(root, 'LMexpress/LMexpress.js'), 'utf8');
    const policy = scriptPolicyOf(loaderSrc, 'LMexpress.js');
    const sharedCtx = vm.createContext({ URL, performance: { now: () => 0, timeOrigin: 1 }, sessionStorage: { getItem: () => null, setItem() { } }, document: {}, window: {} }) as vm.Context & { lmxIsOptionalScriptUrl(src: string, hasOpt: boolean): boolean };
    vm.runInContext(fs.readFileSync(path.join(root, 'developers/loader/shared.js'), 'utf8'), sharedCtx);
    const mods = loaderModules(loaderSrc), differ: string[] = [];
    let optional = 0;
    for (const m of mods) {
        const url = 'https://www.legendmod.ml/LMexpress/modules/' + m;
        const opt = policy('www.legendmod.ml', '/LMexpress/modules/' + m) === 'optional';
        if (opt) optional++;
        if (sharedCtx.lmxIsOptionalScriptUrl(url, false) !== opt) differ.push('runner ' + m);
    }
    const html = fs.readFileSync(path.join(root, 'play.html'), 'utf8');
    for (const tag of html.matchAll(/<script\b[^>]*\ssrc="(https:\/\/www\.legendmod\.ml\/[^"]+)"[^>]*>/gi)) {
        const u = new URL(tag[1]!);
        const runnerOpt = sharedCtx.lmxIsOptionalScriptUrl(u.href, false);
        if (runnerOpt !== (policy(u.hostname, u.pathname) !== 'required')) differ.push('static ' + u.pathname);
    }
    assert(mods.length > 40 && optional === 13, 'LMexpress.js MODULES read (' + mods.length + ', optional ' + optional + ')');
    assert.deepEqual(differ, [], '#253 ROOT-A10-01: the runner and the script policy agree');
    assert.equal(policy('', '/LMexpress/vendor/toastr.min.js'), 'recoverable');
    assert.equal(policy('', '/LMexpress/engine/fake/skinresolver.js'), 'required', 'a lookalike sub-path stays required');
    assert.equal(policy('cdn.example.com', '/LMexpress/modules/boot/init.js'), 'optional', 'another host is optional');
    console.log('ok   #253 ROOT-A10-01: one lmScriptPolicy in the boot screen, LMexpress.js and the loaders\' runner; they agree on ' + mods.length + ' modules (' + optional + ' optional) and play.html\'s static tags');
}

/* CE-08 / CE-03: required module failure survives stub replacement via LM.boot; play.html boot screen ignores
 * optional outages, keeps error state when #main-menu is missing even at failed === 0, and guards host mount. */
function verifyBootBarrier(): void {
    const loaderSrc = fs.readFileSync(path.join(root, 'LMexpress/LMexpress.js'), 'utf8');
    const tags: Record<string, BarrierTag> = {};
    const makeTag = (src: string): BarrierTag => {
        const listeners: Record<string, Array<() => void>> = {};
        return {
            src,
            charset: '',
            async: false,
            addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
            removeEventListener(t, fn) { if (listeners[t]) listeners[t] = listeners[t].filter((f) => f !== fn); },
            fire(t) { (listeners[t] || []).slice().forEach((f) => f()); }
        };
    };
    const lctx = {
        location: { href: 'https://www.legendmod.ml/play.html' },
        URL,
        document: {
            currentScript: { src: 'https://www.legendmod.ml/LMexpress/LMexpress.js' },
            scripts: [],
            head: { appendChild(el: BarrierTag) { tags[el.src] = el; } },
            createElement() { return makeTag(''); }
        }
    } as unknown as BarrierLoaderCtx;
    lctx.window = lctx;
    vm.runInNewContext(loaderSrc, lctx);
    const reqTag = tags['https://www.legendmod.ml/LMexpress/modules/utils/html-escape.js'];
    const optTag = tags['https://www.legendmod.ml/LMexpress/modules/ui/promo.js'];
    assert(reqTag && optTag, 'LMexpress.js scheduled required and optional modules');
    optTag.fire('error');
    assert(!lctx.LM || !lctx.LM.boot || !lctx.LM.boot.requiredFailed, 'optional module failure does not block boot');
    /* LM-R01: Legend Voice is optional and LMexpress.js MODULES is its one load path (play.html had a second,
     * static and required, tag for it): its failed download does not fail the boot */
    const voiceTag = tags['https://www.legendmod.ml/LMexpress/modules/voice/voice-room.js'];
    assert(voiceTag, 'LMexpress.js schedules voice/voice-room.js');
    voiceTag.fire('error');
    assert(!lctx.LM || !lctx.LM.boot || !lctx.LM.boot.requiredFailed, 'a voice-room.js failure does not block boot');
    /* #246: the shared voice core (voice-core.js) is optional the same way */
    const voiceCoreTag = tags['https://www.legendmod.ml/LMexpress/modules/voice/voice-core.js'];
    assert(voiceCoreTag, 'LMexpress.js schedules voice/voice-core.js');
    voiceCoreTag.fire('error');
    assert(!lctx.LM || !lctx.LM.boot || !lctx.LM.boot.requiredFailed, 'a voice-core.js failure does not block boot');
    /* #245 CAM-R12: camera skins (camera-skins.js) are optional the same way */
    const camTag = tags['https://www.legendmod.ml/LMexpress/modules/voice/camera-skins.js'];
    assert(camTag, 'LMexpress.js schedules voice/camera-skins.js');
    camTag.fire('error');
    assert(!lctx.LM || !lctx.LM.boot || !lctx.LM.boot.requiredFailed, 'a camera-skins.js failure does not block boot');
    /* LM-R01: the optional extras of MODULES (no gameplay path waits for them, every reader checks them) are
     * optional for lmScriptPolicy: a failed download of each does not fail the boot */
    const loaderPolicy = scriptPolicyOf(loaderSrc, 'LMexpress.js');
    for (const opt of OPTIONAL_EXTRA_MODULES) {
        const optModTag = tags['https://www.legendmod.ml/LMexpress/modules/' + opt];
        assert(optModTag, 'LMexpress.js schedules ' + opt);
        assert.equal((loaderSrc.match(new RegExp("'" + opt.replace(/[./]/g, '\\$&') + "'", 'g')) || []).length, 1, opt + ' is in MODULES once');
        assert.equal(loaderPolicy('', '/LMexpress/modules/' + opt), 'optional', opt + ' is optional for the script policy');
        optModTag.fire('error');
        assert(!lctx.LM || !lctx.LM.boot || !lctx.LM.boot.requiredFailed, 'a ' + opt + ' failure does not block boot');
    }
    reqTag.fire('error');
    assert.equal(lctx.LM!.boot!.requiredFailed, 'utils/html-escape.js');
    assert.equal(lctx.LM!.boot!.initState, 'failed');
    assert.equal(lctx.init!._lmStubFailed, true);

    const html = fs.readFileSync(path.join(root, 'play.html'), 'utf8');
    assert.equal((html.match(/<script\b[^>]*modules\/voice\/voice-room\.js/gi) || []).length, 0,
        'play.html has no static voice-room.js tag (LMexpress.js MODULES loads it once)');
    assert.equal((loaderSrc.match(/'voice\/voice-room\.js'/g) || []).length, 1, 'voice-room.js is in MODULES once');
    assert.equal((loaderSrc.match(/'voice\/voice-core\.js'/g) || []).length, 1, 'voice-core.js is in MODULES once');
    for (const v of ['voice/voice-room.js', 'voice/voice-core.js', 'voice/camera-skins.js'])
        assert.equal(loaderPolicy('', '/LMexpress/modules/' + v), 'optional', v + ' is optional for the script policy');
    assert(loaderSrc.indexOf("'voice/voice-core.js',") >= 0 && loaderSrc.indexOf("'voice/voice-core.js',") < loaderSrc.indexOf("'voice/voice-room.js',"), 'voice-core.js loads before voice-room.js');
    /* LM-R01: the optional static tags of play.html carry data-optional (the boot screen and the loaders' ordered
     * runner, lmxIsOptionalScriptUrl, read it); the gameplay scripts around them stay required */
    const staticTag = (file: string): string => {
        const found = html.match(new RegExp('<script\\b[^>]*/LMexpress/' + file.replace(/[./]/g, '\\$&') + '"[^>]*>', 'gi')) || [];
        assert.equal(found.length, 1, 'play.html has one static ' + file + ' tag');
        return found[0]!;
    };
    for (const file of OPTIONAL_STATIC_SCRIPTS) assert(/\sdata-optional[\s>]/.test(staticTag(file)), 'play.html marks ' + file + ' data-optional');
    /* the core modules before feature-loaders.js come from the optional core bundle files (#233; core-init.js among them):
     * feature-loaders.js stays a required tag and fails the boot for any module flag missing (verifyCoreBundle) */
    assert(/<script\b[^>]*\/LMexpress\/engine\/bundle\/core-\d\d\.js"[^>]*data-lm-core="[^"]*:boot\/core-init\.js[ "]/.test(html), 'play.html loads core-init.js from a core bundle file');
    for (const file of ['LMexpress.js', 'engine/ogario.v4.js', 'engine/core/loader/feature-loaders.js', 'vendor/context-menu.min.js']) {
        assert(!/\sdata-optional[\s>]/.test(staticTag(file)), 'play.html keeps ' + file + ' required');
    }
    const optSharedCtx = vm.createContext({ performance: { now: () => 0, timeOrigin: 1 }, sessionStorage: { getItem: () => null, setItem() { } }, document: {}, window: {} }) as vm.Context & { lmxPrepareOrderedWrite(h: string): string };
    vm.runInContext(fs.readFileSync(path.join(root, 'developers/loader/shared.js'), 'utf8'), optSharedCtx);
    const optSteps = JSON.parse((/var steps=(\[[\s\S]*?\]),markers=/.exec(optSharedCtx.lmxPrepareOrderedWrite(html)) ?? ['', '[]'])[1] ?? '[]') as Array<{ s?: string; o?: number }>;
    const stepOf = (file: string) => {
        const found = optSteps.filter((st) => typeof st.s === 'string' && st.s.split('?')[0]!.endsWith('/LMexpress/' + file));
        assert.equal(found.length, 1, 'the ordered runner has one ' + file + ' step');
        return found[0]!;
    };
    for (const file of OPTIONAL_STATIC_SCRIPTS) assert.equal(stepOf(file).o, 1, 'the loaders\' ordered runner takes ' + file + ' as optional');
    assert.equal(stepOf('LMexpress.js').o, 0, 'the loaders\' ordered runner keeps LMexpress.js required');
    /* #253 A3-01: the vendor plugins the boot screen waits on for lib-guard's recovery (its recoverableVendor) are the
     * runner's optional steps too: a failed toastr tag no longer fails the injected page before lib-guard.js runs
     * (the old runner set requiredFailed at once); the other vendor scripts and jQuery stay required */
    {
        const vendorSteps = optSteps.filter((st) => typeof st.s === 'string' && /\/LMexpress\/vendor\/[^/]+\.js$/.test(st.s.split('?')[0]!));
        const recSteps = vendorSteps.filter((st) => loaderPolicy('', new URL(st.s!, 'https://www.legendmod.ml/').pathname) === 'recoverable');
        assert.equal(recSteps.length, 6, 'play.html has the six recoverable vendor plugins as ordered runner steps');
        const wrong = recSteps.filter((st) => st.o !== 1).map((st) => st.s);
        assert.deepEqual(wrong, [], '#253 A3-01: the ordered runner takes the recoverable vendor plugins as optional (they wait for lib-guard\'s recovery)');
        assert.equal(stepOf('vendor/context-menu.min.js').o, 0, '#253 A3-01: another vendor script stays required');
        assert(optSteps.some((st) => typeof st.s === 'string' && /\/lib\/jquery-/.test(st.s) && st.o === 0), '#253 A3-01: jQuery stays required');
        console.log('ok   #253 A3-01: the six recoverable vendor plugins are optional steps of the loaders\' ordered runner; context-menu and jQuery stay required');
    }
    /* the generated translation table and the controller, run in one realm as the page runs them */
    const bootCode = inlineFixture.bootFixtures(inlineFixture.readInlineFixtures(root, 'play.html', html));
    function runPlayBoot(opts?: { mainMenu?: boolean; detached?: boolean; disconnected?: boolean; notContained?: boolean; lang?: string; browserLang?: string; theme?: string; store?: string; blockedStorage?: boolean }) {
        opts = opts || {};
        const savedLang = opts.lang;
        let gone = false;
        const mainMenu = !!opts.mainMenu;
        const intervals: Array<{ fn: (() => void) | null }> = [];
        const timeouts: Array<{ fn: (() => void) | null }> = [];
        let appended = 0;
        let button: PlayBootButton | undefined;
        let reloads = 0;
        const session: Record<string, string> = {};
        const tagList: PlayBootScriptTag[] = [];
        const windowListeners: Record<string, ((ev: { filename: string }) => void) | undefined> = {};
        let clock = 0;
        const listeners: Record<string, Array<(ev?: { type: string; target: unknown }) => void>> = {};
        const textEl: { textContent: string; dir?: string } = { textContent: '' };
        const barEl = { style: {} as Record<string, string> };
        const fileEl = {
            textContent: '',
            parentNode: opts.detached ? null : { appendChild(el: PlayBootButton) { appended++; button = el; } }
        };
        const bootRows = new Map<string, { textContent: string; title: string; dataset: { state: string }; style: Record<string, string> }>();
        for (const section of ['pending', 'recent']) {
            bootRows.set('#lm-boot-' + section + '-heading', { textContent: '', title: '', dataset: { state: '' }, style: {} });
            for (let i = 0; i < 3; i++) {
                for (const suffix of ['', '-mark', '-name', '-state']) {
                    bootRows.set('#lm-boot-' + section + '-' + i + suffix, { textContent: '', title: '', dataset: { state: '' }, style: {} });
                }
            }
        }
        const bootStyle: Record<string, string> = {};
        const createdTags: string[] = [];
        const bootEl = {
            id: 'lm-boot',
            innerHTML: '',
            dir: '',
            style: Object.assign(bootStyle, { setProperty(key: string, value: string) { bootStyle[key] = value; } }),
            isConnected: !opts.disconnected,
            parentNode: { removeChild() { gone = true; } },
            contains: (n: unknown) => !opts.notContained && n === fileEl,
            querySelector: (s: string) => (s === '#lm-boot-bar' ? barEl : s === '#lm-boot-text' ? textEl : s === '#lm-boot-file' ? fileEl : bootRows.get(s) || null)
        };
        const pctx = {
            URL, Math, JSON, String, Number,
            localStorage: { getItem: (k: string) => {
                if (opts.blockedStorage) throw Error('Storage unavailable');
                return k === 'languagemod' ? savedLang ?? null : k === 'ogarioThemeSettings' ? opts.theme ?? null : k === 'lmStore' ? opts.store ?? null : null;
            }, setItem() { } },
            navigator: { language: opts.browserLang || 'en-US' },
            location: { href: 'https://www.legendmod.ml/play.html', reload() { reloads++; } },
            sessionStorage: {
                setItem(k: string, v: string) { session[k] = v; },
                removeItem(k: string) { delete session[k]; }
            },
            performance: { now: () => clock },
            addEventListener(t: string, fn: (ev: { filename: string }) => void) { windowListeners[t] = fn; },
            removeEventListener(t: string, fn: (ev: { filename: string }) => void) { if (windowListeners[t] === fn) delete windowListeners[t]; },
            setInterval(fn: () => void) { const h = { fn }; intervals.push(h); return h; },
            clearInterval(h?: { fn: (() => void) | null }) { if (h) h.fn = null; },
            setTimeout(fn: () => void) { const h = { fn }; timeouts.push(h); return h; },
            clearTimeout(h?: { fn: (() => void) | null }) { if (h) h.fn = null; },
            lmT: (k: string, v?: unknown) => k + (v !== undefined ? ':' + v : ''),
            document: {
                scripts: tagList,
                documentElement: { appendChild() { } },
                createElement: (t: string) => {
                    createdTags.push(t);
                    return t === 'button' ? { style: {}, onclick: null, textContent: '' } : bootEl;
                },
                addEventListener(t: string, fn: (ev?: { type: string; target: unknown }) => void) { (listeners[t] = listeners[t] || []).push(fn); },
                removeEventListener(t: string, fn: (ev?: { type: string; target: unknown }) => void) {
                    if (listeners[t]) listeners[t] = listeners[t].filter((f) => f !== fn);
                },
                getElementById: (id: string) => (id === 'main-menu' && mainMenu ? {} : null)
            }
        } as unknown as PlayBootContext;
        pctx.LM = { boot: { initState: opts.mainMenu ? 'ready' : 'idle' } };
        pctx.window = pctx;
        const bootContext = vm.createContext(pctx);
        for (const script of bootCode) vm.runInContext(script.code, bootContext);
        return {
            pctx, bootEl, textEl, barEl, fileEl, session, bootRows, bootStyle, createdTags,
            button: () => button,
            reloads: () => reloads,
            appended: () => appended,
            gone: () => gone,
            add(src: string, isAsync?: boolean, optional?: boolean): PlayBootScriptTag {
                const t: PlayBootScriptTag = {
                    tagName: 'SCRIPT',
                    src,
                    async: !!isAsync,
                    hasAttribute: (k: string) => k === 'data-optional' && !!optional
                };
                tagList.push(t);
                return t;
            },
            fire(type: string, src: string | PlayBootScriptTag, isAsync?: boolean, optional?: boolean) {
                const target = typeof src === 'string' ? this.add(src, isAsync, optional) : src;
                (listeners[type] || []).slice().forEach(fn => fn({ type, target }));
            },
            executionError(filename: string) { if (windowListeners['error']) windowListeners['error']({ filename }); },
            tickInterval(ms?: number) { clock += ms || 0; intervals.forEach(t => { if (t.fn) t.fn(); }); },
            dcl() { (listeners['DOMContentLoaded'] || []).slice().forEach(fn => fn()); },
            tickTimeout() { timeouts.slice().forEach((t) => { if (t.fn) { const f = t.fn; t.fn = null; f(); } }); }
        };
    }
    const themed = runPlayBoot({ lang: '2', theme: JSON.stringify({
        menuPanelColor: '#f0f0f0', menuPanelColor2: '#ccc', menuMainColor: '#123456',
        menuTextColor: '#222', menuTextColor2: 'rgb(30, 40, 50)', btn2Color: '#008800',
        btn3Color: '#bb6600', btn4Color: '#b00020', menuBtnTextColor: '#f5f5f5',
        menuBg: 'https://www.legendmod.ml/images/a b(1).png', hudRoundedCorners: false,
        menuOpacity: 0.75, menuBlur: 4
    }) });
    assert.equal(themed.bootStyle['backgroundColor'], '#f0f0f0');
    assert.equal(themed.bootStyle['backgroundImage'], 'url("https://www.legendmod.ml/images/a b(1).png")');
    assert.equal(themed.bootStyle['color'], '#222');
    assert.equal(themed.barEl.style['background'], '#123456');
    assert.equal(themed.bootStyle['--lm-boot-secondary'], '#ccc');
    assert.equal(themed.bootStyle['--lm-boot-muted'], 'rgb(30, 40, 50)');
    assert.equal(themed.bootStyle['--lm-boot-loaded'], '#008800');
    assert.equal(themed.bootStyle['--lm-boot-pending'], '#bb6600');
    assert.equal(themed.bootStyle['--lm-boot-error'], '#b00020');
    assert.equal(themed.bootStyle['--lm-boot-radius'], '0px');
    assert.equal(themed.bootStyle['--lm-boot-opacity'], '0.75');
    assert.equal(themed.bootStyle['--lm-boot-blur'], 'blur(4px)');
    assert(!/boot-paint-impact|boot-wall-paint|lmwp-|lm-boot-art/.test(themed.bootEl.innerHTML));
    assert(!themed.createdTags.includes('link'), 'theme boot requests no decorative stylesheet');
    assert.equal(themed.pctx._lmBootStatus!.pending, 0, 'theme styling adds no required scripts');
    assert.equal(themed.pctx._lmBootStatus!.loaded, 0, 'theme styling adds no fake completions');
    const custom = themed.add('https://www.legendmod.ml/LMexpress/engine/custom.js');
    themed.tickInterval();
    assert.equal(themed.bootRows.get('#lm-boot-pending-0-state')!.textContent, 'Σε αναμονή');
    themed.fire('load', custom);
    assert.equal(themed.bootRows.get('#lm-boot-recent-0-state')!.textContent, 'Φορτώθηκε');
    const invalidTheme = runPlayBoot({ theme: JSON.stringify({ menuPanelColor: 'red;display:none', menuBg: 'javascript:invalid', menuOpacity: 99, menuBlur: -1 }) });
    assert.equal(invalidTheme.bootStyle['backgroundColor'], '#282a33');
    assert.equal(invalidTheme.bootStyle['backgroundImage'], undefined);
    assert.equal(invalidTheme.bootStyle['--lm-boot-opacity'], '1');
    assert.equal(invalidTheme.bootStyle['--lm-boot-blur'], 'blur(0px)');
    assert.equal(runPlayBoot({ theme: '{"menuBg":""}' }).bootStyle['backgroundImage'], undefined);
    /* #269 phase 3.2: a theme moved into the one stored document (lmStore) is read there first; one not moved in yet
     * (no section, or a document that cannot be read) still from its old key */
    const moved = runPlayBoot({ theme: '{"menuPanelColor":"#111111"}', store: JSON.stringify({ ogarioThemeSettings: { menuPanelColor: '#f0f0f0', menuMainColor: '#123456' } }) });
    assert.equal(moved.bootStyle['backgroundColor'], '#f0f0f0');
    assert.equal(moved.barEl.style['background'], '#123456');
    for (const store of [JSON.stringify({ lmLastSeenOgVer: '3.7' }), '{bad']) {
        assert.equal(runPlayBoot({ theme: '{"menuPanelColor":"#111111"}', store }).bootStyle['backgroundColor'], '#111111');
    }
    for (const fallback of [runPlayBoot({ theme: '{bad' }), runPlayBoot({ blockedStorage: true })]) {
        assert.equal(fallback.bootStyle['backgroundColor'], '#282a33');
        assert.equal(fallback.barEl.style['background'], '#505a85');
    }
    const optErr = runPlayBoot({ mainMenu: true });
    optErr.fire('error', 'https://delt.io/v7/js/P2PWebSocket.js', false);
    optErr.fire('error', 'https://www.legendmod.ml/LMexpress/modules/notifications.js', true);
    optErr.fire('error', 'https://www.legendmod.ml/LMexpress/modules/profile/profile-sync.js', false, true);
    for (const optEng of ['skinregistry.js', 'skinresolver.js', 'quadtree.js', 'wasm_quadtree.js', 'mergetimer.js']) {
        optErr.fire('error', 'https://www.legendmod.ml/LMexpress/engine/' + optEng, false);
    }
    optErr.fire('error', 'https://www.legendmod.ml/LMexpress/modules/voice/voice-room.js', false);
    /* #245 CAM-R12 / #253 A3-02: every module LMexpress.js takes as optional (its MODULES the script policy names
     * optional, camera-skins.js among them) is optional for the boot screen too: its failure counts no required failure */
    const optKeys = loaderModules(loaderSrc).filter((m) => loaderPolicy('', '/LMexpress/modules/' + m) === 'optional');
    assert(optKeys.indexOf('voice/camera-skins.js') >= 0 && optKeys.length >= 10, 'the optional MODULES of LMexpress.js read (' + optKeys.length + ')');
    for (const opt of optKeys) optErr.fire('error', 'https://www.legendmod.ml/LMexpress/modules/' + opt, false);
    for (const opt of OPTIONAL_EXTRA_MODULES) optErr.fire('error', 'https://www.legendmod.ml/LMexpress/modules/' + opt, false);
    /* the static optional tags as play.html writes them (data-optional read from the page) */
    for (const file of OPTIONAL_STATIC_SCRIPTS) {
        const tagText = staticTag(file);
        optErr.fire('error', /\ssrc="([^"]+)"/.exec(tagText)![1]!, false, /\sdata-optional[\s>]/.test(tagText));
    }
    optErr.tickTimeout();
    assert.equal(optErr.pctx._lmBootStatus!.failed, 0, 'an optional outage counts no required failure');
    assert(!('requiredFailed' in optErr.pctx.LM.boot), 'an optional outage sets no requiredFailed');
    assert.equal(optErr.bootEl.style['opacity'], '0', 'optional outage does not block boot hide when main-menu exists');
    const lookalikeErr = runPlayBoot({ mainMenu: true });
    lookalikeErr.fire('error', 'https://www.legendmod.ml/LMexpress/engine/fake/skinresolver.js', false);
    lookalikeErr.tickTimeout();
    assert.equal(lookalikeErr.fileEl.textContent, 'skinresolver.js', 'lookalike sub-path remains blocking');
    const noMenu = runPlayBoot({ mainMenu: false });
    noMenu.tickTimeout();
    assert.equal(noMenu.textEl.textContent, 'Startup did not finish. Reload the page or check browser extensions.', 'missing menu with 0 resource failures stays visible with stalled notice');
    assert.equal(noMenu.appended(), 1);
    assert.equal(noMenu.button()!.type, 'button');
    let prevented = 0, stopped = 0;
    const ev = { preventDefault() { prevented++; }, stopPropagation() { stopped++; } };
    noMenu.button()!.onclick!(ev);
    noMenu.button()!.onclick!(ev);
    assert.equal(noMenu.reloads(), 1, 'Reload cannot run twice');
    assert.equal(prevented, 2);
    assert.equal(stopped, 2);
    assert.equal(noMenu.session['lmx-boot-retry'], '1');
    const errors = runPlayBoot();
    errors.fire('error', 'https://www.legendmod.ml/LMexpress/modules/boot/init.js', false);
    errors.fire('error', 'https://www.legendmod.ml/LMexpress/modules/boot/dom-setup.js', false);
    errors.fire('load', 'https://www.legendmod.ml/LMexpress/modules/profile/profile-sync.js', false);
    errors.tickTimeout();
    assert.equal(errors.fileEl.textContent, 'init.js, dom-setup.js');
    const progress = runPlayBoot({ mainMenu: true });
    progress.pctx.LM.boot.initState = 'running';
    assert.equal(progress.barEl.style['width'], '0%', 'startup begins at zero without an indeterminate sweep');
    const first = progress.add('https://www.legendmod.ml/LMexpress/engine/a.js');
    const second = progress.add('https://www.legendmod.ml/LMexpress/engine/b.js');
    progress.fire('load', first);
    progress.fire('load', first);
    assert.equal(progress.pctx._lmBootStatus!.loaded, 1, 'same tag event counted once');
    assert.equal(progress.pctx._lmBootStatus!.pending, 1);
    assert.equal(progress.bootRows.get('#lm-boot-recent-0-name')!.textContent, 'a.js', 'display only actual successful completion');
    assert.equal(progress.bootRows.get('#lm-boot-recent-1')!.dataset.state, 'empty', 'duplicate event cannot add a duplicate recent row');
    assert.equal(progress.bootRows.get('#lm-boot-pending-0-name')!.textContent, 'b.js', 'pending row is the actual observed script');
    assert.equal(progress.barEl.style['width'], '0%', 'unknown denominator does not fabricate progress');
    progress.dcl();
    assert.equal(progress.barEl.style['width'], '33%', 'one of two required files plus readiness completed');
    assert.equal(progress.bootRows.get('#lm-boot-pending-0-name')!.title, 'www.legendmod.ml/LMexpress/engine/b.js', 'display path omits query parameters');
    progress.fire('load', 'https://www.legendmod.ml/LMexpress/modules/profile/profile-sync.js', true);
    assert.equal(progress.bootRows.get('#lm-boot-recent-0-name')!.textContent, 'a.js', 'optional completion does not enter required list');
    progress.tickInterval();
    assert.notEqual(progress.bootEl.style['opacity'], '0', 'menu alone is not ready');
    progress.pctx.LM.boot.initState = 'ready';
    progress.tickInterval();
    assert.notEqual(progress.bootEl.style['opacity'], '0', 'ready state cannot hide pending required script');
    progress.fire('load', second);
    assert.equal(progress.bootRows.get('#lm-boot-recent-0-name')!.textContent, 'b.js', 'newest completion displayed first');
    assert.equal(progress.bootRows.get('#lm-boot-recent-1-name')!.textContent, 'a.js');
    assert.equal(progress.bootRows.get('#lm-boot-pending-0')!.dataset.state, 'empty');
    progress.tickInterval();
    assert.equal(progress.pctx._lmBootStatus!.stage, 'ready');
    assert.equal(progress.barEl.style['width'], '100%');
    assert(progress.fileEl.textContent.endsWith('100%'), 'only the ready barrier publishes 100%');
    const monotonic = runPlayBoot({ mainMenu: true });
    monotonic.pctx.LM.boot.initState = 'running';
    const original = monotonic.add('https://www.legendmod.ml/LMexpress/engine/original.js');
    monotonic.dcl();
    monotonic.fire('load', original);
    assert.equal(monotonic.barEl.style['width'], '50%');
    const late = monotonic.add('https://www.legendmod.ml/LMexpress/engine/late.js');
    monotonic.tickInterval();
    assert.equal(monotonic.barEl.style['width'], '50%', 'newly discovered work never rewinds the bar');
    assert(monotonic.fileEl.textContent.startsWith('1/2'), 'raw resource counts remain truthful');
    monotonic.tickInterval(1000);
    assert.equal(monotonic.barEl.style['width'], '50%', 'elapsed time alone never advances progress');
    monotonic.fire('load', late);
    assert.equal(monotonic.barEl.style['width'], '66%', 'real completion advances progress');
    monotonic.pctx.LM.boot.initState = 'ready';
    monotonic.tickInterval();
    assert.equal(monotonic.barEl.style['width'], '100%');
    monotonic.tickInterval();
    assert.equal(monotonic.barEl.style['width'], '100%', 'no restart after readiness');
    assert.equal(progress.pctx._lmBootStatus!.loaded, 2);
    assert.equal((JSON.parse(progress.session['lmx-boot-resources']) as { stage: string }).stage, 'ready');
    const orderedProgress = runPlayBoot();
    const orderedA = orderedProgress.add('https://www.legendmod.ml/LMexpress/engine/first.js');
    const orderedB = orderedProgress.add('https://www.legendmod.ml/LMexpress/engine/second.js');
    const originalLookup = orderedProgress.pctx.document.getElementById;
    orderedProgress.pctx.document.getElementById = (id: string) => id === 'lmx-script-runner' ? {} : originalLookup(id);
    orderedProgress.fire('load', orderedA);
    assert.equal(orderedProgress.barEl.style['width'], '33%', 'ordered runner can report real progress before DOMContentLoaded');
    orderedProgress.fire('load', orderedB);
    assert.equal(orderedProgress.barEl.style['width'], '66%', 'all known resources are not yet full readiness');
    const slow = runPlayBoot();
    const a = slow.add('https://www.legendmod.ml/LMexpress/engine/slow.js');
    slow.dcl();
    slow.tickInterval(20000);
    assert.equal(slow.appended(), 0, 'not stalled while inside inactivity budget');
    slow.fire('load', a);
    slow.tickInterval(20000);
    assert.equal(slow.appended(), 0, 'new required completion extends inactivity budget');
    slow.tickInterval(10000);
    assert.equal(slow.appended(), 1);
    const timed = runPlayBoot();
    timed.add('https://www.legendmod.ml/LMexpress/engine/pending.js?secret=hidden');
    timed.tickTimeout();
    assert.equal(timed.pctx._lmBootStatus!.stage, 'stalled');
    assert.equal(timed.pctx._lmBootStatus!.pending, 1);
    assert(!timed.session['lmx-boot-resources'].includes('secret=hidden'));
    const runtime = runPlayBoot({ mainMenu: true });
    const broken = runtime.add('https://www.legendmod.ml/LMexpress/engine/broken.js');
    runtime.executionError(broken.src);
    runtime.fire('load', broken);
    runtime.dcl();
    runtime.tickInterval();
    assert.equal(runtime.pctx._lmBootStatus!.stage, 'failed');
    assert.equal(runtime.pctx._lmBootStatus!.executionFailed, 1);
    assert.equal(runtime.pctx._lmBootStatus!.failed, 0, 'execution failure is not a network failure');
    assert.equal(runtime.pctx._lmBootStatus!.reason, 'required-script-execution-failed');
    assert.equal(runtime.fileEl.textContent, 'JS: broken.js');
    const unrelated = runPlayBoot({ mainMenu: true });
    const loaded = unrelated.add('https://www.legendmod.ml/LMexpress/engine/ok.js');
    unrelated.fire('load', loaded);
    unrelated.executionError(loaded.src);
    unrelated.executionError('');
    unrelated.executionError('https://other.example/x.js');
    unrelated.tickInterval();
    assert.equal(unrelated.pctx._lmBootStatus!.stage, 'ready', 'unattributed and post-load errors do not block boot');
    const detached = runPlayBoot({ mainMenu: false, detached: true });
    detached.tickTimeout();
    assert.equal(detached.appended(), 0, 'detached host guard avoids null appendChild throw');
    /* a recovered required language file counts once, an execution failure is never recovered,
     * an error of an ambiguous duplicate URL is not attributed */
    const recovery = runPlayBoot();
    const lang = recovery.add('https://www.legendmod.ml/languages/lm-en.js');
    recovery.fire('error', lang);
    assert.equal(recovery.pctx._lmBootStatus!.failed, 1);
    assert.equal(recovery.pctx._lmBootRecover!('/languages/lm-en.js'), true, 'recovered language file acknowledged');
    assert.equal(recovery.pctx._lmBootStatus!.failed, 0);
    assert.equal(recovery.pctx._lmBootStatus!.loaded, 1);
    assert.equal(recovery.pctx._lmBootRecover!('/languages/lm-en.js'), false, 'second acknowledgement changes nothing');
    /* #81 CE-09: the recovery keeps the original failure in the diagnostics (status and stored resources) */
    assert.equal(recovery.pctx._lmBootStatus!.recovered, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(recovery.pctx._lmBootStatus!.recoveries)),
        [{ path: 'www.legendmod.ml/languages/lm-en.js', originalFailure: 'error' }], 'original failure kept');
    recovery.fire('error', lang);
    assert.equal(recovery.pctx._lmBootStatus!.failed, 0, 'a late error of the recovered tag does not fail it again');
    recovery.tickTimeout();
    const stored = JSON.parse(recovery.session['lmx-boot-resources']) as { recovered: number; recoveries: Array<{ path: string; originalFailure: string }> };
    assert.equal(stored.recovered, 1);
    assert.equal(stored.recoveries[0].originalFailure, 'error', 'stored diagnostics keep the original failure');
    const pendingRecovery = runPlayBoot();
    pendingRecovery.add('https://www.legendmod.ml/languages/lm-i18n.js');
    assert.equal(pendingRecovery.pctx._lmBootRecover!('/languages/lm-i18n.js'), true);
    assert.equal(pendingRecovery.pctx._lmBootStatus!.recoveries[0].originalFailure, 'pending', 'a recovered file that never reported keeps pending');
    const execution = runPlayBoot();
    const bad = execution.add('https://www.legendmod.ml/languages/lm-en.js');
    execution.executionError(bad.src);
    assert.equal(execution.pctx._lmBootRecover!('/languages/lm-en.js'), false, 'execution failure is not recovered');
    assert.equal(execution.pctx._lmBootStatus!.executionFailed, 1);
    const dup = runPlayBoot();
    const du = dup.add('https://www.legendmod.ml/LMexpress/a.js');
    dup.add(du.src);
    dup.executionError(du.src);
    dup.tickInterval();
    assert.equal(dup.pctx._lmBootStatus!.executionFailed, 0, 'ambiguous duplicate URL not attributed');
    assert.equal(dup.pctx._lmBootStatus!.pending, 2);
    /* vendor boot recovery (owner decision 2026-12-12): a failed page tag of a vendor plugin lib-guard.js downloads
     * again waits for that download's verdict (_lmBootRecover) instead of failing the boot before lib-guard.js
     * runs: recovered when the plugin is really there after it, failed when the download fails, and failed by the
     * stall bound when it never settles. Other vendor files fail at once, as before */
    const guardSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/boot/lib-guard.js'), 'utf8').replace(/\r\n/g, '\n');
    const guardStart = guardSrc.indexOf('/* Library guard.'), guardEnd = guardSrc.indexOf('/* Suppress noisy ad-SDK');
    assert(guardStart >= 0 && guardEnd > guardStart, 'lib-guard.js vendor guard found');
    const vendorGuard = guardSrc.slice(guardStart, guardEnd);
    const guardFiles = ['perfect-scrollbar.jquery.min.js', 'bootstrap-colorpicker.min.js', 'rangeslider.min.js', 'bootstrap-3.4.1.min.js', 'toastr.min.js', 'switchery.min.js'];
    assert.deepEqual([...new Set(vendorGuard.match(/[\w.-]+\.min\.js/g) || [])].sort(), [...guardFiles].sort(),
        'the boot screen holds exactly the vendor files lib-guard.js downloads again');
    interface GuardTag extends PlayBootScriptTag { charset?: string; onload: ((e: { type: string }) => void) | null; onerror: ((e: { type: string }) => void) | null }
    const fileOwner: Record<string, string[]> = {
        'perfect-scrollbar.jquery.min.js': ['perfectScrollbar'], 'bootstrap-colorpicker.min.js': ['colorpicker'], 'rangeslider.min.js': ['rangeslider'],
        'bootstrap-3.4.1.min.js': ['tooltip', 'popover', 'modal'], 'toastr.min.js': ['toastr'], 'switchery.min.js': ['Switchery']
    };
    /* the page with one vendor file's tag failed, lib-guard.js run after it with that file missing */
    function vendorBoot(file: string) {
        const boot = runPlayBoot({ mainMenu: true });
        const original = boot.add('https://www.legendmod.ml/LMexpress/vendor/' + file);
        boot.fire('error', original);
        const replayed: string[] = [];
        const coll = { toggleClass() { return coll; }, addClass() { return coll; }, removeClass() { return coll; } };
        const jq = Object.assign(() => coll, { fn: {} as Record<string, unknown> });
        const gctx: Record<string, unknown> = {
            jQuery: jq, OgVer: 'fixture', console: { warn() { } },
            _lmBootRecover: boot.pctx._lmBootRecover,
            Object, Array
        };
        const missing = fileOwner[file]!;
        const realPlugin = (n: string) => function () { replayed.push(n); };
        for (const n of ['perfectScrollbar', 'colorpicker', 'rangeslider', 'tooltip', 'popover', 'modal']) if (!missing.includes(n)) jq.fn[n] = realPlugin(n);
        const realToastr = { info() { replayed.push('toastr'); }, success() { }, warning() { }, error() { }, options: {} };
        const RealSwitchery = function (this: { element?: unknown }) { replayed.push('Switchery'); } as unknown as { prototype: Record<string, unknown> };
        RealSwitchery.prototype = {};
        if (!missing.includes('toastr')) gctx['toastr'] = realToastr;
        if (!missing.includes('Switchery')) gctx['Switchery'] = RealSwitchery;
        const reloads: GuardTag[] = [];
        gctx['document'] = {
            createElement: (t: string) => t === 'script'
                ? { tagName: 'SCRIPT', src: '', async: true, onload: null, onerror: null, hasAttribute: () => false } as GuardTag
                : { id: '', textContent: '' },
            head: { appendChild(el: GuardTag) { if (el.tagName === 'SCRIPT') { reloads.push(el); boot.pctx.document.scripts.push(el); } } }
        };
        gctx['window'] = gctx;
        vm.runInNewContext(vendorGuard, gctx);
        assert.equal(reloads.length, 1, file + ': lib-guard.js downloads it again once');
        /* a call made on the stand-in before the real file is there (replayed on it) */
        if (missing.includes('toastr')) (gctx['toastr'] as { info(m: string): void }).info('early');
        else if (missing.includes('Switchery')) new (gctx['Switchery'] as new (el: object, o: object) => object)({ parentNode: {} }, {});
        else (jq.fn[missing[0]!] as (this: object) => void).call(coll);
        const reload = reloads[0]!;
        return {
            boot, original, reload, replayed,
            succeed(only?: string[]) {
                boot.fire('load', reload);
                for (const n of only || missing) {
                    if (n === 'toastr') gctx['toastr'] = realToastr;
                    else if (n === 'Switchery') gctx['Switchery'] = RealSwitchery;
                    else jq.fn[n] = realPlugin(n);
                }
                reload.onload!({ type: 'load' });
            },
            fail() { boot.fire('error', reload); reload.onerror!({ type: 'error' }); }
        };
    }
    /* the checks markRequiredFailure('', true) (feature-loaders.js, ogario.v4.js, the master) makes */
    const pageFailed = (st: { stage: string; failed: number; executionFailed: number } | undefined) => !!st && (st.stage === 'failed' || st.stage === 'stalled' || st.failed > 0 || st.executionFailed > 0);
    /* (1) the page tag fails, the download succeeds: no required failure, the boot screen hides */
    for (const file of guardFiles) {
        const vb = vendorBoot(file);
        const st = () => vb.boot.pctx._lmBootStatus!;
        assert.equal(st().failed, 0, file + ': the failed tag waits for lib-guard.js');
        assert.equal(pageFailed(st()), false, file + ': the engine and master readiness checks see no failure while it waits');
        vb.boot.dcl();
        vb.boot.tickInterval();
        assert.notEqual(vb.boot.bootEl.style['opacity'], '0', file + ': the boot screen waits for the verdict');
        assert.equal(vb.boot.appended(), 0, file + ': no failure UI while waiting');
        vb.succeed();
        assert.equal(st().failed, 0, file + ': recovered');
        assert.equal(st().recovered, 1, file + ': one recovery');
        assert.equal(st().recoveries[0]!.originalFailure, 'error', file + ': the diagnostics keep the original failure');
        assert.equal(vb.boot.pctx.LM.boot.initState, 'ready');
        assert(!(vb.boot.pctx.LM.boot as { requiredFailed?: string }).requiredFailed, file + ': no requiredFailed');
        assert.equal(vb.replayed.length, 1, file + ': the stand-in call is replayed on the real plugin');
        vb.boot.tickInterval();
        assert.equal(st().stage, 'ready', file + ': the boot continues');
        assert.equal(vb.boot.bootEl.style['opacity'], '0', file + ': the boot screen hides');
    }
    /* (2) the page tag and the download fail: the boot fails as before */
    const bothFail = vendorBoot('toastr.min.js');
    bothFail.boot.dcl();
    bothFail.fail();
    bothFail.boot.tickInterval();
    assert.equal(bothFail.boot.pctx._lmBootStatus!.stage, 'failed', 'failed download: the boot fails');
    assert(bothFail.boot.pctx._lmBootStatus!.failures.includes('www.legendmod.ml/LMexpress/vendor/toastr.min.js'), 'the failed file is named');
    assert.equal(bothFail.boot.pctx._lmBootStatus!.recovered, 0);
    assert.equal(bothFail.boot.appended(), 1, 'the Reload button is shown');
    assert.equal(bothFail.replayed.length, 0, 'no replay without the real plugin');
    /* a download that loads without every plugin of its file is no recovery */
    const partial = vendorBoot('bootstrap-3.4.1.min.js');
    partial.boot.dcl();
    partial.succeed(['tooltip']);
    partial.boot.tickInterval();
    assert.equal(partial.boot.pctx._lmBootStatus!.recovered, 0, 'bootstrap without popover and modal is not recovered');
    assert.equal(partial.boot.pctx._lmBootStatus!.stage, 'failed', 'a download without the plugin fails the boot');
    /* another vendor file (no second download) fails at once, as before */
    const plain = runPlayBoot({ mainMenu: true });
    plain.fire('error', 'https://www.legendmod.ml/LMexpress/vendor/protobuf.min.js');
    assert.equal(plain.pctx._lmBootStatus!.failed, 1, 'a vendor file lib-guard.js does not download again fails at once');
    /* (3) the download never settles: failed by the stall bound (30 s without progress), a late success changes nothing */
    const hung = vendorBoot('bootstrap-3.4.1.min.js');
    hung.boot.dcl();
    hung.boot.tickInterval(29000);
    assert.equal(hung.boot.pctx._lmBootStatus!.stage, 'loading', 'still waiting inside the bound');
    assert.equal(hung.boot.pctx._lmBootStatus!.failed, 0);
    hung.boot.tickInterval(1000);
    assert.equal(hung.boot.pctx._lmBootStatus!.stage, 'failed', 'a download that never settles fails the boot, bounded');
    assert(hung.boot.pctx._lmBootStatus!.failed >= 1);
    assert.equal(hung.boot.appended(), 1, 'the Reload button is shown');
    hung.succeed();
    assert.equal(hung.boot.pctx._lmBootRecover!('/LMexpress/vendor/bootstrap-3.4.1.min.js'), false, 'a late recovery after the visible failure changes nothing');
    assert.notEqual(hung.boot.bootEl.style['opacity'], '0', 'the failed boot screen stays');
    /* #81 CE-09: an ordered-runner placeholder (a batch not inserted yet) keeps discovery open after
     * DOMContentLoaded: no 'initializing' stage; queued work is included in the startup progress */
    const queued = runPlayBoot({ mainMenu: true });
    queued.pctx.LM.boot.initState = 'running';
    const firstBatch = queued.add('https://www.legendmod.ml/LMexpress/engine/a.js');
    const placeholder: PlayBootScriptTag = { tagName: 'SCRIPT', src: '', async: false, type: 'application/x-lmx-pending', hasAttribute: (k: string) => k === 'data-lmx-script' };
    queued.pctx.document.scripts.push(placeholder);
    queued.fire('load', firstBatch);
    queued.dcl();
    queued.tickInterval();
    assert.equal(queued.pctx._lmBootStatus!.pending, 0);
    assert.equal(queued.pctx._lmBootStatus!.queued, 1, 'runner placeholder counted as undiscovered');
    assert.equal(queued.pctx._lmBootStatus!.stage, 'loading', 'discovery not reported complete while a batch is queued');
    assert.equal(queued.pctx._lmBootStatus!.reason, 'required-resources-pending');
    assert.equal(queued.barEl.style['width'], '33%', 'queued work counts toward the remaining startup work');
    // WEB-030: required queued placeholder blocks ready() even if initState === ready
    queued.pctx.LM.boot.initState = 'ready';
    queued.tickInterval();
    assert.notEqual(queued.bootEl.style['opacity'], '0', 'WEB-030: queued required placeholder blocks ready()');
    queued.pctx.LM.boot.initState = 'running';
    // WEB-030: optional queued placeholder does not count as required queued work
    const optPlaceholder: PlayBootScriptTag = { tagName: 'SCRIPT', src: '', async: false, type: 'application/x-lmx-pending', hasAttribute: (k: string) => k === 'data-lmx-script' || k === 'data-optional' };
    queued.pctx.document.scripts.splice(queued.pctx.document.scripts.indexOf(placeholder), 1, optPlaceholder);
    queued.pctx.LM.boot.initState = 'ready';
    queued.tickInterval();
    assert.equal(queued.pctx._lmBootStatus!.stage, 'ready', 'WEB-030: queued optional placeholder does not stall boot');
    assert.equal(queued.bootEl.style['opacity'], '0', 'WEB-030: ready ignores optional queued placeholders');
    // Required later batch transition: initializing after all required batches load, then ready
    const queuedBatch = runPlayBoot({ mainMenu: true });
    queuedBatch.pctx.LM.boot.initState = 'running';
    const firstB = queuedBatch.add('https://www.legendmod.ml/LMexpress/engine/a.js');
    const reqPlaceholder: PlayBootScriptTag = { tagName: 'SCRIPT', src: '', async: false, type: 'application/x-lmx-pending', hasAttribute: (k: string) => k === 'data-lmx-script' };
    queuedBatch.pctx.document.scripts.push(reqPlaceholder);
    queuedBatch.fire('load', firstB);
    queuedBatch.dcl();
    queuedBatch.pctx.document.scripts.splice(queuedBatch.pctx.document.scripts.indexOf(reqPlaceholder), 1);
    const secondBatch = queuedBatch.add('https://www.legendmod.ml/LMexpress/engine/b.js');
    queuedBatch.tickInterval();
    assert.equal(queuedBatch.pctx._lmBootStatus!.queued, 0);
    assert.equal(queuedBatch.pctx._lmBootStatus!.pending, 1, 'the inserted batch is discovered');
    queuedBatch.fire('load', secondBatch);
    queuedBatch.tickInterval();
    assert.equal(queuedBatch.pctx._lmBootStatus!.stage, 'initializing', 'all batches inserted and loaded');
    assert.notEqual(queuedBatch.bootEl.style['opacity'], '0', 'not ready before init');
    queuedBatch.pctx.LM.boot.initState = 'ready';
    queuedBatch.tickInterval();
    assert.equal(queuedBatch.pctx._lmBootStatus!.stage, 'ready');

    // WEB-031: late safe terminal readiness recovers from non-fatal stall, whereas fatal failure stays latched
    const lateRecover = runPlayBoot({ mainMenu: false });
    const slowMod = lateRecover.add('https://www.legendmod.ml/LMexpress/engine/a.js');
    lateRecover.dcl();
    lateRecover.tickTimeout();
    assert.equal(lateRecover.pctx._lmBootStatus!.stage, 'stalled', 'WEB-031: initially stalled without menu/loaded module');
    lateRecover.pctx.document.getElementById = (id: string) => (id === 'main-menu' ? {} : null);
    lateRecover.fire('load', slowMod);
    assert.equal(lateRecover.fileEl.textContent, 'a.js …', 'WEB-031: load event while still stalled does not clobber stalled message');
    lateRecover.pctx.LM.boot.initState = 'ready';
    lateRecover.tickInterval();
    assert.equal(lateRecover.pctx._lmBootStatus!.stage, 'ready', 'WEB-031: late terminal readiness clears stalled overlay');
    assert.equal(lateRecover.bootEl.style['opacity'], '0');

    // WEB-031: non-fatal stall that turns fatal later updates UI text and stays latched
    const stallToFatal = runPlayBoot({ mainMenu: false });
    const slowThenFail = stallToFatal.add('https://www.legendmod.ml/LMexpress/engine/latefail.js');
    stallToFatal.dcl();
    stallToFatal.tickTimeout();
    assert.equal(stallToFatal.textEl.textContent, 'Startup did not finish. Reload the page or check browser extensions.');
    stallToFatal.fire('error', slowThenFail);
    stallToFatal.tickInterval();
    assert.equal(stallToFatal.pctx._lmBootStatus!.stage, 'failed');
    assert.equal(stallToFatal.textEl.textContent, '1 files did not load. Check your connection, then reload the page.', 'WEB-031: stall-to-failed updates visible failure message');
    stallToFatal.pctx.document.getElementById = (id: string) => (id === 'main-menu' ? {} : null);
    stallToFatal.pctx.LM.boot.initState = 'ready';
    stallToFatal.tickInterval();
    assert.notEqual(stallToFatal.bootEl.style['opacity'], '0');

    // R02 (execution error during non-fatal stall escalates immediately to stage=failed)
    const stallToExecFail = runPlayBoot({ mainMenu: false });
    const slowThenExecErr = stallToExecFail.add('https://www.legendmod.ml/LMexpress/engine/lateexec.js');
    stallToExecFail.dcl();
    stallToExecFail.tickTimeout();
    assert.equal(stallToExecFail.pctx._lmBootStatus!.stage, 'stalled');
    stallToExecFail.executionError(slowThenExecErr.src);
    assert.equal(stallToExecFail.pctx._lmBootStatus!.stage, 'failed', 'R02: execution error during stall transitions stage to failed immediately');
    assert.equal(stallToExecFail.pctx._lmBootStatus!.executionFailed, 1);

    const fatalStuck = runPlayBoot({ mainMenu: false });
    fatalStuck.fire('error', 'https://www.legendmod.ml/LMexpress/engine/fail.js', false);
    fatalStuck.dcl();
    fatalStuck.tickTimeout();
    assert.equal(fatalStuck.pctx._lmBootStatus!.stage, 'failed');
    fatalStuck.pctx.document.getElementById = (id: string) => (id === 'main-menu' ? {} : null);
    fatalStuck.pctx.LM.boot.initState = 'ready';
    fatalStuck.tickInterval();
    assert.notEqual(fatalStuck.bootEl.style['opacity'], '0', 'WEB-031: fatal failure never auto-hides on partial readiness');

    // #264 / 195871b69ff1: missed script load events (0 loaded, all pending) must not stall once engine boot & menu are verified ready
    const missedLoads = runPlayBoot({ mainMenu: true });
    missedLoads.add('https://www.legendmod.ml/LMexpress/engine/core/world/standby-server.js');
    missedLoads.add('https://www.legendmod.ml/LMexpress/modules/boot/init.js');
    missedLoads.pctx.LM.boot.initState = 'ready';
    missedLoads.dcl();
    missedLoads.tickInterval();
    assert.notEqual(missedLoads.bootEl.style['opacity'], '0', 'missed script loads still block before _lmEngineBootReady is verified');
    missedLoads.pctx._lmEngineBootReady = true;
    missedLoads.tickInterval();
    assert.equal(missedLoads.pctx._lmBootStatus!.stage, 'ready', '195871b69ff1: verified _lmEngineBootReady + ready initState + main-menu clears missed-load boot overlay');
    assert.equal(missedLoads.pctx._lmBootStatus!.reason, '');
    assert.equal(missedLoads.bootEl.style['opacity'], '0');
    /* the loading text in the saved language (1-16, the Choose Language list), else the browser's, else English;
     * the texts are the generated table the page serves */
    const textCtx = vm.createContext({});
    vm.runInContext(bootCode[0].code, textCtx);
    const texts = vm.runInContext('_lmBootLoadingTexts', textCtx) as string[];
    assert.equal(texts.length, 16);
    const messages = vm.runInContext('_lmBootMessages', textCtx) as Record<string, string[]>;
    assert.equal(Object.keys(messages).length, 12);
    for (const row of Object.values(messages)) assert(row.length === 16 && row.every(Boolean));
    for (let n = 1; n <= 16; n++) {
        const saved = runPlayBoot({ lang: String(n), browserLang: 'el-GR' });
        assert.equal(saved.textEl.textContent, texts[n - 1], 'saved language ' + n);
        assert.equal(saved.pctx._lmBootLang, n);
        assert.equal(saved.textEl.dir, n === 6 ? 'rtl' : undefined, 'text direction of language ' + n);
        assert.equal(saved.bootEl.dir, n === 6 ? 'rtl' : 'ltr');
        assert(saved.bootRows.get('#lm-boot-pending-heading')!.textContent.startsWith(messages['boot.resourcesWaiting'][n - 1]));
        const local = saved.add('https://www.legendmod.ml/LMexpress/engine/lang-test.js');
        saved.tickInterval();
        assert.equal(saved.bootRows.get('#lm-boot-pending-0-state')!.textContent, messages['boot.resourcePending'][n - 1]);
        saved.fire('load', local);
        assert.equal(saved.bootRows.get('#lm-boot-recent-0-state')!.textContent, messages['boot.resourceLoaded'][n - 1]);
        saved.tickTimeout();
        assert.equal(saved.textEl.textContent, messages['boot.stalled'][n - 1]);
        assert.equal(saved.button()!.textContent, messages['boot.reload'][n - 1]);
    }
    const invalid = runPlayBoot({ lang: '17', browserLang: 'el-GR' });
    assert.equal(invalid.pctx._lmBootLang, 2, 'invalid saved language: the browser language');
    assert.equal(invalid.textEl.textContent, texts[1]);
    const unknown = runPlayBoot({ browserLang: 'xx-YY' });
    assert.equal(unknown.pctx._lmBootLang, 1, 'unknown browser language: English');
    assert.equal(unknown.textEl.textContent, texts[0]);
    console.log('ok boot: required-module barrier and play.html giveUp/DOM guards');
}

interface CoordTag {
    src: string;
    charset: string;
    async: boolean;
    attrs: Record<string, string>;
    setAttribute(k: string, v: string): void;
    removeAttribute(k: string): void;
    hasAttribute(k: string): boolean;
    addEventListener(t: string, fn: (e: { type: string }) => void): void;
    removeEventListener(t: string, fn: (e: { type: string }) => void): void;
    fire(t: string): void;
}
interface CoordCtx extends vm.Context {
    URL: typeof URL;
    location: { href: string };
    document: {
        currentScript: null;
        scripts: CoordTag[];
        head: { appendChild(el: CoordTag): void };
        createElement(): CoordTag;
        documentElement: Record<string, unknown>;
        dispatchEvent?: () => void;
        querySelectorAll(): CoordTag[];
    };
    localStorage: { removeItem(): void };
    LM: { boot: { requiredFailed?: string; initState: string } };
    window: CoordCtx;
    _tags: CoordTag[];
    _lmEngineBootReady?: boolean;
    _lmStaticInitPending?: boolean;
    _lmMaster_config?: boolean;
    _lmMaster_client?: boolean;
    _lmMaster_oauth?: boolean;
    _lmMasterBootReady?: boolean;
    _realStarts?: number;
    _lmBootStatus?: { stage: string; failed: number; executionFailed: number; optionalFailed: number } | undefined;
    init?: (() => void) & { _lmStub?: boolean; _lmStubFailed?: boolean };
    Event?: (this: { type: string }, name: string) => void;
    console?: { error(): void; warn(): void; log(): void };
}

/* AE / AG / AH2: core inventory readiness, degraded skinresolver preservation, and coordinated engine/master startup */
function verifyStartupCoordination(): void {
    const flSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/loader/feature-loaders.js'), 'utf8').replace(/\r\n/g, '\n');
    const engSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/ogario.v4.js'), 'utf8').replace(/\r\n/g, '\n');
    const mSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/ogario.v4.master.js'), 'utf8').replace(/\r\n/g, '\n');
    const stSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/ogario.v4.static.js'), 'utf8').replace(/\r\n/g, '\n');
    const ciSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/boot/core-init.js'), 'utf8').replace(/\r\n/g, '\n');

    /* Extract MODULES flags cleanly from ogario.v4.js */
    const flags = [...engSrc.matchAll(/\['(_lmCore_[a-z0-9_]+)', '([a-z0-9_-]+\/[a-z0-9_-]+\.js)'\]/g)].map((m) => [m[1], m[2]]);
    assert(flags.length >= 50, 'ogario.v4.js MODULES parsed');
    const preceding = flags.slice(0, -1);

    function baseCtx(): CoordCtx {
        const scripts: CoordTag[] = [];
        const tags: CoordTag[] = [];
        const makeTag = (): CoordTag => {
            const ls: Record<string, Array<(e: { type: string }) => void>> = {};
            return {
                src: '',
                charset: '',
                async: false,
                attrs: {},
                setAttribute(k, v) { this.attrs[k] = v; },
                removeAttribute(k) { delete this.attrs[k]; },
                hasAttribute(k) { return k in this.attrs; },
                addEventListener(t, fn) { (ls[t] = ls[t] || []).push(fn); },
                removeEventListener(t, fn) { if (ls[t]) ls[t] = ls[t].filter((f) => f !== fn); },
                fire(t) { (ls[t] || []).slice().forEach((f) => f({ type: t })); }
            };
        };
        const ctx = {
            URL,
            location: { href: 'https://www.legendmod.ml/play.html' },
            document: {
                currentScript: null,
                scripts,
                head: { appendChild(el: CoordTag) { tags.push(el); scripts.push(el); } },
                createElement: makeTag,
                documentElement: {},
                querySelectorAll: () => []
            },
            localStorage: { removeItem() { } },
            LM: { boot: { initState: 'waiting' } }
        } as unknown as CoordCtx;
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
    coord.Event = function Event(this: { type: string }, name: string) { this.type = name; };
    coord.document.dispatchEvent = function () { };
    for (const [f] of preceding) coord[f] = true;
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
    coord._lmMaster_client = true;
    clientTag.fire('load');
    assert.equal(coord._realStarts, undefined, 'still waits for master-oauth');
    coord._lmMaster_oauth = true;
    oauthTag.fire('load');
    assert.equal(coord._lmMasterBootReady, true);
    assert.equal(coord._lmStaticInitPending, false);
    assert.equal(coord._realStarts, 1, 'coordinated engine startup ran exactly once');

    /* Legacy caller without modular master markers still starts on engine readiness */
    const legacy = baseCtx();
    legacy.Event = function Event(this: { type: string }, name: string) { this.type = name; };
    legacy.document.dispatchEvent = function () { };
    for (const [f] of preceding) legacy[f] = true;
    vm.runInNewContext(ciGuard.replace('window._lmEngineProjectStarted = true;', 'window._lmEngineProjectStarted = true; window._realStarts = (window._realStarts || 0) + 1;'), legacy);
    vm.runInNewContext(flSrc, legacy);
    vm.runInNewContext(stSrc, legacy);
    assert.equal(legacy._realStarts, 1, 'legacy master-less startup preserved');

    /* #81 c13: loaders and master-oauth honor _lmBootStatus failure/stall while preserving optional failures and legacy callers */
    const lmxSrc = fs.readFileSync(path.join(root, 'LMexpress/LMexpress.js'), 'utf8').replace(/\r\n/g, '\n');
    const moSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/master/master-oauth.js'), 'utf8').replace(/\r\n/g, '\n');
    const bootCases: Array<[string, { stage: string; failed: number; executionFailed: number; optionalFailed: number } | undefined, boolean]> = [
        ['executionFailed=1', { stage: 'loading', failed: 0, executionFailed: 1, optionalFailed: 0 }, false],
        ['failed=1', { stage: 'loading', failed: 1, executionFailed: 0, optionalFailed: 0 }, false],
        ['stage=stalled', { stage: 'stalled', failed: 0, executionFailed: 0, optionalFailed: 0 }, false],
        ['stage=failed', { stage: 'failed', failed: 0, executionFailed: 0, optionalFailed: 0 }, false],
        ['optionalFailed=1', { stage: 'loading', failed: 0, executionFailed: 0, optionalFailed: 1 }, true],
        ['no _lmBootStatus', undefined, true]
    ];
    for (const [label, bs, shouldAllow] of bootCases) {
        for (const [fname, fsrc] of [['LMexpress.js', lmxSrc], ['ogario.v4.js', engSrc], ['ogario.v4.master.js', mSrc], ['feature-loaders.js', flSrc]] as const) {
            const c = baseCtx();
            c.console = { error() { }, warn() { }, log() { } };
            c._lmBootStatus = bs;
            c.init = Object.assign(function () { }, { _lmStub: true });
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
        const moCtx: vm.Context & {
            window: unknown;
            _lmMasterBootReady?: boolean;
            LM: { boot: { initState: string } };
        } = {
            window: null,
            console: { error() { }, warn() { }, log() { } },
            _lmMaster_config: true,
            _lmMaster_client: true,
            _lmBootStatus: bs,
            LM: { boot: { initState: 'waiting' } },
            LMagarioheaders: {},
            localStorage: { getItem: (k: string) => { if (k === 'storeObjectInfo') moRestores++; return null; }, setItem() { } },
            options: { loginIntent: '1', context: 'facebook' },
            setLevelProgressBar() { },
            _lmSetProfileName() { },
            _lmRememberMonitorProfile() { },
            _lmLoginSdkMissing() { },
            _lmUseGis: () => false,
            $: () => jqEl,
            setTimeout: () => 1,
            clearTimeout() { },
            document: { readyState: 'complete', addEventListener() { } }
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
    const ts = sourceAst.loadCompiler();
    const initSrc = compileClassic(ts, fs.readFileSync(path.join(root, 'LMexpress/modules/boot/init.ts'), 'utf8'), 'LMexpress/modules/boot/init.ts').replace(/\r\n/g, '\n');
    const ovSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/render/render-2d-overlays.js'), 'utf8').replace(/\r\n/g, '\n');
    const wgSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/render/render-scene-gate.js'), 'utf8').replace(/\r\n/g, '\n');
    const inSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/input/input-handlers.js'), 'utf8').replace(/\r\n/g, '\n');
    /* LM.init: world-init.js, the last #80 C1 slice of world-cell-updates.js */
    const wcSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/world-init.js'), 'utf8').replace(/\r\n/g, '\n');

    /* 1) AJ: setCanvas null 2D ctx guard + drawRender.init state machine */
    const sfWg = sourceAst.sourceAst(ts, wgSrc, 'render-scene-gate.js');
    const setCanvasText = sourceAst.slice(sfWg, sourceAst.unique(sourceAst.all(ts, sfWg, n => ts.isMethodDeclaration(n) && sourceAst.ident(ts, n.name, 'setCanvas')), 'setCanvas'));
    const sfOv = sourceAst.sourceAst(ts, ovSrc, 'render-2d-overlays.js');
    const drInitText = sourceAst.slice(sfOv, sourceAst.unique(sourceAst.all(ts, sfOv, n => ts.isMethodDeclaration(n) && sourceAst.ident(ts, n.name, 'init')), 'drawRender.init'));
    /* init asks for the first frame through the game loop's only scheduler (one pending frame) */
    const drSchedText = sourceAst.slice(sfOv, sourceAst.unique(sourceAst.all(ts, sfOv, n => ts.isMethodDeclaration(n) && sourceAst.ident(ts, n.name, '_lmScheduleFrame')), 'drawRender._lmScheduleFrame'));
    let wgGlCalls = 0, rafCalls = 0, visCalls = 0, warns = 0;
    interface RenderObj {
        init(): void;
        initWebGL(): void;
        resizeCanvas(): void;
        preDrawPellet(): void;
        preDrawIndicator(): void;
        setCanvas(): void;
        _lmRenderInitState?: string | undefined;
        _lmRafPending?: boolean;
        canvas?: unknown;
        ctx?: unknown;
        pellet?: unknown;
        indicator?: unknown;
    }
    const renderEnv: vm.Context & { window: unknown; drawRender: RenderObj | null; requestAnimationFrame?: () => void } = {
        window: null,
        console: { warn() { warns++; } },
        document: {
            getElementById: () => ({ getContext: () => null }),
            addEventListener: () => { visCalls++; }
        },
        drawRender: null
    };
    renderEnv.window = renderEnv;
    renderEnv.requestAnimationFrame = () => { rafCalls++; };
    const drObj = vm.runInNewContext('({' + setCanvasText + ',\n' + drInitText + ',\n' + drSchedText + ', initWebGL(){}, resizeCanvas(){}, preDrawPellet(){ this.pellet = {ok:1}; }, preDrawIndicator(){ this.indicator = {ok:1}; } })', renderEnv) as RenderObj;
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
    (renderEnv['document'] as { addEventListener: () => void }).addEventListener = () => { throw new Error('vis'); };
    drObj.init();
    assert.equal(drObj._lmRenderInitState, 'scheduled');
    assert.equal(drObj.pellet, null, 'AJ: failed preDrawPellet clears stale pellet');
    assert.equal(drObj.indicator, null, 'AJ: failed preDrawIndicator clears stale indicator');
    assert.equal(rafCalls, 1);
    assert.equal(drObj._lmRafPending, true, 'AJ: init leaves one frame pending');
    drObj.init();
    assert.equal(rafCalls, 1, 'AJ: repeated init does not schedule duplicate RAF');

    /* 2) AK1 + AK2: _lmInitInputHandlers & LM.init failure/reentry ownership */
    const inCtx: vm.Context & {
        window: unknown;
        _lmInitInputHandlers?: () => void;
        _lmInputHandlersBound?: boolean;
    } = {
        window: null,
        addEventListener() { },
        location: { pathname: '/' },
        document: { addEventListener() { } },
        _lmReleaseHeldInputs() { },
        _lmNoNav: () => false,
        _lmIsHkField: () => false,
        _lmMousePress: {},
        spectateBlind() { throw new Error('blind boom'); },
        changeUrl() { },
        drawRender: { resizeCanvas() { } },
        ogarhusettings() { }
    };
    inCtx.window = inCtx;
    const inInitBlock = inSrc.slice(inSrc.indexOf("    /** @type {'idle'"), inSrc.indexOf('\n    window.changeHistory'));
    vm.runInNewContext(inInitBlock, inCtx);
    assert.throws(() => inCtx._lmInitInputHandlers!(), /blind boom/);
    assert(!inCtx._lmInputHandlersBound, 'AK1: failed _lmInitInputHandlers leaves bound flag false');
    assert.throws(() => inCtx._lmInitInputHandlers!(), /already failed/);

    const sfWc = sourceAst.sourceAst(ts, wcSrc, 'world-init.js');
    const wcInitText = sourceAst.slice(sfWc, sourceAst.unique(sourceAst.all(ts, sfWc, n => ts.isMethodDeclaration(n) && sourceAst.ident(ts, n.name, 'init')), 'LM.init'));
    let nextTimerId = 1;
    const clearedTimers: number[] = [], addedTimers: string[] = [];
    /* PERF-09: the cursor is an entry of the shared 40 ms run (spect/net-tick.js lmNetTick) */
    const wcDocListeners: Record<string, () => void> = {};
    const wcDoc = { body: {}, hidden: false, addEventListener(type: string, fn: () => void) { wcDocListeners[type] = fn; } };
    const wcEnv: vm.Context & { window: unknown; master?: { clientVersion: number } } = {
        window: null,
        addEventListener() { },
        navigator: { userAgent: 'Chrome' },
        document: wcDoc,
        lmNetTick: {
            RANK_MAIN: 0,
            add: (_fn: () => void, every: number, rank: number) => { addedTimers.push(every + '@' + rank); return nextTimerId++; },
            remove: (id: number | null) => { if (id) clearedTimers.push(id); }
        }
    };
    wcEnv.window = wcEnv;
    wcEnv.master = { clientVersion: 1 };
    const wcObj = vm.runInNewContext('({' + wcInitText + ', setZoom(){}, setClientVersion(){ throw new Error("ver boom"); }, ' +
        'released: [], releaseScanTrickInput(){ this.released.push("scan"); }, stopLineSplit(){ this.released.push("line"); } })', wcEnv) as
        { init(): void; _lmCursorInitState?: string; released: string[]; _lmPointerOut?: boolean };
    assert.throws(() => wcObj.init(), /ver boom/);
    /* #233 DLM-08: the page hidden without a blur releases the Scan Trick input and the line split as a blur does */
    const wcVis = wcDocListeners['visibilitychange'];
    assert(typeof wcVis === 'function', 'DLM-08: LM.init listens for the page being hidden');
    wcVis!();
    assert.equal(wcObj.released.join(','), '', 'DLM-08: a page shown again releases nothing');
    wcDoc.hidden = true;
    wcVis!();
    assert.equal(wcObj.released.join(',') + '/' + wcObj._lmPointerOut, 'scan,line/true', 'DLM-08: the page hidden releases the Scan Trick input and the line split, the pointer counts as out');
    assert.equal(wcObj._lmCursorInitState, 'failed');
    assert.equal(addedTimers.join(','), '40@0', 'PERF-09: LM.init adds its cursor to the shared run, every 40 ms, first (rank 0)');
    assert.equal(clearedTimers.join(','), '1', 'AK2: failed LM.init cleans its newly allocated 40ms timer');
    assert.throws(() => wcObj.init(), /already failed/);

    /* #233 (owner 2026-12-14: "fix the firefox mouse wheel zoom we have"): the real setZoom / _lmWheelSteps. Chrome/Edge
     * (wheelDelta) keep the old expression exactly; Firefox's DOMMouseScroll counted lines (3 a notch), so one notch zoomed
     * by the cube of Chrome's step: now one notch is one step; a standard wheel event counts pixels (100 a notch), lines
     * (3) and pages (1); trackpad pixel deltas stay small; the phones' and gamepad's synthetic events carry notches. */
    const wheelText = ['setZoom', '_lmWheelSteps'].map((name) => sourceAst.slice(sfWc, sourceAst.unique(sourceAst.all(ts, sfWc, n => ts.isMethodDeclaration(n) && sourceAst.ident(ts, n.name, name)), 'LM.' + name))).join(', ');
    type WheelObj = { zoomValue: number; setZoom(e: object): void; _lmWheelSteps(e: object): number };
    const zm = vm.runInNewContext('({' + wheelText + ', zoomValue: 1, viewScale: 1 })', { defaultmapsettings: { zoomSpeedValue2: -0.13 } }) as WheelObj;
    type OldWheel = { type: string; isTrusted: boolean; wheelDelta?: number; detail?: number; deltaMode?: number; deltaY?: number };
    const oldSteps = (e: OldWheel): number => Number(e.wheelDelta) / -120 || e.detail || 0;
    const chromeEvents: OldWheel[] = [[-120, 0], [120, 0], [-240, 0], [-3, 0], [0, 0], [0, -1], [7.5, 1], [-150, 0]].map(([wd, det]) =>
        ({ type: 'mousewheel', isTrusted: true, wheelDelta: wd!, detail: det!, deltaMode: 0, deltaY: -wd! / 1.2 }));
    chromeEvents.push({ type: 'wheel', isTrusted: true, wheelDelta: -120, detail: 0, deltaMode: 0, deltaY: 100 });
    chromeEvents.push({ type: 'mousewheel', isTrusted: false, wheelDelta: -30, detail: 1, deltaMode: 0, deltaY: 30 });
    assert.equal(chromeEvents.filter((e) => !Object.is(zm._lmWheelSteps(e), oldSteps(e))).length, 0, 'wheel: Chrome/Edge (wheelDelta) steps are exactly the old expression');
    const steps = (e: OldWheel): number => zm._lmWheelSteps(e);
    const ff = (detail: number, trusted = true): OldWheel => ({ type: 'DOMMouseScroll', isTrusted: trusted, detail: detail });
    const wh = (mode: number, dy: number): OldWheel => ({ type: 'wheel', isTrusted: true, deltaMode: mode, deltaY: dy });
    assert.deepEqual([steps(ff(3)), steps(ff(-3)), steps(ff(6)), steps(ff(32768)), steps(ff(-32768)), steps(ff(1))], [1, -1, 2, 1, -1, 1 / 3],
        'wheel: Firefox DOMMouseScroll counts 3 lines a notch, a page step as one notch, one trackpad line a third');
    assert.deepEqual([steps(ff(0.25, false)), steps(ff(-0.5, false))], [0.25, -0.5], 'wheel: the phones\' and gamepad\'s synthetic DOMMouseScroll already carry notches');
    assert.deepEqual([steps(wh(0, 100)), steps(wh(0, -100)), steps(wh(0, 4)), steps(wh(1, 3)), steps(wh(1, -3)), steps(wh(2, 1)), steps(wh(2, -1))], [1, -1, 0.04, 1, -1, 1, -1],
        'wheel: a standard wheel event: deltaMode 0 pixels (100 a notch, a trackpad\'s 4 px a small step), 1 lines (3), 2 pages (1)');
    const zoomAfter = (e: OldWheel): number => { zm.zoomValue = 1; zm.setZoom(e); return zm.zoomValue; };
    const chromeNotch = zoomAfter({ type: 'mousewheel', isTrusted: true, wheelDelta: -120, detail: 0 });
    assert.equal(chromeNotch, Math.pow(-0.13 + 1, 1),'wheel: a Chrome notch zooms by one step of "Zoom speed"');
    assert.deepEqual([zoomAfter(ff(3)), zoomAfter(wh(0, 100)), zoomAfter(wh(1, 3)), zoomAfter(wh(2, 1))], [chromeNotch, chromeNotch, chromeNotch, chromeNotch],
        'wheel: one Firefox notch (DOMMouseScroll or wheel in pixels, lines or pages) zooms as one Chrome notch (was 0.87^3)');
    /* one listener per browser: Chrome/Edge the body's onmousewheel, Firefox DOMMouseScroll on the document */
    assert(typeof (wcDoc.body as { onmousewheel?: unknown }).onmousewheel === 'function' && !wcDocListeners['DOMMouseScroll'], 'wheel: Chrome binds onmousewheel only');
    const ffListeners: Record<string, (e: object) => void> = {};
    const ffDoc = { body: {} as { onmousewheel?: unknown }, hidden: false, addEventListener(type: string, fn: (e: object) => void) { ffListeners[type] = fn; } };
    const ffEnv: vm.Context = { window: null, addEventListener() { }, navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; rv:133.0) Gecko/20100101 Firefox/133.0' }, document: ffDoc,
        lmNetTick: { RANK_MAIN: 0, add: () => 1, remove() { } }, master: { clientVersion: 1 }, defaultmapsettings: { zoomSpeedValue2: -0.13 } };
    ffEnv['window'] = ffEnv;
    const ffObj = vm.runInNewContext('({' + wcInitText + ', ' + wheelText + ', zoomValue: 1, viewScale: 1, setClientVersion(){ throw new Error("ver boom"); }, releaseScanTrickInput(){}, stopLineSplit(){} })', ffEnv) as WheelObj & { init(): void };
    assert.throws(() => ffObj.init(), /ver boom/);
    assert(typeof ffListeners['DOMMouseScroll'] === 'function' && ffDoc.body.onmousewheel === undefined, 'wheel: Firefox binds DOMMouseScroll only');
    ffListeners['DOMMouseScroll']!(ff(3));
    assert.equal(ffObj.zoomValue, chromeNotch, 'wheel: a Firefox notch through LM.init\'s own listener zooms one step');

    /* 3) AI + AK3 + AL1 + AL3: core-init essential short-circuit & modules/boot/init.js coordination */
    const pipeLogs: string[] = [];
    interface PipeCtx extends vm.Context {
        window: PipeCtx;
        legendmod?: PipeCtx['LM'];
            LM: {
                boot: {
                    initState: string;
                    initError?: string;
                    buildDom?: () => void;
                    bindEvents?: () => void;
                    runImmediateStartup?: () => void;
                };
                init(): void;
                _lmCursorInitState?: string | undefined;
            };
            _lmEngineBootReady?: boolean;
            _lmStaticInitPending?: boolean;
            _lmInitInputHandlers?: () => void;
            _lmInputHandlersBound?: boolean;
            init?: (v: string) => void;
            thelegendmodproject?: () => void;
            runImmediateStartup?: (() => void) | undefined;
            loadericon?: () => void;
        }
    const pipeCtx = {
        window: null,
        console: { error() { }, warn() { } },
        Event: function Event(this: { type: string }, name: string) { this.type = name; },
        LM: { boot: { initState: 'waiting' }, _lmCursorInitState: undefined as string | undefined, init() { pipeLogs.push('LM'); this._lmCursorInitState = 'bound'; } },
        Settings: { init() { pipeLogs.push('Settings'); } },
        application: {
            init() { pipeLogs.push('appInit'); },
            getDefaultSettings() { pipeLogs.push('appDef'); },
            connect() { pipeLogs.push('appConn'); }
        },
        hotkeysSetup: { init() { pipeLogs.push('hk'); } },
        drawRender: { init() { pipeLogs.push('draw'); } }, /* omits _lmRenderInitState -> fails postcondition */
        ogarhusettings() { pipeLogs.push('after'); },
        document: {
            documentElement: {},
            listeners: {} as Record<string, Array<(ev: { type: string }) => void>>,
            getElementById: (id: string) => (id === 'message-box' ? {} : null),
            addEventListener(t: string, fn: (ev: { type: string }) => void) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
            removeEventListener(t: string, fn: (ev: { type: string }) => void) { if (this.listeners[t]) this.listeners[t] = this.listeners[t].filter(f => f !== fn); },
            dispatchEvent(ev: { type: string }) { (this.listeners[ev.type] || []).slice().forEach(f => f(ev)); }
        },
        setTimeout() { return 1; },
        clearTimeout() { },
        setInterval() { return 1; },
        $: () => ({ val: () => '', change() { }, hide() { }, children: () => ({ show() { } }), text() { }, blur() { }, click() { }, css() { }, tooltip() { } }),
        jQuery: {},
        localStorage: { getItem: () => null, setItem() { } }
    } as unknown as PipeCtx;
    pipeCtx.window = pipeCtx;
    pipeCtx.legendmod = pipeCtx.LM;
    pipeCtx._lmEngineBootReady = true;
    pipeCtx._lmStaticInitPending = true;
    pipeCtx._lmInitInputHandlers = () => { pipeLogs.push('input'); pipeCtx._lmInputHandlersBound = true; };
    const domBuilds: string[] = [];
    pipeCtx.LM.boot.buildDom = () => { domBuilds.push('dom'); };
    pipeCtx.LM.boot.bindEvents = () => { domBuilds.push('bind'); };
    vm.runInNewContext(initSrc, pipeCtx);
    pipeCtx.init!('1.9');
    assert.equal(pipeCtx.LM.boot.initState, 'waiting', 'AI: init waits while _lmStaticInitPending is true');
    assert.equal(domBuilds.length, 0);
    vm.runInNewContext(ciSrc.slice(ciSrc.indexOf('window.thelegendmodproject = function'), ciSrc.lastIndexOf('window._lmCore_core_init')), pipeCtx);
    pipeCtx.thelegendmodproject!();
    assert.equal(pipeCtx._lmStaticInitPending, false, 'AL1: finally settles _lmStaticInitPending on essential failure');
    assert.equal(pipeCtx.LM.boot.initState, 'failed', 'AK3/AL1: essential drawRender marker failure sets boot.initState=failed');
    assert(/drawRender\.init/.test(pipeCtx.LM.boot.initError || ''), 'diagnostic names failed essential step');
    assert(!pipeLogs.includes('after'), 'AL1: essential failure short-circuits later pipeline steps');
    assert.equal(domBuilds.length, 0, 'AK4: settled failed engine never runs initializeLM');
    pipeCtx.runImmediateStartup = pipeCtx.LM.boot.runImmediateStartup;
    pipeCtx.loadericon = () => { pipeLogs.push('immed'); };
    pipeCtx.runImmediateStartup!();
    assert(!pipeLogs.includes('immed'), 'AL3: runImmediateStartup aborts when engineFailed()');
    {
        /* #121 M2: startLM hands the boot screen its hide as soon as init is ready (once; the screen
         * checks its own conditions); a throwing hide does not fail the init */
        const hides: string[] = [];
        const readyBoot: { initState?: string; buildDom(): void; bindEvents(): void } = { buildDom() { }, bindEvents() { } };
        const readyCtx: { window: unknown; init?: (v: string) => void; [k: string]: unknown } = {
            window: null,
            console: { error() { }, warn() { }, log() { } },
            LM: { boot: readyBoot },
            document: pipeCtx['document'],
            setTimeout() { return 1; },
            clearTimeout() { },
            $: pipeCtx['$'],
            jQuery: {},
            localStorage: { getItem: () => null, setItem() { } },
            _lmBootHide() { hides.push(readyBoot.initState || ''); throw new Error('hide'); }
        };
        readyCtx.window = readyCtx;
        vm.runInNewContext(initSrc, readyCtx);
        readyCtx.init!('1.9');
        assert.equal(readyBoot.initState, 'ready', '#121 M2: init reaches ready with a throwing boot screen hide');
        assert.deepEqual(hides, ['ready'], '#121 M2: the boot screen hide runs once, after initState is ready');
    }

    {
        /* #253 A3-06: a failed application.init (its own state 'failed': reload required) fails the boot and stops the
         * pipeline (the old step logged it and went on to engine-ready over a half-built menu); a theme failure
         * (Settings.init) and a connect failure stay optional */
        const runPipe = (fail: 'app' | 'settings' | 'connect') => {
            const steps: string[] = [];
            const app: { _lmAppInitState?: string; init(): void; getDefaultSettings(): void; connect(): void } = {
                init() { steps.push('appInit'); if (fail === 'app') { this._lmAppInitState = 'failed'; throw new Error('menu'); } this._lmAppInitState = 'complete'; },
                getDefaultSettings() { steps.push('appDef'); },
                connect() { steps.push('appConn'); if (fail === 'connect') throw new Error('net'); }
            };
            const c: Record<string, unknown> = {
                console: { error() { }, warn() { } }, performance: { mark() { } },
                LM: { boot: { initState: 'waiting' } as { initState: string; initError?: string }, init() { steps.push('LM'); (this as { _lmCursorInitState?: string })._lmCursorInitState = 'bound'; } },
                Settings: { init() { steps.push('Settings'); if (fail === 'settings') throw new Error('theme'); } },
                application: app,
                hotkeysSetup: { init() { steps.push('hk'); } },
                drawRender: { init() { steps.push('draw'); (this as { _lmRenderInitState?: string })._lmRenderInitState = 'scheduled'; } },
                ogarhusettings() { steps.push('after'); },
                setInterval() { return 1; }, setTimeout() { return 1; }, clearTimeout() { },
                _lmEngineBootReady: true,
                _lmInitInputHandlers() { c['_lmInputHandlersBound'] = true; },
                document: pipeCtx['document'], $: pipeCtx['$']
            };
            c['window'] = c;
            c['legendmod'] = c['LM'];
            vm.runInNewContext(ciSrc.slice(ciSrc.indexOf('window.thelegendmodproject = function'), ciSrc.lastIndexOf('window._lmCore_core_init')), c);
            (c['thelegendmodproject'] as () => void)();
            return { steps, boot: (c['LM'] as { boot: { initState: string; initError?: string } }).boot };
        };
        const appFail = runPipe('app'), themeFail = runPipe('settings'), netFail = runPipe('connect');
        assert.equal(appFail.boot.initState, 'failed', '#253 A3-06: a failed application.init fails the boot');
        assert(/application\.init/.test(appFail.boot.initError || ''), '#253 A3-06: the boot error names application.init');
        assert.deepEqual(appFail.steps, ['Settings', 'appInit'], '#253 A3-06: nothing runs after a failed application.init');
        assert(themeFail.boot.initState !== 'failed' && themeFail.steps.indexOf('after') >= 0, '#253 A3-06: a theme failure stays optional');
        assert(netFail.boot.initState !== 'failed' && netFail.steps.indexOf('after') >= 0, '#253 A3-06: a connect failure stays optional');
        console.log('ok   #253 A3-06: a failed application.init fails the boot and stops the pipeline; Settings.init and application.connect failures stay optional');
    }

    /* 4) AM2/AO3: application.init one-shot guard, atomic timer rollback, uploader/sound isolation */
    /* app-chat-upload.js and the owners split out of it (#80 E2: the sounds in app-audio.js, init in app-skin-upload.js) */
    const chatUploadSrc = ['app-chat-upload', 'app-audio', 'app-targeting', 'app-skin-upload'].map((n) => fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/' + n + '.js'), 'utf8').replace(/\r\n/g, '\n')).join('\n');
    let nextAppTid = 10;
    const clearedAppTids: number[] = [];
    const appCtx: vm.Context & { window: unknown } = {
        window: null,
        console: { warn() { } },
        document: { hidden: false },
        ogario: {},
        defaultmapsettings: {},
        Settings: { setTheme() { } },
        $: () => ({ show() { } }),
        setInterval(_fn: unknown, ms: number) {
            if (ms === 1000) throw new Error('timer 3 boom');
            return nextAppTid++;
        },
        clearInterval(id: number) { clearedAppTids.push(id); }
    };
    appCtx.window = appCtx;
    const initSliceStart = chatUploadSrc.indexOf('        preloadChatSounds() {');
    const preEnd = chatUploadSrc.indexOf('        _lmOptSoundUrls:', initSliceStart);
    const initFnAt = chatUploadSrc.indexOf('        init() {', preEnd);
    const initFnEnd = chatUploadSrc.indexOf('\n    });\n    Object.defineProperty(application', initFnAt);
    const appObj = vm.runInNewContext('({' + chatUploadSrc.slice(initSliceStart, preEnd) + '\n' + chatUploadSrc.slice(initFnAt, initFnEnd) +
        ', updateInterval: 1000, setupSkinUploadInterface() { throw new Error("up"); }, setMessageSound() { throw new Error("m"); }, setCommandSound() { this.cs = 1; }, setvirusSound() {}, _lmLoadOptSounds() {}, setChatSoundsBtn() { throw new Error("btn"); }' +
        ', loadSettings() {}, loadProfiles() {}, setLang() {}, setMenu() {}, setUI() {}, setShowQuickMenu() {}, syncQuickPanels() {}, setShowSkinsPanel() {}, setProfile() {}, setMainButtons() {}, setStreamMode() {}, setHideSkinUrl() {}, setMiniMap() {}, setAutoResp() {}, setDisableChat() {}, setShowChatBox() {}, setTop5() {}, setShowEverything() {}, setTargetingHUD() {}, displayTime() {}, setCenteredLb() {}, setVanillaSkins() {}, setTweenMaxEffect() {}, displayStats() {}, setBlockPopups() {}, setFBIDs() {}, updateTeamPlayers() {} })', appCtx) as {
        init(): void;
        _lmAppInitState?: string;
        cs?: number;
        _lmIntervalsSet?: boolean;
    };
    assert.throws(() => appObj.init(), /timer 3 boom/);
    assert.equal(appObj._lmAppInitState, 'failed');
    assert.equal(appObj.cs, 1, 'AO3: preloadChatSounds continues after setMessageSound error');
    assert.equal(!appObj._lmIntervalsSet, true, 'AM2: _lmIntervalsSet remains unset after timer failure');
    assert.equal(clearedAppTids.join(','), '10,11', 'AM2: partial interval allocation cleaned up');
    assert.throws(() => appObj.init(), /already failed/);

    /* 5) AM4 + AP + AQ + AR5: hotkeysSetup.init load/menu split, server-search explicit empty token, auto-join & init cancel */
    const hkSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/input/hotkeys-setup.js'), 'utf8').replace(/\r\n/g, '\n');
    const hkInitAt = hkSrc.indexOf('        init() {'), hkInitEnd = hkSrc.indexOf('\n    });\n    window._lmCore_hotkeys_setup', hkInitAt);
    const hkObj = vm.runInNewContext('({' + hkSrc.slice(hkInitAt, hkInitEnd) + ', loadHotkeys() { this.loads = (this.loads || 0) + 1; }, setHotkeysMenu() { this.menus = (this.menus || 0) + 1; throw new Error("menu err"); } })') as {
        init(): void;
        _lmHotkeysInitState?: string;
        loads?: number;
        menus?: number;
    };
    assert.throws(() => hkObj.init(), /menu err/);
    assert.equal(hkObj._lmHotkeysInitState, 'loaded');
    hkObj.init();
    assert.equal(hkObj.loads, 1);
    assert.equal(hkObj.menus, 1, 'AM4: hotkeysSetup.init skips replay once loaded');

    const srvHandlers: Record<string, (ev: unknown, tok: string) => void> = {};
    let curDomTok = 'USER_TYPING';
    const histWrites: string[] = [];
    const srvClients: Array<{ connect(): void; disconnect(): void; isCurrent(): boolean; disc?: boolean; onCloseCallback: (() => void) | null; onDataReady: ((a: number, b: unknown[]) => void) | null }> = [];
    interface SrvCtx extends vm.Context {
        window: SrvCtx;
        LM: {
            server?: {
                whenServerTokenReady(cb: (tok: string) => void): () => void;
                urlIpWhenOpened(): void;
                cancelAddressWaits(): void;
                joinSERVERfindinfo(): void;
            };
        };
        $?: unknown;
        _lmSelectHasValue?: () => boolean;
    }
    const srvCtx = {
        window: null,
        console: { warn() { } },
        document: { documentElement: {}, URL: 'https://www.legendmod.ml/play.html' },
        history: { replaceState: (_a: unknown, _b: unknown, u: string) => histWrites.push(u), pushState: (_a: unknown, _b: unknown, u: string) => histWrites.push(u) },
        location: { pathname: '/', href: 'https://legendmod.ml/' },
        LM: {},
        toastr: { info: () => ({ css() { } }) },
        _lmxE: (k: string) => k,
        xE: (k: string) => k,
        _lmOnLegendWebsite: () => false,
        _lmServerKey,
        setTimeout: () => 1,
        clearTimeout() { },
        $: (sel: string) => ({
            val: (v?: unknown) => (v === undefined ? (sel === '#server-token' ? curDomTok : (sel === '#gamemode' ? ':ffa' : (sel === '#region' ? 'EU-London' : ''))) : undefined),
            on(ev: string, fn: (ev: unknown, tok: string) => void) { srvHandlers[ev] = fn; },
            off(ev: string) { delete srvHandlers[ev]; },
            option() { }
        }),
        getSNEZServers: () => {
            const cl: (typeof srvClients)[number] = {
                connect() { },
                disconnect() { this.disc = true; },
                isCurrent() { return srvClients[srvClients.length - 1] === this; },
                onCloseCallback: null,
                onDataReady: null
            };
            srvClients.push(cl);
            return cl;
        }
    } as unknown as SrvCtx;
    srvCtx.window = srvCtx;
    Object.assign(srvCtx, { getParameterByName: () => null, deleteGamemode() { }, legendmod: { _connectSeq: 1, integrity: true } });
    /* the game mode's writer (world-state.js lmSetGameMode, STATE-5), which server-search.js and auto-join.js call */
    testHelpers.loadNamespace(vm.createContext(srvCtx));
    vm.runInNewContext(sourcePaths.readWorldSetters(root) + fs.readFileSync(path.join(root, 'LMexpress/modules/server/server-search.js'), 'utf8'), srvCtx);
    curDomTok = '';
    const waitTokens: string[] = [];
    const cancelManualWait = srvCtx.LM.server!.whenServerTokenReady((tok) => waitTokens.push(tok));
    curDomTok = 'TYPED_TEXT';
    const readyEv = Object.keys(srvHandlers).find((k) => k.startsWith('lm:serverTokenReady'));
    assert(readyEv, 'AP: token waiter subscribed');
    srvHandlers[readyEv]({}, ''); /* explicit empty emitted token must NOT consume wait with typed DOM text */
    assert.equal(waitTokens.length, 0, 'AP: explicit empty token preserves wait instead of reading typed DOM');
    curDomTok = '';
    srvCtx.LM.server!.urlIpWhenOpened();
    assert.equal(Object.keys(srvHandlers).filter((k) => k.startsWith('lm:serverTokenReady')).length, 2, 'AP: opening wait subscribed independently');
    srvCtx.LM.server!.cancelAddressWaits();
    assert.equal(Object.keys(srvHandlers).filter((k) => k.startsWith('lm:serverTokenReady')).length, 1, 'AP: cancelAddressWaits unsubscribes opening wait without touching unrelated subscribers');
    cancelManualWait();
    assert(!Object.keys(srvHandlers).some((k) => k.startsWith('lm:serverTokenReady')), 'AP: manual wait cancel leaves zero listeners');

    vm.runInNewContext(fs.readFileSync(path.join(root, 'LMexpress/modules/server/auto-join.js'), 'utf8'), srvCtx);
    curDomTok = 'wss://host.test:8080';
    srvCtx.LM.server!.joinSERVERfindinfo();
    curDomTok = 'host.test:8080'; /* codec canonicalization must NOT abort valid lookup (AR5) */
    srvCtx._lmSelectHasValue = () => true;
    srvCtx.$ = (sel: string) => ({ val: () => (sel === '#server-token' ? curDomTok : (sel === '#nick' ? '' : (sel === '#region' ? 'US-Atlanta' : ':ffa'))), length: 0 });
    srvClients[0].onDataReady!(1, [{ nickname: 'other', token: 'host.test:8080', region: 'EU-London', mode: ':ffa' }]);
    assert(histWrites.some((u) => /r=EU-London&m=:ffa/.test(u)), 'AR5: canonicalized token retains valid SNEZ info write');

    console.log('ok boot: core readiness inventory, degraded skinresolver, master/engine coordination, and AI-AR invariants');
}

interface HardeningTag {
    _src: string;
    src: string;
    charset: string;
    async: boolean;
    onload?: () => void;
    addEventListener(t: string, fn: (e: { type: string }) => void): void;
    removeEventListener(t: string, fn: (e: { type: string }) => void): void;
    fire(t: string): void;
    listenerCount(t: string): number;
    remove(): void;
    _throwOnSrc?: unknown;
}
interface HardeningCtx extends vm.Context {
    window: HardeningCtx;
    LM?: { boot: { requiredFailed?: string; initState: string } };
    _lmLoader?: { coreBatchPending: boolean };
    _lmEngineBootReady?: boolean;
    init?: { _lmStubFailed?: boolean };
}

/* #80 AU3/AU4/AV1/AV4/AW2/AW3: overlapping core batch ownership, feature-loader idempotence,
 * LMexpress batch/export checks, PracticeSim readiness gate, and immediate/wait resource cleanup. */
async function verifyBootHardening(): Promise<void> {
    const ts = sourceAst.loadCompiler();

    const engSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/ogario.v4.js'), 'utf8').replace(/\r\n/g, '\n');
    const flSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/loader/feature-loaders.js'), 'utf8').replace(/\r\n/g, '\n');
    const lmxSrc = fs.readFileSync(path.join(root, 'LMexpress/LMexpress.js'), 'utf8').replace(/\r\n/g, '\n');
    const loaderDts = fs.readFileSync(path.join(root, 'developers/types/loader.d.ts'), 'utf8').replace(/\r\n/g, '\n');
    const initSrc = compileClassic(ts, fs.readFileSync(path.join(root, 'LMexpress/modules/boot/init.ts'), 'utf8'), 'LMexpress/modules/boot/init.ts').replace(/\r\n/g, '\n');

    /* AU3: loader.d.ts type + ogario.v4.js L.coreBatchPending batch ownership and error isolation */
    assert(/coreBatchPending\?:\s*boolean/.test(loaderDts), 'AU3: loader.d.ts declares coreBatchPending');
    const coreFlags = [...engSrc.matchAll(/\['(_lmCore_[a-z0-9_]+)', '([a-z0-9_-]+\/[a-z0-9_-]+\.js)'\]/g)].map((m) => [m[1], m[2]]);
    assert.equal(coreFlags.length, 168, 'AU3: parsed 168 core flags');

    function makeTagFactory(tags: HardeningTag[], throwOnSrc?: unknown) {
        return function makeTag(): HardeningTag {
            const listeners: Record<string, Array<(e: { type: string }) => void>> = {};
            return {
                _src: '',
                charset: '',
                async: false,
                get src() { return this._src; },
                set src(v: string) { this._src = v; },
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
        const tags: HardeningTag[] = [];
        const warns: string[] = [];
        const errors: string[] = [];
        const ctx = {
            URL,
            location: { href: 'https://www.legendmod.ml/play.html' },
            console: { warn(...a: unknown[]) { warns.push(a.join(' ')); }, error(...a: unknown[]) { errors.push(a.join(' ')); } },
            document: {
                currentScript: null,
                scripts: [],
                head: { appendChild(el: HardeningTag) { tags.push(el); } },
                createElement: makeTagFactory(tags)
            }
        } as unknown as HardeningCtx;
        ctx.window = ctx;
        vm.runInNewContext(engSrc, ctx);
        assert.equal(tags.length, coreFlags.length + 1, 'AU3: first call schedules skinresolver + one tag per core module');
        assert.equal(ctx._lmLoader!.coreBatchPending, true, 'AU3: coreBatchPending claimed while batch pending');
        vm.runInNewContext(engSrc, ctx);
        assert.equal(tags.length, coreFlags.length + 1, 'AU3: overlapping core invocation schedules 0 duplicate tags');
        assert.equal(ctx._lmLoader!.coreBatchPending, true);

        const coreTags = tags.filter((t) => /\/core\//.test(t.src));
        assert.equal(coreTags.length, coreFlags.length);
        for (let i = 0; i < coreFlags.length - 1; i++) {
            ctx[coreFlags[i][0]] = true;
            coreTags[i].fire('load');
        }
        coreTags[0].fire('load'); /* duplicate settlement on already-settled tag must not decrement remaining again */
        assert.equal(ctx._lmLoader!.coreBatchPending, true, 'AU3: batch stays pending until final tag settles');
        ctx[coreFlags[coreFlags.length - 1][0]] = true;
        coreTags[coreFlags.length - 1].fire('load');
        assert.equal(ctx._lmLoader!.coreBatchPending, false, 'AU3: coreBatchPending clears after all core tags settle');
        assert.equal(coreTags.every((t) => t.listenerCount('load') === 0 && t.listenerCount('error') === 0), true, 'AU3: all core listeners detached');

        /* Mid-batch append failure marks requiredFailed, releases coreBatchPending, and blocks replay */
        const throwTags: HardeningTag[] = [];
        const throwErrors: string[] = [];
        const throwCtx = {
            URL,
            location: { href: 'https://www.legendmod.ml/play.html' },
            console: { warn() { }, error(...a: unknown[]) { throwErrors.push(a.join(' ')); } },
            document: {
                currentScript: null,
                scripts: [],
                head: {
                    appendChild(el: HardeningTag) {
                        if (throwTags.length >= 3) throw new Error('append boom');
                        throwTags.push(el);
                    }
                },
                createElement: makeTagFactory(throwTags)
            }
        } as unknown as HardeningCtx;
        throwCtx.window = throwCtx;
        vm.runInNewContext(engSrc, throwCtx);
        assert.equal(throwCtx._lmEngineBootReady, false);
        assert.equal(throwCtx.LM!.boot.requiredFailed, 'engine/ogario.v4.js');
        assert.equal(throwCtx.LM!.boot.initState, 'failed');
        assert.equal(throwCtx._lmLoader!.coreBatchPending, false);
        assert(throwErrors.length >= 1);
        vm.runInNewContext(engSrc, throwCtx);
        assert.equal(throwTags.length, 3, 'AU3: failed mid-batch never replays');

        /* Optional skinresolver append failure warns and continues with core batch */
        const optTags: HardeningTag[] = [];
        const optWarns: string[] = [];
        const optCtx = {
            URL,
            location: { href: 'https://www.legendmod.ml/play.html' },
            console: { warn(...a: unknown[]) { optWarns.push(a.join(' ')); }, error() { } },
            document: {
                currentScript: null,
                scripts: [],
                head: {
                    appendChild(el: HardeningTag) {
                        if (/skinresolver\.js/.test(el.src)) throw new Error('skinresolver blocked');
                        optTags.push(el);
                    }
                },
                createElement: makeTagFactory(optTags)
            }
        } as unknown as HardeningCtx;
        optCtx.window = optCtx;
        vm.runInNewContext(engSrc, optCtx);
        assert.equal(optWarns.length, 1);
        assert.equal(optTags.length, coreFlags.length, 'AU3: skinresolver scheduling throw still schedules every core module');
        assert.equal(optCtx.LM && optCtx.LM.boot && optCtx.LM.boot.requiredFailed, undefined);
    }

    /* AV1: LMexpress.js pre-add requiredFailed check, L.add try/catch, and mandatory export validation */
    {
        const preTags: HardeningTag[] = [];
        const preCtx = {
            URL,
            location: { href: 'https://www.legendmod.ml/play.html' },
            LM: { boot: { requiredFailed: 'earlier.js', initState: 'failed' } },
            document: {
                currentScript: { src: 'https://www.legendmod.ml/LMexpress/LMexpress.js' },
                scripts: [],
                head: { appendChild(el: HardeningTag) { preTags.push(el); } },
                createElement: makeTagFactory(preTags)
            }
        } as unknown as HardeningCtx;
        preCtx.window = preCtx;
        vm.runInNewContext(lmxSrc, preCtx);
        assert.equal(preTags.length, 0, 'AV1: pre-existing requiredFailed blocks LMexpress.js batch');

        const errTags: HardeningTag[] = [];
        const errLogs: string[] = [];
        const errCtx = {
            URL,
            location: { href: 'https://www.legendmod.ml/play.html' },
            console: { error(...a: unknown[]) { errLogs.push(a.join(' ')); } },
            document: {
                currentScript: { src: 'https://www.legendmod.ml/LMexpress/LMexpress.js' },
                scripts: [],
                head: { appendChild(el: HardeningTag) { if (errTags.length >= 2) throw new Error('app append boom'); errTags.push(el); } },
                createElement: makeTagFactory(errTags)
            }
        } as unknown as HardeningCtx;
        errCtx.window = errCtx;
        vm.runInNewContext(lmxSrc, errCtx);
        assert.equal(errCtx.LM!.boot.requiredFailed, 'LMexpress.js');
        assert.equal(errCtx.LM!.boot.initState, 'failed');
        assert.equal(errCtx.init!._lmStubFailed, true);
        assert(errLogs.length >= 1);
        vm.runInNewContext(lmxSrc, errCtx);
        assert.equal(errTags.length, 2, 'AV1: failed application batch scheduling never replays');

        type ExportCheckCtx = vm.Context & {
            window: ExportCheckCtx;
            LM?: { boot: { buildDom?(): void; bindEvents?(): void; init?(): void; runImmediateStartup?(): void; requiredFailed?: string } };
            init?: () => void;
        };
        const runExportCheck = (setupFn: (ctx: ExportCheckCtx, tags: Record<string, HardeningTag>) => void): ExportCheckCtx => {
            const tags: Record<string, HardeningTag> = {};
            const ctx = {
                URL,
                location: { href: 'https://www.legendmod.ml/play.html' },
                document: {
                    currentScript: { src: 'https://www.legendmod.ml/LMexpress/LMexpress.js' },
                    scripts: [],
                    head: { appendChild(el: HardeningTag) { tags[el.src] = el; } },
                    createElement: makeTagFactory([])
                }
            } as unknown as ExportCheckCtx;
            ctx.window = ctx;
            vm.runInNewContext(lmxSrc, ctx);
            setupFn(ctx, tags);
            return ctx;
        };

        const missDom = runExportCheck((_ctx, tags) => {
            tags['https://www.legendmod.ml/LMexpress/modules/boot/dom-setup.js'].fire('load');
        });
        assert.equal(missDom.LM!.boot.requiredFailed, 'boot/dom-setup.js', 'AV1: missing boot.buildDom on load fails');

        const missBind = runExportCheck((ctx, tags) => {
            ctx.LM = { boot: { buildDom() { } } };
            tags['https://www.legendmod.ml/LMexpress/modules/boot/dom-setup.js'].fire('load');
            tags['https://www.legendmod.ml/LMexpress/modules/boot/event-bindings.js'].fire('load');
        });
        assert.equal(missBind.LM!.boot.requiredFailed, 'boot/event-bindings.js', 'AV1: missing boot.bindEvents on load fails');

        const badInitIdentity = runExportCheck((ctx, tags) => {
            const realInit = () => { };
            ctx.LM = { boot: { buildDom() { }, bindEvents() { }, init: realInit, runImmediateStartup() { } } };
            ctx.init = () => { }; /* mismatch with boot.init */
            tags['https://www.legendmod.ml/LMexpress/modules/boot/init.js'].fire('load');
        });
        assert.equal(badInitIdentity.LM!.boot.requiredFailed, 'boot/init.js', 'AV1: mismatched window.init vs boot.init fails');

        const missRunImmed = runExportCheck((ctx, tags) => {
            const realInit = () => { };
            ctx.LM = { boot: { buildDom() { }, bindEvents() { }, init: realInit } };
            ctx.init = realInit;
            tags['https://www.legendmod.ml/LMexpress/modules/boot/init.js'].fire('load');
        });
        assert.equal(missRunImmed.LM!.boot.requiredFailed, 'boot/init.js', 'AV1: missing boot.runImmediateStartup fails');

        const allValid = runExportCheck((ctx, tags) => {
            const realInit = () => { };
            ctx.LM = { boot: { buildDom() { }, bindEvents() { }, init: realInit, runImmediateStartup() { } } };
            ctx.init = realInit;
            tags['https://www.legendmod.ml/LMexpress/modules/boot/dom-setup.js'].fire('load');
            tags['https://www.legendmod.ml/LMexpress/modules/boot/event-bindings.js'].fire('load');
            tags['https://www.legendmod.ml/LMexpress/modules/boot/init.js'].fire('load');
        });
        assert.equal(allValid.LM!.boot.requiredFailed, undefined, 'AV1: valid mandatory exports pass load check');
    }

    /* AW2 & AW3: init.ts waitPagehide cleanup + runImmediateStartup optional isolation & fatal boundaries */
    {
        interface InitEnvOpts {
            msgBox?: boolean;
            website?: boolean;
            throwRegion?: boolean;
            throwHideRegion?: boolean;
            throwSpecIcon?: boolean;
            throwGameMode?: boolean;
            throwWebsiteMenu?: boolean;
            throwTimer?: boolean;
            throwObserve?: boolean;
            throwSnapshot?: boolean;
            throwSitePred?: boolean;
            throwIcon?: boolean;
            throwLang?: boolean;
            throwTranslate?: boolean;
            throwSettings?: boolean;
            failDuringSettings?: boolean;
            throwUrlIp?: boolean;
            noAddListener?: boolean;
            noRemoveListener?: boolean;
            [key: string]: boolean | undefined;
        }
        interface InitTimer { fn: (() => void) | null; ms: number; cleared: boolean }
        interface InitObserver { cb: () => void; disconnected: boolean; observe(): void; disconnect(): void }
        interface InitEnvCtx extends vm.Context {
            window: InitEnvCtx;
            LM: {
                boot: {
                    initState?: string;
                    initError?: string;
                    requiredFailed?: string;
                    runImmediateStartup?: () => void;
                    buildDom(v: string): void;
                    bindEvents(): void;
                    snapshotThemeInputs(): void;
                };
                server: { cancelAddressWaits(): void; cancelLaunchWork(): void };
            };
            userLanguage?: string;
            legendmod: { gameMode: string };
            _lmPendingInitArgs?: string[] | null;
            addEventListener?: (t: string, fn: () => void) => void;
            removeEventListener?: (t: string, fn: () => void) => void;
            init?: (v: string) => void;
        }
        function makeInitEnv(opts?: InitEnvOpts) {
            opts = opts || {};
            const winListeners: Record<string, Array<() => void>> = {};
            const docListeners: Record<string, Array<() => void>> = {};
            const observers: InitObserver[] = [];
            const timers: InitTimer[] = [];
            const warns: string[] = [];
            const errors: string[] = [];
            const cancels: string[] = [];
            const modeChanges: Array<() => void> = [];
            const initCalls: string[] = [];
            let msgBox = !!opts.msgBox;
            let regionVal = '';
            const jqEls: Record<string, unknown> = {
                '#region': {
                    val(v?: string) { if (v !== undefined) { regionVal = v; return this; } return regionVal; },
                    change() { if (opts!.throwRegion) throw new Error('region boom'); return this; },
                    hide() { if (opts!.throwHideRegion) throw new Error('hide region boom'); return this; }
                },
                '.btn.btn-warning.btn-spectate.btn-needs-server': {
                    children() {
                        if (opts!.throwSpecIcon) throw new Error('spec icon boom');
                        return [{ className: '' }];
                    }
                },
                '#gamemode': {
                    change(fn?: () => void) {
                        if (opts!.throwGameMode) throw new Error('gamemode boom');
                        if (fn) modeChanges.push(fn);
                        return this;
                    }
                },
                '.btn.btn-play-guest.btn-success.btn-needs-server': {
                    text() { if (opts!.throwWebsiteMenu) throw new Error('menu boom'); return this; }
                },
                '#ogario-party': { hide() { return this; } },
                '.quick.quick-bots.ogicon-trophy': { hide() { return this; } },
                '#hotkeys-cfg': { children() { return { show() { } }; } }
            };
            const rootEl = { id: 'root' };
            const ctx = {
                console: { warn(...a: unknown[]) { warns.push(a.join(' ')); }, error(...a: unknown[]) { errors.push(a.join(' ')); }, log() { } },
                localStorage: { getItem: () => null, setItem() { } },
                setTimeout(fn: () => void, ms: number) {
                    if (opts!.throwTimer) throw new Error('timer boom');
                    const t: InitTimer = { fn, ms, cleared: false };
                    timers.push(t);
                    return t;
                },
                clearTimeout(t?: InitTimer) { if (t) { t.fn = null; t.cleared = true; } },
                MutationObserver: function (cb: () => void) {
                    const obs: InitObserver = {
                        cb,
                        disconnected: false,
                        observe() { if (opts!.throwObserve) throw new Error('observe boom'); },
                        disconnect() { this.disconnected = true; }
                    };
                    observers.push(obs);
                    return obs;
                },
                $: (sel: string) => jqEls[sel] || { val: () => '', change() { return this; }, hide() { return this; }, text() { return this; }, blur() { }, click() { }, css() { }, tooltip() { }, children: () => ({ show() { } }) },
                _lmxT: (k: string) => k,
                legendmod: { gameMode: '' },
                document: {
                    documentElement: rootEl,
                    getElementById: (id: string) => (id === 'message-box' && msgBox ? {} : null),
                    addEventListener(t: string, fn: () => void) { (docListeners[t] = docListeners[t] || []).push(fn); },
                    removeEventListener(t: string, fn: () => void) { if (docListeners[t]) docListeners[t] = docListeners[t].filter((f) => f !== fn); }
                },
                LM: {
                    boot: {
                        buildDom(v: string) { initCalls.push('buildDom:' + v); },
                        bindEvents() { initCalls.push('bindEvents'); },
                        snapshotThemeInputs: opts.throwSnapshot ? () => { throw new Error('snapshot boom'); } : () => { initCalls.push('snapshot'); }
                    },
                    server: {
                        cancelAddressWaits() { cancels.push('addr'); },
                        cancelLaunchWork() { cancels.push('launch'); }
                    }
                },
                _lmOnLegendWebsite: opts.throwSitePred ? () => { throw new Error('site pred boom'); } : () => !!opts!.website,
                loadericon: opts.throwIcon ? () => { throw new Error('icon boom'); } : () => { initCalls.push('loadericon'); },
                findUserLang: opts.throwLang ? () => { throw new Error('lang boom'); } : () => { ctx.userLanguage = 'fr'; initCalls.push('findUserLang'); },
                startTranslating: opts.throwTranslate ? () => { throw new Error('tr boom'); } : () => { initCalls.push('startTranslating'); },
                loadersettings: opts.throwSettings ? () => { throw new Error('settings boom'); } : () => {
                    initCalls.push('loadersettings');
                    if (opts!.failDuringSettings) { ctx.LM.boot.requiredFailed = 'late.js'; ctx.LM.boot.initState = 'failed'; }
                },
                urlIpWhenOpened: opts.throwUrlIp ? () => { throw new Error('urlIp boom'); } : () => { initCalls.push('urlIpWhenOpened'); }
            } as unknown as InitEnvCtx;
            ctx.window = ctx;
            if (!opts.noAddListener) {
                ctx.addEventListener = (t: string, fn: () => void) => { (winListeners[t] = winListeners[t] || []).push(fn); };
            }
            if (!opts.noRemoveListener) {
                ctx.removeEventListener = (t: string, fn: () => void) => { if (winListeners[t]) winListeners[t] = winListeners[t].filter((f) => f !== fn); };
            }
            vm.createContext(ctx);
            /* with the game mode's writer the website start calls (world-state.js lmSetGameMode, STATE-5) */
            vm.runInContext(sourcePaths.readWorldSetters(root) + initSrc, ctx);
            return {
                ctx, winListeners, docListeners, observers, timers, warns, errors, cancels, modeChanges, initCalls,
                setMsgBox(v: boolean) { msgBox = v; },
                firePagehide() { (winListeners['pagehide'] || []).slice().forEach((fn) => { winListeners['pagehide'] = (winListeners['pagehide'] || []).filter((f) => f !== fn); fn(); }); }
            };
        }

        /* AW2: pagehide cleaned on successful wait completion, timeout/error, pagehide, and skipped without removeEventListener */
        const awOk = makeInitEnv({ msgBox: false });
        awOk.ctx.init!('1.9');
        assert.equal(awOk.ctx.LM.boot.initState, 'waiting');
        assert.equal((awOk.winListeners['pagehide'] || []).length, 1, 'AW2: pagehide attached while waiting');
        awOk.setMsgBox(true);
        awOk.observers[0].cb();
        assert.equal(awOk.ctx.LM.boot.initState, 'ready');
        assert.equal((awOk.winListeners['pagehide'] || []).length, 0, 'AW2: stopInitWait removes pagehide listener on ready');
        assert.equal((awOk.docListeners['lm-engine-startup-settled'] || []).length, 0);
        assert.equal(awOk.observers[0].disconnected, true);
        assert.equal(awOk.timers[0].cleared, true);

        const awObsErr = makeInitEnv({ msgBox: false, throwObserve: true });
        awObsErr.ctx.init!('1.9');
        assert.equal(awObsErr.ctx.LM.boot.initState, 'failed');
        assert(/observe boom/.test(awObsErr.ctx.LM.boot.initError || ''));
        assert.equal((awObsErr.winListeners['pagehide'] || []).length, 0, 'AW2: failed wait acquisition leaks 0 listeners');
        assert.equal((awObsErr.docListeners['lm-engine-startup-settled'] || []).length, 0);

        const awNoRemove = makeInitEnv({ msgBox: false, noRemoveListener: true });
        awNoRemove.ctx.init!('1.9');
        assert.equal((awNoRemove.winListeners['pagehide'] || []).length, 0, 'AW2: skips pagehide without removeEventListener');

        const awHide = makeInitEnv({ msgBox: false });
        awHide.ctx.init!('1.9');
        awHide.firePagehide();
        assert.equal((awHide.winListeners['pagehide'] || []).length, 0);
        assert.equal(awHide.observers[0].disconnected, true);
        assert.equal(awHide.timers[0].cleared, true);
        assert.deepEqual(awHide.cancels, ['addr', 'launch'], 'AW2: pagehide cancels wait and server startup work');
        /* #133 N9: a pagehide into the back/forward cache (persisted) keeps the wait: the restored page
         * finishes its start (it stayed on Loading for good: no observer, no timer, initState 'waiting') */
        const awBf = makeInitEnv({ msgBox: false });
        awBf.ctx.init!('1.9');
        (awBf.winListeners['pagehide'] || []).slice().forEach((fn) => (fn as (e: unknown) => void)({ persisted: true }));
        assert.equal((awBf.winListeners['pagehide'] || []).length, 1, 'N9: a persisted pagehide keeps the pagehide listener');
        assert.equal(awBf.observers[0].disconnected, false, 'N9: a persisted pagehide keeps the DOM wait');
        assert.equal(awBf.timers[0].cleared, false, 'N9: a persisted pagehide keeps the wait timer');
        assert.deepEqual(awBf.cancels, [], 'N9: a persisted pagehide cancels no server startup work');
        awBf.setMsgBox(true);
        awBf.observers[0].cb();
        assert.equal(awBf.ctx.LM.boot.initState, 'ready', 'N9: the restored page starts');
        assert.equal((awBf.winListeners['pagehide'] || []).length, 0, 'N9: ready removes the pagehide listener');

        /* AW3: optional immediate startup exceptions isolated; functional failures remain fatal */
        const awOpt = makeInitEnv({
            msgBox: true, website: true,
            throwIcon: true, throwLang: true, throwTranslate: true,
            throwHideRegion: true, throwSpecIcon: true, throwWebsiteMenu: true,
            throwSettings: true, throwUrlIp: true
        });
        awOpt.ctx.userLanguage = 'fr';
        awOpt.ctx.LM.boot.runImmediateStartup!();
        assert.equal(awOpt.ctx.LM.boot.initState, 'ready', 'AW3: optional failures do not fail main boot');
        assert.equal(awOpt.ctx.legendmod.gameMode, ':party', 'AW3: the website start sets the Party mode (lmSetGameMode)');
        assert.equal(awOpt.warns.length, 8, 'AW3: all 8 optional failures warned once each');
        assert.equal(awOpt.modeChanges.length, 1, 'AW3: #gamemode binding still registered');
        awOpt.ctx.legendmod.gameMode = ':ffa';
        awOpt.modeChanges[0]();
        assert.equal(awOpt.ctx.legendmod.gameMode, ':party');

        const awPending = makeInitEnv({ msgBox: true, website: false, throwIcon: true, throwSettings: true, throwUrlIp: true });
        awPending.ctx._lmPendingInitArgs = ['1.9', 'userscript'];
        awPending.ctx.LM.boot.runImmediateStartup!();
        assert.equal(awPending.ctx.LM.boot.initState, 'ready', 'AW3: non-website optional errors still drain _lmPendingInitArgs');
        assert.equal(awPending.ctx._lmPendingInitArgs, null);

        for (const [label, flag] of [
            ['snapshotThemeInputs', 'throwSnapshot'],
            ['_lmOnLegendWebsite', 'throwSitePred'],
            ['#region change', 'throwRegion'],
            ['#gamemode change', 'throwGameMode']
        ]) {
            const awFatal = makeInitEnv({ msgBox: false, website: true, [flag]: true });
            awFatal.ctx.LM.boot.runImmediateStartup!();
            assert.equal(awFatal.ctx.LM.boot.initState, 'failed', 'AW3: ' + label + ' error is fatal');
            assert.equal((awFatal.winListeners['pagehide'] || []).length, 0, 'AW3: ' + label + ' failure cleans wait listeners');
            assert(awFatal.cancels.length >= 2, 'AW3: ' + label + ' failure cancels server startup work');
        }

        const awLateFail = makeInitEnv({ msgBox: false, website: true, failDuringSettings: true });
        awLateFail.ctx.LM.boot.runImmediateStartup!();
        assert.equal(awLateFail.ctx.LM.boot.initState, 'failed');
        assert.equal((awLateFail.winListeners['pagehide'] || []).length, 0, 'AW3: finally cleans wait when late requiredFailed occurs');
        assert.equal(awLateFail.observers[0].disconnected, true);
        assert.equal(awLateFail.timers[0].cleared, true);

        const awEarlyEng = makeInitEnv({ msgBox: false, website: true });
        awEarlyEng.ctx['loadersettings'] = () => { (awEarlyEng.ctx as { _lmBootStatus?: { stage?: string } })._lmBootStatus = { stage: 'failed' }; };
        awEarlyEng.ctx.LM.boot.runImmediateStartup!();
        assert.equal(awEarlyEng.ctx.LM.boot.initState, 'failed', 'AW3: early engineFailed during waiting transitions initState to failed');
        assert(awEarlyEng.cancels.length >= 1, 'AW3: early engineFailed during waiting cancels server startup work');
        assert.equal((awEarlyEng.winListeners['pagehide'] || []).length, 0, 'AW3: early engineFailed cleans pagehide listener');
        assert.equal(awEarlyEng.observers[0].disconnected, true, 'AW3: early engineFailed disconnects observer');
        assert.equal(awEarlyEng.timers[0].cleared, true, 'AW3: early engineFailed clears timer');
    }

    /* AU4 + AV4: feature-loaders idempotence guard, guard ordering, and PracticeSim readiness gate */
    const tick = (): Promise<void> => new Promise<void>((r) => setTimeout(r, 0));

    interface FeatureCtx extends vm.Context {
        window: FeatureCtx;
        _lmCore_feature_loaders?: boolean;
        _lmCore_map_settings?: boolean;
        _lmEngineBootReady?: boolean;
        LM?: { boot: { requiredFailed?: string } };
        lmReplayStudio: (a: string, b?: string) => void;
        LMDiscovery: unknown;
        LMThemeWorkshop: unknown;
        LMReplayStudio?: { run(a: string, b?: string): void; ui?: object };
        lmPractice: (a: string) => void;
        LMPracticeSim?: { createWorld(): void; step?(): void };
        LMPractice?: { run(a: string): void };
    }
    function makeFeatureCtx(opts?: { missingCoreFlag?: string; docEl?: { querySelectorAll(sel: string): unknown[] } }) {
        opts = opts || {};
        const tags: HardeningTag[] = [];
        const observers: Array<{ cb: (mutations: Array<{ addedNodes: unknown[] }>) => void; observe(): void; disconnect(): void }> = [];
        const removedKeys: string[] = [];
        const toasts: string[] = [];
        const ran: string[] = [];
        let qsaCalls = 0;
        const ctx = {
            URL, Promise, Error, Object,
            location: { href: 'https://www.legendmod.ml/play.html' },
            localStorage: { removeItem(k: string) { removedKeys.push(k); } },
            lmT: (k: string) => k,
            toastr: { error(m: string) { toasts.push(m); } },
            document: {
                currentScript: null,
                scripts: [],
                documentElement: opts.docEl || { querySelectorAll() { return []; } },
                head: { appendChild(el: HardeningTag) { tags.push(el); } },
                createElement: makeTagFactory(tags),
                querySelectorAll() { qsaCalls++; return []; }
            },
            MutationObserver: function (cb: (mutations: Array<{ addedNodes: unknown[] }>) => void) {
                const obs = { cb, observe() { }, disconnect() { } };
                observers.push(obs);
                return obs;
            }
        } as unknown as FeatureCtx;
        ctx.window = ctx;
        for (const [flag] of coreFlags.slice(0, -1)) ctx[flag] = true;
        if (opts.missingCoreFlag) ctx[opts.missingCoreFlag] = false;
        return { ctx, tags, observers, removedKeys, toasts, ran, getQsa: () => qsaCalls };
    }

    const au4 = makeFeatureCtx();
    vm.runInNewContext(flSrc, au4.ctx);
    assert.equal(au4.observers.length, 1, 'AU4: first run registers one observer');
    assert.equal(au4.getQsa(), 1);
    assert.equal(au4.removedKeys.length, 13);
    assert.equal(au4.ctx._lmCore_feature_loaders, true);
    assert.equal(au4.ctx._lmEngineBootReady, true);

    const origReplay = au4.ctx.lmReplayStudio;
    const origDisc = au4.ctx.LMDiscovery;
    const origTw = au4.ctx.LMThemeWorkshop;
    au4.ctx.lmReplayStudio('open');

    vm.runInNewContext(flSrc, au4.ctx);
    assert.equal(au4.observers.length, 1, 'AU4: repeat execution does not duplicate MutationObserver');
    assert.equal(au4.getQsa(), 1, 'AU4: repeat execution does not rerun link rewrite pass');
    assert.equal(au4.removedKeys.length, 13, 'AU4: repeat execution does not repeat storage cleanup');
    assert.equal(au4.ctx.lmReplayStudio, origReplay, 'AU4: repeat execution preserves lazy wrapper identity');
    assert.equal(au4.ctx.LMDiscovery, origDisc);
    assert.equal(au4.ctx.LMThemeWorkshop, origTw);
    /* #266 FX-OTHER-34: LMDiscovery.open() opens the Mod Info window at once; it no longer downloads
     * modules/discovery.js only to call openhelper (before: a tag was added and nothing opened yet) */
    {
        let helper = 0;
        (au4.ctx as unknown as { openhelper(): void }).openhelper = () => { helper++; };
        (au4.ctx.LMDiscovery as { open(): void }).open();
        assert.equal(helper, 1, 'FX-OTHER-34: LMDiscovery.open() opens the Mod Info window');
        assert.equal(au4.tags.filter((t) => /modules\/discovery\.js/.test(t.src)).length, 0, 'FX-OTHER-34: no discovery.js download');
    }

    au4.ctx.lmReplayStudio('view', 'dash');
    au4.ctx.LMReplayStudio = { run(a, b) { au4.ran.push(a + ':' + b); } };
    au4.tags.find((t) => /replaystudio\.js/.test(t.src))!.onload!();
    await tick();
    /* ARCH-A19: the window file loads after the core, and the calls wait for both */
    const uiTags = (tags: HardeningTag[]): HardeningTag[] => tags.filter((t) => /replaystudio\/replaystudio-ui\.js/.test(t.src));
    assert.equal(uiTags(au4.tags).length, 1, 'AU4: the Replay Studio window loads after its core');
    assert.deepEqual(au4.ran, [], 'AU4: no call runs before the window is there');
    au4.ctx.LMReplayStudio.ui = {};
    uiTags(au4.tags)[0].onload!();
    await tick();
    assert.deepEqual(au4.ran, ['open:undefined', 'view:dash'], 'AU4: pending lazy queue survives repeated feature-loader');
    /* a failed window download drops the calls with the notice; the next call loads only the window */
    const au4ui = makeFeatureCtx();
    vm.runInNewContext(flSrc, au4ui.ctx);
    au4ui.ctx.lmReplayStudio('open');
    au4ui.ctx.LMReplayStudio = { run(a, b) { au4ui.ran.push(a + ':' + b); } };
    au4ui.tags.find((t) => /modules\/replaystudio\.js/.test(t.src))!.onload!();
    await tick();
    const failedUi = uiTags(au4ui.tags)[0] as HardeningTag & { onerror?: () => void };
    failedUi.onerror!();
    await tick();
    assert.deepEqual(au4ui.toasts, ['game2.replayStudioFailed'], 'AU4: a failed window download says so');
    au4ui.ctx.lmReplayStudio('watch', 'k');
    await tick();
    assert.equal(au4ui.tags.filter((t) => /modules\/replaystudio\.js/.test(t.src)).length, 1, 'AU4: the loaded core is not downloaded again');
    const retryUi = uiTags(au4ui.tags).filter((t) => t !== failedUi);
    assert.equal(retryUi.length, 1, 'AU4: the next call loads the window again');
    au4ui.ctx.LMReplayStudio.ui = {};
    retryUi[0].onload!();
    await tick();
    assert.deepEqual(au4ui.ran, ['watch:k'], 'AU4: the call after the failure runs once the window is there');

    /* AU4b (LIFE-OBSERVERS): the link rewriter scans at most once per mutation batch, skips added
     * elements that cannot match and rewrites the same URLs as a per-node scan. */
    interface RwEl {
        nodeType: number; isConnected: boolean; firstElementChild: RwEl | null; kids: RwEl[];
        attrs: { href?: string; src?: string; style?: string }; assigned: string[];
        href?: string; src?: string; style: { cssText: string };
        hasAttribute(n: string): boolean; matches(sel: string): boolean;
        querySelectorAll(sel: string): RwEl[]; contains(o: RwEl): boolean;
    }
    let rwQsa = 0, rwPageQsa = 0;
    const rwAll: RwEl[] = [];
    function rwEl(attrs: RwEl['attrs'], kids?: RwEl[], connected?: boolean): RwEl {
        const k = kids || [];
        const el: RwEl = {
            nodeType: 1, isConnected: connected !== false, firstElementChild: k[0] || null, kids: k, attrs, assigned: [],
            style: { get cssText() { return attrs.style || ''; }, set cssText(v: string) { attrs.style = v; el.assigned.push(v); } },
            hasAttribute(n) { return (n === 'href' || n === 'src' || n === 'style') && attrs[n] !== undefined; },
            matches() { return [attrs.href, attrs.src, attrs.style].some((v) => !!v && v.includes('legendmod.ml')); },
            querySelectorAll(sel) {
                rwQsa++;
                const out: RwEl[] = [];
                (function walk(list: RwEl[]) { list.forEach((c) => { if (c.matches(sel)) out.push(c); walk(c.kids); }); })(k);
                return out;
            },
            contains(o) { return o === el || k.some((c) => c.contains(o)); }
        };
        const rwProps: Array<'href' | 'src'> = ['href', 'src'];
        rwProps.forEach((p) => {
            if (attrs[p] !== undefined) Object.defineProperty(el, p, { get() { return attrs[p]; }, set(v: string) { attrs[p] = v; el.assigned.push(v); } });
        });
        rwAll.push(el);
        return el;
    }
    const rwLines: RwEl[] = [];
    for (let i = 0; i < 250; i++) rwLines.push(rwEl({}));
    for (let i = 0; i < 250; i++) rwLines.push(rwEl({}, [rwEl({})]));
    const rwA = rwEl({ href: 'https://legendmod.ml/vanillaskins/x.png' });
    const rwImg = rwEl({ src: 'https://legendmod.ml/lowresskins/y.png' });
    rwLines.push(rwEl({}, [rwEl({}), rwImg]));
    const rwDiv = rwEl({ style: 'background:url(https://legendmod.ml/agario/live/flags/gr.png)' });
    const rwOutside = rwEl({ href: 'https://legendmod.ml/vanillaskins/z.png' });
    let rwPage: RwEl[] = [rwImg, rwOutside];
    const au4b = makeFeatureCtx({ docEl: { querySelectorAll() { rwQsa++; rwPageQsa++; return rwPage; } } });
    vm.runInNewContext(flSrc, au4b.ctx);
    assert.equal(au4b.observers.length, 1, 'AU4b: one observer');
    const rwBatch = (nodes: unknown[]) => { rwQsa = 0; rwPageQsa = 0; au4b.observers[0].cb([{ addedNodes: nodes.slice(0, 200) }, { addedNodes: nodes.slice(200) }]); return rwQsa; };
    const rwMixed: unknown[] = [{ nodeType: 3 }, ...rwLines, rwA, rwDiv];
    assert.ok(rwBatch(rwMixed) <= 1, 'AU4b: 500 chat lines + 3 legendmod.ml URLs cost at most one querySelectorAll');
    assert.equal(rwPageQsa, 1, 'AU4b: a batch of many subtrees is one query over the page');
    assert.equal(rwA.href, 'https://www.legendmod.ml/LMexpress/skins/vanilla/x.png', 'AU4b: added link rewritten');
    assert.equal(rwImg.src, 'https://www.legendmod.ml/LMexpress/skins/lowres/y.png', 'AU4b: nested image rewritten');
    assert.equal(rwDiv.style.cssText, 'background:url(https://www.legendmod.ml/agario/live/flags/gr.png)', 'AU4b: added style rewritten');
    assert.deepEqual(rwAll.filter((e) => e.assigned.length).map((e) => e.assigned.length), [1, 1, 1], 'AU4b: exactly the 3 batch URLs rewritten, once each; the page element outside the batch is untouched');
    const rwSpan = rwEl({ src: 'https://legendmod.ml/lowresskins/b.png' });
    const rwRootB = rwEl({}, [rwSpan]);
    rwPage = [];
    assert.equal(rwBatch([rwRootB]), 1, 'AU4b: one added subtree is scanned once, on its root');
    assert.equal(rwSpan.src, 'https://www.legendmod.ml/LMexpress/skins/lowres/b.png');
    assert.equal(rwBatch(rwLines.slice(0, 10)), 0, 'AU4b: leaf chat lines cost no querySelectorAll');
    const rwDetached = rwEl({ src: 'https://legendmod.ml/vanillaskins/d.png' });
    rwBatch([rwEl({}, [rwDetached], false), rwEl({}, [rwEl({})])]);
    assert.equal(rwDetached.src, 'https://www.legendmod.ml/LMexpress/skins/vanilla/d.png', 'AU4b: a root added and removed in the same batch is still scanned');
    assert.equal(rwOutside.assigned.length, 0);
    /* a leaderboard or teamboard rebuild (a few rows with children): each row scanned on its own,
     * no query over the page; the same elements rewritten, a nested root's match only once */
    const rwRow1 = rwEl({ src: 'https://legendmod.ml/lowresskins/r1.png' });
    const rwRow2 = rwEl({ href: 'https://legendmod.ml/vanillaskins/r2.png' });
    const rwInner = rwEl({}, [rwRow2]);
    rwPage = [rwRow1, rwRow2, rwOutside];
    assert.equal(rwBatch([rwEl({}, [rwRow1]), rwEl({}, [rwEl({}), rwInner]), rwInner, rwEl({}, [rwEl({})])]), 4, 'AU4b: a few subtrees: one querySelectorAll per root');
    assert.equal(rwPageQsa, 0, 'AU4b: a few subtrees: no query over the page');
    assert.deepEqual([rwRow1.assigned.length, rwRow2.assigned.length, rwOutside.assigned.length], [1, 1, 0], 'AU4b: a few subtrees: the rows rewritten once each, nothing outside the batch');
    assert.equal(rwRow1.src, 'https://www.legendmod.ml/LMexpress/skins/lowres/r1.png');

    /* AU4c (LIFE-OBSERVERS): setMenu's agar.io ad observer watches only the direct children of the
     * ad containers' parents and of the body (no subtree), and still removes re-injected ads. */
    {
        const adTs = sourceAst.loadCompiler();
        const adSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-menu-build.js'), 'utf8').replace(/\r\n/g, '\n');
        const adSf = sourceAst.sourceAst(adTs, adSrc, 'app-menu-build.js');
        const adFn = sourceAst.slice(adSf, sourceAst.unique(sourceAst.all(adTs, adSf, (n) => adTs.isFunctionDeclaration(n) && sourceAst.ident(adTs, n.name, '_lmSuppressAgarAds')), '_lmSuppressAgarAds'));
        assert.ok(!/subtree/.test(adFn), 'AU4c: the ad observer has no subtree option');
        type AdCb = (m: Array<{ addedNodes: unknown[] }>) => void;
        const runAds = (adsFor: (body: object) => Array<{ parentElement: object }>) => {
            const observed: Array<[object, object]> = [];
            const jqRemoved: string[] = [];
            const cbs: AdCb[] = [];
            const body = { name: 'body' };
            const ads = adsFor(body);
            const adCtx = {
                window: {},
                document: { body, head: { appendChild() { } }, createElement() { return {}; }, querySelectorAll() { return ads; } },
                $: (sel: string) => ({ remove() { jqRemoved.push(sel); } }),
                MutationObserver: function (cb: AdCb) {
                    cbs.push(cb);
                    return { observe(target: object, opts: object) { observed.push([target, opts]); } };
                }
            };
            vm.runInNewContext(adFn + '\n_lmSuppressAgarAds();', adCtx);
            return { observed, jqRemoved, body, cbs };
        };
        const adParentA = { name: 'parentA' };
        const withAds = runAds(() => [{ parentElement: adParentA }, { parentElement: adParentA }]);
        assert.equal(withAds.jqRemoved.length, 1, 'AU4c: the listed ad containers are removed once through jQuery');
        assert.deepEqual(withAds.observed.map(([t, o]) => [t, JSON.stringify(o)]), [[adParentA, '{"childList":true}'], [withAds.body, '{"childList":true}']],'AU4c: observes each ad parent once, then the body, childList only');
        assert.equal(runAds((body) => [{ parentElement: body }]).observed.length, 1, 'AU4c: the body is not observed twice when it is an ad parent');
        assert.equal(runAds(() => []).observed.length, 1, 'AU4c: no ad containers: only the body children are watched');
        assert.equal(withAds.cbs.length, 1, 'AU4c: one ad observer');
        let adGone = 0, keptGone = 0;
        withAds.cbs[0]([{ addedNodes: [{ nodeType: 3 }, { nodeType: 1, id: 'advertisement', className: '', remove() { adGone++; } }, { nodeType: 1, id: 'chat-box', className: 'chat', remove() { keptGone++; } }] }]);
        assert.equal(adGone, 1, 'AU4c: a re-injected #advertisement is removed');
        assert.equal(keptGone, 0, 'AU4c: a non-ad node is kept');
    }

    /* AU4 guard order: missing requiredCore / requiredFailed still fails after healthy first run */
    au4.ctx._lmCore_map_settings = false;
    vm.runInNewContext(flSrc, au4.ctx);
    assert.equal(au4.ctx._lmEngineBootReady, false);
    assert.equal(au4.ctx.LM!.boot.requiredFailed, 'core/settings/map-settings.js', 'AU4: requiredCore check runs before idempotence guard');
    assert.equal(au4.observers.length, 1);

    /* AV4: missing LMPracticeSim (or .step) blocks practice.js scheduling and surfaces error toast */
    for (const simVal of [undefined, { createWorld() { } }]) {
        const av4Bad = makeFeatureCtx();
        vm.runInNewContext(flSrc, av4Bad.ctx);
        av4Bad.ctx.lmPractice('open');
        const simTag = av4Bad.tags.find((t) => /practice-sim\.js/.test(t.src));
        assert(simTag, 'AV4: practice-sim.js requested');
        if (simVal) av4Bad.ctx.LMPracticeSim = simVal;
        simTag.onload!();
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
    av4Ok.ctx.LMPracticeSim = { createWorld() { }, step() { } };
    av4Ok.tags.find((t) => /practice-sim\.js/.test(t.src))!.onload!();
    await tick();
    const prTag = av4Ok.tags.find((t) => /\/practice\.js/.test(t.src));
    assert(prTag, 'AV4: valid LMPracticeSim allows practice.js load');
    av4Ok.ctx.LMPractice = { run(a) { av4Ok.ran.push(a); } };
    prTag.onload!();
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
    ] as const) {
        const calls: string[] = [];
        interface C14Ctx extends vm.Context {
            window: C14Ctx;
            legendmod?: C14Ctx['LM'];
            LM: { boot: { initState: string }; init(): void; _lmCursorInitState?: string };
            _lmEngineBootReady?: boolean;
            _lmStaticInitPending?: boolean;
            _lmBootStatus?: { stage: string; failed: number; executionFailed: number; optionalFailed: number } | undefined;
            _lmInitInputHandlers?: () => void;
            _lmInputHandlersBound?: boolean;
            thelegendmodproject?: () => void;
        }
        const bCtx = {
            window: null,
            console: { error() { }, warn() { } },
            Event: function Event(this: { type: string }, t: string) { this.type = t; },
            document: { dispatchEvent(ev: { type: string }) { calls.push('ev:' + ev.type); } },
            LM: { boot: { initState: 'waiting' }, _lmCursorInitState: '', init() { calls.push('LM'); this._lmCursorInitState = 'bound'; } },
            Settings: { init() { calls.push('Settings'); } },
            application: { init() { calls.push('app.init'); }, getDefaultSettings() { }, connect() { calls.push('app.connect'); } },
            hotkeysSetup: { init() { }, _lmHotkeysInitState: 'loaded' },
            drawRender: { _lmRenderInitState: '', init() { calls.push('drawRender'); this._lmRenderInitState = 'scheduled'; } },
            ogarhusettings() { },
            setInterval() { return 1; },
            clearInterval() { }
        } as unknown as C14Ctx;
        bCtx.window = bCtx;
        bCtx.legendmod = bCtx.LM;
        bCtx._lmEngineBootReady = true;
        bCtx._lmStaticInitPending = true;
        bCtx._lmBootStatus = bs;
        bCtx._lmInitInputHandlers = () => { bCtx._lmInputHandlersBound = true; };
        vm.runInNewContext(ciFnBlock, bCtx);
        bCtx.thelegendmodproject!();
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

/* The served language fallback region of the game page (play.html, data-lm-startup="current") fails boot
 * closed when the runtime or the English texts cannot be had; each synchronous request only for a missing
 * file, by its plain URL (no ?v=); a recovered file is acknowledged. Run in any other mode (the old LMexpress.html
 * had "legacy"; it is a redirect since 2026-12-08) or without one, it does nothing. */
function verifyStartupLanguageRegions(): void {
    interface FakeLanguage {
        loaded(c: string): boolean;
        lang(): string;
        setLang(c: string, opts: { save: boolean; force: boolean }, cb: () => void): void;
    }
    let combinations = 0;
    for (const mode of ['current', 'legacy', null] as const) {
        const rel = 'play.html';
        const html = fs.readFileSync(path.join(root, rel), 'utf8');
        const region = inlineFixture.requiredInline(inlineFixture.readInlineFixtures(root, rel, html), 'lm-startup-language-recovery');
        assert.equal(region.attributes['data-lm-startup'], 'current', rel + ': language fallback mode');
        const attr = (n: string): string | null => n === 'data-lm-startup' ? mode : region.attributes[n] ?? null;
        for (const initial of ['none', 'runtime', 'english'] as const) {
            for (const succeeds of [false, true]) {
                const label = rel + ' ' + String(mode) + ' ' + initial + ' ' + (succeeds ? 'recovers' : 'fails');
                const requests: string[] = [];
                const recovered: string[] = [];
                const calls: string[] = [];
                let english = initial === 'english';
                const language: FakeLanguage = {
                    loaded: (c) => c === 'en' ? english : false,
                    lang: () => 'el',
                    setLang: (c, opts, cb) => { calls.push(c + ':' + opts.save + ':' + opts.force); cb(); }
                };
                const w: {
                    LMi18n?: FakeLanguage;
                    LM?: { boot?: { requiredFailed?: string; initState?: string; initError?: string } };
                    init: { _lmStub: boolean; _lmStubFailed?: boolean };
                    _lmBootRecover: (p: string) => void;
                    lmApplyLanguagePack: () => void;
                } = {
                    init: { _lmStub: true },
                    _lmBootRecover: (p) => { recovered.push(p); },
                    lmApplyLanguagePack: () => { calls.push('apply'); }
                };
                if (initial !== 'none') w.LMi18n = language;
                class FakeXHR {
                    status = 0;
                    responseText = '';
                    url = '';
                    open(method: string, url: string, isAsync: boolean): void {
                        assert.equal(method, 'GET');
                        assert.equal(isAsync, false);
                        this.url = url;
                        requests.push(url);
                    }
                    send(): void {
                        this.status = succeeds ? 200 : 503;
                        this.responseText = this.url.includes('/lm-i18n.js') ? 'runtime' : 'english';
                    }
                }
                const doc = {
                    currentScript: { getAttribute: attr },
                    querySelector: () => ({ src: 'https://www.legendmod.ml/languages/lm-en.js' }),
                    createElement: () => ({ text: '' }),
                    head: {
                        appendChild: (node: { text: string }) => {
                            if (node.text === 'runtime') w.LMi18n = language;
                            else if (node.text === 'english') english = true;
                        }
                    }
                };
                vm.runInNewContext(region.code, { window: w, document: doc, XMLHttpRequest: FakeXHR });
                if (mode !== 'current') {
                    assert.deepEqual([requests, recovered, calls, w.LM], [[], [], [], undefined], label + ': nothing outside the game page mode');
                    combinations++;
                    continue;
                }
                const expected = initial === 'none' ? (succeeds ? ['lm-i18n.js', 'lm-en.js'] : ['lm-i18n.js'])
                    : initial === 'runtime' ? ['lm-en.js'] : [];
                assert.deepEqual(requests, expected.map(n => 'https://www.legendmod.ml/languages/' + n), label + ': requests');
                if (!succeeds && initial !== 'english') {
                    assert.equal(w.LM?.boot?.initState, 'failed', label + ': boot failed');
                    assert.equal(w.init._lmStubFailed, true, label + ': init stub failed');
                    assert.equal(w.LM?.boot?.requiredFailed, 'languages/' + expected[0], label + ': failed file');
                    assert.deepEqual(calls, [], label + ': no language switch');
                } else {
                    assert.equal(w.LM, undefined, label + ': boot state untouched');
                    if (initial !== 'none' || succeeds) assert.deepEqual(calls, ['el:false:true', 'apply'], label + ': chosen language applied');
                }
                assert.deepEqual(recovered, succeeds ? expected.map(n => '/languages/' + n) : [], label + ': acknowledged');
                combinations++;
            }
        }
    }
    assert.equal(combinations, 18);
    console.log('ok startup language fallback: current (other modes do nothing) x none/runtime/english x success/failure');
}

/* The other page-mode startup regions of the game page: storage-reset catches a storage error (logs it);
 * the Facebook SDK by its https URL, once. Run in any other mode (the old LMexpress.html had "legacy"; it is a
 * redirect since 2026-12-08) or without one, they do nothing. */
function verifyStartupModeRegions(): void {
    for (const mode of ['current', 'legacy', null] as const) {
        const rel = 'play.html';
        const regions = inlineFixture.readInlineFixtures(root, rel, fs.readFileSync(path.join(root, rel), 'utf8'));
        const run = (id: string, sandbox: Record<string, unknown>): void => {
            const region = inlineFixture.requiredInline(regions, id);
            assert.equal(region.attributes['data-lm-startup'], 'current', rel + ' ' + id + ': page mode');
            const attr = (n: string): string | null => n === 'data-lm-startup' ? mode : region.attributes[n] ?? null;
            const doc = Object.assign({ currentScript: { getAttribute: attr } }, sandbox['document']);
            vm.runInNewContext(region.code, Object.assign({}, sandbox, { document: doc }));
        };
        if (mode !== 'current') {
            const store: Record<string, string> = { 's/s': 'x', keep: 'y' };
            run('lm-startup-storage-reset', { localStorage: store });
            assert.deepEqual(store, { 's/s': 'x', keep: 'y' }, rel + ' ' + String(mode) + ': storage untouched');
            const touched: string[] = [];
            run('lm-startup-facebook-sdk', { document: { getElementsByTagName: () => { touched.push('tags'); return []; }, getElementById: () => { touched.push('id'); return null; }, createElement: () => { touched.push('create'); return {}; } } });
            assert.deepEqual(touched, [], rel + ' ' + String(mode) + ': no SDK tag');
            continue;
        }
        const store: Record<string, string> = { 's/s': 'x', keep: 'y' };
        run('lm-startup-storage-reset', { localStorage: store });
        assert.deepEqual(store, { keep: 'y' }, rel + ': s/s removed');
        const logs: unknown[] = [];
        const blocked = new Proxy({}, { deleteProperty() { throw new Error('storage blocked'); } });
        run('lm-startup-storage-reset', { localStorage: blocked, console: { log: (...a: unknown[]) => logs.push(a[0]) } });
        assert.deepEqual(logs, ['[Legend] localStorage is not available'], rel + ': storage error logged');
        const inserted: Array<{ id: string; src: string }> = [];
        const first = { parentNode: { insertBefore: (el: { id: string; src: string }) => { inserted.push(el); } } };
        const sdkDoc = (existing: boolean) => ({
            document: {
                getElementsByTagName: () => [first],
                getElementById: (id: string) => (existing && id === 'facebook-jssdk' ? {} : null),
                createElement: () => ({ id: '', src: '' })
            }
        });
        run('lm-startup-facebook-sdk', sdkDoc(true));
        assert.equal(inserted.length, 0, rel + ': SDK tag not added twice');
        run('lm-startup-facebook-sdk', sdkDoc(false));
        assert.deepEqual(inserted, [{ id: 'facebook-jssdk', src: 'https://connect.facebook.net/en_US/sdk.js' }], rel + ': SDK URL');
    }
    /* #216: the referral region only removes the two write-only invitation keys an older visit stored */
    const referral = inlineFixture.requiredInline(inlineFixture.readInlineFixtures(root, 'play.html', fs.readFileSync(path.join(root, 'play.html'), 'utf8')), 'lm-startup-referral-compat');
    const refStore: Record<string, string> = { lm_referrer: 'abc', lm_ref_time: '1', keep: 'y' };
    vm.runInNewContext(referral.code, { location: { search: '?ref=abc' }, localStorage: { setItem: (k: string, v: string) => { refStore[k] = v; }, removeItem: (k: string) => { delete refStore[k]; } } });
    assert.deepEqual(refStore, { keep: 'y' }, 'play.html: referral keys removed, nothing written');
    vm.runInNewContext(referral.code, { localStorage: { removeItem: () => { throw new Error('storage blocked'); } } });
    console.log('ok startup regions: storage reset and Facebook SDK URL of the game page (other modes do nothing); referral keys removed');
}

/* #114 AL: launch auto-join (modules/server/auto-join.js) with the typed SNEZ search records
 * (LmSnezRecord) and client (LmSnezClient): ?player= and server-token lookups, stale and superseded
 * replies, pagehide and bfcache, boot failure, connect exceptions, region/mode votes, history URLs,
 * the private-room timer, autoplay and the duplicate-script guard. No socket or network. */
function verifyAutoJoinLifecycle(): void {
    /* with the game mode's writer it calls (world-state.js lmSetGameMode, STATE-5) and the autoplay
     * writer (lib-guard.js lmSetAutoPlay, event-driven EV-6) */
    const script = sourcePaths.readWorldSetters(root) + sourcePaths.readStateTable(root) + fs.readFileSync(path.join(root, 'LMexpress/modules/server/auto-join.js'), 'utf8');
    /* the launch state (?player=, ?autoplayer=) is read through LM.launch, the frozen accessor of
     * modules/boot/launch-params.js over the window aliases (a changed alias is seen) */
    const launchParams = fs.readFileSync(path.join(root, 'LMexpress/modules/boot/launch-params.js'), 'utf8');
    type Rec = { nickname: string; token: string; region: string; mode: string; country: string };
    type Client = { onDataReady: ((count: number, results: Rec[]) => void) | null; onCloseCallback: (() => void) | null; isCurrent(): boolean; connect(): void; disconnect(): void; finish(records: Rec[]): void };
    type Entry = Array<string | boolean>;
    interface Opts { url?: string; integrity?: boolean; connectFail?: boolean }
    interface AutoJoinCtx extends vm.Context {
        window: AutoJoinCtx;
        document: { documentElement: object; URL: string };
        LM: { boot?: { initState: string }; server?: { supersedeLaunchWork?: () => void; whenServerTokenReady?: unknown } };
        searchedplayer: string | null;
        autoplayplayer?: string;
        autoPlay?: boolean;
        legendmod: { integrity: boolean; gameMode: string; _connectSeq?: number };
        master: { region?: string; gameMode?: string };
        application?: { serverToken: string; ws: string };
        currentIP: string;
        region?: string;
        realmode?: string;
        getSNEZServers(...args: string[]): Client;
        joinPLAYERonstart(): void;
        joinSERVERfindinfo(waitForReady?: boolean): void;
        joinROOMonstart(): void;
    }
    const record = (nickname = 'alice', token = 'arena', region = 'EU', mode = ':ffa'): Rec => ({ nickname, token, region, mode, country: '' });
    function fixture(o: Opts = {}) {
        const log: Entry[] = [], clients: Client[] = [], listeners: Record<string, (e: { persisted: boolean }) => void> = {};
        const activeClients: Record<string, Client> = {};
        const timers = new Map<number, { fn: () => void; ms: number }>();
        const values: Record<string, unknown> = { '#searchInput': 'original', '#server-token': ' arena ', '#nick': 'me', '#region': 'US', '#gamemode': ':party' };
        let id = 0;
        const ctx = {
            document: { documentElement: {}, URL: o.url || 'https://legendmod.ml/play' },
            location: { href: 'https://legendmod.ml/play' },
            searchedplayer: 'alice', currentIP: 'arena', stateObj: {},
            // Real launch must never call the settings override owner, even when it is available.
            lmSettingsOverride() { throw new Error('auto-join must preserve player settings'); },
            legendmod: { integrity: o.integrity ?? true, gameMode: ':party' },
            /* the real master-client.js below: the owner of the region copies (STATE-8) */
            _lmMaster_config: true, LMagarioheaders: {},
            addEventListener(k: string, fn: (e: { persisted: boolean }) => void) { listeners[k] = fn; },
            setTimeout(fn: () => void, ms: number) { timers.set(++id, { fn, ms }); return id; },
            clearTimeout(n: number) { timers.delete(n); },
            getParameterByName: (k: string) => (k === 'room' ? 'ABC234' : null),
            _lmSelectHasValue: (sel: string, v: string) => (sel === '#region' ? ['EU', 'US', 'Asia'] : [':ffa', ':party']).includes(v),
            _lmServerKey,
            connectto(token: string, source: string) { log.push(['connectto', token, source]); },
            connectto2(v: string) { log.push(['region', v]); },
            connectto3(v: string) { log.push(['mode', v]); },
            _lmRoomOpen(...a: string[]) { log.push(['room', ...a]); },
            history: { pushState(_s: unknown, _t: unknown, url: string) { log.push(['history', url]); } },
            toastr: { info(s: string) { log.push(['info', s]); return { css(k: string, v: string) { log.push(['css', k, v]); } }; }, error(s: string) { log.push(['error', s]); } },
            _lmxT: (k: string, v: unknown) => k + ':' + JSON.stringify(v),
            _lmxE: (k: string, v: unknown) => k + ':' + JSON.stringify(v),
            getSNEZServers(...args: string[]): Client {
                log.push(['lookup', ...args]);
                const purpose = args.length > 1 ? 'lookup' : 'search';
                const previous = activeClients[purpose];
                const c: Client = {
                    onDataReady: null,
                    onCloseCallback: null,
                    isCurrent() { return activeClients[purpose] === c; },
                    connect() { log.push(['connect', this === c]); if (o.connectFail) throw new Error('failed'); },
                    disconnect() { log.push(['disconnect', this === c]); },
                    finish(records: Rec[]) { const cb = this.onDataReady; this.onDataReady = null; this.disconnect(); if (cb) cb(records.length, records); }
                };
                clients.push(c);
                activeClients[purpose] = c;
                if (previous) {
                    const close = previous.onCloseCallback;
                    previous.onCloseCallback = null;
                    previous.onDataReady = null;
                    previous.disconnect();
                    if (close) close();
                }
                return c;
            },
            $(sel: string) {
                return {
                    val(...a: unknown[]) { if (a.length) { values[sel] = a[0]; return this; } return values[sel]; },
                    click() { log.push(['click', sel]); }, trigger() { }, off() { }, one() { }, length: 1
                };
            }
        } as unknown as AutoJoinCtx;
        ctx.window = ctx;
        vm.createContext(ctx);
        testHelpers.loadNamespace(ctx);
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/engine/master/master-client.js'), 'utf8'), ctx);
        Object.assign(ctx.master, { region: 'US', gameMode: ':party' });
        vm.runInContext(launchParams, ctx);
        vm.runInContext(script, ctx);
        return { ctx, log, clients, listeners, timers, values };
    }
    type Fixture = ReturnType<typeof fixture>;
    const connections = (f: Fixture) => f.log.filter((x) => x[0] === 'connectto');
    const histories = (f: Fixture) => f.log.filter((x) => x[0] === 'history');
    const active = (f: Fixture) => f.clients.map((c) => typeof c.onDataReady === 'function');
    const cases: Array<[string, Opts, (f: Fixture) => void, (f: Fixture) => void]> = [
        ['player match', {}, (f) => { f.ctx.joinPLAYERonstart(); f.clients[0].finish([record('<alice>')]); }, (f) => {
            assert.deepEqual(connections(f), [['connectto', 'arena', 'lm-launch']]);
            assert.deepEqual(f.log.filter((x) => x[0] === 'region' || x[0] === 'mode'), [['region', 'EU'], ['mode', ':ffa']]);
            assert(f.log.some((x) => x[0] === 'info' && String(x[1]).includes('&lt;alice&gt;')), 'the found nickname is escaped');
        }],
        ['empty results', {}, (f) => { f.ctx.joinPLAYERonstart(); f.clients[0].finish([]); }, (f) => assert.equal(connections(f).length, 0)],
        ['missing region and mode', {}, (f) => { f.ctx.joinPLAYERonstart(); f.clients[0].finish([record('alice', 'arena', '', '')]); }, (f) => {
            assert.equal(connections(f).length, 1);
            assert.equal(f.log.filter((x) => x[0] === 'region' || x[0] === 'mode').length, 0);
        }],
        ['stale player', {}, (f) => { f.ctx.joinPLAYERonstart(); f.ctx.searchedplayer = 'bob'; f.clients[0].finish([record()]); }, (f) => assert.equal(connections(f).length, 0)],
        ['changed search box', {}, (f) => { f.ctx.joinPLAYERonstart(); f.values['#searchInput'] = 'bob'; f.clients[0].finish([record()]); }, (f) => assert.equal(connections(f).length, 0)],
        ['changed root', {}, (f) => { f.ctx.joinPLAYERonstart(); f.ctx.document.documentElement = {}; f.clients[0].finish([record()]); }, (f) => assert.equal(connections(f).length, 0)],
        ['superseded player', {}, (f) => {
            f.ctx.joinPLAYERonstart(); const cb = f.clients[0].onDataReady!;
            f.ctx.joinPLAYERonstart(); cb(1, [record('old', 'old')]); f.clients[1].finish([record()]);
        }, (f) => assert.deepEqual(connections(f), [['connectto', 'arena', 'lm-launch']])],
        ['pagehide cancels', {}, (f) => {
            f.ctx.joinPLAYERonstart(); const cb = f.clients[0].onDataReady!;
            f.listeners['pagehide']({ persisted: false }); cb(1, [record()]); f.ctx.joinPLAYERonstart();
        }, (f) => {
            assert.equal(connections(f).length, 0);
            assert.equal(f.log.filter((x) => x[0] === 'lookup').length, 1);
            assert.deepEqual(active(f), [false]);
        }],
        ['bfcache keeps the lookup', {}, (f) => { f.ctx.joinPLAYERonstart(); f.listeners['pagehide']({ persisted: true }); f.clients[0].finish([record()]); }, (f) => assert.equal(connections(f).length, 1)],
        ['boot failure', {}, (f) => { f.ctx.LM.boot = { initState: 'failed' }; f.ctx.joinPLAYERonstart(); f.ctx.joinSERVERfindinfo(); }, (f) => assert.equal(f.log.length, 0)],
        ['connect exception', { connectFail: true }, (f) => assert.throws(() => f.ctx.joinPLAYERonstart(), /failed/), (f) => {
            assert.deepEqual(active(f), [false]);
            assert(f.log.some((x) => x[0] === 'disconnect' && x[1] === true), 'the failed client is disconnected');
        }],
        ['server majority', {}, (f) => {
            f.ctx.joinSERVERfindinfo();
            f.clients[0].finish([record('me', 'arena', 'US', ':party'), record('a'), record('b'), record('c', 'arena', 'US', ':party')]);
        }, (f) => {
            assert.equal(f.values['#region'], 'EU');
            assert.equal(f.values['#gamemode'], ':ffa');
            assert.equal(f.ctx.legendmod.gameMode, ':ffa');
            assert.deepEqual([f.ctx.master.region, f.ctx.master.gameMode], ['EU', ':ffa']);
            assert.equal(f.values['#searchInput'], 'original');
            assert.deepEqual(histories(f), [['history', '?sip=arena&r=EU&m=:ffa']]);
        }],
        /* #146 LM-SEARCH-09: a nickname or a longer token that contains the token is listed too; only
         * the players on this server vote (before: EU/:ffa won 2-1 from the other arenas) */
        ['other arenas do not vote', {}, (f) => {
            f.ctx.joinSERVERfindinfo();
            f.clients[0].finish([record('arenaFan', 'other', 'EU', ':ffa'), record('b', 'arena1234', 'EU', ':ffa'), record('real', 'arena', 'US', ':party')]);
        }, (f) => {
            assert.deepEqual([f.values['#region'], f.values['#gamemode']], ['US', ':party'], 'LM-SEARCH-09: the region and mode of this arena');
            assert.deepEqual(histories(f), [['history', '?sip=arena&r=US&m=:party']]);
        }],
        ['RA-14-04 joint majority', {}, (f) => {
            f.ctx.joinSERVERfindinfo();
            f.clients[0].finish([record('a'), record('b'), record('c'), record('d', 'arena', 'US', ':party'), record('e', 'arena', 'US', ':party'), record('f', 'arena', 'Asia', ':party'), record('g', 'arena', 'Asia', ':party')]);
        }, (f) => {
            assert.deepEqual([f.values['#region'], f.values['#gamemode']], ['EU', ':ffa']);
            assert.deepEqual([f.ctx.region, f.ctx.realmode], ['EU', ':ffa'], 'RA-14-04: launch copies retain the winning pair');
            assert.deepEqual(histories(f), [['history', '?sip=arena&r=EU&m=:ffa']]);
        }],
        ['RA-14-04 complementary partial votes cannot manufacture a pair', {}, (f) => {
            f.ctx.joinSERVERfindinfo();
            f.clients[0].finish([record('a', 'arena', 'EU', 'null'), record('b', 'arena', 'null', ':ffa')]);
        }, (f) => {
            assert.equal(histories(f).length, 0);
            assert.deepEqual([f.values['#region'], f.values['#gamemode']], ['US', ':party']);
        }],
        ['RA-14-04 partial votes cannot override a complete pair', {}, (f) => {
            f.ctx.joinSERVERfindinfo();
            f.clients[0].finish([record('a', 'arena', 'US', ':party'), record('b', 'arena', 'EU', 'null'), record('c', 'arena', 'EU', 'null'), record('d', 'arena', 'null', ':ffa'), record('e', 'arena', 'null', ':ffa')]);
        }, (f) => assert.deepEqual(histories(f), [['history', '?sip=arena&r=US&m=:party']])],
        ['invalid votes', {}, (f) => { f.ctx.joinSERVERfindinfo(); f.clients[0].finish([record('a', 'arena', 'null', ':invalid')]); }, (f) => assert.equal(histories(f).length, 0)],
        ['vote tie keeps the first', {}, (f) => { f.ctx.joinSERVERfindinfo(); f.clients[0].finish([record('a'), record('b', 'arena', 'US', ':party')]); }, (f) => assert.equal(f.values['#region'], 'EU')],
        ['github history', { url: 'https://jimboy3100.github.io/play' }, (f) => { f.ctx.joinSERVERfindinfo(); f.clients[0].finish([record()]); }, (f) => assert.deepEqual(histories(f), [['history', '/play?sip=arena']])],
        ['history without integrity', { integrity: false }, (f) => { f.ctx.joinSERVERfindinfo(); f.clients[0].finish([record()]); }, (f) => assert.deepEqual(histories(f), [['history', '?sip=arena']])],
        ['short token', {}, (f) => { f.values['#server-token'] = '  abc '; f.ctx.joinSERVERfindinfo(); }, (f) => assert.equal(f.log.length, 0)],
        ['superseded info', {}, (f) => {
            f.ctx.joinSERVERfindinfo(); const cb = f.clients[0].onDataReady!;
            f.ctx.joinSERVERfindinfo(); cb(1, [record()]); f.clients[1].finish([record()]);
        }, (f) => assert.equal(histories(f).length, 1)],
        /* #146 LM-B41: the player switched to another server with no new lookup: the old server's records
         * write no address, region or mode of the new one */
        ['another server, no new lookup', {}, (f) => {
            f.ctx.joinSERVERfindinfo(); f.values['#server-token'] = 'arenaB'; f.clients[0].finish([record()]);
        }, (f) => {
            assert.equal(histories(f).length, 0);
            assert.deepEqual([f.values['#region'], f.values['#gamemode'], f.ctx.master.region], ['US', ':party', 'US']);
        }],
        /* RA-14-03: the input can stay on A while the authoritative connection has moved to B. */
        ['actual session changed, draft unchanged', {}, (f) => {
            f.ctx.application = { serverToken: 'arena', ws: 'wss://arena-a.test' };
            f.ctx.joinSERVERfindinfo();
            f.ctx.application.serverToken = 'arenaB';
            f.ctx.application.ws = 'wss://arena-b.test';
            f.ctx.currentIP = 'arenaB';
            f.clients[0]!.finish([record()]);
        }, (f) => {
            assert.equal(histories(f).length, 0);
            assert.deepEqual([f.values['#region'], f.values['#gamemode'], f.ctx.master.region], ['US', ':party', 'US']);
        }],
        ['private routing query is not sent for optional metadata', {}, (f) => {
            f.ctx.application = { serverToken: 'example.test/arena?ticket=synthetic', ws: 'wss://example.test/arena?ticket=synthetic' };
            f.ctx.joinSERVERfindinfo();
        }, (f) => {
            assert.equal(f.clients.length, 0);
            assert.equal(f.timers.size, 0);
            assert.equal(histories(f).length, 0);
        }],
        ['same token on a newer connection generation', {}, (f) => {
            f.ctx.application = { serverToken: 'arena', ws: 'wss://arena-a.test' };
            f.ctx.legendmod._connectSeq = 1;
            f.ctx.joinSERVERfindinfo();
            f.ctx.legendmod._connectSeq = 2;
            f.clients[0]!.finish([record()]);
        }, (f) => assert.equal(histories(f).length, 0)],
        ['explicit choice cancels metadata', {}, (f) => {
            f.ctx.joinSERVERfindinfo();
            const cb = f.clients[0]!.onDataReady!;
            f.ctx.LM.server!.supersedeLaunchWork!();
            cb(1, [record()]);
        }, (f) => {
            assert.equal(histories(f).length, 0);
            assert.equal(f.timers.size, 0);
            assert.deepEqual(active(f), [false]);
        }],
        ['button lookup waits for confirmed new session', {}, (f) => {
            const ready: Array<(t: string) => void> = [];
            f.ctx.application = { serverToken: 'arena', ws: 'wss://arena-a.test' };
            f.ctx.LM.server!.whenServerTokenReady = (cb: (t: string) => void) => { ready.push(cb); return () => { }; };
            f.ctx.joinSERVERfindinfo(true);
            assert.equal(f.clients.length, 0, 'no metadata lookup of the old session');
            f.ctx.application.serverToken = 'arenaB';
            f.ctx.application.ws = 'wss://arena-b.test';
            f.ctx.currentIP = 'arenaB';
            ready[0]!('arenaB');
            assert.deepEqual(f.log.filter((x) => x[0] === 'lookup'), [['lookup', 'NoText', 'arenaB']]);
            f.clients[0]!.finish([record('other', 'arenaB')]);
        }, (f) => {
            assert.deepEqual(histories(f), [['history', '?sip=arenaB&r=EU&m=:ffa']]);
            assert.equal(f.timers.size, 0);
        }],
        ['metadata ready timeout removes waiter', {}, (f) => {
            let removed = false;
            f.ctx.LM.server!.whenServerTokenReady = () => () => { removed = true; };
            f.ctx.joinSERVERfindinfo(true);
            const deadline = [...f.timers.values()].find((t) => t.ms === 10000);
            assert(deadline, 'metadata readiness has a deadline');
            deadline.fn();
            assert(removed);
        }, (f) => { assert.equal(f.clients.length, 0); assert.equal(f.timers.size, 0); }],
        ['metadata relay timeout ignores late reply', {}, (f) => {
            f.ctx.joinSERVERfindinfo();
            const cb = f.clients[0]!.onDataReady!;
            const deadline = [...f.timers.values()].find((t) => t.ms === 8000);
            assert(deadline, 'metadata lookup has a deadline');
            deadline.fn();
            cb(1, [record()]);
        }, (f) => {
            assert.equal(histories(f).length, 0);
            assert.deepEqual(active(f), [false]);
            assert.equal(f.timers.size, 0);
        }],
        /* #146 LM-B40: a newer explicit Join / Connect (app-ui-bindings.js supersedeRoomRequest) ends the
         * pending launch joins: the player search's result and the room timer connect nothing; a later
         * lookup still works (nothing abandoned for good) */
        ['explicit choice supersedes launch work', {}, (f) => {
            f.ctx.joinPLAYERonstart(); f.ctx.joinROOMonstart();
            const cb = f.clients[0]!.onDataReady;
            f.ctx.LM.server!.supersedeLaunchWork!();
            if (cb) cb(1, [record()]);
            [...f.timers.values()].forEach((t) => t.fn());
            f.ctx.joinSERVERfindinfo(); f.clients[1]!.finish([record()]);
        }, (f) => {
            assert.equal(connections(f).length, 0);
            assert.equal(f.log.filter((x) => x[0] === 'room').length, 0);
            assert.equal(f.timers.size, 0);
            assert.deepEqual(histories(f), [['history', '?sip=arena&r=EU&m=:ffa']]);
        }],
        ['room timer once', {}, (f) => {
            f.ctx.joinROOMonstart(); f.ctx.joinROOMonstart();
            assert.deepEqual([...f.timers.values()].map((t) => t.ms), [1500]);
            [...f.timers.values()][0].fn();
        }, (f) => assert.deepEqual(f.log, [['room', 'join', 'ABC234']])],
        ['room canceled on pagehide', {}, (f) => { f.ctx.joinROOMonstart(); f.listeners['pagehide']({ persisted: false }); }, (f) => {
            assert.equal(f.timers.size, 0);
            assert.equal(f.log.length, 0);
        }],
        ['autoplay', {}, (f) => { f.ctx.searchedplayer = null; f.ctx.autoplayplayer = 'yes'; f.ctx.joinPLAYERonstart(); }, (f) => {
            assert.equal(f.ctx.autoPlay, true);
            assert.equal(f.values['#nick'], 'LM Autoplay');
        }],
        /* #146 LM-SEARCH-15: the exact nickname before a longer one listed first (before: AliceFan's server) */
        ['exact nickname first', {}, (f) => { f.ctx.joinPLAYERonstart(); f.clients[0]!.finish([record('aliceFan', 'other'), record(' ALICE ', 'correct')]); }, (f) => {
            assert.deepEqual(connections(f), [['connectto', 'correct', 'lm-launch']], 'LM-SEARCH-15: the exact nickname is followed');
        }],
        ['server-only match is no player', {}, (f) => { f.ctx.joinPLAYERonstart(); f.clients[0]!.finish([record('bob', 'alice-arena')]); }, (f) => {
            assert.equal(connections(f).length, 0, 'LM-SEARCH-15: a record that matched by its server is not followed');
        }],
        /* #146 LM-SEARCH-16: ?player= with autoplay: nothing before the lookup; the autoplay starts once the
         * found server's join made its connection (before: Play and autoplay at once, on the server open then) */
        ['autoplay waits for the player\'s server', {}, (f) => {
            const ready: Array<(t: string) => void> = [];
            f.ctx.LM.server!.whenServerTokenReady = (cb: (t: string) => void) => { ready.push(cb); return () => { }; };
            f.ctx.autoplayplayer = 'yes';
            f.ctx.joinPLAYERonstart();
            assert.equal(f.ctx.autoPlay, undefined, 'LM-SEARCH-16: no autoplay before the lookup');
            assert.equal(f.values['#nick'], 'me');
            f.clients[0]!.finish([record()]);
            assert.equal(f.ctx.autoPlay, undefined, 'LM-SEARCH-16: no autoplay before the join connected');
            assert.equal(ready.length, 1);
            ready[0]!('arena');
        }, (f) => {
            assert.equal(f.ctx.autoPlay, true);
            assert.equal(f.values['#nick'], 'LM Autoplay');
            assert.equal(f.timers.size, 0, 'the bound timer is cleared');
        }],
        ['autoplay: another server joined meanwhile', {}, (f) => {
            const ready: Array<(t: string) => void> = [];
            f.ctx.LM.server!.whenServerTokenReady = (cb: (t: string) => void) => { ready.push(cb); return () => { }; };
            f.ctx.autoplayplayer = 'yes';
            f.ctx.joinPLAYERonstart();
            f.clients[0]!.finish([record()]);
            ready[0]!('elsewhere');
        }, (f) => { assert.equal(f.ctx.autoPlay, undefined); assert.equal(f.values['#nick'], 'me'); }],
        ['autoplay: player not found plays here', {}, (f) => { f.ctx.autoplayplayer = 'yes'; f.ctx.joinPLAYERonstart(); f.clients[0]!.finish([]); }, (f) => {
            assert.equal(f.ctx.autoPlay, true);
        }],
        /* RA-14-05: lookup and destination readiness are owned by one bounded player launch. */
        ['silent relay timeout is not player absent', {}, (f) => {
            f.ctx.autoplayplayer = 'yes';
            f.ctx.joinPLAYERonstart();
            const cb = f.clients[0]!.onDataReady!;
            const deadline = [...f.timers.values()].find((t) => t.ms === 8000);
            assert(deadline, 'initial player lookup has a deadline');
            deadline.fn();
            cb(1, [record()]);
        }, (f) => {
            assert.equal(connections(f).length, 0);
            assert.equal(f.ctx.autoPlay, undefined);
            assert.deepEqual(active(f), [false]);
            assert.equal(f.timers.size, 0);
        }],
        ['relay close is not an authoritative empty list', {}, (f) => {
            f.ctx.autoplayplayer = 'yes';
            f.ctx.joinPLAYERonstart();
            const close = f.clients[0]!.onCloseCallback;
            assert(close, 'player lookup has a close callback');
            close();
        }, (f) => {
            assert.equal(f.ctx.autoPlay, undefined);
            assert.deepEqual(active(f), [false]);
            assert.equal(f.timers.size, 0);
        }],
        ['synchronous destination event waits until join metadata is applied', {}, (f) => {
            let ready: ((t: string) => void) | undefined;
            f.ctx.LM.server!.whenServerTokenReady = (cb: (t: string) => void) => { ready = cb; return () => { }; };
            f.ctx.application = { serverToken: 'old', ws: 'wss://old.test' };
            f.ctx.autoplayplayer = 'yes';
            Object.assign(f.ctx, { connectto(token: string, origin: string) {
                f.log.push(['connectto', token, origin]);
                f.ctx.application = { serverToken: token, ws: 'wss://new.test' };
                ready!(token);
                assert.equal(f.ctx.autoPlay, undefined, 'autoplay does not run inside the join click');
            } });
            f.ctx.joinPLAYERonstart();
            f.clients[0]!.finish([record()]);
        }, (f) => {
            assert.equal(f.ctx.autoPlay, true);
            assert.equal(f.timers.size, 0);
            const modeAt = f.log.findIndex((x) => x[0] === 'mode');
            const playAt = f.log.findIndex((x) => x[0] === 'click' && String(x[1]).includes('btn-play-guest'));
            assert(modeAt >= 0 && playAt > modeAt, 'mode is applied before autoplay');
        }],
        ['competing search cancels destination waiter', {}, (f) => {
            const ready: Array<(t: string) => void> = [];
            let removed = false;
            f.ctx.LM.server!.whenServerTokenReady = (cb: (t: string) => void) => { ready.push(cb); return () => { removed = true; }; };
            f.ctx.autoplayplayer = 'yes';
            f.ctx.joinPLAYERonstart();
            f.clients[0]!.finish([record()]);
            f.ctx.getSNEZServers();
            ready[0]!('arena');
            assert(removed, 'superseding query removes destination readiness waiter');
        }, (f) => {
            assert.equal(connections(f).length, 1);
            assert.equal(f.ctx.autoPlay, undefined);
            assert.equal(f.timers.size, 0);
        }],
        ['requested player without relay does not autoplay here', {}, (f) => {
            f.ctx.autoplayplayer = 'yes';
            Object.assign(f.ctx, { getSNEZServers: undefined });
            f.ctx.joinPLAYERonstart();
        }, (f) => assert.equal(f.ctx.autoPlay, undefined)],
        ['duplicate script', {}, (f) => {
            const before = f.ctx.joinPLAYERonstart;
            vm.runInContext(script, f.ctx);
            assert.equal(f.ctx.joinPLAYERonstart, before);
        }, (f) => assert.equal(f.log.length, 0)]
    ];
    for (const [name, o, act, check] of cases) {
        const f = fixture(o);
        act(f);
        try { check(f); } catch (e) { throw new Error('AL auto-join ' + name + ': ' + (e as Error).message); }
    }
    console.log('ok auto-join: ' + cases.length + ' launch lookup, cancel, vote and history cases');
}

/* One server token comparison: _lmServerKey (stats/history-badges.js) replaced the copies of
 * server-search.js (tokenKey: joinOutcome), auto-join.js (tokenKey: the lookup and autoplay guards;
 * sameToken: the region / mode vote) and server-browser.js (sbHostKey: the arena key, also of the saved
 * favourites). Each old copy is kept here as it was; the helper gives their outputs on a table of
 * tokens, except the differences listed below, and no file has its own copy again. */
function verifyServerKey(): void {
    const s = (v: unknown) => String(v == null ? '' : v).trim();
    const oldArena = (v: unknown) => s(v).replace(/^wss?:\/\//i, '').replace(/[?#].*$/, '').replace(/:443(?=\/|$)/, '').replace(/\/+$/, '').toLowerCase();
    const aliases: Array<[unknown, unknown]> = [
        ['wss://live-arena-abc123.agar.io:443', 'WSS://LIVE-ARENA-ABC123.AGAR.IO:443/'],
        ['abc1234', 'ABC1234'], ['ws://192.168.1.10:1501', '192.168.1.10:1501/'],
        ['wss://Example.Test/Arena?key=ABC', 'example.test/Arena?key=ABC'],
        ['wss://[2001:DB8::1]:8443/Arena%2F', '[2001:db8::1]:8443/Arena%2F'],
        ['host.test/?srv=2', 'host.test?srv=2'], [null, undefined]
    ];
    const distinct: Array<[unknown, unknown]> = [
        ['wss://example.test/Arena', 'wss://example.test/arena'],
        ['host.test/path?key=ABC', 'host.test/path?key=abc'],
        ['host.test/path?key=a/', 'host.test/path?key=a'],
        ['host.test/path/', 'host.test/path'], ['host.test//', 'host.test/'],
        ['host.test/path%2F', 'host.test/path%2f'],
        ['host.test:8443/path', 'host.test:9443/path'],
        ['host.test:443/path', 'host.test/path'],
        ['host.test/path?a=1&b=2', 'host.test/path?b=2&a=1'],
        ['legendworld.legendmod.ml:2053/?srv=2', 'wss://legendworld.legendmod.ml:2053/?srv=1'],
        ['https://host.test:8080', 'host.test:8080'],
        ['replay^ABC', 'replay^abc']
    ];
    for (const [a, b] of aliases) assert.equal(_lmServerKey(a), _lmServerKey(b), 'RA-14-06: equivalent authority/token ' + String(a));
    for (const [a, b] of distinct) assert.notEqual(_lmServerKey(a), _lmServerKey(b), 'RA-14-06: distinct routing identity ' + String(a));
    const tokens = [...aliases.flat(), ...distinct.flat(), 'wss://web-arenas-live-v25-0.agario.miniclippt.com/eu-central-1/1-2-3-4/?token=x#f',
        'wss://expanding.land/el-room/ABC234?t=ticket', 'expanding.land/el-room/ABC234'];
    for (const t of tokens) assert.equal(_lmServerKey(t, true), oldArena(t), 'arena-only grouping unchanged: ' + String(t));
    for (const [rel, copy] of [['LMexpress/modules/server/server-search.ts', 'function tokenKey('], ['LMexpress/modules/server/auto-join.ts', 'function tokenKey('],
        ['LMexpress/modules/server/auto-join.ts', 'function sameToken('], ['LMexpress/engine/core/ui/server-browser.ts', 'function sbHostKey(']] as const) {
        assert(!fs.readFileSync(path.join(root, rel), 'utf8').includes(copy), rel + ' has no copy of its own (' + copy + ')');
    }
    console.log('ok server key: ' + tokens.length + ' tokens, the server search, launch joins and server finder share _lmServerKey');
}

/* #146 search flows: the search button and HUD (boot/event-bindings.js), the relay search client and
 * presence (server/snez-relay.js) and the server / player search (server/server-search.js), the real
 * files in one context with a recording jQuery, fake timers and fake sockets. No network. */
function verifyServerSearch(): void {
    type Fn = (...a: unknown[]) => unknown;
    const handlers: Record<string, Fn[]> = {};
    const values: Record<string, string> = {};
    const texts: Record<string, string> = {};
    const classes: Record<string, Set<string>> = { '#searchSpan>i': new Set(['fa', 'fa-search']) };
    const clicks: string[] = [];
    const toasts: string[] = [];
    const copied: string[] = [];
    /* what the page's copy (clipboard.js copySync) answers: false when the browser refused it */
    const copyAnswer = { ok: true };
    let searchCalls: string[] = [];
    const timers = new Map<number, { fn: () => void; ms: number; every: boolean }>();
    let timerId = 0;
    /* runs (once) the timers of this delay */
    const fire = (ms: number) => { for (const [id, t] of [...timers]) if (t.ms === ms) { if (!t.every) timers.delete(id); t.fn(); } };
    const sockets: FakeWs[] = [];
    class FakeWs {
        static OPEN = 1;
        OPEN = 1;
        readyState = 0;
        sent: string[] = [];
        closed = false;
        onopen: (() => void) | null = null;
        onclose: (() => void) | null = null;
        onerror: (() => void) | null = null;
        onmessage: ((e: { data: string }) => void) | null = null;
        constructor(public url: string) { sockets.push(this); }
        send(d: string) { this.sent.push(d); }
        close() { this.closed = true; this.readyState = 3; }
        open() { this.readyState = 1; if (this.onopen) this.onopen(); }
        reply(type: string, data: unknown) { if (this.onmessage) this.onmessage({ data: JSON.stringify({ type, data }) }); }
    }
    const jq = (sel: string): unknown => {
        const self: unknown = new Proxy(function () { }, {
            get(_t, k) {
                if (k === 'length') return 1;
                if (k === '0') return { style: { setProperty() { } } };
                if (k === 'val') return (...a: unknown[]) => { if (a.length) { values[sel] = String(a[0]); return self; } return values[sel] ?? ''; };
                if (k === 'text') return () => texts[sel] ?? '';
                if (k === 'addClass') return (c: string) => { const s = (classes[sel] = classes[sel] || new Set()); c.split(/\s+/).filter(Boolean).forEach((x) => s.add(x)); return self; };
                if (k === 'removeClass') return (c: string) => { const s = (classes[sel] = classes[sel] || new Set()); c.split(/\s+/).filter(Boolean).forEach((x) => s.delete(x)); return self; };
                if (k === 'click' || k === 'bind' || k === 'on' || k === 'keyup' || k === 'mouseenter' || k === 'mouseleave' || k === 'blur') {
                    return (...a: unknown[]) => {
                        const fn = a.find((x) => typeof x === 'function') as Fn | undefined;
                        const ev = typeof a[0] === 'string' ? a[0] : String(k);
                        if (fn) { (handlers[sel + ' ' + ev] = handlers[sel + ' ' + ev] || []).push(fn); return self; }
                        if (k === 'click') { clicks.push(sel); for (const h of handlers[sel + ' click'] || []) h({}); }
                        return self;
                    };
                }
                return () => self;
            }
        });
        return self;
    };
    const toast = new Proxy({}, { get: (_t, k) => (s: unknown) => { toasts.push(String(k) + ':' + String(s)); return { css() { return this; } }; } });
    const elements: Record<string, { value: string; addEventListener(): void }> = {};
    for (const id of ['nick', 'server-token', 'clantag', 'server-reconnect']) elements[id] = { value: id === 'nick' ? 'Me' : '', addEventListener() { } };
    const living = { n: 0 };
    const store: Record<string, string> = {};
    const ctx = {
        console: { log() { }, warn() { } },
        URL, WebSocket: FakeWs, toastr: toast,
        document: { documentElement: {}, cookie: '', URL: 'https://legendmod.ml/play', getElementById: (id: string) => elements[id] || null, addEventListener() { } },
        location: { pathname: '/', href: 'https://legendmod.ml/play' },
        history: { replaceState() { }, pushState() { } },
        localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } },
        addEventListener() { },
        setTimeout: (fn: () => void, ms: number) => { timers.set(++timerId, { fn, ms, every: false }); return timerId; },
        clearTimeout: (id: number) => { timers.delete(id); },
        setInterval: (fn: () => void, ms: number) => { timers.set(++timerId, { fn, ms, every: true }); return timerId; },
        clearInterval: (id: number) => { timers.delete(id); },
        $: Object.assign((sel: unknown) => jq(typeof sel === 'string' ? sel : '(node)'), { trim: (s: unknown) => String(s).trim() }),
        _lmxT: (k: string) => k,
        _lmOnLegendWebsite: () => false,
        _lmServerKey,
        copy: (s: string) => { copied.push(s); return copyAnswer.ok; },
        lmMbLiving: () => living.n,
        legendmod: { _connectSeq: 1, integrity: true, play: false },
        deleteGamemode() { },
        LM: {}
    } as unknown as vm.Context & Record<string, unknown> & {
        window: unknown; searching: boolean | undefined; showonceusers3: number | undefined; realmode: string | null | undefined; region: string | null | undefined;
        legendmod: { play: boolean };
        LM: { boot: { bindEvents(): void }; server: { searchHandler(s: string): void; changeServer(t?: boolean): void; sipToken(s: string): string } };
        getSNEZServers(ifcalled?: string, term?: string): { connect(): void; onDataReady: ((count: number, records: Array<{ token: string }>) => void) | null };
        parseSnezServer(s: string): { token: string } | null;
        searchPlayer(s: string): void;
        isValidIpAndPort(s: string): boolean;
        getParameterByName(name: string, url: string): string | null;
        SNEZServers(): void;
        searchHandler(s: string): void;
        _lmTokenBoxValue(id: string): string;
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    testHelpers.loadNamespace(ctx);
    const js = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
    /* the page's query reader (gui-context-chat.js) */
    vm.runInContext(testHelpers.needBlock(js('LMexpress/engine/core/ui/gui-context-chat.js'), 'function getParameterByName(name, url) {', 'gui-context-chat.js') + '\nwindow.getParameterByName = getParameterByName;', ctx);
    vm.runInContext(js('LMexpress/modules/server/snez-relay.js'), ctx);
    vm.runInContext(sourcePaths.readWorldSetters(root) + js('LMexpress/modules/server/server-search.js'), ctx);
    vm.runInContext(js('LMexpress/modules/boot/event-bindings.js'), ctx);
    ctx.LM.boot.bindEvents();
    const realSearch = ctx.LM.server.searchHandler;
    ctx.searchHandler = (q: string) => { searchCalls.push(q); };
    const search = (q: string) => { values['#searchInput'] = q; (handlers['#searchBtn click'] || []).forEach((h) => h({})); return sockets[sockets.length - 1]!; };
    const reset = () => { searchCalls = []; toasts.length = 0; clicks.length = 0; ctx.showonceusers3 = undefined; ctx.searching = false; timers.clear(); };

    /* LM-SEARCH-01: closing the HUD before the relay opened cancels its fallback (before: the fallback
     * searched 'Alice' with server hops 8 s later, the HUD gone) */
    let s = search('Alice');
    (handlers['#closeBtn click'] || []).forEach((h) => h({}));
    assert.equal(s.closed, true, 'LM-SEARCH-01: closing the HUD closes the relay search');
    fire(8000);
    assert.deepEqual(searchCalls, [], 'LM-SEARCH-01: no fallback search after the HUD closed');
    /* a link searched meanwhile replaces it (before: 'Alice' was searched too) */
    reset();
    s = search('Alice');
    search('wss://x.test:1');
    fire(8000);
    assert.deepEqual(searchCalls, ['wss://x.test:1'], 'LM-SEARCH-01: a link search cancels the pending relay search');
    /* LM-SEARCH-02: an open relay that never answers falls back once, and the socket is closed (before: nothing) */
    reset();
    s = search('Bob');
    s.open();
    assert.deepEqual(JSON.parse(s.sent[0]!), { type: 'search', data: 'Bob' });
    fire(8000);
    assert.deepEqual(searchCalls, ['Bob'], 'LM-SEARCH-02: an open relay without an answer falls back');
    assert.equal(s.closed, true, 'LM-SEARCH-02: the unanswered relay search is closed');
    assert(toasts.includes('warning:lmx.ex.searchServerDown'));
    /* an answer settles it: no fallback */
    reset();
    s = search('Carol');
    s.open();
    s.reply('players_list', []);
    fire(8000);
    assert.deepEqual(searchCalls, [], 'an answered relay search does not fall back');
    /* LM-SEARCH-03: the request and the matching use the query of the click (before: the box at open
     * and again at the answer) */
    reset();
    s = search('Alice');
    values['#searchInput'] = 'Bob';
    s.open();
    assert.equal(JSON.parse(s.sent[0]!).data, 'Alice', 'LM-SEARCH-03: the relay sends the submitted query');
    s.reply('players_list', [{ nickname: 'Alice', server: 'live-arena-abc1234.agar.io' }]);
    assert.equal(ctx.showonceusers3, 1, 'LM-SEARCH-03: the answer is matched with the submitted query');
    /* LM-SEARCH-06: the server info lookup does not close the player's search (before: it was closed) */
    reset();
    s = search('Dave');
    ctx.getSNEZServers('NoText', 'arena123').connect();
    assert.equal(s.closed, false, 'LM-SEARCH-06: a lookup leaves the player search open');
    s.open();
    s.reply('players_list', [{ nickname: 'Dave', server: 'live-arena-zzz.agar.io' }]);
    assert.equal(ctx.showonceusers3, 1, 'LM-SEARCH-06: the player search still gets its answer');
    fire(8000);
    assert.deepEqual(searchCalls, []);
    /* LM-SEARCH-07: an address keeps its port and path (before: both were 'example.test') */
    assert.equal(ctx.parseSnezServer('wss://example.test:8443/arena-a')!.token, 'example.test:8443/arena-a', 'LM-SEARCH-07: port and path kept');
    assert.equal(ctx.parseSnezServer('wss://example.test:9443/arena-b')!.token, 'example.test:9443/arena-b');
    assert.equal(ctx.parseSnezServer('live-arena-abc1234.agar.io&r=EU&m=:ffa')!.token, 'abc1234');

    /* RA-14-07: preserve public routing bytes and reject unknown query-bearing destinations. */
    for (const [input, token] of [
        ['wss://[2001:db8::1]:8443/Arena%2F/', '[2001:db8::1]:8443/Arena%2F/'],
        ['wss://Example.Test:443/Arena%2F', 'Example.Test:443/Arena%2F'],
        ['live-arena-[2001:db8::1]:8443/Arena%2F.agar.io&r=EU&m=:ffa', '[2001:db8::1]:8443/Arena%2F'],
        ['wss://legendworld.legendmod.ml:2053/?srv=2', 'legendworld.legendmod.ml:2053/?srv=2'],
        ['live-arena-legendworld.legendmod.ml:2053/?srv=1.agar.io&r=EU&m=:ffa', 'legendworld.legendmod.ml:2053/?srv=1'],
        ['wss://live-arena-abc1234.agar.io?r=EU&m=:ffa', 'abc1234']
    ]) assert.equal(ctx.parseSnezServer(input)!.token, token, 'RA-14-07: ' + input);
    for (const bad of [
        'wss://example.test/arena?key=ABC',
        'wss://example.test/arena?r=EU&m=:ffa',
        'wss://user:secret@example.test/arena',
        'live-arena-example.test/arena?ticket=synthetic.agar.io&r=EU&m=:ffa',
        'wss://legendworld.legendmod.ml:2053/?srv=1&ticket=synthetic',
        'wss://example.test:99999/arena',
        'wss://example.test/Arena%ZZ',
        'https://example.test/Arena'
    ]) assert.equal(ctx.parseSnezServer(bad), null, 'non-public or invalid destination must not alias: ' + bad);
    const sip = ctx.LM.server.sipToken;
    assert.equal(sip('live-arena-abc1234.agar.io'), 'abc1234');
    assert.equal(sip('example.test/live-arena-Arena?key=foo.agar.io'), 'example.test/live-arena-Arena?key=foo.agar.io');
    const beforePrivateLookup = sockets.length;
    ctx.getSNEZServers('NoText', 'example.test/arena?ticket=synthetic').connect();
    assert.equal(sockets.length, beforePrivateLookup, 'private endpoint is not sent to relay');
    const privateLaunchCount = sockets.length;
    values['#searchInput'] = '[2001:db8::1]:8443/arena?ticket=synthetic';
    ctx.getSNEZServers('NoText').connect();
    assert.equal(sockets.length, privateLaunchCount, 'private endpoint-shaped player query is not sent');
    const emailNick = search('player@example.test');
    emailNick.open();
    assert.equal(JSON.parse(emailNick.sent[0]!).data, 'player@example.test', 'ordinary email-shaped nickname is still searchable');
    emailNick.reply('players_list', []);
    const lookup = ctx.getSNEZServers('NoText', 'EXAMPLE.test:8443/Arena%2F');
    let lookupTokens: string[] = [];
    lookup.onDataReady = (_count, records) => { lookupTokens = records.map((r) => r.token); };
    lookup.connect();
    const lookupSocket = sockets[sockets.length - 1]!;
    lookupSocket.open();
    lookupSocket.reply('players_list', [
        { nickname: 'right', server: 'live-arena-example.test:8443/Arena%2F.agar.io' },
        { nickname: 'wrong', server: 'live-arena-example.test:8443/arena%2F.agar.io' }
    ]);
    assert.deepEqual(Array.from(lookupTokens), ['example.test:8443/Arena%2F'], 'lookup normalizes only authority');
    /* LM-DEEP-SEARCH-01: a search retry does not move a living multibox player (P1 dead) */
    reset();
    living.n = 1;
    ctx.LM.server.changeServer(true);
    assert(!clicks.includes('#server-reconnect'), 'LM-DEEP-SEARCH-01: no server hop while a multibox player lives');
    living.n = 0;
    ctx.LM.server.changeServer(true);
    assert.equal(clicks.filter((c) => c === '#server-reconnect').length, 1, 'a retry hops when nobody of ours lives');
    /* LM-SEARCH-04 / LM-DEEP-SEARCH-02: two copied names can match; one name repeated is one vote */
    reset();
    texts['#leaderboard-positions'] = '1. Alice2. Bob';
    ctx.searchPlayer('1. Alice 2. Bob');
    assert(!clicks.includes('#server-reconnect') && !ctx.searching, 'LM-SEARCH-04: both of two names found: this server');
    reset();
    texts['#leaderboard-positions'] = '1. Alice 2. Carol';
    ctx.searchPlayer('1. Alice 2. Alice 3. Alice 4. Bob');
    assert(clicks.includes('#server-reconnect'), 'LM-DEEP-SEARCH-02: Alice three times is one name, Bob is missing');
    /* LM-SEARCH-13: the search reads the board the server sent, not the shown column (row limit 1:
     * before, HiddenPlayer in row 2 was "not here" and the search hopped) */
    reset();
    texts['#leaderboard-positions'] = '1. Alice';
    const lbConn = ctx.legendmod as { leaderboard?: Array<{ nick: string }> };
    lbConn.leaderboard = [{ nick: 'Alice' }, { nick: 'HiddenPlayer' }];
    ctx.searchPlayer('HiddenPlayer');
    assert(!clicks.includes('#server-reconnect') && !ctx.searching, 'LM-SEARCH-13: a player past the shown rows is found here');
    reset();
    ctx.searchPlayer('Nobody');
    assert(clicks.includes('#server-reconnect'), 'LM-SEARCH-13: a name on no row still hops');
    reset();
    lbConn.leaderboard = [{ nick: 'Alice' }];
    ctx.searchPlayer('1. Alice 2. Ali 3. Al');
    assert(clicks.includes('#server-reconnect') && ctx.searching, 'RA-14-01: one row cannot satisfy three distinct fragments');
    reset();
    lbConn.leaderboard = [{ nick: 'Alice' }, { nick: 'Al' }];
    ctx.searchPlayer('1. Al 2. Alice');
    assert(!clicks.includes('#server-reconnect') && !ctx.searching, 'RA-14-01: augmenting assignment finds distinct rows despite overlap');
    reset();
    lbConn.leaderboard = [{ nick: 'Alice' }, { nick: 'Bob' }];
    ctx.searchPlayer('1.');
    assert(clicks.includes('#server-reconnect'), 'RA-14-01: rank syntax alone is not a nickname');
    reset();
    ctx.searchPlayer('Alice 2. Bob');
    assert(clicks.includes('#server-reconnect'), 'RA-14-01: matching must not span rows');
    reset();
    lbConn.leaderboard = [{ nick: 'X|Y 2. Z' }];
    ctx.searchPlayer('X|Y 2. Z');
    assert(!clicks.includes('#server-reconnect') && !ctx.searching, 'RA-14-01: literal pipe and numeric phrase preserved');
    reset();
    lbConn.leaderboard = [{ nick: 'Other' }];
    ctx.searchPlayer('1. Alice 2. Ali 3. Al');
    lbConn.leaderboard = [{ nick: 'Alice' }];
    fire(1800); fire(1800); fire(1800);
    assert(ctx.searching, 'RA-14-01: retry does not accept a single overlapping row');
    lbConn.leaderboard = [{ nick: 'Alice' }, { nick: 'Ali' }, { nick: 'Al' }];
    fire(1800); fire(1800); fire(1800);
    assert(!ctx.searching, 'RA-14-01: retry accepts distinct matching rows');
    /* searchPlayer timeout and manual cancel restore the search icon */
    reset();
    lbConn.leaderboard = [{ nick: 'Other' }];
    classes['#searchSpan>i'] = new Set(['fa', 'fa-times']);
    ctx.searchPlayer('MissingPlayer');
    for (let k = 0; k < 25 && ctx.searching; k++) fire(1800);
    assert(!ctx.searching && !classes['#searchSpan>i']!.has('fa-times') && classes['#searchSpan>i']!.has('fa-search'),
        'searchPlayer timeout restores search icon');
    reset();
    classes['#searchSpan>i'] = new Set(['fa', 'fa-times']);
    ctx.searchPlayer('MissingPlayer2');
    assert(ctx.searching);
    ctx.searchPlayer('MissingPlayer2');
    assert(!ctx.searching && !classes['#searchSpan>i']!.has('fa-times') && classes['#searchSpan>i']!.has('fa-search'),
        'searchPlayer cancel restores search icon');
    /* #229 F4 (owner 2026-12-13): while a search runs the icon is the cancel icon (before: it stayed the
     * search icon, and the removals of fa-times above never had one to remove) */
    reset();
    classes['#searchSpan>i'] = new Set(['fa', 'fa-search']);
    ctx.searchPlayer('MissingPlayer3');
    assert(ctx.searching && classes['#searchSpan>i']!.has('fa-times') && !classes['#searchSpan>i']!.has('fa-search'),
        '#229 F4: a running player search shows the cancel icon');
    ctx.searchPlayer('MissingPlayer3');
    assert(!ctx.searching && classes['#searchSpan>i']!.has('fa-search') && !classes['#searchSpan>i']!.has('fa-times'),
        '#229 F4: ...and its cancel shows the search icon again');
    reset();
    classes['#searchSpan>i'] = new Set(['fa', 'fa-search']);
    realSearch('192.0.2.1:443');
    assert(ctx.searching && classes['#searchSpan>i']!.has('fa-times') && !classes['#searchSpan>i']!.has('fa-search'),
        '#229 F4: a running IPv4:port search shows the cancel icon');
    realSearch('192.0.2.1:443');
    assert(!ctx.searching && classes['#searchSpan>i']!.has('fa-search') && !classes['#searchSpan>i']!.has('fa-times'),
        '#229 F4: ...and its cancel shows the search icon again');
    /* #253 A6-05: a search ended while its first server hop runs (a synchronous #server-reconnect handler
     * closes the HUD) arms no hop timer: before, the address and the player search went on hopping
     * servers every 1.8 s with the search ended and the HUD gone */
    for (const run of [() => realSearch('192.0.2.7:443'), () => ctx.searchPlayer('NobodyHere')]) {
        reset();
        lbConn.leaderboard = [{ nick: 'Other' }];
        const closeOnHop = () => { (handlers['#closeBtn click'] || []).forEach((h) => h({})); };
        (handlers['#server-reconnect click'] = handlers['#server-reconnect click'] || []).push(closeOnHop);
        run();
        handlers['#server-reconnect click'] = (handlers['#server-reconnect click'] || []).filter((h) => h !== closeOnHop);
        const hops = clicks.filter((c) => c === '#server-reconnect').length;
        for (let k = 0; k < 6; k++) fire(1800);
        assert(!ctx.searching && [...timers.values()].every((t) => !t.every) && clicks.filter((c) => c === '#server-reconnect').length === hops,
            '#253 A6-05: a search ended during its first hop leaves no hop timer and hops no more');
    }
    reset();
    delete lbConn.leaderboard;
    timers.clear();
    /* LM-SEARCH-14: the join notice reads the session's server, not the token box; only the newest join
     * speaks (before: a replaced join said its server was not available) */
    const connectto = ctx['connectto'] as (t: string) => void;
    const notAvail = () => toasts.filter((t) => t === 'error:lmx.ex.serverNotAvailable').length;
    const app = { serverToken: 'old' };
    ctx['application'] = app;
    reset();
    connectto('arenaA'); connectto('arenaB'); app.serverToken = 'arenab';
    fire(1500);
    assert.equal(notAvail(), 0, 'LM-SEARCH-14: a replaced join and a made one say nothing');
    reset();
    connectto('arenaC');
    fire(1500);
    assert.equal(notAvail(), 1, 'LM-SEARCH-14: a join that made no connection is said');
    reset();
    connectto('arenaD'); app.serverToken = 'elsewhere';
    fire(1500);
    assert.equal(notAvail(), 0, 'LM-SEARCH-14: another server joined meanwhile: no notice');
    delete ctx['application'];
    /* LM-SEARCH-05: an address is connected, not searched as a nickname with server hops */
    reset();
    realSearch('wss://example.test:8443/arena-a');
    assert.equal(values['#server-ws'], 'wss://example.test:8443/arena-a');
    assert(clicks.includes('#server-connect') && !clicks.includes('#server-reconnect') && !ctx.searching, 'LM-SEARCH-05: the address is connected');
    assert.equal(ctx.isValidIpAndPort('192.0.2.1:443:garbage'), false, 'LM-SEARCH-05: IPv4:port only');
    assert.equal(ctx.isValidIpAndPort('192.0.2.1:443'), true);
    /* RA-14-02: direct endpoint routing values belong to the endpoint, not the outer search form. */
    for (const endpoint of [
        'wss://example.test/arena?sip=Other',
        'wss://example.test/arena?search=Other',
        'wss://[2001:db8::1]:8443/Arena?key=ABC%2Fdef',
        'wss://example.test/arena?r=EU&m=:ffa'
    ]) {
        reset();
        ctx.realmode = ':party'; ctx.region = 'US';
        realSearch(endpoint);
        assert.equal(values['#server-ws'], endpoint, 'RA-14-02: exact endpoint preserved');
        assert(clicks.includes('#server-connect') && !clicks.includes('#server-join') && !clicks.includes('#server-reconnect') && !ctx.searching);
        assert.deepEqual([ctx.region, ctx.realmode], ['US', ':party'], 'endpoint query is not launch metadata');
    }
    reset();
    realSearch('WSS://Example.test/Arena?key=ABC');
    assert.equal(values['#server-ws'], 'wss://Example.test/Arena?key=ABC', 'only the scheme is normalized');
    for (const invalid of ['wss://example.test:99999/?sip=Other', 'wss://', 'wss://example.test/#fragment', 'wss://user:pass@example.test/a']) {
        reset();
        realSearch(invalid);
        assert(!clicks.includes('#server-connect') && !clicks.includes('#server-join') && !clicks.includes('#server-reconnect'), 'invalid explicit URL never becomes a join or scan');
        assert(toasts.includes('error:lmx.ex.serverNotFound'));
    }
    for (const legacy of ['192.0.2.1:443', 'wss://192.0.2.1:443', 'https://agar.io/?search=wss://192.0.2.1:443']) {
        reset();
        realSearch(legacy);
        assert(clicks.includes('#server-reconnect') && !clicks.includes('#server-connect'), 'legacy arena scan preserved');
    }
    /* #229 audit: a party link in another spelling (http, www., capitals) joins the party (before: only the exact
     * 'https://agar.io/#' and 'agar.io/#' did; the rest was searched as a nickname with server hops) */
    for (const [link, button] of [
        ['https://agar.io/#ABCDEF', '#join-party-btn-2'],
        ['http://agar.io/#ABCDEF', '#join-party-btn-2'],
        ['https://www.agar.io/#ABCDEF', '#join-party-btn-2'],
        ['HTTPS://AGAR.IO/#ABCDEF', '#join-party-btn-2'],
        ['agar.io/#ABCDEF', '#join-party-btn'],
        ['www.agar.io/#ABCDEF', '#join-party-btn']
    ] as const) {
        reset();
        values['#party-token'] = '';
        realSearch(link);
        assert(clicks.includes(button) && !clicks.includes('#server-reconnect') && !ctx.searching, '#229: a party link joins the party: ' + link);
        if (button === '#join-party-btn-2') assert.equal(values['#party-token'], 'ABCDEF', '#229: the party code is kept: ' + link);
    }
    /* RA-14-05: a malformed players_list and a closed transport are not successful empty lists.
     * The manual search retains its existing single fallback on transport failure. */
    reset();
    s = search('Malformed');
    s.open();
    s.reply('players_list', { invalid: true });
    assert(s.closed);
    assert.deepEqual(searchCalls, ['Malformed']);
    fire(8000);
    assert.deepEqual(searchCalls, ['Malformed'], 'malformed relay response falls back once');
    reset();
    s = search('Closed');
    s.open();
    s.onclose?.();
    assert.deepEqual(searchCalls, ['Closed']);
    fire(8000);
    assert.deepEqual(searchCalls, ['Closed'], 'relay close falls back once');
    /* LM-SEARCH-11: a copied link keeps the whole token (before: &variant=2 became a parameter of its own) */
    reset();
    values['#server-token'] = 'example.test:8443/arena?mode=1&variant=2';
    values['#region'] = 'EU';
    ctx.realmode = ':ffa'; ctx.region = 'EU';
    (handlers['#copySIPBtn click'] || []).forEach((h) => h({}));
    assert.equal(ctx.getParameterByName('sip', copied[0]!), 'example.test:8443/arena?mode=1&variant=2', 'LM-SEARCH-11: the token is one value');
    assert.equal(ctx.getParameterByName('m', copied[0]!), ':ffa');
    /* #264 DCE-07d: a server link copy the browser refused is told (it was silent); one that worked stays silent */
    assert(!toasts.includes('warning:game2.copyFailed'), 'DCE-07d: a copy that worked shows nothing');
    copyAnswer.ok = false;
    for (const b of ['#copySIPBtn', '#copySIPandPass', '#copyIPBtn']) {
        reset();
        (handlers[b + ' click'] || []).forEach((h) => h({}));
        assert.deepEqual(toasts, ['warning:game2.copyFailed'], 'DCE-07d: ' + b + ': a refused copy is told');
    }
    copyAnswer.ok = true;
    /* #264 DCE-07a: Previous server with no server played yet (or the storage blocked) says so (it did nothing);
     * with one it joins it as before */
    {
        const w = ctx as unknown as Record<string, unknown>;
        const hadUtil = w['lmUtil'];
        w['lmUtil'] = { lsGet: (k: string) => store[k] ?? null, lsSet: (k: string, v: string) => { store[k] = v; return true; } };
        reset();
        delete store['lastIP'];
        (handlers['#lastIPBtn click'] || []).forEach((h) => h({}));
        assert.deepEqual(toasts, ['info:noPrevServer'], 'DCE-07a: no previous server is said');
        assert(!clicks.includes('#server-join'), 'DCE-07a: nothing joined');
        reset();
        store['lastIP'] = 'prev-arena';
        (handlers['#lastIPBtn click'] || []).forEach((h) => h({}));
        assert(clicks.includes('#server-join') && values['#server-token'] === 'prev-arena' && !toasts.length, 'DCE-07a: the previous server is joined, nothing said');
        delete store['lastIP'];
        if (hadUtil === undefined) delete w['lmUtil']; else w['lmUtil'] = hadUtil;
    }
    /* LM-SEARCH-08: the presence names the current server, not a token typed and not joined */
    reset();
    ctx.realmode = null; ctx.region = null;
    values['#server-token'] = 'typed-not-joined';
    ctx._lmTokenBoxValue = (id: string) => (id === 'server-token' ? 'actual-arena' : '');
    ctx.SNEZServers();
    fire(100);
    const presence = sockets[sockets.length - 1]!;
    assert.equal(presence.url, 'wss://api.legendmod.ml/lm-ws');
    presence.open();
    const sentPresence = JSON.parse(presence.sent[0]!) as { type: string; data: { server: string } };
    assert.equal(sentPresence.type, 'update_details');
    assert.equal(sentPresence.data.server, 'live-arena-actual-arena.agar.io', 'LM-SEARCH-08: the presence names the joined server');
    ctx._lmTokenBoxValue = (id: string) => id === 'server-token' ? 'example.test/Arena?ticket=synthetic' : '';
    fire(5000);
    const privatePresence = JSON.parse(presence.sent[presence.sent.length - 1]!) as { data: { server: string } };
    assert.equal(privatePresence.data.server, '', 'RA-14-07: no private query in presence');
    ctx._lmTokenBoxValue = (id: string) => id === 'server-token' ? 'legendworld.legendmod.ml:2053/?srv=2' : '';
    fire(5000);
    const publicPresence = JSON.parse(presence.sent[presence.sent.length - 1]!) as { data: { server: string } };
    assert.equal(publicPresence.data.server, 'live-arena-legendworld.legendmod.ml:2053/?srv=2.agar.io');
    timers.clear();
    console.log('ok search flows: relay search cancel, fallback, query, lookup isolation, endpoint, presence server, retry guard, name quorum, address, share link (#146)');
}

/* The userscript's @connect list is its cross-origin allow-list, also for the hslo and agartool scripts it runs
 * with its own GM_xmlhttpRequest: every host there is one a mode (page, script, extra) or the shared bootstrap
 * requests, or an entry here with its reason (host -> reason). */
const CONNECT_EXTRA: Record<string, string> = {};
const CONNECT_REMOVED = ['cdn.ogario.ovh', 'deltav4.glitch.me', 'imasters.org.ru'];

function userscriptTags(text: string, file: string): Map<string, string[]> {
    const block = /\/\/ ==UserScript==\r?\n([\s\S]*?)\/\/ ==\/UserScript==/.exec(text);
    assert.ok(block, file + ': no ==UserScript== metadata block');
    const tags = new Map<string, string[]>();
    for (const line of (block[1] ?? '').split(/\r?\n/)) {
        const kv = /^\/\/ @(\S+)\s+(.*?)\s*$/.exec(line);
        if (!kv) continue;
        const key = kv[1] ?? '';
        tags.set(key, (tags.get(key) ?? []).concat(kv[2] ?? ''));
    }
    return tags;
}

/* #121 M3: the ordered runner the userscript and extension write (developers/loader/shared.js
 * lmxPrepareOrderedWrite) preloads the external scripts of its later batches right after the first
 * batch starts, with their script's URL, crossorigin, integrity and referrer policy; the scripts are
 * still added batch by batch in page order; without preload support nothing is hinted */
interface RunnerTag {
    tagName: string; src?: string; href?: string; rel?: string; as?: string; text?: string;
    crossOrigin?: string; integrity?: string; referrerPolicy?: string; async?: boolean;
    relList?: { supports(v: string): boolean };
    fire?(t: string): void;
    addEventListener?(t: string, fn: () => void): void;
    removeEventListener?(t: string, fn: () => void): void;
    setAttribute(k: string, v: string): void;
}
function runOrderedRunner(html: string, preload: boolean): { log: RunnerTag[]; drain(): void } {
    const sharedCtx = vm.createContext({ performance: { now: () => 0, timeOrigin: 1 }, sessionStorage: { getItem: () => null, setItem() { } }, document: {}, window: {} }) as vm.Context & { lmxPrepareOrderedWrite(h: string): string };
    vm.runInContext(fs.readFileSync(path.join(root, 'developers/loader/shared.js'), 'utf8'), sharedCtx);
    const out = sharedCtx.lmxPrepareOrderedWrite(html);
    const runner = /<script id="lmx-script-runner">([\s\S]*?)<\/script>/.exec(out);
    assert.ok(runner, 'ordered runner written');
    const log: RunnerTag[] = [];
    const parent = { replaceChild(n: RunnerTag) { log.push(n); } };
    const markers = [...out.matchAll(/<script type="application\/x-lmx-pending" data-lmx-script="(\d+)"(?:\s+data-optional)?>([\s\S]*?)<\/script>/g)].map((m) => ({
        tagName: 'SCRIPT', parentNode: parent, isConnected: true, textContent: m[2], getAttribute: (k: string) => (k === 'data-lmx-script' ? m[1] : null)
    }));
    const make = (tag: string): RunnerTag => {
        const listeners: Record<string, Array<() => void>> = {};
        const t: RunnerTag = {
            tagName: tag.toUpperCase(),
            setAttribute(k: string, v: string) { (t as unknown as Record<string, string>)[k] = v; },
            addEventListener(k: string, fn: () => void) { (listeners[k] = listeners[k] || []).push(fn); },
            removeEventListener(k: string, fn: () => void) { if (listeners[k]) listeners[k] = listeners[k].filter((f) => f !== fn); },
            fire(k: string) { (listeners[k] || []).slice().forEach((f) => f()); }
        };
        if (tag === 'link' && preload) t.relList = { supports: (v: string) => v === 'preload' };
        return t;
    };
    const root0 = { contains: () => true };
    const ctx = {
        document: { documentElement: root0, head: { appendChild(l: RunnerTag) { log.push(l); } }, createElement: make, querySelectorAll: () => markers },
        setTimeout: () => 1, clearTimeout() { }
    } as Record<string, unknown>;
    ctx['window'] = ctx;
    vm.runInNewContext(runner[1] ?? '', ctx);
    /* every added script loads, batch after batch */
    const drain = () => {
        for (const t of log.filter(t => t.tagName === 'LINK')) t.fire!('load');
        for (let fired = 0, guard = 0; guard < 150; guard++) {
            const pending = log.filter((t) => t.tagName === 'SCRIPT' && t.src);
            if (pending.length === fired) break;
            for (const t of pending.slice(fired)) t.fire!('load');
            fired = pending.length;
        }
    };
    return { log, drain };
}
/* #146 LM-SOFT-HUD-01 / 02, #203: Settings > HUD Show Shortcuts and Show Everything (the Tools tab buttons SHOSHOBtn
 * and HideAllBthn before), the real setShortcutsRow / setShowEverything of app-visibility.js on a stateful jQuery and
 * document stand-in: all four combinations; a full or blocked storage does not stop the row; a row (or another HUD
 * box) turned off while everything is hidden stays off when everything shows again; the style is added once */
function verifyHudToggles(): void {
    interface El { id: string; display: string }
    const els: Record<string, El> = {};
    const el = (id: string): El => els[id] || (els[id] = { id, display: 'block' });
    const idsOf = (sel: string): string[] => sel.split(',').map((s) => s.trim()).filter((s) => s.startsWith('#')).map((s) => s.slice(1));
    const jq = (list: El[]): unknown => {
        const self: unknown = new Proxy(function () { }, {
            get(_t, k) {
                if (k === 'length') return list.length;
                if (k === 'show') return () => { list.forEach((e) => { e.display = 'block'; }); return self; };
                if (k === 'hide') return () => { list.forEach((e) => { e.display = 'none'; }); return self; };
                return () => self;
            }
        });
        return self;
    };
    let quota = true;
    let writes = 0;
    const stored: Record<string, string> = {};
    const htmlCls = new Set<string>();
    const styles: { id: string, textContent: string }[] = [];
    const closed: string[] = [];
    let fits = 0;
    const ms: Record<string, unknown> = { showShortcuts: true, showEverything: true };
    const ctx: Record<string, unknown> = {
        console: { log() { }, warn() { } },
        defaultmapsettings: ms,
        localStorage: { getItem: (k: string) => (k in stored ? stored[k] : null), setItem: (k: string, v: string) => { writes++; if (quota) throw new Error('QuotaExceededError'); stored[k] = v; } },
        $: (s: unknown) => jq(typeof s === 'string' ? idsOf(s).map(el) : []),
        /* #199 MM-R05: the hide paths close the open row through LM.ui.closePanels (panel-toggles.js closeAll) */
        LM: { ui: { closePanels: () => { closed.push('open rows'); }, fitToolbarSoon: () => { fits++; } } },
        document: {
            getElementById: (id: string) => styles.find((st) => st.id === id) || null,
            createElement: () => ({ id: '', textContent: '' }),
            head: { appendChild: (st: { id: string, textContent: string }) => { styles.push(st); } },
            documentElement: { classList: { toggle: (c: string, on: boolean) => { if (on) htmlCls.add(c); else htmlCls.delete(c); } } }
        }
    };
    ctx['window'] = ctx;
    vm.createContext(ctx);
    const js = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-visibility.js'), 'utf8');
    vm.runInContext('var app = { ' + testHelpers.needBlock(js, 'setShortcutsRow() {', 'app-visibility.js') + ', ' +
        testHelpers.needBlock(js, 'setShowEverything() {', 'app-visibility.js') + ', ' +
        testHelpers.needBlock(js, '_lmClosePanels() {', 'app-visibility.js') + ' };', ctx);
    const app = ctx['app'] as { setShortcutsRow(): void, setShowEverything(): void };
    const apply = (): string => { try { app.setShortcutsRow(); app.setShowEverything(); return ''; } catch (e) { return String(e); } };
    /* what the player sees: the box's own display, unless the page class hides it through the injected style */
    const hiddenByAll = (): string[] => (styles[0] ? (styles[0].textContent.match(/#[\w-]+/g) || []).map((s) => s.slice(1)) : []);
    const seen = (id: string): boolean => el(id).display === 'block' && !(htmlCls.has('lm-hide-everything') && hiddenByAll().indexOf(id) >= 0);
    /* lm-stats: the phone's stats line (LMmobile.js), shown in place of the stats box: hidden with it (#270, it stayed) */
    const huds = ['shortcuts-hud', 'exp-bar', 'time-hud', 'leaderboard-hud', 'minimap-hud', 'stats-hud', 'top5-hud', 'target-hud', 'target-panel-hud', 'images-hud', 'lm-stats'];
    huds.forEach(el);
    el('shortcuts-hud').display = 'none'; el('target-hud').display = 'none';
    /* HUD-01: storage full: the row still shows */
    const err1 = apply();
    const rowOnFull = seen('shortcuts-hud') && writes > 0;
    quota = false;
    /* the four combinations */
    const combos: string[] = [];
    for (const sc of [true, false]) for (const ev of [true, false]) {
        ms['showShortcuts'] = sc; ms['showEverything'] = ev;
        const err = apply();
        const ok = !err && seen('shortcuts-hud') === (sc && ev) && seen('minimap-hud') === ev && seen('leaderboard-hud') === ev && !seen('target-hud') &&
            stored['SHOSHOBtn'] === String(sc) && (sc || (el('images-hud').display === 'none' && closed.indexOf('open rows') >= 0));
        if (!ok) combos.push(sc + '/' + ev + (err ? ' ' + err : ''));
        el('images-hud').display = 'block';
    }
    /* HUD-02: everything off, then the row and the teamboard turned off, everything on: both stay off, the rest comes back */
    ms['showShortcuts'] = true; ms['showEverything'] = true; apply();
    const c0 = closed.length;
    ms['showEverything'] = false; apply();
    const allHidden = huds.every((id) => !seen(id)) && closed.length > c0;
    ms['showShortcuts'] = false; app.setShortcutsRow();
    el('top5-hud').display = 'none';
    ms['showEverything'] = true; app.setShowEverything();
    const back = !seen('shortcuts-hud') && !seen('top5-hud') && seen('minimap-hud') && seen('leaderboard-hud') && !seen('target-hud');
    /* with the row on, everything on gives it back */
    ms['showShortcuts'] = true; ms['showEverything'] = false; apply(); ms['showEverything'] = true; apply();
    const rowBack = seen('shortcuts-hud');
    /* #203 review: everything shown again places the shortcut row anew (panel-toggles.js fitToolbar skips a hidden
     * minimap, so a resize made meanwhile was not fitted); hiding fits nothing */
    const f0 = fits;
    ms['showEverything'] = false; app.setShowEverything();
    const fOff = fits === f0;
    ms['showEverything'] = true; app.setShowEverything();
    const refit = fOff && fits === f0 + 1;
    /* #203 review: the Enable Shortcuts toast (the real server-search.js enableshortcuts) shows the row also when
     * Show Everything is off, through the normal setter */
    const ss = fs.readFileSync(path.join(root, 'LMexpress/modules/server/server-search.js'), 'utf8');
    ctx['application'] = { setSettings: (k: string, v: boolean) => { ms[k] = v; if (k === 'showShortcuts') app.setShortcutsRow(); else app.setShowEverything(); } };
    vm.runInContext(testHelpers.needBlock(ss, 'function enableshortcuts() {', 'server-search.js'), ctx);
    ms['showShortcuts'] = false; ms['showEverything'] = false; apply();
    vm.runInContext('enableshortcuts()', ctx);
    const toastShows = seen('shortcuts-hud') && ms['showShortcuts'] === true && ms['showEverything'] === true;
    /* the old key is written only when it changes; the style only once */
    const w0 = writes; apply(); apply();
    const quiet = writes === w0 && styles.length === 1;
    /* the menu and Settings are never in the hidden list (the switch stays reachable) */
    const menuFree = ['main-menu', 'og-options', 'overlays', 'quick-menu'].every((id) => hiddenByAll().indexOf(id) < 0);
    assert(!err1 && rowOnFull && !combos.length && allHidden && back && rowBack && refit && toastShows && quiet && menuFree,
        '#146 LM-SOFT-HUD-01/02, #203: Show Shortcuts and Show Everything (' + JSON.stringify({ err1, rowOnFull, combos, allHidden, back, rowBack, refit, toastShows, quiet, menuFree }) + ')');
    console.log('ok #146 LM-SOFT-HUD-01/02, #203 Show Shortcuts / Show Everything: four combinations, a full storage stops nothing, boxes turned off while everything is hidden stay off, the row is refitted when shown again, the Enable Shortcuts toast shows it');
}
/* the menu background on #legend (init.js triggerLMbtns) goes through the theme's _lmCssUrl (theme-presets.js)
 * as the menu panels' copy: it was set as an unquoted url(...), so a path with a space, a parenthesis or a quote
 * showed on the menu panels but not on #legend; a value _lmCssUrl refuses sets nothing */
function verifyMenuBackground(): void {
    const set: string[] = [];
    let menuBg = '';
    const ctx: Record<string, unknown> = {
        console: { log() { }, warn() { } },
        document: { getElementById: () => null },
        $: (sel: string) => ({
            val: () => (sel === '#menuBg' ? menuBg : ''),
            css: (p: string, v: string) => { if (sel === '#legend' && p === 'background-image') set.push(v); },
            blur: () => undefined
        })
    };
    ctx['window'] = ctx;
    vm.createContext(ctx);
    const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    vm.runInContext(testHelpers.needBlock(read('LMexpress/engine/core/settings/theme-presets.js'), 'function _lmCssUrl(u) {', 'theme-presets.js'), ctx);
    vm.runInContext(testHelpers.needBlock(read('LMexpress/modules/boot/init.js'), 'function triggerLMbtns() {', 'init.js') + '\nwindow.triggerLMbtns = triggerLMbtns;', ctx);
    const apply = (v: string): string[] => { menuBg = v; set.length = 0; (ctx['triggerLMbtns'] as () => void)(); return set.slice(); };
    const spaced = apply('https://i.example/my bg (1)\'s.png');
    const plain = apply('https://i.example/bg.png');
    const refused = apply('javascript:alert(1)');
    assert.deepEqual([spaced, plain, refused], [['url("https://i.example/my bg (1)\'s.png")'], ['url("https://i.example/bg.png")'], []],
        'bhsmall: the #legend menu background is the quoted _lmCssUrl value (' + JSON.stringify({ spaced, plain, refused }) + ')');
    /* triggerLMbtns ignores literal 'null' values serialized into localStorage */
    const ytEl: { value: string | null } = { value: '' };
    let ytCalls = 0;
    const ctxNull: Record<string, unknown> = {
        console: { log() { }, warn() { } },
        document: { getElementById: (id: string) => id === 'yt1url' ? ytEl : null },
        lmUtil: testHelpers.realLmUtil({ getItem: (k: string) => (k === 'yt1urlimg' ? 'null' : ''), setItem() { } }),
        lmWinGet: () => () => { ytCalls++; },
        $: (sel: string) => ({ val: () => (sel === '#yt1url' ? String(ytEl.value || '') : ''), css() { }, blur() { } })
    };
    ctxNull['window'] = ctxNull;
    vm.createContext(ctxNull);
    vm.runInContext(testHelpers.needBlock(read('LMexpress/modules/boot/init.js'), 'function triggerLMbtns() {', 'init.js') + '\nwindow.triggerLMbtns = triggerLMbtns;', ctxNull);
    (ctxNull['triggerLMbtns'] as () => void)();
    assert.equal(ytEl.value, '', 'triggerLMbtns ignores literal "null" in localStorage');
    assert.equal(ytCalls, 0, 'triggerLMbtns does not invoke slot setter on literal "null"');
    console.log('ok bhsmall menu background: #legend takes the quoted _lmCssUrl value (a path with a space, a parenthesis or a quote shows; a refused one sets nothing)');
}
function verifyOrderedRunnerPreload(): void {
    const html = fs.readFileSync(path.join(root, 'play.html'), 'utf8');
    const sharedCtx = vm.createContext({ performance: { now: () => 0, timeOrigin: 1 }, sessionStorage: { getItem: () => null, setItem() { } }, document: {}, window: {} }) as vm.Context & { lmxPrepareOrderedWrite(h: string): string };
    vm.runInContext(fs.readFileSync(path.join(root, 'developers/loader/shared.js'), 'utf8'), sharedCtx);
    const steps = JSON.parse((/var steps=(\[[\s\S]*?\]),markers=/.exec(sharedCtx.lmxPrepareOrderedWrite(html)) ?? ['', '[]'])[1] ?? '[]') as Array<{ k: number; s?: string; t?: string }>;
    let j = 0;
    while (j < steps.length && steps[j]!.k !== 0) j++;
    const first = j;
    while (j < steps.length && steps[j]!.k === 0) j++;
    const firstBatch = steps.slice(first, j).map((s) => s.s);
    const later = steps.slice(j).filter((s) => s.k === 0 && !s.t).map((s) => s.s);
    const allExternal = steps.filter((s) => s.k !== 1).map((s) => s.s); /* blocking (0) and async (2) */
    /* later > 50: the 164 core modules are a few bundle files since #233 (first load) */
    assert.ok(firstBatch.length > 0 && later.length > 50, 'play.html: the runner has a first batch and later batches (' + firstBatch.length + ' + ' + later.length + ')');

    const on = runOrderedRunner(html, true);
    const links = on.log.filter((t) => t.tagName === 'LINK');
    assert.deepEqual(links.map((l) => l.href), [...firstBatch, ...later], 'play.html: one preload per ordered script, in page order');
    assert.ok(links.every((l) => l.rel === 'preload' && l.as === 'script' && l.crossOrigin === undefined && l.integrity === undefined), 'play.html: as=script preloads, no crossorigin or integrity where the script has none');
    assert.equal(on.log.filter(t => t.tagName === 'SCRIPT' && t.src).length, 0, 'downloads start without activating scripts');
    on.drain();
    assert.deepEqual(on.log.filter((t) => t.tagName === 'SCRIPT' && t.src).map((t) => t.src), allExternal, 'play.html: every script added once, in page order');

    const off = runOrderedRunner(html, false);
    off.drain();
    assert.equal(off.log.filter((t) => t.tagName === 'LINK').length, 0, 'no preload support: no hint');
    assert.deepEqual(off.log.filter((t) => t.tagName === 'SCRIPT' && t.src).map((t) => t.src), allExternal, 'no preload support: the same scripts in the same order');

    const cors = runOrderedRunner('<body><script src="https://www.legendmod.ml/a.js"></script><script>1</script>' +
        '<script src="https://cdn.example/b.js" crossorigin="anonymous" integrity="sha384-x" referrerpolicy="no-referrer"></script><script type="module" src="https://www.legendmod.ml/m.js"></script></body>', true);
    const cl = cors.log.filter((t) => t.tagName === 'LINK');
    assert.deepEqual(cl.map((l) => [l.href, l.crossOrigin, l.integrity, l.referrerPolicy]), [['https://www.legendmod.ml/a.js', undefined, undefined, undefined], ['https://cdn.example/b.js', 'anonymous', 'sha384-x', 'no-referrer']], 'a preload carries its script\'s crossorigin, integrity and referrer policy; no module preload');
    const typedSteps = steps as Array<{ k: number; s?: string; df?: number; o?: number }>;
    const voiceStep = typedSteps.find((s) => /\/modules\/voice\/voice-chat\.js$/.test(s.s || ''));
    const postStep = typedSteps.find((s) => /\/modules\/boot\/post-boot\.js$/.test(s.s || ''));
    assert.equal(voiceStep && voiceStep.k, 2, 'play.html: voice-chat.js is non-blocking (defer)');
    assert.equal(voiceStep && voiceStep.df, 1, 'play.html: voice-chat.js keeps defer attribute');
    assert.equal(postStep && postStep.k, 2, 'play.html: post-boot.js is non-blocking (defer)');
    assert.equal(postStep && postStep.df, 1, 'play.html: post-boot.js keeps defer attribute');
    // #291: independent extras must not enter the ordered execution queue;
    // recoverable vendor scripts and optional core bundles retain their order.
    for (const file of ['foggy.js', 'DisMojiPicker.js', 'quadtree.js', 'wasm_quadtree.js', 'skinregistry.js', 'skinresolver.js', 'mergetimer.js', 'ProLicenceUsersTableJS.js']) {
        const step = typedSteps.find(s => s.s && s.s.endsWith('/' + file)) as { k: number; o?: number; ay?: number } | undefined;
        assert.ok(step && step.k === 2 && step.o === 1 && step.ay === 1, file + ' is an independent optional download');
    }
    const independent = runOrderedRunner('<body><script src="/LMexpress/first.js"></script><script src="/LMexpress/slow.js" data-optional data-lmx-independent></script><script src="/LMexpress/next.js"></script><script>window.__trailingRan=true;</script></body>', false);
    independent.log.find(t => t.src === '/LMexpress/first.js')!.fire!('load');
    assert.equal(independent.log.find(t => t.src === '/LMexpress/slow.js')!.async, true);
    // Never fire load/error for the optional download.
    independent.log.find(t => t.src === '/LMexpress/next.js')!.fire!('load');
    assert.ok(independent.log.some(t => t.text === 'window.__trailingRan=true;'), 'stalled independent download cannot block initialization');
    const optionalOnly = runOrderedRunner('<body><script src="/LMexpress/first.js"></script><script>1</script><script src="/LMexpress/slow.js" data-optional data-lmx-independent></script><script>2</script></body>', false);
    optionalOnly.log.find(t => t.src === '/LMexpress/first.js')!.fire!('load');
    assert.ok(optionalOnly.log.some(t => t.text === '2'), 'independent optional-only section does not wait');
    /* A pending optional preload is skipped after the shared grace; it is never activated. */
    {
        const graceOut = sharedCtx.lmxPrepareOrderedWrite('<body><script src="https://www.legendmod.ml/LMexpress/LMexpress.js"></script><script src="https://www.legendmod.ml/LMexpress/modules/voice/voice-chat.js" data-optional></script><script>window.__trailingRan=true;</script></body>');
        const graceRunner = /<script id="lmx-script-runner">([\s\S]*?)<\/script>/.exec(graceOut)![1]!;
        const reqAdded: RunnerTag[] = [];
        const inlineRan: string[] = [];
        const parentG = { replaceChild(n: RunnerTag) { if (n.src) reqAdded.push(n); else if (n.text) inlineRan.push(n.text); } };
        const hintsG: RunnerTag[] = [];
        const markersG = [...graceOut.matchAll(/<script type="application\/x-lmx-pending" data-lmx-script="(\d+)"(?:\s+data-optional)?>([\s\S]*?)<\/script>/g)].map((m) => ({
            tagName: 'SCRIPT', parentNode: parentG, isConnected: true, textContent: m[2], getAttribute: (k: string) => (k === 'data-lmx-script' ? m[1] : null)
        }));
        const timersG: Array<{ fn: () => void; ms: number; cleared: boolean }> = [];
        let tid = 0;
        const gCtx: Record<string, unknown> = {
            document: { documentElement: { contains: () => true }, head: { appendChild(t: RunnerTag) { hintsG.push(t); } }, querySelectorAll: () => markersG,
                createElement: (tag: string) => {
                    const ls: Record<string, Array<() => void>> = {};
                    return { tagName: tag.toUpperCase(), relList: { supports: () => true }, setAttribute() { }, addEventListener(k: string, fn: () => void) { (ls[k] = ls[k] || []).push(fn); }, removeEventListener() { }, fire(k: string) { (ls[k] || []).forEach((f) => f()); } };
                }
            },
            setTimeout: (fn: () => void, ms: number) => { timersG.push({ fn, ms, cleared: false }); return ++tid; },
            clearTimeout: (id: number) => { if (timersG[id - 1]) timersG[id - 1]!.cleared = true; }
        };
        gCtx['window'] = gCtx;
        vm.runInNewContext(graceRunner, gCtx);
        assert.ok(timersG.length === 1, 'initial batch timer scheduled');
        assert.ok(timersG[0]!.ms <= 25000, 'batch timeout sits below boot-screen 30 s stall threshold (' + timersG[0]!.ms + ')');
        hintsG[0]!.fire!('load');
        reqAdded.find((t) => t.src === 'https://www.legendmod.ml/LMexpress/LMexpress.js')!.fire!('load');
        assert.equal(inlineRan.length, 0, 'trailing step waits briefly while optional script is in flight');
        const timersAfter = timersG.slice();
        assert.ok(timersAfter.length === 2 && timersAfter[1]!.ms === 4000, 'optional grace timer armed at 4000 ms once required script loaded');
        timersAfter[1]!.fn();
        assert.deepEqual(inlineRan, ['window.__trailingRan=true;'], 'trailing init script runs after optional grace');
        hintsG[1]!.fire!('load');
        assert.equal(reqAdded.length, 1, 'late optional download is never executed after being skipped');
    }
    /* #291 LM-01 / LM-02 / LM-03: independent optional downloads, recoverable/core order, optional-only grace and terminal init guard */
    {
        const mixHtml = '<body>' +
            '<script src="https://cdn.example/DisMojiPicker.js" data-optional></script>' +
            '<script src="https://www.legendmod.ml/LMexpress/vendor/toastr.min.js" data-optional></script>' +
            '<script src="https://www.legendmod.ml/LMexpress/engine/bundle/core-01.js" data-optional data-lm-core="_lmCore_a:a.js"></script>' +
            '<script src="https://www.legendmod.ml/languages/lm-i18n.js"></script>' +
            '<script>window.__mixAfter=true;</script>' +
            '</body>';
        const mixOut = sharedCtx.lmxPrepareOrderedWrite(mixHtml);
        const mixRunner = /<script id="lmx-script-runner">([\s\S]*?)<\/script>/.exec(mixOut)![1]!;
        const inserted: RunnerTag[] = [];
        const mixInline: string[] = [];
        const mixHints: RunnerTag[] = [];
        const mixParent = { replaceChild(n: RunnerTag) { if (n.src) inserted.push(n); else if (n.text) mixInline.push(n.text); } };
        const mixMarkers = [...mixOut.matchAll(/<script type="application\/x-lmx-pending" data-lmx-script="(\d+)"(?:\s+data-optional)?>([\s\S]*?)<\/script>/g)].map((m) => ({
            tagName: 'SCRIPT', parentNode: mixParent, isConnected: true, textContent: m[2], getAttribute: (k: string) => (k === 'data-lmx-script' ? m[1] : null)
        }));
        const mixTimers: Array<{ fn: () => void; ms: number; cleared: boolean }> = [];
        let mTid = 0;
        const mixCtx: Record<string, unknown> = {
            document: {
                documentElement: { contains: () => true, getAttribute: () => null },
                head: { appendChild(t: RunnerTag) { mixHints.push(t); } }, querySelectorAll: () => mixMarkers,
                createElement: (tag: string) => {
                    const ls: Record<string, Array<() => void>> = {};
                    return { tagName: tag.toUpperCase(), relList: { supports: () => true }, setAttribute() { }, addEventListener(k: string, fn: () => void) { (ls[k] = ls[k] || []).push(fn); }, removeEventListener() { }, fire(k: string) { (ls[k] || []).forEach((f) => f()); } };
                }
            },
            setTimeout: (fn: () => void, ms: number) => { mixTimers.push({ fn, ms, cleared: false }); return ++mTid; },
            clearTimeout: (id: number) => { if (mixTimers[id - 1]) mixTimers[id - 1]!.cleared = true; }
        };
        mixCtx['window'] = mixCtx;
        vm.runInNewContext(mixRunner, mixCtx);
        assert.equal(inserted.length, 0, 'downloads do not activate any script before readiness');
        for (const t of mixHints.slice(1)) t.fire!('load');
        assert.equal(inserted.length, 0, 'ready later scripts do not pass an earlier pending dependency');
        assert.equal(mixTimers[1]!.ms, 4000, 'optional wait is bounded');
        mixTimers[1]!.fn();
        for (const file of ['toastr.min.js', 'core-01.js', 'lm-i18n.js']) {
            const t = inserted[inserted.length - 1]!;
            assert.ok(t.src!.includes(file) && t.async === false, 'required and recoverable execution stays ordered: ' + file);
            t.fire!('load');
        }
        mixHints[0]!.fire!('load');
        assert.equal(inserted.length, 3, 'skipped optional preload cannot execute later');
        assert.deepEqual(mixInline, ['window.__mixAfter=true;'], 'trailing script executes after ordered dependencies');

        const optOnlyHtml = '<body><script src="https://cdn.example/opt1.js" data-optional></script><script src="https://cdn.example/opt2.js" data-optional></script><script>window.__optOnlyDone=1;</script></body>';
        const optOut = sharedCtx.lmxPrepareOrderedWrite(optOnlyHtml);
        const optRunner = /<script id="lmx-script-runner">([\s\S]*?)<\/script>/.exec(optOut)![1]!;
        type CancelledTag = RunnerTag & { parentNode?: unknown; type?: string };
        const optAdded: CancelledTag[] = [];
        const optInline: string[] = [];
        const optHints: RunnerTag[] = [];
        const optParent = {
            replaceChild(n: CancelledTag) { n.parentNode = optParent; if (n.src) optAdded.push(n); else if (n.text) optInline.push(n.text); },
            removeChild(n: CancelledTag) { n.parentNode = null; }
        };
        const optMarkers = [...optOut.matchAll(/<script type="application\/x-lmx-pending" data-lmx-script="(\d+)"(?:\s+data-optional)?>([\s\S]*?)<\/script>/g)].map((m) => ({
            tagName: 'SCRIPT', parentNode: optParent, isConnected: true, textContent: m[2], getAttribute: (k: string) => (k === 'data-lmx-script' ? m[1] : null)
        }));
        const optTimers: Array<{ fn: () => void; ms: number; cleared: boolean }> = [];
        let oTid = 0;
        const optCtx: Record<string, unknown> = {
            document: {
                documentElement: { contains: () => true, getAttribute: () => null },
                head: { appendChild(t: RunnerTag) { optHints.push(t); } }, querySelectorAll: () => optMarkers,
                createElement: (tag: string) => {
                    const ls: Record<string, Array<() => void>> = {};
                    return { tagName: tag.toUpperCase(), relList: { supports: () => true }, removeAttribute() { }, setAttribute() { }, addEventListener(k: string, fn: () => void) { (ls[k] = ls[k] || []).push(fn); }, removeEventListener() { }, fire(k: string) { (ls[k] || []).forEach((f) => f()); } };
                }
            },
            setTimeout: (fn: () => void, ms: number) => { optTimers.push({ fn, ms, cleared: false }); return ++oTid; },
            clearTimeout: (id: number) => { if (optTimers[id - 1]) optTimers[id - 1]!.cleared = true; }
        };
        optCtx['window'] = optCtx;
        vm.runInNewContext(optRunner, optCtx);
        assert.equal(optTimers[1]!.ms, 4000, 'LM-03: optional-only waiting is bounded to 4 s');
        optTimers[1]!.fn();
        for (const t of optHints) t.fire!('load');
        assert.equal(optAdded.length, 0, 'stalled optional downloads never become executable tags');
        assert.deepEqual(optInline, ['window.__optOnlyDone=1;'], 'trailing script executes after optional-only grace');

        for (const [optional, withRequired] of [[false, true], [true, true], [true, false]]) {
            const reqOut = sharedCtx.lmxPrepareOrderedWrite('<body><script src="https://www.legendmod.ml/LMexpress/req1.js"' + (optional ? ' data-optional' : '') + '></script>' + (withRequired ? '<script src="https://www.legendmod.ml/LMexpress/req2.js"></script>' : '') + '<script>window.__lateInline=1;</script></body>');
            const reqRunner = /<script id="lmx-script-runner">([\s\S]*?)<\/script>/.exec(reqOut)![1]!;
            const removeOrder: string[] = [];
            const reqTags: RunnerTag[] = [];
            const reqInline: string[] = [];
            const reqParent = {
                replaceChild(n: RunnerTag) { (n as RunnerTag & { parentNode: unknown }).parentNode = reqParent; if (n.src) reqTags.push(n); else if (n.text) reqInline.push(n.text); },
                removeChild(n: RunnerTag) { if (n.src) removeOrder.push(n.src); (n as RunnerTag & { parentNode: unknown }).parentNode = null; }
            };
            const reqMarkers = [...reqOut.matchAll(/<script type="application\/x-lmx-pending" data-lmx-script="(\d+)"(?:\s+data-optional)?>([\s\S]*?)<\/script>/g)].map((m) => ({
                tagName: 'SCRIPT', parentNode: reqParent, isConnected: true, textContent: m[2], getAttribute: (k: string) => (k === 'data-lmx-script' ? m[1] : null)
            }));
            const reqAttrs = new Map<string, string>();
            const reqTimers: Array<{ fn: () => void; ms: number }> = [];
            let reqStops = 0;
            const reqCtx: Record<string, unknown> = {
                stop: () => { reqStops++; },
                Event: function (t: string) { return { type: t }; },
                document: {
                    documentElement: { contains: () => true, getAttribute: (k: string) => reqAttrs.get(k) ?? null, setAttribute: (k: string, v: string) => reqAttrs.set(k, v) },
                    head: { appendChild() { } }, dispatchEvent() { }, querySelectorAll: () => reqMarkers,
                    createElement: () => {
                        const ls: Record<string, Array<() => void>> = {};
                        return { tagName: 'SCRIPT', removeAttribute() { }, setAttribute() { }, addEventListener(k: string, fn: () => void) { (ls[k] = ls[k] || []).push(fn); }, removeEventListener(k: string, fn: () => void) { if (ls[k]) ls[k] = ls[k]!.filter((f) => f !== fn); }, fire(k: string) { (ls[k] || []).forEach((f) => f()); } };
                    }
                },
                setTimeout: (fn: () => void, ms: number) => { reqTimers.push({ fn, ms }); return reqTimers.length; },
                clearTimeout() { }
            };
            reqCtx['window'] = reqCtx;
            vm.runInNewContext(reqRunner, reqCtx);
            reqTimers[0]!.fn();
            assert.deepEqual(removeOrder, ['https://www.legendmod.ml/LMexpress/req1.js'], 'LM-02: without preload support only the first script is activated and removed on timeout');
            assert.equal(reqTags.length, 1, 'subsequent script never activated');
            assert.equal(reqStops, 1, 'LM-02: terminal failure invokes window.stop() on active document');
            assert.equal(reqAttrs.get('data-lmx-init'), 'missing', 'LM-02: timeout sets data-lmx-init=missing');
            assert.equal(reqAttrs.get('data-lmx-init-reason'), optional ? 'page startup stalled' : 'required module failed', 'LM-02/03: active optional timeout is a stall, not a required resource failure');
            const failedBoot = (reqCtx['LM'] as { boot: { requiredFailed?: string; initState?: string; initError?: string } }).boot;
            assert.equal(failedBoot.initState, 'failed');
            assert.equal(failedBoot.requiredFailed, optional ? undefined : 'https://www.legendmod.ml/LMexpress/req1.js');
            if (optional) assert.equal(failedBoot.initError, 'Ordered optional script timed out: https://www.legendmod.ml/LMexpress/req1.js');
            reqTags[0]!.fire!('load');
            assert.equal(reqInline.length, 0, 'LM-02: late script completion after timeout never triggers trailing inline script');
        }

        const shCtx2 = vm.createContext({ Math, Date, JSON, String, RegExp, Object, Array }) as { lmxAddInitCall(h: string, v: string): string };
        vm.runInContext(fs.readFileSync(path.join(root, 'developers/loader/shared.js'), 'utf8'), shCtx2);
        const initScript2 = /<script>([\s\S]*?)<\/script>/.exec(shCtx2.lmxAddInitCall('<html><body></body></html>', '1.9.6'))![1]!;
        let lateInitCalled = 0;
        const attrs2 = new Map<string, string>([['data-lmx-init', 'missing'], ['data-lmx-init-reason', 'required module failed']]);
        const initCtx2: Record<string, unknown> = {
            Event: function (t: string) { return { type: t }; },
            document: {
                documentElement: { getAttribute: (k: string) => attrs2.get(k) ?? null, setAttribute: (k: string, v: string) => attrs2.set(k, v) },
                dispatchEvent() { }
            },
            LM: { boot: { requiredFailed: 'req1.js', initState: 'failed' } },
            init: () => { lateInitCalled++; },
            setTimeout: () => 1, clearTimeout() { }, console: { error() { }, log() { } },
            window: null as unknown
        };
        initCtx2['window'] = initCtx2;
        vm.runInNewContext(initScript2, initCtx2);
        assert.equal(lateInitCalled, 0, 'LM-02: lmxAddInitCall refuses window.init() when data-lmx-init is already missing');
        assert.equal(attrs2.get('data-lmx-init'), 'missing', 'LM-02: data-lmx-init remains missing');
    }
    console.log('ok ordered runner (userscript, extension): ' + later.length + ' later ordered scripts preloaded, first batch of ' + firstBatch.length + ', activation stays ordered');

    /* live-perf boot: post-boot.js defers twemoji.parse off initial script evaluation and parses on first emoji picker interaction; DisMojiPicker late-arrival populates #chat-emoticons in batch */
    {
        let parseCalls = 0, idleScheduled = 0;
        const listeners: Record<string, Array<(ev: unknown) => void>> = {};
        const emojiContent: Record<string, unknown> = {};
        const postCtx: Record<string, unknown> = {
            navigator: { userAgent: 'Mozilla/5.0' },
            document: {
                readyState: 'complete',
                body: {},
                getElementsByClassName: (c: string) => (c === 'emoji-content' ? [emojiContent] : []),
                addEventListener: (t: string, fn: (ev: unknown) => void) => { (listeners[t] = listeners[t] || []).push(fn); },
                removeEventListener: (t: string, fn: (ev: unknown) => void) => {
                    if (listeners[t]) listeners[t] = listeners[t]!.filter((f) => f !== fn);
                }
            },
            requestIdleCallback: (_fn: () => void) => ++idleScheduled,
            setTimeout: () => 1,
            twemoji: { parse: (el: unknown) => { if (el === emojiContent) parseCalls++; } },
            window: null as unknown
        };
        postCtx['window'] = postCtx;
        vm.runInNewContext(fs.readFileSync(path.join(root, 'LMexpress/modules/boot/post-boot.js'), 'utf8'), postCtx);
        assert.equal(parseCalls, 0, 'live-perf: post-boot.js avoids synchronous twemoji.parse during initial script eval');
        assert.equal(idleScheduled, 1, 'live-perf: post-boot.js schedules idle emoji parse once');
        (listeners['pointerdown'] || []).slice().forEach((fn) => fn({ target: { closest: (sel: string) => sel.includes('#chat-emoticons') } }));
        assert.equal(parseCalls, 1, 'live-perf: pointer interaction with #chat-emoticons parses immediately once');
        assert.equal(emojiContent['_lmTwemojiParsed'], true);

        const htmlWrites: Record<string, string> = {};
        const appended: string[] = [];
        const chatEmoticonsNode = { length: 1, childrenLen: 0 };
        const fakeJq = Object.assign((sel: unknown) => {
            if (sel === '#chat-emoticons') {
                return {
                    length: chatEmoticonsNode.length,
                    children: () => ({ length: chatEmoticonsNode.childrenLen }),
                    append: (h: string) => { appended.push(h); chatEmoticonsNode.childrenLen = 1; },
                    disMojiPicker: () => (fakeJq as unknown as { fn: { disMojiPicker(): void } }).fn.disMojiPicker.call(fakeJq('#chat-emoticons'))
                };
            }
            const s = String(sel);
            return {
                length: 1,
                children: () => ({ length: 0 }),
                append: (h: string) => appended.push(h),
                html: (h: string) => { htmlWrites[s] = h; },
                click: () => undefined
            };
        }, { fn: {} as Record<string, () => unknown> });
        vm.runInNewContext(fs.readFileSync(path.join(root, 'LMexpress/vendor/DisMojiPicker.js'), 'utf8'), { jQuery: fakeJq, $: fakeJq });
        assert.equal(Object.keys(htmlWrites).length, 8, 'live-perf: DisMojiPicker writes each of the 8 categories in one .html() batch instead of ~800 appends');
        assert.equal(appended.length, 1, 'live-perf: DisMojiPicker auto-populates existing #chat-emoticons on late arrival');
    }
}

/* #233 (owner 2026-12-14): the userscript menu's "Check for updates" (the real functions of the hosted loader userscript-loader.js) reads
 * the published @version from the address the metadata names as @updateURL, compares it numerically, offers the
 * install address only for a newer version (nothing opened without the player's yes, nothing installed), says up to
 * date or failed otherwise, runs one check at a time and needs no grant the script does not have */
function verifyUserscriptUpdateCheck(): void {
    const file = 'LMexpress/userscript-loader.js', stubFile = 'LMexpress/LMexpress.user.js';
    const code = fs.readFileSync(path.join(root, file), 'utf8');
    const tags = userscriptTags(fs.readFileSync(path.join(root, stubFile), 'utf8'), stubFile);
    const sym = sourceAst.symbols(code, file);
    const said: string[] = [], opened: unknown[][] = [];
    let pending: { url: string; fresh: boolean; ok: (t: string) => void; fail: (p: string) => void } | null = null, calls = 0, answer = true;
    const ctx: Record<string, unknown> = {
        modVersion: '1.9.6',
        lmxText: (k: string, v?: unknown[]) => k + (v ? ' ' + v.join('/') : ''),
        fetchText: (url: string, fresh: boolean, ok: (t: string) => void, fail: (p: string) => void) => { calls++; pending = { url, fresh, ok, fail }; return { abort() { } }; },
        window: null as unknown, String, Math, parseInt
    };
    ctx['window'] = { alert: (s: string) => { said.push('alert ' + s); }, confirm: (s: string) => { said.push('confirm ' + s); return answer; }, open: (...a: unknown[]) => { opened.push(a); return null; } };
    vm.createContext(ctx);
    vm.runInContext(['var updateChecking = false;'].concat(['LMX_SCRIPT_URL', 'lmxScriptVersion', 'lmxCompareVersions', 'checkForUpdates'].map((n) => sym.symbol(n))).join('\n'), ctx);
    const check = ctx['checkForUpdates'] as () => void;
    const meta = (v: string) => '// ==UserScript==\n// @name x\n// @version      ' + v + '\n// ==/UserScript==\n// @version 9.9.9 (not metadata)\n';
    const run = (reply: (p: NonNullable<typeof pending>) => void): void => { check(); const p = pending!; pending = null; reply(p); };
    check(); check();
    assert.equal(calls, 1, '#233 update check: one check at a time');
    const first = pending!; pending = null;
    assert.equal(first.url, (tags.get('updateURL') ?? [])[0], '#233 update check: reads the @updateURL address');
    assert.equal(first.fresh, true, '#233 update check: asks past the browser cache');
    first.ok(meta('1.10.0'));
    assert.deepEqual(said, ['confirm lmx.us.updateAvailable 1.10.0/1.9.6'], '#233 update check: 1.10.0 is newer than 1.9.6 (numeric compare) and asks');
    assert.deepEqual(opened, [[(tags.get('downloadURL') ?? [])[0], '_blank', 'noopener']], '#233 update check: a yes opens the install address');
    said.length = 0; opened.length = 0; answer = false;
    run((p) => p.ok(meta('2.0')));
    assert.deepEqual([said.length, opened.length], [1, 0], '#233 update check: a no opens nothing');
    said.length = 0;
    run((p) => p.ok(meta('1.9.6')));
    run((p) => p.ok(meta('1.9.5')));
    run((p) => p.ok('<html>not a userscript</html>'));
    run((p) => p.fail('HTTP 404'));
    assert.deepEqual(said, ['alert lmx.us.upToDate 1.9.6', 'alert lmx.us.upToDate 1.9.6', 'alert lmx.us.updateUnknown', 'alert lmx.us.updateFailed HTTP 404'],
        '#233 update check: same or older is up to date, no version and a failure are told, and each ends the check');
    assert.equal(opened.length, 0, '#233 update check: nothing opened without a newer version and a yes');
    assert.match(code, /menu\(lmxText\('lmx\.us\.checkUpdates'\), checkForUpdates, 'u'\)/, '#233 update check: registered in the userscript menu');
    assert.deepEqual((tags.get('grant') ?? []).filter((g) => !/^GM[_.](xmlhttpRequest|xmlHttpRequest|registerMenuCommand|getValue|setValue|deleteValue|addValueChangeListener|removeValueChangeListener)$/.test(g)), [],
        '#233 update check: no new grant');
    console.log('ok   #233 userscript Check for updates: @updateURL version read fresh, numeric compare, install address only on a newer version and a yes, one check at a time, no new grant');
}
/* The userscript starter (1.10.0, developers/loader/userscript-stub.ts): no @require; the saved hosted loader runs at
 * once with the grants and a fresh download is only kept for the next visit (later, off the start); a first visit
 * downloads, keeps and runs it; a download that is not the loader, a failed download or a loader that throws ends in
 * Legend Mod's page with its init call (never a blank page), and a saved copy that throws gives up its owner record.
 * The hosted file has the first and last lines the starter checks. */
function verifyUserscriptStarter(): void {
    const file = 'LMexpress/LMexpress.user.js', hostedFile = 'LMexpress/userscript-loader.js';
    const stub = fs.readFileSync(path.join(root, file), 'utf8');
    const hosted = fs.readFileSync(path.join(root, hostedFile), 'utf8');
    const START = '// GENERATED by developers/loader/build.js from developers/loader/userscript.ts\n', END = '\n// lmx-loader:end\n';
    assert.ok(!/^\/\/\s*@require/m.test(stub) && stub.length < 20000, file + ': a small starter without @require');
    assert.ok(hosted.startsWith(START) && hosted.endsWith(END) && !/^\/\/ ==UserScript==$/m.test(hosted), hostedFile + ': the marker first, // lmx-loader:end last, no metadata');
    const loader = (body: string): string => START + body + END;
    const page = '<!DOCTYPE html><html><head></head><body><script src="https://www.legendmod.ml/LMexpress/LMexpress.js?v=1"></script>' + 'x'.repeat(1100) + '</body></html>';
    const boot = (o: { saved?: unknown; reply?: (url: string) => [number, string] | null; pathname?: string }) => {
        const gm: Record<string, unknown> = {}, ss: Record<string, string> = {}, ls: Record<string, string> = {}, attrs: Record<string, string> = {};
        if (o.saved !== undefined) gm['loader-1'] = o.saved;
        const requests: string[] = [], timers: Array<{ f: () => void; ms: number }> = [], ran: string[] = [];
        let written = '';
        const ctx: Record<string, unknown> = {
            location: { pathname: o.pathname || '/', href: 'https://agar.io/?sip=1' },
            document: { documentElement: { getAttribute: (k: string) => attrs[k] ?? null, setAttribute: (k: string, v: string) => { attrs[k] = v; }, removeAttribute: (k: string) => { delete attrs[k]; } }, open() { }, write(h: string) { written = h; }, close() { } },
            sessionStorage: { getItem: (k: string) => ss[k] ?? null, setItem: (k: string, v: string) => { ss[k] = v; }, removeItem: (k: string) => { delete ss[k]; } },
            localStorage: { setItem: (k: string, v: string) => { ls[k] = v; } },
            console: { error() { } },
            setTimeout: (f: () => void, ms: number) => { timers.push({ f, ms }); return timers.length; }, clearTimeout() { },
            report: (s: string) => { ran.push(s); },
            GM_info: { script: { version: '1.10.0' } },
            GM_getValue: (k: string, d: unknown) => (k in gm ? gm[k] : d),
            GM_setValue: (k: string, v: unknown) => { gm[k] = v; },
            GM_xmlhttpRequest: (req: { url: string; onload: (r: unknown) => void; onerror: () => void }) => {
                requests.push(req.url);
                const r = o.reply ? o.reply(req.url) : null;
                if (r) req.onload({ status: r[0], responseText: r[1], finalUrl: req.url }); else req.onerror();
            }
        };
        vm.createContext(ctx);
        vm.runInContext(stub, ctx);
        return { gm, ss, ls, attrs, requests, timers, ran, written: () => written };
    };
    const LOADER_URL = 'https://www.legendmod.ml/LMexpress/userscript-loader.js', PAGE = 'https://www.legendmod.ml/play.html?2';
    const v1 = loader('report("v1 " + GM_info.script.version + " " + typeof GM_getValue + " " + typeof GM_setValue);');
    const v2 = loader('report("v2");');
    /* saved copy: runs at once, before any request; the refresh comes later and is kept, not run */
    const a = boot({ saved: { code: v1, time: 1 }, reply: () => [200, v2] });
    assert.deepEqual([a.ran, a.requests], [['v1 1.10.0 function function'], []], 'starter: the saved loader runs at once with the grants, no request before it');
    const refresh = a.timers.find((t) => t.ms === 10000);
    assert.ok(refresh, 'starter: the refresh waits off the start');
    refresh!.f();
    assert.deepEqual([a.requests, a.ran, (a.gm['loader-1'] as { code: string }).code === v2], [[LOADER_URL], ['v1 1.10.0 function function'], true], 'starter: a newer download is kept for the next visit, not run now');
    /* first visit: downloaded, kept and run */
    const b = boot({ reply: (u) => u === LOADER_URL ? [200, v1] : null });
    assert.deepEqual([b.ran.length, (b.gm['loader-1'] as { code: string }).code === v1, b.written()], [1, true, ''], 'starter: a first visit downloads, keeps and runs the loader');
    /* not the loader (a portal page, a cut download) or a failed download: the fallback page with its init call */
    for (const reply of [(u: string): [number, string] | null => u === LOADER_URL ? [200, '<html>portal</html>'] : [200, page],
        (u: string): [number, string] | null => u === LOADER_URL ? [200, v1.slice(0, -10)] : [200, page],
        (u: string): [number, string] | null => u === LOADER_URL ? null : [200, page]]) {
        const c = boot({ reply });
        assert.deepEqual([c.ran, c.requests, 'loader-1' in c.gm, c.ls['url']], [[], [LOADER_URL, PAGE], false, 'https://agar.io/?sip=1'], 'starter: no loader, the Legend page is loaded and nothing is kept');
        assert.ok(c.written().indexOf('window.init("1.10.0")') > 0 && c.written().indexOf('LMexpress.js') > 0, 'starter: the fallback page has its init call');
    }
    /* a saved copy that throws after claiming the page: its owner record goes, the same download is not run again */
    const bad = loader('sessionStorage.setItem("lm-loader-owner", "userscript:1"); document.documentElement.setAttribute("data-lm-loader", "userscript:1"); throw new Error("boom");');
    const d = boot({ saved: { code: bad, time: 1 }, reply: (u) => [200, u === LOADER_URL ? bad : page] });
    assert.deepEqual([d.ss['lm-loader-owner'], d.attrs['data-lm-loader'], d.requests, d.written().indexOf('window.init(') > 0], [undefined, undefined, [LOADER_URL, PAGE], true], 'starter: a throwing loader gives up its owner record and the fallback page starts');
    /* agar.io without the mod (/normal) has no fallback page */
    const e = boot({ pathname: '/normal' });
    assert.deepEqual([e.requests, e.written()], [[LOADER_URL], ''], 'starter: no fallback page outside the Legend modes');
    console.log('ok userscript starter: saved hosted loader runs at once, refresh kept for the next visit, first visit downloads and runs, fallback page when no loader can run');
}

/* The 2.0 starter's first run (no saved loader 'loader-1') always starts the hosted loader late. Its one reload
 * comes only after the copy is kept (the one read now, else the hosted file downloaded once, bounded), the old
 * 3-day note is never written for it and an older-format note goes; a saved loader's late start keeps the old rule.
 * A late page whose scripts never start loading gets one guarded reload after a bound instead of staying pending. */
function verifyUserscriptFirstRunLate(): void {
    const file = 'LMexpress/userscript-loader.js';
    const code = fs.readFileSync(path.join(root, file), 'utf8');
    const sym = sourceAst.symbols(code, file);
    const START = '// GENERATED by developers/loader/build.js from developers/loader/userscript.ts\n', END = '\n// lmx-loader:end\n';
    assert.ok(code.startsWith(START) && code.endsWith(END), file + ': the first and last lines the starter checks');
    const gm: Record<string, unknown> = {}, ls: Record<string, string> = {}, ss: Record<string, string> = {};
    const timers: Array<{ f: () => void; ms: number; id: number; off?: boolean }> = [], events: string[] = [], listeners: Array<(e: unknown) => void> = [];
    let reply: ((url: string) => string | null) | null = null, now = 1000000;
    const settledPromise = { then(ok: () => void) { ok(); } };
    const ctx: Record<string, unknown> = {
        Date: { now: () => now }, JSON, Number, String, Infinity, console: { warn() { } },
        setTimeout: (f: () => void, ms: number) => { const t = { f, ms, id: timers.length + 1 }; timers.push(t); return t.id; },
        clearTimeout: (id: number) => { const t = timers.find((x) => x.id === id); if (t) t.off = true; },
        localStorage: { getItem: (k: string) => ls[k] ?? null, setItem: (k: string, v: string) => { ls[k] = v; }, removeItem: (k: string) => { delete ls[k]; } },
        sessionStorage: { getItem: (k: string) => ss[k] ?? null, setItem: (k: string, v: string) => { ss[k] = v; }, removeItem: (k: string) => { delete ss[k]; } },
        GM_getValue: (k: string, d: unknown) => (k in gm ? gm[k] : d),
        gmObj: { setValue: (k: string, v: unknown) => { gm[k] = v; events.push('set ' + k); return settledPromise; } },
        fetchText: (url: string, fresh: boolean, ok: (t: string) => void, fail: (p: string) => void) => {
            events.push('fetch ' + url + ' ' + fresh);
            const r = reply ? reply(url) : null;
            if (r === null) fail('network'); else if (r !== undefined) ok(r);
            return { abort() { events.push('abort'); } };
        },
        go: (s: string, k: string) => { events.push(s + ' ' + k); },
        location: { href: 'https://agar.io/', replace: (u: string) => { events.push('replace ' + u); }, reload: () => { events.push('reload'); } },
        launchUrl: () => 'https://agar.io/',
        diag: { conflict: '' },
        document: {
            documentElement: 'root',
            addEventListener: (_t: string, f: (e: unknown) => void) => { listeners.push(f); },
            removeEventListener: (_t: string, f: (e: unknown) => void) => { const i = listeners.indexOf(f); if (i >= 0) listeners.splice(i, 1); }
        }
    };
    vm.createContext(ctx);
    vm.runInContext(['RECOVER_KEY', 'NO_RELOAD_KEY', 'NO_RELOAD_MS', 'LATE_KINDS', 'recentRecovery', 'recentLateRecovery', 'reserveRecovery', 'reloadTo', 'guardedReload', 'lateNoteActive',
        'LOADER_COPY_KEY', 'LOADER_COPY_URL', 'LOADER_COPY_START', 'LOADER_COPY_END', 'LOADER_KEEP_WAIT_MS', 'LOADER_KEEP_SETTLE_MS', 'LOADER_FETCH_WAIT_MS',
        'lmxIsLoaderCode', 'lmxLoaderCopyState', 'keepLoaderCopy', 'ensureLoaderCopy', 'lmxLateChoice', 'LATE_STALL_MS', 'watchLateStall'].map((n) => sym.symbol(n)).join('\n'), ctx);
    const fn = <T>(n: string): T => ctx[n] as T;
    const state = fn<(v: unknown, start: number) => string>('lmxLoaderCopyState');
    const choiceIn = fn<(c: string, note: boolean, recent: boolean) => { action: string; note: string }>('lmxLateChoice');
    /* the context's objects have its own prototypes: compared as plain data */
    const choice = (c: string, note: boolean, recent: boolean): { action: string; note: string } => JSON.parse(JSON.stringify(choiceIn(c, note, recent))) as { action: string; note: string };
    const ensure = fn<(v: unknown, done: (kept: boolean) => void) => void>('ensureLoaderCopy');
    const run = (): void => { for (let i = 0; i < timers.length; i++) { const t = timers[i]!; if (!t.off) { t.off = true; t.f(); } } };
    /* the copy: the hosted file itself is a valid copy; a cut one is not; kept during this page load = fresh */
    assert.deepEqual([state({ code: code, time: 5 }, 10), state({ code: code, time: 10 }, 10), state({ code: code.slice(0, -20), time: 5 }, 10), state(null, 10)],
        ['saved', 'fresh', 'none', 'none'], 'first run: the copy is saved before the page load, fresh during it, none when not the loader');
    /* the choice: the first run reloads once after keeping the copy and clears the note; its reloaded page, late again
     * without a kept copy, stays late without the 3-day note; a saved loader keeps the old rule */
    assert.deepEqual([choice('fresh', true, false), choice('none', false, false), choice('fresh', false, true), choice('none', true, true)],
        [{ action: 'reload-first', note: 'clear' }, { action: 'reload-first', note: 'clear' }, { action: 'late', note: 'clear' }, { action: 'late', note: 'clear' }],
        'first run: a late start without a saved loader reloads once and never writes the 3-day note');
    assert.deepEqual([choice('saved', false, false), choice('saved', true, false), choice('saved', false, true), choice('unknown', false, true)],
        [{ action: 'reload', note: 'keep' }, { action: 'late', note: 'keep' }, { action: 'late', note: 'set' }, { action: 'late', note: 'set' }],
        'late start of a saved loader: one reload, the 3-day note only when the reload did not help');
    /* the note: an older-format note (the 2.0 first run's) is dropped; the new format counts for 3 days */
    ls['lmx-late-noreload'] = String(now);
    assert.deepEqual([fn<() => boolean>('lateNoteActive')(), 'lmx-late-noreload' in ls], [false, false], 'an older-format 3-day note is dropped');
    ls['lmx-late-noreload'] = '2:' + (now - 1000);
    assert.equal(fn<() => boolean>('lateNoteActive')(), true, 'a current 3-day note counts');
    /* kept before the reload: the copy read now is written again and acknowledged, then the reload may come */
    let kept: boolean | null = null;
    ensure({ code: code, time: now }, (k) => { kept = k; });
    assert.equal(kept, null, 'first run: the reload waits for the write to settle');
    run();
    assert.deepEqual([kept, (gm['loader-1'] as { code: string }).code === code, events], [true, true, ['set loader-1']], 'first run: the copy read now is kept before the reload');
    /* no copy: the hosted file is downloaded once (fresh), checked and kept */
    delete gm['loader-1']; events.length = 0; kept = null; timers.length = 0;
    reply = () => code;
    ensure(null, (k) => { kept = k; });
    run();
    assert.deepEqual([kept, (gm['loader-1'] as { code: string }).code === code, events.slice(0, 2)],
        [true, true, ['fetch https://www.legendmod.ml/LMexpress/userscript-loader.js true', 'set loader-1']], 'first run: a missing copy is downloaded and kept before the reload');
    /* not the loader, a failed or a hung download: nothing kept, the page goes on (asynchronously, bounded) */
    for (const r of [() => '<html>portal</html>', () => null, () => undefined as unknown as string]) {
        delete gm['loader-1']; events.length = 0; kept = null; timers.length = 0;
        reply = r;
        ensure(null, (k) => { kept = k; });
        assert.equal(kept, null, 'first run: the answer comes asynchronously');
        run();
        assert.deepEqual([kept, 'loader-1' in gm], [false, false], 'first run: no copy kept from a page that is not the loader, a failed or a hung download');
    }
    assert.ok(timers.some((t) => t.ms === 10000) && events.indexOf('abort') >= 0, 'first run: a hung download is aborted after its bound');
    /* the late page: no script loaded within LATE_STALL_MS -> one guarded reload; a loaded script, a settled page or
     * a recent late reload -> nothing */
    const watch = fn<(root: unknown, done: () => boolean) => void>('watchLateStall');
    const late = (o: { load?: boolean; settled?: boolean; recent?: boolean }): string[] => {
        events.length = 0; timers.length = 0; listeners.length = 0;
        for (const k of Object.keys(ss)) delete ss[k];
        if (o.recent) ss['lmx-recover'] = JSON.stringify({ kind: 'late-first', t: now - 1000 });
        watch('root', () => !!o.settled);
        if (o.load) listeners.slice().forEach((f) => f({ target: { tagName: 'SCRIPT', src: 'https://www.legendmod.ml/LMexpress/standby-server.js' } }));
        assert.equal(timers[0]!.ms, 20000, 'late page: the stall bound is 20 s');
        run();
        assert.equal(listeners.length, 0, 'late page: the watch leaves no listener behind');
        return events.slice();
    };
    assert.deepEqual(late({}), ['RECOVERY late-stall', 'reload'], 'late page: scripts that never load end in one guarded reload, not a page pending for good');
    assert.equal(JSON.parse(ss['lmx-recover']!).kind, 'late-stall', 'late page: the reload is guarded');
    assert.deepEqual([late({ load: true }), late({ settled: true }), late({ recent: true })], [[], [], []], 'late page: a loaded script, a started page or a recent late reload: no reload');
    /* the source: the late start uses the choice, keeps the copy before the first run's reload and watches the late page */
    const src = fs.readFileSync(path.join(root, 'developers/loader/userscript.ts'), 'utf8');
    assert.ok(/choice\.action === 'reload-first' && reserveRecovery\('late-first'\)[\s\S]{0,300}ensureLoaderCopy\(copyValue, function \(kept\) \{\s*if \(kept\) \{ reloadTo\('late-first'/.test(src),
        'first run: the reload comes from ensureLoaderCopy');
    assert.ok(/if \(cancelLeftovers && !settled && !handledFailure\) \{\s*watchLateStall\(/.test(src), 'late page: the stall watch starts after the page is written');
    assert.ok(!/i\.imgur\.com\/oNKOdq4\.png'\)/.test(src) && !/: 'https:\/\/i\.imgur\.com\/oNKOdq4\.png'/.test(fs.readFileSync(path.join(root, 'LMexpress/modules/boot/inline/boot-screen.ts'), 'utf8')),
        'boot: the default background is not loaded from Imgur (403 on agar.io)');
    console.log('ok userscript first run: the late start without a saved loader keeps the copy before its one reload, never writes the 3-day note (an older one is dropped); a late page that never loads a script reloads once');
}

function verifyUserscriptConnect(): void {
    const ts = sourceAst.loadCompiler();
    /* the metadata is the starter's (userscript-stub.ts); the modes are the hosted loader's (userscript.ts) */
    const usFile = 'developers/loader/userscript.ts', stubFile = 'developers/loader/userscript-stub.ts';
    const usSrc = fs.readFileSync(path.join(root, usFile), 'utf8');
    const stubSrc = fs.readFileSync(path.join(root, stubFile), 'utf8');
    const tags = userscriptTags(stubSrc, stubFile);
    const connect = tags.get('connect') ?? [];
    assert.ok(connect.length > 0, usFile + ': no @connect');
    assert.deepEqual(connect.filter((c, i) => connect.indexOf(c) !== i), [], usFile + ': duplicate @connect');
    assert.deepEqual(connect.filter((c) => c === '*' || c === '<all_urls>'), [], usFile + ': wildcard @connect');
    const matchHosts = (tags.get('match') ?? []).map((m) => new URL(m.replace(/\*$/, '')).hostname);
    const covered = (host: string, c: string): boolean => host === c || host.endsWith('.' + c);

    const sf = sourceAst.sourceAst(ts, usSrc, 'userscript.ts');
    const urlOf = (e: tsApi.Expression | undefined, label: string): string => {
        if (e && (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e))) return e.text;
        if (e && ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.PlusToken) return urlOf(e.left, label);
        if (e && ts.isIdentifier(e)) return urlOf(sourceAst.variableDecl(ts, sf, e.text).initializer, label);
        throw new Error(usFile + ': ' + label + ' is not a URL the test can resolve');
    };
    const nameOf = (n: tsApi.PropertyName): string => ts.isIdentifier(n) || ts.isStringLiteral(n) ? n.text : '?';
    const modesInit = sourceAst.variableDecl(ts, sf, 'modes').initializer;
    assert.ok(modesInit && ts.isObjectLiteralExpression(modesInit), usFile + ': modes is not an object literal');
    const used = new Map<string, string>();
    for (const mode of modesInit.properties) {
        if (!ts.isPropertyAssignment(mode) || !ts.isObjectLiteralExpression(mode.initializer)) continue;
        const modeName = nameOf(mode.name);
        for (const p of mode.initializer.properties) {
            const key = ts.isPropertyAssignment(p) ? nameOf(p.name) : null;
            if (!ts.isPropertyAssignment(p) || (key !== 'page' && key !== 'script' && key !== 'extra')) continue;
            used.set(new URL(urlOf(p.initializer, 'modes.' + modeName + '.' + key)).hostname, 'mode ' + modeName);
        }
    }
    const shared = sourceAst.sourceAst(ts, fs.readFileSync(path.join(root, 'developers/loader/shared.ts'), 'utf8'), 'shared.ts');
    const sharedUrls = sourceAst.all(ts, shared, (n): n is tsApi.StringLiteral => ts.isStringLiteral(n) && /^https?:\/\//.test(n.text));
    assert.ok(sharedUrls.length > 0, 'developers/loader/shared.ts: no bootstrap URL found');
    for (const u of sharedUrls) used.set(new URL(u.text).hostname, 'the shared bootstrap');
    for (const u of stubSrc.matchAll(/^var [A-Z_]+ = '(https:\/\/[^']+)';$/gm)) used.set(new URL(u[1]!).hostname, 'the starter');

    for (const [host, reason] of Object.entries(CONNECT_EXTRA)) {
        assert.ok(reason.trim() !== '', 'CONNECT_EXTRA ' + host + ': no reason');
        assert.ok(![...used.keys()].some((h) => covered(h, host)), 'CONNECT_EXTRA ' + host + ': stale, a mode or the bootstrap already uses it');
    }
    for (const c of connect) {
        assert.ok([...used.keys()].some((h) => covered(h, c)) || Object.prototype.hasOwnProperty.call(CONNECT_EXTRA, c),
            usFile + ': @connect ' + c + ' is used by no mode, the shared bootstrap or a fixture reason');
    }
    for (const [host, by] of used) {
        if (matchHosts.includes(host)) continue;
        assert.ok(connect.some((c) => covered(host, c)), usFile + ': ' + host + ' (' + by + ') has no @connect');
    }
    assert.deepEqual(connect.filter((c) => CONNECT_REMOVED.includes(c)), [], usFile + ': @connect of a dead host');
    const out = userscriptTags(fs.readFileSync(path.join(root, 'LMexpress/LMexpress.user.js'), 'utf8'), 'LMexpress/LMexpress.user.js');
    assert.deepEqual(out.get('connect') ?? [], connect, 'LMexpress/LMexpress.user.js: @connect differs from its source (run node developers/loader/build.js)');
    console.log('ok userscript @connect: ' + connect.length + ' hosts, each used by a mode or the bootstrap');
}

async function verifyUserscriptPluginLifecycle(): Promise<void> {
    const pluginsSrc = fs.readFileSync(path.join(root, 'LMexpress/modules/plugins.js'), 'utf8');
    const usSrc = fs.readFileSync(path.join(root, 'LMexpress/modules/userscripts/userscripts.js'), 'utf8');
    const fakeJq = (els: Record<string, Record<string, unknown>>) => {
        const makeNode = (sel: unknown): Record<string, unknown> => {
            if (typeof sel === 'string' && sel.startsWith('#')) {
                const id = sel.slice(1);
                if (!els[id]) els[id] = { id, value: '', checked: false, style: {}, children: [], _ev: {} as Record<string, ((...a: unknown[]) => unknown)[]> };
            }
            const node = typeof sel === 'string' && sel.startsWith('#') ? els[sel.slice(1)]! : (typeof sel === 'object' && sel !== null ? sel as Record<string, unknown> : { _ev: {} });
            const evMap = (node['_ev'] || (node['_ev'] = {})) as Record<string, ((...a: unknown[]) => unknown)[]>;
            return {
                0: node,
                length: 1,
                val(v?: unknown) { if (arguments.length) { node['value'] = String(v == null ? '' : v); return this; } return String(node['value'] || ''); },
                text(v?: unknown) { if (arguments.length) { node['textContent'] = String(v); return this; } return String(node['textContent'] || ''); },
                toggle() { return this; }, show() { return this; }, hide() { return this; }, tooltip() { return this; },
                append() { return this; }, after() { return this; }, before() { return this; },
                click(fn?: (...a: unknown[]) => unknown) { if (fn) { (evMap['click'] ||= []).push(fn); return this; } for (const h of evMap['click'] || []) h({}); return this; },
                blur(fn?: (...a: unknown[]) => unknown) { if (fn) { (evMap['blur'] ||= []).push(fn); return this; } for (const h of evMap['blur'] || []) h({}); return this; },
                trigger(ev: unknown) {
                    const name = typeof ev === 'string' ? ev : String((ev as { type?: string }).type || 'click');
                    const arg = typeof ev === 'string' ? { isTrigger: true } : Object.assign({ isTrigger: true }, ev);
                    for (const h of evMap[name] || []) h(arg);
                    return this;
                },
            };
        };
        const j = ((s: unknown) => makeNode(s)) as unknown as ((s: unknown) => Record<string, unknown>) & {
            Event: (t: string, p?: Record<string, unknown>) => Record<string, unknown>;
            fn: { tooltip: () => void };
        };
        j.Event = (t: string, p?: Record<string, unknown>) => Object.assign({ type: t }, p);
        j.fn = { tooltip() { } };
        return j;
    };

    const ls = new Map<string, string>();
    const els: Record<string, Record<string, unknown>> = {};
    const makeDomEl = (tag: string) => ({
        tagName: tag.toUpperCase(), style: {} as Record<string, string>, children: [] as unknown[], attrs: {} as Record<string, string>,
        classList: { toggle() { } },
        setAttribute(k: string, v: string) { this.attrs[k] = v; }, getAttribute(k: string) { return this.attrs[k] ?? null; },
        hasAttribute(k: string) { return k in this.attrs; },
        appendChild(c: unknown) { this.children.push(c); return c; },
        insertBefore(c: unknown) { this.children.push(c); return c; },
        addEventListener() { }, querySelector: () => null, closest: () => null, textContent: '', value: '',
        get parentNode() { return null; }, get nextSibling() { return null; }, get firstChild() { return null; },
    });
    const jq = fakeJq(els);
    const fetches: Array<{ url: string; resolve: (r: { ok: boolean; status: number; text: () => Promise<string> }) => void; aborted: boolean }> = [];
    let confirms = 0;
    const toasts: Array<[string, string]> = [];
    const executed: Array<{ slot: string; gen: string; text: string }> = [];
    let currentClock = 1000;
    const timers: Array<{ f: () => void; t: number }> = [];
    const ctx = {
        window: {} as Record<string, unknown>,
        document: {
            body: makeDomEl('body'), head: makeDomEl('head'), currentScript: null as Record<string, unknown> | null,
            getElementById(id: string) { return els[id] || null; },
            createElement(tag: string) { return makeDomEl(tag); },
            createTextNode(t: string) { return { textContent: t }; },
            querySelectorAll: () => [], addEventListener() { },
        },
        localStorage: {
            getItem: (k: string) => (ls.has(k) ? ls.get(k)! : null),
            setItem: (k: string, v: string) => { ls.set(k, String(v)); },
            removeItem: (k: string) => { ls.delete(k); },
        },
        lmUtil: testHelpers.realLmUtil({ getItem: (k: string) => (ls.has(k) ? ls.get(k)! : null), setItem: (k: string, v: string) => { ls.set(k, String(v)); } }), /* the real window.lmUtil over this localStorage */
        LM: { ui: { el: (tag: string, _c?: unknown, txt?: string) => { const e = makeDomEl(tag); e.textContent = String(txt || ''); return e; }, toast: (t: string, m: unknown) => { toasts.push([t, String(m)]); } }, utils: { escapeHtml: (s: unknown) => String(s) } },
        $: jq, jQuery: jq,
        fetch(url: string, init?: { signal?: { addEventListener?: (t: string, f: () => void) => void } }) {
            return new Promise((resolve, reject) => {
                const rec = { url, resolve, aborted: false };
                if (init && init.signal && typeof (init.signal as { onabort?: (() => void) | null }).onabort !== 'undefined') {
                    /* AbortController tracked */
                }
                fetches.push(rec);
                void reject;
            });
        },
        AbortController: class { signal = { aborted: false }; abort() { this.signal.aborted = true; } },
        Date: { now: () => currentClock },
        setTimeout: (f: () => void, ms?: number) => { timers.push({ f, t: currentClock + (ms || 0) }); return timers.length; },
        clearTimeout() { },
        confirm: () => { confirms++; return true; },
        lmWinGet: (k: string) => ls.get('win:' + k) || '',
        lmWinSet: (k: string, v: string) => { ls.set('win:' + k, String(v)); },
        lmT: (k: string) => k, OgVer: '4', console: { log() { }, warn() { }, error() { } },
        URL, Promise, Number, String, Array, Object, Error, Math, RegExp, JSON,
    } as unknown as vm.Context & { window: Record<string, unknown>; document: { currentScript: Record<string, unknown> | null } };
    ctx.window = ctx as unknown as Record<string, unknown>;
    vm.createContext(ctx);
    vm.runInContext(pluginsSrc, ctx);
    vm.runInContext(usSrc, ctx);

    const LMPlugins = ctx.window['LMPlugins'] as {
        ready(opts?: Record<string, unknown>): { id: string | null; values(): Record<string, unknown> };
        list(): Array<{ slot: number; id: string; status: string }>;
        setEnabled(n: number, on: unknown, skip?: unknown): boolean;
        _pure: {
            validateSchema(s: unknown): Array<{ key: string; type: string; min?: number; max?: number; maxLength?: number }>;
            cleanValues(schema: unknown, v: unknown): Record<string, unknown>;
        };
    };

    /* I7: schema bounds reject inverted numbers and clamp sub-1 text maxLength */
    const sch = LMPlugins._pure.validateSchema([
        { key: 'txt', type: 'text', maxLength: 0.5, default: 'abcdef' },
        { key: 'badNum', type: 'number', min: 10, max: 5, default: 100 },
        { key: 'goodNum', type: 'number', min: 1, max: 5, default: 3 },
    ]);
    assert.equal(sch.length, 2, 'I7: inverted min>max rejected rather than widened');
    assert.equal(sch[0].maxLength, 1, 'I7: fractional maxLength normalized to >= 1');
    assert.equal(LMPlugins._pure.cleanValues(sch, { txt: 'xyz' })['txt'], 'x', 'I7: text truncated cleanly');

    /* M2 & M3: empty mounted editor vs unmounted + non-integer slot rejection */
    els['Userscripttexture1'] = Object.assign(makeDomEl('textarea'), { value: '' });
    ls.set('Userscripttexture1', 'saved code');
    assert.equal(LMPlugins.setEnabled(1.5, true), false, 'M3: fractional slot rejected');
    assert.equal(LMPlugins.setEnabled(1, true), false, 'M2: empty mounted editor does not run stale saved code');

    /* A6, I6, M3 & A5: identical code in two slots + idempotent toggles + throwing hook + sync erase */
    const sharedCode = '// ==LMPlugin==\n// @name Same\n// @id same-pl\n// ==/LMPlugin==\n';
    ls.set('Userscripttexture1', sharedCode); els['Userscripttexture1']['value'] = sharedCode;
    ls.set('Userscripttexture2', sharedCode); els['Userscripttexture2'] = Object.assign(makeDomEl('textarea'), { value: sharedCode });
    let enCalls = 0, disCalls = 0;
    const fakeReady = (slot: number, onEn: () => void) => {
        ctx.document.currentScript = Object.assign(makeDomEl('script'), {
            text: sharedCode,
            getAttribute(k: string) { return k === 'data-lm-slot' ? String(slot) : '1'; },
        });
        LMPlugins.ready({ onEnable: onEn, onDisable() { disCalls++; } });
        ctx.document.currentScript = null;
    };
    (ctx.window['_lmUsRan'] as Record<number, string>)[1] = sharedCode;
    fakeReady(1, () => { enCalls++; });
    (ctx.window['_lmUsRan'] as Record<number, string>)[2] = sharedCode;
    fakeReady(2, () => { throw new Error('enable boom'); });
    const listBoth = LMPlugins.list();
    assert.equal(listBoth[0].id, 'same-pl', 'A6: slot 1 bound');
    assert.equal(listBoth[1].id, 'same-pl', 'A6: identical code binds slot 2 independently');
    /* Repeated enable is no-op; disable once then repeat disable calls onDisable once */
    ls.set('UserscriptEnabled1', '1');
    LMPlugins.setEnabled(1, true, true);
    assert.equal(enCalls, 0, 'M3: already running enable does not double-invoke onEnable');
    LMPlugins.setEnabled(1, false, true);
    LMPlugins.setEnabled(1, false, true);
    assert.equal(disCalls, 1, 'M3: repeated disable calls onDisable once');
    /* I6: throwing onEnable marks status error, attempts rollback onDisable, and returns false */
    LMPlugins.setEnabled(2, false, true);
    const disBeforeSlot2Retry = disCalls;
    const enErr = LMPlugins.setEnabled(2, true, true);
    assert.equal(enErr, false, 'I6: throwing onEnable returns false');
    assert.equal(disCalls, disBeforeSlot2Retry + 1, 'RA-20-06: failed sync reactivation rolls back via onDisable');
    assert.equal(LMPlugins.list()[1].status, 'error', 'I6: throwing onEnable marks slot error');
    /* A5: erasescripter invokes onDisable synchronously before deleting _lmUsRan */
    LMPlugins.setEnabled(1, true, true);
    const disBeforeErase = disCalls;
    els['Userscriptpages3'] = Object.assign(makeDomEl('select'), { value: '1' });
    (ctx.window['erasescripter'] as () => void)();
    assert.equal(disCalls, disBeforeErase + 1, 'A5: erase triggers onDisable synchronously before clearing runtime');
    assert.equal(executed.length, 0);

    /* A2: manual load waits for gate and fails closed when gate absent */
    const gateSaved = ctx.window['_lmUsGate'];
    ctx.window['_lmUsGate'] = undefined;
    let manualRan = 0;
    (ctx.window['_lmUsGateRun'] as (n: number, e: unknown, r: () => void) => void)(3, {}, () => { manualRan++; });
    assert.equal(manualRan, 0, 'A2: manual load does not bypass missing gate synchronously');
    currentClock += 9000;
    while (timers.length) timers.shift()!.f();
    assert.equal(manualRan, 0, 'A2: manual load fails closed if gate stays absent');
    ctx.window['_lmUsGate'] = gateSaved as typeof ctx.window._lmUsGate;

    /* M1 & A1: empty response rejected without running stale editor text; slow URL A rejected after URL B */
    ls.set('Userscript1', 'https://example.com/a.js'); ls.set('UserscriptEnabled1', '1');
    els['Userscripttexture1']['value'] = 'old stale body';
    els['UserscriptA'] = Object.assign(makeDomEl('input'), { value: 'https://example.com/a.js' });
    (ctx.window as unknown as { lmWinSet(k: string, v: string): void }).lmWinSet('Userscript1', '');
    LMPlugins.setEnabled(1, true, true);
    assert.equal(fetches.length, 1, 'A1/M1: fetch initiated for slot 1');
    /* Switch slot 1 to URL B before URL A finishes */
    ls.set('Userscript1', 'https://example.com/b.js');
    els['UserscriptA']['value'] = 'https://example.com/b.js';
    LMPlugins.setEnabled(1, false, true);
    LMPlugins.setEnabled(1, true, true);
    assert.equal(fetches.length, 2, 'A1: URL B starts second fetch');
    /* Complete empty body for URL B (M1) and delayed body for stale URL A (A1) */
    fetches[1].resolve({ ok: true, status: 200, text: async () => '   ' });
    fetches[0].resolve({ ok: true, status: 200, text: async () => '// stale A' });
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    assert.equal(els['Userscripttexture1']['value'], 'old stale body', 'M1/A1: empty B and stale A never overwrite editor');
    assert.equal((ctx.window['_lmUsRan'] as Record<number, string>)[1], undefined, 'M1/A1: empty B and stale A never execute');

    /* A6: LMPlugins.instance() keeps the slot and run for a later (async) ready(); a stale run gets defaults */
    const asyncCode = '// ==LMPlugin==\n// @name Later\n// @id later-pl\n// ==/LMPlugin==\n';
    ls.set('Userscripttexture3', asyncCode); els['Userscripttexture3'] = Object.assign(makeDomEl('textarea'), { value: asyncCode });
    ls.set('UserscriptEnabled3', '1');
    (ctx.window['_lmUsRan'] as Record<number, string>)[3] = asyncCode;
    const LMPi = ctx.window['LMPlugins'] as { instance(): { slot: number | null; ready(o?: Record<string, unknown>): { id: string | null } } };
    const takeInstance = (gen: number) => {
        ctx.document.currentScript = Object.assign(makeDomEl('script'), {
            text: asyncCode,
            getAttribute(k: string) { return k === 'data-lm-slot' ? '3' : k === 'data-lm-gen' ? String(gen) : null; },
        });
        const inst = LMPi.instance();
        ctx.document.currentScript = null;
        return inst;
    };
    const onSlotResult = ctx.window['_lmUsOnSlotResult'] as (n: number, ok: boolean, gen?: number) => void;
    const instOld = takeInstance(70);
    onSlotResult(3, true, 70);
    assert.equal(instOld.slot, 3, 'A6: instance() keeps the running slot');
    const instNew = takeInstance(71);
    onSlotResult(3, true, 71);
    assert.equal(instOld.ready({}).id, null, 'A6: a replaced run of the slot does not register');
    let asyncEnable: () => Promise<void> = () => Promise.resolve();
    assert.equal(instNew.ready({ onEnable: () => asyncEnable(), onDisable() { } }).id, 'later-pl', 'A6: a later ready() registers on its own slot');
    assert.equal(LMPlugins.list()[2].status, 'running', 'A6: async ready marks the slot running');
    /* I6/J11: an async onEnable that rejects is not left as running */
    LMPlugins.setEnabled(3, false, true);
    asyncEnable = () => Promise.reject(new Error('async enable boom'));
    LMPlugins.setEnabled(3, true, true);
    for (let i = 0; i < 4; i++) await Promise.resolve();
    assert.equal(LMPlugins.list()[2].status, 'error', 'I6/J11: a rejected async onEnable marks the slot error');
    assert.equal(ls.get('UserscriptEnabled3'), '0', 'I6/J11: a rejected async onEnable turns the switch off');

    /* A7: a redirect is used only on the same host and not down to http */
    const redirectOk = (LMPlugins._pure as unknown as { redirectOk(a: string, b: string, r: boolean): boolean }).redirectOk;
    assert.equal(redirectOk('https://jimboy3100.github.io/a.js', 'https://evil.example/a.js', true), false, 'A7: cross-host redirect refused');
    assert.equal(redirectOk('https://jimboy3100.github.io/a.js', 'http://jimboy3100.github.io/a.js', true), false, 'A7: https -> http refused');
    assert.equal(redirectOk('https://jimboy3100.github.io/a.js', 'https://jimboy3100.github.io/b.js', true), true, 'A7: same-host redirect kept');
    assert.equal(redirectOk('https://jimboy3100.github.io/a.js', '', false), true, 'A7: no redirect');
    /* GitHub Pages sends the old official hosts on to the CNAME host: still official, kept */
    assert.equal(redirectOk('https://jimboy3100.github.io/a.js', 'https://www.legendmod.ml/a.js', true), true, 'A7: github.io -> www.legendmod.ml (CNAME) kept');
    assert.equal(redirectOk('https://legendmod.ml/a.js', 'https://www.legendmod.ml/a.js', true), true, 'A7: apex -> www kept');
    assert.equal(redirectOk('https://www.legendmod.ml/a.js', 'https://evil.example/a.js', true), false, 'A7: official -> third party refused');
    assert.equal(redirectOk('https://evil.example/a.js', 'https://www.legendmod.ml/a.js', true), false, 'A7: third party -> official refused');
    assert.equal(redirectOk('https://jimboy3100.github.io/a.js', 'http://www.legendmod.ml/a.js', true), false, 'A7: official https -> http refused');

    /* R1 & R2 (#133): pending replacement fetch must not hide running state or skip onDisable;
     * stale async onEnable rejection must not corrupt newer activation of same options object */
    asyncEnable = () => Promise.resolve();
    assert.equal(LMPlugins.setEnabled(3, true, true), true, 'R1 setup: re-enable slot 3 before testing replacement fetch');
    await Promise.resolve();
    (ctx.window['_lmUsSetFetchState'] as (n: number, st: string) => void)(3, 'loading');
    assert.equal(LMPlugins.list()[2].status, 'running', 'R1: replacement fetch loading preserves running status');
    const repCode = '// ==LMPlugin==\n// @name Rep\n// @id rep-pl\n// ==/LMPlugin==\n';
    const gateReplaced = (ctx.window['_lmUsGate'] as (n: number, c: string, a?: boolean) => boolean)(3, repCode, false);
    assert.equal(gateReplaced, true, 'R1: gate runs replacement cleanly');
    ls.set('Userscripttexture3', repCode);
    els['Userscripttexture3']['value'] = repCode;
    (ctx.window['_lmUsRan'] as Record<number, string>)[3] = repCode;
    let r2Reject!: (e: Error) => void;
    const r2Opts = { onEnable: () => new Promise<void>((_res, rej) => { r2Reject = rej; }), onDisable() { } };
    ctx.document.currentScript = Object.assign(makeDomEl('script'), {
        text: repCode,
        getAttribute(k: string) { return k === 'data-lm-slot' ? '3' : k === 'data-lm-gen' ? '72' : null; },
    });
    const r2Inst = LMPi.instance();
    ctx.document.currentScript = null;
    onSlotResult(3, true, 72);
    r2Inst.ready(r2Opts);
    LMPlugins.setEnabled(3, false, true);
    LMPlugins.setEnabled(3, true, true);
    LMPlugins.setEnabled(3, false, true);
    r2Opts.onEnable = () => Promise.resolve();
    LMPlugins.setEnabled(3, true, true);
    r2Reject(new Error('stale gen1 enable fail'));
    await Promise.resolve(); await Promise.resolve();
    assert.equal(LMPlugins.list()[2].status, 'running', 'R2: stale async onEnable failure leaves newer activation running');

    /* R11 (#133): missing document.head reports failed execution cleanly, while self-removing script stays running */
    els['menu-footer'] = makeDomEl('div');
    ['A', 'B', 'C', 'D', 'E'].forEach((lt, idx) => {
        if (!els['Userscripttext' + lt]) els['Userscripttext' + lt] = makeDomEl('input');
        if (!els['Userscripttexture' + (idx + 1)]) els['Userscripttexture' + (idx + 1)] = makeDomEl('textarea');
    });
    (ctx.window['_setupUserscripts'] as () => void)();
    els['Userscripttexture4']['value'] = 'window.__x = 1;';
    const origHead = (ctx.document as unknown as { head?: unknown }).head;
    const origDollar = (ctx as unknown as { $: unknown }).$;
    (ctx as unknown as { $: unknown }).$ = (sel: unknown) => sel === 'head' ? { length: 0, append() {} } : (origDollar as (s: unknown) => unknown)(sel);
    (ctx.document as unknown as { head?: unknown }).head = null;
    (ctx.window['_lmUsRan'] as Record<number, string>)[4] = 'stale';
    (ctx['jQuery'] as (s: string) => { click(): void })('#userscriptBtn4').click();
    assert.equal(LMPlugins.list()[3].status, 'error', 'R11: missing head marks failed script slot error cleanly');
    (ctx.document as unknown as { head?: unknown }).head = origHead;
    (ctx as unknown as { $: unknown }).$ = origDollar;
    /* R11 follow-up / S4: self-removing legacy script executes as injected (distinct from verified registered 'running'),
     * and unrelated external error / securitypolicyviolation scopes behave safely */
    els['Userscripttexture4']['value'] = 'window.__x = 1;';
    (ctx['jQuery'] as (s: string) => { click(): void })('#userscriptBtn4').click();
    assert.equal(LMPlugins.list()[3].status, 'injected', 'R11/S4: self-removing legacy script settles as injected (unverified)');
    /* #146 LM-MED-US-DRAFT: the code edited (and saved) while its URL downloads is newer than the download,
     * which replaces nothing and runs nothing (before: box, saved code and runtime copy overwritten, Run clicked) */
    {
        const fetchesBefore = fetches.length;
        els['Userscripttexture1']['value'] = 'saved draft';
        els['UserscriptA']['value'] = 'https://example.com/draft.js';
        (jq('#UserscriptA') as { blur(): void }).blur();
        assert.equal(fetches.length, fetchesBefore + 1, 'US-DRAFT setup: the download started');
        els['Userscripttexture1']['value'] = '// newer user draft';
        (jq('#Userscripttexture1') as { blur(): void }).blur();
        delete (ctx.window['_lmUsRan'] as Record<number, string>)[1];
        fetches[fetches.length - 1]!.resolve({ ok: true, status: 200, text: async () => '// fetched older intent' });
        for (let i = 0; i < 6; i++) await Promise.resolve();
        assert.equal(els['Userscripttexture1']['value'], '// newer user draft', 'LM-MED-US-DRAFT: the newer draft stays in the box');
        assert.equal(ls.get('Userscripttexture1'), '// newer user draft', 'LM-MED-US-DRAFT: the newer draft stays saved');
        assert.equal(ls.get('win:Userscripttexture1'), '// newer user draft', 'LM-MED-US-DRAFT: the runtime copy keeps the newer draft');
        assert.equal((ctx.window['_lmUsRan'] as Record<number, string>)[1], undefined, 'LM-MED-US-DRAFT: the download runs nothing');

        /* #146 RA-20-05: ABA edit (A -> B -> A) while URL download is pending AND plugin-list runNow fetch still reject stale download */
        els['Userscripttexture1']['value'] = '// draft A';
        (jq('#Userscripttexture1') as { blur(): void }).blur();
        const abaFetchBefore = fetches.length;
        els['UserscriptA']['value'] = 'https://example.com/aba.js';
        (jq('#UserscriptA') as { blur(): void }).blur();
        assert.equal(fetches.length, abaFetchBefore + 1, 'RA-20-05 ABA setup: download started');
        els['Userscripttexture1']['value'] = '// draft B';
        (jq('#Userscripttexture1') as { blur(): void }).blur();
        els['Userscripttexture1']['value'] = '// draft A';
        (jq('#Userscripttexture1') as { blur(): void }).blur();
        delete (ctx.window['_lmUsRan'] as Record<number, string>)[1];
        fetches[fetches.length - 1]!.resolve({ ok: true, status: 200, text: async () => '// fetched ABA stale' });
        for (let i = 0; i < 6; i++) await Promise.resolve();
        assert.equal(els['Userscripttexture1']['value'], '// draft A', 'RA-20-05: ABA edit retains editor value');
        assert.equal((ctx.window['_lmUsRan'] as Record<number, string>)[1], undefined, 'RA-20-05: ABA edit prevents stale execution');

        /* Plugin-list fetch (setEnabled -> runNow) ignored when draft edited during pending fetch */
        const savedUrl1 = ls.get('Userscript1');
        const savedEn1 = ls.get('UserscriptEnabled1');
        const savedValA = els['UserscriptA']['value'];
        const ctxF2 = ctx as unknown as { fetch: unknown };
        const fetchSaved2 = ctxF2.fetch;
        let resolvePlFetch!: (r: { ok: boolean; status: number; text: () => Promise<string> }) => void;
        ctxF2.fetch = () => new Promise((res) => { resolvePlFetch = res; });
        ls.set('Userscript1', 'https://example.com/pl-draft.js');
        ls.set('UserscriptEnabled1', '0');
        els['Userscripttexture1']['value'] = '// initial A';
        (jq('#Userscripttexture1') as { blur(): void }).blur();
        LMPlugins.setEnabled(1, true, true);
        els['Userscripttexture1']['value'] = '// plugin draft B';
        (jq('#Userscripttexture1') as { blur(): void }).blur();
        resolvePlFetch({ ok: true, status: 200, text: async () => '// fetched C' });
        for (let i = 0; i < 6; i++) await Promise.resolve();
        assert.equal(els['Userscripttexture1']['value'], '// plugin draft B', 'RA-20-05: plugin-list runNow preserves newer draft');
        assert.equal((ctx.window['_lmUsRan'] as Record<number, string>)[1], undefined, 'RA-20-05: plugin-list runNow does not execute stale fetch over newer draft');
        LMPlugins.setEnabled(1, false, true);
        if (savedUrl1 !== undefined) ls.set('Userscript1', savedUrl1); else ls.delete('Userscript1');
        if (savedEn1 !== undefined) ls.set('UserscriptEnabled1', savedEn1); else ls.delete('UserscriptEnabled1');
        els['UserscriptA']['value'] = savedValA;
        ctxF2.fetch = fetchSaved2;
    }
    /* S1 & S2 (#133): throwing onDisable OR async Promise onDisable locks slot reloadRequired across retries */
    const s1Code = '// ==LMPlugin==\n// @name S1\n// @id s1-pl\n// ==/LMPlugin==\n';
    els['Userscripttexture2']['value'] = s1Code;
    ls.set('Userscripttexture2', s1Code);
    ls.set('UserscriptEnabled2', '1');
    (ctx.window['_lmUsRan'] as Record<number, string>)[2] = s1Code;
    ctx.document.currentScript = Object.assign(makeDomEl('script'), {
        text: s1Code,
        getAttribute(k: string) { return k === 'data-lm-slot' ? '2' : k === 'data-lm-gen' ? '74' : null; },
    });
    const s1Inst = LMPi.instance();
    ctx.document.currentScript = null;
    onSlotResult(2, true, 74);
    assert.equal(s1Inst.ready({ onDisable() { throw new Error('boom disable'); } }).id, 's1-pl', 'S1 setup: registers on slot 2');
    assert.equal((ctx.window['_lmUsGate'] as (n: number, c: string, a?: boolean) => boolean)(2, repCode, false), false, 'S1: throwing onDisable refuses 1st replacement');
    assert.equal(LMPlugins.list()[1].status, 'reloadOn', 'S1: throwing onDisable sets reloadOn');
    assert.equal((ctx.window['_lmUsGate'] as (n: number, c: string, a?: boolean) => boolean)(2, repCode, false), false, 'S1: durable reloadRequired blocks 2nd replacement attempt');
    assert.equal(LMPlugins.setEnabled(2, true, true), false, 'S1: durable reloadRequired blocks re-enable until reload');
    const s2Code = '// ==LMPlugin==\n// @name S2\n// @id s2-pl\n// ==/LMPlugin==\n';
    els['Userscripttexture3']['value'] = s2Code;
    ls.set('Userscripttexture3', s2Code);
    ls.set('UserscriptEnabled3', '1');
    (ctx.window['_lmUsRan'] as Record<number, string>)[3] = s2Code;
    ctx.document.currentScript = Object.assign(makeDomEl('script'), {
        text: s2Code,
        getAttribute(k: string) { return k === 'data-lm-slot' ? '3' : k === 'data-lm-gen' ? '75' : null; },
    });
    const s2Inst = LMPi.instance();
    ctx.document.currentScript = null;
    onSlotResult(3, true, 75);
    assert.equal(s2Inst.ready({ onDisable: () => new Promise<void>(() => { /* pending async teardown */ }) }).id, 's2-pl', 'S2 setup: registers on slot 3');
    assert.equal((ctx.window['_lmUsGate'] as (n: number, c: string, a?: boolean) => boolean)(3, repCode, false), false, 'S2: pending async onDisable refuses hot replacement');
    assert.equal(LMPlugins.list()[2].status, 'reloadOn', 'S2: pending async onDisable locks slot to reloadOn');
    assert.equal((ctx.window['_lmUsGate'] as (n: number, c: string, a?: boolean) => boolean)(3, repCode, false), false, 'S2: reloadRequired stays enforced on retry');
    /* T1 (#133): hookless injected slot and plugin missing onDisable lock reloadRequired on disable/replace/erase */
    els['Userscripttexture5'] = Object.assign(makeDomEl('textarea'), { value: 'window.__leg = 1;' });
    ls.set('Userscripttexture5', 'window.__leg = 1;');
    ls.set('UserscriptEnabled5', '1');
    (ctx.window['_lmUsRan'] as Record<number, string>)[5] = 'window.__leg = 1;';
    onSlotResult(5, true, 80);
    assert.equal(LMPlugins.list()[4].status, 'injected', 'T1/T5 setup: legacy script settles as injected');
    assert.equal((ctx.window['_lmUsGate'] as (n: number, c: string, a?: boolean) => boolean)(5, repCode, false), false, 'T1: legacy injected slot refuses hot replacement and locks reload');
    assert.equal(LMPlugins.list()[4].status, 'reloadOn', 'T1: legacy slot locks to reloadOn');
    assert.equal((ctx.window['_lmUsGate'] as (n: number, c: string, a?: boolean) => boolean)(5, repCode, false), false, 'T1: erase/retry stays locked to reloadOn');
    (ctx.window['_lmUsOnSlotErase'] as (n: number) => void)(5);
    assert.equal(LMPlugins.setEnabled(5, true, true), false, 'T1: reloadRequired survives erase');

    /* T2 (#133): cleanly stopped plugin does NOT invoke onDisable a 2nd time on replacement */
    let t2DisCalls = 0;
    const t2Code = '// ==LMPlugin==\n// @name T2\n// @id t2-pl\n// ==/LMPlugin==\n';
    els['Userscripttexture4']['value'] = t2Code;
    ls.set('Userscripttexture4', t2Code);
    ls.set('UserscriptEnabled4', '1');
    (ctx.window['_lmUsRan'] as Record<number, string>)[4] = t2Code;
    ctx.document.currentScript = Object.assign(makeDomEl('script'), {
        text: t2Code,
        getAttribute(k: string) { return k === 'data-lm-slot' ? '4' : k === 'data-lm-gen' ? '81' : null; },
    });
    const t2Inst = LMPi.instance();
    ctx.document.currentScript = null;
    onSlotResult(4, true, 81);
    assert.equal(t2Inst.ready({ onDisable() { t2DisCalls++; } }).id, 't2-pl', 'T2 setup: registers slot 4');
    LMPlugins.setEnabled(4, false, true);
    assert.equal(t2DisCalls, 1, 'T2: disable invokes onDisable once');
    assert.equal((ctx.window['_lmUsGate'] as (n: number, c: string, a?: boolean) => boolean)(4, repCode, false), true, 'T2: replacement after clean disable is allowed');
    assert.equal(t2DisCalls, 1, 'T2: replacement after clean disable does NOT invoke onDisable a 2nd time');
    /* Re-enabling a cleanly disposed paste-only plugin without onEnable re-executes it rather than locking reloadOn */
    {
        const disOnlyCode = '// ==LMPlugin==\n// @name DisOnly\n// @id disonly-pl\n// ==/LMPlugin==\n';
        els['Userscripttexture4']['value'] = disOnlyCode;
        ls.set('Userscripttexture4', disOnlyCode);
        ls.set('UserscriptEnabled4', '1');
        (ctx.window['_lmUsRan'] as Record<number, string>)[4] = disOnlyCode;
        ctx.document.currentScript = Object.assign(makeDomEl('script'), {
            text: disOnlyCode,
            getAttribute(k: string) { return k === 'data-lm-slot' ? '4' : k === 'data-lm-gen' ? '82' : null; },
        });
        const disOnlyInst = LMPi.instance();
        ctx.document.currentScript = null;
        onSlotResult(4, true, 82);
        let disOnlyCalls = 0;
        assert.equal(disOnlyInst.ready({ onDisable() { disOnlyCalls++; } }).id, 'disonly-pl', 'disOnly setup: registers slot 4');
        LMPlugins.setEnabled(4, false, true);
        assert.equal(disOnlyCalls, 1, 'disOnly: disable cleanly disposes via onDisable');
        assert.equal(LMPlugins.list()[3].status, 'stopped', 'disOnly: slot 4 enters stopped state');
        const headChildren = (ctx.document as unknown as { head: { children: unknown[] } }).head.children;
        const headBefore = headChildren.length;
        assert.equal(LMPlugins.setEnabled(4, true, true), true, 'disOnly: re-enable succeeds without reloadOn lock');
        assert.equal(headChildren.length, headBefore + 1, 'disOnly: re-enable re-executes cleanly disposed plugin via runNow');
        assert.notEqual(LMPlugins.list()[3].status, 'reloadOn', 'disOnly: re-enable does not lock slot into reloadOn');
    }

    /* #146 LM-PLUGIN-03: the plugin list's fetch that times out (15 s) is aborted (its own controller); the retry's is not */
    {
        const sigs: Array<{ aborted: boolean }> = [];
        const ctxF = ctx as unknown as { fetch: unknown };
        const fetchSaved = ctxF.fetch;
        ctxF.fetch = (_u: string, init?: { signal?: { aborted: boolean } }) => { if (init && init.signal) sigs.push(init.signal); return new Promise(() => { }); };
        /* a clock of its own: the 15 s timers of the fetches above (never cleared by this stand-in) are not this one */
        currentClock += 1;
        const hangFire = (): boolean => { const i = timers.findIndex((t) => t.t === currentClock + 15000); if (i < 0) return false; timers.splice(i, 1)[0]!.f(); return true; };
        LMPlugins.setEnabled(1, false, true);
        LMPlugins.setEnabled(1, true, true);
        const fired = hangFire();
        for (let i = 0; i < 4; i++) await Promise.resolve();
        LMPlugins.setEnabled(1, false, true);
        const n0 = sigs.length;
        LMPlugins.setEnabled(1, true, true);
        const retryLive = sigs.length === n0 + 1 && sigs[n0]!.aborted === false;
        assert(fired && sigs.length >= 1 && sigs[0]!.aborted === true && retryLive, '#146 LM-PLUGIN-03: a timed-out plugin fetch is aborted, a newer one is not (' + JSON.stringify({ fired, sigs }) + ')');
        LMPlugins.setEnabled(1, false, true);
        ctxF.fetch = fetchSaved;
    }

    /* #146 LM-PLUGIN-01: a script that registered (ready()) and then threw: its onDisable runs once at the failure
     * (the off switch then runs none again); without an onDisable the slot needs a reload */
    {
        let p1Dis = 0;
        const p1Code = '// ==LMPlugin==\n// @name P146\n// @id p146-pl\n// ==/LMPlugin==\n';
        els['Userscripttexture4']['value'] = p1Code; ls.set('Userscripttexture4', p1Code); ls.set('UserscriptEnabled4', '1');
        (ctx.window['_lmUsRan'] as Record<number, string>)[4] = p1Code;
        const readyIn = (gen: number, opts: Record<string, unknown>) => {
            ctx.document.currentScript = Object.assign(makeDomEl('script'), { text: p1Code, getAttribute(k: string) { return k === 'data-lm-slot' ? '4' : k === 'data-lm-gen' ? String(gen) : null; } });
            const id = LMPlugins.ready(opts).id;
            ctx.document.currentScript = null;
            return id;
        };
        const reg = readyIn(90, { onDisable() { p1Dis++; } });
        onSlotResult(4, false, 90);
        const atFail = p1Dis, stFail = LMPlugins.list()[3].status;
        LMPlugins.setEnabled(4, false, true);
        assert(reg === 'p146-pl' && atFail === 1 && stFail === 'error' && p1Dis === 1, '#146 LM-PLUGIN-01: ready() then a throw disposes once (' + JSON.stringify({ reg, atFail, stFail, p1Dis }) + ')');
        readyIn(91, {});
        onSlotResult(4, false, 91);
        assert.equal(LMPlugins.list()[3].status, 'reloadOn', '#146 LM-PLUGIN-01: ready() without onDisable then a throw: reload needed');
    }

    /* #146 LM-PLUGIN-02: the settings form open while a new script registers on its slot: its Save writes nothing for
     * the new plugin (no settings, no onSettingsChange) and shows the new plugin's form; that form then saves */
    {
        type DomEl = ReturnType<typeof makeDomEl> & { id?: string; type?: string; checked?: boolean; disabled?: boolean };
        const made: DomEl[] = [];
        const doc = ctx.document as unknown as { createElement(t: string): DomEl; getElementById(id: string): unknown; querySelectorAll(s: string): unknown[] };
        const ui = (ctx['LM'] as { ui: { el(t: string, c?: unknown, x?: string): DomEl } }).ui;
        const mkSaved = doc.createElement, elSaved = ui.el, byIdSaved = doc.getElementById, qsaSaved = doc.querySelectorAll;
        doc.createElement = (t: string) => { const e = mkSaved(t); made.push(e); return e; };
        ui.el = (t: string, c?: unknown, x?: string) => { const e = elSaved(t, c, x); made.push(e); return e; };
        doc.getElementById = (id: string) => els[id] || made.find((e) => e.id === id) || null;
        let formFrom = 0;
        doc.querySelectorAll = (s: string) => (s === '#lm-us-ext [data-key]' ? made.slice(formFrom).filter((e) => 'data-key' in e.attrs) : []);
        const clicks: Array<(e: unknown) => void> = [];
        els['Userscriptshud2'] = Object.assign(makeDomEl('div'), { querySelector: () => null });
        for (const id of ['OpenuserScripts', 'EraseScripter']) els[id] = Object.assign(els[id] || {}, { addEventListener() { } });
        els['userscripts'] = Object.assign(makeDomEl('div'), { addEventListener(t: string, f: (e: unknown) => void) { if (t === 'click') clicks.push(f); } });
        const act = (a: string, n: number) => { const b = { disabled: false, getAttribute: (k: string) => (k === 'data-act' ? a : k === 'data-n' ? String(n) : null) }; clicks.forEach((f) => f({ target: { closest: (s: string) => (/data-act/.test(s) ? b : null) }, preventDefault() { } })); };
        const setCode = (id: string) => '// ==LMPlugin==\n// @name ' + id + '\n// @id ' + id + '\n// ==/LMPlugin==\n';
        const regOn = (code: string, opts: Record<string, unknown>) => {
            els['Userscripttexture1']['value'] = code; ls.set('Userscripttexture1', code); ls.delete('Userscript1');
            (ctx.window['_lmUsRan'] as Record<number, string>)[1] = code;
            ctx.document.currentScript = Object.assign(makeDomEl('script'), { text: code, getAttribute(k: string) { return k === 'data-lm-slot' ? '1' : k === 'data-lm-gen' ? '95' : null; } });
            const id = LMPlugins.ready(opts).id;
            ctx.document.currentScript = null;
            return id;
        };
        const settings = [{ key: 'volume', type: 'number', label: 'Volume', min: 0, max: 100, default: 10 }];
        const changed: unknown[] = [];
        regOn(setCode('orig-pl'), { settings });
        (ctx.window['LMPlugins'] as { open(): void }).open();
        formFrom = made.length;
        act('settings', 1);
        const oldInput = made.slice(formFrom).find((e) => e.attrs['data-key'] === 'volume');
        if (oldInput) oldInput.value = '80';
        regOn(setCode('replacement-pl'), { settings, onSettingsChange(v: unknown) { changed.push(v); } });
        const reFrom = made.length;
        act('saveSettings', 1);
        const stale = ls.get('lmPluginSettings.replacement-pl') === undefined && changed.length === 0;
        formFrom = reFrom;
        const newInput = made.slice(formFrom).find((e) => e.attrs['data-key'] === 'volume');
        if (newInput) newInput.value = '55';
        act('saveSettings', 1);
        const saved = ls.get('lmPluginSettings.replacement-pl') === '{"volume":55}' && changed.length === 1;
        assert(!!oldInput && stale && !!newInput && saved, '#146 LM-PLUGIN-02: a stale settings form saves nothing for the replacement; its new form saves (' +
            JSON.stringify({ oldInput: !!oldInput, stale, newInput: !!newInput, saved, stored: ls.get('lmPluginSettings.replacement-pl'), changed }) + ')');
        doc.createElement = mkSaved; ui.el = elSaved; doc.getElementById = byIdSaved; doc.querySelectorAll = qsaSaved;
    }

    /* #146 RA-20-06: sync partial onEnable throw + reloadRequired without onDisable; async onEnable rejection rolls back */
    {
        const makeFreshPl = (code: string) => {
            const fls = new Map<string, string>();
            const ta = Object.assign(makeDomEl('textarea'), { value: code });
            const fCtx = {
                window: {} as Record<string, unknown>,
                document: {
                    body: makeDomEl('body'), head: makeDomEl('head'), currentScript: null as Record<string, unknown> | null,
                    getElementById: (id: string) => (id === 'Userscripttexture1' ? ta : null),
                    createElement: (tag: string) => makeDomEl(tag), createTextNode: (t: string) => ({ textContent: t }),
                    querySelectorAll: () => [], addEventListener() { },
                },
                localStorage: { getItem: (k: string) => (fls.has(k) ? fls.get(k)! : null), setItem: (k: string, v: string) => { fls.set(k, String(v)); }, removeItem: (k: string) => { fls.delete(k); } },
                lmUtil: testHelpers.realLmUtil({ getItem: (k: string) => (fls.has(k) ? fls.get(k)! : null), setItem: (k: string, v: string) => { fls.set(k, String(v)); } }), /* the real window.lmUtil over this localStorage */
                LM: { ui: { toast() { } } }, $: jq, jQuery: jq, setTimeout: () => 0, clearTimeout() { }, confirm: () => true, lmT: (k: string) => k, OgVer: '4',
                console: { log() { }, warn() { }, error() { } }, _lmUsRan: {} as Record<number, string>,
            } as unknown as vm.Context & Record<string, unknown>;
            fCtx['window'] = fCtx;
            vm.createContext(fCtx);
            vm.runInContext(pluginsSrc, fCtx);
            fls.set('Userscripttexture1', code); fls.set('UserscriptEnabled1', '1');
            (fCtx['_lmUsRan'] as Record<number, string>)[1] = code;
            return { fCtx, fPl: fCtx['LMPlugins'] as typeof LMPlugins & { instance(): { ready(o: Record<string, unknown>): { id: string | null } } } };
        };

        /* Part A: async onEnable rejection rolls back via onDisable; failing rollback locks reloadOn */
        let p1Rb = 0, rej1!: (e: Error) => void, rbThrow = false, enableAsync1 = false;
        const p1AsyncCode = '// ==LMPlugin==\n// @name P1A\n// @id p1a-pl\n// ==/LMPlugin==\n';
        const { fCtx: aCtx, fPl: aPl } = makeFreshPl(p1AsyncCode);
        aCtx['document'].currentScript = Object.assign(makeDomEl('script'), { text: p1AsyncCode, getAttribute: (k: string) => (k === 'data-lm-slot' ? '1' : k === 'data-lm-gen' ? '92' : null) });
        const inst1 = aPl.instance();
        aCtx['document'].currentScript = null;
        (aCtx['_lmUsOnSlotResult'] as (n: number, ok: boolean, gen?: number) => void)(1, true, 92);
        inst1.ready({
            onEnable: () => enableAsync1 ? new Promise<void>((_res, rej) => { rej1 = rej; }) : undefined,
            onDisable: () => { p1Rb++; if (rbThrow) throw new Error('rb fail'); },
        });
        aPl.setEnabled(1, false, true);
        enableAsync1 = true;
        aPl.setEnabled(1, true, true);
        rej1(new Error('async enable fail'));
        for (let i = 0; i < 4; i++) await Promise.resolve();
        assert(p1Rb === 2 && aPl.list()[0].status === 'error', 'RA-20-06: async onEnable rejection invokes onDisable rollback cleanly (' + JSON.stringify({ p1Rb, st: aPl.list()[0].status }) + ')');
        rbThrow = true;
        aPl.setEnabled(1, true, true);
        rej1(new Error('async enable fail 2'));
        for (let i = 0; i < 4; i++) await Promise.resolve();
        assert.equal(aPl.list()[0].status, 'reloadOn', 'RA-20-06: async onEnable rejection with failing rollback locks reloadOn');

        /* Part B: clean off succeeds (disposed=true), reactivation onEnable throws after side effect and failing rollback locks reloadOn */
        const p6Code = '// ==LMPlugin==\n// @name P6\n// @id p6-pl\n// ==/LMPlugin==\n';
        const { fCtx: bCtx, fPl: bPl } = makeFreshPl(p6Code);
        let p6Fx = 0, bDisFail = false;
        bCtx['document'].currentScript = Object.assign(makeDomEl('script'), { text: p6Code, getAttribute: (k: string) => (k === 'data-lm-slot' ? '1' : k === 'data-lm-gen' ? '1' : null) });
        bPl.ready({
            onEnable() { p6Fx++; throw new Error('half enable'); },
            onDisable() { if (bDisFail) throw new Error('rollback fail'); },
        });
        bCtx['document'].currentScript = null;
        (bCtx['_lmUsOnSlotResult'] as (n: number, ok: boolean, gen?: number) => void)(1, true, 1);
        bPl.setEnabled(1, false, true);
        bDisFail = true;
        const failNoDis = bPl.setEnabled(1, true, true);
        assert.equal(failNoDis, false, 'RA-20-06: failed reactivation returns false');
        assert.equal(bPl.list()[0].status, 'reloadOn', 'RA-20-06: failed reactivation with failing rollback locks reloadRequired');
        const retryLocked = bPl.setEnabled(1, true, true);
        assert(retryLocked === false && p6Fx === 1, 'RA-20-06: locked slot refuses retry so effects do not accumulate (' + JSON.stringify({ retryLocked, p6Fx }) + ')');
    }

    /* R1 & T5 follow-up: statusOf separates verified stRunning from unverified stInjected and keeps enabled error above stopped */
    assert.match(pluginsSrc, /if \(st === 'running'\)[\s\S]*?if \(st === 'injected'\)[\s\S]*?if \(fst === 'error' && s\.enabled\)[\s\S]*?if \(st === 'stopped'\)/, 'R1/T5: statusOf distinguishes running vs injected and keeps enabled fetch error above stopped');
    void confirms; void toasts;
    console.log('ok #133 batch 1: userscripts + plugins lifecycle & security contracts');
}

/* A plugin's Lab experiment follows the plugin (lab.js _slot, called by plugins.js): it ends when the plugin is
 * turned off and comes back with it, and a new run of the slot replaces it. Before, it kept running after the
 * plugin was turned off or erased, and a replaced script's register() was refused (the id was taken), so the
 * switch kept calling the old script's code. */
function verifyLabFollowsPlugin(): void {
    const ls = new Map<string, string>();
    const doc = { currentScript: null as Record<string, unknown> | null, head: null, getElementById: () => null, querySelectorAll: () => [], addEventListener() { } };
    const ctx = {
        document: doc,
        localStorage: { getItem: (k: string) => (ls.has(k) ? ls.get(k)! : null), setItem: (k: string, v: string) => { ls.set(k, String(v)); }, removeItem: (k: string) => { ls.delete(k); } },
        lmUtil: testHelpers.realLmUtil({ getItem: (k: string) => (ls.has(k) ? ls.get(k)! : null), setItem: (k: string, v: string) => { ls.set(k, String(v)); } }), /* the real window.lmUtil over this localStorage */
        LM: { ui: { toast() { } } }, setTimeout: () => 0, clearTimeout() { }, confirm: () => true, lmT: (k: string) => k, OgVer: '4',
        console: { log() { }, warn() { }, error() { } }, _lmUsRan: {} as Record<number, string>,
    } as unknown as vm.Context & Record<string, unknown>;
    ctx['window'] = ctx;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/plugins.js'), 'utf8'), ctx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/lab.js'), 'utf8'), ctx);
    const Pl = ctx['LMPlugins'] as { ready(o: Record<string, unknown>): { id: string | null }; setEnabled(n: number, on: boolean, skip: boolean): boolean };
    const Lab = ctx['LMLab'] as { register(x: Record<string, unknown>): boolean; set(id: string, on: boolean): boolean; isEnabled(id: string): boolean; list(): Array<{ id: string; slot: number; enabled: boolean }>; _pure: { validateStore(raw: unknown): { v: number; on: Record<string, true> } } };
    const gate = ctx['_lmUsGate'] as (n: number, c: string, a?: boolean) => boolean;
    const onSlotResult = ctx['_lmUsOnSlotResult'] as (n: number, ok: boolean, gen?: number) => void;
    const log: string[] = [];

    /* #146 RA-20-07: Object.prototype keys ('constructor', 'toString', 'hasOwnProperty') never masquerade as active/registered IDs */
    assert.equal(Lab.isEnabled('constructor'), false, 'RA-20-07: isEnabled("constructor") is false before registration');
    assert.equal(Lab.set('toString', true), false, 'RA-20-07: set("toString", true) rejects unregistered prototype name');
    assert.equal(ls.get('lmLab'), undefined, 'RA-20-07: failed set writes nothing to storage');
    let protoEn = 0, protoDis = 0;
    assert.equal(Lab.register({ id: 'constructor', name: 'Ctor', onEnable() { protoEn++; }, onDisable() { protoDis++; } }), true, 'RA-20-07: valid id "constructor" can register');
    assert.equal(Lab.isEnabled('constructor'), false, 'RA-20-07: newly registered "constructor" stays off on clean storage');
    assert.equal(protoEn, 0, 'RA-20-07: "constructor" did not skip or misfire onEnable');
    Lab.set('constructor', true);
    assert.equal(protoEn, 1, 'RA-20-07: enabling "constructor" invokes onEnable cleanly');
    assert.equal(Lab.isEnabled('constructor'), true, 'RA-20-07: enabled "constructor" reports true');
    Lab.set('constructor', false);
    assert(protoDis === 1 && !Lab.isEnabled('constructor'), 'RA-20-07: disabling "constructor" invokes onDisable cleanly');
    assert.equal(Object.prototype.hasOwnProperty.call(Lab._pure.validateStore(null).on, 'constructor'), false, 'RA-20-07: clean validateStore.on has no constructor property');
    const run = (code: string, gen: number, tag: string): boolean => {
        ls.set('Userscripttexture1', code); ls.set('UserscriptEnabled1', '1');
        if (!gate(1, code, false)) return false;
        (ctx['_lmUsRan'] as Record<number, string>)[1] = code;
        doc.currentScript = { text: code, getAttribute: (k: string) => (k === 'data-lm-slot' ? '1' : k === 'data-lm-gen' ? String(gen) : null) };
        Pl.ready({ onEnable() { }, onDisable() { } });
        Lab.register({ id: 'labX', name: 'X', onEnable() { log.push(tag + '+'); }, onDisable() { log.push(tag + '-'); } });
        doc.currentScript = null;
        onSlotResult(1, true, gen);
        return true;
    };
    const head = '// ==LMPlugin==\n// @name LabPl\n// @id lab-pl\n// ==/LMPlugin==\n';
    const ran1 = run(head + '// v1', 1, 'v1');
    Lab.set('labX', true);
    Pl.setEnabled(1, false, true);
    const offEnded = log.join() === 'v1+,v1-' && !Lab.isEnabled('labX');
    Pl.setEnabled(1, true, true);
    const onBack = log.join() === 'v1+,v1-,v1+' && Lab.isEnabled('labX');
    const ran2 = run(head + '// v2', 2, 'v2');
    const replaced = log.join() === 'v1+,v1-,v1+,v1-,v2+';
    Lab.set('labX', false);
    const newCode = log[log.length - 1] === 'v2-';
    Lab.set('labX', true);
    (ctx['_lmUsOnSlotErase'] as (n: number) => void)(1);
    const erased = log[log.length - 1] === 'v2-' && !Lab.isEnabled('labX') && !Lab.list().some((x) => x.id === 'labX');
    assert(ran1 && offEnded && onBack && ran2 && replaced && newCode && erased, 'Lab: a plugin\'s experiment ends when it is turned off, comes back with it, ' +
        'is replaced by a new run and ends with Erase (' + JSON.stringify({ ran1, offEnded, onBack, ran2, replaced, newCode, erased, log }) + ')');
    console.log('ok Lab: a plugin\'s experiments follow its turn-off, turn-on, replacement and erase');
    /* #146 RA-20-02: parked experiment collides while off -> kept parked -> restored after slot 2 leaves and slot 1 toggles */
    let s1En = 0, s1Dis = 0, s2En = 0, s2Dis = 0;
    const runSlot = (slot: number, code: string, gen: number, id: string, onEn: () => void, onDis: () => void) => {
        ls.set('Userscripttexture' + slot, code); ls.set('UserscriptEnabled' + slot, '1');
        gate(slot, code, false);
        (ctx['_lmUsRan'] as Record<number, string>)[slot] = code;
        doc.currentScript = { text: code, getAttribute: (k: string) => (k === 'data-lm-slot' ? String(slot) : k === 'data-lm-gen' ? String(gen) : null) };
        Pl.ready({ onEnable() { }, onDisable() { } });
        Lab.register({ id, name: 'S' + slot, onEnable: onEn, onDisable: onDis });
        doc.currentScript = null;
        onSlotResult(slot, true, gen);
    };
    runSlot(1, head + '// s1', 10, 'sameId', () => { s1En++; }, () => { s1Dis++; });
    Lab.set('sameId', true);
    Pl.setEnabled(1, false, true);
    runSlot(2, head + '// s2', 11, 'sameId', () => { s2En++; }, () => { s2Dis++; });
    Pl.setEnabled(1, true, true);
    assert(s2En === 1 && Lab.isEnabled('sameId'), 'RA-20-02: active slot 2 owns "sameId" while slot 1 is blocked');
    (ctx['_lmUsOnSlotErase'] as (n: number) => void)(2);
    Pl.setEnabled(1, false, true);
    Pl.setEnabled(1, true, true);
    assert(s1En === 2 && s1Dis === 1 && s2Dis === 1 && Lab.isEnabled('sameId'),
        'RA-20-02: blocked parked experiment is preserved and restored after collision clears (' + JSON.stringify({ s1En, s1Dis, s2En, s2Dis }) + ')');
    (ctx['_lmUsOnSlotErase'] as (n: number) => void)(1);

    /* #146 RA-20-01: throwing onDisable AND pre-ready throw both end Lab experiments instead of leaving them active */
    let throwDisLab = 0;
    const plThrowDis = '// ==LMPlugin==\n// @name PlTD\n// @id pl-td\n// ==/LMPlugin==\n';
    ls.set('Userscripttexture2', plThrowDis); ls.set('UserscriptEnabled2', '1');
    gate(2, plThrowDis, false);
    (ctx['_lmUsRan'] as Record<number, string>)[2] = plThrowDis;
    doc.currentScript = { text: plThrowDis, getAttribute: (k: string) => (k === 'data-lm-slot' ? '2' : k === 'data-lm-gen' ? '20' : null) };
    Pl.ready({ onDisable() { throw new Error('plugin disable fail'); } });
    Lab.register({ id: 'labThrowDis', name: 'TD', onEnable() { }, onDisable() { throwDisLab++; } });
    doc.currentScript = null;
    onSlotResult(2, true, 20);
    Lab.set('labThrowDis', true);
    Pl.setEnabled(2, false, true);
    assert(throwDisLab === 1 && !Lab.isEnabled('labThrowDis'), 'RA-20-01: throwing plugin onDisable still ends owned Lab experiment');

    /* Pre-ready Lab registration followed by script throw */
    let preReadyDis = 0;
    const plPreFail = '// ==LMPlugin==\n// @name PreFail\n// @id pl-pf\n// ==/LMPlugin==\n';
    ls.set('Userscripttexture3', plPreFail); ls.set('UserscriptEnabled3', '1');
    gate(3, plPreFail, false);
    (ctx['_lmUsRan'] as Record<number, string>)[3] = plPreFail;
    doc.currentScript = { text: plPreFail, getAttribute: (k: string) => (k === 'data-lm-slot' ? '3' : k === 'data-lm-gen' ? '30' : null) };
    Lab.register({ id: 'labPreFail', name: 'PF', onEnable() { }, onDisable() { preReadyDis++; } });
    doc.currentScript = null;
    Lab.set('labPreFail', true);
    delete (ctx['_lmUsRan'] as Record<number, string>)[3];
    onSlotResult(3, false, 30);
    assert(preReadyDis === 1 && !Lab.isEnabled('labPreFail'), 'RA-20-01: pre-ready script throw ends owned Lab experiment');
}

async function verifyLoaderUserscriptSecurity(): Promise<void> {
    const sharedSrc = fs.readFileSync(path.join(root, 'developers/loader/shared.js'), 'utf8');
    const usLoaderSrc = fs.readFileSync(path.join(root, 'LMexpress/userscript-loader.js'), 'utf8');

    /* N3 & N4: lmxDropReleaseIfSame preserves storage on read error AND avoids blind delete without CAS */
    const shCtx = vm.createContext({ Date, Math, JSON, String, Number, console: { log() { }, warn() { }, error() { } }, performance: { timeOrigin: 1, now: () => 1 } }) as unknown as {
        lmxMakeRelease(h: string, p: string): { format: number; page: string; sum: number; length: number; release: string; time: number; html: string };
        lmxDropReleaseIfSame(s: unknown, p: string, f: unknown, cb: (err: string, preserved?: boolean) => void): void;
    };
    vm.runInContext(sharedSrc, shCtx);
    const validHtml = '<!doctype html><html><head></head><body><script src="/LMexpress/LMexpress.js?v=3.7000"></script>' + 'x'.repeat(1100) + '</body></html>';
    const relA = shCtx.lmxMakeRelease(validHtml, 'https://www.legendmod.ml/play.html?2');
    let rmCalls = 0;
    shCtx.lmxDropReleaseIfSame({
        get(cb: (v: unknown, p: string) => void) { cb(null, 'storage-timeout'); },
        remove() { rmCalls++; },
    }, relA.page, relA, (prob, preserved) => {
        assert.equal(prob, 'storage-timeout');
        assert.equal(preserved, true, 'N3: read failure preserves cache');
    });
    assert.equal(rmCalls, 0, 'N3: storage read failure never triggers remove');
    shCtx.lmxDropReleaseIfSame({
        get(cb: (v: unknown, p: string) => void) { cb(relA, ''); },
        remove() { rmCalls++; },
    }, relA.page, relA, (_prob, preserved) => {
        assert.equal(preserved, true, 'N4: non-CAS store preserves cache rather than racing cross-tab delete');
    });
    assert.equal(rmCalls, 0, 'N4: non-CAS store does not delete shared cache key');

    /* I1, H1, N1, N2, N5, N6, N7, N9 on the real generated hosted loader userscript-loader.js */
    const bootUs = (opts: {
        pathname?: string;
        gmGet?: (k: string, d: unknown) => unknown;
        gmSet?: (k: string, v: unknown) => unknown;
        gmObj?: Record<string, unknown> | null;
        gmXhr?: (req: Record<string, (...a: unknown[]) => void>) => unknown;
        throwOnWrite?: boolean;
        lsPreset?: Record<string, string>;
        ssPreset?: Record<string, string>;
    }) => {
        const ss: Record<string, string> = Object.assign({}, opts.ssPreset || {});
        const ls: Record<string, string> = Object.assign({}, opts.lsPreset || {});
        const docListeners: Record<string, Array<() => void>> = {};
        const winListeners: Record<string, Array<() => void>> = {};
        const timers: Array<{ f: () => void; ms: number }> = [];
        let writtenHtml = '';
        const ctx: Record<string, unknown> = {
            location: { pathname: opts.pathname || '/', href: 'https://agar.io/', origin: 'https://agar.io', search: '', hash: '', replace() { }, reload() { } },
            document: {
                readyState: 'loading',
                documentElement: { setAttribute() { }, getAttribute: () => null, removeAttribute() { }, appendChild() { }, innerHTML: '' },
                getElementsByTagName: () => [], getElementById: () => null,
                createElement: () => ({ textContent: '' }),
                addEventListener(t: string, f: () => void) { (docListeners[t] ||= []).push(f); },
                removeEventListener(t: string, f: string | (() => void)) {
                    docListeners[t] = (docListeners[t] || []).filter(h => h !== f);
                },
                open() { },
                write(h: string) { if (opts.throwOnWrite) throw new Error('write boom'); writtenHtml = h; },
                close() { },
            },
            sessionStorage: {
                getItem: (k: string) => (k in ss ? ss[k] : null),
                setItem: (k: string, v: string) => { ss[k] = String(v); },
                removeItem: (k: string) => { delete ss[k]; },
            },
            localStorage: {
                getItem: (k: string) => (k in ls ? ls[k] : null),
                setItem: (k: string, v: string) => { ls[k] = String(v); },
                removeItem: (k: string) => { delete ls[k]; },
            },
            performance: { timeOrigin: 100, now: () => 10, getEntriesByType: () => [], timing: { navigationStart: 100 } },
            navigator: { language: 'en' },
            GM_info: { script: { version: '1.9.3' }, scriptHandler: 'Mock' },
            GM_getValue: opts.gmGet,
            GM_setValue: opts.gmSet,
            GM: opts.gmObj ?? undefined,
            GM_xmlhttpRequest: opts.gmXhr,
            addEventListener(t: string, f: () => void) { (winListeners[t] ||= []).push(f); },
            removeEventListener(t: string, f: () => void) { winListeners[t] = (winListeners[t] || []).filter(h => h !== f); },
            setTimeout(f: () => void, ms?: number) { timers.push({ f, ms: ms || 0 }); return timers.length; },
            clearTimeout() { },
            console: { log() { }, warn() { }, error() { } },
            JSON, Date, Math, RegExp, Object, Array, String, Number, Error, URL, Promise, Function,
        };
        ctx['window'] = ctx;
        vm.createContext(ctx);
        vm.runInContext(usLoaderSrc, ctx);
        return { ctx, ss, ls, docListeners, winListeners, timers, getWritten: () => writtenHtml };
    };

    /* H1: /hslo third-party userscript path does not claim READY on sync return */
    let hsloFetched = false;
    const h1 = bootUs({
        pathname: '/hslo',
        gmXhr(req) { hsloFetched = true; req['onload']({ status: 200, finalUrl: req['url'], responseText: '/* noop */' }); }
    });
    const h1States = (JSON.parse(h1.ss['lmx-boot']) as { states: Array<[string, number]> }).states.map(s => s[0]);
    assert.ok(hsloFetched && !h1States.includes('READY'), 'H1: external script path does not mark READY on sync execution');

    /* N6: silent GM_xmlhttpRequest without callbacks triggers watchdog and abort */
    let aborted = 0;
    const n6 = bootUs({
        gmGet: () => null,
        gmXhr() { return { abort() { aborted++; } }; }
    });
    while (n6.timers.length) n6.timers.shift()!.f();
    assert.ok(aborted >= 1, 'N6: loader watchdog aborts silent GM transport');

    /* N2 & N9: pending GM.getValue is aborted cleanly if pagehide fires first */
    const n9 = bootUs({
        gmObj: { getValue: () => new Promise(() => { }) },
        gmXhr() { throw new Error('must not fetch after pagehide'); }
    });
    for (const h of n9.winListeners['pagehide'] || []) h();
    while (n9.timers.length) n9.timers.shift()!.f();

    /* N9: a page kept in the back/forward cache (persisted) is not torn down: its boot goes on when the read settles */
    let n9bResolve: (v: unknown) => void = () => { };
    let n9bFetched = 0;
    const n9b = bootUs({
        gmObj: { getValue: () => new Promise((r) => { n9bResolve = r; }) },
        gmXhr() { n9bFetched++; return { abort() { } }; }
    });
    for (const h of n9b.winListeners['pagehide'] || []) (h as (e: unknown) => void)({ persisted: true });
    n9bResolve(null);
    await new Promise<void>((r) => setImmediate(r));
    assert.equal(n9bFetched, 1, 'N9: a persisted pagehide does not abort the pending boot');

    /* N7: throwing document.write detaches lmx-init listeners */
    const n7 = bootUs({
        gmGet: () => null,
        throwOnWrite: true,
        gmXhr(req) { req['onload']({ status: 200, finalUrl: req['url'], responseText: validHtml }); }
    });
    assert.equal((n7.docListeners['lmx-init-ok'] || []).length, 0, 'N7: failed document write detaches ok listener');
    assert.equal((n7.docListeners['lmx-init-missing'] || []).length, 0, 'N7: failed document write detaches missing listener');

    /* I1: known-failed network release does not displace distinct usable cache */
    const goodHtml = '<!doctype html><html><head></head><body><script src="/LMexpress/LMexpress.js?v=3.6999"></script>' + 'g'.repeat(1100) + '</body></html>';
    const goodRel = shCtx.lmxMakeRelease(goodHtml, 'https://www.legendmod.ml/play.html?2');
    let lsWrites = 0;
    const i1 = bootUs({
        gmGet: () => goodRel,
        gmSet: () => { lsWrites++; },
        ssPreset: { 'lmx-failed-release': JSON.stringify({ format: relA.format, page: relA.page, sum: relA.sum, length: relA.length }) },
        gmXhr(req) { req['onload']({ status: 200, finalUrl: req['url'], responseText: validHtml }); }
    });
    assert.ok(i1.getWritten().includes('3.6999'), 'I1: known-failed network release does not displace good cached release');
    assert.equal(lsWrites, 0, 'I1: blocked failed release is not persisted');

    /* N1: consumer exception after sync GM_getValue never falls back to localStorage or re-invokes */
    let gmGetCount = 0;
    const n1 = bootUs({
        gmGet: (k?: string) => { if (!k || k === 'release-2') { gmGetCount++; return goodRel; } return null; },
        gmSet: () => { throw new Error('quota'); },
        lsPreset: { ['lmx-release-2']: JSON.stringify(relA) },
        throwOnWrite: true,
        gmXhr() { return { abort() { } }; }
    });
    assert.equal(gmGetCount, 1, 'N1: storage getter invoked once per CACHE_KEY read before network callback');
    void n1;

    /* T3 & T4 (#133): bounded 2-candidate immutable :r:<sum> ring prunes evicted keys, gates pointer on candOk,
     * and recovers newer release in async-only manager without GM_addValueChangeListener */
    {
        const tStore: Record<string, unknown> = {};
        let failNextSet = false;
        const makeRelHtml = (ver: string, tag: string) => '<!doctype html><html><head></head><body><script src="/LMexpress/LMexpress.js?v=' + ver + '"></script>' + tag.repeat(1100) + '</body></html>';
        const gmAsyncObj = {
            getValue: (k: string) => Promise.resolve(k in tStore ? tStore[k] : null),
            setValue: (k: string, v: unknown) => {
                if (failNextSet) { failNextSet = false; return Promise.reject(new Error('cand-fail')); }
                tStore[k] = v; return Promise.resolve();
            },
            deleteValue: (k: string) => { delete tStore[k]; return Promise.resolve(); }
        };
        const runAsyncBoot = async (htmlResp: string | null) => {
            const b = bootUs({
                gmObj: gmAsyncObj,
                gmXhr: htmlResp ? (req) => { (req as { onload: (r: { status: number; finalUrl: string; responseText: string }) => void }).onload({ status: 200, finalUrl: String(req['url']), responseText: htmlResp }); } : () => ({ abort() {} }),
            });
            for (let t = 0; t < 12; t++) {
                await new Promise(r => setImmediate(r));
                while (b.timers.length) b.timers.shift()!.f();
            }
            return b;
        };
        /* First write blocked when candidate set rejects (T4) */
        failNextSet = true;
        await runAsyncBoot(makeRelHtml('3.7001', 'a'));
        assert.equal(tStore['release-2'], undefined, 'T4: failed candidate save does not advance CACHE_KEY pointer');
        /* Write 3 successive releases -> only 2 :r:<sum> entries remain (T4 pruning) */
        await runAsyncBoot(makeRelHtml('3.7002', 'b'));
        await new Promise(r => setTimeout(r, 5));
        await runAsyncBoot(makeRelHtml('3.7003', 'c'));
        await new Promise(r => setTimeout(r, 5));
        await runAsyncBoot(makeRelHtml('3.7004', 'd'));
        const rKeys = Object.keys(tStore).filter(k => k.startsWith('release-2:r:'));
        assert.equal(rKeys.length, 2, 'T4: bounded immutable storage retains at most 2 :r:<sum> records');
        /* Simulate Tab A clobbering CACHE_KEY back to stale release while :idx still knows newest 3.7004 (T3 recovery) */
        const staleRel = shCtx.lmxMakeRelease(makeRelHtml('3.7003', 'c'), 'https://www.legendmod.ml/play.html?2');
        staleRel.time = Date.now() - 10000;
        tStore['release-2'] = staleRel;
        const recBoot = await runAsyncBoot(null);
        assert.ok(recBoot.getWritten().includes('3.7004'), 'T3: reader discovers newer immutable :r:<sum> via :idx despite stale CACHE_KEY');
    }
    console.log('ok #133 batch 2: loader cache transactions, watchdogs, failed-release exclusion & N1-N9');
}

/* Regression tests for #133 batch 3a: B1-B3, C1-C5, D1-D4, E1-E3, I2-I5, I8, M5-M8. */
/* the async half of a batch 3a check, awaited in the async chain of verify() */
let vanillaCoreRecovery: Promise<void> = Promise.resolve();
function verifyUserscriptBatch3a(): void {
    /* B2: Neoprivate preserves String.prototype.includes and keeps ogarioWS configurable */
    const neoSrc = fs.readFileSync(path.join(root, 'LMexpress/addons/compatibility/Neoprivate.js'), 'utf8');
    const origInc = String.prototype.includes;
    function FakeWsNeo(this: Record<string, unknown>) { }
    const neoCtx: Record<string, unknown> = { String, Object, WebSocket: FakeWsNeo, setTimeout, window: null as unknown };
    neoCtx['window'] = neoCtx;
    vm.runInNewContext(neoSrc, neoCtx);
    assert.equal((neoCtx['String'] as typeof String).prototype.includes, origInc, 'B2: Neoprivate must not mutate String.prototype.includes');
    const ogDesc = Object.getOwnPropertyDescriptor(FakeWsNeo.prototype, 'ogarioWS');
    assert.ok(ogDesc && ogDesc.configurable === true, 'B2: WebSocket.prototype.ogarioWS must be configurable');

    /* B1: AgarPacketSniffer is safely retired without replacing WebSocket or mutating buffers */
    const snifferSrc = fs.readFileSync(path.join(root, 'LMexpress/addons/packet-sniffer/AgarPacketSniffer/AgarPacketSniffer.user.js'), 'utf8');
    function FakeWsSniff() { }
    const sniffCtx: Record<string, unknown> = { WebSocket: FakeWsSniff, Uint8Array, Math, console: { info() { }, log() { } }, window: null as unknown };
    sniffCtx['window'] = sniffCtx;
    vm.runInNewContext(snifferSrc, sniffCtx);
    assert.equal(sniffCtx['WebSocket'], FakeWsSniff, 'B1: retired sniffer leaves global WebSocket untouched');
    assert.deepEqual(Object.keys(sniffCtx).sort(), ['Math', 'Uint8Array', 'WebSocket', 'console', 'window'], 'B1: the retired sniffer sets no page globals');
    assert.doesNotMatch(snifferSrc, /@require|@resource/, 'B1: the retired sniffer pulls nothing into the page');

    /* B3: free-agario-bots.vanilla handles zero-length & short WebSocket sends without throwing */
    const vanillaSrc = fs.readFileSync(path.join(root, 'LMexpress/bots/agario-bots2/free-agario-bots.vanilla.user.js'), 'utf8');
    let vanillaSentCount = 0;
    function FakeWsVan(this: Record<string, unknown>) { this['url'] = 'wss://live-arena-abc.agar.io:443'; }
    FakeWsVan.prototype.send = function () { vanillaSentCount++; return 'sent-ok'; };
    const vanObs: Array<(m: unknown[]) => void> = [];
    class FakeObs { constructor(cb: (m: unknown[]) => void) { vanObs.push(cb); } observe() { } disconnect() { } }
    const vanAppended: Array<{ src?: string }> = [];
    const vanDoc = {
        documentElement: {},
        head: { appendChild: (n: { src?: string }) => { vanAppended.push(n); return n; } },
        createElement: () => ({}) as { src?: string },
        getElementById: () => null,
        addEventListener: () => { }
    };
    const vanCtx: Record<string, unknown> = {
        fetch: () => Promise.reject(new Error('core fetch failed')),
        WebSocket: FakeWsVan, ArrayBuffer, DataView, Uint8Array, Symbol, MutationObserver: FakeObs,
        URL, location: { href: 'https://agar.io/' },
        localStorage: { getItem: () => null, setItem: () => { } },
        document: vanDoc, console: { warn() { }, log() { } }, window: null as unknown
    };
    vanCtx['window'] = vanCtx;
    vm.runInNewContext(vanillaSrc, vanCtx);
    const vanSock = new (FakeWsVan as unknown as new () => { send: (d: unknown) => unknown })();
    assert.equal(vanSock.send(new Uint8Array(0)), 'sent-ok', 'B3: preserves native send return on empty buffer');
    assert.equal(vanSock.send(new Uint8Array([254, 1])), 'sent-ok', 'B3: short header never throws');
    assert.equal(vanillaSentCount, 2);
    assert.equal('storedSend' in (FakeWsVan.prototype as object), false, 'B3: no shared prototype storedSend');
    /* B4: a second copy does not stack its send wrapper over another script's newer one */
    const foreignSend = function (this: unknown, ...a: unknown[]) { return (vanillaOuter as (...x: unknown[]) => unknown).apply(this, a); };
    const vanillaOuter = FakeWsVan.prototype.send;
    FakeWsVan.prototype.send = foreignSend;
    vm.runInNewContext(vanillaSrc, vanCtx);
    assert.equal(FakeWsVan.prototype.send, foreignSend, 'B4: no second vanilla wrapper over a newer foreign one');
    FakeWsVan.prototype.send = vanillaOuter;
    const coreNode = { nodeType: 1, tagName: 'SCRIPT', src: 'https://agar.io/agario.core.js', type: '', parentElement: { removeChild() { } } };
    vanObs[0]!([{ addedNodes: [coreNode] }]);
    vanillaCoreRecovery = new Promise<void>((r) => setImmediate(r)).then(() => {
        assert.deepEqual(vanAppended.map((n) => n.src), ['https://agar.io/agario.core.js'], 'B3: a core that could not be fetched is put back unmodified');
    });

    /* M5, M6, M7, C3: DiscordSIP isolates DOM throw, registers command early, omits empty fields & requires 200/204 */
    const sipSrc = fs.readFileSync(path.join(root, 'LMexpress/utils/DiscordSIP.user.js'), 'utf8');
    let sipCmdCount = 0;
    const gmSent: Array<{ url: string; data: string }> = [];
    let origSipSent = 0;
    function FakeWsSip(this: Record<string, unknown>) { this['url'] = 'wss://live-arena-3qvqyb5.agar.io:443'; }
    FakeWsSip.prototype.send = function () { origSipSent++; return 'ws-ok'; };
    const jqFn = Object.assign(function (sel: string): Record<string, unknown> {
        if (sel === '#menu-footer') throw new Error('menu not available');
        if (sel === '#nick') return { length: 1, val: (): string => 'TestNick' };
        if (sel === '#leaderboard-positions') return { text: (): string => '' };
        return { length: 0, val: (): string => '', text: (): string => '', attr: (): undefined => undefined, hasClass: (): boolean => false, find: (): unknown[] => [] };
    }, { find: (sel: string) => sel === '#nick' ? [{ value: 'TestNick' }] : [] });
    const sipTimers: Array<{ f: () => void; ms: number }> = [];
    const sipCtx: Record<string, unknown> = {
        $: jqFn, WebSocket: FakeWsSip, URL, RegExp, Math, JSON, Error, localStorage: { getItem: () => null },
        location: { href: 'https://agar.io/' },
        document: { getElementById: () => null },
        GM_registerMenuCommand: () => { sipCmdCount++; },
        GM_xmlhttpRequest: (req: { url: string; data: string; onload: (r: { status: number; responseText: string }) => void }) => {
            gmSent.push({ url: req.url, data: req.data });
            req.onload({ status: 204, responseText: '' });
        },
        setTimeout: (f: () => void, ms: number) => { sipTimers.push({ f, ms }); return sipTimers.length; },
        clearTimeout: () => { },
        setInterval: () => 1,
        clearInterval: () => { },
        addEventListener: () => { },
        console: { log() { }, warn() { }, error() { } },
        window: null as unknown
    };
    sipCtx['window'] = sipCtx;
    vm.runInNewContext(sipSrc, sipCtx);
    assert.equal(sipCmdCount, 1, 'M6: menu command registered even without #agario-main-buttons mounted');
    assert.equal(sipCtx['discordsip'], undefined, 'M6: discordsip flag not set before actual mount');
    sipCtx['generalChannel'] = 'https://discord.com/api/webhooks/123456/secretToken';
    sipCtx['serverChannel'] = 'HTTPS://discord.com/api/webhooks/123456/secretToken';
    (sipCtx['_lmPostServerToDiscord'] as () => void)();
    const sipSock = new (FakeWsSip as unknown as new () => { send: (d: unknown) => unknown })();
    assert.equal(sipSock.send('x'), 'ws-ok', 'M5: DOM failure in capture does not block native send');
    assert.equal(origSipSent, 1);
    assert.equal(gmSent.length, 1, 'C3: duplicate webhook URLs deduplicated');
    const parsedEmbed = (JSON.parse(gmSent[0].data) as { embeds: Array<{ fields?: unknown[]; thumbnail?: unknown }> }).embeds[0];
    assert.equal(parsedEmbed.fields, undefined, 'M7: omits absent Tag/Region/Leaderboard fields');
    assert.equal(parsedEmbed.thumbnail, undefined, 'M7: omits empty thumbnail object');

    /* C4: the Post button comes back after a menu redraw, once */
    const c4Dom: Record<string, unknown> = {};
    const c4Intervals: Array<() => void> = [];
    const c4Target = { parentNode: {}, appendChild(n: { id: string }) { c4Dom[n.id] = n; } };
    c4Dom['agario-main-buttons'] = c4Target;
    const c4Jq = Object.assign(function (_sel: unknown, attrs?: { id?: string }) {
        return [{ id: attrs && attrs.id ? attrs.id : '', onclick: null }];
    }, { find: () => [] });
    const c4Ctx: Record<string, unknown> = {
        $: c4Jq, WebSocket: FakeWsSip, URL, RegExp, Math, JSON, Error, localStorage: { getItem: () => null },
        location: { href: 'https://agar.io/' }, messageone: '1',
        document: { getElementById: (id: string) => c4Dom[id] || null },
        setTimeout: () => 1, clearTimeout: () => { },
        setInterval: (f: () => void) => { c4Intervals.push(f); return c4Intervals.length; },
        clearInterval: (id: number) => { c4Intervals[id - 1] = () => { }; },
        addEventListener: () => { }, console: { log() { }, warn() { }, error() { } }, window: null as unknown
    };
    c4Ctx['window'] = c4Ctx;
    vm.runInNewContext(sipSrc, c4Ctx);
    c4Intervals[0]!();
    assert.ok(c4Dom['lm-discord-post-server'], 'C4: button mounted');
    delete c4Dom['lm-discord-post-server'];
    for (const f of c4Intervals.slice()) f();
    assert.ok(c4Dom['lm-discord-post-server'], 'C4: button mounted again after a menu redraw dropped it');

    /* #246: Voicechat.user.js 3.1 is retired (the Legend Voice page it opened is deleted): it names the Legend Voice
     * userscript's install address */
    const voiceMod = require(path.join(root, 'LMexpress/addons/Voicechat.user.js')) as { INSTALL_URL: string };
    assert.equal(voiceMod.INSTALL_URL, 'https://www.legendmod.ml/LMexpress/addons/legend-voice.user.js', '#246: the retired launcher names the Legend Voice userscript');

    /* D3, L9: BleedingMod serializes valid page JS and restores Canvas2D fillStyle/prototypes on disable */
    const bleedSrc = fs.readFileSync(path.join(root, 'LMexpress/addons/BleedingMod.user.js'), 'utf8');
    let injectedJs = '';
    const bleedDrawStyles: unknown[] = [];
    const mockCtxProto = {
        fillText(this: { fillStyle?: unknown }, ..._a: unknown[]) { bleedDrawStyles.push(this.fillStyle); }, fill(..._a: unknown[]) { }, fillRect(..._a: unknown[]) { }, stroke(..._a: unknown[]) { }, strokeText(..._a: unknown[]) { }, strokeRect(..._a: unknown[]) { }
    };
    const origFillText = mockCtxProto.fillText;
    const bleedGameCanvas = { width: 800, isConnected: true };
    let bleedAudioMade = 0;
    const bleedCtx: Record<string, unknown> = {
        document: {
            getElementById: (id: string) => id === 'canvas' ? bleedGameCanvas : null,
            head: { appendChild(el: { firstChild?: { nodeValue: string } }) { injectedJs = el.firstChild ? el.firstChild.nodeValue : ''; } },
            documentElement: { appendChild(el: { firstChild?: { nodeValue: string } }) { injectedJs = el.firstChild ? el.firstChild.nodeValue : ''; } },
            createElement: () => ({ type: '', firstChild: null as unknown, appendChild(this: { firstChild: unknown }, t: unknown) { this.firstChild = t; } }),
            createTextNode: (s: string) => ({ nodeValue: s })
        },
        CanvasRenderingContext2D: { prototype: mockCtxProto },
        Math, Object, Audio: function () { bleedAudioMade++; return { volume: 1, currentTime: 0, loop: false, play: () => Promise.resolve(), pause() { }, src: '' }; },
        localStorage: { getItem: () => null },
        addEventListener: () => { },
        window: null as unknown
    };
    bleedCtx['window'] = bleedCtx;
    vm.runInNewContext(bleedSrc, bleedCtx);
    assert.ok(injectedJs && injectedJs !== 'undefined' && injectedJs.includes('(window);'), 'D3: BleedingMod injects valid JS instead of undefined');
    vm.runInNewContext(injectedJs, bleedCtx);
    const bleedGrad = { addColorStop() { } };
    const drawTarget = {
        fillStyle: '#112233',
        strokeStyle: '#445566',
        canvas: bleedGameCanvas,
        createLinearGradient: () => bleedGrad
    };
    mockCtxProto.fillText.call(drawTarget, 'test', 0, 0);
    assert.equal(drawTarget.fillStyle, '#112233', 'L9: fillStyle restored after canvas draw');
    assert.equal(bleedDrawStyles[0], bleedGrad, 'L9: the game canvas is drawn with the effect');
    const otherTarget = Object.assign({}, drawTarget, { canvas: { width: 300 } });
    mockCtxProto.fillText.call(otherTarget, 'menu', 0, 0);
    assert.equal(bleedDrawStyles[1], '#112233', 'L9: another canvas of the page keeps its own style');
    assert.equal(bleedAudioMade, 0, 'L9: no music without the opt-in');
    (bleedCtx['__lmBleedingModState'] as { disable: () => void }).disable();
    assert.equal(mockCtxProto.fillText, origFillText, 'D3: disable restores original Canvas2D prototype method');

    /* K10, D1, D2: source guards (LMTiny and the gamepad need the agar.io / Legend Mod page to run) */
    const tinySrc = fs.readFileSync(path.join(root, 'LMexpress/addons/LMTiny.user.js'), 'utf8');
    assert.doesNotMatch(tinySrc, /fnMap(\.|\[['"])(show|hide)|\$\.fn\.(show|hide)\s*=/, 'K10: LMTiny does not replace jQuery .show/.hide');
    assert.match(tinySrc, /_tinyMacroTimers\.forEach/, 'D1: releasing held keys stops the running R/T macros');
    const padSrc = fs.readFileSync(path.join(root, 'LMexpress/addons/gamepad.user.js'), 'utf8');
    assert.doesNotMatch(padSrc, /window\.key(Down|Up)\s*=/, 'D2: the gamepad sets no window.keyDown / keyUp');
    assert.match(padSrc, /destroyJoystick\(\)/, 'D2: the joystick is destroyed on teardown');
    /* D2 (the real gamepad.user.js twice, as post-boot.js and the agar.io/mobile userscript load it: separate
     * contexts, one page DOM): the first copy claims the page at once, so the second starts no wait of its
     * own (two joysticks before); the wait lasts 60 s, not 15 s, and a wait that runs out gives the claim back */
    {
        const padAttrs = new Set<string>();
        const padDoc = {
            documentElement: { hasAttribute: (n: string) => padAttrs.has(n), setAttribute: (n: string) => { padAttrs.add(n); }, removeAttribute: (n: string) => { padAttrs.delete(n); } },
            querySelector: () => null, getElementById: () => null,
            head: { appendChild: (el: unknown) => el }, createElement: () => ({})
        };
        const padIntervals: Array<() => void> = [];
        let padAlerts = 0;
        const runPad = (): void => {
            const ctx: Record<string, unknown> = {
                document: padDoc, setInterval: (fn: () => void) => { padIntervals.push(fn); return padIntervals.length; }, clearInterval: () => { },
                setTimeout: () => 0, alert: () => { padAlerts++; }, addEventListener: () => { }, console
            };
            ctx['window'] = ctx;
            vm.runInNewContext(padSrc, ctx);
        };
        runPad();
        runPad();
        assert.equal(padIntervals.length, 1, 'D2: a second copy of the gamepad starts no wait while the first one waits');
        assert.ok(padAttrs.has('data-lm-neo-gamepad'), 'D2: the waiting copy holds the page claim');
        for (let i = 0; i < 1199; i++) padIntervals[0]();
        assert.equal(padAlerts, 0, 'D2: no "not responding" alert before 60 s (1200 checks of 50 ms)');
        padIntervals[0]();
        assert.ok(padAlerts > 0 && !padAttrs.has('data-lm-neo-gamepad'), 'D2: the wait that runs out alerts and gives the claim back');
    }
    /* #272 HK-272-R04 (review 7754756359): the real button handlers of gamepad.user.js: a press and its release go by the
     * route that took the press (a key, or a Hotkeys command with Legend Mod on the page); a release after the press
     * was already released (blur, hidden tab, pagehide), or a second one, sends nothing */
    {
        const pad = sourceAst.symbols(padSrc, 'gamepad.user.js');
        const sentPad: string[] = [];
        let ownsKeys = false;
        const padCtx: Record<string, unknown> = {
            document: {
                documentElement: { hasAttribute: () => ownsKeys },
                dispatchEvent: (e: { type: string; keyCode?: number; detail?: string }) => { sentPad.push(e.type === 'lm-command' ? 'cmd ' + e.detail : e.type + ' ' + e.keyCode); return true; }
            },
            KeyboardEvent: function (this: Record<string, unknown>, t: string, o: { keyCode: number }) { this['type'] = t; this['keyCode'] = o.keyCode; },
            CustomEvent: function (this: Record<string, unknown>, t: string, o: { detail: string }) { this['type'] = t; this['detail'] = o.detail; }
        };
        vm.runInNewContext(['activeKeys', 'dispatchKey', 'releaseAllGamepadKeys', 'LM_BUTTON_CMDS', 'activeCmds', 'lmOwnsKeys', 'sendCommand', 'keyDown', 'keyUp'].map((n) => pad.symbol(n)).join('\n') +
            '\nthis.padApi = { down: keyDown, up: keyUp, releaseAll: releaseAllGamepadKeys };', padCtx);
        const P = padCtx['padApi'] as { down(this: string): void; up(this: string): void; releaseAll(): void };
        P.down.call('69'); P.releaseAll(); P.up.call('69'); P.up.call('69');
        P.down.call('87'); P.up.call('87');
        ownsKeys = true;
        P.down.call('69'); P.releaseAll(); P.up.call('69');
        assert.equal(sentPad.join(), 'keydown 69,keyup 69,keydown 87,keyup 87,cmd hk-macroFeed:down,cmd hk-macroFeed:up',
            '#272 HK-272-R04: a gamepad button release whose press was already released (or a second release) sends no key up');
    }
    assert.match(fs.readFileSync(path.join(root, 'LMexpress/addons/VidMod.user.js'), 'utf8'), /onGameCanvas\(_self\)/, 'L8: VidMod swaps the placeholder only on the game canvas');

    /* D4: VidMod injects serialized JS rather than boolean 'true' */
    const vidSrc = fs.readFileSync(path.join(root, 'LMexpress/addons/VidMod.user.js'), 'utf8');
    let vidInjectedJs = '';
    const vidTimers: Array<() => void> = [];
    const vidCtx: Record<string, unknown> = {
        setTimeout: (fn: () => void) => { vidTimers.push(fn); return 1; },
        document: {
            head: { appendChild(el: { type: string; firstChild?: { nodeValue: string } }) { if (el.type === 'text/javascript' && el.firstChild) vidInjectedJs = el.firstChild.nodeValue; } },
            documentElement: { appendChild() { } },
            createElement: () => ({ type: '', firstChild: null as unknown, appendChild(this: { firstChild: unknown }, t: unknown) { this.firstChild = t; } }),
            createTextNode: (s: string) => ({ nodeValue: s })
        },
        window: null as unknown
    };
    vidCtx['window'] = vidCtx;
    vm.runInNewContext(vidSrc, vidCtx);
    while (vidTimers.length) vidTimers.shift()!();
    assert.ok(vidInjectedJs && vidInjectedJs !== 'true' && vidInjectedJs.includes('(window, 0);'), 'D4: VidMod injects serialized page script rather than boolean true');

    /* E1, I5, I8: Expanding Land late injection runs immediately without waiting for DOMContentLoaded */
    const elSrc = fs.readFileSync(path.join(root, 'LMexpress/addons/expanding-land.user.js'), 'utf8');
    const fpsEl: Record<string, unknown> = { id: 'io-fps', style: { cssText: '', display: '' }, textContent: '', isConnected: true };
    const elCtx: Record<string, unknown> = {
        document: {
            readyState: 'complete',
            hidden: false,
            body: { appendChild() { }, querySelectorAll: () => [] },
            getElementById: (id: string) => id === 'io-fps' ? fpsEl : null,
            createElement: (tag: string) => tag === 'div' ? fpsEl : { style: {} },
            querySelector: () => null,
            querySelectorAll: () => [],
            addEventListener: () => { }
        },
        location: { hostname: 'moomoo.io' },
        performance: { now: () => 1000 },
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: () => { },
        localStorage: { getItem: () => null, setItem: () => { } },
        addEventListener: () => { },
        setTimeout: () => 1,
        clearTimeout: () => { },
        setInterval: () => 1,
        clearInterval: () => { },
        console: { log() { }, warn() { }, error() { } },
        window: null as unknown
    };
    elCtx['window'] = elCtx;
    vm.runInNewContext(elSrc, elCtx);
    assert.ok(fpsEl['textContent'] !== undefined && elCtx['onbeforeunload'] === undefined, 'I8 & E1: late injection boots immediately without clobbering window.onbeforeunload');

    /* #272: LM Tiny's key map: a key given to another action is taken from the one that had it (V: Skin panel -> XP
     * panel), a key saved twice stays with the first action, the map is saved */
    {
        const tinyJs = fs.readFileSync(path.join(root, 'LMexpress/addons/LMTiny.user.js'), 'utf8').replace(/\r\n/g, '\n');
        const a = tinyJs.indexOf('    var TINY_ACTS = ['), b = tinyJs.indexOf('    _tinyKeysLoad();', a);
        const store: Record<string, string> = { tinyKeys: JSON.stringify({ shop: 'M' }) };
        type TinyMap = { load(): void; action(n: string): string; set(id: string, k: string): string; keys(): Record<string, string> };
        const t = a < 0 || b < 0 ? null : (new Function('_tinyLsGet', '_tinyLsSet', tinyJs.slice(a, b) +
            '\nreturn { load: _tinyKeysLoad, action: _tinyKeyAction, set: _tinyKeySet, keys: function () { return tinyKeys; } };') as (g: (k: string) => string | null, s: (k: string, v: string) => boolean) => TinyMap)(
            (k) => (k in store ? store[k]! : null), (k, v) => { store[k] = v; return true; });
        if (t) t.load();
        const ok = !!t && t.action('M') === 'shop' && t.keys()['mass'] === '' && t.action('V') === 'skins' && t.set('xp', 'V') === 'skins' &&
            t.action('V') === 'xp' && t.action('N') === '' && t.keys()['skins'] === '' && JSON.parse(store['tinyKeys']!)['xp'] === 'V' && t.action('1') === 'copy1' && t.action('0') === 'copy10';
        assert.ok(ok, '#272 LM Tiny: one key per action (V moved from Skin panel to XP panel, a key saved twice stays with the first action), saved, digits copy names #1-#10');
    }
    /* #272: the Delta add-on's search key is its own setting and yields to a Delta hotkey; the neo gamepad's buttons run
     * Legend Mod's commands by id (lm-command) when its Hotkeys are on the page; the cine editor's keys are commands */
    {
        const dSrc = fs.readFileSync(path.join(root, 'LMexpress/addons/LmAddonForDelta.user.js'), 'utf8');
        assert.ok(!/keyCode === 8\b/.test(dSrc) && /name === key && !ldaDeltaUses\(name\)/.test(dSrc), '#272 Delta add-on: the search opens on its chosen key only, not on a Delta hotkey\'s key');
        assert.ok(/LM_BUTTON_CMDS/.test(padSrc) && /new CustomEvent\('lm-command'/.test(padSrc), '#272 neo gamepad: its buttons run Legend Mod commands by id beside its Hotkeys');
        const ihSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/input/input-handlers.js'), 'utf8');
        assert.ok(/addEventListener\('lm-command'/.test(ihSrc) && /setAttribute\('data-lm-hotkeys'/.test(ihSrc), '#272 input handlers: the command event and the page marker');
        assert.ok(/hasAttribute\('data-lm-hotkeys'\)/.test(elSrc) && /hasAttribute\('data-lm-hotkeys'\)/.test(fs.readFileSync(path.join(root, 'LMexpress/addons/LMTiny.user.js'), 'utf8')),
            '#272 IO Toolkit and LM Tiny (sandboxed or not) see the page marker and bind no key beside Legend Mod\'s Hotkeys');
        const cineSrc = fs.readFileSync(path.join(root, 'LMexpress/modules/replaystudio/replaystudio-cine.js'), 'utf8');
        assert.ok(!/ke\.key ===/.test(cineSrc) && /cineKeyAct = function/.test(cineSrc), '#272 cine editor: no fixed key of its own');
    }

    /* E3: Expanding Land userscript, DOM readiness, host-specific start and a second injection */
    const runEl = (o: { readyState: string; hostname: string; fpsPresent?: boolean }) => {
        const appended: string[] = [];
        const winEv: Record<string, Array<() => void>> = {};
        let observers = 0;
        const present: Record<string, unknown> = o.fpsPresent ? { 'io-fps': { style: {}, isConnected: true } } : {};
        const c: Record<string, unknown> = {
            document: {
                readyState: o.readyState, hidden: false,
                body: { appendChild(n: { id?: string }) { appended.push(n.id || '?'); if (n.id) present[n.id] = n; } },
                getElementById: (id: string) => present[id] || null,
                createElement: () => ({ style: { cssText: '', display: '' }, id: '' }),
                querySelector: () => null, querySelectorAll: () => [], addEventListener: () => { }
            },
            location: { hostname: o.hostname },
            MutationObserver: class { constructor() { observers++; } observe() { } disconnect() { } },
            WebSocket: class { send() { } }, Symbol,
            performance: { now: () => 1000 }, requestAnimationFrame: () => 1, cancelAnimationFrame: () => { },
            localStorage: { getItem: () => null, setItem: () => { } },
            addEventListener: (t: string, f: () => void) => { (winEv[t] ||= []).push(f); },
            removeEventListener: () => { },
            setTimeout: () => 1, clearTimeout: () => { }, setInterval: () => 1, clearInterval: () => { },
            console: { log() { }, warn() { }, error() { } }, window: null as unknown
        };
        c['window'] = c;
        vm.runInNewContext(elSrc, c);
        return { appended, winEv, observers: () => observers };
    };
    const elEarly = runEl({ readyState: 'loading', hostname: 'agar.io' });
    assert.deepEqual(elEarly.appended, [], 'E3: nothing is added before the DOM is ready');
    for (const f of elEarly.winEv['DOMContentLoaded'] || []) f();
    assert.deepEqual(elEarly.appended, ['io-fps'], 'E3: the toolkit starts on DOMContentLoaded');
    assert.ok(elEarly.observers() >= 1, 'E3: on agar.io the skin observer starts');
    const elOther = runEl({ readyState: 'complete', hostname: 'moomoo.io' });
    assert.equal(elOther.observers(), 0, 'E3: the agar.io-only parts do not start on another game');
    const elAgain = runEl({ readyState: 'complete', hostname: 'moomoo.io', fpsPresent: true });
    assert.deepEqual(elAgain.appended, [], 'E3: a second injection adds no second FPS overlay');

    console.log('ok #133 batch 3a: B1-B3, C3/C5/M5-M8, D1-D4/L9 & I5/I8 regressions');
}

async function verifyUserscriptBatch3b(): Promise<void> {
    /* G1-G4 & K1-K5: libLM packet bounds, view-sliced sendBuffer, sendPlayerData failure, cleared skinURL & flushData */
    const libLmSrc = fs.readFileSync(path.join(root, 'LMexpress/addons/compatibility/libLM.user.js'), 'utf8');
    const libWsList: Array<{ readyState: number; binaryType: string; sent: number[][]; onopen: (() => void) | null; onmessage: ((ev: { data: unknown }) => void) | null; onclose: (() => void) | null; close(): void; send(b: Uint8Array): void }> = [];
    class FakeLibWs {
        static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
        readyState = 1; binaryType = ''; sent: number[][] = [];
        onopen: (() => void) | null = null; onmessage: ((ev: { data: unknown }) => void) | null = null; onclose: (() => void) | null = null;
        constructor() { libWsList.push(this); }
        send(b: ArrayBufferView | ArrayBuffer): void {
            const view = ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : new Uint8Array(b);
            this.sent.push(Array.from(view));
        }
        close(): void { this.readyState = 3; }
    }
    const libCtx: Record<string, unknown> = {
        WebSocket: FakeLibWs,
        URL,
        location: { protocol: 'https:' },
        console: { log() { }, warn() { }, error() { } },
        ArrayBuffer, DataView, Uint8Array, Uint16Array, Math, Object, String, Number, Date,
        setTimeout: () => 1, clearTimeout: () => { },
        Image: class { onload: (() => void) | null = null; onerror: (() => void) | null = null; src = ''; crossOrigin = ''; width = 64; height = 64; },
        document: {
            querySelector: () => null,
            createElement: () => ({ width: 512, height: 512, getContext: () => null })
        },
        window: null as unknown
    };
    libCtx['window'] = libCtx;
    vm.runInNewContext(libLmSrc, libCtx);
    const cli = (libCtx['lib_ogar'] as {
        create(o: Record<string, unknown>): {
            sendBuffer(b: Uint8Array): boolean;
            sendPlayerData(code: number, last: string, val: string): boolean;
            readMessage(dv: DataView): void;
            updateTeamPlayer(dv: DataView): void;
            flushData(): void;
            lastSentNick?: string;
            parties: Record<string, unknown>;
            teamPlayers: Array<{ id?: number; skinURL?: string }>;
            players: Record<string, unknown>;
        };
    }).create({ serverToken: 'S1', nick: 'Alpha', skinURL: '' });
    assert.equal(libWsList.length, 1);
    const subBuf = new Uint8Array([99, 98, 10, 20, 30, 97]).subarray(2, 5);
    assert.equal(cli.sendBuffer(subBuf), true);
    assert.deepEqual(libWsList[0].sent.at(-1), [10, 20, 30], 'G2: sendBuffer slices exact typed-array view range');
    /* G4: an existing window.stat of another script is not replaced; K5: the skin picture cache is bounded */
    const statCtx: Record<string, unknown> = Object.assign({}, libCtx, { stat: { owner: 'other' } });
    statCtx['window'] = statCtx;
    vm.runInNewContext(libLmSrc, statCtx);
    assert.deepEqual(statCtx['stat'], { owner: 'other' }, 'G4: a foreign window.stat is left alone');
    const skinCli = cli as unknown as { customSkinsCache: Record<string, unknown>; customSkinsMap: Record<string, string>; loadSkin(c: Record<string, unknown>, u: string): void };
    skinCli.customSkinsMap = Object.assign(Object.create(null) as Record<string, string>, { keep: 'https://i.imgur.com/s0.png' });
    for (let i = 0; i < 320; i++) skinCli.loadSkin(skinCli.customSkinsCache, 'https://i.imgur.com/s' + i + '.png');
    const cachedUrls = Object.keys(skinCli.customSkinsCache).filter((k) => !k.endsWith('_cached'));
    assert.equal(cachedUrls.length, 300, 'K5: at most 300 skin pictures are kept');
    assert.ok(skinCli.customSkinsCache['https://i.imgur.com/s0.png'], 'K5: a skin a player uses is not evicted');
    assert.ok(!skinCli.customSkinsCache['https://i.imgur.com/s1.png'], 'K5: the oldest unused skin goes first');
    cli.lastSentNick = 'Before';
    libWsList[0].readyState = 3;
    assert.equal(cli.sendPlayerData(0xa, 'lastSentNick', 'After'), false);
    assert.equal(cli.lastSentNick, 'Before', 'G3: failed sendPlayerData preserves lastSentNick');
    cli.parties = { EXISTING: [] };
    assert.doesNotThrow(() => {
        cli.readMessage(new DataView(new Uint8Array([0x0, 1]).buffer));
        cli.readMessage(new DataView(new Uint8Array([0x14, 1, 2]).buffer));
        cli.readMessage(new DataView(new Uint8Array([0x1e, 1, 2]).buffer));
        cli.readMessage(new DataView(new Uint8Array([0x60, 2, 0x41, 0]).buffer));
        cli.readMessage(new DataView(new Uint8Array([0x64, 0, 1, 2]).buffer));
    }, 'G1: truncated binary packets do not throw');
    assert.ok(cli.parties['EXISTING'], 'G1: truncated 0x60 preserves existing parties map');
    /* 0x14 packet for player 7 with skinURL set, then a second 0x14 packet with empty rawSkin clears it */
    const mk0x14 = (pid: number, nick: string, skin: string): DataView => {
        const bytes = 1 + 4 + (nick.length + 1) * 2 + (skin.length + 1) * 2 + 2 + 2;
        const dv = new DataView(new ArrayBuffer(bytes));
        let o = 0;
        dv.setUint8(o++, 0x14);
        dv.setUint32(o, pid, true); o += 4;
        for (const s of [nick, skin, '', '']) {
            for (let i = 0; i < s.length; i++) { dv.setUint16(o, s.charCodeAt(i), true); o += 2; }
            dv.setUint16(o, 0, true); o += 2;
        }
        return dv;
    };
    cli.updateTeamPlayer(mk0x14(7, 'P7', 'https://i.imgur.com/AbcDef1.png'));
    assert.equal(cli.teamPlayers[0].skinURL, 'https://i.imgur.com/AbcDef1.png');
    cli.updateTeamPlayer(mk0x14(7, 'P7', ''));
    assert.equal(cli.teamPlayers[0].skinURL, '', 'K1: omitted skin in updateTeamPlayer clears stale skinURL');
    cli.flushData();
    assert.equal(cli.teamPlayers.length, 0, 'K5: flushData resets teamPlayers');

    /* G5-G8 & L1-L3: LMAgartool & LMtoAgartool lifecycle/safety contracts */
    const atLoader = fs.readFileSync(path.join(root, 'LMexpress/addons/compatibility/LMAgartool.user.js'), 'utf8');
    const atMain = fs.readFileSync(path.join(root, 'LMexpress/addons/compatibility/LMAgartool.js'), 'utf8');
    assert.match(atLoader, /at2o-bridge-script/, 'G5: LMAgartool.user guards duplicate injection');
    assert.match(atLoader, /tampTries\s*>=\s*300/, 'G5: LMAgartool.user bounds readiness polling');
    assert.match(atMain, /addEventListener\('open', markConnected\)/, 'G5: the capture button shows connected only once its socket is open');
    assert.match(atMain, /JSON\.parse\(my\.storage_getValue\("config",\s*'\{\}'\)\)[\s\S]*_clampUpdateInterval/, 'G6: LMAgartool safe-parses config and clamps intervals');
    assert.ok(!atMain.includes('at2o-menu-chat-close\').remove();') && (atMain.match(/at2o-menu-chat-close/g) || []).length >= 2, 'G6: deduplicated chat-close button check');
    assert.match(atMain, /my\.ogarReposition\s*=\s*function[\s\S]{0,120}?if\s*\(!cfg\.tgar_user\b[\s\S]{0,60}?return;/, 'L1: ogarReposition gated on tgar_user');
    assert.match(atMain, /accepted\s*=\s*stat\.ogar\.chatSend\([\s\S]{0,120}?if\s*\(!accepted\)\s*\{\s*return\s+false;\s*\}\s*if\s*\(flg\.clear\s*&&\s*handler\)\s*\{\s*handler\.setText\(""\);/, 'L2: chat input cleared only when chatSend succeeds');
    assert.match(atMain, /\$\('#at2o-top5'\)\.html\(''\)/, 'L3: disabled state clears #at2o-top5');
    {
        /* the bridge on a stub AgarTool page: its capture socket opens, then the relay drops it */
        const classes = new Set<string>();
        const capBtn = {
            removeClass(s: string) { s.split(' ').forEach(c => classes.delete(c)); return capBtn; },
            addClass(s: string) { s.split(' ').forEach(c => classes.add(c)); return capBtn; },
            hasClass: (c: string) => classes.has(c), text: () => capBtn, html: () => capBtn, click: () => capBtn, mousedown: () => capBtn
        };
        const chain: unknown = new Proxy(function (): void { }, { get: (_t, k) => (k === 'length' ? 0 : typeof k === 'symbol' || k === '0' ? undefined : k === 'val' ? () => '' : k === 'attr' ? () => undefined : () => chain), apply: () => chain });
        const jq = Object.assign((sel: unknown) => (sel === '#at2o-capture' ? capBtn : chain), { extend: (t: object, ...s: object[]) => Object.assign(t, ...s) });
        const listeners: Record<string, Array<() => void>> = {};
        const sock = { readyState: 0, addEventListener: (t: string, f: () => void) => { (listeners[t] = listeners[t] || []).push(f); } };
        let disconnected = 0;
        const fakeOgar = { socket: sock, disconnect: () => { disconnected++; }, isConnected: () => sock.readyState === 1, getPlayerList: () => [], sendPlayerPosition: () => true };
        const scripts: Array<{ onload?: () => void }> = [];
        const cleared: unknown[] = [];
        const atWin: Record<string, unknown> = {
            AgarTool: { settings: { checkboxes: {} } }, localStorage: {}, lib_ogar: { create: () => fakeOgar },
            addEventListener() { }
        };
        const atCtx = vm.createContext({
            window: atWin, $: jq, console: { log() { } },
            document: { getElementById: () => ({}), createElement: () => { const s = {}; scripts.push(s); return s; }, head: { appendChild() { } }, addEventListener() { } },
            setTimeout: () => 0, clearTimeout() { }, setInterval: () => 'timer', clearInterval: (id: unknown) => { cleared.push(id); }
        });
        vm.runInContext(atMain, atCtx);
        scripts[0]!.onload!();
        const at2o = atWin['at2o'] as { my: { capture_start(): void }; stat: { capture?: boolean; ogar?: unknown } };
        at2o.my.capture_start();
        assert(classes.has('connecting') && at2o.stat.capture, 'G5: a new capture shows connecting');
        sock.readyState = 1; (listeners['open'] || []).forEach(f => f());
        assert(classes.has('connected'), 'G5: the open socket shows connected');
        sock.readyState = 3; (listeners['close'] || []).forEach(f => f());
        assert.equal(at2o.stat.capture, false, 'a capture socket that closes after it opened ends the capture');
        assert(classes.has('disconnected') && !classes.has('connected'), 'the button shows disconnected again');
        assert(cleared.includes('timer') && disconnected === 1 && at2o.stat.ogar === null, 'its update timer stops and its client is let go');
    }

    const taLoader = fs.readFileSync(path.join(root, 'LMexpress/addons/compatibility/LMtoAgartool.user.js'), 'utf8');
    const taMain = fs.readFileSync(path.join(root, 'LMexpress/addons/compatibility/LMtoAgartool.js'), 'utf8');
    assert.match(taLoader, /lm2at-bridge-script/, 'G7: LMtoAgartool.user guards duplicate injection');
    assert.match(taLoader, /tampTries\s*>=\s*120/, 'G7: LMtoAgartool.user bounds readiness polling');
    assert.match(taMain, /_lmReconnTimer/, 'G8: LMtoAgartool coalesces reconnect timers');
    assert.match(taMain, /_lmGrabGen[\s\S]*_lmMinimapGen/, 'G8: LMtoAgartool scopes socket callbacks by generation');

    /* R8 & R9 (#133): verify canonical userscript version bumps and safe retired ExampleScripts sniffer metadata */
    const canonVersions: ReadonlyArray<readonly [string, string]> = [
        ['LMexpress/LMexpress.user.js', '2.0'],
        ['LMexpress/addons/Voicechat.user.js', '3.1'],
        ['LMexpress/addons/gamepad.user.js', '2.2'],
        ['LMexpress/addons/compatibility/libLM.user.js', '0.9'],
        ['LMexpress/addons/compatibility/LMAgartool.user.js', '0.13'],
        ['LMexpress/addons/compatibility/LMtoAgartool.user.js', '1.2'],
        ['LMexpress/addons/packet-sniffer/AgarPacketSniffer/AgarPacketSniffer.user.js', 'v2.2'],
        ['ExampleScripts/AgarPacketSniffer/AgarPacketSniffer.user.js', 'v2.2']
    ];
    for (const [rel, expectedVer] of canonVersions) {
        const meta = userscriptTags(fs.readFileSync(path.join(root, rel), 'utf8'), rel);
        assert.deepEqual(meta.get('version'), [expectedVer], 'R8/R9: ' + rel + ' bumped to ' + expectedVer);
        assert.doesNotMatch(fs.readFileSync(path.join(root, rel), 'utf8'), /AgarPacketSniffer[\s\S]*@(?:require|resource)\s+/, 'R9: no @require/@resource in retired sniffer ' + rel);
    }
    const exSnifferSrc = fs.readFileSync(path.join(root, 'ExampleScripts/AgarPacketSniffer/AgarPacketSniffer.user.js'), 'utf8');
    assert.doesNotMatch(exSnifferSrc, /@(?:require|resource)\s+/, 'R9: archived ExampleScripts/AgarPacketSniffer drops legacy @require/@resource dependencies');

    /* Installed loaders of before the 2026-11-29 move still find what they ask for: the userscript up to 1.9.1
     * (411f3235e: modes.mobile.extra, modes.captcha.page) and the extension 1.8.0-1.9.0 (c9095a5c2 content.js
     * captchaPage) name these addresses; they were 404 since 0d53d0c86 / bd316285e. Each is a kept copy of the
     * current file (a compatibility entry of public-urls.json): the add-on a classic script, the page the same bytes. */
    {
        const kept: ReadonlyArray<readonly [string, string]> = [
            ['ExampleScripts/gamepad.user.js', 'LMexpress/addons/gamepad.user.js'],
            ['ogario/captcha.html', 'LMexpress/engine/captcha.html']
        ];
        const compat = (JSON.parse(fs.readFileSync(path.join(root, 'developers/audit/public-urls.json'), 'utf8')) as { compatibility: { path: string }[] }).compatibility.map((c) => c.path);
        for (const [old, now] of kept) {
            assert.ok(fs.existsSync(path.join(root, old)), 'old install address ' + old + ' is served (a copy of ' + now + ')');
            assert.equal(fs.readFileSync(path.join(root, old), 'utf8'), fs.readFileSync(path.join(root, now), 'utf8'), old + ' has the content of ' + now);
            assert.ok(compat.includes(old), old + ' is a compatibility entry of public-urls.json');
            if (old.endsWith('.js')) new vm.Script(fs.readFileSync(path.join(root, old), 'utf8'), { filename: old });
        }
        console.log('ok old installs: the userscript up to 1.9.1 and the extension 1.8.0-1.9.0 find their /mobile add-on and captcha page');
    }

    /* R4 & R5 (#133): libLM enforces 300-skin cap even when all referenced & never marks failed canvas conversion ready */
    {
        for (let i = 0; i < 310; i++) {
            const u = 'https://i.imgur.com/ref' + i + '.png';
            skinCli.customSkinsMap['ref_' + i] = u;
            skinCli.loadSkin(skinCli.customSkinsCache, u);
        }
        const totalCached = Object.keys(skinCli.customSkinsCache).filter((k) => !k.endsWith('_cached')).length;
        assert.ok(totalCached <= 300, 'R4: libLM keeps cache bounded at <= 300 even when all entries are referenced (got ' + totalCached + ')');
        const failUrl = 'https://i.imgur.com/ctxFail.png';
        const prevCreateEl = (libCtx['document'] as { createElement(t: string): unknown }).createElement;
        (libCtx['document'] as { createElement(t: string): unknown }).createElement = (t: string) => t === 'canvas' ? { width: 512, height: 512, getContext: () => null } : prevCreateEl(t);
        skinCli.loadSkin(skinCli.customSkinsCache, failUrl);
        const imgObj = skinCli.customSkinsCache[failUrl] as { complete?: boolean; width?: number; height?: number; onload?: () => void };
        imgObj.complete = true; imgObj.width = 64; imgObj.height = 64;
        imgObj.onload?.();
        const metaFail = (skinCli as unknown as { _skinMeta: Record<string, { state: string }> })._skinMeta[failUrl];
        assert.equal(metaFail.state, 'failed', 'R5: null 2d context during cacheSkin transitions state to failed, not ready');
        /* S5 (#133): converted Image onerror marks failed instead of ready; eviction cancels in-flight timer/handlers */
        (libCtx['document'] as { createElement(t: string): unknown }).createElement = (t: string) => t === 'canvas' ? {
            width: 512, height: 512,
            getContext: () => ({ beginPath() {}, arc() {}, clip() {}, drawImage() {} }),
            toDataURL: () => 'data:image/png;base64,BAD'
        } : prevCreateEl(t);
        const s5ConvErrUrl = 'https://i.imgur.com/convErr.png';
        skinCli.loadSkin(skinCli.customSkinsCache, s5ConvErrUrl);
        const rawConv = skinCli.customSkinsCache[s5ConvErrUrl] as { complete?: boolean; width?: number; height?: number; onload?: () => void };
        rawConv.complete = true; rawConv.width = 64; rawConv.height = 64;
        const OrigImg = libCtx['Image'] as new () => { complete?: boolean; width?: number; onerror?: () => void; onload?: () => void; src?: string };
        let convImgOut: { onerror?: () => void } | null = null;
        libCtx['Image'] = function (this: { onerror?: () => void; complete?: boolean; width?: number }) {
            const inst = new OrigImg();
            convImgOut = inst;
            return inst;
        } as unknown as typeof OrigImg;
        rawConv.onload?.();
        (convImgOut as { onerror?: () => void } | null)?.onerror?.();
        const metaConvErr = (skinCli as unknown as { _skinMeta: Record<string, { state: string }> })._skinMeta[s5ConvErrUrl];
        assert.equal(metaConvErr.state, 'failed', 'S5: failed converted image decode sets state failed, never ready');
        assert.equal(skinCli.customSkinsCache[s5ConvErrUrl + '_cached'], undefined, 'S5: failed converted image removes _cached entry');
        libCtx['Image'] = OrigImg;
        (libCtx['document'] as { createElement(t: string): unknown }).createElement = prevCreateEl;
        /* S5 eviction cancels in-flight image handlers */
        const evictUrl = 'https://i.imgur.com/evictInflight.png';
        skinCli.loadSkin(skinCli.customSkinsCache, evictUrl);
        const evictImg = skinCli.customSkinsCache[evictUrl] as { onload: unknown; onerror: unknown; src: string };
        for (let k = 0; k < 305; k++) {
            const fill = 'https://i.imgur.com/fillCancel' + k + '.png';
            skinCli.loadSkin(skinCli.customSkinsCache, fill);
        }
        assert.equal(evictImg.onload, null, 'S5: evicted in-flight skin clears onload');
        assert.equal(evictImg.onerror, null, 'S5: evicted in-flight skin clears onerror');
        assert.equal(evictImg.src, '', 'S5: evicted in-flight skin clears src');
        /* T6 (#133): converted image decode timeout transitions 'converting' -> 'failed'; raw load timeout cancels handler without double increment */
        const t6HangUrl = 'https://i.imgur.com/t6ConvHang.png';
        (libCtx['document'] as { createElement(t: string): unknown }).createElement = (t: string) => t === 'canvas' ? {
            width: 512, height: 512,
            getContext: () => ({ beginPath() {}, arc() {}, clip() {}, drawImage() {} }),
            toDataURL: () => 'data:image/png;base64,HANG'
        } : prevCreateEl(t);
        skinCli.loadSkin(skinCli.customSkinsCache, t6HangUrl);
        const rawHang = skinCli.customSkinsCache[t6HangUrl] as { complete?: boolean; width?: number; height?: number; onload?: () => void };
        rawHang.complete = true; rawHang.width = 64; rawHang.height = 64;
        const convHangTimers: Array<() => void> = [];
        const prevLibSetTo = (libCtx as unknown as { setTimeout: unknown }).setTimeout;
        (libCtx as unknown as { setTimeout: (f: () => void) => number }).setTimeout = (f: () => void) => { convHangTimers.push(f); return convHangTimers.length; };
        rawHang.onload?.();
        while (convHangTimers.length) convHangTimers.shift()!();
        const metaConvTimeout = (skinCli as unknown as { _skinMeta: Record<string, { state: string }> })._skinMeta[t6HangUrl];
        assert.equal(metaConvTimeout.state, 'failed', 'T6: stalled converted image decode hits watchdog timeout -> failed');
        const t6RawUrl = 'https://i.imgur.com/t6RawTimeout.png';
        skinCli.loadSkin(skinCli.customSkinsCache, t6RawUrl);
        const rawTimeImg = skinCli.customSkinsCache[t6RawUrl] as { onload: unknown; onerror?: (() => void) | null };
        while (convHangTimers.length) convHangTimers.shift()!();
        const metaRawTime = (skinCli as unknown as { _skinMeta: Record<string, { state: string; attempts: number }> })._skinMeta[t6RawUrl];
        assert.equal(metaRawTime.state, 'failed', 'T6: raw load timeout marks failed');
        assert.equal(metaRawTime.attempts, 1, 'T6: raw load timeout counts 1 attempt');
        assert.equal(rawTimeImg.onerror, null, 'T6: raw load timeout detaches onerror to prevent duplicate attempt count');
        (libCtx as unknown as { setTimeout: unknown }).setTimeout = prevLibSetTo;
        (libCtx['document'] as { createElement(t: string): unknown }).createElement = prevCreateEl;
    }

    /* #246 (the real Voicechat.user.js 3.1, retired): on agar.io it adds no button, no menu command and no timer, opens
     * nothing and wraps no socket; it only names the Legend Voice userscript once in the console */
    {
        const vcCode = fs.readFileSync(path.join(root, 'LMexpress/addons/Voicechat.user.js'), 'utf8');
        assert.doesNotMatch(vcCode, /https?:\/\/talky\.io|WebSocket\.prototype|\.send\s*=|legendmod\.ml\/voice\//, '#246: no talky.io room, no socket hook, no deleted page');
        const logged: string[] = [];
        let touched = 0;
        const ctx: Record<string, unknown> = {
            document: { body: { appendChild() { touched++; } }, createElement: () => { touched++; return {}; }, getElementById: () => null },
            location: { href: 'https://agar.io/', host: 'agar.io' },
            open: () => { touched++; return null; },
            GM_registerMenuCommand: () => { touched++; },
            setInterval: () => { touched++; return 1; }, setTimeout: () => { touched++; return 1; },
            console: { warn() { }, log(m: string) { logged.push(m); } }
        };
        ctx['window'] = ctx;
        vm.runInNewContext(vcCode, ctx);
        assert.equal(touched, 0, '#246: the retired launcher adds and opens nothing');
        assert.deepEqual(logged, ['Agario Voice Chat Rooms is retired. Legend Voice (voice inside agar.io): https://www.legendmod.ml/LMexpress/addons/legend-voice.user.js'], '#246: one console note with the install address');
    }

    /* R05 (#132 WEB-R01): shared.js lmxAddInitCall waits through pageBoot.stage === 'stalled' and emits lmx-init-ok on recovery */
    {
        const shSrc = fs.readFileSync(path.join(root, 'developers/loader/shared.js'), 'utf8');
        const shSandbox = vm.createContext({ Math, Date, JSON, String, RegExp, Object, Array }) as { lmxAddInitCall(h: string, v: string): string };
        vm.runInContext(shSrc, shSandbox);
        const injectedHtml = shSandbox.lmxAddInitCall('<html><body></body></html>', '1.9.4');
        const inlineInitScript = /<script>([\s\S]*?)<\/script>/.exec(injectedHtml)![1];
        const initTimers: Array<() => void> = [];
        const events: string[] = [];
        const rootAttrs = new Map<string, string>();
        const initCtx: Record<string, unknown> = {
            document: {
                documentElement: { setAttribute: (k: string, v: string) => rootAttrs.set(k, v) },
                dispatchEvent: (e: { type: string }) => events.push(e.type)
            },
            LM: { boot: { initState: 'waiting' } },
            _lmBootStatus: { stage: 'stalled', failed: 0, executionFailed: 0 },
            init: () => undefined,
            Event: function (t: string) { return { type: t }; },
            setTimeout: (fn: () => void) => { initTimers.push(fn); return initTimers.length; },
            clearTimeout() {}, console: { error() {}, log() {} },
            window: null as unknown
        };
        initCtx['window'] = initCtx;
        vm.runInNewContext(inlineInitScript, initCtx);
        assert.equal(rootAttrs.get('data-lmx-init'), undefined, 'R05: stalled boot does not prematurely latch lmx-init-missing');
        (initCtx['_lmBootStatus'] as { stage: string }).stage = 'ready';
        ((initCtx['LM'] as { boot: { initState: string } }).boot).initState = 'ready';
        initTimers.shift()?.();
        assert.equal(rootAttrs.get('data-lmx-init'), 'ok', 'R05: recovered boot resolves lmx-init-ok cleanly');
        assert.ok(events.includes('lmx-init-ok'), 'R05: lmx-init-ok event dispatched');
    }

    assert.match(atMain, /if\s*\(\s*my\.chatSend\(\)\s*\)\s*return\s+my\.chatCancel/, 'R6: Alt+Enter calls chatCancel only when chatSend returns true');
    assert.match(atMain, /if\s*\(!cfg\.tgar_user\s*&&\s*stat\.ogar\)/, 'L1: tgar_user opt-out clears remote position');
    const usLoaderBody = fs.readFileSync(path.join(root, 'LMexpress/userscript-loader.js'), 'utf8');
    assert.match(usLoaderBody, /peekSyncRelease[\s\S]*store\.get\(CACHE_KEY/, 'R10: async userscript managers re-read release cache before overwriting');

    /* O1-O8, F5-F7, J1-J5, J9-J10: LmAddonForDelta behavioral verification */
    const deltaSrc = fs.readFileSync(path.join(root, 'LMexpress/addons/LmAddonForDelta.user.js'), 'utf8');
    const serverInputEl = {
        name: 'serverToken', value: '', style: { backgroundColor: '' }, dataset: {} as Record<string, string>,
        parentElement: { parentElement: { style: { setProperty() { } }, nextElementSibling: null as unknown } },
        closest: () => ({ querySelector: () => connectBtn }),
        dispatchEvent: () => true, getAttribute: () => null
    };
    const connectBtn = { textContent: 'Connect', innerText: 'Connect', className: 'btn', clicked: 0, click() { this.clicked++; }, style: {}, appendChild() { }, querySelectorAll: () => [] };
    const createdTimers: Array<{ fn: () => void; ms: number }> = [];
    /* setInterval callbacks by id: the boot polls stay idle; settleWithIntervals runs only the intervals a call
     * under test creates (waitForDeltaApi), so its promise settles instead of leaving the run pending */
    const intervalFns = new Map<number, () => void>();
    let intervalSeq = 0;
    async function settleWithIntervals<T>(start: () => Promise<T>, label: string): Promise<T> {
        const firstId = intervalSeq + 1;
        let settled = false;
        const p = start().finally(() => { settled = true; });
        for (let round = 0; round < 50 && !settled; round++) {
            for (const [id, fn] of Array.from(intervalFns)) if (id >= firstId) fn();
            await new Promise<void>((r) => setImmediate(r));
        }
        assert.ok(settled, label + ': promise settled within 50 interval rounds');
        return p;
    }
    const discordPosts: Array<{ url: string; body: string }> = [];
    const toastrCalls: Array<{ kind: string; msg: string }> = [];
    const sessionStore = new Map<string, string>([
        ['LM_OVERLORD_VAULT_FINAL', JSON.stringify({ url: 'https://agar.io/?sip=old.agar.io', ts: 1000 })]
    ]);
    const localStore = new Map<string, string>([
        ['LM_Server_History', '{corrupt-json'],
        ['discwebhook1', 'http://discord.com/api/webhooks/1/insecure'],
        ['discwebhook2', 'https://discord.com/api/webhooks/123456/validToken'],
        ['lmAutoDiscord', 'true']
    ]);
    let importLog: string[] = [];
    let throwOnThemeImport = true;
    let nextSnezResp: { status: number; responseText: string } = { status: 500, responseText: '' };
    const deltaDoc: Record<string, unknown> = {
        head: { appendChild() { } },
        body: { appendChild() { }, insertAdjacentHTML() { } },
        getElementById: () => null,
        getElementsByName: (n: string) => n === 'serverToken' ? [serverInputEl] : [],
        getElementsByTagName: () => [serverInputEl],
        querySelector: (s: string) => s === 'input[name="serverToken"]' ? serverInputEl : null,
        querySelectorAll: (s: string) => s === 'button' ? [connectBtn] : s === 'input[name="serverToken"]' ? [serverInputEl] : [],
        createElement: () => ({ style: {}, className: '', dataset: {}, addEventListener() { }, appendChild() { }, innerHTML: '' }),
        addEventListener: () => { },
        activeElement: null
    };
    function DeltaFakeInput() { }
    Object.defineProperty(DeltaFakeInput.prototype, 'value', { configurable: true, set(v: string) { (this as { value: string }).value = v; } });
    function DeltaFakeSelect() { }
    Object.defineProperty(DeltaFakeSelect.prototype, 'value', { configurable: true, set(v: string) { (this as { value: string }).value = v; } });
    const deltaCtx: Record<string, unknown> = {
        location: { href: 'https://agar.io/', origin: 'https://agar.io', pathname: '/', protocol: 'https:', search: '' },
        history: { replaceState() { } },
        document: deltaDoc,
        navigator: { languages: ['en-US'], language: 'en-US' },
        sessionStorage: {
            getItem: (k: string) => sessionStore.get(k) ?? null,
            setItem: (k: string, v: string) => { sessionStore.set(k, v); },
            removeItem: (k: string) => { sessionStore.delete(k); }
        },
        localStorage: {
            getItem: (k: string) => localStore.get(k) ?? null,
            setItem: (k: string, v: string) => { localStore.set(k, v); },
            removeItem: (k: string) => { localStore.delete(k); }
        },
        HTMLInputElement: DeltaFakeInput,
        HTMLSelectElement: DeltaFakeSelect,
        HTMLElement: class { },
        Event: function (t: string) { return { type: t }; },
        URL, URLSearchParams, ArrayBuffer, DataView, Uint8Array, WeakMap, WeakSet, Map, Set, Math, Object, Array, JSON, Date, Promise, Error, RegExp, Number, String,
        MutationObserver: class { observe() { } disconnect() { } },
        WebSocket: class {
            static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
            readyState = 1;
            _ls: Record<string, Array<(ev: unknown) => void>> = {};
            addEventListener(t: string, f: (ev: unknown) => void) { (this._ls[t] ||= []).push(f); }
            send() { }
            close() { }
        },
        fetch: (u: string, init?: { body?: string }) => {
            if (u.includes('discord')) {
                discordPosts.push({ url: u, body: String(init?.body || '') });
                return Promise.resolve({ ok: true, status: 204 });
            }
            return new Promise(() => { /* never resolves to verify O8 non-blocking boot */ });
        },
        GM_xmlhttpRequest: (opts: { onload?: (r: { status: number; responseText: string }) => void }) => {
            if (opts.onload) opts.onload(nextSnezResp);
        },
        toastr: {
            info: (m: string) => { toastrCalls.push({ kind: 'info', msg: m }); },
            warning: (m: string) => { toastrCalls.push({ kind: 'warning', msg: m }); },
            error: (m: string) => { toastrCalls.push({ kind: 'error', msg: m }); },
            success: (m: string) => { toastrCalls.push({ kind: 'success', msg: m }); }
        },
        app: { accountManager: { tokens: { all: { testuid: {} } } } },
        keyMaster: { export: () => ({ prev: 1 }), import: (d: unknown) => { importLog.push('key:' + JSON.stringify(d)); } },
        profiles: { export: () => ([{ p: 1 }]), import: (d: unknown) => { importLog.push('prof:' + JSON.stringify(d)); } },
        settings: { export: () => ({ s: 1 }), import: (d: unknown) => { importLog.push('set:' + JSON.stringify(d)); } },
        theme: {
            export: () => ({ t: 1 }),
            import: (d: unknown) => {
                importLog.push('theme:' + JSON.stringify(d));
                if (throwOnThemeImport && (d as { bad?: boolean }).bad) throw new Error('boom');
            }
        },
        setTimeout: (fn: () => void, ms: number) => { createdTimers.push({ fn, ms }); return createdTimers.length; },
        clearTimeout: () => { },
        setInterval: (fn: () => void) => { const id = ++intervalSeq; intervalFns.set(id, fn); return id; },
        clearInterval: (id: number) => { intervalFns.delete(id); },
        addEventListener: () => { },
        console: { log() { }, warn() { }, error() { } },
        window: null as unknown
    };
    deltaCtx['window'] = deltaCtx;
    vm.runInNewContext(deltaSrc, deltaCtx);

    assert.equal(deltaCtx['url'], 'https://agar.io/', 'O1: expired URL_VAULT is ignored on non-sip load');
    assert.equal(sessionStore.has('LM_OVERLORD_VAULT_FINAL'), false, 'O1: stale vault removed on non-sip navigation');
    assert.equal(Object.getOwnPropertyDescriptor(deltaCtx, 'url')?.configurable, true, 'O1: window.url descriptor stays configurable');
    assert.deepEqual(JSON.parse(JSON.stringify((deltaCtx['LM_Session'] as { history: unknown[] }).history)), [], 'J9: malformed history JSON degrades cleanly');

    /* R3 & R12 (#133): Delta ignores fresh vault on clean visit and restricts private-server match to exact hosts */
    assert.match(deltaSrc, /host\.endsWith\('\.legendmod\.ml'\)/, 'R12: Delta uses parsed hostname comparison');
    {
        const freshCleanStore = new Map<string, string>([
            ['LM_OVERLORD_VAULT_FINAL', JSON.stringify({ url: 'https://agar.io/?sip=stale.agar.io', ts: 9999000, navUrl: 'https://agar.io/?sip=stale.agar.io' })]
        ]);
        const cleanDeltaCtx: Record<string, unknown> = Object.assign({}, deltaCtx, {
            location: { href: 'https://agar.io/', origin: 'https://agar.io', protocol: 'https:', pathname: '/', search: '', hash: '' },
            performance: { timeOrigin: 1, now: () => 10, getEntriesByType: () => [{ name: 'https://agar.io/' }] },
            sessionStorage: { getItem: (k: string) => freshCleanStore.get(k) ?? null, setItem: (k: string, v: string) => { freshCleanStore.set(k, String(v)); }, removeItem: (k: string) => { freshCleanStore.delete(k); } },
            Date: Object.assign(function () { return new Date(10000000); }, { now: () => 10000000 }),
            window: null as unknown
        });
        cleanDeltaCtx['window'] = cleanDeltaCtx;
        vm.runInNewContext(deltaSrc, cleanDeltaCtx);
        assert.equal(cleanDeltaCtx['url'], 'https://agar.io/', 'R3: clean navigation ignores fresh prior ?sip= vault');
    }

    const connectFn = deltaCtx['connectPrivateServer'] as (u: string) => void;
    connectFn('javascript:alert(1)');
    assert.equal(serverInputEl.value, '', 'O3: non-ws URL rejected');
    connectFn('ws://example.com:8080');
    connectFn('ws://localhost:8080');
    while (createdTimers.length) createdTimers.shift()!.fn();
    assert.equal(serverInputEl.value, 'ws://localhost:8080/', 'O3: rapid private connect keeps loopback localhost without wss upgrade');

    const discordFn = deltaCtx['sendServerToDiscord'] as (t?: string | null, r?: string | null, m?: string | null) => void;
    discordFn('TOK1', 'EU-London', ':ffa');
    assert.equal(discordPosts.length, 1, 'O6: rejects insecure http webhook and posts only valid HTTPS webhook');
    assert.equal(discordPosts[0].url, 'https://discord.com/api/webhooks/123456/validToken');
    await new Promise<void>((r) => setImmediate(r));
    assert.ok(toastrCalls.some((c) => c.kind === 'success' && c.msg.includes('sent to Discord')), 'O6: success told only after the 2xx answer');

    /* O7: setUnit wrapper keeps the original return value, is installed once and its wait is bounded */
    const setUnitPoll = Array.from(intervalFns).find(([, fn]) => String(fn).includes('_lmSetUnitWrap'));
    assert.ok(setUnitPoll, 'O7: the ApiDelta poll exists');
    let connects = 0;
    const apiProto = { setUnit(this: Record<string, unknown>, _u: unknown) { return 42; } };
    deltaCtx['ApiDelta'] = { prototype: apiProto };
    setUnitPoll![1]();
    setUnitPoll![1]();
    const apiTab = Object.assign(Object.create(apiProto), { RootSocket: { established: true }, playerID: 0, connect() { connects++; } });
    assert.equal(apiTab.setUnit(1), 42, 'O7: the original return value is kept');
    assert.equal(connects, 1, 'O7: one relay re-register for a tab without playerID');
    assert.equal((apiProto.setUnit as unknown as { _lmSetUnitWrap?: boolean })._lmSetUnitWrap, true, 'O7: wrapper marked once');

    /* J6: the private session's HUD patch is undone when its socket closes */
    const nativeLb = () => 'native-lb';
    const hudProto = { setLeaderboardData: nativeLb, setGhostCellsdData: nativeLb, emit: () => 'native-emit' };
    const hud = Object.assign(Object.create(hudProto), { _compileLeaderboard() { } });
    deltaCtx['leaderboard'] = hud;
    const PrivWs = deltaCtx['WebSocket'] as new (u: string) => { _ls: Record<string, Array<(ev: unknown) => void>> };
    const privWs = new PrivWs('wss://ffa.legendmod.ml:8080');
    for (const f of privWs._ls['message'] || []) f({ data: new Uint8Array([0x31, 0, 0, 0, 0]).buffer });
    assert.notEqual(hud.setLeaderboardData, nativeLb, 'J6: patched while the private server is open');
    for (const f of privWs._ls['close'] || []) f({});
    assert.equal(hud.setLeaderboardData, nativeLb, 'J6: native setter back after the private socket closed');
    assert.equal(Object.prototype.hasOwnProperty.call(hud, 'emit'), false, 'J6: the emit wrapper is removed');

    const snezDown = deltaCtx['SNEZDeltaDownload'] as () => Promise<boolean>;
    assert.equal(await settleWithIntervals(snezDown, 'F6'), false, 'F6: HTTP 500 download returns false');
    nextSnezResp = {
        status: 200,
        responseText: escape(JSON.stringify({ version: 2, deltaHotkeys: {}, settings: {}, ogarioThemeSettings: {} }))
    };
    assert.equal(await settleWithIntervals(snezDown, 'F5'), false, 'F5: unsupported bundle version returns false');
    importLog = [];
    nextSnezResp = {
        status: 200,
        responseText: escape(JSON.stringify({ version: 1, deltaHotkeys: { k: 2 }, ogarioPlayerProfiles: [{ p: 2 }], settings: { s: 2 }, ogarioThemeSettings: { bad: true } }))
    };
    assert.equal(await settleWithIntervals(snezDown, 'F5 rollback'), false, 'F5: theme.import throw aborts download and returns false');
    assert.ok(importLog.includes('key:{"prev":1}') && importLog.includes('set:{"s":1}'), 'F5: keyMaster and settings rolled back on failed import');

    /* O5: Imgur URL parsing */
    assert.match(deltaSrc, /host === "imgur\.com" \|\| host === "www\.imgur\.com"/, 'O5: exact imgur host check');
    assert.match(deltaSrc, /!handled|if \(handled && win\.REMOVE_CHAT_MESSAGE_AFTER_PARSE/, 'O4: message removed only when command succeeds');

    console.log('ok #133 batch 3b: G1-G8/K1-K5/L1-L3/F5-F7/J9/O1-O6 regressions');
}

/* #233 (owner 2026-12-14: "the esc-close itself i would like it as hotkey"): one "Close window" command of the
 * Hotkeys window (hk-closeWindow, default ESC) is the key every window asks for (LMWinStack.closeKey). The real
 * winstack.js, hotkeysCommand.js, the key code of hotkeys-setup.js and the real close-key handlers of User
 * Scripts, Mod Info, Nick characters and the modal-chrome overlays on a fake page: the default closes only the
 * window in front per press; with no window open the press reaches the menu's Esc; a text field keeps it;
 * rebound to X, Escape closes nothing and X does; unbound nothing; a mouse button bound to it closes one; a map
 * saved before the command gets Escape */
/* #266 FX-UI-19: the close route and the window controller of modal-chrome.js (one key listener on window, the windows
 * registered on it), for a test page: LM.ui.windowControl, LM.ui.closePress, LM.ui.focusBack */
function closeRouteSrc(): string {
    const s = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/modules/theme/modal-chrome.js'), 'utf8').replace(/\r\n/g, '\n'), 'modal-chrome.js');
    return 'var LM = window.LM = window.LM || {}; LM.ui = LM.ui || {};\n' + ['focusBack', 'overlayEsc', 'LmCloseRoute', 'closeRoute', 'LmWindowControl'].map((n) => s.symbol(n)).join('\n') +
        '\nLM.ui.windowControl = function (o) { return new LmWindowControl(o); };\nLM.ui.closePress = function () { return closeRoute.press(); };\nLM.ui.focusBack = focusBack;';
}
function verifyCloseWindowKey(): void {
    type KEv = {
        type: string; key: string; keyCode: number; which: number; code: string; target: unknown; ctrlKey: boolean; altKey: boolean; metaKey: boolean;
        shiftKey: boolean; repeat: boolean; isComposing: boolean; defaultPrevented: boolean; _stop?: boolean; _imm?: boolean; _lmCloseCmd?: boolean;
        preventDefault(): void; stopPropagation(): void; stopImmediatePropagation(): void;
    };
    type KStyle = { display: string; props: Record<string, [string, string]>; getPropertyValue(k: string): string; getPropertyPriority(k: string): string; setProperty(k: string, v: string, p?: string): void; removeProperty(k: string): void };
    type KEl = {
        id: string; tagName: string; nodeType: number; parentElement: unknown; isConnected: boolean; z: number; cls: string[]; isContentEditable: boolean;
        _lmEsc?: boolean; style: KStyle; classList: { contains(c: string): boolean }; querySelector(s: string): KEl | null;
        getClientRects(): unknown[]; contains(n: unknown): boolean; dispatchEvent(e: KEv): boolean;
    };
    type Fn = (ev: KEv) => void;
    const winCap: Fn[] = [], winBub: Fn[] = [], docCap: Fn[] = [], docBub: Fn[] = [];
    const log: string[] = [], stored: Record<string, string> = {}, all: KEl[] = [];
    const body = { children: [] as KEl[], tagName: 'BODY', dispatchEvent: (e: KEv) => { dispatch(e, body); return true; } };
    const ctx: Record<string, unknown> = {};
    const dispatch = (ev: KEv, target: unknown) => {
        ev.target = target;
        const was = ctx['event'];
        ctx['event'] = ev;
        try {
            for (const list of [winCap, docCap, docBub, winBub]) {
                for (const fn of list.slice()) { if (ev._imm) break; fn(ev); }
                if (ev._stop) break;
            }
        } finally { ctx['event'] = was; }
    };
    const mkEv = (key: string, keyCode: number, type = 'keydown'): KEv => {
        const ev: KEv = {
            type, key, keyCode, which: keyCode, code: '', target: null, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, repeat: false, isComposing: false,
            defaultPrevented: false, preventDefault() { ev.defaultPrevented = true; }, stopPropagation() { ev._stop = true; }, stopImmediatePropagation() { ev._stop = ev._imm = true; }
        };
        return ev;
    };
    const shown = (e: KEl): boolean => e.isConnected && e.style.display !== 'none' && (e.parentElement === body || shown(e.parentElement as KEl));
    const mk = (id: string, z: number, cls: string[] = [], parent: KEl | null = null, tag = 'DIV'): KEl => {
        const props: Record<string, [string, string]> = {};
        const e: KEl = {
            id, tagName: tag, nodeType: 1, parentElement: parent || body, isConnected: true, z, cls, isContentEditable: false,
            style: {
                display: 'none', props,
                getPropertyValue: (k) => (props[k] ? props[k][0] : ''), getPropertyPriority: (k) => (props[k] ? props[k][1] : ''),
                setProperty: (k, v, p) => { props[k] = [v, p || '']; }, removeProperty: (k) => { delete props[k]; }
            },
            classList: { contains: (c: string) => e.cls.indexOf(c) >= 0 },
            querySelector: (s: string) => (s === '.lm-modal-container' && e.cls.indexOf('lm-modal-overlay') >= 0 ? e : null),
            getClientRects: () => (shown(e) ? [1] : []),
            contains: (n: unknown) => { for (let x = n as KEl | null; x && (x as unknown) !== body; x = x.parentElement as KEl | null) if (x === e) return true; return false; },
            dispatchEvent: (ev: KEv) => { dispatch(ev, e); return true; }
        };
        if (!parent) body.children.push(e);
        all.push(e);
        return e;
    };
    let moCb: ((list: unknown[]) => void) | null = null;
    const zOf = (e: KEl) => (e.style.props['z-index'] ? parseInt(e.style.props['z-index'][0], 10) : e.z);
    Object.assign(ctx, {
        console,
        document: {
            body, documentElement: {}, activeElement: null,
            addEventListener(t: string, fn: Fn, cap?: boolean) { if (t === 'keydown') (cap ? docCap : docBub).push(fn); },
            getElementById: (id: string) => all.find((e) => e.id === id && e.isConnected) || null
        },
        getComputedStyle: (e: KEl) => ({ zIndex: String(zOf(e)), position: 'fixed', display: e.style.display, visibility: 'visible', pointerEvents: 'auto' }),
        MutationObserver: function (this: { observe(): void }, cb: (list: unknown[]) => void) { moCb = cb; this.observe = () => { }; },
        addEventListener(t: string, fn: Fn, cap?: boolean) { if (t === 'keydown') (cap ? winCap : winBub).push(fn); },
        KeyboardEvent: function (type: string) { return mkEv('', 0, type); },
        chatCommand: {}, textLanguage: {}, application: null, lmT: (k: string) => k, defaultmapsettings: {}, _lmG1e: (s: unknown) => String(s),
        localStorage: { setItem(k: string, v: string) { stored[k] = v; } },
        closecustomskinsIframe() { nc.style.display = 'none'; log.push('nick characters'); },
        closeuserscripts() { us.style.display = 'none'; log.push('user scripts'); },
        closeModalOverlay(o: KEl) {
            o.isConnected = false;
            body.children.splice(body.children.indexOf(o), 1);
            if (moCb) moCb([{ type: 'childList', addedNodes: [], removedNodes: [o] }]);
            log.push('overlay');
        },
        $: (sel: string) => ({ toArray: () => (sel === '.lm-modal-overlay' ? body.children.filter((e) => e.cls.indexOf('lm-modal-overlay') >= 0) : []) })
    });
    ctx['window'] = ctx;
    vm.createContext(ctx);
    const rd = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    /* the page: the menu (#overlays) with User Scripts and its slot editor, Mod Info and Nick characters (Bootstrap
     * modals the stack does not track, flagged _lmEsc as their open paths do) */
    const overlays = mk('overlays', 100);
    overlays.style.display = 'block';
    const us = mk('userscripts', 0, [], overlays), usText = mk('Userscripta', 0, [], us, 'TEXTAREA');
    usText.style.display = 'block';
    const mi = mk('legendhelper', 1040), nc = mk('legendchars', 1040);
    mi._lmEsc = nc._lmEsc = true;
    assert.match(rd('LMexpress/utils/legendhelper.js'), /miRoot\._lmEsc = true/, 'Mod Info is flagged _lmEsc when it opens');
    assert.match(rd('nicks/nicknamechars.js'), /nc\._lmEsc = true/, 'Nick characters is flagged _lmEsc');
    /* the real command list, the Hotkeys window's key code, the window stack and the windows' close-key handlers */
    vm.runInContext(rd('LMexpress/engine/hotkeysCommand.js'), ctx, { filename: 'hotkeysCommand.js' });
    const hsSrc = sourceAst.symbols(rd('LMexpress/engine/core/input/hotkeys-setup.js'), 'hotkeys-setup.js');
    vm.runInContext('var hotkeysSetup = window.hotkeysSetup = ({\n' + ['getPressedKey', 'loadDefaultHotkeys', 'addMissingDefaultHotkeys', 'setHotkey', 'setDefaultHotkey', 'keysOf', 'isMouseKey', 'mouseKey', 'mouseKeys', 'normalizeFreeSpectate']
        .map((m) => hsSrc.members(m)).join(',\n') + ',\n defaultMessageKey: "ENTER", defaultFreeSpectateKey: "F8", _lmHotkeysLoadPending: false, _lmHotkeysReadBlocked: false, lastPressedKey: "", lastKeyId: "",' +
        ' showKeys() { }, keysText() { return ""; }, pad() { return null; }, queueSave() { }, syncMessageKey() { }, setFreeSpectateKey() { } });\nhotkeysSetup.loadDefaultHotkeys();', ctx);
    const hs = ctx['hotkeysSetup'] as { getPressedKey(e: KEv): string; setHotkey(k: string, id: string): void; addMissingDefaultHotkeys(known: unknown): void; _lmHotkeysLoadPending: boolean };
    const hk = () => ctx['hotkeys'] as Record<string, string>;
    const cmds = ctx['hotkeysCommand'] as Record<string, { label: string; desc?: string; defaultKey: string; keyPress?: () => void; keyDown(): void }>;
    const cmd = cmds['hk-closeWindow'];
    assert.ok(cmd && cmd.defaultKey === 'ESC' && cmd.label === 'settings.hk-closeWindow' && cmd.desc === 'settings.hk-closeWindowDesc' && hk()['ESC'] === 'hk-closeWindow',
        'hk-closeWindow: a command of the Hotkeys window, label and description, default ESC');
    /* #272: one default per key: every command's default is its own (a shared default left one of them unbound), and the
     * cine editor's keys are commands with free defaults */
    const defSeen: Record<string, string> = {}, defDup: string[] = [];
    Object.keys(cmds).forEach((c) => { const k = cmds[c]!.defaultKey; if (!k) return; if (defSeen[k]) defDup.push(k + ':' + defSeen[k] + '/' + c); else defSeen[k] = c; });
    assert.ok(!defDup.length && ['hk-cineAddKey', 'hk-cineNudgeBack', 'hk-cineNudgeFwd', 'hk-cineDeleteKey', 'hk-cinePreview'].every((c) => !!cmds[c] && hk()[cmds[c]!.defaultKey] === c),
        'every default key belongs to one command; the cine editor commands have their defaults (' + defDup.join() + ')');
    vm.runInContext(rd('LMexpress/modules/winstack.js'), ctx, { filename: 'winstack.js' });
    const ws = ctx['LMWinStack'] as { closeKey(e: unknown): boolean };
    /* #266 FX-UI-19: the close route of modal-chrome.js is the one key listener; every window is on it through the
     * shared window controller (LM.ui.windowControl, #253 RC-11): User Scripts for the page's life (made at load,
     * its module variable usCtl), Mod Info while it is open (its miCtl), Nick characters (its _lmNcCtl) */
    vm.runInContext(closeRouteSrc(), ctx);
    const usSyms = sourceAst.symbols(rd('LMexpress/modules/userscripts/userscripts.js'), 'userscripts.js');
    vm.runInContext(usSyms.symbol('/usCtl') + '\n' + usSyms.symbol('_lmUsCloseKey') + '\n_lmUsCloseKey();', ctx);
    vm.runInContext('var miUi = LM.ui;\n' + sourceAst.symbols(rd('LMexpress/utils/legendhelper.js'), 'legendhelper.js').symbol('miCtl'), ctx);
    const miCtl = ctx['miCtl'] as { listen(): void; closed(): void };
    ctx['closeLegendHelper'] = () => { mi.style.display = 'none'; miCtl.closed(); log.push('mod info'); };
    const openMi = () => { mi.style.display = 'block'; miCtl.listen(); };
    vm.runInContext(sourceAst.symbols(rd('nicks/nicknamechars.js'), 'nicknamechars.js').symbol('_lmNcCtl'), ctx);
    assert.equal(winCap.length, 1, 'one key listener: the close route');
    /* the game's key handler (input-handlers.js document.onkeydown): a key runs the command it is bound to, a command's
     * keyPress first (Close window's: the route had the press, the key opens the menu); Escape on Close window also from
     * a text area (owner 2026-12-15: no reserved keys, Esc is that command's default only) */
    ctx['application'] = { sendCommand() { }, showMenu() { log.push('menu'); } };
    docBub.push((ev) => {
        const t = ev.target as KEl, name = hs.getPressedKey(ev), c = hk()[name];
        const escOut = name === 'ESC' && c === 'hk-closeWindow' && t.tagName !== 'INPUT';
        if (!escOut && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
        /* an auto-repeat belongs to the press that started it; a focused button keeps Tab / Enter / Space (_isUiKey) */
        if (ev.repeat || ((name === 'TAB' || name === 'ENTER' || name === 'SPACE') && t.tagName === 'BUTTON')) return;
        const cm = c ? cmds[c] : undefined;
        if (cm) (cm.keyPress || cm.keyDown).call(cm);
    });
    let ovN = 0;
    const openOverlay = () => {
        const o = mk('lm-ov-' + (++ovN), 999990, ['lm-modal-overlay']);
        o.style.display = 'block';
        if (moCb) moCb([{ type: 'childList', addedNodes: [o], removedNodes: [] }]);
        return o;
    };
    const press = (key: string, keyCode: number, target: unknown = body) => { log.length = 0; dispatch(mkEv(key, keyCode), target); return log.filter((x) => x !== 'menu').join() + (log.indexOf('menu') >= 0 ? '|menu' : ''); };
    const esc = (target?: unknown) => press('Escape', 27, target), keyX = (target?: unknown) => press('x', 88, target);

    /* the default: one window per press, the one in front, then the menu's Esc */
    openOverlay(); openMi(); us.style.display = 'block';
    const def =[esc(), esc(), esc(), esc()];
    assert.deepEqual(def, ['overlay|menu', 'mod info', 'user scripts', '|menu'], 'Esc closes the modal-chrome window, then Mod Info, then User Scripts, one per press; then it opens the menu as before');
    nc.style.display = 'block'; us.style.display = 'block';
    /* a held Esc: its auto-repeat closes no further window */
    log.length = 0;
    const held = mkEv('Escape', 27);
    held.repeat = true;
    dispatch(held, body);
    const repeatClosed = log.filter((x) => x !== 'menu').length;
    assert.deepEqual([repeatClosed, esc(), esc()], [0, 'nick characters', 'user scripts'], 'an auto-repeat closes nothing; Nick characters in front of User Scripts closes first');
    us.style.display = 'block';
    assert.equal(esc(usText), '|menu', 'Esc typed in a User Scripts slot editor closes nothing (its old meaning)');
    us.style.display = 'none';
    hs._lmHotkeysLoadPending = true;
    const pendingEsc = ws.closeKey(mkEv('Escape', 27)) && !ws.closeKey(mkEv('x', 88));
    hs._lmHotkeysLoadPending = false;
    assert.ok(pendingEsc, 'before the hotkeys are loaded the close key is Escape');

    /* rebound to X: Escape closes nothing, X closes the window in front, one per press, not while typing */
    hs.setHotkey('X', 'hk-closeWindow');
    assert.ok(hk()['X'] === 'hk-closeWindow' && !('ESC' in hk()), 'X replaces Escape on the row');
    openOverlay(); openMi(); us.style.display = 'block';
    const reb =[esc(), keyX(usText), keyX(), keyX(), keyX(), keyX()];
    assert.deepEqual(reb, ['', '', 'overlay|menu', 'mod info', 'user scripts', '|menu'], 'rebound to X: Esc (unbound) does nothing, X in a text field nothing, X one window per press, then the menu');
    /* owner 2026-12-15: Esc is no reserved key: another command takes it (Close window keeps X) and Esc then runs only
     * that command (no window closed, no menu) */
    let fed = 0;
    ctx['application'] = { sendCommand() { }, showMenu() { log.push('menu'); }, feed() { fed++; } };
    hs.setHotkey('ESC', 'hk-feed');
    const taken = hk()['ESC'] === 'hk-feed' && hk()['X'] === 'hk-closeWindow';
    us.style.display = 'block';
    const escFeed = esc();
    const onlyFeed = taken && escFeed === '' && fed === 1 && us.style.display === 'block';
    us.style.display = 'none';
    hs.setHotkey('ESC', 'hk-closeWindow');
    assert.ok(onlyFeed && hk()['ESC'] === 'hk-closeWindow' && !('X' in hk()) && !Object.keys(hk()).some((k) => hk()[k] === 'hk-feed' && k === 'ESC'),
        'Escape bound to Feed runs only Feed (no window closed, no menu); bound back to Close window it replaces X');

    /* unbound: no key closes a window or opens the menu */
    hs.setHotkey('DEL', 'hk-closeWindow');
    us.style.display = 'block';
    assert.ok(!Object.keys(hk()).some((k) => hk()[k] === 'hk-closeWindow') && esc() === '' && us.style.display === 'block', 'unbound: Esc closes nothing');

    /* a mouse button bound to it is one press of the close route (#266 FX-INPUT-06: no key event is made, nothing
     * reaches the game's key handler); a key of it is the route's, the key handler does not run the command */
    hs.setHotkey('ESC', 'hk-closeWindow');
    hs.setHotkey('MOUSE 4', 'hk-closeWindow');
    openMi();
    log.length = 0;
    cmd.keyDown();
    const mouse1 = log.join();
    log.length = 0;
    cmd.keyDown();
    const mouse2 = log.join();
    log.length = 0;
    cmd.keyDown();
    const mouse3 = log.join();
    assert.deepEqual([mouse1, mouse2, mouse3, typeof cmd.keyPress], ['mod info', 'user scripts', 'menu', 'function'],
        'a mouse button on Close window closes Mod Info, then User Scripts (no key event), then with no window open it opens the menu; its key runs keyPress (the route had the press)');

    /* #233 DLM-R04: a bound modifier combination (ALT+X, not a reserved key) is the close key of every window, also
     * of those whose old Escape test refused Ctrl / Alt / Meta (User Scripts, Mod Info, Nick characters): one window
     * per press, the one in front; another combination (CTRL+X), the plain key, a text field and an auto-repeat
     * close nothing. The Escape default keeps those windows' modifier rule (Ctrl+Esc closes none of them). Tab bound
     * to it: Tab on a focused button inside a window moves the focus (closes nothing), on the page it closes */
    const pressMod = (key: string, keyCode: number, mods: Partial<KEv>, target: unknown = body) => {
        log.length = 0; const ev = mkEv(key, keyCode); Object.assign(ev, mods); dispatch(ev, target);
        return log.filter((x) => x !== 'menu').join() + (log.indexOf('menu') >= 0 ? '|menu' : '');
    };
    const altX = (target?: unknown) => pressMod('x', 88, { altKey: true }, target);
    hs.setHotkey('ALT+X', 'hk-closeWindow');
    const altBound = hk()['ALT+X'] === 'hk-closeWindow';
    openOverlay(); openMi(); us.style.display = 'block';
    const modPresses = [pressMod('x', 88, { ctrlKey: true }), keyX(), altX(usText), pressMod('x', 88, { altKey: true, repeat: true }), altX(), altX(), altX(), altX()];
    nc.style.display = 'block';
    const ncAlt = altX();
    assert.ok(altBound, 'ALT+X is accepted for Close window');
    assert.deepEqual([...modPresses, ncAlt], ['', '', '', '', 'overlay|menu', 'mod info', 'user scripts', '|menu', 'nick characters'],
        'bound to ALT+X: CTRL+X, X, ALT+X in a text field and a held ALT+X close nothing; ALT+X closes the modal-chrome window, Mod Info, User Scripts, one per press, then opens the menu; Nick characters too');
    /* the review's table (7696593738): ALT+X, CTRL+X and CTRL+ALT+X bound, each window alone in front */
    const combos: Array<[string, Partial<KEv>]> = [['ALT+X', { altKey: true }], ['CTRL+X', { ctrlKey: true }], ['CTRL+ALT+X', { ctrlKey: true, altKey: true }]];
    const alone = combos.map(([name, mods]) => {
        hs.setHotkey(name, 'hk-closeWindow');
        const got: string[] = [hk()[name] === 'hk-closeWindow' ? 'bound' : 'refused'];
        openMi(); got.push(pressMod('x', 88, mods));
        us.style.display = 'block'; got.push(pressMod('x', 88, mods));
        nc.style.display = 'block'; got.push(pressMod('x', 88, mods));
        return name + ':' + got.join('/');
    });
    assert.deepEqual(alone, ['ALT+X:bound/mod info/user scripts/nick characters', 'CTRL+X:bound/mod info/user scripts/nick characters',
        'CTRL+ALT+X:bound/mod info/user scripts/nick characters'], 'each bound combination closes Mod Info, User Scripts and Nick characters, each alone in front');
    hs.setHotkey('ESC', 'hk-closeWindow');
    openMi();
    const ctrlEsc =pressMod('Escape', 27, { ctrlKey: true });
    assert.deepEqual([ctrlEsc, esc()], ['', 'mod info'], 'the Escape default: Ctrl+Esc does not close Mod Info (its old rule), Esc does');
    hs.setHotkey('TAB', 'hk-closeWindow');
    openMi();
    const miBtn = mk('mi-button', 0, [], mi, 'BUTTON');
    const tabs = [press('Tab', 9, miBtn), press('Tab', 9)];
    assert.deepEqual(tabs, ['', 'mod info'], 'bound to Tab: Tab on a button inside the window closes nothing (the focus moves), Tab on the page closes it');
    hs.setHotkey('ESC', 'hk-closeWindow');
    /* asked directly (closeKey(e, true)) or through the shared window controller (#253 RC-11: windowControl({ plainEsc: true }),
     * which passes it on to LMWinStack.closeKey) */
    assert.match(rd('LMexpress/modules/theme/modal-chrome.js'), /plain = !!this\.o\.plainEsc;[\s\S]*?ws\.closeKey\(e, plain\)/, 'the window controller asks the close key with its plainEsc');
    for (const rel of ['LMexpress/modules/director.js', 'LMexpress/modules/practice.js', 'LMexpress/modules/themeworkshop.js', 'LMexpress/modules/userscripts/userscripts.js', 'LMexpress/utils/legendhelper.js', 'nicks/nicknamechars.js']) {
        const src = rd(rel);
        assert.ok((/closeKey\(e, true\)/.test(src) || /windowControl\(\{[\s\S]{0,600}?plainEsc: true/.test(src)) && !/closeKey\(e\)[^\n]*e\.ctrlKey \|\| e\.altKey/.test(src) && !/e\._lmEscTaken \|\| e\.ctrlKey/.test(src),
            rel + ': the close key asked with plainEsc (the modifier rule only for the Escape default), no own modifier refusal of a bound combination');
    }
    /* owner 2026-12-15 (no reserved keys): the page-wide Escape listeners (radial menu, screenshot mode, Director's map
     * picking, the HUD panel rows, the Multibox slot and account menus) ask the close key: Escape only as the fallback
     * without the window stack, so a rebound key closes them and Escape on another command runs only that command */
    for (const rel of ['LMexpress/modules/smalltools.js', 'LMexpress/modules/director.js', 'LMexpress/modules/ui/panel-toggles.js', 'LMexpress/engine/core/app/app-ui-bindings.js']) {
        const lines = rd(rel).split('\n').filter((l) => /\.key === 'Escape'|keyCode === 27/.test(l));
        assert.ok(lines.length > 0 && lines.every((l) => /closeKey\([^)]*\) : /.test(l)), rel + ': every Escape test is the close key\'s fallback (' + lines.length + ')');
    }
    /* no key is kept from the Hotkeys window: Escape is refused for no command (smalltools keyCheck, setHotkey) */
    assert.ok(!/BUILTIN_KEYS/.test(rd('LMexpress/modules/smalltools.js')) && !/\|ESC\)\$\//.test(rd('LMexpress/engine/core/input/hotkeys-setup.js')), 'no reserved-key list refuses Escape');

    /* a hotkey map saved before the command: Escape, also before the known list and over a command that never ran on it */
    vm.runInContext('hotkeys = { W: "hk-feed" }', ctx);
    hs.addMissingDefaultHotkeys(null);
    const older = hk()['ESC'] === 'hk-closeWindow' && (JSON.parse(stored['ogarioHotkeysKnown'] || '[]') as string[]).indexOf('hk-closeWindow') === -1;
    vm.runInContext('hotkeys = { W: "hk-feed" }', ctx);
    hs.addMissingDefaultHotkeys(Object.keys(cmds));
    const keptUnbound = !('ESC' in hk());
    vm.runInContext('hotkeys = { ESC: "hk-feed" }', ctx);
    hs.addMissingDefaultHotkeys(Object.keys(cmds).filter((c) => c !== 'hk-closeWindow'));
    assert.ok(older && keptUnbound && hk()['ESC'] === 'hk-closeWindow', 'an older map gets Escape on Close window; one that left it unbound keeps it unbound');
    console.log('ok #233 Close window hotkey: one window per press (User Scripts, Mod Info, Nick characters, modal-chrome), rebind, unbind, text fields, mouse button, a bound ALT+X in every window (DLM-R04), Tab on a focused control, older maps');
}

/* #138: the Legend Mod 10th anniversary banner. The celebration entry point (gui-context-chat.js
 * PreLcCelebration) loads utils/ModAnniversary/ModAnniversaryBanner.js through L.load only on 19 February
 * 2027, Greek time, one half-open UTC interval (no local date); the banner shows only in a safe menu, once
 * per page, and leaves no hook, listener or element after Close, Escape, a game start or the day's end.
 * Injected clocks; the LC celebration of November 12 keeps its own flag and script. */
function verifyModAnniversary(): void {
    const ts = sourceAst.loadCompiler();
    const chatRel = 'LMexpress/engine/core/ui/gui-context-chat.js';
    const sf = sourceAst.sourceAst(ts, fs.readFileSync(path.join(root, chatRel), 'utf8'), chatRel);
    const owner = [
        sourceAst.variableSource(ts, sf, 'LM_MOD_ANNIVERSARY'),
        sourceAst.functionSource(ts, sf, 'isLegendModTenthAnniversary'),
        sourceAst.functionSource(ts, sf, 'LmModAnniversaryCelebration'),
        sourceAst.functionSource(ts, sf, 'PreLcCelebration'),
        sourceAst.functionSource(ts, sf, 'LcCelebration')
    ].join('\n');
    assert.doesNotMatch(owner.slice(0, owner.indexOf('function PreLcCelebration')), /getMonth|getDate|getHours|getTimezoneOffset|Date\.prototype|new Date/,
        'the anniversary date is UTC numbers only (no local date)');
    let clock = 0;
    class FakeDate extends Date {
        constructor(v?: number) { super(v === undefined ? clock : v); }
        static override now(): number { return clock; }
    }
    const athens = (iso: string): number => Date.parse(iso + '+02:00');
    const start = athens('2027-02-19T00:00:00'), end = athens('2027-02-20T00:00:00');
    type Loads = { id: string; url: string }[];
    const make = (loader: unknown) => {
        const timers: { f: () => void; ms: number }[] = [];
        const warns: unknown[] = [];
        const ctx = vm.createContext({
            Date: FakeDate,
            console: { warn: (...a: unknown[]) => { warns.push(a); }, log() { }, error() { } },
            setTimeout: (f: () => void, ms: number) => { timers.push({ f, ms }); return timers.length; },
            defaultSettings: { checkonetimeLc2: false },
            window: { _lmLoader: loader, OgVer: 4242, celebrationDay: '' }
        });
        vm.runInContext(owner, ctx);
        return { ctx, timers, warns, run: (code: string): unknown => vm.runInContext(code, ctx) };
    };
    const fakeLoader = (loads: Loads, scripts: string[]) => ({
        load(id: string, url: string) { loads.push({ id, url }); return Promise.resolve(); },
        script(src: string) { scripts.push(src); return {}; }
    });

    /* the date contract, with injected clocks */
    const o = make(null);
    const active = (t: number): boolean => o.run('isLegendModTenthAnniversary(' + t + ')') as boolean;
    assert.equal(o.run('LM_MOD_ANNIVERSARY.start'), start, 'starts at 00:00 on 19 February 2027, Greek time (22:00 UTC on the 18th)');
    assert.equal(o.run('LM_MOD_ANNIVERSARY.end'), end, 'ends at 00:00 on 20 February 2027, Greek time');
    const cases: [string, number, boolean][] = [
        ['18 February 2027, noon', athens('2027-02-18T12:00:00'), false],
        ['one ms before the start', start - 1, false],
        ['the exact start', start, true],
        ['19 February 2027, noon', athens('2027-02-19T12:00:00'), true],
        ['the last ms of the day', end - 1, true],
        ['the exact end', end, false],
        ['20 February 2027, noon', athens('2027-02-20T12:00:00'), false],
        ['19 February 2028, noon (no second tenth anniversary)', athens('2028-02-19T12:00:00'), false],
        ['19 February 2026, noon', athens('2026-02-19T12:00:00'), false]
    ];
    for (const [name, t, want] of cases) assert.equal(active(t), want, name);
    const realNow = Date.now();
    const today = realNow >= start && realNow < end;
    if (!today) assert.equal(active(realNow), false, 'today shows nothing');

    /* the boot entry: on the day one L.load of the banner; before it one timer to the start (under 24 days
     * only); after it nothing; a missing or failing loader never throws */
    const at = (t: number, loader: unknown) => { clock = t; const e = make(loader); e.run('LmModAnniversaryCelebration(Date.now())'); return e; };
    let loads: Loads = [], scripts: string[] = [];
    at(athens('2027-02-19T12:00:00'), fakeLoader(loads, scripts));
    assert.deepEqual(loads.map(l => l.id), ['modAnniversary'], 'on the day: one load through the shared loader');
    assert.equal(loads[0].url, 'https://www.legendmod.ml/LMexpress/utils/ModAnniversary/ModAnniversaryBanner.js', 'the banner URL, plain (no ?v=)');
    loads = [];
    const eve = at(athens('2027-02-18T12:00:00'), fakeLoader(loads, scripts));
    assert.equal(loads.length, 0, '18 February: nothing loaded');
    assert.deepEqual(eve.timers.map(x => x.ms), [12 * 3600000], '18 February: one timer to the start');
    clock = start - 5;
    eve.timers[0].f();
    assert.equal(loads.length, 0, 'a timer that fires early loads nothing');
    assert.deepEqual(eve.timers.map(x => x.ms), [12 * 3600000, 5], '... and sets the next one');
    clock = start;
    eve.timers[1].f();
    assert.deepEqual(loads.map(l => l.id), ['modAnniversary'], 'a page left open across midnight loads it at the start');
    loads = [];
    const after = at(athens('2027-02-20T12:00:00'), fakeLoader(loads, scripts));
    assert.equal(loads.length + after.timers.length, 0, '20 February: nothing loaded, no timer');
    const early = at(athens('2027-01-01T12:00:00'), fakeLoader(loads, scripts));
    assert.equal(loads.length + early.timers.length, 0, 'more than 24 days before: nothing loaded, no timer');
    if (!today) {
        const now = at(realNow, fakeLoader(loads, scripts));
        assert.equal(loads.length, 0, 'today: nothing loaded');
        assert.ok(now.timers.every(x => x.ms > 0 && x.ms < 2073600000), 'today: at most one bounded timer');
    }
    for (const bad of [null, {}, { load() { throw new Error('sync'); } }]) {
        clock = athens('2027-02-19T12:00:00');
        const e = make(bad);
        assert.doesNotThrow(() => e.run('PreLcCelebration()'), 'PreLcCelebration survives a missing or throwing loader');
    }
    let onFail: ((e: Error) => void) | null = null;
    const rej = at(athens('2027-02-19T12:00:00'), { load() { return { catch(f: (e: Error) => void) { onFail = f; } }; } });
    assert.ok(onFail, 'a failed download is caught');
    (onFail as unknown as (e: Error) => void)(new Error('404'));
    assert.equal(rej.warns.length, 1, 'a failed download only logs');

    /* its own guard: the persisted LC flag does not stop it, and November 12 keeps the LC banner alone */
    loads = []; scripts = [];
    clock = athens('2027-02-19T12:00:00');
    const flagged = make(fakeLoader(loads, scripts));
    flagged.run('defaultSettings.checkonetimeLc2 = true; PreLcCelebration()');
    assert.equal(loads.length, 1, 'checkonetimeLc2 does not stop the anniversary');
    clock = Date.UTC(2026, 10, 12, 12);
    loads = []; scripts = [];
    const lc = make(fakeLoader(loads, scripts));
    lc.run('PreLcCelebration()');
    assert.equal(lc.run('window.celebrationDay'), 'LcDay', '12 November: the Legend Clan celebration');
    assert.ok(scripts.length === 1 && /LcHistory\/LcHistoryBanner\.js$/.test(scripts[0]), '12 November: the LC script URL is unchanged');
    assert.equal(loads.length + lc.timers.length, 0, '12 November: no anniversary load or timer');
    /* the LC banner hides the menu panels through their owner (team-panels.js lmMenuPanelsHide) and its Close
     * gives back only the ones that were shown (lmMenuPanelsRestore); it showed all four */
    {
        const lcLog: string[] = [];
        const lcQ = (sel: string) => {
            const q = { hide() { lcLog.push('hide ' + sel); return q; }, show() { lcLog.push('show ' + sel); return q; }, after() { lcLog.push('add'); return q; }, remove() { lcLog.push('remove ' + sel); return q; } };
            return q;
        };
        const lcCtx: Record<string, unknown> = { $: lcQ, lmT: (k: string) => k, lmMenuPanelsHide() { lcLog.push('owner hide'); }, lmMenuPanelsRestore() { lcLog.push('owner restore'); } };
        lcCtx['window'] = lcCtx;
        vm.createContext(lcCtx);
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/utils/LcHistory/LcHistoryBanner.js'), 'utf8'), lcCtx);
        vm.runInContext('closeLcHistoryBanner()', lcCtx);
        assert.equal(lcLog.join(), 'owner hide,add,owner restore,remove #lcHistoryBanner', 'the LC banner: the menu panels through lmMenuPanelsHide / lmMenuPanelsRestore, none shown by itself');
        /* #266 FX-OTHER-38: without the owner it hides and shows nothing itself (before: all four panels) */
        lcLog.length = 0;
        delete lcCtx['lmMenuPanelsHide'];
        delete lcCtx['lmMenuPanelsRestore'];
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/utils/LcHistory/LcHistoryBanner.js'), 'utf8'), lcCtx);
        vm.runInContext('closeLcHistoryBanner()', lcCtx);
        assert.equal(lcLog.join(), 'add,remove #lcHistoryBanner', 'FX-OTHER-38: no fallback hides or shows the four menu panels');
    }
    /* Nick characters (nicks/nicknamechars.js, the whole script): it hides the menu panels through their owner, flags
     * its window _lmEsc and focuses its close button; another key leaves it open, Escape closes it (closecustomskinsIframe:
     * its key listener goes, the window is removed, the panels come back through their owner, the focus goes back to
     * what had it before) */
    {
        const ncLog: string[] = [];
        class NcElement { id = ''; style: Record<string, string> = { display: 'block' }; _lmEsc?: boolean; focus() { ncLog.push('focus ' + this.id); } }
        const ncEl = (id: string): NcElement => Object.assign(new NcElement(), { id });
        const before = ncEl('nick'), ncWin = ncEl('legendchars'), ncClose = ncEl('close');
        let ncOpen = false;
        type NcKey = { key: string; keyCode: number; ctrlKey?: boolean; _lmEscTaken?: boolean; prevented?: boolean; preventDefault(): void; stopPropagation(): void };
        const ncKeys: Array<(e: NcKey) => void> = [];
        const ncCtx: Record<string, unknown> = {
            HTMLElement: NcElement, String, lmT: (k: string) => k,
            document: {
                activeElement: before, body: { contains: (e: unknown) => e === before },
                getElementById: (id: string) => (id === 'legendchars' && ncOpen ? ncWin : null),
                querySelector: (s: string) => (s === '#legendchars .close' && ncOpen ? ncClose : null)
            },
            $: (sel: string) => ({
                append(html: string) { if (/id="legendchars"/.test(html)) ncOpen = true; ncLog.push('add'); },
                remove() { if (sel === '#legendchars') ncOpen = false; ncLog.push('remove ' + sel); },
                hide() { ncLog.push('hide'); }, show() { ncLog.push('show'); }, toArray: () => []
            }),
            lmMenuPanelsHide() { ncLog.push('owner hide'); }, lmMenuPanelsRestore() { ncLog.push('owner restore'); },
            addEventListener(t: string, fn: (e: NcKey) => void, cap?: boolean) { if (t === 'keydown' && cap) ncKeys.push(fn); },
            removeEventListener(t: string, fn: (e: NcKey) => void, cap?: boolean) { const i = ncKeys.indexOf(fn); if (t === 'keydown' && cap && i >= 0) ncKeys.splice(i, 1); }
        };
        ncCtx['window'] = ncCtx;
        vm.createContext(ncCtx);
        /* the close route of modal-chrome.js: its one key listener (#266 FX-UI-19) */
        vm.runInContext(closeRouteSrc(), ncCtx);
        vm.runInContext(fs.readFileSync(path.join(root, 'nicks/nicknamechars.js'), 'utf8'), ncCtx);
        const press = (key: string, keyCode: number): NcKey => {
            const e: NcKey = { key, keyCode, preventDefault() { e.prevented = true; }, stopPropagation() { } };
            for (const fn of ncKeys.slice()) fn(e);
            return e;
        };
        const other = press('a', 65);
        const openAfterOther = ncOpen && ncKeys.length === 1 && !other.prevented;
        const esc = press('Escape', 27);
        const again = press('Escape', 27);
        assert.ok(openAfterOther && ncWin._lmEsc === true && esc._lmEscTaken === true && esc.prevented === true && !ncOpen && !again.prevented && ncKeys.length === 1,
            'Nick characters: _lmEsc window on the close route, another key leaves it open, Escape closes it and takes it off the route');
        assert.equal(ncLog.join(), 'owner hide,add,focus close,remove #legendchars,owner restore,focus nick',
            'Nick characters: menu panels through lmMenuPanelsHide / lmMenuPanelsRestore, the close button focused, the focus back on close');
    }
    /* #233 DLM-03: User Scripts and the Admin tools hide the menu panels through their owner and give back only
     * the ones that were shown (they showed all four: a skins panel turned off in the settings, the experience
     * bar of a logged-out player); a window still open in the menu's place keeps them hidden */
    {
        const disp: Record<string, string> = {};
        type MpEl = { id: string };
        const mpQ = (sel: string | MpEl) => {
            const ids = typeof sel === 'string' ? sel.split(',').map((s) => s.trim().replace(/^#/, '')) : [sel.id];
            const q = {
                length: ids.filter((id) => id in disp).length,
                ids,
                hide() { ids.forEach((id) => { if (id in disp) disp[id] = 'none'; }); return q; },
                show() { ids.forEach((id) => { if (id in disp) disp[id] = 'block'; }); return q; },
                css(_k: string) { return ids.length && ids[0]! in disp ? disp[ids[0]!] : undefined; },
                filter(fn: (this: MpEl) => boolean) { return mpQ(ids.filter((id) => id in disp && fn.call({ id })).map((id) => '#' + id).join(',') || '#none'); }
            };
            return q;
        };
        const reset = () => {
            Object.keys(disp).forEach((k) => delete disp[k]);
            Object.assign(disp, { 'main-menu': 'block', 'skins-panel': 'none', 'quick-menu': 'block', 'exp-bar': 'none', userscripts: 'none', administrationtools: 'none', legendhelper: 'none' });
        };
        const tp = fs.readFileSync(path.join(root, 'LMexpress/engine/core/ui/team-panels.js'), 'utf8');
        const owner = /\nvar LM_MENU_PANELS = [\s\S]*?\nfunction lmMenuPanelsRestore\(\) \{[\s\S]*?\n\}\n/.exec(tp);
        const us = /\n {4}function closeuserscripts\(\) \{[\s\S]*?\n {4}\}\n/.exec(fs.readFileSync(path.join(root, 'LMexpress/modules/userscripts/userscripts.js'), 'utf8'));
        const ad = /\n {4}function closeAdminWindow\(\) \{[\s\S]*?\n {4}\}\n/.exec(fs.readFileSync(path.join(root, 'LMexpress/modules/admin/admin.js'), 'utf8'));
        assert.ok(owner && us && ad, 'the menu panel owner, closeuserscripts and closeAdminWindow found');
        const eb = fs.readFileSync(path.join(root, 'LMexpress/modules/boot/event-bindings.js'), 'utf8');
        const ebOpen = /\$\('#OpenuserScripts'\)\.click\(function \(\) \{[\s\S]*?\n {8}\}\);/.exec(eb);
        assert.ok(ebOpen && /lmMenuPanelsHide\(\)/.test(ebOpen[0]), 'User Scripts opens through lmMenuPanelsHide');
        const mpCtx: Record<string, unknown> = { $: mpQ };
        mpCtx['window'] = mpCtx;
        vm.createContext(mpCtx);
        vm.runInContext(owner![0] + us![0] + ad![0], mpCtx);
        const shown = () => ['main-menu', 'skins-panel', 'quick-menu', 'exp-bar'].filter((id) => disp[id] !== 'none').join();
        reset();
        vm.runInContext('lmMenuPanelsHide(); $("#userscripts").show();', mpCtx);
        const hid = shown() === '';
        vm.runInContext('closeuserscripts()', mpCtx);
        assert.ok(hid && shown() === 'main-menu,quick-menu' && disp['userscripts'] === 'none', 'User Scripts Close: only the panels that were shown come back (' + shown() + ')');
        reset();
        vm.runInContext('lmMenuPanelsHide(); $("#userscripts").show(); lmMenuPanelsHide(); $("#legendhelper").show(); $("#legendhelper").hide(); lmMenuPanelsRestore();', mpCtx);
        const keptHidden = shown() === '';
        vm.runInContext('closeuserscripts()', mpCtx);
        assert.ok(keptHidden && shown() === 'main-menu,quick-menu', 'Mod Info closed over User Scripts: the panels stay hidden until User Scripts closes');
        reset();
        vm.runInContext('closeAdminWindow()', mpCtx);
        const notOpened = shown() === 'main-menu,quick-menu';
        vm.runInContext('lmMenuPanelsHide(); $("#administrationtools").show(); closeAdminWindow();', mpCtx);
        assert.ok(notOpened && shown() === 'main-menu,quick-menu' && disp['administrationtools'] === 'none', 'Admin tools: a key accepted with the window never opened shows nothing; Close gives back only the shown panels');
    }
    /* utils/key-event.js $.fn.replace (the language pack's label texts): only the replacement is markup, the
     * rest of the text node (an account name beside "Name") stays text; it went into innerHTML as it was */
    {
        const htmls: string[] = [];
        interface KeNode { nodeType: number; nodeName: string; data: string | undefined; childNodes: KeNode[]; parentNode?: KeNode; insertBefore(n: unknown, r: KeNode): void; removeChild(n: KeNode): void }
        const node = (type: number, name: string, data?: string): KeNode => ({
            nodeType: type, nodeName: name, data, childNodes: [],
            insertBefore() { }, removeChild(n: KeNode) { this.childNodes = this.childNodes.filter((c) => c !== n); }
        });
        const keCtx: Record<string, unknown> = {
            document: {
                createElement: () => ({ firstChild: null, set innerHTML(v: string) { htmls.push(v); } }),
                createDocumentFragment: () => ({ appendChild() { } })
            }
        };
        const jq = Object.assign((x: unknown) => ({ get: () => x }), { fn: {} as Record<string, unknown> });
        keCtx['jQuery'] = jq;
        keCtx['window'] = keCtx;
        vm.createContext(keCtx);
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/utils/key-event.js'), 'utf8'), keCtx);
        const run = (texts: string[], finder: string, repl: string): string => {
            htmls.length = 0;
            const box = node(1, 'DIV');
            for (const t of texts) { const n = node(3, '#text', t); n.parentNode = box; box.childNodes.push(n); }
            (jq.fn['replace'] as (this: unknown, f: string, r: string) => void).call({ each(f: (this: unknown) => void) { f.call(box); } }, finder, repl);
            return htmls.slice().reverse().join(' | ');
        };
        const named = run(['Name: <img src=x onerror=alert(1)> & co'], 'Name', '<b>Όνομα</b>');
        const two = run(['Team A', 'x < y', 'Team B'], 'Team', 'Ομάδα');
        assert.equal(named, '<b>Όνομα</b>: &lt;img src=x onerror=alert(1)&gt; &amp; co', 'key-event replace: the text around the replacement stays text');
        assert.equal(two, 'Ομάδα A | Ομάδα B', 'key-event replace: each matching text node, and only those');
    }

    /* the banner itself, in a fake document */
    const bannerSrc = fs.readFileSync(path.join(root, 'LMexpress/utils/ModAnniversary/ModAnniversaryBanner.js'), 'utf8');
    const miscRows = JSON.parse(fs.readFileSync(path.join(root, 'developers/i18n/src/misc.json'), 'utf8')) as Record<string, { en: string }>;
    for (const k of ['misc.modAnnivTitle', 'misc.modAnnivDates', 'misc.modAnnivText', 'misc.modAnnivLink']) assert.ok(miscRows[k] && miscRows[k].en, 'English text ' + k);
    type El = ReturnType<typeof fakedom.makeEl>;
    const banner = (t: number, play: boolean) => {
        clock = t;
        const hooks: Record<string, ((d: { visible: boolean }) => void)[]> = {};
        const legendmod = { play };
        const env = fakedom.makeEnv({}, {
            Date: FakeDate,
            legendmod,
            lmT: (k: string) => (miscRows[k] ? miscRows[k].en : k),
            _lmHooks: {
                on(n: string, f: (d: { visible: boolean }) => void) { (hooks[n] = hooks[n] || []).push(f); },
                off(n: string, f: (d: { visible: boolean }) => void) { hooks[n] = (hooks[n] || []).filter(x => x !== f); }
            }
        });
        const ov = env.doc.createElement('div');
        ov.id = 'overlays';
        ov['offsetHeight'] = 300;
        env.doc.body.appendChild(ov);
        env.run(owner.slice(0, owner.indexOf('function LmModAnniversaryCelebration')));
        const menu = (visible: boolean): void => { (hooks['menuVisibility'] || []).slice().forEach(f => f({ visible })); };
        const panel = (): El | null => env.doc.getElementById('lmModAnniversary');
        const count = (): number => env.doc.body.children.filter(c => 'id' in c && c.id === 'lmModAnniversary').length;
        const listening = (): number => (hooks['menuVisibility'] || []).length + env.doc.listenerCount('visibilitychange');
        return { env, legendmod, ov, menu, panel, count, listening, load: () => env.run(bannerSrc) };
    };
    const noon = athens('2027-02-19T12:00:00');
    /* a match is on when it loads: it waits, and shows in the next safe menu, once */
    const b = banner(noon, true);
    const boot = b.env.doc.createElement('div');
    boot.id = 'lm-boot';
    b.env.doc.body.appendChild(boot);
    b.load();
    assert.equal(b.count(), 0, 'not during a match');
    b.legendmod.play = false;
    b.menu(true);
    assert.equal(b.count(), 0, 'not under the boot screen');
    b.env.doc.body.removeChild(boot);
    b.ov.style['display'] = 'none';
    b.menu(true);
    assert.equal(b.count(), 0, 'not while the menu is hidden');
    b.ov.style['display'] = '';
    b.menu(true);
    b.menu(true);
    b.load();
    assert.equal(b.count(), 1, 'the first safe menu shows exactly one banner (repeated menu events and a second run add none)');
    const p = b.panel() as El;
    assert.equal(p.getAttribute('role'), 'dialog');
    assert.equal(p.getAttribute('aria-modal'), 'false', 'not modal: the menu under it keeps working');
    const flat = (el: El): El[] => [el].concat(...el.children.filter((c): c is El => 'tagName' in c).map(flat));
    const all = flat(p);
    const byTag = (tag: string): El[] => all.filter(e => e.tagName === tag);
    assert.equal(byTag('H2')[0].textContent, 'Legend Mod turns 10!', 'the title from the language pack');
    assert.equal(byTag('H2')[0].getAttribute('data-i18n'), 'misc.modAnnivTitle');
    const link = byTag('A')[0];
    assert.ok(link['href'] === 'https://www.legendmod.ml/news/legend-mod-10-years.html' && link['target'] === '_blank' && /noopener/.test(String(link['rel'])), 'a link to the anniversary page in a new tab');
    const img = byTag('IMG')[0];
    img._ls['error'][0]();
    assert.equal(flat(p).filter(e => e.tagName === 'IMG').length, 0, 'a failed logo is dropped, the banner stays');
    const closeBtn = byTag('BUTTON')[0];
    assert.equal(closeBtn.getAttribute('data-i18n'), 'misc.close');
    let stopped = false;
    p._ls['keydown'][0]({ key: 'Enter', stopPropagation() { stopped = true; } });
    assert.equal(b.count(), 1, 'other keys do nothing');
    p._ls['keydown'][0]({ key: 'Escape', stopPropagation() { stopped = true; } });
    assert.ok(b.count() === 0 && stopped, 'Escape closes it (the menu\'s own Escape does not run as well)');
    assert.equal(b.listening() + p.listenerCount('keydown'), 0, 'closed: no hook or listener left');
    b.menu(true);
    b.load();
    assert.equal(b.count(), 0, 'closed for the page: menu reopening, respawns and another run do not bring it back');
    /* Close button; a game start closes it for the page; the day's end removes an open banner */
    const c = banner(noon, false);
    c.load();
    assert.equal(c.count(), 1, 'shown in the menu');
    flat(c.panel() as El).filter(e => e.tagName === 'BUTTON')[0]._ls['click'][0]();
    assert.equal(c.count() + c.listening(), 0, 'Close removes it and its listeners');
    const g = banner(noon, false);
    g.load();
    g.legendmod.play = true;
    g.menu(false);
    assert.equal(g.count() + g.listening(), 0, 'a game start closes it, never shown during a match');
    g.legendmod.play = false;
    g.menu(true);
    assert.equal(g.count(), 0, 'not again after that match');
    const x = banner(noon, false);
    x.load();
    clock = end;
    x.env.flush();
    assert.equal(x.count() + x.listening(), 0, 'the day\'s end removes an open banner');
    /* loaded on the day but the menu came only after the end: nothing, and it stops listening */
    const late = banner(end - 1000, true);
    late.load();
    clock = end;
    late.legendmod.play = false;
    late.menu(true);
    assert.equal(late.count() + late.listening(), 0, 'a menu after the end shows nothing');
    /* on other days the file adds nothing */
    for (const t of [start - 1, end, athens('2028-02-19T12:00:00')]) {
        const d = banner(t, false);
        d.load();
        assert.equal(d.count() + d.listening(), 0, 'outside the day the banner script adds nothing (' + new Date(t).toISOString() + ')');
    }
    console.log('ok #138 anniversary banner: 19 February 2027 Greek time only (UTC interval, injected clocks), one L.load, one banner in a safe menu, cleaned up on Close/Escape/game/expiry; LC 12 November unchanged');
}

/* Blocked storage (owner decision 2026-12-08): in a third-party frame with its storage blocked (expanding.land
 * embeds play.html) or in a strict privacy mode, reading window.localStorage (and so every getItem) throws a
 * SecurityError. A throw at load stopped a whole script, a boot step or the first connect.
 * 1. Static: no first-party script of play.html (its tags and inline regions, the modules
 *    of LMexpress.js and lm_extended_ui.js, the boot features of feature-loaders.js, LMmobile.js) touches
 *    localStorage / sessionStorage at load outside a try block, and neither do the boot-step functions below
 *    (their synchronous array callbacks included; event handlers and timers run later and are not counted).
 * 2. Run: the scripts that read storage at load and the boot-step functions up to the first connect run with
 *    the storage blocked (its getter throws SecurityError) as they do with an empty storage. Each runs in a
 *    scope where what it does not get is a do-anything stand-in; the empty-storage run proves the stand-ins. */
function verifyBlockedStorage(): void {
    const scripts = new Set<string>();
    for (const page of ['play.html']) {
        const html = fs.readFileSync(path.join(root, page), 'utf8');
        for (const m of html.matchAll(/<script[^>]*\ssrc="https:\/\/www\.legendmod\.ml\/([^"?#]+)/g)) scripts.add(m[1]!);
        /* the core modules of the core bundle files (#233): data-lm-core="flag:path ..." */
        for (const m of html.matchAll(/\sdata-lm-core="([^"]*)"/g)) for (const item of m[1]!.split(/\s+/)) scripts.add('LMexpress/engine/core/' + item.slice(item.indexOf(':') + 1));
        for (const m of html.matchAll(/GENERATED by developers\/tools\/build-typescript\.js from (\S+)\.ts/g)) scripts.add(m[1]! + '.js');
    }
    const listed = (rel: string, re: RegExp, prefix: string) => {
        for (const m of fs.readFileSync(path.join(root, rel), 'utf8').matchAll(re)) scripts.add(prefix + m[1]!);
    };
    listed('LMexpress/LMexpress.ts', /'([\w\-/]+\.js)'/g, 'LMexpress/modules/');
    listed('LMexpress/lm_extended_ui.ts', /'(modules\/[\w\-/]+\.js)'/g, 'LMexpress/');
    listed('LMexpress/engine/core/loader/feature-loaders.ts', /L\.load\('\w+', 'https:\/\/www\.legendmod\.ml\/([^'?]+)/g, '');
    scripts.add('LMmobile/LMmobile.js');
    /* no exception left: the unguarded legacy branch of storage-reset.ts went with the old LMexpress.html
     * (a redirect to play.html since 2026-12-08) */
    const allowed = new Set<string>();
    /* the boot steps up to the first connect (core-init.js, init.js startLM, master.init, ws-client open, the
     * Expanding Land login answer) that read storage: file and function */
    const bootFns: Array<[string, string]> = [
        ['LMexpress/engine/master/master-client.ts', 'getClientVersion'], ['LMexpress/engine/master/master-client.ts', 'getRegionCode'],
        ['LMexpress/engine/master/master-client.ts', 'checkRegion'], ['LMexpress/engine/core/app/app-menu-panels.ts', 'getDefaultSettings'],
        ['LMexpress/engine/core/world/ws-client.ts', '_lmConnAfterSocket'], ['LMexpress/engine/core/ui/gui-context-chat.ts', 'setGUIEvents'],
        ['LMexpress/engine/core/ui/team-panels.ts', 'repeatSendingSpecialSkins'], ['LMexpress/engine/core/account/user-info.ts', 'updateUserInfo'],
        ['LMexpress/engine/core/account/user-settings.ts', 'updateUserSettings'], ['LMexpress/modules/boot/init.ts', 'triggerLMbtns'],
        ['LMexpress/modules/boot/init.ts', 'initializeLM'], ['LMexpress/modules/boot/dom-setup.ts', 'buildHudShortcutsAndLeaderboardMenu'],
        ['LMexpress/modules/boot/dom-setup.ts', 'buildFooterAndCloudButtons'], ['LMexpress/modules/admin/admin.ts', 'adminstuff'],
        ['LMexpress/modules/voice/voice-chat.ts', 'initializeVoiceChat']
    ];
    const found: string[] = [];
    const bootSeen = new Set<string>();
    const isStorage = (n: tsApi.Node): boolean => tsApi.isIdentifier(n) && (n.text === 'localStorage' || n.text === 'sessionStorage') &&
        !(tsApi.isPropertyAssignment(n.parent) && n.parent.name === n) && !tsApi.isTypeReferenceNode(n.parent) && !tsApi.isPropertySignature(n.parent);
    const iife = (f: tsApi.Node): boolean => {
        let p = f.parent;
        while (p && tsApi.isParenthesizedExpression(p)) p = p.parent;
        return !!p && tsApi.isCallExpression(p) && (p.expression === f || p.expression === f.parent ||
            (tsApi.isPropertyAccessExpression(p.expression) && p.expression.name.text === 'call' && p.expression.expression === f.parent));
    };
    /* a callback that runs before its caller returns: an array iteration */
    const syncCallback = (f: tsApi.Node): boolean => tsApi.isCallExpression(f.parent) && f.parent.arguments.indexOf(f as tsApi.Expression) >= 0 &&
        tsApi.isPropertyAccessExpression(f.parent.expression) && /^(forEach|map|filter|some|every|reduce)$/.test(f.parent.expression.name.text);
    const fnName = (f: tsApi.Node): string => {
        const n = (f as tsApi.FunctionLikeDeclaration).name;
        if (n && tsApi.isIdentifier(n)) return n.text;
        const p = f.parent;
        return p && (tsApi.isVariableDeclaration(p) || tsApi.isPropertyAssignment(p)) && tsApi.isIdentifier(p.name) ? p.name.text : '';
    };
    for (const rel of scripts) {
        let file = rel.replace(/\.js$/, '.ts');
        if (!fs.existsSync(path.join(root, file))) {
            file = rel;
            /* third-party files (vendor, jQuery) are not ours to change */
            if (/\/vendor\/|^lib\/jquery-/.test(file) || !fs.existsSync(path.join(root, file))) continue;
        }
        const text = fs.readFileSync(path.join(root, file), 'utf8');
        const wanted = new Set(bootFns.filter(b => b[0] === file).map(b => b[1]));
        if (!wanted.size && !/localStorage|sessionStorage/.test(text)) continue;
        const sf = tsApi.createSourceFile(file, text, tsApi.ScriptTarget.Latest, true);
        /* where: '' at load, else the boot function whose synchronous code this is; null: runs later */
        const walk = (n: tsApi.Node, where: string | null, inTry: boolean): void => {
            if (isStorage(n) && where !== null && !inTry) {
                const lc = sf.getLineAndCharacterOfPosition(n.getStart());
                const line = (text.split('\n')[lc.line] || '').trim();
                if (!allowed.has(file + ': ' + line)) found.push(file + ':' + (lc.line + 1) + (where ? ' (' + where + ')' : ' (at load)') + ' ' + line.slice(0, 100));
            }
            if (tsApi.isFunctionLike(n) && (n as tsApi.FunctionLikeDeclaration).body) {
                const name = fnName(n);
                let next: string | null = null, tryNext = false;
                if (iife(n) || (where !== null && where !== '' && syncCallback(n))) { next = where; tryNext = inTry; }
                else if (wanted.has(name)) { next = name; bootSeen.add(file + ' ' + name); }
                tsApi.forEachChild(n, c => walk(c, next, tryNext));
                return;
            }
            if (tsApi.isTryStatement(n)) {
                walk(n.tryBlock, where, true);
                if (n.catchClause) walk(n.catchClause, where, inTry);
                if (n.finallyBlock) walk(n.finallyBlock, where, inTry);
                return;
            }
            tsApi.forEachChild(n, c => walk(c, where, inTry));
        };
        walk(sf, '', false);
    }
    const missing = bootFns.filter(b => !bootSeen.has(b[0] + ' ' + b[1])).map(b => b.join(' '));
    assert.deepEqual(missing, [], 'blocked storage: the boot functions are found in their files');
    assert.deepEqual(found, [], 'blocked storage: storage read or written at load / in a boot step outside a try block (SecurityError when blocked)');

    /* 2. the runs */
    const secErr = () => { const e = new Error('The operation is insecure.'); e.name = 'SecurityError'; return e; };
    /* a do-anything stand-in: every property and call gives itself, as text it is '' (not a promise) */
    const anyFn = function () { return undefined; };
    const any: unknown = new Proxy(anyFn, {
        get: (_t, k) => k === Symbol.toPrimitive ? () => '' : (k === 'then' || k === Symbol.iterator || k === 'prototype') ? undefined : k === 'length' ? 0 : any,
        apply: () => any, construct: () => any as object, set: () => true
    });
    const builtins = new Set(['undefined', 'NaN', 'Infinity', 'JSON', 'Math', 'Object', 'Array', 'String', 'Number', 'Boolean', 'RegExp', 'Date',
        'Error', 'TypeError', 'Map', 'Set', 'WeakMap', 'WeakSet', 'Promise', 'Symbol', 'parseInt', 'parseFloat', 'isFinite', 'isNaN',
        'encodeURIComponent', 'decodeURIComponent', 'Reflect', 'Uint8Array', 'ArrayBuffer', 'DataView']);
    type Scope = Record<string | symbol, unknown>;
    const scopeFor = (blocked: boolean, ns: boolean, extra: Record<string, unknown>): Scope => {
        const store = new Map<string, string>();
        const st = { getItem: (k: string) => (store.has(k) ? store.get(k)! : null), setItem: (k: string, v: unknown) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); } };
        const own: Scope = { console: { log() { }, warn() { }, error() { }, debug() { }, info() { } }, setTimeout: () => 0, setInterval: () => 0,
            clearTimeout() { }, clearInterval() { }, LM: {} };
        for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(own, k, { get: () => { if (blocked) throw secErr(); return st; }, enumerable: true });
        /* window.lmUtil of the real utils/_namespace.js over the same storage, or none: a loader that can run the
         * file before utils/_namespace.js (engine/ogario.v4.js, ogario.v4.master.js; the retired LMexpress.sniff3.js did too) */
        if (ns) testHelpers.loadNamespace(vm.createContext({ window: own }));
        else own['lmUtil'] = undefined;
        Object.assign(own, extra);
        const scope = new Proxy(own, {
            has: () => true,
            get: (t, k) => k === Symbol.unscopables ? undefined : k in t ? t[k] : typeof k === 'string' && builtins.has(k) ? (globalThis as Scope)[k] :
                typeof k === 'string' && /(Loaded|Done)$/.test(k) ? undefined : any,
            set: (t, k, v) => { t[k] = v; return true; }
        });
        own['window'] = own['self'] = own['globalThis'] = scope;
        return scope;
    };
    const js = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
    /* a script run in the scope (its `this` too), then the step on what it defined */
    const run = (scope: Scope, code: string) => (new Function('scope', 'with (scope) {\n' + code + '\n}') as (this: Scope, s: Scope) => unknown).call(scope, scope);
    const method = (rel: string, head: string) => '({' + testHelpers.needBlock(js(rel), head, rel).trim() + '})';
    /* [name, step, extra globals, alone: the files can run before utils/_namespace.js, so also without window.lmUtil] */
    const steps: Array<[string, (s: Scope) => void, Record<string, unknown>, boolean]> = [
        ['standby-server.js at load', (s) => { run(s, js('LMexpress/standby-server.js')); assert.equal(s['recovery'], true); },
            { recovery: undefined, wsinjected: undefined, WebSocket: function WebSocket() { }, FingerprintJS: { sources: {}, load: () => Promise.resolve({ get: () => Promise.resolve({ visitorId: 'fp-1' }) }) } }, true],
        ['master-config.js at load', (s) => { run(s, js('LMexpress/engine/master/master-config.js')); assert.equal((s['EnvConfig'] as Record<string, unknown>)['master_url'], null); }, {}, true],
        ['agar-actions.js at load', (s) => { run(s, js('LMexpress/engine/core/agar-config/agar-actions.js')); assert.equal(s['agarversion'], 'v15/10935/'); }, { XMLHttpRequest: undefined }, true],
        ['cell-model.js at load', (s) => { run(s, js('LMexpress/engine/core/world/cell-model.js')); assert.equal(s['_lmCore_cell_model'], true); }, {}, true],
        ['premium.js at load', (s) => { run(s, js('LMexpress/modules/boot/premium.js')); assert.equal(s['proLicenceUID'], null); }, {}, false],
        ['master getClientVersion, getRegionCode, checkRegion', (s) => {
            for (const m of ['getClientVersion', 'getRegionCode', 'checkRegion']) {
                const o = run(s, 'return ' + method('LMexpress/engine/master/master-client.js', '        ' + m + '() {')) as Record<string, () => void>;
                o[m]!.call(any);
            }
        }, {}, true],
        ['application.getDefaultSettings', (s) => { (run(s, 'return ' + method('LMexpress/engine/core/app/app-menu-panels.js', '        getDefaultSettings() {')) as { getDefaultSettings(): void }).getDefaultSettings.call(any); }, {}, true],
        ['first connect: _lmConnAfterSocket', (s) => {
            const t: Record<string, unknown> = { replayfunctions() { } };
            (run(s, 'return ' + method('LMexpress/engine/core/world/ws-client.js', '        _lmConnAfterSocket(masterNow) {')) as { _lmConnAfterSocket(m: boolean): void })._lmConnAfterSocket.call(t, false);
            assert.equal(t['totalPlayerMass'], 0);
        }, {}, true],
        ['setGUIEvents, repeatSendingSpecialSkins', (s) => {
            run(s, testHelpers.needBlock(js('LMexpress/engine/core/ui/gui-context-chat.js'), 'function setGUIEvents() {', 'gui-context-chat.js') + '\nsetGUIEvents();');
            run(s, testHelpers.needBlock(js('LMexpress/engine/core/ui/team-panels.js'), 'function repeatSendingSpecialSkins() {', 'team-panels.js') + '\nrepeatSendingSpecialSkins();');
        }, { bots: {}, _lmBotsClampAmount: (v: unknown) => v }, true],
        ['Expanding Land login: updateUserInfo, updateUserSettings', (s) => {
            const u = run(s, 'return ' + method('LMexpress/engine/core/account/user-info.js', '        updateUserInfo(i) {')) as { updateUserInfo(i: unknown): void };
            u.updateUserInfo.call(any, { level: 3, xp: 10, displayName: 'Jim Boy', userId: 'discord$abc' });
            const us = run(s, 'return ' + method('LMexpress/engine/core/account/user-settings.js', '        updateUserSettings(s) {')) as { updateUserSettings(a: unknown): void };
            us.updateUserSettings.call(any, [{ key: 1, valueString: 'skin_empty' }]);
        }, { agarioProfileName: 'Jim Boy', _lmSkinEquipId: null, _lmSkinEquipTime: 0 }, true],
        ['startLM: adminstuff, initializeLM (buildDom, bindEvents, triggerLMbtns)', (s) => {
            for (const f of ['admin/admin.js', 'boot/dom-setup.js', 'boot/event-bindings.js', 'boot/init.js']) run(s, js('LMexpress/modules/' + f));
            /* LM.admin.adminStuff: admin.js sets window.adminstuff only when no function is there, and the
             * scope's stand-in for a missing global is one (s.adminstuff ran the stand-in, not adminstuff) */
            ((s['LM'] as { admin: { adminStuff(): void } }).admin.adminStuff)();
            ((s['LM'] as { boot: { initializeLM(v: string): void } }).boot.initializeLM)('3.7');
        }, {}, false],
        ['voice chat (run without utils/_namespace.js)', (s) => {
            run(s, js('LMexpress/modules/voice/voice-chat.js'));
            ((s['LM'] as { voice: { init(): void } }).voice.init)();
        }, { document: new Proxy({}, { get: (_t, k) => k === 'getElementById' ? (id: string) => (id === 'voice-prefix' ? null : any) : any }) }, true]
    ];
    let runs = 0;
    for (const [name, step, extra, alone] of steps) {
        for (const ns of alone ? [true, false] : [true]) {
            for (const blocked of [false, true]) {
                runs++;
                try { step(scopeFor(blocked, ns, extra)); }
                catch (e) { assert.fail('blocked storage: ' + name + ' with ' + (blocked ? 'the storage blocked' : 'an empty storage') + (ns ? '' : ', no window.lmUtil') + ': ' + String((e as Error).stack || e)); }
            }
        }
    }
    /* 3. what runs later: the page handlers these files bind (a click, a key, a blur) that touch storage, the
     * Discord webhook fields and the shop window's open and its Erase button, with the storage blocked. None
     * lets a SecurityError out: it stopped the rest of the handler (the Play click's window.lastIP, the reserved
     * nick notice, the Discord SIP load, the effect erase sent to the server) and, from a jQuery handler, the
     * event's other handlers. Every function given to the page stand-in ($, document) is kept; the ones whose
     * text names the storage or lmUtil are called once (other errors of the stand-ins are not counted). */
    const caught: Array<(...a: unknown[]) => unknown> = [];
    const recFn = function () { return undefined; };
    const rec: unknown = new Proxy(recFn, {
        get: (_t, k) => k === Symbol.toPrimitive ? () => '' : (k === 'then' || k === Symbol.iterator || k === 'prototype') ? undefined : k === 'length' ? 0 : rec,
        apply: (_t, _self, args: unknown[]) => { for (const a of args) if (typeof a === 'function') caught.push(a as (...a: unknown[]) => unknown); return rec; },
        construct: () => rec as object, set: () => true
    });
    const later: Array<[string, (s: Scope) => number]> = [
        ['the startLM handlers (admin.js, dom-setup.js, event-bindings.js)', (s) => {
            for (const f of ['admin/admin.js', 'boot/dom-setup.js', 'boot/event-bindings.js', 'boot/init.js']) run(s, js('LMexpress/modules/' + f));
            ((s['LM'] as { admin: { adminStuff(): void } }).admin.adminStuff)();
            ((s['LM'] as { boot: { initializeLM(v: string): void } }).boot.initializeLM)('3.7');
            return 0;
        }],
        ['the Bots panel handlers (gui-context-chat.js setGUIEvents)', (s) => {
            run(s, testHelpers.needBlock(js('LMexpress/engine/core/ui/gui-context-chat.js'), 'function setGUIEvents() {', 'gui-context-chat.js') + '\nsetGUIEvents();');
            return 0;
        }],
        ['the Discord webhook fields (chat-emphasis.js)', (s) => {
            run(s, js('LMexpress/modules/chat/chat-emphasis.js'));
            const set = (s['LM'] as { chat: { setDiscordWebhook(n: number): void } }).chat.setDiscordWebhook;
            set(1); set(2);
            return 2;
        }],
        ['the shop window open and its buttons (shopscript.js)', (s) => { run(s, js('LMexpress/shop/shopscript.js') + '\nstartSpecialEffectSkin();'); return 1; }]
    ];
    let laterRuns = 0;
    for (const [name, step] of later) {
        caught.length = 0;
        const s = scopeFor(true, true, { bots: {}, _lmBotsClampAmount: (v: unknown) => v, $: rec, jQuery: rec, document: rec });
        let n: number;
        try { n = step(s); }
        catch (e) { assert.fail('blocked storage: ' + name + ' (binding) with the storage blocked: ' + String((e as Error).stack || e)); }
        const handlers = caught.filter(f => /localStorage|sessionStorage|lmUtil/.test(Function.prototype.toString.call(f)));
        for (const f of handlers) {
            try { f.call(rec, rec); }
            catch (e) {
                if ((e as Error | null)?.name === 'SecurityError') assert.fail('blocked storage: ' + name + ': a handler let the SecurityError out: ' + String((e as Error).stack || e) + '\n' + Function.prototype.toString.call(f).slice(0, 300));
            }
        }
        assert(n + handlers.length > 0, 'blocked storage: ' + name + ': no storage handler found');
        laterRuns += n + handlers.length;
    }
    console.log('ok blocked storage (SecurityError): ' + scripts.size + ' page scripts read no storage at load outside a try block; ' + steps.length +
        ' load and boot steps up to the first connect run with the storage blocked as with an empty one (' + runs +
        ' runs; the files that can load before utils/_namespace.js also without window.lmUtil); ' + laterRuns +
        ' later handlers and actions (startLM and Bots panel handlers, Discord webhook fields, shop window) let no SecurityError out');
}

/* #233 first load: the core bundle of play.html (developers/tools/build-core-bundle.js) and its fallback
 * (LMexpress/modules/boot/inline/core-bundle-fallback.ts). A file of the bundle ends before a module whose top-level
 * name an earlier module of it mentions (hoisting would show that name early); the fallback writes the modules'
 * own tags only for a missing tail of the bundle, only while the page is parsed. */
/* #253 workstream G: the explicit module pilot (utils/css-color.ts has export declarations, developers/REPOSITORY.md
 * "Explicit module sources"). Its public URL still serves one classic script: the module's helpers stay private
 * (no new global name), the facade sets the same LM.utils fields and window aliases as before, a second load
 * keeps the first one's functions, and a module source the manifest does not mark, or one with a runtime
 * import, is refused (a classic script has no loader for it). */
function verifyExplicitModulePilot(): void {
    const ts = sourceAst.loadCompiler();
    const rel = 'LMexpress/modules/utils/css-color.ts';
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    const emitted = compileClassic(ts, src, rel);
    const committed = fs.readFileSync(path.join(root, 'LMexpress/modules/utils/css-color.js'), 'utf8').replace(/\r\n/g, '\n');
    assert(committed.endsWith(emitted), 'css-color.js is the classic emit of its module source');
    assert(!/^\s*(?:export|import)\b/m.test(emitted), 'css-color.js has no export or import statement');
    const ctx: Record<string, unknown> = {};
    ctx['window'] = ctx;
    const before = new Set(Object.keys(ctx));
    vm.runInNewContext(committed, ctx, { filename: 'css-color.js' });
    assert.deepEqual(Object.keys(ctx).filter(k => !before.has(k)).sort(), ['LM', '_lmCssColor', '_lmCssColorLoaded', '_lmxCssUrl'], 'css-color.js adds only its facade globals');
    const utils = (ctx['LM'] as { utils: Record<string, (...a: unknown[]) => unknown> }).utils;
    assert.deepEqual(Object.keys(utils).sort(), ['cssColor', 'cssUrl', 'hexToRgb', 'hexToRgba', 'luminance', 'parseHex3or6', 'rgbLuminance']);
    assert.equal(ctx['_lmCssColor'], utils['cssColor']);
    assert.equal(ctx['_lmxCssUrl'], utils['cssUrl']);
    assert.equal(utils['cssColor']!('red;}<x>'), 'redx');
    assert.equal(utils['cssUrl']!('a b"(c)'), 'abc');
    assert.equal(utils['hexToRgb']!(0xff00aa), 'rgb(255,0,170)');
    assert.equal(utils['hexToRgb']!('0xFF00AA'), 'rgb(255,0,170)');
    assert.equal(utils['hexToRgba']!(0x102030, 0), 'rgba(16,32,48,0)');
    assert.equal(utils['hexToRgba']!('zz'), 'rgba(0,0,0,1)');
    assert.equal(JSON.stringify(utils['parseHex3or6']!('#abc')), '[170,187,204]');
    assert.equal(utils['parseHex3or6']!('#abcd'), null);
    assert.equal(utils['luminance']!('#ffffff'), 1);
    assert.equal(utils['luminance']!('nope'), 0);
    const first = utils['cssColor'];
    vm.runInNewContext(committed, ctx, { filename: 'css-color.js' });
    assert.equal(utils['cssColor'], first, 'a second css-color.js load keeps the first one\'s functions');
    assert.throws(() => compileClassic(ts, 'export function a(): number { return 1; }\n', 'LMexpress/modules/utils/object.ts'), /phase 1 requires a classic script/, 'an unmarked module source is refused');
    assert.throws(() => compileClassic(ts, "import { b } from './b';\nexport function a(): number { return b; }\n", rel), /runtime import/, 'a runtime import is refused');
    assert.throws(() => compileClassic(ts, 'export default 1;\n', rel), /export default/, 'export default is refused');
    const typeOnly = compileClassic(ts, "import type { B } from './b';\nexport type { B };\nexport const a: B | number = 1;\nwindow.name = String(a);\n", rel);
    assert(!/\b(?:import|export)\b/.test(typeOnly) && /^\(function \(\) \{\n'use strict';\n/m.test(typeOnly) && typeOnly.endsWith('})();\n'), 'type-only imports and exports go, the body is one strict function');
    console.log('ok explicit module pilot (utils/css-color.ts: classic emit, facade globals only, refusals)');
}

function verifyCoreBundle(): void {
    const bundle = require('../tools/build-core-bundle.js') as {
        plan(ts: typeof tsApi, read: (rel: string) => string): Array<{ kind: string; modules: Array<{ path: string }> }>;
    };
    const ts = sourceAst.loadCompiler();
    const files = (mods: Record<string, string>): string[][] => {
        const engine = '/* lm-core-modules:begin */\n' + Object.keys(mods).map((p, i) => "        ['_lmCore_m" + i + "', '" + p + "'],").join('\n') + '\n/* lm-core-modules:end */';
        const read = (rel: string): string => rel === 'LMexpress/engine/ogario.v4.ts' ? engine : (mods[rel.replace('LMexpress/engine/core/', '')] ?? '');
        return bundle.plan(ts, read).map(p => [p.kind].concat(p.modules.map(m => m.path)));
    };
    /* no later name mentioned: one file */
    assert.deepEqual(files({ 'a/a.js': 'var a = 1;', 'b/b.js': 'function b() { return a; }', 'c/c.js': 'var c = b;' }), [['bundle', 'a/a.js', 'b/b.js', 'c/c.js']]);
    /* typeof of a later function: the declaring module starts the next file (with separate tags typeof is 'undefined') */
    assert.deepEqual(files({ 'a/a.js': 'var x = typeof later;', 'b/b.js': 'var y = 1;', 'c/c.js': 'function later() { }' }), [['bundle', 'a/a.js', 'b/b.js'], ['bundle', 'c/c.js']]);
    /* a later let or class mentioned at all (its dead zone); a later var only as a string or inside a try block */
    assert.deepEqual(files({ 'a/a.js': 'function f() { return window.L; }', 'b/b.js': 'let L = 1;' }), [['bundle', 'a/a.js'], ['bundle', 'b/b.js']]);
    assert.deepEqual(files({ 'a/a.js': 'var q = window.v;', 'b/b.js': 'var v = 2;' }), [['bundle', 'a/a.js', 'b/b.js']]);
    assert.deepEqual(files({ 'a/a.js': "var q = 'v' in window;", 'b/b.js': 'var v = 2;' }), [['bundle', 'a/a.js'], ['bundle', 'b/b.js']]);
    assert.deepEqual(files({ 'a/a.js': 'try { v; } catch (e) { }', 'b/b.js': 'var v = 2;' }), [['bundle', 'a/a.js'], ['bundle', 'b/b.js']]);
    /* one cut covers several needs; document.currentScript only last; a top-level "use strict" is refused */
    assert.deepEqual(files({ 'a/a.js': 'f1; f2;', 'b/b.js': 'function f1() { }', 'c/c.js': 'function f2() { }' }), [['bundle', 'a/a.js'], ['bundle', 'b/b.js', 'c/c.js']]);
    assert.deepEqual(files({ 'a/a.js': 'var a;', 'b/b.js': 'var s = document.currentScript;' }), [['bundle', 'a/a.js'], ['single', 'b/b.js']]);
    assert.throws(() => files({ 'a/a.js': "'use strict';\nvar a;" }), /use strict/);
    /* the page: bundle files in the MODULES order, each optional, feature-loaders.js after the fallback */
    const page = fs.readFileSync(path.join(root, 'play.html'), 'utf8');
    const region = page.slice(page.indexOf('<!-- lm-core-bundle:start -->'), page.indexOf('<!-- lm-core-bundle:end -->'));
    const tags = [...region.matchAll(/<script src="([^"]+)"([^>]*)><\/script>/g)];
    assert(tags.length > 1 && tags.every(t => /\/LMexpress\/engine\/bundle\/core-\d\d\.js$/.test(t[1] || '') && /\sdata-optional\b/.test(t[2] || '') && /\sdata-lm-core="/.test(t[2] || '')), 'play.html core bundle tags');
    const after = page.slice(page.indexOf('<!-- lm-core-bundle:end -->'));
    assert(after.indexOf('<!-- lm-startup-core-bundle-fallback:start -->') >= 0 && after.indexOf('<!-- lm-startup-core-bundle-fallback:start -->') < after.indexOf('/LMexpress/engine/core/loader/feature-loaders.js"'), 'the fallback runs before feature-loaders.js');
    /* every preload is a module LMexpress.js adds, with the URL L.add makes (its folder + modules/ + path, no query) */
    assert(!/\?v=/.test(region), 'play.html core bundle region: no ?v= (owner rule 2026-12-16)');
    const ver = '';
    const lmx = fs.readFileSync(path.join(root, 'LMexpress/LMexpress.ts'), 'utf8');
    const listed = new Set([...((/var MODULES[^=]*=\s*\[([\s\S]*?)\];/.exec(lmx) || [])[1] || '').matchAll(/'([a-z0-9_/-]+\.js)'/g)].map(m => 'https://www.legendmod.ml/LMexpress/modules/' + m[1] + ver));
    const preloads = [...region.matchAll(/<link rel="preload" as="script" href="([^"]+)">/g)].map(m => m[1] || '');
    assert(preloads.length > 40 && preloads.every(u => listed.has(u)), 'play.html module preloads match LMexpress.js MODULES');
    /* the fallback, run as the page runs it */
    const fallback = fs.readFileSync(path.join(root, 'LMexpress/modules/boot/inline/core-bundle-fallback.js'), 'utf8');
    const run = (set: string[], readyState: string): string => {
        let written = '';
        const scripts = [
            { src: 'https://www.legendmod.ml/LMexpress/engine/bundle/core-01.js', getAttribute: () => 'f_a:x/a.js f_b:x/b.js' },
            { src: 'https://www.legendmod.ml/LMexpress/engine/bundle/core-02.js', getAttribute: () => 'f_c:y/c.js' }
        ];
        const ran: Record<string, boolean> = {};
        for (const f of set) ran[f] = true;
        const win = { _lmCoreBundleRan: ran };
        const ctx = vm.createContext({ window: win, document: { readyState, querySelectorAll: () => scripts, write: (h: string) => { written += h; } } });
        vm.runInContext(fallback, ctx);
        return written;
    };
    const tag = (p: string): string => '<script src="https://www.legendmod.ml/LMexpress/engine/core/' + p + '" charset="utf-8"></script>';
    assert.equal(run(['core-01.js', 'core-02.js'], 'loading'), '', 'every file started: nothing written (a module that failed inside one is not run twice)');
    assert.equal(run([], 'loading'), tag('x/a.js') + tag('x/b.js') + tag('y/c.js'), 'no bundle file started: every module written in order');
    assert.equal(run(['core-01.js'], 'loading'), tag('y/c.js'), 'the last file never started: only its modules');
    assert.equal(run(['core-02.js'], 'loading'), '', 'a file started after a missing one: nothing written (feature-loaders.js reports the missing modules)');
    assert.equal(run([], 'interactive'), '', 'the page is no longer parsed (the ordered runner): nothing written');
    /* each bundle file starts by marking itself started */
    for (const t of tags) {
        const name = (/\/bundle\/(core-\d\d\.js)$/.exec(t[1] || '') || [])[1] || '';
        const first = fs.readFileSync(path.join(root, 'LMexpress/engine/bundle', name), 'utf8').split('\n')[1] || '';
        assert(first.startsWith('window._lmCoreBundleRan=window._lmCoreBundleRan||{};window._lmCoreBundleRan["' + name + '"]=true;') || first.startsWith('window._lmCoreBundleRan = window._lmCoreBundleRan || {}; window._lmCoreBundleRan["' + name + '"] = true;'), name + ' marks itself started first: ' + first.slice(0, 120));
    }
    console.log('ok core bundle: hoisting cuts (7 fixtures), use strict refused, ' + tags.length + ' optional bundle files before the fallback and feature-loaders.js, ' + preloads.length + ' module preloads = LMexpress.js MODULES, fallback (5 cases)');
}
async function verifyServiceWorkerRetirement(): Promise<void> {
    // WEB-032: retire-old-service-worker recovers at most once when actively controlled by legacy SW and unhealthy
    const retireCode = inlineFixture.requiredInline(inlineFixture.readInlineFixtures(root, 'play.html', fs.readFileSync(path.join(root, 'play.html'), 'utf8')), 'lm-startup-retire-old-service-worker').code;
    const runRetire = async (opts: { ctrlUrl?: string; regs: string[]; ready?: boolean; priorReload?: boolean }) => {
        const unreg: string[] = [];
        const deleted: string[] = [];
        let reloads = 0;
        const ss: Record<string, string> = opts.priorReload ? { 'lmx-legacy-sw-reloaded': '1' } : {};
        const loadListeners: Array<() => void> = [];
        const ctx = {
            setTimeout: (fn: () => void) => { fn(); return 1; },
            addEventListener: (t: string, fn: () => void) => { if (t === 'load') loadListeners.push(fn); },
            location: { origin: 'https://www.legendmod.ml', reload: () => { reloads++; } },
            sessionStorage: { getItem: (k: string) => ss[k] ?? null, setItem: (k: string, v: string) => { ss[k] = v; } },
            _lmBootStatus: opts.ready ? { stage: 'ready', menuPresent: true } : { stage: 'loading', menuPresent: false },
            navigator: {
                serviceWorker: {
                    controller: opts.ctrlUrl ? { scriptURL: opts.ctrlUrl } : null,
                    getRegistrations: () => Promise.resolve(opts.regs.map(u => ({
                        active: { scriptURL: u },
                        unregister: () => { unreg.push(u); return Promise.resolve(true); }
                    })))
                }
            },
            caches: { delete: (name: string) => { deleted.push(name); return Promise.resolve(true); } }
        } as Record<string, unknown>;
        ctx['window'] = ctx;
        vm.runInNewContext(retireCode, ctx);
        for (const fn of loadListeners) fn();
        await new Promise(r => setImmediate(r));
        await new Promise(r => setImmediate(r));
        return { unreg, deleted, reloads, ss };
    };
    const r1 = await runRetire({ ctrlUrl: 'https://www.legendmod.ml/sw.js', regs: ['https://www.legendmod.ml/sw.js', 'https://www.legendmod.ml/other-sw.js'] });
    assert.deepEqual(r1.unreg, ['https://www.legendmod.ml/sw.js']);
    assert.deepEqual(r1.deleted, ['legendmod-v1', 'lm-static-v1']);
    assert.equal(r1.reloads, 1, 'WEB-032: single recovery reload when legacy SW controls broken boot');
    assert.equal(r1.ss['lmx-legacy-sw-reloaded'], '1');
    const r2 = await runRetire({ ctrlUrl: 'https://www.legendmod.ml/sw.js', regs: ['https://www.legendmod.ml/sw.js'], priorReload: true });
    assert.equal(r2.reloads, 0, 'WEB-032: never reloads twice (no loop)');
    const r3 = await runRetire({ ctrlUrl: 'https://www.legendmod.ml/sw.js', regs: ['https://www.legendmod.ml/sw.js'], ready: true });
    assert.equal(r3.reloads, 0, 'WEB-032: healthy ready session is not disrupted by reload');
    console.log('ok WEB-032: legacy SW retirement scoped unregister and bounded single reload');
}

function verifySentryInit(): void {
    const page = fs.readFileSync(path.join(root, 'play.html'), 'utf8');
    const code = inlineFixture.requiredInline(inlineFixture.readInlineFixtures(root, 'play.html', page), 'lm-startup-sentry-init').code;
    assert(!/<script\b[^>]*id="lm-sentry"[^>]*\bonload=/i.test(page), 'Sentry script uses load listener instead of inline onload attribute');
    function runCase(opts: { preloaded?: boolean; existingClient?: boolean; host?: string; throwOnInit?: boolean }) {
        const initCalls: Record<string, unknown>[] = [];
        const listeners: Array<() => void> = [];
        const listenerOpts: Array<{ ev: string; once: boolean }> = [];
        const sdk = {
            getClient: () => (opts.existingClient ? { active: true } : undefined),
            browserTracingIntegration: () => ({ name: 'BrowserTracing' }),
            init: (cfg: Record<string, unknown>) => {
                if (opts.throwOnInit) throw new Error('sentry init blocked');
                initCalls.push(cfg);
            }
        };
        const ctx: Record<string, unknown> = {
            location: { hostname: opts.host || 'www.legendmod.ml', origin: 'https://' + (opts.host || 'www.legendmod.ml'), pathname: '/play.html' },
            document: {
                getElementById: (id: string) => id === 'lm-sentry' ? {
                    addEventListener: (ev: string, fn: () => void, optsArg?: { once?: boolean }) => {
                        listenerOpts.push({ ev, once: !!(optsArg && optsArg.once) });
                        listeners.push(fn);
                    }
                } : null
            }
        };
        if (opts.preloaded) ctx['Sentry'] = sdk;
        ctx['window'] = ctx;
        vm.runInNewContext(code, ctx);
        return { ctx, sdk, initCalls, listeners, listenerOpts };
    }
    /* Async load attaches load listener without throwing before Sentry arrives */
    const asyncRun = runCase({});
    assert.equal(asyncRun.initCalls.length, 0);
    assert.equal(asyncRun.listeners.length, 1);
    assert.deepEqual(asyncRun.listenerOpts, [{ ev: 'load', once: true }]);
    asyncRun.ctx['Sentry'] = asyncRun.sdk;
    asyncRun.listeners[0]!();
    assert.equal(asyncRun.initCalls.length, 1);
    const prodCfg = asyncRun.initCalls[0]!;
    assert.equal(prodCfg['environment'], 'production');
    assert.equal(prodCfg['sendDefaultPii'], false);
    assert.equal(prodCfg['maxBreadcrumbs'], 0);
    assert.equal(JSON.stringify(prodCfg['tracePropagationTargets']), '[]');
    assert.equal(prodCfg['tracesSampleRate'], 0.05);
    const beforeSend = prodCfg['beforeSend'] as (ev: { request?: { url?: string; headers?: unknown } }) => { request?: { url?: string; headers?: unknown } };
    const scrubbed = beforeSend({ request: { url: 'https://www.legendmod.ml/play.html?token=secret', headers: { Cookie: 'a=1' } } });
    assert.equal(JSON.stringify(scrubbed.request), JSON.stringify({ url: 'https://www.legendmod.ml/play.html' }));
    /* Release and lm.loaded tag are read at send time from window.OgVer (set by the engine core after this script) */
    const sendEv = beforeSend as (ev: Record<string, unknown>) => { release?: string; tags?: Record<string, string> };
    const early = sendEv({});
    assert.equal(early.release, undefined, 'no release before the core has set OgVer');
    assert.equal(early.tags && early.tags['lm.loaded'], 'no');
    asyncRun.ctx['OgVer'] = 3.711;
    const late = sendEv({ tags: { other: 'kept' } });
    assert.equal(late.release, 'legend-mod@3.711');
    assert.equal(late.tags && late.tags['lm.loaded'], 'yes');
    assert.equal(late.tags && late.tags['other'], 'kept');
    /* Only Legend Mod's own scripts are reported: agar.io, Miniclip and other sites' frames are filtered out */
    const allow = prodCfg['allowUrls'] as Array<string | RegExp>;
    const allowed = (u: string) => allow.some(p => typeof p === 'string' ? u.indexOf(p) === 0 : p.test(u));
    assert(allowed('https://www.legendmod.ml/LMexpress/engine/master/master-oauth.js'));
    assert(allowed('https://jimboy3100.github.io/LMexpress/modules/i18n/i18n-bridge.js'));
    assert(!allowed('https://agar.io/mc/agario.js'), 'agar.io frames are not ours');
    assert(!allowed('https://cdn.agartool.io/13.04/x.js'), 'AgarTool frames are not ours');
    assert(!allowed('https://www.legendmod.ml.evil.example/x.js'), 'look-alike hosts are not ours');
    /* Already-loaded cache path initializes immediately on localhost with development sample rate, and never double-inits */
    const cachedRun = runCase({ preloaded: true, host: 'localhost' });
    assert.equal(cachedRun.initCalls.length, 1);
    assert.equal(cachedRun.initCalls[0]!['environment'], 'development');
    assert.equal(cachedRun.initCalls[0]!['tracesSampleRate'], 1);
    const localAllow = cachedRun.initCalls[0]!['allowUrls'] as Array<string | RegExp>;
    assert(localAllow.indexOf('https://localhost/') >= 0, 'a local test server reports its own scripts');
    const skipExisting = runCase({ preloaded: true, existingClient: true });
    assert.equal(skipExisting.initCalls.length, 0);
    /* Throwing Sentry.init does not disrupt startup */
    runCase({ preloaded: true, throwOnInit: true });
    console.log('ok play.html: Sentry optional initialization via listener and preloaded fallback');
}

if (require.main === module) {
    verifyUpdateNotice();
    verifyScriptPolicy();
    verifyBootBarrier();
    verifyStartupLanguageRegions();
    verifyStartupModeRegions();
    verifyStartupCoordination();
    verifyAutoJoinLifecycle();
    verifyServerKey();
    verifyServerSearch();
    verifyHudToggles();
    verifyMenuBackground();
    verifyRegistrations();
    verifyCoreBundle();
    verifyExplicitModulePilot();
    verifyLoaderSources();
    verifyUserscriptConnect();
verifyUserscriptUpdateCheck();
verifyUserscriptStarter();
verifyUserscriptFirstRunLate();
    verifyOrderedRunnerPreload();
    verifyP2pHelper();
    verifyExtensionFreshPage();
    verifyUserscriptBatch3a();
    verifyModAnniversary();
    verifyCloseWindowKey();
    verifyBlockedStorage();
    verifyLabFollowsPlugin();
    verifyFeatureScope();
    verifySentryInit();
    let asyncChecksSettled = false;
    /* a check whose promise never settles drains the event loop and would exit 0 without its asserts */
    process.on('exit', () => {
        if (!asyncChecksSettled) { console.error('FAIL loader-contract: the async checks never settled'); process.exitCode = 1; }
    });
    verifyPhoneLoader().then(verifyLoaders).then(verifyLazy).then(verifyModInfoPractice).then(verifyBootHardening).then(verifyUserscriptPluginLifecycle).then(verifyLoaderUserscriptSecurity).then(verifyUserscriptBatch3b).then(() => vanillaCoreRecovery).then(verifyServiceWorkerRetirement).catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => { asyncChecksSettled = true; });
    verify(fs.readFileSync(path.join(root, 'play.html'), 'utf8'), 'play.html');
}
export = verify;