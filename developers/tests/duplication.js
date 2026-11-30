/* Duplication detector (owner audit "new 6", QA-02, rule 18): in the Legend Mod JavaScript of
 * LMexpress/ it finds
 *   - names: the same top-level function name defined in several files (function declarations
 *     outside any named function, window.X / LM.X = function, and LM methods given to
 *     window._lmMergeDescriptors: a second file with the same method silently replaces the first);
 *   - bodies: functions whose body is the same 15+ lines after removing comments, blank lines and
 *     indentation (a copied function; copies nested in a reported copy are not reported again).
 * Both are compared with developers/tests/fixtures/duplication-baseline.json: a NEW duplicate
 * (a name in one more file, a new copy of a body) fails; fewer duplicates than the baseline are
 * printed as an improvement (then lower the baseline: node developers/tests/duplication.js --update).
 * The shop / i18n / escaping helpers have their own owner test (helperowners.js).
 * Not scanned: vendor/ and *.min.js (third-party), engine/skinregistry.js (generated), addons/
 * (standalone userscripts and copies kept for old installs), bots/agario-bots2/ (the Node bot
 * server), extension/ (the browser extension's own runtime). Languages are not JavaScript here.
 * node developers/tests/duplication.js [--update] [--list] */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..', '..');
const BASE = path.join(__dirname, 'fixtures', 'duplication-baseline.json');
const SKIP = /^LMexpress\/(vendor|addons|bots\/agario-bots2|extension)\/|\.min\.js$|^LMexpress\/engine\/skinregistry\.js$/;
const MIN_LINES = 15;
const args = new Set(process.argv.slice(2));
const t0 = Date.now();

function files(dir, out) {
    for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        const rel = dir + '/' + e.name;
        if (e.isDirectory()) files(rel, out);
        else if (e.name.endsWith('.js') && !SKIP.test(rel)) out.push(rel);
    }
    return out;
}

const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'with', 'return', 'function', 'typeof', 'else', 'do', 'try', 'finally', 'new', 'in', 'of', 'await', 'yield', 'delete', 'void']);
const RE_FUNC = /(?:([A-Za-z_$][\w$.]*)\s*[:=]\s*)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)?\s*\([^()]*(?:\([^()]*\)[^()]*)*\)\s*$/;
const RE_METHOD = /(?:^|[\s,{;])(?:async\s+|get\s+|set\s+|static\s+)?([A-Za-z_$][\w$]*)\s*\([^()]*(?:\([^()]*\)[^()]*)*\)\s*$/;
const RE_ARROW = /(?:([A-Za-z_$][\w$.]*)\s*[:=]\s*)?(?:async\s+)?(?:\([^()]*(?:\([^()]*\)[^()]*)*\)|[A-Za-z_$][\w$]*)\s*=>\s*$/;
const RE_MERGE = /_lmMergeDescriptors\s*\(\s*[\w$.]+\s*,\s*$/;
const REGEX_BEFORE = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^', '']);

/* one pass per file: strings, comments, template and regex literals skipped; every brace that
 * opens a function body is matched to its closing brace */
function scan(rel) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
    const fns = [], stack = [];
    let line = 1, prev = '', boundary = 0;
    for (let i = 0; i < src.length; i++) {
        const c = src[i];
        if (c === '\n') { line++; continue; }
        if (c === ' ' || c === '\t' || c === '\r') continue;
        if (c === '/' && src[i + 1] === '/') { const j = src.indexOf('\n', i); i = (j < 0 ? src.length : j) - 1; continue; }
        if (c === '/' && src[i + 1] === '*') { const j = src.indexOf('*/', i + 2); const e = j < 0 ? src.length : j + 1; for (let k = i; k < e; k++) if (src[k] === '\n') line++; i = e; continue; }
        if (c === "'" || c === '"' || c === '`') {
            let k = i + 1;
            for (; k < src.length && src[k] !== c; k++) { if (src[k] === '\\') k++; else if (src[k] === '\n') { line++; if (c !== '`') break; } }
            i = k; prev = 'a'; continue;
        }
        if (c === '/' && REGEX_BEFORE.has(prev)) {
            let k = i + 1, cls = false;
            for (; k < src.length && src[k] !== '\n'; k++) {
                if (src[k] === '\\') { k++; continue; }
                if (src[k] === '[') cls = true; else if (src[k] === ']') cls = false; else if (src[k] === '/' && !cls) break;
            }
            if (src[k] === '/') { i = k; prev = 'a'; continue; }
        }
        if (c === '{') {
            const head = src.slice(Math.max(boundary, i - 400), i);
            const parent = stack.length ? stack[stack.length - 1] : null;
            const named = stack.some((s) => s.fn && s.name);
            let f = null, m;
            if ((m = RE_FUNC.exec(head))) f = { name: m[2] || m[1] || '', kind: m[1] && /^(window|LM)\./.test(m[1]) ? 'global' : m[2] ? 'decl' : 'expr' };
            else if ((m = RE_ARROW.exec(head))) f = { name: m[1] || '', kind: 'arrow' };
            else if ((m = RE_METHOD.exec(head)) && !KEYWORDS.has(m[1])) f = { name: m[1], kind: parent && parent.merge ? 'lm' : 'method' };
            const entry = { fn: !!f, merge: !f && RE_MERGE.test(head), start: i, line: line };
            if (f) {
                Object.assign(entry, f);
                entry.top = !named && (f.kind === 'decl' || f.kind === 'global' || f.kind === 'lm');
            }
            stack.push(entry);
            boundary = i + 1; prev = '{';
            continue;
        }
        if (c === '}') {
            const e = stack.pop();
            if (e && e.fn) fns.push({ file: rel, name: e.name, kind: e.kind, top: e.top, line: e.line, start: e.start, end: i, body: src.slice(e.start + 1, i) });
            boundary = i + 1; prev = '}';
            continue;
        }
        if (c === ';') boundary = i + 1;
        prev = /[\w$\])]/.test(c) ? 'a' : c;
    }
    return fns;
}

