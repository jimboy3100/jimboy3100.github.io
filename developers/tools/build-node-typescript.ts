#!/usr/bin/env node
'use strict';
// Node CommonJS scripts (developer tooling and Node bot server scripts).
/* The top-level developers/tools and the developers/tests (top level, lib/, fixtures/) sources are found by
 * glob (SourceGlob, with an explicit exclusion list), so a new tool or test needs no list edit: --write
 * compiles it and records it in the explicit inventories other checks read (tsconfig.node.json and
 * tsconfig.tests.json "files", the owners in tests/fixtures/generated.json); --check reports a stale one.
 * TypeScript and @types/node are resolved like developers/tools/typecheck.js finds the compiler: developers/
 * node_modules, the main checkout's from a linked worktree, the global npm root. When one is missing the
 * build prints a single 'cd developers && npm ci' line instead of compiler errors. */
import fs = require('node:fs');
import path = require('node:path');
import vm = require('node:vm');
import crypto = require('node:crypto');
import classic = require('./build-typescript');
const DEV = path.resolve(__dirname, '..');
const ROOT = path.resolve(DEV, '..');
const slash = (p: string): string => p.replace(/\\/g, '/');
const toJsOutput = (rel: string): string => rel.replace(/\.([cm]?)ts$/, '.$1js');

type TsCompiler = typeof import('typescript');
interface NodeTsProject {
    readonly owner: string;
    readonly config: string;
    readonly baseDir: string;
    readonly cacheDir: string;
    readonly outPrefix: string;
    readonly lib: readonly string[];
    readonly types: readonly string[];
    readonly sources: readonly string[];
    readonly globs: readonly SourceGlob[];
    readonly extraTracked: readonly string[];
    /* the stricter options this project has taken up at zero violations (ENGINEERING-MODERNISATION.md Phase 2
     * compiler strictness); required true from then on, so the ratchet only goes up */
    readonly adopted: readonly ('noUncheckedIndexedAccess' | 'noPropertyAccessFromIndexSignature')[];
}
/* every *.ts / *.cts (not .d.ts) file directly in baseDir/dir, less the exclusions (file names in dir); with nested,
 * instead every file below dir (any depth) whose path relative to dir matches it */
interface SourceGlob {
    readonly dir: string;
    readonly exclude: readonly string[];
    readonly nested?: RegExp;
}
interface GeneratedProduct {
    source: string;
    output: string;
    bytes: string;
}
interface GeneratorEntry {
    id: string;
    outputs: string[];
    inputs: string[];
}
interface GeneratedFixture {
    generators: GeneratorEntry[];
}
type GlobMatcher = (list: string[]) => (p: string) => unknown;
type TypecheckMod = typeof import('./typecheck');

const GLOB_NAME = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.c?ts$/;
const isGlobName = (name: string): boolean => GLOB_NAME.test(name) && !/\.d\.c?ts$/.test(name);
/* the files below dir (relative to it, '/'-separated; a missing folder has none) */
function walkFiles(dir: string, prefix = ''): string[] {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
    catch (e: unknown) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []; throw e; }
    return entries.flatMap(e => e.isDirectory() ? walkFiles(path.join(dir, e.name), prefix + e.name + '/') : e.isFile() ? [prefix + e.name] : []);
}
/* the glob's file names on disk, sorted (a missing folder has none) */
function globNames(baseDir: string, g: SourceGlob): string[] {
    const nested = g.nested;
    if (nested) return walkFiles(path.join(baseDir, g.dir)).filter(rel => nested.test(rel)).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(path.join(baseDir, g.dir), { withFileTypes: true }); }
    catch (e: unknown) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []; throw e; }
    return entries.filter(e => e.isFile() && isGlobName(e.name)).map(e => e.name)
        .sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
}
function globSources(baseDir: string, globs: readonly SourceGlob[]): string[] {
    return globs.flatMap(g => globNames(baseDir, g).filter(n => !g.exclude.includes(n)).map(n => g.dir + n));
}
/* rel (relative to the project folder) is a file name a glob of the project decides on */
function inGlobDomain(proj: Pick<NodeTsProject, 'globs'>, rel: string): boolean {
    return proj.globs.some(g => rel.startsWith(g.dir) && (g.nested ? g.nested.test(rel.slice(g.dir.length)) :
        !rel.slice(g.dir.length).includes('/') && isGlobName(rel.slice(g.dir.length))));
}
/* every exclusion names a file the glob would otherwise take (a stale exclusion fails) */
function validateGlobs(proj: NodeTsProject): void {
    for (const g of proj.globs) {
        const names = globNames(proj.baseDir, g);
        for (const x of g.exclude) if (!names.includes(x))
            throw new Error('Stale Node source exclusion: ' + proj.outPrefix + g.dir + x);
    }
}
const NODE_GLOBS: readonly SourceGlob[] = Object.freeze([{ dir: 'tools/', exclude: Object.freeze([]) }]);
/* lib/bench-scene.ts: a classic browser script of developers/typescript.sources.json */
const TEST_GLOBS: readonly SourceGlob[] = Object.freeze([
    { dir: '', exclude: Object.freeze([]) },
    { dir: 'lib/', exclude: Object.freeze(['bench-scene.ts']) },
    { dir: 'fixtures/', exclude: Object.freeze([]) }
]);
/* the package tests of the daily trophy packages (days/MM-DD/rN/tests.ts, LMexpress/challenges/days/README.md) */
const CHALLENGES = path.join(ROOT, 'LMexpress/challenges');
const TROPHY_TEST_GLOBS: readonly SourceGlob[] = Object.freeze([
    { dir: 'days/', exclude: Object.freeze([]), nested: /^\d\d-\d\d\/r\d+\/tests\.ts$/ }
]);

