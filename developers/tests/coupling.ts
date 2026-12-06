/* Call-time coupling between the parts of the game (dependency management D1). loadorder.js looks only
 * at the code that runs while a file loads; this check looks at every use, so also the calls made later
 * through window. From the first-party files of LMexpress/ (vendor/, bots/, addons/, the generated
 * skinregistry.js and *.min.js left out) it builds the unit graph:
 *   units        LMexpress/engine/core/<dir> is core/<dir>; any other LMexpress/engine/<file or dir> is
 *                engine/<name> (spect.js and spect/ are engine/spect); LMexpress/modules/<dir or file> is
 *                modules/<name>; the remaining files are LMexpress/<first folder or file name>;
 *   definitions  what a file defines for the others (lib/jsscan.js): its window assignments
 *                (windowAssignments), its top-level declarations (topDeclarations) and LM.X = (also
 *                window.LM.X =; the methods merged into LM are not followed);
 *   uses         every window.X, window.LM.X and LM.X in the code (comments and strings left out),
 *                typeof tests included: a guarded call is still a dependency.
 * A use of a name that exactly one other unit defines is a reference (one per line of the .js and name:
 * a typeof test and the call on the same line are one), and makes the unit edge user -> definer. Left out: the shared containers and infrastructure of SHARED (objects every part
 * hangs its members on, the event bus, the merge helper, the translation helpers of the i18n owner, the
 * frozen launch state LM.launch), the browser globals of
 * BROWSER that a file replaces, and names defined in more than one unit (no single owner to point at).
 * Reported: unit edges, references, the strongly connected groups (SCC) with the largest first, the
 * busiest fan-out and fan-in, and the engine -> modules and modules -> modules edges with file:line
 * (the .ts source line when the reference is found there in the same order, else the .js line).
 * Ratchet (developers/tests/fixtures/coupling-baseline.json): a unit edge not in the baseline fails, and
 * so does a largest SCC larger than the baseline's. An edge that disappeared (or a smaller SCC) is
 * printed as an improvement: lower the baseline with --update, which never raises it. An edge that has
 * to stay goes into the fixture by hand, with the reason in the commit; prefer an LMEvents event or an
 * owner contract (an LM namespace getter) to a new window call.
 * Self-test (every run): a fake modules/a file that calls a function of a fake modules/b file, added to
 * the real files, must fail against the real baseline (and a mention in a comment or a string must not
 * count); a fake call back from modules/b must fail on the largest SCC.
 * node developers/tests/coupling.js [--list] [--update]   (--list: every edge with every reference) */
'use strict';
import fs = require('fs');
import path = require('path');
import jsscan = require('./lib/jsscan');
import testHelpers = require('./lib/test-helpers');
const { scan, fileScopeCode, topDeclarations, windowAssignments, lineAt, listJs } = jsscan;

interface Use {
    name: string;
    token: string;
    index: number;
}
interface FileFacts {
    file: string;
    unit: string;
    code: string;
    defs: Set<string>;
    uses: Use[];
}
interface Ref {
    from: string;
    to: string;
    name: string;
    file: string;
    token: string;
    index: number;
    code: string;
}
interface Graph {
    units: Set<string>;
    edges: Map<string, Ref[]>;
    refs: number;
    sccs: string[][];
}
interface Baseline {
    about?: string;
    largestScc: number;
    edges: string[];
}
interface Verdict {
    added: string[];
    gone: string[];
    largest: number;
    sccGrew: boolean;
}

const ROOT = path.join(__dirname, '..', '..');
const BASE = path.join(__dirname, 'fixtures', 'coupling-baseline.json');
const BASE_REL = path.relative(ROOT, BASE).split(path.sep).join('/');
const args = new Set(process.argv.slice(2));
const t0 = Date.now();
const SKIP = /^LMexpress\/(?:vendor|bots|addons)\/|\.min\.js$|^LMexpress\/engine\/skinregistry\.js$/;
const ID = '[A-Za-z_$][\\w$]*';

