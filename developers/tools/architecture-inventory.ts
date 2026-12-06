#!/usr/bin/env node
/* Architecture inventory (#80 A0, A10, A12): reads the State ownership table of ARCHITECTURE.md and
 * the code, and records for every owner it names the file and symbols, where each symbol is defined,
 * its callers, the state the invariants name (the files that write it and how many read it), the
 * timers, listeners and sockets of the owner files, their place in the script order of play.html and
 * LMexpress/LMexpress.html and the tests that name them.
 *
 *   node developers/tools/architecture-inventory.js            check: every owner segment of the tables
 *                                                               (`file`: `symbol`, ...) names a file that
 *                                                               exists and symbols defined in it; exit 1 if not
 *   node developers/tools/architecture-inventory.js --write    also writes developers/ARCHITECTURE-INVENTORY.md
 *                                                               and refreshes the generated regions of
 *                                                               developers/ARCHITECTURE-REPORT.md (engine file
 *                                                               sizes against the #80 baseline, load-time
 *                                                               dependency graph and cycles)
 *   node developers/tools/architecture-inventory.js --check    renders both in memory and compares them with
 *                                                               developers/ARCHITECTURE-INVENTORY.md and the generated
 *                                                               regions of developers/ARCHITECTURE-REPORT.md: exit 1
 *                                                               when one differs (generated.js runs it as the
 *                                                               architecture-docs generator; the owner check and the
 *                                                               size ratchet do not run)
 *   node developers/tools/architecture-inventory.js --update   also lowers developers/tests/fixtures/size-baseline.json
 *   node developers/tools/architecture-inventory.js --size-only   only the size ratchet (with --update: only lower it)
 *   node developers/tools/architecture-inventory.js --self-test   proves the size ratchet: runs --size-only on changed
 *                                                               copies of the sources (a baselined file one line
 *                                                               longer, a new 201-line function (also one named
 *                                                               toString), a new 1,001-line file: exit 1 with the
 *                                                               ratchet's finding; a deleted baselined file, a new
 *                                                               200-line function: exit 0) and checks --update; and
 *                                                               proves --check: two renders give the same bytes,
 *                                                               --check passes on them and fails after a one-line
 *                                                               engine .ts change (--docs-input, --render-to);
 *                                                               and proves the owner check: --owners-only fails on a
 *                                                               Resource lifecycle row that names a missing symbol, a
 *                                                               missing test or no test, and on a missing table
 *   node developers/tools/architecture-inventory.js --owners-only   only the owner check (both tables), no size ratchet
 *
 * Resource lifecycle (LC-10): the Resource lifecycle table of ARCHITECTURE.md (Resource | Owner (file:
 * symbol) | Release path | Proving test) is read like the State ownership table: its owner cell must name
 * files that exist and define the symbols named with them, and its test cell must name at least one test
 * (`name.js`, a file under developers/tests, its .ts source counting) that exists, or say `none` (a gap,
 * listed as such in the inventory). A missing table, symbol or test fails the check.
 *
 * Size ratchet (ARCH-A1): every TypeScript source of developers/typescript.sources.json (monitor excluded)
 * is parsed with the pinned TypeScript (the one build-typescript.js loads); files over 1,000 lines and
 * functions over 200 own lines (the lines of the function that no function nested in it spans) are
 * recorded in developers/tests/fixtures/size-baseline.json. The check fails when a recorded file or
 * function grows, or a file or function not recorded crosses its threshold. A function is keyed by its
 * name in its file (declared name, assignment target, key or method, `callee(arg n)` for a callback),
 * prefixed by the functions it is nested in (`outer > inner`) and numbered (#2) when repeated. A
 * recorded file that is deleted, or a function that is renamed or under its threshold, passes and is
 * dropped by --update, which only lowers values and never adds one (as duplication.js --update).
 *
 * The table is the one list of owners: this tool adds no second one. A segment of an owner cell is
 * checked when it starts with a backticked file and a colon (`core/world/ws-client.js`: `connect`, ...);
 * a file is relative to LMexpress/engine/ unless it starts with LMexpress/ or LMmobile/; text in
 * parentheses is commentary and not read for symbols; other segments are prose and are listed as such.
 * The code read is the classic script each registered TypeScript source (developers/typescript.sources.json)
 * is built to, with comments and strings blanked (developers/tests/lib/jsscan.js), so it is the same code
 * as the .ts source without its types. A symbol is defined in a file when the file declares it (function,
 * var, let, const, class), assigns it as a member (x.name =), or has it as a method or key of an object
 * (name() {, name:). Callers are the other scanned files that name it; a name defined in more than three
 * files is not traced (it is reported as ambiguous). The output is byte-deterministic: it names no HEAD or
 * commit of the tree (only the fixed #80 baseline commit of the size table, read with git grep, so --check
 * needs the full history), sorts every list and ties, and is compared with LF line ends; run --write
 * again after an owner, an engine file or a test changes. */
'use strict';
import fs = require('fs');
import path = require('path');
import cp = require('child_process');
import os = require('os');

interface ScannedFunction { name: string; kind: string; obj: string | undefined; top: boolean | undefined; line: number; start: number; end: number; iife: boolean; }
interface ScanResult { src: string; code: string; fns: ScannedFunction[]; }
interface JsScanModule { scan(source: string): ScanResult; }
interface ManifestEntry { source: string; output: string; }
interface Manifest { sources: ManifestEntry[]; }
interface ScriptFile { rel: string; source: string; code: string; names: Set<string>; }
interface Claim { file: string; resolved: string | null; symbols: string[]; text: string; }
interface Row { domain: string; owner: string; invariants: string; claims: Claim[]; prose: string[]; state: string[]; }
interface ResourceRow { resource: string; owner: string; release: string; claims: Claim[]; prose: string[]; tests: string[]; untested: boolean; }
interface SymbolInfo { name: string; definedIn: string[]; callers: string[]; ambiguous: boolean; }

const jsscan = require('../tests/lib/jsscan.js') as JsScanModule;
const ROOT = path.join(__dirname, '..', '..');
const ARCH = 'ARCHITECTURE.md';
const INVENTORY = 'developers/ARCHITECTURE-INVENTORY.md';
const REPORT = 'developers/ARCHITECTURE-REPORT.md';
/* the revision the size figures of #80 section 1 were measured at (72 engine files, 119,689 lines) */
const BASELINE = '99bc69d72';
const WRITE = process.argv.indexOf('--write') !== -1;
const CHECK = process.argv.indexOf('--check') !== -1;
const argAfter = (flag: string): string | null => { const at = process.argv.indexOf(flag); return at === -1 ? null : process.argv[at + 1] || ''; };
/* --docs-input <json> ({ add: { path: text } }): files read as if the tree held these texts (the --check self-test) */
const DOCS_INPUT = argAfter('--docs-input');
/* --render-to <dir>: writes the rendered docs there instead of the tree (the --check self-test) */
const RENDER_TO = argAfter('--render-to');
const DOCS_ONLY = CHECK || RENDER_TO !== null;
function readOverlay(file: string | null): Map<string, string> {
    const out = new Map<string, string>();
    const parsed: unknown = file === null ? null : JSON.parse(fs.readFileSync(file, 'utf8'));
    const add = parsed !== null && typeof parsed === 'object' && 'add' in parsed ? parsed.add : null;
    if (add !== null && typeof add === 'object') for (const [rel, text] of Object.entries(add)) if (typeof text === 'string') out.set(rel, text);
    return out;
}
const OVERLAY = readOverlay(DOCS_INPUT);

const rd = (p: string): string => (OVERLAY.get(p) ?? fs.readFileSync(path.join(ROOT, p), 'utf8')).replace(/\r\n/g, '\n');
const exists = (p: string): boolean => OVERLAY.has(p) || fs.existsSync(path.join(ROOT, p));
const git = (args: string[]): string => cp.execFileSync('git', ['-C', ROOT].concat(args), { encoding: 'utf8', maxBuffer: 1 << 28 });
const esc = (s: string): string => s.replace(/[$]/g, '\\$');
const lineCount = (t: string): number => t.length ? t.split('\n').length - (t.endsWith('\n') ? 1 : 0) : 0;
const fmt = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