const PROJECTS: readonly NodeTsProject[] = Object.freeze([
    {
        owner: 'native-typescript-node',
        config: path.join(DEV, 'tsconfig.node.json'),
        baseDir: DEV,
        cacheDir: path.join(DEV, 'node_modules/.cache/lm-node-emit'),
        outPrefix: 'developers/',
        lib: Object.freeze(['lib.es2022.d.ts']),
        types: Object.freeze(['node']),
        sources: Object.freeze([
            'loader/build.ts', 'i18n/lib.ts',
            'i18n/extension.ts', 'skins/build-registry.ts',
            'i18n/build.ts', 'i18n/add.ts', 'i18n/todo.ts', 'i18n/merge.ts',
            'i18n/convert.ts', 'i18n/html-extract.ts', 'i18n/scan.ts',
            'tools/knowledge/knowledge-mcp.cts',
            'tools/packaging/bots-zip.ts', 'tools/packaging/extension-zip.ts',
            'tools/site/editorial-news.ts',
            'website/build-hotkey-knowledge.cts', 'website/build-public-icons.cts',
            'website/build-public-versions.cts', 'website/build-setting-knowledge.cts',
            'audit/audit.ts', 'audit/deletion-guard.ts', 'audit/duplicates.ts', 'audit/html-execution.ts',
            'audit/inventory.ts', 'audit/network.ts', 'audit/perceptual.ts',
            'audit/reachability.ts', 'audit/references.ts',
            'bench/calibbench.ts', 'bench/mbframe.ts', 'bench/netbench.ts', 'bench/perf-budget.ts',
            'bench/musicfx.ts', 'bench/pixi-mesh.ts',
            'physics-lab/measure-replay.ts', 'physics-lab/test.ts',
            ...globSources(DEV, NODE_GLOBS)
        ]),
        globs: NODE_GLOBS,
        extraTracked: Object.freeze([]),
        adopted: Object.freeze(['noPropertyAccessFromIndexSignature'] as const)
    },
    {
        owner: 'native-typescript-bots',
        config: path.join(DEV, 'tsconfig.bots.json'),
        baseDir: path.join(ROOT, 'LMexpress/bots/agario-bots2'),
        cacheDir: path.join(DEV, 'node_modules/.cache/lm-bots-emit'),
        outPrefix: 'LMexpress/bots/agario-bots2/',
        lib: Object.freeze(['lib.es2020.d.ts']),
        types: Object.freeze(['node']),
        sources: Object.freeze([
            'algorithm.ts', 'buffers.ts', 'entity.ts', 'logger.ts',
            'process.ts', 'reader.ts', 'server-fast.ts', 'server.ts',
            'update-check.ts', 'writer.ts'
        ]),
        globs: Object.freeze([]),
        extraTracked: Object.freeze(['types/node-bots.d.ts', 'tsconfig.bots.json']),
        adopted: Object.freeze(['noUncheckedIndexedAccess', 'noPropertyAccessFromIndexSignature'] as const)
    },
    {
        owner: 'native-typescript-tests',
        config: path.join(DEV, 'tsconfig.tests.json'),
        baseDir: path.join(DEV, 'tests'),
        cacheDir: path.join(DEV, 'node_modules/.cache/lm-tests-emit'),
        outPrefix: 'developers/tests/',
        lib: Object.freeze(['lib.es2022.d.ts']),
        types: Object.freeze(['node']),
        sources: Object.freeze(globSources(path.join(DEV, 'tests'), TEST_GLOBS)),
        globs: TEST_GLOBS,
        extraTracked: Object.freeze(['tsconfig.tests.json']),
        adopted: Object.freeze(['noPropertyAccessFromIndexSignature'] as const)
    },
    {
        /* The deployed Legend Mod player relay and monitor backend (server/lm-server),
           run by Node on its own host; its npm dependencies are declared in types/node-lm-server.d.ts. */
        owner: 'native-typescript-lm-server',
        config: path.join(DEV, 'tsconfig.lm-server.json'),
        baseDir: path.join(ROOT, 'server/lm-server'),
        cacheDir: path.join(DEV, 'node_modules/.cache/lm-server-emit'),
        outPrefix: 'server/lm-server/',
        lib: Object.freeze(['lib.es2020.d.ts']),
        types: Object.freeze(['node']),
        sources: Object.freeze(['server.ts', 'moderation.ts', 'import-bans.ts', 'diagnostics.ts', 'diagnostics-service.ts', 'career.ts', 'career-service.ts', 'web-analytics.ts', 'web-events.ts', 'web-events-service.ts']),
        globs: Object.freeze([]),
        extraTracked: Object.freeze(['types/node-lm-server.d.ts', 'tsconfig.lm-server.json']),
        adopted: Object.freeze(['noUncheckedIndexedAccess', 'noPropertyAccessFromIndexSignature'] as const)
    },
    {
        /* The package tests of the daily trophy packages (and of the SDK candidates that ship one), each run by node
           from the checkout (developers/tests/trophy-sdk.js runs the published days' tests). They load the SDK core,
           the Legend Mod adapter and their day.js as the page does, and require the harness of developers/tests/lib
           (trophy-day-kit.js) by path, typed by its declarations (tests/lib/trophy-day-kit-api.d.ts). */
        owner: 'native-typescript-trophy-tests',
        config: path.join(DEV, 'tsconfig.trophy-tests.json'),
        baseDir: CHALLENGES,
        cacheDir: path.join(DEV, 'node_modules/.cache/lm-trophy-tests-emit'),
        outPrefix: 'LMexpress/challenges/',
        lib: Object.freeze(['lib.es2022.d.ts']),
        types: Object.freeze(['node']),
        sources: Object.freeze([
            'sdk/candidates/01-05-r1/tests.ts', 'sdk/candidates/01-06-r1/tests.ts', 'sdk/candidates/01-12-r2/tests.ts',
            ...globSources(CHALLENGES, TROPHY_TEST_GLOBS)
        ]),
        globs: TROPHY_TEST_GLOBS,
        extraTracked: Object.freeze(['tsconfig.trophy-tests.json', 'tests/lib/trophy-day-kit-api.d.ts',
            '../LMexpress/challenges/sdk/spec/trophy-sdk.d.ts', '../LMexpress/challenges/core/live-api.d.ts',
            '../LMexpress/challenges/sdk/adapters/legend-mod/legend-mod-adapter-api.d.ts']),
        adopted: Object.freeze(['noPropertyAccessFromIndexSignature'] as const)
    }
]);
const SOURCES = PROJECTS[0]!.sources;
const OUTPUTS = SOURCES.map(rel => 'developers/' + toJsOutput(rel));

