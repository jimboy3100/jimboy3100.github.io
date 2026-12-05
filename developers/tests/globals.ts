/* Global names guard (owner plan "new 7", 12C: no unjustified new global). Every global a Legend Mod
 * file of LMexpress/ or LMmobile/ (the phone script) creates is listed in developers/tests/fixtures/globals-allowlist.json:
 *   - window.X assigned anywhere (window.X =, window['X'] =, Object.defineProperty(window, 'X'),
 *     W.X = with var W = window, the copy loop window[k] = obj[k] of an object literal; also inside
 *     functions; developers/tests/lib/jsscan.js windowAssignments). Names built at run time are not seen;
 *   - in classic scripts, the names declared at the top level (var / let / const / function / class
 *     outside any function: they become globals too; jsscan.js topDeclarations).
 * "baseline" holds the globals that existed when the check was added (2026-11-30); "allow" holds the
 * ones added since, each with the reason it has to be global. A global in neither list fails.
 * Writers ratchet (developers/tests/fixtures/globals-writers-baseline.json): the number of globals
 * created in more than one file (shared objects re-created by every file that uses them instead of
 * taken from their owner), and the number of files that create them, may only go down; a higher
 * number fails, a lower one asks for --update.
 * Not scanned: vendor/ and *.min.js (third-party), engine/skinregistry.js (generated), bots/agario-bots2/
 * (the Node bot server), extension/ (the browser extension's own runtime). In addons/ only window.X
 * counts (a userscript's top level runs inside the userscript manager's wrapper).
 * node developers/tests/globals.js [--list] [--update]
 *   --list    every global with the files that create it
 *   --update  drop the baseline names no file creates any more (never adds one) and lower the
 *             writers counts to today's (never raises them) */
'use strict';
import fs = require('fs');
import path = require('path');
import jsscan = require('./lib/jsscan');

type ScanResult = ReturnType<typeof jsscan.scan>;
interface WritersBaseline {
    about?: string;
    count: number;
    files: number;
}
interface GlobalsAllowlist {
    about?: string;
    allow?: Record<string, string>;
    baseline: string[];
}

const ROOT = path.join(__dirname, '..', '..');
const LIST = path.join(__dirname, 'fixtures', 'globals-allowlist.json');
const WRITERS = path.join(__dirname, 'fixtures', 'globals-writers-baseline.json');
const SKIP = /^LMexpress\/(vendor|bots\/agario-bots2|extension)\/|\.min\.js$|^LMexpress\/engine\/skinregistry\.js$/;

/* the globals LMexpress/ creates: { found: Map name -> ['file:line', ...], files, scans: Map file -> jsscan result }
 * (also used by publicapi.js) */
function collect(): { found: Map<string, string[]>; files: string[]; scans: Map<string, ScanResult> } {
    const found = new Map<string, string[]>(), scans = new Map<string, ScanResult>();
    const add = (name: string, where: string): void => {
        let arr = found.get(name);
        if (!arr) { arr = []; found.set(name, arr); }
        arr.push(where);
    };
    const files = jsscan.listJs(ROOT, 'LMexpress', SKIP).concat(jsscan.listJs(ROOT, 'LMmobile', SKIP));
    for (const rel of files) {
        const r = jsscan.scan(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
        scans.set(rel, r);
        for (const a of jsscan.windowAssignments(r)) add(a.name, rel + ':' + jsscan.lineAt(r.src, a.index));
        /* a userscript, a Node file or an ES module has no classic-script top level. A Node file sets
         * module.exports at its file scope; a classic script that also exports for the node tests does
         * it inside its function (if (typeof module === 'object' && module.exports) ...), which keeps it classic */
        const top = jsscan.fileScopeCode(r);
        const classic = !/==UserScript==/.test(r.src.slice(0, 2000)) && !/(?:^|\n)[ \t]*(?:import|export)\s[\w{*]/.test(r.code) && !/\bmodule\.exports\b/.test(top);
        if (classic) for (const d of jsscan.topDeclarations(top)) add(d.name, rel + ':' + jsscan.lineAt(r.src, d.index));
    }
    return { found, files, scans };
}
/* the globals created in more than one file: name -> the files, most files first */
function multiWriters(found: Map<string, string[]>): [string, string[]][] {
    const out: [string, string[]][] = [];
    for (const [name, where] of found) {
        const files = [...new Set(where.map((w) => w.replace(/:\d+$/, '')))];
        if (files.length > 1) out.push([name, files]);
    }
    return out.sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1));
}
/* the files that create those globals, counted once per global (a file that re-creates
 * window.legendmod adds one even though legendmod already has several writers) */
function writerFiles(writers: [string, string[]][]): number {
    return writers.reduce((n, w) => n + w[1].length, 0);
}
const api = { collect, multiWriters, writerFiles };
Object.assign(module.exports, api);

