/* Messaging and dynamic-code ratchet (SEC-10b). Static, no browser: the first-party runtime sources of
 * htmlsinks.js (developers/tests/lifecycle.js listSources over LMexpress/, LMmobile/, lib/, nicks/,
 * skins/, themes/, ExampleScripts/ and the loader and i18n runtime sources; generated outputs, vendor/,
 * *.min.js, monitor/ and lib/lm-monitor-* left out) and the inline <script> bodies of the tracked *.html
 * pages (quarantine/, monitor/, temp and vendor folders left out, generated regions
 * <!-- name:start --> ... <!-- name:end --> skipped: their TypeScript source is scanned) are parsed with the
 * pinned TypeScript (developers/tests/lib/source-ast.js scanAst). Four rules:
 *   L  every window message listener (X.addEventListener('message', fn) with X a window such as window /
 *      self / W / globalThis / top / parent, no receiver, or one not named like a socket, worker, port or
 *      channel; X.onmessage = fn with X a window: workers, sockets and ports use onmessage too) reads
 *      <event>.origin or compares <event>.source in its handler, or
 *      passes the event to a function of the same file that does. A handler passed by name is resolved
 *      in the same file. No baseline: every listener has to check.
 *   P  postMessage(x, '*') only for x === 'resize': every other message names its target origin.
 *   D  new Function(...), Function(...), eval(...), window.eval(...) and setTimeout / setInterval with a
 *      string first argument appear only where developers/tests/fixtures/dynamic-code-allowlist.json
 *      lists them, counted per file and enclosing function (so unrelated edits keep the key).
 *   O  window.open(...) without 'noopener' in its third argument: counted per file against
 *      developers/tests/fixtures/window-open-baseline.json (some popups need window.opener: a ratchet).
 * D and O: a count above its entry fails (no entry is 0); below it asks for --update, which only lowers
 * or drops entries (it refuses to raise one or to add one; a site that has to stay goes in by hand with
 * the reason in the commit).
 * Self-test (every run): an unchecked listener, a postMessage(tok, '*'), new Function / eval / a string
 * setTimeout in a new function and one more window.open(url) added to a copy of a scanned file fail the
 * gate; their safe forms pass, and --update refuses a raised count.
 * node developers/tests/messaging.js [--list] [--update] */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import type tsApi = require('typescript');
import jsscan = require('./lib/jsscan');
import sourceAst = require('./lib/source-ast');
import folderMap = require('./lib/folder-map');
import lifecycle = require('./lifecycle');

type TsCompiler = typeof tsApi;
type Counts = Record<string, number>;
interface Listener { file: string; line: number; checked: boolean; text: string }
interface Site { file: string; line: number; key: string; text: string }
interface Result { listeners: Listener[]; posts: Site[]; dynamic: Site[]; opens: Site[] }

