/* The incremental builds of developers/tools/build-typescript.js and build-node-typescript.js write the same
 * bytes as full builds (BUILD-FAST). On a temporary copy of the checkout (its text files; developers/node_modules
 * linked), with the pinned compiler, no type check and nothing published:
 *   1. a full build of every classic source and every Node project fills the copy's developers/.cache/;
 *   2. one classic source (an inline region source, so mirrors and composed pages follow) and one Node source
 *      (an export added, so its dependents are checked again) are edited;
 *   3. the incremental build compiles the edited classic source only and re-emits only part of the Node project;
 *   4. a full build without any cache gives every output (compiled scripts, mirrors, composed pages, ledger,
 *      Node outputs and inventories) byte for byte the same as step 3, and differs from step 1 where the edits are.
 * Then --changed: with an empty cache, the sources unchanged since the copy's own first commit come from their
 * committed outputs (the ledger matches them) and the bytes equal the full build again.
 *   node developers/tests/incremental-build.js        (a few minutes: three full builds of a checkout copy) */
'use strict';
import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');
import cp = require('node:child_process');

type TsCompiler = typeof import('typescript');
interface Product { source: string; output: string; bytes: string }
interface CompileStats { compiled: number; cached: number; seeded: number; full: string | null }
type BuildScope = { kind: 'all' } | { kind: 'cache' } | { kind: 'changed'; ref: string; changed: ReadonlySet<string> };
interface ClassicApi {
    loadCompiler(): TsCompiler;
    manifest(): Array<{ source: string; output: string }>;
    changedSince(ref: string, root?: string): Set<string>;
    classicProducts(ts: TsCompiler, rows: ReadonlyArray<{ source: string; output: string }>, scope: BuildScope, cacheFile?: string | null):
        { products: Product[]; allProducts: Product[]; stats: CompileStats };
}
interface NodeBuildOptions { scope?: 'all' | 'cache'; changed?: { ref: string; paths: ReadonlySet<string> }; cacheDir?: string | null }
interface NodeApi {
    toolchain(): { typesRoot: string; fallbacks: string[] } | { hint: string };
    build(ts: TsCompiler, tools: { typesRoot: string; fallbacks: string[] }, opts?: NodeBuildOptions):
        { products: Product[]; stale: Product[]; modes: string[] };
}

/* a builder module, checked to have the functions this test calls (the tools are another compiler project) */
const hasFunctions = (m: unknown, names: readonly string[]): boolean =>
    typeof m === 'object' && m !== null && names.every(k => typeof Reflect.get(m, k) === 'function');
const isClassicApi = (m: unknown): m is ClassicApi => hasFunctions(m, ['loadCompiler', 'manifest', 'changedSince', 'classicProducts']);
const isNodeApi = (m: unknown): m is NodeApi => hasFunctions(m, ['toolchain', 'build']);
function loadApi<T>(file: string, guard: (m: unknown) => m is T): T {
    const m: unknown = require(file);
    if (!guard(m)) throw new Error(file + ' does not export the builder functions this test calls');
    return m;
}
const DEV = path.join(__dirname, '..');
const ROOT = path.join(DEV, '..');
const CLASSIC_EDIT = 'lib/home/lm-home-embed.ts';
const NODE_EDIT = 'developers/bench/perf-budget.ts';
const TEXT = /\.(?:[cm]?[jt]s|json|html?|css|md|txt|xml|svg|webmanifest)$|^\.git(?:ignore|attributes)$/i;
let fail = 0;
const check = (name: string, ok: boolean, more?: string): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || !more ? '' : '\n       ' + more));
    if (!ok) fail++;
};
const git = (root: string, args: string[]): string => cp.execFileSync('git', ['-C', root, ...args],
    { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });

