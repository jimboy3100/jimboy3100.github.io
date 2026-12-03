/* Duplication detector (owner audit "new 6", QA-02, rule 18): in the Legend Mod JavaScript of
 * LMexpress/ and LMmobile/ (the phone script play.html loads) it finds
 *   - names: the same top-level function name defined in several files (function declarations
 *     outside any named function, window.X / LM.X = function, and methods given to
 *     window._lmMergeDescriptors(obj, ...): a second file with the same method on the same obj
 *     silently replaces the first);
 *   - bodies: functions whose body is the same 15+ lines after removing comments, blank lines and
 *     indentation (a copied function; copies nested in a reported copy are not reported again).
 * Both are compared with developers/tests/fixtures/duplication-baseline.json: a NEW duplicate
 * (a name in one more file, a new copy of a body) fails; fewer duplicates than the baseline are
 * printed as an improvement (then lower the baseline: node developers/tests/duplication.js --update,
 * which never raises it: with a new duplicate it fails and writes nothing).
 * The shop / i18n / escaping helpers have their own owner test (helperowners.js).
 * Not scanned: vendor/ and *.min.js (third-party), engine/skinregistry.js (generated), addons/
 * (standalone userscripts and copies kept for old installs), bots/agario-bots2/ (the Node bot
 * server), extension/ (the browser extension's own runtime). Languages are not JavaScript here.
 * node developers/tests/duplication.js [--update] [--list] */
'use strict';
import fs = require('fs');
import path = require('path');
import crypto = require('crypto');
import jsscan = require('./lib/jsscan');

interface FileFunc {
    name: string;
    kind: string;
    obj: string | undefined;
    top: boolean | undefined;
    line: number;
    start: number;
    end: number;
    iife: boolean;
    file: string;
    body: string;
    n?: number;
}
interface BodyGroup {
    members: string[];
    lines: number;
}
interface DupBaseline {
    names: Record<string, string[]>;
    bodies: BodyGroup[];
}

const ROOT = path.join(__dirname, '..', '..');
const BASE = path.join(__dirname, 'fixtures', 'duplication-baseline.json');
const SKIP = /^LMexpress\/(vendor|addons|bots\/agario-bots2|extension)\/|\.min\.js$|^LMexpress\/engine\/skinregistry\.js$/;
const MIN_LINES = 15;
const args = new Set(process.argv.slice(2));
const t0 = Date.now();