const ROOT = path.join(__dirname, '..', '..');
const ALLOW = path.join(__dirname, 'fixtures', 'dynamic-code-allowlist.json');
const OPEN_BASE = path.join(__dirname, 'fixtures', 'window-open-baseline.json');
const DIRS = ['LMexpress', 'LMmobile', 'lib', 'nicks', 'skins', 'themes', 'ExampleScripts'];
const SKIP = /(?:^|\/)(?:vendor|node_modules)\/|\.min\.js$|\.d\.[cm]?ts$|^lib\/lm-monitor-|^monitor\//;
const HTML_SKIP = /^(?:quarantine|monitor)\/|(?:^|\/)(?:temp[^/]*|vendor|node_modules)\//i;
const RELEVANT = /message|postMessage|Function|eval|setTimeout|setInterval|\bopen\s*\(/;
const WINDOWS = new Set(['window', 'self', 'W', 'globalThis', 'top', 'parent', 'win']);
const NOT_WINDOW = /^(?:ws|wss|socket|sock|conn|connection|worker|port|port\d|bc|channel|broadcastchannel|mc)$|socket|worker|port$|channel/i;

let tsc: TsCompiler | null = null;
function compiler(): TsCompiler { return tsc || (tsc = sourceAst.loadCompiler()); }

/* the four kinds of site of one source text (rel: its repository path; first: the line of its first line) */
function analyse(rel: string, text: string, first = 1): Result {
    const res: Result = { listeners: [], posts: [], dynamic: [], opens: [] };
    if (!RELEVANT.test(text)) return res;
    const ts = compiler();
    const sf = sourceAst.scanAst(ts, text, /\.[cm]?[jt]s$/.test(rel) ? rel : rel + '.js');
    const src = sf.text;
    const unwrap = (n: tsApi.Expression): tsApi.Expression => {
        while (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n) || ts.isTypeAssertionExpression(n) || ts.isSatisfiesExpression(n)) n = n.expression;
        return n;
    };
    const lastName = (n: tsApi.Expression): string => {
        n = unwrap(n);
        if (ts.isIdentifier(n)) return n.text;
        if (n.kind === ts.SyntaxKind.ThisKeyword) return 'this';
        if (ts.isPropertyAccessExpression(n)) return n.name.text;
        if (ts.isElementAccessExpression(n) && ts.isStringLiteralLike(n.argumentExpression)) return n.argumentExpression.text;
        if (ts.isCallExpression(n)) return lastName(n.expression);
        return '';
    };
    const at = (n: tsApi.Node): { line: number; text: string } => {
        const p = n.getStart(sf);
        return { line: first - 1 + jsscan.lineAt(src, p), text: src.slice(p, n.end).replace(/\s+/g, ' ').slice(0, 120) };
    };
    type Fn = tsApi.FunctionLikeDeclaration;
    /* the functions of the file by name: declarations, var x = function / arrow, methods, x.y = function */
    const named = new Map<string, Fn>();
    const isFn = (n: tsApi.Node | undefined): n is Fn => !!n && (ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n));
    const fnOf = (e: tsApi.Expression | undefined): Fn | null => { const u = e && unwrap(e); return isFn(u) ? u : null; };
    /* the name a function is declared or assigned under ('' for none) */
    const nameOf = (n: tsApi.Node): string => {
        if ((ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isMethodDeclaration(n) || ts.isClassDeclaration(n)) && n.name && ts.isIdentifier(n.name)) return n.name.text;
        if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && fnOf(n.initializer)) return n.name.text;
        if (ts.isPropertyAssignment(n) && ts.isIdentifier(n.name) && fnOf(n.initializer)) return n.name.text;
        if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && fnOf(n.right)) return lastName(n.left);
        return '';
    };
    const collect = (n: tsApi.Node): void => {
        const name = nameOf(n);
        const fn = isFn(n) ? n : ts.isVariableDeclaration(n) || ts.isPropertyAssignment(n) ? fnOf(n.initializer) : ts.isBinaryExpression(n) ? fnOf(n.right) : null;
        if (name && fn && !named.has(name)) named.set(name, fn);
        ts.forEachChild(n, collect);
    };
    collect(sf);
    const resolve = (e: tsApi.Expression): Fn | null => {
        const u = unwrap(e);
        if (isFn(u)) return u;
        if (ts.isCallExpression(u) && ts.isPropertyAccessExpression(u.expression) && u.expression.name.text === 'bind') return resolve(u.expression.expression);
        return named.get(lastName(u)) || null;
    };
    const COMPARE = new Set<tsApi.SyntaxKind>([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken]);
    /* fn reads <param i>.origin, compares <param i>.source, or hands the event to a function of the file that does */
    const checks = (fn: Fn, i: number, depth: number): boolean => {
        const p = fn.parameters[i];
        if (!p || !ts.isIdentifier(p.name) || !fn.body || depth > 3) return false;
        const ev = p.name.text;
        let ok = false;
        const isEv = (x: tsApi.Expression): boolean => { const u = unwrap(x); return ts.isIdentifier(u) && u.text === ev; };
        const isProp = (x: tsApi.Expression, name: string): boolean => { const u = unwrap(x); return ts.isPropertyAccessExpression(u) && u.name.text === name && isEv(u.expression); };
        const visit = (n: tsApi.Node): void => {
            if (ok) return;
            if (ts.isPropertyAccessExpression(n) && n.name.text === 'origin' && isEv(n.expression)) ok = true;
            else if (ts.isBinaryExpression(n) && COMPARE.has(n.operatorToken.kind) && (isProp(n.left, 'source') || isProp(n.right, 'source'))) ok = true;
            else if (ts.isCallExpression(n)) {
                const j = n.arguments.findIndex(isEv), callee = j < 0 ? null : resolve(n.expression);
                if (callee && callee !== fn && checks(callee, j, depth + 1)) ok = true;
            }
            if (!ok) ts.forEachChild(n, visit);
        };
        visit(fn.body);
        return ok;
    };
    const windowLike = (recv: tsApi.Expression | null): boolean => {
        if (!recv) return true;
        const name = lastName(recv);
        return WINDOWS.has(name) || (name !== 'this' && name !== '' && !NOT_WINDOW.test(name));
    };
    const listener = (n: tsApi.Node, recv: tsApi.Expression | null, handler: tsApi.Expression | undefined): void => {
        if (!windowLike(recv)) return;
        const fn = handler ? resolve(handler) : null;
        res.listeners.push(Object.assign({ file: rel, checked: !!fn && checks(fn, 0, 0) }, at(n)));
    };
    /* the name of the innermost function, method, class or variable the walk is in ('(top)' at the top level) */
    let symbol = '(top)';
    const stringy = (e: tsApi.Expression | undefined): boolean => {
        if (!e) return false;
        const u = unwrap(e);
        if (ts.isStringLiteralLike(u) || ts.isTemplateExpression(u)) return true;
        return ts.isBinaryExpression(u) && u.operatorToken.kind === ts.SyntaxKind.PlusToken && (stringy(u.left) || stringy(u.right));
    };
    const dyn = (n: tsApi.Node, kind: string): void => { res.dynamic.push(Object.assign({ file: rel, key: symbol }, at(n), { text: kind + ': ' + at(n).text })); };
    /* onmessage = null / undefined / a = b = null: a handler removed, not added */
    const cleared = (e: tsApi.Expression): boolean => {
        const u = unwrap(e);
        return u.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(u) && u.text === 'undefined') ||
            (ts.isBinaryExpression(u) && u.operatorToken.kind === ts.SyntaxKind.EqualsToken && cleared(u.right));
    };
    const starTarget = (e: tsApi.Expression): boolean => { const u = unwrap(e); return ts.isStringLiteralLike(u) && u.text === '*'; };
    const declaresOpen = named.has('open') || /\b(?:var|let|const|function)\s+open\b/.test(src);
    const visit = (n: tsApi.Node): void => {
        const outer = symbol;
        /* a top-level var x = new Function(...) is keyed by x */
        symbol = nameOf(n) || (symbol === '(top)' && ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) ? n.name.text : '') || symbol;
        const ctor = ts.isNewExpression(n) ? unwrap(n.expression) : null;
        if (ctor && lastName(ctor) === 'Function' && (ts.isIdentifier(ctor) || (ts.isPropertyAccessExpression(ctor) && WINDOWS.has(lastName(ctor.expression))))) dyn(n, 'new Function');
        else if (ts.isCallExpression(n)) {
            const callee = unwrap(n.expression), name = lastName(callee), args = n.arguments;
            const owner = ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee) ? unwrap(callee.expression) : null;
            const global = !owner || WINDOWS.has(lastName(owner));
            if (name === 'addEventListener' && args.length >= 2 && ts.isStringLiteralLike(args[0]) && args[0].text === 'message') listener(n, owner, args[1]);
            else if (name === 'postMessage' && args.length >= 2 && starTarget(args[1])) {
                const msg = unwrap(args[0]);
                if (!(ts.isStringLiteralLike(msg) && msg.text === 'resize')) res.posts.push(Object.assign({ file: rel, key: rel }, at(n)));
            } else if ((name === 'Function' || name === 'eval') && global && (owner || ts.isIdentifier(callee))) dyn(n, name + '()');
            else if ((name === 'setTimeout' || name === 'setInterval') && global && stringy(args[0])) dyn(n, name + '(string)');
            else if (name === 'open' && (owner ? WINDOWS.has(lastName(owner)) : !declaresOpen)) {
                const feat = args[2];
                if (!(feat && /noopener/.test(src.slice(feat.pos, feat.end)))) res.opens.push(Object.assign({ file: rel, key: rel }, at(n)));
            }
        } else if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(n.left) && n.left.name.text === 'onmessage' &&
            WINDOWS.has(lastName(n.left.expression)) && !cleared(n.right)) {
            /* X.onmessage = fn on a window (workers, sockets and ports use onmessage too: only window receivers count) */
            listener(n, n.left.expression, n.right);
        }
        ts.forEachChild(n, visit);
        symbol = outer;
    };
    visit(sf);
    return res;
}

