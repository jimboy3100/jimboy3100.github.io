/* AST helpers for developer checks and structural source extractors.
 * Reuses the pinned TypeScript compiler from developers/package.json so tests
 * survive formatting changes in TypeScript-emitted JS without brittle slicing. */
'use strict';
const path = require('node:path');

const DEV = path.resolve(__dirname, '..', '..');
let cachedTs = null;

function loadCompiler() {
    if (cachedTs) return cachedTs;
    cachedTs = require(path.join(DEV, 'tools', 'build-typescript.js')).loadCompiler();
    return cachedTs;
}

function sourceAst(ts, text, file = 'actual.js') {
    const kind = file.endsWith('.ts') || file.endsWith('.d.ts') ? ts.ScriptKind.TS : ts.ScriptKind.JS;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
    if (sf.parseDiagnostics && sf.parseDiagnostics.length) {
        throw new Error(file + ': parse failure');
    }
    return sf;
}

function all(ts, root, predicate) {
    const hits = [];
    function visit(n) {
        if (predicate(n)) hits.push(n);
        ts.forEachChild(n, visit);
    }
    visit(root);
    return hits;
}

function unique(nodes, label) {
    if (nodes.length !== 1) {
        throw new Error(label + ': expected one AST match, got ' + nodes.length);
    }
    return nodes[0];
}

function ident(ts, n, name) {
    return !!n && ts.isIdentifier(n) && n.text === name;
}

function prop(ts, n, owner, name) {
    return !!n && ts.isPropertyAccessExpression(n) &&
        ident(ts, n.expression, owner) && n.name.text === name;
}

function str(ts, n, value) {
    return !!n && ts.isStringLiteral(n) && n.text === value;
}

function assignment(ts, n, owner, key) {
    return ts.isExpressionStatement(n) && ts.isBinaryExpression(n.expression) &&
        n.expression.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        prop(ts, n.expression.left, owner, key);
}

function slice(sf, n) {
    return sf.text.slice(n.getStart(sf), n.end);
}

function functionSource(ts, sf, name) {
    return slice(sf, unique(all(ts, sf, (n) => ts.isFunctionDeclaration(n) &&
        ident(ts, n.name, name)), 'function ' + name));
}

function variableDecl(ts, sf, name) {
    return unique(all(ts, sf, (n) => ts.isVariableDeclaration(n) &&
        ident(ts, n.name, name)), 'variable ' + name);
}

function variableStatement(ts, d, name) {
    if (!ts.isVariableDeclarationList(d.parent) ||
        d.parent.declarations.length !== 1 ||
        !ts.isVariableStatement(d.parent.parent)) {
        throw new Error('not standalone declaration: ' + name);
    }
    return d.parent.parent;
}

function variableSource(ts, sf, name) {
    return slice(sf, variableStatement(ts, variableDecl(ts, sf, name), name));
}

module.exports = {
    loadCompiler, sourceAst, all, unique, ident, prop, str,
    assignment, slice, functionSource, variableDecl, variableStatement, variableSource
};
