/* Public API contract (owner plan "new 7", 12: versioned public API contracts). Code outside the mod
 * relies on names Legend Mod creates: userscripts and addons (LMexpress/addons/, ExampleScripts/),
 * user scripts and plugins (developers/LMEvents.md) and the tests (developers/tests/, the browser
 * probes included). developers/tests/fixtures/public-api.json is the snapshot of:
 *   globals  window.X names that code uses (and LMEvents.md names), with who uses them;
 *   members  the documented calls and fields of the public objects (LMEvents, LMEvents.api,
 *            lmMbPlayers, application.mb*, LMDyingLight, LMPlugins, LMLab);
 *   addonGlobals  the globals of that list an addon creates for itself (LMexpress/addons/, standalone
 *            userscripts the examples read), with the addon files that create them;
 *   events   the LMEvents event names (LMEvents.md and every event the code sends).
 * The check fails when a listed name is no longer there: a global no LMexpress/ file outside addons/
 * creates any more (globals.js collect; an addon global: its addon files), a member no LMexpress/
 * code defines (a key of the object assigned to the global, X.name =; see memberDefined), an event the mod no longer sends (LMexpress/ outside
 * addons/: LMEvents.emit('name'), lmMbPlayerEvent('name') of its _lmMbEvBy table, the replayStart /
 * replayStop of _lmEvReplay). Adding is fine (--update adds what the
 * sources use now; it never removes). The public loader and asset URLs are not repeated here:
 * developers/audit/public-urls.json is their contract (developers/audit/deletion-guard.js,
 * developers/tests/repo-integrity.js).
 * node developers/tests/publicapi.js [--update] */
'use strict';
const fs = require('fs'), path = require('path');
const jsscan = require('./lib/jsscan');
const { collect } = require('./globals');
const ROOT = path.join(__dirname, '..', '..');
const SNAP = path.join(__dirname, 'fixtures', 'public-api.json');
const DOC = 'developers/LMEvents.md';
const args = new Set(process.argv.slice(2));
const t0 = Date.now();
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const ID = '[A-Za-z_$][\\w$]*';