const manifest = JSON.parse(rd('developers/typescript.sources.json')) as Manifest;

/* ---- size ratchet (ARCH-A1): file and function length only go down ---- */
const SIZE_BASELINE = 'developers/tests/fixtures/size-baseline.json';
const FILE_LINES = 1000;
const FUNCTION_LINES = 200;
const SIZE_ABOUT = 'Files over ' + fmt(FILE_LINES) + ' lines and functions over ' + FUNCTION_LINES + ' own lines (lines of functions nested in them not counted) of the TypeScript sources of developers/typescript.sources.json, monitor excluded (node developers/tools/architecture-inventory.js). A listed file or function may not grow; a new one may not cross its threshold. Lower it when they shrink: node developers/tools/architecture-inventory.js --update (it only lowers, and drops what is deleted, renamed or under its threshold). Never add to it to make new code pass: split the code.';
/* the monitor sources (lib/lm-monitor-*, lib/lm-public-monitor) are the owner's own work: not ratcheted */
const MONITOR = /^monitor\/|^lib\/lm-(?:public-)?monitor[-.]/;
type TsApi = typeof import('typescript');
type TsNode = import('typescript').Node;
interface SizeBaseline { about: string; fileLines: number; functionLines: number; files: Record<string, number>; functions: Record<string, Record<string, number>>; }
interface SizeMeasure { files: Map<string, number>; functions: Map<string, Map<string, number>>; }
/* the self-test runs the tool on the sources with some replaced, added or removed (paths relative to the root) */
interface SizeInput { add?: Record<string, string>; remove?: string[]; }
const UPDATE = process.argv.indexOf('--update') !== -1;
let tsApi: TsApi | null = null;
const compiler = (): TsApi => tsApi || (tsApi = (require('./build-typescript.js') as { loadCompiler(): TsApi }).loadCompiler());

function sizeSources(input: SizeInput): Map<string, string> {
    const out = new Map<string, string>();
    const gone = new Set(input.remove || []);
    for (const e of manifest.sources) if (!MONITOR.test(e.source) && !gone.has(e.source) && exists(e.source)) out.set(e.source, rd(e.source));
    for (const [rel, text] of Object.entries(input.add || {})) out.set(rel, text.replace(/\r\n/g, '\n'));
    return out;
}
/* a function's name in its file: its declared name, or what it is assigned to, the key or method it is,
 * the call it is an argument of; prefixed by its class and the functions it is nested in, and numbered
 * (#2, ...) when the same name comes again in the file */