function sameSet(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && new Set(a).size === a.length &&
        new Set(b).size === b.length && a.every(x => b.includes(x));
}
function projectOutputs(proj: NodeTsProject): string[] {
    return proj.sources.map(rel => proj.outPrefix + toJsOutput(rel));
}
function validateConfig(ts: TsCompiler, parsed: import('typescript').ParsedCommandLine, proj: NodeTsProject = PROJECTS[0]!): void {
    const o = parsed.options;
    const compiled = parsed.fileNames.filter(p => !/\.d\.ts$/.test(p));
    if (!sameSet(compiled.map(p => slash(path.relative(proj.baseDir, p))), proj.sources))
        throw new Error('Node source inventory differs from reviewed generator scope');
    const strictFlags: readonly (keyof import('typescript').CompilerOptions)[] = [
        'noImplicitAny', 'strictNullChecks', 'strictFunctionTypes',
        'strictBindCallApply', 'strictPropertyInitialization',
        'noImplicitThis', 'useUnknownInCatchVariables', 'alwaysStrict'
    ];
    if (o.target !== ts.ScriptTarget.ES2020 || o.module !== ts.ModuleKind.CommonJS ||
        o.moduleResolution !== ts.ModuleResolutionKind.Node10 ||
        path.resolve(o.rootDir || '') !== proj.baseDir || path.resolve(o.outDir || '') !== proj.cacheDir ||
        !o.strict || !o.exactOptionalPropertyTypes || !o.noImplicitReturns ||
        !o.noImplicitOverride || !o.noFallthroughCasesInSwitch ||
        !o.noUnusedLocals || !o.noUnusedParameters ||
        o.allowUnreachableCode !== false || o.allowUnusedLabels !== false ||
        o.skipLibCheck !== false || o.allowJs !== false || o.checkJs !== false || !o.noEmitOnError ||
        o.noEmit || o.declaration || o.declarationMap || o.sourceMap || o.inlineSourceMap ||
        o.incremental || o.composite || o.outFile || o.paths || o['plugins'] ||
        o.newLine !== ts.NewLineKind.LineFeed ||
        !sameSet(o.types || [], proj.types) ||
        !sameSet(o.lib || [], proj.lib) ||
        strictFlags.some(k => o[k] === false) ||
        proj.adopted.some(k => o[k] !== true))
        throw new Error('Unexpected or weakened Node compiler options');
    if (parsed.projectReferences && parsed.projectReferences.length)
        throw new Error('Node generator project must not reference another project');
}
function validateOwners(fixture: GeneratedFixture, globMatcher: GlobMatcher, proj: NodeTsProject = PROJECTS[0]!): void {
    const outputs = projectOutputs(proj);
    const owners = fixture.generators.filter(g => g.id === proj.owner);
    if (owners.length !== 1 || !sameSet(owners[0]!.outputs, outputs))
        throw new Error('Node generator output ownership missing or inconsistent');
    for (const source of proj.sources) {
        if (!owners[0]!.inputs.includes(proj.outPrefix + source))
            throw new Error('Missing Node generator input: ' + source);
    }
    for (const other of fixture.generators) {
        if (other === owners[0]) continue;
        const matches = globMatcher(other.outputs);
        for (const out of outputs)
            if (matches(out)) throw new Error('Conflicting output owner: ' + out + ' / ' + other.id);
    }
}
/* The explicit inventories of the globbed projects, brought up to date in memory: entries a glob decides on
 * that no longer exist are dropped, new sources are appended (existing order kept, so a new test is a
 * one-line diff). Only the "files" array of a tsconfig is rewritten; the fixture keeps its JSON layout. */
