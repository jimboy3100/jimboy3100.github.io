/* HTML sink ratchet (SEC-10a). Static, no browser: every first-party runtime source of LMexpress/,
 * LMmobile/, lib/, nicks/, skins/, themes/ and ExampleScripts/ (the .ts where one exists, else the
 * .js) and the loader and i18n runtime sources in developers/ (developers/tests/lifecycle.js
 * listSources: generated outputs and the vendor files of developers/audit/engineering-reviews.json
 * left out; here also vendor/, *.min.js, monitor/ and lib/lm-monitor-*) is parsed with the pinned
 * TypeScript (developers/tests/lib/source-ast.js scanAst). A sink site counts when its HTML argument
 * concatenates (a + b, `${x}`, el.innerHTML += x) an expression that is not known to be safe:
 *   sinks     el.innerHTML = / += and el.outerHTML = / +=; el.insertAdjacentHTML(where, html);
 *             document.write / document.writeln(...); jQuery .html(x); jQuery .append / .prepend /
 *             .after / .before(x) when x holds an HTML literal piece ('<...'): the DOM methods of the
 *             same name insert a string as text; toastr.<kind>(message, title) and toastr[kind](...)
 *             (toastr renders its message and title as HTML).
 *   safe      string, number and other literals; a call of a known escaper (ESCAPERS: escapeHtml,
 *             esc, _lmG1e, _lmxE, _lmUE, encodeURIComponent, the aliases helperowners.js proves
 *             are LM.utils.escapeHtml / escapeBasic and the engine's escaped-lmT helpers); numeric
 *             casts and numbers (Number, parseInt, parseFloat, Math.*, .toFixed, unary + - ~ !,
 *             arithmetic, bitwise and comparison operators, typeof, a parenthesised sum of no string
 *             piece with a number literal); lmT('key') with no values (pack text of the repository);
 *             a ?: / || / ?? whose branches are all safe, a && b whose b is.
 *   unsafe    anything else, also a variable holding built HTML: the check is a heuristic for review.
 * The site counts per file are compared with developers/tests/fixtures/htmlsinks-baseline.json: a file
 * above its count fails (a file not in it has 0); below it asks for --update, which only lowers counts
 * (it refuses to raise one or to add a file; a sink that has to stay goes in by hand with the reason in
 * the commit). Escape the value instead: LM.utils.escapeHtml (modules/utils/html-escape.js), or set
 * textContent.
 * Self-test (every run): el.innerHTML = '<b>' + nick + '</b>' and the other sink samples added to a
 * copy of a scanned file fail the gate; their escaped forms (el.innerHTML = esc(nick), ...) pass, and
 * --update refuses a raised count.
 * node developers/tests/htmlsinks.js [--list] [--update] */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import type tsApi = require('typescript');
import jsscan = require('./lib/jsscan');
import sourceAst = require('./lib/source-ast');
import lifecycle = require('./lifecycle');

type TsCompiler = typeof tsApi;
interface Site { file: string; line: number; sink: string; text: string }

