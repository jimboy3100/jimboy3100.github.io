/* AST helpers for developer checks and structural source extractors.
 * Reuses the pinned TypeScript compiler from developers/package.json so tests
 * survive formatting changes in TypeScript-emitted JS without brittle slicing. */
'use strict';
import path = require('node:path');
import crypto = require('node:crypto');
import fs = require('node:fs');
import os = require('node:os');
import tsApi = require('typescript');

type TsCompiler = typeof tsApi;
interface BuildTsLoader {
    loadCompiler(): TsCompiler;
}

const DEV = path.resolve(__dirname, '..', '..');
let cachedTs: TsCompiler | null = null;

function loadCompiler(): TsCompiler {
    if (cachedTs) return cachedTs;
    cachedTs = (require(path.join(DEV, 'tools', 'build-typescript.js')) as BuildTsLoader).loadCompiler();
    return cachedTs;
}

function sourceAst(ts: TsCompiler, text: string, file: string = 'actual.js'): tsApi.SourceFile {
    const kind = file.endsWith('.ts') || file.endsWith('.d.ts') ? ts.ScriptKind.TS : ts.ScriptKind.JS;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind) as tsApi.SourceFile & { parseDiagnostics?: tsApi.DiagnosticWithLocation[] };
    if (sf.parseDiagnostics && sf.parseDiagnostics.length) {
        throw new Error(file + ': parse failure');
    }
    return sf;
}

/* a faster parse for whole-repository scans (lifecycle.js): no parent pointers and no JSDoc nodes,
 * so walkers keep their own ancestor stack and pass sf to getStart / getText */
function scanAst(ts: TsCompiler, text: string, file: string = 'actual.js'): tsApi.SourceFile {
    const kind = /\.[cm]?ts$/.test(file) ? ts.ScriptKind.TS : ts.ScriptKind.JS;
    const sf = ts.createSourceFile(file, text, { languageVersion: ts.ScriptTarget.Latest, jsDocParsingMode: ts.JSDocParsingMode.ParseNone }, false, kind) as tsApi.SourceFile & { parseDiagnostics?: tsApi.DiagnosticWithLocation[] };
    if (sf.parseDiagnostics && sf.parseDiagnostics.length) {
        throw new Error(file + ': parse failure');
    }
    return sf;
}

function all<T extends tsApi.Node>(ts: TsCompiler, root: tsApi.Node, predicate: (n: tsApi.Node) => n is T): T[];
function all(ts: TsCompiler, root: tsApi.Node, predicate: (n: tsApi.Node) => boolean): tsApi.Node[];
function all(ts: TsCompiler, root: tsApi.Node, predicate: (n: tsApi.Node) => boolean): tsApi.Node[] {
    const hits: tsApi.Node[] = [];
    function visit(n: tsApi.Node): void {
        if (predicate(n)) hits.push(n);
        ts.forEachChild(n, visit);
    }
    visit(root);
    return hits;
}

function unique<T>(nodes: readonly T[], label: string): T {
    if (nodes.length !== 1) {
        throw new Error(label + ': expected one AST match, got ' + nodes.length);
    }
    return nodes[0];
}

function ident(ts: TsCompiler, n: tsApi.Node | undefined, name: string): n is tsApi.Identifier {
    return !!n && ts.isIdentifier(n) && n.text === name;
}

function prop(ts: TsCompiler, n: tsApi.Node | undefined, owner: string, name: string): n is tsApi.PropertyAccessExpression {
    return !!n && ts.isPropertyAccessExpression(n) &&
        ident(ts, n.expression, owner) && n.name.text === name;
}

function str(ts: TsCompiler, n: tsApi.Node | undefined, value: string): n is tsApi.StringLiteral {
    return !!n && ts.isStringLiteral(n) && n.text === value;
}

