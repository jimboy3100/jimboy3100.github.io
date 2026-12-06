/* Plugin manager and Lab checks (ogario/modules/plugins.js, ogario/modules/lab.js): plugin header
 * parsing and validation, Legend Mod version compatibility, stored data checks, the catalogue
 * and its example plugins removed, the Lab storage, the slot of a plugin's experiment and the Lab
 * opening the User Scripts window, the old Lab hotkey moved to User Scripts, and that every new
 * LMEvents emit point is guarded so it costs nothing while nobody listens.
 * node developers/tests/plugins.js */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import testHelpers = require('./lib/test-helpers');
import crypto = require('crypto');
import sourcePaths = require('./lib/source-paths');
import i18n = require('./lib/i18n-env');
import jsscan = require('./lib/jsscan');
import differential = require('./lib/differential');
const { readEngineCore } = sourcePaths;

const root = path.join(__dirname, '..', '..');
interface PluginMeta {
    id: string; name: string; version: string; description: string; author: string;
    minVersion: number | null; maxVersion: number | null;
    permissions: string[]; unknownPermissions: string[];
}
interface PluginsPure {
    parseMeta(src: unknown): { ok: boolean; meta: PluginMeta; errors: string[]; warnings: string[] };
    escapeHtml(s: string): string;
    cleanMeta(o: { name: string }): PluginMeta;
    lmVersion(v: unknown): number | null;
    compat(meta: { minVersion: number | null; maxVersion: number | null } | null, lmVer: number | undefined): { ok: boolean; reason?: string; need?: number };
    safeUrl(u: unknown): string;
    isOfficialUrl(u: string): boolean;
    slotEntry(n: number, data: unknown): { empty: boolean; n: number; url: string; official: boolean; pasted: boolean; enabled: boolean; badUrl?: boolean; name: string; meta: PluginMeta | null };
    validateSchema(s: unknown[]): Array<{ key: string; type: string; default: unknown }>;
    cleanValues(schema: unknown[], vals: unknown): Record<string, unknown>;
    sha256(s: string): string;
}
interface LabPure {
    validateStore(s: unknown): { on: Record<string, boolean> };
    validateExperiment(o: unknown): { id: string; name: string; onEnable: unknown } | null;
}
const P = require(path.join(root, 'LMexpress', 'modules', 'plugins.js')) as PluginsPure;
const L = require(path.join(root, 'LMexpress', 'modules', 'lab.js')) as LabPure;

let fail = 0;
const check = (n: string, c: boolean, extra?: unknown): void => {
    console.log((c ? 'ok   ' : 'FAIL ') + n + (c || extra === undefined ? '' : '  [' + JSON.stringify(extra) + ']'));
    if (!c) fail++;
};

/* ---- header parsing ---- */
const HEAD = [
    '// ==LMPlugin==',
    '// @name        Kill counter',
    '// @version     1.2.3',
    '// @description Counts things',
    '// @author      Someone',
    '// @minVersion  3.5',
    '// @maxVersion  4',
    '// @permissions reads chat, sends chat; network',
    '// @permission  changes settings',
    '// @homepage    https://example.com',
    '// @run-at      document-start',
    '// ==/LMPlugin==',
    'console.log(1);'
].join('\n');
let r = P.parseMeta(HEAD);
check('valid header parses', r.ok && r.errors.length === 0);
check('fields read', r.meta.name === 'Kill counter' && r.meta.version === '1.2.3' && r.meta.description === 'Counts things' && r.meta.author === 'Someone');
check('id from the name', r.meta.id === 'kill-counter');
check('versions as numbers', r.meta.minVersion === 3.5 && r.meta.maxVersion === 4);
check('permissions: words and repeated lines', JSON.stringify(r.meta.permissions) === JSON.stringify(['chat.read', 'chat.send', 'network', 'settings']) && r.meta.unknownPermissions.length === 0);
check('unknown fields ignored', !('homepage' in r.meta) && !('run-at' in r.meta) && !('runAt' in r.meta));
r = P.parseMeta('/*\n ==LMPlugin==\n name: Colon style\n id: My.Plugin_1\n version: 2\n permissions: game.read, ui, teleport\n ==/LMPlugin==\n*/');
check('"key: value" style and block comment', r.ok && r.meta.name === 'Colon style' && r.meta.version === '2');
check('explicit id kept (lower case)', r.meta.id === 'my.plugin_1');
check('unknown permission listed apart', r.meta.permissions.join() === 'game.read,ui' && r.meta.unknownPermissions.join() === 'teleport');
check('CRLF header', P.parseMeta(HEAD.replace(/\n/g, '\r\n')).ok);
check('no header', !P.parseMeta('console.log(1)').ok && P.parseMeta('console.log(1)').errors[0] === 'noHeader');
check('closing marker before opening', !P.parseMeta('// ==/LMPlugin==\n// ==LMPlugin==\n// @name X').ok);
check('header without a name', !P.parseMeta('// ==LMPlugin==\n// @version 1\n// ==/LMPlugin==').ok && P.parseMeta('// ==LMPlugin==\n// @version 1\n// ==/LMPlugin==').errors[0] === 'noName');
check('not a string', !P.parseMeta(null).ok && !P.parseMeta({}).ok);
check('header after 20000 characters is not read', !P.parseMeta('x'.repeat(20001) + HEAD).ok);
r = P.parseMeta('// ==LMPlugin==\n// @name  <img src=x onerror=alert(1)>‮\u0007 name\n// @description ' + 'd'.repeat(500) + '\n// @author ' + 'a'.repeat(100) + '\n// @version 1.0.0-beta+build.5 extra words here too long\n// ==/LMPlugin==');
check('strings cleaned: control and direction characters gone', r.ok && !/[\u0000-\u001f‮]/.test(r.meta.name));
check('strings cut to their limits', r.meta.description.length === 300 && r.meta.author.length === 60 && r.meta.version.length <= 20);
check('markup kept as text, escaped for HTML', P.escapeHtml(r.meta.name).indexOf('<img') === -1 && P.escapeHtml(r.meta.name).indexOf('&lt;img') === 0);
check('id from a name with markup is safe', /^[a-z0-9][a-z0-9._-]*$/.test(r.meta.id));
r = P.parseMeta('// ==LMPlugin==\n// @name X\n// @id ../../evil\n// ==/LMPlugin==');
check('bad id replaced by the name', r.ok && r.meta.id === 'x');
r = P.parseMeta('// ==LMPlugin==\n// @name X\n// @minVersion latest\n// @maxVersion 3.x\n// ==/LMPlugin==');
check('bad versions dropped with a warning', r.ok && r.meta.minVersion === null && r.meta.maxVersion === null && r.warnings.indexOf('minVersion') !== -1 && r.warnings.indexOf('maxVersion') !== -1);
r = P.parseMeta('// ==LMPlugin==\n// @name X\n// @minVersion 4\n// @maxVersion 3\n// ==/LMPlugin==');
check('max below min: max dropped', r.ok && r.meta.minVersion === 4 && r.meta.maxVersion === null && r.warnings.indexOf('range') !== -1);
check('name only header', P.parseMeta('// ==LMPlugin==\n// @name Only\n// ==/LMPlugin==').ok);
check('slug of a Greek / symbol name falls back', P.cleanMeta({ name: 'Πείραμα !!' }).id === 'plugin');

