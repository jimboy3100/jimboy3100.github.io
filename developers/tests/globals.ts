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
 * Declarations (MI-05): every "allow" global (so every global added since the baseline) is declared
 * for the type check, naming the file that creates it:
 *   - a Window member, or a top-level declare var / let / const / function / class / namespace, in
 *     developers/types/*.d.ts whose comment names the owner file (its own comment before or after it,
 *     the nearest comment above it in its interface, or the interface's comment), e.g. app-audio.js
 *     or app-audio.ts. The owner is a file that creates the global; for a global no scanned file
 *     creates (vendor/), a file its allow reason names;
 *   - or the top-level declaration in the owner's own TypeScript source, when that source is one of
 *     the type-checked files (developers/tsconfig.check.json "files"): the declaration is the owner.
 * The baseline names are not asked for one. A self-test first proves that a candidate allow entry
 * with no declaration, or with one that does not name its owner, fails.
 * Write-only globals (DEP-D5): a name assigned on window (jsscan.js windowAssignments) in one file only,
 * whose name appears at most once in that file and nowhere else (the scanned files, play.html,
 * index.html, LMexpress/ pages and skipped files, ExampleScripts/, lib/ but lib/lm-monitor-*, extras/,
 * the .ts of developers/tests, tools and loader; comments and strings count as a use) and that is not a
 * name of fixtures/public-api.json, is classified in developers/tests/fixtures/globals-unused.json
 * ("names", or a regular expression of "groups") as "remove" or "public: <reason>". A new one fails:
 * read it somewhere, keep it local, or classify it. A self-test proves an unclassified one fails.
 * node developers/tests/globals.js [--list] [--update] [--unused]
 *   --list    every global with the files that create it
 *   --update  drop the baseline names no file creates any more (never adds one), lower the
 *             writers counts to today's (never raises them) and drop the globals-unused.json names
 *             that are no longer write-only
 *   --unused  every write-only global with where it is created and its class, then only those checks */
'use strict';
import fs = require('fs');
import path = require('path');
import jsscan = require('./lib/jsscan');
import sourceAst = require('./lib/source-ast');
import tsApi = require('typescript');

type ScanResult = ReturnType<typeof jsscan.scan>;
type TsCompiler = typeof tsApi;
/* a declaration of a global for the type check: where it is and the comments that document it */
interface GlobalDeclaration {
    where: string;
    notes: string;
}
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
/* globals-unused.json: name or name pattern -> "remove" or "public: <reason>" */
interface UnusedFixture {
    about?: string;
    groups?: Record<string, string>;
    names?: Record<string, string>;
}
interface Text {
    name: string;
    text: string;
}

const ROOT = path.join(__dirname, '..', '..');
const LIST = path.join(__dirname, 'fixtures', 'globals-allowlist.json');
const WRITERS = path.join(__dirname, 'fixtures', 'globals-writers-baseline.json');
const SKIP = /^LMexpress\/(vendor|bots\/agario-bots2|extension)\/|\.min\.js$|^LMexpress\/engine\/skinregistry\.js$/;
const TYPES = path.join(ROOT, 'developers', 'types');
const CHECK_CONFIG = path.join(ROOT, 'developers', 'tsconfig.check.json');
const UNUSED = path.join(__dirname, 'fixtures', 'globals-unused.json');
const PUBLIC_API = path.join(__dirname, 'fixtures', 'public-api.json');
const TOKEN = /[A-Za-z_$][\w$]*/g;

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
/* the text of the comments before n (from the end of the previous token's line) and, with trailing,
 * after it on its own line */
function commentsOf(ts: TsCompiler, text: string, n: tsApi.Node, trailing: boolean): string {
    const ranges = (ts.getLeadingCommentRanges(text, n.pos) || []).concat(trailing ? ts.getTrailingCommentRanges(text, n.end) || [] : []);
    return ranges.map((r) => text.slice(r.pos, r.end)).join('\n');
}
/* the globals the .d.ts files declare: name -> where and the comments that document each declaration
 * (top-level declare var / let / const / function / class / enum / namespace, also inside declare
 * global, and the members of interface Window) */