function functionName(ts: TsApi, sf: import('typescript').SourceFile, n: TsNode): string {
    const key = (p: import('typescript').PropertyName): string => ts.isIdentifier(p) || ts.isStringLiteral(p) || ts.isNumericLiteral(p) || ts.isPrivateIdentifier(p) ? p.text : '[' + p.getText(sf).replace(/\s+/g, ' ') + ']';
    const short = (t: string): string => { const s = t.replace(/\s+/g, ' '); return s.length > 60 ? s.slice(0, 57) + '...' : s; };
    const member = (owner: TsNode, name: string): string => ts.isClassLike(owner) ? (owner.name ? owner.name.text : '(class)') + '.' + name : name;
    if ((ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n)) && n.name) return n.name.text;
    if (ts.isMethodDeclaration(n)) return member(n.parent, key(n.name));
    if (ts.isGetAccessorDeclaration(n)) return member(n.parent, 'get ' + key(n.name));
    if (ts.isSetAccessorDeclaration(n)) return member(n.parent, 'set ' + key(n.name));
    if (ts.isConstructorDeclaration(n)) return member(n.parent, 'constructor');
    let child: TsNode = n, p: TsNode = n.parent;
    while (ts.isParenthesizedExpression(p) || ts.isAsExpression(p) || ts.isTypeAssertionExpression(p) || ts.isSatisfiesExpression(p) || ts.isNonNullExpression(p)) { child = p; p = p.parent; }
    if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name)) return p.name.text;
    if (ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p)) return member(p.parent, key(p.name));
    if (ts.isBinaryExpression(p) && p.right === child) return short(p.left.getText(sf));
    if (ts.isCallExpression(p) || ts.isNewExpression(p)) {
        if (p.expression === child) return '(iife)';
        const callee = ts.isPropertyAccessExpression(p.expression) ? p.expression.name.text : ts.isIdentifier(p.expression) ? p.expression.text : '(call)';
        return callee + '(arg ' + ((p.arguments ? p.arguments.indexOf(child as import('typescript').Expression) : -1) + 1) + ')';
    }
    return '(anonymous)';
}
/* own lines of every function with a body: the lines of its span that no function nested in it spans */
function measureFile(ts: TsApi, rel: string, text: string, into: Map<string, number>): void {
    const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, /\.tsx$/.test(rel) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const line = (pos: number): number => sf.getLineAndCharacterOfPosition(pos).line;
    const isFn = (x: TsNode): boolean => ts.isFunctionLike(x) && !!(x as { body?: TsNode }).body;
    const seen = new Map<string, number>();
    /* returns the line spans of the functions directly inside n */
    const visit = (n: TsNode, prefix: string): [number, number][] => {
        const spans: [number, number][] = [];
        ts.forEachChild(n, function walk(c: TsNode): void {
            if (!isFn(c)) { ts.forEachChild(c, walk); return; }
            const name = prefix + functionName(ts, sf, c);
            const k = (seen.get(name) || 0) + 1;
            seen.set(name, k);
            const id = k === 1 ? name : name + ' #' + k;
            const start = line(c.getStart(sf)), end = line(c.end);
            const inner = visit(c, id + ' > ').sort((a, b) => a[0] - b[0]);
            let nested = 0, upTo = -1;
            for (const [a, b] of inner) { const from = Math.max(a, upTo + 1); if (b >= from) nested += b - from + 1; upTo = Math.max(upTo, b); }
            into.set(id, end - start + 1 - nested);
            spans.push([start, end]);
        });
        return spans;
    };
    visit(sf, '');
}
function measureSizes(sources: Map<string, string>): SizeMeasure {
    const ts = compiler();
    const files = new Map<string, number>(), functions = new Map<string, Map<string, number>>();
    for (const [rel, text] of sources) {
        files.set(rel, lineCount(text));
        const fns = new Map<string, number>();
        measureFile(ts, rel, text, fns);
        functions.set(rel, fns);
    }
    return { files, functions };
}
const readSizeBaseline = (): SizeBaseline | null => exists(SIZE_BASELINE) ? JSON.parse(rd(SIZE_BASELINE)) as SizeBaseline : null;
/* a baseline entry by its own key only: a function named toString or constructor is not Object.prototype's */
const own = <T>(o: Record<string, T> | undefined, k: string): T | undefined => o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined;
/* growth and new entries fail; what is smaller or gone (a deleted file, a renamed function) only asks for --update */
function sizeCheck(m: SizeMeasure, base: SizeBaseline): { problems: string[]; lower: string[] } {
    const problems: string[] = [], lower: string[] = [];
    for (const [rel, n] of m.files) {
        const was = own(base.files, rel);
        if (was === undefined) { if (n > FILE_LINES) problems.push(rel + ': ' + fmt(n) + ' lines, a file not in the baseline over ' + fmt(FILE_LINES)); }
        else if (n > was) problems.push(rel + ': ' + fmt(n) + ' lines, grew from ' + fmt(was));
        else if (n < was) lower.push(rel + ' ' + fmt(was) + ' -> ' + fmt(n));
        const fns = m.functions.get(rel) || new Map<string, number>();
        const fb = own(base.functions, rel) || {};
        for (const [name, k] of fns) {
            const had = own(fb, name);
            if (had === undefined) { if (k > FUNCTION_LINES) problems.push(rel + ': function ' + name + ' has ' + k + ' own lines, a function not in the baseline over ' + FUNCTION_LINES); }
            else if (k > had) problems.push(rel + ': function ' + name + ' has ' + k + ' own lines, grew from ' + had);
            else if (k < had) lower.push(rel + ' ' + name + ' ' + had + ' -> ' + k);
        }
        for (const name of Object.keys(fb)) if (!fns.has(name)) lower.push(rel + ' ' + name + ' gone');
    }
    for (const rel of new Set(Object.keys(base.files).concat(Object.keys(base.functions)))) if (!m.files.has(rel)) lower.push(rel + ' gone');
    return { problems, lower };
}
/* the baseline with no value above its old one and nothing added; with no old baseline, everything over the thresholds */
function lowerSizes(m: SizeMeasure, base: SizeBaseline | null): SizeBaseline {
    const files: Record<string, number> = {}, functions: Record<string, Record<string, number>> = {};
    const byName = (a: [string, number], b: [string, number]): number => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
    for (const rel of [...m.files.keys()].sort()) {
        const n = m.files.get(rel) || 0;
        const was = base ? own(base.files, rel) : n;
        if (n > FILE_LINES && was !== undefined) files[rel] = Math.min(n, was);
        const fb = base ? own(base.functions, rel) || {} : null;
        const keep: Record<string, number> = {};
        for (const [name, k] of [...(m.functions.get(rel) || new Map<string, number>())].sort(byName)) {
            const had = fb ? own(fb, name) : k;
            if (k > FUNCTION_LINES && had !== undefined) keep[name] = Math.min(k, had);
        }
        if (Object.keys(keep).length) functions[rel] = keep;
    }
    return { about: SIZE_ABOUT, fileLines: FILE_LINES, functionLines: FUNCTION_LINES, files, functions };
}
/* the size check: 0 when nothing grew and nothing new crossed a threshold, else 1 */
function sizeRun(input: SizeInput, update: boolean): number {
    const base = readSizeBaseline();
    if (base && (base.fileLines !== FILE_LINES || base.functionLines !== FUNCTION_LINES)) {
        console.log('FAIL sizes: ' + SIZE_BASELINE + ' has the thresholds ' + base.fileLines + '/' + base.functionLines + ', the tool checks ' + FILE_LINES + '/' + FUNCTION_LINES);
        return 1;
    }
    const m = measureSizes(sizeSources(input));
    const r = base ? sizeCheck(m, base) : { problems: [], lower: [] };
    if (update) {
        /* as duplication.js --update: it only lowers, so it writes nothing while something grew or is new */
        if (r.problems.length) {
            console.log('FAIL sizes: --update only lowers ' + SIZE_BASELINE + '; split these first:\n       ' + r.problems.join('\n       '));
            return 1;
        }
        fs.writeFileSync(path.join(ROOT, SIZE_BASELINE), JSON.stringify(lowerSizes(m, base), null, 1) + '\n');
        console.log('size baseline ' + (base ? 'lowered (' + r.lower.length + ' entries smaller or gone)' : 'written') + ': ' + SIZE_BASELINE);
        return 0;
    }
    if (!base) { console.log('FAIL sizes: no baseline ' + SIZE_BASELINE + ' (write it once: node developers/tools/architecture-inventory.js --update)'); return 1; }
    const over = (v: Iterable<number>, t: number): number => [...v].filter((x) => x > t).length;
    console.log('sizes: ' + m.files.size + ' TypeScript sources (monitor excluded), ' + over(m.files.values(), FILE_LINES) + ' files over ' + fmt(FILE_LINES) + ' lines, ' +
        [...m.functions.values()].reduce((a, f) => a + over(f.values(), FUNCTION_LINES), 0) + ' functions over ' + FUNCTION_LINES + ' own lines');
    if (r.lower.length) console.log('improvement: ' + r.lower.length + ' baseline entr' + (r.lower.length === 1 ? 'y is' : 'ies are') + ' smaller or gone (' + r.lower.slice(0, 6).join('; ') + (r.lower.length > 6 ? '; ...' : '') + '); lower the baseline: node developers/tools/architecture-inventory.js --update');
    if (r.problems.length) {
        console.log('FAIL sizes: ' + r.problems.length + ' file(s) or function(s) grew or crossed a threshold (split them; ' + SIZE_BASELINE + ' only goes down):\n       ' + r.problems.join('\n       '));
        return 1;
    }
    console.log('ok   sizes: no baselined file or function grew, no new file over ' + fmt(FILE_LINES) + ' lines or function over ' + FUNCTION_LINES + ' own lines');
    return 0;
}
/* --self-test: runs the tool (--size-only) on changed copies of the sources and reads its exit code */
function sizeSelfTest(): number {
    const base = readSizeBaseline();
    const baselined = base ? Object.keys(base.files).filter((f) => exists(f) && !MONITOR.test(f)).sort() : [];
    if (!base || baselined.length < 2) { console.log('FAIL size ratchet self-test: ' + SIZE_BASELINE + ' lists fewer than two existing files'); return 1; }
    const big = baselined[0], other = baselined[baselined.length - 1];
    const text = rd(big);
    const longer = text + (text.endsWith('\n') ? '' : '\n') + '// one line more (size ratchet self-test)\n';
    const fn = (lines: number): string => 'function sizeRatchetSelfTest(): number {\n    let n = 0;\n' + '    n++;\n'.repeat(lines - 3) + '}\n';
    const NEW = 'developers/size-ratchet-self-test.ts';
    const cases: [string, SizeInput, number][] = [
        ['the sources as they are', {}, 0],
        ['a baselined file one line longer (' + big + ', ' + fmt(lineCount(text)) + ' -> ' + fmt(lineCount(longer)) + ' lines)', { add: { [big]: longer } }, 1],
        ['a new 201-line function', { add: { [NEW]: fn(201) } }, 1],
        ['a new 200-line function', { add: { [NEW]: fn(200) } }, 0],
        ['a new 201-line function named toString', { add: { [NEW]: fn(201).replace('function sizeRatchetSelfTest()', 'function toString()') } }, 1],
        ['a new ' + fmt(FILE_LINES + 1) + '-line file', { add: { [NEW]: '// line\n'.repeat(FILE_LINES + 1) } }, 1],
        ['a deleted baselined file (' + other + ')', { remove: [other] }, 0]
    ];
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-size-'));
    let bad = 0;
    const report = (what: string, ok: boolean, detail: string): void => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + what + detail); };
    try {
        cases.forEach(([what, input, want], i) => {
            const file = path.join(tmp, 'input-' + i + '.json');
            fs.writeFileSync(file, JSON.stringify(input));
            const r = cp.spawnSync(process.execPath, [__filename, '--size-only', '--size-input', file], { encoding: 'utf8', maxBuffer: 1 << 26 });
            /* an exit 1 counts only with the ratchet's own finding, not from a crash */
            const ok = r.status === want && (want === 0 || /grew from|not in the baseline over/.test(r.stdout || ''));
            report(what, ok, ': exit ' + r.status + (ok ? '' : ', expected ' + want + ' from the ratchet\n' + (r.stdout || '') + (r.stderr || '')));
        });
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    /* --update only lowers: a grown value stays, a smaller one is lowered, a deleted file is dropped, nothing is added */
    const m = measureSizes(sizeSources({ add: { [big]: longer, [NEW]: fn(201) }, remove: [other] }));
    const low = lowerSizes(m, base);
    const fnFile = Object.keys(base.functions).filter((f) => m.files.has(f)).sort()[0];
    report('--update keeps the old value of a grown file', low.files[big] === base.files[big], '');
    report('--update drops a deleted file', !(other in low.files) && !(other in low.functions), '');
    report('--update adds no file or function', !(NEW in low.functions) && Object.keys(low.files).every((f) => own(base.files, f) !== undefined) &&
        Object.entries(low.functions).every(([f, x]) => Object.keys(x).every((k) => own(own(base.functions, f), k) !== undefined)), '');
    report('--update raises no value', Object.entries(low.files).every(([f, n]) => n <= (base.files[f] || 0)) &&
        Object.entries(low.functions).every(([f, x]) => Object.entries(x).every(([k, n]) => n <= ((base.functions[f] || {})[k] || 0))), '');
    if (fnFile) {
        const [fnName, had] = Object.entries(base.functions[fnFile] || {})[0] || ['', 0];
        const low2 = lowerSizes({ files: m.files, functions: new Map([[fnFile, new Map([[fnName, had - 1]])]]) }, base);
        const now = (low2.functions[fnFile] || {})[fnName];
        report('--update lowers a function that shrank (' + fnFile + ' ' + fnName + ' ' + had + ' -> ' + (had - 1) + ')', had - 1 > FUNCTION_LINES ? now === had - 1 : now === undefined, '');
    }
    console.log(bad ? 'FAIL size ratchet self-test: ' + bad + ' case(s)' : 'size ratchet self-test ok');
    return bad ? 1 : 0;
}
/* --self-test, second part: --check compares byte for byte and sees a one-line engine change (children with
 * --render-to and --docs-input, so the tree is neither read for its docs nor written) */