/* ---- versions ---- */
check('lmVersion', P.lmVersion('3.568') === 3.568 && P.lmVersion('3.6') === 3.6 && P.lmVersion('4') === 4 && P.lmVersion(3.5) === 3.5);
check('lmVersion rejects others', P.lmVersion('3.5.1') === null && P.lmVersion('v3') === null && P.lmVersion('') === null && P.lmVersion(NaN) === null && P.lmVersion('-1') === null);
const meta = (min: number | null, max: number | null) => ({ minVersion: min, maxVersion: max });
check('no limits: ok', P.compat(meta(null, null), 3.568).ok);
check('at the minimum: ok', P.compat(meta(3.568, null), 3.568).ok);
check('below the minimum: old', P.compat(meta(3.569, null), 3.568).reason === 'old' && !P.compat(meta(3.569, null), 3.568).ok && P.compat(meta(3.569, null), 3.568).need === 3.569);
check('decimal compare: 3.57 is newer than 3.568', P.compat(meta(3.57, null), 3.568).reason === 'old' && P.compat(meta(3.568, null), 3.57).ok);
check('above the maximum: new', P.compat(meta(null, 3.5), 3.568).reason === 'new');
check('at the maximum: ok', P.compat(meta(null, 3.568), 3.568).ok);
check('unknown Legend Mod version: allowed', P.compat(meta(9, null), undefined).ok && P.compat(meta(9, null), undefined).reason === 'unknown');
check('no meta: not ok', !P.compat(null, 3.5).ok);

/* ---- URLs ---- */
check('safeUrl accepts https', P.safeUrl('https://raw.githubusercontent.com/a/b/main/x.js') === 'https://raw.githubusercontent.com/a/b/main/x.js');
check('safeUrl rejects other schemes and junk', !P.safeUrl('javascript:alert(1)') && !P.safeUrl('data:text/javascript,1') && !P.safeUrl('https://a b') && !P.safeUrl('https://x/"onload=') && !P.safeUrl('https://user:pw@x.com/a.js') && !P.safeUrl('https://x/' + 'a'.repeat(700)) && !P.safeUrl(5));
check('official URLs', P.isOfficialUrl('https://www.legendmod.ml/extras/plugins/a.js') && P.isOfficialUrl('https://jimboy3100.github.io/x.js'));
check('third-party URLs', !P.isOfficialUrl('https://www.legendmod.ml.evil.com/a.js') && !P.isOfficialUrl('http://www.legendmod.ml/a.js') && !P.isOfficialUrl('https://evil.com/www.legendmod.ml/a.js'));

/* ---- the user script slots as stored ---- */
const HDR = ['// ==LMPlugin==', '// @id my-plug', '// @name My plug', '// @permissions reads chat', '// ==/LMPlugin==', 'x();'].join('\n');
let se = P.slotEntry(2, { url: 'https://evil.example/a.js', code: HDR, name: 'Name' + String.fromCharCode(7) + '<b>', enabled: true });
check('slot with a URL and a header', !se.empty && se.n === 2 && se.url === 'https://evil.example/a.js' && !se.official && !se.pasted && se.enabled && !!se.meta && se.meta.id === 'my-plug' && se.meta.permissions.join() === 'chat.read');
check('slot name cleaned', se.name === 'Name <b>');
se = P.slotEntry(1, { url: 'null', code: 'null', name: 'null', enabled: 'true' });
check('"null" strings are empty slots; enabled only when true', se.empty && se.name === '' && se.enabled === false && se.meta === null);
se = P.slotEntry(3, { url: '', code: 'alert(1)' });
check('pasted code without a header: a plain user script', !se.empty && se.pasted && se.meta === null && se.url === '');
se = P.slotEntry(4, { url: 'javascript:alert(1)', code: '' });
check('bad URL kept out but the slot is not empty', !se.empty && se.url === '' && !!se.badUrl);
check('official slot URL', P.slotEntry(5, { url: 'https://www.legendmod.ml/extras/plugins/split-counter.js' }).official);
check('slotEntry of junk', P.slotEntry(1, null).empty && P.slotEntry(1, 5).empty && P.slotEntry(1, { code: 5 }).empty);

/* ---- plugin settings ---- */
const schema = P.validateSchema([
    { key: 'words', type: 'text', label: 'Words', default: 'a', maxLength: 10 },
    { key: 'n', type: 'number', min: 1, max: 5, default: 9 },
    { key: 'on', type: 'checkbox', default: true },
    { key: 'words', type: 'text' }, { key: '1bad' }, { key: '__proto__' }, { key: 'odd', type: 'evil' }, null
]);
check('settings schema checked', schema.map(s => s.key + ':' + s.type).join() === 'words:text,n:number,on:checkbox,odd:text');
check('number default clamped', schema[1]['default'] === 5);
const vals = P.cleanValues(schema, { words: 'abcdefghijklmnop', n: '3', on: 'true', extra: 1 });
check('values typed and clamped', vals.words === 'abcdefghij' && vals.n === 3 && vals.on === true && !('extra' in vals));
check('values from broken JSON fall back to defaults', JSON.stringify(P.cleanValues(schema, '{')) === JSON.stringify({ words: 'a', n: 5, on: true, odd: '' }));
check('number out of range clamped', P.cleanValues(schema, { n: 100 }).n === 5 && P.cleanValues(schema, { n: -4 }).n === 1);