function assignment(ts: TsCompiler, n: tsApi.Node, owner: string, key: string): boolean {
    return ts.isExpressionStatement(n) && ts.isBinaryExpression(n.expression) &&
        n.expression.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        prop(ts, n.expression.left, owner, key);
}

function slice(sf: tsApi.SourceFile, n: tsApi.Node): string {
    return sf.text.slice(n.getStart(sf), n.end);
}

function functionSource(ts: TsCompiler, sf: tsApi.SourceFile, name: string): string {
    return slice(sf, unique(all(ts, sf, (n): n is tsApi.FunctionDeclaration => ts.isFunctionDeclaration(n) &&
        ident(ts, n.name, name)), 'function ' + name));
}

function variableDecl(ts: TsCompiler, sf: tsApi.SourceFile, name: string): tsApi.VariableDeclaration {
    return unique(all(ts, sf, (n): n is tsApi.VariableDeclaration => ts.isVariableDeclaration(n) &&
        ident(ts, n.name, name)), 'variable ' + name);
}

function variableStatement(ts: TsCompiler, d: tsApi.VariableDeclaration, name: string): tsApi.VariableStatement {
    if (!ts.isVariableDeclarationList(d.parent) ||
        d.parent.declarations.length !== 1 ||
        !ts.isVariableStatement(d.parent.parent)) {
        throw new Error('not standalone declaration: ' + name);
    }
    return d.parent.parent;
}

function variableSource(ts: TsCompiler, sf: tsApi.SourceFile, name: string): string {
    return slice(sf, variableStatement(ts, variableDecl(ts, sf, name), name));
}

/* ---- code by symbol name (T6): tests take code out of a source by the name of what it declares,
 * not by text anchors, so a reformatted or re-split source still yields the same code.
 *   const code = symbols(src);
 *   code.symbol('connect')            the declaration of connect
 *   code.span('connect', 'onOpen')    connect and its siblings after it, up to onOpen (the next
 *                                     sibling of that name; omitted: the next sibling), with the comma
 *                                     and whitespace after the last of them, not the comments before onOpen
 *   code.members('connect', 'onOpen') the same without what follows the last of them (its trailing
 *                                     comma and comments; onOpen omitted: connect alone)
 *   code.through('connect', 'onClose') connect through its later sibling onClose, onClose included
 *   code.functions('a', 'b')          the names of the function declarations of span('a', 'b')
 *   code.findAs('LmMaster', ts.isInterfaceDeclaration)  the node, of the kind the guard checks
 *   code.body('lmPlayBlockReason')    the text inside the braces of its function body (of an if
 *                                     statement: of its block)
 *   code.block('_impS')               the text inside the braces of the block _impS is declared in
 * A name is: a function, class, interface, type, enum, method, accessor or property name; each
 * name a var/let/const statement declares; the target of an assignment statement ('window.lmHudBg',
 * 'LM.x.y'); a call statement as callee('first string argument') or callee()
 * ("window.addEventListener('online')"), and with two string arguments also as callee('a','b')
 * ("$(document).on('click','.btn')"); an if statement as if(condition); a switch case as
 * 'case 99' (its value). Their code is written with whitespace only between two word characters,
 * one space: "if(a&&typeof b==='function')".
 * A selector is a name after optional owner names, separated by '/': 'Settings/setFont' is the
 * setFont that has something named Settings among its ancestors. An object literal passed after the
 * first argument of a call is owned by that argument: window._lmMergeDescriptors(LM, { connect() {} })
 * gives 'LM/connect'. A leading '/' asks for exactly these owners ('/foo': a foo without owners).
 * A selector must match exactly one declaration; the error lists the candidates.
 * LM_AST_REFORMAT=1 parses a reformatted temporary copy of each source instead (halved indentation,
 * other spacing around function parentheses): anchorratchet.js --reformat runs the migrated tests so. */
