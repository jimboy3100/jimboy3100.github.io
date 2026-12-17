#!/usr/bin/env node
/* Type check (owner audit "new 6", ARCH-03; typed contracts + #82 Phase 1 classic TS).
 * Checks the registered TypeScript sources strictly; no .js file is checked (every developers/tsconfig*.json
 * has allowJs: false and checkJs: false; build-typescript.js and build-node-typescript.js refuse a config that weakens that).
 *   developers/tsconfig.check.json  all canonical engine/module files listed in "files", plus
 *     the page's globals and domain contracts in developers/types/ (lm-globals.d.ts references one
 *     .d.ts per domain). Native .ts files are built locally to sibling classic .js scripts via
 *     developers/tools/build-typescript.js; GitHub Pages serves those .js files as committed.
 *   developers/tsconfig.probes.json  the browser probe sources (developers/tests/probes/).
 *   developers/tsconfig.loader-userscript.json, tsconfig.loader-extension.json  the loader sources of
 *     developers/loader/ (generator inputs of LMexpress.user.js and extension/content.js, own globals: env.d.ts).
 *   All four projects are mandatory (a missing one fails), and before each is compiled its effective
 *   options (tsc --showConfig) are audited: strict flags not weakened one by one, browser target,
 *   libraries and no ambient types, explicit roots equal to the resolved ones, required declarations.
 *
 * Before the checker (command line only), two quick checks that need no TypeScript:
 *   - developers/types/settings.generated.d.ts is up to date with LM_SETTINGS_SCHEMA / DEFAULTS
 *     (node developers/tools/gen-settings-types.js writes it);
 *   - the contracts list what the code has: LmCounterName = the counter NAMES of profiler.js,
 *     LmServerType (every serverType connect() sets) less LmUnrecordedServerType = LM_REPLAY_PROTOCOLS
 *     (replay-runtime.js).
 *
 * The checker must be the TypeScript version pinned in developers/package.json (devDependencies).
 * It is looked for, in this order: a typescript package Node finds from developers/ (cd developers &&
 * npm ci), the one of the main checkout when this is a linked git worktree (the worktrees under
 * C:\Github_repos\lm-folders-to-be-merged have no node_modules of their own), the tsc command on
 * the PATH (npm install -g typescript@<pinned>). No checker of the pinned version, or one that does
 * not start: the check FAILS (exit 1) and names the versions it found. It never prints ok without
 * having run the checker.
 * The dev dependency contract (devDeps, also run by developers/tools/doctor.js): package-lock.json records the
 * devDependencies of package.json at their pinned versions, the @types/node major equals engines.node, and the
 * pixi.js pin (the types of the vendored PixiJS, developers/types/pixi-global.d.ts) is the version of the
 * LMexpress/vendor/pixi-<version>.min.js bundle and of render-pixi-init.js _lmPixiVer.
 * skipLibCheck: the two browser projects load the pixi.js declarations, which TypeScript cannot check under
 * exactOptionalPropertyTypes (one defect in pixi.js's own AbstractBitmapFont.d.ts), so they set skipLibCheck
 * (owner decision 2026-12-07). That would also stop the check of LM's own declaration files; the any-flow pass
 * checks them instead (ownDeclarationProblems: every .d.ts of the program outside node_modules, without
 * skipLibCheck), so a type error in developers/types/ still fails.
 *   --contracts-only   only the quick checks; the checker part prints "typecheck SKIP", not ok.
 * After both projects pass, the any-flow pass (TS-06, below anyFlow) counts per file of tsconfig.check.json the
 * accesses through Window's any index, through the any index of LmConnection / LmCell / LmProtoMessage and on an
 * any receiver and prints the three totals.
 * In the same pass the typed renderer contract (MI-03, typedWindowContract): window.drawRender.noSuch() and
 * window.legendmod2.noSuch() must each give a "no such property" error (the renderer is DrawRender, not any).
 * No Window access may resolve through the index with a key that is not a known string (window[name], WF-5a):
 * each one fails, named by file and line (window.lmWinGet / lmWinSet of modules/utils/_namespace.js are the
 * one dynamic access); dynamicWindowContract proves it on a candidate with window[String(0)] appended.
 * Window has no index at all (WF-5b, windowIndexContract): in the program of every developers/tsconfig*.json
 * the merged Window interface and globalThis have no string index signature; each run proves the check with
 * a temporary .d.ts that adds one.
 * The check is incremental: tsc keeps what it learned (errors included) in
 * developers/.cache/browser-projects/ (not committed, one cache per project/worktree) and on the next run reads
 * again only the files that changed and those that depend on them (a .d.ts change: most of them).
 *
 * To check one more classic page script: write it as a .ts source, register it with its sibling .js output
 * in developers/typescript.sources.json and add the .ts to "files" of developers/tsconfig.check.json
 * (a browser probe: tsconfig.probes.json), declare in developers/types/ the globals it uses by bare name,
 * run node developers/tools/build-typescript.js --write (then --check and node --check on the output) and
 * this script, and fix what is a real error with types (a cast only where the code has already checked
 * the value, with a comment). Never hand-edit the generated .js. No TS suppression directive, no `any`
 * without a comment saying why.
 *   node developers/tools/typecheck.js */
'use strict';
import path = require('path');
import fs = require('fs');
import os = require('os');
import cp = require('child_process');
import wt = require('worker_threads');
import crypto = require('crypto');
const DEV = path.join(__dirname, '..');
const ROOT = path.join(DEV, '..');
const CONFIG = path.join(DEV, 'tsconfig.check.json');
const PROBES_CONFIG = path.join(DEV, 'tsconfig.probes.json');

type TsCompiler = typeof import('typescript');
type ObservedSystem = import('typescript').System & { getEnvironmentVariable?: (name: string) => string };
interface SourceAstMod {
    loadCompiler(): TsCompiler;
    sourceAst(ts: TsCompiler, text: string, fileName: string): import('typescript').SourceFile;
    all<T extends import('typescript').Node>(ts: TsCompiler, root: import('typescript').Node, pred: (n: import('typescript').Node) => n is T): T[];
    unique<T>(items: T[], label: string): T;
    variableDecl(ts: TsCompiler, sf: import('typescript').SourceFile, name: string): import('typescript').VariableDeclaration;
}
interface ExtractOpt {
    ts: TsCompiler;
    ast: SourceAstMod;
    read: (rel: string) => string;
    frozen?: boolean | undefined;
}
interface TscSpec {
    cmd: string;
    pre: string[];
    shell?: boolean | undefined;
    version: string;
}
interface CheckResult {
    ok: boolean;
    out: string;
    ms: number;
    files: number;
    errors: number;
    failed: string;
}
type GenSettingsTypesMod = typeof import('./gen-settings-types');