function docsSelfTest(): number {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-archdocs-'));
    let bad = 0;
    const report = (what: string, ok: boolean, r: { status: number | null; stdout?: string; stderr?: string } | null): void => {
        if (!ok) bad++;
        console.log((ok ? 'ok   ' : 'FAIL ') + what + (r ? ': exit ' + r.status : '') + (ok || !r ? '' : '\n' + (r.stdout || '') + (r.stderr || '')));
    };
    const run = (args: string[]): cp.SpawnSyncReturns<string> => cp.spawnSync(process.execPath, [__filename].concat(args), { encoding: 'utf8', maxBuffer: 1 << 26 });
    const input = (name: string, add: Record<string, string>): string => { const f = path.join(tmp, name + '.json'); fs.writeFileSync(f, JSON.stringify({ add })); return f; };
    try {
        const a = path.join(tmp, 'a'), b = path.join(tmp, 'b');
        const ra = run(['--render-to', a]), rb = run(['--render-to', b]);
        const names = [INVENTORY, REPORT].filter(exists);
        const bytes = (d: string, rel: string): Buffer | null => { const f = path.join(d, path.basename(rel)); return fs.existsSync(f) ? fs.readFileSync(f) : null; };
        const same = names.every((rel) => { const x = bytes(a, rel), y = bytes(b, rel); return !!x && !!y && x.equals(y); });
        report('two renders give identical bytes (' + names.join(', ') + ')', ra.status === 0 && rb.status === 0 && same, ra.status ? ra : rb);
        const written: Record<string, string> = {};
        for (const rel of names) written[rel] = (bytes(a, rel) || '').toString();
        const c0 = run(['--check', '--docs-input', input('written', written)]);
        report('--check passes on the docs --write gives', c0.status === 0 && /architecture docs current/.test(c0.stdout || ''), c0);
        const engine = [...engineNow().keys()].filter((f) => /\.ts$/.test(f)).sort()[0];
        const text = rd(engine);
        const changed = { ...written, [engine]: text + (text.endsWith('\n') ? '' : '\n') + '// one line more (--check self-test)\n' };
        const c1 = run(['--check', '--docs-input', input('changed', changed)]);
        report('--check fails after a one-line change of ' + engine, c1.status === 1 && /architecture docs stale/.test(c1.stdout || ''), c1);
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    console.log(bad ? 'FAIL architecture docs self-test: ' + bad + ' case(s)' : 'architecture docs self-test ok');
    return bad ? 1 : 0;
}
/* --self-test, third part: the owner check (--owners-only) reads the Resource lifecycle table and fails on a row
 * that names a symbol its file does not define, a test that does not exist or no test, and on a missing table
 * (children with --docs-input: ARCHITECTURE.md with its first resource row replaced) */
const RESOURCE_HEADING = /^## Resource lifecycle\s*$/;
function lifecycleSelfTest(): number {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-lifecycle-'));
    let bad = 0;
    const arch = rd(ARCH);
    const lines = arch.split('\n');
    const start = lines.findIndex((l) => RESOURCE_HEADING.test(l));
    let first = -1;
    for (let i = start + 1, header = true; start !== -1 && i < lines.length && !/^## /.test(lines[i]); i++) {
        if (!/^\|/.test(lines[i]) || /^\|\s*-/.test(lines[i])) continue;
        if (header) { header = false; continue; }
        first = i;
        break;
    }
    if (first === -1) { console.log('FAIL resource lifecycle self-test: ' + ARCH + ' has no Resource lifecycle table with a row'); return 1; }
    const withRow = (row: string): string => lines.map((l, i) => i === first ? row : l).join('\n');
    const OWNER = '`core/world/ws-close.js`: `closeConnection`';
    const cases: [string, string, number, RegExp][] = [
        ['the table as it is', arch, 0, /every owner file the table names exists/],
        ['a row naming a symbol its file does not define', withRow('| Self-test | ' + OWNER + ', `lmNoSuchLifecycleSymbol` | closed | `reconnect.js` |'), 1, /`lmNoSuchLifecycleSymbol` is not defined in /],
        ['a row naming a test that does not exist', withRow('| Self-test | ' + OWNER + ' | closed | `no-such-lifecycle-test.js` |'), 1, /`no-such-lifecycle-test\.js` names no test file/],
        ['a row naming no test', withRow('| Self-test | ' + OWNER + ' | closed | the reconnect test |'), 1, /names no proving test/],
        ['no Resource lifecycle table', arch.replace(/^## Resource lifecycle\s*$/m, '## Resource list'), 1, /has no Resource lifecycle table/]
    ];
    try {
        cases.forEach(([what, text, want, finding], i) => {
            const file = path.join(tmp, 'arch-' + i + '.json');
            fs.writeFileSync(file, JSON.stringify({ add: { [ARCH]: text } }));
            const r = cp.spawnSync(process.execPath, [__filename, '--owners-only', '--docs-input', file], { encoding: 'utf8', maxBuffer: 1 << 26 });
            /* the exit code counts only with the check's own words, not from a crash */
            const ok = r.status === want && finding.test(r.stdout || '');
            if (!ok) bad++;
            console.log((ok ? 'ok   ' : 'FAIL ') + what + ': exit ' + r.status + (ok ? '' : ', expected ' + want + ' with ' + finding + '\n' + (r.stdout || '') + (r.stderr || '')));
        });
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    console.log(bad ? 'FAIL resource lifecycle self-test: ' + bad + ' case(s)' : 'resource lifecycle self-test ok');
    return bad ? 1 : 0;
}
if (process.argv.indexOf('--self-test') !== -1) process.exit(sizeSelfTest() | docsSelfTest() | lifecycleSelfTest());
if (process.argv.indexOf('--size-only') !== -1) {
    const at = process.argv.indexOf('--size-input');
    process.exit(sizeRun(at !== -1 ? JSON.parse(fs.readFileSync(process.argv[at + 1] || '', 'utf8')) as SizeInput : {}, UPDATE));
}

/* ---- the scanned code: every registered classic script ---- */
const scripts = new Map<string, ScriptFile>();
for (const e of manifest.sources) {
    /* the game's scripts: the tests' own browser probes are reported as tests, not callers */
    if (!/\.js$/.test(e.output) || /^developers\//.test(e.output) || !exists(e.output)) continue;
    const r = jsscan.scan(rd(e.output));
    const names = new Set<string>();
    for (const f of r.fns) if (f.name && f.kind !== 'expr' && f.kind !== 'arrow') names.add(f.name.split('.').pop() || f.name);
    for (const f of r.fns) if (f.name && (f.kind === 'expr' || f.kind === 'arrow') && /\./.test(f.name)) names.add(f.name.split('.').pop() || f.name);
    scripts.set(e.output, { rel: e.output, source: e.source, code: r.code, names });
}
/* declared, assigned at the start of a file-scope line (hotkeysCommand = {...}: an implicit global of
 * a classic script), assigned as a member, or a method or key */
const defRe = (n: string): RegExp => new RegExp('\\b(?:function\\*?|var|let|const|class)\\s+' + esc(n) + '\\b|^' + esc(n) + '\\s*=(?!=)|\\.' + esc(n) + '\\s*=(?!=)|(?:^|[{,;(]\\s*|\\n\\s*)(?:async\\s+|get\\s+|set\\s+|static\\s+)?' + esc(n) + '\\s*(?:\\([^()]*\\)\\s*\\{|:(?!:))', 'm');
/* the regex only where the name occurs at all (it is the slow part of --check), compiled once per name */
const defReCache = new Map<string, RegExp>();
const defines = (s: ScriptFile, n: string): boolean => {
    if (s.names.has(n)) return true;
    if (s.code.indexOf(n) === -1) return false;
    let re = defReCache.get(n);
    if (!re) { re = defRe(n); defReCache.set(n, re); }
    return re.test(s.code);
};

/* ---- the script order of the two pages ---- */
function pageOrder(page: string): Map<string, number> {
    const html = rd(page).replace(/<!--[\s\S]*?-->/g, '');
    const out = new Map<string, number>();
    let i = 0;
    for (const m of html.matchAll(/<script\b[^>]*?\bsrc\s*=\s*(['"])(.*?)\1[^>]*>/gi)) {
        i++;
        const u = m[2].replace(/^https:\/\/www\.legendmod\.ml\//, '').replace(/^\.\.\//, '').replace(/[?#].*$/, '');
        if (!out.has(u)) out.set(u, i);
    }
    return out;
}
const PLAY = pageOrder('play.html');
const LEGACY = pageOrder('LMexpress/LMexpress.html');
const MODULE_LIST = [...rd('LMexpress/LMexpress.js').matchAll(/^\s+'([a-z0-9]+\/[a-z0-9_-]+\.js)',?\s*$/gm)].map((m) => 'LMexpress/modules/' + m[1]);
function loadedBy(rel: string): string {
    const a = PLAY.get(rel), b = LEGACY.get(rel), k = MODULE_LIST.indexOf(rel);
    if (a || b) return 'play.html #' + (a || '-') + ', LMexpress.html #' + (b || '-');
    if (k !== -1) return 'LMexpress.js module list #' + (k + 1);
    return 'not a page script (loaded on demand or by a loader)';
}

/* ---- the ownership table ---- */
function splitTop(cell: string, sep: string): string[] {
    const out: string[] = [];
    let depth = 0, tick = false, cur = '';
    for (const c of cell) {
        if (c === '`') tick = !tick;
        else if (!tick && c === '(') depth++;
        else if (!tick && c === ')') depth = Math.max(0, depth - 1);
        if (c === sep && depth === 0 && !tick) { out.push(cur); cur = ''; continue; }
        cur += c;
    }
    out.push(cur);
    return out.map((s) => s.trim()).filter(Boolean);
}
function stripParens(s: string): string {
    let depth = 0, tick = false, out = '';
    for (const c of s) {
        if (c === '`') tick = !tick;
        if (!tick && c === '(') { depth++; continue; }
        if (!tick && c === ')') { depth = Math.max(0, depth - 1); continue; }
        if (depth === 0) out += c;
    }
    return out;
}
const ticks = (s: string): string[] => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
function symbolNames(token: string): string[] {
    const t = token.replace(/\(.*\)$/, '').trim();
    if (/\.(js|ts)$/.test(t) || /\s/.test(t)) return [];
    /* translateX/Y: both names */
    const xy = /^(.*?)([A-Za-z])\/([A-Za-z])$/.exec(t);
    const list = xy ? [xy[1] + xy[2], xy[1] + xy[3]] : [t];
    return list.map((x) => x.split('.').pop() || x).filter((x) => /^[A-Za-z_$][\w$]*\*?$/.test(x));
}
const engineFiles = [...scripts.keys()].filter((f) => f.indexOf('LMexpress/') === 0);
function resolve(file: string): string | null {
    const f = file.replace(/\.ts$/, '.js');
    for (const c of /^(LMexpress|LMmobile)\//.test(f) ? [f] : ['LMexpress/engine/' + f, f]) if (exists(c)) return c;
    const base = engineFiles.filter((x) => x.endsWith('/' + f));
    return base.length === 1 ? base[0] : null;
}
/* the cells of each body row of the first table under a heading of ARCHITECTURE.md (header and separator
 * rows left out), or null when there is no such heading */
function tableRows(heading: RegExp, header: RegExp): string[][] | null {
    const lines = rd(ARCH).split('\n');
    const start = lines.findIndex((l) => heading.test(l));
    if (start === -1) return null;
    const rows: string[][] = [];
    for (let i = start + 1; i < lines.length && !/^## /.test(lines[i]); i++) {
        const l = lines[i];
        if (!/^\|/.test(l) || /^\|\s*-/.test(l) || header.test(l)) continue;
        rows.push(l.replace(/^\|/, '').replace(/\|\s*$/, '').split(' | ').map((c) => c.trim()));
    }
    return rows;
}
/* an owner cell: `file`: `symbol`, ... segments (checked) and prose segments, separated by ; */
function ownerClaims(owner: string): { claims: Claim[]; prose: string[] } {
    const claims: Claim[] = [], prose: string[] = [];
    for (const seg of splitTop(owner, ';')) {
        const m = /^`([^`]+\.(?:js|ts))`\s*:\s*([\s\S]*)$/.exec(seg);
        if (!m) { prose.push(seg); continue; }
        const symbols = [...new Set(ticks(stripParens(m[2])).flatMap(symbolNames))];
        claims.push({ file: m[1], resolved: resolve(m[1]), symbols, text: seg });
    }
    return { claims, prose };
}
function readTable(): Row[] {
    const rows: Row[] = [];
    for (const cells of tableRows(/^## State ownership/, /^\|\s*Domain\s*\|/) || []) {
        if (cells.length < 3) continue;
        const [domain, owner] = cells;
        const invariants = cells.slice(2).join(' | ');
        const { claims, prose } = ownerClaims(owner);
        const state = [...new Set(ticks(invariants).filter((t) => /^(?:window\.)?[A-Za-z_$][\w$]*\.[A-Za-z_$][\w$]*$/.test(t) || /^window\.[A-Za-z_$][\w$]*$/.test(t))
            .map((t) => t.split('.').pop() || t).filter((f) => f.length >= 4))];
        rows.push({ domain: domain.replace(/\*/g, ''), owner, invariants, claims, prose, state });
    }
    return rows;
}
/* the Resource lifecycle table (LC-10): Resource | Owner (file: symbol) | Release path | Proving test; null
 * when ARCHITECTURE.md has none. A test is a backticked name.js / name.cjs outside parentheses. */
function readResources(): ResourceRow[] | null {
    const cells = tableRows(/^## Resource lifecycle\s*$/, /^\|\s*Resource\s*\|/);
    if (!cells) return null;
    const rows: ResourceRow[] = [];
    for (const c of cells) {
        if (c.length < 4) continue;
        const [resource, owner, release] = c;
        const testCell = c.slice(3).join(' | ');
        const { claims, prose } = ownerClaims(owner);
        const tests = [...new Set(ticks(stripParens(testCell)).filter((t) => /^[\w./-]+\.c?js$/.test(t)))];
        rows.push({ resource: resource.replace(/\*/g, ''), owner, release, claims, prose, tests, untested: !tests.length && /^none\b/i.test(testCell) });
    }
    return rows;
}
/* a test a Resource lifecycle row names: its TypeScript source under developers/tests, else the file itself, else null */
function testFile(name: string): string | null {
    const rel = 'developers/tests/' + name.replace(/^(?:developers\/)?tests\//, '');
    for (const c of [rel.replace(/\.js$/, '.ts').replace(/\.cjs$/, '.cts'), rel]) if (exists(c) && (OVERLAY.has(c) || fs.statSync(path.join(ROOT, c)).isFile())) return c;
    return null;
}

/* ---- per symbol: definers and callers ---- */
const symCache = new Map<string, SymbolInfo>();
function symbolInfo(name: string): SymbolInfo {
    const hit = symCache.get(name);
    if (hit) return hit;
    const definedIn: string[] = [], callers: string[] = [];
    const use = new RegExp('(?:^|[^\\w$])' + esc(name) + '(?![\\w$])');
    for (const s of scripts.values()) {
        if (defines(s, name)) definedIn.push(s.rel);
        else if (s.code.indexOf(name) !== -1 && use.test(s.code)) callers.push(s.rel);
    }
    const info = { name, definedIn, callers, ambiguous: definedIn.length > 3 };
    symCache.set(name, info);
    return info;
}
function expand(claim: Claim): string[] {
    const s = claim.resolved ? scripts.get(claim.resolved) : undefined;
    const out: string[] = [];
    for (const n of claim.symbols) {
        if (!n.endsWith('*')) { out.push(n); continue; }
        const pre = n.slice(0, -1);
        const found = new Set<string>();
        if (s) {
            for (const x of s.names) if (x.indexOf(pre) === 0) found.add(x);
            for (const m of s.code.matchAll(new RegExp('\\b(?:function|var|let|const)\\s+(' + esc(pre) + '[\\w$]*)', 'g'))) found.add(m[1]);
        }
        out.push(...[...found].sort());
    }
    return out;
}

/* ---- state, timers, tests ---- */
function stateUse(field: string): { writers: string[]; readers: number } {
    const w = new RegExp('\\.' + esc(field) + '\\s*(?:[-+*/%&|^]|\\?\\?|\\|\\||&&)?=(?!=)|(?:\\+\\+|--)\\s*[\\w$.]*\\.' + esc(field) + '\\b|\\.' + esc(field) + '\\s*(?:\\+\\+|--)');
    const r = new RegExp('\\.' + esc(field) + '(?![\\w$])');
    const writers: string[] = [];
    let readers = 0;
    for (const s of scripts.values()) {
        if (w.test(s.code)) writers.push(s.rel);
        else if (r.test(s.code)) readers++;
    }
    return { writers, readers };
}
const TIMERS: [string, RegExp][] = [['setTimeout', /\bsetTimeout\s*\(/g], ['setInterval', /\bsetInterval\s*\(/g], ['requestAnimationFrame', /\brequestAnimationFrame\s*\(/g],
    ['addEventListener', /\baddEventListener\s*\(/g], ['jQuery .on', /\.on\s*\(\s*['"]/g], ['new WebSocket', /\bnew\s+(?:window\.)?WebSocket\s*\(/g]];
function timers(rel: string): string {
    const s = scripts.get(rel);
    if (!s) return 'not scanned';
    /* jQuery .on reads the event name, a string the scan blanks: count it in the source */
    const parts = TIMERS.map(([n, re]) => [n, ((n === 'jQuery .on' ? rd(rel) : s.code).match(re) || []).length] as [string, number]).filter((x) => x[1] > 0);
    return parts.length ? parts.map((x) => x[0] + ' ' + x[1]).join(', ') : 'none';
}
const TEST_DIRS = ['developers/tests', 'developers/tests/lib', 'developers/tests/probes'];
const testText = new Map<string, string>();
for (const d of TEST_DIRS) {
    if (!exists(d)) continue;
    for (const f of fs.readdirSync(path.join(ROOT, d))) if (/\.ts$/.test(f) && !/\.d\.ts$/.test(f)) testText.set(d.replace('developers/tests', '').replace(/^\//, '') + (d === 'developers/tests' ? '' : '/') + f.replace(/\.ts$/, '.js'), rd(d + '/' + f));
}
function testsFor(names: string[], files: string[]): string[] {
    const res = names.map((n) => new RegExp('(?:^|[^\\w$])' + esc(n) + '(?![\\w$])'));
    const bases = files.map((f) => path.basename(f, '.js'));
    const score: [string, number][] = [];
    for (const [t, text] of testText) {
        let n = 0;
        res.forEach((re, i) => { if (text.indexOf(names[i]) !== -1 && re.test(text)) n++; });
        for (const b of bases) if (text.indexOf(b + '.js') !== -1 || text.indexOf(b + '.ts') !== -1) n += 2;
        if (n) score.push([t, n]);
    }
    return score.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 8).map((x) => x[0]);
}

/* ---- run ---- */
const rows = readTable();
const resourceTable = readResources();
const resources = resourceTable || [];
const problems: string[] = [];
let claimCount = 0, symbolCount = 0;
function checkClaims(label: string, claims: Claim[]): void {
    for (const c of claims) {
        claimCount++;
        if (!c.resolved) { problems.push(label + ': `' + c.file + '` names no file (relative to LMexpress/engine/, or one engine file of that name)'); continue; }
        const s = scripts.get(c.resolved);
        if (!s) { problems.push(label + ': ' + c.resolved + ' is not a registered TypeScript output (developers/typescript.sources.json)'); continue; }
        for (const n of expand(c)) {
            symbolCount++;
            if (!defines(s, n)) {
                const at = symbolInfo(n).definedIn;
                problems.push(label + ': `' + n + '` is not defined in ' + c.resolved + (at.length ? ' (defined in ' + at.join(', ') + ')' : ' (defined in no scanned file)'));
            }
        }
        if (!c.symbols.length) problems.push(label + ': the segment for `' + c.file + '` names no symbol');
    }
}
for (const r of rows) checkClaims(r.domain, r.claims);
if (!resourceTable) problems.push(ARCH + ' has no Resource lifecycle table (## Resource lifecycle: Resource | Owner (file: symbol) | Release path | Proving test)');
for (const r of resources) {
    const label = 'Resource lifecycle, ' + r.resource;
    checkClaims(label, r.claims);
    if (!r.claims.length) problems.push(label + ': the owner cell names no `file`: `symbol` segment');
    for (const t of r.tests) if (!testFile(t)) problems.push(label + ': `' + t + '` names no test file under developers/tests (nor its .ts source)');
    if (!r.tests.length && !r.untested) problems.push(label + ': names no proving test (a `name.js` under developers/tests, or `none` for a known gap)');
}
if (!DOCS_ONLY) {
    console.log('architecture inventory: ' + rows.length + ' domains in the ' + ARCH + ' State ownership table, ' + resources.length + ' resources in its Resource lifecycle table, ' +
        claimCount + ' owner segments, ' + symbolCount + ' symbols, ' + scripts.size + ' classic scripts scanned');
    if (problems.length) console.log('FAIL ' + problems.length + ' owner claim(s) do not match the code:\n       ' + problems.join('\n       '));
    else console.log('ok   every owner file the table names exists and defines the symbols named with it; every resource names tests that exist' +
        (resources.some((r) => r.untested) ? ' (no test yet: ' + resources.filter((r) => r.untested).map((r) => r.resource).join(', ') + ')' : ''));
}
if (process.argv.indexOf('--owners-only') !== -1) process.exit(problems.length ? 1 : 0);

function inventory(): string {
    const src = (rel: string): string => (scripts.get(rel) || { source: rel }).source;
    /* sorted source paths under LMexpress/, at most max of them */
    const short = (list: string[], max: number): string => {
        const s = list.map((x) => src(x).replace(/^LMexpress\//, '')).sort();
        return s.slice(0, max).join(', ') + (s.length > max ? ', ...' : '');
    };
    const L: string[] = [];
    L.push('# Architecture inventory: owners, callers, state, timers and load order');
    L.push('');
    L.push('<!-- Generated by node developers/tools/architecture-inventory.js --write; do not edit by hand. -->');
    L.push('Recorded baseline of the owners in the State ownership table of [ARCHITECTURE.md](../ARCHITECTURE.md) (#80 A0)');
    L.push('and of the resources in its Resource lifecycle table (LC-10, [below](#resource-lifecycle)),');
    L.push('generated from the code by `node developers/tools/architecture-inventory.js --write`. Do not edit it:');
    L.push('change the table or the code and generate it again (`--check`, run by `node developers/tests/generated.js`');
    L.push('as the architecture-docs generator, fails while it differs from what the code gives). Without `--write`');
    L.push('the tool checks that every owner file the tables name exists and defines the symbols named with it, and');
    L.push('that every resource names a proving test that exists (exit 1 if not).');
    L.push('');
    L.push('How to read it: **defined** is where the symbol is declared (function, var, class), assigned as a');
    L.push('member or written as a method or key; **callers** are the other first-party classic scripts that name');
    L.push('it (a name defined in more than three files is not traced); **state** is each field the invariants');
    L.push('name, with the files that assign it and the number of other files that read it; **timers** count');
    L.push('`setTimeout`, `setInterval`, `requestAnimationFrame`, `addEventListener`, jQuery `.on` and');
    L.push('`new WebSocket` in the owner file; **order** is the position among the `<script>` tags of `play.html`');
    L.push('and `LMexpress/LMexpress.html`; **tests** are the developers/tests files that name the symbols or the');
    L.push('file, most first.');
    L.push('Paths are the TypeScript sources; the code read is their generated classic script. Callers and');
    L.push('readers are a text scan, not a call graph: a name in another object of the same name counts too.');
    L.push('');
    L.push('## Summary');
    L.push('');
    L.push('| Domain | Owner files | Symbols | Callers (files) | Tests |');
    L.push('| --- | --- | ---: | ---: | --- |');
    for (const r of rows) {
        const syms = r.claims.flatMap(expand);
        const callers = new Set(syms.flatMap((n) => { const i = symbolInfo(n); return i.ambiguous ? [] : i.callers; }));
        const files = [...new Set(r.claims.map((c) => c.resolved ? src(c.resolved) : c.file))];
        L.push('| ' + r.domain + ' | ' + (files.length ? files.map((f) => '`' + f.replace(/^LMexpress\/engine\//, '') + '`').join(', ') : 'none (prose)') + ' | ' + syms.length + ' | ' + callers.size + ' | ' +
            testsFor(syms, r.claims.map((c) => c.resolved || c.file)).slice(0, 3).join(', ') + ' |');
    }
    /* one owner segment: its file (order, timers) and each symbol (where defined, callers) */
    const claimLines = (c: Claim): void => {
        const rel = c.resolved;
        L.push('- `' + (rel ? src(rel) : c.file) + '`' + (rel ? '' : ' (not found)'));
        if (!rel) return;
        L.push('  - order: ' + loadedBy(rel) + '; timers: ' + timers(rel));
        for (const n of expand(c)) {
            const i = symbolInfo(n);
            const here = i.definedIn.indexOf(rel) !== -1;
            const other = i.definedIn.filter((x) => x !== rel).map((x) => src(x).replace(/^LMexpress\//, '')).sort();
            const callers = i.ambiguous ? 'not traced (defined in ' + i.definedIn.length + ' files)' : i.callers.length ? i.callers.length + ': ' + short(i.callers, 10) : 'none outside its definers';
            L.push('  - `' + n + '`: defined ' + (here ? 'here' : 'NOT here') + (other.length && !i.ambiguous ? ' (also ' + other.join(', ') + ')' : '') + '; callers ' + callers);
        }
    };
    for (const r of rows) {
        L.push('');
        L.push('## ' + r.domain);
        L.push('');
        for (const c of r.claims) claimLines(c);
        for (const p of r.prose) L.push('- prose, not checked: ' + p.replace(/\s+/g, ' '));
        if (r.state.length) {
            L.push('- state named by the invariants:');
            for (const f of r.state) {
                const u = stateUse(f);
                L.push('  - `' + f + '`: written in ' + (u.writers.length ? (u.writers.length > 8 ? u.writers.length + ' files: ' : '') + short(u.writers, 8) : 'no scanned file') + '; read in ' + u.readers + ' other file' + (u.readers === 1 ? '' : 's'));
            }
        }
        const t = testsFor(r.claims.flatMap(expand), r.claims.map((c) => c.resolved || c.file));
        L.push('- tests: ' + (t.length ? t.join(', ') : 'none name it'));
    }
    /* the Resource lifecycle table (LC-10): owners as above, and the proving tests the row names */
    L.push('');
    L.push('## Resource lifecycle');
    L.push('');
    L.push('The repeatable resources of the Resource lifecycle table of [ARCHITECTURE.md](../ARCHITECTURE.md#resource-lifecycle):');
    L.push('the owner files and symbols as above, and the proving tests the row names (checked to exist; `none` is a');
    L.push('known gap).');
    L.push('');
    L.push('| Resource | Owner files | Symbols | Callers (files) | Proving tests |');
    L.push('| --- | --- | ---: | ---: | --- |');
    for (const r of resources) {
        const syms = r.claims.flatMap(expand);
        const callers = new Set(syms.flatMap((n) => { const i = symbolInfo(n); return i.ambiguous ? [] : i.callers; }));
        const files = [...new Set(r.claims.map((c) => c.resolved ? src(c.resolved) : c.file))];
        L.push('| ' + r.resource + ' | ' + files.map((f) => '`' + f.replace(/^LMexpress\/engine\//, '') + '`').join(', ') + ' | ' + syms.length + ' | ' + callers.size + ' | ' +
            (r.tests.length ? r.tests.join(', ') : 'none yet') + ' |');
    }
    for (const r of resources) {
        L.push('');
        L.push('### ' + r.resource);
        L.push('');
        for (const c of r.claims) claimLines(c);
        for (const p of r.prose) L.push('- prose, not checked: ' + p.replace(/\s+/g, ' '));
        L.push('- proving tests: ' + (r.tests.length ? r.tests.map((t) => '`' + t + '` (' + (testFile(t) || 'missing') + ')').join(', ') : 'none yet'));
    }
    L.push('');
    return L.join('\n');
}

/* ---- report regions: sizes and the load-time graph ---- */
function engineNow(): Map<string, number> {
    const out = new Map<string, number>();
    const walk = (d: string): void => {
        for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
            const p = d + '/' + e.name;
            if (e.isDirectory()) walk(p);
            else if (/\.ts$/.test(e.name) && !/\.d\.ts$/.test(e.name)) out.set(p, lineCount(rd(p)));
            else if (/\.js$/.test(e.name) && !exists(p.replace(/\.js$/, '.ts'))) out.set(p, lineCount(rd(p)));
        }
    };
    walk('LMexpress/engine');
    return out;
}
function engineBaseline(): Map<string, number> {
    const out = new Map<string, number>();
    for (const l of git(['grep', '-c', '', BASELINE, '--', 'LMexpress/engine']).split('\n')) {
        const m = /^[^:]+:(LMexpress\/engine\/[^:]+\.js):(\d+)$/.exec(l.trim());
        if (m) out.set(m[1], +m[2]);
    }
    return out;
}
/* the rename records of developers/audit/manifest.json (oldPath -> canonicalPath), so the sizes
   region names a renamed engine file by its current path instead of reporting it gone */
function engineRenames(): Map<string, string> {
    const out = new Map<string, string>();
    if (!exists('developers/audit/manifest.json')) return out;
    const m: { records?: Array<{ oldPath?: unknown; canonicalPath?: unknown }> } = JSON.parse(rd('developers/audit/manifest.json'));
    for (const r of m.records || []) {
        if (typeof r.oldPath !== 'string' || typeof r.canonicalPath !== 'string' || r.oldPath === r.canonicalPath) continue;
        if (!/^LMexpress\/engine\/.+\.js$/.test(r.oldPath) || !/^LMexpress\/engine\/.+\.js$/.test(r.canonicalPath)) continue;
        out.set(r.oldPath, r.canonicalPath);
    }
    return out;
}
function sizes(): string {
    const now = engineNow(), base = engineBaseline(), renames = engineRenames();
    /* follow a chain of renames to the path the file has today */
    const current = (f: string): string => {
        let p = f;
        for (let i = 0; i < 16 && !now.has(p) && !now.has(p.replace(/\.js$/, '.ts')); i++) { const n = renames.get(p); if (!n) break; p = n; }
        return p;
    };
    const previous = new Map<string, string>();
    for (const f of base.keys()) { const c = current(f); if (c !== f) previous.set(c, f); }
    const stat = (m: Map<string, number>): number[] => { const v = [...m.values()]; return [v.length, v.reduce((a, x) => a + x, 0), v.filter((x) => x > 2000).length, v.filter((x) => x > 1000).length, Math.max(...v)]; };
    const a = stat(base), b = stat(now);
    /* the tree itself, not a commit: the region is the same bytes whatever HEAD is */
    const head = 'now';
    const L: string[] = [];
    L.push('Same scope as #80 section 1: every script under `LMexpress/engine/`, counted once (its `.ts` source,');
    L.push('or the `.js` file where there is no source: `senpa_module.js` (vendor) and `skinregistry.js` (generated)),');
    L.push('physical lines with comments and blank lines. Baseline `' + BASELINE + '` (`git grep -c` of its `.js` files), now the sources it was generated from.');
    L.push('');
    L.push('| | Files | Lines | Above 2,000 | Above 1,000 | Largest |');
    L.push('| --- | ---: | ---: | ---: | ---: | ---: |');
    L.push('| ' + BASELINE + ' | ' + a.map(fmt).join(' | ') + ' |');
    L.push('| ' + head + ' | ' + b.map(fmt).join(' | ') + ' |');
    L.push('');
    L.push('The 24 baseline files above 2,000 lines and the same path today (`.js` then, `.ts` now; a renamed file');
    L.push('under its current path, from the rename records of `developers/audit/manifest.json`):');
    L.push('');
    L.push('| File (under `LMexpress/engine/`) | ' + BASELINE + ' | ' + head + ' |');
    L.push('| --- | ---: | ---: |');
    const bySize = (x: [string, number], y: [string, number]): number => y[1] - x[1] || (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0);
    for (const [f, n] of [...base].filter((x) => x[1] > 2000).sort(bySize)) {
        const p = current(f);
        const cur = now.get(p.replace(/\.js$/, '.ts')) ?? now.get(p);
        L.push('| `' + p.replace('LMexpress/engine/', '') + '`' + (p === f ? '' : ' (renamed)') + ' | ' + fmt(n) + ' | ' + (cur === undefined ? 'gone' : fmt(cur)) + ' |');
    }
    L.push('');
    L.push('Files above 2,000 lines today:');
    L.push('');
    L.push('| File (under `LMexpress/engine/`) | ' + head + ' | ' + BASELINE + ' |');
    L.push('| --- | ---: | ---: |');
    for (const [f, n] of [...now].filter((x) => x[1] > 2000).sort(bySize)) {
        const js = f.replace(/\.ts$/, '.js');
        const was = previous.get(js);
        const old = base.get(was ?? js);
        L.push('| `' + f.replace('LMexpress/engine/', '') + '`' + (was ? ' (renamed)' : '') + ' | ' + fmt(n) + ' | ' + (old === undefined ? 'new file' : fmt(old)) + ' |');
    }
    return L.join('\n');
}
function graph(): string {
    let out = '';
    try { out = cp.execFileSync(process.execPath, [path.join(ROOT, 'developers/tests/loadorder.js'), '--report'], { encoding: 'utf8', maxBuffer: 1 << 26 }); }
    catch (e) { out = String((e as { stdout?: string }).stdout || ''); }
    const domain = (f: string): string => f.replace(/^LMexpress\//, '').replace(/\/[^/]+$/, '') || f;
    const edges = new Map<string, Map<string, number>>();
    let fileEdges = 0;
    for (const l of out.split('\n')) {
        const m = /^(LMexpress\/\S+\.js) -> (.+)$/.exec(l);
        if (!m) continue;
        const from = domain(m[1]);
        for (const to of m[2].split(', ')) {
            fileEdges++;
            const d = domain(to.trim());
            if (d === from) continue;
            let t = edges.get(from);
            if (!t) { t = new Map(); edges.set(from, t); }
            t.set(d, (t.get(d) || 0) + 1);
        }
    }
    const cyc = (/^load-time dependency cycles: (.*)$/m.exec(out) || [])[1] || 'not read';
    const model = (/^load model: (.*)$/m.exec(out) || [])[1] || '';
    const L: string[] = [];
    L.push('From `node developers/tests/loadorder.js --report` (' + model.replace(/ \(\d+ ms\)$/, '') + '): ' + fileEdges + ' load-time edges');
    L.push('(from a file that needs a global while it loads to every file that assigns that global). Collapsed by folder, edges inside one folder left out:');
    L.push('');
    L.push('| From (under `LMexpress/`) | Needs globals defined in (file edges) |');
    L.push('| --- | --- |');
    for (const [from, t] of [...edges].sort((x, y) => (x[0] < y[0] ? -1 : 1))) L.push('| `' + from + '` | ' + [...t].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).map((x) => '`' + x[0] + '` ' + x[1]).join(', ') + ' |');
    L.push('');
    const groups = cyc === 'none' ? [] : cyc.split('; ');
    L.push('Load-time cycles: ' + (groups.length ? groups.length + ' (' + groups.map((g) => g.split(' <-> ').length + ' files: ' + g.split(' <-> ').map((f) => '`' + f.replace('LMexpress/engine/', '') + '`').join(', ')).join('; ') + ')' : 'none') + '.');
    return L.join('\n');
}
function refresh(doc: string, id: string, body: string): string {
    const re = new RegExp('(<!-- architecture-inventory:' + id + ' -->)[\\s\\S]*?(<!-- /architecture-inventory:' + id + ' -->)');
    if (!re.test(doc)) throw new Error(REPORT + ' has no region ' + id);
    return doc.replace(re, (_m, a: string, b: string) => a + '\n' + body + '\n' + b);
}
function writeKeepingEol(rel: string, text: string): void {
    const file = path.join(ROOT, rel);
    const crlf = fs.existsSync(file) && /\r\n/.test(fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, crlf ? text.replace(/\n/g, '\r\n') : text);
}
/* the generated docs as --write gives them, LF line ends: the inventory, and the report with its regions refreshed */
function render(): Map<string, string> {
    const out = new Map<string, string>([[INVENTORY, inventory()]]);
    if (exists(REPORT)) out.set(REPORT, refresh(refresh(rd(REPORT), 'sizes', sizes()), 'graph', graph()));
    return out;
}
const firstDiff = (a: string, b: string): number => { const x = a.split('\n'), y = b.split('\n'); let i = 0; while (i < x.length && i < y.length && x[i] === y[i]) i++; return i + 1; };
if (RENDER_TO !== null) {
    fs.mkdirSync(RENDER_TO, { recursive: true });
    for (const [rel, text] of render()) fs.writeFileSync(path.join(RENDER_TO, path.basename(rel)), text);
    process.exit(0);
}
if (CHECK) {
    const stale: string[] = [];
    const docs = render();
    for (const [rel, text] of docs) {
        const now = exists(rel) ? rd(rel) : null;
        if (now !== text) stale.push(rel + (now === null ? ' is missing' : ': line ' + firstDiff(now, text) + ' differs from what the code gives'));
    }
    if (stale.length) console.log('FAIL architecture docs stale (' + stale.join('; ') + '); regenerate: node developers/tools/architecture-inventory.js --write');
    else console.log('ok   architecture docs current: ' + [...docs.keys()].map((f) => f === REPORT ? f + ' (generated regions)' : f).join(', '));
    process.exit(stale.length ? 1 : 0);
}
if (WRITE) {
    for (const [rel, text] of render()) {
        writeKeepingEol(rel, text);
        console.log((rel === REPORT ? 'refreshed ' + rel + ' (sizes, graph)' : 'written ' + rel));
    }
}
/* the size ratchet runs with the owner check (--update lowers its baseline) */
const sizeStatus = sizeRun({}, UPDATE);
if (problems.length || sizeStatus) process.exit(1);
console.log('architecture inventory ok');