if (require.main === module) {
    const args = new Set(process.argv.slice(2));
    const t0 = Date.now();
    const { found, files } = collect();
    const names = [...found.keys()].sort();

    if (!fs.existsSync(LIST)) {
        fs.writeFileSync(LIST, JSON.stringify({ about: 'see developers/tests/globals.js', allow: {}, baseline: names }, null, 1) + '\n');
        console.log('written ' + names.length + ' baseline globals');
        process.exit(0);
    }
    const list = JSON.parse(fs.readFileSync(LIST, 'utf8')) as GlobalsAllowlist;
    const base = new Set(list.baseline), allow = list.allow || {};
    if (args.has('--list')) for (const n of names) console.log(n + '  ' + (found.get(n) || []).join(', '));
    const fresh = names.filter((n) => !base.has(n) && !Object.prototype.hasOwnProperty.call(allow, n));
    const gone = list.baseline.filter((n) => !found.has(n));
    const noReason = Object.keys(allow).filter((n) => typeof allow[n] !== 'string' || allow[n].trim().length < 8);
    const writers = multiWriters(found), wfiles = writerFiles(writers);
    const wbase = JSON.parse(fs.readFileSync(WRITERS, 'utf8')) as WritersBaseline;
    if (args.has('--update')) {
        list.baseline = list.baseline.filter((n) => found.has(n));
        fs.writeFileSync(LIST, JSON.stringify(list, null, 1) + '\n');
        console.log('baseline lowered by ' + gone.length + ' (' + list.baseline.length + ' names)');
        if (writers.length < wbase.count || wfiles < wbase.files) {
            console.log('writers baseline lowered from ' + wbase.count + ' globals in ' + wbase.files + ' files to ' +
                Math.min(writers.length, wbase.count) + ' in ' + Math.min(wfiles, wbase.files));
            wbase.count = Math.min(writers.length, wbase.count);
            wbase.files = Math.min(wfiles, wbase.files);
            fs.writeFileSync(WRITERS, JSON.stringify(wbase, null, 1) + '\n');
        }
        process.exit(0);
    }

    let fail = 0;
    const check = (n: string, c: boolean, more?: string): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !more ? '' : '\n       ' + more)); if (!c) fail++; };
    console.log('scanned ' + files.length + ' files: ' + names.length + ' globals (baseline ' + base.size + ', allowed ' + Object.keys(allow).length + ') in ' + (Date.now() - t0) + ' ms');
    check('no new global (' + fresh.length + ')', fresh.length === 0, fresh.map((n) => n + '  (' + (found.get(n) || []).slice(0, 3).join(', ') + ')').join('\n       ') +
        '\n       Keep it local: inside the file\'s function, or as a member of the object that owns it (LM, application, drawRender,' +
        '\n       Settings...). If it really must be global (read by userscripts, plugins, another file before the owner exists,' +
        '\n       tests), add it to "allow" in developers/tests/fixtures/globals-allowlist.json as "name": "reason".');
    check('every allowed global has a reason', noReason.length === 0, noReason.join(', '));
    check('globals created in more than one file: ' + writers.length + ' (baseline ' + wbase.count + ', may only go down)', writers.length <= wbase.count,
        'Take the shared object from its owner (var LM = window.legendmod) instead of re-creating it (window.X = window.X || {}).' +
        '\n       Most files: ' + writers.slice(0, 8).map((w) => w[0] + ' ' + w[1].length).join(', '));
    check('files that create a global another file creates too: ' + wfiles + ' (baseline ' + wbase.files + ', may only go down)', wfiles <= wbase.files,
        'Take the shared object from its owner (var LM = window.legendmod) instead of re-creating it (window.X = window.X || {}).' +
        '\n       Most files: ' + writers.slice(0, 8).map((w) => w[0] + ' ' + w[1].length).join(', '));
    if (writers.length < wbase.count) console.log('improvement: ' + (wbase.count - writers.length) + ' fewer global(s) with several writers; lower the baseline: node developers/tests/globals.js --update');
    if (wfiles < wbase.files) console.log('improvement: ' + (wbase.files - wfiles) + ' fewer file(s) re-create a shared global; lower the baseline: node developers/tests/globals.js --update');
    const unused = Object.keys(allow).filter((n) => !found.has(n));
    if (unused.length) console.log('allowed but not created yet (fine while another branch adds them): ' + unused.join(', '));
    if (gone.length) console.log('improvement: ' + gone.length + ' baseline global(s) are gone (' + gone.slice(0, 8).join(', ') + (gone.length > 8 ? ', ...' : '') + '); lower the baseline: node developers/tests/globals.js --update');
    if (fail) process.exit(1);
    console.log('globals ok');
}
export = api;
