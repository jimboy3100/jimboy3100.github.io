// Translations: the language packs (developers/i18n/src), the generated files, the runtime
// (languages/lm-i18n.js, lib/lm-i18n.js), the old globals and the hard-coded text scanner.
// Usage: node developers/tests/i18n.js [--update]   (--require-complete is accepted for old scripts and ignored;
// --update lowers the legacy handler writes and legacy global readers baselines, never raises them)
// New and changed texts are written in English only: a text another language does not have yet passes
// (the player sees the English one) and is only counted; node developers/i18n/todo.js lists them.
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import cp = require('child_process');
import inlineFixture = require('./lib/inline-fixture');
import sourceAst = require('./lib/source-ast');
import i18nLegacy = require('./lib/i18n-legacy');
import type tsApi = require('typescript');
const { execSync } = cp;

const repo = path.resolve(__dirname, '..', '..');

interface I18nEntry {
    en: string;
    global?: string;
    note?: string;
    allowEmpty?: boolean;
    [code: string]: string | boolean | undefined;
}
type AreaPacks = Record<string, Record<string, I18nEntry>>;

interface I18nLibApi {
    CODES: string[];
    NAMES: Record<string, string>;
    readAll: () => AreaPacks;
    areaPrefix: (area: string) => string;
    placeholders: (s: string) => string[];
    isLang: (f: string) => boolean;
}
type BootFixtureAreas = Record<string, Record<string, unknown>>;
interface I18nBuildApi {
    run: (check: boolean) => { files: Record<string, string>; stale: string[] };
    uniqueLiteral: (text: string, marker: string, name: string) => number;
    replaceUniqueLiteral: (text: string, marker: string, replacement: string, name: string) => string;
    bootLoadingRow: (all: BootFixtureAreas) => Readonly<Record<string, unknown>>;
    inlineAsciiString: (text: string) => string;
    bootLoadingSource: (all: BootFixtureAreas) => string;
}
interface I18nScanApi {
    config: { strict?: string[] };
    scanFile: (rel: string) => Array<{ kind: string; text: string; line: number }>;
    groups: () => Record<string, string[]>;
}

const I = require(path.join(repo, 'developers', 'i18n', 'lib')) as I18nLibApi;
const build = require(path.join(repo, 'developers', 'i18n', 'build')) as I18nBuildApi;
const scan = require(path.join(repo, 'developers', 'i18n', 'scan')) as I18nScanApi;

let failed = 0;
const ok = (cond: unknown, msg: string): void => { if (!cond) { failed++; console.log('FAIL ' + msg); } };

/* The legacy language pack handler (LMexpress/utils/LanguagePackHandler.ts) writes texts into the menus one by one;
 * texts move to data-i18n attributes instead (DUP-15). Its writes are counted on the syntax tree, so comments never
 * count: calls of .text / .html / .val with an argument and of .attr with a value (or an object of values). The count
 * may only go down (developers/tests/fixtures/i18n-legacy-baseline.json; --update lowers it, never raises it). The same
 * baseline holds the browser TS sources that read the Languageletter/Premadeletter/Externalletter globals (readerFiles)
 * and their reads (readerRefs), both lower only (counted by tests/lib/i18n-legacy, DUP-14). */
const LEGACY_BASELINE = path.join(__dirname, 'fixtures', 'i18n-legacy-baseline.json');
function legacyWrites(src: string, file: string): number {
    const ts = sourceAst.loadCompiler();
    const sf = sourceAst.sourceAst(ts, src, file);
    let n = 0;
    const visit = (node: tsApi.Node): void => {
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
            const name = node.expression.name.text, args = node.arguments;
            if (name === 'attr' ? args.length >= 2 || (args.length === 1 && ts.isObjectLiteralExpression(args[0]))
                : (name === 'text' || name === 'html' || name === 'val') && args.length >= 1) n++;
        }
        ts.forEachChild(node, visit);
    };
    visit(sf);
    return n;
}

/* The game pages' served language fallback region picks its page policy from its own tag
 * (document.currentScript data-lm-startup): run it with that tag current, as the browser does, and
 * restore the fake document's currentScript afterwards. */
interface RecoveryScriptTag {
    src: string;
    async: boolean;
    defer: boolean;
    getAttribute: (name: string) => string | null;
}
function executeRecoveryFixture(script: ReturnType<typeof inlineFixture.requiredInline>, ctx: vm.Context,
    doc: { currentScript: RecoveryScriptTag | null }): void {
    const mode = script.attributes['data-lm-startup'];
    ok(mode === 'current' || mode === 'legacy', 'language fallback region without its page mode');
    const old = doc.currentScript;
    doc.currentScript = { src: '', async: false, defer: false, getAttribute: (name) => script.attributes[name] ?? null };
    try { vm.runInContext(script.code, ctx); } finally { doc.currentScript = old; }
}

/* ---------- 1. the source files ---------- */
const all = I.readAll();
const seen: Record<string, string> = {};
let keys = 0;
const untranslated: Record<string, number> = {};
/* the text a player in language c sees: its own, else English (the runtime's fallback) */
const tx = (e: I18nEntry, c: string): string => String(e[c] || e.en);
Object.keys(all).forEach((area) => {
    Object.keys(all[area]).forEach((k) => {
        keys++;
        const e = all[area][k];
        ok(!seen[k], k + ': in ' + seen[k] + '.json and ' + area + '.json');
        seen[k] = area;
        /* key names: "<area>." (dashes as dots); core.json also has lmT's old bare keys */
        ok(k.indexOf(I.areaPrefix(area)) === 0 || (area === 'core' && /^[A-Za-z][A-Za-z0-9_]*$/.test(k)), k + ': key must start with ' + I.areaPrefix(area));
        /* English is required; another language may be missing or empty (English is shown) */
        ok(typeof e.en === 'string', k + ': en missing');
        if (!e.allowEmpty) ok(typeof e.en === 'string' && e.en.trim() !== '', k + ': en empty');
        I.CODES.forEach((c) => {
            if (c === 'en' || e.allowEmpty) return;
            ok(e[c] == null || typeof e[c] === 'string', k + ': ' + c + ' is not a string');
            /* only spaces is not "not translated": the build keeps it and the player sees a blank text */
            ok(typeof e[c] !== 'string' || e[c] === '' || String(e[c]).trim() !== '', k + ': ' + c + ' is only spaces (leave it out or empty, then English is shown)');
            if (typeof e[c] !== 'string' || e[c] === '') untranslated[c] = (untranslated[c] || 0) + 1;
        });
        const p = I.placeholders(e.en).join('|');
        I.CODES.forEach((c) => {
            const val = e[c];
            if (c !== 'en' && typeof val === 'string' && val) ok(I.placeholders(val).join('|') === p, k + ': ' + c + ' placeholders/tags differ from English (' + I.placeholders(val).join(' ') + ' vs ' + p.split('|').join(' ') + ')');
        });
        Object.keys(e).forEach((f) => ok(I.isLang(f) || ['global', 'note', 'allowEmpty'].indexOf(f) >= 0, k + ': unknown field ' + f));
    });
});
console.log('packs: ' + Object.keys(all).length + ' areas, ' + keys + ' keys x ' + I.CODES.length + ' languages');
const nUntr = Object.keys(untranslated).reduce((n, c) => n + untranslated[c], 0);
console.log('not translated yet (English shown, informational): ' + (nUntr ? I.CODES.filter((c) => untranslated[c]).map((c) => c + ' ' + untranslated[c]).join(', ') + ' (list: node developers/i18n/todo.js --lang <code>)' : 'none'));

