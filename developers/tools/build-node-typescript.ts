#!/usr/bin/env node
'use strict';
// Node CommonJS scripts (developer tooling and Node bot server scripts).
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
    readonly extraTracked: readonly string[];
    /* Classic browser scripts: every source must stay a script (no import/export), emitted without a module wrapper. */
    readonly classicScripts?: true;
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
            'loader/build.ts', 'loader-build.ts', 'i18n/lib.ts',
            'i18n/extension.ts', 'skins/build-registry.ts',
            'i18n/build.ts', 'i18n/add.ts', 'i18n/todo.ts', 'i18n/merge.ts',
            'i18n/convert.ts', 'i18n/html-extract.ts', 'i18n/scan.ts',
            'bots-zip.ts', 'extension-zip.ts', 'knowledge-mcp.cts',
            'tools/build-node-typescript.ts', 'tools/build-typescript.ts', 'tools/publish-snapshot.ts',
            'tools/changelog-releases.ts', 'tools/concat_mod.ts',
            'tools/gen-settings-types.ts', 'tools/mb-tab-trace.ts', 'tools/typecheck.ts', 'tools/verify.ts',
            'tools/architecture-inventory.ts',
            'tools/engineering-coverage.cts',
            'tools/knowledge/knowledge-mcp.cts',
            'tools/packaging/bots-zip.ts', 'tools/packaging/extension-zip.ts',
            'tools/site/editorial-news.ts',
            'website/build-hotkey-knowledge.cts', 'website/build-public-icons.cts',
            'website/build-public-versions.cts', 'website/build-setting-knowledge.cts',
            'audit/audit.ts', 'audit/deletion-guard.ts', 'audit/duplicates.ts', 'audit/html-execution.ts',
            'audit/inventory.ts', 'audit/network.ts', 'audit/perceptual.ts',
            'audit/reachability.ts', 'audit/references.ts',
            'bench/calibbench.ts', 'bench/mbframe.ts', 'bench/netbench.ts',
            'bench/pixi-mesh.ts'
        ]),
        extraTracked: Object.freeze([])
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
        extraTracked: Object.freeze(['types/node-bots.d.ts', 'tsconfig.bots.json'])
    },
    {
        owner: 'native-typescript-tests',
        config: path.join(DEV, 'tsconfig.tests.json'),
        baseDir: path.join(DEV, 'tests'),
        cacheDir: path.join(DEV, 'node_modules/.cache/lm-tests-emit'),
        outPrefix: 'developers/tests/',
        lib: Object.freeze(['lib.es2022.d.ts']),
        types: Object.freeze(['node']),
        sources: Object.freeze([
            'a11ypoll.ts', 'agarloader.ts', 'anpoll.ts',
            'bot-update-check.test.cts', 'boundaries.ts', 'ccremoved.ts', 'change-inventory.ts', 'index-evidence.ts', 'process-supervision.ts',
            'crlf.ts', 'duplication.ts', 'generated.ts',
            'globals.ts', 'loadernotice.ts', 'loadorder.ts',
            'nopresence.ts', 'notifpoll.ts', 'public-media.test.cts',
            'public-server-status.test.cts', 'public-theme.test.cts', 'test-entrypoints.test.cts', 'public-url-contract.ts',
            'publicapi.ts', 'repo-integrity.ts', 'run.ts',
            'smoke.ts', 'unsafetypes.ts',
            'bench-dense.ts', 'claimremind.ts', 'copytools.ts',
            'debugreport.ts', 'dyinglightassets.ts', 'editorial-news.ts',
            'fixtures/record-differential.ts', 'frametime.ts', 'gameovershare.ts',
            'helperowners.ts', 'hotkeysrestore.ts', 'hudhide.ts',
            'hudscale.ts', 'linesplit.ts', 'massformat.ts',
            'menufit.ts', 'minimaprows.ts', 'mobileeditor.ts',
            'mobilestatsping.ts', 'playgate.ts', 'replaywindow.ts',
            'spawnburst.ts', 'specialskins.ts', 'voicechat.ts',
            'x16sound.ts', 'zoomlevels.ts',
            'cellcolors.ts', 'dlphones.ts', 'glbatch.ts',
            'menuhudtaps.ts', 'skinbanks.ts', 'skinqueue.ts',
            'agartool.ts', 'animskins.ts', 'auditmedia.ts',
            'cloudsettings.ts', 'deadhotkeys.ts', 'discovery.ts',
            'dlfx.ts', 'dlreplay.ts', 'economypanel.ts',
            'elidentity.ts', 'fullmapgpu.ts', 'gamepad.ts',
            'gridclear.ts', 'jellycadence.ts', 'leagues.ts',
            'legacypremium.ts', 'libguard.ts', 'mainflush.ts',
            'mboffscreen.ts', 'minimaptrail.ts', 'phonejoystick.ts',
            'playerkeys.ts', 'potionquest.ts', 'replaydl.ts',
            'replayload.ts', 'replaymemory.ts',
            'replayviews.ts', 'scantrick.ts', 'serverlist.ts', 'settingsmerge.ts',
            'skintoggles.ts', 'smalltools.ts', 'themebridge.ts', 'themepreview.ts',
            'themeworkshop.ts', 'timealive.ts', 'toolstab.ts', 'viewbounds.ts',
            'deathrecap.ts', 'hotkeysautosave.ts', 'hotpaths.ts', 'knowledge-assistant.ts',
            'mapborder.ts', 'mbring.ts', 'splitmacros.ts', 'teamskins.ts',
            'themesettings.ts', 'videoskins.ts', 'waves.ts', 'winstack.ts',
            'bench.ts', 'gltextstate.ts', 'hudhelpers.ts', 'notifications.ts',
            'plugins.ts', 'skincache.ts', 'soak.ts', 'teamscale.ts', 'textskin.ts',
            'analytics.ts', 'cellindex.ts', 'cellparsers.ts', 'clickfollow.ts',
            'dlthreat.ts', 'hudeditor.ts', 'practice.ts', 'privatepackets.ts',
            'chatunnamed.ts', 'fullmaptwin.ts', 'i18n.ts', 'jelly.ts',
            'legacyextras.ts', 'malformed.ts', 'nativeproto.ts', 'weightcamera.ts',
            'debugviewports.ts', 'director.ts', 'importlive.ts', 'lbbots.ts',
            'packets.ts', 'renderbatch.ts', 'sendbounds.ts', 'shortcutrows.ts',
            'skinresolver.ts',
            'dyinglightdirector.ts', 'ghostbench.ts', 'phoneextras.ts',
            'loader-contract.ts', 'mbswap.ts', 'mbtabtrace.ts', 'mbtwin.ts', 'mergetimer.ts', 'lcarchive.ts', 'profiles.ts', 'settings.ts', 'spectcoords.ts',
            'extension.ts', 'fullmapfood.ts', 'fullmaplifecycle.ts', 'replaystudio.ts', 'shopentry.ts',
            'bots.ts', 'mbdeath.ts', 'reconnect.ts', 'overlayfx.ts', 'pixiscene.ts', 'pixibackend.ts', 'ingamespect.ts',
            'lib/bench-client.ts', 'lib/differential.ts', 'lib/fakedom.ts',
            'lib/host-helpers.ts', 'lib/i18n-env.ts', 'lib/jsscan.ts',
            'lib/lifecycle-cover.ts', 'lib/mbaction.ts', 'lib/mbplayers.ts',
            'lib/nopresence.ts', 'lib/offline.ts', 'lib/senpa-world.ts',
            'lib/skinres-env.ts', 'lib/source-ast.ts', 'lib/source-paths.ts',
            'lib/testchrome.ts', 'lib/vm-global.ts',
            'fixtures/expanding-land-fixture.ts',
            'lib/expanding-land-browser-runner.ts',
            'lib/expanding-land-loopback.ts', 'lib/expanding-land-wire-codec.ts',
            'lib/expanding-land-wire-runner.ts', 'lib/process-supervision.ts',
            'lib/unsafe-inventory.ts', 'lib/generated-plan.ts', 'lib/inline-owner.ts', 'lib/inline-fixture.ts',
            'lib/test-entrypoints.ts'
        ]),
        extraTracked: Object.freeze(['tsconfig.tests.json'])
    },
    {
        /* The archived Legend Clan server's player registry (quarantine/server-side/server-side/lc/node). */
        owner: 'native-typescript-lc-node',
        config: path.join(DEV, 'tsconfig.lc-node.json'),
        baseDir: path.join(ROOT, 'quarantine/server-side/server-side/lc/node'),
        cacheDir: path.join(DEV, 'node_modules/.cache/lm-lc-node-emit'),
        outPrefix: 'quarantine/server-side/server-side/lc/node/',
        lib: Object.freeze(['lib.es2020.d.ts']),
        types: Object.freeze(['node']),
        sources: Object.freeze(['modules/players.ts']),
        extraTracked: Object.freeze(['tsconfig.lc-node.json'])
    },
    {
        /* Archived Legend Clan classic scripts (Manifest V2 extension background page, web client); isolated from the
           live extension and engine globals: DOM and ES2020 only, no Node types. */
        owner: 'native-typescript-lc-classic',
        config: path.join(DEV, 'tsconfig.lc-classic.json'),
        baseDir: path.join(ROOT, 'quarantine/server-side/server-side/lc'),
        cacheDir: path.join(DEV, 'node_modules/.cache/lm-lc-classic-emit'),
        outPrefix: 'quarantine/server-side/server-side/lc/',
        lib: Object.freeze(['lib.es2020.d.ts', 'lib.dom.d.ts']),
        types: Object.freeze([]),
        sources: Object.freeze(['chrome/background.ts', 'web/client.ts']),
        extraTracked: Object.freeze(['tsconfig.lc-classic.json']),
        classicScripts: true
    }
]);
const SOURCES = PROJECTS[0].sources;
const OUTPUTS = SOURCES.map(rel => 'developers/' + toJsOutput(rel));

