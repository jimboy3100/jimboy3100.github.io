/* Original Legend Mod extras, with the real code of extras/legendhelper.js, LMexpress/LMexpress.js
 * and ogario/ogario.v4.js: the Mod Info templates (six one-click looks that keep the player's
 * profiles, hotkeys and chat commands), the Dying Light expansion (window.LMDyingLight: turned on
 * and off without a reload, its switch the setting dyingLight), the nick easter eggs EasterEgg1/2/3
 * and the Facebook bubble tracker option. node developers/tests/legacyextras.js */
'use strict';
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import sourcePaths = require('./lib/source-paths');
const { readSource: _lmReadSource, readEveryModule } = sourcePaths;

const root = path.join(__dirname, '..', '..');
const rd = (f: string) => _lmReadSource(f).replace(/\r\n/g, '\n');
const main = rd('ogario/ogario.v4.js'), lmx = rd('LMexpress/LMexpress.js'), helper = rd('extras/legendhelper.js');
/* "no X" checks: every module, the feature-loaded ones too (lmx, the bundle, leaves them out) */
const allMods = readEveryModule();
const cutIn = (src: string, a: string, b: string): string => {
    const i = src.indexOf(a), j = src.indexOf(b, i + a.length);
    if (i < 0 || j < 0) throw new Error('not found: ' + a);
    return src.slice(i, j);
};
let fail = 0;
const check = (n: string, c: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };
/* the page's feature loader (window._lmLoader with load) as feature-loaders.js installs it */
const fl = rd('LMexpress/engine/core/loader/feature-loaders.js');
const loaderText = '(function () {\n' + fl.slice(fl.indexOf('    /* lm-loader bootstrap (begin)'), fl.indexOf('    var v = function')) + '})();\n';

/* a tiny jQuery stand-in: records html(), clicks, appended scripts and values */
function makeDom() {
    const log = { html: {} as Record<string, string>, clicks: [] as string[], scripts: [] as string[], vals: {} as Record<string, string>, toasts: [] as string[] };
    const els: Record<string, { value: string }> = { 'import-settings': { value: '' } };
    const $ = (sel: string) => {
        const api = {
            html: (h: string) => { log.html[sel] = h; return api; },
            click: () => { log.clicks.push(sel); return api; },
            attr: () => api, css: () => api, text: () => api,
            append: (s: { src: string }) => { log.scripts.push(s.src); return api; },
            val: (v?: string) => { if (v === undefined) return log.vals[sel]; log.vals[sel] = v; return api; }
        };
        return api;
    };
    const document = { getElementById: (id: string) => els[id] || null, createElement: () => ({}), head: { appendChild: (s: { src: string }) => { log.scripts.push(s.src); return s; } } };
    const toastr = { info: (m: string) => { log.toasts.push(m); return { css: () => { } }; } };
    return { log, els, $, document, toastr };
}