type Node = tsApi.Node;
interface Entry {
    names: string[];
    node: Node;
    owners: string[];
}
interface SymbolSource {
    readonly text: string;
    readonly sf: tsApi.SourceFile;
    readonly ts: TsCompiler;
    find(sel: string): Node;
    findAs<T extends Node>(sel: string, is: (n: Node) => n is T): T;
    names(n: Node): string[];
    symbol(sel: string): string;
    span(from: string, to?: string): string;
    members(from: string, to?: string): string;
    through(from: string, last: string): string;
    functions(from: string, to?: string): string[];
    body(sel: string): string;
    block(sel: string): string;
}

/* the name of a property, method or accessor */
function propName(ts: TsCompiler, n: tsApi.PropertyName | undefined): string | null {
    if (!n) return null;
    if (ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isNumericLiteral(n) || ts.isPrivateIdentifier(n)) return n.text;
    return null;
}

/* the code of n with whitespace only between two word characters, one space ('typeof x', 'a&&b') */
function compact(sf: tsApi.SourceFile, n: Node): string {
    return slice(sf, n).replace(/\s+/g, ' ').replace(/ (?=\W)|(?<=\W) /g, '').trim();
}

function unparen(ts: TsCompiler, e: tsApi.Expression): tsApi.Expression {
    while (ts.isParenthesizedExpression(e)) e = e.expression;
    return e;
}

/* the names of an assignment or call statement (see above), none for other statements */
function statementNames(ts: TsCompiler, sf: tsApi.SourceFile, s: tsApi.ExpressionStatement): string[] {
    const e = unparen(ts, s.expression);
    if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        (ts.isIdentifier(e.left) || ts.isPropertyAccessExpression(e.left) || ts.isElementAccessExpression(e.left))) {
        return [compact(sf, e.left)];
    }
    if (ts.isCallExpression(e)) {
        const callee = compact(sf, e.expression);
        if (callee.length > 80) return [];
        const lit = (a: tsApi.Expression | undefined): string | null =>
            a && (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)) ? "'" + a.text + "'" : null;
        const first = lit(e.arguments[0]), second = first === null ? null : lit(e.arguments[1]);
        return [callee + '(' + (first || '') + ')'].concat(second === null ? [] : [callee + '(' + first + ',' + second + ')']);
    }
    return [];
}

/* the names a selector can give the node by (empty: not selectable) */
function selectable(ts: TsCompiler, sf: tsApi.SourceFile, n: Node): string[] {
    if ((ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n) || ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n) ||
        ts.isEnumDeclaration(n)) && n.name) return [n.name.text];
    if (ts.isMethodDeclaration(n) || ts.isGetAccessorDeclaration(n) || ts.isSetAccessorDeclaration(n) ||
        ts.isPropertyAssignment(n) || ts.isPropertyDeclaration(n) || ts.isShorthandPropertyAssignment(n)) {
        const p = propName(ts, n.name);
        return p === null ? [] : [p];
    }
    if (ts.isVariableStatement(n)) {
        return n.declarationList.declarations.map(d => ts.isIdentifier(d.name) ? d.name.text : '').filter(Boolean);
    }
    if (ts.isExpressionStatement(n)) return statementNames(ts, sf, n);
    if (ts.isIfStatement(n)) {
        const cond = compact(sf, n.expression);
        return cond.length <= 120 ? ['if(' + cond + ')'] : [];
    }
    if (ts.isCaseClause(n)) {
        const value = compact(sf, n.expression);
        return value.length <= 80 ? ['case ' + value] : [];
    }
    return [];
}

/* the owner label a node gives its descendants (null: none) */
function ownerLabel(ts: TsCompiler, sf: tsApi.SourceFile, n: Node): string | null {
    if (ts.isVariableStatement(n)) return null;
    if (ts.isVariableDeclaration(n)) return ts.isIdentifier(n.name) ? n.name.text : null;
    if ((ts.isFunctionExpression(n) || ts.isClassExpression(n)) && n.name) return n.name.text;
    if (ts.isObjectLiteralExpression(n) && n.parent && ts.isCallExpression(n.parent) &&
        n.parent.arguments.length > 1 && n.parent.arguments[0] !== n) {
        const first = compact(sf, n.parent.arguments[0]);
        return first.length <= 80 ? first : null;
    }
    const names = selectable(ts, sf, n);
    return names.length ? names[0] : null;
}

