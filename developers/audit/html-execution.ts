/* Conservative inventory of executable HTML source sites (inline scripts, script dependencies, event
 * handlers, script URLs, srcdoc and constructs that need review) with exact offsets. A source inventory,
 * not a browser HTML parser, a sanitizer or a reachability proof (developers/audit/references.ts resolves
 * references); unknown constructs stay review items and scanned input is never evaluated. */
'use strict';

type ExecutionKind = 'inline-script' | 'script-src' | 'handler' | 'script-url' | 'srcdoc' | 'review';
interface ExecutionSite {
    kind: ExecutionKind;
    start: number;
    end: number;
    line: number;
    tag: string;
    attribute: string | null;
    context: 'document' | 'template-or-noscript';
    reason: string;
}
interface Attr { name: string; value: string; start: number; end: number }
interface OpenTag { name: string; attrs: Attr[]; end: number; complete: boolean }

const RAW = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'plaintext']);
const JS_TYPES = new Set(['', 'module', 'application/javascript', 'application/ecmascript',
    'text/javascript', 'text/ecmascript', 'text/jscript', 'text/livescript', 'application/x-javascript',
    'application/x-ecmascript', 'text/x-javascript', 'text/x-ecmascript']);
const URL_ATTRS = new Set(['href', 'src', 'xlink:href', 'action', 'formaction', 'data', 'background', 'poster', 'cite', 'longdesc']);