/* ═══ Mod Info templates ═══ */
{
    const d = makeDom();
    const ctx = {
        $: d.$, document: d.document, window: { history: { pushState: () => { } }, location: { pathname: '/' }, document: d.document }, toastr: d.toastr,
        _lmHT: (k: string) => k, _lmHTx: (k: string) => k, _lmHelperSrc: () => 'x', languagemod: 1, JSON
    };
    vm.createContext(ctx);
    vm.runInContext('var history = window.history; ' + cutIn(helper, 'function templatesIframe()', '\n/* openbleedmod'), ctx);
    vm.runInContext('templatesIframe()', ctx);
    const page = d.log.html['#Userscriptshud3'] || '';
    const looks = ['agariowhitesettings', 'nosoups', 'vanillabetter', 'galaxysettings', 'legenddefaultsettings', 'vanillalike'];
    check('Templates page offers the six looks', looks.every(f => page.indexOf('onclick="' + f + '()') !== -1));
    check('Templates page shows the Dying Light expansion banner (bound by LMexpress: no inline click, no second #LEGENDAds2)',
        page.indexOf('data-lm-dl="on"') !== -1 && page.indexOf('dyinglight/interface/banner2-950.webp') !== -1 && page.indexOf('LEGENDAds2') === -1 && page.indexOf('onclick="opendyinglight') === -1);
    for (const f of looks) {
        d.els['import-settings'].value = ''; d.log.clicks.length = 0;
        vm.runInContext(f + '()', ctx);
        let o: Record<string, unknown> | null = null;
        try { o = JSON.parse(d.els['import-settings'].value) as Record<string, unknown>; } catch { }
        check(f + ': a settings file is imported (Import clicked)', !!o && d.log.clicks.indexOf('#import-settings-btn') !== -1);
        check(f + ': the profiles, hotkeys and chat commands of the player are kept', !!o && !('ogarioPlayerProfiles' in o) && !('ogarioHotkeys' in o) && !('ogarioCommands' in o));
    }
    {
        /* no import box (settings page not built): nothing happens (it threw on null.value) */
        const box = d.els['import-settings'];
        delete d.els['import-settings']; d.log.clicks.length = 0;
        let threw = false;
        for (const f of looks) { try { vm.runInContext(f + '()', ctx); } catch { threw = true; } }
        d.els['import-settings'] = box;
        check('templates without the import box: no error, nothing imported', !threw && d.log.clicks.length === 0);
    }
    /* removed: Information, Manual templates, Languages (its list, its sync and its once-only toast) */
    check('Mod Info footer: Close, Templates and Discover features (developers/tests/discovery.js) only', helper.indexOf('<button id="TemplatesBtn"') !== -1 &&
        !/Infobtn11|ManualyTemplatesBtn|LanguagesTempBtn|LanguagesTempIframe|manualytemplatesIframe|changeModLanguage2|legendlanguages2|Languagetimesused/.test(helper));
    const lph = rd('languages/LanguagePackHandler.js');
    check('language handler: no Languages page texts and no language changed toast', !/Infobtn11|ManualyTemplatesBtn|LanguagesTempBtn|chooselangtext1|Languagetimesused|Externalletter0c/.test(lph) && /#TemplatesBtn/.test(lph));
    check('LMexpress: no #legendlanguages2 sync', !/legendlanguages2/.test(allMods));
    const en = rd('languages/lm-en.js');
    /* (their old Externalletter* globals stay defined for old scripts, see i18n.js) */
    check('window title Mod Info', /"pack\.modInfoTemplates": "Mod Info",/.test(en));
}

/* ═══ Dying Light expansion and nick easter eggs (LMexpress) ═══ */
{
    const d = makeDom();
    const ctx: Record<string, unknown> = { $: d.$, jQuery: d.$, document: d.document, toastr: d.toastr, esc: (s: unknown) => String(s == null ? '' : s), Premadeletter3: 'egg1', Premadeletter4: 'egg2', Premadeletter5: 'egg3', Premadeletter6: '' };
    ctx.window = ctx;
    vm.createContext(ctx);
    const eb = rd('LMexpress/modules/boot/event-bindings.js');
    vm.runInContext(loaderText + rd('LMexpress/modules/ui/effects.js'), ctx);
    const ebEggsStart = eb.indexOf("            if ($('#nick').val() === 'EasterEgg1') {");
    const ebEggsInput = ebEggsStart >= 0 ? eb.indexOf("$('#nick').on('input'", ebEggsStart) : -1;
    const ebEggsEnd = ebEggsInput >= 0 ? eb.lastIndexOf('\n        });', ebEggsInput) : -1;
    /* the eggs call their loaders through LM.ui (ui/effects.js) with event-bindings.js's callUi() */
    const ebUi = /\n( *)function callUi\(name\) \{[\s\S]*?\n\1\}\n/.exec(eb.replace(/\r\n/g, '\n'));
    const eggs = (ebUi ? ebUi[0] : '') + 'function nickPlay(nick) { $("#nick").val(nick); ' + (ebEggsStart >= 0 && ebEggsEnd > ebEggsStart ? eb.slice(ebEggsStart, ebEggsEnd) : '') + ' }';
    vm.runInContext(eggs, ctx);
    d.log.scripts.length = 0;
    vm.runInContext('nickPlay("EasterEgg1"); nickPlay("EasterEgg1")', ctx);
    check('EasterEgg1: renamed, Play pressed, BleedingMod loaded once', d.log.vals['#nick'] === 'Easter Egg' && d.log.clicks.length === 2 &&
        d.log.scripts.length === 1 && /utils\/BleedingMod\.js\?v=/.test(d.log.scripts[0]));
    d.log.scripts.length = 0;
    vm.runInContext('nickPlay("EasterEgg2")', ctx);
    check('EasterEgg2: rotating pictures loaded', d.log.vals['#nick'] === 'Easter Egg' && /utils\/rotating500images\.js\?v=/.test(d.log.scripts[0]));
    vm.runInContext('nickPlay("EasterEgg3")', ctx);
    check('EasterEgg3: renamed Video with its toast', d.log.vals['#nick'] === 'Video' && /^egg3/.test(d.log.toasts[d.log.toasts.length - 1]));
    d.log.scripts.length = 0; d.log.toasts.length = 0;
    vm.runInContext('nickPlay("Jimboy")', ctx);
    check('another nick: nothing loaded', d.log.scripts.length === 0 && d.log.toasts.length === 0);
    /* the Mod Info window (extras/legendhelper.js) is loaded later: its functions must not replace
     * the egg loaders (a copy there loaded the missing extras/bleedmod.js, with no load-once guard) */
    const d2 = makeDom();
    const ctx2: Record<string, unknown> = { $: d2.$, jQuery: d2.$, document: d2.document, toastr: d2.toastr, esc: (s: unknown) => String(s == null ? '' : s), Premadeletter3: 'egg1', Premadeletter4: 'egg2', Premadeletter5: 'egg3', Premadeletter6: '' };
    ctx2.window = ctx2;
    vm.createContext(ctx2);
    vm.runInContext(loaderText + rd('LMexpress/modules/ui/effects.js'), ctx2);
    vm.runInContext(eggs, ctx2);
    vm.runInContext(cutIn(helper, 'function templatesIframe()', '\n/* openbleedmod'), ctx2);
    vm.runInContext('nickPlay("EasterEgg1"); nickPlay("EasterEgg1")', ctx2);
    check('after Mod Info was opened: EasterEgg1 still loads extras/BleedingMod.js once',
        d2.log.scripts.length === 1 && d2.log.scripts[0].startsWith('https://www.legendmod.ml/LMexpress/utils/BleedingMod.js?v='));
    check('Dying Light: the old flag is no longer exported (dyingLight goes with the settings), an old file\'s flag is still read',
        !/legendSettings\.dyinglight1load = /.test(allMods) && /importSet\('dyinglight1load', ls\.dyinglight1load\)/.test(lmx));
    check('Restore defaults also removes the old Dying Light flag', /restoreSettings\(\) \{[\s\S]{0,900}_lmResetStoredSettings\([^)]*'dyinglight1load'/.test(main) && /_lmResetStoredSettings\(keys\) \{[\s\S]{0,600}removeItem\(k\)/.test(main));
    {
        /* the core's read of the old flag at its start: storage the browser blocks reads nothing
         * (it threw and stopped the rest of ogario.v4.js) */
        const read = cutIn(main, '\nvar dyinglight1load = null;', '\nvar _RE_EMOJI');
        const at = (ls: { getItem: (k: string) => string | null }) => {
            const c = { localStorage: ls, dyinglight1load: undefined as string | null | undefined };
            vm.runInNewContext(read, c);
            return c.dyinglight1load;
        };
        let threw = false, blocked: string | null | undefined;
        try { blocked = at({ getItem() { throw new Error('SecurityError'); } }); } catch { threw = true; }
        check('the core\'s start with the storage blocked: no error, no old flag; else the flag as stored', !threw && blocked === null &&
            at({ getItem: k => (k === 'dyinglight1load' ? 'yes' : null) }) === 'yes');
    }
    for (const f of ['extras/dyinglight.js', 'extras/BleedingMod.js', 'extras/rotating500images.js']) {
        let ok = true; try { new vm.Script(rd(f)); } catch { ok = false; }
        check(f + ' is there and parses', ok);
    }
    /* BleedingMod.js runs its canvas hooks in the page; it no longer adds a script with the text
     * "undefined" (its result), and inject() of another type adds nothing (it appended undefined) */
    {
        interface StyleNode { tag: string; kids: unknown[] }
        const added: StyleNode[] = [], played: number[] = [];
        const proto = { fillText() { }, fill() { }, fillRect() { }, stroke() { }, strokeText() { }, strokeRect() { } };
        const orig = Object.assign({}, proto);
        const head = { appendChild: (n: StyleNode | undefined) => { if (n === undefined) throw new TypeError('undefined'); added.push(n); } };
        const ctxB: Record<string, unknown> = {
            CanvasRenderingContext2D: { prototype: proto },
            Audio: function (this: { play: () => void }) { this.play = () => played.push(1); },
            document: { head, createElement: (t: string): StyleNode => ({ tag: t, kids: [] }), createTextNode: (s: string) => s }
        };
        (ctxB.document as { createElement: (t: string) => unknown }).createElement = (t: string) => ({ tag: t, kids: [] as unknown[], appendChild(this: { kids: unknown[] }, k: unknown) { this.kids.push(k); } });
        ctxB.window = ctxB;
        vm.createContext(ctxB);
        let threw = false;
        try { vm.runInContext(rd('extras/BleedingMod.js'), ctxB); vm.runInContext('inject("other", "x")', ctxB); } catch { threw = true; }
        check('BleedingMod: canvas hooked and its sound started, no "undefined" script, another type adds nothing',
            !threw && added.length === 0 && played.length === 1 && proto.fillText !== orig.fillText && proto.strokeRect !== orig.strokeRect);
        vm.runInContext('inject("stylesheet", "a{}")', ctxB);
        check('BleedingMod: inject() of a stylesheet adds its style', added.length === 1 && added[0].tag === 'style' && added[0].kids[0] === 'a{}');
        vm.runInContext('inject("javascript", "1")', ctxB);
        check('BleedingMod: inject() of javascript adds its script', added.length === 2 && added[1].tag === 'script' && added[1].kids[0] === '1');
        /* with Legend Mod loaded, inject is LM.utils.inject (modules/utils/inject.js), not a copy */
        const shared = (): void => { };
        const ctxL: Record<string, unknown> = {
            CanvasRenderingContext2D: { prototype: Object.assign({}, orig) }, Audio: ctxB.Audio, document: ctxB.document,
            LM: { utils: { inject: shared } }
        };
        ctxL.window = ctxL;
        vm.createContext(ctxL);
        vm.runInContext(rd('extras/BleedingMod.js'), ctxL);
        check('BleedingMod: inject is LM.utils.inject when Legend Mod is loaded', ctxL.inject === shared);
    }
}

/* ═══ Facebook bubble tracker option ═══ */
{
    const defs = vm.runInNewContext('(function(){' + cutIn(main, 'var defaultmapsettings = {', '\n};') + '\n}; return defaultmapsettings; })()', { window: {}, localStorage: { getItem: () => null } }) as { FBTracking?: boolean };
    check('FBTracking is a setting, on by default as before', defs.FBTracking === true);
    check('FBTracking switch in the helpers group', /this\.addOptions\(\[[^\]]*"FBTracking"[^\]]*\], "helpersGroup"\)/.test(main));
}

/* ═══ Dying Light lifecycle: the real loader of LMexpress.js, the real extras/dyinglight.js, the
 * real LMEvents, settings defaults and change announcements of ogario.v4.js ═══ */
interface DlController {
    state: string;
    generation: number;
    isEnabled: () => boolean;
    intensity: () => string;
    getFallbackSkinKey: (c: Record<string, unknown>) => string | null;
    getBackground: () => { img?: unknown; url: string } | null;
    hasForegroundFx: () => boolean;
    needsThreatData: () => boolean;
    enable: (o?: { confirm?: boolean }) => Promise<boolean> | null;
    disable: () => Promise<void>;
    saved: () => boolean | string;
    setIntensity: (v: string) => void;
    addPart: (p: { name: string; fx?: boolean; essential?: boolean; start: (g: number) => void; stop: () => void }) => void;
    variants: Array<{ key: string; small: string }>;
}

interface DlGlobalCtx extends Record<string, unknown> {
    window: DlGlobalCtx;
    LMDyingLight: DlController;
    LMEvents: {
        _has: (k: string) => boolean;
        on: (k: string, fn: (d: { state: string }) => void) => void;
        off: (k: string, fn: (d: { state: string }) => void) => void;
    };
    defaultmapsettings: Record<string, unknown>;
    LM_SETTINGS_DEFAULTS: Record<string, unknown>;
    application: { saveSettings: (d: unknown, k: string) => void | false; _lmSettingsReadBlocked?: boolean };
    lmSettingsCommit: (v: unknown) => void;
    lmSettingsUserView: () => unknown;
    dyinglight1load: string | null;
    cimgDyingLight?: unknown;
    answer: boolean;
    confirm: () => boolean;
    isMobile?: boolean | undefined;
    navigator?: { deviceMemory?: number; hardwareConcurrency?: number };
    _lmSettingsUnsaved?: boolean;
    _lmSettingsReload?: boolean;
    LMWinStack?: { escFor: () => boolean };
}

async function dyingLightLifecycle() {
    const dl = rd('extras/dyinglight.js');
    const lmxText = loaderText + rd('LMexpress/modules/utils/_namespace.js') + '\n' + rd('LMexpress/modules/utils/html-escape.js') + '\n' + rd('LMexpress/modules/i18n/i18n-bridge.js') + '\n';
    /* the old payloads are gone: settings imports, history rewrite, fullscreen, Play / disconnect
     * hooks, timer chains, quote toasts, page audio, the old defaults reset, any Discord address */
    check('extras/dyinglight.js has none of the old payloads',
        !/import-settings|pushState|[Ff]ullscreen|core\.disconnect|olddeath|btnmgs|aab\d|createElement\(['"]audio|legenddefaultsettings|discord|webhook|playSound|toastr\["error"\]/i.test(dl) &&
        /* the picture wait and the spawn burst's one later try (dlfx.js); the director (after
         * LMDyingLight) has its one-shot clock, its threat look one of its own (4 a second) */
        (dl.slice(0, dl.indexOf('/* The Dying Light director')).match(/setTimeout\(/g) || []).length === 2 && (dl.match(/setTimeout\(/g) || []).length === 4);
    check('old banner files: static markup, no ga() or inline script',
        ['banners/bannerDyingLight', 'banners/bannerStopDyingLight'].every(f => { const t = rd(f); return /data-lm-dl="toggle"/.test(t) && !/ga\(|<script|onclick/.test(t); }));

    const store: Record<string, string> = {};
    const localStorage = {
        blocked: false,
        full: false,
        fullBig: false,
        /* blocked: the browser refuses the storage itself (every call throws) */
        getItem: (k: string) => { if (localStorage.blocked) throw new Error('SecurityError'); return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
        /* full: nothing is kept; fullBig: only the settings (the large value) are refused */
        setItem: (k: string, v: unknown) => { if (localStorage.blocked || localStorage.full || (localStorage.fullBig && k === 'ogarioSettings')) throw new Error('QuotaExceededError'); store[k] = String(v); },
        removeItem: (k: string) => { if (localStorage.blocked) throw new Error('SecurityError'); delete store[k]; }
    };
    /* pictures: each waits until the test lets it load (ok) or fail */
    const pics: Img[] = [];
    class Img {
        _src = '';
        naturalWidth = 0;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(u: string) { this._src = u; pics.push(this); }
        get src(): string { return this._src; }
    }
    /* an enable with its picture there at once */
    const flushPics = (ok: boolean) => { while (pics.length) { const im = pics.shift()!; if (ok) { im.naturalWidth = 64; im.onload && im.onload(); } else im.onerror && im.onerror(); } };
    const loaded = <T>(q: T): T => { flushPics(true); return q; };
    interface HeadNode {
        id?: string;
        src?: string;
        _script?: boolean;
        textContent?: string;
        parentNode?: unknown;
        onload?: () => void;
        onerror?: () => void;
        remove?: () => void;
    }
    const cls = new Set<string>();
    const scripts: HeadNode[] = [];
    const head = {
        kids: [] as HeadNode[],
        appendChild(n: HeadNode) { n.parentNode = head; this.kids.push(n); if (n._script) scripts.push(n); return n; },
        removeChild(n: HeadNode) { this.kids.splice(this.kids.indexOf(n), 1); n.parentNode = null; }
    };
    const box = { innerHTML: '' };
    const document = {
        failClass: false,
        head, documentElement: { classList: { add: (c: string) => { if (document.failClass) throw new Error('boom'); cls.add(c); }, remove: (c: string) => cls.delete(c) } },
        createElement: (t: string): HeadNode => (t === 'script' ? { _script: true, remove() { if (this.parentNode) (this.parentNode as typeof head).removeChild(this); } } : { tag: t } as unknown as HeadNode),
        getElementById: (id: string) => (id === 'LEGENDAds2' ? box : null)
    };
    const toasts: string[] = [];
    const ctx = {
        localStorage, document, Image: Img, console: { warn() { }, log() { } }, Promise, setTimeout, clearTimeout, Object, JSON, Array, String, Number, Error,
        toastr: { warning: (m: string) => toasts.push(m), info: () => { } }, confirm: () => ctx.answer, answer: true, OgVer: 3.7,
        $: () => ({ off() { return this; }, on() { return this; } }), lmT: (k: string) => k
    } as unknown as vm.Context & DlGlobalCtx;
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(cutIn(main, '(function () {\n    if (window.LMEvents && window.LMEvents._lm === 1)', '\nwindow.spects'), ctx);
    vm.runInContext(cutIn(main, 'var defaultmapsettings = {', '\n};') + '\n};\nvar LM_SETTINGS_DEFAULTS = Object.freeze(Object.assign({}, defaultmapsettings));\n' +
        cutIn(main, 'var LM_SETTINGS_SCHEMA', '\n/* "Video skins volume"') + cutIn(main, 'var _lmSettingsSeen = null', '\n/* The settings export carries'), ctx);
    vm.runInContext('var application = { saveSettings: function (o, n) { var v = lmSettingsUserView(); localStorage.setItem(n, JSON.stringify(v)); lmSettingsCommit(v); } };' +
        'lmSettingsCommit(lmSettingsUserView()); var dyinglight1load = localStorage.getItem("dyinglight1load");', ctx);
    /* lmSettingSet (settings/setting-writer.js, STATE-11): Dying Light writes its setting through it */
    vm.runInContext(rd('LMexpress/engine/core/settings/setting-writer.js'), ctx);
    vm.runInContext(lmxText + rd('LMexpress/modules/dyinglight/dyinglight.js'), ctx);
    const states: string[] = [];
    /* the state changes (an intensity change is sent with the same state) */
    ctx.LMEvents.on('dyingLightChange', d => { if (states[states.length - 1] !== d.state) states.push(d.state); });
    const tick = () => new Promise<void>(r => setImmediate(r));
    const runScript = async () => { const s = scripts.shift()!; vm.runInContext(dl, ctx); s.onload!(); await tick(); };
    const D = ctx.defaultmapsettings;
    check('dyingLight: a gameplay setting, off by default', ctx.LM_SETTINGS_DEFAULTS.dyingLight === false);

    /* a start with it off: nothing is loaded, the banner offers it */
    ctx.application.saveSettings(D, 'ogarioSettings');
    const snap = () => JSON.stringify(Object.keys(store).sort().map(k => [k, store[k]]));
    const before = snap();
    vm.runInContext('lmDyingLightStartup()', ctx);
    check('start with it off: no script, no listener, the turn-on banner', scripts.length === 0 && !ctx.LMEvents._has('settingsChange') &&
        /data-lm-dl="toggle"/.test(box.innerHTML) && /interface\/banner2-950\.webp/.test(box.innerHTML) && snap() === before);

    /* a new activation asks first; No leaves everything as it was */
    ctx.answer = false;
    let p = vm.runInContext('opendyinglight()', ctx) as Promise<boolean>;
    check('the script is loaded once, with the release version', scripts.length === 1 && /utils\/dyinglight\.js\?v=3\.7$/.test(scripts[0].src || '') && /aria-busy/.test(box.innerHTML));
    await runScript();
    check('refused at the question: off, nothing saved', (await p) === false && ctx.LMDyingLight.state === 'off' && snap() === before && pics.length === 0);
    check('refused at the question: the banner offers it again (not left loading)', !/aria-busy/.test(box.innerHTML) && /interface\/banner2-950\.webp/.test(box.innerHTML));

    ctx.answer = true;
    p = vm.runInContext('opendyinglight()', ctx) as Promise<boolean>;
    await tick();
    check('no second script load', scripts.length === 0 && ctx.LMDyingLight.state === 'loading');
    flushPics(true);
    check('on after the pictures', (await p) === true && ctx.LMDyingLight.isEnabled() && D.dyingLight === true && JSON.parse(store.ogarioSettings).dyingLight === true);
    check('on: the old readers see the flag (no global zombie picture), the scoped style is there, the banner turns it off',
        ctx.dyinglight1load === 'yes' && ctx.cimgDyingLight === undefined && cls.has('lm-dl') && head.kids.some(n => n.id === 'lm-dl-style') && /interface\/banner3-950\.webp/.test(box.innerHTML) &&
        /interface\/teamboard-323\.webp/.test(head.kids.find(n => n.id === 'lm-dl-style')!.textContent || ''));
    check('on: its controls under the banner with the saved values', /data-lm-dl-opt="dyingLightIntensity"/.test(box.innerHTML) &&
        /value="immersive" selected/.test(box.innerHTML) && /data-lm-dl-opt="dyingLightCycle" checked/.test(box.innerHTML) &&
        /data-lm-dl-opt="dyingLightScares" checked/.test(box.innerHTML) && /value="100" data-lm-dl-opt="dyingLightVolume"/.test(box.innerHTML));
    {
        const opt = (key: string, type: string, value: string, checked?: boolean) => (vm.runInContext('lmDyingLightOpt', ctx) as (el: { getAttribute: () => string; type: string; value: string; checked?: boolean | undefined }) => boolean)({ getAttribute: () => key, type, value, checked });
        const ok1 = opt('dyingLightIntensity', 'select-one', 'nightmare') && D.dyingLightIntensity === 'nightmare' && ctx.LMDyingLight.intensity() === 'nightmare' &&
            JSON.parse(store.ogarioSettings).dyingLightIntensity === 'nightmare';
        const ok2 = !opt('dyingLightIntensity', 'select-one', 'party') && D.dyingLightIntensity === 'nightmare' && !opt('dyingLight', 'checkbox', '', false) && D.dyingLight === true;
        const ok3 = opt('dyingLightScares', 'checkbox', '', false) && D.dyingLightScares === false && opt('dyingLightVolume', 'range', '40') && D.dyingLightVolume === 0.4;
        opt('dyingLightIntensity', 'select-one', 'immersive'); opt('dyingLightScares', 'checkbox', '', true); opt('dyingLightVolume', 'range', '100');
        check('a control saves its setting (only its own keys and values), the intensity follows', ok1 && ok2 && ok3 && D.dyingLightIntensity === 'immersive' &&
            ctx.LMDyingLight.intensity() === 'immersive' && D.dyingLightVolume === 1 && D.dyingLightScares === true);
    }
    {
        /* an import (or Undo preset) changes the intensity setting while on: the theme follows */
        D.dyingLightIntensity = 'nightmare'; ctx.application.saveSettings(D, 'ogarioSettings');
        const followed = ctx.LMDyingLight.intensity() === 'nightmare';
        D.dyingLightIntensity = 'immersive'; ctx.application.saveSettings(D, 'ogarioSettings');
        check('the intensity follows its setting changed elsewhere while on', followed && ctx.LMDyingLight.intensity() === 'immersive');
    }
    const L = ctx.LMDyingLight;
    const other = { mass: 200, targetNick: 'enemy' };
    check('fallback skin only for another real player body', !!L.getFallbackSkinKey(other) && L.getFallbackSkinKey(other) === L.getFallbackSkinKey({ mass: 50, targetNick: 'enemy' }) &&
        /* mass label not drawn (cell.mass 0): the size decides */
        L.getFallbackSkinKey({ mass: 0, size: 60, targetNick: 'enemy' }) === L.getFallbackSkinKey(other) &&
        [{ mass: 200, targetNick: 'me', isPlayerCell: true }, { mass: 200, targetNick: 'u', isPlayerCellMulti: true }, { mass: 200, targetNick: 'f', isFood: true },
            { mass: 200, targetNick: 'v', isVirus: true }, { mass: 20, targetNick: 'e', isEjected: true }, { mass: 10, targetNick: 's' }, { mass: 0, size: 34, targetNick: 'z' }, { mass: 200, targetNick: '' }, { mass: 200, targetNick: 'r', removed: true }]
            .every(c => L.getFallbackSkinKey(c) === null));
    check('background while on', !!L.getBackground() && L.getBackground() === L.getBackground() && !!L.getBackground()!.img && !L.hasForegroundFx() && !L.needsThreatData());

    /* off: the stored settings are exactly as before, nothing of it left on the page */
    const gen = L.generation;
    await (vm.runInContext('stopdyinglight()', ctx) as Promise<void>);
    check('off: stored settings identical to before, no style, flag cleared, no listener, no background',
        snap() === before && L.state === 'off' && !cls.has('lm-dl') && !head.kids.some(n => n.id === 'lm-dl-style') && ctx.dyinglight1load === null && ctx.cimgDyingLight === undefined &&
        !ctx.LMEvents._has('settingsChange') && L.getBackground() === null && L.getFallbackSkinKey(other) === null && L.generation > gen);
    check('states sent: loading, on, disabling, off', states.join() === 'loading,on,disabling,off');

    /* on again: no new script; the scene was let go at the turn-off (the browser's cache has it) */
    states.length = 0;
    p = vm.runInContext('lmDyingLightToggle()', ctx) as Promise<boolean>;
    await tick();
    const asked = pics.length === 1 && /back0-1920\.webp$/.test(pics[0].src) && !pics.some(im => /skins\//.test(im.src));
    check('on again: the scene asked again (released at the turn-off), no separate zombie picture', asked && (await loaded(p)) === true && L.isEnabled() && pics.length === 0);
    await L.disable(); await L.disable();
    check('disable twice: off once', L.state === 'off' && states.join() === 'loading,on,disabling,off' && snap() === before);
    /* changed while off (an import): the next activation uses it */
    D.dyingLightIntensity = 'nightmare'; ctx.application.saveSettings(D, 'ogarioSettings');
    await loaded(L.enable());
    const offFollowed = L.intensity() === 'nightmare';
    await L.disable();
    D.dyingLightIntensity = 'immersive'; ctx.application.saveSettings(D, 'ogarioSettings');
    check('the intensity setting changed while off is used by the next activation', offFollowed && snap() === before);

    /* turned off while the pictures load: a late load does nothing */
    L.setIntensity('competitive');
    const parts: string[] = [];
    L.addPart({ name: 'probe', start: g => parts.push('start' + g), stop: () => parts.push('stop'), fx: true });
    pics.length = 0;
    p = L.enable({ confirm: false })!;
    // the pictures are cached: a new enable resolves on the next tick; cut it while loading
    check('loading', L.state === 'loading');
    vm.runInContext('lmDyingLightToggle()', ctx);
    check('cancelled while loading: off, nothing saved', (await p) === false && L.state === 'off' && snap() === before && !cls.has('lm-dl') && parts.length === 0);
    p = L.enable()!; const p2 = L.enable();
    check('one enable at a time', p === p2 && (await loaded(p)) === true && parts.join() === 'start' + L.generation && L.hasForegroundFx() && L.intensity() === 'competitive');
    await L.disable();
    check('parts stopped by the turn-off', parts[parts.length - 1] === 'stop' && !L.hasForegroundFx());

    /* a start that fails part way: everything undone, the switch stays off */
    document.failClass = true; toasts.length = 0;
    check('failed start rolled back', (await loaded(L.enable())) === false && L.state === 'off' && !head.kids.some(n => n.id === 'lm-dl-style') &&
        ctx.dyinglight1load === null && snap() === before && toasts.length === 1 && !ctx.LMEvents._has('settingsChange'));
    document.failClass = false;

    /* the settings turn it off (an import, Restore defaults' save): the theme follows */
    await loaded(L.enable());
    D.dyingLight = false; ctx.application.saveSettings(D, 'ogarioSettings');
    check('setting turned off elsewhere: theme off', L.state === 'off' && !cls.has('lm-dl'));

    /* storage refused on the turn-off: off for this visit all the same */
    await loaded(L.enable()); localStorage.full = true; toasts.length = 0;
    try { await L.disable(); } catch { }
    localStorage.full = false;
    check('storage full: still turned off', L.state === 'off' && !cls.has('lm-dl') && ctx.dyinglight1load === null);
    check('storage full: the turn-off is not kept and the player is told', L.saved() === false && JSON.parse(store.ogarioSettings).dyingLight === true &&
        toasts.indexOf('pkg.dlv4life.notSaved') >= 0);
    ctx.application.saveSettings(D, 'ogarioSettings');
    check('...a later save keeps it off', JSON.parse(store.ogarioSettings).dyingLight === false);
    {
        /* #80 BD9.2: stored settings that could not be read (the save returns false, nothing
         * thrown): the turn-off is not taken as kept, it goes into the small old flag */
        const realSave = ctx.application.saveSettings;
        await loaded(L.enable());
        ctx.application.saveSettings = () => false;
        ctx.application._lmSettingsReadBlocked = true;
        try { await L.disable(); } catch { }
        const blocked = L.state === 'off' && L.saved() === 'flag' && store.dyinglight1load === 'no';
        ctx.application.saveSettings = realSave;
        delete ctx.application._lmSettingsReadBlocked;
        delete store.dyinglight1load;
        ctx.application.saveSettings(D, 'ogarioSettings');
        check('settings unreadable: the turn-off is not claimed kept, it goes into the old flag', blocked && JSON.parse(store.ogarioSettings).dyingLight === false);
    }

    /* only the settings refused (the large value): the turn-off is kept in the small old flag and a
     * reload with the old settings (switch on) stays off */
    await loaded(L.enable()); localStorage.fullBig = true; toasts.length = 0;
    try { await L.disable(); } catch { }
    check('settings refused: off, kept in the old flag, nothing more to tell', L.state === 'off' && L.saved() === 'flag' && store.dyinglight1load === 'no' &&
        JSON.parse(store.ogarioSettings).dyingLight === true && toasts.indexOf('pkg.dlv4life.notSaved') < 0);
    /* still refused: a second turn-off (the value already off for the visit) keeps the flag */
    await L.disable();
    check('...turned off again while still refused: the old flag stays', L.saved() === 'flag' && store.dyinglight1load === 'no');
    /* still refused, turned on: the older turn-off in the flag does not win at the reload */
    await loaded(L.enable());
    check('...turned on while still refused: not kept, the older turn-off flag goes', L.isEnabled() && L.saved() === false && store.dyinglight1load === undefined);
    /* the settings turn it off elsewhere and their save was refused (application keeps the change
     * for the visit, _lmSettingsUnsaved): the turn-off is kept in the flag */
    ctx._lmSettingsUnsaved = true; D.dyingLight = false; ctx.lmSettingsCommit(ctx.lmSettingsUserView());
    check('...turned off by a refused settings save: off, kept in the old flag', L.state === 'off' && L.saved() === 'flag' && store.dyinglight1load === 'no');
    ctx._lmSettingsUnsaved = false;
    {
        /* the reload: the settings as stored (on), the start reads the old flag first */
        D.dyingLight = JSON.parse(store.ogarioSettings).dyingLight;
        localStorage.fullBig = false; pics.length = 0;
        vm.runInContext('lmDyingLightStartup()', ctx);
        await tick();
        check('...the reload stays off (the flag moved into the setting, then removed)', D.dyingLight === false && L.state === 'off' && pics.length === 0 &&
            JSON.parse(store.ogarioSettings).dyingLight === false && store.dyinglight1load === undefined);
    }
    /* the browser blocks the storage (every call throws, e.g. site data blocked): on and off work
     * for the visit, the player is told the turn-off is not kept, a start reads nothing and throws nothing */
    {
        const kept = snap();
        localStorage.blocked = true; toasts.length = 0;
        let threw: Error | null = null;
        try {
            const on1 = await loaded(L.enable());
            const s1 = L.saved();
            await L.disable();
            check('storage blocked: on, then off, for this visit (nothing kept, the turn-off not kept is told)', on1 === true && s1 === false && L.state === 'off' &&
                L.saved() === false && !cls.has('lm-dl') && toasts.indexOf('pkg.dlv4life.notSaved') >= 0);
            vm.runInContext('lmDyingLightStartup()', ctx);
            await tick();
        } catch (e: unknown) { threw = e instanceof Error ? e : new Error(String(e)); }
        localStorage.blocked = false;
        check('...a start with it blocked: no error, stays off, the stored values untouched', !threw && L.state === 'off' && pics.length === 0 && snap() === kept);
    }

    /* a picture that is still loading at the turn-off: its wait ends then, nothing is kept */
    {
        pics.length = 0;
        const q = L.enable(); const im = pics[pics.length - 1];
        await L.disable();
        check('turned off while the scene loads: the wait ends at once, the picture let go', !!im && (await q) === false && im.onload === null && im.onerror === null &&
            L.state === 'off');
        pics.length = 0;
    }
    /* a phone or a weak device: the small scene and the 256 px zombie skins */
    {
        ctx.isMobile = true;
        const q = L.enable(); const src = pics.length === 1 ? pics[0].src : '';
        await loaded(q);
        const k = L.getFallbackSkinKey(other) || '', bgUrl = (L.getBackground() && L.getBackground()!.url) || '';
        await L.disable();
        check('phone: the small scene and the 256 px skins (one design per name as before)', /back0-1280\.webp$/.test(src) && /-256\.webp$/.test(k) &&
            L.variants.some(v => v.small === k) && /back0-1280\.webp$/.test(bgUrl));
        ctx.isMobile = undefined; ctx.navigator = { deviceMemory: 2 };
        await loaded(L.enable());
        const k2 = L.getFallbackSkinKey(other) || '';
        await L.disable();
        ctx.navigator = { deviceMemory: 8, hardwareConcurrency: 8 };
        await loaded(L.enable());
        const k3 = L.getFallbackSkinKey(other) || '';
        await L.disable();
        delete ctx.navigator;
        check('little memory: 256 px; a strong device: 512 px', /-256\.webp$/.test(k2) && /-512\.webp$/.test(k3) && L.variants.some(v => v.key === k3));
    }

    /* a part whose start fails after making something: stopped at once; an optional one fails
     * alone, an essential one undoes the whole activation */
    {
        const made = { opt: 0, ess: 0, after: 0 }, boom = { opt: false, ess: false, stop: false };
        L.addPart({ name: 'opt', fx: true, start() { made.opt = 1; if (boom.opt) throw new Error('opt'); }, stop() { made.opt = 0; } });
        L.addPart({ name: 'ess', essential: true, start() { made.ess = 1; if (boom.ess) throw new Error('ess'); }, stop() { made.ess = 0; } });
        boom.opt = true; toasts.length = 0;
        const on1 = await loaded(L.enable());
        check('optional part fails: on without it, what it made is gone', on1 === true && L.isEnabled() && made.opt === 0 && made.ess === 1 && toasts.length === 0);
        await L.disable();
        boom.opt = false; boom.ess = true; toasts.length = 0;
        const on2 = await loaded(L.enable());
        check('essential part fails: off, every part and the style undone, the switch not saved', on2 === false && L.state === 'off' && made.opt === 0 && made.ess === 0 &&
            !cls.has('lm-dl') && !head.kids.some(n => n.id === 'lm-dl-style') && ctx.dyinglight1load === null && D.dyingLight === false &&
            !ctx.LMEvents._has('settingsChange') && toasts.length === 1);
        boom.ess = false;
        /* a stop that throws: the turn-off goes on with the rest */
        L.addPart({ name: 'badstop', start() { }, stop() { if (boom.stop) throw new Error('stop'); } });
        await loaded(L.enable());
        boom.stop = true;
        await L.disable();
        boom.stop = false;
        check('a part whose stop throws: everything else still cleaned up', L.state === 'off' && made.opt === 0 && made.ess === 0 && !cls.has('lm-dl') &&
            !head.kids.some(n => n.id === 'lm-dl-style') && ctx.dyinglight1load === null && !ctx.LMEvents._has('settingsChange') && L.getBackground() === null);
        /* turned off by a listener of a transition: the activation stops there */
        let offAt = 'loading';
        const offer = (d: { state: string }) => { if (d.state === offAt) L.disable(); };
        ctx.LMEvents.on('dyingLightChange', offer);
        pics.length = 0;
        const q1 = L.enable();
        check('turned off by a listener of "loading": no picture asked, no listener left', (await q1) === false && L.state === 'off' && pics.length === 0 &&
            !ctx.LMEvents._has('settingsChange') && D.dyingLight === false);
        offAt = 'on';
        const q2 = L.enable();
        check('turned off by a listener of "on": reported off, nothing left', (await loaded(q2)) === false && L.state === 'off' && made.ess === 0 && made.opt === 0 &&
            !cls.has('lm-dl') && D.dyingLight === false && JSON.parse(store.ogarioSettings).dyingLight === false);
        ctx.LMEvents.off('dyingLightChange', offer);
        /* a part that turns it off while it starts: the parts after it never start, it is stopped */
        let selfOff = true, selfStopped = 0;
        L.addPart({ name: 'selfoff', start() { if (selfOff) L.disable(); }, stop() { selfStopped++; } });
        L.addPart({ name: 'after', start() { made.after = 1; }, stop() { made.after = 0; } });
        const q3 = L.enable();
        check('turned off while a part starts: off, nothing left, later parts not started, the switch not saved on', (await loaded(q3)) === false && L.state === 'off' &&
            made.ess === 0 && made.opt === 0 && !made.after && selfStopped === 1 && !cls.has('lm-dl') && D.dyingLight === false && JSON.parse(store.ogarioSettings).dyingLight === false);
        selfOff = false;
    }

    /* turned off while the script itself loads */
    {
        const c2 = {
            localStorage, document, Image: Img, console, Promise, setTimeout, clearTimeout, Object, JSON, Array, String, Number, Error,
            toastr: { warning: () => { } }, confirm: () => true, $: () => ({ off() { return this; }, on() { return this; } }), lmT: (k: string) => k
        } as unknown as vm.Context & DlGlobalCtx;
        c2.window = c2; vm.createContext(c2);
        vm.runInContext(cutIn(main, '(function () {\n    if (window.LMEvents && window.LMEvents._lm === 1)', '\nwindow.spects'), c2);
        vm.runInContext(cutIn(main, 'var defaultmapsettings = {', '\n};') + '\n};\nvar LM_SETTINGS_DEFAULTS = Object.freeze(Object.assign({}, defaultmapsettings));\n' +
            cutIn(main, 'var LM_SETTINGS_SCHEMA', '\n/* "Video skins volume"') + '\nvar application = { saveSettings: function (o, n) { localStorage.setItem(n, JSON.stringify(o)); } };', c2);
        vm.runInContext(rd('LMexpress/engine/core/settings/setting-writer.js'), c2);
        vm.runInContext(lmxText + rd('LMexpress/modules/dyinglight/dyinglight.js'), c2);
        const q = vm.runInContext('opendyinglight()', c2) as Promise<boolean>;
        vm.runInContext('stopdyinglight()', c2);
        vm.runInContext(dl, c2); scripts.shift()!.onload!(); await tick(); flushPics(true);
        check('turned off before the script came: stays off', (await q) === false && c2.LMDyingLight.state === 'off' && c2.defaultmapsettings.dyingLight === false);
        check('...and its banner is not left loading', !/aria-busy/.test(box.innerHTML));
        /* the old flag of an earlier version: moved into the setting once, no question at that start */
        store.dyinglight1load = 'yes'; c2.dyinglight1load = 'yes';
        let asked2 = 0; c2.confirm = () => { asked2++; return true; };
        vm.runInContext('lmDyingLightStartup()', c2);
        await tick(); flushPics(true); await tick();
        check('old flag "yes": moved into dyingLight, removed, on without asking', c2.defaultmapsettings.dyingLight === true && store.dyinglight1load === undefined &&
            JSON.parse(store.ogarioSettings).dyingLight === true && c2.LMDyingLight.isEnabled() && asked2 === 0);
        await c2.LMDyingLight.disable();
        store.dyinglight1load = 'null';
        vm.runInContext('lmDyingLightStartup()', c2);
        check('old flag "null": removed, stays off', store.dyinglight1load === undefined && c2.defaultmapsettings.dyingLight === false && c2.LMDyingLight.state === 'off');
    }

    /* an old "yes" whose script does not load, then an import that turns the switch off while the
     * pictures still load (a start with it saved on) */
    {
        const c3 = {
            localStorage, document, Image: Img, console: { warn() { }, log() { } }, Promise, setTimeout, clearTimeout, Object, JSON, Array, String, Number, Error,
            toastr: { warning: () => { } }, confirm: () => true, $: () => ({ off() { return this; }, on() { return this; } }), lmT: (k: string) => k
        } as unknown as vm.Context & DlGlobalCtx;
        c3.window = c3; vm.createContext(c3);
        vm.runInContext(cutIn(main, '(function () {\n    if (window.LMEvents && window.LMEvents._lm === 1)', '\nwindow.spects'), c3);
        vm.runInContext(cutIn(main, 'var defaultmapsettings = {', '\n};') + '\n};\nvar LM_SETTINGS_DEFAULTS = Object.freeze(Object.assign({}, defaultmapsettings));\n' +
            cutIn(main, 'var LM_SETTINGS_SCHEMA', '\n/* "Video skins volume"') + cutIn(main, 'var _lmSettingsSeen = null', '\n/* The settings export carries'), c3);
        vm.runInContext('var application = { saveSettings: function (o, n) { var v = lmSettingsUserView(); localStorage.setItem(n, JSON.stringify(v)); lmSettingsCommit(v); } };' +
            'lmSettingsCommit(lmSettingsUserView());', c3);
        vm.runInContext(rd('LMexpress/engine/core/settings/setting-writer.js'), c3);
        vm.runInContext(lmxText + rd('LMexpress/modules/dyinglight/dyinglight.js'), c3);
        const D3 = c3.defaultmapsettings;
        scripts.length = 0; pics.length = 0;
        store.dyinglight1load = 'yes'; c3.dyinglight1load = 'yes';
        vm.runInContext('lmDyingLightStartup()', c3);
        scripts.shift()!.onerror!(); await tick();
        check('old flag "yes", script not loaded: the old readers\' flag is off', c3.dyinglight1load === null && !c3.LMDyingLight && store.dyinglight1load === undefined);
        vm.runInContext('stopdyinglight()', c3);
        check('...and the switch turns off without the script', D3.dyingLight === false && JSON.parse(store.ogarioSettings).dyingLight === false && c3.dyinglight1load === null);
        D3.dyingLight = true; c3.application.saveSettings(D3, 'ogarioSettings');
        const q = vm.runInContext('opendyinglight(true)', c3) as Promise<boolean>;
        vm.runInContext(dl, c3); scripts.shift()!.onload!(); await tick();
        const loading = c3.LMDyingLight.state === 'loading' && pics.length > 0;
        D3.dyingLight = false; c3.application.saveSettings(D3, 'ogarioSettings');
        flushPics(true); await tick();
        check('import turns the switch off while the pictures load: off, stays off', loading && (await q) === false && c3.LMDyingLight.state === 'off' &&
            D3.dyingLight === false && JSON.parse(store.ogarioSettings).dyingLight === false && c3.dyinglight1load === null && !c3.LMEvents._has('settingsChange'));
        /* Restore defaults reloads the page: a theme that finishes loading then saves nothing */
        const saved = store.ogarioSettings;
        const q2 = c3.LMDyingLight.enable({ confirm: false });
        c3._lmSettingsReload = true; delete store.ogarioSettings;
        flushPics(true); await q2;
        check('Restore defaults while it loads: the settings are not saved back', store.ogarioSettings === undefined && saved !== undefined);
        /* ...nor by a control under the banner or the turn-off before the page is gone */
        const st3 = JSON.stringify(store);
        const optNo = (vm.runInContext('lmDyingLightOpt', c3) as (el: { getAttribute: () => string; type: string; value: string }) => boolean)({ getAttribute: () => 'dyingLightVolume', type: 'range', value: '20' });
        await (vm.runInContext('stopdyinglight()', c3) as Promise<void>);
        check('...a control under the banner and the turn-off save nothing then either', c3.LMDyingLight.state === 'off' && optNo === false &&
            JSON.stringify(store) === st3 && c3.LMDyingLight.saved() === false);
        c3._lmSettingsReload = false;
    }

    /* the question in Legend's dialog look (no browser confirm): what it does, the intensity,
     * "your gameplay settings stay unchanged"; Cancel / Esc / a click beside it / a turn-off say no */
    {
        interface DlgEl {
            tag: string;
            id?: string;
            kids: DlgEl[];
            attrs: Record<string, string>;
            style: Record<string, string>;
            ls: Record<string, (ev: unknown) => void>;
            parentNode: DlgEl | null;
            className: string;
            textContent: string;
            _lmV?: string;
            _lmEsc?: boolean;
            appendChild: (n: DlgEl) => DlgEl;
            removeChild: (n: DlgEl) => void;
            setAttribute: (k: string, v: unknown) => void;
            addEventListener: (n: string, f: (ev: unknown) => void) => void;
            focus: () => void;
        }
        let focused: DlgEl | null = null;
        const mkEl = (tag: string): DlgEl => ({
            tag, kids: [], attrs: {}, style: {}, ls: {}, parentNode: null, className: '', textContent: '',
            appendChild(n) { n.parentNode = this; this.kids.push(n); return n; },
            removeChild(n) { this.kids.splice(this.kids.indexOf(n), 1); n.parentNode = null; },
            setAttribute(k, v) { this.attrs[k] = String(v); }, addEventListener(n, f) { this.ls[n] = f; }, focus() { focused = this; }
        });
        const body4 = mkEl('body'), dLs: Record<string, Array<(ev: unknown) => void>> = {};
        const doc4 = {
            head: mkEl('head'), body: body4, documentElement: { classList: { add() { }, remove() { } } }, createElement: mkEl,
            addEventListener(n: string, f: (ev: unknown) => void) { (dLs[n] = dLs[n] || []).push(f); },
            removeEventListener(n: string, f: (ev: unknown) => void) { dLs[n] = (dLs[n] || []).filter(x => x !== f); }
        };
        const all = (n: DlgEl, out: DlgEl[] = []): DlgEl[] => { out.push(n); n.kids.forEach(k => all(k, out)); return out; };
        const text = (n: DlgEl) => all(n).map(x => x.textContent).join(' ');
        let natives = 0, saves4 = 0, uiKit = 0;
        const c4 = {
            document: doc4, Image: Img, console: { warn() { }, log() { } }, Promise, setTimeout, clearTimeout, Object, JSON, Array, String, Number, Error, Map,
            confirm: () => { natives++; return true; }, lmT: (k: string) => k, _lmEnsureModalCSS: () => { uiKit++; },
            defaultmapsettings: { dyingLight: false, dyingLightIntensity: 'immersive' }, application: { saveSettings: () => { saves4++; } }
        } as unknown as vm.Context & DlGlobalCtx;
        c4.window = c4; vm.createContext(c4);
        vm.runInContext(dl, c4);
        const L4 = c4.LMDyingLight, D4 = c4.defaultmapsettings;
        const dialog = () => body4.kids.find(n => n.id === 'lm-dl-ask');
        const buttons = () => all(dialog()!).filter(n => n.tag === 'button');
        const btn = (v: string) => buttons().find(b => b._lmV === v || b.textContent === v)!;
        let q = L4.enable({ confirm: true });
        const dg = dialog()!;
        check('the question: Legend\'s dialog (shared window chrome), not the browser\'s', !!dg && natives === 0 && uiKit === 1 && /lm-modal-overlay/.test(dg.className) &&
            /lm-modal-container/.test(dg.kids[0].className) && dg.attrs.role === 'dialog' && dg.attrs['aria-modal'] === 'true' && L4.state === 'off');
        check('...it says what it does, offers the three intensities (the saved one chosen) and that the gameplay settings stay',
            /pkg\.dlv4p\.intro/.test(text(dg)) && /pkg\.dlv4p\.kept/.test(text(dg)) && buttons().length === 5 &&
            ['competitive', 'immersive', 'nightmare'].every(v => !!btn(v) && text(btn(v)).includes('pkg.dlv3dir.' + v) && text(btn(v)).includes('pkg.dlv4p.' + v + 'Tip')) &&
            btn('immersive').attrs['aria-pressed'] === 'true' && focused === btn('pkg.dlv3life.turnOn'));
        check('one question at a time', L4.enable({ confirm: true }) !== null && body4.kids.filter(n => n.id === 'lm-dl-ask').length === 1);
        btn('nightmare').ls.click({});
        check('an intensity picked is shown as picked', btn('nightmare').attrs['aria-pressed'] === 'true' && btn('immersive').attrs['aria-pressed'] === 'false');
        btn('pkg.dlv3life.turnOn').ls.click({});
        await tick(); flushPics(true); await tick(); flushPics(true);
        check('Turn on: on with the intensity picked (its setting saved), the dialog and its key listener gone',
            (await q) === true && L4.isEnabled() && L4.intensity() === 'nightmare' && D4.dyingLightIntensity === 'nightmare' && D4.dyingLight === true &&
            !dialog() && (dLs.keydown || []).length === 0);
        await L4.disable();
        /* Restore defaults reloads while it asks: Turn on saves nothing (the intensity picked neither) */
        saves4 = 0; c4._lmSettingsReload = true;
        q = L4.enable({ confirm: true });
        btn('competitive').ls.click({});
        btn('pkg.dlv3life.turnOn').ls.click({});
        await tick(); flushPics(true);
        check('Restore defaults reloading while it asks: Turn on saves nothing', (await q) === true && saves4 === 0 && D4.dyingLightIntensity === 'nightmare');
        await L4.disable();
        c4._lmSettingsReload = false;
        /* the save of the intensity picked refused (storage full): on all the same */
        const save4 = c4.application.saveSettings;
        c4.application.saveSettings = () => { throw new Error('QuotaExceededError'); };
        q = L4.enable({ confirm: true });
        btn('immersive').ls.click({});
        btn('pkg.dlv3life.turnOn').ls.click({});
        await tick(); flushPics(true);
        check('the save of the intensity refused: on all the same, with that intensity', (await q) === true && L4.isEnabled() && L4.intensity() === 'immersive');
        await L4.disable();
        c4.application.saveSettings = save4;
        D4.dyingLightIntensity = 'nightmare';
        saves4 = 0;
        q = L4.enable({ confirm: true });
        (dLs.keydown || []).forEach(f => f({ key: 'Escape', preventDefault() { } }));
        check('Esc: no, off, nothing saved, nothing left', (await q) === false && L4.state === 'off' && !dialog() && saves4 === 0 && D4.dyingLight === false &&
            D4.dyingLightIntensity === 'nightmare' && (dLs.keydown || []).length === 0);
        q = L4.enable({ confirm: true });
        btn('competitive').ls.click({});
        btn('pkg.dlv4p.cancel').ls.click({});
        check('Cancel: no, the intensity not changed', (await q) === false && L4.state === 'off' && D4.dyingLightIntensity === 'nightmare' && saves4 === 0);
        q = L4.enable({ confirm: true });
        dialog()!.ls.click({ target: dialog() });
        check('a click beside the dialog: no', (await q) === false && !dialog());
        q = L4.enable({ confirm: true });
        await L4.disable();
        check('turned off while it asks: answered no, the dialog gone', (await q) === false && !dialog() && L4.state === 'off');
        check('no browser question at all', natives === 0);
        /* Esc goes no further (the game's Esc opened the menu; an older window closed under it:
         * winstack.js), keys pressed in it never reach the game hotkeys */
        q = L4.enable({ confirm: true });
        let stops = 0;
        const dg2 = dialog()!;
        dg2.ls.keydown({ key: 'Enter', stopPropagation() { stops++; } });
        dg2.ls.keyup({ key: 'Enter', stopPropagation() { stops++; } });
        check('keys pressed in the dialog stay in it', stops === 2 && dg2._lmEsc === true && !!dialog());
        stops = 0;
        (dLs.keydown || []).forEach(f => f({ key: 'Escape', preventDefault() { }, stopPropagation() { stops++; } }));
        check('...Esc answers no and goes no further', (await q) === false && stops === 1 && !dialog());
        c4.LMWinStack = { escFor: () => false };
        q = L4.enable({ confirm: true });
        (dLs.keydown || []).forEach(f => f({ key: 'Escape', preventDefault() { }, stopPropagation() { stops++; } }));
        check('...a newer window in front takes that Esc: the question stays open', !!dialog() && stops === 1);
        delete c4.LMWinStack;
        await L4.disable();
        /* the dialog could not be shown: the browser's question, and the next turn-on asks again
         * (the answer was kept as the open question, so every later turn-on had that answer) */
        const app = body4.appendChild;
        body4.appendChild = () => { throw new Error('no'); };
        q = L4.enable({ confirm: true });
        body4.appendChild = app;
        /* its picture there at once (else the test waits out the 8 s picture wait) */
        await tick(); flushPics(true);
        const r1 = await q;
        check('dialog not shown: the browser asks, no key listener left', natives === 1 && r1 === true && (dLs.keydown || []).length === 0);
        await L4.disable();
        q = L4.enable({ confirm: true });
        check('...the next turn-on asks again in the dialog', !!dialog() && natives === 1);
        btn('pkg.dlv4p.cancel').ls.click({});
        check('...and its answer counts', (await q) === false && L4.state === 'off');
    }
}

/* ═══ Dying Light texts: every text it shows has its English text (the other languages fall back
 * to English until a translation pass) and is in the English pack the game loads ═══ */
{
    const dlSrc = rd('extras/dyinglight.js');
    const dlLmx = rd('LMexpress/modules/dyinglight/dyinglight.js');
    const used = new Set<string>();
    for (const s of [dlSrc, dlLmx]) {
        for (const m of s.matchAll(/(?:\btx|_lmxE|_lmxT|lmT)\(\s*(['"])([A-Za-z0-9_.]+)\1\s*[,)]/g)) used.add(m[2]);
        /* and every whole text key written out (a choice between texts: a ? 'x' : 'y') */
        for (const m of s.matchAll(/(['"])(pkg\.dl[a-z0-9]+\.[A-Za-z0-9_]+)\1(?!\s*\+)/g)) used.add(m[2]);
        /* keys put together from a part and a name: every name it can take */
        for (const m of s.matchAll(/(?:\btx|_lmxE|_lmxT|lmT)\(\s*(['"])([A-Za-z0-9_.]+)\1\s*\+/g)) used.add(m[2] + '*');
    }
    const expand: Record<string, string[]> = {
        'pkg.dlv3dir.*': ['competitive', 'immersive', 'nightmare'],
        'pkg.dlv3dir.radio*': ['1', '2', '3'],
        'pkg.dluiww.*': ['day', 'dusk', 'night', 'deepNight', 'dawn']
    };
    const keys: string[] = [];
    used.forEach(k => {
        if (!k.endsWith('*')) { keys.push(k); return; }
        if (k === 'pkg.dlv4p.*') ['competitive', 'immersive', 'nightmare'].forEach(v => keys.push('pkg.dlv4p.' + v + 'Tip'));
        else if (expand[k]) expand[k].forEach(v => keys.push(k.slice(0, -1) + v));
        else keys.push(k);
    });
    /* the opt() helper of the banner controls passes its key as a variable */
    keys.push('pkg.dlv3dir.competitive', 'pkg.dlv3dir.immersive', 'pkg.dlv3dir.nightmare', 'pkg.dlv3dir.cycle', 'pkg.dlv3dir.scares');
    const srcDir = path.join(root, 'developers', 'i18n', 'src'), all: Record<string, { en?: string }> = {};
    for (const f of fs.readdirSync(srcDir).filter(f => f.endsWith('.json'))) Object.assign(all, JSON.parse(fs.readFileSync(path.join(srcDir, f), 'utf8')) as Record<string, { en?: string }>);
    const enPack = rd('languages/lm-en.js');
    const uniq = [...new Set(keys)];
    const missing = uniq.filter(k => { const e = all[k]; return k.endsWith('*') || !e || typeof e.en !== 'string' || !e.en.trim() || enPack.indexOf(JSON.stringify(k) + ': ') < 0; });
    check('Dying Light texts: all ' + uniq.length + ' keys it shows have English and are in the English pack' + (missing.length ? ' (missing: ' + missing.join(', ') + ')' : ''),
        uniq.length >= 20 && missing.length === 0);
}

/* ═══ utils/key-event.js: a simulated key with held modifiers lifts every modifier (the lift-up loop
 * spliced while counting up and skipped every other one) ═══ */
{
    interface FakeKeyEv { type: string; keyCode: number; shiftKey?: boolean; ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean; initEvent: (t: string) => void }
    const fired: FakeKeyEv[] = [];
    const doc = { createEvent: () => ({ initEvent(this: FakeKeyEv, t: string) { this.type = t; } }), dispatchEvent: (e: FakeKeyEv) => fired.push(e) };
    const jq = Object.assign(function () { }, { fn: {} });
    const ctx: Record<string, unknown> = { document: doc, jQuery: jq };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(rd('LMexpress/utils/key-event.js'), ctx);
    (ctx.KeyEvent as { simulate: (a: number, b: number, m: string[]) => void }).simulate(65, 65, ['shift', 'ctrl', 'alt', 'meta']);
    const ups = fired.filter(e => e.type === 'keyup').map(e => e.keyCode);
    const downs = fired.filter(e => e.type === 'keydown').map(e => e.keyCode);
    const last = fired[fired.length - 1];
    check('key-event: four held modifiers all get their keyup (16, 17, 18, 91), after the key',
        downs.join() === '16,17,18,91,65' && ups.length === 5 && ups[0] === 65 && ups.slice(1).sort((a, b) => a - b).join() === '16,17,18,91');
    check('key-event: the last keyup has no modifier still held', !last.shiftKey && !last.ctrlKey && !last.altKey && !last.metaKey);
}

/* ═══ store/shop-hub.js: before skinsAndDeals.js is loaded (SpecialDeals undefined), the Coins/DNA
 * tiles, the "+" buttons and openShop('deals') hand their tab to BeforeSpecialDeals (it opened Skins) ═══ */
{
    const calls: string[] = [];
    const ctx: Record<string, unknown> = { LM: {}, BeforeSpecialDeals: (tab: string) => { calls.push(tab); } };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(rd('LMexpress/modules/store/shop-hub.js'), ctx);
    const opened = ['coins', 'dna', 'deals', 'skins'].map(c => { calls.length = 0; (ctx.openShop as (c: string) => void)(c); return calls.join(); });
    check('shop-hub: openShop coins/dna/deals/skins before the shop is loaded opens deals, deals, deals, skins (' + opened.join(' ') + ')',
        opened.join(' ') === 'deals deals deals skins');
}

dyingLightLifecycle().catch((e: unknown) => { check('Dying Light lifecycle ran: ' + (e instanceof Error ? e.stack : String(e)), false); }).then(() => {
    if (fail) { console.log(fail + ' failure(s)'); process.exit(1); }
    console.log('all legacy extras checks passed');
});
