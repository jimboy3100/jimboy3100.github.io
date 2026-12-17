#!/usr/bin/env node
/* The core bundle of play.html (#233 first load): the engine core modules of LMexpress/engine/ogario.v4.ts
 * (the lm-core-modules list, in its order) joined into a few files under LMexpress/engine/bundle/ with their
 * comments and blanks removed (terser, pinned in developers/package.json: no compression, no renaming, so
 * every statement and name stays as written), each with a source map to the individual files.
 * The individual files stay where they are and keep their comments: they are public URLs, the userscript and
 * extension, older pages and ogario.v4.js (its dynamic core batch) load them, and the fallback of play.html
 * (LMexpress/modules/boot/inline/core-bundle-fallback.ts) writes them when no bundle file ran. The region also
 * preloads the modules LMexpress.js adds (LMexpress/LMexpress.ts MODULES), so they download with the engine.
 *
 *   node developers/tools/build-core-bundle.js           write the bundle files and play.html's lm-core-bundle region
 *   node developers/tools/build-core-bundle.js --check   exit 1 when one of them is stale
 *   node developers/tools/build-core-bundle.js --check --all  independently rebuild all bundles (no cache)
 *   node developers/tools/build-core-bundle.js --plan    print the files and why each one ends where it does
 *
 * Several classic scripts are not one script: in one file every top-level function, var, let, const and class
 * of every module exists from its start (hoisting), while with separate tags a later module's names do not
 * exist yet when an earlier module runs. A file therefore ends before a module whose top-level name an earlier
 * module of the same file mentions in any way (a function, let, const or class name: any identifier, property
 * name or string; a var: a string, or a name read inside a try block, which is where a missing global differs
 * from an undefined one). Such a module starts the next file, so no module sees a name of a later one earlier
 * than with separate tags. A module that reads document.currentScript (feature-loaders.js: its own URL) stays
 * a separate tag after the bundle (only the last modules can); a module with a top-level "use strict" directive is refused (its strictness
 * would change in a joined file). The cuts are recomputed on every build, so a new reference can only add one.
 * Not changed by the joining: the order, the global object and its names after the load, the files' own scopes.
 * Changed: the microtasks a module queues at load time run after its bundle file rather than before the next
 * module, and an error stack names the bundle file (the source map leads to the module). */
'use strict';
import fs = require('fs');
import path = require('path');
import crypto = require('crypto');
import tsApi = require('typescript');

type TsCompiler = typeof tsApi;
interface BuildTsLoader { loadCompiler(): TsCompiler; }
/* the part of terser's API this tool uses (its own declarations are not part of the checked project) */
interface TerserOut { code?: string; map?: string | object; }
interface TerserApi { minify_sync(files: Record<string, string>, options: Record<string, unknown>): TerserOut; }

const ROOT = path.resolve(__dirname, '..', '..');
const ENGINE = 'LMexpress/engine/ogario.v4.ts';
const LMX = 'LMexpress/LMexpress.ts';
const CORE = 'LMexpress/engine/core/';
const OUT_DIR = 'LMexpress/engine/bundle/';
const PAGE = 'play.html';
const START = '<!-- lm-core-bundle:start -->';
const END = '<!-- lm-core-bundle:end -->';
const GEN = 'developers/tools/build-core-bundle.js';

interface CoreModule { flag: string; path: string; }
interface Part { kind: 'bundle' | 'single'; modules: CoreModule[]; reason: string; }

/* the [flag, path] rows of ogario.v4.ts's lm-core-modules region, in their order */
function coreModules(read: (rel: string) => string): CoreModule[] {
    const text = read(ENGINE);
    const region = /\/\* lm-core-modules:begin \*\/([\s\S]*?)\/\* lm-core-modules:end \*\//.exec(text);
    if (!region) throw new Error(ENGINE + ': no lm-core-modules region');
    const rows = [...(region[1] || '').matchAll(/\['(_lmCore_[a-z0-9_]+)', '([a-z0-9_-]+\/[a-z0-9_-]+\.js)'\]/g)].map(m => ({ flag: m[1] || '', path: m[2] || '' }));
    if (!rows.length) throw new Error(ENGINE + ': no lm-core-modules rows');
    return rows;
}

