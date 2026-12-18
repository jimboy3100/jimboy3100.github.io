#!/usr/bin/env node
'use strict';
/* Phase 1: emit classic browser scripts at their original public paths. */
import fs = require('node:fs');
import path = require('node:path');
import cp = require('node:child_process');
import vm = require('node:vm');
import crypto = require('node:crypto');
import zlib = require('node:zlib');
import publication = require('./publish-snapshot');

const DEV = path.resolve(__dirname, '..');
const ROOT = path.resolve(DEV, '..');
const MANIFEST = path.join(DEV, 'typescript.sources.json');

type TsCompiler = typeof import('typescript');
interface SourceRow {
    source: string;
    output: string;
    /* true: an explicit module source (export/import type), emitted as one classic script (compileExplicitModule) */
    module?: true;
}
interface BuiltProduct extends SourceRow {
    bytes: string;
}
interface ManifestFile {
    version: number;
    sources: SourceRow[];
}
interface GeneratorEntry {
    id: string;
    outputs: string[];
    inputs: string[];
}
interface InlineClassicRegion {
    output: string;
    source: string;
    scriptOutput: string;
    start: string;
    end: string;
    opening: string;
}
interface InlineRegionGroup {
    id: string;
    regions: readonly InlineClassicRegion[];
}
interface GeneratedFixture {
    generators: GeneratorEntry[];
}
interface CheckConfigFile {
    files: string[];
    compilerOptions: {
        strict?: boolean;
        noEmit?: boolean;
        allowJs?: boolean;
        checkJs?: boolean;
    };
}
type TypecheckMod = typeof import('./typecheck');
type LoaderBuildMod = typeof import('../loader/build');
type GlobMatcher = (list: string[]) => (p: string) => unknown;

const FORMAT_ONLY_APPROVED = new Set<string>([
    'LMexpress/engine/core/render/render-pixi-init.js',
    'LMexpress/modules/discovery.js',
    'LMexpress/modules/theme/theme-sync.js',
    'LMexpress/modules/boot/event-bindings.js',
    'LMexpress/modules/gamepad-ui.js',
    'LMexpress/modules/economy/challenges.js',
    'LMexpress/modules/economy/rewards.js',
    'LMexpress/engine/skinresolver.js',
    'LMexpress/modules/i18n/i18n-bridge.js',
    'LMexpress/modules/notifications.js',
    'LMexpress/modules/settings/settings-io.js',
    'LMexpress/modules/hudeditor.js',
    'LMexpress/engine/core/multibox/mb-food-dedup.js',
    'LMexpress/engine/core/world/profiler.js',
    'LMexpress/engine/gamepad.js',
    'LMexpress/modules/hudeditor-ui.js',
    'LMexpress/modules/server/snez-api.js',
    'LMexpress/modules/shop/skin-grid-helpers.js',
    'LMexpress/modules/accessibility.js',
    'LMexpress/modules/winstack.js',
    'LMexpress/modules/director.js',
    'LMexpress/utils/dyinglight.js',
    'LMexpress/modules/smalltools.js',
    'LMexpress/modules/agartool.js',
    'LMexpress/modules/practice.js',
    'LMexpress/modules/themeworkshop.js',
    'LMexpress/engine/core/rooms/private-rooms.js',
    'LMexpress/engine/core/stats/history-badges.js',
    'LMexpress/modules/analytics.js',
    'LMexpress/modules/leagues/leagues-views.js',
    'LMmobile/LMmobile-editor.js',
    'LMexpress/modules/replaystudio.js',
    'LMexpress/engine/core/agar-config/agar-auth.js',
    'LMexpress/engine/core/app/app-chat-upload.js',
    'LMexpress/engine/core/app/app-skins.js',
    'LMexpress/engine/core/boot/core-init.js',
    'LMexpress/engine/core/boot/runtime-globals.js',
    'LMexpress/engine/core/input/input-handlers.js',
    'LMexpress/engine/core/replay/replay-runtime.js',
    'LMexpress/engine/core/world/economy-handlers.js',
    'LMexpress/engine/core/world/ws-client.js',
    'LMexpress/engine/spect.js',
    'LMexpress/utils/rotating500images.js',
    'LMexpress/modules/deathrecap.js',
    'LMexpress/modules/lab.js',
    'LMexpress/modules/plugins.js',
    'LMmobile/LMmobile.js',
    'LMexpress/modules/practice-sim.js',
    'LMexpress/engine/quadtree.js',
    'LMexpress/utils/foggy.js',
    'LMexpress/engine/core/boot/lib-guard.js',
    'LMexpress/engine/core/world/cell-model.js',
    'LMexpress/engine/core/agar-config/agar-actions.js'
]);

function loadCompiler(): TsCompiler {
    const pkg = JSON.parse(fs.readFileSync(path.join(DEV, 'package.json'), 'utf8')) as { devDependencies: { typescript: string } };
    const want = pkg.devDependencies.typescript;
    const found: string[] = [];
    function fromPackage(packageFile: string): TsCompiler | null {
        try {
            const p = JSON.parse(fs.readFileSync(packageFile, 'utf8')) as { version: string };
            if (p.version !== want) {
                found.push(p.version + ' at ' + packageFile);
                return null;
            }
            const compiler = require(path.join(path.dirname(packageFile), 'lib', 'typescript.js')) as TsCompiler;
            if (compiler.version !== want) throw new Error('compiler/package version mismatch');
            return compiler;
        } catch (e: unknown) {
            found.push(packageFile + ': ' + (e instanceof Error ? e.message : String(e)));
            return null;
        }
    }
    function localPackage(from: string): string | null {
        try { return require.resolve('typescript/package.json', { paths: [from] }); }
        catch (_) { return null; }
    }
    let p = localPackage(DEV);
    let compiler = p ? fromPackage(p) : null;
    if (compiler) return compiler;

    // Reuse existing worktree/absolute tsc resolver rather than duplicating Git discovery.
    const resolved = (require('./typecheck.js') as TypecheckMod).findTsc();
    const entry = resolved.tsc && resolved.tsc.pre[0];
    if (entry && path.isAbsolute(entry)) {
        p = path.join(path.dirname(entry), '..', 'package.json');
        compiler = fromPackage(p);
        if (compiler) return compiler;
    }
    // Existing checker also accepts global tsc. Resolve its standard npm package.
    // Fixed command, no interpolation of repository paths or user arguments.
    try {
        const globalRoot = cp.execSync('npm root -g', {
            cwd: DEV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
            timeout: 10000
        }).trim();
        if (path.isAbsolute(globalRoot)) {
            compiler = fromPackage(path.join(globalRoot, 'typescript', 'package.json'));
            if (compiler) return compiler;
        }
    } catch (e: unknown) { found.push('global npm: ' + (e instanceof Error ? e.message : String(e))); }
    throw new Error('TypeScript ' + want + ' JS API required; use developers/npm ci or the pinned global installation. ' + found.join('; '));
}

function manifest(): SourceRow[] {
    const data = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) as ManifestFile;
    if (data.version !== 1 || !Array.isArray(data.sources) || !data.sources.length) {
        throw new Error('Invalid or empty TypeScript source manifest');
    }
    const seen = new Set<string>();
    return data.sources.map((row) => {
        if (!row || typeof row.source !== 'string' || typeof row.output !== 'string' ||
            !(/^(?:LMexpress|LMmobile|lib|nicks|skins|themes|tools)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.ts$/.test(row.source) || /^developers\/tests\/probes\/[A-Za-z0-9_.-]+\.ts$/.test(row.source) || row.source === 'developers/i18n/runtime.ts' || row.source === 'developers/bench/pixi-mesh-page.ts' || row.source === 'developers/physics-lab/capture.ts' || row.source === 'developers/tests/lib/bench-scene.ts' || row.source === 'languages/LanguagePackHandlerExternals.ts') ||
            row.source.endsWith('.d.ts') || row.output !== row.source.replace(/\.ts$/, '.js') ||
            row.output === 'LMexpress/LMexpress.user.js' ||
            (row.module !== undefined && row.module !== true) ||
            seen.has(row.output.toLowerCase())) {
            throw new Error('Invalid, duplicate or non-sibling source/output: ' + JSON.stringify(row));
        }
        seen.add(row.output.toLowerCase());
        for (const rel of [row.source, row.output]) {
            const full = path.join(ROOT, rel);
            const parent = fs.realpathSync(path.dirname(full));
            const within = path.relative(fs.realpathSync(ROOT), parent);
            if (within === '..' || within.startsWith('..' + path.sep) || path.isAbsolute(within) ||
                (fs.existsSync(full) && fs.lstatSync(full).isSymbolicLink())) {
                throw new Error('Unsafe path: ' + rel);
            }
        }
        return row;
    });
}

function failDiagnostics(ts: TsCompiler, diagnostics: readonly import('typescript').Diagnostic[] | undefined, label: string): void {
    const errors = (diagnostics || []).filter(d => d.category === ts.DiagnosticCategory.Error);
    if (errors.length) {
        const host: import('typescript').FormatDiagnosticsHost = { getCanonicalFileName: x => x, getCurrentDirectory: () => ROOT, getNewLine: () => '\n' };
        throw new Error(label + '\n' + ts.formatDiagnosticsWithColorAndContext(errors, host));
    }
}

/* the sources the manifest marks "module": true (read once; compileClassic's callers pass the source path) */
let explicitModuleSet: Set<string> | null = null;
function explicitModuleSources(): Set<string> {
    if (!explicitModuleSet) {
        const data = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) as ManifestFile;
        explicitModuleSet = new Set(data.sources.filter(r => r.module === true).map(r => r.source));
    }
    return explicitModuleSet;
}

/* An explicit module source (#253 workstream G pilot, developers/REPOSITORY.md "Explicit module sources")
 * as the classic script its public URL has always served. Its export keywords and its type-only
 * imports and exports are dropped (they have no runtime meaning in one file), the rest is compiled
 * as a classic script and wrapped in one strict function, so none of its top-level names becomes a
 * global: what the page sees is only what the module's own facade assigns to window. A runtime
 * import is refused: a classic script has no loader for it (no second loader, no ESM on the page);
 * a dependency is taken through its window facade, its types with `import type`. */
function compileExplicitModule(ts: TsCompiler, sf: import('typescript').SourceFile, source: string, fileName: string): string {
    const cuts: Array<[number, number]> = [];
    const refuse = (n: import('typescript').Node, what: string): never => {
        const { line } = sf.getLineAndCharacterOfPosition(n.getStart(sf));
        throw new Error(fileName + ':' + (line + 1) + ': an explicit module source cannot have ' + what);
    };
    for (const st of sf.statements) {
        if (ts.isImportDeclaration(st)) {
            if (!st.importClause || !st.importClause.isTypeOnly) refuse(st, 'a runtime import (use import type and the window facade)');
            cuts.push([st.getStart(sf), st.end]);
        } else if (ts.isImportEqualsDeclaration(st)) {
            refuse(st, 'import = require()');
        } else if (ts.isExportDeclaration(st)) {
            if (!st.isTypeOnly) refuse(st, 'an export list (put export on the declaration)');
            cuts.push([st.getStart(sf), st.end]);
        } else if (ts.isExportAssignment(st)) {
            refuse(st, 'export = / export default');
        } else {
            const mods = ts.canHaveModifiers(st) ? ts.getModifiers(st) || [] : [];
            for (const m of mods) {
                if (m.kind === ts.SyntaxKind.DefaultKeyword) refuse(st, 'export default');
                if (m.kind === ts.SyntaxKind.ExportKeyword) {
                    let end = m.end;
                    while (end < source.length && (source[end] === ' ' || source[end] === '\t')) end++;
                    cuts.push([m.getStart(sf), end]);
                }
            }
        }
    }
    let classic = source;
    for (const [a, b] of cuts.sort((x, y) => y[0] - x[0])) classic = classic.slice(0, a) + classic.slice(b);
    const body = compileClassic(ts, classic, fileName);
    const out = ts.createSourceFile(fileName.replace(/\.ts$/, '.js'), body, ts.ScriptTarget.ES2020, true, ts.ScriptKind.JS);
    const first = out.statements[0];
    if (!first) throw new Error(fileName + ': an explicit module source without statements');
    /* the file's header comments stay above the wrapper; the first declaration's own JSDoc moves in with it */
    const lead = ts.getLeadingCommentRanges(body, first.pos) || [];
    const doc = lead.length > 1 ? lead[lead.length - 1]! : null;
    const at = doc && body.startsWith('/**', doc.pos) ? doc.pos : first.getStart(out);
    const wrapped = body.slice(0, at) + '(function () {\n\'use strict\';\n' + body.slice(at).replace(/\s*$/, '\n') + '})();\n';
    new vm.Script(wrapped, { filename: fileName.replace(/\.ts$/, '.js') });
    return wrapped;
}

function compileClassic(ts: TsCompiler, source: string, fileName: string): string {
    const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2020, true, ts.ScriptKind.TS);
    failDiagnostics(ts, (sf as import('typescript').SourceFile & { parseDiagnostics?: import('typescript').DiagnosticWithLocation[] }).parseDiagnostics, fileName);
    if (ts.isExternalModule(sf)) {
        if (!explicitModuleSources().has(fileName)) throw new Error(fileName + ': phase 1 requires a classic script (no imports/exports); an explicit module source is marked "module": true in developers/typescript.sources.json');
        return compileExplicitModule(ts, sf, source, fileName);
    }
    function visit(n: import('typescript').Node): void {
        if (ts.isEnumDeclaration(n) || ts.isModuleDeclaration(n) ||
            (ts.isParameter(n) && ts.isParameterPropertyDeclaration(n, n.parent))) {
            throw new Error(fileName + ': phase 1 disallows new runtime-emitting TypeScript constructs');
        }
        ts.forEachChild(n, visit);
    }
    visit(sf);
    const result = ts.transpileModule(source, {
        fileName,
        reportDiagnostics: true,
        compilerOptions: {
            target: ts.ScriptTarget.ES2020,
            module: ts.ModuleKind.None,
            moduleDetection: ts.ModuleDetectionKind.Legacy,
            alwaysStrict: false, // do not add a new script-wide directive
            useDefineForClassFields: false, // no class migration in pilot
            removeComments: false,
            sourceMap: false,
            declaration: false,
            newLine: ts.NewLineKind.LineFeed,
            noEmit: false
        }
    });
    failDiagnostics(ts, result.diagnostics, fileName);
    const output = result.outputText;
    // Classic-script parser, not a CommonJS/module wrapper.
    new vm.Script(output, { filename: fileName.replace(/\.ts$/, '.js') });
    return output;
}

function canonicalJs(ts: TsCompiler, source: string, name: string): string {
    const sf = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    failDiagnostics(ts, (sf as import('typescript').SourceFile & { parseDiagnostics?: import('typescript').DiagnosticWithLocation[] }).parseDiagnostics, name);
    return ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed }).printFile(sf);
}