/* deliberately conservative; not a complete HTML entity decoder */
function decodeForDetection(v: string): string {
    return v.replace(/&#(?:x([0-9a-f]+)|(\d+));?/gi, (_m: string, hex: string | undefined, dec: string | undefined) => {
        const n = hex ? parseInt(hex, 16) : Number(dec);
        return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '�';
    }).replace(/&(colon|Tab|NewLine);/g, (_m: string, n: string) => n === 'colon' ? ':' : n === 'Tab' ? '\t' : '\n');
}
function readOpen(source: string, at: number): OpenTag | null {
    const m = /^<([a-z][\w:-]*)/i.exec(source.slice(at, at + 128));
    if (!m) return null;
    const name = m[1]!.toLowerCase(), attrs: Attr[] = [];
    let p = at + m[0].length;
    const ws = (): void => { while (p < source.length && /[\t\n\f\r ]/.test(source[p]!)) p++; };
    while (p < source.length) {
        ws();
        if (source[p] === '>') return { name, attrs, end: p + 1, complete: true };
        if (source[p] === '/' && source[p + 1] === '>') return { name, attrs, end: p + 2, complete: true };
        if (p >= source.length) break;
        const start = p;
        while (p < source.length && !/[\t\n\f\r />=]/.test(source[p]!)) p++;
        if (p === start) { p++; continue; }
        const attrName = source.slice(start, p).toLowerCase();
        ws();
        let value = '';
        if (source[p] === '=') {
            p++; ws();
            const quote = source[p];
            if (quote === '"' || quote === "'") {
                const end = source.indexOf(quote, p + 1);
                if (end < 0) return { name, attrs, end: source.length, complete: false };
                value = source.slice(p + 1, end); p = end + 1;
            } else {
                const begin = p;
                while (p < source.length && !/[\t\n\f\r >]/.test(source[p]!)) p++;
                value = source.slice(begin, p);
            }
        }
        attrs.push({ name: attrName, value, start, end: p });
    }
    return { name, attrs, end: source.length, complete: false };
}
function scriptType(tag: OpenTag): 'js' | 'data' | 'unknown' {
    const value = tag.attrs.find(a => a.name === 'type')?.value;
    if (value === undefined) {
        const language = tag.attrs.find(a => a.name === 'language')?.value;
        if (language && !/^(?:java|ecma)script(?:1\.[0-9]+)?$/i.test(language)) return 'unknown';
        return 'js';
    }
    const type = decodeForDetection(value).trim().toLowerCase();
    if (JS_TYPES.has(type) || /^text\/javascript1\.[0-9]+$/.test(type)) return 'js';
    if (['application/ld+json', 'application/json', 'importmap', 'speculationrules', 'text/plain'].includes(type)) return 'data';
    return 'unknown';
}
function scanHtmlExecution(source: string): ExecutionSite[] {
    const rows: ExecutionSite[] = [];
    const lines = [0];
    for (let i = 0; i < source.length; i++) if (source.charCodeAt(i) === 10) lines.push(i + 1);
    function lineAt(at: number): number {
        let lo = 0, hi = lines.length;
        while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (lines[mid]! <= at) lo = mid; else hi = mid; }
        return lo + 1;
    }
    let p = 0, templateDepth = 0, noscriptDepth = 0;
    function add(kind: ExecutionKind, start: number, end: number, tag: string, attribute: string | null, reason: string): void {
        rows.push({ kind, start, end, line: lineAt(start), tag, attribute,
            context: templateDepth || noscriptDepth ? 'template-or-noscript' : 'document', reason });
    }
    while (p < source.length) {
        const at = source.indexOf('<', p);
        if (at < 0) break;
        if (source.startsWith('<!--', at)) {
            const end = source.indexOf('-->', at + 4);
            if (end < 0) { add('review', at, source.length, 'comment', null, 'unterminated comment'); break; }
            if (/--!>|<!--/.test(source.slice(at + 4, end))) add('review', at, end + 3, 'comment', null, 'nonstandard comment delimiter');
            p = end + 3; continue;
        }
        if (/^<!\[CDATA\[/i.test(source.slice(at, at + 9))) {
            const end = source.indexOf(']]>', at + 9);
            add('review', at, end < 0 ? source.length : end + 3, 'cdata', null, 'foreign-content context requires review');
            p = end < 0 ? source.length : end + 3; continue;
        }
        const close = /^<\/([a-z][\w:-]*)\s*>/i.exec(source.slice(at, at + 128));
        if (close) {
            const n = close[1]!.toLowerCase();
            if (n === 'template') templateDepth = Math.max(0, templateDepth - 1);
            if (n === 'noscript') noscriptDepth = Math.max(0, noscriptDepth - 1);
            p = at + close[0].length; continue;
        }
        if (source[at + 1] === '!' || source[at + 1] === '?') {
            const end = source.indexOf('>', at + 2);
            if (end < 0) { add('review', at, source.length, 'declaration', null, 'unterminated declaration'); break; }
            p = end + 1; continue;
        }
        const tag = readOpen(source, at);
        if (!tag) { p = at + 1; continue; }
        p = tag.end;
        if (!tag.complete) { add('review', at, p, tag.name, null, 'unterminated start tag'); break; }
        if (tag.name === 'template') templateDepth++;
        if (tag.name === 'noscript') noscriptDepth++;
        const seen = new Set<string>();
        for (const a of tag.attrs) {
            if (seen.has(a.name)) add('review', a.start, a.end, tag.name, a.name, 'duplicate attribute');
            seen.add(a.name);
            const decoded = decodeForDetection(a.value);
            if (/^on[a-z][\w:-]*$/i.test(a.name) && a.value.trim()) add('handler', a.start, a.end, tag.name, a.name, 'script-valued event attribute');
            if (URL_ATTRS.has(a.name) && /^javascript:/i.test(decoded.replace(/[\0- ]/g, ''))) add('script-url', a.start, a.end, tag.name, a.name, 'script-valued URL');
            if (a.name === 'srcdoc' && a.value.trim()) add('srcdoc', a.start, a.end, tag.name, a.name, 'nested markup requires independent review');
            if (URL_ATTRS.has(a.name) && /^(?:data:text\/html|data:application\/xhtml\+xml)/i.test(decoded.trim())) add('review', a.start, a.end, tag.name, a.name, 'embedded HTML URL');
        }
        if (!RAW.has(tag.name)) continue;
        if (tag.name === 'plaintext') { add('review', at, source.length, tag.name, null, 'plaintext consumes remainder'); break; }
        const endRe = new RegExp('</' + tag.name + '(?=[\\t\\n\\f\\r />])[^>]*>', 'ig');
        endRe.lastIndex = p;
        const end = endRe.exec(source), bodyEnd = end ? end.index : source.length;
        if (tag.name === 'script') {
            const type = scriptType(tag), src = tag.attrs.find(a => a.name === 'src');
            const body = source.slice(p, bodyEnd);
            if (type === 'unknown') add('review', at, tag.end, tag.name, 'type', 'unrecognized script type or language');
            if (type !== 'data') {
                if (src) add('script-src', src.start, src.end, tag.name, 'src', 'external or local script dependency');
                if (body.trim()) add('inline-script', p, bodyEnd, tag.name, null, src ? 'inline body with src; review ignored/fallback code' : 'inline executable candidate');
                if (/<!--|<script\b/i.test(body)) add('review', p, bodyEnd, tag.name, null, 'script escaped-state or embedded markup requires review');
            } else if (src) add('review', src.start, src.end, tag.name, 'src', 'data script with src');
        }
        if (!end) { add('review', at, source.length, tag.name, null, 'unterminated raw-text element'); break; }
        p = endRe.lastIndex;
    }
    if (templateDepth || noscriptDepth) add('review', source.length, source.length, 'document', null, 'unclosed template or noscript context');
    return rows;
}

const api = { scanHtmlExecution };
Object.assign(module.exports, api);
export = api;