interface Facts { declared: Map<string, string>; any: Set<string>; strings: Set<string>; tryBare: Set<string>; strict: boolean; currentScript: boolean; }
function facts(ts: TsCompiler, rel: string, text: string): Facts {
    const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS) as tsApi.SourceFile & { parseDiagnostics?: tsApi.DiagnosticWithLocation[] };
    if (sf.parseDiagnostics && sf.parseDiagnostics.length) throw new Error(rel + ': parse failure');
    const declared = new Map<string, string>();
    for (const st of sf.statements) {
        if (ts.isFunctionDeclaration(st) && st.name) declared.set(st.name.text, 'function');
        else if (ts.isClassDeclaration(st) && st.name) declared.set(st.name.text, 'class');
        else if (ts.isVariableStatement(st)) {
            const f = st.declarationList.flags, kind = f & ts.NodeFlags.Let ? 'let' : f & ts.NodeFlags.Const ? 'const' : 'var';
            const names = (n: tsApi.BindingName): void => {
                if (ts.isIdentifier(n)) declared.set(n.text, kind);
                else n.elements.forEach(e => { if (!ts.isOmittedExpression(e)) names(e.name); });
            };
            st.declarationList.declarations.forEach(d => names(d.name));
        }
    }
    const any = new Set<string>(), strings = new Set<string>(), tryBare = new Set<string>();
    const walk = (n: tsApi.Node, inTry: boolean): void => {
        if (ts.isIdentifier(n)) { any.add(n.text); if (inTry) tryBare.add(n.text); }
        else if (ts.isStringLiteralLike(n)) { any.add(n.text); strings.add(n.text); }
        if (ts.isTryStatement(n)) {
            walk(n.tryBlock, true);
            if (n.catchClause) walk(n.catchClause, inTry);
            if (n.finallyBlock) walk(n.finallyBlock, inTry);
            return;
        }
        n.forEachChild(c => walk(c, inTry));
    };
    walk(sf, false);
    const first = sf.statements[0];
    const strict = !!first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === 'use strict';
    return { declared, any, strings, tryBare, strict, currentScript: /\bcurrentScript\b/.test(text) };
}

/* the bundle files and separate tags, in the order of the modules */
function plan(ts: TsCompiler, read: (rel: string) => string): Part[] {
    const mods = coreModules(read);
    const info = mods.map(m => facts(ts, CORE + m.path, read(CORE + m.path)));
    info.forEach((f, i) => { if (f.strict) throw new Error(CORE + mods[i]!.path + ': a top-level "use strict" directive cannot be bundled'); });
    const parts: Part[] = [];
    let run: number[] = [];
    const flush = (): void => {
        if (!run.length) return;
        /* each later name an earlier module of the run mentions needs a cut after that module and at or before the declaring one */
        const need: Array<[number, number, string]> = [];
        for (let jj = 0; jj < run.length; jj++) {
            const j = run[jj]!;
            for (const [name, kind] of info[j]!.declared) {
                for (let ii = jj - 1; ii >= 0; ii--) {
                    const r = info[run[ii]!]!;
                    const hit = kind === 'var' ? (r.strings.has(name) || r.tryBare.has(name)) : r.any.has(name);
                    if (hit) { need.push([ii, jj, kind + ' ' + name + ' (' + mods[run[ii]!]!.path + ')']); break; }
                }
            }
        }
        need.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
        const cuts = new Map<number, string>();
        let last = -1;
        for (const [lo, hi, why] of need) {
            if (last > lo && last <= hi) continue;
            cuts.set(hi, why);
            last = hi;
        }
        let start = 0, reason = 'start';
        for (let k = 1; k <= run.length; k++) {
            if (k === run.length || cuts.has(k)) {
                parts.push({ kind: 'bundle', modules: run.slice(start, k).map(i => mods[i]!), reason });
                start = k;
                reason = cuts.get(k) || '';
            }
        }
        run = [];
    };
    info.forEach((f, i) => {
        if (f.currentScript) { flush(); parts.push({ kind: 'single', modules: [mods[i]!], reason: 'reads document.currentScript' }); }
        else run.push(i);
    });
    flush();
    return parts;
}

/* the program without its formatting: node kinds, names, operators and literal values (parentheses and the
 * spelling of a literal or a property key, an empty statement in a statement list, { a } for { a: a } and x => e for\n * x => { return e; } are formatting); equal for a module list and its bundle file when
 * terser changed nothing but comments, blanks, quotes and parentheses */
