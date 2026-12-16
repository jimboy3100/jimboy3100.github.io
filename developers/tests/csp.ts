/* Content Security Policy of the static site pages and the inline-handler ratchet (SEC-05).
 * - Each page of PAGES (pages that need no third-party code) carries, in <head> and before any script, one
 *   <meta http-equiv="Content-Security-Policy"> with object-src 'none', base-uri 'none' (or 'self') and a
 *   script-src that allows exactly the scripts developers/audit/html-execution.js finds on the page: 'self' for a
 *   relative src, the origin of an absolute one, the sha256 of each inline script (CR LF read as LF, as the HTML
 *   parser does), and for lib/lm-i18n.js the hosts it loads its language packs from (HOSTS of
 *   developers/i18n/runtime.ts), and for lib/lm-web-analytics.js the origin of the Cloudflare beacon it adds
 *   (BEACON of lib/lm-web-analytics.ts, #260). Nothing more: a source no script needs, 'unsafe-inline', 'unsafe-eval', a
 *   wildcard or a scheme fails. Each page also has one <meta name="referrer"> with the policy PAGES names, and no
 *   inline event handler or javascript: URL (its policy would block them: listeners instead). No first-party script URL
 *   of these pages carries a ?v= version query (owner rule 2026-12-16).
 * - Every tracked page outside quarantine/ and monitor/ has at most the inline event handler and javascript: URL
 *   sites of fixtures/csp-baseline.json (a page not listed has none); --update only lowers it.
 * A self-test first proves that a missing or late policy, a missing object-src or base-uri, an unsafe or extra
 * source, a script the policy does not allow, an edited inline script, a handler, a javascript: URL and a wrong
 * referrer policy and a first-party script with ?v= fail, and that --update refuses a raised count or a new page.
 * node developers/tests/csp.js [--update] */