/* ---------- 2. generated files up to date ---------- */
const { files, stale } = build.run(true);
ok(stale.length === 0, 'generated files are stale (run node developers/i18n/build.js): ' + stale.join(', '));
console.log('generated: ' + Object.keys(files).length + ' files' + (stale.length ? ', ' + stale.length + ' stale' : ', up to date'));
/* play.html's loading-screen texts: a generated native source (no HTML writer here) that the classic build
 * composes into play.html before the boot screen; the served table is boot.loading in the list order */
{
    const playHtml = fs.readFileSync(path.join(repo, 'play.html'), 'utf8');
    ok(!('play.html' in files) && 'LMexpress/modules/boot/inline/boot-loading-text.ts' in files, 'i18n build writes the boot texts source, not play.html');
    ok(playHtml.indexOf('i18n:boot-start') < 0 && playHtml.indexOf('i18n:boot-end') < 0, 'play.html: no old i18n:boot marker remains');
    const [data] = inlineFixture.bootFixtures(inlineFixture.readInlineFixtures(repo, 'play.html', playHtml));
    const dataCtx = vm.createContext({});
    vm.runInContext(data.code, dataCtx);
    let entry: I18nEntry | undefined;
    for (const area of Object.keys(all)) if (all[area]['boot.loading']) entry = all[area]['boot.loading'];
    const selected = entry;
    ok(!!selected && JSON.stringify(vm.runInContext('_lmBootLoadingTexts', dataCtx)) === JSON.stringify(I.CODES.map((c) => tx(selected, c))),
        'play.html: the served boot texts are boot.loading in every language, in list order');
}
/* the generator's marker and boot-text boundaries: a runtime.js anchor occurs exactly once and is replaced
 * literally; boot.loading is exactly one row of valid strings, written as an ASCII literal without '<' */
{
    const throws = (fn: () => unknown, re?: RegExp): boolean => {
        try { fn(); } catch (e) { return !re || re.test(String(e instanceof Error ? e.message : e)); }
        return false;
    };
    ok(build.uniqueLiteral('a X b', 'X', 'fixture') === 2, 'uniqueLiteral: index of a unique marker');
    ok(throws(() => build.uniqueLiteral('a', 'X', 'fixture'), /missing or duplicate/), 'uniqueLiteral: a missing marker is an error');
    ok(throws(() => build.uniqueLiteral('', '', 'fixture')), 'uniqueLiteral: an empty marker is an error');
    ok(throws(() => build.uniqueLiteral('X X', 'X', 'fixture')), 'uniqueLiteral: a duplicate marker is an error');
    ok(build.replaceUniqueLiteral('before X after', 'X', "$& $` $' $$", 'fixture') === "before $& $` $' $$ after",
        'replaceUniqueLiteral: replacement patterns are copied literally');
    ok(throws(() => build.replaceUniqueLiteral('no', 'X', 'Y', 'runtime')) && throws(() => build.replaceUniqueLiteral('X X', 'X', 'Y', 'runtime')),
        'replaceUniqueLiteral: a missing or duplicate runtime marker is an error');
    ok(build.inlineAsciiString('Loading... please wait') === JSON.stringify('Loading... please wait'), 'inlineAsciiString: plain ASCII text is unchanged');
    const hazards: Array<[string, string]> = [['Greek', 'Φόρτωση'], ['non-BMP', '😀'],
        ['closing script', '</ScRiPt >'], ['comment and script', '<!-- <script>'], ['quotes and backslashes', '"\'\\'],
        ['line separators', '\u2028\u2029'], ['control characters', '\0\r\n\t'], ['lone surrogate', '\ud800'],
        ['composer marker', '<!-- lm-boot-texts:end -->']];
    for (const [name, text] of hazards) {
        const out = build.inlineAsciiString(text);
        ok(out.indexOf('<') < 0 && !/[^\x00-\x7f]/.test(out) && JSON.parse(out) === text, 'inlineAsciiString: ' + name + ' is a safe literal of the same text');
    }
    const fixture = (row: unknown): BootFixtureAreas => ({ boot: { 'boot.loading': row } });
    const served = (all: BootFixtureAreas): unknown => {
        const src = build.bootLoadingSource(all);
        const decl = sourceAst.symbols(src, 'boot-loading.ts').symbol('_lmBootLoadingTexts');
        return JSON.parse(decl.slice(decl.indexOf('[', decl.indexOf('=')), decl.lastIndexOf(']') + 1));
    };
    const ordered: Record<string, string> = {};
    I.CODES.forEach((c) => { ordered[c] = c; });
    ok(JSON.stringify(served(fixture(ordered))) === JSON.stringify(I.CODES), 'bootLoadingSource: one text per language, in list order');
    ok(JSON.stringify((served(fixture({ en: 'Loading', el: null, es: '', fr: 'FR' })) as string[]).slice(0, 5)) ===
        JSON.stringify(['Loading', 'Loading', 'Loading', 'Loading', 'FR']), 'bootLoadingSource: a null, empty or missing text shows English');
    const hazardous = build.bootLoadingSource(fixture({ en: '<!-- <script>' }));
    ok(hazardous.slice(hazardous.indexOf('= [')).indexOf('<') < 0 && (served(fixture({ en: '<!-- <script>' })) as string[])[0] === '<!-- <script>',
        'bootLoadingSource: a text with HTML tokenizer sequences keeps its value without a literal <');
    ok(throws(() => build.bootLoadingRow({ boot: {} }), /exactly one/), 'bootLoadingRow: a missing row is an error');
    ok(throws(() => build.bootLoadingRow({ boot: { 'boot.loading': { en: 'a' } }, core: { 'boot.loading': { en: 'b' } } }), /exactly one/),
        'bootLoadingRow: a second row is an error (no last-one-wins)');
    for (const bad of [null, [], 42, { en: '' }, { en: 42 }, {}]) {
        ok(throws(() => build.bootLoadingSource(fixture(bad))), 'bootLoadingSource: invalid row ' + JSON.stringify(bad) + ' is an error');
    }
    for (const bad of [false, 0, [], {}]) {
        ok(throws(() => build.bootLoadingSource(fixture({ en: 'ok', el: bad })), /Invalid boot.loading translation/),
            'bootLoadingSource: invalid translation ' + JSON.stringify(bad) + ' is an error');
    }
}
/* a text not translated yet is left out of that language's file, so the runtime falls back to English
 * (an empty string there would show nothing) */
Object.keys(files).forEach((rel) => {
    const m = /^languages\/lm-(?:site(?:-[a-z0-9-]+)?-)?([a-z]{2})\.js$/.exec(rel);
    if (!m || m[1] === 'en' || I.CODES.indexOf(m[1]) < 0) return;
    ok(!/^"[^"]+": ""(,|\r?$)/m.test(files[rel]), rel + ': has an empty text (it must be left out for the English fallback)');
});
/* the extension and the userscript loader: an untranslated text is the English one */
{
    const ext = (require(path.join(repo, 'developers', 'i18n', 'extension')) as { build: () => Record<string, string> }).build();
    interface ExtCtx extends Record<string, unknown> {
        LMX_EXT_TEXTS: Record<string, string[]>;
        lmxExtText: (k: string, lang: number) => string;
    }
    const c = { navigator: { language: 'el-GR' } } as unknown as vm.Context & ExtCtx;
    vm.createContext(c);
    vm.runInContext(ext['LMexpress/extension/texts.js'], c);
    ok(Object.keys(c.LMX_EXT_TEXTS).every((x) => c.LMX_EXT_TEXTS[x].every((v) => v !== '')), 'extension: no empty text (the generator fills English)');
    const k = Object.keys(c.LMX_EXT_TEXTS)[0];
    c.LMX_EXT_TEXTS[k][1] = '';
    ok(c.lmxExtText(k, 2) === c.LMX_EXT_TEXTS[k][0] && c.LMX_EXT_TEXTS[k][0] !== '', 'extension: an untranslated text falls back to English');
}

/* ---------- a page in a vm: just enough DOM for the runtime ---------- */
interface FakeDomEl {
    tagName: string;
    attrs: Record<string, string>;
    children: FakeDomEl[];
    textContent: string;
    innerHTML: string;
    value: string;
    className?: string;
    parentNode?: FakeDomEl;
    src?: string;
    text?: string;
    async?: boolean;
    onload?: () => void;
    onerror?: () => void;
    _onAppend?: (c: FakeDomEl) => void;
    append?: (c: FakeDomEl) => FakeDomEl;
    hasAttribute: (n: string) => boolean;
    getAttribute: (n: string) => string | null;
    setAttribute: (n: string, v: unknown) => void;
    appendChild: (c: FakeDomEl) => FakeDomEl;
    removeChild: (c: FakeDomEl) => void;
    addEventListener: () => void;
    querySelector: (sel: string) => FakeDomEl | null;
    querySelectorAll: (sel: string) => FakeDomEl[];
    matches: (sel: string) => boolean;
}

function makeEl(tag: string, attrs?: Record<string, string>, text?: string): FakeDomEl {
    const el: FakeDomEl = {
        tagName: tag.toUpperCase(), attrs: Object.assign({}, attrs || {}), children: [], textContent: text || '', innerHTML: text || '', value: '',
        getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] : null; },
        setAttribute(n, v) { this.attrs[n] = String(v); },
        hasAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n); },
        appendChild(c) { this.children.push(c); c.parentNode = this; if (this._onAppend) this._onAppend(c); return c; },
        removeChild(c) { this.children = this.children.filter((x) => x !== c); },
        addEventListener() { },
        querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
        querySelectorAll(sel) {
            const out: FakeDomEl[] = [];
            const walk = (n: FakeDomEl) => n.children.forEach((c) => { if (c.matches(sel)) out.push(c); walk(c); });
            walk(this);
            return out;
        },
        matches(sel) {
            return sel.split(',').some((s) => {
                s = s.trim();
                let m = /^\[([\w-]+)\]$/.exec(s);
                if (m) return this.hasAttribute(m[1]);
                m = /^(\w+)\.([\w-]+)$/.exec(s);
                if (m) return this.tagName === m[1].toUpperCase() && (this.attrs.class || this.className || '') === m[2];
                return false;
            });
        }
    };
    return el;
}

interface Lmi18nRuntime {
    lang: () => string;
    num: () => string;
    dir: () => string;
    prefixed: (p: string, lang?: string) => Record<string, string>;
    add: (lang: string, map: Record<string, string>) => void;
    missing: () => Record<string, number>;
    table: (map: Record<string, unknown>) => void;
    onChange: (fn: (code: string, prev: string) => void) => () => void;
    setLang: (codeOrNum: string | number, cb?: () => void) => void;
    loaded: (code: string) => boolean;
    apply: (el: FakeDomEl) => void;
    names: string[];
}

interface PageOpts {
    storage?: Record<string, string>;
    navLang?: string;
    hash?: string;
    body?: FakeDomEl[];
    failUrl?: (src: string) => boolean;
    emptyUrl?: (src: string) => boolean;
    readyState?: string;
}

interface PageCtx extends Record<string, unknown> {
    window: PageCtx;
    document: {
        readyState: string;
        documentElement: FakeDomEl;
        head: FakeDomEl;
        body: FakeDomEl;
        currentScript: { src: string; async: boolean; defer: boolean; getAttribute: (n: string) => string | null } | null;
        getElementById: (id: string) => FakeDomEl | null;
        querySelectorAll: (s: string) => FakeDomEl[];
        querySelector: (s: string) => FakeDomEl | null;
        matches: () => boolean;
        createElement: (t: string) => FakeDomEl;
        addEventListener: (t: string, fn: () => void) => void;
        write: (s: string) => void;
    };
    LMi18n: Lmi18nRuntime;
    lmT: (k: string, vars?: unknown) => string;
    Languageletter0?: string;
    translator?: string;
    i18n: (k: string) => string;
    parseString: (k: string, tok: string, args: unknown[]) => string;
    lmApplyLanguagePack?: () => void;
    XMLHttpRequest?: unknown;
    messageone?: string;
    $: unknown;
    toastr?: { info: (v: unknown) => { css: () => void } };
    displayDiscordNotification: () => void;
    setTimeout: unknown;
    run: (rel: string, attrs?: Record<string, string> | null, csOpts?: { async?: boolean; defer?: boolean } | null) => void;
    ready: () => void;
    store: Record<string, string>;
    written: string[];
    _onMessage: (ev: { data: unknown }) => void;
    _onReady?: () => void;
    [k: string]: unknown;
}

/* the repository scripts the pages run, read and compiled once (the language packs are run hundreds of
 * times); each page still runs them in its own context */
