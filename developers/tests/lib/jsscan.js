/* A small one-pass JavaScript scanner for the structure tests (duplication.js, loadorder.js): no
 * parser and no dependency. It skips strings, template literals, comments and regex literals,
 * matches every brace that opens a function body to its closing brace and returns
 *   fns   [{ name, kind, top, line, start, end, iife }]  start/end: the body's braces.
 *         kind: decl (function x), global (window.x / LM.x = function), expr, arrow, method,
 *         lm (a method of an object given to window._lmMergeDescriptors; obj: that object's name
 *         as written, LM / application / core / drawRender...). top: a declaration,
 *         global or lm method outside any named function. iife: run where it is written
 *         ((function () { ... })(), !function () { ... }(), (() => { ... })()).
 *   code  the source with comments and the contents of strings and regex literals blanked
 *         (same length and line breaks, so offsets and lines stay valid). */
'use strict';
const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'with', 'return', 'function', 'typeof', 'else', 'do', 'try', 'finally', 'new', 'in', 'of', 'await', 'yield', 'delete', 'void']);
const RE_FUNC = /(?:([A-Za-z_$][\w$.]*)\s*[:=]\s*)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)?\s*\([^()]*(?:\([^()]*\)[^()]*)*\)\s*$/;
const RE_METHOD = /(?:^|[\s,{;])(?:async\s+|get\s+|set\s+|static\s+)?([A-Za-z_$][\w$]*)\s*\([^()]*(?:\([^()]*\)[^()]*)*\)\s*$/;
const RE_ARROW = /(?:([A-Za-z_$][\w$.]*)\s*[:=]\s*)?(?:async\s+)?(?:\([^()]*(?:\([^()]*\)[^()]*)*\)|[A-Za-z_$][\w$]*)\s*=>\s*$/;
const RE_MERGE = /_lmMergeDescriptors\s*\(\s*([\w$.]+)\s*,\s*$/;
/* the head of a function run where it is written: "(function (" or "!function (" or "(() =>"
 * not called as an argument (the "(" does not follow a name or a closing bracket) */
const RE_IIFE_HEAD = /(?:^|[^\w$\])\s]\s*|^\s*)(?:\(\s*|!\s*)(?:async\s+)?(?:function\b[^(]*\([^()]*\)|\([^()]*\)\s*=>)\s*$/;
const REGEX_BEFORE = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^', '']);

function scan(source) {
    const src = source.replace(/\r\n/g, '\n');
    const code = src.split('');
    const blank = (a, b) => { for (let k = a; k < b; k++) if (code[k] !== '\n') code[k] = ' '; };
    const fns = [], stack = [];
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
            const head = code.slice(Math.max(boundary, i - 400), i).join('');
            const parent = stack.length ? stack[stack.length - 1] : null;
            const named = stack.some((s) => s.fn && s.name);
            let f = null, m;
            if ((m = RE_FUNC.exec(head))) f = { name: m[2] || m[1] || '', kind: m[1] && /^(window|LM)\./.test(m[1]) ? 'global' : m[2] ? 'decl' : 'expr' };
            else if ((m = RE_ARROW.exec(head))) f = { name: m[1] || '', kind: 'arrow' };
            else if ((m = RE_METHOD.exec(head)) && !KEYWORDS.has(m[1])) f = { name: m[1], kind: parent && parent.merge ? 'lm' : 'method', obj: parent && parent.merge || undefined };
            const entry = { fn: !!f, merge: !f && (RE_MERGE.exec(head) || [])[1], start: i, line: line };
            if (f) {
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
                fns.push({ name: e.name, kind: e.kind, obj: e.obj, top: e.top, line: e.line, start: e.start, end: i, iife: iife });
            }
            boundary = i + 1; prev = '}';
            continue;
        }
        if (c === ';') boundary = i + 1;
        prev = /[\w$\])]/.test(c) ? 'a' : c;
    }
    return { src: src, code: code.join(''), fns: fns };
}

/* the code that runs when the file is loaded: the bodies of functions that are not run where
 * they are written (and everything inside them) blanked */
function loadTimeCode(res) {
    const out = res.code.split('');
    for (const f of res.fns) {
        if (f.iife) continue;
        for (let k = f.start + 1; k < f.end; k++) if (out[k] !== '\n') out[k] = ' ';
    }
    return out.join('');
}

module.exports = { scan, loadTimeCode };