'use strict';
import cp = require('node:child_process');
import crypto = require('node:crypto');
import fs = require('node:fs');
import path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const BASELINE = 'developers/tests/fixtures/csp-baseline.json';
const I18N_RUNTIME = 'developers/i18n/runtime.ts';
/* #260 WA-01: lib/lm-web-analytics.js adds Cloudflare's beacon script (its BEACON) to the page */
const WEB_ANALYTICS = 'lib/lm-web-analytics.ts';
const SKIPPED = /^(?:quarantine|monitor)\//;
/* the pages with a policy, and the referrer policy of each */
const PAGES: Readonly<Record<string, string>> = {
    /* its address carries the one-time Discord code */
    'Lc/auth/discord/relay.html': 'no-referrer',
    'privacy.html': 'strict-origin-when-cross-origin',
    'terms.html': 'strict-origin-when-cross-origin',
    'faq.html': 'strict-origin-when-cross-origin',
    'features.html': 'strict-origin-when-cross-origin',
    'changelog.html': 'strict-origin-when-cross-origin',
    'compare.html': 'strict-origin-when-cross-origin',
    /* #261 Save Agar.io campaign page */
    'extras/nobots.html': 'strict-origin-when-cross-origin',
    '404.html': 'strict-origin-when-cross-origin',
    /* #246 Legend Voice: an invitation link (#join=) names a room */
    'voice/index.html': 'no-referrer'
};
/* the counted site kinds of html-execution */
const KINDS = ['handler', 'script-url'] as const;
type Kind = typeof KINDS[number];
type PageCounts = Partial<Record<Kind, number>>;
type Counts = Record<string, PageCounts>;
interface Site { kind: string; start: number; end: number; line: number }
interface Meta { start: number; attrs: Record<string, string> }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const lf = (s: string): string => s.replace(/\r\n?/g, '\n');
const read = (rel: string): string => lf(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
/* the CSP hash source of an inline script's text */
const hashSource = (text: string): string => "'sha256-" + crypto.createHash('sha256').update(text, 'utf8').digest('base64') + "'";

/* ---- the scanner (developers/audit/html-execution.js) ---- */
const scanner: unknown = require('../audit/html-execution.js');
function toSite(row: unknown): Site {
    if (isObj(row) && typeof row['kind'] === 'string' && typeof row['start'] === 'number' && typeof row['end'] === 'number' && typeof row['line'] === 'number') {
        return { kind: row['kind'], start: row['start'], end: row['end'], line: row['line'] };
    }
    throw new Error('developers/audit/html-execution.js returned an unexpected row');
}
function scan(html: string): Site[] {
    const fn: unknown = isObj(scanner) ? scanner['scanHtmlExecution'] : undefined;
    if (typeof fn !== 'function') throw new Error('developers/audit/html-execution.js exports no scanHtmlExecution');
    const rows: unknown = fn(html);
    if (!Array.isArray(rows)) throw new Error('scanHtmlExecution did not return a list');
    return rows.map(toSite);
}

/* ---- the policy a page needs ---- */
/* the hosts lib/lm-i18n.js loads its language packs from (HOSTS of developers/i18n/runtime.ts) as sources */
function i18nSources(runtime: string): string[] {
    const m = /var HOSTS = \[([^\]]*)\];/.exec(runtime);
    if (!m || !m[1]) throw new Error(I18N_RUNTIME + ': no HOSTS list');
    return (m[1].match(/'[^']*'/g) || []).map((q) => {
        const u = new URL(q.slice(1, -1));
        return u.pathname === '/' ? u.origin : u.origin + u.pathname;
    });
}
function attrText(html: string, s: Site): string {
    const m = /^[^=]*=\s*(?:"([^"]*)"|'([^']*)'|(\S*))/.exec(html.slice(s.start, s.end));
    return m ? (m[1] ?? m[2] ?? m[3] ?? '').replace(/&amp;/g, '&').trim() : '';
}
/* the origin of the beacon script lib/lm-web-analytics.js adds (its BEACON) */
let beaconCache = '';
function beaconOrigin(): string {
    if (beaconCache) return beaconCache;
    const m = /var BEACON = '(https:\/\/[^']+)';/.exec(read(WEB_ANALYTICS));
    if (!m || !m[1]) throw new Error(WEB_ANALYTICS + ': no BEACON');
    beaconCache = new URL(m[1]).origin;
    return beaconCache;
}
/* the script-src sources the page's scripts need, each with the reason */
function neededSources(html: string, sites: readonly Site[], i18n: readonly string[]): Map<string, string> {
    const need = new Map<string, string>();
    for (const s of sites) {
        if (s.kind === 'inline-script') need.set(hashSource(html.slice(s.start, s.end)), 'the inline script of line ' + s.line);
        if (s.kind !== 'script-src') continue;
        const src = attrText(html, s);
        const absolute = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(src);
        const url = new URL(src, 'https://page.invalid/dir/page.html');
        need.set(absolute ? url.origin : "'self'", src + ' (line ' + s.line + ')');
        if (/\/lib\/lm-i18n\.js$/.test(url.pathname)) for (const h of i18n) need.set(h, 'the language packs of ' + src);
        if (/\/lib\/lm-web-analytics\.js$/.test(url.pathname)) need.set(beaconOrigin(), 'the Cloudflare Web Analytics beacon that ' + src + ' adds');
    }
    return need;
}