/* name -> why a use of it is not a dependency on its definer */
const SHARED: Record<string, string> = {
    'LM': 'the namespace every part hangs its contracts on',
    'LM.utils': 'the shared helpers (modules/utils), the one owner AGENTS.md asks every part to use',
    'legendmod': 'the world state container, members owned by many parts',
    'legendmod2': 'drawRender under its old name',
    'legendmod5': 'the settings values container (core/settings), read by every part',
    'defaultmapsettings': 'the settings values container (core/settings), read by every part',
    'application': 'the application container, members owned by many parts',
    'drawRender': 'the renderer container, members owned by many parts',
    'Settings': 'the settings container',
    'core': 'the engine core container',
    'spects': 'the spectator list container',
    'ogario': 'the old client container',
    'LMEvents': 'the event bus: the decoupled way for one part to reach another',
    '_lmHooks': 'the internal hook bus (lib-guard.js, event-driven EV-2): LMEvents for the mod\'s own owners, the decoupled way for one owner to follow another',
    '_lmMergeDescriptors': 'the merge helper every engine file uses to fill its container',
    'lmT': 'the translation helper every part must use for user-visible text',
    '_lmxT': 'lmT under the name of its one owner (modules/i18n/i18n-bridge.ts), which every module list loads first',
    '_lmxE': 'lmT escaped for HTML, from the same owner (modules/i18n/i18n-bridge.ts)',
    '_lmUR': 'the same function as _lmxT, under the name the storefront and extended UI modules take',
    '_lmUE': 'the same function as _lmxE, under the name the storefront and extended UI modules take',
    'LM.launch': 'the launch state (modules/boot/launch-params.ts): frozen, read-only values of the launch link, loaded before every module list; reading it calls nothing in boot',
    'lmSetGameMode': 'the one writer of legendmod.gameMode (core/world/world-state.ts, STATE-5): a module that sets the game mode calls it instead of writing the shared legendmod container, which was no edge either',
    'lmSetLegendWorld': 'the one writer of isLegendWorld (core/world/world-state.ts, STATE-7): a module that resets the flag calls it instead of writing the shared legendmod container, which was no edge either',
    'lmIdentitySet': 'the one writer of the account identity, level, XP, LM score, leagues response and friend list (core/agar-config/agar-identity.ts, STATE-9): a module that changes them calls it instead of assigning the window names, which was no edge either',
    'lmSettingSet': 'the one writer of a gameplay setting (core/settings/setting-writer.ts, STATE-11): a part that changes a setting calls it instead of assigning the shared settings container (defaultmapsettings / legendmod5), which was no edge either',
    '_lmRecLive': 'a replay flag every part reads (a life recording runs); its one writer is lmSetRecLive (core/world/ws-replay.ts, STATE-14), where the state-recLive boundaries rule keeps the writes: before, practice and ws-close wrote it too, which was no edge either',
    '_lmReplayPaused': 'a replay flag every part reads (the replay is paused); its one writer is lmSetReplayPaused (core/replay/replay-runtime.ts, STATE-14), where the state-replayPaused boundaries rule keeps the writes',
    '_lmReplayQuiet': 'a replay flag every part reads (a rebuild runs quietly); its one writer is lmSetReplayQuiet (core/replay/replay-runtime.ts, STATE-14), where the state-replayQuiet boundaries rule keeps the writes: before, Replay Studio wrote it, which was no edge either',
    'lmWinGet': 'the one dynamic page-global read (modules/utils/_namespace.ts, the first file of every module list): window[name] for a name built at run time, which was no edge either',
    'lmWinSet': 'the one dynamic page-global write (modules/utils/_namespace.ts), the pair of lmWinGet: window[name] = value, which was no edge either'
};
/* browser globals a first-party file replaces (a use is the browser API, not that file) */
const BROWSER: Record<string, string> = {
    'WebSocket': 'the browser WebSocket (standby-server.js wraps it)',
    'ga': 'the analytics command queue of the page'
};

function unitOf(file: string): string | null {
    const p = file.split('/'), stem = (s: string): string => s.replace(/\.js$/, '');
    if (p[0] !== 'LMexpress' || p.length < 2) return null;
    if (p[1] === 'engine' && p[2] === 'core') return p.length > 4 ? 'core/' + p[3] : 'core';
    if (p[1] === 'engine' && p[2]) return 'engine/' + stem(p[2]);
    if (p[1] === 'modules' && p[2]) return 'modules/' + stem(p[2]);
    return 'LMexpress/' + stem(p[1] || '');
}