function jsSyntaxSignature(ts: TsCompiler, source: string): string {
    const sf = ts.createSourceFile('parity.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    const parsed = sf as import('typescript').SourceFile & { parseDiagnostics: import('typescript').DiagnosticWithLocation[] };
    if (parsed.parseDiagnostics.length) throw new Error('JS parse error');
    const parts: (number | string)[] = [];
    function walk(n: import('typescript').Node): void {
        if (ts.isJSDoc(n)) return;
        const children = n.getChildren(sf).filter(c => !ts.isJSDoc(c));
        parts.push(n.kind);
        if (children.length) {
            parts.push('[');
            for (const child of children) walk(child);
            parts.push(']');
        } else {
            parts.push(n.getText(sf));
        }
    }
    walk(sf);
    return JSON.stringify(parts);
}

function verifyExecutableParity(ts: TsCompiler, old: string, emitted: string, output: string): 'printer' | 'syntax' {
    if (canonicalJs(ts, old, output) === canonicalJs(ts, emitted, output)) {
        return 'printer';
    }
    if (FORMAT_ONLY_APPROVED.has(output) &&
        jsSyntaxSignature(ts, old) === jsSyntaxSignature(ts, emitted)) {
        return 'syntax';
    }
    throw new Error('Executable parity differs: ' + output);
}

function classicSourceProject(source: string): 'browser-probes' | 'native-typescript-classic' {
    return source.startsWith('developers/tests/probes/')
        ? 'browser-probes' : 'native-typescript-classic';
}

/* a browser project's tsconfig (its shape is checked where it matters: checkSourceConfig) */
function readCheckConfig(file: string): CheckConfigFile {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as CheckConfigFile;
}

function checkSourceConfig(rows: SourceRow[]): void {
    const config = readCheckConfig(path.join(DEV, 'tsconfig.check.json'));
    const files = config.files;
    const probesConfigPath = path.join(DEV, 'tsconfig.probes.json');
    // Both browser projects are mandatory (#114 AB): a missing probes project fails, it is never skipped.
    const probesConfig = readCheckConfig(probesConfigPath);
    const probesFiles = probesConfig.files;
    const checkOpts = (cfg: CheckConfigFile, name: string): void => {
        if (!Array.isArray(cfg.files) || new Set(cfg.files).size !== cfg.files.length ||
            !cfg.compilerOptions.strict || !cfg.compilerOptions.noEmit ||
            cfg.compilerOptions.allowJs !== false || cfg.compilerOptions.checkJs !== false ||
            cfg.files.some(f => !/\.tsx?$/.test(f))) {
            throw new Error('Unexpected or weakened typecheck config: ' + name);
        }
    };
    checkOpts(config, 'tsconfig.check.json');
    checkOpts(probesConfig, 'tsconfig.probes.json');
    if (!probesFiles.includes('types/lm-globals.d.ts') || !probesFiles.includes('tests/probes/probes.d.ts')) {
        throw new Error('tsconfig.probes.json must include types/lm-globals.d.ts and tests/probes/probes.d.ts');
    }
    const sourceSet = new Set(rows.map(r => path.relative(DEV, path.join(ROOT, r.source)).split(path.sep).join('/')));
    const outputSet = new Set(rows.map(r => path.relative(DEV, path.join(ROOT, r.output)).split(path.sep).join('/')));
    for (const source of sourceSet) {
        if (classicSourceProject(path.posix.normalize('developers/' + source)) === 'browser-probes') {
            if (!probesFiles.includes(source)) throw new Error('unchecked probe source: ' + source);
            if (files.includes(source)) throw new Error('probe source belongs only in tsconfig.probes.json: ' + source);
        } else {
            if (!files.includes(source)) throw new Error('unchecked native source: ' + source);
            if (probesFiles.includes(source)) throw new Error('classic source belongs only in tsconfig.check.json: ' + source);
        }
    }
    for (const out of outputSet) if (files.includes(out) || probesFiles.includes(out)) throw new Error('double-checking generated output: ' + out);
    for (const f of files) {
        if ((/^\.\.\/(?:LMexpress|LMmobile|lib|nicks|skins|themes|tools)\/.*\.ts$/.test(f) || f === 'i18n/runtime.ts' || f === 'bench/pixi-mesh-page.ts' || f === 'physics-lab/capture.ts' || f === 'tests/lib/bench-scene.ts') && !f.endsWith('.d.ts') && !sourceSet.has(f)) {
            throw new Error('native classic source missing from manifest: ' + f);
        }
    }
    for (const f of probesFiles) {
        if (/^tests\/probes\/.*\.ts$/.test(f) && !f.endsWith('.d.ts') && !sourceSet.has(f)) {
            throw new Error('native probe source missing from manifest: ' + f);
        }
    }
    const fixture = JSON.parse(fs.readFileSync(path.join(DEV, 'tests/fixtures/generated.json'), 'utf8')) as GeneratedFixture;
    const generators = fixture.generators.filter(g => g.id === 'native-typescript-classic');
    if (generators.length !== 1) throw new Error('one native TS generator entry required');
    const g = generators[0]!;
    const expected = rows.map(r => r.output).sort();
    if (JSON.stringify([...g.outputs].sort()) !== JSON.stringify(expected)) {
        throw new Error('generated.json outputs do not match TS manifest');
    }
    const { globMatcher } = require('../audit/inventory') as { globMatcher: GlobMatcher };
    const inputSet = new Set(g.inputs);
    const otherMatchers = fixture.generators.filter(other => other !== g)
        .map(other => ({ id: other.id, matches: globMatcher(other.outputs) }));
    for (const row of rows) {
        if (!inputSet.has(row.source)) throw new Error('generator input missing: ' + row.source);
        for (const other of otherMatchers) {
            if (other.matches(row.output)) throw new Error('output belongs to existing generator: ' + row.output + ' / ' + other.id);
        }
    }
    validateInlineRegionGroups(rows, fixture, globMatcher);
}

function gitCommit(ref: string): string {
    // No shell; reject option-like or newline-containing refs.
    if (!/^[A-Za-z0-9._/~-]+$/.test(ref) || ref.startsWith('-')) throw new Error('Unsafe baseline ref');
    const sha = cp.execFileSync('git', ['-C', ROOT, 'rev-parse', '--verify', ref + '^{commit}'], { encoding: 'utf8' }).trim();
    if (!/^[0-9a-f]{40,64}$/.test(sha)) throw new Error('Invalid baseline commit');
    return sha;
}

function fingerprint(file: string): string | null {
    // Missing is distinguished from empty content. Do not silently skip inaccessible files.
    try {
        return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    } catch (e: unknown) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw e;
    }
}

function walkDeclarations(dir: string, out: Set<string>): void {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, ent.name);
        if (ent.isSymbolicLink()) continue;
        if (ent.isDirectory()) walkDeclarations(p, out);
        else if (ent.isFile() && /\.d\.ts$/.test(ent.name)) out.add(p);
    }
}

function buildSnapshot(rows: SourceRow[], fullVerification = false): Map<string, string | null> {
    const configFile = path.join(DEV, 'tsconfig.check.json');
    const config = readCheckConfig(configFile);
    const files = new Set<string>([
        MANIFEST, configFile,
        path.join(DEV, 'package.json'),
        path.join(DEV, 'package-lock.json'),
        path.join(DEV, 'tools/typecheck.js'),
        path.join(DEV, 'tools/typecheck.ts'),
        path.join(DEV, 'tools/gen-settings-types.js'),
        path.join(DEV, 'tools/gen-settings-types.ts'),
        path.join(DEV, 'tools/build-typescript.js'),
        path.join(DEV, 'tools/build-typescript.ts'),
        path.join(DEV, 'tools/publish-snapshot.js'),
        path.join(DEV, 'tools/publish-snapshot.ts'),
        path.join(DEV, 'tests/lib/source-ast.js'),
        path.join(DEV, 'tests/lib/source-ast.ts'),
        path.join(DEV, 'audit/inventory.js'),
        path.join(DEV, 'audit/inventory.ts'),
        path.join(DEV, 'i18n/extension.js'),
        path.join(DEV, 'i18n/lib.js'),
        path.join(DEV, 'tests/fixtures/generated.json'),
        path.join(ROOT, LEDGER),
        path.join(ROOT, SOURCE_KNOWLEDGE),
        path.join(ROOT, TS_SOURCE_MAPS),
        path.join(ROOT, '.gitattributes'),
        path.join(ROOT, 'LMexpress/engine/core/world/profiler.js'),
        path.join(ROOT, 'LMexpress/engine/core/replay/replay-runtime.js'),
        path.join(ROOT, 'LMexpress/engine/core/settings/map-settings.js')
    ]);
    if (rows.some(row => CORE_COMPOSED_OUTPUTS.includes(row.output))) {
        // Composition reads public loader templates, their exact inventory and the
        // static HTML entrypoint play.html. Protect all of them from concurrent changes.
        const loader = require('../loader/build.js') as LoaderBuildMod;
        for (const rel of [
            'developers/loader/build.js',
            'developers/loader/build.ts',
            'play.html',
            ...loader.CORE_TARGETS
        ]) files.add(path.join(ROOT, rel));
        // Inventory validates completion flags on every declared core module.
        const engineText = fs.readFileSync(path.join(ROOT, 'LMexpress/engine/ogario.v4.js'), 'utf8');
        for (const m of engineText.matchAll(/\['_lmCore_[a-z0-9_]+', '([a-z0-9_-]+\/[a-z0-9_-]+\.js)'\]/g))
            files.add(path.join(ROOT, 'LMexpress/engine/core', m[1]!));
    }
    for (const file of config.files) files.add(path.resolve(DEV, file));
    const probesConfigFile = path.join(DEV, 'tsconfig.probes.json');
    if (fs.existsSync(probesConfigFile)) {
        files.add(probesConfigFile);
        const probesCfg = readCheckConfig(probesConfigFile);
        for (const file of probesCfg.files) files.add(path.resolve(DEV, file));
    }
    if (fullVerification) {
        const tc = require('./typecheck.js') as TypecheckMod;
        for (const cfg of tc.allConfigs()) {
            files.add(cfg);
            const roots = JSON.parse(fs.readFileSync(cfg, 'utf8')) as { files?: string[] };
            for (const rel of roots.files || []) files.add(path.resolve(path.dirname(cfg), rel));
        }
    }
    walkDeclarations(path.join(DEV, 'types'), files);
    if (rows.some(row => row.output === 'LMexpress/standby-server.js')) {
        files.add(path.join(ROOT, 'LMexpress/vendor/fingerprintjs-3.4.2.min.js'));
    }
    for (const row of rows) {
        files.add(path.join(ROOT, row.source));
        files.add(path.join(ROOT, row.output)); // protect against concurrent output edits as well
    }
    for (const m of COMPATIBILITY_MIRRORS) {
        files.add(path.join(ROOT, m.to));
    }
    for (const region of activeInlineRegions(rows)) {
        files.add(path.join(ROOT, region.output));
    }
    return new Map([...files].sort().map(p => [p, fingerprint(p)]));
}

function userHeader(text: string, name: string): string {
    if (text.includes('\r') || text.charCodeAt(0) === 0xfeff) throw new Error(name + ': invalid CRLF or BOM');
    const lines = text.split('\n'), starts: number[] = [], ends: number[] = [];
    for (let i = 0; i < lines.length; i++) {
        /* trailing blanks are kept as they are (old blocks such as AgarPacketSniffer's end their lines with one) */
        const line = lines[i]!.replace(/[ \t]+$/, '');
        if (line === '// ==UserScript==') starts.push(i);
        if (line === '// ==/UserScript==') ends.push(i);
    }
    if (starts.length !== 1 || starts[0] !== 0 || ends.length !== 1 || ends[0]! < 1 || ends[0] === lines.length - 1) {
        throw new Error(name + ': invalid userscript metadata header');
    }
    return lines.slice(0, ends[0]! + 1).join('\n') + '\n';
}

function emitArtifact(row: SourceRow, source: string, code: string): string {
    if (/\/\/\s*GENERATED by\b/i.test(source.slice(0, 600))) {
        throw new Error(row.source + ': native source must not already contain generated marker');
    }
    const marker = '// GENERATED by developers/tools/build-typescript.js from ' + row.source + '\n';
    /* a userscript keeps its metadata block first (*.user.ts, and a source that starts with one) */
    if (!row.source.endsWith('.user.ts') && !source.startsWith('// ==UserScript==')) return marker + code;
    const a = userHeader(source, row.source);
    const b = userHeader(code, row.output);
    if (a !== b) throw new Error(row.output + ': userscript metadata changed during emission');
    return a + marker + code.slice(b.length);
}

// The loader generator composes marked regions. The classic emitter is their only
// final writer when the complete native ownership group is registered.
const CORE_COMPOSED_OUTPUTS = [
    'LMexpress/engine/core/loader/feature-loaders.js',
    'LMexpress/engine/ogario.v4.master.js',
    'LMexpress/LMexpress.js',
    'LMexpress/engine/ogario.v4.js',
    'LMexpress/lm_extended_ui.js'
];
function composeCoreLoaderArtifacts(ts: TsCompiler, rows: SourceRow[], products: BuiltProduct[]): BuiltProduct[] {
    const selected = rows.filter(row => CORE_COMPOSED_OUTPUTS.includes(row.output));
    if (!selected.length) return products;
    const selectedOutputs = new Set(selected.map(row => row.output));
    const loader = require('../loader/build.js') as LoaderBuildMod;
    if (typeof loader.nativeCoreOutputs !== 'function' || typeof loader.buildCore !== 'function')
        throw new Error('Install the single-writer loader generator before registering native core loaders');
    const read = artifactReader(ROOT, products);
    const owned = loader.nativeCoreOutputs(read);
    if (owned.length !== selectedOutputs.size || !owned.every(p => selectedOutputs.has(p)))
        throw new Error('Core-loader manifest ownership disagrees with compiler products');
    const composed = loader.buildCore(read);
    return products.map(product => {
        if (!selectedOutputs.has(product.output)) return product;
        const final = composed[product.output];
        if (typeof final !== 'string') throw new Error('Missing composed product: ' + product.output);
        // No runtime change may be hidden by replacing a marked region. In particular,
        // stale requiredCore arrays or stale failure logic in the TS source must fail.
        if (canonicalJs(ts, product.bytes, product.output) !== canonicalJs(ts, final, product.output) &&
            jsSyntaxSignature(ts, product.bytes) !== jsSyntaxSignature(ts, final)) {
            throw new Error('Native loader source disagrees with canonical marked regions: ' + product.output);
        }
        new vm.Script(final, { filename: product.output });
        return { ...product, bytes: final };
    });
}

function composeVendorArtifacts(products: BuiltProduct[]): BuiltProduct[] {
    const marker = '// GENERATED by developers/tools/build-typescript.js from LMexpress/standby-server.ts\n';
    const fpPath = path.join(ROOT, 'LMexpress/vendor/fingerprintjs-3.4.2.min.js');
    return products.map(product => {
        if (product.output !== 'LMexpress/standby-server.js') return product;
        if (!product.bytes.startsWith(marker)) throw new Error('Unexpected standby-server header');
        const fp = fs.readFileSync(fpPath, 'utf8').replace(/\r\n/g, '\n');
        const final = marker + fp + product.bytes.slice(marker.length);
        new vm.Script(final, { filename: product.output });
        return { ...product, bytes: final };
    });
}

/* Retire the legacy @require/@resource headers on the archived ExampleScripts sniffer mirror too (#133 R9)
 * while preserving its public URL/namespace identity. */
