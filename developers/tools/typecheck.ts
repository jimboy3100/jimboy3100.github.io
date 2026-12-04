#!/usr/bin/env node
/* Type check (owner audit "new 6", ARCH-03; typed contracts + #82 Phase 1 classic TS).
 * Checks both JSDoc + // @ts-check plain .js files and registered classic .ts sources.
 *   developers/tsconfig.check.json  all canonical engine/module files listed in "files", plus
 *     the page's globals and domain contracts in developers/types/ (lm-globals.d.ts references one
 *     .d.ts per domain). Native .ts files are built locally to sibling classic .js scripts via
 *     developers/tools/build-typescript.js; GitHub Pages serves those .js files as committed.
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
 *   --contracts-only   only the quick checks; the checker part prints "typecheck SKIP", not ok.
 * The check is incremental: tsc keeps what it learned (errors included) in
 * developers/node_modules/.cache/typecheck.tsbuildinfo (not committed) and on the next run reads
 * again only the files that changed and those that depend on them (a .d.ts change: most of them).
 *
 * To check one more plain JS file: add it to "files" in developers/tsconfig.check.json, start it with
 * // @ts-check, declare in developers/types/ the globals it uses by bare name, run this script and
 * fix what is a real error with JSDoc (@param / @type; a cast only where the code has already
 * checked the value, with a comment). No TS suppression directive, no `any` without a comment saying why.
 *   node developers/tools/typecheck.js */
'use strict';
import path = require('path');
import fs = require('fs');
import cp = require('child_process');
const DEV = path.join(__dirname, '..');
const ROOT = path.join(DEV, '..');
const CONFIG = path.join(DEV, 'tsconfig.check.json');
const PROBES_CONFIG = path.join(DEV, 'tsconfig.probes.json');

type TsCompiler = typeof import('typescript');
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
        ? n.arguments[0] : null;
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
    return m ? (m[1].match(/'[^']*'/g) || []).map((s) => s.slice(1, -1)).sort() : [];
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
    return m ? (m[1].match(/'[^']*'/g) || []).map((x) => x.slice(1, -1)).sort() : [];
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
    const pkg = JSON.parse(fs.readFileSync(path.join(DEV, 'package.json'), 'utf8')) as { devDependencies?: { typescript?: string } };
    const v = String((pkg.devDependencies || {}).typescript || '');
    return v.replace(/^[~^=v]+/, '');
}

/* the main checkout's developers/ when ROOT is a linked git worktree (null otherwise) */
function mainCheckoutDev(): string | null {
    try {
        const common = cp.execFileSync('git', ['-C', ROOT, 'rev-parse', '--path-format=absolute', '--git-common-dir'],
            { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
        const main = path.dirname(common);
        return path.resolve(main) !== path.resolve(ROOT) ? path.join(main, 'developers') : null;
    } catch (e) { return null; }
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
            return m ? { cmd: 'tsc', pre: [], shell: true, v: m[1], where: 'tsc on the PATH' } : null;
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

/* the files a project checks: the .js and non-declaration .ts entries of its "files" */
function countFiles(config: string): number {
    const cfg = JSON.parse(fs.readFileSync(config, 'utf8')) as { files: string[] };
    return cfg.files.filter((f) => /\.(?:js|ts)$/.test(f) && !/\.d\.ts$/.test(f)).length;
}

/* one project: { ok, out, ms, files, errors, failed } (failed: why the checker did not run to its end) */
function check(tsc: TscSpec, config: string): CheckResult {
    const t0 = Date.now();
    const r = cp.spawnSync(tsc.cmd, tsc.pre.concat(['-p', config, '--pretty', 'false']), { encoding: 'utf8', shell: !!tsc.shell });
    const out = ((r.stdout || '') + (r.stderr || '')).trim();
    const errors = (out.match(/error TS\d+/g) || []).length;
    let failed = r.error ? 'could not start the checker: ' + r.error.message
        : r.status === null ? 'the checker was stopped (' + (r.signal || 'no exit code') + ')'
        : r.status !== 0 && !errors ? 'the checker exited with ' + r.status + ' without reporting errors' : '';
    let finalOut = out;
    if (r.status === 0 && !failed) {
        const lf = cp.spawnSync(tsc.cmd, tsc.pre.concat(['-p', config, '--listFilesOnly']), { encoding: 'utf8', shell: !!tsc.shell });
        if (lf.status !== 0) {
            failed = 'could not audit transitive compiler inputs (--listFilesOnly)';
        } else {
            const jsInputs = (lf.stdout || '').split(/\r?\n/).map(s => s.trim()).filter(s => /\.(?:[cm]?js|jsx)$/i.test(s));
            if (jsInputs.length) {
                failed = 'unexpected non-declaration JS input(s) in strict TS program';
                finalOut = jsInputs.join('\n');
            }
        }
    }
    return { ok: r.status === 0 && !failed, out: finalOut, ms: Date.now() - t0, files: countFiles(config), errors, failed };
}

/* the checker's version line (findTsc knows it without starting tsc) */
function version(tsc: TscSpec): string {
    return tsc.version || cp.spawnSync(tsc.cmd, tsc.pre.concat(['--version']), { encoding: 'utf8', shell: !!tsc.shell }).stdout.trim();
}

const api = { findTsc, pinned, check, version, contracts, CONFIG, PROBES_CONFIG };
Object.assign(module.exports, api);

if (require.main === module) {
    const t0 = Date.now();
    const secs = (): string => ((Date.now() - t0) / 1000).toFixed(1) + ' s';
    const problems = contracts();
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
    const configs = [CONFIG];
    if (fs.existsSync(PROBES_CONFIG)) configs.push(PROBES_CONFIG);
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
    console.log('contracts ok (' + secs() + ')');
    process.exit(0);
}
export = api;