/* what one file defines and uses */
function factsOf(file: string, source: string): FileFacts | null {
    const unit = unitOf(file);
    if (!unit) return null;
    const r = scan(source);
    const defs = new Set<string>();
    for (const a of windowAssignments(r)) defs.add(a.name);
    for (const d of topDeclarations(fileScopeCode(r))) defs.add(d.name);
    for (const m of r.code.matchAll(new RegExp('(?:^|[^.\\w$])(?:window\\.)?LM\\.(' + ID + ')\\s*(?:=(?![=>])|\\|\\|=|&&=|\\?\\?=)', 'g'))) defs.add('LM.' + m[1]);
    /* the namespace a file makes with LM, as loadorder reads it: var LM = Object.assign(window.LM ..., { shop: window.LM.shop || {} }) */
    for (const m of r.code.matchAll(new RegExp('\\b(?:var|let|const)\\s+LM\\s*=\\s*Object\\.assign\\([^\\n]*?\\{\\s*(' + ID + ')\\s*:', 'g'))) defs.add('LM.' + m[1]);
    const uses: Use[] = [];
    for (const m of r.code.matchAll(new RegExp('(?:^|[^.\\w$])(window\\.(' + ID + ')(?:\\.(' + ID + '))?)', 'g'))) {
        const at = (m.index ?? 0) + m[0].length - (m[1] || '').length;
        if (m[2] === 'LM' && m[3]) uses.push({ name: 'LM.' + m[3], token: 'window.LM.' + m[3], index: at });
        else uses.push({ name: m[2] || '', token: 'window.' + m[2], index: at });
    }
    for (const m of r.code.matchAll(new RegExp('(?:^|[^.\\w$])(LM\\.(' + ID + '))', 'g')))
        uses.push({ name: 'LM.' + m[2], token: m[1] || '', index: (m.index ?? 0) + m[0].length - (m[1] || '').length });
    uses.sort((p, q) => p.index - q.index);
    return { file, unit, code: r.code, defs, uses };
}

/* strongly connected groups of more than one unit, the largest first */
function sccs(g: Map<string, Set<string>>): string[][] {
    return testHelpers.sccs(g, [...g.keys()].sort()).sort((a, b) => b.length - a.length || (a[0] || '').localeCompare(b[0] || ''));
}

function build(all: readonly FileFacts[]): Graph {
    const definers = new Map<string, Set<string>>();
    for (const f of all) for (const d of f.defs) {
        let s = definers.get(d);
        if (!s) { s = new Set(); definers.set(d, s); }
        s.add(f.unit);
    }
    const edges = new Map<string, Ref[]>();
    let refs = 0;
    for (const f of all) {
        const seen = new Set<string>();
        for (const u of f.uses) {
            if (SHARED[u.name] !== undefined || BROWSER[u.name] !== undefined) continue;
            const ds = definers.get(u.name);
            if (!ds || ds.size !== 1) continue;
            const to = [...ds][0] || '';
            if (to === f.unit) continue;
            const once = lineAt(f.code, u.index) + '|' + u.name;
            if (seen.has(once)) continue;
            seen.add(once);
            const key = f.unit + ' -> ' + to;
            let list = edges.get(key);
            if (!list) { list = []; edges.set(key, list); }
            list.push({ from: f.unit, to, name: u.name, file: f.file, token: u.token, index: u.index, code: f.code });
            refs++;
        }
    }
    const g = new Map<string, Set<string>>();
    for (const list of edges.values()) {
        const r = list[0];
        if (!r) continue;
        let s = g.get(r.from);
        if (!s) { s = new Set(); g.set(r.from, s); }
        s.add(r.to);
    }
    return { units: new Set(all.map((f) => f.unit)), edges, refs, sccs: sccs(g) };
}

function compare(graph: Graph, base: Baseline): Verdict {
    const known = new Set(base.edges);
    const added = [...graph.edges.keys()].filter((e) => !known.has(e)).sort();
    const gone = base.edges.filter((e) => !graph.edges.has(e));
    const largest = graph.sccs.length ? (graph.sccs[0] || []).length : 0;
    return { added, gone, largest, sccGrew: largest > base.largestScc };
}

/* file:line of a reference: the line in the .ts source next to the .js when the same token occurs there
 * as often as in the .js (the n-th one then), else the .js line */