const AGAR_PACKET_SNIFFER_EXAMPLE_HEADER = [
    '// ==UserScript==',
    '// @name AgarPacketSniffer',
    '// @namespace agar.io',
    '// @version v2.2',
    '// @description Packet sniffer for Agar.io packets (retired)',
    '// @author StrikerJS',
    '// @match *agar.io/*',
    '// @grant none',
    '// ==/UserScript=='
].join('\n') + '\n';

/* header: a userscript copy whose address keeps its own metadata block in place of the canonical one */
interface CompatibilityMirror { readonly from: string; readonly to: string; readonly header?: string }
const COMPATIBILITY_MIRRORS: readonly CompatibilityMirror[] = [
    { from: 'LMexpress/addons/LmAddonForDelta.user.js', to: 'ExampleScripts/LmAddonForDelta.user.js' },
    { from: 'LMexpress/addons/compatibility/LMAgartool.js', to: 'ExampleScripts/LMAgartool.js' },
    { from: 'LMexpress/addons/compatibility/LMAgartool.user.js', to: 'ExampleScripts/LMAgartool.user.js' },
    { from: 'LMexpress/addons/compatibility/LMtoAgartool.js', to: 'ExampleScripts/LMtoAgartool.js' },
    { from: 'LMexpress/addons/compatibility/LMtoAgartool.user.js', to: 'ExampleScripts/LMtoAgartool.user.js' },
    { from: 'LMexpress/addons/compatibility/libLM.user.js', to: 'ExampleScripts/libLM.user.js' },
    { from: 'LMexpress/addons/compatibility/Neoprivate.js', to: 'ExampleScripts/Neoprivate.js' },
    /* the /mobile mode of the userscript before the 2026-11-29 move (1.9.1 and older) loads the add-on from here */
    { from: 'LMexpress/addons/gamepad.user.js', to: 'ExampleScripts/gamepad.user.js' },
    {
        from: 'LMexpress/addons/packet-sniffer/AgarPacketSniffer/AgarPacketSniffer.user.js',
        to: 'ExampleScripts/AgarPacketSniffer/AgarPacketSniffer.user.js',
        header: AGAR_PACKET_SNIFFER_EXAMPLE_HEADER
    }
];

// COMPATIBILITY_MIRRORS stays the sole mapping authority; coverage and tests get a read-only copy.
function compatibilityMirrorMappings(): ReadonlyArray<Readonly<CompatibilityMirror>> {
    return Object.freeze(COMPATIBILITY_MIRRORS.map(m => Object.freeze(m.header === undefined
        ? { from: m.from, to: m.to } : { from: m.from, to: m.to, header: m.header })));
}

/* the text a mirror serves: the canonical output, or with its metadata block replaced by the mirror's own */
function mirrorText(m: Readonly<CompatibilityMirror>, canonical: string): string {
    if (m.header === undefined) return canonical;
    if (userHeader(m.header + '\n', m.to) !== m.header) throw new Error(m.to + ': invalid kept metadata block');
    return m.header + canonical.slice(userHeader(canonical, m.from).length);
}

function buildMirrorProducts(products: BuiltProduct[]): BuiltProduct[] {
    const byOutput = new Map(products.map(p => [p.output, p]));
    return COMPATIBILITY_MIRRORS.map(m => {
        const base = byOutput.get(m.from);
        if (!base) throw new Error('Missing canonical output for compatibility mirror: ' + m.from);
        return { source: base.source, output: m.to, bytes: mirrorText(m, base.bytes) };
    });
}

const REDIRECT_SOURCE = 'lib/lm-public-redirects.ts';
const REDIRECT_SCRIPT = 'lib/lm-public-redirects.js';
const REDIRECT_REGIONS: readonly InlineClassicRegion[] = [
    { output: 'features.html', source: REDIRECT_SOURCE, scriptOutput: REDIRECT_SCRIPT, start: '<!-- lm-redirect:start -->', end: '<!-- lm-redirect:end -->', opening: '<script data-lm-redirect="features">' },
    { output: 'developers/index.html', source: REDIRECT_SOURCE, scriptOutput: REDIRECT_SCRIPT, start: '<!-- lm-redirect:start -->', end: '<!-- lm-redirect:end -->', opening: '<script data-lm-redirect="developers">' },
    { output: 'faq.html', source: REDIRECT_SOURCE, scriptOutput: REDIRECT_SCRIPT, start: '<!-- lm-redirect:start -->', end: '<!-- lm-redirect:end -->', opening: '<script data-lm-redirect="faq">' },
    { output: 'extras/website/index.html', source: REDIRECT_SOURCE, scriptOutput: REDIRECT_SCRIPT, start: '<!-- lm-redirect:start -->', end: '<!-- lm-redirect:end -->', opening: '<script data-lm-redirect="home">' },
    { output: 'extras/website/index2.html', source: REDIRECT_SOURCE, scriptOutput: REDIRECT_SCRIPT, start: '<!-- lm-redirect:start -->', end: '<!-- lm-redirect:end -->', opening: '<script data-lm-redirect="home">' },
    { output: 'extras/website/index3.html', source: REDIRECT_SOURCE, scriptOutput: REDIRECT_SCRIPT, start: '<!-- lm-redirect:start -->', end: '<!-- lm-redirect:end -->', opening: '<script data-lm-redirect="home">' },
    { output: 'skins/skins.html', source: REDIRECT_SOURCE, scriptOutput: REDIRECT_SCRIPT, start: '<!-- lm-redirect:start -->', end: '<!-- lm-redirect:end -->', opening: '<script data-lm-redirect="skins">' },
    { output: 'skins/skins3.html', source: REDIRECT_SOURCE, scriptOutput: REDIRECT_SCRIPT, start: '<!-- lm-redirect:start -->', end: '<!-- lm-redirect:end -->', opening: '<script data-lm-redirect="skins">' },
    { output: 'skins/skinsworking.html', source: REDIRECT_SOURCE, scriptOutput: REDIRECT_SCRIPT, start: '<!-- lm-redirect:start -->', end: '<!-- lm-redirect:end -->', opening: '<script data-lm-redirect="skins">' },
    { output: 'Lc/index.html', source: REDIRECT_SOURCE, scriptOutput: REDIRECT_SCRIPT, start: '<!-- lm-redirect:start -->', end: '<!-- lm-redirect:end -->', opening: '<script data-lm-redirect="clan">' },
    { output: 'LMexpress/privacy.html', source: REDIRECT_SOURCE, scriptOutput: REDIRECT_SCRIPT, start: '<!-- lm-redirect:start -->', end: '<!-- lm-redirect:end -->', opening: '<script data-lm-redirect="extension-privacy">' },
    /* the old game page, a redirect to play.html since 2026-12-08 */
    { output: 'LMexpress/LMexpress.html', source: REDIRECT_SOURCE, scriptOutput: REDIRECT_SCRIPT, start: '<!-- lm-redirect:start -->', end: '<!-- lm-redirect:end -->', opening: '<script data-lm-redirect="game">' }
];
const NICK_REGIONS: readonly InlineClassicRegion[] = [
    /* the embedded style class, first in the head */
    { output: 'nicks/index.html', source: 'lib/lm-nick-embedded.ts', scriptOutput: 'lib/lm-nick-embedded.js', start: '<!-- lm-nick-embedded:start -->', end: '<!-- lm-nick-embedded:end -->', opening: '<script>' },
    { output: 'nicks/index.html', source: 'nicks/nick-generator.ts', scriptOutput: 'nicks/nick-generator.js', start: '<!-- lm-nick-generator:start -->', end: '<!-- lm-nick-generator:end -->', opening: '<script type="text/javascript" charset="utf-8" data-lm-nick-mode="modern">' },
    { output: 'nicks/nicknamechars.html', source: 'nicks/nick-generator.ts', scriptOutput: 'nicks/nick-generator.js', start: '<!-- lm-nick-generator:start -->', end: '<!-- lm-nick-generator:end -->', opening: '<script type="text/javascript" charset="utf-8" data-lm-nick-mode="legacy">' }
];
/* the emoji picker page: after its jQuery, twemoji and DisMojiPicker scripts */
const EMOJI_PICKER_REGIONS: readonly InlineClassicRegion[] = [
    { output: 'nicks/emoji/index.html', source: 'nicks/emoji/picker-page.ts', scriptOutput: 'nicks/emoji/picker-page.js', start: '<!-- lm-emoji-picker:start -->', end: '<!-- lm-emoji-picker:end -->', opening: '<script>' }
];
const SKINCHECKER_REGIONS: readonly InlineClassicRegion[] = [
    { output: 'skins/skinchecker.html', source: 'skins/skinchecker-page.ts', scriptOutput: 'skins/skinchecker-page.js', start: '<!-- lm-skinchecker:start -->', end: '<!-- lm-skinchecker:end -->', opening: '<script>' }
];
/* the Delta <-> Legend Mod settings converter page (#242, by New Jack): its converter core, then the page controller */
const CONVERTER_REGIONS: readonly InlineClassicRegion[] = [
    { output: 'tools/delta-legendmod-converter/index.html', source: 'tools/delta-legendmod-converter/converter-core.ts', scriptOutput: 'tools/delta-legendmod-converter/converter-core.js', start: '<!-- lm-converter-core:start -->', end: '<!-- lm-converter-core:end -->', opening: '<script>' },
    { output: 'tools/delta-legendmod-converter/index.html', source: 'tools/delta-legendmod-converter/converter-ui.ts', scriptOutput: 'tools/delta-legendmod-converter/converter-ui.js', start: '<!-- lm-converter-ui:start -->', end: '<!-- lm-converter-ui:end -->', opening: '<script>' }
];
/* the Mystery Skin Maker page (by New Jack): its editor script; the Spine data is the page's application/json block skin-db */
const SKIN_MAKER_REGIONS: readonly InlineClassicRegion[] = [
    { output: 'tools/mystery-skin-maker/index.html', source: 'tools/mystery-skin-maker/skin-maker.ts', scriptOutput: 'tools/mystery-skin-maker/skin-maker.js', start: '<!-- lm-skin-maker:start -->', end: '<!-- lm-skin-maker:end -->', opening: '<script>' }
];
const SKINROTATOR_REGIONS: readonly InlineClassicRegion[] = [
    { output: 'skinrotator.html', source: 'skins/skinrotator-page.ts', scriptOutput: 'skins/skinrotator-page.js', start: '<!-- lm-skinrotator:start -->', end: '<!-- lm-skinrotator:end -->', opening: '<script>' },
    { output: 'skinrotator.html', source: 'skins/skinrotator-year.ts', scriptOutput: 'skins/skinrotator-year.js', start: '<!-- lm-skinrotator-year:start -->', end: '<!-- lm-skinrotator-year:end -->', opening: '<script>' }
];
const MONITOR_COMMON_REGIONS: readonly InlineClassicRegion[] = [
    { output: 'monitor/index.html', source: 'lib/lm-monitor-common.ts', scriptOutput: 'lib/lm-monitor-common.js', start: '<!-- lm-monitor-common:start -->', end: '<!-- lm-monitor-common:end -->', opening: '<script>' },
    { output: 'monitor/history.html', source: 'lib/lm-monitor-common.ts', scriptOutput: 'lib/lm-monitor-common.js', start: '<!-- lm-monitor-common:start -->', end: '<!-- lm-monitor-common:end -->', opening: '<script>' },
    { output: 'monitor/bugs.html', source: 'lib/lm-monitor-common.ts', scriptOutput: 'lib/lm-monitor-common.js', start: '<!-- lm-monitor-common:start -->', end: '<!-- lm-monitor-common:end -->', opening: '<script>' },
    { output: 'monitor/website.html', source: 'lib/lm-monitor-common.ts', scriptOutput: 'lib/lm-monitor-common.js', start: '<!-- lm-monitor-common:start -->', end: '<!-- lm-monitor-common:end -->', opening: '<script>' },
    /* each page's own controller follows the shared helpers */
    { output: 'monitor/index.html', source: 'lib/lm-monitor-live.ts', scriptOutput: 'lib/lm-monitor-live.js', start: '<!-- lm-monitor-live:start -->', end: '<!-- lm-monitor-live:end -->', opening: '<script>' },
    { output: 'monitor/history.html', source: 'lib/lm-monitor-history.ts', scriptOutput: 'lib/lm-monitor-history.js', start: '<!-- lm-monitor-history:start -->', end: '<!-- lm-monitor-history:end -->', opening: '<script>' },
    { output: 'monitor/website.html', source: 'lib/lm-monitor-website.ts', scriptOutput: 'lib/lm-monitor-website.js', start: '<!-- lm-monitor-website:start -->', end: '<!-- lm-monitor-website:end -->', opening: '<script>' },
    { output: 'monitor/bugs.html', source: 'lib/lm-monitor-bugs.ts', scriptOutput: 'lib/lm-monitor-bugs.js', start: '<!-- lm-monitor-bugs:start -->', end: '<!-- lm-monitor-bugs:end -->', opening: '<script>' }
];
/* Lc/Lc.html: the early theme subscription in the head and the page controller after LMPublicMedia */
const CLAN_REGIONS: readonly InlineClassicRegion[] = [
    { output: 'Lc/Lc.html', source: 'lib/lm-clan-theme.ts', scriptOutput: 'lib/lm-clan-theme.js', start: '<!-- lm-clan-theme:start -->', end: '<!-- lm-clan-theme:end -->', opening: '<script>' },
    { output: 'Lc/Lc.html', source: 'lib/lm-clan-page.ts', scriptOutput: 'lib/lm-clan-page.js', start: '<!-- lm-clan-page:start -->', end: '<!-- lm-clan-page:end -->', opening: '<script>' }
];
const HOME_REGIONS: readonly InlineClassicRegion[] = [
    'manifest', 'embed', 'theme-body', 'presentation', 'motion',
    'replay', 'analytics-compat', 'navigation', 'status', 'referral'
].map(name => ({
    output: 'index.html',
    source: 'lib/home/lm-home-' + name + '.ts',
    scriptOutput: 'lib/home/lm-home-' + name + '.js',
    start: '<!-- lm-home-' + name + ':start -->',
    end: '<!-- lm-home-' + name + ':end -->',
    opening: '<script>'
}));
/* Nine public pages: the console fallback (data-lm-console-arity="0" keeps the zero-argument form of
 * extras/legendffa.html), the embed resize message and analytics stubs shared with index.html, the Clan
 * Party title timer, the FFA status badge, the video skins media registration, the bots' captcha page,
 * the Discord login relay and the themes page download, each at its old place */