const { found, scans } = collect();
/* who uses which global: window.X / unsafeWindow.X in the code (comments and strings left out) */
const SOURCES = {
    addons: jsscan.listJs(ROOT, 'LMexpress/addons', /\.min\.js$|socket/),
    examples: jsscan.listJs(ROOT, 'ExampleScripts'),
    tests: jsscan.listJs(ROOT, 'developers/tests', /^developers\/tests\/(out|fixtures)\//)
};
const used = new Map();
const use = (name, who) => { if (!found.has(name) || name === 'window') return; if (!used.has(name)) used.set(name, new Set()); used.get(name).add(who); };
for (const [who, list] of Object.entries(SOURCES)) for (const f of list) {
    const code = jsscan.scan(rd(f)).code;
    for (const m of code.matchAll(new RegExp('(?:^|[^.\\w$])(?:window|unsafeWindow)\\.(' + ID + ')', 'g'))) use(m[1], who);
}
/* LMEvents.md: the names in its code (`...` spans and ``` blocks) that start a span or are followed by . or ( */
const doc = rd(DOC);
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
const reEsc = (s) => s.replace(/\$/g, '\\$');
const skipWs = (code, i) => { while (i < code.length && /\s/.test(code[i])) i++; return i; };
/* the keys at the top level of the object literal whose { is at code[at]: [{ name, value }] (value: the index after its :) */
function literalKeys(r, at) {
    const code = r.code, out = [];
    let d = 0, keyNext = true;
    for (let k = at + 1; k < code.length; k++) {
        const c = code[k];
        if (c === '{' || c === '(' || c === '[') { if (d === 0 && keyNext && c === '[') keyNext = false; d++; continue; }
        if (c === '}' || c === ')' || c === ']') { if (--d < 0) break; continue; }
        if (d !== 0) continue;
        if (c === ',') { keyNext = true; continue; }
        if (!keyNext || /\s/.test(c)) continue;
        keyNext = false;
        let name = null, e = k;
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
function resolveValue(r, i, depth, acc) {
    acc = acc || { lits: [], vars: [] };
    if (depth > 4) return acc;
    const code = r.code;
    i = skipWs(code, i);
    while (code[i] === '(') i = skipWs(code, i + 1);
    if (code[i] === '{') { if (acc.lits.indexOf(i) === -1) acc.lits.push(i); return acc; }
    const m = /^([A-Za-z_$][\w$.]*)\s*(\(|[;,)}\n]|$)/.exec(code.slice(i, i + 200));
    if (!m) return acc;
    if (m[2] === '(') return resolveValue(r, i + m[0].length, depth + 1, acc);
    if (m[1].indexOf('.') !== -1 || acc.vars.indexOf(m[1]) !== -1) return acc;
    acc.vars.push(m[1]);
    for (const v of code.matchAll(new RegExp('(?:^|[^.\\w$])' + reEsc(m[1]) + '\\s*=(?![=>])', 'g'))) resolveValue(r, v.index + v[0].length, depth + 1, acc);
    return acc;
}
/* the window aliases of a file (var W = window), as in jsscan.windowAssignments */
const windowNames = (code) => ['window'].concat([...code.matchAll(new RegExp('(?:\\b(?:var|let|const)|,)\\s*(' + ID + ')\\s*=\\s*window\\s*(?=[,;\\n)])', 'g'))].map((m) => m[1]));
/* members a variable gets in the file: v.name = and defineProperty(v, 'name') */
function assignedMembers(r, v, d) {
    for (const m of r.code.matchAll(new RegExp('(?:^|[^.\\w$])' + reEsc(v) + '\\.(' + ID + ')\\s*=(?![=>])', 'g'))) d.add(m[1]);
    for (const m of r.code.matchAll(new RegExp('\\bdefineProperty\\s*\\(\\s*' + reEsc(v) + '\\s*,\\s*([\'"])', 'g'))) { const q = m.index + m[0].length - 1; d.add(r.src.slice(q + 1, r.src.indexOf(r.src[q], q + 1))); }
}
const membersOf = new Map();
const memberDefined = (obj, name) => {
    if (!membersOf.has(obj)) {
        const path_ = obj.split('.'), root = path_[0], R = reEsc(root);
        const d = new Set();
        for (const f of new Set((found.get(root) || []).map((w) => w.replace(/:\d+$/, '')))) {
            const r = scans.get(f), code = r.code, W = '(?:' + windowNames(code).map(reEsc).join('|') + ')';
            let acc = { lits: [], vars: [] };
            for (const m of code.matchAll(new RegExp('(?:^|[^.\\w$])(?:' + W + '\\.)?' + R + '\\s*=(?![=>])', 'g'))) resolveValue(r, m.index + m[0].length, 0, acc);
            for (const m of code.matchAll(new RegExp('\\bdefineProperty\\s*\\(\\s*' + W + '\\s*,\\s*([\'"])[^\'"\\n]*\\1\\s*,\\s*\\{', 'g'))) {
                /* (the name read from the source: the code has the strings blanked) */
                const q = m.index + m[0].indexOf(m[1], m[0].indexOf(','));
                if (r.src.slice(q + 1, r.src.indexOf(r.src[q], q + 1)) !== root) continue;
                const v = literalKeys(r, m.index + m[0].length - 1).find((k) => k.name === 'value' && k.value !== -1);
                if (v) resolveValue(r, v.value, 0, acc);
            }
            /* aliases of the global read into a variable: var DL = W.X; */
            const aliases = [...code.matchAll(new RegExp('(?:\\b(?:var|let|const)|,)\\s*(' + ID + ')\\s*=\\s*' + W + '\\.' + R + '\\s*(?=[,;\\n)])', 'g'))].map((m) => m[1]);
            /* a member path: the value of that key of the object found so far */
            for (const seg of path_.slice(1)) {
                const next = { lits: [], vars: [] };
                for (const at of acc.lits) for (const k of literalKeys(r, at)) if (k.name === seg && k.value !== -1) resolveValue(r, k.value, 0, next);
                acc = next;
            }
            for (const at of acc.lits) for (const k of literalKeys(r, at)) d.add(k.name);
            for (const v of acc.vars.concat(path_.length === 1 ? aliases : [])) assignedMembers(r, v, d);
        }
        if (path_.length === 1) for (const r of scans.values()) {
            for (const m of r.code.matchAll(new RegExp('(?:^|[^.\\w$])(?:window\\.)?' + R + '\\.(' + ID + ')\\s*=(?![=>])', 'g'))) d.add(m[1]);
            for (const m of r.code.matchAll(new RegExp('\\bdefineProperty\\s*\\(\\s*(?:window\\.)?' + R + '\\s*,\\s*([\'"])', 'g'))) { const q = m.index + m[0].length - 1; d.add(r.src.slice(q + 1, r.src.indexOf(r.src[q], q + 1))); }
            for (const m of r.code.matchAll(new RegExp('_lmMergeDescriptors\\s*\\(\\s*(?:window\\.)?' + R + '\\s*,\\s*\\{', 'g'))) for (const k of literalKeys(r, m.index + m[0].length - 1)) d.add(k.name);
        }
        membersOf.set(obj, d);
    }
    return membersOf.get(obj).has(name);
};
/* a global is created by the mod when a file of LMexpress/ outside addons/ creates it; the addons
 * (standalone userscripts) create their own, recorded in the snapshot's addonGlobals with their files */
const ADDON = 'LMexpress/addons/';
const creators = (n) => [...new Set((found.get(n) || []).map((w) => w.replace(/:\d+$/, '')))];
const modCreates = (n) => creators(n).some((f) => f.indexOf(ADDON) !== 0);
const addonFiles = (n) => creators(n).filter((f) => f.indexOf(ADDON) === 0).sort();
/* the events the mod sends (not addons/): LMEvents.emit('name'), the multibox player events
 * lmMbPlayerEvent('name') (the names of its _lmMbEvBy table it is called with; it emits its type) and
 * the replay events of replay-runtime.js (_lmEvReplay: var name = on ? 'replayStart' : 'replayStop') */
const quoted = (s) => [...s.matchAll(/'([A-Za-z]+)'|"([A-Za-z]+)"/g)].map((m) => m[1] || m[2]);
const emitted = new Set(), mbCalled = new Set();
let mbTable = null, replayNames = null;
for (const [f, r] of scans) {
    if (f.indexOf(ADDON) === 0) continue;
    const lit = (re, to) => { for (const m of r.code.matchAll(re)) { const q = m.index + m[0].length - 1; to.add(r.src.slice(q + 1, r.src.indexOf(r.src[q], q + 1))); } };
    lit(/LMEvents\.emit\s*\(\s*['"]/g, emitted);
    lit(/(?:^|[^.\w$])lmMbPlayerEvent\s*\(\s*['"]/g, mbCalled);
    const t = /\bvar _lmMbEvBy\s*=\s*\{[^}]*\}/.exec(r.code);
    if (t) mbTable = [...r.code.slice(t.index, t.index + t[0].length).matchAll(/[{,]\s*([A-Za-z_$][\w$]*)\s*:/g)].map((m) => m[1]);
    if (/\/replay\/replay-runtime\.js$/.test(f)) {
        const fn = r.fns.find((x) => x.name === '_lmEvReplay');
        const v = fn && /\bvar name\s*=[^;]*;/.exec(r.code.slice(fn.start, fn.end));
        if (v) replayNames = quoted(r.src.slice(fn.start + v.index, fn.start + v.index + v[0].length));
    }
}
for (const n of mbCalled) if (mbTable && mbTable.indexOf(n) !== -1) emitted.add(n);
for (const n of replayNames || []) emitted.add(n);
const docEvents = [...doc.matchAll(/^\| `([A-Za-z]+)` \| (?:`\{|same)/gm)].map((m) => m[1]);

const snap = fs.existsSync(SNAP) ? JSON.parse(fs.readFileSync(SNAP, 'utf8')) : { members: {} };
if (args.has('--update') || !snap.globals) {
    const g = Object.assign({}, snap.globals || {});
    for (const n of [...used.keys()].sort()) g[n] = [...new Set((g[n] || []).concat([...used.get(n)]))].sort();
    snap.globals = Object.fromEntries(Object.keys(g).sort().map((k) => [k, g[k]]));
    const a = Object.assign({}, snap.addonGlobals || {});
    for (const n of Object.keys(g)) if (!a[n] && found.has(n) && !modCreates(n)) a[n] = addonFiles(n);
    snap.addonGlobals = Object.fromEntries(Object.keys(a).sort().map((k) => [k, a[k]]));
    snap.events = [...new Set((snap.events || []).concat(docEvents, [...emitted]))].sort();
    fs.writeFileSync(SNAP, JSON.stringify(snap, null, 1) + '\n');
    console.log('snapshot: ' + Object.keys(snap.globals).length + ' globals, ' + Object.values(snap.members).reduce((a, l) => a + l.length, 0) + ' members, ' + snap.events.length + ' events');
    if (args.has('--update')) process.exit(0);
}

let fail = 0;
const check = (n, c, more) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !more ? '' : '\n       ' + more)); if (!c) fail++; };
const HOW = '\n       Keep the old name working (an alias such as window.oldName = window.newName, or the member forwarding to its new home)' +
    '\n       or, when no outside code needs it any more, remove it from developers/tests/fixtures/public-api.json in the same commit and say why.';
const addonGlobals = snap.addonGlobals || {};
const goneGlobals = Object.keys(snap.globals).filter((n) => !addonGlobals[n] && !modCreates(n));
check('every public global is still created by the mod (' + (Object.keys(snap.globals).length - Object.keys(addonGlobals).length) + ', LMexpress/ outside addons/)', goneGlobals.length === 0,
    goneGlobals.map((n) => n + ' (used by ' + snap.globals[n].join(', ') + (found.has(n) ? '; now only created by ' + creators(n).join(', ') : '') + ')').join('\n       ') + HOW);
/* the globals an addon creates for itself (and the examples read): still created by a file the snapshot names */
const goneAddon = Object.keys(addonGlobals).filter((n) => !addonGlobals[n].some((f) => addonFiles(n).indexOf(f) !== -1));
check('every addon global is still created by its addon (' + Object.keys(addonGlobals).length + ')', goneAddon.length === 0,
    goneAddon.map((n) => n + ' (snapshot: ' + addonGlobals[n].join(', ') + '; now: ' + (creators(n).join(', ') || 'nowhere') + ')').join('\n       ') + HOW);
const goneMembers = [];
for (const [obj, list] of Object.entries(snap.members)) {
    if (!found.has(obj.split('.')[0])) goneMembers.push(obj + ' (the object itself)');
    for (const m of list) if (!memberDefined(obj, m)) goneMembers.push(obj + '.' + m);
}
check('every public member is still defined (' + Object.values(snap.members).reduce((a, l) => a + l.length, 0) + ' of ' + Object.keys(snap.members).length + ' objects)', goneMembers.length === 0, goneMembers.join('\n       ') + HOW);
check('the event emitters were read (_lmMbEvBy of mb-players.js, _lmEvReplay of replay-runtime.js)', !!(mbTable && mbTable.length && replayNames && replayNames.length),
    'update publicapi.js for their new shape: it reads the names lmMbPlayerEvent and _lmEvReplay send from them');
const goneEvents = snap.events.filter((e) => !emitted.has(e));
check('every LMEvents event is still sent (' + snap.events.length + ')', goneEvents.length === 0, goneEvents.join(', ') + ' (no LMEvents.emit, lmMbPlayerEvent or replay event sends it)' + HOW);
const undocumented = [...emitted].filter((e) => docEvents.indexOf(e) === -1);
if (undocumented.length) console.log('sent but not in ' + DOC + ': ' + undocumented.join(', '));
const fresh = [...used.keys()].filter((n) => !snap.globals[n]);
if (fresh.length) console.log('used from outside but not in the snapshot yet (add: node developers/tests/publicapi.js --update): ' + fresh.slice(0, 12).join(', ') + (fresh.length > 12 ? ', ...' : ''));
console.log('(' + (Date.now() - t0) + ' ms)');
if (fail) process.exit(1);
console.log('publicapi ok');
