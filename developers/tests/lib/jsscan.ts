/* A small one-pass JavaScript scanner for the structure tests (duplication.js, loadorder.js,
 * globals.js, boundaries.js, publicapi.js): no
 * parser and no dependency. It skips strings, template literals, comments and regex literals,
 * matches every brace that opens a function body to its closing brace and returns
 *   fns   [{ name, kind, top, line, start, end, iife }]  start/end: the body's braces.
 *         kind: decl (function x), global (window.x / LM.x = function), expr, arrow, method,
 *         lm (a method of an object given to window._lmMergeDescriptors, shorthand key() { or
 *         key: function / key: () => / "key": function; name: its key; obj: that object's name
 *         as written, LM / application / core / drawRender...). top: a declaration,
 *         global or lm method outside any named function. iife: run where it is written
 *         ((function () { ... })(), !function () { ... }(), (() => { ... })()).
 *   code  the source with comments and the contents of strings and regex literals blanked
 *         (same length and line breaks, so offsets and lines stay valid). */
'use strict';
import fs = require('fs');
import os = require('os');
import path = require('path');

interface ScannedFunction {
    name: string;
    kind: string;
    obj: string | undefined;
    top: boolean | undefined;
    line: number;
    start: number;
    end: number;
    iife: boolean;
}
interface ScanResult {
    src: string;
    code: string;
    fns: ScannedFunction[];
}
interface StackEntry {
    fn: boolean;
    merge: string | undefined;
    start: number;
    line: number;
    name?: string | undefined;
    kind?: string | undefined;
    obj?: string | undefined;
    top?: boolean | undefined;
    cand?: boolean | undefined;
}
interface FuncMatch {
    name: string;
    kind: string;
    obj?: string;
}