const tsCache = new Map<string, string | null>();
const tokenCache = new Map<string, { inJs: number[]; inTs: number[] | null }>();
const tokenRe = (token: string): RegExp => new RegExp('(?:^|[^.\\w$])' + token.replace(/[.$]/g, '\\$&') + '(?![\\w$])', 'g');
const offsets = (code: string, token: string): number[] => [...code.matchAll(tokenRe(token))].map((m) => (m.index ?? 0) + m[0].length - token.length);
function where(r: Ref): string {
    const ts = r.file.replace(/\.js$/, '.ts');
    if (!tsCache.has(ts)) {
        const p = path.join(ROOT, ts);
        tsCache.set(ts, fs.existsSync(p) ? scan(fs.readFileSync(p, 'utf8')).code : null);
    }
    const tsCode = tsCache.get(ts) || null;
    const key = r.file + '|' + r.token;
    let t = tokenCache.get(key);
    if (!t) { t = { inJs: offsets(r.code, r.token), inTs: tsCode === null ? null : offsets(tsCode, r.token) }; tokenCache.set(key, t); }
    const n = t.inJs.indexOf(r.index);
    const at = t.inTs && t.inTs.length === t.inJs.length ? t.inTs[n] : undefined;
    if (tsCode !== null && at !== undefined) return ts + ':' + lineAt(tsCode, at);
    return r.file + ':' + lineAt(r.code, r.index);
}
/* an edge with its references (one location per line and name, the first max of them) */
const describe = (e: string, list: readonly Ref[], max: number): string => {
    const shown = [...new Set(list.map((r) => where(r) + ' ' + r.name))];
    return e + ' (' + list.length + '): ' + shown.slice(0, max).join(', ') + (shown.length > max ? ', +' + (shown.length - max) + ' more' : '');
};

let fail = 0;
const check = (n: string, c: boolean, more?: string): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !more ? '' : '\n       ' + more)); if (!c) fail++; };

/* ---- the real files ---- */
const files = listJs(ROOT, 'LMexpress', SKIP);
const facts: FileFacts[] = [];
for (const f of files) {
    const x = factsOf(f, fs.readFileSync(path.join(ROOT, f), 'utf8'));
    if (x) facts.push(x);
}
const graph = build(facts);
const base: Baseline | null = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) as Baseline : null;
const verdict = compare(graph, base || { largestScc: 0, edges: [] });
const top = graph.sccs[0] || [];
const isEngine = (u: string): boolean => u.indexOf('core') === 0 || u.indexOf('engine/') === 0;
const sorted = [...graph.edges.keys()].sort();
const engineMods = sorted.filter((e) => { const r = (graph.edges.get(e) || [])[0]; return !!r && isEngine(r.from) && r.to.indexOf('modules/') === 0; });
const modsMods = sorted.filter((e) => { const r = (graph.edges.get(e) || [])[0]; return !!r && r.from.indexOf('modules/') === 0 && r.to.indexOf('modules/') === 0; });
const refCount = (list: readonly string[]): number => list.reduce((a, e) => a + (graph.edges.get(e) || []).length, 0);
const fan = (side: 'from' | 'to'): string => {
    const n = new Map<string, number>();
    for (const list of graph.edges.values()) { const r = list[0]; if (r) n.set(r[side], (n.get(r[side]) || 0) + 1); }
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([u, c]) => u + ' ' + c).join(', ');
};

console.log('call-time coupling: ' + facts.length + ' files, ' + graph.units.size + ' units; ' + graph.edges.size + ' unit edges, ' + graph.refs + ' references (' + (Date.now() - t0) + ' ms)');
console.log('largest SCC: ' + top.length + ' units' + (top.length ? ': ' + top.join(', ') : ''));
if (graph.sccs.length > 1) console.log('other SCCs: ' + graph.sccs.slice(1).map((c) => c.join(' <-> ')).join('; '));
console.log('busiest fan-out (units used): ' + fan('from') + '; fan-in (units using it): ' + fan('to'));
console.log('engine -> modules: ' + engineMods.length + ' edges, ' + refCount(engineMods) + ' references');
for (const e of engineMods) console.log('  ' + describe(e, graph.edges.get(e) || [], args.has('--list') ? Infinity : 3));
console.log('modules -> modules: ' + modsMods.length + ' edges, ' + refCount(modsMods) + ' references');
for (const e of modsMods) console.log('  ' + describe(e, graph.edges.get(e) || [], args.has('--list') ? Infinity : 3));
if (args.has('--list')) {
    console.log('all edges:');
    for (const e of sorted) if (engineMods.indexOf(e) === -1 && modsMods.indexOf(e) === -1) console.log('  ' + describe(e, graph.edges.get(e) || [], Infinity));
}

