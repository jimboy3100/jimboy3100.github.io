/* Public API contract (owner plan "new 7", 12: versioned public API contracts). Code outside the mod
 * relies on names Legend Mod creates: userscripts and addons (LMexpress/addons/, ExampleScripts/),
 * user scripts and plugins (developers/LMEvents.md), the mobile app (LMmobile/LMmobile.ts), the
 * extension (LMexpress/extension/content.js), the loaders (developers/loader/, the LMexpress.sniff*,
 * legend.sniff2 and lm_extended_ui loader scripts) and the tests (developers/tests/, the browser
 * probes included). developers/tests/fixtures/public-api.json is the snapshot of:
 *   public     window.X names that code outside the mod uses (addons, examples, docs = LMEvents.md
 *            names, mobile, extension, loaders), with who uses them (tests too);
 *   testHooks  window.X names only the tests use;
 *   members  the documented calls and fields of the public objects (LMEvents, LMEvents.api,
 *            lmMbPlayers, application.mb*, LMDyingLight, LMPlugins, LMLab);
 *   addonGlobals  the globals of those lists an addon creates for itself (LMexpress/addons/, standalone
 *            userscripts the examples read), with the addon files that create them;
 *   events   the LMEvents event names (LMEvents.md and every event the code sends); they equal the
 *            keys of LmEventMap (developers/types/modules.d.ts), the payloads emit() is typed with.
 * The check fails when a listed name is no longer there: a public global no LMexpress/ file outside
 * addons/ creates any more (globals.js collect; an addon global: its addon files), a test hook nothing
 * creates any more while a test still uses it (one no test uses either is dropped by --update), a member
 * no LMexpress/ code defines (a key of the object assigned to the global, X.name =; see memberDefined), an event the mod no longer sends (LMexpress/ outside
 * addons/: LMEvents.emit('name'), lmMbPlayerEvent('name') of its _lmMbEvBy table), or LmEventMap, the
 * documented events and the snapshot's events no longer name the same events. Adding is fine (--update adds what the
 * sources use now and moves a test hook outside code starts to use to public; it never removes a public
 * name). A name only the tests use is never public. The public loader and asset URLs are not repeated here:
 * developers/audit/public-urls.json is their contract (developers/audit/deletion-guard.js,
 * developers/tests/repo-integrity.js).
 * Every public name is also declared (developers/types/public-api.d.ts or its domain .d.ts: window.<name> must not
 * resolve through Window's any index) and documented (the generated 'Public window API' table of LMEvents.md);
 * --write writes that table again.
 * Some globals the mod creates are used from another file on purpose and still are no public API: the
 * internal cross-file wiring of INTERNAL below (each with the file that creates it and why it stays
 * internal), which the tests or the mod's own mobile app also read. They are in neither tier, the
 * snapshot never takes them in, and each must still be created by its owner file. A global the mod
 * creates that outside code or a test uses and that is neither in the snapshot nor in INTERNAL fails
 * (--update adds it: public when outside code uses it, else a test hook; or list it in INTERNAL with
 * its owner and reason). A self-test proves that check on a temp copy of an example script with an
 * injected use of a new global.
 * node developers/tests/publicapi.js [--update] [--write] */
'use strict';
import fs = require('fs');
import os = require('os');
import path = require('path');
import tsApi = require('typescript');
import jsscan = require('./lib/jsscan');
import sourceAst = require('./lib/source-ast');
import globalsMod = require('./globals');
const { collect } = globalsMod;

type ScanResult = ReturnType<typeof jsscan.scan>;
interface LiteralKey {
    name: string;
    value: number;
}
interface ResolvedAcc {
    lits: number[];
    vars: string[];
}
/* a public name as the type check sees window.<name>: declared (a property of Window or typeof globalThis,
 * not Window's any index), its type, the files that declare it */
interface PublicDecl {
    name: string;
    declared: boolean;
    any: boolean;
    type: string;
    files: string[];
}
interface PublicApiSnap {
    about?: string;
    public?: Record<string, string[]>;
    testHooks?: string[];
    /* the single list of the snapshots before the split into public and testHooks (read, then rewritten) */
    globals?: Record<string, string[]>;
    addonGlobals?: Record<string, string[]>;
    members: Record<string, string[]>;
    events?: string[];
}

const ROOT = path.join(__dirname, '..', '..');
const SNAP = path.join(__dirname, 'fixtures', 'public-api.json');
const DOC = 'developers/LMEvents.md';
const EVENT_TYPES = 'developers/types/modules.d.ts';
const args = new Set(process.argv.slice(2));
const t0 = Date.now();
const rd = (p: string): string => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const ID = '[A-Za-z_$][\\w$]*';