/* ---- the meta elements of <head> ---- */
/* comments and the text of script, style and noscript elements blanked (offsets kept) */
function blankRaw(html: string): string {
    const blank = (m: string): string => m.replace(/[^\n]/g, ' ');
    return html.replace(/<!--[\s\S]*?-->/g, blank)
        .replace(/(<(script|style|noscript|template)\b[^>]*>)([\s\S]*?)(<\/\2\s*>)/gi, (_m: string, open: string, _n: string, body: string, close: string) => open + blank(body) + close);
}
function headMetas(html: string): { metas: Meta[]; headEnd: number } {
    const text = blankRaw(html);
    const end = text.search(/<\/head\b|<body\b/i);
    const headEnd = end < 0 ? text.length : end;
    const metas: Meta[] = [];
    const tag = /<meta\b([^>]*)>/gi;
    let m: RegExpExecArray | null;
    while ((m = tag.exec(text)) && m.index < headEnd) {
        const attrs: Record<string, string> = {};
        const attr = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
        let a: RegExpExecArray | null;
        while ((a = attr.exec(m[1] || ''))) attrs[(a[1] || '').toLowerCase()] = (a[2] ?? a[3] ?? a[4] ?? '').replace(/&amp;/g, '&');
        metas.push({ start: m.index, attrs });
    }
    return { metas, headEnd };
}
function parsePolicy(text: string): { directives: Map<string, string[]>; problems: string[] } {
    const directives = new Map<string, string[]>(), problems: string[] = [];
    for (const part of text.split(';')) {
        const words = part.trim().split(/\s+/).filter(Boolean);
        const name = (words.shift() || '').toLowerCase();
        if (!name) continue;
        if (directives.has(name)) problems.push('directive ' + name + ' twice (the browser ignores the second)');
        else directives.set(name, words);
    }
    return { directives, problems };
}

/* ---- one page: its policy, referrer policy, handlers and script URLs ---- */
function checkPage(page: string, source: string, referrer: string, i18n: readonly string[]): string[] {
    const out: string[] = [];
    const html = lf(source);
    const sites = scan(html);
    const { metas, headEnd } = headMetas(html);
    const csp = metas.filter((m) => (m.attrs['http-equiv'] || '').toLowerCase() === 'content-security-policy');
    const firstScript = sites.reduce((at, s) => (s.kind === 'review' ? at : Math.min(at, s.start)), html.length);
    if (csp.length !== 1) out.push(page + ': ' + csp.length + ' Content-Security-Policy meta elements in <head> (one is needed)');
    const meta = csp[0];
    if (meta) {
        if (meta.start > firstScript || meta.start > headEnd) out.push(page + ': the Content-Security-Policy meta comes after the first script: it must come before it, in <head>');
        const { directives, problems } = parsePolicy(meta.attrs['content'] || '');
        out.push(...problems.map((p) => page + ': ' + p));
        const words = (name: string): string => (directives.get(name) || []).join(' ');
        if (words('object-src') !== "'none'") out.push(page + ": object-src must be 'none' (is " + (words('object-src') || 'missing') + ')');
        if (!/^'(?:none|self)'$/.test(words('base-uri'))) out.push(page + ": base-uri must be 'none' or 'self' (is " + (words('base-uri') || 'missing') + ')');
        for (const name of ['frame-ancestors', 'report-uri', 'sandbox']) if (directives.has(name)) out.push(page + ': ' + name + ' has no effect in a meta policy');
        const allowed = directives.get('script-src');
        if (!allowed) out.push(page + ': no script-src');
        else {
            const need = neededSources(html, sites, i18n);
            for (const [source, why] of need) if (allowed.indexOf(source) < 0) out.push(page + ': script-src does not allow ' + source + ', needed by ' + why);
            for (const source of allowed) if (!need.has(source)) out.push(page + ': script-src allows ' + source + ', which no script of the page needs');
        }
    }
    /* no first-party script URL carries a ?v= version query (owner rule 2026-12-16) */
    for (const s of sites) {
        if (s.kind !== 'script-src') continue;
        const src = attrText(html, s);
        const firstParty = !/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(src) || /^(?:https?:)?\/\/(?:www\.)?(?:legendmod\.ml|jimboy3100\.github\.io)\//i.test(src);
        if (firstParty && /[?&]v=/.test(src)) out.push(page + ': ' + src + ' (line ' + s.line + ') carries a ?v= version query: first-party URLs are plain');
    }
    const refs = metas.filter((m) => (m.attrs['name'] || '').toLowerCase() === 'referrer');
    const got = refs.map((m) => (m.attrs['content'] || '').trim().toLowerCase()).join(', ');
    if (refs.length !== 1 || got !== referrer) out.push(page + ': needs one <meta name="referrer" content="' + referrer + '"> in <head> (has ' + (got || 'none') + ')');
    for (const s of sites) {
        if (s.kind === 'handler' || s.kind === 'script-url') out.push(page + ':' + s.line + ': ' + (s.kind === 'handler' ? 'inline event handler' : 'javascript: URL') + ' (its policy blocks it: add a listener)');
    }
    return out;
}