const scripts = new Map<string, vm.Script>();
const script = (file: string, filename: string): vm.Script => {
    let s = scripts.get(file);
    if (!s) scripts.set(file, s = new vm.Script(fs.readFileSync(file, 'utf8'), { filename }));
    return s;
};
function page(opts: PageOpts): vm.Context & PageCtx {
    const store = Object.assign({}, opts.storage || {});
    const written: string[] = [];
    const html = makeEl('html');
    const head = makeEl('head');
    const body = makeEl('body');
    html.appendChild(head);
    html.appendChild(body);
    (opts.body || []).forEach((e) => body.appendChild(e));
    const ctxObj = {
        console, setTimeout, clearTimeout, JSON, Object, Array, String, parseInt, Promise, URL,
        atob: (s: string) => Buffer.from(s, 'base64').toString('binary'),
        btoa: (s: string) => Buffer.from(s, 'binary').toString('base64'),
        localStorage: { getItem: (k: string) => (k in store ? store[k] : null), setItem: (k: string, v: unknown) => { store[k] = String(v); }, removeItem: (k: string) => { delete store[k]; } },
        navigator: { language: opts.navLang || 'en-US' },
        location: { hash: opts.hash || '', search: '', hostname: 'www.legendmod.ml', href: 'https://www.legendmod.ml/play.html' },
        addEventListener: (t: string, fn: (ev: { data: unknown }) => void) => { if (t === 'message') ctx._onMessage = fn; }
    } as unknown as vm.Context & PageCtx;
    ctxObj.window = ctxObj;
    const ctx = ctxObj;
    /* a script element added at run time: run the local copy of its file */
    const runUrl = (src: string): boolean => {
        const m = /^https:\/\/(www\.legendmod\.ml|jimboy3100\.github\.io|cdn\.jsdelivr\.net\/gh\/jimboy3100\/jimboy3100\.github\.io@master)\/([^?#]+)/.exec(src);
        const file = m && path.join(repo, m[2]);
        if (!file || !fs.existsSync(file) || (opts.failUrl && opts.failUrl(src))) return false;
        if (opts.emptyUrl && opts.emptyUrl(src)) return true;
        script(file, m[2]).runInContext(ctx);
        return true;
    };
    ctx.document = {
        readyState: opts.readyState || 'loading',
        documentElement: html, head, body,
        currentScript: null,
        getElementById: (id) => html.querySelectorAll('[id]').find((e) => e.attrs.id === id) || null,
        querySelectorAll: (s) => html.querySelectorAll(s),
        querySelector: (s) => html.querySelector(s),
        matches: () => false,
        createElement: (t) => makeEl(t),
        addEventListener: (t, fn) => { if (t === 'DOMContentLoaded') ctx._onReady = fn; },
        /* the parser runs a written script tag at once */
        write: (s) => { written.push(s); const m = /src="([^"]+)"/.exec(s); if (m) runUrl(m[1]); }
    };
    head._onAppend = (c) => {
        if (c.tagName === 'SCRIPT' && c.src) {
            const src = c.src;
            setTimeout(() => { if (runUrl(src)) { if (c.onload) c.onload(); } else if (c.onerror) c.onerror(); }, 0);
        } else if (c.tagName === 'SCRIPT' && c.text) vm.runInContext(c.text, ctx);
    };
    vm.createContext(ctx);
    ctx.run = (rel, attrs, csOpts) => {
        ctx.document.currentScript = { src: 'https://www.legendmod.ml/' + rel + '?v=1', async: !!(csOpts && csOpts.async), defer: !!(csOpts && csOpts.defer), getAttribute: (n) => (attrs || {})[n] || null };
        script(path.join(repo, rel), rel).runInContext(ctx);
        ctx.document.currentScript = null;
    };
    ctx.ready = () => { ctx.document.readyState = 'complete'; if (ctx._onReady) ctx._onReady(); };
    ctx.store = store;
    ctx.written = written;
    return ctx;
}
const tick = () => new Promise<void>((r) => setTimeout(r, 5));

/* ---------- on-device chat translation (LMexpress/modules/i18n/chat-translation.js) in a vm: fake
 * Translator / LanguageDetector browser APIs, #chat-box, jQuery and MutationObserver ---------- */
interface ChatFixtureOpts {
    langs?: string[]; dst?: string; disabled?: boolean; missingBox?: boolean; command?: boolean;
    far?: boolean; animated?: boolean; noJquery?: boolean; scrollError?: boolean;
    noAPI?: boolean; preexisting?: boolean; nullResult?: boolean; confidence?: number; source?: string;
    detectorFail?: boolean; detectFail?: boolean; translatorFail?: boolean; translateFail?: boolean;
    same?: boolean; empty?: boolean;
}
type ChatLogEntry = string | Array<string | boolean>;
interface ChatTranslationApi {
    findUserLang: () => void;
    startTranslating: (tries?: number) => void;
    translateMessage: (box: object, text: string, msg: object) => void;
}
interface ChatCtx {
    [k: string]: unknown;
    window?: ChatCtx;
    self?: ChatCtx;
    Translator?: object;
    LanguageDetector?: object;
    userLanguage?: string;
    startTranslating?: (tries?: number) => void;
    findUserLang?: () => void;
    doMainTranslation?: (box: object, text: string, msg: object) => void;
    LM?: { i18n: ChatTranslationApi };
}
interface ChatResult {
    log: ChatLogEntry[]; attrs: Record<string, string>; appended: string[];
    scrollTop: number; timers: number[]; lang: string | undefined;
}
const chatScript = new vm.Script(fs.readFileSync(path.join(repo, 'LMexpress', 'modules', 'i18n', 'chat-translation.js'), 'utf8'),
    { filename: 'LMexpress/modules/i18n/chat-translation.js' });
const chatTick = () => new Promise<void>((r) => setImmediate(r));
async function chatTranslationRun(o: ChatFixtureOpts, mode: string): Promise<ChatResult> {
    const log: ChatLogEntry[] = [];
    const timers: Array<{ fn: () => void; ms: number }> = [];
    const attrs: Record<string, string> = {};
    const appended: string[] = [];
    const host = { firstChild: { textContent: 'bonjour' }, appendChild(n: { textContent: string }) { appended.push(n.textContent); } };
    const msg = {
        nodeType: 1, lastChild: host,
        classList: { contains: (k: string) => k === 'message' || (k === 'command' && !!o.command) },
        getAttribute: (k: string) => attrs[k], setAttribute(k: string, v: string) { attrs[k] = v; }
    };
    const box = { nodeType: 1, lastChild: msg, scrollHeight: 100, clientHeight: 50, scrollTop: o.far ? 0 : 30 };
    let observer: ((list: Array<{ addedNodes: object[] }>) => void) | null = null;
    let detectorCalls = 0;
    let translatorCalls = 0;
    let available = !o.missingBox;
    const translator = {
        create(this: unknown, options: { sourceLanguage: string; targetLanguage: string }) {
            log.push(['translator', this === translator, options.sourceLanguage, options.targetLanguage]);
            translatorCalls++;
            if (o.translatorFail && translatorCalls === 1) return Promise.reject(new Error('translator'));
            return Promise.resolve({
                translate(text: string) {
                    log.push(['translate', text]);
                    return o.translateFail ? Promise.reject(new Error('translate')) : Promise.resolve(o.same ? text : o.empty ? '' : 'hallo');
                }
            });
        }
    };
    const detector = {
        create(this: unknown) {
            log.push(['detector', this === detector]);
            detectorCalls++;
            if (o.detectorFail && detectorCalls === 1) return Promise.reject(new Error('detector'));
            return Promise.resolve({
                detect(text: string) {
                    log.push(['detect', text]);
                    return o.detectFail ? Promise.reject(new Error('detect'))
                        : Promise.resolve(o.nullResult ? null : [{ confidence: o.confidence ?? 0.9, detectedLanguage: o.source ?? 'fr-FR' }]);
                }
            });
        }
    };
    const ctx: ChatCtx = {
        navigator: { languages: o.langs || ['en-US', 'de-DE'] },
        userLanguage: o.dst === undefined ? 'de-DE' : o.dst,
        defaultmapsettings: { showChatTranslation: !o.disabled },
        document: { querySelector: () => (available ? box : null), createElement: () => ({ style: {} }) },
        setTimeout: (fn: () => void, ms: number) => { timers.push({ fn, ms }); },
        MutationObserver: class {
            constructor(fn: (list: Array<{ addedNodes: object[] }>) => void) { observer = fn; log.push('observer'); }
            observe(target: object, options: { childList: boolean; attributes: boolean; subtree: boolean }) {
                log.push(['observe', target === box, options.childList, options.attributes, options.subtree]);
            }
        },
        jQuery: o.noJquery ? undefined : () => ({
            is: () => !!o.animated,
            stop: (x: boolean) => { log.push(['stop', x]); },
            perfectScrollbar: (k: string) => { log.push(k); if (o.scrollError) throw new Error('scroll'); }
        }),
        Translator: translator,
        LanguageDetector: detector
    };
    if (o.noAPI) delete ctx.Translator;
    if (o.preexisting) ctx.startTranslating = () => { log.push('existing'); };
    ctx.window = ctx;
    ctx.self = ctx;
    vm.createContext(ctx);
    chatScript.runInContext(ctx);
    const api = ctx.LM && ctx.LM.i18n;
    if (!api || !ctx.startTranslating || !ctx.doMainTranslation || !ctx.findUserLang) throw new Error('chat translation API missing');
    const translate = ctx.doMainTranslation;
    const notify = () => { if (observer) observer([{ addedNodes: [msg] }]); };
    if (mode === 'observe') { ctx.startTranslating(); ctx.startTranslating(); notify(); notify(); }
    else if (mode === 'timer') { ctx.startTranslating(); ctx.startTranslating(120); available = true; const t = timers[0]; if (t) t.fn(); }
    else if (mode === 'alias') { ctx.startTranslating(); api.startTranslating(); }
    else if (mode === 'lang') ctx.findUserLang();
    else if (mode === 'duplicate') { const before = api.translateMessage; chatScript.runInContext(ctx); log.push(['sameFunction', before === api.translateMessage]); }
    else {
        translate(box, 'bonjour', msg);
        await chatTick();
        if (mode === 'retry' || mode === 'twice') translate(box, 'bonjour', msg);
    }
    await chatTick();
    return { log, attrs, appended, scrollTop: box.scrollTop, timers: timers.map((t) => t.ms), lang: ctx.userLanguage };
}

(async () => {
    /* ---------- 3. the mod: Greek chosen ---------- */
    {
        const w = page({ storage: { languagemod: '2' } });
        w.run('languages/lm-i18n.js');
        ok(w.written.length === 1 && /lm-el\.js\?v=1/.test(w.written[0]) && /charset="utf-8"/.test(w.written[0]), 'mod: writes the Greek file right after itself: ' + w.written.join(' '));
        w.run('languages/lm-en.js');
        const L = w.LMi18n;
        ok(L.lang() === 'el' && L.num() === '2' && L.dir() === 'ltr', 'mod: language el');
        ok(w.lmT('leagues') === tx(all.core.leagues, 'el'), 'lmT: Greek text');
        ok(w.lmT('core.langChanged') === tx(all.core['core.langChanged'], 'el'), 'lmT: core.* key');
        ok(w.Languageletter0 === tx(all.packs['pack.home'], 'el'), 'old global Languageletter0 in Greek: ' + w.Languageletter0);
        ok(w.translator === tx(all.packs['pack.translator'], 'el'), 'old global translator');
        ok(L.prefixed('settings.').showMass === tx(all.settings['settings.showMass'], 'el'), 'prefixed: settings labels (textLanguage)');
        ok(L.prefixed('settings.', 'en').showMass === tx(all.settings['settings.showMass'], 'en'), 'prefixed: English labels');
        /* fallbacks */
        L.add('en', { 'test.onlyEnglish': 'Only English {0} and {name}' });
        ok(w.lmT('test.onlyEnglish', [5]) === 'Only English 5 and {name}', 'lmT: English fallback with {0}');
        ok(w.lmT('test.onlyEnglish', { name: 'Bob' }) === 'Only English {0} and Bob', 'lmT: {name}');
        ok(w.lmT('test.onlyEnglish', 7) === 'Only English 7 and {name}', 'lmT: single value');
        ok(w.lmT('test.nowhere') === 'test.nowhere', 'lmT: the key itself as a last resort');
        ok(w.lmT('test.nowhere') === 'test.nowhere' && L.missing()['test.nowhere'] === 2, 'missing(): counted ' + JSON.stringify(L.missing()));
        ok(!L.missing()['test.onlyEnglish'], 'missing(): an English fallback is not a miss');
        L.table({ 'test.table': { en: 'Hello', el: 'Γεια' }, 'test.arr': ['One', 'Ένα'] });
        ok(w.lmT('test.table') === 'Γεια' && w.lmT('test.arr') === 'Ένα', 'table(): a module\'s own texts');
        /* every old global of 3.603's English pack is still defined (same names) */
        let names: string[] | null = null;
        try { names = Object.keys((() => { const c: Record<string, unknown> = {}; vm.createContext(c); vm.runInContext(execSync('git show 38e24289:languages/LanguagePackEnglish.js', { cwd: repo }).toString('utf8'), c); return c; })()); } catch { names = null; }
        if (names) {
            const miss = names.filter((n) => typeof w[n] !== 'string' || !w[n]);
            ok(miss.length === 0, 'old globals missing: ' + miss.join(', '));
            console.log('old globals: ' + names.length + ' of 3.603\'s English pack defined');
        } else console.log('old globals: git history not available, checked the packs.json names only');
        Object.keys(all.packs).forEach((k) => { const g = all.packs[k].global; if (g) ok(typeof w[g] === 'string', 'old global ' + g + ' not defined'); });

        /* switching: French arrives asynchronously, listeners and apply run, globals follow */
        const label = makeEl('span', { 'data-i18n': 'leagues' }, 'Leagues');
        const input = makeEl('input', { 'data-i18n-placeholder': 'pack.home', placeholder: 'Home', 'data-i18n-title': 'leagues', 'data-original-title': 'x' });
        const html = makeEl('div', { 'data-i18n-html': 'test.html' }, '');
        const vars = makeEl('b', { 'data-i18n': 'test.onlyEnglish', 'data-i18n-vars': '{"0":"9","name":"Al"}' });
        const keep = makeEl('i', { 'data-i18n': 'test.unknownKey' }, 'English stays');
        [label, input, html, vars, keep].forEach((e) => w.document.body.appendChild(e));
        L.add('en', { 'test.html': '<b>Bold</b> text' });
        let changed: string | null = null;
        const off = L.onChange((code, prev) => { changed = prev + '>' + code; });
        let done = false;
        L.setLang('fr', () => { done = true; });
        for (let i = 0; i < 50 && !done; i++) await tick();
        ok(done && L.lang() === 'fr' && changed === 'el>fr', 'setLang: French loaded and onChange ran (' + changed + ')');
        ok(w.store.languagemod === '5', 'setLang: saved languagemod 5');
        ok(w.Languageletter0 === tx(all.packs['pack.home'], 'fr'), 'old globals follow the switch');
        ok(label.textContent === tx(all.core.leagues, 'fr'), 'apply: data-i18n');
        ok(input.attrs.placeholder === tx(all.packs['pack.home'], 'fr') && input.attrs.title === tx(all.core.leagues, 'fr') && input.attrs['data-original-title'] === tx(all.core.leagues, 'fr'), 'apply: attributes + Bootstrap copy');
        ok(html.innerHTML === '<b>Bold</b> text', 'apply: data-i18n-html');
        ok(vars.textContent === 'Only English 9 and Al', 'apply: data-i18n-vars');
        ok(keep.textContent === 'English stays', 'apply: an unknown key leaves the element');
        off();
        L.setLang(1);
        for (let i = 0; i < 20 && L.lang() !== 'en'; i++) await tick();
        ok(L.lang() === 'en' && changed === 'el>fr', 'onChange: unsubscribed; back to English');
        /* quick switches: the last one wins whichever file arrives first */
        L.setLang('de'); L.setLang('ru');
        for (let i = 0; i < 50 && L.lang() !== 'ru'; i++) await tick();
        await tick(); await tick();
        ok(L.lang() === 'ru', 'two quick switches: the last one wins (' + L.lang() + ')');

        /* the old address of a pack switches the old globals (another page or script loads it) */
        const before = w.store.languagemod;
        w.run('languages/LanguagePackGreek.js');
        for (let i = 0; i < 20 && L.lang() !== 'el'; i++) await tick();
        ok(w.Languageletter0 === tx(all.packs['pack.home'], 'el') && w.store.languagemod === before, 'LanguagePackGreek.js: Greek globals, languagemod not changed');
        /* agar.io's page texts (LMexpress/i18n.js) follow the language */
        w.run('LMexpress/i18n.js');
        ok(w.i18n('page_play') === tx(all.agario['agario.page_play'], 'el'), 'i18n.js: agar.io texts in Greek');
        ok(w.parseString('page_fb_matchresults_subtitle', '%@', [1, 2, 3]).indexOf('%@') < 0, 'i18n.js: parseString');
    }
    /* A failed or non-registering script must not poison the loaded cache. */
    {
        let offline = true;
        const w = page({ failUrl: src => offline && /lm-el\.js/.test(src) });
        w.run('languages/lm-i18n.js');
        w.run('languages/lm-en.js');
        const L = w.LMi18n;
        const label = makeEl('span', { 'data-i18n': 'discord.post' });
        w.document.body.appendChild(label);
        await new Promise<void>(resolve => L.setLang('el', resolve));
        ok(!L.loaded('el') && label.textContent === tx(all.discord['discord.post'], 'en'), 'failed pack is not cached as loaded');
        offline = false;
        let changes = 0;
        L.onChange(() => changes++);
        await new Promise<void>(resolve => L.setLang('el', resolve));
        ok(L.loaded('el') && label.textContent === tx(all.discord['discord.post'], 'el') && changes === 1, 'same-language retry refreshes labels and listeners');
        const w2 = page({ emptyUrl: src => /www\.legendmod\.ml.*lm-fr\.js/.test(src) });
        w2.run('languages/lm-i18n.js');
        w2.run('languages/lm-en.js');
        await new Promise<void>(resolve => w2.LMi18n.setLang('fr', resolve));
        ok(w2.LMi18n.loaded('fr') && w2.lmT('leagues') === tx(all.core.leagues, 'fr'), 'non-registering primary script retries alternate host');
    }
    /* Discover cards must match the feature titles, and all mod packs must actually register. */
    {
        const w = page({});
        w.run('languages/lm-i18n.js');
        w.run('languages/lm-en.js');
        for (const code of I.CODES) {
            await new Promise<void>(resolve => w.LMi18n.setLang(code, resolve));
            ok(w.LMi18n.loaded(code) && w.LMi18n.lang() === code, code + ': mod pack registered');
            ok(w.lmT('discord.post') === tx(all.discord['discord.post'], code), code + ': Discord button');
            ok(w.lmT('modules.discovery.card.plugins') === w.lmT('lmx.sn.title'), code + ': Discover User Scripts title');
            ok(w.lmT('modules.discovery.card.replayStudio') === w.lmT('modules.replaystudio.title'), code + ': Discover Replay Studio title');
        }
    }
    /* Locale IDs are append-only. The four added last (13-16) are released like the first twelve:
     * picked from the browser, listed under their own name only, saved and kept on reload. */
    {
        ok(I.CODES.slice(0, 12).join(',') === 'en,el,es,bg,fr,ar,zh,ru,de,tr,pl,nl', 'existing saved IDs unchanged');
        ok(I.CODES.slice(12).join(',') === 'pt,id,ja,it', 'new locale IDs 13-16');
        for (const code of I.CODES.slice(12)) {
            const w = page({ navLang: (code === 'pt' ? 'pt-BR' : code + '-XX') });
            w.run('languages/lm-i18n.js');
            w.run('languages/lm-en.js');
            ok(w.LMi18n.lang() === code && w.LMi18n.num() === String(I.CODES.indexOf(code) + 1) && !('languagemod' in w.store), code + ': the browser language is used (not saved)');
            ok(w.Languageletter0 === tx(all.packs['pack.home'], code), code + ': old globals follow the browser language');
            await new Promise<void>(resolve => w.LMi18n.setLang(code, resolve));
            ok(w.LMi18n.lang() === code && w.store.languagemod === String(I.CODES.indexOf(code) + 1), code + ': selection persists');
            ok(w.lmT('boot.loading') === tx(all.boot['boot.loading'], code), code + ': translated loading text');
            ok(w.LMi18n.names[I.CODES.indexOf(code)] === I.NAMES[code], code + ': listed under its own name, no Beta label');
            const reload = page({ storage: w.store });
            reload.run('languages/lm-i18n.js');
            reload.run('languages/lm-en.js');
            ok(reload.LMi18n.lang() === code && reload.lmT('boot.loading') === tx(all.boot['boot.loading'], code), code + ': persisted selection works on reload');
            const theme = Buffer.from(JSON.stringify({ lang: I.CODES.indexOf(code) + 1 })).toString('base64');
            const label = makeEl('span', { 'data-i18n': 'site.home' }, 'Home');
            const site = page({ hash: '#lm=' + theme, body: [label] });
            site.run('lib/lm-i18n.js');
            site.ready();
            for (let i = 0; i < 20 && label.textContent === 'Home'; i++) await tick();
            ok(site.LMi18n.lang() === code && label.textContent === tx(all.site['site.home'], code) && site.document.documentElement.attrs.lang === (code === 'pt' ? 'pt-BR' : code), code + ': website receives language from game link');
        }
        /* the website without a chosen language: a browser in one of the four gets it */
        for (const code of I.CODES.slice(12)) {
            const label = makeEl('span', { 'data-i18n': 'site.home' }, 'Home');
            const site = page({ navLang: code === 'pt' ? 'pt-BR' : code + '-XX', body: [label] });
            site.run('lib/lm-i18n.js');
            site.ready();
            for (let i = 0; i < 20 && label.textContent === 'Home'; i++) await tick();
            ok(site.LMi18n.lang() === code && label.textContent === tx(all.site['site.home'], code) && !('languagemod' in site.store), code + ': website follows the browser language');
        }
        /* old Android WebViews report Indonesian as "in"; pt-PT still gets the Portuguese pack */
        const wi = page({ navLang: 'in-ID' });
        wi.run('languages/lm-i18n.js');
        ok(wi.LMi18n.lang() === 'id', 'in-ID browser -> Indonesian');
        const wp = page({ navLang: 'pt-PT' });
        wp.run('languages/lm-i18n.js');
        ok(wp.LMi18n.lang() === 'pt', 'pt-PT browser -> Portuguese');
        /* the twelve keep their browser detection */
        for (const code of I.CODES.slice(0, 12)) {
            const wb = page({ navLang: code + '-XX' });
            wb.run('languages/lm-i18n.js');
            ok(wb.LMi18n.lang() === code, code + ': browser language still detected');
        }
    }
    /* ---------- 3b. play.html / LMexpress.html: the language file written after lm-i18n.js was refused (Chrome
     * may refuse document.write scripts on agar.io): it comes asynchronously, no synchronous request ---------- */
    for (const rel of ['play.html', 'LMexpress/LMexpress.html']) {
        const inline = inlineFixture.requiredInline(inlineFixture.readInlineFixtures(repo, rel,
            fs.readFileSync(path.join(repo, rel), 'utf8')), 'lm-startup-language-recovery');
        let refused = 0;
        const w = page({ storage: { languagemod: '2' }, failUrl: (src) => /lm-el\.js/.test(src) && !refused++ });
        const sync: string[] = [];
        w.XMLHttpRequest = function (this: { open: (m: string, u: string, async?: boolean) => void; send: () => void; status: number }) {
            this.open = (_m, u, async) => { if (async === false) sync.push(u); };
            this.send = () => { };
            this.status = 0;
        };
        w.run('languages/lm-i18n.js');
        w.run('languages/lm-en.js');
        ok(!w.LMi18n.loaded('el') && refused === 1 && w.Languageletter0 === 'Home', rel + ': the written Greek file was refused (English for now)');
        /* the menus filled by id (LanguagePackHandler.js) already ran in English: they run again in Greek */
        const byId: Array<string | undefined> = [];
        w.lmApplyLanguagePack = () => byId.push(w.Languageletter0);
        executeRecoveryFixture(inline, w, w.document);
        ok(sync.length === 0, rel + ': no synchronous request for the language: ' + sync.join(' '));
        for (let i = 0; i < 20 && !w.LMi18n.loaded('el'); i++) await tick();
        ok(w.LMi18n.lang() === 'el' && w.Languageletter0 === tx(all.packs['pack.home'], 'el') && w.store.languagemod === '2', rel + ': Greek applied when it arrives (old globals too), the choice kept');
        for (let i = 0; i < 5 && !byId.length; i++) await tick();
        ok(byId.length === 1 && byId[0] === tx(all.packs['pack.home'], 'el'), rel + ': the menus filled by id are filled again in Greek: ' + JSON.stringify(byId));
    }
    /* ---------- 3c. dynamic / ordered-runner boot path (document.readyState !== 'loading' or async/defer) ---------- */
    {
        const cases: [string, PageOpts, { async?: boolean; defer?: boolean } | null][] = [
            ['readyState=interactive', { readyState: 'interactive', navLang: 'el-GR' }, null],
            ['readyState=complete', { readyState: 'complete', navLang: 'el-GR' }, null],
            ['async currentScript', { readyState: 'loading', navLang: 'el-GR' }, { async: true }]
        ];
        for (const [label, opts, csOpts] of cases) {
            const span = makeEl('span', { 'data-i18n': 'leagues' }, 'Leagues');
            const w = page(Object.assign({ body: [span] }, opts));
            const appended: string[] = [];
            const origAppend = w.document.head._onAppend!;
            w.document.head._onAppend = (c) => { if (c.src) appended.push(c.src); origAppend(c); };
            w.run('languages/lm-i18n.js', null, csOpts);
            ok(w.written.length === 0, label + ': does not call document.write');
            ok(appended.some((u) => /lm-en\.js/.test(u)) && appended.some((u) => /lm-el\.js/.test(u)), label + ': queues async English and Greek packs');
            let changes = 0;
            w.LMi18n.onChange(() => changes++);
            for (let i = 0; i < 30 && (!w.LMi18n.loaded('el') || !w.LMi18n.loaded('en')); i++) await tick();
            ok(w.LMi18n.loaded('en') && w.LMi18n.loaded('el') && w.LMi18n.lang() === 'el', label + ': both packs loaded asynchronously');
            ok(w.Languageletter0 === tx(all.packs['pack.home'], 'el') && span.textContent === tx(all.core.leagues, 'el'), label + ': globals and DOM translated');
            ok(changes === 1 && !('languagemod' in w.store), label + ': force onChange fired and browser language not saved');
        }
        /* Ordered-runner + play.html fallback inline script: no duplicate lm-el.js load and lmApplyLanguagePack still runs */
        const playHtml = fs.readFileSync(path.join(repo, 'play.html'), 'utf8');
        const playInline = inlineFixture.requiredInline(inlineFixture.readInlineFixtures(repo, 'play.html', playHtml), 'lm-startup-language-recovery');
        const wOrd = page({ readyState: 'interactive', storage: { languagemod: '2' } });
        const enTag = makeEl('script', { src: 'https://www.legendmod.ml/languages/lm-en.js?v=3.7091' });
        enTag.src = enTag.attrs.src;
        wOrd.document.head.appendChild(enTag);
        const ordReqs: string[] = [];
        const origOrdAppend = wOrd.document.head._onAppend!;
        wOrd.document.head._onAppend = (c) => { if (c.src) ordReqs.push(c.src); origOrdAppend(c); };
        wOrd.run('languages/lm-i18n.js');
        wOrd.run('languages/lm-en.js');
        const byIdOrd: Array<string | undefined> = [];
        wOrd.lmApplyLanguagePack = () => byIdOrd.push(wOrd.Languageletter0);
        executeRecoveryFixture(playInline, wOrd, wOrd.document);
        for (let i = 0; i < 30 && !wOrd.LMi18n.loaded('el'); i++) await tick();
        ok(ordReqs.filter((u) => /lm-el\.js/.test(u)).length === 1 && byIdOrd.length === 1 && byIdOrd[0] === tx(all.packs['pack.home'], 'el'),
            'ordered-runner + play.html fallback deduplicates async lm-el.js and refreshes LanguagePackHandler');
    }
    /* ---------- 3d. play.html need() fallback interaction with #lm-boot scripts Map and LM.boot.requiredFailed ---------- */
    {
        const playHtml = fs.readFileSync(path.join(repo, 'play.html'), 'utf8');
        const generated = inlineFixture.readInlineFixtures(repo, 'play.html', playHtml);
        const bootScripts = inlineFixture.bootFixtures(generated);
        const recovery = inlineFixture.requiredInline(generated, 'lm-startup-language-recovery');
        interface BootScriptTag {
            tagName: string;
            src: string;
            async: boolean;
            hasAttribute: () => boolean;
        }
        interface BootDivEl {
            id: string;
            style: Record<string, string>;
            isConnected: boolean;
            children: unknown[];
            matches: () => boolean;
            parentNode: { removeChild: () => void };
            contains: (n: unknown) => boolean;
            querySelector: (s: string) => unknown;
        }
        interface PlayBootCtx extends Record<string, unknown> {
            window: PlayBootCtx;
            LM: { boot: { initState: string; requiredFailed?: string } };
            init?: ((() => void) & { _lmStub?: boolean; _lmStubFailed?: boolean });
            _lmBootStatus: { failed: number; loaded: number; reason: string; stage: string };
            LMi18n: Lmi18nRuntime;
            Languageletter0?: string;
            lmApplyLanguagePack?: () => void;
            document: Record<string, unknown> & { currentScript: RecoveryScriptTag | null };
        }
        interface PlayBootOpts {
            mainMenu?: boolean;
            storage?: Record<string, string>;
            navLang?: string;
            stubInit?: boolean;
            failUrl?: (src: string) => boolean;
            xhr?: (u: string) => { status: number; responseText?: string };
        }
        function playBootCtx(opts?: PlayBootOpts) {
            const o = opts || {};
            const docListeners: Record<string, Array<(ev?: unknown) => void>> = {};
            const winListeners: Record<string, (ev?: unknown) => void> = {};
            const intervals: Array<{ fn: (() => void) | null }> = [];
            const timeouts: Array<{ fn: (() => void) | null; ms: number }> = [];
            const store = Object.assign({}, o.storage || {});
            const syncReqs: string[] = [];
            const tagList: Array<BootScriptTag | FakeDomEl> = [];
            let gone = false;
            const mainMenu = !!o.mainMenu;
            const host = { appendChild() { } };
            const barEl = { style: {} }, textEl = { textContent: '' }, fileEl = { textContent: '', parentNode: host };
            const bootEl: BootDivEl = {
                id: 'lm-boot', style: {}, isConnected: true, children: [],
                matches: () => false,
                parentNode: { removeChild() { gone = true; } },
                contains: (n) => n === fileEl,
                querySelector: (s) => (s === '#lm-boot-bar' ? barEl : s === '#lm-boot-text' ? textEl : s === '#lm-boot-file' ? fileEl : null)
            };
            const html = makeEl('html');
            const head = makeEl('head');
            const body = makeEl('body');
            html.appendChild(head); html.appendChild(body);
            const ctx = {
                URL, Math, Number, JSON, Object, Array, String, parseInt, Promise, console,
                performance: { now: () => 0 },
                navigator: { language: o.navLang || 'en-US' },
                location: { href: 'https://www.legendmod.ml/play.html', hostname: 'www.legendmod.ml', reload() { } },
                localStorage: { getItem: (k: string) => (k in store ? store[k] : null), setItem: (k: string, v: unknown) => { store[k] = String(v); } },
                sessionStorage: { setItem() { }, removeItem() { } },
                setInterval(fn: () => void) { const h = { fn }; intervals.push(h); return h; },
                clearInterval(h: { fn: (() => void) | null } | null) { if (h) h.fn = null; },
                setTimeout(fn: () => void, ms: number) { if (ms === 0) return setTimeout(fn, 0); const h = { fn, ms }; timeouts.push(h); return h; },
                clearTimeout(h: unknown) { if (h && typeof h === 'object' && 'fn' in h) (h as { fn: (() => void) | null }).fn = null; else clearTimeout(h as number); },
                addEventListener(t: string, fn: (ev?: unknown) => void) { winListeners[t] = fn; },
                removeEventListener(t: string, fn: (ev?: unknown) => void) { if (winListeners[t] === fn) delete winListeners[t]; },
                init: o.stubInit ? Object.assign(() => { }, { _lmStub: true }) : undefined,
                LM: { boot: { initState: o.mainMenu ? 'ready' : 'idle' } },
                XMLHttpRequest: function (this: { open: (m: string, u: string, async?: boolean) => void; send: () => void; status: number; responseText: string }) {
                    let reqUrl = '';
                    this.open = (_m, u, async) => { reqUrl = u; if (async === false) syncReqs.push(u); };
                    this.send = () => {
                        const res = o.xhr ? o.xhr(reqUrl) : { status: 404, responseText: '' };
                        this.status = res.status;
                        this.responseText = res.responseText || '';
                    };
                }
            } as unknown as vm.Context & PlayBootCtx;
            ctx.window = ctx;
            const runUrl = (src: string): boolean => {
                const m = /^https:\/\/(www\.legendmod\.ml|jimboy3100\.github\.io|cdn\.jsdelivr\.net\/gh\/jimboy3100\/jimboy3100\.github\.io@master)\/([^?#]+)/.exec(src);
                const file = m && path.join(repo, m[2]);
                if (!file || !fs.existsSync(file) || (o.failUrl && o.failUrl(src))) return false;
                script(file, m[2]).runInContext(ctx);
                return true;
            };
            ctx.document = {
                readyState: 'loading',
                documentElement: html, head, body, currentScript: null,
                scripts: tagList,
                createElement(t: string) {
                    if (t === 'div') return bootEl;
                    const el = makeEl(t);
                    el.src = ''; el.text = ''; el.async = false;
                    return el;
                },
                addEventListener(t: string, fn: (ev?: unknown) => void) { (docListeners[t] = docListeners[t] || []).push(fn); },
                removeEventListener(t: string, fn: (ev?: unknown) => void) { if (docListeners[t]) docListeners[t] = docListeners[t].filter((f) => f !== fn); },
                getElementById: (id: string) => (id === 'main-menu' && mainMenu ? {} : null),
                querySelector: (sel: string) => (sel === 'script[src*="/languages/lm-en.js"]' ? (tagList.find((t) => /\/languages\/lm-en\.js/.test(t.src || '')) || null) : null),
                querySelectorAll: (sel: string) => html.querySelectorAll(sel),
                write(s: string) { const m = /src="([^"]+)"/.exec(s); if (m) runUrl(m[1]); }
            };
            head._onAppend = (c) => {
                if (c.tagName === 'SCRIPT' && c.src) {
                    const src = c.src;
                    setTimeout(() => { if (runUrl(src)) { if (c.onload) c.onload(); } else if (c.onerror) c.onerror(); }, 0);
                } else if (c.tagName === 'SCRIPT' && c.text) vm.runInContext(c.text, ctx);
            };
            vm.createContext(ctx);
            for (const bootScript of bootScripts) vm.runInContext(bootScript.code, ctx);
            return {
                ctx, syncReqs, tagList, bootEl,
                addTag(src: string): BootScriptTag { const t: BootScriptTag = { tagName: 'SCRIPT', src, async: false, hasAttribute: () => false }; tagList.push(t); return t; },
                fireTag(type: string, target: unknown) { (docListeners[type] || []).slice().forEach((fn) => fn({ type, target })); },
                dcl() { ctx.document.readyState = 'complete'; (docListeners.DOMContentLoaded || []).slice().forEach((fn) => fn()); },
                tickInterval() { intervals.slice().forEach((h) => { if (h.fn) h.fn(); }); },
                runInline() { executeRecoveryFixture(recovery, ctx, ctx.document); },
                gone: () => gone
            };
        }

        const i18nSrc = fs.readFileSync(path.join(repo, 'languages', 'lm-i18n.js'), 'utf8');
        const enSrc = fs.readFileSync(path.join(repo, 'languages', 'lm-en.js'), 'utf8');

        /* Case A: both lm-i18n.js and lm-en.js fail on <script>, XHR need() recovers both and clears scripts Map failures */
        let refusedEl = 0;
        const pRec = playBootCtx({
            mainMenu: true,
            storage: { languagemod: '2' },
            failUrl: (src) => /lm-el\.js/.test(src) && !refusedEl++,
            xhr: (u) => /\/languages\/lm-i18n\.js/.test(u) ? { status: 200, responseText: i18nSrc }
                : /\/languages\/lm-en\.js/.test(u) ? { status: 200, responseText: enSrc }
                    : { status: 404, responseText: '' }
        });
        const tI18n = pRec.addTag('https://www.legendmod.ml/languages/lm-i18n.js?v=3.7091');
        const tEn = pRec.addTag('https://www.legendmod.ml/languages/lm-en.js?v=3.7091');
        pRec.fireTag('error', tI18n);
        pRec.fireTag('error', tEn);
        ok(pRec.ctx._lmBootStatus.failed === 2 && pRec.ctx._lmBootStatus.reason === 'required-resource-failed',
            'play.html boot barrier tracks failed lm-i18n.js and lm-en.js before XHR fallback');
        const byIdRec: Array<string | undefined> = [];
        pRec.ctx.lmApplyLanguagePack = () => byIdRec.push(pRec.ctx.Languageletter0);
        pRec.runInline();
        ok(pRec.syncReqs.length === 2 && /lm-i18n\.js\?v=3\.7091/.test(pRec.syncReqs[0]) && /lm-en\.js\?v=3\.7091/.test(pRec.syncReqs[1]),
            'play.html need() fetches only missing lm-i18n.js and lm-en.js synchronously');
        ok(!!pRec.ctx.LMi18n && pRec.ctx.LMi18n.loaded('en') && pRec.ctx._lmBootStatus.failed === 0 && pRec.ctx._lmBootStatus.loaded === 2 &&
            pRec.ctx._lmBootStatus.reason !== 'required-resource-failed',
        'play.html need() recovery clears scripts Map failures so counts.failed=0');
        pRec.fireTag('error', tI18n);
        ok(pRec.ctx._lmBootStatus.failed === 0, 'late error event on recovered script tag cannot re-fail counts.failed');
        for (let i = 0; i < 30 && !pRec.ctx.LMi18n.loaded('el'); i++) await tick();
        pRec.dcl();
        pRec.tickInterval();
        ok(pRec.ctx.LMi18n.lang() === 'el' && byIdRec.length === 1 && byIdRec[0] === tx(all.packs['pack.home'], 'el') &&
            pRec.ctx._lmBootStatus.stage === 'ready' && pRec.bootEl.style.opacity === '0',
        'play.html completes boot to ready after XHR recovery and async Greek load');

        /* Case B: !L XHR failure sets LM.boot.requiredFailed cleanly */
        const pFailI18n = playBootCtx({ stubInit: true, xhr: () => ({ status: 503, responseText: '' }) });
        const tFail1 = pFailI18n.addTag('https://www.legendmod.ml/languages/lm-i18n.js?v=3.7091');
        pFailI18n.addTag('https://www.legendmod.ml/languages/lm-en.js?v=3.7091');
        pFailI18n.fireTag('error', tFail1);
        pFailI18n.runInline();
        ok(pFailI18n.ctx.LM.boot.requiredFailed === 'languages/lm-i18n.js' && pFailI18n.ctx.LM.boot.initState === 'failed' &&
            pFailI18n.ctx.init!._lmStubFailed === true && pFailI18n.ctx._lmBootStatus.failed === 1,
        'play.html !L XHR failure sets LM.boot.requiredFailed for lm-i18n.js');

        /* Case C: HTTP 200 non-registering XHR response for lm-i18n.js does not clear scripts Map and sets requiredFailed */
        const pBadBody = playBootCtx({ xhr: () => ({ status: 200, responseText: '/* portal */' }) });
        const tBad = pBadBody.addTag('https://www.legendmod.ml/languages/lm-i18n.js?v=3.7091');
        pBadBody.fireTag('error', tBad);
        pBadBody.runInline();
        ok(pBadBody.ctx.LM.boot.requiredFailed === 'languages/lm-i18n.js' && pBadBody.ctx.LM.boot.initState === 'failed' &&
            pBadBody.ctx._lmBootStatus.failed === 1,
        'play.html invalid XHR 200 body keeps scripts Map failed and sets LM.boot.requiredFailed');

        /* Case D: lm-en.js XHR failure sets LM.boot.requiredFailed cleanly */
        const pFailEn = playBootCtx({
            stubInit: true,
            xhr: (u) => /\/languages\/lm-i18n\.js/.test(u) ? { status: 200, responseText: i18nSrc } : { status: 500, responseText: '' }
        });
        const tOk1 = pFailEn.addTag('https://www.legendmod.ml/languages/lm-i18n.js?v=3.7091');
        const tFailEn = pFailEn.addTag('https://www.legendmod.ml/languages/lm-en.js?v=3.7091');
        pFailEn.fireTag('load', tOk1);
        pFailEn.fireTag('error', tFailEn);
        pFailEn.runInline();
        ok(pFailEn.ctx.LM.boot.requiredFailed === 'languages/lm-en.js' && pFailEn.ctx.LM.boot.initState === 'failed' &&
            pFailEn.ctx.init!._lmStubFailed === true,
        'play.html failed lm-en.js XHR fallback sets LM.boot.requiredFailed');
    }
    /* ---------- 4. the mod without a stored language: English, nothing written ---------- */
    {
        const w = page({});
        w.run('languages/lm-i18n.js');
        w.run('languages/lm-en.js');
        ok(w.written.length === 0 && w.LMi18n.lang() === 'en' && w.Languageletter0 === 'Home', 'mod: English for an English browser');
        /* a first-time player (nothing chosen): the browser's language, not saved (the Choose Language
         * list shows LMi18n.num(): LMexpress.js languagemodfun) */
        const wg = page({ navLang: 'el-GR' });
        wg.run('languages/lm-i18n.js');
        wg.run('languages/lm-en.js');
        ok(wg.LMi18n.lang() === 'el' && wg.LMi18n.num() === '2' && wg.LMi18n.prefixed('settings.').showMass === tx(all.settings['settings.showMass'], 'el') && wg.Languageletter0 === tx(all.packs['pack.home'], 'el'),
            'mod: nothing chosen + Greek browser -> Greek labels, list value 2');
        ok(!('languagemod' in wg.store), 'mod: the browser language is not saved');
        const we = page({ navLang: 'el-GR', storage: { languagemod: '1' } });
        we.run('languages/lm-i18n.js');
        we.run('languages/lm-en.js');
        ok(we.LMi18n.lang() === 'en' && we.written.length === 0 && we.Languageletter0 === 'Home', 'mod: English chosen + Greek browser -> English');
        const wn = page({ navLang: 'el-GR', storage: { languagemod: 'null' } });
        wn.run('languages/lm-i18n.js');
        ok(wn.LMi18n.lang() === 'el', 'mod: "null" stored by old versions counts as nothing chosen');
        /* a language file that arrives before the runtime (queue) */
        const w2 = page({ storage: { languagemod: '6' } });
        w2.run('languages/lm-ar.js');
        w2.run('languages/lm-i18n.js');
        ok(w2.LMi18n.loaded('ar') && w2.LMi18n.lang() === 'ar' && w2.LMi18n.dir() === 'rtl', 'queue: a file loaded before the runtime is used; Arabic is rtl');
    }
    /* ---------- 5. web pages (lib/lm-i18n.js) ---------- */
    {
        const theme = Buffer.from(JSON.stringify({ pc: '#000', lang: '6' }), 'binary').toString('base64');
        const h1 = makeEl('h1', { 'data-i18n': 'site.features' }, 'Features');
        const picker = makeEl('span', { 'data-lm-lang-picker': '' });
        const w = page({ hash: '#lm=' + theme, body: [h1, picker] });
        w.run('lib/lm-i18n.js', { 'data-areas': 'site-faq' });
        ok(w.written.some((s) => /lm-site-en\.js/.test(s)) && w.written.some((s) => /lm-site-ar\.js/.test(s)) && w.written.some((s) => /lm-site-faq-ar\.js/.test(s)), 'page: writes site + page area files, English and Arabic: ' + w.written.length);
        ok(w.store.languagemod === '6', 'page: the language from the Theme Bridge hash is saved');
        w.ready();
        for (let i = 0; i < 20 && h1.textContent === 'Features'; i++) await tick();
        ok(h1.textContent === tx(all.site['site.features'], 'ar'), 'page: data-i18n in Arabic');
        ok(w.document.documentElement.attrs.dir === 'rtl' && w.document.documentElement.attrs.lang === 'ar', 'page: <html dir=rtl lang=ar>');
        const sel = picker.children[0];
        ok(sel && sel.tagName === 'SELECT' && sel.children.length === I.CODES.length && sel.value === '6', 'page: language picker with all supported languages');
        ok(typeof w.lmT === 'function' && w.lmT('site.faq.' + Object.keys(all['site-faq'])[0].split('.').pop()) !== undefined, 'page: lmT');
        /* postMessage from the mod (iframe) */
        w._onMessage({ data: { type: 'lm-theme', theme: { lang: '2' } } });
        for (let i = 0; i < 20 && w.LMi18n.lang() !== 'el'; i++) await tick();
        ok(w.LMi18n.lang() === 'el' && h1.textContent === tx(all.site['site.features'], 'el') && w.document.documentElement.attrs.dir === 'ltr', 'page: postMessage lang switches to Greek');
        /* no bridge, no storage: the browser language */
        const w2 = page({ navLang: 'de-DE' });
        w2.run('lib/lm-i18n.js');
        ok(w2.LMi18n.lang() === 'de', 'page: browser language when nothing was chosen');
        const w3 = page({ navLang: 'ja-JP', storage: { languagemod: '12' } });
        w3.run('lib/lm-i18n.js');
        ok(w3.LMi18n.lang() === 'nl', 'page: localStorage languagemod wins over the browser');
    }
    /* Delayed modules must translate on insertion and during a live language change. */
    {
        const w = page({ navLang: 'en-US' });
        w.run('languages/lm-i18n.js');
        w.run('languages/lm-en.js');
        /* Run the real optional Discord script without any WebSocket or webhook calls. */
        const menu = makeEl('div', { id: 'agario-main-buttons' });
        w.document.body.appendChild(menu);
        let button = makeEl('button'), toast: unknown = undefined, delayed: () => void = () => { };
        menu.append = menu.appendChild;
        w.messageone = '1';
        const jq = Object.assign(function (selector: string, attrs?: Record<string, string>) {
            if (selector !== '<button/>') throw Error('unexpected Discord selector: ' + selector);
            button = makeEl('button', attrs, attrs && attrs.text);
            return [button];
        }, {
            find: (selector: string) => selector === '#agario-main-buttons' ? [menu] : []
        });
        w.$ = jq;
        w.toastr = { info: (value: unknown) => { toast = value; return { css() { } }; } };
        await new Promise<void>(resolve => w.LMi18n.setLang(2, resolve));
        const realTimer = w.setTimeout;
        w.setTimeout = (fn: () => void) => { delayed = fn; };
        try { w.run('LMexpress/utils/DiscordSIP.user.js'); delayed(); } finally { w.setTimeout = realTimer; }
        ok(menu.children.length === 1 && button.attrs.id === 'lm-discord-post-server', 'real Discord button inserted once');
        w.displayDiscordNotification();
        ok(toast === tx(all.discord['discord.sent'], 'el'), 'real Discord confirmation Greek');

        const tab = makeEl('a', { 'data-i18n': 'shop.animatedFree' }, 'Animated-Free');
        const close = makeEl('button', { 'data-i18n-title': 'shop.close' }, '');
        await new Promise<void>(resolve => w.LMi18n.setLang(2, resolve));
        w.document.body.appendChild(tab);
        w.document.body.appendChild(close);
        w.LMi18n.apply(button);
        w.LMi18n.apply(tab);
        w.LMi18n.apply(close);
        ok(button.textContent === tx(all.discord['discord.post'], 'el'), 'late Discord button Greek');
        ok(tab.textContent === tx(all.shop['shop.animatedFree'], 'el'), 'late shop tab Greek');
        ok(close.getAttribute('title') === tx(all.shop['shop.close'], 'el'), 'late shop tooltip Greek');
        await new Promise<void>(resolve => w.LMi18n.setLang(6, resolve));
        ok(button.textContent === tx(all.discord['discord.post'], 'ar'), 'existing Discord button Arabic');
        w.displayDiscordNotification();
        ok(toast === tx(all.discord['discord.sent'], 'ar'), 'real Discord confirmation Arabic');
        ok(tab.textContent === tx(all.shop['shop.animatedFree'], 'ar'), 'existing shop tab Arabic');
        ok(close.getAttribute('title') === tx(all.shop['shop.close'], 'ar'), 'existing shop tooltip Arabic');
        await new Promise<void>(resolve => w.LMi18n.setLang(1, resolve));
        ok(button.textContent === tx(all.discord['discord.post'], 'en'), 'existing Discord button English');
        ok(w.lmT('shop.activated', ['Example']) === tx(all.shop['shop.activated'], 'en').replace('{0}', 'Example'), 'shop notification substitution');
    }
    /* ---------- 5b. on-device chat translation: detection threshold, failures, retries, cache, observer,
     * public aliases (the browser API objects are typed at their boundary only: no runtime wrapper) ---------- */
    {
        const cases: Array<[string, ChatFixtureOpts, string]> = [
            ['normal', {}, 'translate'], ['same language', { source: 'de-AT' }, 'skip'], ['low confidence', { confidence: 0.49 }, 'skip'],
            ['threshold', { confidence: 0.5 }, 'translate'], ['und', { source: 'und' }, 'skip'], ['missing API', { noAPI: true }, 'skip'],
            ['empty destination', { dst: '' }, 'skip'], ['null detection', { nullResult: true }, 'skip'], ['detect reject', { detectFail: true }, 'skip'],
            ['translate reject', { translateFail: true }, 'skip'], ['same output', { same: true }, 'skip'], ['empty output', { empty: true }, 'skip'],
            ['no jquery', { noJquery: true }, 'translate'], ['far scroll', { far: true }, 'translate'],
            ['animated scroll', { far: true, animated: true }, 'translate'], ['scroll update error', { scrollError: true }, 'translate'],
            ['detector retry', { detectorFail: true }, 'retry'], ['translator retry', { translatorFail: true }, 'retry'], ['cache reuse', {}, 'twice'],
            ['observer', {}, 'observe'], ['disabled observer', { disabled: true }, 'observe'], ['command observer', { command: true }, 'observe'],
            ['retry on missing box', { missingBox: true }, 'timer'], ['preexisting public alias', { preexisting: true }, 'alias'],
            ['language preference', { langs: ['en-US', 'fr-CA', 'de'] }, 'lang'], ['duplicate script', {}, 'duplicate']
        ];
        for (const [name, o, mode] of cases) {
            const r = await chatTranslationRun(o, mode);
            const n = 'chat translation ' + name + ': ';
            const count = (k: string) => r.log.filter((x) => (Array.isArray(x) ? x[0] : x) === k).length;
            if (mode === 'translate' || mode === 'retry') ok(r.appended.join('|') === ' [hallo]', n + 'translation appended once: ' + JSON.stringify(r.appended));
            if (mode === 'translate') {
                ok(r.scrollTop === (o.far && !o.animated ? 0 : 100), n + 'scroll follows only near the bottom or while animating: ' + r.scrollTop);
                ok(JSON.stringify(r.log.filter((x) => Array.isArray(x) && (x[0] === 'detector' || x[0] === 'translator')))
                    === JSON.stringify([['detector', true], ['translator', true, 'fr', 'de']]), n + 'browser factories called on their own object: ' + JSON.stringify(r.log));
            } else if (mode === 'skip') ok(r.appended.length === 0, n + 'nothing appended: ' + JSON.stringify(r.appended));
            else if (mode === 'twice') ok(r.appended.length === 2 && count('translator') === 1, n + 'one translator per language pair: ' + JSON.stringify(r.log));
            else if (mode === 'observe') {
                ok(count('observer') === 1, n + 'one observer per chat box');
                ok(r.appended.length === (o.disabled || o.command ? 0 : 1), n + 'translated ' + r.appended.length + ' time(s)');
            } else if (mode === 'timer') ok(r.timers.join() === '1000' && count('observer') === 1, n + 'one retry after 1 s, none after 120 tries: ' + r.timers.join());
            else if (mode === 'alias') ok(r.log[0] === 'existing' && r.log[1] === 'observer', n + 'an existing window.startTranslating is kept: ' + JSON.stringify(r.log));
            else if (mode === 'lang') ok(r.lang === 'fr-CA', n + 'first non-English tag: ' + r.lang);
            else if (mode === 'duplicate') ok(JSON.stringify(r.log) === '[["sameFunction",true]]', n + 'a second load changes nothing: ' + JSON.stringify(r.log));
        }
    }
    /* ---------- 6. the scanner ---------- */
    {
        const tmp = path.join(repo, 'developers', 'tests', 'out');
        fs.mkdirSync(tmp, { recursive: true });
        const f = path.join(tmp, 'i18n-scan-sample.js');
        fs.writeFileSync(f, [
            "toastr.info('Hello there');",
            "toastr.info(lmT('leagues'));",
            "toastr.info(_lmTH('core.noSuchKey', 'Fallback English'));",
            "el.innerHTML = '<b>Title</b> two words <span data-i18n=\"leagues\">Leagues</span>';",
            "$('#x').attr('title', 'Tooltip text');",
            "console.log('Not for players');",
            "var css = '.a{color:red;}';",
            "var id = 'some-id';",
            "alert('Shown text'); // i18n-ok: test",
            "var o = { label: 'Menu label' };",
            "var button = $('<button/>', {\ntext: 'Post Server IP to Discord'\n});",
            "Premadeletter39 = 'English override';"
        ].join('\n'));
        const res = scan.scanFile(path.relative(repo, f));
        const got = res.map((r) => r.kind + ':' + r.text).join(' | ');
        const want = ['text:Hello there', 'key:core.noSuchKey', 'html:Title', 'html:two words', 'text:Tooltip text', 'text:Menu label', 'text:Post Server IP to Discord', 'text:Premadeletter39 = English override'];
        ok(want.every((x) => got.indexOf(x) >= 0) && res.length === want.length, 'scanner sample: ' + got);
        fs.unlinkSync(f);
        /* strict files: nothing hard-coded left */
        (scan.config.strict || []).forEach((file) => {
            const r = scan.scanFile(file);
            ok(r.length === 0, 'strict file ' + file + ' has hard-coded text: ' + r.slice(0, 5).map((x) => x.line + ' ' + x.text).join('; '));
        });
        /* report only: the work list of stage 2 */
        const groups = scan.groups();
        const summary = Object.keys(groups).map((g) => g.split(':')[0] + ' ' + groups[g].reduce((n, file) => n + scan.scanFile(file).length, 0));
        console.log('scanner: strict ' + (scan.config.strict || []).length + ' files clean; still hard-coded per group: ' + summary.join(', '));
    }
    /* ---------- 7. the legacy language pack handler ratchet ---------- */
    {
        const handlerRel = 'LMexpress/utils/LanguagePackHandler.ts';
        const handlerSrc = fs.readFileSync(path.join(repo, handlerRel), 'utf8');
        const baseRaw: unknown = JSON.parse(fs.readFileSync(LEGACY_BASELINE, 'utf8'));
        const base = { about: '', count: NaN, readerFiles: NaN, readerRefs: NaN };
        if (baseRaw && typeof baseRaw === 'object' && 'count' in baseRaw && typeof baseRaw.count === 'number') base.count = baseRaw.count;
        if (baseRaw && typeof baseRaw === 'object' && 'readerFiles' in baseRaw && typeof baseRaw.readerFiles === 'number') base.readerFiles = baseRaw.readerFiles;
        if (baseRaw && typeof baseRaw === 'object' && 'readerRefs' in baseRaw && typeof baseRaw.readerRefs === 'number') base.readerRefs = baseRaw.readerRefs;
        if (baseRaw && typeof baseRaw === 'object' && 'about' in baseRaw && typeof baseRaw.about === 'string') base.about = baseRaw.about;
        ok(Number.isInteger(base.count), 'legacy writes baseline ' + path.relative(repo, LEGACY_BASELINE) + ' has a whole-number count');
        const count = legacyWrites(handlerSrc, handlerRel);
        /* self-test on a temporary copy: one more write (a comment does not count) fails the ratchet */
        const tmp = path.join(repo, 'developers', 'tests', 'out');
        fs.mkdirSync(tmp, { recursive: true });
        const copy = path.join(tmp, 'i18n-legacy-sample.ts');
        fs.writeFileSync(copy, handlerSrc + "\n// $('#x').text('y');\n/* $('#x').attr('title', 'y'); */\n$('#lm-sample').text(Languageletter0);\n");
        const copyCount = legacyWrites(fs.readFileSync(copy, 'utf8'), path.relative(repo, copy));
        fs.unlinkSync(copy);
        const withinBaseline = (n: number, limit: number): boolean => n <= limit;
        ok(copyCount === count + 1 && withinBaseline(count, count) && !withinBaseline(copyCount, count),
            'legacy writes self-test: an added write counts and fails a baseline at the current count, comments do not count (' + count + ' -> ' + copyCount + ')');
        ok(Number.isInteger(base.readerFiles) && Number.isInteger(base.readerRefs), 'legacy global readers baseline has whole-number readerFiles and readerRefs');
        const readers = i18nLegacy.legacyReaders(repo);
        const cur = { files: readers.files.length, refs: readers.refs };
        /* self-test on synthetic text: bare, window. and lmWinGet reads count; comments, strings and other properties do not */
        const ts = sourceAst.loadCompiler();
        ok(i18nLegacy.legacyReads(ts, "toastr.info(Premadeletter0); window.Languageletter1; lmWinGet('Externalletter2');", 'x.ts') === 3
            && i18nLegacy.legacyReads(ts, "// Premadeletter0\nvar s = 'Externalletter2'; o.Languageletter3; ({ Premadeletter4: 1 });", 'y.ts') === 0
            && i18nLegacy.readersVerdict({ files: cur.files + 1, refs: cur.refs + 1 }, cur) === 'fail'
            && i18nLegacy.readersVerdict({ files: cur.files, refs: cur.refs + 1 }, cur) === 'fail'
            && i18nLegacy.readersVerdict({ files: cur.files + 1, refs: cur.refs }, cur) === 'split',
        'legacy global readers self-test: reads count, comments / strings / other properties do not, one more read fails the baseline');
        const update = process.argv.indexOf('--update') >= 0;
        const lower = { count: update && count < base.count, files: update && cur.files < base.readerFiles, refs: update && cur.refs < base.readerRefs };
        if (lower.count) { console.log('legacy writes baseline lowered from ' + base.count + ' to ' + count); base.count = count; }
        if (lower.files) { console.log('legacy global reader files baseline lowered from ' + base.readerFiles + ' to ' + cur.files); base.readerFiles = cur.files; }
        if (lower.refs) { console.log('legacy global reads baseline lowered from ' + base.readerRefs + ' to ' + cur.refs); base.readerRefs = cur.refs; }
        if (lower.count || lower.files || lower.refs) fs.writeFileSync(LEGACY_BASELINE, JSON.stringify(base, null, 1) + '\n');
        const verdict = i18nLegacy.readersVerdict(cur, { files: base.readerFiles, refs: base.readerRefs });
        const readersLine = 'legacy global readers: ' + cur.files + ' files, ' + cur.refs + ' reads (baseline ' + base.readerFiles + ' files, ' + base.readerRefs + ' reads';
        ok(verdict !== 'fail', readersLine + ', may only go down). Take the text from lmT(\'<pack key>\') / data-i18n instead of the' +
            ' Languageletter/Premadeletter/Externalletter globals. Readers: ' + readers.files.join(', '));
        if (verdict === 'split') console.log('warning: legacy global reader files rose to ' + cur.files + ' with no new reads (a module split): allowed');
        if (cur.files < base.readerFiles || cur.refs < base.readerRefs) console.log('improvement: ' + readersLine + '); lower the baseline: node developers/tests/i18n.js --update');
        else console.log(readersLine + ')');
        ok(withinBaseline(count, base.count), 'legacy writes in ' + handlerRel + ': ' + count + ' (baseline ' + base.count + ', may only go down).' +
            ' Give the element a data-i18n / data-i18n-<attr> attribute with the pack key instead (LMi18n.apply fills it on every language change)');
        if (count < base.count) console.log('improvement: ' + (base.count - count) + ' fewer legacy write(s) in ' + handlerRel + '; lower the baseline: node developers/tests/i18n.js --update');
        else console.log('legacy writes in ' + handlerRel + ': ' + count + ' (baseline ' + base.count + ')');
    }
    console.log(failed ? failed + ' check(s) failed' : 'i18n: all checks pass');
    process.exit(failed ? 1 : 0);
})().catch((e: unknown) => { console.log('FAIL ' + (e instanceof Error ? e.stack : String(e))); process.exit(1); });