const FIXTURE = path.join(DEV, 'tests/fixtures/generated.json');
const eolOf = (text: string): string => text.includes('\r\n') ? '\r\n' : '\n';
function syncList(existing: readonly string[], desired: readonly string[], managed: (p: string) => boolean): string[] {
    const want = new Set(desired);
    const kept = existing.filter(p => !managed(p) || want.has(p));
    const have = new Set(kept);
    return kept.concat(desired.filter(p => !have.has(p)));
}
function sameList(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((x, i) => x === b[i]);
}
function configPrefix(proj: NodeTsProject): string {
    const rel = slash(path.relative(path.dirname(proj.config), proj.baseDir));
    return rel ? rel + '/' : '';
}
function syncConfigText(text: string, proj: NodeTsProject): string {
    const raw = JSON.parse(text.replace(/^\uFEFF/, '')) as { files?: unknown };
    const files = raw.files;
    if (!Array.isArray(files) || !files.every((f: unknown) => typeof f === 'string'))
        throw new Error('Expected an explicit "files" list: ' + proj.config);
    const prefix = configPrefix(proj);
    const managed = (f: string): boolean => f.startsWith(prefix) && inGlobDomain(proj, f.slice(prefix.length));
    const next = syncList(files as string[], proj.sources.map(s => prefix + s), managed);
    if (sameList(next, files as string[])) return text;
    const matches = text.match(/"files"\s*:\s*\[[^\]]*\]/g);
    if (!matches || matches.length !== 1) throw new Error('Cannot update the "files" list of ' + proj.config);
    const eol = eolOf(text), at = text.indexOf(matches[0]);
    const lineStart = text.lastIndexOf('\n', at) + 1;
    const indent = text.slice(lineStart, at).replace(/[^ \t][\s\S]*$/, '');
    const item = /\[\s*?\r?\n([ \t]+)"/.exec(matches[0]);
    const inner = item ? item[1] : indent + '  ';
    const list = '"files": [' + eol + next.map(f => inner + JSON.stringify(f)).join(',' + eol) + eol + indent + ']';
    const out = text.slice(0, at) + list + text.slice(at + matches[0].length);
    const check = JSON.parse(out.replace(/^\uFEFF/, '')) as { files?: unknown };
    if (!Array.isArray(check.files) || !sameList(check.files as string[], next))
        throw new Error('Inventory rewrite failed: ' + proj.config);
    return out;
}
function syncFixtureText(text: string, projects: readonly NodeTsProject[]): string {
    const eol = eolOf(text);
    const lf = text.replace(/\r\n/g, '\n');
    const fixture = JSON.parse(lf) as GeneratedFixture;
    let changed = false;
    for (const proj of projects) {
        const owners = fixture.generators.filter(g => g.id === proj.owner);
        if (owners.length !== 1) continue;   // validateOwners reports it
        const g = owners[0]!;
        const outputs = syncList(g.outputs, projectOutputs(proj), () => true);
        const inputs = syncList(g.inputs, proj.sources.map(s => proj.outPrefix + s),
            p => p.startsWith(proj.outPrefix) && inGlobDomain(proj, p.slice(proj.outPrefix.length)));
        if (!sameList(outputs, g.outputs) || !sameList(inputs, g.inputs)) changed = true;
        g.outputs = outputs; g.inputs = inputs;
    }
    if (!changed) return text;
    if (JSON.stringify(JSON.parse(lf), null, 2) + '\n' !== lf)
        throw new Error('tests/fixtures/generated.json is not in its two-space JSON layout; cannot update it');
    return (JSON.stringify(fixture, null, 2) + '\n').replace(/\n/g, eol);
}
/* texts: absolute path -> up-to-date text of every inventory of a globbed project (unchanged ones included);
 * seen: the hash of the bytes each was derived from (joins the build's input snapshot) */
function inventories(projects: readonly NodeTsProject[] = PROJECTS): { texts: Map<string, string>; seen: Map<string, string | null> } {
    const texts = new Map<string, string>(), seen = new Map<string, string | null>();
    const load = (file: string): string => {
        const bytes = fs.readFileSync(file);
        seen.set(path.resolve(file), crypto.createHash('sha256').update(bytes).digest('hex'));
        return bytes.toString('utf8');
    };
    const globbed = projects.filter(p => p.globs.length);
    for (const proj of globbed) {
        validateGlobs(proj);
        texts.set(path.resolve(proj.config), syncConfigText(load(proj.config), proj));
    }
    if (globbed.length) texts.set(path.resolve(FIXTURE), syncFixtureText(load(FIXTURE), globbed));
    return { texts, seen };
}

/* The packages the Node projects compile against, from typecheck.js's resolver: the @types folder for
 * typeRoots and the folders module resolution falls back to; { hint } (the single line to print) when the
 * pinned TypeScript package or any @types/node is missing. */