function declarations(ts: TsCompiler, files: { name: string; text: string }[]): Map<string, GlobalDeclaration[]> {
    const out = new Map<string, GlobalDeclaration[]>();
    for (const f of files) {
        const sf = ts.createSourceFile(f.name, f.text, ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
        const add = (name: string, n: tsApi.Node, notes: string): void => {
            let arr = out.get(name);
            if (!arr) { arr = []; out.set(name, arr); }
            arr.push({ where: f.name + ':' + (sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1), notes });
        };
        const visit = (statements: readonly tsApi.Statement[]): void => {
            for (const s of statements) {
                const own = commentsOf(ts, f.text, s, true);
                if (ts.isVariableStatement(s)) {
                    for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name)) add(d.name.text, d, own);
                } else if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s) || ts.isEnumDeclaration(s)) && s.name) {
                    add(s.name.text, s, own);
                } else if (ts.isModuleDeclaration(s) && ts.isIdentifier(s.name)) {
                    if (s.name.text === 'global' && s.body && ts.isModuleBlock(s.body)) visit(s.body.statements);
                    else add(s.name.text, s, own);
                } else if (ts.isInterfaceDeclaration(s) && s.name.text === 'Window') {
                    /* a member is documented by its own comments, else by the nearest comment above it
                     * in the interface (a group's heading), and by the interface's comment */
                    let heading = '';
                    for (const m of s.members) {
                        const lead = commentsOf(ts, f.text, m, false);
                        if (lead) heading = lead;
                        const name = m.name && (ts.isIdentifier(m.name) || ts.isStringLiteral(m.name)) ? m.name.text : null;
                        if (name !== null) add(name, m, [own, heading, commentsOf(ts, f.text, m, true)].join('\n'));
                    }
                }
            }
        };
        visit(sf.statements);
    }
    return out;
}
/* the .d.ts files of developers/types */
function typeFiles(): { name: string; text: string }[] {
    return fs.readdirSync(TYPES).filter((f) => f.endsWith('.d.ts')).sort()
        .map((f) => ({ name: 'developers/types/' + f, text: fs.readFileSync(path.join(TYPES, f), 'utf8') }));
}
/* the names declared at the top level of a type-checked TypeScript source (repository path ->
 * names; null: not type-checked) */
function checkedTopLevel(ts: TsCompiler): (rel: string) => Set<string> | null {
    const cfg: unknown = JSON.parse(fs.readFileSync(CHECK_CONFIG, 'utf8'));
    const files = cfg && typeof cfg === 'object' && 'files' in cfg && Array.isArray(cfg.files) ? cfg.files.filter((f): f is string => typeof f === 'string') : [];
    const checked = new Set(files.map((f) => path.relative(ROOT, path.join(path.dirname(CHECK_CONFIG), f)).replace(/\\/g, '/')));
    const cache = new Map<string, Set<string>>();
    return (rel: string): Set<string> | null => {
        if (!checked.has(rel)) return null;
        let names = cache.get(rel);
        if (!names) {
            names = new Set<string>();
            const sf = ts.createSourceFile(rel, fs.readFileSync(path.join(ROOT, rel), 'utf8'), ts.ScriptTarget.Latest, false, ts.ScriptKind.TS);
            for (const s of sf.statements) {
                if (ts.isVariableStatement(s)) { for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name)) names.add(d.name.text); }
                else if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && s.name) names.add(s.name.text);
            }
            cache.set(rel, names);
        }
        return names;
    };
}
/* the allowed globals not declared with their owner named: one line each. creators: name -> the
 * 'file:line' that create it (collect); reason: the allow reason, whose file names stand for the owner
 * of a global no scanned file creates; topLevel: checkedTopLevel */
