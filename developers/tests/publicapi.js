/* Public API contract (owner plan "new 7", 12: versioned public API contracts). Code outside the mod
 * relies on names Legend Mod creates: userscripts and addons (LMexpress/addons/, ExampleScripts/),
 * user scripts and plugins (developers/LMEvents.md) and the tests (developers/tests/, the browser
 * probes included). developers/tests/fixtures/public-api.json is the snapshot of:
 *   globals  window.X names that code uses (and LMEvents.md names), with who uses them;
 *   members  the documented calls and fields of the public objects (LMEvents, LMEvents.api,
 *            lmMbPlayers, application.mb*, LMDyingLight, LMPlugins, LMLab);
 *   events   the LMEvents event names (LMEvents.md and every LMEvents.emit('name') in the code).
 * The check fails when a listed name is no longer there: a global no LMexpress/ file creates any
 * more (globals.js collect), a member no LMexpress/ code defines (name: / .name = / name() {), an
 * event name no LMexpress/ code mentions as a string. Adding is fine (--update adds what the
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

/* the members an object has: name: ..., .name = ..., name(...) {, get name() in the files that create
 * the object (globals.js), and obj.name = anywhere in LMexpress/ */
const RE_MEMBER = new RegExp('(?:[{,]\\s*|\\.)(' + ID + ')\\s*(?::(?!:)|=(?![=>]))|(?:^|[\\s{,;])(?:get\\s+)?(' + ID + ')\\s*\\([^()\\n]*\\)\\s*\\{', 'g');
const membersOf = new Map();
const memberDefined = (obj, name) => {
    const root = obj.split('.')[0];
    if (!membersOf.has(root)) {
        const d = new Set();
        for (const f of new Set((found.get(root) || []).map((w) => w.replace(/:\d+$/, '')))) for (const m of scans.get(f).code.matchAll(RE_MEMBER)) d.add(m[1] || m[2]);
        for (const r of scans.values()) for (const m of r.code.matchAll(new RegExp('(?:^|[^.\\w$])(?:window\\.)?' + root.replace(/\$/g, '\\$') + '\\.(' + ID + ')\\s*=(?![=>])', 'g'))) d.add(m[1]);
        membersOf.set(root, d);
    }
    return membersOf.get(root).has(name);
};
/* short string literals of LMexpress/ (not in comments: their quotes survive in jsscan code) */
const strings = new Set();
for (const r of scans.values()) for (const m of r.src.matchAll(/(['"])([A-Za-z]{2,40})\1/g)) if (r.code[m.index] === m[1]) strings.add(m[2]);
const eventMentioned = (name) => strings.has(name);
const docEvents = [...doc.matchAll(/^\| `([A-Za-z]+)` \| (?:`\{|same)/gm)].map((m) => m[1]);
const emitted = new Set();
for (const r of scans.values()) for (const m of r.code.matchAll(/LMEvents\.emit\s*\(\s*'/g)) { const q = m.index + m[0].length - 1; emitted.add(r.src.slice(q + 1, r.src.indexOf("'", q + 1))); }

const snap = fs.existsSync(SNAP) ? JSON.parse(fs.readFileSync(SNAP, 'utf8')) : { members: {} };
if (args.has('--update') || !snap.globals) {
    const g = Object.assign({}, snap.globals || {});
    for (const n of [...used.keys()].sort()) g[n] = [...new Set((g[n] || []).concat([...used.get(n)]))].sort();
    snap.globals = Object.fromEntries(Object.keys(g).sort().map((k) => [k, g[k]]));
    snap.events = [...new Set((snap.events || []).concat(docEvents, [...emitted]))].sort();
    fs.writeFileSync(SNAP, JSON.stringify(snap, null, 1) + '\n');
    console.log('snapshot: ' + Object.keys(snap.globals).length + ' globals, ' + Object.values(snap.members).reduce((a, l) => a + l.length, 0) + ' members, ' + snap.events.length + ' events');
    if (args.has('--update')) process.exit(0);
}

let fail = 0;
const check = (n, c, more) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !more ? '' : '\n       ' + more)); if (!c) fail++; };
const HOW = '\n       Keep the old name working (an alias such as window.oldName = window.newName, or the member forwarding to its new home)' +
    '\n       or, when no outside code needs it any more, remove it from developers/tests/fixtures/public-api.json in the same commit and say why.';
const goneGlobals = Object.keys(snap.globals).filter((n) => !found.has(n));
check('every public global is still created (' + Object.keys(snap.globals).length + ')', goneGlobals.length === 0, goneGlobals.map((n) => n + ' (used by ' + snap.globals[n].join(', ') + ')').join('\n       ') + HOW);
const goneMembers = [];
for (const [obj, list] of Object.entries(snap.members)) {
    if (!found.has(obj.split('.')[0])) goneMembers.push(obj + ' (the object itself)');
    for (const m of list) if (!memberDefined(obj, m)) goneMembers.push(obj + '.' + m);
}
check('every public member is still defined (' + Object.values(snap.members).reduce((a, l) => a + l.length, 0) + ' of ' + Object.keys(snap.members).length + ' objects)', goneMembers.length === 0, goneMembers.join('\n       ') + HOW);
const goneEvents = snap.events.filter((e) => !eventMentioned(e));
check('every LMEvents event is still sent (' + snap.events.length + ')', goneEvents.length === 0, goneEvents.join(', ') + HOW);
const undocumented = [...emitted].filter((e) => docEvents.indexOf(e) === -1);
if (undocumented.length) console.log('sent but not in ' + DOC + ': ' + undocumented.join(', '));
const fresh = [...used.keys()].filter((n) => !snap.globals[n]);
if (fresh.length) console.log('used from outside but not in the snapshot yet (add: node developers/tests/publicapi.js --update): ' + fresh.slice(0, 12).join(', ') + (fresh.length > 12 ? ', ...' : ''));
console.log('(' + (Date.now() - t0) + ' ms)');
if (fail) process.exit(1);
console.log('publicapi ok');
