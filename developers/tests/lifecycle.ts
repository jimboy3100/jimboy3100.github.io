/* Resource lifecycle ratchet (LC-1) and timer ledger (PERF-08). Static, no browser: every first-party
 * runtime source of LMexpress/, LMmobile/ and lib/ (the .ts where one exists, else the .js), plus the
 * loader and i18n runtime sources in developers/ whose outputs are generated, is parsed
 * with the pinned TypeScript (developers/tests/lib/source-ast.js scanAst) and its unpaired
 * acquisitions are counted per file and rule:
 *   interval  a setInterval whose id is discarded (the call is a statement of its own), or any
 *             setInterval in a file that never names clearInterval;
 *   observer  X.observe(document | document.documentElement | document.body, { subtree: true }) with
 *             no X.disconnect() in the file (same last name) and no disconnect in the observer's callback;
 *   socket    new WebSocket in a file with no .close() call;
 *   objecturl createObjectURL in a file that never names revokeObjectURL;
 *   worker    new Worker in a file with no .terminate() call;
 *   listener  window / document addEventListener run inside a function (not a file-scope IIFE nor a
 *             DOMContentLoaded / load / $(fn) / .ready(fn) / .forEach(fn) callback) with no removeEventListener of
 *             the same type in the file, not DOMContentLoaded, no { once: true } and no guard flag
 *             (if (!E) { E = true; ... } or if (E) return; ... E = true in the same function).
 * The counts are compared with developers/tests/fixtures/lifecycle-baseline.json: a file above its
 * count fails; below it asks for --update (which only lowers counts, never raises one).
 * Timer ledger (developers/tests/timers.json): every setInterval and every recurring setTimeout (a
 * setTimeout that re-arms a function it is in: setTimeout(tick, ms) in tick, or a callback that calls
 * it) has a reviewed entry { file, owner, kind, period, ms, count, reason }. owner is the nearest named
 * enclosing function ("(file)" at file scope); period is the delay as written; ms its value when the
 * file states it (a number, a constant of the file, simple arithmetic), else null. A site whose
 * file / owner / kind / period has no entry (or more sites than its count) fails when its period is under
 * 1 s or unknown; a slower one is printed for review. --draft prints the missing entries as JSON.
 * Not scanned: vendor/, *.min.js, the vendor files of developers/audit/engineering-reviews.json,
 * generated outputs (developers/tests/fixtures/generated.json), monitor/ and lib/lm-monitor-*, and
 * LMexpress/engine/core/render/ (being rewritten for PixiJS; a later wave adds it).
 * Self-test (every run): samples added to a copy of a scanned file must fail the gate (a discarded
 * setInterval(f, 1000), an unledgered setInterval(f, 40), a body subtree observer, a socket, an object
 * URL, a worker and an in-function listener), and their paired forms must not.
 * node developers/tests/lifecycle.js [--list] [--update] [--draft] [--inject interval|fast|observer]
 *   --list    print every unpaired site and every ledger timer site
 *   --update  lower lifecycle-baseline.json to today's counts and drop ledger counts no site uses
 *   --draft   print ledger entries for the timer sites the ledger lacks (fill in "reason" by review)
 *   --inject  run the real gate with one self-test sample added to the first scanned file (exits 1) */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import type tsApi = require('typescript');
import jsscan = require('./lib/jsscan');
import sourceAst = require('./lib/source-ast');

type TsCompiler = typeof tsApi;
type Rule = 'interval' | 'observer' | 'socket' | 'objecturl' | 'worker' | 'listener';
interface Site { file: string; line: number; rule: Rule; text: string; owner: string }
interface Timer { file: string; line: number; owner: string; kind: 'setInterval' | 'setTimeout'; period: string; ms: number | null }
interface FileResult { sites: Site[]; timers: Timer[] }
interface LedgerEntry { file: string; owner: string; kind: string; period: string; ms: number | null; count: number; reason: string }
interface Ledger { about?: string; timers: LedgerEntry[] }
interface Baseline { about?: string; files: Record<string, Partial<Record<Rule, number>>> }

const RULES: readonly Rule[] = ['interval', 'observer', 'socket', 'objecturl', 'worker', 'listener'];
const ROOT = path.join(__dirname, '..', '..');
const BASE = path.join(__dirname, 'fixtures', 'lifecycle-baseline.json');
const LEDGER = path.join(__dirname, 'timers.json');
const DIRS = ['LMexpress', 'LMmobile', 'lib'];
/* runtime sources outside DIRS whose outputs are generated (so skipped above): the userscript loader
 * (LMexpress.user.js), the extension content script and its texts, and the i18n runtime (lib/lm-i18n.js) */
const GENERATOR_SOURCES = ['developers/loader/userscript.ts', 'developers/loader/extension-content.ts', 'developers/loader/shared.ts',
    'developers/i18n/runtime.ts', 'developers/i18n/extension-runtime.ts'];