/* the functions of one file (developers/tests/lib/jsscan.js) with their body text */
function scanFile(rel: string): FileFunc[] {
    const r = jsscan.scan(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
    return r.fns.map((f) => Object.assign({}, f, { file: rel, body: r.src.slice(f.start + 1, f.end) }));
}

function normalise(body: string): string[] {
    return body.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|[^:'"\\])\/\/.*$/, '$1').trim()).filter(Boolean);
}

const list = jsscan.listJs(ROOT, 'LMexpress', SKIP).concat(jsscan.listJs(ROOT, 'LMmobile', SKIP));
const all: FileFunc[] = [];
for (const f of list) all.push(...scanFile(f));

/* names */
const byName = new Map<string, Set<string>>();
for (const f of all) {
    if (!f.top || !f.name) continue;
    /* a merged method is keyed by the object it is merged into: application.connect (team relay,
     * app-ppv7.js) and LM.connect (game socket, ws-client.js) are different methods */
    const n = f.kind === 'lm' ? (f.obj || 'LM') + '.' + f.name : f.name;
    let set = byName.get(n);
    if (!set) { set = new Set(); byName.set(n, set); }
    set.add(f.file);
}
const names: Record<string, string[]> = {};
[...byName.keys()].sort().forEach((n) => { const s = byName.get(n); if (s && s.size > 1) names[n] = [...s].sort(); });

/* bodies */
const byHash = new Map<string, FileFunc[]>();
for (const f of all) {
    const lines = normalise(f.body);
    if (lines.length < MIN_LINES) continue;
    const h = crypto.createHash('sha1').update(lines.join('\n')).digest('hex').slice(0, 12);
    let arr = byHash.get(h);
    if (!arr) { arr = []; byHash.set(h, arr); }
    arr.push(Object.assign(f, { n: lines.length }));
}
let groups = [...byHash.values()].filter((g) => g.length > 1);
const inside = (a: FileFunc, b: FileFunc): boolean => a.file === b.file && a.start > b.start && a.end < b.end;
groups = groups.filter((g) => !g.every((f) => groups.some((o) => o !== g && o.some((p) => inside(f, p)))));
const label = (f: FileFunc): string => f.file + '#' + (f.name || '(anonymous)');
const bodies: BodyGroup[] = groups.map((g) => ({ members: g.map(label).sort(), lines: g[0].n || 0 })).sort((a, b) => b.lines - a.lines || (a.members[0] < b.members[0] ? -1 : 1));

const result = { names, bodies };
const base = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) as DupBaseline : null;
const newNames: string[] = [];
const covered = (g: BodyGroup): boolean => !!base && base.bodies.some((b) => g.members.every((m) => b.members.indexOf(m) !== -1));
if (base) for (const [n, fl] of Object.entries(names)) {
    const was = new Set(base.names[n] || []);
    const extra = fl.filter((f) => !was.has(f));
    if (!base.names[n] || extra.length) newNames.push(n + ': ' + fl.join(', '));
}
const newBodies = base ? bodies.filter((g) => !covered(g)).map((g) => g.lines + ' lines: ' + g.members.join(', ')) : [];
if (args.has('--update')) {
    /* it only lowers the baseline (as loadorder.js --update): a new duplicate is never written by it */
    if (newNames.length || newBodies.length) {
        console.log('FAIL --update only lowers the baseline; new duplicates (reuse the existing implementation, or add an intended one to ' +
            path.relative(ROOT, BASE).split(path.sep).join('/') + ' by hand with the reason in the commit):\n       ' + newNames.concat(newBodies).join('\n       '));
        process.exit(1);
    }
    fs.mkdirSync(path.dirname(BASE), { recursive: true });
    fs.writeFileSync(BASE, JSON.stringify({
        about: 'Duplicates that exist (developers/tests/duplication.js). Lower it when duplicates are removed: node developers/tests/duplication.js --update. Never add to it to make a new duplicate pass: reuse the existing implementation (agent rule 18).',
        names, bodies
    }, null, 1) + '\n');
    console.log('baseline written: ' + Object.keys(names).length + ' names, ' + bodies.length + ' bodies');
    process.exit(0);
}
if (args.has('--list')) console.log(JSON.stringify(result, null, 1));

if (!base) { console.log('FAIL no baseline ' + BASE + ' (write it once: node developers/tests/duplication.js --update)'); process.exit(1); }
let fail = 0;
const check = (n: string, c: boolean, info?: string): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !info ? '' : '\n       ' + info)); if (!c) fail++; };
console.log('scanned ' + list.length + ' files, ' + all.length + ' functions in ' + (Date.now() - t0) + ' ms');
check('no new function name defined in several files (' + Object.keys(names).length + ' now, baseline ' + Object.keys(base.names).length + ')', newNames.length === 0, newNames.join('\n       '));
check('no new copy of a ' + MIN_LINES + '+ line function body (' + bodies.length + ' groups now, baseline ' + base.bodies.length + ')', newBodies.length === 0, newBodies.join('\n       '));
const goneNames = Object.keys(base.names).filter((n) => !names[n] || names[n].length < base.names[n].length);
const goneBodies = base.bodies.filter((b) => !bodies.some((g) => b.members.every((m) => g.members.indexOf(m) !== -1)));
if (goneNames.length || goneBodies.length) {
    console.log('improvement: ' + goneNames.length + ' name(s) and ' + goneBodies.length + ' body group(s) of the baseline are gone or smaller (' + goneNames.concat(goneBodies.map((b) => b.members[0])).slice(0, 8).join(', ') + '); lower the baseline: node developers/tests/duplication.js --update');
}
if (fail) { console.log('Reuse the existing implementation (developers agent rule 18); if the duplicate is intended (separate state, compatibility), add it to the baseline by hand and say why in the commit (--update never raises it).'); process.exit(1); }
console.log('duplication ok');