const publicRegion = (output: string, id: string, source: string, opening = '<script>'): InlineClassicRegion => ({
    output, source, scriptOutput: source.replace(/\.ts$/, '.js'),
    start: '<!-- ' + id + ':start -->', end: '<!-- ' + id + ':end -->', opening
});
const PUBLIC_PAGE_REGIONS: readonly InlineClassicRegion[] = [
    publicRegion('Lc/members.html', 'lm-members-console', 'lib/lm-public-console-compat.ts'),
    publicRegion('Lc/members.html', 'lm-members-embed', 'lib/home/lm-home-embed.ts'),
    publicRegion('Lc/rules.html', 'lm-rules-console', 'lib/lm-public-console-compat.ts'),
    publicRegion('Lc/rules.html', 'lm-rules-embed', 'lib/home/lm-home-embed.ts'),
    publicRegion('Lc/LcPartyMode.html', 'lm-clan-party', 'lib/lm-clan-party-page.ts'),
    publicRegion('extras/legendffa.html', 'lm-ffa-console', 'lib/lm-public-console-compat.ts', '<script data-lm-console-arity="0">'),
    publicRegion('extras/legendffa.html', 'lm-ffa-embed', 'lib/home/lm-home-embed.ts'),
    publicRegion('extras/legendffa.html', 'lm-ffa-status', 'lib/lm-public-ffa-status.ts'),
    publicRegion('developers/videoskins.html', 'lm-videoskins-media', 'lib/lm-videoskins-page.ts'),
    publicRegion('skins/index.html', 'lm-skins-analytics', 'lib/home/lm-home-analytics-compat.ts'),
    /* the bots' captcha helper page (not the game's engine/captcha.js) */
    publicRegion('LMexpress/engine/captcha.html', 'lm-captcha-page', 'lib/lm-captcha-page.ts'),
    /* the same page at its address of before the 2026-11-29 move: Legend Express 1.8.0-1.9.0 and the userscript up to
     * 1.9.1 open it for agar.io/captcha (developers/audit/public-urls.json compatibility) */
    publicRegion('ogario/captcha.html', 'lm-captcha-page', 'lib/lm-captcha-page.ts'),
    /* the Discord login relay; its CSP pins the sha256 of this region's script */
    publicRegion('Lc/auth/discord/relay.html', 'lm-discord-relay', 'lib/lm-discord-relay.ts'),
    /* "Download Theme" of the themes page, after the page's snez-api.js */
    publicRegion('themes/index.html', 'lm-themes-page', 'lib/lm-themes-page.ts')
];
/* play.html's loading screen: the generated translation table (its source is written by
 * developers/i18n/build.js) and then the controller that reads it, two consecutive classic scripts */
const BOOT_SCREEN_REGIONS: readonly InlineClassicRegion[] = [
    { output: 'play.html', source: 'LMexpress/modules/boot/inline/boot-loading-text.ts', scriptOutput: 'LMexpress/modules/boot/inline/boot-loading-text.js', start: '<!-- lm-boot-texts:start -->', end: '<!-- lm-boot-texts:end -->', opening: '<script>' },
    { output: 'play.html', source: 'LMexpress/modules/boot/inline/boot-screen.ts', scriptOutput: 'LMexpress/modules/boot/inline/boot-screen.js', start: '<!-- lm-boot-screen:start -->', end: '<!-- lm-boot-screen:end -->', opening: '<script>' }
];
/* The game page's startup scripts, each at its original place. data-lm-startup="current" selects the
 * page mode of storage-reset, language-recovery and facebook-sdk (the old LMexpress/LMexpress.html, which
 * ran them in a legacy mode, is a redirect to play.html since 2026-12-08). id="lm-sw-retire" stays. */
const startupRegion = (output: string, name: string, opening = '<script>'): InlineClassicRegion => ({
    output,
    source: 'LMexpress/modules/boot/inline/' + name + '.ts',
    scriptOutput: 'LMexpress/modules/boot/inline/' + name + '.js',
    start: '<!-- lm-startup-' + name + ':start -->',
    end: '<!-- lm-startup-' + name + ':end -->',
    opening
});
const GAME_STARTUP_REGIONS: readonly InlineClassicRegion[] = [
    startupRegion('play.html', 'sentry-init'),
    startupRegion('play.html', 'page-manifest'),
    startupRegion('play.html', 'retire-old-service-worker', '<script id="lm-sw-retire">'),
    startupRegion('play.html', 'storage-reset', '<script data-lm-startup="current">'),
    startupRegion('play.html', 'popover-video'),
    /* delt.io's optional P2P helper, then the WebSocket proxy that uses it */
    startupRegion('play.html', 'p2p-helper'),
    { output: 'play.html', source: 'lib/lm-p2p-proxy.ts', scriptOutput: 'lib/lm-p2p-proxy.js', start: '<!-- lm-p2p-proxy:start -->', end: '<!-- lm-p2p-proxy:end -->', opening: '<script>' },
    startupRegion('play.html', 'language-recovery', '<script data-lm-startup="current">'),
    startupRegion('play.html', 'facebook-sdk', '<script data-lm-startup="current">'),
    /* after the lm-core-bundle region (developers/tools/build-core-bundle.js), before feature-loaders.js */
    startupRegion('play.html', 'core-bundle-fallback'),
    startupRegion('play.html', 'captcha-callback'),
    startupRegion('play.html', 'google-sdk'),
    startupRegion('play.html', 'analytics-compat'),
    startupRegion('play.html', 'mobile-loader'),
    startupRegion('play.html', 'apply-language'),
    startupRegion('play.html', 'referral-compat')
];
/* One owner of every generated region of the game pages: one composed product per page */
const GAME_PAGE_REGIONS: readonly InlineClassicRegion[] = [...BOOT_SCREEN_REGIONS, ...GAME_STARTUP_REGIONS];
const INLINE_REGION_GROUPS: readonly InlineRegionGroup[] = [
    { id: 'native-typescript-redirect-regions', regions: REDIRECT_REGIONS },
    { id: 'native-typescript-nickname-regions', regions: NICK_REGIONS },
    { id: 'native-typescript-emoji-picker-regions', regions: EMOJI_PICKER_REGIONS },
    { id: 'native-typescript-skinchecker-regions', regions: SKINCHECKER_REGIONS },
    { id: 'native-typescript-skinrotator-regions', regions: SKINROTATOR_REGIONS },
    { id: 'native-typescript-converter-regions', regions: CONVERTER_REGIONS },
    { id: 'native-typescript-skin-maker-regions', regions: SKIN_MAKER_REGIONS },
    { id: 'native-typescript-monitor-regions', regions: MONITOR_COMMON_REGIONS },
    { id: 'native-typescript-clan-regions', regions: CLAN_REGIONS },
    { id: 'native-typescript-home-regions', regions: HOME_REGIONS },
    { id: 'native-typescript-public-page-regions', regions: PUBLIC_PAGE_REGIONS },
    { id: 'native-typescript-game-page-regions', regions: GAME_PAGE_REGIONS }
];
const INLINE_CLASSIC_REGIONS: readonly InlineClassicRegion[] = INLINE_REGION_GROUPS.flatMap(g => g.regions);

function activeInlineRegions(rows: readonly SourceRow[]): InlineClassicRegion[] {
    const enabled = new Set(rows.map(r => r.source + '\0' + r.output));
    return INLINE_CLASSIC_REGIONS.filter(r => enabled.has(r.source + '\0' + r.scriptOutput));
}

function redirectMarker(text: string, marker: string, name: string): number {
    const first = text.indexOf(marker);
    if (!marker || first < 0 || text.lastIndexOf(marker) !== first) {
        throw new Error(name + ': missing or duplicate region marker ' + marker);
    }
    return first;
}

/* Conservative literal policy for the HTML script-data state, not a JavaScript parser or HTML sanitizer.
 * A literal '<!--' (with a later '<script') moves the tokenizer into the escaped and double-escaped states,
 * where the intended closing tag and the page after it become script text. Escape the less-than in the
 * TypeScript string literal at its source ('\x3c!--'), never by rewriting the emitted JS here. A NUL or a
 * bare CR would be changed by HTML input preprocessing. */
function assertInlineScriptText(js: string, source: string): void {
    if (/<\/script\b/i.test(js)) {
        throw new Error(source + ': unsafe inline script terminator');
    }
    if (js.includes('<!--')) {
        throw new Error(source + ': unsafe HTML comment opener in inline script; escape the less-than in string literals');
    }
    if (js.includes('\0') || /\r(?!\n)/.test(js)) {
        throw new Error(source + ': unsafe NUL or bare CR in inline script');
    }
}

function replaceInlineClassicRegion(html: string, region: InlineClassicRegion, js: string): string {
    const a = redirectMarker(html, region.start, region.output);
    const b = redirectMarker(html, region.end, region.output);
    if (b <= a + region.start.length) throw new Error(region.output + ': reversed region markers');
    const prior = html.slice(a + region.start.length, b).trim();
    const closing = '</script>';
    if (!prior.startsWith(region.opening) || !prior.endsWith(closing) ||
        prior.indexOf(region.opening, region.opening.length) !== -1 ||
        /<\/script\b/i.test(prior.slice(region.opening.length, -closing.length))) {
        throw new Error(region.output + ': unexpected inline script region');
    }
    assertInlineScriptText(prior.slice(region.opening.length, -closing.length), region.output + ' existing region');
    assertInlineScriptText(js, region.source);
    if (!js.startsWith('// GENERATED by developers/tools/build-typescript.js from ' + region.source + '\n')) {
        throw new Error(region.source + ': missing canonical generated header');
    }
    const nl = html.includes('\r\n') ? '\r\n' : '\n';
    const body = js.replace(/\r\n/g, '\n').trimEnd().replace(/\n/g, nl);
    return html.slice(0, a) + region.start + nl + region.opening + nl + body + nl + closing + nl + html.slice(b);
}

/* The exact script body range of a region in the composed form replaceInlineClassicRegion writes
 * (from the end of its opening tag to its closing tag): engineering coverage takes ownership spans from here. */
function inlineRegionBodySpan(html: string, region: InlineClassicRegion): { start: number; end: number } {
    const a = redirectMarker(html, region.start, region.output);
    const b = redirectMarker(html, region.end, region.output);
    const nl = html.includes('\r\n') ? '\r\n' : '\n';
    const closing = '</script>' + nl;
    const start = a + region.start.length + nl.length + region.opening.length;
    const end = b - closing.length;
    if (end < start || html.slice(a + region.start.length, start) !== nl + region.opening || html.slice(end, b) !== closing) {
        throw new Error(region.output + ': inline region is not in composed form: ' + region.start);
    }
    return { start, end };
}

/* readHtml defaults to the checkout; the tests pass pages in memory */
function composeInlinePages(regions: readonly InlineClassicRegion[], products: readonly BuiltProduct[],
    readHtml: (output: string) => string = output => fs.readFileSync(path.join(ROOT, output), 'utf8')): BuiltProduct[] {
    if (!regions.length) return [];
    const byOutput = new Map<string, BuiltProduct>();
    for (const product of products) {
        if (byOutput.has(product.output)) throw new Error('Duplicate classic output: ' + product.output);
        byOutput.set(product.output, product);
    }
    const groups = new Map<string, InlineClassicRegion[]>();
    for (const region of regions) {
        const list = groups.get(region.output);
        if (list) list.push(region);
        else groups.set(region.output, [region]);
    }
    const result: BuiltProduct[] = [];
    for (const [output, group] of groups) {
        let html = readHtml(output);
        for (const region of group) {
            if (region.output !== output || region.start === region.end) {
                throw new Error(output + ': invalid region ownership');
            }
        }
        const spans = group.map(region => ({
            region,
            a: redirectMarker(html, region.start, output),
            b: redirectMarker(html, region.end, output) + region.end.length
        })).sort((x, y) => x.a - y.a);
        for (let i = 0; i < spans.length; i++) {
            const span = spans[i]!;
            if (span.b <= span.a + span.region.start.length || (i > 0 && spans[i - 1]!.b > span.a)) {
                throw new Error(output + ': overlapping or reversed inline regions');
            }
        }
        for (const { region } of spans) {
            const source = byOutput.get(region.scriptOutput);
            if (!source || source.source !== region.source) {
                throw new Error(output + ': missing exact inline source ' + region.source);
            }
            html = replaceInlineClassicRegion(html, region, source.bytes);
        }
        // Check all marker identities on the final result, not only during each replacement.
        for (const { region } of spans) {
            const a = redirectMarker(html, region.start, output);
            const b = redirectMarker(html, region.end, output);
            if (b <= a + region.start.length) {
                throw new Error(output + ': invalid composed region order');
            }
        }
        result.push({ source: group[0]!.source, output, bytes: html });
    }
    return result;
}

function validateInlineRegionGroups(rows: readonly SourceRow[], fixture: GeneratedFixture, globMatcher: GlobMatcher): void {
    const enabled = new Set(rows.map(r => r.source + '\0' + r.output));
    for (const group of INLINE_REGION_GROUPS) {
        const active = group.regions.filter(r => enabled.has(r.source + '\0' + r.scriptOutput));
        const owners = fixture.generators.filter(g => g.id === group.id);
        if (!active.length) {
            if (owners.length) throw new Error('Inline regions exist without canonical TypeScript source: ' + group.id);
            continue;
        }
        if (active.length !== group.regions.length) {
            throw new Error('Partial inline region registration in group: ' + group.id);
        }
        if (owners.length !== 1) throw new Error('Exactly one inline region ownership entry required: ' + group.id);
        const owner = owners[0]!;
        const expected = [...new Set(active.map(r => r.output))].sort();
        if (JSON.stringify([...owner.outputs].sort()) !== JSON.stringify(expected)) {
            throw new Error('Inline region outputs mismatch: ' + group.id);
        }
        for (const r of active) {
            if (!owner.inputs.includes(r.source)) throw new Error('Inline region source missing from inputs: ' + r.source);
        }
        for (const other of fixture.generators) {
            if (other === owner) continue;
            const matches = globMatcher(other.outputs);
            for (const out of expected) {
                if (matches(out)) throw new Error('Conflicting inline region owner: ' + out + ' / ' + other.id);
            }
        }
    }
}

function artifactReader(root: string, products: BuiltProduct[]): (rel: string) => string {
    const overlay = new Map<string, string>();
    for (const p of products) {
        if (overlay.has(p.output)) throw new Error('duplicate output: ' + p.output);
        overlay.set(p.output, p.bytes);
    }
    return (rel) => {
        const key = String(rel).replace(/\\/g, '/');
        const hit = overlay.get(key);
        if (hit !== undefined) return hit;
        return fs.readFileSync(path.join(root, key), 'utf8');
    };
}

function assertSameSnapshot(before: Map<string, string | null>, after: Map<string, string | null>): void {
    const all = new Set([...before.keys(), ...after.keys()]);
    const changed = [...all].filter(p => !before.has(p) || !after.has(p) || before.get(p) !== after.get(p));
    if (changed.length) {
        throw new Error('Inputs or outputs changed during build; no generation accepted:\n' +
            changed.slice(0, 20).map(p => path.relative(ROOT, p)).join('\n'));
    }
}

/* one publisher for the classic and Node generators: developers/tools/publish-snapshot.ts */
function publishProducts(products: BuiltProduct[], before: Map<string, string | null>): number {
    return publication.publishSnapshot(ROOT, products, before);
}

/* The hand-edit tripwire ledger, read by developers/tests/generated.js in every run. --write records the
 * sha256 of the source and of the output of every classic product, compatibility mirror and inline region
 * (build-node-typescript.js: of every Node product); --check fails when the ledger differs from what --write
 * records. Hashes are of LF-normalized text, so a CRLF working copy hashes like the LF index. A region row
 * hashes the script body between its markers only: other generators rewrite the rest of the page.
 * Each builder writes its own rows ("builder") and keeps the other's, one row per line. */