function astSignature(ts: TsCompiler, text: string, name: string): string[] {
    const sf = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS) as tsApi.SourceFile & { parseDiagnostics?: tsApi.DiagnosticWithLocation[] };
    if (sf.parseDiagnostics && sf.parseDiagnostics.length) throw new Error(name + ': parse failure');
    const out: string[] = [];
    const key = (n: tsApi.Node): string | null => {
        if (ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) return n.text;
        if (ts.isNumericLiteral(n)) return String(Number(n.text));
        return null;
    };
    const walk = (n: tsApi.Node): void => {
        if (ts.isParenthesizedExpression(n)) { walk(n.expression); return; }
        /* { a } is { a: a } (an object literal and a destructuring pattern) */
        if (ts.isShorthandPropertyAssignment(n) && !n.objectAssignmentInitializer) {
            out.push(String(ts.SyntaxKind.PropertyAssignment), '(', 'K' + JSON.stringify(n.name.text));
            walk(n.name);
            out.push(')');
            return;
        }
        const bindKey = ts.isBindingElement(n) && ts.isObjectBindingPattern(n.parent) ? (n.propertyName ? key(n.propertyName) : ts.isIdentifier(n.name) ? n.name.text : null) : null;
        if (ts.isBindingElement(n) && bindKey !== null) {
            out.push(String(n.kind), '(', 'K' + JSON.stringify(bindKey));
            if (n.dotDotDotToken) out.push('...');
            walk(n.name);
            if (n.initializer) walk(n.initializer);
            out.push(')');
            return;
        }
        out.push(String(n.kind));
        if (ts.isIdentifier(n) || ts.isPrivateIdentifier(n)) out.push(n.text);
        else if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) out.push(JSON.stringify(n.text));
        else if (ts.isNumericLiteral(n)) out.push(String(Number(n.text)));
        else if (ts.isBigIntLiteral(n) || ts.isRegularExpressionLiteral(n)) out.push(n.text);
        else if (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) out.push('op' + n.operator);
        else if (ts.isVariableDeclarationList(n)) out.push('f' + (n.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const)));
        const named = (ts.isPropertyAssignment(n) || ts.isMethodDeclaration(n) || ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n) ||
            ts.isPropertyDeclaration(n) || ts.isEnumMember(n)) ? n.name : null;
        out.push('(');
        const list = ts.isBlock(n) || ts.isCaseClause(n) || ts.isDefaultClause(n);
        /* x => { return e; } is x => e */
        const arrowBody = ts.isArrowFunction(n) && ts.isBlock(n.body) && n.body.statements.length === 1 && ts.isReturnStatement(n.body.statements[0]!) && n.body.statements[0].expression ? n.body.statements[0].expression : null;
        const body = ts.isIfStatement(n) || ts.isIterationStatement(n, false) || ts.isLabeledStatement(n);
        n.forEachChild(c => {
            /* an empty statement in a statement list does nothing */
            if (list && ts.isEmptyStatement(c)) return;
            /* the body of an if, else, loop or label: { s } is s (not a declaration, whose scope the braces end) */
            if (body && ts.isBlock(c) && c.statements.length === 1) {
                const s = c.statements[0]!;
                if (!ts.isFunctionDeclaration(s) && !ts.isClassDeclaration(s) && !(ts.isVariableStatement(s) && (s.declarationList.flags & (ts.NodeFlags.Let | ts.NodeFlags.Const)))) { walk(s); return; }
            }
            if (arrowBody && ts.isArrowFunction(n) && c === n.body) { walk(arrowBody); return; }
            const k = c === named ? key(c) : null;
            if (k !== null) out.push('K' + JSON.stringify(k)); else walk(c);
        });
        out.push(')');
    };
    /* per top-level statement (an empty statement between modules is formatting too) */
    return sf.statements.filter(s => !ts.isEmptyStatement(s)).map(s => { out.length = 0; walk(s); return out.join(' '); });
}
function loadTerser(): TerserApi {
    try { return require('terser') as TerserApi; }
    catch (e) { throw new Error('terser is missing: cd developers && npm ci (the version is pinned in developers/package.json)'); }
}

/* Cache only the verified pre-revision bundle bytes. Each slot is bounded to
 * one entry; inputs include the actual source bytes, ordered module names,
 * emitted preamble, toolchain and generator. Missing or corrupt entries are
 * simply rebuilt. A full compare bypasses this cache. */