const SKIP = /(?:^|\/)(?:vendor|node_modules)\/|\.min\.js$|\.d\.[cm]?ts$|^LMexpress\/engine\/core\/render\/|^lib\/lm-monitor-|^monitor\//;
const SOURCE = /\.(?:[cm]?ts|[cm]?js)$/;
const RELEVANT = /setInterval|setTimeout|\.observe\b|WebSocket|createObjectURL|Worker\b|addEventListener/;
const FAST_MS = 1000;

/* glob of generated.json to a RegExp of the relative path */
function globRe(glob: string): RegExp {
    let re = '';
    for (let i = 0; i < glob.length; i++) {
        const c = glob[i];
        if (c === '*' && glob[i + 1] === '*') { re += glob[i + 2] === '/' ? '(?:.*/)?' : '.*'; i += glob[i + 2] === '/' ? 2 : 1; }
        else if (c === '*') re += '[^/]*';
        else if (c === '?') re += '[^/]';
        else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
    return new RegExp('^' + re + '$');
}
function excludedByOwners(root: string): (rel: string) => boolean {
    const gen = JSON.parse(fs.readFileSync(path.join(root, 'developers', 'tests', 'fixtures', 'generated.json'), 'utf8')) as { generators: { outputs?: string[] }[] };
    const res = gen.generators.flatMap((g) => (g.outputs || []).map(globRe));
    const rev = JSON.parse(fs.readFileSync(path.join(root, 'developers', 'audit', 'engineering-reviews.json'), 'utf8')) as { reviews: { path: string; kind: string }[] };
    const vendor = new Set(rev.reviews.filter((r) => r.kind === 'vendor').map((r) => r.path));
    return (rel) => vendor.has(rel) || res.some((r) => r.test(rel));
}
/* the runtime sources: the .ts (.cts, .mts) of a pair, a .js only where it has no TypeScript source;
 * scope: other top folders or another skip pattern (htmlsinks.js: render included, more folders) */
function listSources(root: string = ROOT, scope: { dirs?: readonly string[]; skip?: RegExp } = {}): string[] {
    const skip = excludedByOwners(root), out: string[] = [], skipRe = scope.skip || SKIP;
    const walk = (dir: string): void => {
        for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
            const rel = dir + '/' + e.name;
            if (skipRe.test(rel + (e.isDirectory() ? '/' : ''))) continue;
            if (e.isDirectory()) { walk(rel); continue; }
            if (!SOURCE.test(e.name) || skip(rel)) continue;
            if (/js$/.test(e.name) && ['ts', 'cts', 'mts'].some((x) => fs.existsSync(path.join(root, rel.replace(/[cm]?js$/, x))))) continue;
            out.push(rel);
        }
    };
    for (const d of scope.dirs || DIRS) if (fs.existsSync(path.join(root, d))) walk(d);
    for (const rel of GENERATOR_SOURCES) if (fs.existsSync(path.join(root, rel))) out.push(rel);
    return out.sort();
}

let tsc: TsCompiler | null = null;
function compiler(): TsCompiler { return tsc || (tsc = sourceAst.loadCompiler()); }