/* the tracked and new text files of the checkout, as they are in the working tree */
function copyCheckout(dest: string): number {
    const files = git(ROOT, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0')
        .filter(f => f && TEXT.test(f) && !f.startsWith('developers/node_modules/') && !f.startsWith('developers/.cache/'));
    let n = 0;
    for (const rel of new Set(files)) {
        const from = path.join(ROOT, rel);
        let st: fs.Stats;
        try { st = fs.lstatSync(from); } catch (_) { continue; }   // deleted in the working tree
        if (!st.isFile()) continue;
        const to = path.join(dest, rel);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.copyFileSync(from, to);
        n++;
    }
    return n;
}
function compare(name: string, a: readonly Product[], b: readonly Product[]): void {
    const ma = new Map(a.map(p => [p.output, p.bytes])), mb = new Map(b.map(p => [p.output, p.bytes]));
    const diff = [...new Set([...ma.keys(), ...mb.keys()])].filter(k => ma.get(k) !== mb.get(k));
    check(name + ' (' + ma.size + ' outputs)', diff.length === 0 && ma.size === mb.size, diff.slice(0, 10).join('\n       '));
}
function changedOutputs(a: readonly Product[], b: readonly Product[]): string[] {
    const mb = new Map(b.map(p => [p.output, p.bytes]));
    return a.filter(p => mb.get(p.output) !== p.bytes).map(p => p.output);
}
function append(root: string, rel: string, text: string): void {
    const file = path.join(root, rel);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8') + text);
}

function main(): void {
    const t0 = Date.now();
    const realClassic = loadApi(path.join(DEV, 'tools/build-typescript.js'), isClassicApi);
    const realNode = loadApi(path.join(DEV, 'tools/build-node-typescript.js'), isNodeApi);
    const ts = realClassic.loadCompiler();
    const tools = realNode.toolchain();
    if ('hint' in tools) { check('TypeScript toolchain', false, tools.hint); return; }
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-incremental-'));
    const link = path.join(tmp, 'developers', 'node_modules');
    try {
        const copied = copyCheckout(tmp);
        // a repository of its own, so --changed has a base (the copy's bytes as they are; no hooks, no signing)
        git(tmp, ['init', '-q']);
        git(tmp, ['config', 'core.autocrlf', 'false']);
        git(tmp, ['config', 'core.hooksPath', path.join(tmp, 'no-hooks')]);
        git(tmp, ['add', '-A']);
        git(tmp, ['-c', 'commit.gpgsign=false', '-c', 'user.name=incremental-build', '-c', 'user.email=incremental-build@localhost', 'commit', '-q', '-m', 'copy']);
        fs.symlinkSync(fs.realpathSync(path.join(DEV, 'node_modules')), link, 'junction');
        console.log('copy: ' + copied + ' text files (' + (Date.now() - t0) + ' ms)');
        const classic = loadApi(path.join(tmp, 'developers/tools/build-typescript.js'), isClassicApi);
        const node = loadApi(path.join(tmp, 'developers/tools/build-node-typescript.js'), isNodeApi);
        const rows = classic.manifest();
        check(CLASSIC_EDIT + ' is a registered classic source', rows.some(r => r.source === CLASSIC_EDIT));

        let t = Date.now();
        const first = classic.classicProducts(ts, rows, { kind: 'all' });
        const nodeFirst = node.build(ts, tools, { scope: 'all' });
        console.log('full builds, cache filled (' + (Date.now() - t) + ' ms)');

        append(tmp, CLASSIC_EDIT, '\n;(function () { /* incremental-build self-test */ })();\n');
        append(tmp, NODE_EDIT, '\nexport const incrementalBuildSelfTest = 1;\n');

        t = Date.now();
        const inc = classic.classicProducts(ts, rows, { kind: 'cache' });
        const nodeInc = node.build(ts, tools, {});
        const incMs = Date.now() - t;
        console.log('incremental builds (' + incMs + ' ms): classic ' + inc.stats.compiled + ' compiled, ' + inc.stats.cached + ' cached; node ' + nodeInc.modes.join(', '));
        check('incremental classic build compiles the edited source only', inc.stats.compiled === 1 && inc.stats.cached === rows.length - 1,
            JSON.stringify(inc.stats));
        check('incremental Node build keeps the builder state of every project', nodeInc.modes.every(m => / incremental /.test(m + ' ')), nodeInc.modes.join(', '));
        const nodeEmitted = /^node incremental \((\d+) emitted\)$/.exec(nodeInc.modes.find(m => m.startsWith('node ')) || '');
        check('incremental Node build re-emits part of the edited project', !!nodeEmitted && Number(nodeEmitted[1]) >= 1 &&
            Number(nodeEmitted[1]) < nodeInc.products.filter(p => p.output.startsWith('developers/') && !p.output.startsWith('developers/tests/')).length,
            nodeInc.modes.join(', '));

        t = Date.now();
        const full = classic.classicProducts(ts, rows, { kind: 'all' }, null);
        const nodeFull = node.build(ts, tools, { scope: 'all', cacheDir: null });
        console.log('full builds without a cache (' + (Date.now() - t) + ' ms)');
        compare('classic: incremental and full builds write the same bytes', inc.allProducts, full.allProducts);
        compare('Node: incremental and full builds write the same bytes', nodeInc.products, nodeFull.products);
        compare('Node: the same source inventories', nodeInc.stale, nodeFull.stale);
        const classicMoved = changedOutputs(full.allProducts, first.allProducts);
        check('the classic edit reaches its script, the composed pages and the ledger (' + classicMoved.length + ' outputs)',
            classicMoved.includes(CLASSIC_EDIT.replace(/\.ts$/, '.js')) && classicMoved.includes('index.html') &&
            classicMoved.includes('developers/tests/fixtures/generated-hashes.json'), classicMoved.join(', '));
        const nodeMoved = changedOutputs(nodeFull.products, nodeFirst.products);
        check('the Node edit reaches its output', nodeMoved.includes(NODE_EDIT.replace(/\.ts$/, '.js')), nodeMoved.join(', '));

        // --changed: an empty cache, the committed outputs of the copy's first commit; only the edits compile.
        fs.rmSync(path.join(tmp, 'developers', '.cache'), { recursive: true, force: true });
        const changed = classic.changedSince('HEAD', tmp);
        t = Date.now();
        const seeded = classic.classicProducts(ts, rows, { kind: 'changed', ref: 'HEAD', changed });
        const nodeSeeded = node.build(ts, tools, { changed: { ref: 'HEAD', paths: changed } });
        console.log('--changed HEAD with an empty cache (' + (Date.now() - t) + ' ms): classic ' + JSON.stringify(seeded.stats) + '; node ' + nodeSeeded.modes.join(', '));
        check('--changed compiles the changed source and the composed outputs only',
            seeded.stats.compiled >= 1 && seeded.stats.compiled < 20 && seeded.stats.seeded + seeded.stats.compiled === rows.length, JSON.stringify(seeded.stats));
        check('--changed keeps the committed outputs of the unchanged Node projects', nodeSeeded.modes.some(m => / unchanged$/.test(m)) &&
            nodeSeeded.modes.some(m => m.startsWith('node full')), nodeSeeded.modes.join(', '));
        compare('classic: --changed and full builds write the same bytes', seeded.allProducts, full.allProducts);
        compare('Node: --changed and full builds write the same bytes', nodeSeeded.products, nodeFull.products);
    } finally {
        try { fs.unlinkSync(link); } catch (_) { /* not linked */ }
        try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e: unknown) { console.log('temporary copy left at ' + tmp + ': ' + String(e)); }
    }
    console.log('(' + (Date.now() - t0) + ' ms)');
}

try { main(); } catch (e: unknown) { check('incremental build self-test ran', false, e instanceof Error ? e.stack || e.message : String(e)); }
if (fail) process.exit(1);
console.log('incremental-build ok');