function normalise(body) {
    return body.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|[^:'"\\])\/\/.*$/, '$1').trim()).filter(Boolean);
}

const list = files('LMexpress', []).sort();
const all = [];
for (const f of list) all.push(...scan(f));

/* names */
const byName = new Map();
for (const f of all) {
    if (!f.top || !f.name) continue;
    const n = f.kind === 'lm' ? 'LM.' + f.name : f.name;
    if (!byName.has(n)) byName.set(n, new Set());
    byName.get(n).add(f.file);
}
const names = {};
[...byName.keys()].sort().forEach((n) => { const s = byName.get(n); if (s.size > 1) names[n] = [...s].sort(); });

/* bodies */
const byHash = new Map();
for (const f of all) {
    const lines = normalise(f.body);
    if (lines.length < MIN_LINES) continue;
    const h = crypto.createHash('sha1').update(lines.join('\n')).digest('hex').slice(0, 12);
    if (!byHash.has(h)) byHash.set(h, []);
    byHash.get(h).push(Object.assign(f, { n: lines.length }));
}
let groups = [...byHash.values()].filter((g) => g.length > 1);
const inside = (a, b) => a.file === b.file && a.start > b.start && a.end < b.end;
groups = groups.filter((g) => !g.every((f) => groups.some((o) => o !== g && o.some((p) => inside(f, p)))));
const label = (f) => f.file + '#' + (f.name || '(anonymous)');
const bodies = groups.map((g) => ({ members: g.map(label).sort(), lines: g[0].n })).sort((a, b) => b.lines - a.lines || (a.members[0] < b.members[0] ? -1 : 1));

const result = { names, bodies };
if (args.has('--update')) {
    fs.mkdirSync(path.dirname(BASE), { recursive: true });
    fs.writeFileSync(BASE, JSON.stringify({
        about: 'Duplicates that exist (developers/tests/duplication.js). Lower it when duplicates are removed: node developers/tests/duplication.js --update. Never add to it to make a new duplicate pass: reuse the existing implementation (agent rule 18).',
        names, bodies
    }, null, 1) + '\n');
    console.log('baseline written: ' + Object.keys(names).length + ' names, ' + bodies.length + ' bodies');
    process.exit(0);
}
if (args.has('--list')) console.log(JSON.stringify(result, null, 1));

const base = JSON.parse(fs.readFileSync(BASE, 'utf8'));
let fail = 0;
const check = (n, c, info) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !info ? '' : '\n       ' + info)); if (!c) fail++; };
const newNames = [];
for (const [n, fl] of Object.entries(names)) {
    const was = new Set(base.names[n] || []);
    const extra = fl.filter((f) => !was.has(f));
    if (!base.names[n] || extra.length) newNames.push(n + ': ' + fl.join(', '));
}
const covered = (g) => base.bodies.some((b) => g.members.every((m) => b.members.indexOf(m) !== -1));
const newBodies = bodies.filter((g) => !covered(g)).map((g) => g.lines + ' lines: ' + g.members.join(', '));
console.log('scanned ' + list.length + ' files, ' + all.length + ' functions in ' + (Date.now() - t0) + ' ms');
check('no new function name defined in several files (' + Object.keys(names).length + ' now, baseline ' + Object.keys(base.names).length + ')', newNames.length === 0, newNames.join('\n       '));
check('no new copy of a ' + MIN_LINES + '+ line function body (' + bodies.length + ' groups now, baseline ' + base.bodies.length + ')', newBodies.length === 0, newBodies.join('\n       '));
const goneNames = Object.keys(base.names).filter((n) => !names[n] || names[n].length < base.names[n].length);
const goneBodies = base.bodies.filter((b) => !bodies.some((g) => b.members.every((m) => g.members.indexOf(m) !== -1)));
if (goneNames.length || goneBodies.length) {
    console.log('improvement: ' + goneNames.length + ' name(s) and ' + goneBodies.length + ' body group(s) of the baseline are gone or smaller (' + goneNames.concat(goneBodies.map((b) => b.members[0])).slice(0, 8).join(', ') + '); lower the baseline: node developers/tests/duplication.js --update');
}
if (fail) { console.log('Reuse the existing implementation (developers agent rule 18); if the duplicate is intended (separate state, compatibility), say why in the commit and run --update.'); process.exit(1); }
console.log('duplication ok');