/* ---- the catalogue and its example plugins are removed: no view, no file, no API ---- */
(function () {
    const plugSrc = fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'plugins.js'), 'utf8');
    check('catalogue: no example plugin files', !fs.existsSync(path.join(root, 'extras', 'plugins')));
    check('catalogue: no view, loader or install in the module', plugSrc.toLowerCase().indexOf('catalogue') < 0 && plugSrc.indexOf('function install(') < 0 && !('validateCatalogue' in P) && !('firstEmptySlot' in P));
})();

/* ---- the confirm text of a plugin comes from the language pack and follows a language change ---- */
(function () {
    const store: Record<string, string> = {};
    let asked = '';
    const ctx: {
        console: Console; setTimeout(): number; clearTimeout(): void; JSON: JSON; URL: typeof URL;
        localStorage: { getItem(k: string): string | null; setItem(k: string, v: unknown): void; removeItem(k: string): void };
        document: { getElementById(): null; querySelector(): null; querySelectorAll(): never[]; currentScript: null };
        confirm(t: string): boolean;
        window?: typeof ctx;
        _lmUsGate?(n: number, code: string, ask: boolean): boolean;
        LMi18n?: { setLang(l: string, opts?: { save?: boolean }): void };
    } = {
        console, setTimeout: () => 0, clearTimeout: () => { }, JSON, URL,
        localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
        document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], currentScript: null },
        confirm: t => { asked = t; return false; }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    i18n(ctx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'plugins.js'), 'utf8'), ctx);
    const ok = ctx._lmUsGate!(1, HEAD, true);
    check('plugins: a refused confirm does not run the plugin', ok === false);
    check('plugins: confirm text from the language pack', asked.indexOf(i18n.t('modules.plugins.confirmRun', ['Kill counter'])) === 0 && asked.indexOf('- ' + i18n.t('modules.plugins.permChatRead')) !== -1 && asked.indexOf(i18n.t('modules.plugins.confirmFull')) !== -1);
    ctx.LMi18n!.setLang('el', { save: false });
    ctx._lmUsGate!(1, HEAD, true);
    check('plugins: confirm text follows a language change', asked.indexOf(i18n.t('modules.plugins.confirmRun', ['Kill counter'], 'el')) === 0 && asked.indexOf(i18n.t('modules.plugins.permChatRead', null, 'el')) !== -1 && asked.indexOf(i18n.t('modules.plugins.confirmFull')) === -1);
})();

/* ---- a third-party URL slot runs at start only with the code that was approved ---- */
check('sha256 matches the standard digest', P.sha256('abc') === crypto.createHash('sha256').update('abc').digest('hex') && P.sha256('é★') === crypto.createHash('sha256').update('é★', 'utf8').digest('hex'));
(function () {
    const store: Record<string, string> = { Userscript2: 'https://example.com/p.js' };
    let asks = 0, answer = true;
    const ctx: {
        console: Console; setTimeout(): number; clearTimeout(): void; JSON: JSON; URL: typeof URL;
        localStorage: { getItem(k: string): string | null; setItem(k: string, v: unknown): void; removeItem(k: string): void };
        document: { getElementById(): null; querySelector(): null; querySelectorAll(): never[]; currentScript: null };
        confirm(): boolean;
        window?: typeof ctx;
        _lmUsGate?(n: number, code: string, ask: boolean): boolean;
        _lmPluginsLoaded?: boolean;
    } = {
        console, setTimeout: () => 0, clearTimeout: () => { }, JSON, URL,
        localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
        document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], currentScript: null },
        confirm: () => { asks++; return answer; }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    i18n(ctx);
    const plugSrc = fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'plugins.js'), 'utf8');
    vm.runInContext(plugSrc, ctx);
    check('third-party slot: never approved, the start asks first', ctx._lmUsGate!(2, 'one()', false) === true && asks === 1);
    ctx._lmPluginsLoaded = false; vm.runInContext(plugSrc, ctx); /* a new page: nothing confirmed in memory */
    asks = 0;
    check('third-party slot: the approved code starts without asking', ctx._lmUsGate!(2, 'one()', false) === true && asks === 0);
    answer = false;
    check('third-party slot: changed code is asked about and not run when refused', ctx._lmUsGate!(2, 'two()', false) === false && asks === 1);
    check('third-party slot: refused code stays unapproved', ctx._lmUsGate!(2, 'two()', false) === false && asks === 2);
    store.Userscript2 = 'https://www.legendmod.ml/p.js'; asks = 0;
    check('official slot: starts without asking', ctx._lmUsGate!(2, 'three()', false) === true && asks === 0);
    /* a URL the browser still fetches from a third party but that is not a plain http(s) address:
     * never run unchecked (not at start, not when typed in, not even when the confirm would say yes) */
    answer = true;
    const odd = ['//evil.example/x.js', '\\\\evil.example\\x.js', 'https:\\\\evil.example/x.js', 'ht\ttps://evil.example/x.js', ' //evil.example/x.js '];
    check('odd third-party URLs: refused without running', odd.every(u => {
        store.Userscript3 = u; asks = 0;
        return ctx._lmUsGate!(3, 'four()', false) === false && ctx._lmUsGate!(3, 'four()', true) === false && asks === 0;
    }));
    store.Userscript3 = ''; asks = 0;
    check('pasted code without a URL still runs', ctx._lmUsGate!(3, 'five()', false) === true && asks === 0);
    store.Userscript3 = 'null';
    check('an old "null" URL value counts as no URL', ctx._lmUsGate!(3, 'five()', false) === true);
})();

/* ---- the Plugins view in a small fake page (plugins.js mounted on the User Scripts panel) ----
 * its messages go through the toast owner, LM.ui.toast (utils/html-escape.js, theme/ui-kit.js, loaded
 * first unless noOwner: then they are not shown) */