/* every selectable node of sf with the owner labels of its ancestors, outermost first */
function indexSymbols(ts: TsCompiler, sf: tsApi.SourceFile): Map<string, Entry[]> {
    const byName = new Map<string, Entry[]>();
    const owners: string[] = [];
    function visit(n: Node): void {
        const names = selectable(ts, sf, n);
        if (names.length) {
            const entry: Entry = { names, node: n, owners: owners.slice() };
            for (const name of names) {
                const list = byName.get(name);
                if (list) list.push(entry); else byName.set(name, [entry]);
            }
        }
        const label = ownerLabel(ts, sf, n);
        if (label !== null) owners.push(label);
        ts.forEachChild(n, visit);
        if (label !== null) owners.pop();
    }
    visit(sf);
    return byName;
}

/* 'a/b/c' -> ['a', 'b', 'c'], not splitting inside quotes or brackets */
function selectorParts(sel: string): string[] {
    const parts: string[] = [];
    let depth = 0, quote = '', cur = '';
    for (const ch of sel) {
        if (quote) { if (ch === quote) quote = ''; }
        else if (ch === "'" || ch === '"') quote = ch;
        else if (ch === '(' || ch === '[') depth++;
        else if (ch === ')' || ch === ']') depth--;
        else if (ch === '/' && depth === 0) { parts.push(cur); cur = ''; continue; }
        cur += ch;
    }
    parts.push(cur);
    return parts.map(p => p.trim());
}

/* owners holds want in order (not necessarily adjacent) */
function ownedBy(owners: readonly string[], want: readonly string[]): boolean {
    let i = 0;
    for (const o of owners) if (i < want.length && o === want[i]) i++;
    return i === want.length;
}

/* the nodes a node sits among (its parent's children, in order) */
function siblings(ts: TsCompiler, n: Node): Node[] {
    const out: Node[] = [];
    if (n.parent) ts.forEachChild(n.parent, c => { out.push(c); });
    return out;
}

/* the body block of a function-like declaration, of the function a statement holds or of an if statement */
function functionBody(ts: TsCompiler, n: Node): tsApi.Block | null {
    const fnBody = (e: Node | undefined): tsApi.Block | null => {
        if (!e) return null;
        const x = ts.isParenthesizedExpression(e) ? unparen(ts, e) : e;
        if ((ts.isFunctionExpression(x) || ts.isArrowFunction(x) || ts.isFunctionDeclaration(x) || ts.isMethodDeclaration(x) ||
            ts.isGetAccessorDeclaration(x) || ts.isSetAccessorDeclaration(x) || ts.isConstructorDeclaration(x)) &&
            x.body && ts.isBlock(x.body)) return x.body;
        return null;
    };
    const direct = fnBody(n);
    if (direct) return direct;
    if (ts.isIfStatement(n)) return ts.isBlock(n.thenStatement) ? n.thenStatement : null;
    if (ts.isPropertyAssignment(n) || ts.isPropertyDeclaration(n)) return fnBody(n.initializer);
    if (ts.isVariableStatement(n)) return fnBody(n.declarationList.declarations[0].initializer);
    if (ts.isExpressionStatement(n)) {
        const e = unparen(ts, n.expression);
        if (ts.isBinaryExpression(e)) return fnBody(e.right);
        if (ts.isCallExpression(e)) {
            for (let i = e.arguments.length - 1; i >= 0; i--) {
                const b = fnBody(e.arguments[i]);
                if (b) return b;
            }
            return fnBody(e.expression);
        }
    }
    return null;
}