interface Toolchain { typesRoot: string; fallbacks: string[] }
function toolchain(tc: TypecheckMod = require('./typecheck.js') as TypecheckMod): Toolchain | { hint: string } {
    const types = tc.findTypesNode();
    const compiler = tc.resolvePackage('typescript', tc.pinned());
    if (!types || !compiler || !compiler.exact) {
        const missing = [...(compiler && compiler.exact ? [] : ['TypeScript ' + tc.pinned()]), ...(types ? [] : ['@types/node'])];
        return { hint: 'build-node-typescript: ' + missing.join(' and ') + ' not found (developers/node_modules, ' +
            'the main checkout, the global npm root); run: cd developers && npm ci' };
    }
    return { typesRoot: path.dirname(types.dir), fallbacks: [...new Set([compiler.from, types.from])] };
}
/* Module resolution as configured, then from the folders the toolchain was found in (a worktree without
 * node_modules: `import('typescript')` types resolve from the main checkout). Resolved results are unchanged. */
function withFallbackResolution(ts: TsCompiler, host: import('typescript').CompilerHost, options: import('typescript').CompilerOptions,
    fallbacks: readonly string[]): void {
    const cache = ts.createModuleResolutionCache(host.getCurrentDirectory(), x => host.getCanonicalFileName(x), options);
    host.resolveModuleNameLiterals = (literals, containingFile, redirected, opts) => literals.map(lit => {
        const first = ts.resolveModuleName(lit.text, containingFile, opts, host, cache, redirected);
        if (first.resolvedModule) return first;
        for (const from of fallbacks) {
            const r = ts.resolveModuleName(lit.text, path.join(from, '__lm_resolve__.ts'), opts, host, undefined, redirected);
            if (r.resolvedModule) return r;
        }
        return first;
    });
}

function hash(file: string): string | null {
    try { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
    catch (e: unknown) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; }
}
function ensurePath(file: string): void {
    const root = fs.realpathSync(ROOT);
    const parent = fs.realpathSync(path.dirname(file));
    const rel = path.relative(root, parent);
    if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel) ||
        (fs.existsSync(file) && fs.lstatSync(file).isSymbolicLink()))
        throw new Error('Unsafe Node source/output path: ' + file);
}
function marker(source: string, code: string): string {
    if (/\/\/\s*GENERATED by\b/i.test(code.slice(0, 500)))
        throw new Error('Unexpected generated marker in Node source: ' + source);
    const line = '// GENERATED by developers/tools/build-node-typescript.js from ' + source + '\n';
    const shebang = /^#![^\r\n]*\n/.exec(code);
    return shebang ? shebang[0] + line + code.slice(shebang[0].length) : line + code;
}
/* ---------- incremental build (BUILD-FAST) ----------
 * Each project keeps, in the local ignored developers/.cache/build-node-typescript/<owner>.json, the TypeScript
 * builder state of its last successful build (the .tsbuildinfo text: per-file sha256 versions, signatures and
 * semantic diagnostics) and the text of every output. Its key covers the compiler and Node versions, both
 * builders' bytes, the tsconfig text, the compiler options, the root files and every .d.ts of the program:
 * when any of them changes the project is checked and emitted in full. Otherwise TypeScript re-checks and
 * re-emits only the files whose text changed and the files their change can affect; every other output is
 * the cached text of the same file version. developers/tests/incremental-build.js compares the bytes with a
 * full build.
 *   scope 'all'     no cached state is read (the cache is rewritten)
 *   changed         (--changed <ref>) a project without a cache whose program files, config, tool inputs and
 *                   outputs are all unchanged since <ref>, and whose ledger rows (generated-hashes.json) still
 *                   match its sources and outputs, keeps its committed outputs without a check or emit */