function pluginsPage(store: Record<string, string>, noOwner?: boolean) {
    interface PlugDomEl {
        tagName: string; children: PlugDomEl[]; attrs: Record<string, string>; on: Record<string, Array<(ev: unknown) => void>>;
        style: Record<string, unknown>; className: string; id: string; value: string; checked: boolean; disabled: boolean; scrollTop: number; _t: string;
        textContent: string;
        classList: { toggle(): void; add(): void; remove(): void };
        appendChild(c: PlugDomEl): PlugDomEl; insertBefore(c: PlugDomEl): PlugDomEl;
        setAttribute(k: string, v: unknown): void; getAttribute(k: string): string | null; hasAttribute(k: string): boolean;
        addEventListener(t: string, f: (ev: unknown) => void): void; querySelector(): null; closest(): null;
    }
    const timers: Array<() => void> = [], toasts: string[] = [], els: PlugDomEl[] = [];
    let confirms = 0;
    const mk = (tag: string): PlugDomEl => {
        const e: PlugDomEl = {
            tagName: String(tag).toUpperCase(), children: [], attrs: {}, on: {}, style: {}, className: '', id: '', value: '', checked: false, disabled: false, scrollTop: 0, _t: '',
            get textContent() { return this._t; }, set textContent(v: string) { this._t = String(v); this.children = []; },
            classList: { toggle() { }, add() { }, remove() { } },
            appendChild(c) { this.children.push(c); return c; }, insertBefore(c) { this.children.push(c); return c; },
            setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }, hasAttribute(k) { return k in this.attrs; },
            addEventListener(t, f) { (this.on[t] = this.on[t] || []).push(f); }, querySelector: () => null, closest: () => null
        };
        els.push(e);
        return e;
    };
    const byId = (id: string) => els.find((e) => e.id === id) || null;
    ['Userscriptshud2', 'userscripts'].concat([1, 2, 3, 4, 5].map((n) => 'Userscripttexture' + n)).forEach((id) => { mk('div').id = id; });
    for (let n = 1; n <= 5; n++) byId('Userscripttexture' + n)!.value = store['Userscripttexture' + n] || '';
    const ctx: {
        console: Console; JSON: JSON; URL: typeof URL; setTimeout(f: () => void): number; clearTimeout(): void;
        localStorage: { getItem(k: string): string | null; setItem(k: string, v: unknown): void; removeItem(k: string): void };
        document: { getElementById: typeof byId; querySelector(): null; querySelectorAll(): never[]; createElement: typeof mk; createTextNode(t: string): PlugDomEl; head: PlugDomEl; currentScript: { text: string } | null };
        confirm(): boolean;
        toastr: { info(m: string): void; warning(m: string): void; error(m: string): void; success(m: string): void };
        _lmUsRan: Record<number, string>;
        window?: typeof ctx;
        _lmUsGate?(n: number, code: string, ask: boolean): boolean;
        LMPlugins?: { ready(o: { onDisable(): void }): void; list(): Array<{ status: string }>; setEnabled(n: number, v: boolean): boolean };
        LM?: { ui?: { toast?: unknown } };
    } = {
        console, JSON, URL, setTimeout: (f) => { timers.push(f); return timers.length; }, clearTimeout: () => { },
        localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
        document: { getElementById: byId, querySelector: () => null, querySelectorAll: () => [], createElement: mk, createTextNode: () => mk('#text'), head: mk('head'), currentScript: null },
        confirm: () => { confirms++; return true; },
        toastr: { info: (m) => toasts.push('info:' + m), warning: (m) => toasts.push('warning:' + m), error: (m) => toasts.push('error:' + m), success: (m) => toasts.push('success:' + m) },
        _lmUsRan: {}
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    i18n(ctx);
    /* LM.ui.el builds the window in both cases; noOwner takes the toast owner away */
    for (const f of ['utils/html-escape.js', 'theme/ui-kit.js']) vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'modules', f), 'utf8'), ctx);
    if (noOwner && ctx.LM && ctx.LM.ui) delete ctx.LM.ui.toast;
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'plugins.js'), 'utf8'), ctx);
    const flush = (): void => { for (let i = 0; i < 20 && timers.length; i++) timers.splice(0).forEach((f) => f()); };
    flush();
    const walk = (e: PlugDomEl, f: (x: PlugDomEl) => boolean): PlugDomEl | null => { if (f(e)) return e; for (const c of e.children) { const r = walk(c, f); if (r) return r; } return null; };
    return {
        ctx, store, toasts, flush, byId, confirms: () => confirms,
        /* the "Runs at start" switch of slot n in the Plugins view (null: none drawn) */
        toggle: (n: number) => walk(byId('lm-us-ext')!, (e) => e.getAttribute('data-slot-toggle') === String(n)),
        /* the editor's box of slot n loses focus (the panel's focusout) */
        leave: (id: string) => { byId('userscripts')!.on.focusout.forEach((f) => f({ target: byId(id) })); flush(); }
    };
}
/* R8-1: clearing the code of a slot without a URL whose plugin runs stops it as Erase does (the slot
 * is empty then: the Plugins view has no switch for it) */
(function () {
    const pg = pluginsPage({ Userscripttexture1: HDR, UserscriptEnabled1: '1' });
    let stops = 0;
    pg.ctx._lmUsRan[1] = HDR;
    pg.ctx.document.currentScript = { text: HDR };
    pg.ctx.LMPlugins!.ready({ onDisable: () => { stops++; } });
    pg.ctx.document.currentScript = null;
    pg.flush();
    const before = pg.ctx.LMPlugins!.list()[0].status;
    pg.byId('Userscripttexture1')!.value = ''; pg.store.Userscripttexture1 = ''; pg.store.UserscriptEnabled1 = '0';
    pg.leave('Userscripttexture1');
    check('R8-1: cleared code of a running pasted plugin: stopped (onDisable), the off message, no switch left', before === 'running' && stops === 1 &&
        pg.ctx.LMPlugins!.list()[0].status === '' && pg.toasts.join('|') === 'info:' + i18n.t('modules.plugins.offToast', [1]) && pg.toggle(1) === null, { before, stops, toasts: pg.toasts });
    pg.leave('Userscripttexture1');
    check('R8-1: leaving the empty box again stops nothing more', stops === 1 && pg.toasts.length === 1);
    const pg2 = pluginsPage({ Userscripttexture2: HDR, UserscriptEnabled2: '1' });
    let stops2 = 0;
    pg2.ctx._lmUsRan[2] = HDR;
    pg2.ctx.document.currentScript = { text: HDR };
    pg2.ctx.LMPlugins!.ready({ onDisable: () => { stops2++; } });
    pg2.ctx.document.currentScript = null;
    pg2.leave('Userscripttexture2');
    check('R8-1: leaving the box of a slot that keeps its code stops nothing', stops2 === 0 && pg2.ctx.LMPlugins!.list()[1].status === 'running');
})();
/* R8-2: a slot whose URL the start refuses (not a plain http(s) address) with pasted code: its switch
 * does not turn on (no confirm, nothing stored), the view says why, Load says so too */