/* the inline scripts of a page, each with the line it starts on; generated regions and src / non-JS scripts left out */
function inlineScripts(html: string): Array<{ text: string; line: number }> {
    const blank = (s: string): string => s.replace(/[^\n]/g, ' ');
    const page = html.replace(/<!--\s*([\w.-]+):start\s*-->[\s\S]*?<!--\s*\1:end\s*-->/g, blank).replace(/<!--[\s\S]*?-->/g, blank);
    const out: Array<{ text: string; line: number }> = [];
    const re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
    for (let m = re.exec(page); m; m = re.exec(page)) {
        const attrs = m[1];
        if (/\bsrc\s*=/i.test(attrs)) continue;
        const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs);
        if (type && !/^(?:text\/javascript|application\/javascript|module)$/i.test(type[1])) continue;
        const start = m.index + m[0].indexOf('>') + 1;
        out.push({ text: m[2], line: jsscan.lineAt(page, start) });
    }
    return out;
}

function merge(into: Result, more: Result): void {
    into.listeners.push(...more.listeners); into.posts.push(...more.posts); into.dynamic.push(...more.dynamic); into.opens.push(...more.opens);
}
function count(sites: readonly Site[], byKey: boolean): Counts {
    const out: Counts = {};
    for (const s of sites) { const k = byKey ? s.file + '#' + s.key : s.file; out[k] = (out[k] || 0) + 1; }
    return out;
}
const badPath = (f: string): boolean => /^(?:\/|[A-Za-z]:)|(?:^|\/)\.\.(?:\/|$)|\\/.test(f);
const posInt = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1;
/* { sites: { file: { symbol: n } } } as flat 'file#symbol' counts */
function parseAllowlist(data: unknown): Counts {
    const sites: unknown = data && typeof data === 'object' ? Object(data).sites : undefined;
    if (!sites || typeof sites !== 'object' || Array.isArray(sites)) throw new Error('dynamic-code allowlist: no "sites" object');
    const out: Counts = {};
    for (const [f, syms] of Object.entries(sites)) {
        if (badPath(f) || !syms || typeof syms !== 'object' || Array.isArray(syms)) throw new Error('dynamic-code allowlist: ' + f + ' is not a repository path with an object of symbols');
        for (const [s, n] of Object.entries(syms)) {
            if (!posInt(n)) throw new Error('dynamic-code allowlist: ' + f + ' ' + s + ' has ' + JSON.stringify(n) + ' (a positive whole number)');
            out[f + '#' + s] = n;
        }
    }
    return out;
}
function parseOpenBaseline(data: unknown): Counts {
    const files: unknown = data && typeof data === 'object' ? Object(data).files : undefined;
    if (!files || typeof files !== 'object' || Array.isArray(files)) throw new Error('window-open baseline: no "files" object');
    const out: Counts = {};
    for (const [f, n] of Object.entries(files)) {
        if (badPath(f) || !posInt(n)) throw new Error('window-open baseline: ' + f + ' has ' + JSON.stringify(n) + ' (a repository path and a positive whole number)');
        out[f] = n;
    }
    return out;
}
/* the keys above their count, and the keys below it */
function judge(counts: Counts, base: Counts): { over: string[]; under: string[] } {
    return {
        over: Object.keys(counts).sort().filter((k) => counts[k] > (base[k] || 0)).map((k) => k + ': ' + counts[k] + ' (listed ' + (base[k] || 0) + ')'),
        under: Object.keys(base).sort().filter((k) => (counts[k] || 0) < base[k]).map((k) => k + ': ' + (counts[k] || 0) + ' (listed ' + base[k] + ')')
    };
}
/* --update: today's counts, never above the listed ones; a raised or new count is refused */
function lower(counts: Counts, base: Counts, what: string): Counts {
    const over = judge(counts, base).over;
    if (over.length) throw new Error('Cannot raise the ' + what + ':\n' + over.join('\n'));
    const out: Counts = {};
    for (const k of Object.keys(base).sort()) if (counts[k]) out[k] = counts[k];
    return out;
}
/* the gate: unchecked listeners, '*' targets, dynamic code above the allowlist, window.open above the baseline */
function violations(r: Result, allow: Counts, openBase: Counts): string[] {
    return r.listeners.filter((l) => !l.checked).map((l) => 'L ' + l.file + ':' + l.line + ' message listener reads neither event.origin nor event.source: ' + l.text)
        .concat(r.posts.map((p) => 'P ' + p.file + ':' + p.line + " postMessage to '*' (only 'resize' may): " + p.text))
        .concat(judge(count(r.dynamic, true), allow).over.map((x) => 'D ' + x))
        .concat(judge(count(r.opens, false), openBase).over.map((x) => 'O ' + x));
}