const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'with', 'return', 'function', 'typeof', 'else', 'do', 'try', 'finally', 'new', 'in', 'of', 'await', 'yield', 'delete', 'void']);
const RE_FUNC = /(?:([A-Za-z_$][\w$.]*)\s*([:=])\s*)?(?<![\w$])(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)?\s*\([^()]*(?:\([^()]*\)[^()]*)*\)\s*$/;
const RE_METHOD = /(?:^|[\s,{;])(?:async\s+|get\s+|set\s+|static\s+)?([A-Za-z_$][\w$]*)\s*\([^()]*(?:\([^()]*\)[^()]*)*\)\s*$/;
const RE_ARROW = /(?:([A-Za-z_$][\w$.]*)\s*([:=])\s*)?(?:async\s+)?(?:\([^()]*(?:\([^()]*\)[^()]*)*\)|[A-Za-z_$][\w$]*)\s*=>\s*$/;
/* a quoted key right before a function head ("key": function): read from the source, the code has it blanked */
const RE_QUOTED_KEY = /(['"])([A-Za-z_$][\w$]*)\1\s*:\s*$/;
const RE_MERGE = /_lmMergeDescriptors\s*\(\s*([\w$.]+)\s*,\s*$/;
/* the head of a function run where it is written: "(function (" or "!function (" or "(() =>"
 * not called as an argument (the "(" does not follow a name or a closing bracket) */
const RE_IIFE_HEAD = /(?:^|[^\w$\])\s]\s*|^\s*)(?:\(\s*|!\s*)(?:async\s+)?(?:function\b[^(]*\([^()]*\)|\([^()]*\)\s*=>)\s*$/;
/* the characters after which a / divides ([\w$\])]): the previous token is 'a' */
const WORD_END = new Uint8Array(65536);
for (const ch of '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_$])') WORD_END[ch.charCodeAt(0)] = 1;
if (os.endianness() !== 'LE') throw new Error('jsscan: the code buffer is read as UTF-16LE, this platform is big-endian');
const REGEX_BEFORE = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^', '']);

function scan(source: string): ScanResult {
    const src = source.replace(/\r\n/g, '\n');
    /* the code as UTF-16 units (blanking writes a space, 32, keeps a line break, 10), read back as
     * text through a Buffer over the same memory (UTF-16LE: the units are little-endian on every
     * platform Node runs the tests on, checked when this module loads) */
    const code = new Uint16Array(src.length);
    for (let k = 0; k < src.length; k++) code[k] = src.charCodeAt(k);
    const bytes = Buffer.from(code.buffer, code.byteOffset, code.byteLength);
    const text = (a: number, b: number): string => bytes.toString('utf16le', a * 2, b * 2);
    const blank = (a: number, b: number): void => { for (let k = a; k < b; k++) if (code[k] !== 10) code[k] = 32; };
    const fns: ScannedFunction[] = [], stack: StackEntry[] = [];
    let line = 1, prev = '', boundary = 0;
    for (let i = 0; i < src.length; i++) {
        const c = src[i];
        if (c === '\n') { line++; continue; }
        if (c === ' ' || c === '\t' || c === '\r') continue;
        if (c === '/' && src[i + 1] === '/') { const j = src.indexOf('\n', i); const e = j < 0 ? src.length : j; blank(i, e); i = e - 1; continue; }
        if (c === '/' && src[i + 1] === '*') {
            const j = src.indexOf('*/', i + 2); const e = j < 0 ? src.length : j + 2;
            for (let k = i; k < e; k++) if (src[k] === '\n') line++;
            blank(i, e); i = e - 1; continue;
        }
        if (c === "'" || c === '"' || c === '`') {
            let k = i + 1;
            for (; k < src.length && src[k] !== c; k++) { if (src[k] === '\\') k++; else if (src[k] === '\n') { line++; if (c !== '`') break; } }
            blank(i + 1, k); i = k; prev = 'a'; continue;
        }
        if (c === '/' && REGEX_BEFORE.has(prev)) {
            let k = i + 1, cls = false;
            for (; k < src.length && src[k] !== '\n'; k++) {
                if (src[k] === '\\') { k++; continue; }
                if (src[k] === '[') cls = true; else if (src[k] === ']') cls = false; else if (src[k] === '/' && !cls) break;
            }
            if (src[k] === '/') { blank(i + 1, k); i = k; prev = 'a'; continue; }
        }
        if (c === '{') {
            const head = text(Math.max(boundary, i - 400), i);
            const parent = stack.length ? stack[stack.length - 1] : null;
            const named = stack.some((s) => s.fn && s.name);
            const merge = parent && parent.merge || undefined;
            let f: FuncMatch | null = null, m: RegExpExecArray | null = null;
            /* a member of an object given to _lmMergeDescriptors written as key: function / key: () =>
             * ("key": function too) is merged as the shorthand key() { is: kind lm, named by its key */
            const key = (mm: RegExpExecArray): string | undefined => mm[2] === ':' ? mm[1] : !mm[1] ? (RE_QUOTED_KEY.exec(src.slice(Math.max(boundary, i - 400), i).slice(0, mm.index)) || [])[2] : undefined;
            if ((m = RE_FUNC.exec(head))) {
                const k = merge && key(m);
                f = k ? { name: k, kind: 'lm', obj: merge } : { name: m[3] || m[1] || '', kind: m[1] && /^(window|LM)\./.test(m[1]) ? 'global' : m[3] ? 'decl' : 'expr' };
            } else if ((m = RE_ARROW.exec(head))) {
                const k = merge && key(m);
                f = k ? { name: k, kind: 'lm', obj: merge } : { name: m[1] || '', kind: 'arrow' };
            } else if ((m = RE_METHOD.exec(head)) && !KEYWORDS.has(m[1])) f = merge ? { name: m[1], kind: 'lm', obj: merge } : { name: m[1], kind: 'method' };
            const entry: StackEntry = { fn: !!f, merge: !f ? (RE_MERGE.exec(head) || [])[1] : undefined, start: i, line: line };
            if (f && m) {
                Object.assign(entry, f);
                entry.top = !named && (f.kind === 'decl' || f.kind === 'global' || f.kind === 'lm');
                entry.cand = (f.kind === 'expr' || f.kind === 'arrow') && !m[1] && RE_IIFE_HEAD.test(head);
            }
            stack.push(entry);
            boundary = i + 1; prev = '{';
            continue;
        }
        if (c === '}') {
            const e = stack.pop();
            if (e && e.fn) {
                const iife = !!e.cand && /^\s*(?:\)\s*)?(?:\(|\.call\s*\(|\.apply\s*\()/.test(src.slice(i + 1, i + 40));
                fns.push({ name: e.name || '', kind: e.kind || '', obj: e.obj, top: e.top, line: e.line, start: e.start, end: i, iife: iife });
            }
            boundary = i + 1; prev = '}';
            continue;
        }
        if (c === ';') boundary = i + 1;
        prev = WORD_END[src.charCodeAt(i)] ? 'a' : c;
    }
    return { src: src, code: text(0, code.length), fns: fns };
}

/* the code that runs when the file is loaded: the bodies of functions that are not run where
 * they are written (and everything inside them) blanked */
function loadTimeCode(res: ScanResult): string {
    const out = res.code.split('');
    for (const f of res.fns) {
        if (f.iife) continue;
        for (let k = f.start + 1; k < f.end; k++) if (out[k] !== '\n') out[k] = ' ';
    }
    return out.join('');
}

/* the file scope: the code with the bodies of all functions blanked (their braces stay) */
function fileScopeCode(res: ScanResult): string {
    const out = res.code.split('');
    for (const f of res.fns) for (let k = f.start + 1; k < f.end; k++) if (out[k] !== '\n') out[k] = ' ';
    return out.join('');
}

const ID = '[A-Za-z_$][\\w$]*';
/* the names a classic script declares at its top level (top: fileScopeCode): var / let / const /
 * function / class at the start of a statement, with every name of a "var a = 1, b = 2" list; let /
 * const / class only outside blocks (they are block scoped). [{ name, index }] */
function topDeclarations(top: string): { name: string; index: number }[] {
    const out: { name: string; index: number }[] = [];
    const stmt = (i: number): boolean => { let k = i - 1; while (k >= 0 && (top[k] === ' ' || top[k] === '\n' || top[k] === '\t')) k--; return k < 0 || top[k] === ';' || top[k] === '{' || top[k] === '}'; };
    const depthAt = new Int32Array(top.length + 1);
    for (let i = 0, d = 0; i < top.length; i++) { if (top[i] === '{') d++; else if (top[i] === '}') d--; depthAt[i] = d; }
    for (const m of top.matchAll(new RegExp('\\b(var|let|const|function|class)\\s+(' + ID + ')', 'g'))) {
        const idx = m.index ?? 0;
        if (!stmt(idx) || (m[1] !== 'var' && m[1] !== 'function' && depthAt[idx] > 0)) continue;
        out.push({ name: m[2], index: idx + m[0].length - m[2].length });
        if (m[1] === 'function' || m[1] === 'class') continue;
        /* the further names of the list: after a comma outside brackets, up to the statement's end
         * (a ; or a line break that does not continue the expression) */
        let d = 0, nameNext = false;
        for (let k = idx + m[0].length; k < top.length; k++) {
            const c = top[k];
            if (c === '(' || c === '[' || c === '{') d++;
            else if (c === ')' || c === ']' || c === '}') { if (--d < 0) break; }
            else if (d === 0 && c === ';') break;
            else if (d === 0 && c === ',') nameNext = true;
            else if (d === 0 && c === '\n' && !nameNext && !/[,=+\-*/&|?:.(]\s*$/.test(top.slice(Math.max(0, k - 40), k)) && !/^\s*[,=+\-*/&|?:.]/.test(top.slice(k + 1, k + 40))) break;
            else if (nameNext && c !== ' ' && c !== '\t' && c !== '\n' && c !== '\r') {
                nameNext = false;
                const n = new RegExp('^' + ID).exec(top.slice(k, k + 80));
                if (n) { out.push({ name: n[0], index: k }); k += n[0].length - 1; }
            }
        }
    }
    return out;
}

/* the window.X a file assigns anywhere (also inside functions): window.X = (also ||= &&= ??= and the
 * chain window.a = window.b = ...; also through an alias: var W = window; W.X =), window['X'] =,
 * Object.defineProperty(window, 'X', ...) and the copy loop window[k] = obj[k] (or window.lmWinSet(k,
 * obj[k])) of an object literal of the file (var obj = { a: ..., 'b': ... }: its keys). Not counted: window.X.y = (a property of a
 * global), names built at run time, browser properties of window (on* handlers, location, name,
 * status, opener). [{ name, index }] */
const BROWSER_PROPS = /^(?:on[a-z]+|location|name|status|opener)$/;
function windowAssignments(res: ScanResult): { name: string; index: number }[] {
    const out: { name: string; index: number }[] = [], code = res.code, src = res.src, isId = new RegExp('^' + ID + '$');
    const push = (name: string, index: number): void => { if (isId.test(name) && !BROWSER_PROPS.test(name)) out.push({ name, index }); };
    const quoted = (q: number): string => src.slice(q + 1, src.indexOf(src[q], q + 1));
    const aliases = ['window'];
    for (const m of code.matchAll(new RegExp('(?:\\b(?:var|let|const)|,)\\s*(' + ID + ')\\s*=\\s*window\\s*(?=[,;\\n)])', 'g'))) if (aliases.indexOf(m[1]) === -1) aliases.push(m[1]);
    const W = '(?:' + aliases.map((a) => a.replace(/\$/g, '\\$')).join('|') + ')';
    for (const m of code.matchAll(new RegExp('(?:^|[^.\\w$])' + W + '\\.(' + ID + ')\\s*(?:=(?![=>])|\\|\\|=|&&=|\\?\\?=)', 'g'))) push(m[1], (m.index ?? 0) + m[0].length - m[0].slice(m[0].indexOf('.') + 1).length);
    for (const m of code.matchAll(new RegExp('(?:^|[^.\\w$])' + W + '\\s*\\[\\s*([\'"])[^\'"\\n]*\\1\\s*\\]\\s*=(?![=>])', 'g'))) { const q = (m.index ?? 0) + m[0].indexOf(m[1]); push(quoted(q), q + 1); }
    for (const m of code.matchAll(new RegExp('\\bObject\\.defineProperty\\s*\\(\\s*' + W + '\\s*,\\s*([\'"])[^\'"\\n]*\\1', 'g'))) { const q = (m.index ?? 0) + m[0].indexOf(m[1], m[0].indexOf(',')); push(quoted(q), q + 1); }
    const copyLoops = [...code.matchAll(new RegExp('(?:^|[^.\\w$])' + W + '\\s*\\[\\s*(' + ID + ')\\s*\\]\\s*=(?![=>])\\s*(' + ID + ')\\s*\\[\\s*\\1\\s*\\]', 'g')),
        /* the same loop through the dynamic page-global setter (utils/_namespace.js): window.lmWinSet(k, obj[k]) */
        ...code.matchAll(new RegExp('(?:^|[^.\\w$])' + W + '\\s*\\.\\s*lmWinSet\\s*\\(\\s*(' + ID + ')\\s*,\\s*(' + ID + ')\\s*\\[\\s*\\1\\s*\\]\\s*\\)', 'g'))];
    for (const m of copyLoops) {
        const lit = new RegExp('\\b(?:var|let|const)\\s+' + m[2].replace(/\$/g, '\\$') + '\\s*=\\s*\\{').exec(code);
        if (!lit) continue;
        /* the keys at the literal's own level: after its { or a comma, a name or a quoted string */
        let d = 0, keyNext = true;
        for (let k = lit.index + lit[0].length; k < code.length; k++) {
            const c = code[k];
            if (c === '{' || c === '(' || c === '[') d++;
            else if (c === '}' || c === ')' || c === ']') { if (--d < 0) break; }
            else if (d === 0 && c === ',') keyNext = true;
            else if (keyNext && c !== ' ' && c !== '\t' && c !== '\n' && c !== '\r') {
                keyNext = false;
                if (c === "'" || c === '"') { push(quoted(k), k + 1); continue; }
                const n = new RegExp('^' + ID).exec(code.slice(k, k + 80));
                if (n) { push(n[0], k); k += n[0].length - 1; }
            }
        }
    }
    return out;
}

/* the 1-based line of an offset (the line starts of the last text are kept) */
let lastText: string | null = null, lastStarts: number[] | null = null;
function lineAt(text: string, index: number): number {
    if (text !== lastText || !lastStarts) {
        lastText = text;
        lastStarts = [0];
        for (let k = text.indexOf('\n'); k !== -1; k = text.indexOf('\n', k + 1)) lastStarts.push(k + 1);
    }
    let lo = 0, hi = lastStarts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lastStarts[mid] <= index) lo = mid; else hi = mid - 1; }
    return lo + 1;
}

/* the .js files under dir (relative to root, '/' separated, sorted); skip: a RegExp of the relative
 * paths left out */
function listJs(root: string, dir: string, skip?: RegExp, out?: string[]): string[] {
    const top = !out;
    const acc = out || [];
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
        const rel = dir + '/' + e.name;
        if (e.isDirectory()) listJs(root, rel, skip, acc);
        else if (e.name.endsWith('.js') && !(skip && skip.test(rel))) acc.push(rel);
    }
    return top ? acc.sort() : acc;
}

const api = { scan, loadTimeCode, fileScopeCode, topDeclarations, windowAssignments, lineAt, listJs };
export = api;