(function () {
    const pg = pluginsPage({ Userscript2: '//evil.example/x.js', Userscripttexture2: 'x()', UserscriptEnabled2: '0' });
    const find = (t: string) => { const w = (e: { _t: string; children: Array<{ _t: string; children: never[] }> }): boolean => e._t === t || e.children.some(w); return w(pg.byId('lm-us-ext') as never); };
    check('R8-2: the switch of a refused URL cannot be turned on', !!pg.toggle(2) && pg.toggle(2)!.disabled === true);
    const r = pg.ctx.LMPlugins!.setEnabled(2, true);
    pg.flush();
    check('R8-2: turning it on anyway: refused, not asked, not stored', r === false && pg.confirms() === 0 && pg.store.UserscriptEnabled2 === '0', { r, confirms: pg.confirms(), on: pg.store.UserscriptEnabled2 });
    check('R8-2: Load of a refused URL: not run and a message says why', pg.ctx._lmUsGate!(2, 'x()', true) === false && pg.confirms() === 0 &&
        pg.toasts.join('|') === 'warning:' + i18n.t('modules.plugins.badUrlToast', [2]), pg.toasts);
    const bare = pluginsPage({ Userscript2: '//evil.example/x.js', Userscripttexture2: 'x()', UserscriptEnabled2: '0' }, true), gate = bare.ctx._lmUsGate;
    check('R8-2: without the toast owner (LM.ui.toast) the refusal still holds and no message is shown (fails closed)',
        typeof gate === 'function' && gate(2, 'x()', true) === false && bare.toasts.length === 0, bare.toasts);
    const on = pluginsPage({ Userscript3: 'https://ex.com/my script.js', Userscripttexture3: 'x()', UserscriptEnabled3: '1' });
    const findOn = (t: string) => { const w = (e: { _t: string; children: Array<{ _t: string; children: never[] }> }): boolean => e._t === t || e.children.some(w); return w(on.byId('lm-us-ext') as never); };
    check('R8-2: a slot still on with a refused URL says it does not run and can be turned off', findOn(i18n.t('modules.plugins.stBadUrl')) &&
        on.toggle(3)!.disabled === false && on.ctx.LMPlugins!.setEnabled(3, false) === false && on.store.UserscriptEnabled3 === '0');
    check('R9-4: a slot that is off with a refused URL says why its switch is greyed (not just "off")', find(i18n.t('modules.plugins.stBadUrl')) && !find(i18n.t('modules.plugins.stOff')));
})();

/* ---- the User Scripts window (userscripts/userscripts.js) in a small fake jQuery ---- */
(function () {
    const store: Record<string, string> = { UserscriptEnabledInit: '1', Userscripttexture1: 'old()', UserscriptEnabled1: '1', Userscripttext11: 'Mine' };
    interface JqNode {
        v: string; txt: string; on: { blur: Array<(this: JqNode, e: unknown) => void>; click: Array<(this: JqNode, e: unknown) => void> };
        val(x?: unknown): unknown; text(x?: unknown): unknown; blur(f?: (this: JqNode, e: unknown) => void): JqNode;
        click(f?: (this: JqNode, e: unknown) => void): JqNode;
        after(): JqNode; hide(): JqNode; show(): JqNode; toggle(): JqNode; append(): JqNode;
    }
    const els: Record<string, JqNode> = {}, gets: string[] = [], timers: Array<() => void> = [];
    const node = (sel: string): JqNode => els[sel] || (els[sel] = {
        v: '', txt: '', on: { blur: [], click: [] },
        val(x) { if (x === undefined) return this.v; this.v = x == null ? '' : String(x); return this; },
        text(x) { if (x === undefined) return this.txt; this.txt = String(x); return this; },
        blur(f) { if (f) this.on.blur.push(f); else this.on.blur.forEach((h) => h.call(this, { isTrigger: true })); return this; },
        click(f) { if (f) this.on.click.push(f); else this.on.click.forEach((h) => h.call(this, { isTrigger: true })); return this; },
        after() { return this; }, hide() { return this; }, show() { return this; }, toggle() { return this; }, append() { return this; }
    });
    const $: ((sel: string) => JqNode) & { get?: (u: string) => void } = (sel: string) => node(sel);
    $.get = (u: string) => { gets.push(u); };
    const ctx: {
        console: Console; setTimeout(f: () => void): number; $: typeof $; _lmUsGate(): boolean;
        localStorage: { getItem(k: string): string | null; setItem(k: string, v: unknown): void };
        document: { getElementById(id: string): unknown; createElement(): Record<string, unknown> };
        window?: typeof ctx;
        Userscripttext11?: () => void;
        LMPlugins?: { _pure: PluginsPure };
    } = {
        console, setTimeout: (f) => { timers.push(f); return 0; }, $, _lmUsGate: () => true,
        localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
        document: {
            getElementById: (id) => (id === 'userscripts' ? null : { get value() { return node('#' + id).v; }, set value(x: string) { node('#' + id).val(x); } }),
            createElement: () => ({})
        }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    testHelpers.loadNamespace(ctx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'userscripts', 'userscripts.js'), 'utf8'), ctx);
    const user = (sel: string, v: string) => { node(sel).v = v; node(sel).on.blur.forEach((h) => h.call(node(sel), { isTrigger: false })); };
    check('user scripts: a slot with pasted code starts with it', node('#Userscripttexture1').v === 'old()' && node('#Userscriptpages3>option:nth-child(1)').txt === 'Mine');
    user('#Userscripttexture1', '');
    check('user scripts: clearing the pasted code (no URL) is saved and turns the slot off', store.Userscripttexture1 === '' && store.UserscriptEnabled1 === '0');
    node('#UserscripttextA').v = ''; ctx.Userscripttext11!();
    check('user scripts: a cleared name gives the slot its default name back', store.Userscripttext11 === '' && node('#Userscriptpages3>option:nth-child(1)').txt === 'lmx.sn.scriptN');
    /* R9-3: before plugins.js (LMPlugins) is loaded the URL box waits for its address check: a URL
     * it refuses is never fetched, not even once at the page start */
    user('#UserscriptB', 'https://user:pw@ex.com/early.js');
    check('R9-3: plugins.js not loaded yet: the address is not fetched, it waits', gets.length === 0 && timers.length === 1, { gets, timers: timers.length });
    ctx.LMPlugins = { _pure: P };
    timers.splice(0).forEach((f) => f());
    check('R9-3: plugins.js loaded: its check refuses the address, nothing fetched, the slot off', gets.length === 0 && store.UserscriptEnabled2 === '0' && !timers.length, gets);
    delete ctx.LMPlugins;
    user('#UserscriptB', 'https://ex.com/late.js');
    ctx.LMPlugins = { _pure: P };
    timers.splice(0).forEach((f) => f());
    check('R9-3: plugins.js loaded: an address its check takes is fetched then, the slot on', gets.join() === 'https://ex.com/late.js' && store.UserscriptEnabled2 === '1', gets);
    gets.length = 0;
    /* the URL box fetches only a plain http(s) address */
    for (const u of ['//evil.example/x.js', '\\\\evil.example\\x.js', 'https:\\\\evil.example/x.js']) user('#UserscriptB', u);
    check('user scripts: a URL that is not http(s) is not fetched and leaves the slot off', gets.length === 0 && store.UserscriptEnabled2 === '0', gets.join());
    user('#UserscriptB', 'https://example.com/p.js');
    check('user scripts: an http(s) URL is fetched and the slot on', gets.join() === 'https://example.com/p.js' && store.UserscriptEnabled2 === '1', gets.join());
    /* R8-3: with plugins.js loaded the URL box fetches only what its check runs (safeUrl) */
    gets.length = 0;
    const refused = ['https://ex.com/my script.js', "https://ex.com/it's.js", 'https://user:pw@ex.com/x.js', 'https://ex.com/' + 'a'.repeat(620)];
    refused.forEach((u) => user('#UserscriptC', u));
    check('R8-3: a URL the plugin check refuses is not fetched from the third party and leaves the slot off', gets.length === 0 && store.UserscriptEnabled3 === '0', gets);
    user('#UserscriptC', ' https://ex.com/x.js?v=1 ');
    check('R8-3: a plain http(s) URL is still fetched and the slot on', gets.join() === ' https://ex.com/x.js?v=1 ' && store.UserscriptEnabled3 === '1', gets);
})();