function undeclared(allow: Record<string, string>, creators: Map<string, string[]>, decl: Map<string, GlobalDeclaration[]>,
    topLevel: (rel: string) => Set<string> | null): string[] {
    const out: string[] = [];
    for (const name of Object.keys(allow).sort()) {
        const files = [...new Set((creators.get(name) || []).map((w) => w.replace(/:\d+$/, '')))];
        if (files.some((f) => { const top = topLevel(f.replace(/\.js$/, '.ts')); return !!top && top.has(name); })) continue;
        const owners = files.length ? files.map((f) => path.basename(f)) : String(allow[name]).match(/[\w.-]+\.(?:js|ts)\b/g) || [];
        const stems = [...new Set(owners.map((f) => f.replace(/\.(?:js|ts)$/, '')))];
        const names = (notes: string): boolean => stems.some((s) =>
            new RegExp('(?:^|[^\\w.-])' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\.(?:js|ts)\\b').test(notes));
        const found = decl.get(name) || [];
        if (found.some((d) => names(d.notes))) continue;
        const owner = stems.length ? stems.map((s) => s + '.js').join(' / ') : 'its owner file';
        out.push(name + ' (' + (files.length ? 'created by ' + files.slice(0, 3).join(', ') : 'created by no scanned file') + '): ' +
            (found.length ? 'declared at ' + found.map((d) => d.where).join(', ') + ' without a comment naming ' + owner
                : 'no Window member or declare in developers/types, naming ' + owner));
    }
    return out;
}
/* the declaration check fails a candidate allow entry that has no declaration or one that does not
 * name its owner, and passes it once its declaration names the owner (self-test: [label, ok][]) */
function declarationSelfTest(ts: TsCompiler): [string, boolean][] {
    const name = '_lmGlobalsCandidate', allow = { [name]: 'candidate.js: a candidate allow entry of the self-test' };
    const creators = new Map([[name, ['LMexpress/modules/candidate.js:1']]]);
    const none = (): null => null;
    const run = (text: string | null): string[] =>
        undeclared(allow, creators, declarations(ts, text === null ? [] : [{ name: 'candidate.d.ts', text }]), none);
    return [
        ['no declaration fails', run(null).length === 1],
        ['a declaration naming another file fails', run('interface Window {\n    /* modules/other.js */\n    ' + name + '?: number;\n}\n').length === 1],
        ['a declaration naming candidate.js passes', run('interface Window {\n    ' + name + '?: number; /* modules/candidate.js */\n}\n').length === 0],
        ['a declare naming candidate.js passes', run('/* candidate.js: the candidate */\ndeclare var ' + name + ': number;\n').length === 0]
    ];
}
/* the texts read for uses of a write-only candidate but not scanned for globals (never monitor/ or
 * lib/lm-monitor-*, vendor/, node_modules/ or the test fixtures) */
function corpusTexts(): Text[] {
    const out: Text[] = [], TEXT = /\.(?:[cm]?js|c?ts|html?|json|md)$/, TS = /\.c?ts$/;
    const SKIP_DIR = /(?:^|\/)(?:node_modules|vendor)$|^lib\/lm-monitor-|^developers\/tests\/fixtures$/;
    const read = (rel: string): void => { out.push({ name: rel, text: fs.readFileSync(path.join(ROOT, rel), 'utf8') }); };
    const walk = (dir: string, take: (rel: string) => boolean): void => {
        if (!fs.existsSync(path.join(ROOT, dir))) return;
        for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
            const rel = dir + '/' + e.name;
            if (e.isDirectory()) { if (!SKIP_DIR.test(rel)) walk(rel, take); }
            else if (take(rel) && !SKIP_DIR.test(rel)) read(rel);
        }
    };
    for (const f of ['play.html', 'index.html']) if (fs.existsSync(path.join(ROOT, f))) read(f);
    walk('LMexpress', (rel) => /\.html?$/.test(rel) || (rel.endsWith('.js') && SKIP.test(rel)));
    for (const d of ['ExampleScripts', 'lib', 'extras']) walk(d, (rel) => TEXT.test(rel));
    for (const d of ['developers/tests', 'developers/tools', 'developers/loader']) walk(d, (rel) => TS.test(rel));
    return out;
}
/* the write-only globals: name -> 'file:line'. A name assigned on window (not a top-level declaration)
 * in one file only, not in known (the public API), whose name appears at most once in that file and
 * nowhere else in the scanned files and the extra texts (one token pass, comments and strings included) */
function writeOnly(found: Map<string, string[]>, scans: Map<string, ScanResult>, extra: Text[], known: Set<string>): Map<string, string> {
    const definer = new Map<string, string>(), site = new Map<string, string>();
    for (const [rel, r] of scans) for (const a of jsscan.windowAssignments(r)) {
        if (known.has(a.name) || site.has(a.name)) continue;
        const files = new Set((found.get(a.name) || []).map((w) => w.replace(/:\d+$/, '')));
        if (files.size === 1 && files.has(rel)) { definer.set(a.name, rel); site.set(a.name, rel + ':' + jsscan.lineAt(r.src, a.index)); }
    }
    const inside = new Map<string, number>(), outside = new Map<string, number>();
    const count = (file: string, text: string): void => {
        for (const m of text.matchAll(TOKEN)) {
            const d = definer.get(m[0]);
            if (d === undefined) continue;
            const into = d === file ? inside : outside;
            into.set(m[0], (into.get(m[0]) || 0) + 1);
        }
    };
    for (const [rel, r] of scans) count(rel, r.src);
    for (const t of extra) count(t.name, t.text);
    const out = new Map<string, string>();
    for (const name of [...site.keys()].sort()) if (!outside.get(name) && (inside.get(name) || 0) <= 1) out.set(name, site.get(name) || '');
    return out;
}
/* the class of a write-only global in globals-unused.json (its "names" entry, else the first matching
 * "groups" pattern), undefined when none */
function unusedClass(name: string, fx: UnusedFixture): string | undefined {
    if (fx.names && Object.prototype.hasOwnProperty.call(fx.names, name)) return fx.names[name];
    for (const [re, cls] of Object.entries(fx.groups || {})) if (new RegExp(re).test(name)) return cls;
    return undefined;
}
/* the write-only globals without a class: one line each */
function unclassified(report: Map<string, string>, fx: UnusedFixture): string[] {
    return [...report].filter(([n]) => unusedClass(n, fx) === undefined).map(([n, w]) => n + '  (' + w + ')');
}
/* the globals-unused.json entries whose value is not "remove" or "public: <reason of 8+ characters>" */
function badClasses(fx: UnusedFixture): string[] {
    const ok = (v: unknown): boolean => v === 'remove' || (typeof v === 'string' && /^public: /.test(v) && v.slice(8).trim().length >= 8);
    return Object.entries(fx.names || {}).concat(Object.entries(fx.groups || {})).filter(([, v]) => !ok(v)).map(([k, v]) => k + ': ' + JSON.stringify(v));
}
/* the write-only check reports a global only its own file names once, fails it without an entry and
 * passes it with one (self-test: [label, ok][]) */
function writeOnlySelfTest(): [string, boolean][] {
    const rel = 'LMexpress/modules/candidate.js', name = '_lmProbeWriteOnly', read = '_lmProbeRead';
    const r = jsscan.scan('window.' + name + ' = 1;\nwindow.' + read + ' = 2;\n');
    const found = new Map([[name, [rel + ':1']], [read, [rel + ':2']]]);
    const report = writeOnly(found, new Map([[rel, r]]), [{ name: 'other.js', text: 'console.log(window.' + read + ');' }], new Set());
    return [
        ['a global no other file reads is reported', report.has(name)],
        ['a global another file reads is not', !report.has(read)],
        ['a write-only global without an entry fails', unclassified(report, {}).length === 1],
        ['a write-only global with a public entry passes', unclassified(report, { names: { [name]: 'public: read by the self-test' } }).length === 0],
        ['an entry without a reason is invalid', badClasses({ names: { [name]: 'public:' } }).length === 1]
    ];
}
/* the write-only globals of today, with the public API names left out */
function writeOnlyNow(found: Map<string, string[]>, scans: Map<string, ScanResult>): Map<string, string> {
    const pub: unknown = JSON.parse(fs.readFileSync(PUBLIC_API, 'utf8')), known = new Set<string>();
    if (pub && typeof pub === 'object') {
        if ('public' in pub && pub.public && typeof pub.public === 'object') for (const k of Object.keys(pub.public)) known.add(k);
        if ('testHooks' in pub && Array.isArray(pub.testHooks)) for (const k of pub.testHooks) if (typeof k === 'string') known.add(k);
    }
    return writeOnly(found, scans, corpusTexts(), known);
}
/* globals-unused.json (an empty one when the file is missing) */
function readUnused(): UnusedFixture {
    const raw: unknown = fs.existsSync(UNUSED) ? JSON.parse(fs.readFileSync(UNUSED, 'utf8')) : {}, fx: UnusedFixture = {};
    const strings = (v: unknown): Record<string, string> => {
        const out: Record<string, string> = {};
        if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) out[k] = typeof x === 'string' ? x : JSON.stringify(x);
        return out;
    };
    if (raw && typeof raw === 'object') {
        if ('about' in raw && typeof raw.about === 'string') fx.about = raw.about;
        fx.groups = strings('groups' in raw ? raw.groups : null);
        fx.names = strings('names' in raw ? raw.names : null);
    }
    return fx;
}
/* the write-only checks (default run and --unused); check: the caller's check */
function writeOnlyChecks(check: (n: string, c: boolean, more?: string) => void, report: Map<string, string>, fx: UnusedFixture): void {
    const failed = writeOnlySelfTest().filter((t) => !t[1]).map((t) => t[0]);
    check('self-test: a write-only global without a globals-unused.json entry fails', failed.length === 0, failed.join(', '));
    const missing = unclassified(report, fx);
    check('every write-only global is classified (' + missing.length + ' missing)', missing.length === 0, missing.join('\n       ') +
        '\n       Read it somewhere, keep it local, or add it to "names" in developers/tests/fixtures/globals-unused.json' +
        '\n       as "name": "public: <reason>" (who reads it from outside) or "remove".');
    const bad = badClasses(fx);
    check('every globals-unused entry has a valid class (remove or public: <reason>)', bad.length === 0, bad.join('\n       '));
    const stale = Object.keys(fx.names || {}).filter((n) => !report.has(n));
    if (stale.length) console.log('improvement: ' + stale.length + ' globals-unused.json name(s) no longer write-only (' + stale.slice(0, 8).join(', ') + (stale.length > 8 ? ', ...' : '') + '); drop them: node developers/tests/globals.js --update');
    const idle = Object.keys(fx.groups || {}).filter((g) => ![...report.keys()].some((n) => new RegExp(g).test(n)));
    if (idle.length) console.log('improvement: globals-unused.json group(s) matching no write-only global: ' + idle.join(', '));
}
const api = { collect, multiWriters, writerFiles, declarations, undeclared };
Object.assign(module.exports, api);