/* ---- the handler and script URL ratchet ---- */
function countPage(html: string): PageCounts {
    const c: PageCounts = {};
    for (const s of scan(html)) for (const k of KINDS) if (s.kind === k) c[k] = (c[k] || 0) + 1;
    return c;
}
function parseBaseline(raw: unknown): Counts {
    const pages = isObj(raw) ? raw['pages'] : undefined;
    if (!isObj(pages)) throw new Error(BASELINE + ': no "pages" object');
    const out: Counts = {};
    for (const [page, row] of Object.entries(pages)) {
        if (/^(?:\/|[A-Za-z]:)|(?:^|\/)\.\.(?:\/|$)|\\/.test(page)) throw new Error(BASELINE + ': ' + page + ' is not a repository path');
        if (!isObj(row)) throw new Error(BASELINE + ': ' + page + ' is not an object');
        const counts: PageCounts = {};
        for (const [kind, n] of Object.entries(row)) {
            const k = KINDS.find((x) => x === kind);
            if (!k) throw new Error(BASELINE + ': ' + page + ' counts ' + kind + ' (only ' + KINDS.join(', ') + ')');
            if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) throw new Error(BASELINE + ': ' + page + ' ' + kind + ' is ' + JSON.stringify(n) + ' (a positive whole number)');
            counts[k] = n;
        }
        out[page] = counts;
    }
    return out;
}
/* each page and kind above its baseline count (a page not listed has 0), and each below it */
function compare(now: Counts, base: Counts): { over: string[]; under: string[] } {
    const over: string[] = [], under: string[] = [];
    const pages = Array.from(new Set(Object.keys(now).concat(Object.keys(base)))).sort();
    for (const page of pages) {
        for (const k of KINDS) {
            const n = (now[page] || {})[k] || 0, b = (base[page] || {})[k] || 0;
            if (n > b) over.push(page + ': ' + n + ' ' + k + ' (baseline ' + b + ')');
            else if (n < b) under.push(page + ': ' + n + ' ' + k + ' (baseline ' + b + ')');
        }
    }
    return { over, under };
}
/* --update: today's counts of the pages already listed; a raised count or a new page is refused */
function lowered(now: Counts, base: Counts): Counts {
    const over = compare(now, base).over;
    if (over.length) throw new Error('csp baseline: cannot raise\n' + over.join('\n'));
    const out: Counts = {};
    for (const page of Object.keys(base).sort()) {
        const row: PageCounts = {};
        for (const k of KINDS) { const n = (now[page] || {})[k]; if (n) row[k] = n; }
        if (Object.keys(row).length) out[page] = row;
    }
    return out;
}
function trackedPages(): string[] {
    return cp.execFileSync('git', ['ls-files', '-z', '--', '*.html', '*.htm'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 })
        .split('\0').filter((f) => f && !SKIPPED.test(f) && fs.existsSync(path.join(ROOT, f))).sort();
}