/* ---- Lab storage ---- */
check('lab store: only valid ids that are on', JSON.stringify(L.validateStore('{"v":1,"on":{"a":true,"b":false,"c":"true","bad id":true,"__proto__":true,"x.y-z_1":true}}').on) === JSON.stringify({ a: true, 'x.y-z_1': true }));
check('lab store: broken values give an empty store', Object.keys(L.validateStore('{').on).length === 0 && Object.keys(L.validateStore({ on: [] }).on).length === 0 && Object.keys(L.validateStore(null).on).length === 0);
check('lab experiment checked', L.validateExperiment({ id: 'a', name: ' A\u0000 ', onEnable: 5 })!.name === 'A' && L.validateExperiment({ id: 'a', name: 'A' })!.onEnable === null);
check('lab experiment needs an id and a name', !L.validateExperiment({ id: '1a', name: 'A' }) && !L.validateExperiment({ id: 'a' }) && !L.validateExperiment(null));

/* ---- Lab in a page stub: off by default, on/off calls, stored apart, reset ---- */
(function () {
    const store: Record<string, string> = {};
    const ctx: {
        console: Console; setTimeout(): number; JSON: JSON;
        localStorage: { getItem(k: string): string | null; setItem(k: string, v: unknown): void; removeItem(k: string): void };
        document: { querySelector(): null; getElementById(): null; currentScript?: { text: string } | null };
        confirm(): boolean;
        window?: typeof ctx;
        LMLab?: {
            list(): Array<{ id: string; slot: number }>;
            isEnabled(id: string): boolean;
            register(o: { id: string; name: string; onEnable?(): void; onDisable?(): void }): boolean;
            set(id: string, on: boolean): boolean;
            reset(force: boolean): void;
            open(): void;
            _mount(): boolean;
        };
        _lmUsRan?: Record<number, string>;
        LMPlugins?: { _refresh(): void; open(v: string): void };
    } = {
        console, setTimeout: () => 0, JSON,
        localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
        document: { querySelector: () => null, getElementById: () => null },
        confirm: () => true
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    i18n(ctx);
    vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'lab.js'), 'utf8'), ctx);
    const Lab = ctx.LMLab!;
    /* the old frame time experiment is the stats option showStatsFrameTime (developers/tests/frametime.js) */
    check('lab: no built-in experiment left', Lab.list().length === 0 && !Lab.isEnabled('frameTime'));
    let on = 0, off = 0;
    check('lab: register', Lab.register({ id: 'demo', name: 'Demo', onEnable: () => on++, onDisable: () => off++ }) === true);
    check('lab: same id twice is refused', Lab.register({ id: 'demo', name: 'Again' }) === false);
    Lab.set('demo', true);
    check('lab: on calls onEnable and is stored in its own key', on === 1 && (JSON.parse(store.lmLab) as { on: { demo: boolean } }).on.demo === true && !('ogarioSettings' in store));
    check('lab: an unknown id is not switched', Lab.set('frameTime', true) === false && !Lab.isEnabled('frameTime'));
    Lab.set('demo', false);
    check('lab: off calls onDisable', off === 1 && !(JSON.parse(store.lmLab) as { on: { demo: boolean } }).on.demo);
    Lab.register({ id: 'thrower', name: 'T', onEnable: () => { throw new Error('x'); } });
    const ow = console.warn; console.warn = () => { };
    Lab.set('thrower', true);
    console.warn = ow;
    check('lab: a throwing onEnable does not break it', Lab.isEnabled('thrower'));
    Lab.reset(true);
    check('lab: reset turns all off and clears the key', !Lab.isEnabled('demo') && !Lab.isEnabled('thrower') && !('lmLab' in store));
    store.lmLab = JSON.stringify({ v: 1, on: { later: true } });
    let late = 0;
    Lab.register({ id: 'later', name: 'Later', onEnable: () => late++ });
    check('lab: left on -> onEnable at registration', late === 1 && Lab.isEnabled('later'));
    /* shown in the User Scripts window: under the plugin whose slot registered it at its top level */
    const code = '/* slot 2 plugin */ LMLab.register(...)';
    ctx._lmUsRan = { 2: code };
    ctx.document.currentScript = { text: code };
    let redraws = 0, opened: string | null = null;
    ctx.LMPlugins = { _refresh: () => { redraws++; }, open: v => { opened = v; } };
    Lab.register({ id: 'fromSlot', name: 'From slot 2' });
    ctx.document.currentScript = { text: 'another script' };
    Lab.register({ id: 'outside', name: 'Outside' });
    ctx.document.currentScript = null;
    const byId: Record<string, { id: string; slot: number }> = {}; Lab.list().forEach(x => { byId[x.id] = x; });
    check('lab: an experiment knows the slot of the plugin that added it', byId.fromSlot.slot === 2 && byId.outside.slot === 0 && byId.demo.slot === 0);
    check('lab: a registration redraws the User Scripts window', redraws === 2);
    Lab.set('outside', true);
    check('lab: a switch redraws it', redraws === 3);
    Lab.open();
    check('lab: open() opens the User Scripts window at the experiments', opened === 'experiments');
    check('lab: _mount kept for old scripts', Lab._mount() === true);
    Lab.reset(true);
})();

