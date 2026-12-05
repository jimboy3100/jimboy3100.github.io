/* Scan scope, baseline schemas and native counting (`any`, type assertions) of the unsafe-type guard (developers/tests/unsafetypes.ts).
 * Pure helpers: the compiler is passed in, nothing scanned is evaluated, no file is written. The scope is
 * the explicit "files" of the six compiler configs, the two separately built native templates, the
 * separately compiled loader sources and the declaration inventory: a missing one is reported, never
 * skipped, and a native source outside them is scanned and reported (scope, not ownership approval). */
'use strict';
import path = require('node:path');
import tsApi = require('typescript');

const CONFIGS = ['tsconfig.check.json', 'tsconfig.probes.json', 'tsconfig.node.json', 'tsconfig.bots.json', 'tsconfig.tests.json', 'tsconfig.lm-server.json'] as const;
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
/* the native syntax tree (TSX parsed as TSX); a parse error fails */
function nativeTree(compiler: typeof tsApi, src: string, file: string): tsApi.SourceFile {
    const kind = /\.tsx$/i.test(file) ? compiler.ScriptKind.TSX : compiler.ScriptKind.TS;
    const tree = compiler.createSourceFile(file, src, compiler.ScriptTarget.Latest, true, kind);
    const diagnostics = (tree as unknown as { parseDiagnostics?: readonly tsApi.Diagnostic[] }).parseDiagnostics;
    if (diagnostics?.length) throw Error('Cannot parse native source: ' + file);
    return tree;
}
/* --update writes only from a complete, directive-free scan that raised no count */
function assertBaselineUpdate(errors: readonly string[], directives: readonly string[], rose: readonly string[], unowned: readonly string[]): void {
    const problems = [...errors, ...directives, ...rose, ...unowned];
    if (problems.length) throw Error('Cannot update unsafe-type baseline:\n' + problems.join('\n'));
}

/* Type assertions in the native syntax tree, per file (TS-05):
 *   as        each `x as T` except `x as const` (both steps of `x as unknown as T` count);
 *   unknownAs each `x as unknown as T` chain (parentheses between the steps included);
 *   angle     each `<T>x` except `<const>x`;
 *   nonNull   each non-null `x!` (a definite assignment `let x!: T` is a declaration, not counted). */
const ASSERTION_KINDS = ['as', 'unknownAs', 'angle', 'nonNull'] as const;
type AssertionKind = typeof ASSERTION_KINDS[number];
type AssertionCounts = Record<AssertionKind, number>;
type AssertionBaseline = Record<string, AssertionCounts>;
const ASSERTION_LABELS: Record<AssertionKind, string> = { as: 'as', unknownAs: 'as unknown as', angle: '<T>', nonNull: '!' };
const zeroAssertions = (): AssertionCounts => ({ as: 0, unknownAs: 0, angle: 0, nonNull: 0 });
const assertionTotal = (c: AssertionCounts): number => ASSERTION_KINDS.reduce((a, k) => a + c[k], 0);

/* one parse and one walk of a native source: its `any` (and type `Function`) and its type assertions */
function nativeScan(compiler: typeof tsApi, src: string, file: string): { any: number; assertions: AssertionCounts } {
    const tree = nativeTree(compiler, src, file);
    const out = zeroAssertions();
    let any = 0;
    const isConst = (t: tsApi.TypeNode): boolean => compiler.isTypeReferenceNode(t) && compiler.isIdentifier(t.typeName) && t.typeName.text === 'const';
    const unparen = (e: tsApi.Expression): tsApi.Expression => (compiler.isParenthesizedExpression(e) ? unparen(e.expression) : e);
    function walk(node: tsApi.Node): void {
        if (node.kind === compiler.SyntaxKind.AnyKeyword) any++;
        else if (compiler.isTypeReferenceNode(node)) {
            const name = node.typeName;
            if ((compiler.isIdentifier(name) && name.text === 'Function') ||
                (compiler.isQualifiedName(name) && name.right.text === 'Function')) any++;
        } else if (compiler.isAsExpression(node) && !isConst(node.type)) {
            out.as++;
            const inner = unparen(node.expression);
            if (compiler.isAsExpression(inner) && inner.type.kind === compiler.SyntaxKind.UnknownKeyword) out.unknownAs++;
        } else if (compiler.isTypeAssertionExpression(node) && !isConst(node.type)) out.angle++;
        else if (compiler.isNonNullExpression(node)) out.nonNull++;
        compiler.forEachChild(node, walk);
    }
    walk(tree);
    return { any, assertions: out };
}
/* `any` and the type `Function` in the native syntax tree */
const nativeAny = (compiler: typeof tsApi, src: string, file: string): number => nativeScan(compiler, src, file).any;
const nativeAssertions = (compiler: typeof tsApi, src: string, file: string): AssertionCounts => nativeScan(compiler, src, file).assertions;
/* a file under developers/tests is test code, everything else production */
const assertionScope = (file: string): 'production' | 'test' => (file.startsWith('developers/tests/') ? 'test' : 'production');

/* { files: { "<native source>": { "as": n, ... } } }: a kind left out is 0; a bad row is an error */
function parseAssertionBaseline(raw: unknown): AssertionBaseline {
    const source = object(object(raw).files), out: AssertionBaseline = Object.create(null) as AssertionBaseline;
    for (const [p, row] of Object.entries(source)) {
        repoPath(p);
        if (!TS.test(p)) throw Error('Invalid assertion baseline row: ' + p);
        const counts = zeroAssertions();
        for (const [k, n] of Object.entries(object(row))) {
            const kind = ASSERTION_KINDS.find((x) => x === k);
            if (!kind || typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) throw Error('Invalid assertion baseline row: ' + p + ' ' + k);
            counts[kind] = n;
        }
        out[p] = counts;
    }
    return out;
}
/* each file and kind with more assertions than its baseline (a file not in it has 0) */
function assertionRises(counts: Readonly<AssertionBaseline>, base: Readonly<AssertionBaseline>): string[] {
    const rose: string[] = [];
    for (const f of Object.keys(counts).sort()) for (const k of ASSERTION_KINDS) {
        const was = base[f]?.[k] ?? 0;
        if (counts[f][k] > was) rose.push(f + ': ' + counts[f][k] + ' `' + ASSERTION_LABELS[k] + '` (baseline ' + was + ')');
    }
    return rose;
}
/* the baseline --update writes: the current counts, only when none rose; a file not scanned any more
 * (deleted) drops its entry, a file or kind at 0 is left out */
function lowerAssertionBaseline(counts: Readonly<AssertionBaseline>, base: Readonly<AssertionBaseline>): Record<string, Partial<AssertionCounts>> {
    const rose = assertionRises(counts, base);
    if (rose.length) throw Error('Cannot raise the assertion baseline:\n' + rose.join('\n'));
    const out: Record<string, Partial<AssertionCounts>> = {};
    for (const f of Object.keys(counts).sort()) {
        if (!assertionTotal(counts[f])) continue;
        const row: Partial<AssertionCounts> = {};
        for (const k of ASSERTION_KINDS) if (counts[f][k]) row[k] = counts[f][k];
        out[f] = row;
    }
    return out;
}

const api = {
    CONFIGS, TEMPLATES, planUnsafeScan, parseBaseline, nativeAny, assertBaselineUpdate,
    ASSERTION_KINDS, ASSERTION_LABELS, zeroAssertions, assertionTotal, nativeScan, nativeAssertions, assertionScope,
    parseAssertionBaseline, assertionRises, lowerAssertionBaseline
};
export = api;