/* ---- self-test: a fake modules/a -> modules/b call among the real files fails against the baseline ---- */
{
    const ref = base || { largestScc: top.length, edges: sorted };
    const a = factsOf('LMexpress/modules/a/a.js',
        'function lmCouplingSelfTestA() {\n' +
        '    // window.lmCouplingSelfTestB() in a comment\n' +
        "    var s = 'window.lmCouplingSelfTestB()';\n" +
        "    if (typeof window.lmCouplingSelfTestB === 'function') window.lmCouplingSelfTestB(s);\n" +
        '    return window.lmCouplingSelfTestB;\n' +
        '}\nwindow.lmCouplingSelfTestA = lmCouplingSelfTestA;\n');
    const b = factsOf('LMexpress/modules/b/b.js', 'window.lmCouplingSelfTestB = function () { return window.application; };\n');
    const back = factsOf('LMexpress/modules/b/b2.js', 'window.lmCouplingSelfTestB2 = function () { window.lmCouplingSelfTestA(); };\n');
    if (!a || !b || !back) throw new Error('self-test files out of the units');
    const one = build([...facts, a, b]);
    /* the new edges beyond those of the real files (a real new edge fails below on its own) */
    const v1 = compare(one, ref), fake = v1.added.filter((e) => verdict.added.indexOf(e) === -1);
    const refs = one.edges.get('modules/a -> modules/b') || [];
    check('self-test: a fake modules/a -> modules/b call fails as a new edge (2 references on 2 lines, the comment and the string not counted, shared containers left out)',
        fake.length === 1 && fake[0] === 'modules/a -> modules/b' && refs.length === 2 && !one.edges.has('modules/b -> core/boot'),
        'new edges found: ' + (fake.join(', ') || 'none') + '; references: ' + refs.map((r) => where(r)).join(', '));
    /* the fake files alone: a call back from modules/b closes a cycle of 2 units */
    const two = build([a, b, back]);
    const both = ['modules/a -> modules/b', 'modules/b -> modules/a'];
    const v2 = compare(two, { largestScc: 0, edges: both }), v3 = compare(two, { largestScc: 2, edges: both });
    check('self-test: a fake call back from modules/b to modules/a fails on the largest SCC (2 units, baseline without a cycle) and passes with a baseline of 2',
        v2.added.length === 0 && v2.sccGrew && v2.largest === 2 && !v3.sccGrew && compare(two, { largestScc: 0, edges: [] }).added.length === 2,
        'SCCs: ' + JSON.stringify(two.sccs) + ', new edges ' + v2.added.join(', '));
}

const baseInfo = base ? base.edges.length + ' edges, largest SCC ' + base.largestScc : 'none';
if (args.has('--update')) {
    if (base && (verdict.added.length || verdict.sccGrew)) {
        console.log('FAIL --update only lowers the baseline; new edges or a larger SCC (remove them, or add an edge to ' + BASE_REL + ' by hand with the reason in the commit):\n       ' +
            verdict.added.map((e) => describe(e, graph.edges.get(e) || [], 3)).join('\n       ') + (verdict.sccGrew ? '\n       largest SCC ' + verdict.largest + ', baseline ' + base.largestScc : ''));
        process.exit(1);
    }
    if (fail) process.exit(1);
    fs.writeFileSync(BASE, JSON.stringify({
        about: 'Call-time unit edges and the size of the largest strongly connected group of units (developers/tests/coupling.js); a new edge or a larger group fails. Lower it when an edge disappears: node developers/tests/coupling.js --update (it never raises it). An edge that has to stay is added by hand, with the reason in the commit.',
        largestScc: verdict.largest,
        edges: sorted
    }, null, 1) + '\n');
    console.log('baseline written: ' + sorted.length + ' edges, largest SCC ' + verdict.largest + ' (was ' + baseInfo + ')');
    process.exit(0);
}
check('the baseline ' + BASE_REL + ' is there (create it: --update)', !!base);
check('no new call-time unit edge (' + graph.edges.size + ' now, baseline ' + baseInfo + ')', verdict.added.length === 0,
    verdict.added.map((e) => describe(e, graph.edges.get(e) || [], 3)).join('\n       ') +
    '\n       use an LMEvents event or the owner\'s LM contract instead; an edge that has to stay goes into ' + BASE_REL + ' by hand, with the reason in the commit');
check('the largest SCC did not grow (' + verdict.largest + ' units, baseline ' + (base ? base.largestScc : 'none') + ')', !verdict.sccGrew,
    'the new cycle runs through: ' + top.join(', '));
if (base && (verdict.gone.length || verdict.largest < base.largestScc))
    console.log('improvement: ' + verdict.gone.length + ' baseline edge(s) gone' + (verdict.gone.length ? ' (' + verdict.gone.slice(0, 10).join(', ') + (verdict.gone.length > 10 ? ', ...' : '') + ')' : '') +
        (verdict.largest < base.largestScc ? ', largest SCC ' + base.largestScc + ' -> ' + verdict.largest : '') + '; lower the baseline: node developers/tests/coupling.js --update');
if (fail) process.exit(1);
console.log('coupling ok');