/* ---- the old "Open the Lab" hotkey and the removed User Scripts hotkey: their keys are free again
 * (ogario.v4.js lmRenameOldHotkeys, which loadHotkeys uses) ---- */
(function () {
    const v4src = readEngineCore(root);
    const a = v4src.indexOf('function lmRenameOldHotkeys(map) {'), b = v4src.indexOf('\n}', a);
    check('loadHotkeys drops the Lab hotkey', a > 0 && b > a && v4src.indexOf('lmRenameOldHotkeys(hotkeys);') > 0);
    if (!(a > 0 && b > a)) return;
    const run = (hk: Record<string, string>) => { vm.runInNewContext(v4src.slice(a, b + 2) + '\nlmRenameOldHotkeys(hotkeys);', { hotkeys: hk }); return hk; };
    const one = run({ L: 'hk-lmLab', '': 'hk-lmPlugins', W: 'hk-moveUp' });
    check('Lab key and User Scripts entry freed, other keys stay', JSON.stringify(one) === JSON.stringify({ W: 'hk-moveUp' }));
    const two = run({ L: 'hk-lmLab', U: 'hk-lmPlugins' });
    check('Lab key and User Scripts key freed', JSON.stringify(two) === '{}');
    const three = run({ '': 'hk-lmLab' });
    check('no key: nothing bound', !('' in three));
})();

/* ---- LMEvents: nothing is built or frozen while nobody listens ---- */
const v4 = readEngineCore(root);
(function () {
    const a = v4.indexOf('/* LMEvents: hooks for user scripts');
    const b = v4.indexOf('window.spects = window.spects');
    const ctx: {
        console: Console; window?: typeof ctx;
        LMEvents?: { emit(n: string, d: unknown): void; _has(n: string): boolean; on(n: string, f: (d: Record<string, unknown>) => void): void; off(n: string, f: (d: Record<string, unknown>) => void): void; api: { getContext(): string } };
        LMPractice?: { on: boolean } | null; _lmEvReplayOn?: boolean;
    } = { console };
    ctx.window = ctx;
    vm.runInNewContext(v4.slice(a, b), ctx);
    const E = ctx.LMEvents!;
    const data = { a: { b: 1 } };
    E.emit('split', data);
    check('emit without listeners leaves the data untouched (not frozen)', !Object.isFrozen(data) && !Object.isFrozen(data.a));
    check('_has is false without listeners', ['split', 'merge', 'gameModeChange', 'multiboxSwap', 'replayStart', 'replayStop', 'settingsChange'].every(n => !E._has(n)));
    let got: Record<string, unknown> | null = null; const f = (d: Record<string, unknown>) => { got = d; };
    E.on('settingsChange', f);
    E.emit('settingsChange', { key: 'showGrid', value: true });
    check('a listener gets frozen data', !!got && (got as { key: string }).key === 'showGrid' && Object.isFrozen(got));
    E.off('settingsChange', f);
    check('_has false again after off', !E._has('settingsChange'));
    /* every event says where it comes from (audit A16) */
    const seen: unknown[] = []; const g = (d: Record<string, unknown>) => { seen.push(d.context); };
    E.on('spawn', g);
    E.emit('spawn', { time: 1 });
    ctx.LMPractice = { on: true }; E.emit('spawn', { time: 2 });
    ctx.LMPractice = null; ctx._lmEvReplayOn = true; E.emit('spawn', { time: 3 });
    ctx._lmEvReplayOn = false;
    E.off('spawn', g);
    check('events carry their context: live, practice, replay', seen.join() === 'live,practice,replay');
    check('api.getContext', typeof E.api.getContext === 'function' && E.api.getContext() === 'live');
})();

/* every emit of the new events sits inside a _has() check of the same event. Read without the
 * comments (a comment naming an event or an emit does not count): the scanned code of
 * lib/jsscan.js keeps the quotes of the strings, their text is taken back from the source. With the
 * game mode's writer lmSetGameMode (world-state.js, after its merge block, so not in the rebuilt
 * engine), the one sender of gameModeChange (EV-10a) */