function sameSet(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && new Set(a).size === a.length &&
        new Set(b).size === b.length && a.every(x => b.includes(x));
}
function projectOutputs(proj: NodeTsProject): string[] {
    return proj.sources.map(rel => proj.outPrefix + toJsOutput(rel));
}
function validateConfig(ts: TsCompiler, parsed: import('typescript').ParsedCommandLine, proj: NodeTsProject = PROJECTS[0]): void {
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
        o.skipLibCheck !== false || o.allowJs !== false || o.checkJs !== false || !o.noEmitOnError ||
        o.noEmit || o.declaration || o.declarationMap || o.sourceMap || o.inlineSourceMap ||
        o.incremental || o.composite || o.outFile || o.paths || o.plugins ||
        o.newLine !== ts.NewLineKind.LineFeed ||
        !sameSet(o.types || [], proj.types) ||
        !sameSet(o.lib || [], proj.lib) ||
        strictFlags.some(k => o[k] === false))
        throw new Error('Unexpected or weakened Node compiler options');
    if (parsed.projectReferences && parsed.projectReferences.length)
        throw new Error('Node generator project must not reference another project');
}
function validateOwners(fixture: GeneratedFixture, globMatcher: GlobMatcher, proj: NodeTsProject = PROJECTS[0]): void {
    const outputs = projectOutputs(proj);
    const owners = fixture.generators.filter(g => g.id === proj.owner);
    if (owners.length !== 1 || !sameSet(owners[0].outputs, outputs))
        throw new Error('Node generator output ownership missing or inconsistent');
    for (const source of proj.sources) {
        if (!owners[0].inputs.includes(proj.outPrefix + source))
            throw new Error('Missing Node generator input: ' + source);
    }
    for (const other of fixture.generators) {
        if (other === owners[0]) continue;
        const matches = globMatcher(other.outputs);
        for (const out of outputs)
            if (matches(out)) throw new Error('Conflicting output owner: ' + out + ' / ' + other.id);
    }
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
function buildProject(ts: TsCompiler, proj: NodeTsProject): { products: GeneratedProduct[]; before: Map<string, string | null> } {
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
        const value = ts.sys.readFile(file);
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
    const fixtureText = read(path.join(DEV, 'tests/fixtures/generated.json'));
    if (typeof fixtureText !== 'string') throw new Error('Missing tests/fixtures/generated.json');
    const fixture = JSON.parse(fixtureText) as GeneratedFixture;
    const inv = require('../audit/inventory') as { globMatcher: GlobMatcher };
    validateOwners(fixture, inv.globMatcher, proj);
    const host = ts.createCompilerHost(parsed.options);
    host.readFile = read;
    const program = ts.createProgram(parsed.fileNames, parsed.options, host);
    fail(ts.getPreEmitDiagnostics(program));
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
        if (proj.classicScripts && !sf.isDeclarationFile && ts.isExternalModule(sf))
            throw new Error('Classic script source must not be a module: ' + sf.fileName);
    }
    const products = new Map<string, GeneratedProduct>();
    const emitted = program.emit(undefined, (name, code, bom, _onError, sourceFiles) => {
        if (bom || !sourceFiles || sourceFiles.length !== 1)
            throw new Error('Unexpected Node emit shape: ' + name);
        const rel = slash(path.relative(proj.baseDir, sourceFiles[0].fileName));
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
    if (emitted.emitSkipped || !sameSet([...products.keys()], outputs))
        throw new Error('Incomplete Node generator emission');
    return {
        products: outputs.map(p => {
            const prod = products.get(p);
            if (!prod) throw new Error('Missing generated Node product: ' + p);
            return prod;
        }),
        before
    };
}
/* A path observed by several projects keeps one hash: a change between projects stops before publication. */
function mergeSnapshots<K, V>(target: Map<K, V>, incoming: ReadonlyMap<K, V>): void {
    for (const [k, v] of incoming) {
        if (target.has(k) && !Object.is(target.get(k), v))
            throw Error('Input changed between generator projects: ' + String(k));
    }
    for (const [k, v] of incoming) target.set(k, v);
}
function build(ts: TsCompiler): { products: GeneratedProduct[]; before: Map<string, string | null> } {
    const products: GeneratedProduct[] = [];
    const before = new Map<string, string | null>();
    const outputs = new Set<string>();
    for (const proj of PROJECTS) {
        const res = buildProject(ts, proj);
        mergeSnapshots(before, res.before);
        for (const product of res.products) {
            if (outputs.has(product.output))
                throw Error('Duplicate Node publication output: ' + product.output);
            outputs.add(product.output);
            products.push(product);
        }
    }
    return { products, before };
}
function main(argv: string[]): void {
    if (argv.length !== 1 || !['--check', '--write'].includes(argv[0]))
        throw new Error('Usage: build-node-typescript.js --check | --write');
    const ts = classic.loadCompiler();
    const { products, before } = build(ts);
    classic.assertSameSnapshot(before, new Map([...before.keys()].map(p => [p, hash(p)])));
    if (argv[0] === '--write') {
        classic.publishProducts(products, before);
    } else {
        const stale = products.filter(p => {
            const file = path.join(ROOT, p.output);
            return !fs.existsSync(file) || !fs.readFileSync(file).equals(Buffer.from(p.bytes, 'utf8'));
        });
        if (stale.length) throw new Error('Stale Node outputs: ' + stale.map(p => p.output).join(', '));
        classic.assertSameSnapshot(before, new Map([...before.keys()].map(p => [p, hash(p)])));
    }
    console.log('Node TypeScript ' + argv[0] + ' ok: ' + products.length + ' CommonJS scripts');
}
const api = { PROJECTS, build, buildProject, mergeSnapshots, validateConfig, validateOwners, sameSet, marker, SOURCES, OUTPUTS, main };
Object.assign(module.exports, api);
if (require.main === module) {
    try { main(process.argv.slice(2)); }
    catch (e: unknown) { console.error(e instanceof Error ? e.message : String(e)); process.exitCode = 1; }
}
export = api;