const ROOT = path.join(__dirname, '..', '..');
const BASE = path.join(__dirname, 'fixtures', 'htmlsinks-baseline.json');
const DIRS = ['LMexpress', 'LMmobile', 'lib', 'nicks', 'skins', 'themes', 'ExampleScripts'];
const SKIP = /(?:^|\/)(?:vendor|node_modules)\/|\.min\.js$|\.d\.[cm]?ts$|^lib\/lm-monitor-|^monitor\//;
const RELEVANT = /innerHTML|outerHTML|insertAdjacentHTML|\.write(?:ln)?\s*\(|\.(?:html|append|prepend|after|before)\s*\(|toastr/;
/* the one escaper (LM.utils.escapeHtml, modules/utils/html-escape.js) and the names it goes by; the
 * engine's escaping helpers: application.escapeHTML (app-menu-visibility.js) and the escaped lmT of
 * stats/history-badges.js (_lmTH, _lmG1s span, _lmG1a attribute) */
const ESCAPERS = new Set(['escapeHtml', 'escHtml', 'escapeBasic', 'esc', '_lmG1e', '_lmxE', '_lmUE', '_lmsdE', '_lmsdEsc', '_sdEscHtml',
    '_lmEscLang', '_escapeLeagueHtmlText', 'encodeURIComponent', 'escapeHTML', '_lmTH', '_lmG1s', '_lmG1a']);
const NUMERIC_CALLS = new Set(['Number', 'parseInt', 'parseFloat', 'toFixed', 'toPrecision']);
const JQUERY = new Set(['html', 'append', 'prepend', 'after', 'before']);

let tsc: TsCompiler | null = null;
function compiler(): TsCompiler { return tsc || (tsc = sourceAst.loadCompiler()); }

/* the sink sites of one source text whose HTML argument concatenates an unsafe expression */
function analyse(rel: string, text: string): Site[] {
    const sites: Site[] = [];
    if (!RELEVANT.test(text)) return sites;
    const ts = compiler();
    const sf = sourceAst.scanAst(ts, text, rel);
    const K = ts.SyntaxKind;
    const src = sf.text;
    const unwrap = (n: tsApi.Expression): tsApi.Expression => {
        while (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n) || ts.isTypeAssertionExpression(n) || ts.isSatisfiesExpression(n)) n = n.expression;
        return n;
    };
    const lastName = (n: tsApi.Expression): string => {
        n = unwrap(n);
        if (ts.isIdentifier(n)) return n.text;
        if (ts.isPropertyAccessExpression(n)) return n.name.text;
        if (ts.isElementAccessExpression(n) && ts.isStringLiteralLike(n.argumentExpression)) return n.argumentExpression.text;
        return '';
    };
    const isPlus = (n: tsApi.Expression): n is tsApi.BinaryExpression => ts.isBinaryExpression(n) && n.operatorToken.kind === K.PlusToken;
    /* the pieces of a + chain or a template */
    const pieces = (n: tsApi.Expression, out: tsApi.Expression[] = []): tsApi.Expression[] => {
        const u = unwrap(n);
        /* a parenthesised sum of numbers stays one piece: (i + 1) */
        if (isPlus(u) && u !== n && numericSum(u)) out.push(u);
        else if (isPlus(u)) { pieces(u.left, out); pieces(u.right, out); }
        else if (ts.isTemplateExpression(u)) for (const s of u.templateSpans) pieces(s.expression, out);
        else out.push(u);
        return out;
    };
    /* a + chain of no string piece with a number literal */
    const numericSum = (n: tsApi.BinaryExpression): boolean => {
        const p = pieces(n.left).concat(pieces(n.right));
        return !p.some(isText) && p.some((x) => x.kind === K.NumericLiteral);
    };
    const isConcat = (n: tsApi.Expression): boolean => { const u = unwrap(n); return isPlus(u) || ts.isTemplateExpression(u); };
    const isText = (n: tsApi.Expression): boolean => ts.isStringLiteralLike(n) || ts.isTemplateExpression(n);
    const NUMERIC_OPS = new Set<tsApi.SyntaxKind>([K.MinusToken, K.AsteriskToken, K.SlashToken, K.PercentToken, K.AsteriskAsteriskToken,
        K.BarToken, K.AmpersandToken, K.CaretToken, K.LessThanLessThanToken, K.GreaterThanGreaterThanToken, K.GreaterThanGreaterThanGreaterThanToken,
        K.LessThanToken, K.GreaterThanToken, K.LessThanEqualsToken, K.GreaterThanEqualsToken, K.EqualsEqualsToken, K.EqualsEqualsEqualsToken,
        K.ExclamationEqualsToken, K.ExclamationEqualsEqualsToken, K.InstanceOfKeyword, K.InKeyword]);
    const LITERALS = new Set<tsApi.SyntaxKind>([K.NumericLiteral, K.BigIntLiteral, K.TrueKeyword, K.FalseKeyword, K.NullKeyword, K.StringLiteral, K.NoSubstitutionTemplateLiteral]);
    /* one piece of a concatenation: safe when it cannot carry markup of its own */
    const safe = (e: tsApi.Expression): boolean => {
        const n = unwrap(e);
        if (LITERALS.has(n.kind) || (ts.isIdentifier(n) && n.text === 'undefined')) return true;
        if (isConcat(n)) return isPlus(n) && numericSum(n) ? true : pieces(n).every(safe);
        if (ts.isConditionalExpression(n)) return safe(n.whenTrue) && safe(n.whenFalse);
        if (ts.isBinaryExpression(n)) {
            const op = n.operatorToken.kind;
            if (op === K.BarBarToken || op === K.QuestionQuestionToken) return safe(n.left) && safe(n.right);
            /* a && b: a falsy a (no markup) or b */
            if (op === K.AmpersandAmpersandToken || op === K.CommaToken) return safe(n.right);
            return NUMERIC_OPS.has(op);
        }
        if (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n) || ts.isTypeOfExpression(n) || ts.isVoidExpression(n)) return true;
        if (ts.isCallExpression(n)) {
            const callee = unwrap(n.expression), name = lastName(callee);
            if (ESCAPERS.has(name) || NUMERIC_CALLS.has(name)) return true;
            /* a pack text with no values: lmT('key') is reviewed text of the repository, like a literal */
            if (name === 'lmT' && n.arguments.length === 1 && ts.isStringLiteralLike(n.arguments[0])) return true;
            if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === 'Math') return true;
        }
        return false;
    };
    /* the HTML argument concatenates an unsafe piece */
    const unsafeConcat = (e: tsApi.Expression): boolean => {
        const n = unwrap(e);
        if (isConcat(n)) return !safe(n);
        if (ts.isConditionalExpression(n)) return unsafeConcat(n.whenTrue) || unsafeConcat(n.whenFalse);
        if (ts.isBinaryExpression(n) && (n.operatorToken.kind === K.BarBarToken || n.operatorToken.kind === K.QuestionQuestionToken)) return unsafeConcat(n.left) || unsafeConcat(n.right);
        /* a && b and a, b: the value is b (or a falsy a, no markup) */
        if (ts.isBinaryExpression(n) && (n.operatorToken.kind === K.AmpersandAmpersandToken || n.operatorToken.kind === K.CommaToken)) return unsafeConcat(n.right);
        return false;
    };
    /* some literal piece of the argument starts a tag: '<li>' + x (jQuery's HTML string, not DOM text) */
    const hasTag = (e: tsApi.Expression): boolean => {
        let found = false;
        const visit = (n: tsApi.Node): void => {
            if (found) return;
            if ((ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) && /<[A-Za-z!/]/.test(n.text)) { found = true; return; }
            ts.forEachChild(n, visit);
        };
        visit(e);
        return found;
    };
    const add = (n: tsApi.Node, sink: string): void => {
        const at = n.getStart(sf);
        sites.push({ file: rel, line: jsscan.lineAt(src, at), sink, text: src.slice(at, n.end).replace(/\s+/g, ' ').slice(0, 120) });
    };
    const onCall = (n: tsApi.CallExpression): void => {
        const callee = unwrap(n.expression), name = lastName(callee), args = n.arguments;
        const owner = ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee) ? unwrap(callee.expression) : null;
        if (!owner) return;
        if (lastName(owner) === 'toastr') {
            if (args.slice(0, 2).some(unsafeConcat)) add(n, 'toastr');
        } else if (name === 'insertAdjacentHTML') {
            if (args[1] && unsafeConcat(args[1])) add(n, 'insertAdjacentHTML');
        } else if ((name === 'write' || name === 'writeln') && lastName(owner) === 'document') {
            if (args.some(unsafeConcat)) add(n, 'document.write');
        } else if (JQUERY.has(name) && ts.isPropertyAccessExpression(callee)) {
            if (args.some((a) => unsafeConcat(a) && (name === 'html' || hasTag(a)))) add(n, 'jQuery.' + name);
        }
    };
    const onAssign = (n: tsApi.BinaryExpression): void => {
        const op = n.operatorToken.kind;
        if (op !== K.EqualsToken && op !== K.PlusEqualsToken) return;
        const name = ts.isPropertyAccessExpression(n.left) || ts.isElementAccessExpression(n.left) ? lastName(n.left) : '';
        if (name !== 'innerHTML' && name !== 'outerHTML') return;
        if (op === K.PlusEqualsToken ? !safe(n.right) : unsafeConcat(n.right)) add(n, name);
    };
    const visit = (n: tsApi.Node): void => {
        if (ts.isCallExpression(n)) onCall(n);
        else if (ts.isBinaryExpression(n)) onAssign(n);
        ts.forEachChild(n, visit);
    };
    visit(sf);
    return sites;
}