const { found, scans } = collect();
/* who uses which global: window.X / unsafeWindow.X in the code (comments and strings left out) */
const SOURCES: Record<string, string[]> = {
    addons: jsscan.listJs(ROOT, 'LMexpress/addons', /\.min\.js$|socket/),
    examples: jsscan.listJs(ROOT, 'ExampleScripts'),
    /* the mobile app's page script, the extension's content script, the loaders (the code the userscript and
     * the extension share, the userscript's own adapter, the sniff and extended-UI loader scripts) */
    mobile: ['LMmobile/LMmobile.ts', 'LMmobile/LMmobile-mb.ts'],
    extension: ['LMexpress/extension/content.js'],
    loaders: ['developers/loader/shared.ts', 'developers/loader/userscript.ts', 'LMexpress/legend.sniff2.ts', 'LMexpress/lm_extended_ui.ts']
        .concat(fs.readdirSync(path.join(ROOT, 'LMexpress')).filter((f) => /^LMexpress\.sniff\d*\.ts$/.test(f)).sort().map((f) => 'LMexpress/' + f)),
    tests: jsscan.listJs(ROOT, 'developers/tests', /^developers\/tests\/(out|fixtures)\//)
};
/* name -> who uses it (the SOURCES keys and docs), for the names the mod or an addon creates */
type UseMap = Map<string, Set<string>>;
const used: UseMap = new Map();
/* the test files that use a name, also a name the mod no longer creates (a test hook's users) */
const testUsers = new Map<string, Set<string>>();
const addUse = (to: UseMap, name: string, who: string): void => {
    let set = to.get(name);
    if (!set) { set = new Set(); to.set(name, set); }
    set.add(who);
};
const use = (name: string, who: string, file?: string): void => {
    if (who === 'tests' && file && name !== 'window') {
        let files = testUsers.get(name);
        if (!files) { files = new Set(); testUsers.set(name, files); }
        files.add(file);
    }
    if (!found.has(name) || name === 'window') return;
    addUse(used, name, who);
};
/* the mobile app, the extension and the loaders also write page code into strings (the init call the
 * loaders add to agar.io's page, the extension's page scripts): their string literals are read as code too */
const PAGE_CODE_IN_STRINGS = new Set(['mobile', 'extension', 'loaders']);
const RE_USE = new RegExp('(?:^|[^.\\w$])(?:window|unsafeWindow)\\.(' + ID + ')', 'g');
/* the window.X / unsafeWindow.X names a source of that user reads (comments and strings left out, but
 * the strings of PAGE_CODE_IN_STRINGS users) */
function windowUses(who: string, src: string): string[] {
    const r = jsscan.scan(src);
    const texts = [r.code];
    /* a string literal: the scanned code keeps its quotes and blanks its contents */
    if (PAGE_CODE_IN_STRINGS.has(who)) for (const m of r.code.matchAll(/(['"`])[ \n]*\1/g)) texts.push(r.src.slice((m.index ?? 0) + 1, (m.index ?? 0) + m[0].length - 1));
    const out: string[] = [];
    for (const t of texts) for (const m of t.matchAll(RE_USE)) out.push(m[1]);
    return out;
}
for (const [who, list] of Object.entries(SOURCES)) for (const f of list) for (const n of windowUses(who, rd(f))) use(n, who, f);
/* LMEvents.md: the names in its code (`...` spans and ``` blocks) that start a span or are followed by . or (
 * (not in the generated Public window API table: it lists every public name, it is not a use) */
const TABLE_BEGIN = '<!-- public-window-api:begin (node developers/tests/publicapi.js --write) -->';
const TABLE_END = '<!-- public-window-api:end -->';
/* [start, end) of the generated table region of the document (its markers included), null when it has none */
const tableRegion = (text: string): [number, number] | null => {
    const b = text.indexOf(TABLE_BEGIN), e = text.indexOf(TABLE_END);
    return b !== -1 && e > b ? [b, e + TABLE_END.length] : null;
};
const withoutTable = (text: string): string => { const r = tableRegion(text); return r ? text.slice(0, r[0]) + text.slice(r[1]) : text; };
const doc = withoutTable(rd(DOC));
const docCode = [...doc.matchAll(/```[\s\S]*?```|`[^`\n]+`/g)].map((m) => m[0].replace(/^`+|`+$/g, ''));
for (const c of docCode) for (const m of c.matchAll(new RegExp('(?:^|[^.\\w$])(?:window\\.)?(' + ID + ')(?=\\s*[.(]|$)', 'gm'))) use(m[1], 'docs');

/* the members an object has. In the files that create the global (globals.js): the top-level keys
 * (name:, name() {, get name() {, 'name':, shorthand name) of the object literal assigned to it
 * (window.X = {...}, W.X = {...} with var W = window, var X = ..., defineProperty(window, 'X',
 * { value: ... }), also through a variable (W.X = api; var api = {...}) and a call around it
 * (Object.freeze(api)), and name = / defineProperty(o, 'name') on that variable or on an alias of
 * the global (var DL = W.X). A member path (LMEvents.api) follows the key's value the same way.
 * For the global itself also, anywhere in LMexpress/: X.name = / window.X.name =,
 * defineProperty(X, 'name') and the keys of _lmMergeDescriptors(X, {...}).
 * A key of some other literal of the file (a { get: function } descriptor) does not count. */
const reEsc = (s: string): string => s.replace(/\$/g, '\\$');
const skipWs = (code: string, i: number): number => { while (i < code.length && /\s/.test(code[i])) i++; return i; };
/* the keys at the top level of the object literal whose { is at code[at]: [{ name, value }] (value: the index after its :) */
function literalKeys(r: ScanResult, at: number): LiteralKey[] {
    const code = r.code, out: LiteralKey[] = [];
    let d = 0, keyNext = true;
    for (let k = at + 1; k < code.length; k++) {
        const c = code[k];
        if (c === '{' || c === '(' || c === '[') { if (d === 0 && keyNext && c === '[') keyNext = false; d++; continue; }
        if (c === '}' || c === ')' || c === ']') { if (--d < 0) break; continue; }
        if (d !== 0) continue;
        if (c === ',') { keyNext = true; continue; }
        if (!keyNext || /\s/.test(c)) continue;
        keyNext = false;
        let name: string | null = null, e = k;
        if (c === "'" || c === '"') { e = code.indexOf(c, k + 1); name = r.src.slice(k + 1, e); e++; }
        else {
            const m = new RegExp('^(?:(?:get|set|async|static)\\s+(?=[\\w$\'"]))?\\*?\\s*(' + ID + ')').exec(code.slice(k, k + 120));
            if (!m) continue;
            name = m[1]; e = k + m[0].length;
        }
        const n = skipWs(code, e);
        out.push({ name: name, value: code[n] === ':' ? n + 1 : -1 });
        k = e - 1;
    }
    return out;
}
/* what an expression at code[i] is: { lits: [index of {], vars: [names] } (through ( ), a call's first
 * argument, a variable's definitions in the file; depth-limited) */
function resolveValue(r: ScanResult, i: number, depth: number, acc?: ResolvedAcc): ResolvedAcc {
    const res = acc || { lits: [], vars: [] };
    if (depth > 4) return res;
    const code = r.code;
    i = skipWs(code, i);
    while (code[i] === '(') i = skipWs(code, i + 1);
    if (code[i] === '{') { if (res.lits.indexOf(i) === -1) res.lits.push(i); return res; }
    const m = /^([A-Za-z_$][\w$.]*)\s*(\(|[;,)}\n]|$)/.exec(code.slice(i, i + 200));
    if (!m) return res;
    if (m[2] === '(') return resolveValue(r, i + m[0].length, depth + 1, res);
    if (m[1].indexOf('.') !== -1 || res.vars.indexOf(m[1]) !== -1) return res;
    res.vars.push(m[1]);
    for (const v of code.matchAll(new RegExp('(?:^|[^.\\w$])' + reEsc(m[1]) + '\\s*=(?![=>])', 'g'))) resolveValue(r, (v.index ?? 0) + v[0].length, depth + 1, res);
    return res;
}
/* the window aliases of a file (var W = window), as in jsscan.windowAssignments */
const windowNames = (code: string): string[] => ['window'].concat([...code.matchAll(new RegExp('(?:\\b(?:var|let|const)|,)\\s*(' + ID + ')\\s*=\\s*window\\s*(?=[,;\\n)])', 'g'))].map((m) => m[1]));
/* members a variable gets in the file: v.name = and defineProperty(v, 'name') */
function assignedMembers(r: ScanResult, v: string, d: Set<string>): void {
    for (const m of r.code.matchAll(new RegExp('(?:^|[^.\\w$])' + reEsc(v) + '\\.(' + ID + ')\\s*=(?![=>])', 'g'))) d.add(m[1]);
    for (const m of r.code.matchAll(new RegExp('\\bdefineProperty\\s*\\(\\s*' + reEsc(v) + '\\s*,\\s*([\'"])', 'g'))) { const q = (m.index ?? 0) + m[0].length - 1; d.add(r.src.slice(q + 1, r.src.indexOf(r.src[q], q + 1))); }
}
const membersOf = new Map<string, Set<string>>();
const memberDefined = (obj: string, name: string): boolean => {
    if (!membersOf.has(obj)) {
        const path_ = obj.split('.'), root = path_[0], R = reEsc(root);
        const d = new Set<string>();
        for (const f of new Set((found.get(root) || []).map((w) => w.replace(/:\d+$/, '')))) {
            const r = scans.get(f);
            if (!r) continue;
            const code = r.code, W = '(?:' + windowNames(code).map(reEsc).join('|') + ')';
            let acc: ResolvedAcc = { lits: [], vars: [] };
            for (const m of code.matchAll(new RegExp('(?:^|[^.\\w$])(?:' + W + '\\.)?' + R + '\\s*=(?![=>])', 'g'))) resolveValue(r, (m.index ?? 0) + m[0].length, 0, acc);
            for (const m of code.matchAll(new RegExp('\\bdefineProperty\\s*\\(\\s*' + W + '\\s*,\\s*([\'"])[^\'"\\n]*\\1\\s*,\\s*\\{', 'g'))) {
                /* (the name read from the source: the code has the strings blanked) */
                const mIdx = m.index ?? 0;
                const q = mIdx + m[0].indexOf(m[1], m[0].indexOf(','));
                if (r.src.slice(q + 1, r.src.indexOf(r.src[q], q + 1)) !== root) continue;
                const v = literalKeys(r, mIdx + m[0].length - 1).find((k) => k.name === 'value' && k.value !== -1);
                if (v) resolveValue(r, v.value, 0, acc);
            }
            /* aliases of the global read into a variable: var DL = W.X; */
            const aliases = [...code.matchAll(new RegExp('(?:\\b(?:var|let|const)|,)\\s*(' + ID + ')\\s*=\\s*' + W + '\\.' + R + '\\s*(?=[,;\\n)])', 'g'))].map((m) => m[1]);
            /* a member path: the value of that key of the object found so far */
            for (const seg of path_.slice(1)) {
                const next: ResolvedAcc = { lits: [], vars: [] };
                for (const at of acc.lits) for (const k of literalKeys(r, at)) if (k.name === seg && k.value !== -1) resolveValue(r, k.value, 0, next);
                acc = next;
            }
            for (const at of acc.lits) for (const k of literalKeys(r, at)) d.add(k.name);
            for (const v of acc.vars.concat(path_.length === 1 ? aliases : [])) assignedMembers(r, v, d);
        }
        if (path_.length === 1) for (const r of scans.values()) {
            for (const m of r.code.matchAll(new RegExp('(?:^|[^.\\w$])(?:window\\.)?' + R + '\\.(' + ID + ')\\s*=(?![=>])', 'g'))) d.add(m[1]);
            for (const m of r.code.matchAll(new RegExp('\\bdefineProperty\\s*\\(\\s*(?:window\\.)?' + R + '\\s*,\\s*([\'"])', 'g'))) { const q = (m.index ?? 0) + m[0].length - 1; d.add(r.src.slice(q + 1, r.src.indexOf(r.src[q], q + 1))); }
            for (const m of r.code.matchAll(new RegExp('_lmMergeDescriptors\\s*\\(\\s*(?:window\\.)?' + R + '\\s*,\\s*\\{', 'g'))) for (const k of literalKeys(r, (m.index ?? 0) + m[0].length - 1)) d.add(k.name);
        }
        membersOf.set(obj, d);
    }
    const set = membersOf.get(obj);
    return !!set && set.has(name);
};
/* a global is created by the mod when a file of LMexpress/ outside addons/ creates it; the addons
 * (standalone userscripts) create their own, recorded in the snapshot's addonGlobals with their files */
const ADDON = 'LMexpress/addons/';
const creators = (n: string): string[] => [...new Set((found.get(n) || []).map((w) => w.replace(/:\d+$/, '')))];
const modCreates = (n: string): boolean => creators(n).some((f) => f.indexOf(ADDON) !== 0);
const addonFiles = (n: string): string[] => creators(n).filter((f) => f.indexOf(ADDON) === 0).sort();
/* the events the mod sends (not addons/): LMEvents.emit('name') (emit is typed: a name is always a
 * literal or lmMbPlayerEvent's type) and the multibox player events lmMbPlayerEvent('name') (the names
 * of its _lmMbEvBy table it is called with; it emits its type) */
const emitted = new Set<string>(), mbCalled = new Set<string>();
let mbTable: string[] | null = null;
for (const [f, r] of scans) {
    if (f.indexOf(ADDON) === 0) continue;
    const lit = (re: RegExp, to: Set<string>): void => { for (const m of r.code.matchAll(re)) { const q = (m.index ?? 0) + m[0].length - 1; to.add(r.src.slice(q + 1, r.src.indexOf(r.src[q], q + 1))); } };
    lit(/LMEvents\.emit\s*\(\s*['"]/g, emitted);
    lit(/(?:^|[^.\w$])lmMbPlayerEvent\s*\(\s*['"]/g, mbCalled);
    const t = /\bvar _lmMbEvBy\s*=\s*\{[^}]*\}/.exec(r.code);
    if (t) mbTable = [...r.code.slice(t.index, t.index + t[0].length).matchAll(/[{,]\s*([A-Za-z_$][\w$]*)\s*:/g)].map((m) => m[1]);
}
for (const n of mbCalled) if (mbTable && mbTable.indexOf(n) !== -1) emitted.add(n);
const docEvents = [...doc.matchAll(/^\| `([A-Za-z]+)` \| (?:`\{|same)/gm)].map((m) => m[1]);
/* the keys of interface LmEventMap (one event per line, its payload type on the same line) */
const mapBody = /^interface LmEventMap \{\n([\s\S]*?)^\}/m.exec(rd(EVENT_TYPES).replace(/\/\*[\s\S]*?\*\//g, ''));
const mapEvents = mapBody ? [...mapBody[1].matchAll(/^\s*([A-Za-z_$][\w$]*)\s*:/gm)].map((m) => m[1]) : [];

const snap = (fs.existsSync(SNAP) ? JSON.parse(fs.readFileSync(SNAP, 'utf8')) : { members: {} }) as PublicApiSnap;
/* the tiers: public, the names outside code uses (a name only the tests use never is), and testHooks,
 * the names only the tests use */
const TESTS = 'tests';
const outsideUse = (tags: string[]): boolean => tags.some((t) => t !== TESTS);
if (snap.globals) {
    /* a snapshot from before the tiers: its names used by outside code are public, the others test hooks */
    const legacy = snap.globals;
    snap.public = Object.assign({}, snap.public || {}, Object.fromEntries(Object.keys(legacy).filter((n) => outsideUse(legacy[n])).map((n) => [n, legacy[n]])));
    snap.testHooks = [...new Set((snap.testHooks || []).concat(Object.keys(legacy).filter((n) => !outsideUse(legacy[n]))))];
    delete snap.globals;
}
/* Internal cross-file wiring: globals the mod creates in one file for its own other files, which the tests
 * (or the mod's own mobile app) also read, and that are no public API: not for user scripts, themes, the
 * extension or LMEvents.md readers. name -> the file that creates it and why it stays internal. They are
 * in neither tier (--update leaves them out) and must still be created by their owner file; renaming one
 * changes this list, its callers and the tests in the same commit. */
interface InternalGlobal {
    owner: string;
    reason: string;
}
const INTERNAL: Record<string, InternalGlobal> = {
    'LMMobileMb': {
        owner: 'LMmobile/LMmobile-mb.js',
        reason: 'the phone multibox switcher, a separate feature script that LMmobile.ts loads (_lmLoader.load(\'mobileMb\')) and installs ' +
            '(LMMobileMb.install(host)): wiring between the two files of the mod\'s own phone script, not for user scripts'
    },
    '_lmHooks': {
        owner: 'LMexpress/engine/core/boot/lib-guard.js',
        reason: 'the engine\'s internal hook bus (event-driven EV-2; LmHookMap, developers/types/modules.d.ts: for the mod\'s own owners, ' +
            'not for user scripts, which have LMEvents). The mod\'s own mobile app (LMmobile.ts, built from this repository) follows its ' +
            'freeSpectateChange hook; the probes read it'
    },
    'lmSetGameMode': {
        owner: 'LMexpress/engine/core/world/world-state.js',
        reason: 'the one writer of legendmod.gameMode (STATE-5), which the engine and the modules call; the bench scene ' +
            '(developers/tests/lib/bench-scene.ts) sets the mode through it. Scripts read the mode and follow the LMEvents gameModeChange event'
    },
    'lmSetLegendWorld': {
        owner: 'LMexpress/engine/core/world/world-state.js',
        reason: 'the one writer of isLegendWorld (STATE-7), which the engine and the modules call; the bench scene ' +
            '(developers/tests/lib/bench-scene.ts) resets the flag through it'
    },
    'lmSetFreeSpectate': {
        owner: 'LMexpress/engine/core/boot/lib-guard.js',
        reason: 'the one writer of isFreeSpectate on the main connection and the spect.js units, which the engine and the app call ' +
            '(its change is the internal freeSpectateChange hook); the tests run it in a vm'
    },
    '_lmSkinEquipLoaded': {
        owner: 'LMexpress/modules/shop/skin-equip.js',
        reason: 'the module\'s load guard, read by skinsAndDeals.js to skip a loaded module; the lm-events probe reads it to know the shop is loaded'
    },
    '_lmShopDealsGridLoaded': {
        owner: 'LMexpress/modules/shop/shop-deals-grid.js',
        reason: 'the module\'s load guard, read by skinsAndDeals.js to skip a loaded module; the lm-events probe reads it to know the shop is loaded'
    },
    '_lmPieX': {
        owner: 'LMexpress/engine/core/app/app-hud.js',
        reason: 'the team pie\'s corner off the Expanding Land Teams board (ARCH-A14b teams board split), which ' +
            'render/render-frame-layers.js calls; the lm-events probe checks it'
    }
};
/* the names the mod creates that outside code or a test uses and that are in neither tier nor internal: a name
 * outside code uses must be public (a test hook is not enough), a name only the tests use a test hook */
const unlisted = (u: UseMap, pub: Record<string, string[]>, hooks: string[], internal: Record<string, InternalGlobal>): string[] =>
    [...u.keys()].filter((n) => !pub[n] && !internal[n] && (outsideUse([...(u.get(n) || [])]) || hooks.indexOf(n) === -1)).sort();
const hookUsers = (n: string): string[] => [...(testUsers.get(n) || [])].sort();
/* a test hook nothing creates and no test uses any more (window.X in a test; a test may also read it
 * from a stand-in window object): --update drops it. Created: a file globals.js reads creates it, the
 * mod's or an addon's */
const staleHook = (n: string): boolean => !found.has(n) && !hookUsers(n).length;
if (args.has('--update') || !snap.public) {
    const g = Object.assign({}, snap.public || {});
    for (const n of [...used.keys()].sort()) {
        if (INTERNAL[n]) continue;
        const u = [...(used.get(n) || [])];
        if (g[n] || outsideUse(u)) g[n] = [...new Set((g[n] || []).concat(u))].sort();
    }
    /* test hooks: the names only the tests use now and the old ones not stale */
    const hooks = new Set((snap.testHooks || []).filter((n) => !staleHook(n)));
    for (const n of used.keys()) if (!g[n] && !INTERNAL[n]) hooks.add(n);
    const a = Object.assign({}, snap.addonGlobals || {});
    for (const n of Object.keys(g)) if (!a[n] && found.has(n) && !modCreates(n)) a[n] = addonFiles(n);
    const out: PublicApiSnap = {
        about: snap.about || '',
        members: snap.members,
        public: Object.fromEntries(Object.keys(g).sort().map((k) => [k, g[k]])),
        testHooks: [...hooks].filter((n) => !g[n] && !INTERNAL[n]).sort(),
        addonGlobals: Object.fromEntries(Object.keys(a).sort().map((k) => [k, a[k]])),
        events: [...new Set((snap.events || []).concat(docEvents, [...emitted]))].sort()
    };
    fs.writeFileSync(SNAP, JSON.stringify(out, null, 1) + '\n');
    Object.assign(snap, out);
    console.log('snapshot: ' + Object.keys(out.public || {}).length + ' public globals, ' + (out.testHooks || []).length + ' test hooks, ' + Object.values(snap.members).reduce((sum, l) => sum + l.length, 0) + ' members, ' + (out.events || []).length + ' events');
    if (args.has('--update')) process.exit(0);
}

let fail = 0;
const check = (n: string, c: boolean, more?: string): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !more ? '' : '\n       ' + more)); if (!c) fail++; };
const HOW = '\n       Keep the old name working (an alias such as window.oldName = window.newName, or the member forwarding to its new home)' +
    '\n       or, when no outside code needs it any more, remove it from developers/tests/fixtures/public-api.json in the same commit and say why.';
const snapPublic = snap.public || {};
const snapHooks = snap.testHooks || [];
const addonGlobals = snap.addonGlobals || {};
const tierCount = (tag: string): number => Object.values(snapPublic).filter((l) => l.indexOf(tag) !== -1).length;
console.log('tiers: ' + Object.keys(snapPublic).length + ' public (' + Object.keys(SOURCES).concat('docs').filter((t) => t !== TESTS).map((t) => t + ' ' + tierCount(t)).join(', ') + '), ' + snapHooks.length + ' test hooks');
/* the tiers stay apart: a public name has an outside user, a name only the tests use is a test hook */
const testsOnlyPublic = Object.keys(snapPublic).filter((n) => !outsideUse(snapPublic[n]));
const both = snapHooks.filter((n) => snapPublic[n]);
check('no name only the tests use is public, no name is in both tiers', !testsOnlyPublic.length && !both.length,
    (testsOnlyPublic.length ? 'public but tagged only tests (move to testHooks): ' + testsOnlyPublic.join(', ') : '') +
    (both.length ? (testsOnlyPublic.length ? '\n       ' : '') + 'in public and testHooks (keep it public): ' + both.join(', ') : ''));
const goneGlobals = Object.keys(snapPublic).filter((n) => !addonGlobals[n] && !modCreates(n));
check('every public global is still created by the mod (' + (Object.keys(snapPublic).length - Object.keys(addonGlobals).length) + ', LMexpress/ outside addons/)', goneGlobals.length === 0,
    goneGlobals.map((n) => n + ' (used by ' + snapPublic[n].join(', ') + (found.has(n) ? '; now only created by ' + creators(n).join(', ') : '') + ')').join('\n       ') + HOW);
/* a test hook may go when the tests stop using it (the same commit); while a test uses it the mod keeps it */
const goneHooks = snapHooks.filter((n) => !found.has(n) && hookUsers(n).length);
check('every test hook a test uses is still created (' + snapHooks.length + ')', goneHooks.length === 0,
    goneHooks.map((n) => n + ' (used by ' + hookUsers(n).join(', ') + ')').join('\n       ') +
    '\n       Keep the hook, or change those tests in the same commit so that they no longer use it.');
const staleHooks = snapHooks.filter(staleHook);
if (staleHooks.length) console.log('test hooks nothing creates and no test uses any more (node developers/tests/publicapi.js --update drops them): ' + staleHooks.join(', '));
/* the globals an addon creates for itself (and the examples read): still created by a file the snapshot names */
const goneAddon = Object.keys(addonGlobals).filter((n) => !addonGlobals[n].some((f) => addonFiles(n).indexOf(f) !== -1));
check('every addon global is still created by its addon (' + Object.keys(addonGlobals).length + ')', goneAddon.length === 0,
    goneAddon.map((n) => n + ' (snapshot: ' + addonGlobals[n].join(', ') + '; now: ' + (creators(n).join(', ') || 'nowhere') + ')').join('\n       ') + HOW);
const goneMembers: string[] = [];
for (const [obj, list] of Object.entries(snap.members)) {
    if (!found.has(obj.split('.')[0])) goneMembers.push(obj + ' (the object itself)');
    for (const m of list) if (!memberDefined(obj, m)) goneMembers.push(obj + '.' + m);
}
check('every public member is still defined (' + Object.values(snap.members).reduce((a, l) => a + l.length, 0) + ' of ' + Object.keys(snap.members).length + ' objects)', goneMembers.length === 0, goneMembers.join('\n       ') + HOW);
check('the event emitters were read (_lmMbEvBy of mb-players.js)', !!(mbTable && mbTable.length),
    'update publicapi.js for its new shape: it reads the names lmMbPlayerEvent sends from it');
const snapEvents = snap.events || [];
/* the typed events (LmEventMap: what on() and emit() accept), the documented ones and the snapshot's are one list */
const setDiff = (a: string[], b: string[]): string[] => a.filter((e) => b.indexOf(e) === -1);
const mapDrift = [
    ['in LmEventMap, not in ' + DOC, setDiff(mapEvents, docEvents)], ['in ' + DOC + ', not in LmEventMap', setDiff(docEvents, mapEvents)],
    ['in LmEventMap, not in the snapshot', setDiff(mapEvents, snapEvents)], ['in the snapshot, not in LmEventMap', setDiff(snapEvents, mapEvents)]
].filter((d) => d[1].length).map((d) => d[0] + ': ' + (d[1] as string[]).join(', '));
check('LmEventMap keys equal the documented events (' + mapEvents.length + ')', mapEvents.length > 0 && new Set(mapEvents).size === mapEvents.length && !mapDrift.length,
    (mapEvents.length ? mapDrift.join('\n       ') || 'an event is twice in LmEventMap' : 'interface LmEventMap was not found in ' + EVENT_TYPES) +
    '\n       Type every event in LmEventMap (' + EVENT_TYPES + '), document it in the events table of ' + DOC + ' and keep it in developers/tests/fixtures/public-api.json.');
const goneEvents = snapEvents.filter((e) => !emitted.has(e));
check('every LMEvents event is still sent (' + snapEvents.length + ')', goneEvents.length === 0, goneEvents.join(', ') + ' (no LMEvents.emit, lmMbPlayerEvent or replay event sends it)' + HOW);
const undocumented = [...emitted].filter((e) => docEvents.indexOf(e) === -1);
if (undocumented.length) console.log('sent but not in ' + DOC + ': ' + undocumented.join(', '));
/* The public window API declared and documented (MI-04c). Each public name must be a property of the type of
 * window (Window & typeof globalThis) as developers/types/lm-globals.d.ts and the .d.ts files it references
 * declare it (developers/types/public-api.d.ts for the names no domain file declares); a name only Window's any
 * index gives fails. developers/LMEvents.md has the generated 'Public window API' table (between TABLE_BEGIN and
 * TABLE_END, written by --write): a public name without its row, or a row of a name that is not public, fails. */
const TYPES_ROOT = path.join(ROOT, 'developers', 'types', 'lm-globals.d.ts');
function publicDecls(names: string[]): PublicDecl[] {
    const ts = sourceAst.loadCompiler();
    const cfg = ts.getParsedCommandLineOfConfigFile(path.join(ROOT, 'developers', 'tsconfig.check.json'), {}, {
        ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, ' ')); }
    });
    if (!cfg) throw new Error('developers/tsconfig.check.json not read');
    const options: tsApi.CompilerOptions = { ...cfg.options, noEmit: true, incremental: false };
    delete options.tsBuildInfoFile;
    /* the declarations alone, with the options of the type check (some of their types come from the .ts sources:
     * typecheck.js checks them together; here only the Window members are read) */
    const program = ts.createProgram([TYPES_ROOT], options);
    const checker = program.getTypeChecker();
    const sf = program.getSourceFiles().find((f) => path.resolve(f.fileName) === TYPES_ROOT);
    const win = sf && checker.resolveName('window', sf, ts.SymbolFlags.Value, false);
    if (!sf || !win) throw new Error('window is not declared');
    const winType = checker.getTypeOfSymbolAtLocation(win, sf);
    const TYPES_DIR = path.dirname(TYPES_ROOT);
    return names.map((name) => {
        /* a property only: getPropertyOfType does not answer through an index signature */
        const p = checker.getPropertyOfType(winType, name);
        if (!p) return { name: name, declared: false, any: false, type: '', files: [] };
        const t = checker.getTypeOfSymbolAtLocation(p, sf);
        const files = [...new Set((p.declarations || []).map((d) => {
            const f = path.resolve(d.getSourceFile().fileName);
            return path.dirname(f) === TYPES_DIR ? path.basename(f) : path.basename(f) + ' (TypeScript)';
        }))].sort();
        return {
            name: name, declared: true, any: (t.flags & ts.TypeFlags.Any) !== 0, files: files,
            type: checker.typeToString(t, sf, ts.TypeFormatFlags.NoTruncation).replace(/\s+/g, ' ')
        };
    });
}
/* the generated table (its markers included) */
const cell = (s: string): string => s.replace(/\|/g, '\\|');
function publicTable(decls: PublicDecl[]): string {
    const rows = decls.map((d) => '| `window.' + d.name + '` | ' + (d.declared ? '`' + cell(d.type) + '`' : 'not declared') + ' | ' +
        (d.files.join(', ') || '-') + ' | ' + (snapPublic[d.name] || []).join(', ') +
        (addonGlobals[d.name] ? '; made by ' + addonGlobals[d.name].map((f) => f.replace(/^LMexpress\//, '')).join(', ') : '') + ' |');
    return [TABLE_BEGIN, '| Global | Type | Declared in (developers/types/) | Used by |', '| --- | --- | --- | --- |'].concat(rows, TABLE_END).join('\n');
}
const TABLE_SECTION = '## Public window API\n\n' +
    'The `window` names that code outside Legend Mod uses (addons, the examples, this document, the mobile app, the\n' +
    'extension, the loaders), with their type as the type check declares it (`developers/types/public-api.d.ts` and the\n' +
    'domain files of `developers/types/`). `developers/tests/fixtures/public-api.json` is the list, and\n' +
    '`node developers/tests/publicapi.js --write` writes the table again; renaming or removing one of these names\n' +
    'breaks the scripts that use it.\n\n';
const names = Object.keys(snapPublic).sort();
let decls: PublicDecl[] = [];
try {
    decls = publicDecls(names);
} catch (e: unknown) {
    check('the public window API declarations compiled', false, e instanceof Error ? e.message : String(e));
}
if (decls.length) {
    const undeclared = decls.filter((d) => !d.declared).map((d) => d.name);
    check('every public global is declared (' + (decls.length - undeclared.length) + ' of ' + decls.length + ', ' + undeclared.length + ' missing)', undeclared.length === 0,
        'resolved only through Window\'s any index: ' + undeclared.join(', ') +
        '\n       Declare each on Window with its type and the file that creates it (developers/types/public-api.d.ts, or its domain .d.ts).');
    const anyTyped = decls.filter((d) => d.any).map((d) => d.name);
    if (anyTyped.length) console.log('public globals declared as any: ' + anyTyped.join(', '));
    const table = publicTable(decls);
    const DOC_PATH = path.join(ROOT, DOC);
    if (args.has('--write')) {
        const raw = fs.readFileSync(DOC_PATH, 'utf8'), eol = raw.indexOf('\r\n') !== -1 ? '\r\n' : '\n';
        const text = raw.replace(/\r\n/g, '\n'), r = tableRegion(text);
        const next = r ? text.slice(0, r[0]) + table + text.slice(r[1]) : text.replace(/\n*$/, '\n\n') + TABLE_SECTION + table + '\n';
        if (next !== text) fs.writeFileSync(DOC_PATH, next.replace(/\n/g, eol));
        console.log((next !== text ? 'wrote' : 'up to date:') + ' the Public window API table of ' + DOC + ' (' + decls.length + ' globals)');
    }
    const docNow = rd(DOC), region = tableRegion(docNow);
    const rowNames = region ? [...docNow.slice(region[0], region[1]).matchAll(/^\| `window\.([A-Za-z_$][\w$]*)` \|/gm)].map((m) => m[1]) : [];
    const noRow = names.filter((n) => rowNames.indexOf(n) === -1), notPublic = rowNames.filter((n) => !snapPublic[n]);
    check('every public global is documented (' + (names.length - noRow.length) + ' of ' + names.length + ', ' + noRow.length + ' missing)', !!region && !noRow.length && !notPublic.length,
        (region ? '' : 'no Public window API table in ' + DOC + '\n       ') +
        (noRow.length ? 'no row in the Public window API table of ' + DOC + ': ' + noRow.join(', ') + '\n       ' : '') +
        (notPublic.length ? 'a row of a name that is not public: ' + notPublic.join(', ') + '\n       ' : '') +
        'Write the table again: node developers/tests/publicapi.js --write');
    if (region && docNow.slice(region[0], region[1]) !== table) console.log('the Public window API table of ' + DOC + ' differs from the declarations now (a type changed): node developers/tests/publicapi.js --write');
}
/* the internal cross-file wiring stays out of both tiers and is still created by its owner file */
const internalBad = Object.keys(INTERNAL).sort().map((n) => {
    const why: string[] = [];
    if (snapPublic[n]) why.push('in public');
    if (snapHooks.indexOf(n) !== -1) why.push('in testHooks');
    if (creators(n).indexOf(INTERNAL[n].owner) === -1) why.push('not created by ' + INTERNAL[n].owner + ' (now: ' + (creators(n).join(', ') || 'nowhere') + ')');
    return why.length ? n + ': ' + why.join('; ') : '';
}).filter(Boolean);
check('the internal globals are in neither tier and created by their owner file (' + Object.keys(INTERNAL).length + ')', !internalBad.length,
    internalBad.join('\n       ') + '\n       A public name stays public. Otherwise take it out of the snapshot (--update leaves internal names out), or ' +
    'give INTERNAL in developers/tests/publicapi.ts its new owner, or drop the entry with the global.');
const usersOf = (u: UseMap, n: string): string => [...(u.get(n) || [])].sort().join(', ');
/* new names: outside code uses a name not public yet, or only the tests use a name in neither tier nor internal */
const fresh = unlisted(used, snapPublic, snapHooks, INTERNAL);
check('every global outside code or a test uses is in the snapshot or internal (' + used.size + ' used)', !fresh.length,
    fresh.map((n) => n + ' (used by ' + usersOf(used, n) + ')').join('\n       ') +
    '\n       Public API (outside code may use it): node developers/tests/publicapi.js --update, declare it (developers/types/public-api.d.ts)' +
    '\n       and node developers/tests/publicapi.js --write; only the tests use it: --update makes it a test hook;' +
    '\n       internal cross-file wiring: add it to INTERNAL in developers/tests/publicapi.ts with its owner file and the reason.');
/* self-test: a temp copy of an example script with an injected use of a new global the mod creates fails the check
 * above (a comment or a string naming it does not count); listed in INTERNAL, or public, it passes; a test hook is
 * not enough for outside code; a name only a test uses passes as a test hook */
function selfTest(): [string, boolean][] {
    const NAME = 'lmPublicApiSelfTestGlobal';
    if (found.has(NAME)) return [['the self-test name is free', false]];
    const example = SOURCES.examples[0];
    if (!example) return [['an example script to copy', false]];
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-publicapi-'));
    try {
        const copyOf = (extra: string): string => {
            const p = path.join(tmp, path.basename(example));
            fs.writeFileSync(p, rd(example) + '\n' + extra);
            return fs.readFileSync(p, 'utf8');
        };
        /* the real uses, plus the copy's: the self-test name counts as created by the mod */
        const withUses = (who: string, src: string): UseMap => {
            const u: UseMap = new Map([...used].map(([k, v]) => [k, new Set(v)]));
            for (const n of windowUses(who, src)) if (n === NAME || (found.has(n) && n !== 'window')) addUse(u, n, who);
            return u;
        };
        const injected = withUses('examples', copyOf('if (window.' + NAME + ') window.' + NAME + '.start();\n'));
        const mentioned = withUses('examples', copyOf('// window.' + NAME + '.start()\nvar lmSelfTestText = "window.' + NAME + '";\n'));
        const byTest = withUses('tests', 'window.' + NAME + ' = window.' + NAME + ' || null;\n');
        const listed = (u: UseMap, pub: Record<string, string[]>, hooks: string[], internal: Record<string, InternalGlobal>): boolean => unlisted(u, pub, hooks, internal).indexOf(NAME) !== -1;
        const asInternal = Object.assign({}, INTERNAL, { [NAME]: { owner: example, reason: 'self-test' } });
        const asPublic = Object.assign({}, snapPublic, { [NAME]: ['examples'] });
        const others = unlisted(injected, snapPublic, snapHooks, INTERNAL).filter((n) => n !== NAME).join(',');
        return [
            ['an injected use in a temp copy of ' + example + ' fails as the one new global', listed(injected, snapPublic, snapHooks, INTERNAL) && others === fresh.join(',')],
            ['a comment and a string naming it do not count', !listed(mentioned, snapPublic, snapHooks, INTERNAL)],
            ['listed in INTERNAL it passes', !listed(injected, snapPublic, snapHooks, asInternal)],
            ['in the public tier it passes', !listed(injected, asPublic, snapHooks, INTERNAL)],
            ['a test hook is not enough for outside code', listed(injected, snapPublic, snapHooks.concat(NAME), INTERNAL)],
            ['a name only a test uses fails until it is a test hook', listed(byTest, snapPublic, snapHooks, INTERNAL) && !listed(byTest, snapPublic, snapHooks.concat(NAME), INTERNAL)]
        ];
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
}
const selfBad = selfTest().filter((c) => !c[1]).map((c) => c[0]);
check('self-test: a new global used from outside or by a test fails unless it is public, a test hook or internal', !selfBad.length, 'failed: ' + selfBad.join('; '));
console.log('(' + (Date.now() - t0) + ' ms)');
if (fail) process.exit(1);
console.log('publicapi ok');
