/* The legacy translation globals ratchet of developers/tests/i18n.js (DUP-14): which browser TypeScript sources
 * still read the old Languageletter* / Premadeletter* / Externalletter* globals instead of lmT('<pack key>') /
 * data-i18n. Counted on the syntax tree, so comments and ordinary strings never count:
 *   - a bare identifier (Premadeletter12), not the name after a dot and not an object literal key;
 *   - window.X / globalThis.X and window['X'] / globalThis['X'];
 *   - the string argument of lmWinGet('X') / lmWinSet('X', ...), so a rewrite to the window accessors still counts.
 * LMexpress/utils/LanguagePackHandler.ts (the handler itself, ratcheted by its writes) and the monitor sources
 * (the owner's own work) are not scanned. */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import sourceAst = require('./source-ast');
import type tsApi = require('typescript');

type TsCompiler = typeof tsApi;

const LEGACY_GLOBAL = /^(?:Languageletter|Premadeletter|Externalletter)\w*$/;
const MONITOR = /^monitor\/|^lib\/lm-(?:public-)?monitor[-.]/;
const HANDLER = 'LMexpress/utils/LanguagePackHandler.ts';
const WIN_ACCESSORS = new Set(['lmWinGet', 'lmWinSet']);

const isWindow = (ts: TsCompiler, e: tsApi.Expression): boolean =>
    ts.isIdentifier(e) && (e.text === 'window' || e.text === 'globalThis');

function legacyReads(ts: TsCompiler, src: string, file: string): number {
    const sf = sourceAst.sourceAst(ts, src, file);
    let n = 0;
    const visit = (node: tsApi.Node): void => {
        const parent = node.parent;
        if (ts.isIdentifier(node) && LEGACY_GLOBAL.test(node.text)) {
            if (ts.isPropertyAccessExpression(parent) && parent.name === node) {
                if (isWindow(ts, parent.expression)) n++;
            } else if (!((ts.isPropertyAssignment(parent) || ts.isMethodDeclaration(parent) || ts.isPropertySignature(parent)
                || ts.isPropertyDeclaration(parent)) && parent.name === node)) n++;
        } else if (ts.isStringLiteralLike(node) && LEGACY_GLOBAL.test(node.text)) {
            if (ts.isElementAccessExpression(parent) && parent.argumentExpression === node && isWindow(ts, parent.expression)) n++;
            else if (ts.isCallExpression(parent) && parent.arguments[0] === node) {
                const callee = parent.expression;
                const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : '';
                if (WIN_ACCESSORS.has(name)) n++;
            }
        }
        ts.forEachChild(node, visit);
    };
    visit(sf);
    return n;
}

interface LegacyReaders { files: string[]; refs: number }

/* the browser TS sources of developers/typescript.sources.json (monitor and the handler excluded) that read the globals */
function legacyReaders(repo: string): LegacyReaders {
    const ts = sourceAst.loadCompiler();
    const manifestRaw: unknown = JSON.parse(fs.readFileSync(path.join(repo, 'developers', 'typescript.sources.json'), 'utf8'));
    const entries: unknown[] = manifestRaw && typeof manifestRaw === 'object' && 'sources' in manifestRaw && Array.isArray(manifestRaw.sources)
        ? manifestRaw.sources : [];
    const sources = new Set<string>();
    entries.forEach((e) => {
        if (e && typeof e === 'object' && 'source' in e && typeof e.source === 'string') sources.add(e.source);
    });
    const files: string[] = [];
    let refs = 0;
    Array.from(sources).sort().forEach((rel) => {
        if (MONITOR.test(rel) || rel === HANDLER) return;
        const n = legacyReads(ts, fs.readFileSync(path.join(repo, rel), 'utf8'), rel);
        if (n > 0) { files.push(rel); refs += n; }
    });
    return { files, refs };
}

/* The rule of the two lower-only keys: refs may never rise; files may never rise either, unless refs did not
 * rise (a pure split of a reader file into two modules): that passes with a warning. */
function readersVerdict(cur: { files: number; refs: number }, base: { files: number; refs: number }): 'ok' | 'split' | 'fail' {
    if (cur.refs > base.refs) return 'fail';
    if (cur.files > base.files) return 'split';
    return 'ok';
}

const api = { LEGACY_GLOBAL, legacyReads, legacyReaders, readersVerdict };
export = api;