function countSites(sites: readonly Site[]): Record<string, number> {
    const out: Record<string, number> = {};
    for (const s of sites) out[s.file] = (out[s.file] || 0) + 1;
    return out;
}
function parseBaseline(data: unknown): Record<string, number> {
    const files: unknown = data && typeof data === 'object' ? Object(data).files : undefined;
    if (!files || typeof files !== 'object' || Array.isArray(files)) throw new Error('htmlsinks baseline: no "files" object');
    const out: Record<string, number> = {};
    for (const [f, n] of Object.entries(files)) {
        if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) throw new Error('htmlsinks baseline: ' + f + ' has ' + JSON.stringify(n) + ' (a positive whole number)');
        if (/^(?:\/|[A-Za-z]:)|(?:^|\/)\.\.(?:\/|$)|\\/.test(f)) throw new Error('htmlsinks baseline: ' + f + ' is not a repository path');
        out[f] = n;
    }
    return out;
}
/* the files above their count, and the files below it */
function judge(counts: Record<string, number>, base: Record<string, number>): { over: string[]; under: string[] } {
    return {
        over: Object.keys(counts).sort().filter((f) => counts[f] > (base[f] || 0)).map((f) => f + ': ' + counts[f] + ' (baseline ' + (base[f] || 0) + ')'),
        under: Object.keys(base).sort().filter((f) => (counts[f] || 0) < base[f]).map((f) => f + ': ' + (counts[f] || 0) + ' (baseline ' + base[f] + ')')
    };
}
/* --update: today's counts, never above the baseline; a raised or new count is refused */
function lowerBaseline(counts: Record<string, number>, base: Record<string, number>): Record<string, number> {
    const over = judge(counts, base).over;
    if (over.length) throw new Error('Cannot raise the htmlsinks baseline:\n' + over.join('\n'));
    const out: Record<string, number> = {};
    for (const f of Object.keys(base).sort()) if (counts[f]) out[f] = counts[f];
    return out;
}