/* AST contract helpers: candidate-aware when `read` or pinned TypeScript is available; falls back to lexical checks only for disk-only `--contracts-only` without TS. */
function freezeArgAst(ts: TsCompiler, n: import('typescript').Expression | undefined): import('typescript').Expression | null {
    return n && ts.isCallExpression(n) &&
        ts.isPropertyAccessExpression(n.expression) &&
        ts.isIdentifier(n.expression.expression) &&
        n.expression.expression.text === 'Object' &&
        n.expression.name.text === 'freeze' && n.arguments.length === 1
        ? n.arguments[0]! : null;
}
function sortedUniqueMembers(a: string[], label: string): string[] {
    if (!a.length || new Set(a).size !== a.length) throw new Error(label + ': empty or duplicate members');
    return a.sort();
}
function unionOf(file: string, name: string, opt: ExtractOpt | null): string[] {
    const rel = 'developers/types/' + file;
    if (opt && opt.ts) {
        const ast = opt.ast, sf = ast.sourceAst(opt.ts, opt.read(rel), rel);
        const d = ast.unique(ast.all(opt.ts, sf, (n): n is import('typescript').TypeAliasDeclaration => opt.ts.isTypeAliasDeclaration(n) && n.name.text === name), name);
        const nodes = opt.ts.isUnionTypeNode(d.type) ? d.type.types : [d.type];
        return sortedUniqueMembers(nodes.map((n) => {
            if (!opt.ts.isLiteralTypeNode(n) || !opt.ts.isStringLiteral(n.literal)) throw new Error(name + ': not a literal union');
            return n.literal.text;
        }), name);
    }
    const m = new RegExp('type ' + name + ' = ([^;]+);').exec(fs.readFileSync(path.join(DEV, 'types', file), 'utf8'));
    return m ? (m[1]!.match(/'[^']*'/g) || []).map((s) => s.slice(1, -1)).sort() : [];
}
function arrayAfter(file: string, marker: string, opt: ExtractOpt | null): string[] {
    if (opt && opt.ts) {
        const ast = opt.ast, sf = ast.sourceAst(opt.ts, opt.read(file), file);
        const varName = marker.replace(/^var\s+/, '').replace(/\s*=\s*$/, '');
        const d = ast.variableDecl(opt.ts, sf, varName);
        const a = opt.frozen ? freezeArgAst(opt.ts, d.initializer) : d.initializer;
        if (!a || !opt.ts.isArrayLiteralExpression(a)) throw new Error(varName + ': not expected array');
        return sortedUniqueMembers(a.elements.map((n) => {
            if (!opt.ts.isStringLiteral(n)) throw new Error(varName + ': not a string');
            return n.text;
        }), varName);
    }
    const s = fs.readFileSync(path.join(ROOT, file), 'utf8'), i = s.indexOf(marker);
    const m = i < 0 ? null : /\[([^\]]*)\]/.exec(s.slice(i));
    return m ? (m[1]!.match(/'[^']*'/g) || []).map((x) => x.slice(1, -1)).sort() : [];
}
/* the contract checks: a list of problems (empty: ok) */
function contracts(readFn?: (rel: string) => string): string[] {
    const problems: string[] = [];
    const read = typeof readFn === 'function' ? readFn : (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
    let ts: TsCompiler | null = null, ast: SourceAstMod | null = null;
    try { ast = require('../tests/lib/source-ast.js') as SourceAstMod; ts = ast.loadCompiler(); } catch (_) { }
    if (typeof readFn === 'function' && !ts) problems.push('contracts: pinned TypeScript compiler required for candidate reads');
    const opt: ExtractOpt | null = ts && ast ? { ts, ast, read, frozen: false } : null;
    try {
        const gen = require('./gen-settings-types.js') as GenSettingsTypesMod;
        const stale = gen.check(typeof readFn === 'function' ? { read } : undefined);
        if (stale) problems.push(stale);
    } catch (e: unknown) { problems.push(e instanceof Error ? e.message : String(e)); }
    const same = (what: string, a: string[], b: string[]): void => {
        if (!a.length || JSON.stringify(a) !== JSON.stringify(b)) problems.push(what + ': ' + a.join(',') + ' (types) vs ' + b.join(',') + ' (code)');
    };
    try {
        same('LmCounterName (types/counters.d.ts) != profiler.js NAMES',
            unionOf('counters.d.ts', 'LmCounterName', opt),
            arrayAfter('LMexpress/engine/core/world/profiler.js', 'var NAMES = ', opt));
    } catch (e: unknown) { problems.push(e instanceof Error ? e.message : String(e)); }
    try {
        const servers = unionOf('connection.d.ts', 'LmServerType', opt);
        const unrecorded = unionOf('connection.d.ts', 'LmUnrecordedServerType', opt);
        if (!unrecorded.length) problems.push('LmUnrecordedServerType (types/connection.d.ts) not found');
        if (unrecorded.some((x) => servers.indexOf(x) === -1)) problems.push('LmUnrecordedServerType (types/connection.d.ts) is not a subset of LmServerType');
        same('LmServerType less LmUnrecordedServerType (types/connection.d.ts) != LM_REPLAY_PROTOCOLS',
            servers.filter((t) => unrecorded.indexOf(t) === -1),
            arrayAfter('LMexpress/engine/core/replay/replay-runtime.js', 'var LM_REPLAY_PROTOCOLS = ', opt ? { ...opt, frozen: true } : null));
    } catch (e: unknown) { problems.push(e instanceof Error ? e.message : String(e)); }
    return problems;
}

/* the TypeScript version developers/package.json pins (written there only; package-lock.json follows it) */
function pinned(): string {
    return devPin('typescript');
}

/* a devDependencies pin of developers/package.json without its range prefix ('' when absent) */
function devPin(name: string, dev: string = DEV): string {
    const pkg = JSON.parse(fs.readFileSync(path.join(dev, 'package.json'), 'utf8')) as { devDependencies?: Record<string, string> };
    return String((pkg.devDependencies || {})[name] || '').replace(/^[~^=v]+/, '');
}

/* the main checkout's developers/ when ROOT is a linked git worktree (null otherwise); asked once per process */
let mainDevCache: string | null | undefined;
function mainCheckoutDev(): string | null {
    if (mainDevCache !== undefined) return mainDevCache;
    try {
        const common = cp.execFileSync('git', ['-C', ROOT, 'rev-parse', '--path-format=absolute', '--git-common-dir'],
            { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
        const main = path.dirname(common);
        mainDevCache = path.resolve(main) !== path.resolve(ROOT) ? path.join(main, 'developers') : null;
    } catch (e) { mainDevCache = null; }
    return mainDevCache;
}

/* the global npm package folder (npm root -g), null when npm does not answer; asked once per process */
let globalRootCache: string | null | undefined;
function globalNpmRoot(): string | null {
    if (globalRootCache !== undefined) return globalRootCache;
    try {
        const out = cp.execSync('npm root -g', { cwd: DEV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 }).trim();
        globalRootCache = out && path.isAbsolute(out) ? out : null;
    } catch (e) { globalRootCache = null; }
    return globalRootCache;
}

/* The folders packages are resolved from, in order: developers/ (its node_modules: cd developers && npm ci),
 * the main checkout's developers/ when this is a linked worktree, the global npm root (asked only when the
 * first two do not have the package). Node's resolver starts from `from`; for the global root that is its
 * parent folder, from which Node looks in the root itself. */
interface PackageOrigin { from: string; where: string }
function packageOrigins(): Array<() => PackageOrigin | null> {
    return [
        () => ({ from: DEV, where: 'developers/node_modules' }),
        () => { const m = mainCheckoutDev(); return m ? { from: m, where: 'main checkout ' + path.join(m, 'node_modules') } : null; },
        () => { const g = globalNpmRoot(); return g ? { from: path.dirname(g), where: 'global npm root ' + g } : null; }
    ];
}

/* A dev dependency as the build tools find it: the first origin with the wanted version, else the first one
 * found at all (exact false); null when no origin has it. found: every version seen, with where. */
interface ResolvedPackage { dir: string; version: string; where: string; from: string; exact: boolean; found: string[] }
function resolvePackage(name: string, want?: string): ResolvedPackage | null {
    const found: string[] = [];
    let first: ResolvedPackage | null = null;
    for (const next of packageOrigins()) {
        const o = next();
        if (!o) continue;
        let file: string, version: string;
        try {
            file = require.resolve(name + '/package.json', { paths: [o.from] });
            version = String((JSON.parse(fs.readFileSync(file, 'utf8')) as { version?: unknown }).version || '');
        } catch (e) { continue; }
        found.push(version + ' (' + o.where + ')');
        const hit: ResolvedPackage = { dir: path.dirname(file), version, where: o.where, from: o.from, exact: !want || version === want, found };
        if (hit.exact) return hit;
        if (!first) first = hit;
    }
    return first;
}

/* @types/node for the Node projects (build-node-typescript.js typeRoots): the pinned version first */
function findTypesNode(): ResolvedPackage | null {
    return resolvePackage('@types/node', devPin('@types/node'));
}

/* The dev dependency contract of developers/package.json (problems; empty: ok): package-lock.json records the
 * same devDependencies and locks each exact pin at that version, engines.node is ">=<major>", and the
 * @types/node major equals it (the declarations describe the Node the tools run on). */
function devDeps(dev: string = DEV): string[] {
    const problems: string[] = [];
    let pkg: { devDependencies?: Record<string, string>; engines?: { node?: string } };
    let lock: { packages?: Record<string, { version?: string; devDependencies?: Record<string, string> }> };
    try {
        pkg = JSON.parse(fs.readFileSync(path.join(dev, 'package.json'), 'utf8')) as typeof pkg;
        lock = JSON.parse(fs.readFileSync(path.join(dev, 'package-lock.json'), 'utf8')) as typeof lock;
    } catch (e: unknown) { return ['devdeps: ' + (e instanceof Error ? e.message : String(e))]; }
    const want = pkg.devDependencies || {};
    const packages = lock.packages || {};
    const locked = (packages[''] || {}).devDependencies || {};
    for (const n of [...new Set([...Object.keys(want), ...Object.keys(locked)])].sort()) {
        const pin = want[n], at = (packages['node_modules/' + n] || {}).version;
        if (pin !== locked[n]) {
            problems.push('devdeps: ' + n + ' is ' + String(pin) + ' in package.json but ' + String(locked[n]) +
                ' in package-lock.json (cd developers && npm install --package-lock-only)');
        } else if (/^\d+\.\d+\.\d+$/.test(pin!) && at !== pin) {
            problems.push('devdeps: package-lock.json locks ' + n + ' ' + String(at) + ', package.json pins ' + pin);
        }
    }
    const engine = /^>=\s*(\d+)(?:\.\d+){0,2}$/.exec(String((pkg.engines || {}).node || '').trim());
    if (!engine) problems.push('devdeps: package.json engines.node must be ">=<major>"');
    const types = /^(\d+)\.\d+\.\d+$/.exec(String(want['@types/node'] || ''));
    if (!types) problems.push('devdeps: package.json pins no exact @types/node version');
    if (engine && types && engine[1] !== types[1])
        problems.push('devdeps: @types/node major ' + types[1] + ' differs from the engines.node major ' + engine[1]);
    if (want['pixi.js'] !== undefined) problems.push(...pixiPin(String(want['pixi.js']), path.join(dev, '..')));
    return problems;
}
/* the pixi.js types pin against the bundle it types: the one LMexpress/vendor/pixi-<v>.min.js file and
 * render-pixi-init.ts _lmPixiVer (a bundle bump without a types bump fails) */
function pixiPin(pin: string, root: string): string[] {
    const problems: string[] = [];
    let bundles: string[] = [];
    try {
        bundles = fs.readdirSync(path.join(root, 'LMexpress', 'vendor')).filter((n) => /^pixi-.+\.min\.js$/.test(n));
    } catch (e: unknown) { problems.push('devdeps: pixi.js: ' + (e instanceof Error ? e.message : String(e))); }
    if (bundles.length !== 1 || bundles[0] !== 'pixi-' + pin + '.min.js') {
        problems.push('devdeps: package.json pins pixi.js ' + pin + ' but LMexpress/vendor has ' + (bundles.join(', ') || 'no pixi bundle'));
    }
    let ver: string | null = null;
    try {
        const m = /_lmPixiVer:\s*'([^']*)'/.exec(fs.readFileSync(path.join(root, 'LMexpress/engine/core/render/render-pixi-init.ts'), 'utf8'));
        ver = m ? m[1]! : null;
    } catch (_) { ver = null; }
    if (ver !== pin) problems.push('devdeps: package.json pins pixi.js ' + pin + ' but render-pixi-init.ts _lmPixiVer is ' + String(ver));
    return problems;
}

/* the checker of the pinned version: { tsc, want, found } (tsc null when none; found: the other versions seen) */
function findTsc(): { tsc: TscSpec | null; want: string; found: string[] } {
    const want = pinned(), found: string[] = [];
    const pkg = (from: string): { cmd: string; pre: string[]; shell?: boolean; v: string; where: string } | null => {
        try {
            const js = require.resolve('typescript/lib/tsc.js', { paths: [from] });
            const p = JSON.parse(fs.readFileSync(path.join(path.dirname(js), '..', 'package.json'), 'utf8')) as { version: string };
            return { cmd: process.execPath, pre: [js], v: p.version, where: path.dirname(path.dirname(js)) };
        } catch (e) { return null; }
    };
    const onPath = (): { cmd: string; pre: string[]; shell: boolean; v: string; where: string } | null => {
        try {
            const out = cp.execSync('tsc --version', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
            const m = /Version (\S+)/.exec(out);
            return m ? { cmd: 'tsc', pre: [], shell: true, v: m[1]!, where: 'tsc on the PATH' } : null;
        } catch (e) { return null; }
    };
    for (const next of [() => pkg(DEV), () => { const m = mainCheckoutDev(); return m ? pkg(m) : null; }, onPath]) {
        const t = next();
        if (!t) continue;
        if (want && t.v === want) return { tsc: { cmd: t.cmd, pre: t.pre, shell: t.shell, version: 'Version ' + t.v }, want, found };
        found.push(t.v + ' (' + t.where + ')');
    }
    return { tsc: null, want, found };
}

/* the files a project checks: the JS and non-declaration TS entries of its "files" */
function countFiles(config: string): number {
    const cfg = JSON.parse(fs.readFileSync(config, 'utf8')) as { files: string[] };
    return cfg.files.filter((f) => /\.(?:[cm]?ts|tsx|[cm]?js|jsx)$/i.test(f) && !/\.d\.[cm]?ts$/i.test(f)).length;
}

/* Fail-closed audit of the EFFECTIVE options of the two browser projects (tsconfig.check.json and
 * tsconfig.probes.json), read from tsc --showConfig: strict=true alone still lets a config turn single
 * strict flags off, and a successful compile is no proof of strictness (REQUIRED_TRUE includes noUnusedLocals
 * and noUnusedParameters: every project of the six enforces them). Only for these two projects: the
 * Node, bot and test CommonJS projects have other reviewed libraries and ambient types. */
type JsonObject = Record<string, unknown>;
type CompilerCommand = Pick<TscSpec, 'cmd' | 'pre' | 'shell'>;
const NATIVE_ROOT = /\.(?:[cm]?ts|tsx)$/i;
const DECLARATION_ROOT = /\.d\.[cm]?ts$/i;
const STRICT_FLAGS = ['noImplicitAny', 'strictNullChecks', 'strictFunctionTypes',
    'strictBindCallApply', 'strictPropertyInitialization', 'noImplicitThis',
    'useUnknownInCatchVariables', 'alwaysStrict'] as const;
const REQUIRED_TRUE = ['strict', 'noEmit', 'noImplicitReturns', 'noImplicitOverride',
    'noFallthroughCasesInSwitch', 'exactOptionalPropertyTypes', 'noUnusedLocals', 'noUnusedParameters'] as const;
/* skipLibCheck is not required false here: see the header (ownDeclarationProblems checks LM's own .d.ts).
 * allowUnreachableCode and allowUnusedLabels false: unreachable statements and unused labels are errors, not
 * editor hints (ENGINEERING-MODERNISATION.md Phase 2; every project of the eight sets them). */
const REQUIRED_FALSE = ['allowJs', 'checkJs', 'allowUnreachableCode', 'allowUnusedLabels'] as const;
const FORBIDDEN_TRUE = ['noCheck', 'noResolve', 'noLib', 'skipDefaultLibCheck'] as const;

function configObject(value: unknown, label: string): JsonObject {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error(label + ': expected object');
    return value as JsonObject;
}
function configStrings(value: unknown, label: string): string[] {
    if (!Array.isArray(value) || !value.every((item: unknown) => typeof item === 'string')) {
        throw new Error(label + ': expected string array');
    }
    return value as string[];
}
function insideRoot(root: string, file: string): boolean {
    const rel = path.relative(root, file);
    return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}
function rootKey(file: string): string {
    const normalized = path.normalize(file);
    return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}
/* the compiler roots of a "files" list: native TS only, relative, inside the repository, existing files,
 * no duplicate by path or by physical identity, at least one implementation root */
function compilerRoots(value: unknown, config: string, root: string): Set<string> {
    const list = configStrings(value, config + ' files');
    if (!list.length) throw new Error(config + ': empty files list');
    const result = new Set<string>();
    const identities = new Set<string>();
    const realRoot = fs.realpathSync(root);
    for (const name of list) {
        if (!name || !NATIVE_ROOT.test(name) || path.isAbsolute(name)) {
            throw new Error(config + ': non-native or absolute compiler root: ' + name);
        }
        const absolute = path.resolve(path.dirname(config), name);
        if (!insideRoot(root, absolute)) throw new Error(config + ': root outside repository: ' + name);
        if (!fs.existsSync(absolute)) throw new Error(config + ': invalid compiler root: ' + name);
        const physical = fs.realpathSync(absolute);
        if (!insideRoot(realRoot, physical) || !fs.statSync(physical).isFile()) {
            throw new Error(config + ': invalid compiler root: ' + name);
        }
        if (result.has(rootKey(absolute)) || identities.has(rootKey(physical))) {
            throw new Error(config + ': duplicate compiler root: ' + name);
        }
        result.add(rootKey(absolute));
        identities.add(rootKey(physical));
    }
    if (![...result].some(name => !DECLARATION_ROOT.test(name))) throw new Error(config + ': no implementation roots');
    return result;
}
/* The two loader projects (tsconfig.loader-userscript.json, tsconfig.loader-extension.json): the programs that
 * developers/loader/build.js type checks before it writes LMexpress/LMexpress.user.js and
 * LMexpress/extension/content.js (env.d.ts, shared.ts and the loader's own source; ES2020 and DOM, no page
 * globals: a userscript or content script does not run in the game page's global scope). Same audit as the
 * browser projects with their own libraries and required declaration, and LM's declarations checked (no skipLibCheck). */
const LOADER_CONFIGS = ['tsconfig.loader-userscript.json', 'tsconfig.loader-extension.json'].map((n) => path.join(DEV, n));
/* adopted: the stricter options a project has taken up at zero violations (ENGINEERING-MODERNISATION.md Phase 2
 * compiler strictness); required true from then on, so the ratchet only goes up */
interface BrowserConfigProfile { libs: string[]; required: string[]; libCheck: boolean; adopted: string[] }
function configProfile(config: string): BrowserConfigProfile {
    const base = path.basename(config);
    if (LOADER_CONFIGS.some((p) => path.basename(p) === base)) return { libs: ['dom', 'es2020'], required: ['loader/env.d.ts'], libCheck: true, adopted: ['noPropertyAccessFromIndexSignature'] };
    if (base === 'tsconfig.probes.json') return { libs: ['dom', 'dom.iterable', 'es2022'], required: ['types/lm-globals.d.ts', 'tests/probes/probes.d.ts'], libCheck: false, adopted: ['noUncheckedIndexedAccess', 'noPropertyAccessFromIndexSignature'] };
    return { libs: ['dom', 'dom.iterable', 'es2022'], required: ['types/lm-globals.d.ts'], libCheck: false, adopted: ['noPropertyAccessFromIndexSignature'] };
}
/* raw: the config file as written; shown: its tsc --showConfig. Returns the implementation root count. */
function validateBrowserConfig(raw: unknown, shown: unknown, config: string, root: string): number {
    const profile = configProfile(config);
    const direct = configObject(raw, config);
    const effective = configObject(shown, config + ' --showConfig');
    const opts = configObject(effective['compilerOptions'], config + ' compilerOptions');
    for (const flag of REQUIRED_TRUE) if (opts[flag] !== true) throw new Error(config + ': expected ' + flag + '=true');
    for (const flag of REQUIRED_FALSE) if (opts[flag] !== false) throw new Error(config + ': expected ' + flag + '=false');
    for (const flag of profile.adopted) if (opts[flag] !== true) throw new Error(config + ': expected adopted ' + flag + '=true');
    for (const flag of STRICT_FLAGS) {
        if (opts[flag] !== undefined && opts[flag] !== true) throw new Error(config + ': weakened strict option ' + flag);
    }
    for (const flag of FORBIDDEN_TRUE) if (opts[flag] === true) throw new Error(config + ': forbidden ' + flag);
    if (profile.libCheck && opts['skipLibCheck'] !== false) throw new Error(config + ': expected skipLibCheck=false');
    if (typeof opts['target'] !== 'string' || opts['target'].toLowerCase() !== 'es2020') {
        throw new Error(config + ': unexpected compiler target');
    }
    const libs = configStrings(opts['lib'], config + ' lib').map(s => s.toLowerCase()).sort();
    if (JSON.stringify(libs) !== JSON.stringify(profile.libs)) {
        throw new Error(config + ': unexpected browser libraries');
    }
    if (configStrings(opts['types'], config + ' types').length) throw new Error(config + ': ambient package types must be empty');
    if (effective['references'] !== undefined && (!Array.isArray(effective['references']) || effective['references'].length)) {
        throw new Error(config + ': unexpected project references');
    }
    const explicit = compilerRoots(direct['files'], config, root);
    const resolved = compilerRoots(effective['files'], config, root);
    if (explicit.size !== resolved.size || [...explicit].some(p => !resolved.has(p))) {
        throw new Error(config + ': effective roots differ from explicit inventory');
    }
    for (const name of profile.required) {
        if (!explicit.has(rootKey(path.resolve(path.dirname(config), name)))) {
            throw new Error(config + ': missing required declaration: ' + name);
        }
    }
    return [...explicit].filter(name => !DECLARATION_ROOT.test(name)).length;
}
function auditBrowserConfig(tsc: CompilerCommand, config: string, root: string): number {
    const raw: unknown = JSON.parse(fs.readFileSync(config, 'utf8').replace(/^\uFEFF/, ''));
    const result = cp.spawnSync(tsc.cmd, tsc.pre.concat(['-p', config, '--showConfig', '--pretty', 'false']), {
        encoding: 'utf8', shell: !!tsc.shell, timeout: 30000, maxBuffer: 8 * 1024 * 1024
    });
    if (result.error || result.status !== 0 || result.signal) {
        throw new Error(config + ': compiler configuration audit failed: ' +
            (result.error ? result.error.message : result.stderr || result.stdout || String(result.status)));
    }
    const shown: unknown = JSON.parse(result.stdout);
    return validateBrowserConfig(raw, shown, config, root);
}
/* both browser projects are required: a missing probes project fails instead of being skipped
 * (extra: further required projects, the two loader projects on the command line) */
function mandatoryBrowserProjects(app: string, probes: string, extra: readonly string[] = []): string[] {
    for (const file of [app, probes, ...extra]) {
        const stat = fs.statSync(file, { throwIfNoEntry: false });
        if (!stat || !stat.isFile()) throw new Error('Required compiler configuration is not a file: ' + file);
    }
    return [app, probes, ...extra];
}

/* one project: { ok, out, ms, files, errors, failed } (failed: why the checker did not run to its end).
 * The two browser projects first pass the effective configuration audit above. */
function check(tsc: TscSpec, config: string): CheckResult {
    const t0 = Date.now();
    let files: number;
    try {
        const isBrowser = [CONFIG, PROBES_CONFIG, ...LOADER_CONFIGS].some(p => rootKey(path.resolve(p)) === rootKey(path.resolve(config)));
        files = isBrowser ? auditBrowserConfig(tsc, config, ROOT) : countFiles(config);
    } catch (e: unknown) {
        return { ok: false, out: '', ms: Date.now() - t0, files: 0, errors: 0, failed: e instanceof Error ? e.message : String(e) };
    }
    /* One compiler program supplies diagnostics and the actual transitive file list.
     * --listFiles does not disable checking (unlike --listFilesOnly). Retain the
     * independent effective-config audit and refuse a missing file list. */
    const r = cp.spawnSync(tsc.cmd, tsc.pre.concat(['-p', config, '--pretty', 'false', '--listFiles']),
        { encoding: 'utf8', shell: !!tsc.shell, maxBuffer: 32 * 1024 * 1024 });
    const outputLines = (r.stdout || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const isInput = (line: string): boolean => path.isAbsolute(line) && /\.(?:[cm]?ts|tsx|[cm]?js|jsx|json)$/i.test(line);
    const listed = outputLines.filter(isInput);
    const out = (outputLines.filter(line => !isInput(line)).join('\n') + '\n' + (r.stderr || '')).trim();
    const errors = (out.match(/error TS\d+/g) || []).length;
    let failed = r.error ? 'could not start the checker: ' + r.error.message
        : r.status === null ? 'the checker was stopped (' + (r.signal || 'no exit code') + ')'
        : r.status !== 0 && !errors ? 'the checker exited with ' + r.status + ' without reporting errors' : '';
    let finalOut = out;
    if (r.status === 0 && !failed) {
        if (!listed.length) failed = 'could not audit transitive compiler inputs (--listFiles)';
        else {
            const jsInputs = listed.filter(line => /\.(?:[cm]?js|jsx)$/i.test(line));
            if (jsInputs.length) {
                failed = 'unexpected non-declaration JS input(s) in strict TS program';
                finalOut = jsInputs.join('\n');
            }
        }
    }
    return { ok: r.status === 0 && !failed, out: finalOut, ms: Date.now() - t0, files, errors, failed };
}

/* Run independent browser projects in two bounded lanes. The app keeps its
 * incremental tsc cache; the remaining projects have separate configs. Use
 * the exact same check() on every project, including effective config and
 * transitive input audits. Workers report failures rather than silently
 * accepting a missing result. Do not start extra workers on a busy host. */
function parallelBrowserChecks(tsc: TscSpec, configs: readonly string[], overlap = false): Promise<CheckResult[]> {
    if (configs.length < 2 || os.availableParallelism() < 4 || os.freemem() < 6 * 1024 ** 3) {
        return Promise.resolve(configs.map(config => check(tsc, config)));
    }
    const lane = (files: readonly string[]): Promise<CheckResult[]> => new Promise(resolve => {
        let w: wt.Worker;
        const fail = (why: string): void => resolve([{ ok: false, out: '', ms: 0, files: 0, errors: 0, failed: why }]);
        try { w = new wt.Worker(__filename, { workerData: { lmBrowserChecks: true, tsc, configs: files } }); }
        catch (e: unknown) { fail('browser checker worker: ' + String(e)); return; }
        w.once('message', (results: CheckResult[]) => {
            if (!Array.isArray(results) || results.length !== files.length) fail('browser checker worker: incomplete result');
            else resolve(results);
        });
        w.once('error', e => fail('browser checker worker: ' + e.message));
        w.once('exit', code => fail('browser checker worker exited without result: ' + code));
    });
    // When the caller also runs generation and a contract worker, use one
    // compiler lane to avoid three simultaneous heavy compiler workloads.
    return overlap ? lane(configs) : Promise.all([lane(configs.slice(0, 1)), lane(configs.slice(1))]).then(parts => parts.flat());
}

/* the checker's version line (findTsc knows it without starting tsc) */
function version(tsc: TscSpec): string {
    return tsc.version || cp.spawnSync(tsc.cmd, tsc.pre.concat(['--version']), { encoding: 'utf8', shell: !!tsc.shell }).stdout.trim();
}

/* Any-flow pass (TS-06, MI-01): a semantic pass over the program of tsconfig.check.json (same roots and
 * options, built in this process with the pinned TypeScript). Per implementation root it counts the property
 * and element accesses (reads, writes and calls alike) that
 *   window:      resolve only through the `[key: string]: any` index of Window (types/lm-globals.d.ts),
 *   lmIndex:     resolve only through the any index of LmConnection, LmCell or LmProtoMessage (LmProtoFields),
 *   anyReceiver: have a receiver whose type is any.
 * window.foo.bar is one window access (.foo) and one any-receiver access (.bar). The totals are printed. Each
 * run also proves the counter on an in-memory candidate: the first root with `window.__lmNoSuch.x` appended
 * must count more, naming it. */
const ANYFLOW_KINDS = ['window', 'lmIndex', 'anyReceiver'] as const;
type AnyFlowKind = typeof ANYFLOW_KINDS[number];
type AnyFlowCounts = Record<AnyFlowKind, number>;
type AnyFlowFiles = Record<string, AnyFlowCounts>;
/* the interface that declares the any index -> its kind (LmProtoMessage takes its index from LmProtoFields) */
const ANY_INDEX_OWNERS: Readonly<Record<string, AnyFlowKind>> = Object.freeze({
    Window: 'window', LmConnection: 'lmIndex', LmCell: 'lmIndex', LmProtoFields: 'lmIndex'
});
const ANY_INDEX_LABEL: Readonly<Record<string, string>> = Object.freeze({ LmProtoFields: 'LmProtoMessage' });
interface AnyFlowResult {
    files: AnyFlowFiles;
    totals: AnyFlowCounts;
    owners: Record<string, number>;
    /* the window accesses through Window's any index whose key is not a known string (window[name] with a
     * name built at run time), as "file:line text"; there must be none (WF-5a): such an access goes through
     * window.lmWinGet / lmWinSet (modules/utils/_namespace.js), or its fixed names are declared on Window */
    dynamic: string[];
}
interface AnyFlowProgram {
    program: import('typescript').Program;
    roots: string[];
    /* every root of the config, declarations included */
    rootNames: string[];
    options: import('typescript').CompilerOptions;
}
const zeroCounts = (): AnyFlowCounts => ({ window: 0, lmIndex: 0, anyReceiver: 0 });
const relPath = (file: string): string => path.relative(ROOT, file).split(path.sep).join('/');

/* the pinned TypeScript as a library (the same resolver as the build tools); throws without the pinned one */
function anyFlowCompiler(): TsCompiler {
    const want = pinned();
    const hit = resolvePackage('typescript', want);
    if (!hit || !hit.exact) {
        throw new Error('any-flow: TypeScript ' + want + ' (pinned in developers/package.json) not found as a library' +
            (hit ? '; found ' + hit.found.join(', ') : ''));
    }
    return require(hit.dir) as TsCompiler;
}

/* the program of a browser project (default tsconfig.check.json) without its incremental cache; host and
 * oldProgram let a candidate reuse an existing program */
function anyFlowProgram(ts: TsCompiler, config: string = CONFIG, host?: import('typescript').CompilerHost,
    oldProgram?: import('typescript').Program, extra?: import('typescript').CompilerOptions,
    system: ObservedSystem = ts.sys): AnyFlowProgram {
    const parsed = ts.getParsedCommandLineOfConfigFile(config, {}, {
        ...system, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, ' ')); }
    });
    if (!parsed) throw new Error('any-flow: ' + config + ' not read');
    if (parsed.errors.length) throw new Error('any-flow: ' + ts.flattenDiagnosticMessageText(parsed.errors[0]!.messageText, ' '));
    const options: import('typescript').CompilerOptions = { ...parsed.options, ...extra, noEmit: true, incremental: false };
    delete options.tsBuildInfoFile;
    const roots = parsed.fileNames.filter((f) => !DECLARATION_ROOT.test(f));
    if (system !== ts.sys && !host) {
        host = ts.createCompilerHost(options);
        // getSourceFile normally closes over the original system, so route
        // source reads explicitly through the observed compiler filesystem.
        host.getSourceFile = (file, languageVersion) => {
            const text = system.readFile(file);
            return text === undefined ? undefined : ts.createSourceFile(file, text, languageVersion);
        };
        host.readFile = system.readFile;
        host.fileExists = system.fileExists;
        host.directoryExists = system.directoryExists;
        host.getDirectories = system.getDirectories;
        host.readDirectory = system.readDirectory;
        if (system.realpath) host.realpath = system.realpath;
        if (system.getEnvironmentVariable) host.getEnvironmentVariable = system.getEnvironmentVariable;
    }
    const program = ts.createProgram({ rootNames: parsed.fileNames, options, ...(host ? { host } : {}), ...(oldProgram ? { oldProgram } : {}) });
    return { program, roots, rootNames: parsed.fileNames, options };
}

/* LM's own declaration files of a program built without skipLibCheck: their syntax and type errors (the
 * browser projects skip the library check for pixi.js, see the header), as "declaration error: file(line,col): text" */
function ownDeclarationProblems(ts: TsCompiler, program: import('typescript').Program): string[] {
    const out: string[] = [];
    for (const sf of program.getSourceFiles()) {
        if (!sf.isDeclarationFile || program.isSourceFileDefaultLibrary(sf) || /[\\/]node_modules[\\/]/.test(sf.fileName)) continue;
        for (const d of [...program.getSyntacticDiagnostics(sf), ...program.getSemanticDiagnostics(sf)]) {
            if (d.category !== ts.DiagnosticCategory.Error) continue;
            const at = d.start === undefined ? '' : (() => {
                const p = sf.getLineAndCharacterOfPosition(d.start);
                return '(' + (p.line + 1) + ',' + (p.character + 1) + ')';
            })();
            out.push('declaration error: ' + relPath(sf.fileName) + at + ': TS' + d.code + ' ' + ts.flattenDiagnosticMessageText(d.messageText, ' '));
        }
    }
    return out;
}

/* the any index (string key, type any) of a receiver type whose declaration is in one of ANY_INDEX_OWNERS */
function anyIndexOwner(ts: TsCompiler, checker: import('typescript').TypeChecker, type: import('typescript').Type): string | null {
    for (const info of checker.getIndexInfosOfType(type)) {
        if (!(info.type.flags & ts.TypeFlags.Any) || !(info.keyType.flags & ts.TypeFlags.String)) continue;
        const owner = info.declaration && info.declaration.parent;
        if (owner && ts.isInterfaceDeclaration(owner) && Object.prototype.hasOwnProperty.call(ANY_INDEX_OWNERS, owner.name.text)) {
            return owner.name.text;
        }
    }
    return null;
}

/* the property names an access asks for: [] for a numeric key the type has a number index for, null when
 * the key is not a known string (it can only resolve through an index) */
function accessNames(ts: TsCompiler, checker: import('typescript').TypeChecker,
    node: import('typescript').PropertyAccessExpression | import('typescript').ElementAccessExpression,
    receiver: import('typescript').Type): string[] | null {
    if (ts.isPropertyAccessExpression(node)) return ts.isPrivateIdentifier(node.name) ? [] : [node.name.text];
    const key = node.argumentExpression;
    if (ts.isStringLiteralLike(key)) return [key.text];
    const kt = checker.getTypeAtLocation(key);
    if (kt.flags & ts.TypeFlags.NumberLike) return checker.getIndexInfoOfType(receiver, ts.IndexKind.Number) ? [] : null;
    const parts = kt.isUnion() ? kt.types : [kt];
    return parts.every((t) => t.isStringLiteral()) ? parts.map((t) => (t as import('typescript').StringLiteralType).value) : null;
}

/* the counts of the given files of a program: per file (repository-relative path), totals and per index owner */
function scanAnyFlow(ts: TsCompiler, program: import('typescript').Program, files: string[], reportCounts: boolean): AnyFlowResult {
    const checker = program.getTypeChecker();
    /* Type identities belong to this checker/program only. Most receivers have
     * no relevant any index. Classify them once, before looking up properties
     * and element-access keys. Do not retain types across compiler programs. */
    const receivers = new WeakMap<import('typescript').Type, { apparent: import('typescript').Type; owner: string | null }>();
    const perFile: AnyFlowFiles = {}, totals = zeroCounts(), owners: Record<string, number> = {}, dynamic: string[] = [];
    for (const file of files) {
        const sf = program.getSourceFile(file);
        if (!sf) throw new Error('any-flow: ' + relPath(file) + ' is not in the program');
        const c = zeroCounts();
        const visit = (n: import('typescript').Node): void => {
            if ((reportCounts && ts.isPropertyAccessExpression(n)) || (ts.isElementAccessExpression(n) &&
                (reportCounts || !ts.isStringLiteralLike(n.argumentExpression)))) {
                const rt = checker.getTypeAtLocation(n.expression);
                if (rt.flags & ts.TypeFlags.Any) { if (reportCounts) c.anyReceiver++; }
                else {
                    let receiver = receivers.get(rt);
                    if (!receiver) {
                        const apparent = checker.getApparentType(checker.getNonNullableType(rt));
                        receiver = { apparent, owner: anyIndexOwner(ts, checker, apparent) };
                        receivers.set(rt, receiver);
                    }
                    const { apparent, owner } = receiver;
                    if (owner && (reportCounts || owner === 'Window')) {
                        const names = accessNames(ts, checker, n, apparent);
                        if (names === null || (reportCounts && names.some((name) => !checker.getPropertyOfType(apparent, name)))) {
                            c[ANY_INDEX_OWNERS[owner]!]++;
                            const label = ANY_INDEX_LABEL[owner] || owner;
                            owners[label] = (owners[label] || 0) + 1;
                            if (names === null && owner === 'Window') {
                                dynamic.push(relPath(file) + ':' + (sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1) + ' ' +
                                    n.getText(sf).replace(/\s+/g, ' ').slice(0, 80));
                            }
                        }
                    }
                }
            }
            ts.forEachChild(n, visit);
        };
        visit(sf);
        for (const k of ANYFLOW_KINDS) totals[k] += c[k];
        perFile[relPath(file)] = c;
    }
    return { files: perFile, totals, owners, dynamic };
}

/* Reporting scans every access; the routine gate needs only the identical
 * dynamic-Window predicate. Property accesses and literal string keys can
 * never produce a null accessNames result, so do not type-resolve them here. */
function countAnyFlow(ts: TsCompiler, program: import('typescript').Program, files: string[]): AnyFlowResult {
    return scanAnyFlow(ts, program, files, true);
}
/* anyIndexOwner can report Window only when the index's actual declaration
 * belongs to an interface named Window. If every such index in the complete
 * program is explicitly numeric, a string-any index of that owner cannot
 * exist. This is a conservative syntactic proof, not a heuristic on the
 * access's spelling. Aliased, inferred or unusual key types fall back to
 * the complete semantic scan, including local/namespace Window interfaces. */
function mayHaveWindowStringIndex(ts: TsCompiler, program: import('typescript').Program): boolean {
    let possible = false;
    const visit = (n: import('typescript').Node): void => {
        if (possible) return;
        if (ts.isInterfaceDeclaration(n) && n.name.text === 'Window') {
            for (const member of n.members) {
                if (ts.isIndexSignatureDeclaration(member) &&
                    (member.parameters.length !== 1 || member.parameters[0]?.type?.kind !== ts.SyntaxKind.NumberKeyword)) {
                    possible = true;
                    return;
                }
            }
        }
        ts.forEachChild(n, visit);
    };
    for (const sf of program.getSourceFiles()) {
        // An interface name is an identifier, not necessarily spelled with
        // literal ASCII in the file; inspect the AST even for escaped names.
        visit(sf);
        if (possible) return true;
    }
    return false;
}
function dynamicWindowAccesses(ts: TsCompiler, program: import('typescript').Program, files: string[]): string[] {
    for (const file of files) if (!program.getSourceFile(file))
        throw new Error('any-flow: ' + relPath(file) + ' is not in the program');
    return mayHaveWindowStringIndex(ts, program) ? scanAnyFlow(ts, program, files, false).dynamic : [];
}

/* current against baseline: rises (naming the file and kind), falls and stale entries (files the program no
 * longer has) */
function compareAnyFlow(current: AnyFlowFiles, baseline: AnyFlowFiles): { rises: string[]; falls: string[]; stale: string[] } {
    const rises: string[] = [], falls: string[] = [];
    for (const name of Object.keys(current).sort()) {
        const base = baseline[name] || zeroCounts();
        for (const k of ANYFLOW_KINDS) {
            const now = current[name]![k], was = base[k];
            if (now > was) rises.push(name + ': ' + k + ' ' + now + ' > baseline ' + was);
            else if (now < was) falls.push(name + ': ' + k + ' ' + now + ' < baseline ' + was);
        }
    }
    const stale = Object.keys(baseline).filter((name) => !Object.prototype.hasOwnProperty.call(current, name)).sort();
    return { rises, falls, stale };
}

/* the program of tsconfig.check.json with `file` read as `text` (the other files reused from base; extra options on top) */
function candidateProgram(ts: TsCompiler, base: AnyFlowProgram, file: string, text: string,
    extra?: import('typescript').CompilerOptions): import('typescript').Program {
    const host = ts.createCompilerHost(base.options);
    const same = (f: string): boolean => rootKey(path.resolve(f)) === rootKey(path.resolve(file));
    const getSourceFile = host.getSourceFile.bind(host), readFile = host.readFile.bind(host);
    host.getSourceFile = (f, lang, ...rest) => same(f) ? ts.createSourceFile(f, text, lang)
        : base.program.getSourceFile(f) || getSourceFile(f, lang, ...rest);
    host.readFile = (f) => same(f) ? text : readFile(f);
    return anyFlowProgram(ts, CONFIG, host, base.program, extra).program;
}

/* The typed renderer contract (MI-03): window.drawRender and its old name window.legendmod2 are the PixiJS
 * renderer, DrawRender (developers/types/render.d.ts), so a member it does not declare is a type error. In a
 * candidate where `file` gets each probe appended, the checker must report TS2339 (no such property) on it;
 * an any type or an any index on Window would accept the probe silently. */
const TYPED_WINDOW_PROBES: readonly string[] = Object.freeze(['window.drawRender.noSuch()', 'window.legendmod2.noSuch()']);
const TS_NO_SUCH_PROPERTY = 2339;
function typedWindowContract(ts: TsCompiler, base: AnyFlowProgram, file: string): string[] {
    const name = relPath(file);
    const original = base.program.getSourceFile(file);
    if (!original) return ['typed window contract: ' + name + ' is not in the program'];
    let text = original.text + '\n';
    const spans = TYPED_WINDOW_PROBES.map((probe) => {
        const start = text.length + 1;
        text += ';' + probe + ';\n';
        return { probe, start, end: start + probe.length };
    });
    const candidate = candidateProgram(ts, base, file, text);
    const sf = candidate.getSourceFile(file);
    if (!sf) return ['typed window contract: ' + name + ' is not in the candidate program'];
    const diags = candidate.getSemanticDiagnostics(sf);
    const problems: string[] = [];
    for (const s of spans) {
        const at = diags.filter((d) => d.start !== undefined && d.start >= s.start && d.start < s.end);
        if (!at.some((d) => d.code === TS_NO_SUCH_PROPERTY)) {
            problems.push('typed window contract: ' + s.probe + ' appended to ' + name + ' gave ' +
                (at.length ? at.map((d) => 'TS' + d.code).join(', ') : 'no diagnostic') +
                ' (expected TS' + TS_NO_SUCH_PROPERTY + ': the renderer is typed DrawRender, not any)');
        }
    }
    return problems;
}

/* Window has no index (WINDOW_INDEX below), so the candidates of the two contracts that follow put the
 * old catch-all back in the file they change: what they prove is that the pass would count an access
 * through it, should one come back (a classic script root: the declaration merges with the global Window) */
const WINDOW_ANY_INDEX_FIXTURE = '\n;interface Window { [key: string]: any; }\n';

/* the fixture contract: in a candidate of the program where `file` gets the Window index and
 * `window.__lmNoSuch.x` appended, the comparison with the current counts as baseline fails on exactly that
 * file (window and anyReceiver rise) */
function anyFlowContract(ts: TsCompiler, base: AnyFlowProgram, current: AnyFlowFiles, file: string): string[] {
    const name = relPath(file);
    const original = base.program.getSourceFile(file);
    if (!original) return ['any-flow contract: ' + name + ' is not in the program'];
    const candidate = candidateProgram(ts, base, file, original.text + WINDOW_ANY_INDEX_FIXTURE + ';window.__lmNoSuch.x;\n');
    const counted = countAnyFlow(ts, candidate, [file]).files;
    const { rises } = compareAnyFlow(counted, { [name]: current[name] || zeroCounts() });
    const want = [name + ': window ', name + ': anyReceiver '];
    if (rises.length !== want.length || !want.every((w, i) => rises[i]!.startsWith(w))) {
        return ['any-flow contract: appending window.__lmNoSuch.x to ' + name + ' gave ' +
            (rises.length ? rises.join('; ') : 'no rise') + ' (expected window and anyReceiver to rise, naming the file)'];
    }
    return [];
}

/* the dynamic window contract (WF-5a): in a candidate where `file` gets the Window index and
 * `window[String(0)]` appended, the pass finds exactly one more dynamic Window access than in `file` now,
 * on that file */
function dynamicWindowContract(ts: TsCompiler, base: AnyFlowProgram, current: string[], file: string): string[] {
    const name = relPath(file);
    const original = base.program.getSourceFile(file);
    if (!original) return ['dynamic window contract: ' + name + ' is not in the program'];
    const candidate = candidateProgram(ts, base, file, original.text + WINDOW_ANY_INDEX_FIXTURE + ';window[String(0)];\n');
    const found = countAnyFlow(ts, candidate, [file]).dynamic;
    const before = current.filter((d) => d.startsWith(name + ':')).length;
    if (found.length !== before + 1 || !found.every((d) => d.startsWith(name + ':'))) {
        return ['dynamic window contract: appending window[String(0)] to ' + name + ' gave ' + found.length +
            ' dynamic Window accesses (expected ' + (before + 1) + ', on that file)'];
    }
    return [];
}

/* The Window index contract (WF-5b): Window had `[key: string]: any` (types/lm-globals.d.ts), with which any
 * window.X type-checked as any. In the program of every developers/tsconfig*.json the merged Window interface
 * (absent where the DOM library is not loaded) and the type of globalThis have no string index signature: a
 * page global is declared by name on Window or as a global (window[name] with a name built at run time:
 * window.lmWinGet / lmWinSet). A number index (lib.dom's frames, window[0]) is not a string index. Each run
 * also proves the check on each config: with a temporary .d.ts that declares
 * `interface Window { [key: string]: unknown; }` added to its roots, the check must name that file. */
const TSCONFIG_FILE = /^tsconfig\.[\w-]+\.json$/;
function allConfigs(dir: string = DEV): string[] {
    return fs.readdirSync(dir).filter((n) => TSCONFIG_FILE.test(n)).sort().map((n) => path.join(dir, n));
}
/* the string index signatures of Window and globalThis in a program, as "Window: [key: string] (file:line)" */
function windowStringIndexes(ts: TsCompiler, program: import('typescript').Program): string[] {
    const checker = program.getTypeChecker();
    const files = program.getSourceFiles();
    /* a default library file is a global script: its scope is the global one */
    const scope = files.find((sf) => program.isSourceFileDefaultLibrary(sf)) || files[0];
    if (!scope) return ['the program has no source file'];
    const globals = checker.getSymbolsInScope(scope, ts.SymbolFlags.Interface | ts.SymbolFlags.Value);
    const targets: Array<{ label: string; type: import('typescript').Type }> = [];
    const win = globals.find((s) => s.name === 'Window' && (s.flags & ts.SymbolFlags.Interface));
    if (win) targets.push({ label: 'Window', type: checker.getDeclaredTypeOfSymbol(win) });
    const gt = globals.find((s) => s.name === 'globalThis');
    if (!gt) return ['globalThis is not in the global scope'];
    targets.push({ label: 'globalThis', type: checker.getTypeOfSymbol(gt) });
    const found: string[] = [];
    for (const { label, type } of targets) {
        for (const info of checker.getIndexInfosOfType(type)) {
            if (!(info.keyType.flags & (ts.TypeFlags.String | ts.TypeFlags.TemplateLiteral))) continue;
            const d = info.declaration, sf = d && d.getSourceFile();
            found.push(label + ': [key: ' + checker.typeToString(info.keyType) + ']: ' + checker.typeToString(info.type) +
                (d && sf ? ' (' + relPath(sf.fileName) + ':' + (sf.getLineAndCharacterOfPosition(d.getStart(sf)).line + 1) + ')' : ''));
        }
    }
    return found;
}
/* the program of a config with `extra` added to its roots; the files it shares with `base` are not read again */
function programWithRoots(ts: TsCompiler, base: AnyFlowProgram, extra: string[]): import('typescript').Program {
    const host = ts.createCompilerHost(base.options);
    const getSourceFile = host.getSourceFile.bind(host);
    host.getSourceFile = (f, lang, ...rest) => base.program.getSourceFile(f) || getSourceFile(f, lang, ...rest);
    return ts.createProgram({ rootNames: base.rootNames.concat(extra), options: base.options, host });
}
const WINDOW_INDEX_FIXTURE = 'interface Window { [key: string]: unknown; }\n';

/* Local evidence for an independent project's Window/index check. Observe
 * resolution as well as file contents: a newly installed package, newly
 * present file, changed config/include list or symlink invalidates a hit.
 * This is not a semantic-check or generated-output proof. Full runs always
 * build all programs and run the negative fixtures independently. */
const WINDOW_PROOF_METHODS = ['readFile', 'fileExists', 'directoryExists', 'getDirectories',
    'readDirectory', 'realpath', 'getEnvironmentVariable'] as const;
type WindowProofMethod = typeof WINDOW_PROOF_METHODS[number];
interface WindowObservation { method: WindowProofMethod; args: unknown[]; hash: string }
interface WindowProof { key: string; observations: WindowObservation[]; digest: string }
const windowHash = (value: string | Buffer): string => crypto.createHash('sha256').update(value).digest('hex');
const observedHash = (value: unknown): string => windowHash(JSON.stringify([value]));
function windowProofKey(ts: TsCompiler, config: string, kind: string): string {
    return windowHash(JSON.stringify([2, path.resolve(config), kind, process.version, ts.version,
        ts.sys.getCurrentDirectory(), ts.sys.useCaseSensitiveFileNames,
        windowHash(fs.readFileSync(__filename)), windowHash(fs.readFileSync(ts.sys.getExecutingFilePath()))]));
}
function windowProofValid(system: ObservedSystem, observations: readonly WindowObservation[]): boolean {
    if (!observations.length || observations.length > 50000) return false;
    try {
        for (const o of observations) {
            if (!WINDOW_PROOF_METHODS.includes(o.method) || !Array.isArray(o.args) || typeof o.hash !== 'string') return false;
            const fn = system[o.method] as ((...args: unknown[]) => unknown) | undefined;
            // Optional arguments of compiler APIs serialize as null; restore
            // undefined before replay. These APIs do not take explicit null.
            if (!fn || observedHash(fn.apply(system, o.args.map(v => v === null ? undefined : v))) !== o.hash) return false;
        }
        return true;
    } catch (_) { return false; }
}
function observedProjectContract(ts: TsCompiler, config: string, cacheDirectory: string,
    kind: 'window-index' | 'probe-declarations', inspect: (program: import('typescript').Program) => string[],
    extra?: import('typescript').CompilerOptions): { hits: string[]; reused: boolean } {
    let key: string;
    try { key = windowProofKey(ts, config, kind); }
    catch (_) { return { hits: inspect(anyFlowProgram(ts, config, undefined, undefined, extra).program), reused: false }; }
    const cacheFile = path.join(cacheDirectory, windowHash(path.resolve(config) + ':' + kind) + '.json');
    try {
        const proof = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as WindowProof;
        if (proof.key === key && Array.isArray(proof.observations) &&
            proof.digest === windowHash(JSON.stringify([key, proof.observations])) &&
            windowProofValid(ts.sys, proof.observations)) return { hits: [], reused: true };
    } catch (_) { /* no valid local evidence */ }
    const observations = new Map<string, WindowObservation>();
    let stable = true;
    function observe<A extends unknown[], R>(method: WindowProofMethod, fn: (...args: A) => R): (...args: A) => R {
        return (...args: A): R => {
            const result = fn.apply(ts.sys, args);
            const id = JSON.stringify([method, args]);
            const hash = observedHash(result);
            const prior = observations.get(id);
            if (prior && prior.hash !== hash) stable = false;
            if (observations.size >= 50000) stable = false;
            if (stable) observations.set(id, { method, args, hash });
            return result;
        };
    }
    const sys: ObservedSystem = ts.sys;
    const system: ObservedSystem = {
        ...sys,
        readFile: observe('readFile', ts.sys.readFile),
        fileExists: observe('fileExists', ts.sys.fileExists),
        directoryExists: observe('directoryExists', ts.sys.directoryExists),
        getDirectories: observe('getDirectories', ts.sys.getDirectories),
        readDirectory: observe('readDirectory', ts.sys.readDirectory),
        ...(ts.sys.realpath ? { realpath: observe('realpath', ts.sys.realpath) } : {}),
        ...(sys.getEnvironmentVariable ? { getEnvironmentVariable: observe('getEnvironmentVariable', sys.getEnvironmentVariable) } : {})
    };
    const program = anyFlowProgram(ts, config, undefined, undefined, extra, system).program;
    const hits = inspect(program);
    const entries = [...observations.values()];
    if (!hits.length && stable && windowProofValid(ts.sys, entries)) {
        const tmp = cacheFile + '.' + process.pid + '.tmp';
        try {
            fs.mkdirSync(cacheDirectory, { recursive: true });
            fs.writeFileSync(tmp, JSON.stringify({ key, observations: entries, digest: windowHash(JSON.stringify([key, entries])) }));
            fs.renameSync(tmp, cacheFile);
        } catch (_) { try { fs.unlinkSync(tmp); } catch (__) { /* optional cache */ } }
    }
    return { hits, reused: false };
}
function independentWindowIndexes(ts: TsCompiler, config: string, cacheDirectory: string): { hits: string[]; reused: boolean } {
    return observedProjectContract(ts, config, cacheDirectory, 'window-index', program => windowStringIndexes(ts, program));
}
function independentProbeDeclarations(ts: TsCompiler, config: string, cacheDirectory: string): { hits: string[]; reused: boolean } {
    // Match the existing full probe contract: check LM probe declaration
    // diagnostics without skipLibCheck, and every Window/globalThis index.
    return observedProjectContract(ts, config, cacheDirectory, 'probe-declarations', program => [
        ...windowStringIndexes(ts, program).map(hit => 'window index contract: ' + path.basename(config) + ': ' + hit),
        ...ownDeclarationProblems(ts, program).filter(p => /tests\/probes\//.test(p))
    ], { skipLibCheck: false });
}

/* the contract on the given configs (default: every developers/tsconfig*.json); `programs` gives the program
 * of a config already built (the any-flow one of tsconfig.check.json) */
function windowIndexContract(ts: TsCompiler, configs: string[] = allConfigs(),
    programs: ReadonlyMap<string, AnyFlowProgram> = new Map(), runFixtures = true): { problems: string[]; configs: number } {
    const problems: string[] = [];
    if (!configs.length) return { problems: ['window index contract: no developers/tsconfig*.json'], configs: 0 };
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-window-index-'));
    const fixture = path.join(dir, 'window-index.d.ts');
    try {
        fs.writeFileSync(fixture, WINDOW_INDEX_FIXTURE);
        for (const config of configs) {
            const name = path.basename(config);
            const supplied = programs.get(config);
            const cached = !runFixtures && !supplied ? independentWindowIndexes(ts, config, path.join(DEV, '.cache', 'window-index')) : null;
            const base = supplied || (cached ? null : anyFlowProgram(ts, config));
            const hits = cached ? cached.hits : windowStringIndexes(ts, base!.program);
            for (const hit of hits) {
                problems.push('window index contract: ' + name + ': ' + hit + ' (declare the names on Window, or read a ' +
                    'name built at run time with window.lmWinGet / lmWinSet; no string index on Window or globalThis)');
            }
            /* the self-test needs a Window without one (a second index signature would only be a duplicate) */
            if (hits.length || !runFixtures) continue;
            const injected = windowStringIndexes(ts, programWithRoots(ts, base!, [fixture]));
            if (!injected.some((hit) => hit.startsWith('Window: ') && hit.indexOf('window-index.d.ts:1)') !== -1)) {
                problems.push('window index contract: ' + name + ' with a .d.ts declaring ' + WINDOW_INDEX_FIXTURE.trim() +
                    ' gave ' + (injected.length ? injected.join('; ') : 'no string index') + ' (expected Window, naming that file)');
            }
        }
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
    return { problems, configs: configs.length };
}

/* the whole pass: counts and the contracts. Plain data, so a worker thread can hand it over. */
interface AnyFlowReport {
    result: AnyFlowResult | null;
    problems: string[];
    /* the number of tsconfigs the Window index contract checked */
    windowIndexConfigs: number;
    ms: number;
}
function anyFlow(runFixtures = true, reportCounts = true): AnyFlowReport {
    const t0 = Date.now();
    const ts = anyFlowCompiler();
    /* without skipLibCheck: LM's own .d.ts are checked here (ownDeclarationProblems) */
    const strictLib = { skipLibCheck: false };
    const base = anyFlowProgram(ts, CONFIG, undefined, undefined, strictLib);
    const probes = runFixtures || reportCounts ? anyFlowProgram(ts, PROBES_CONFIG, undefined, undefined, strictLib) : null;
    const result = runFixtures || reportCounts ? countAnyFlow(ts, base.program, base.roots) : null;
    const dynamic = result ? result.dynamic : dynamicWindowAccesses(ts, base.program, base.roots);
    const problems = base.roots.length ? [] : ['any-flow: no implementation roots'];
    if (base.roots.length && runFixtures && result) problems.push(...anyFlowContract(ts, base, result.files, base.roots[0]!));
    if (base.roots.length) problems.push(...typedWindowContract(ts, base, base.roots[0]!));
    if (base.roots.length && runFixtures) problems.push(...dynamicWindowContract(ts, base, dynamic, base.roots[0]!));
    const configs = allConfigs();
    const programs = new Map([[CONFIG, base]]);
    if (probes) programs.set(PROBES_CONFIG, probes);
    const cachedProbe = !probes && configs.includes(PROBES_CONFIG) ?
        independentProbeDeclarations(ts, PROBES_CONFIG, path.join(DEV, '.cache', 'probe-declarations')) : null;
    const windowIndex = windowIndexContract(ts, cachedProbe ? configs.filter(config => config !== PROBES_CONFIG) : configs,
        programs, runFixtures);
    problems.push(...windowIndex.problems, ...ownDeclarationProblems(ts, base.program));
    if (probes) problems.push(...ownDeclarationProblems(ts, probes.program).filter(p => /tests\/probes\//.test(p)));
    else if (cachedProbe) problems.push(...cachedProbe.hits);
    const windowIndexConfigs = windowIndex.configs + (cachedProbe ? 1 : 0);
    problems.push(...dynamic.map((d) => 'any-flow dynamic window access (read or write it with window.lmWinGet / ' +
        'window.lmWinSet of modules/utils/_namespace.js, or declare its fixed names on Window): ' + d));
    return { result, problems, windowIndexConfigs, ms: Date.now() - t0 };
}
/* anyFlow in a worker thread of this script, so that it runs while the checker processes run (a failure
 * resolves to { error }) */
function anyFlowInWorker(runFixtures = true): Promise<AnyFlowReport | { error: string }> {
    return new Promise<AnyFlowReport | { error: string }>((resolve) => {
        const w = new wt.Worker(__filename, { workerData: { lmAnyFlow: true, runFixtures } });
        w.once('message', (m: AnyFlowReport | { error: string }) => resolve(m));
        w.once('error', (e: Error) => resolve({ error: 'any-flow: ' + e.message }));
        w.once('exit', (code: number) => resolve({ error: 'any-flow: the worker exited with ' + code + ' without a result' }));
    });
}

const api = { findTsc, pinned, devPin, check, version, contracts, devDeps, pixiPin, ownDeclarationProblems, CONFIG, PROBES_CONFIG,
    validateBrowserConfig, auditBrowserConfig, mandatoryBrowserProjects, LOADER_CONFIGS, anyFlowInWorker, parallelBrowserChecks,
    mainCheckoutDev, globalNpmRoot, resolvePackage, findTypesNode,
    anyFlow, anyFlowCompiler, anyFlowProgram, countAnyFlow, dynamicWindowAccesses, compareAnyFlow,
    anyFlowContract, typedWindowContract, dynamicWindowContract, TYPED_WINDOW_PROBES,
    allConfigs, windowStringIndexes, windowIndexContract, independentWindowIndexes, independentProbeDeclarations, relPath, configObject, candidateProgram };
Object.assign(module.exports, api);

if (!wt.isMainThread && wt.parentPort && (wt.workerData as { lmBrowserChecks?: unknown } | null)?.lmBrowserChecks === true) {
    const data = wt.workerData as { tsc: TscSpec; configs: string[] };
    wt.parentPort.postMessage(data.configs.map(config => check(data.tsc, config)));
} else if (!wt.isMainThread && wt.parentPort && (wt.workerData as { lmAnyFlow?: unknown } | null)?.lmAnyFlow === true) {
    let report: AnyFlowReport | { error: string };
    try {
        const full = (wt.workerData as { runFixtures?: boolean }).runFixtures !== false;
        report = anyFlow(full, full);
    } catch (e: unknown) { report = { error: e instanceof Error ? e.message : String(e) }; }
    wt.parentPort.postMessage(report);
} else if (require.main === module) {
    const t0 = Date.now();
    const secs = (): string => ((Date.now() - t0) / 1000).toFixed(1) + ' s';
    const problems = contracts().concat(devDeps());
    if (problems.length) {
        console.log(problems.join('\n'));
        console.log('typecheck FAILED (' + problems.length + ' contract errors, ' + secs() + ')');
        process.exit(1);
    }
    if (process.argv.indexOf('--contracts-only') !== -1) {
        console.log('contracts ok (' + secs() + ')');
        console.log('typecheck SKIP: --contracts-only, the TypeScript checker did not run (no type errors were looked for)');
        process.exit(0);
    }
    const { tsc, want, found } = findTsc();
    if (!tsc) {
        console.log('typecheck FAILED: ' + (want ? 'TypeScript ' + want + ' (pinned in developers/package.json) not found'
            : 'developers/package.json pins no TypeScript version (devDependencies.typescript)') +
            (found.length ? '; found ' + found.join(', ') : '; no TypeScript checker found') + '.');
        console.log('  install it: cd developers && npm ci   (or: npm install -g typescript@' + (want || '<version>') + ')');
        console.log('  contracts only: node developers/tools/typecheck.js --contracts-only (prints SKIP, not ok)');
        process.exit(1);
    }
    const v = version(tsc);
    let configs: string[];
    try {
        configs = mandatoryBrowserProjects(CONFIG, PROBES_CONFIG, LOADER_CONFIGS);
    } catch (e: unknown) {
        console.log('typecheck FAILED: ' + (e instanceof Error ? e.message : String(e)));
        process.exit(1);
    }
    /* the any-flow pass runs in a worker while the two checker processes run */
    const flowPending = anyFlowInWorker();
    let totalFiles = 0, totalMs = 0;
    for (const cfg of configs) {
        const r = check(tsc, cfg);
        totalFiles += r.files;
        totalMs += r.ms;
        if (!r.ok) {
            if (r.out) console.log(r.out);
            console.log('typecheck FAILED (' + v + ', ' + (r.failed || r.errors + ' errors') + ')');
            process.exit(1);
        }
    }
    console.log('typecheck ok: ' + totalFiles + ' files strict, 0 errors, ' + v + ' (' + totalMs + ' ms)');
    void flowPending.then((flow) => {
        if ('error' in flow) {
            console.log('typecheck FAILED: ' + flow.error);
            process.exit(1);
        }
        if (!flow.result) { console.log('typecheck FAILED: full report missing'); process.exit(1); }
        const { totals, owners, files } = flow.result;
        console.log('any-flow: Window index ' + totals.window + ' (dynamic ' + flow.result.dynamic.length + '), LmConnection/LmCell/LmProtoMessage index ' + totals.lmIndex +
            ' (' + ['LmConnection', 'LmCell', 'LmProtoMessage'].map((o) => o + ' ' + (owners[o] || 0)).join(', ') + '), any receivers ' +
            totals.anyReceiver + ' (' + Object.keys(files).length + ' files, ' + flow.ms + ' ms)');
        console.log('window index: Window and globalThis have no string index in ' + flow.windowIndexConfigs +
            ' tsconfigs (an injected one is found in each)' + (flow.problems.some((p) => p.startsWith('window index contract:')) ? ': FAILED' : ''));
        if (flow.problems.length) {
            console.log(flow.problems.join('\n'));
            console.log('typecheck FAILED (' + flow.problems.length + ' any-flow errors)');
            process.exit(1);
        }
        console.log('contracts ok (' + secs() + ')');
        process.exit(0);
    });
}
export = api;