/* ---- self-test ---- */
function selfTest(i18n: readonly string[]): string[] {
    const errors: string[] = [];
    if (hashSource('var inline = 1;') !== "'sha256-B2yPHKaXnvFWtRChIbabYmUBFZdVfKKXHbWtWidDVF8='") errors.push('the sha256 source of an inline script differs from the CSP example');
    const inline = 'var ok = 1;';
    const policy = "object-src 'none'; base-uri 'none'; script-src 'self' https://www.legendmod.ml " + i18n.join(' ') + ' ' + hashSource(inline);
    const page = (opts: { policy?: string | null; referrer?: string | null; body?: string; head?: string; late?: boolean; code?: string }): string => {
        const meta = opts.policy === null ? '' : '<meta http-equiv="Content-Security-Policy" content="' + (opts.policy ?? policy) + '">';
        const ref = opts.referrer === null ? '' : '<meta name="referrer" content="' + (opts.referrer ?? 'strict-origin-when-cross-origin') + '">';
        const scripts = '<script src="https://www.legendmod.ml/lib/lm-i18n.js"></script><script src="/lib/lm-public-site.js" defer></script>' +
            (opts.head || '') + '<script>' + (opts.code ?? inline) + '</script>';
        return '<!DOCTYPE html>\n<html><head>\n<meta charset="utf-8">\n' + (opts.late ? scripts + meta : meta + scripts) + ref + '</head>\n<body>' + (opts.body || '<p>x</p>') + '</body></html>\n';
    };
    const run = (html: string): string[] => checkPage('sample.html', html, 'strict-origin-when-cross-origin', i18n);
    const good = run(page({}));
    if (good.length) errors.push('the clean sample fails: ' + good.join('; '));
    if (run(lf(page({})).replace(/\n/g, '\r\n')).length) errors.push('the clean sample with CR LF fails (the hash must be taken of the LF text)');
    const bad: Array<[string, string]> = [
        ['no policy', page({ policy: null })],
        ['a policy only in a comment', page({ policy: null, head: '<!-- <meta http-equiv="Content-Security-Policy" content="' + policy + '"> -->' })],
        ['the policy after the first script', page({ late: true })],
        ['no object-src', page({ policy: policy.replace("object-src 'none'; ", '') })],
        ['object-src self', page({ policy: policy.replace("object-src 'none'", "object-src 'self'") })],
        ['no base-uri', page({ policy: policy.replace("base-uri 'none'; ", '') })],
        ['unsafe-inline', page({ policy: policy + " 'unsafe-inline'" })],
        ['unsafe-eval', page({ policy: policy + " 'unsafe-eval'" })],
        ['a source no script needs', page({ policy: policy + ' https://evil.example' })],
        ['a wildcard', page({ policy: policy + ' https://*.legendmod.ml' })],
        ['a script the policy does not allow', page({ head: '<script src="https://cdn.example.com/x.js"></script>' })],
        ['a first-party script with ?v=', page({ head: '<script src="/lib/x.js?v=1"></script>' })],
        ['a www.legendmod.ml script with ?v=', page({ head: '<script src="https://www.legendmod.ml/lib/x.js?v=3.71"></script>' })],
        ['an edited inline script', page({ code: 'var ok = 2;' })],
        ['a language pack host left out', page({ policy: policy.replace(i18n[i18n.length - 1] || '', '') })],
        ['an inline event handler', page({ body: '<button onclick="go()">x</button>' })],
        ['a javascript: URL', page({ body: '<a href="javascript:window.close()">x</a>' })],
        ['no referrer policy', page({ referrer: null })],
        ['an unsafe referrer policy', page({ referrer: 'unsafe-url' })],
        ['the analytics beacon host left out', page({ head: '<script src="/lib/lm-web-analytics.js" defer></script>' })],
        ['the analytics beacon host without the page loading its owner', page({ policy: policy + ' ' + beaconOrigin() })]
    ];
    if (run(page({ policy: policy + ' ' + beaconOrigin(), head: '<script src="/lib/lm-web-analytics.js" defer></script>' })).length) errors.push('a page with lib/lm-web-analytics.js and the beacon host fails');
    for (const [name, html] of bad) if (!run(html).length) errors.push('the "' + name + '" sample passes');
    /* the ratchet */
    const base: Counts = { 'a.html': { handler: 3, 'script-url': 1 }, 'b.html': { handler: 2 } };
    if (compare({ 'a.html': { handler: 4 } }, base).over.length !== 1) errors.push('a raised count passes');
    if (compare({ 'c.html': { 'script-url': 1 } }, base).over.length !== 1) errors.push('a new page with a script URL passes');
    for (const now of [{ 'a.html': { handler: 4 } }, { 'c.html': { handler: 1 } }]) {
        try { lowered(now, base); errors.push('--update raises ' + JSON.stringify(now)); } catch (e: unknown) { if (!(e instanceof Error) || !/cannot raise/.test(e.message)) throw e; }
    }
    const low = JSON.stringify(lowered({ 'a.html': { handler: 1 } }, base));
    if (low !== '{"a.html":{"handler":1}}') errors.push('--update does not lower and drop: ' + low);
    for (const raw of [{}, { pages: { 'a.html': { handler: 0 } } }, { pages: { 'a.html': { onclick: 1 } } }, { pages: { '../a.html': { handler: 1 } } }]) {
        try { parseBaseline(raw); errors.push('a malformed baseline is read: ' + JSON.stringify(raw)); } catch { /* refused: expected */ }
    }
    return errors;
}