const v4nc = (function () {
    const r = jsscan.scan(v4 + sourcePaths.readWorldSetters()), c = r.code;
    let out = '';
    for (let i = 0; i < c.length; i++) {
        const q = c[i];
        if (q !== "'" && q !== '"' && q !== '`') { out += q; continue; }
        const k = c.indexOf(q, i + 1);
        if (k < 0) { out += c.slice(i); break; }
        out += r.src.slice(i, k + 1); i = k;
    }
    return out;
})();
['split', 'merge', 'gameModeChange', 'multiboxSwap', 'replayStart', 'replayStop', 'settingsChange'].forEach(function (name) {
    const re = new RegExp("LMEvents\\.emit\\('" + name + "'", 'g');
    const literal: number[] = []; let m: RegExpExecArray | null;
    while ((m = re.exec(v4nc))) literal.push(m.index);
    /* the replay events are emitted through one helper by variable name: var name = ... 'replayStart' ...;
     * if (!window.LMEvents._has(name)) return; ... window.LMEvents.emit(name, */
    const helper = /var name = ([^;\n]*);\s*if \(!window\.LMEvents\._has\(name\)\)\s+return;[\s\S]{0,400}window\.LMEvents\.emit\(name,/.exec(v4nc);
    const viaHelper = (name === 'replayStart' || name === 'replayStop') && !!helper && helper[1].indexOf("'" + name + "'") !== -1;
    check(name + ': emitted', literal.length > 0 || viaHelper);
    const guarded = literal.every(function (i) {
        const before = v4nc.slice(Math.max(0, i - 900), i);
        const lastHas = before.lastIndexOf("_has('" + name + "')");
        return lastHas !== -1 && !/\n {8}[a-zA-Z_]+\([^)]*\) \{/.test(before.slice(lastHas));
    });
    check(name + ': every emit is guarded by _has(\'' + name + '\')', guarded);
});
check('disconnect: every emit is guarded by _has(\'disconnect\')', (function () {
    const i = v4.indexOf("LMEvents.emit('disconnect'");
    return i > 0 && v4.slice(i - 300, i).indexOf("_has('disconnect')") !== -1;
})());
/* death scope (unit / scope) and the disconnect event, with the real code */
(function () {
    const a = v4.indexOf('/* LMEvents: hooks for user scripts');
    const b = v4.indexOf('window.spects = window.spects');
    const s = v4.indexOf('function lmDeathScope(unit) {'), e = v4.indexOf('window.lmDeathScope = lmDeathScope;', s);
    const c0 = v4.indexOf('var _lmClosedAlive = !!this.play;'), c1 = v4.indexOf('/* ── Reconnect with mutual exclusion', c0);
    if (a < 0 || b < 0 || s < 0 || e < 0 || c0 < 0 || c1 < 0) { check('death scope / disconnect code found', false); return; }
    const countReset = differential.method(v4, '_lmClearServerCounts');
    const ctx: {
        console: Console; menus: number; window?: typeof ctx;
        lmDeathScope?: (u: number) => string;
        spects?: unknown[]; legendmod?: { play: boolean; ws?: string };
        LMEvents?: { on(n: string, f: (d: Record<string, unknown>) => void): void; off(n: string, f: (d: Record<string, unknown>) => void): void };
        onCloseTail?: (this: { play: boolean; ws: string }, e: unknown) => void;
        _lmReplayQuiet?: boolean; LMPractice?: { on: boolean } | null;
    } = { console, menus: 0 };
    ctx.window = ctx;
    /* + the isLegendWorld writer the close resets through (world-state.js lmSetLegendWorld, STATE-7) */
    vm.runInNewContext(v4.slice(a, b) + '\n' + v4.slice(s, e) + sourcePaths.readWorldSetters() +
        '\nfunction _lmHostOnly(u) { return String(u || "").replace(/^wss?:\\/\\//, "").split(/[/?]/)[0]; }' +
        '\nvar application = { showMenu: function () { window.menus++; } };' +
        '\nwindow.onCloseTail = function (t) {\nvar lastWs = this.ws, closeSeq = this._connectSeq, LM = this, ogario = {};\nif (!this._clearKeepalives) this._clearKeepalives = function () {};\nthis._lmClearServerCounts = ({' + countReset + '})._lmClearServerCounts;\n' + v4.slice(c0, c1) + '\n};', ctx);
    const scope = ctx.lmDeathScope!;
    const unit = (n: number, active: boolean, player?: boolean) => ({ number: n, active: active, player: player !== false });
    ctx.legendmod = { play: false };
    ctx.spects = [];
    check('death scope: main player, no units: all', scope(0) === 'all');
    ctx.spects = [unit(1, true), unit(2, false)];
    check('death scope: main player, a unit alive: unit (no Game Over)', scope(0) === 'unit');
    ctx.spects = [unit(1, false), unit(2, false)];
    check('death scope: main player, every unit dead: all', scope(0) === 'all');
    ctx.spects = [unit(1, true, false), unit(2, true, false)];
    check('death scope: Full Map / in-game spectators are no units', scope(0) === 'all');
    ctx.spects = [unit(1, true), unit(2, false)];
    check('death scope: unit 1 itself does not count for its own death', scope(1) === 'all');
    ctx.legendmod.play = true;
    check('death scope: a unit dies, the main player lives: unit', scope(2) === 'unit');
    /* disconnect */
    const got: Array<{ server: string; code: number; clean: boolean; playing: boolean; context: string }> = [];
    const f = (d: Record<string, unknown>) => { got.push(d as { server: string; code: number; clean: boolean; playing: boolean; context: string }); };
    ctx.LMEvents!.on('disconnect', f);
    const main: { play: boolean; ws: string } = { play: true, ws: 'wss://live-arena-abc.agar.io:443/?token=x' };
    ctx.legendmod = main;
    ctx.onCloseTail!.call(main, { code: 1006, wasClean: false, reason: 'secret' });
    const d = got[0];
    check('disconnect: sent for the main connection with host, code, clean, playing',
        got.length === 1 && d.server === 'live-arena-abc.agar.io:443' && d.code === 1006 && d.clean === false && d.playing === true && d.context === 'live' && !('reason' in d) && Object.isFrozen(d));
    check('disconnect: the life still ends (menu)', (main.play as boolean) === false && ctx.menus === 1);
    ctx.onCloseTail!.call({ play: true, ws: 'wss://x' }, { code: 1000, wasClean: true });
    check('disconnect: not for another connection (units, spectators)', got.length === 1);
    ctx.onCloseTail!.call(main as { play: boolean; ws: string }, undefined);
    check('disconnect: no close event object: code 0, not clean, not playing', got.length === 2 && got[1].code === 0 && got[1].clean === false && got[1].playing === false);
    ctx._lmReplayQuiet = true;
    ctx.onCloseTail!.call(main as { play: boolean; ws: string }, { code: 1000 });
    ctx._lmReplayQuiet = false;
    check('disconnect: none while Replay Studio rebuilds', got.length === 2);
    ctx.LMPractice = { on: true };
    ctx.onCloseTail!.call(main as { play: boolean; ws: string }, { code: 1000, wasClean: true });
    ctx.LMPractice = null;
    check('disconnect: practice arena context is reported', got.length === 3 && got[2].context === 'practice');
    ctx.LMEvents!.off('disconnect', f);
})();
/* the data of 'split' and 'merge' is only collected while someone listens */
check('merges are only counted while someone listens', /window\.LMEvents\._has\('merge'\) && \(eaterID\.isPlayerCell/.test(v4));
check('one split emitter: every split emit carries the cell count before it', (v4.match(/LMEvents\.emit\('split'/g) || []).length === 4 && (v4.match(/LMEvents\.emit\('split', \{ time: Date\.now\(\), count: \d, before: this\.playerCells \? this\.playerCells\.length : 0 \}\)/g) || []).length === 4);

console.log(fail ? fail + ' failed' : 'all plugin and lab checks passed');
process.exit(fail ? 1 : 0);