/* self-test samples: each adds one counted sink, its clean form adds none */
const SAMPLES: Array<[string, string]> = [
    ['innerHTML concatenation', "\nfunction lmSelfTestSink(el, nick) { el.innerHTML = '<b>' + nick + '</b>'; }\n"],
    ['innerHTML template', '\nfunction lmSelfTestSink(el, nick) { el.innerHTML = `<b>${nick}</b>`; }\n'],
    ['innerHTML a && concatenation', "\nfunction lmSelfTestSink(el, nick) { el.innerHTML = nick && '<b>' + nick + '</b>'; }\n"],
    ['innerHTML +=','\nfunction lmSelfTestSink(el, row) { el.innerHTML += row; }\n'],
    ['outerHTML', "\nfunction lmSelfTestSink(el, nick) { el.outerHTML = '<i>' + (nick || '?') + '</i>'; }\n"],
    ['insertAdjacentHTML', "\nfunction lmSelfTestSink(el, nick) { el.insertAdjacentHTML('beforeend', '<li>' + nick + '</li>'); }\n"],
    ['document.write', "\nfunction lmSelfTestSink(u) { document.write('<script src=\"' + u + '\"></script>'); }\n"],
    ['jQuery html', "\nfunction lmSelfTestSink(nick) { $('#x').html('Hello ' + nick); }\n"],
    ['jQuery append', "\nfunction lmSelfTestSink(nick) { $('#x').append('<li>' + nick + '</li>'); }\n"],
    ['toastr', "\nfunction lmSelfTestSink(msg) { toastr.error('Failed: ' + msg); }\n"],
    ['toastr[kind]', "\nfunction lmSelfTestSink(kind, msg) { toastr[kind]('<b>' + msg + '</b>'); }\n"],
    ['lmT with values', "\nfunction lmSelfTestSink(nick) { toastr.info('<b>' + lmT('game2.hello', [nick]) + '</b>'); }\n"]
];
const CLEAN: string[] = [
    "\nfunction lmSelfTestSink(el, nick) { el.innerHTML = esc(nick); }\n",
    "\nfunction lmSelfTestSink(el, nick) { el.innerHTML = '<b>' + esc(nick) + '</b>'; }\n",
    '\nfunction lmSelfTestSink(el, nick) { el.innerHTML = `<b>${LM.utils.escapeHtml(nick)}</b>`; }\n',
    "\nfunction lmSelfTestSink(el, n, k) { el.innerHTML = '<b>' + Number(n) + '</b><i>' + (n + 1) + '</i>' + Math.round(n) + n.toFixed(1) + (k ? _lmxE(k) : ''); }\n",
    "\nfunction lmSelfTestSink(el, u) { el.innerHTML = '<a href=\"?q=' + encodeURIComponent(u) + '\">' + _lmG1e(u) + '</a>'; }\n",
    "\nfunction lmSelfTestSink(el, html) { el.innerHTML = html; el.textContent = '<b>' + html; }\n",
    "\nfunction lmSelfTestSink(el, nick) { el.append('Hello ' + nick); el.before(nick + '!'); }\n",
    "\nfunction lmSelfTestSink(msg) { toastr.info(_lmUE('done')); toastr.warning('Saved ' + 3 + ' items'); }\n",
    "\nfunction lmSelfTestSink(el) { el.innerHTML = '<b>' + lmT('game2.na') + '</b>' + (el.id && _lmTH('x', 'y')); }\n"
];
function selfTest(host: string, hostText: string, base: Record<string, number>, counts: Record<string, number>): string[] {
    const errors: string[] = [];
    const before = analyse(host, hostText).length;
    const withHost = (n: number): Record<string, number> => Object.assign({}, counts, { [host]: n });
    for (const [name, code] of SAMPLES) {
        const n = analyse(host, hostText + code).length;
        if (n !== before + 1) errors.push(name + ' sample counted ' + (n - before) + ' site(s), not 1: ' + JSON.stringify(code.trim()));
        else if (!judge(withHost(n), base).over.some((x) => x.startsWith(host + ':'))) errors.push(name + ' sample does not fail the gate');
        else {
            try { lowerBaseline(withHost(n), base); errors.push('--update raises the baseline for the ' + name + ' sample'); } catch (e: unknown) {
                if (!(e instanceof Error) || !/Cannot raise/.test(e.message)) throw e;
            }
        }
    }
    CLEAN.forEach((code, i) => {
        const n = analyse(host, hostText + code).length;
        if (n !== before) errors.push('clean sample ' + (i + 1) + ' counted ' + (n - before) + ' site(s): ' + JSON.stringify(code.trim()));
    });
    /* a new file is a raise too; --update drops a file at 0 and never writes a new one */
    try { lowerBaseline({ 'lib/new-file.ts': 1 }, {}); errors.push('--update adds a new file'); } catch { /* refused: expected */ }
    const lowered = lowerBaseline({ 'a.ts': 1 }, { 'a.ts': 3, 'b.ts': 2 });
    if (JSON.stringify(lowered) !== '{"a.ts":1}') errors.push('--update does not lower and drop: ' + JSON.stringify(lowered));
    for (const bad of [{}, { files: { 'a.ts': 0 } }, { files: { 'a.ts': 1.5 } }, { files: { '../a.ts': 1 } }]) {
        try { parseBaseline(bad); errors.push('a malformed baseline is read: ' + JSON.stringify(bad)); } catch { /* refused: expected */ }
    }
    return errors;
}

