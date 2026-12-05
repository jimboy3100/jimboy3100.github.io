/* AST helpers for developer checks and structural source extractors.
 * Reuses the pinned TypeScript compiler from developers/package.json so tests
 * survive formatting changes in TypeScript-emitted JS without brittle slicing. */
'use strict';
import path = require('node:path');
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

const api = {
    loadCompiler, sourceAst, scanAst, all, unique, ident, prop, str,
    assignment, slice, functionSource, variableDecl, variableStatement, variableSource
};
export = api;