if (require.main === module) {
    const args = new Set(process.argv.slice(2));
    const t0 = Date.now();
    const { found, files, scans } = collect();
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
    const report = writeOnlyNow(found, scans);
    const fx = readUnused();
    if (args.has('--update')) {
        const stale = Object.keys(fx.names || {}).filter((n) => !report.has(n));
        if (stale.length && fx.names) {
            for (const n of stale) delete fx.names[n];
            fs.writeFileSync(UNUSED, JSON.stringify(fx, null, 1) + '\n');
            console.log('globals-unused.json: dropped ' + stale.length + ' name(s) no longer write-only');
        }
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
    if (args.has('--unused')) {
        for (const [n, w] of report) console.log(n + '  ' + w + '  ' + (unusedClass(n, fx) ?? 'UNCLASSIFIED'));
        console.log(report.size + ' write-only global(s)');
        writeOnlyChecks(check, report, fx);
        process.exit(fail ? 1 : 0);
    }
    console.log('scanned ' + files.length + ' files: ' + names.length + ' globals (baseline ' + base.size + ', allowed ' + Object.keys(allow).length + ') in ' + (Date.now() - t0) + ' ms');
    check('no new global (' + fresh.length + ')', fresh.length === 0, fresh.map((n) => n + '  (' + (found.get(n) || []).slice(0, 3).join(', ') + ')').join('\n       ') +
        '\n       Keep it local: inside the file\'s function, or as a member of the object that owns it (LM, application, drawRender,' +
        '\n       Settings...). If it really must be global (read by userscripts, plugins, another file before the owner exists,' +
        '\n       tests), add it to "allow" in developers/tests/fixtures/globals-allowlist.json as "name": "reason".');
    check('every allowed global has a reason', noReason.length === 0, noReason.join(', '));
    const ts = sourceAst.loadCompiler();
    const selfTest = declarationSelfTest(ts).filter((t) => !t[1]).map((t) => t[0]);
    check('self-test: a candidate allow entry without a declaration naming its owner fails', selfTest.length === 0, selfTest.join(', '));
    const missing = undeclared(allow, found, declarations(ts, typeFiles()), checkedTopLevel(ts));
    check('every allowed global is declared (' + missing.length + ' missing)', missing.length === 0, missing.join('\n       ') +
        '\n       Declare it for the type check with a comment naming the file that creates it: a Window member or a declare' +
        '\n       in the developers/types/*.d.ts of its domain (runtime-globals.d.ts when none fits), e.g.' +
        '\n         lmFoo?: (x: number) => void; /* modules/foo.js */' +
        '\n       or, in a type-checked TypeScript source, as a top-level declaration of the file that creates it.');
    check('globals created in more than one file: ' + writers.length + ' (baseline ' + wbase.count + ', may only go down)', writers.length <= wbase.count,
        'Take the shared object from its owner (var LM = window.legendmod) instead of re-creating it (window.X = window.X || {}).' +
        '\n       Most files: ' + writers.slice(0, 8).map((w) => w[0] + ' ' + w[1].length).join(', '));
    check('files that create a global another file creates too: ' + wfiles + ' (baseline ' + wbase.files + ', may only go down)', wfiles <= wbase.files,
        'Take the shared object from its owner (var LM = window.legendmod) instead of re-creating it (window.X = window.X || {}).' +
        '\n       Most files: ' + writers.slice(0, 8).map((w) => w[0] + ' ' + w[1].length).join(', '));
    writeOnlyChecks(check, report, fx);
    if (writers.length < wbase.count) console.log('improvement: ' + (wbase.count - writers.length) + ' fewer global(s) with several writers; lower the baseline: node developers/tests/globals.js --update');
    if (wfiles < wbase.files) console.log('improvement: ' + (wbase.files - wfiles) + ' fewer file(s) re-create a shared global; lower the baseline: node developers/tests/globals.js --update');
    const unused = Object.keys(allow).filter((n) => !found.has(n));
    if (unused.length) console.log('allowed but not created yet (fine while another branch adds them): ' + unused.join(', '));
    if (gone.length) console.log('improvement: ' + gone.length + ' baseline global(s) are gone (' + gone.slice(0, 8).join(', ') + (gone.length > 8 ? ', ...' : '') + '); lower the baseline: node developers/tests/globals.js --update');
    if (fail) process.exit(1);
    console.log('globals ok');
}
export = api;