const LEDGER = 'developers/tests/fixtures/generated-hashes.json';
type LedgerBuilder = 'classic' | 'node';
interface LedgerEntry { builder: LedgerBuilder; owner: string; source: string; output: string; region?: string }
interface LedgerRow extends LedgerEntry { sourceSha256: string; outputSha256: string }
type LedgerState = 'hand-edited' | 'source-changed' | 'both-changed' | 'missing-output' | 'missing-source' | 'unreadable-region';
interface LedgerFinding { row: LedgerRow; state: LedgerState; detail: string }
/* digest of a file's LF-normalized text, or of a region's script body in it; null for a missing file */
type LedgerDigest = (rel: string, region: InlineClassicRegion | null) => string | null;

function lfSha256(text: string): string {
    return crypto.createHash('sha256').update(text.replace(/\r\n/g, '\n'), 'utf8').digest('hex');
}
function ledgerKey(e: Pick<LedgerEntry, 'output' | 'region'>): string {
    return e.region === undefined ? e.output : e.output + '#' + e.region;
}
function regionByMarker(output: string, start: string): InlineClassicRegion | null {
    return INLINE_CLASSIC_REGIONS.find(r => r.output === output && r.start === start) || null;
}
function regionBody(html: string, region: InlineClassicRegion): string {
    const span = inlineRegionBodySpan(html, region);
    return html.slice(span.start, span.end);
}
/* the rows the classic --write records, without hashes */
function classicLedgerEntries(rows: readonly SourceRow[]): LedgerEntry[] {
    const entries: LedgerEntry[] = rows.map(r => ({ builder: 'classic', owner: 'native-typescript-classic', source: r.source, output: r.output }));
    const sourceOf = new Map(rows.map(r => [r.output, r.source]));
    for (const m of COMPATIBILITY_MIRRORS) {
        const source = sourceOf.get(m.from);
        if (!source) throw new Error('Missing canonical output for compatibility mirror: ' + m.from);
        entries.push({ builder: 'classic', owner: 'compatibility-mirrors', source, output: m.to });
    }
    const active = new Set(activeInlineRegions(rows));
    for (const g of INLINE_REGION_GROUPS) for (const r of g.regions) {
        if (active.has(r)) entries.push({ builder: 'classic', owner: g.id, source: r.source, output: r.output, region: r.start });
    }
    return entries;
}
/* entries hashed against the texts of this build: sources by path, outputs and composed pages by output */
function hashLedgerEntries(entries: readonly LedgerEntry[], sources: ReadonlyMap<string, string>,
    outputs: ReadonlyMap<string, string>): LedgerRow[] {
    return entries.map(e => {
        const source = sources.get(e.source), output = outputs.get(e.output);
        if (source === undefined || output === undefined) throw new Error('Missing ledger text: ' + ledgerKey(e));
        const region = e.region === undefined ? null : regionByMarker(e.output, e.region);
        if (e.region !== undefined && !region) throw new Error('Unregistered ledger region: ' + ledgerKey(e));
        return { ...e, sourceSha256: lfSha256(source), outputSha256: lfSha256(region ? regionBody(output, region) : output) };
    });
}
const LEDGER_FIELDS = ['builder', 'owner', 'source', 'output', 'region', 'sourceSha256', 'outputSha256'];
function parseLedger(text: string): LedgerRow[] {
    const raw = JSON.parse(text) as { version?: unknown; rows?: unknown };
    if (!raw || raw.version !== 1 || !Array.isArray(raw.rows)) throw new Error(LEDGER + ': expected { "version": 1, "rows": [...] }');
    const seen = new Set<string>();
    return raw.rows.map((value: unknown) => {
        const r = value as Record<string, unknown>;
        const str = (k: string): boolean => typeof r[k] === 'string' && r[k] !== '';
        if (!r || typeof r !== 'object' || Object.keys(r).some(k => !LEDGER_FIELDS.includes(k)) ||
            (r['builder'] !== 'classic' && r['builder'] !== 'node') || !str('owner') || !str('source') || !str('output') ||
            (r['region'] !== undefined && !str('region')) ||
            !/^[0-9a-f]{64}$/.test(String(r['sourceSha256'])) || !/^[0-9a-f]{64}$/.test(String(r['outputSha256'])))
            throw new Error(LEDGER + ': invalid row ' + JSON.stringify(value));
        const row = r as unknown as LedgerRow;
        if (seen.has(ledgerKey(row))) throw new Error(LEDGER + ': duplicate row ' + ledgerKey(row));
        seen.add(ledgerKey(row));
        return row;
    });
}
function ledgerText(rows: readonly LedgerRow[]): string {
    const sorted = [...rows].sort((a, b) => ledgerKey(a) < ledgerKey(b) ? -1 : ledgerKey(a) > ledgerKey(b) ? 1 : 0);
    const line = (r: LedgerRow): string => '    ' + JSON.stringify({ builder: r.builder, owner: r.owner, source: r.source, output: r.output,
        ...(r.region === undefined ? {} : { region: r.region }), sourceSha256: r.sourceSha256, outputSha256: r.outputSha256 });
    return '{\n  "version": 1,\n  "rows": [\n' + sorted.map(line).join(',\n') + '\n  ]\n}\n';
}
/* the ledger with every row of builder replaced by rows */
function mergeLedger(existing: readonly LedgerRow[], builder: LedgerBuilder, rows: readonly LedgerRow[]): LedgerRow[] {
    if (rows.some(r => r.builder !== builder)) throw new Error('Foreign ledger row for builder ' + builder);
    return [...existing.filter(r => r.builder !== builder), ...rows];
}
function readLedger(root: string = ROOT): LedgerRow[] {
    let text: string;
    try { text = fs.readFileSync(path.join(root, LEDGER), 'utf8'); }
    catch (e: unknown) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []; throw e; }
    return parseLedger(text);
}
/* the ledger product of one builder: its fresh rows and the other builder's rows as they are. An unparsable
 * ledger (a merge conflict) keeps no other rows: --check reports it stale, --write rewrites this builder's rows
 * and the other builder's --write restores its own */
function ledgerProduct(builder: LedgerBuilder, rows: readonly LedgerRow[]): BuiltProduct {
    let existing: LedgerRow[];
    try { existing = readLedger(); }
    catch (e: unknown) {
        console.warn(LEDGER + ' is unreadable, kept no other rows (' + (e instanceof Error ? e.message : String(e)) +
            "); run the other TypeScript builder's --write too");
        existing = [];
    }
    return { source: LEDGER, output: LEDGER, bytes: ledgerText(mergeLedger(existing, builder, rows)) };
}
function ledgerDigest(root: string = ROOT): LedgerDigest {
    return (rel, region) => {
        let text: string;
        try { text = fs.readFileSync(path.join(root, rel), 'utf8'); }
        catch (e: unknown) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; }
        return lfSha256(region ? regionBody(text, region) : text);
    };
}
/* every row whose source or output no longer hashes as recorded; hand-edited: the output changed, its source did not */
function verifyLedger(rows: readonly LedgerRow[], digest: LedgerDigest): LedgerFinding[] {
    const findings: LedgerFinding[] = [];
    for (const row of rows) {
        const region = row.region === undefined ? null : regionByMarker(row.output, row.region);
        if (row.region !== undefined && !region) {
            findings.push({ row, state: 'unreadable-region', detail: 'unregistered region' });
            continue;
        }
        let output: string | null;
        try { output = digest(row.output, region); }
        catch (e: unknown) {
            findings.push({ row, state: 'unreadable-region', detail: e instanceof Error ? e.message : String(e) });
            continue;
        }
        const source = digest(row.source, null);
        if (output === null) findings.push({ row, state: 'missing-output', detail: 'output missing' });
        else if (source === null) findings.push({ row, state: 'missing-source', detail: 'source missing' });
        else if (output !== row.outputSha256 && source !== row.sourceSha256)
            findings.push({ row, state: 'both-changed', detail: 'source and output changed since the last --write' });
        else if (output !== row.outputSha256)
            findings.push({ row, state: 'hand-edited', detail: 'the output changed, its source did not' });
        else if (source !== row.sourceSha256)
            findings.push({ row, state: 'source-changed', detail: 'the source changed, its output was not regenerated' });
    }
    return findings;
}

/* ---------- incremental build (BUILD-FAST) ----------
 * The compiled text of a source (compileClassic) depends only on its own text and on the tool key: the
 * compiler version, Node, this builder's bytes, the tsconfig files and every .d.ts of the browser projects
 * (a change to any of them rebuilds everything). The local, ignored developers/.cache/build-typescript.json
 * keeps that text per source with the sha256 of the source it came from; every composition step (core
 * loaders, vendor bytes, mirrors, inline pages, ledger) runs in full on each build, so a build that reuses
 * cached texts writes the same bytes as one that compiles every source (developers/tests/incremental-build.js).
 *   (default)       compile the sources whose text changed since the cached build, reuse the rest
 *   --all           compile every source (the cache is rewritten, not read)
 *   --changed <ref> also take a source unchanged since <ref> from its committed output when the ledger
 *                   (developers/tests/fixtures/generated-hashes.json) still records that source and output and no
 *                   tool-key input changed since <ref>; such texts are marked "seeded" and only another
 *                   --changed build reuses them (--check and the default --write compile them again). */
const CACHE_DIR = path.join(DEV, '.cache');
const CLASSIC_CACHE = path.join(CACHE_DIR, 'build-typescript.json');
const CLASSIC_PROOF = path.join(CACHE_DIR, 'classic-verified-output.json');
interface CompileCacheEntry { sha: string; code: string; seeded?: true }
interface CompileCache { version: 1; toolKey: string; entries: Record<string, CompileCacheEntry> }
type BuildScope = { kind: 'all' } | { kind: 'cache' } | { kind: 'changed'; ref: string; changed: ReadonlySet<string> };
interface CompileStats { compiled: number; cached: number; seeded: number; full: string | null }