/* LM_AST_REFORMAT=1: the source with other whitespace than the repository's, from a temporary copy
 * (os.tmpdir()/lm-source-ast-reformat/<sha1>.<ext>): every indentation halved, a space between a
 * name and its call or parameter parenthesis ('connect (t) {', 'foo (1)'), none after the function
 * keyword ('function() {'). Only whitespace between tokens changes (strings, templates, regular
 * expressions and comments keep their text), so the program is the same and every text anchor
 * that spells out indentation or such spacing no longer matches. */
const REFORMAT_VERSION = '1';
function reformatText(ts: TsCompiler, text: string, file: string): string {
    const sf = scanAst(ts, text, file);
    /* the tokens the scanner cannot read without the parser: regular expressions and templates */
    const opaque: Array<[number, number]> = [];
    (function visit(n: Node): void {
        if (n.kind === ts.SyntaxKind.RegularExpressionLiteral || n.kind === ts.SyntaxKind.NoSubstitutionTemplateLiteral ||
            n.kind === ts.SyntaxKind.TemplateExpression) {
            opaque.push([n.getStart(sf), n.end]);
            return;
        }
        ts.forEachChild(n, visit);
    })(sf);
    const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, sf.languageVariant, text);
    const out: string[] = [];
    let next = 0, prev = ts.SyntaxKind.Unknown, afterNewLine = false, pendingSpace = '';
    for (let kind = scanner.scan(); kind !== ts.SyntaxKind.EndOfFileToken; kind = scanner.scan()) {
        const start = scanner.getTokenStart();
        if (next < opaque.length && start >= opaque[next][0]) {
            const [a, b] = opaque[next++];
            out.push(pendingSpace, text.slice(a, b));
            pendingSpace = '';
            scanner.resetTokenState(b);
            prev = ts.SyntaxKind.StringLiteral;
            afterNewLine = false;
            continue;
        }
        const tok = scanner.getTokenText();
        if (kind === ts.SyntaxKind.WhitespaceTrivia) {
            pendingSpace = afterNewLine ? tok.slice(0, Math.floor(tok.length / 2)) : tok;
            continue;
        }
        if (kind === ts.SyntaxKind.OpenParenToken) {
            if (prev === ts.SyntaxKind.Identifier && !pendingSpace) pendingSpace = ' ';
            else if (prev === ts.SyntaxKind.FunctionKeyword) pendingSpace = '';
        }
        out.push(pendingSpace, tok);
        pendingSpace = '';
        afterNewLine = kind === ts.SyntaxKind.NewLineTrivia;
        if (kind !== ts.SyntaxKind.NewLineTrivia && kind !== ts.SyntaxKind.SingleLineCommentTrivia &&
            kind !== ts.SyntaxKind.MultiLineCommentTrivia) prev = kind;
    }
    out.push(pendingSpace);
    return out.join('');
}

function reformat(ts: TsCompiler, text: string, file: string): string {
    const ext = /\.[cm]?ts$/.test(file) ? '.ts' : '.js';
    const dir = path.join(os.tmpdir(), 'lm-source-ast-reformat');
    const copy = path.join(dir, crypto.createHash('sha1').update(REFORMAT_VERSION + ext + text).digest('hex') + ext);
    if (!fs.existsSync(copy)) {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(copy + '.' + process.pid, reformatText(ts, text, file));
        fs.renameSync(copy + '.' + process.pid, copy);
    }
    return fs.readFileSync(copy, 'utf8');
}

const symbolCache = new Map<string, SymbolSource>();

