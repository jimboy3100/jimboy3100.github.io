/* Scan scope, baseline schema and native counting of the unsafe-type guard (developers/tests/unsafetypes.ts).
 * Pure helpers: the compiler is passed in, nothing scanned is evaluated, no file is written. The scope is
 * the explicit "files" of the seven compiler configs, the two separately built native templates, the
 * separately compiled loader sources and the declaration inventory: a missing one is reported, never
 * skipped, and a native source outside them is scanned and reported (scope, not ownership approval). */
'use strict';
import path = require('node:path');
import tsApi = require('typescript');

const CONFIGS = ['tsconfig.check.json', 'tsconfig.probes.json', 'tsconfig.node.json', 'tsconfig.bots.json', 'tsconfig.tests.json', 'tsconfig.lc-node.json', 'tsconfig.lc-classic.json'] as const;
const TEMPLATES = ['developers/i18n/extension-runtime.ts', 'developers/skins/registry-runtime.ts'] as const;
const TS = /\.(?:[cm]?ts|tsx)$/i;
const DECL = /\.d\.[cm]?ts$/i;
const SCRIPT = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
interface ConfigInput { name: string; data: unknown }
interface ScanPlan { files: string[]; missing: string[]; unownedNative: string[] }

function object(v: unknown): Record<string, unknown> {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) throw Error('Expected object');
    return v as Record<string, unknown>;
}
function repoPath(v: unknown): string {
    if (typeof v !== 'string' || !v || v.includes('\\') || /[:\x00-\x1f]/.test(v) ||
        path.posix.isAbsolute(v) || v.split('/').some(s => !s || s === '.' || s === '..'))
        throw Error('Invalid repository path: ' + String(v));
    return v;
}
function configPath(v: unknown): string {
    if (typeof v !== 'string' || !v || v.includes('\\') || /[:\x00-\x1f]/.test(v) || path.posix.isAbsolute(v))
        throw Error('Invalid compiler root: ' + String(v));
    return repoPath(path.posix.normalize('developers/' + v));
}
function planUnsafeScan(configs: readonly ConfigInput[], present: ReadonlySet<string>): ScanPlan {
    const names = new Set<string>(), required = new Set<string>(TEMPLATES);
    for (const cfg of configs) {
        if (!CONFIGS.some(n => n === cfg.name) || names.has(cfg.name)) throw Error('Unexpected or duplicate config: ' + cfg.name);
        names.add(cfg.name);
        const files = object(cfg.data).files;
        if (!Array.isArray(files) || !files.length) throw Error('Missing explicit files: ' + cfg.name);
        const roots = new Set<string>();
        for (const entry of files) {
            const rel = configPath(entry);
            if (!SCRIPT.test(rel) || roots.has(rel)) throw Error('Invalid or duplicate compiler root: ' + rel);
            roots.add(rel); required.add(rel);
        }
    }
    for (const name of CONFIGS) if (!names.has(name)) throw Error('Missing compiler config: ' + name);
    /* the separately compiled loader sources and the declaration inventory */
    for (const p of present) if ((p.startsWith('developers/loader/') && TS.test(p)) ||
        (p.startsWith('developers/types/') && DECL.test(p))) required.add(repoPath(p));
    const missing = [...required].filter(p => !present.has(p)).sort();
    const unownedNative = [...present].filter(p => TS.test(p) && !required.has(p)).sort();
    /* new or unowned native sources are inspected too, without granting them ownership */
    const files = [...new Set([...required, ...unownedNative])].sort();
    return { files, missing, unownedNative };
}
function parseBaseline(raw: unknown): Record<string, number> {
    const source = object(object(raw).any), out: Record<string, number> = Object.create(null) as Record<string, number>;
    for (const [p, n] of Object.entries(source)) {
        repoPath(p);
        if (!SCRIPT.test(p) || typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0)
            throw Error('Invalid unsafe-type baseline row: ' + p);
        out[p] = n;
    }
    return out;
}
/* `any` and the type `Function` in the native syntax tree (TSX parsed as TSX); a parse error fails */
function nativeAny(compiler: typeof tsApi, src: string, file: string): number {
    const kind = /\.tsx$/i.test(file) ? compiler.ScriptKind.TSX : compiler.ScriptKind.TS;
    const tree = compiler.createSourceFile(file, src, compiler.ScriptTarget.Latest, true, kind);
    const diagnostics = (tree as unknown as { parseDiagnostics?: readonly tsApi.Diagnostic[] }).parseDiagnostics;
    if (diagnostics?.length) throw Error('Cannot parse native source: ' + file);
    let n = 0;
    function walk(node: tsApi.Node): void {
        if (node.kind === compiler.SyntaxKind.AnyKeyword) n++;
        if (compiler.isTypeReferenceNode(node)) {
            const name = node.typeName;
            if ((compiler.isIdentifier(name) && name.text === 'Function') ||
                (compiler.isQualifiedName(name) && name.right.text === 'Function')) n++;
        }
        compiler.forEachChild(node, walk);
    }
    walk(tree);
    return n;
}
/* --update writes only from a complete, directive-free scan that raised no count */
function assertBaselineUpdate(errors: readonly string[], directives: readonly string[], rose: readonly string[], unowned: readonly string[]): void {
    const problems = [...errors, ...directives, ...rose, ...unowned];
    if (problems.length) throw Error('Cannot update unsafe-type baseline:\n' + problems.join('\n'));
}

const api = { CONFIGS, TEMPLATES, planUnsafeScan, parseBaseline, nativeAny, assertBaselineUpdate };
export = api;