const api = { analyse, judge, lowerBaseline, parseBaseline };
Object.assign(module.exports, api);

if (require.main === module) {
    const args = new Set(process.argv.slice(2));
    const t0 = Date.now();
    const files = lifecycle.listSources(ROOT, { dirs: DIRS, skip: SKIP });
    const sites: Site[] = [], errors: string[] = [];
    for (const f of files) {
        try { sites.push(...analyse(f, fs.readFileSync(path.join(ROOT, f), 'utf8'))); } catch (e: unknown) { errors.push(f + ': ' + (e instanceof Error ? e.message : String(e))); }
    }
    const counts = countSites(sites);
    const raw: unknown = JSON.parse(fs.readFileSync(BASE, 'utf8'));
    const base = parseBaseline(raw);
    const v = judge(counts, base);
    if (args.has('--list')) for (const s of sites) console.log(s.file + ':' + s.line + '  ' + s.sink + '  ' + s.text);
    const total = (c: Record<string, number>): number => Object.values(c).reduce((a, n) => a + n, 0);
    if (args.has('--update')) {
        let rows: Record<string, number>;
        try {
            if (errors.length) throw new Error('incomplete scan:\n' + errors.join('\n'));
            rows = lowerBaseline(counts, base);
        } catch (e: unknown) {
            console.log('FAIL --update only lowers the baseline from a complete scan (escape the value, or raise the count in ' +
                path.relative(ROOT, BASE).split(path.sep).join('/') + ' by hand with the reason in the commit):\n       ' +
                (e instanceof Error ? e.message : String(e)).split('\n').join('\n       '));
            process.exit(1);
        }
        const about = 'HTML sink sites per first-party source whose argument concatenates an unescaped expression (developers/tests/htmlsinks.js, SEC-10a). A file with more fails. Lower it when a sink is escaped: node developers/tests/htmlsinks.js --update (it never raises a count).';
        fs.writeFileSync(BASE, '{\n "about": ' + JSON.stringify(about) + ',\n "files": {\n' + Object.entries(rows).map(([f, n]) => '  ' + JSON.stringify(f) + ': ' + n).join(',\n') + '\n }\n}\n');
        console.log('baseline written: ' + total(rows) + ' sites in ' + Object.keys(rows).length + ' files');
        process.exit(0);
    }

    let fail = 0;
    const check = (n: string, c: boolean, more?: string): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !more ? '' : '\n       ' + more)); if (!c) fail++; };
    const host = 'LMexpress/modules/utils/html-escape.ts';
    check('sources found (' + files.length + ')', files.length > 300 && files.includes(host) && files.includes('LMmobile/LMmobile-editor.ts') &&
        !files.some((f) => /^monitor\/|(?:^|\/)vendor\/|\.min\.js$/.test(f)), 'expected over 300 sources with ' + host + ', no monitor/, vendor/ or .min.js');
    const st = files.includes(host) ? selfTest(host, fs.readFileSync(path.join(ROOT, host), 'utf8'), base, counts) : ['self-test host ' + host + ' missing'];
    check('self-test: ' + SAMPLES.length + ' sink samples fail the gate and --update refuses them, ' + CLEAN.length + ' escaped samples pass', st.length === 0, st.join('\n       '));
    check('every source parses', errors.length === 0, errors.join('\n       '));
    console.log('scanned ' + files.length + ' files: ' + total(counts) + ' unescaped HTML sink sites in ' + Object.keys(counts).length + ' files in ' + (Date.now() - t0) + ' ms');
    check('no file has more unescaped HTML sink sites than its baseline (' + total(counts) + ' now, baseline ' + total(base) + ')', v.over.length === 0, v.over.join('\n       ') +
        '\n       Escape the value (LM.utils.escapeHtml) or set textContent. Sites: node developers/tests/htmlsinks.js --list');
    if (v.under.length) console.log('improvement: ' + v.under.length + ' file(s) below the baseline; lower it: node developers/tests/htmlsinks.js --update\n       ' + v.under.join('\n       '));
    if (fail) process.exit(1);
    console.log('htmlsinks ok');
}
export = api;