function symbols(source: string, file: string = 'source.js'): SymbolSource {
    const key = file + '\0' + source;
    const hit = symbolCache.get(key);
    if (hit) return hit;
    const ts = loadCompiler();
    const text = process.env.LM_AST_REFORMAT === '1' ? reformat(ts, source, file) : source;
    const sf = sourceAst(ts, text, file);
    let index: Map<string, Entry[]> | null = null;
    const entries = (name: string): Entry[] => (index || (index = indexSymbols(ts, sf))).get(name) || [];
    const line = (n: Node): number => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
    const find = (sel: string): Node => {
        const exact = sel.startsWith('/'), parts = selectorParts(exact ? sel.slice(1) : sel), name = parts.pop() || '';
        const hits = entries(name).filter(e => exact ? e.owners.join('\0') === parts.join('\0') : ownedBy(e.owners, parts));
        if (hits.length !== 1) {
            const list = (hits.length ? hits : entries(name)).slice(0, 8)
                .map(e => '\n  line ' + line(e.node) + ': ' + e.owners.concat(name).join('/')).join('');
            throw new Error(file + ": selector '" + sel + "' matches " + hits.length + ' declarations' + list);
        }
        return hits[0].node;
    };
    /* the node from selects and the sibling after it that ends the range */
    const range = (from: string, to?: string): [Node, Node] => {
        const a = find(from), sibs = siblings(ts, a);
        const rest = sibs.slice(sibs.indexOf(a) + 1);
        const b = to === undefined ? rest[0] : rest.find(n => selectable(ts, sf, n).indexOf(to) >= 0);
        if (!b) {
            throw new Error(file + ": span '" + from + "': no later sibling" + (to === undefined ? '' : " named '" + to + "'"));
        }
        return [a, b];
    };
    const api: SymbolSource = {
        text, sf, ts, find,
        names: (n: Node): string[] => selectable(ts, sf, n),
        findAs: <T extends Node>(sel: string, is: (n: Node) => n is T): T => {
            const n = find(sel);
            if (!is(n)) throw new Error(file + ": selector '" + sel + "' is a " + ts.SyntaxKind[n.kind]);
            return n;
        },
        symbol: (sel: string): string => slice(sf, find(sel)),
        span: (from: string, to?: string): string => {
            const [a, b] = range(from, to), sibs = siblings(ts, a);
            /* the separator after the last of them (comma, semicolon, whitespace), not the comments before b */
            let end = sibs[sibs.indexOf(b) - 1].end;
            while (end < b.getStart(sf) && /[\s,;]/.test(text[end])) end++;
            return text.slice(a.getStart(sf), end);
        },
        members: (from: string, to?: string): string => {
            if (to === undefined) return slice(sf, find(from));
            const [a, b] = range(from, to), sibs = siblings(ts, a);
            return text.slice(a.getStart(sf), sibs[sibs.indexOf(b) - 1].end);
        },
        through: (from: string, last: string): string => {
            const a = find(from), sibs = siblings(ts, a);
            const z = sibs.slice(sibs.indexOf(a)).find(n => selectable(ts, sf, n).indexOf(last) >= 0);
            if (!z) throw new Error(file + ": through '" + from + "': no sibling from it on named '" + last + "'");
            return text.slice(a.getStart(sf), z.end);
        },
        functions: (from: string, to?: string): string[] => {
            const [a, b] = range(from, to), sibs = siblings(ts, a);
            return sibs.slice(sibs.indexOf(a), sibs.indexOf(b))
                .map(n => ts.isFunctionDeclaration(n) && n.name ? n.name.text : '').filter(Boolean);
        },
        body: (sel: string): string => {
            const b = functionBody(ts, find(sel));
            if (!b) throw new Error(file + ": selector '" + sel + "' is not a function");
            return text.slice(b.getStart(sf) + 1, b.end - 1);
        },
        block: (sel: string): string => {
            const b = find(sel).parent;
            if (!b || !ts.isBlock(b)) throw new Error(file + ": selector '" + sel + "' is not in a block");
            return text.slice(b.getStart(sf) + 1, b.end - 1);
        }
    };
    symbolCache.set(key, api);
    return api;
}

const api = {
    loadCompiler, sourceAst, scanAst, all, unique, ident, prop, str,
    assignment, slice, functionSource, variableDecl, variableStatement, variableSource, symbols
};
export = api;