function sha256(data: string | Buffer): string {
    return crypto.createHash('sha256').update(data).digest('hex');
}
/* the repository paths (relative, /) whose change rebuilds every classic source */
function classicToolInputs(): string[] {
    const files = new Set<string>(['developers/tools/build-typescript.js', 'developers/tsconfig.check.json',
        'developers/tsconfig.probes.json', 'developers/package.json', 'developers/package-lock.json']);
    for (const cfg of ['tsconfig.check.json', 'tsconfig.probes.json']) {
        const config = readCheckConfig(path.join(DEV, cfg));
        for (const f of config.files) if (f.endsWith('.d.ts')) files.add(path.relative(ROOT, path.resolve(DEV, f)).split(path.sep).join('/'));
    }
    const decl = new Set<string>();
    walkDeclarations(path.join(DEV, 'types'), decl);
    for (const f of decl) files.add(path.relative(ROOT, f).split(path.sep).join('/'));
    return [...files].sort();
}
function classicToolKey(ts: TsCompiler, inputs: readonly string[] = classicToolInputs()): string {
    return sha256(JSON.stringify(['classic-1', ts.version, process.version,
        ...inputs.map(rel => [rel, fingerprint(path.join(ROOT, rel))])]));
}
function isCompileCacheEntry(e: unknown): e is CompileCacheEntry {
    return typeof e === 'object' && e !== null && 'sha' in e && typeof e.sha === 'string' && 'code' in e && typeof e.code === 'string' &&
        (!('seeded' in e) || e.seeded === true);
}
function readCompileCache(file: string, toolKey: string): Map<string, CompileCacheEntry> {
    const entries = new Map<string, CompileCacheEntry>();
    try {
        const raw: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (typeof raw !== 'object' || raw === null || !('version' in raw) || raw.version !== 1 || !('toolKey' in raw) ||
            raw.toolKey !== toolKey || !('entries' in raw) || typeof raw.entries !== 'object' || raw.entries === null) return entries;
        for (const [source, e] of Object.entries(raw.entries)) if (isCompileCacheEntry(e)) entries.set(source, e);
    } catch (_) { entries.clear(); }   // no or unreadable cache: every source compiles
    return entries;
}
/* atomic replace; a cache that cannot be written only makes the next build slower */
function writeCompileCache(file: string, toolKey: string, entries: ReadonlyMap<string, CompileCacheEntry>): void {
    const tmp = file + '.' + process.pid + '.tmp';
    try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const data: CompileCache = { version: 1, toolKey, entries: Object.fromEntries(entries) };
        fs.writeFileSync(tmp, JSON.stringify(data));
        fs.renameSync(tmp, file);
    } catch (e: unknown) {
        try { fs.unlinkSync(tmp); } catch (_) { /* nothing staged */ }
        console.warn('build cache not written (' + (e instanceof Error ? e.message : String(e)) + '); the next build compiles again');
    }
}
/* paths that differ between <ref> and the working tree (index and untracked files included) */
function changedSince(ref: string, root: string = ROOT): Set<string> {
    const sha = gitCommit(ref);
    const run = (args: string[]): string[] => cp.execFileSync('git', ['-C', root, ...args],
        { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).split('\0').filter(Boolean);
    return new Set([
        ...run(['diff', '--name-only', '-z', '--no-renames', sha, '--']),
        ...run(['ls-files', '--others', '--exclude-standard', '-z'])
    ]);
}
/* the compiled text behind a committed plain output (not a composed one), when the ledger still records
 * exactly this source and this output: the inverse of emitArtifact, proven by emitting it again */
function seedClassicCode(row: SourceRow, source: string, ledger: readonly LedgerRow[]): string | null {
    if (CORE_COMPOSED_OUTPUTS.includes(row.output) || row.output === 'LMexpress/standby-server.js') return null;
    const entry = ledger.find(r => r.builder === 'classic' && r.owner === 'native-typescript-classic' &&
        r.output === row.output && r.region === undefined);
    if (!entry || entry.source !== row.source) return null;
    let out: string;
    try { out = fs.readFileSync(path.join(ROOT, row.output), 'utf8'); } catch (_) { return null; }
    if (lfSha256(source) !== entry.sourceSha256 || lfSha256(out) !== entry.outputSha256) return null;
    const marker = '// GENERATED by developers/tools/build-typescript.js from ' + row.source + '\n';
    let code: string;
    try {
        if (row.source.endsWith('.user.ts') || source.startsWith('// ==UserScript==')) {
            const head = userHeader(source, row.source);
            if (!out.startsWith(head + marker)) return null;
            code = head + out.slice(head.length + marker.length);
        } else {
            if (!out.startsWith(marker)) return null;
            code = out.slice(marker.length);
        }
        return emitArtifact(row, source, code) === out ? code : null;
    } catch (_) { return null; }
}
/* compileClassic of every row, from the cache where its source text is unchanged; the cache is rewritten
 * with the texts of this build only (a removed source drops out) */
function compileSources(ts: TsCompiler, rows: readonly SourceRow[], sources: ReadonlyMap<string, string>, scope: BuildScope,
    cacheFile: string | null = CLASSIC_CACHE): { codes: Map<string, string>; stats: CompileStats } {
    const inputs = classicToolInputs();
    const toolKey = classicToolKey(ts, inputs);
    let full: string | null = scope.kind === 'all' ? '--all' : null;
    let seeding = scope.kind === 'changed';
    if (scope.kind === 'changed') {
        const moved = inputs.filter(rel => scope.changed.has(rel));
        if (moved.length) { seeding = false; if (!full) full = 'changed since ' + scope.ref + ': ' + moved.slice(0, 3).join(', '); }
    }
    const cache = scope.kind === 'all' || cacheFile === null ? new Map<string, CompileCacheEntry>() : readCompileCache(cacheFile, toolKey);
    if (!cache.size && !full && !seeding) full = 'no build cache for this compiler, tool and declarations';
    let ledger: LedgerRow[] = [];
    if (seeding) { try { ledger = readLedger(); } catch (_) { seeding = false; } }
    const next = new Map<string, CompileCacheEntry>();
    const codes = new Map<string, string>();
    const stats: CompileStats = { compiled: 0, cached: 0, seeded: 0, full };
    for (const row of rows) {
        const source = sources.get(row.source);
        if (source === undefined) throw new Error('Missing source text: ' + row.source);
        const sha = sha256(source);
        const hit = cache.get(row.source);
        let entry: CompileCacheEntry | null = null;
        if (hit && hit.sha === sha && (!hit.seeded || scope.kind === 'changed')) {
            entry = hit;
            if (hit.seeded) stats.seeded++;
            else stats.cached++;
        } else if (seeding && scope.kind === 'changed' && !scope.changed.has(row.source) && !scope.changed.has(row.output)) {
            const code = seedClassicCode(row, source, ledger);
            if (code !== null) { entry = { sha, code, seeded: true }; stats.seeded++; }
        }
        if (!entry) {
            entry = { sha, code: compileClassic(ts, source, row.source) };
            stats.compiled++;
        }
        next.set(row.source, entry);
        codes.set(row.source, entry.code);
    }
    if (cacheFile !== null && (stats.compiled || stats.seeded || next.size !== cache.size)) writeCompileCache(cacheFile, toolKey, next);
    return { codes, stats };
}
function describeCompile(stats: CompileStats): string {
    return stats.compiled + ' compiled, ' + stats.cached + ' cached' + (stats.seeded ? ', ' + stats.seeded + ' from committed outputs' : '') +
        (stats.full ? '; full build: ' + stats.full : '');
}

/* Every product of a build (no type check, nothing written but the cache): products are the compiled
 * outputs, allProducts adds the compatibility mirrors, the composed inline pages and the ledger. */
function publicKnowledgePath(value: unknown): value is string {
        if(typeof value!=='string'||value.length>180||!/^[-a-zA-Z0-9_/]+\.ts$/.test(value))return false;
        if(/(?:^|[-_/])(?:auth|captcha|credential|secret|token|payment|admin|ban|relay|socket|protocol|packet|cipher|crypto|server|login|account|monitor|cloud|userscripts|inject|bootstrap|exploit)(?:[-_/]|\.|$)/i.test(value))return false;
        return /^(?:LMexpress\/modules\/(?:ui\/|theme\/|skins\/|replaystudio\/|settings\/settings-ui|director\.ts|hudeditor(?:-ui)?\.ts|hudhelpers\.ts|replaystudio\.ts|practice(?:-sim)?\.ts|analytics\.ts|deathrecap\.ts|accessibility\.ts|notifications\.ts|gamepad-ui\.ts|themeworkshop\.ts)|LMexpress\/engine\/core\/(?:render\/|settings\/(?:settings-theme|theme-presets|map-settings|render-backend-pref)\.ts|multibox\/mb-camera-hud\.ts)|lib\/(?:home\/lm-home-(?:navigation|motion|presentation|replay|theme-body)\.ts|lm-knowledge-assistant\.ts|lm-public-(?:media|site|galleries|utilities)\.ts))/.test(value);
    }

const TS_SOURCE_MAPS = 'knowledge/ts-source-maps.json';
const TS_MAPS_CACHE = path.join(DEV, 'node_modules', '.cache', 'lm-ts-maps.v2.json');
const VLQ_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const VLQ_VAL: Record<string, number> = Object.create(null) as Record<string, number>;
for (let vi = 0; vi < VLQ_CHARS.length; vi++) VLQ_VAL[VLQ_CHARS.charAt(vi)] = vi;
function vlqEncode(val: number): string {
    let v = val < 0 ? ((-val) << 1) + 1 : val << 1;
    let out = '';
    do {
        let d = v & 31;
        v >>>= 5;
        if (v > 0) d |= 32;
        out += VLQ_CHARS.charAt(d);
    } while (v > 0);
    return out;
}
function compactVlqMappings(rawMappings: string): string {
    const lines = rawMappings.split(';');
    let si = 0, sl = 0, sc = 0;
    let psi = 0, psl = 0, psc = 0;
    const outLines: string[] = [];
    for (let li = 0; li < lines.length; li++) {
        const line = lines[li] || '';
        if (!line) { outLines.push(''); continue; }
        let gc = 0, pgc = 0, i = 0, lineLastSl = -1, lineLastSi = -1;
        const outSegs: string[] = [];
        const segs = line.split(',');
        for (let sj = 0; sj < segs.length; sj++) {
            const seg = segs[sj] || '';
            if (!seg) continue;
            i = 0;
            const vals: number[] = [];
            while (i < seg.length) {
                let value = 0, shift = 0, more = true;
                while (more && i < seg.length) {
                    const d = VLQ_VAL[seg.charAt(i++)];
                    if (d === undefined) return rawMappings;
                    more = (d & 32) !== 0;
                    value += (d & 31) * Math.pow(2, shift);
                    shift += 5;
                }
                vals.push(value % 2 ? -Math.floor(value / 2) : value / 2);
            }
            gc += vals[0] || 0;
            if (vals.length >= 4) {
                si += vals[1] || 0; sl += vals[2] || 0; sc += vals[3] || 0;
                if (outSegs.length === 0 || sl !== lineLastSl || si !== lineLastSi) {
                    outSegs.push(vlqEncode(gc - pgc) + vlqEncode(si - psi) + vlqEncode(sl - psl) + vlqEncode(sc - psc));
                    pgc = gc; psi = si; psl = sl; psc = sc;
                    lineLastSl = sl; lineLastSi = si;
                }
            } else if (vals.length === 1) {
                outSegs.push(vlqEncode(gc - pgc)); pgc = gc; lineLastSl = -1; lineLastSi = -1;
            }
        }
        outLines.push(outSegs.join(','));
    }
    return outLines.join(';');
}
function tsSourceMapsProduct(ts: TsCompiler, rows: readonly SourceRow[], sources: ReadonlyMap<string, string>, outputs: ReadonlyMap<string, string>, toolKey: string): BuiltProduct {
    interface TsMapEntry { ts: string; sourceSha256: string; outputSha256: string; m: string }
    let cacheMap: Record<string, TsMapEntry> = {};
    try {
        if (fs.existsSync(TS_MAPS_CACHE)) {
            const raw = JSON.parse(fs.readFileSync(TS_MAPS_CACHE, 'utf8')) as { toolKey?: string; files?: Record<string, TsMapEntry> };
            if (raw && raw.toolKey === toolKey && raw.files) cacheMap = raw.files;
        }
    } catch (_) { cacheMap = {}; }
    const nextCache: Record<string, TsMapEntry> = {};
    const outFiles: Record<string, { ts: string; outputSha256: string; m: string }> = {};
    let dirty = false;
    for (const row of [...rows].sort((a, b) => a.output.localeCompare(b.output, 'en'))) {
        if (!/^(?:LMexpress|lib)\//.test(row.output) || !row.output.endsWith('.js') || /\.user\.js$/.test(row.output) || CORE_COMPOSED_OUTPUTS.includes(row.output) || row.module) continue;
        const source = sources.get(row.source);
        const outBytes = outputs.get(row.output);
        if (source === undefined || outBytes === undefined) continue;
        const srcSha = lfSha256(source), outSha = lfSha256(outBytes);
        const hit = cacheMap[row.output];
        if (hit && hit.ts === row.source && hit.sourceSha256 === srcSha && hit.outputSha256 === outSha && typeof hit.m === 'string') {
            nextCache[row.output] = hit;
            outFiles[row.output] = { ts: hit.ts, outputSha256: hit.outputSha256, m: hit.m };
            continue;
        }
        const sf = ts.createSourceFile(row.source, source, ts.ScriptTarget.ES2020, true, ts.ScriptKind.TS);
        if (ts.isExternalModule(sf)) continue;
        const res = ts.transpileModule(source, {
            fileName: row.source,
            compilerOptions: {
                target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None, moduleDetection: ts.ModuleDetectionKind.Legacy,
                alwaysStrict: false, useDefineForClassFields: false, removeComments: false,
                sourceMap: true, declaration: false, newLine: ts.NewLineKind.LineFeed, noEmit: false
            }
        });
        if (!res.sourceMapText) continue;
        const mapObj = JSON.parse(res.sourceMapText) as { mappings?: string };
        const marker = '// GENERATED by developers/tools/build-typescript.js from ' + row.source + '\n';
        const mappedJs = marker + res.outputText.replace(/\/\/# sourceMappingURL=[^\r\n]*\r?\n?$/, '');
        if (lfSha256(mappedJs) !== outSha) continue; // a transformed output needs its own map
        const m = ';' + compactVlqMappings(String(mapObj.mappings || ''));
        const entry: TsMapEntry = { ts: row.source, sourceSha256: srcSha, outputSha256: outSha, m };
        nextCache[row.output] = entry;
        outFiles[row.output] = { ts: row.source, outputSha256: outSha, m };
        dirty = true;
    }
    if (dirty || Object.keys(nextCache).length !== Object.keys(cacheMap).length) {
        try {
            fs.mkdirSync(path.dirname(TS_MAPS_CACHE), { recursive: true });
            fs.writeFileSync(TS_MAPS_CACHE, JSON.stringify({ toolKey, files: nextCache }) + '\n', 'utf8');
        } catch (_) { }
    }
    void zlib;
    return {
        source: 'developers/typescript.sources.json',
        output: TS_SOURCE_MAPS,
        bytes: JSON.stringify({ version: 1, files: outFiles }) + '\n'
    };
}
const SOURCE_KNOWLEDGE = 'knowledge/source-index.json';
interface KnowledgeSymbol { name: string; start: number; end: number; kind: string }
function sourceKnowledgeProduct(ts: TsCompiler, rows: readonly SourceRow[], sources: ReadonlyMap<string,string>, allowed: (p: string) => boolean = publicKnowledgePath): BuiltProduct {
    const files = [];
    for (const row of [...rows].sort((a,b)=>a.source.localeCompare(b.source,'en'))) {
        if (!allowed(row.source)) continue;
        const text = sources.get(row.source);
        if (text === undefined) throw Error('Missing source knowledge input: '+row.source);
        const normalized=text.replace(/\r\n/g,'\n');
        const source = ts.createSourceFile(row.source, normalized, ts.ScriptTarget.Latest, true, /\.(?:cjs|mjs|js)$/.test(row.source)?ts.ScriptKind.JS:ts.ScriptKind.TS);
        const symbols: KnowledgeSymbol[]=[];
        const seen=new Set<string>();
        const safeName=(name: string): boolean=>/^[A-Za-z_$][A-Za-z0-9_$]{1,95}$/.test(name)&&!/(?:auth|captcha|credential|secret|token|payment|admin|relay|socket|protocol|packet|cipher|crypto|login|account|exploit|bypass|password)/i.test(name);
        function add(name: string, node: import('typescript').Node, kind: string): void {
            if(!safeName(name))return;
            const start=source.getLineAndCharacterOfPosition(node.getStart(source)).line+1;
            const end=source.getLineAndCharacterOfPosition(Math.max(node.getStart(source),node.end-1)).line+1;
            const key=name+':'+start;
            if(seen.has(key))return;
            seen.add(key);symbols.push({name,start,end,kind});
        }
        function visit(node: import('typescript').Node): void {
            if((ts.isFunctionDeclaration(node)||ts.isClassDeclaration(node)||ts.isInterfaceDeclaration(node)||ts.isTypeAliasDeclaration(node)||ts.isMethodDeclaration(node)||ts.isGetAccessorDeclaration(node)||ts.isSetAccessorDeclaration(node))&&node.name&&(ts.isIdentifier(node.name)||ts.isStringLiteral(node.name))) {
                const kind=ts.isClassDeclaration(node)?'class':ts.isInterfaceDeclaration(node)?'interface':ts.isTypeAliasDeclaration(node)?'type':ts.isFunctionDeclaration(node)?'function':'method';
                add(node.name.text,node,kind);
            } else if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name)&&node.initializer&&(ts.isArrowFunction(node.initializer)||ts.isFunctionExpression(node.initializer))) {
                add(node.name.text,node,'function');
            } else if(ts.isPropertyAssignment(node)&&(ts.isIdentifier(node.name)||ts.isStringLiteral(node.name))&&(ts.isArrowFunction(node.initializer)||ts.isFunctionExpression(node.initializer))) {
                add(node.name.text,node,'method');
            } else if(ts.isBinaryExpression(node)&&node.operatorToken.kind===ts.SyntaxKind.EqualsToken&&ts.isPropertyAccessExpression(node.left)&&(ts.isArrowFunction(node.right)||ts.isFunctionExpression(node.right))) {
                add(node.left.name.text,node,'method');
            }
            ts.forEachChild(node,visit);
        }
        visit(source);
        // Only static declarations, not inferred call graphs or copied comments.
        files.push({source:row.source,sha256:lfSha256(normalized),lines:normalized.split('\n').length,
            symbols:symbols.map(s=>[s.name,s.start,s.end,s.kind])});
    }
    const document={version:1,scope:'public presentation and feature TypeScript modules',registeredFiles:rows.length,indexedFiles:files.length,files};
    return {source: 'developers/typescript.sources.json', output:SOURCE_KNOWLEDGE, bytes:JSON.stringify(document)+'\n'};
}


/* Repository-wide discovery supplements the legacy public-code allowlist.
 * Publish pointers and bounded declaration metadata, never raw source or commit messages.
 * Keep the existing source-index.json reader contract unchanged. */
const REPOSITORY_KNOWLEDGE = 'knowledge/repository-index.json';
interface CatalogRecord extends CatalogMetadata {
    paths: string[];
    kind: string;
    extension: string;
    sha256: string;
    bytes: number;
    lines: number;
    metadataSha256: string;
}
interface CatalogLedger {
    profiles: Record<string, {class: string}>;
    records: Array<{path?: string; glob?: string; profiles: Record<string,string>}>;
}
const catalogPolicy = 2;
const catalogKinds = /^(?:ts|cts|mts|js|cjs|mjs|py|rs|css|html|md|txt|json|jsonld|ttl|rdf|xml|toml|tex|yml|yaml|sh|bat)$/;
function catalogExclusion(p: string, cls: string, ext: string): string | null {
    if (p === REPOSITORY_KNOWLEDGE) return 'self';
    if (!/^[a-zA-Z0-9_./ -]+$/.test(p) || p.split('/').some(s => !s || s === '..' || s === '.')) return 'unsafe-path';
    if (/(?:^|\/)(?:\.github|\.well-known|quarantine|servers?|protocols?|accounts?|node_modules|vendor)(?:\/|$)/i.test(p) ||
        /(?:^|[-_/])(?:auth|captcha|credential|secret|token|payment|admin|ban|banned|relay|socket|protocol|packet|cipher|crypto|login|account|monitor|cloud|userscripts|inject|bootstrap|exploit|password)(?:[-_/]|\.|$)/i.test(p) ||
        /(?:^developers\/(?:handoffs\/temp|tests\/fixtures)\/|(?:bannedUID|\.env|\.pem|\.key|lockfile|package-lock|generated-hashes))/i.test(p)) return 'restricted';
    if (cls === 'unclassified') return 'unreviewed';
    if (cls !== 'first-party-source' && !(cls === 'generated-output' && /^(?:releases|news)\/.+\.html$/.test(p))) return cls;
    if (!catalogKinds.test(ext)) return 'unsupported-format';
    return null;
}

function catalogSafeHeading(value: string): string | null {
    const text=value.replace(/<[^>]*>/g,' ').replace(/&amp;/gi,'&').replace(/&(?:nbsp|ndash|mdash);/gi,' ')
        .replace(/\s+/g,' ').trim();
    return /^[\p{L}\p{N}][\p{L}\p{N} .,:()&'’/!?–-]{1,119}$/u.test(text)&&
        !/(?:secret|token|password|credential|bypass|exploit|captcha|cipher|crypto|login|account|payment|private|webhook|[a-f0-9]{24,})/i.test(text)?text:null;
}
interface CatalogMetadata {
    symbols?: Array<[string, number, number, string]>;
    headings?: Array<[string, number]>;
    dataKeys?: string[];
    symbolCount?: number;
    headingCount?: number;
}
const catalogSymbolLimit=256, catalogHeadingLimit=48;
const catalogDataKeys=new Set('title description resources changelog fullChangelog supportedGames platforms featureMatrix controls legendModHotkeys features faq glossary languages totalLanguages defaultLanguage translationSystem mechanics modes modules totalModules totalHotkeyBindings presets themeProperties totalSettings categories schemaFacts behaviorFacts presetFacts techniques officialWebsite documentation version'.split(' '));
function catalogMetadata(ts: TsCompiler, p: string, text: string): CatalogMetadata {
    const metadata: CatalogMetadata={};
    const ext=path.extname(p).slice(1).toLowerCase();
    if (/^(?:ts|cts|mts|js|cjs|mjs)$/.test(ext)) {
        const product=sourceKnowledgeProduct(ts,[{source:p,output:p}],new Map([[p,text]]),()=>true);
        const result=JSON.parse(product.bytes) as {files:Array<{symbols:Array<[string,number,number,string]>}>};
        const symbols=result.files[0]?.symbols||[];
        metadata.symbolCount=symbols.length;
        if(symbols.length)metadata.symbols=symbols.slice(0,catalogSymbolLimit);
    } else if(ext==='md'||ext==='html') {
        const headings:Array<[string,number]>=[];
        let count=0;
        const add=(raw:string,line:number):void=>{
            const h=catalogSafeHeading(raw);
            if(!h)return;
            count++;
            if(headings.length<catalogHeadingLimit)headings.push([h,line]);
        };
        if(ext==='md'){
            let fence='';
            text.split('\n').forEach((line,i)=>{
                const mark=/^\s*(\x60{3,}|~{3,})(.*)$/.exec(line);
                if(mark){
                    if(!fence)fence=mark[1]!;
                    else if(mark[1]![0]===fence[0]&&mark[1]!.length>=fence.length&&!mark[2]!.trim())fence='';
                    return;
                }
                if(fence)return;
                const h=/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
                if(h)add(h[1]!,i+1);
            });
        }else{
            // Preserve offsets and line numbers while omitting non-editorial raw-text elements.
            const mask=(s:string):string=>s.replace(/[^\n]/g,' ');
            const clean=text.replace(/<!--[\s\S]*?(?:-->|$)/g,mask)
                .replace(/<(script|style|svg|noscript|template|textarea|pre|select|canvas|iframe|video|audio|form|nav|footer)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,mask);
            let at=0,line=1;
            for(const m of clean.matchAll(/<(title|h[1-6])\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)){
                const next=m.index;
                for(let i=at;i<next;i++)if(clean.charCodeAt(i)===10)line++;
                at=next;
                add(m[2]!,line);
            }
        }
        metadata.headingCount=count;
        if(headings.length)metadata.headings=headings;
    }else if(ext==='json'||ext==='jsonld'){
        // Only fixed public schema labels, never arbitrary keys or values.
        try{
            const value:unknown=JSON.parse(text);
            if(value&&typeof value==='object'&&!Array.isArray(value)){
                const keys=Object.keys(value).filter(k=>catalogDataKeys.has(k)).sort();
                if(keys.length)metadata.dataKeys=keys;
            }
        }catch{/* Non-JSON text remains a path-only record. */}
    }
    return metadata;
}
function catalogMetadataHash(r: CatalogRecord): string {
    return lfSha256(JSON.stringify([r.kind,r.extension,r.sha256,r.bytes,r.lines,r.symbolCount??null,r.headingCount??null,r.symbols??null,r.headings??null,r.dataKeys??null]));
}
function validCatalogMetadata(r: CatalogRecord): boolean {
    const count=(n:number|undefined,len:number,limit:number):boolean=>
        n===undefined?len===0:Number.isSafeInteger(n)&&n>=0&&len===Math.min(n,limit);
    const line=(n:number):boolean=>Number.isSafeInteger(n)&&n>=1&&n<=r.lines;
    if(!r||!Number.isSafeInteger(r.lines)||r.lines<1||!Number.isSafeInteger(r.bytes)||r.bytes<1||
        typeof r.sha256!=='string'||!/^[a-f0-9]{64}$/.test(r.sha256)||typeof r.extension!=='string'||!catalogKinds.test(r.extension))return false;
    const code=/^(?:ts|cts|mts|js|cjs|mjs)$/.test(r.extension), section=/^(?:md|html)$/.test(r.extension);
    if(code!==(r.symbolCount!==undefined)||section!==(r.headingCount!==undefined)||
        (!code&&r.symbols!==undefined)||(!section&&r.headings!==undefined)||
        (!/^(?:json|jsonld)$/.test(r.extension)&&r.dataKeys!==undefined))return false;
    if(r.symbols!==undefined&&(!Array.isArray(r.symbols)||r.symbols.length>catalogSymbolLimit||
        r.symbols.some(s=>!Array.isArray(s)||s.length!==4||typeof s[0]!=='string'||!/^[A-Za-z_$][A-Za-z0-9_$]{1,95}$/.test(s[0])||
            /(?:auth|captcha|credential|secret|token|payment|admin|relay|socket|protocol|packet|cipher|crypto|login|account|exploit|bypass|password)/i.test(s[0])||
            !line(s[1])||!line(s[2])||s[2]<s[1]||!['class','interface','type','function','method'].includes(s[3]))))return false;
    if(r.headings!==undefined&&(!Array.isArray(r.headings)||r.headings.length>catalogHeadingLimit||
        r.headings.some(h=>!Array.isArray(h)||h.length!==2||typeof h[0]!=='string'||catalogSafeHeading(h[0])!==h[0]||!line(h[1]))))return false;
    if(r.dataKeys!==undefined&&(!Array.isArray(r.dataKeys)||r.dataKeys.length>catalogDataKeys.size||
        r.dataKeys.some((k,i)=>!catalogDataKeys.has(k)||(i>0&&r.dataKeys![i-1]!>=k))))return false;
    return count(r.symbolCount,r.symbols?.length||0,catalogSymbolLimit)&&
        count(r.headingCount,r.headings?.length||0,catalogHeadingLimit)&&r.metadataSha256===catalogMetadataHash(r);
}

function repositoryKnowledge(check: boolean, rebuild: boolean): void {
    type RecordMatcher = (p: string) => CatalogLedger['records'][number] | null;
    const inv = require('../audit/inventory.js') as {
        ext(p: string): string;
        globMatcher(rows: CatalogLedger['records']): RecordMatcher;
    };
    const ledgerPath=path.join(ROOT,'developers/audit/ownership.json');
    const ledgerBytes=fs.readFileSync(ledgerPath);
    const ledger=JSON.parse(ledgerBytes.toString('utf8')) as CatalogLedger;
    const match = inv.globMatcher(ledger.records);
    const tracked = () => cp.execFileSync('git',['ls-files','-z'],{cwd:ROOT,encoding:'utf8',maxBuffer:16*1024*1024}).split('\0').filter(Boolean).sort();
    const paths = [...new Set(tracked())].filter(p=>p!==REPOSITORY_KNOWLEDGE);
    const target = path.join(ROOT,REPOSITORY_KNOWLEDGE);
    const ts = loadCompiler();
    const generatorHash=lfSha256(fs.readFileSync(__filename,'utf8')+'\n'+ts.version);
    const prior = new Map<string,CatalogRecord>();
    const verifiedPrior = new Map<string,CatalogRecord>();
    const cacheFile = path.join(CACHE_DIR, 'repository-metadata-v1.json');
    const cacheKey = sha256(JSON.stringify([generatorHash, process.version, catalogPolicy,
        fingerprint(ts.sys.getExecutingFilePath()), fingerprint(path.join(DEV, 'audit/inventory.js'))]));
    const independent = rebuild || process.env['LM_FULL_GENERATION_CHECK'] === '1';
    if (!independent) {
        try {
            const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as { key: string; records: CatalogRecord[]; digest: string };
            if (cached.key === cacheKey && Array.isArray(cached.records) &&
                cached.digest === sha256(JSON.stringify([cacheKey, cached.records]))) {
                for (const f of cached.records) if (validCatalogMetadata(f)) {
                    const k = f.kind+':'+f.extension+':'+f.sha256;
                    verifiedPrior.set(k, f);
                    prior.set(k, f);
                }
            }
        } catch { verifiedPrior.clear(); prior.clear(); }
    }
    /* A committed index may speed up a writer, but never proves the
     * independent comparison. Only locally extracted entries do. */
    if (!check && !independent && fs.existsSync(target)) {
        try {
            const old = JSON.parse(fs.readFileSync(target,'utf8')) as {version:number; policy:number; generatorHash:string; files:CatalogRecord[]};
            if (old.version===1 && old.policy===catalogPolicy && old.generatorHash===generatorHash && Array.isArray(old.files)&&old.files.length<=paths.length)
                for (const f of old.files) {
                    const k = f.kind+':'+f.extension+':'+f.sha256;
                    if (!prior.has(k) && validCatalogMetadata(f)) prior.set(k, f);
                }
        } catch { /* local verified entries remain valid */ }
    }
    const verified = new Map<string,CatalogRecord>();
    const before = new Map<string,string|null>();
    const snapshot = (p: string): void => {
        const abs=path.join(ROOT,p);
        before.set(abs,fs.existsSync(abs)?crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex'):null);
    };
    snapshot(REPOSITORY_KNOWLEDGE);
    before.set(ledgerPath,crypto.createHash('sha256').update(ledgerBytes).digest('hex'));
    for(const p of ['developers/tools/build-typescript.js','developers/audit/inventory.js','developers/package.json'])snapshot(p);
    const excluded: Record<string,number> = {};
    const counts: Record<string,number> = {};
    const skip = (reason: string): void => { excluded[reason]=(excluded[reason]||0)+1; };
    const groups = new Map<string,CatalogRecord>();
    let reused=0, parsed=0, indexed=0;
    const realRoot=fs.realpathSync(ROOT);
    const decoder = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
    for (const p of paths) {
        const ext=inv.ext(p), row=match(p);
        const cls=ledger.profiles[row?.profiles[ext]||'']?.class||'unclassified';
        const reason=catalogExclusion(p,cls,ext);
        if (reason) {skip(reason);continue;}
        const abs=path.join(ROOT,p);
        const stat=fs.lstatSync(abs, {throwIfNoEntry:false});
        if(!stat)throw Error('Tracked source missing; stage deletions before generation: '+p);
        if (!stat.isFile() || stat.isSymbolicLink()) {skip('non-regular');continue;}
        const real=path.relative(realRoot,fs.realpathSync(abs)).split(path.sep).join('/');
        if(real!==p&&(process.platform!=='win32'||real.toLowerCase()!==p.toLowerCase())){skip('aliased-path');continue;}
        if (stat.size>8*1024*1024) {skip('oversize');continue;}
        const raw=fs.readFileSync(abs);
        if(raw.length>8*1024*1024){skip('oversize');continue;}
        let normalized: string;
        // Strict UTF-8 validation still happens for every source. LF-only
        // UTF-8 bytes are already their canonical representation, including BOM.
        const hasCR = raw.includes(13);
        try { normalized=decoder.decode(raw); if (hasCR) normalized=normalized.replace(/\r\n/g,'\n'); }
        catch {skip('non-utf8');continue;}
        if (normalized.includes('\0') || !normalized.trim()) {skip('empty-or-binary');continue;}
        const rawHash=crypto.createHash('sha256').update(raw).digest('hex');
        if(before.has(abs)&&before.get(abs)!==rawHash)throw Error('Knowledge input changed during generation: '+p);
        before.set(abs,rawHash);
        const kind=/^(?:ts|cts|mts|js|cjs|mjs|py|rs|css|sh|bat)$/.test(ext)?'source':
            /^(?:releases|news)\//.test(p)||/changelog|history/i.test(p)?'history':
            ext==='html'?'page':/^(?:md|txt|tex)$/.test(ext)?'documentation':'data';
        const sha256=hasCR?lfSha256(normalized):rawHash, key=kind+':'+ext+':'+sha256;
        indexed++; counts[kind]=(counts[kind]||0)+1;
        const duplicate=groups.get(key);
        if (duplicate) {duplicate.paths.push(p);continue;}
        const rec:CatalogRecord={paths:[p],kind,extension:ext,sha256,bytes:hasCR?Buffer.byteLength(normalized):raw.length,lines:normalized.split('\n').length,metadataSha256:''};
        const old=prior.get(key);
        if (old && old.bytes===rec.bytes && old.lines===rec.lines) {
            if(old.symbolCount!==undefined)rec.symbolCount=old.symbolCount;
            if(old.symbols!==undefined)rec.symbols=old.symbols;
            if(old.headingCount!==undefined)rec.headingCount=old.headingCount;
            if(old.headings!==undefined)rec.headings=old.headings;
            if(old.dataKeys!==undefined)rec.dataKeys=old.dataKeys;
            reused++;
        }else{
            Object.assign(rec,catalogMetadata(ts,p,normalized));
            parsed++;
        }
        rec.metadataSha256=catalogMetadataHash(rec);
        if(!validCatalogMetadata(rec))throw Error('Invalid extracted knowledge metadata: '+p);
        if (!old || old.bytes!==rec.bytes || old.lines!==rec.lines || verifiedPrior.get(key)===old) verified.set(key,rec);
        groups.set(key,rec);
    }
    const sortedCounts=(o:Record<string,number>):Record<string,number>=>Object.fromEntries(Object.entries(o).sort(([a],[b])=>a<b?-1:a>b?1:0));
    if(indexed+Object.values(excluded).reduce((a,b)=>a+b,0)!==paths.length)throw Error('Incomplete repository knowledge accounting');
    const document={version:1,policy:catalogPolicy,generatorHash,repository:'jimboy3100/jimboy3100.github.io',
        hash:'sha256 of UTF-8 LF-normalized source',provenance:'repository-relative paths; one-based line numbers; resolve against the matching published tree',
        trackedPaths:paths.length,indexedPaths:indexed,uniqueRecords:groups.size,counts:sortedCounts(counts),excluded:sortedCounts(excluded),
        structuredKnowledge:paths.filter(p=>/^knowledge\/[^/]+\.(?:json|jsonld|ttl|rdf)$/.test(p)),
        files:[...groups.values()]};
    const bytes=JSON.stringify(document)+'\n';
    if (Buffer.byteLength(bytes)>2*1024*1024) throw Error('Repository knowledge exceeds 2 MiB metadata budget');
    if (check) {
        if (!fs.existsSync(target)||fs.readFileSync(target,'utf8')!==bytes) throw Error('Stale repository knowledge; run build-typescript.js --write-repository-knowledge --all');
    } else {
        if (JSON.stringify([...new Set(tracked())].filter(p=>p!==REPOSITORY_KNOWLEDGE))!==JSON.stringify(paths)) throw Error('Tracked paths changed during generation');
        publishProducts([{source:'developers/audit/ownership.json',output:REPOSITORY_KNOWLEDGE,bytes}],before);
    }
    /* Cache only independently extracted records, and only after the actual
     * output has passed comparison/publication. Never use a published index
     * as evidence for its own validity. Every invocation still reads and
     * hashes the actual source bytes and reconstructs the complete index. */
    if (verified.size) {
        const records = [...verified.values()];
        const tmp = cacheFile + '.' + process.pid + '.tmp';
        try {
            fs.mkdirSync(CACHE_DIR, { recursive: true });
            fs.writeFileSync(tmp, JSON.stringify({ key: cacheKey, records, digest: sha256(JSON.stringify([cacheKey, records])) }));
            fs.renameSync(tmp, cacheFile);
        } catch (_) { try { fs.unlinkSync(tmp); } catch (__) { /* optional cache */ } }
    }
    console.log('Repository knowledge: '+indexed+' paths, '+groups.size+' unique records, '+Buffer.byteLength(bytes)+' bytes; '+parsed+' extracted, '+reused+' reused'+(check?' (verified)':''));
}

function classicProducts(ts: TsCompiler, rows: readonly SourceRow[], scope: BuildScope, cacheFile: string | null = CLASSIC_CACHE,
    includeSourceKnowledge = true):
    { products: BuiltProduct[]; allProducts: BuiltProduct[]; stats: CompileStats } {
    const sources = new Map<string, string>();
    for (const row of rows) sources.set(row.source, fs.readFileSync(path.join(ROOT, row.source), 'utf8'));
    const compiled = compileSources(ts, rows, sources, scope, cacheFile);
    const rawProducts = rows.map(row => {
        const source = sources.get(row.source), code = compiled.codes.get(row.source);
        if (source === undefined || code === undefined) throw new Error('Missing compiled source: ' + row.source);
        return { ...row, bytes: emitArtifact(row, source, code) };
    });
    const products = composeVendorArtifacts(composeCoreLoaderArtifacts(ts, [...rows], rawProducts));
    const built = [...products, ...buildMirrorProducts(products), ...composeInlinePages(activeInlineRegions(rows), products)];
    const builtMap = new Map(built.map(p => [p.output, p.bytes]));
    const toolKey = classicToolKey(ts, classicToolInputs());
    const allProducts = [...built, ...(includeSourceKnowledge ? [sourceKnowledgeProduct(ts, rows, sources)] : []),
        tsSourceMapsProduct(ts, rows, sources, builtMap, toolKey), ledgerProduct('classic',
        hashLedgerEntries(classicLedgerEntries(rows), sources, builtMap))];
    return { products, allProducts, stats: compiled.stats };
}

/* Reuse only a completed, non-seeded classic emission comparison or publication.
 * This proof covers output equality, not semantic diagnostics or release tests.
 * Fingerprint actual input/output bytes, including the compiler implementation.
 * No Git branch, timestamp or successful exit code alone is sufficient.
 * An independent --all check always recomputes the outputs. */
function classicProofKey(ts: TsCompiler, snapshot: ReadonlyMap<string, string | null>): string {
    return sha256(JSON.stringify([1, path.resolve(ROOT), process.version, ts.version,
        fingerprint(ts.sys.getExecutingFilePath()), [...snapshot].sort((a, b) => a[0].localeCompare(b[0], 'en'))]));
}
function hasClassicProof(key: string): boolean {
    try {
        const proof = JSON.parse(fs.readFileSync(CLASSIC_PROOF, 'utf8')) as { version?: unknown; key?: unknown; digest?: unknown };
        return proof.version === 1 && proof.key === key && proof.digest === sha256('classic-verified-output:' + key);
    } catch (_) { return false; }
}
function saveClassicProof(key: string): void {
    const tmp = CLASSIC_PROOF + '.' + process.pid + '.tmp';
    try {
        fs.mkdirSync(CACHE_DIR, { recursive: true });
        fs.writeFileSync(tmp, JSON.stringify({ version: 1, key, digest: sha256('classic-verified-output:' + key) }));
        fs.renameSync(tmp, CLASSIC_PROOF);
    } catch (_) { try { fs.unlinkSync(tmp); } catch (__) { /* optional cache */ } }
}
async function main(argv: string[]): Promise<void> {
    const mode = argv[0];
    if(mode==='--write-repository-knowledge'||mode==='--check-repository-knowledge') {
        if(argv.length>2||(argv.length===2&&argv[1]!=='--all'))throw Error('Invalid repository knowledge arguments');
        repositoryKnowledge(mode==='--check-repository-knowledge',argv.includes('--all'));return;
    }
    if(mode==='--write-source-knowledge') {
        if (argv.length !== 1) throw Error('Usage: build-typescript.js --write-source-knowledge');
        const ts = loadCompiler(), rows = manifest(), before = buildSnapshot(rows);
        const sources = new Map(rows.map(row => [row.source, fs.readFileSync(path.join(ROOT, row.source), 'utf8')]));
        publishProducts([sourceKnowledgeProduct(ts, rows, sources)], before);
        console.log('Public source knowledge refreshed'); return;
    }
    if(mode==='--check-source-knowledge') {
        const ts=loadCompiler(), rows=manifest();
        const sources=new Map(rows.map(row=>[row.source,fs.readFileSync(path.join(ROOT,row.source),'utf8')]));
        const outputs=new Map(rows.map(row=>[row.output,fs.existsSync(path.join(ROOT,row.output))?fs.readFileSync(path.join(ROOT,row.output),'utf8'):'']));
        const product=sourceKnowledgeProduct(ts,rows,sources);
        if(!fs.existsSync(path.join(ROOT,product.output))||fs.readFileSync(path.join(ROOT,product.output),'utf8')!==product.bytes)throw Error('Stale source knowledge; run build-typescript.js --write');
        const tsMaps=tsSourceMapsProduct(ts,rows,sources,outputs,classicToolKey(ts,classicToolInputs()));
        if(!fs.existsSync(path.join(ROOT,tsMaps.output))||fs.readFileSync(path.join(ROOT,tsMaps.output),'utf8')!==tsMaps.bytes)throw Error('Stale TS source maps; run build-typescript.js --write');
        console.log('Public source knowledge verified');return;
    }
    const verify = mode === '--write' && argv.includes('--verify');
    if (argv.filter(a => a === '--verify').length > (verify ? 1 : 0)) throw Error('--verify is accepted once, with --write only');
    const extra = verify ? argv.slice(1).filter(a => a !== '--verify') : argv.slice(1);
    const scopeArgs = mode === '--write' ? (extra.length === 0 || (extra.length === 1 && extra[0] === '--all') ||
        (extra.length === 2 && extra[0] === '--changed')) : mode === '--check' ? (extra.length === 0 || (extra.length === 1 && extra[0] === '--all')) : true;
    if (!['--check', '--write', '--parity'].includes(mode!) || (mode === '--parity' && argv.length < 2) || !scopeArgs) {
        throw new Error('Usage: build-typescript.js --check [--all] | --write [--all | --changed <git-ref>] [--verify] | --parity <baseline-ref> [output.js ...]');
    }
    const ts = loadCompiler();
    const rows = manifest();
    checkSourceConfig(rows);
    const before = mode === '--parity' ? null : buildSnapshot(rows, verify);
    const independent = extra[0] === '--all' || process.env['LM_FULL_GENERATION_CHECK'] === '1';
    if (mode === '--check' && before && !independent) {
        const key = classicProofKey(ts, before);
        if (hasClassicProof(key)) {
            assertSameSnapshot(before, buildSnapshot(rows));
            console.log('TypeScript check ok: ' + rows.length + ' classic scripts (reused exact verified input/output snapshot)');
            return;
        }
    }
    const tc = require('./typecheck.js') as TypecheckMod;
    const scope: BuildScope = mode === '--parity' || independent ? { kind: 'all' }
        : extra[0] === '--changed' ? { kind: 'changed', ref: extra[1]!, changed: changedSince(extra[1]!) } : { kind: 'cache' };
    /* Start routine strict checks while the main process computes candidate
     * outputs. All writers remain behind the same content snapshot and
     * must await every diagnostic and contract result before publication. */
    const runFixtures = independent;
    const compiler = mode === '--write' ? tc.findTsc() : null;
    if (compiler && !compiler.tsc) throw Error('Pinned TypeScript ' + compiler.want + ' required for build' +
        (compiler.found.length ? '; found ' + compiler.found.join(', ') : ''));
    const configs = mode === '--write' ? tc.mandatoryBrowserProjects(tc.CONFIG, tc.PROBES_CONFIG, verify ? tc.LOADER_CONFIGS : []) : [];
    if (verify) {
        const deps = tc.devDeps();
        if (deps.length) throw Error('Toolchain contract failure:\n' + deps.join('\n'));
    }
    const checksPending = verify && !runFixtures && compiler?.tsc ? tc.parallelBrowserChecks(compiler.tsc, configs, true) : null;
    const { products, allProducts: withLedger, stats } = classicProducts(ts, rows, scope,
        mode === '--parity' ? null : CLASSIC_CACHE, independent && mode !== '--parity');
    // Generation and the CLI checks may overlap; delay the expensive contract
    // worker until generation has finished to keep at most two heavy lanes.
    const flowPending = verify ? tc.anyFlowInWorker(runFixtures) : null;
    const allProducts = mode === '--parity' ? withLedger.filter(p => p.output !== LEDGER && p.output !== SOURCE_KNOWLEDGE && p.output !== TS_SOURCE_MAPS) : withLedger;
    if (mode === '--parity') {
        const sha = gitCommit(argv[1]!);
        const wanted = argv.slice(2);
        if (new Set(wanted).size !== wanted.length) throw new Error('duplicate parity output');
        const known = new Set(products.map(p => p.output));
        for (const p of wanted) if (!known.has(p)) throw new Error('unregistered parity output: ' + p);
        const select = wanted.length ? products.filter(p => wanted.includes(p.output)) : products;
        for (const p of select) {
            const old = cp.execFileSync('git', ['-C', ROOT, 'show', sha + ':' + p.output],
                { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
            const kind = verifyExecutableParity(ts, old, p.bytes, p.output);
            console.log('parity ok (' + kind + '): ' + p.output + ' against ' + sha);
        }
        console.log('Migration parity: ' + select.length + '/' + products.length + ' outputs');
        return;
    }
    if (mode === '--write') {
        // Full project semantic check AND candidate-aware contracts BEFORE writing any runtime outputs.
        let totalFiles = 0;
        const results = checksPending ? await checksPending : configs.map(cfg => tc.check(compiler!.tsc!, cfg));
        for (const sem of results) {
            totalFiles += sem.files;
            if (!sem.ok) {
                if (sem.out) console.error(sem.out);
                throw new Error('Typecheck failed; no generated JS written' + (sem.failed ? ': ' + sem.failed : ''));
            }
        }
        const candProblems = tc.contracts(artifactReader(ROOT, allProducts));
        if (candProblems.length) {
            throw new Error('Candidate contract failure; no generated JS written:\n' + candProblems.join('\n'));
        }
        if (flowPending) {
            const flow = await flowPending;
            if ('error' in flow) throw Error('Typecheck failed: ' + flow.error);
            if (flow.problems.length) throw Error('Typecheck failed: any-flow/declaration contracts:\n' + flow.problems.join('\n'));
            console.log('Typecheck contracts: loader projects, dependency, any-flow and Window/declarations passed (' + flow.ms + ' ms; synthetic fixtures ' + (runFixtures ? 'included' : 'unchanged, reserved for full check') + ')');
        }
        if (before) assertSameSnapshot(before, buildSnapshot(rows, verify));
        const n = publishProducts(allProducts, before || new Map());
        if (before && stats.seeded === 0) {
            /* Use only the expected post-publication bytes, never accept an
             * unrelated concurrent edit as part of a successful proof. */
            const expected = new Map(before);
            for (const product of allProducts) expected.set(path.join(ROOT, product.output), sha256(Buffer.from(product.bytes, 'utf8')));
            const actual = buildSnapshot(rows);
            if ([...actual].every(([file, hash]) => expected.has(file) && expected.get(file) === hash) &&
                allProducts.every(product => actual.has(path.join(ROOT, product.output)))) {
                saveClassicProof(classicProofKey(ts, actual));
            }
        }
        console.log('TypeScript write ok:', n, 'updated /', products.length, 'registered (' + totalFiles + ' files strict, 0 errors; ' + describeCompile(stats) + ')');
        return;
    }
    const diskProblems = tc.contracts(artifactReader(ROOT, allProducts));
    if (diskProblems.length) {
        throw new Error('Contract verification failed:\n' + diskProblems.join('\n'));
    }
    let stale = 0;
    for (const p of allProducts) {
        const out = path.join(ROOT, p.output);
        const expected = Buffer.from(p.bytes, 'utf8');
        const actual = fs.existsSync(out) ? fs.readFileSync(out) : null;
        if (actual && actual.equals(expected)) continue;
        console.error('STALE: ' + p.output);
        stale++;
    }
    if (stale) throw new Error(stale + ' stale TypeScript output(s); run --write');
    if (before) {
        assertSameSnapshot(before, buildSnapshot(rows));
        if (stats.seeded === 0) saveClassicProof(classicProofKey(ts, before));
    }
    console.log('TypeScript check ok: ' + products.length + ' classic scripts (' + describeCompile(stats) + ')');
}

const api = {
    loadCompiler, compileClassic, canonicalJs, jsSyntaxSignature, verifyExecutableParity,
    userHeader, emitArtifact, artifactReader, assertInlineScriptText, replaceInlineClassicRegion, composeInlinePages, inlineRegionBodySpan, activeInlineRegions, INLINE_CLASSIC_REGIONS,
    classicProducts, changedSince, sourceKnowledgeProduct, publicKnowledgePath, catalogMetadata, catalogMetadataHash, validCatalogMetadata, catalogExclusion,
    manifest, classicSourceProject, compatibilityMirrorMappings, mirrorText, checkSourceConfig, buildSnapshot, assertSameSnapshot, publishProducts, composeCoreLoaderArtifacts, FORMAT_ONLY_APPROVED,
    LEDGER, lfSha256, ledgerKey, classicLedgerEntries, hashLedgerEntries, parseLedger, ledgerText, mergeLedger, readLedger, ledgerProduct, ledgerDigest, verifyLedger
};
Object.assign(module.exports, api);
if (require.main === module) {
    void main(process.argv.slice(2)).catch((e: unknown) => { console.error(e instanceof Error ? e.message : String(e)); process.exitCode = 1; });
}
export = api;