/* self-test samples: each must add a violation; the safe forms must add none */
const SAMPLES: Array<[string, string]> = [
    ['unchecked listener', "\nwindow.addEventListener('message', e => run(e.data));\n"],
    ['unchecked onmessage', '\nwindow.onmessage = function (e) { run(e.data); };\n'],
    ["postMessage to '*'", "\nfunction lmSelfTestPost(tok) { opener.postMessage(tok, '*'); }\n"],
    ['new Function', "\nfunction lmSelfTestDyn() { return new Function('return 1'); }\n"],
    ['eval', "\nfunction lmSelfTestDyn() { return eval('1'); }\n"],
    ['string setTimeout', "\nfunction lmSelfTestDyn() { setTimeout('x()', 1); }\n"],
    ['window.open without noopener', '\nfunction lmSelfTestOpen(url) { window.open(url); }\n']
];
const CLEAN: string[] = [
    "\nwindow.addEventListener('message', function (e) { if (e.origin !== O) return; run(e.data); });\n",
    '\nfunction lmSelfTestOk(ev) { return ev.source === parent; }\nfunction lmSelfTestOn(e) { if (!lmSelfTestOk(e)) return; run(e.data); }\nself.addEventListener(\'message\', lmSelfTestOn);\n',
    "\nfunction lmSelfTestPost() { parent.postMessage('resize', '*'); opener.postMessage(tok, 'https://agar.io'); }\n",
    "\nfunction lmSelfTestOpen(url) { window.open(url, '_blank', 'noopener'); setTimeout(function () { }, 1); }\n",
    '\nfunction lmSelfTestWs(ws) { ws.onmessage = function (e) { run(e.data); }; worker.addEventListener(\'message\', (e) => run(e.data)); }\n'
];
function selfTest(host: string, hostText: string, allow: Counts, openBase: Counts): string[] {
    const errors: string[] = [];
    const before = violations(analyse(host, hostText), allow, openBase).length;
    for (const [name, code] of SAMPLES) {
        const r = analyse(host, hostText + code);
        if (violations(r, allow, openBase).length <= before) errors.push(name + ' sample does not fail the gate: ' + JSON.stringify(code.trim()));
        const dynOver = judge(count(r.dynamic, true), allow).over.length, openOver = judge(count(r.opens, false), openBase).over.length;
        try {
            if (dynOver) lower(count(r.dynamic, true), allow, 'allowlist');
            if (openOver) lower(count(r.opens, false), openBase, 'baseline');
            if (dynOver || openOver) errors.push('--update raises a count for the ' + name + ' sample');
        } catch (e: unknown) { if (!(e instanceof Error) || !/Cannot raise/.test(e.message)) throw e; }
    }
    CLEAN.forEach((code, i) => {
        const n = violations(analyse(host, hostText + code), allow, openBase).length;
        if (n !== before) errors.push('safe sample ' + (i + 1) + ' added ' + (n - before) + ' violation(s): ' + JSON.stringify(code.trim()));
    });
    const lowered = lower({ 'a.ts#f': 1 }, { 'a.ts#f': 3, 'b.ts#g': 2 }, 'allowlist');
    if (JSON.stringify(lowered) !== '{"a.ts#f":1}') errors.push('--update does not lower and drop: ' + JSON.stringify(lowered));
    for (const bad of [{}, { sites: { 'a.ts': { f: 0 } } }, { sites: { '../a.ts': { f: 1 } } }]) {
        try { parseAllowlist(bad); errors.push('a malformed allowlist is read: ' + JSON.stringify(bad)); } catch { /* refused: expected */ }
    }
    const page = inlineScripts('<script src="x.js"></script><script>\nvar a = 1;\n</script><!-- g:start --><script>eval(1)</script><!-- g:end -->');
    if (page.length !== 1 || page[0].line !== 1) errors.push('inline scripts: ' + JSON.stringify(page));
    return errors;
}