/* the unpaired sites and the timers of one source text */
function analyse(rel: string, text: string): FileResult {
    const res: FileResult = { sites: [], timers: [] };
    if (!RELEVANT.test(text)) return res;
    const ts = compiler();
    const sf = sourceAst.scanAst(ts, text, rel);
    const K = ts.SyntaxKind;
    const src = sf.text;
    const textOf = (n: tsApi.Node): string => src.slice(n.getStart(sf), n.end);
    const short = (n: tsApi.Node): string => textOf(n).replace(/\s+/g, ' ').slice(0, 100);
    const lineOf = (n: tsApi.Node): number => jsscan.lineAt(src, n.getStart(sf));
    const unwrap = (n: tsApi.Node): tsApi.Node => { while (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n) || ts.isTypeAssertionExpression(n)) n = n.expression; return n; };
    const lastName = (n: tsApi.Node | undefined): string => {
        if (!n) return '';
        n = unwrap(n);
        if (ts.isIdentifier(n) || ts.isStringLiteralLike(n)) return n.text;
        if (ts.isPropertyAccessExpression(n)) return n.name.text;
        if (ts.isElementAccessExpression(n) && ts.isStringLiteralLike(n.argumentExpression)) return n.argumentExpression.text;
        if (n.kind === K.ThisKeyword) return 'this';
        return '';
    };
    const GLOBAL = /^(?:window|self|globalThis)$/;
    /* setInterval / window.setInterval ... */
    const globalCall = (call: tsApi.CallExpression, name: string): boolean => {
        const e = unwrap(call.expression);
        return ts.isIdentifier(e) ? e.text === name : ts.isPropertyAccessExpression(e) && e.name.text === name && ts.isIdentifier(e.expression) && GLOBAL.test(e.expression.text);
    };
    const FN_KINDS = new Set<tsApi.SyntaxKind>([K.FunctionDeclaration, K.FunctionExpression, K.ArrowFunction, K.MethodDeclaration, K.Constructor, K.GetAccessor, K.SetAccessor]);
    const isFn = (n: tsApi.Node): boolean => FN_KINDS.has(n.kind);

    /* facts of the whole file, read after the walk */
    const names = new Set<string>(), calledProps = new Set<string>(), disconnects = new Set<string>(), removedTypes = new Set<string>();
    const objects = new Map<string, tsApi.Node>(), numbers = new Map<string, tsApi.Expression>(), observerCallbacks = new Map<string, tsApi.Node>();
    const pendingIntervals: { call: tsApi.CallExpression; discarded: boolean; owner: string }[] = [];
    const pendingObservers: { call: tsApi.CallExpression; owner: string }[] = [];
    const pendingFiles: { rule: Rule; node: tsApi.Node; owner: string; needs: () => boolean }[] = [];
    const pendingListeners: { call: tsApi.CallExpression; owner: string; fn: tsApi.Node }[] = [];
    const pendingTimeouts: { call: tsApi.CallExpression; owner: string; enclosing: Set<string> }[] = [];

    /* the name a function is known by: its own, its variable, key or assigned member */
    const fnName = (fn: tsApi.Node, parent: tsApi.Node | undefined, classes: string[]): string => {
        const own = (fn as { name?: tsApi.Node }).name;
        if (ts.isConstructorDeclaration(fn)) return (classes[classes.length - 1] || 'class') + '.constructor';
        if (own && (ts.isIdentifier(own) || ts.isStringLiteral(own) || ts.isPrivateIdentifier(own))) {
            const n = own.text;
            return ts.isMethodDeclaration(fn) || ts.isGetAccessorDeclaration(fn) || ts.isSetAccessorDeclaration(fn) ? (classes.length && ts.isClassLike(parent || fn) ? classes[classes.length - 1] + '.' + n : n) : n;
        }
        if (!parent) return '';
        if (ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name)) return parent.name.text;
        if (ts.isPropertyAssignment(parent) || ts.isPropertyDeclaration(parent)) return ts.isIdentifier(parent.name) || ts.isStringLiteral(parent.name) ? parent.name.text : '';
        if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === K.EqualsToken) {
            const t = textOf(parent.left).replace(/\s+/g, '');
            return t.length <= 60 ? t : lastName(parent.left);
        }
        return '';
    };
    /* a function run where it is written, or once at load: (function () {})(), fn.call(...), $(fn),
     * jQuery(fn), x.ready(fn), list.forEach(fn), addEventListener('DOMContentLoaded' | 'load', fn) */
    const runsOnce = (fn: tsApi.Node, anc: tsApi.Node[]): boolean => {
        let i = anc.length - 1, child: tsApi.Node = fn;
        while (i >= 0 && ts.isParenthesizedExpression(anc[i])) child = anc[i--];
        const p = anc[i];
        if (!p) return false;
        if (ts.isCallExpression(p) && p.expression === child) return true;
        if (ts.isPropertyAccessExpression(p) && (p.name.text === 'call' || p.name.text === 'apply') && ts.isCallExpression(anc[i - 1]) && (anc[i - 1] as tsApi.CallExpression).expression === p) return true;
        if (ts.isCallExpression(p) && p.arguments.indexOf(child as tsApi.Expression) >= 0) {
            const callee = unwrap(p.expression);
            if (ts.isIdentifier(callee) && (callee.text === '$' || callee.text === 'jQuery') && p.arguments.length === 1) return true;
            if (ts.isPropertyAccessExpression(callee) && (callee.name.text === 'ready' || callee.name.text === 'forEach')) return true;
            if (lastName(callee) === 'addEventListener' && p.arguments[0] && ts.isStringLiteralLike(p.arguments[0]) && /^(?:DOMContentLoaded|load)$/.test(p.arguments[0].text)) return true;
        }
        return false;
    };

    interface Frame { node: tsApi.Node; name: string; once: boolean }
    const anc: tsApi.Node[] = [], fns: Frame[] = [], classes: string[] = [];
    const ownerOf = (): string => { for (let i = fns.length - 1; i >= 0; i--) if (fns[i].name) return fns[i].name; return '(file)'; };
    const newObserverCallback = (e: tsApi.Expression | undefined): tsApi.Node | undefined => {
        const x = e && unwrap(e);
        return x && ts.isNewExpression(x) && lastName(x.expression) === 'MutationObserver' ? x.arguments?.[0] : undefined;
    };
    /* type-only syntax holds no runtime acquisition */
    const SKIP_KINDS = new Set<tsApi.SyntaxKind>([K.InterfaceDeclaration, K.TypeAliasDeclaration, K.TypeReference, K.TypeLiteral, K.UnionType, K.FunctionType, K.ImportDeclaration, K.ImportEqualsDeclaration]);
    const onCall = (n: tsApi.CallExpression, parent: tsApi.Node | undefined): void => {
        const callee = unwrap(n.expression);
        const pa = ts.isPropertyAccessExpression(callee) ? callee : null;
        const prop = pa ? pa.name.text : '';
        if (pa) {
            calledProps.add(prop);
            switch (prop) {
            case 'disconnect': disconnects.add(lastName(pa.expression)); break;
            case 'removeEventListener': if (n.arguments[0]) removedTypes.add(ts.isStringLiteralLike(n.arguments[0]) ? n.arguments[0].text : short(n.arguments[0])); break;
            case 'createObjectURL': pendingFiles.push({ rule: 'objecturl', node: n, owner: ownerOf(), needs: () => !names.has('revokeObjectURL') }); break;
            case 'observe':
                if (n.arguments.length >= 2 && /^(?:(?:window|self|globalThis)\.)?document(?:\.(?:documentElement|body))?$/.test(short(n.arguments[0]).replace(/\s+/g, ''))) pendingObservers.push({ call: n, owner: ownerOf() });
                break;
            case 'addEventListener': {
                let fn: tsApi.Node | null = null;
                for (let i = fns.length - 1; i >= 0; i--) if (!fns[i].once) { fn = fns[i].node; break; }
                if (fn && /^(?:(?:window|self|globalThis)(?:\.document)?|document)$/.test(short(pa.expression).replace(/\s+/g, ''))) pendingListeners.push({ call: n, owner: ownerOf(), fn });
                break;
            }
            }
        }
        if (globalCall(n, 'setInterval')) {
            let up = 1, p = parent;
            while (p && ts.isParenthesizedExpression(p)) p = anc[anc.length - ++up];
            const discarded = !!p && (ts.isExpressionStatement(p) || ts.isVoidExpression(p));
            pendingIntervals.push({ call: n, discarded, owner: ownerOf() });
        } else if (globalCall(n, 'setTimeout')) pendingTimeouts.push({ call: n, owner: ownerOf(), enclosing: new Set(fns.map((f) => f.name.split('.').pop() || '').filter(Boolean)) });
    };
    const visit = (n: tsApi.Node): void => {
        const kind = n.kind;
        if (kind === K.Identifier) { names.add((n as tsApi.Identifier).text); return; }
        if (SKIP_KINDS.has(kind)) return;
        const parent = anc[anc.length - 1];
        switch (kind) {
        case K.VariableDeclaration: {
            const d = n as tsApi.VariableDeclaration;
            if (ts.isIdentifier(d.name) && d.initializer) {
                const init = unwrap(d.initializer), name = d.name.text;
                if (ts.isObjectLiteralExpression(init)) objects.set(name, init);
                if (!numbers.has(name)) numbers.set(name, d.initializer);
                const cb = newObserverCallback(d.initializer);
                if (cb) observerCallbacks.set(name, cb);
            }
            break;
        }
        case K.PropertyAssignment: case K.PropertyDeclaration: {
            const d = n as tsApi.PropertyAssignment | tsApi.PropertyDeclaration;
            if ((ts.isIdentifier(d.name) || ts.isStringLiteral(d.name)) && d.initializer && !numbers.has(d.name.text)) numbers.set(d.name.text, d.initializer);
            break;
        }
        case K.BinaryExpression: {
            const b = n as tsApi.BinaryExpression;
            if (b.operatorToken.kind === K.EqualsToken) { const cb = newObserverCallback(b.right); if (cb) observerCallbacks.set(lastName(b.left), cb); }
            break;
        }
        case K.NewExpression: {
            const c = lastName((n as tsApi.NewExpression).expression);
            if (c === 'WebSocket') pendingFiles.push({ rule: 'socket', node: n, owner: ownerOf(), needs: () => !calledProps.has('close') });
            if (c === 'Worker') pendingFiles.push({ rule: 'worker', node: n, owner: ownerOf(), needs: () => !calledProps.has('terminate') });
            break;
        }
        case K.CallExpression: onCall(n as tsApi.CallExpression, parent); break;
        }
        const fn = FN_KINDS.has(kind);
        const cls = kind === K.ClassDeclaration || kind === K.ClassExpression;
        if (fn) fns.push({ node: n, name: fnName(n, parent, classes), once: runsOnce(n, anc) });
        if (cls) { const c = n as tsApi.ClassLikeDeclaration; classes.push(c.name ? c.name.text : parent && ts.isVariableDeclaration(parent) && ts.isIdentifier(parent.name) ? parent.name.text : 'class'); }
        anc.push(n);
        ts.forEachChild(n, visit);
        anc.pop();
        if (cls) classes.pop();
        if (fn) fns.pop();
    };
    ts.forEachChild(sf, visit);

    const site = (rule: Rule, node: tsApi.Node, owner: string): void => { res.sites.push({ file: rel, line: lineOf(node), rule, text: short(node), owner }); };
    /* the value in ms of a delay, when the file states it */
    const ms = (e: tsApi.Node | undefined, depth: number = 0): number | null => {
        if (!e) return 0;
        if (depth > 6) return null;
        e = unwrap(e);
        if (ts.isNumericLiteral(e)) return Number(e.text);
        if (ts.isPrefixUnaryExpression(e) && e.operator === K.MinusToken) { const v = ms(e.operand, depth + 1); return v === null ? null : -v; }
        if (ts.isBinaryExpression(e)) {
            const a = ms(e.left, depth + 1), b = ms(e.right, depth + 1);
            if (a === null || b === null) return null;
            switch (e.operatorToken.kind) {
            case K.PlusToken: return a + b;
            case K.MinusToken: return a - b;
            case K.AsteriskToken: return a * b;
            case K.SlashToken: return b ? a / b : null;
            case K.BarBarToken: case K.QuestionQuestionToken: return a || b;
            default: return null;
            }
        }
        if (ts.isConditionalExpression(e)) {
            const a = ms(e.whenTrue, depth + 1), b = ms(e.whenFalse, depth + 1);
            return a === null || b === null ? null : Math.min(a, b);
        }
        if (ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression) && lastName(e.expression.expression) === 'Math' && /^(?:max|min|round|floor|ceil)$/.test(e.expression.name.text)) {
            const vs = e.arguments.map((a) => ms(a, depth + 1));
            if (vs.some((v) => v === null)) return null;
            const nums = vs as number[], f = e.expression.name.text;
            return f === 'max' ? Math.max(...nums) : f === 'min' ? Math.min(...nums) : f === 'round' ? Math.round(nums[0]) : f === 'floor' ? Math.floor(nums[0]) : Math.ceil(nums[0]);
        }
        if (ts.isIdentifier(e) || ts.isPropertyAccessExpression(e)) {
            const v = numbers.get(lastName(e));
            return v ? ms(v, depth + 1) : null;
        }
        return null;
    };
    const timer = (call: tsApi.CallExpression, kind: 'setInterval' | 'setTimeout', owner: string): void => {
        const d = call.arguments[1];
        res.timers.push({ file: rel, line: lineOf(call), owner, kind, period: d ? short(d) : '', ms: ms(d) });
    };

    const hasClear = names.has('clearInterval');
    for (const p of pendingIntervals) {
        if (p.discarded || !hasClear) site('interval', p.call, p.owner);
        timer(p.call, 'setInterval', p.owner);
    }
    for (const p of pendingFiles) if (p.needs()) site(p.rule, p.node, p.owner);
    for (const p of pendingObservers) {
        let opts: tsApi.Node | undefined = unwrap(p.call.arguments[1]);
        if (ts.isIdentifier(opts)) opts = objects.get(opts.text);
        if (!opts || !ts.isObjectLiteralExpression(opts)) continue;
        const sub = opts.properties.find((q) => q.name && lastName(q.name as tsApi.Node) === 'subtree');
        if (!sub) continue;
        if (ts.isPropertyAssignment(sub) && (sub.initializer.kind === K.FalseKeyword || (ts.isNumericLiteral(sub.initializer) && sub.initializer.text === '0'))) continue;
        const recv = unwrap((p.call.expression as tsApi.PropertyAccessExpression).expression);
        let cb: tsApi.Node | undefined;
        if (ts.isNewExpression(recv)) cb = recv.arguments?.[0];
        else cb = observerCallbacks.get(lastName(recv));
        const name = ts.isNewExpression(recv) ? '' : lastName(recv);
        if (name && disconnects.has(name)) continue;
        if (cb && /\.disconnect\s*\(/.test(textOf(cb))) continue;
        site('observer', p.call, p.owner);
    }
    /* a guard flag around the listener in fn: if (!E) { E = truthy; ... } or if (E) return; ... E = truthy */
    const guarded = (call: tsApi.Node, fn: tsApi.Node): boolean => {
        const assigned = new Set<string>(), conds: { text: string; neg: boolean; node: tsApi.IfStatement }[] = [];
        const walk = (n: tsApi.Node): void => {
            if (n !== fn && isFn(n) && !(n.pos <= call.pos && call.end <= n.end)) return;
            if (ts.isBinaryExpression(n) && n.operatorToken.kind === K.EqualsToken && ![K.FalseKeyword, K.NullKeyword].includes(unwrap(n.right).kind) && !(ts.isNumericLiteral(unwrap(n.right)) && (unwrap(n.right) as tsApi.NumericLiteral).text === '0')) assigned.add(textOf(n.left).replace(/\s+/g, ''));
            if (ts.isIfStatement(n)) {
                const c = unwrap(n.expression);
                const neg = ts.isPrefixUnaryExpression(c) && c.operator === K.ExclamationToken;
                conds.push({ text: textOf(neg ? (c as tsApi.PrefixUnaryExpression).operand : c).replace(/\s+/g, ''), neg, node: n });
            }
            ts.forEachChild(n, walk);
        };
        walk(fn);
        const at = call.getStart(sf);
        return conds.some((c) => assigned.has(c.text) && (c.neg ? c.node.thenStatement.getStart(sf) <= at && at < c.node.thenStatement.end
            : c.node.end <= at && /^\{?\s*return\b/.test(textOf(c.node.thenStatement))));
    };
    for (const p of pendingListeners) {
        const t = p.call.arguments[0];
        if (!t) continue;
        const type = ts.isStringLiteralLike(t) ? t.text : short(t);
        /* DOMContentLoaded fires once per document: the listener is spent after it */
        if (removedTypes.has(type) || type === 'DOMContentLoaded') continue;
        const opts = p.call.arguments[2] && unwrap(p.call.arguments[2]);
        if (opts && ts.isObjectLiteralExpression(opts) && opts.properties.some((q) => q.name && lastName(q.name as tsApi.Node) === 'once' && !(ts.isPropertyAssignment(q) && q.initializer.kind === K.FalseKeyword))) continue;
        if (guarded(p.call, p.fn)) continue;
        site('listener', p.call, p.owner);
    }
    /* recurring setTimeout: re-arms a function it is in */
    const callsAny = (n: tsApi.Node, set: Set<string>): boolean => {
        let hit = false;
        const walk = (m: tsApi.Node): void => { if (hit) return; if (ts.isCallExpression(m) && set.has(lastName(m.expression))) { hit = true; return; } ts.forEachChild(m, walk); };
        walk(n);
        return hit;
    };
    for (const p of pendingTimeouts) {
        const cb = p.call.arguments[0] && unwrap(p.call.arguments[0]);
        if (!cb || !p.enclosing.size) continue;
        const again = ts.isIdentifier(cb) || ts.isPropertyAccessExpression(cb) ? p.enclosing.has(lastName(cb)) : (ts.isFunctionExpression(cb) || ts.isArrowFunction(cb)) && callsAny(cb.body, p.enclosing);
        if (again) timer(p.call, 'setTimeout', p.owner);
    }
    res.sites.sort((a, b) => a.line - b.line);
    res.timers.sort((a, b) => a.line - b.line);
    return res;
}

function analyseAll(files: string[], override?: { file: string; text: string }): { sites: Site[]; timers: Timer[]; errors: string[] } {
    const sites: Site[] = [], timers: Timer[] = [], errors: string[] = [];
    for (const rel of files) {
        const text = override && override.file === rel ? override.text : fs.readFileSync(path.join(ROOT, rel), 'utf8');
        try {
            const r = analyse(rel, text);
            sites.push(...r.sites);
            timers.push(...r.timers);
        } catch (e) { errors.push(rel + ': ' + (e instanceof Error ? e.message : String(e))); }
    }
    return { sites, timers, errors };
}

/* file -> rule -> count */
function countSites(sites: readonly Site[]): Map<string, Map<Rule, number>> {
    const out = new Map<string, Map<Rule, number>>();
    for (const s of sites) {
        let m = out.get(s.file);
        if (!m) { m = new Map(); out.set(s.file, m); }
        m.set(s.rule, (m.get(s.rule) || 0) + 1);
    }
    return out;
}
const timerKey = (t: { file: string; owner: string; kind: string; period: string }): string => t.file + '|' + t.owner + '|' + t.kind + '|' + t.period;
interface Verdict { over: string[]; under: string[]; fast: string[]; slow: string[]; stale: string[]; missing: Timer[] }
function judge(sites: readonly Site[], timers: readonly Timer[], base: Baseline, ledger: Ledger): Verdict {
    const v: Verdict = { over: [], under: [], fast: [], slow: [], stale: [], missing: [] };
    const now = countSites(sites);
    const files = new Set([...now.keys(), ...Object.keys(base.files)]);
    for (const f of [...files].sort()) for (const r of RULES) {
        const n = now.get(f)?.get(r) || 0, b = base.files[f]?.[r] || 0;
        if (n > b) v.over.push(f + ' ' + r + ': ' + n + ' (baseline ' + b + ')');
        else if (n < b) v.under.push(f + ' ' + r + ': ' + n + ' (baseline ' + b + ')');
    }
    const have = new Map<string, number>();
    for (const e of ledger.timers) have.set(timerKey(e), (have.get(timerKey(e)) || 0) + e.count);
    const groups = new Map<string, Timer[]>();
    for (const t of timers) { const k = timerKey(t); const g = groups.get(k); if (g) g.push(t); else groups.set(k, [t]); }
    for (const [k, g] of groups) {
        const extra = g.length - (have.get(k) || 0);
        if (extra <= 0) continue;
        const fast = g.some((t) => t.ms === null || t.ms < FAST_MS);
        const label = g[0].file + ':' + g.map((t) => t.line).join(',') + ' ' + g[0].kind + '(.., ' + g[0].period + ') in ' + g[0].owner + ' (' + g.length + ' site(s), ledger ' + (have.get(k) || 0) + ')';
        (fast ? v.fast : v.slow).push(label);
        v.missing.push(...g.slice(g.length - extra));
    }
    for (const [k, n] of have) { const found = groups.get(k)?.length || 0; if (found < n) v.stale.push(k.replace(/\|/g, ' ') + ': ' + found + ' site(s), ledger ' + n); }
    return v;
}
const failed = (v: Verdict): boolean => v.over.length > 0 || v.fast.length > 0;

/* self-test samples, added to a copy of a scanned file */
const SAMPLES: Record<string, { code: string; expect: Rule | 'ledger' | null }> = {
    interval: { code: '\nfunction lmSelfTestTick() {}\nsetInterval(lmSelfTestTick, 1000);\n', expect: 'interval' },
    fast: { code: '\nfunction lmSelfTestFast() {}\nvar lmSelfTestFastId = setInterval(lmSelfTestFast, 40);\nclearInterval(lmSelfTestFastId);\n', expect: 'ledger' },
    observer: { code: '\nnew MutationObserver(function () {}).observe(document.body, { childList: true, subtree: true });\n', expect: 'observer' },
    socket: { code: '\nvar lmSelfTestWs = new WebSocket("wss://example.invalid/");\n', expect: 'socket' },
    objecturl: { code: '\nvar lmSelfTestUrl = URL.createObjectURL(new Blob([]));\n', expect: 'objecturl' },
    worker: { code: '\nvar lmSelfTestWorker = new Worker("lm-self-test.js");\n', expect: 'worker' },
    listener: { code: '\nfunction lmSelfTestBind() { window.addEventListener("lm-self-test", function () {}); }\n', expect: 'listener' }
};
const CLEAN = [
    '\nvar lmSelfTestObs = new MutationObserver(function () {});\nlmSelfTestObs.observe(document.body, { childList: true, subtree: true });\nlmSelfTestObs.disconnect();\n',
    '\nfunction lmSelfTestOnce() { window.addEventListener("lm-self-test", function () {}, { once: true }); }\n',
    '\nfunction lmSelfTestPair() { document.addEventListener("lm-self-test-pair", lmSelfTestPair); document.removeEventListener("lm-self-test-pair", lmSelfTestPair); }\n',
    '\nvar lmSelfTestBound = false;\nfunction lmSelfTestGuard() { if (lmSelfTestBound) return; lmSelfTestBound = true; window.addEventListener("lm-self-test-guard", lmSelfTestGuard); }\n',
    '\n// setInterval(lmSelfTestTick, 40); new WebSocket("x"); document.body.observe\nvar lmSelfTestText = "setInterval(f, 40); new Worker(1)";\n'
];

const api = { listSources, analyse, analyseAll, judge };
Object.assign(module.exports, api);

if (require.main === module) {
    const argv = process.argv.slice(2), args = new Set(argv);
    const t0 = Date.now();
    const files = listSources();
    const base = JSON.parse(fs.readFileSync(BASE, 'utf8')) as Baseline;
    const ledger = JSON.parse(fs.readFileSync(LEDGER, 'utf8')) as Ledger;
    const inject = args.has('--inject') ? argv[argv.indexOf('--inject') + 1] || '' : '';
    if (inject && !Object.prototype.hasOwnProperty.call(SAMPLES, inject)) { console.error('--inject takes one of: ' + Object.keys(SAMPLES).join(', ')); process.exit(2); }
    const host = files[0];
    const hostText = fs.readFileSync(path.join(ROOT, host), 'utf8');
    const all = analyseAll(files, inject ? { file: host, text: hostText + SAMPLES[inject].code } : undefined);
    const v = judge(all.sites, all.timers, base, ledger);

    if (args.has('--list')) {
        for (const r of RULES) {
            const s = all.sites.filter((x) => x.rule === r);
            console.log('== ' + r + ' (' + s.length + ' unpaired)');
            for (const x of s) console.log('  ' + x.file + ':' + x.line + '  ' + x.owner + '  ' + x.text);
        }
        console.log('== timers (' + all.timers.length + ': setInterval and recurring setTimeout)');
        for (const t of all.timers) console.log('  ' + t.file + ':' + t.line + '  ' + t.kind + ' ' + (t.ms === null ? '?' : t.ms) + ' ms (' + t.period + ')  ' + t.owner);
    }
    if (args.has('--draft')) {
        const draft = new Map<string, LedgerEntry>();
        for (const t of v.missing) {
            const k = timerKey(t), e = draft.get(k);
            if (e) e.count++; else draft.set(k, { file: t.file, owner: t.owner, kind: t.kind, period: t.period, ms: t.ms, count: 1, reason: '' });
        }
        console.log(JSON.stringify([...draft.values()], null, 1));
    }
    if (args.has('--update')) {
        if (all.errors.length || failed(v)) { console.log('FAIL --update writes nothing while the check fails'); process.exit(1); }
        const now = countSites(all.sites), out: Baseline = { about: base.about || '', files: {} };
        for (const f of Object.keys(base.files).sort()) {
            const m: Partial<Record<Rule, number>> = {};
            for (const r of RULES) { const n = Math.min(now.get(f)?.get(r) || 0, base.files[f][r] || 0); if (n) m[r] = n; }
            if (Object.keys(m).length) out.files[f] = m;
        }
        fs.writeFileSync(BASE, JSON.stringify(out, null, 1) + '\n');
        const found = new Map<string, number>();
        for (const t of all.timers) found.set(timerKey(t), (found.get(timerKey(t)) || 0) + 1);
        ledger.timers = ledger.timers.map((e) => Object.assign({}, e, { count: Math.min(e.count, found.get(timerKey(e)) || 0) })).filter((e) => e.count > 0);
        fs.writeFileSync(LEDGER, JSON.stringify(ledger, null, 1) + '\n');
        console.log('lowered: ' + v.under.length + ' baseline count(s), ' + v.stale.length + ' ledger entr(ies)');
        process.exit(0);
    }

    let fail = 0;
    const check = (n: string, c: boolean, more?: string): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !more ? '' : '\n       ' + more)); if (!c) fail++; };

    /* self-test: each sample fails the gate on a copy of the host file, the clean forms do not */
    const hostRes = analyse(host, hostText);
    const others = (r: FileResult): { sites: Site[]; timers: Timer[] } => ({ sites: all.sites.filter((x) => x.file !== host).concat(r.sites), timers: all.timers.filter((x) => x.file !== host).concat(r.timers) });
    const clean = others(hostRes), cv = judge(clean.sites, clean.timers, base, ledger);
    for (const [name, s] of Object.entries(SAMPLES)) {
        const r = analyse(host, hostText + s.code), o = others(r);
        const sv = judge(o.sites, o.timers, base, ledger);
        const hit = s.expect === 'ledger' ? sv.fast.length > cv.fast.length
            : r.sites.filter((x) => x.rule === s.expect).length > hostRes.sites.filter((x) => x.rule === s.expect).length && sv.over.length > cv.over.length;
        check('self-test: ' + name + ' sample fails the gate', hit, 'the ' + s.expect + ' rule no longer catches ' + JSON.stringify(s.code.trim()) + ' (developers/tests/lifecycle.ts)');
    }
    CLEAN.forEach((code, i) => {
        const r = analyse(host, hostText + code);
        check('self-test: paired sample ' + (i + 1) + ' passes', r.sites.length === hostRes.sites.length && r.timers.length === hostRes.timers.length, 'counted ' + JSON.stringify(code.trim()));
    });

    console.log('scanned ' + files.length + ' files: ' + all.sites.length + ' unpaired acquisitions, ' + all.timers.length + ' timers in ' + (Date.now() - t0) + ' ms' + (inject ? ' (with the ' + inject + ' sample added to ' + host + ')' : ''));
    check('every source parses', all.errors.length === 0, all.errors.join('\n       '));
    check('no file has more unpaired acquisitions than its baseline (' + v.over.length + ')', v.over.length === 0, v.over.join('\n       ') +
        '\n       Keep the id and clear it, disconnect the observer, close the socket, revoke the URL, terminate the worker,' +
        '\n       remove the listener (or { once: true }). Sites: node developers/tests/lifecycle.js --list');
    check('no timer under 1 s (or of unknown period) outside developers/tests/timers.json (' + v.fast.length + ')', v.fast.length === 0, v.fast.join('\n       ') +
        '\n       Share an existing tick, or add an entry with owner and reason (node developers/tests/lifecycle.js --draft).');
    const noReason = ledger.timers.filter((e) => typeof e.reason !== 'string' || e.reason.trim().length < 8);
    check('every ledger entry has a reason', noReason.length === 0, noReason.map(timerKey).join('\n       '));
    if (v.slow.length) console.log('review: timers of 1 s or more not in the ledger yet (add them, --draft):\n       ' + v.slow.join('\n       '));
    if (v.under.length) console.log('improvement: ' + v.under.length + ' count(s) below the baseline; lower it: node developers/tests/lifecycle.js --update\n       ' + v.under.join('\n       '));
    if (v.stale.length) console.log('ledger entries with fewer sites (fine while another branch adds them; --update drops them):\n       ' + v.stale.join('\n       '));
    if (fail) process.exit(1);
    console.log('lifecycle ok');
}
export = api;
