/* Load-time dependency contract (owner audit "new 6", ARCH-01/02). From the order play.html
 * loads its scripts and the module lists of the loaders it starts (LMexpress.js,
 * engine/core/loader/feature-loaders.js, lm_extended_ui.js, skinsAndDeals.js), it finds which file
 * defines which window. / LM. global when it loads, and which files need one while they load
 * (code at the top of the file or in a function run where it is written; not code in functions
 * called later). A file that needs a global no earlier file is sure to have defined is a load-order
 * bug: the test fails on it. Dependency cycles between files at load time are compared with
 * developers/tests/fixtures/loadorder-cycles.json: a new cycle, or a cycle with a file its baseline
 * cycle does not have, fails; a cycle that shrank or broke is printed as an improvement (then lower
 * the baseline: --update, which never raises it; a cycle that has to grow goes into the fixture by
 * hand, with the reason in the commit). A script play.html loads or a module a loader lists that is
 * not in the repository (deleted, renamed, misspelt) fails as well.
 *
 * What counts as "sure to be earlier":
 *   - play.html <script> tags (no async/defer) run in their order;
 *   - a loader's ordered list (async = false: LMexpress.js, lm_extended_ui.js, skinsAndDeals.js)
 *     runs in its order, after the loader and everything sure to be before it; relative to the
 *     play.html tags after the loader nothing is sure;
 *   - a feature (feature-loaders.js L.load, async) runs after feature-loaders.js and what is
 *     before it, at any time relative to the tags after it and to the other features;
 *   - skinsAndDeals.js is loaded when the shop is first opened (shop-loader.js): after the page
 *     and LMexpress.js's modules.
 * What counts as a need (conservative, so it is not noisy): window.X / window.LM.X used as an
 * object or called (window.X.y, window.X(...), window.X[...]), LM.X used so in a file that took LM
 * from window.LM, and a local alias taken without a fallback (var a = window.X; also the typed
 * var a = (window.X);). Definitions: window.X = and, as the globals check reads
 * them (jsscan windowAssignments), W.X = through var W = window, window['X'] = and
 * Object.defineProperty(window, 'X'), in the code run at load time. Not counted:
 * a use on a line that tests for it (typeof window.X, window.X &&, if (window.X ...), !window.X,
 * window.X ?), plain reads with a fallback (window.X || ...), and globals no scanned file defines
 * (jQuery, the language packs, browser APIs). A file that defines the global itself is fine.
 * Bare global names (lmRecRoom() without window.) are not followed yet.
 * Cycles: file A needs a global that file B defines and B one that A defines, counting every
 * definer (the engine core's shared objects, window.application = window.application || {},
 * make the core one group today).
 * ALLOW (empty today) lists the cases that are safe for a reason the scan cannot see, as
 * 'file|global': 'reason'; an entry nothing matches any more fails, so the list stays short.
 * node developers/tests/loadorder.js [--report] [--update]   (--report also prints every need and the graph) */
'use strict';
import fs = require('fs');
import path = require('path');
import jsscan = require('./lib/jsscan');
const { scan, loadTimeCode, fileScopeCode, topDeclarations, windowAssignments } = jsscan;

interface Occurrence {
    file: string;
    before: Set<string>;
    via: string;
}
interface Need {
    name: string;
    line: number;
    how: string;
}
interface FileInfo {
    defs: Set<string>;
    needs: Need[];
}

const ROOT = path.join(__dirname, '..', '..');
const BASE = path.join(__dirname, 'fixtures', 'loadorder-cycles.json');
const args = new Set(process.argv.slice(2));
const rd = (p: string): string => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const t0 = Date.now();

/* file|global -> why the use is safe although no earlier file is sure to define it */
const ALLOW: Record<string, string> = {
};