const api = { analyse, inlineScripts, judge, lower, violations, parseAllowlist, parseOpenBaseline };
Object.assign(module.exports, api);

/* the allowlist file text from flat 'file#symbol' counts */
function allowlistText(rows: Counts): string {
    const sites: Record<string, Counts> = {};
    for (const [k, n] of Object.entries(rows)) { const i = k.lastIndexOf('#'); (sites[k.slice(0, i)] = sites[k.slice(0, i)] || {})[k.slice(i + 1)] = n; }
    const about = 'The only first-party sites of new Function, Function(), eval and string setTimeout / setInterval, per file and enclosing function (developers/tests/messaging.js, SEC-10b). More fails. Lower it when a site goes: node developers/tests/messaging.js --update (it never raises or adds one).';
    return JSON.stringify({ about, sites }, null, 1) + '\n';
}
function openText(rows: Counts): string {
    const about = 'window.open calls without noopener per first-party source (developers/tests/messaging.js, SEC-10b). A file with more fails; a popup that needs window.opener stays listed. Lower it: node developers/tests/messaging.js --update (it never raises a count).';
    return JSON.stringify({ about, files: rows }, null, 1) + '\n';
}

if (require.main === module) {
    const args = new Set(process.argv.slice(2));
    const t0 = Date.now();
    const files = lifecycle.listSources(ROOT, { dirs: DIRS, skip: SKIP });
    const pages = folderMap.trackedFiles(ROOT).filter((f) => /\.html?$/i.test(f) && !HTML_SKIP.test(f));
    const all: Result = { listeners: [], posts: [], dynamic: [], opens: [] };
    const errors: string[] = [], pageErrors: string[] = [];
    for (const f of files) {
        try { merge(all, analyse(f, fs.readFileSync(path.join(ROOT, f), 'utf8'))); } catch (e: unknown) { errors.push(f + ': ' + (e instanceof Error ? e.message : String(e))); }
    }
    for (const f of pages) {
        for (const s of inlineScripts(fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n'))) {
            try { merge(all, analyse(f, s.text, s.line)); } catch { pageErrors.push(f + ':' + s.line); }
        }
    }
    const allow = parseAllowlist(JSON.parse(fs.readFileSync(ALLOW, 'utf8')));
    const openBase = parseOpenBaseline(JSON.parse(fs.readFileSync(OPEN_BASE, 'utf8')));
    const dynCounts = count(all.dynamic, true), openCounts = count(all.opens, false);
    if (args.has('--list')) {
        for (const l of all.listeners) console.log('L ' + l.file + ':' + l.line + (l.checked ? '  checked  ' : '  UNCHECKED  ') + l.text);
        for (const p of all.posts) console.log("P " + p.file + ':' + p.line + '  ' + p.text);
        for (const d of all.dynamic) console.log('D ' + d.file + ':' + d.line + '  [' + d.key + ']  ' + d.text);
        for (const o of all.opens) console.log('O ' + o.file + ':' + o.line + '  ' + o.text);
    }
    const total = (c: Counts): number => Object.values(c).reduce((a, n) => a + n, 0);
    if (args.has('--update')) {
        try {
            if (errors.length) throw new Error('incomplete scan:\n' + errors.join('\n'));
            const a = lower(dynCounts, allow, 'dynamic-code allowlist'), o = lower(openCounts, openBase, 'window-open baseline');
            fs.writeFileSync(ALLOW, allowlistText(a));
            fs.writeFileSync(OPEN_BASE, openText(o));
            console.log('written: ' + total(a) + ' dynamic-code sites, ' + total(o) + ' window.open calls without noopener');
            process.exit(0);
        } catch (e: unknown) {
            console.log('FAIL --update only lowers from a complete scan (remove the site, or add it by hand with the reason in the commit):\n       ' +
                (e instanceof Error ? e.message : String(e)).split('\n').join('\n       '));
            process.exit(1);
        }
    }

    let fail = 0;
    const check = (n: string, c: boolean, more?: string): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !more ? '' : '\n       ' + more)); if (!c) fail++; };
    const host = 'LMexpress/modules/utils/html-escape.ts';
    check('sources found (' + files.length + ' sources, ' + pages.length + ' pages)', files.length > 300 && pages.length > 50 && files.includes(host) &&
        !files.concat(pages).some((f) => /^(?:monitor|quarantine)\/|(?:^|\/)vendor\/|\.min\.js$/.test(f)), 'expected over 300 sources with ' + host + ' and over 50 pages, no monitor/, quarantine/, vendor/ or .min.js');
    const st = files.includes(host) ? selfTest(host, fs.readFileSync(path.join(ROOT, host), 'utf8'), allow, openBase) : ['self-test host ' + host + ' missing'];
    check('self-test: ' + SAMPLES.length + ' unsafe samples fail the gate and --update refuses them, ' + CLEAN.length + ' safe samples pass', st.length === 0, st.join('\n       '));
    check('every source parses', errors.length === 0, errors.join('\n       '));
    if (pageErrors.length) console.log('note: ' + pageErrors.length + ' inline page script(s) are not JavaScript the parser reads: ' + pageErrors.join(', '));
    const v = violations(all, allow, openBase);
    const unchecked = all.listeners.filter((l) => !l.checked).length;
    console.log('scanned ' + files.length + ' sources and ' + pages.length + ' pages in ' + (Date.now() - t0) + ' ms: ' + all.listeners.length + ' window message listeners (' +
        unchecked + ' unchecked), ' + all.posts.length + " non-resize '*' targets, " + all.dynamic.length + ' dynamic-code sites, ' + all.opens.length + ' window.open without noopener');
    check('L: every window message listener checks event.origin or event.source (' + all.listeners.length + ')', unchecked === 0, v.filter((x) => x[0] === 'L').join('\n       '));
    check("P: postMessage targets '*' only for 'resize'", all.posts.length === 0, v.filter((x) => x[0] === 'P').join('\n       '));
    check('D: new Function / eval / string timers only at the allowlisted sites (' + total(dynCounts) + ' now, ' + total(allow) + ' listed)', !v.some((x) => x[0] === 'D'),
        v.filter((x) => x[0] === 'D').join('\n       ') + '\n       Sites: node developers/tests/messaging.js --list');
    check('O: window.open without noopener at most at the baseline (' + total(openCounts) + ' now, baseline ' + total(openBase) + ')', !v.some((x) => x[0] === 'O'),
        v.filter((x) => x[0] === 'O').join('\n       ') + "\n       Pass 'noopener' as the third argument unless the popup needs window.opener.");
    const under = judge(dynCounts, allow).under.concat(judge(openCounts, openBase).under);
    if (under.length) console.log('improvement: ' + under.length + ' entr(y/ies) below the listed count; lower them: node developers/tests/messaging.js --update\n       ' + under.join('\n       '));
    if (fail) process.exit(1);
    console.log('messaging ok');
}
export = api;