const api = { PAGES, checkPage, neededSources, i18nSources, hashSource, scan };
Object.assign(module.exports, api);

function main(): void {
    let fail = 0;
    const check = (name: string, ok: boolean, more?: string): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || !more ? '' : '\n       ' + more)); if (!ok) fail++; };
    const i18n = i18nSources(read(I18N_RUNTIME));
    const pages = trackedPages();
    const now: Counts = {};
    for (const page of pages) { const c = countPage(read(page)); if (Object.keys(c).length) now[page] = c; }
    const base = parseBaseline(JSON.parse(read(BASELINE)));
    if (process.argv.includes('--update')) {
        let rows: Counts;
        try { rows = lowered(now, base); } catch (e: unknown) {
            console.log('FAIL --update only lowers ' + BASELINE + ' (replace the handler or URL with a listener):\n       ' + (e instanceof Error ? e.message : String(e)).split('\n').join('\n       '));
            process.exit(1);
        }
        const about = 'Inline event handler and javascript: URL sites per tracked page outside quarantine/ and monitor/ (developers/audit/html-execution.js), developers/tests/csp.js (SEC-05). A page with more fails, a page not listed has none. Lower it after replacing one with a listener: node developers/tests/csp.js --update (it never raises a count).';
        fs.writeFileSync(path.join(ROOT, BASELINE), JSON.stringify({ about, pages: rows }, null, 1) + '\n');
        console.log('baseline written: ' + Object.keys(rows).length + ' page(s)');
        return;
    }
    const st = selfTest(i18n);
    check('self-test: a missing, late, weak or too wide policy, a handler, a javascript: URL and a wrong referrer policy fail; --update only lowers', st.length === 0, st.join('\n       '));
    const problems: string[] = [];
    for (const [page, referrer] of Object.entries(PAGES)) {
        if (!pages.includes(page)) { problems.push(page + ': not a tracked page'); continue; }
        problems.push(...checkPage(page, read(page), referrer, i18n));
    }
    check(Object.keys(PAGES).length + ' pages: one policy before any script with object-src \'none\', base-uri and exactly the script sources they need, a referrer policy, no handler or javascript: URL',
        problems.length === 0, problems.join('\n       '));
    const v = compare(now, base);
    const total = (c: Counts, k: Kind): number => Object.values(c).reduce((a, r) => a + (r[k] || 0), 0);
    check(pages.length + ' pages: no page has more inline event handlers or javascript: URLs than ' + BASELINE + ' (' + total(now, 'handler') + ' handler(s), ' + total(now, 'script-url') + ' javascript: URL(s))',
        v.over.length === 0, v.over.join('\n       ') + '\n       Use a listener (addEventListener) instead.');
    if (v.under.length) console.log('improvement: below the baseline; lower it: node developers/tests/csp.js --update\n       ' + v.under.join('\n       '));
    console.log(fail ? 'csp: ' + fail + ' check(s) failed' : 'csp: OK');
    process.exit(fail ? 1 : 0);
}
if (require.main === module) main();
export = api;