interface BundleCacheEntry { key: string; code: string; map: string; digest: string }
interface BundleCache { key: string; directory: string; hits: number; misses: number }
const hashText = (text: string | Buffer): string => crypto.createHash('sha256').update(text).digest('hex');
function bundleCache(ts: TsCompiler): BundleCache {
    const tool = require('terser/package.json') as { version: string };
    return {
        key: hashText(JSON.stringify([ts.version, tool.version, process.version,
            hashText(fs.readFileSync(__filename)), hashText(fs.readFileSync(path.join(ROOT, 'developers/package-lock.json')))])),
        directory: path.join(ROOT, 'developers/.cache/core-bundles'),
        hits: 0, misses: 0
    };
}
function readCachedPart(cache: BundleCache | undefined, name: string, key: string): BundleCacheEntry | null {
    if (!cache) return null;
    try {
        const entry = JSON.parse(fs.readFileSync(path.join(cache.directory, name + '.json'), 'utf8')) as Partial<BundleCacheEntry>;
        if (entry.key === key && typeof entry.code === 'string' && typeof entry.map === 'string' &&
            entry.digest === hashText(JSON.stringify([key, entry.code, entry.map]))) {
            cache.hits++;
            return entry as BundleCacheEntry;
        }
    } catch (_) { /* cache miss */ }
    cache.misses++;
    return null;
}
function writeCachedPart(cache: BundleCache | undefined, name: string, key: string, code: string, map: string): void {
    if (!cache) return;
    const dest = path.join(cache.directory, name + '.json'), tmp = dest + '.' + process.pid + '.tmp';
    try {
        fs.mkdirSync(cache.directory, { recursive: true });
        fs.writeFileSync(tmp, JSON.stringify({ key, code, map, digest: hashText(JSON.stringify([key, code, map])) }));
        fs.renameSync(tmp, dest);
    } catch (_) { try { fs.unlinkSync(tmp); } catch (__) { /* no cache written */ } }
}