const NODE_CACHE_DIR = path.join(DEV, '.cache', 'build-node-typescript');
interface NodeBuildOptions {
    readonly scope?: 'all' | 'cache';
    readonly changed?: { readonly ref: string; readonly paths: ReadonlySet<string> } | undefined;
    /* null: neither read nor write a cache (default NODE_CACHE_DIR) */
    readonly cacheDir?: string | null;
}
interface NodeProjectCache { version: 1; key: string; buildInfo: string; outputs: Record<string, string> }
type NodeBuildMode = 'full' | 'incremental' | 'unchanged';
const sha256 = (data: string | Buffer): string => crypto.createHash('sha256').update(data).digest('hex');
function readNodeCache(file: string, key: string): NodeProjectCache | null {
    try {
        const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (typeof raw !== 'object' || raw === null || !('version' in raw) || raw.version !== 1 || !('key' in raw) || raw.key !== key ||
            !('buildInfo' in raw) || typeof raw.buildInfo !== 'string' || !('outputs' in raw) || typeof raw.outputs !== 'object' || raw.outputs === null)
            return null;
        const outputs: Record<string, string> = {};
        for (const [output, bytes] of Object.entries(raw.outputs)) if (typeof bytes === 'string') outputs[output] = bytes;
        return { version: 1, key, buildInfo: raw.buildInfo, outputs };
    } catch (_) { return null; }
}
/* atomic replace; a cache that cannot be written only makes the next build slower */
function writeNodeCache(file: string, data: NodeProjectCache): void {
    const tmp = file + '.' + process.pid + '.tmp';
    try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(tmp, JSON.stringify(data));
        fs.renameSync(tmp, file);
    } catch (e: unknown) {
        try { fs.unlinkSync(tmp); } catch (_) { /* nothing staged */ }
        console.warn('build cache not written (' + (e instanceof Error ? e.message : String(e)) + '); the next build checks again');
    }
}
/* the repository paths whose change since <ref> rules out keeping a project's committed outputs */
function nodeToolInputs(proj: NodeTsProject): string[] {
    return ['developers/tools/build-node-typescript.js', 'developers/tools/build-typescript.js', 'developers/package.json',
        'developers/package-lock.json', slash(path.relative(ROOT, proj.config)),
        ...proj.extraTracked.map(rel => slash(path.relative(ROOT, path.join(DEV, rel))))];
}
/* the committed outputs of a project, when the ledger still records each with its current source */
function committedOutputs(proj: NodeTsProject): GeneratedProduct[] | null {
    let ledger: ReturnType<typeof classic.readLedger>;
    try { ledger = classic.readLedger(); } catch (_) { return null; }
    const rows = new Map(ledger.filter(r => r.builder === 'node' && r.owner === proj.owner).map(r => [r.output, r]));
    const products: GeneratedProduct[] = [];
    for (const rel of proj.sources) {
        const source = proj.outPrefix + rel, output = proj.outPrefix + toJsOutput(rel);
        const row = rows.get(output);
        if (!row || row.source !== source) return null;
        let src: string, bytes: string;
        try {
            src = fs.readFileSync(path.join(ROOT, source), 'utf8');
            bytes = fs.readFileSync(path.join(ROOT, output), 'utf8');
        } catch (_) { return null; }
        if (classic.lfSha256(src) !== row.sourceSha256 || classic.lfSha256(bytes) !== row.outputSha256) return null;
        products.push({ source, output, bytes });
    }
    return products;
}
/* the options as a stable text (sorted keys) for the cache key */
function optionsText(options: import('typescript').CompilerOptions): string {
    return JSON.stringify(Object.entries(options).filter(([k]) => k !== 'configFilePath').sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

function buildProject(ts: TsCompiler, proj: NodeTsProject, inventory: ReadonlyMap<string, string> = new Map(),
    tools: Toolchain | null = null, opts: NodeBuildOptions = {}): { products: GeneratedProduct[]; before: Map<string, string | null>; mode: NodeBuildMode; emitted: number } {
    const outputs = projectOutputs(proj);
    const before = new Map<string, string | null>();
    function observe(file: string): void {
        const p = path.resolve(file), value = hash(p);
        if (before.has(p) && before.get(p) !== value)
            throw new Error('Input changed during Node generation: ' + p);
        before.set(p, value);
    }
    const read = (file: string): string | undefined => {
        observe(file);
        const value = inventory.get(path.resolve(file)) ?? ts.sys.readFile(file);
        observe(file);
        return value;
    };
    for (const rel of ['tsconfig.node.json', 'package.json', 'package-lock.json',
        'tools/build-node-typescript.js', 'tools/build-typescript.js',
        'tools/publish-snapshot.ts', 'tools/publish-snapshot.js',
        'audit/inventory.js', 'tests/fixtures/generated.json', ...proj.extraTracked]) observe(path.join(DEV, rel));
    for (const rel of proj.sources) {
        const src = path.join(proj.baseDir, rel), out = toJsOutput(src);
        ensurePath(src); ensurePath(out); observe(src); observe(out);
    }
    // Both the compiler's configuration reads and actual program reads are tracked.
    const raw = ts.readConfigFile(proj.config, read);
    if (raw.error) throw new Error(ts.flattenDiagnosticMessageText(raw.error.messageText, '\n'));
    const parsed = ts.parseJsonConfigFileContent(raw.config, { ...ts.sys, readFile: read }, DEV, undefined, proj.config);
    function fail(diagnostics: readonly import('typescript').Diagnostic[]): void {
        const errors = diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error);
        if (errors.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(errors, {
            getCanonicalFileName: x => x, getCurrentDirectory: () => DEV, getNewLine: () => '\n'
        }));
    }
    fail(parsed.errors);
    validateConfig(ts, parsed, proj);
    if (tools) parsed.options.typeRoots = [tools.typesRoot];
    const fixtureText = read(path.join(DEV, 'tests/fixtures/generated.json'));
    if (typeof fixtureText !== 'string') throw new Error('Missing tests/fixtures/generated.json');
    const fixture = JSON.parse(fixtureText) as GeneratedFixture;
    const inv = require('../audit/inventory') as { globMatcher: GlobMatcher };
    validateOwners(fixture, inv.globMatcher, proj);
    // The builder state lives in the cache file, never at this path: it is read and written in memory only.
    const cacheFile = opts.cacheDir === null ? null : path.join(opts.cacheDir ?? NODE_CACHE_DIR, proj.owner + '.json');
    const buildInfoPath = path.join(NODE_CACHE_DIR, proj.owner + '.tsbuildinfo');
    parsed.options.incremental = true;
    parsed.options.tsBuildInfoFile = slash(buildInfoPath);   // as a tsconfig gives it: the builder compares the option text
    // Sets each source file's version to the sha256 of its text (sys.createHash), which the builder compares.
    const host = ts.createIncrementalCompilerHost(parsed.options);
    host.readFile = read;
    if (tools) withFallbackResolution(ts, host, parsed.options, tools.fallbacks);
    const program = ts.createProgram(parsed.fileNames, parsed.options, host);
    const key = sha256(JSON.stringify(['node-1', ts.version, process.version, proj.owner,
        hash(path.join(DEV, 'tools/build-node-typescript.js')), hash(path.join(DEV, 'tools/build-typescript.js')),
        read(proj.config), optionsText(parsed.options), [...parsed.fileNames].map(f => slash(path.relative(ROOT, f))).sort(),
        program.getSourceFiles().filter(sf => sf.isDeclarationFile).map(sf => [slash(path.resolve(sf.fileName)), sha256(sf.text)])
            .sort((a, b) => a[0]! < b[0]! ? -1 : a[0]! > b[0]! ? 1 : 0)]));
    const cache = cacheFile && opts.scope !== 'all' ? readNodeCache(cacheFile, key) : null;
    if (!cache && opts.changed) {
        const changed = opts.changed.paths;
        const under = (f: string): string | null => {
            const rel = slash(path.relative(ROOT, path.resolve(f)));
            return rel.startsWith('../') || path.isAbsolute(rel) ? null : rel;
        };
        const inputs = [...nodeToolInputs(proj), ...outputs,
            ...program.getSourceFiles().map(sf => under(sf.fileName)).filter((p): p is string => p !== null)];
        const kept = inputs.some(p => changed.has(p)) ? null : committedOutputs(proj);
        if (kept) {
            for (const sf of program.getSourceFiles()) observe(sf.fileName);
            return { products: kept, before, mode: 'unchanged', emitted: 0 };
        }
    }
    const old = cache ? ts.readBuilderProgram(parsed.options, {
        useCaseSensitiveFileNames: () => host.useCaseSensitiveFileNames(),
        getCurrentDirectory: () => host.getCurrentDirectory(),
        readFile: (f: string) => path.resolve(f) === path.resolve(buildInfoPath) ? cache.buildInfo : undefined
    }) : undefined;
    const builder = ts.createEmitAndSemanticDiagnosticsBuilderProgram(program, host, old);
    // getPreEmitDiagnostics through the builder: unchanged files keep the (empty) diagnostics of their last check
    fail([...builder.getConfigFileParsingDiagnostics(), ...builder.getOptionsDiagnostics(), ...builder.getSyntacticDiagnostics(),
        ...builder.getGlobalDiagnostics(), ...builder.getSemanticDiagnostics()]);
    for (const sf of program.getSourceFiles()) {
        // Compiler may cache library files; do not omit their snapshot checks.
        observe(sf.fileName);
        if (read(sf.fileName) !== sf.text) {
            // TypeScript strips a leading BOM from source text.
            const actual = read(sf.fileName);
            if (typeof actual !== 'string' || actual.replace(/^\uFEFF/, '') !== sf.text)
                throw new Error('Compiler input changed: ' + sf.fileName);
        }
        if (!sf.isDeclarationFile && !proj.sources.includes(slash(path.relative(proj.baseDir, sf.fileName))))
            throw new Error('Unexpected non-declaration compiler input: ' + sf.fileName);
    }
    const products = new Map<string, GeneratedProduct>();
    let buildInfo: string | undefined;
    const emitted = builder.emit(undefined, (name, code, bom, _onError, sourceFiles) => {
        if (!bom && !sourceFiles && path.resolve(name) === path.resolve(buildInfoPath)) {
            buildInfo = code;
            return;
        }
        if (bom || !sourceFiles || sourceFiles.length !== 1)
            throw new Error('Unexpected Node emit shape: ' + name);
        const rel = slash(path.relative(proj.baseDir, sourceFiles[0]!.fileName));
        const source = proj.outPrefix + rel;
        const output = toJsOutput(source);
        if (!proj.sources.includes(rel) || path.resolve(name) !== path.join(proj.cacheDir, toJsOutput(rel)) ||
            !outputs.includes(output) || products.has(output))
            throw new Error('Unexpected or duplicate Node output: ' + name);
        const bytes = marker(source, code);
        new vm.Script(bytes, { filename: output });
        products.set(output, { source, output, bytes });
    });
    fail(emitted.diagnostics);
    const fresh = products.size;
    if (cache) {
        // The files TypeScript did not emit again: their text is that of the same file version.
        for (const rel of proj.sources) {
            const source = proj.outPrefix + rel, output = toJsOutput(source);
            if (products.has(output)) continue;
            const bytes = cache.outputs[output];
            if (typeof bytes !== 'string') {
                console.warn(proj.owner + ': build cache has no ' + output + '; building the project in full');
                return buildProject(ts, proj, inventory, tools, { ...opts, scope: 'all', changed: undefined });
            }
            products.set(output, { source, output, bytes });
        }
    }
    if (emitted.emitSkipped || !sameSet([...products.keys()], outputs))
        throw new Error('Incomplete Node generator emission');
    const list = outputs.map(p => {
        const prod = products.get(p);
        if (!prod) throw new Error('Missing generated Node product: ' + p);
        return prod;
    });
    const state = buildInfo ?? cache?.buildInfo;
    if (cacheFile && state !== undefined && (fresh || !cache || buildInfo !== undefined))
        writeNodeCache(cacheFile, { version: 1, key, buildInfo: state, outputs: Object.fromEntries(list.map(p => [p.output, p.bytes])) });
    return { products: list, before, mode: cache ? 'incremental' : 'full', emitted: fresh };
}
/* A path observed by several projects keeps one hash: a change between projects stops before publication. */
function mergeSnapshots<K, V>(target: Map<K, V>, incoming: ReadonlyMap<K, V>): void {
    for (const [k, v] of incoming) {
        if (target.has(k) && !Object.is(target.get(k), v))
            throw Error('Input changed between generator projects: ' + String(k));
    }
    for (const [k, v] of incoming) target.set(k, v);
}
/* the rows the Node --write records in the hash ledger (developers/tools/build-typescript.ts LEDGER), without hashes */
function nodeLedgerEntries(projects: readonly NodeTsProject[] = PROJECTS): Array<{ builder: 'node'; owner: string; source: string; output: string }> {
    return projects.flatMap(proj => proj.sources.map(rel => ({
        builder: 'node' as const, owner: proj.owner, source: proj.outPrefix + rel, output: proj.outPrefix + toJsOutput(rel)
    })));
}
/* the ledger after this build: a row per Node product, the classic rows as they are */
function nodeLedgerProduct(products: readonly GeneratedProduct[]): GeneratedProduct {
    const outputs = new Map(products.map(p => [p.output, p.bytes]));
    const entries = nodeLedgerEntries();
    const sources = new Map(entries.map(e => [e.source, fs.readFileSync(path.join(ROOT, e.source), 'utf8')]));
    return classic.ledgerProduct('node', classic.hashLedgerEntries(entries, sources, outputs));
}
/* products: the compiled outputs; stale: the inventories whose text changes (written by --write) */
function build(ts: TsCompiler, tools: Toolchain | null = null, opts: NodeBuildOptions = {}): {
    products: GeneratedProduct[]; stale: GeneratedProduct[]; before: Map<string, string | null>; modes: string[];
} {
    const modes: string[] = [];
    const products: GeneratedProduct[] = [];
    const before = new Map<string, string | null>();
    const outputs = new Set<string>();
    const inv = inventories();
    mergeSnapshots(before, inv.seen);
    const ledger = path.join(ROOT, classic.LEDGER);
    mergeSnapshots(before, new Map([[ledger, hash(ledger)]]));
    const stale: GeneratedProduct[] = [];
    for (const [file, text] of inv.texts) {
        if (fs.readFileSync(file, 'utf8') === text) continue;
        const rel = slash(path.relative(ROOT, file));
        stale.push({ source: rel, output: rel, bytes: text });
    }
    for (const proj of PROJECTS) {
        const res = buildProject(ts, proj, inv.texts, tools, opts);
        modes.push(proj.owner.replace(/^native-typescript-/, '') + ' ' + res.mode + (res.mode === 'incremental' ? ' (' + res.emitted + ' emitted)' : ''));
        mergeSnapshots(before, res.before);
        for (const product of res.products) {
            if (outputs.has(product.output))
                throw Error('Duplicate Node publication output: ' + product.output);
            outputs.add(product.output);
            products.push(product);
        }
    }
    return { products, stale, before, modes };
}
function main(argv: string[]): void {
    const extra = argv.slice(1);
    if (!['--check', '--write'].includes(argv[0]!) || !(extra.length === 0 || (extra.length === 1 && extra[0] === '--all') ||
        (argv[0] === '--write' && extra.length === 2 && extra[0] === '--changed')))
        throw new Error('Usage: build-node-typescript.js --check [--all] | --write [--all | --changed <git-ref>]');
    const tools = toolchain();
    if ('hint' in tools) {
        console.error(tools.hint);
        process.exitCode = 1;
        return;
    }
    const ts = classic.loadCompiler();
    const opts: NodeBuildOptions = extra[0] === '--all' ? { scope: 'all' }
        : extra[0] === '--changed' ? { changed: { ref: extra[1]!, paths: classic.changedSince(extra[1]!) } } : {};
    const { products, stale: inventory, before, modes } = build(ts, tools, opts);
    const ledger = nodeLedgerProduct(products);
    classic.assertSameSnapshot(before, new Map([...before.keys()].map(p => [p, hash(p)])));
    if (argv[0] === '--write') {
        classic.publishProducts([...products, ...inventory, ledger], before);
        if (inventory.length) console.log('Node source inventories updated: ' + inventory.map(p => p.output).join(', '));
    } else {
        const stale = [...products, ledger].filter(p => {
            const file = path.join(ROOT, p.output);
            return !fs.existsSync(file) || !fs.readFileSync(file).equals(Buffer.from(p.bytes, 'utf8'));
        });
        if (stale.length) throw new Error('Stale Node outputs: ' + stale.map(p => p.output).join(', '));
        if (inventory.length)
            throw new Error('Stale Node source inventories (run --write): ' + inventory.map(p => p.output).join(', '));
        classic.assertSameSnapshot(before, new Map([...before.keys()].map(p => [p, hash(p)])));
    }
    console.log('Node TypeScript ' + argv[0] + ' ok: ' + products.length + ' CommonJS scripts (' + modes.join(', ') + ')');
}
const api = { PROJECTS, build, buildProject, mergeSnapshots, validateConfig, validateOwners, sameSet, marker, SOURCES, OUTPUTS, main,
    globSources, inGlobDomain, validateGlobs, syncList, syncConfigText, syncFixtureText, toolchain, nodeLedgerEntries };
Object.assign(module.exports, api);
if (require.main === module) {
    try { main(process.argv.slice(2)); }
    catch (e: unknown) { console.error(e instanceof Error ? e.message : String(e)); process.exitCode = 1; }
}
export = api;