/* ---- the load model: occurrences with the set of files sure to have run before ---- */
const occ: Occurrence[] = [];   /* { file, before: Set, via } */
const add = (file: string, before: Iterable<string>, via: string): Occurrence => { const o = { file, before: new Set(before), via }; occ.push(o); return o; };
const LOCAL = /^https:\/\/www\.legendmod\.ml\/([^?#]+)/;
/* a script play.html or a loader lists that is not in the repository (a deleted or misspelt file): a failure */
const missing: string[] = [];
const there = (f: string, via: string): boolean => fs.existsSync(path.join(ROOT, f)) || !missing.push(f + ' (' + via + ')');
const html = rd('play.html').replace(/<!--[\s\S]*?-->/g, '');
const tags = [...html.matchAll(/<script\b([^>]*?)\bsrc\s*=\s*(['"])(.*?)\2[^>]*>/gi)]
    .filter((m) => !/\s(async|defer)\b/i.test(m[1]))
    .map((m) => (LOCAL.exec(m[3]) || [])[1]).filter((p): p is string => !!p && there(p, 'play.html'));
const page: Occurrence[] = [];
for (const f of tags) page.push(add(f, page.map((o) => o.file), 'play.html'));
const at = (f: string): Occurrence | undefined => page.find((o) => o.file === f);
function ordered(loader: { file: string; before: Set<string> }, list: readonly string[], via: string): Occurrence[] {
    const out: Occurrence[] = [];
    for (const f of list) {
        if (!there(f, via)) continue;
        const o = add(f, [...loader.before, loader.file, ...out.map((x) => x.file)], via);
        out.push(o);
    }
    return out;
}
const lmx = at('LMexpress/LMexpress.js');
const lmxList = [...rd('LMexpress/LMexpress.js').matchAll(/^\s+'([a-z0-9]+\/[a-z0-9_-]+\.js)',?\s*$/gm)].map((m) => 'LMexpress/modules/' + m[1]);
const lmxMods = lmx ? ordered(lmx, lmxList, 'LMexpress.js') : [];
const fl = at('LMexpress/engine/core/loader/feature-loaders.js');
const feats = fl ? [...rd(fl.file).matchAll(/L\.load\(\s*'[\w]+'\s*,\s*'https:\/\/www\.legendmod\.ml\/([^'?]+)/g)].filter((m) => there(m[1], 'feature-loaders.js')).map((m) => add(m[1], [...fl.before, fl.file], 'feature-loaders.js')) : [];
const ext = feats.find((o) => o.file === 'LMexpress/lm_extended_ui.js');
const extList = [...rd('LMexpress/lm_extended_ui.js').matchAll(/'(modules\/[a-z0-9/_-]+\.js)'/g)].map((m) => 'LMexpress/' + m[1]);
if (ext) ordered(ext, extList, 'lm_extended_ui.js');
const sd = { file: 'LMexpress/skinsAndDeals.js', before: new Set([...page.map((o) => o.file), ...lmxMods.map((o) => o.file)]) };
occ.push({ file: sd.file, before: sd.before, via: 'shop-loader.js (when the shop opens)' });
const sdList = [...rd(sd.file).matchAll(/\['([a-z0-9/_-]+\.js)',/g)].map((m) => 'LMexpress/modules/' + m[1]);
ordered(sd, sdList, 'skinsAndDeals.js');

/* ---- what each file defines and needs while it loads ---- */
const SKIP = /^LMexpress\/vendor\/|\.min\.js$|^LMexpress\/engine\/skinregistry\.js$/;
const files = [...new Set(occ.map((o) => o.file))].filter((f) => f.indexOf('LMexpress/') === 0 && !SKIP.test(f));
const ID = '[A-Za-z_$][\\w$]*';
const info = new Map<string, FileInfo>();
for (const f of files) {
    const r = scan(rd(f));
    const load = loadTimeCode(r);
    /* file scope: not inside any function */
    const top = fileScopeCode(r);
    const defs = new Set<string>();
    for (const m of load.matchAll(new RegExp('\\bwindow\\.(' + ID + ')\\s*=(?!=)', 'g'))) defs.add(m[1]);
    for (const m of load.matchAll(new RegExp('\\bwindow\\.LM\\.(' + ID + ')\\s*=(?!=)', 'g'))) defs.add('LM.' + m[1]);
    const lmAlias = new RegExp('\\b(?:var|let|const)\\s+LM\\s*=\\s*(?:window\\.LM\\b|\\(?\\s*window\\.LM\\s*=)').test(r.code);
    if (lmAlias) for (const m of load.matchAll(new RegExp('(?:^|[^.\\w$])LM\\.(' + ID + ')\\s*=(?!=)', 'g'))) defs.add('LM.' + m[1]);
    for (const d of topDeclarations(top)) defs.add(d.name);
    /* W.X = through a local alias of window (var W = window), window['X'] =, Object.defineProperty(window, 'X'):
     * the scan of the globals check, on the load-time code */
    for (const a of windowAssignments({ src: r.src, code: load, fns: r.fns })) defs.add(a.name);
    const needs: Need[] = [];
    const lines = load.split('\n');
    const guarded = (lineText: string, name: string): boolean => {
        const w = name.indexOf('LM.') === 0 ? '(?:window\\.)?LM\\.' + name.slice(3) : 'window\\.' + name;
        return new RegExp('typeof\\s+' + w + '\\b|' + w + '\\s*(?:&&|\\?|\\)\\s*(?:&&|\\?|\\{|return))|!\\s*' + w + '\\b|if\\s*\\(\\s*' + w + '\\b').test(lineText);
    };
    lines.forEach((text, li) => {
        const prevIf = li > 0 && /^\s*(?:try\s*\{\s*)?if\s*\(/.test(lines[li - 1]) && /\)\s*$/.test(lines[li - 1]);
        const push = (name: string, how: string): void => {
            if (!guarded(text, name) && !(prevIf && guarded(lines[li - 1], name))) needs.push({ name, line: li + 1, how });
        };
        for (const m of text.matchAll(new RegExp('(?:^|[^.\\w$])window\\.(' + ID + ')\\s*(\\.(?!\\.)|\\(|\\[)', 'g'))) {
            if (m[1] === 'LM' && m[2] === '.') {
                const mm = new RegExp('^window\\.LM\\.(' + ID + ')\\s*(\\.|\\(|\\[)').exec(text.slice((m.index ?? 0) + (m[0][0] === 'w' ? 0 : 1)));
                if (mm) push('LM.' + mm[1], 'window.LM.' + mm[1] + mm[2]);
                continue;
            }
            push(m[1], 'window.' + m[1] + m[2]);
        }
        if (lmAlias) for (const m of text.matchAll(new RegExp('(?:^|[^.\\w$])LM\\.(' + ID + ')\\s*(\\.(?!\\.)|\\(|\\[)', 'g'))) push('LM.' + m[1], 'LM.' + m[1] + m[2]);
        /* var a = window.X; and the typed form var a = (window.X); (comments are blanked in the code) */
        for (const m of text.matchAll(new RegExp('\\b(?:var|let|const)\\s+' + ID + '\\s*=\\s*(?:window\\.(' + ID + ')|\\(\\s*window\\.(' + ID + ')\\s*\\))\\s*[;,]', 'g'))) {
            const name = m[1] || m[2];
            push(name, 'alias of window.' + name);
        }
    });
    info.set(f, { defs, needs });
}
const definers = new Map<string, Set<string>>();
for (const [f, x] of info) for (const d of x.defs) {
    let set = definers.get(d);
    if (!set) { set = new Set(); definers.set(d, set); }
    set.add(f);
}

/* ---- the check ---- */
const problems: string[] = [], allowed: string[] = [], edges = new Map<string, Set<string>>(), allowHit = new Set<string>();
const seen = new Set<string>();
for (const o of occ) {
    const x = info.get(o.file);
    if (!x) continue;
    for (const n of x.needs) {
        if (x.defs.has(n.name)) continue;
        const ds = definers.get(n.name);
        if (!ds) continue;
        const sure = [...ds].filter((d) => o.before.has(d));
        let edgeSet = edges.get(o.file);
        if (!edgeSet) { edgeSet = new Set(); edges.set(o.file, edgeSet); }
        for (const d of ds) if (d !== o.file) edgeSet.add(d);
        if (sure.length) continue;
        const key = o.file + '|' + n.name;
        if (seen.has(key + '|' + o.via)) continue;
        seen.add(key + '|' + o.via);
        const msg = o.file + ':' + n.line + ' (' + o.via + ') needs ' + n.how + ' at load time; defined by ' + [...ds].join(', ') + ', none sure to run before it';
        if (ALLOW[key]) allowHit.add(key);
        (ALLOW[key] ? allowed : problems).push(msg + (ALLOW[key] ? '  [allowed: ' + ALLOW[key] + ']' : ''));
    }
}
/* cycles (report only): strongly connected groups of the load-time need graph */
function sccs(g: Map<string, Set<string>>): string[][] {
    let idx = 0; const st: string[] = [], on = new Set<string>(), ix = new Map<string, number>(), low = new Map<string, number>(), out: string[][] = [];
    const visit = (v: string): void => {
        ix.set(v, idx); low.set(v, idx); idx++; st.push(v); on.add(v);
        for (const w of g.get(v) || []) {
            if (!ix.has(w)) { visit(w); low.set(v, Math.min(low.get(v) || 0, low.get(w) || 0)); }
            else if (on.has(w)) low.set(v, Math.min(low.get(v) || 0, ix.get(w) || 0));
        }
        if (low.get(v) === ix.get(v)) {
            const c: string[] = [];
            while (st.length) {
                const w = st.pop();
                if (w === undefined) break;
                on.delete(w); c.push(w);
                if (w === v) break;
            }
            if (c.length > 1) out.push(c.sort());
        }
    };
    for (const v of g.keys()) if (!ix.has(v)) visit(v);
    return out;
}
const cycles = sccs(edges);

let fail = 0;
const check = (n: string, c: boolean, more?: string): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !more ? '' : '\n       ' + more)); if (!c) fail++; };
const needCount = [...info.values()].reduce((a, x) => a + x.needs.length, 0);
console.log('load model: ' + page.length + ' play.html scripts, ' + lmxMods.length + ' LMexpress.js modules, ' + feats.length + ' features, ' + extList.length + ' lm_extended_ui.js modules, ' + sdList.length + ' skinsAndDeals.js modules; ' +
    files.length + ' files scanned, ' + definers.size + ' globals defined, ' + needCount + ' load-time needs (' + (Date.now() - t0) + ' ms)');
check('the module lists were read (LMexpress.js, feature-loaders.js, lm_extended_ui.js, skinsAndDeals.js)', page.length > 40 && lmxMods.length > 20 && feats.length > 10 && extList.length > 10 && sdList.length > 10);
check('every script play.html loads and every module a loader lists is in the repository (' + missing.length + ' missing)', missing.length === 0, missing.join('\n       '));
check('no file needs a global at load time before a file that defines it is sure to have run (' + problems.length + ')', problems.length === 0, problems.join('\n       '));
if (allowed.length) console.log('allowed (' + allowed.length + '):\n       ' + allowed.join('\n       '));
console.log('load-time dependency cycles: ' + (cycles.length ? cycles.map((c) => c.join(' <-> ')).join('; ') : 'none'));
/* each cycle must lie inside one cycle of the baseline (a new cycle or one more file in a cycle fails) */
const baseCycles = fs.existsSync(BASE) ? (JSON.parse(fs.readFileSync(BASE, 'utf8')) as { cycles: string[][] }).cycles : [];
const within = (c: readonly string[], b: readonly string[]): boolean => c.every((f) => b.indexOf(f) !== -1);
const grown = cycles.filter((c) => !baseCycles.some((b) => within(c, b))).map((c) => {
    const b = baseCycles.find((x) => c.some((f) => x.indexOf(f) !== -1));
    return (b ? 'grew by ' + c.filter((f) => b.indexOf(f) === -1).join(', ') : 'new') + ': ' + c.join(' <-> ');
});
const lower = baseCycles.filter((b) => !cycles.some((c) => c.length === b.length && within(c, b)));
const baseRel = path.relative(ROOT, BASE).split(path.sep).join('/');
if (args.has('--update')) {
    if (grown.length && fs.existsSync(BASE)) {
        console.log('FAIL --update only lowers the baseline; new or grown cycles (break them, or add them to ' + baseRel + ' by hand with the reason in the commit):\n       ' + grown.join('\n       '));
        process.exit(1);
    }
    fs.writeFileSync(BASE, JSON.stringify({
        about: 'Load-time dependency cycles that exist (developers/tests/loadorder.js); a new cycle or one more file in a cycle fails. Lower it when a cycle shrinks or breaks: node developers/tests/loadorder.js --update (it never raises it).',
        cycles
    }, null, 1) + '\n');
    console.log('baseline written: ' + cycles.length + ' cycle(s) of ' + (cycles.map((c) => c.length).join(', ') || 0) + ' files');
    process.exit(0);
}
check('no new load-time dependency cycle and no cycle grew (' + cycles.length + ' now of ' + (cycles.map((c) => c.length).join(', ') || 0) + ' files, baseline ' + baseCycles.length + ' of ' + (baseCycles.map((c) => c.length).join(', ') || 0) + ')', grown.length === 0,
    grown.join('\n       ') + '\n       break the cycle (take the global when it is used, not when the file loads); an intended one goes into ' + baseRel + ' by hand, with the reason in the commit');
if (lower.length) console.log('improvement: ' + lower.length + ' baseline cycle(s) smaller or gone; lower the baseline: node developers/tests/loadorder.js --update');
const stale = Object.keys(ALLOW).filter((k) => !allowHit.has(k));
check('every allowlist entry is still needed', stale.length === 0, stale.join(', '));
if (args.has('--report')) {
    for (const [f, x] of info) if (x.needs.length) console.log(f + ': ' + x.needs.map((n) => n.how).join(', '));
    for (const [f, s] of edges) if (s.size) console.log(f + ' -> ' + [...s].join(', '));
}
if (fail) process.exit(1);
console.log('loadorder ok');