/* the files of the bundle (path relative to the root -> text) and the region of play.html */
function render(read: (rel: string) => string, cache?: BundleCache): { files: Map<string, string>; region: string; parts: Part[] } {
    const ts = (require('./build-typescript.js') as BuildTsLoader).loadCompiler();
    const terser = loadTerser();
    const parts = plan(ts, read);
    const page = read(PAGE);
    /* the release of the page (no ?v= on any URL): history-badges.ts compares it with window.OgVer to reload a saved older page */
    const relMatch = /window\.OgVer\s*=\s*(\d+(?:\.\d+)?)\s*;/.exec(read(CORE + 'stats/history-badges.ts'));
    if (!relMatch) throw new Error(CORE + 'stats/history-badges.ts: no window.OgVer literal');
    const release = relMatch[1]!;
    const files = new Map<string, string>();
    const stamp = '0'.repeat(64);
    const lines: string[] = [
        START,
        '    <!-- the engine core modules (LMexpress/engine/ogario.v4.ts lm-core-modules) as a few files without comments, written by',
        '         ' + GEN + ' (never by hand). data-lm-core names the modules of each file; data-optional: when no file ran,',
        '         the fallback below writes the modules\' own tags; a module that did not run fails the boot in feature-loaders.js as before -->'
    ];
    let n = 0;
    for (const part of parts) {
        if (part.kind === 'single') {
            /* a separate module keeps its own tag after the region and the fallback (feature-loaders.js checks every flag) */
            if (parts.slice(parts.indexOf(part)).some(p => p.kind === 'bundle'))
                throw new Error(CORE + part.modules[0]!.path + ' reads document.currentScript and is not the last core module: it cannot stay a separate tag between bundle files');
            if (!new RegExp('<script src="https://www\\.legendmod\\.ml/' + (CORE + part.modules[0]!.path).replace(/[.]/g, '\\.') + '"').test(page.slice(page.indexOf(END))))
                throw new Error(PAGE + ': the tag of ' + CORE + part.modules[0]!.path + ' must follow the lm-core-bundle region');
            continue;
        }
        n++;
        const name = 'core-' + String(n).padStart(2, '0') + '.js';
        /* the file's first statement: it ran (core-bundle-fallback.ts writes the modules' tags only for files that never started) */
        const started = 'window._lmCoreBundleRan = window._lmCoreBundleRan || {}; window._lmCoreBundleRan[' + JSON.stringify(name) + '] = true;' +
            ' window._lmDiagBundleRevision = window._lmDiagBundleRevision || {}; window._lmDiagBundleRevision[' + JSON.stringify(name) + '] = ' + JSON.stringify(stamp) + ';';
        const input: Record<string, string> = {};
        for (const m of part.modules) input['../core/' + m.path] = read(CORE + m.path).replace(/\r\n/g, '\n');
        const key = hashText(JSON.stringify([cache?.key, name, started, part.modules, input]));
        const cached = readCachedPart(cache, name, key);
        if (cached) {
            files.set(OUT_DIR + name, cached.code);
            files.set(OUT_DIR + name + '.map', cached.map);
        } else {
            const out = terser.minify_sync(input, {
                compress: false, mangle: false, module: false, ecma: 2020,
                format: { comments: false, preamble: '// GENERATED by ' + GEN + ' from ' + part.modules.length + ' modules of ' + CORE + ' (' + part.modules[0]!.path + ' .. ' + part.modules[part.modules.length - 1]!.path + '); edit their .ts sources\n' + started, max_line_len: 1000 },
                sourceMap: { url: name + '.map', includeSources: false }
            });
            if (typeof out.code !== 'string' || !out.map) throw new Error(name + ': terser gave no output');
            /* the bundle file is the modules' program, only without their formatting (an error here: do not ship it) */
            const want = astSignature(ts, started, name + ' (start)').concat(part.modules.flatMap(m => astSignature(ts, input['../core/' + m.path] || '', CORE + m.path))), got = astSignature(ts, out.code, name);
            if (got.length !== want.length || got.some((s, i) => s !== want[i]))
                throw new Error(name + ': the bundle file is not the same program as its modules');
            const code = out.code + '\n';
            const map = typeof out.map === 'string' ? JSON.parse(out.map) as Record<string, unknown> : out.map as Record<string, unknown>;
            map['file'] = name;
            const mapText = JSON.stringify(map) + '\n';
            writeCachedPart(cache, name, key, code, mapText);
            files.set(OUT_DIR + name, code);
            files.set(OUT_DIR + name + '.map', mapText);
        }
        lines.push('    <script src="https://www.legendmod.ml/' + OUT_DIR + name + '" charset="utf-8" data-optional data-lm-core="' +
            part.modules.map(m => m.flag + ':' + m.path).join(' ') + '" data-lm-release="' + release + '"></script>');
    }
    /* A version number can be reused by an intervening master build. Stamp
     * the actual generated core JS/maps and the TS map registry instead.
     * Replacing the fixed-width placeholder preserves every mapped offset. */
    const tsMaps = read('knowledge/ts-source-maps.json').replace(/\r\n/g, '\n');
    const digest = crypto.createHash('sha256');
    digest.update(JSON.stringify([release, tsMaps]));
    for (const [file, text] of files) digest.update(JSON.stringify([file, text]));
    const revision = digest.digest('hex');
    const bundles: string[] = [];
    for (const [file, text] of files) {
        if (!file.endsWith('.js')) continue;
        const needle = JSON.stringify(stamp);
        if (!text.includes(needle)) throw new Error(file + ': missing diagnostic revision placeholder');
        files.set(file, text.replace(needle, JSON.stringify(revision)));
        bundles.push(file);
    }
    /* Write a single stable manifest path overwritten in-place on rebuilds so deletion-guard
     * never blocks commits that regenerate core bundles. */
    files.set(OUT_DIR + 'revision.json', JSON.stringify({
        version: 1, build: release, revision, bundles,
        mapHashes: Object.fromEntries(bundles.map(file => [file, crypto.createHash('sha256').update(files.get(file + '.map')!).digest('hex')])),
        tsMapsSha256: crypto.createHash('sha256').update(tsMaps).digest('hex')
    }) + '\n');
    /* the modules LMexpress.js adds at the end of the page (L.add, the same URL: its folder + modules/ + path, no query):
     * requested now instead of when LMexpress.js runs; they still run where LMexpress.js adds them */
    const lmx = read(LMX), list = /var MODULES[^=]*=\s*\[([\s\S]*?)\];/.exec(lmx);
    if (!list) throw new Error(LMX + ': no MODULES list');
    if (!page.includes('<script src="https://www.legendmod.ml/LMexpress/LMexpress.js">')) throw new Error(PAGE + ': LMexpress.js is not loaded from https://www.legendmod.ml/LMexpress/');
    const preload = [...(list[1] || '').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/^\s*'([a-z0-9_\/-]+\.js)',?\s*$/gim)].map(m => m[1] || '');
    if (!preload.length) throw new Error(LMX + ': no plain MODULES entries');
    lines.push('    <!-- the modules LMexpress.js adds (its MODULES list), requested here so that they download with the engine -->');
    for (const p of preload) lines.push('    <link rel="preload" as="script" href="https://www.legendmod.ml/LMexpress/modules/' + p + '">');
    lines.push('    ' + END);
    return { files, region: lines.join('\n'), parts };
}

function replaceRegion(page: string, region: string): string {
    const a = page.indexOf(START), b = page.indexOf(END);
    if (a < 0 || b < a || page.indexOf(START, a + 1) >= 0) throw new Error(PAGE + ': exactly one ' + START + ' .. ' + END + ' region is needed');
    const eol = page.includes('\r\n') ? '\r\n' : '\n';
    return page.slice(0, a) + region.replace(/\n/g, eol) + page.slice(b + END.length);
}

const readRoot = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/* the stale outputs ('' when every one is current) */
function check(read: (rel: string) => string = readRoot, cache?: BundleCache): string[] {
    const r = render(read, cache), stale: string[] = [];
    for (const [rel, text] of r.files) {
        let cur = '';
        try { cur = read(rel); } catch (e) { cur = ''; }
        if (cur !== text) stale.push(rel);
    }
    const dir = path.join(ROOT, OUT_DIR);
    if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (!r.files.has(OUT_DIR + f)) stale.push(OUT_DIR + f + ' (no longer written)');
    const page = read(PAGE);
    if (replaceRegion(page, r.region) !== page) stale.push(PAGE + ' (lm-core-bundle region)');
    return stale;
}

function main(): void {
    const args = process.argv.slice(2);
    if (args.includes('--plan')) {
        const parts = plan((require('./build-typescript.js') as BuildTsLoader).loadCompiler(), readRoot);
        let n = 0;
        for (const p of parts) console.log((p.kind === 'bundle' ? 'core-' + String(++n).padStart(2, '0') + '.js' : 'separate') + ': ' + p.modules.length + ' modules, ' +
            p.modules[0]!.path + ' .. ' + p.modules[p.modules.length - 1]!.path + ' (' + p.reason + ')');
        return;
    }
    const cache = args.includes('--all') || process.env['LM_FULL_GENERATION_CHECK'] === '1' ? undefined :
        bundleCache((require('./build-typescript.js') as BuildTsLoader).loadCompiler());
    const reportCache = (): void => { if (cache) console.log('core bundle cache: ' + cache.hits + ' reused, ' + cache.misses + ' rebuilt'); };
    if (args.includes('--check')) {
        const stale = check(readRoot, cache);
        reportCache();
        console.log(stale.length ? 'core bundle STALE: run node ' + GEN + ' (' + stale.join(', ') + ')' : 'core bundle ok');
        process.exit(stale.length ? 1 : 0);
    }
    const r = render(readRoot, cache);
    reportCache();
    fs.mkdirSync(path.join(ROOT, OUT_DIR), { recursive: true });
    for (const f of fs.readdirSync(path.join(ROOT, OUT_DIR))) if (!r.files.has(OUT_DIR + f)) fs.rmSync(path.join(ROOT, OUT_DIR, f));
    /* A warm rebuild must not invalidate file facts or downstream caches for unchanged bytes. */
    for (const [rel, text] of r.files) {
        const file = path.join(ROOT, rel);
        if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fs.writeFileSync(file, text);
    }
    const page = readRoot(PAGE), next = replaceRegion(page, r.region);
    if (next !== page) fs.writeFileSync(path.join(ROOT, PAGE), next);
    console.log('wrote ' + r.parts.filter(p => p.kind === 'bundle').length + ' core bundle files (' + r.parts.filter(p => p.kind === 'bundle').reduce((a, p) => a + p.modules.length, 0) + ' modules) and the play.html region');
}

const api = { coreModules, plan, render, check, replaceRegion, START, END };
Object.assign(module.exports, api);
if (require.main === module) main();
export = api;
