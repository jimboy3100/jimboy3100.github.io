/* Third-party scripts are pinned (SEC-03).
 * - Pages: every external <script src> of the tracked pages outside quarantine/ and monitor/ (found by
 *   developers/audit/html-execution.ts scanHtmlExecution) carries integrity and crossorigin, names a fixed
 *   release (x.y.z) in its URL and has the integrity developers/audit/vendor.json external records for that
 *   URL (vendor.json says how each hash was taken), or it has a reasoned exception for that page in
 *   fixtures/thirdparty-scripts.json. An exception no page uses any more fails, so it can go.
 * - Run-time loaders: the external script lib/lm-web-analytics.ts adds (its BEACON, #260) is checked as if the file
 *   lib/lm-web-analytics.js were a page that loads it.
 * - Shop skin encoder (LMexpress/modules/shop/shop-uploader.ts): pako and UPNG.js carry the vendor.json SRI;
 *   the main-thread loader sets integrity and crossOrigin on its <script>, and the PNG8 worker runs a library
 *   only after its SHA-384 matches (wrong bytes or a failed fetch reject the job as fatal, nothing runs).
 * - Served copies: every developers/audit/vendor.json files[] entry exists and its LF bytes have the recorded
 *   sha256, so a library update cannot leave its version, upstream and hash behind.
 * A built-in self-test first proves that a page with an unpinned CDN script, one without crossorigin, an
 * unversioned URL or a hash other than the recorded one fails.
 * node developers/tests/thirdparty.js [--page FILE...]   (--page: check only these HTML files) */
'use strict';
import cp = require('node:child_process');
import crypto = require('node:crypto');
import fs = require('node:fs');
import path = require('node:path');
import vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const VENDOR = 'developers/audit/vendor.json';
const FIXTURE = 'developers/tests/fixtures/thirdparty-scripts.json';
const WEB_ANALYTICS = 'lib/lm-web-analytics.ts';
const UPLOADER_TS = 'LMexpress/modules/shop/shop-uploader.ts';
const UPLOADER_JS = 'LMexpress/modules/shop/shop-uploader.js';
const SKIPPED = /^(?:quarantine|monitor)\//;
const FIRST_PARTY = /^(?:www\.)?legendmod\.ml$|^jimboy3100\.github\.io$/i;
const VERSIONED = /(?:^|[/@-])v?\d+\.\d+\.\d+(?=[/.-]|$)/;
const SRI = /^sha(?:256|384|512)-[A-Za-z0-9+/]+={0,2}$/;

interface Site { kind: string; start: number; end: number; line: number }
interface Pin { url: string; integrity: string | null }
interface Exception { url: string; pages: string[]; reason: string }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const withoutQuery = (u: string): string => u.split(/[?#]/)[0] || '';
const sri384 = (bytes: string | Buffer): string => 'sha384-' + crypto.createHash('sha384').update(bytes).digest('base64');
const pathOf = (url: string): string => { try { return new URL(url, 'https://www.legendmod.ml/').pathname; } catch { return ''; } };

let fail = 0;
function check(name: string, ok: boolean, info?: string): void {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || !info ? '' : '\n       ' + info));
    if (!ok) fail++;
}

/* ---- inputs: the scanner, vendor.json external and the exception fixture ---- */
function loadScanner(): (html: string) => Site[] {
    const mod: unknown = require('../audit/html-execution.js');
    const scan: unknown = isObj(mod) ? mod['scanHtmlExecution'] : undefined;
    if (typeof scan !== 'function') throw new Error('developers/audit/html-execution.js exports no scanHtmlExecution');
    return (html: string): Site[] => {
        const rows: unknown = scan(html);
        if (!Array.isArray(rows)) throw new Error('scanHtmlExecution did not return a list');
        return rows.map((r: unknown): Site => {
            if (!isObj(r) || !isStr(r['kind']) || typeof r['start'] !== 'number' || typeof r['end'] !== 'number' || typeof r['line'] !== 'number') {
                throw new Error('scanHtmlExecution returned an unexpected row');
            }
            return { kind: r['kind'], start: r['start'], end: r['end'], line: r['line'] };
        });
    };
}
function loadPins(): Pin[] {
    const raw: unknown = JSON.parse(read(VENDOR));
    const list: unknown = isObj(raw) ? raw['external'] : undefined;
    if (!Array.isArray(list)) throw new Error(VENDOR + ': no external list');
    return list.map((e: unknown, i: number): Pin => {
        if (!isObj(e) || !isStr(e['url']) || !(e['integrity'] === null || isStr(e['integrity']))) throw new Error(VENDOR + ' external[' + i + ']: needs url and integrity (or null)');
        return { url: e['url'], integrity: e['integrity'] };
    });
}
function loadExceptions(): Exception[] {
    const raw: unknown = JSON.parse(read(FIXTURE));
    const list: unknown = isObj(raw) ? raw['exceptions'] : undefined;
    if (!Array.isArray(list)) throw new Error(FIXTURE + ': no exceptions list');
    return list.map((e: unknown, i: number): Exception => {
        const pages: unknown = isObj(e) ? e['pages'] : undefined;
        if (!isObj(e) || !isStr(e['url']) || !isStr(e['reason']) || !Array.isArray(pages) || !pages.length || !pages.every(isStr)) {
            throw new Error(FIXTURE + ' exceptions[' + i + ']: needs url, pages and a reason');
        }
        return { url: e['url'], pages: pages.filter(isStr), reason: e['reason'] };
    });
}

/* ---- the page check ---- */
interface ExternalScript { line: number; src: string; integrity: string | null; crossorigin: boolean }
function attrValue(attr: string): string {
    const m = /^[^=]*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*))/.exec(attr);
    return m ? (m[1] ?? m[2] ?? m[3] ?? '').replace(/&amp;/g, '&').trim() : '';
}
/* the external (not first-party, not page-relative) script dependencies of a page */
function externalScripts(html: string, scan: (html: string) => Site[]): ExternalScript[] {
    const out: ExternalScript[] = [];
    for (const site of scan(html)) {
        if (site.kind !== 'script-src') continue;
        const src = attrValue(html.slice(site.start, site.end));
        if (!/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(src)) continue;
        let host = '';
        try { host = new URL(src, 'https://www.legendmod.ml/').host; } catch { host = ''; }
        if (FIRST_PARTY.test(host)) continue;
        const tagStart = html.lastIndexOf('<', site.start), tagEnd = html.indexOf('>', site.end);
        const tag = tagStart >= 0 && tagEnd > 0 ? html.slice(tagStart, tagEnd + 1) : '';
        const integrity = /^<script\b/i.test(tag) ? /\sintegrity\s*=\s*["']([^"']+)["']/i.exec(tag) : null;
        out.push({ line: site.line, src, integrity: integrity && integrity[1] ? integrity[1].trim() : null,
            crossorigin: /\scrossorigin\b/i.test(tag) });
    }
    return out;
}
/* the problems of one page; used collects the exceptions (url + ' ' + page) the page needs */
function checkPage(page: string, html: string, scan: (html: string) => Site[], pins: Pin[], exceptions: Exception[], used: Set<string>): string[] {
    const problems: string[] = [];
    for (const s of externalScripts(html, scan)) {
        const where = page + ':' + s.line + ' ' + s.src;
        const base = withoutQuery(s.src);
        const exception = exceptions.find(e => withoutQuery(e.url) === base && e.pages.includes(page));
        if (exception) { used.add(exception.url + ' ' + page); continue; }
        const pin = pins.find(p => withoutQuery(p.url) === base);
        if (!s.integrity) problems.push(where + ': external script without integrity (pin it, or add a reasoned exception to ' + FIXTURE + ')');
        else if (!SRI.test(s.integrity)) problems.push(where + ': integrity "' + s.integrity + '" is not an SRI hash');
        if (s.integrity && !s.crossorigin) problems.push(where + ': integrity without crossorigin (the browser cannot check a cross-origin script without CORS)');
        if (!/^https:\/\//i.test(s.src)) problems.push(where + ': not an https URL');
        if (!VERSIONED.test(pathOf(base))) problems.push(where + ': the URL names no fixed release (x.y.z)');
        if (!pin) problems.push(where + ': not recorded in ' + VENDOR + ' external (with its integrity and where it came from)');
        else if (pin.integrity === null) problems.push(where + ': ' + VENDOR + ' records no integrity for it (pin it, or add a reasoned exception)');
        else if (s.integrity && s.integrity !== pin.integrity) problems.push(where + ': integrity ' + s.integrity + ' differs from ' + VENDOR + ' ' + pin.integrity);
    }
    return problems;
}

/* ---- self-test: the page check catches what it must ---- */
function selfTest(scan: (html: string) => Site[]): void {
    const pins: Pin[] = [{ url: 'https://cdn.example.com/npm/lib@1.2.3/lib.min.js', integrity: 'sha384-AAAA' },
        { url: 'https://cdn.example.com/live.js', integrity: null }];
    const exceptions: Exception[] = [{ url: 'https://cdn.example.com/live.js', pages: ['a.html'], reason: 'test' }];
    const page = (body: string): string => '<!doctype html><html><head>' + body + '</head><body></body></html>';
    const good = '<script src="https://cdn.example.com/npm/lib@1.2.3/lib.min.js" integrity="sha384-AAAA" crossorigin="anonymous"></script>';
    const cases: Array<[string, string, string, boolean]> = [
        ['an unpinned CDN script fails', 'a.html', page('<script src="https://cdn.example.com/npm/lib/lib.min.js"></script>'), false],
        ['a pinned, recorded CDN script passes', 'a.html', page(good), true],
        ['first-party and page-relative scripts pass', 'a.html', page('<script src="https://www.legendmod.ml/lib/x.js"></script><script src="/lib/y.js?v=1"></script><script type="application/ld+json">{}</script>'), true],
        ['integrity without crossorigin fails', 'a.html', page(good.replace(' crossorigin="anonymous"', '')), false],
        ['a hash other than the recorded one fails', 'a.html', page(good.replace('sha384-AAAA', 'sha384-BBBB')), false],
        ['an unversioned URL with integrity fails', 'a.html', page('<script src="https://cdn.example.com/npm/lib/lib.min.js" integrity="sha384-AAAA" crossorigin="anonymous"></script>'), false],
        ['a protocol-relative unpinned CDN script fails', 'a.html', page('<script src="//cdn.example.com/x/1.0.0/x.js"></script>'), false],
        ['an exception covers its page', 'a.html', page('<script src="https://cdn.example.com/live.js?render=explicit"></script>'), true],
        ['an exception does not cover another page', 'b.html', page('<script src="https://cdn.example.com/live.js"></script>'), false],
        ['a script in a comment is not loaded', 'a.html', page('<!-- <script src="https://cdn.example.com/x.js"></script> -->'), true]
    ];
    for (const [name, file, html, pass] of cases) {
        const problems = checkPage(file, html, scan, pins, exceptions, new Set<string>());
        check('self-test: ' + name, (problems.length === 0) === pass, problems.join('; ') || 'no problem found');
    }
}

/* ---- the shop skin encoder ---- */
function literalPin(src: string, name: string): Pin | null {
    const m = new RegExp('var ' + name + " = \\{ url: '([^']+)',\\s*integrity: '([^']+)' \\};").exec(src);
    return m && m[1] && m[2] ? { url: m[1], integrity: m[2] } : null;
}
interface ScriptRecord { id: string; src: string; integrity: string; crossOrigin: string }
async function checkShopMainThread(pako: Pin, upng: Pin): Promise<void> {
    const appended: ScriptRecord[] = [];
    const upngApi = { encode(): ArrayBuffer { return new ArrayBuffer(1); } };
    const ctx: Record<string, unknown> = { console: { log(): void { }, warn(): void { } }, setTimeout, clearTimeout };
    ctx['window'] = ctx;
    ctx['document'] = {
        getElementById(): null { return null; },
        createElement(): Record<string, unknown> { return {}; },
        head: {
            appendChild(el: Record<string, unknown>): void {
                const rec: ScriptRecord = { id: String(el['id']), src: String(el['src']), integrity: String(el['integrity']), crossOrigin: String(el['crossOrigin']) };
                appended.push(rec);
                if (rec.id === 'lm-agar-pako') ctx['pako'] = {};
                if (rec.id === 'lm-agar-upng') ctx['UPNG'] = upngApi;
                const onload: unknown = el['onload'];
                setTimeout(() => { if (typeof onload === 'function') onload(); }, 0);
            }
        }
    };
    vm.runInNewContext(read(UPLOADER_JS), ctx, { filename: UPLOADER_JS });
    const lm: unknown = ctx['LM'];
    const shop: unknown = isObj(lm) ? lm['shop'] : undefined;
    const ensure: unknown = isObj(shop) ? shop['ensureAgarUPNG'] : undefined;
    let encoder: unknown = null;
    if (typeof ensure === 'function') {
        const pending: unknown = ensure();
        encoder = await Promise.resolve(pending);
    }
    const want = [{ id: 'lm-agar-pako', src: pako.url, integrity: String(pako.integrity), crossOrigin: 'anonymous' },
        { id: 'lm-agar-upng', src: upng.url, integrity: String(upng.integrity), crossOrigin: 'anonymous' }];
    check('shop encoder: the main-thread fallback loads pako, then UPNG.js, each with its SRI and crossOrigin',
        JSON.stringify(appended) === JSON.stringify(want) && encoder === upngApi, JSON.stringify(appended));
}

interface WorkerRun { posts: unknown[]; fetched: string[]; imported: string[]; revoked: number; created: number }
async function runWorker(source: string, files: Record<string, string>, jobs: number): Promise<WorkerRun> {
    const run: WorkerRun = { posts: [], fetched: [], imported: [], revoked: 0, created: 0 };
    const blobs = new Map<string, string>();
    /* a Blob whose text is known at once: the worker imports right after it makes the URL */
    class TestBlob { readonly text: string; constructor(parts: ArrayBuffer[]) { this.text = Buffer.concat(parts.map(b => Buffer.from(b))).toString('utf8'); } }
    const ctx: Record<string, unknown> = {
        crypto: globalThis.crypto, btoa, Blob: TestBlob,
        URL: {
            createObjectURL(blob: TestBlob): string { const id = 'blob:test/' + (++run.created); blobs.set(id, blob.text); return id; },
            revokeObjectURL(id: string): void { if (blobs.delete(id)) run.revoked++; }
        },
        fetch(url: string): Promise<{ ok: boolean; status: number; arrayBuffer(): Promise<ArrayBuffer> }> {
            run.fetched.push(url);
            const text = files[url];
            const bytes = new TextEncoder().encode(text ?? '');
            return Promise.resolve({ ok: text !== undefined, status: text !== undefined ? 200 : 404,
                arrayBuffer: (): Promise<ArrayBuffer> => Promise.resolve(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)) });
        },
        postMessage(msg: unknown): void { run.posts.push(msg); }
    };
    ctx['self'] = ctx;
    /* importScripts runs the blob's bytes in the worker's global scope */
    ctx['importScripts'] = (id: string): void => {
        const text = blobs.get(id);
        if (text === undefined) throw new Error('importScripts: unknown or revoked ' + id);
        run.imported.push(text);
        vm.runInContext(text, vmCtx);
    };
    const vmCtx = vm.createContext(ctx);
    vm.runInContext(source, vmCtx, { filename: 'png8-worker.js' });
    const onmessage: unknown = ctx['onmessage'];
    for (let i = 1; i <= jobs; i++) if (typeof onmessage === 'function') onmessage({ data: { id: i, buffer: new ArrayBuffer(4), cnum: 8 } });
    for (let i = 0; i < 50 && run.posts.length < jobs; i++) await new Promise(r => setTimeout(r, 5));
    return run;
}
const postError = (m: unknown): string => isObj(m) && typeof m['error'] === 'string' ? m['error'] : '';
async function checkShopWorker(pako: Pin, upng: Pin): Promise<void> {
    const js = read(UPLOADER_JS);
    const decl = ['LM_AGAR_PAKO', 'LM_AGAR_UPNG'].map(n => new RegExp('var ' + n + ' = \\{[^}]*\\};').exec(js)?.[0] ?? '').join('\n');
    const body = /var workerSource = (\[[\s\S]*?\])\.join\('\\n'\);/.exec(js);
    check('shop encoder: shop-uploader.js builds the worker source from the pinned constants', decl.split('var ').length === 3 && !!body);
    if (!body || !body[1]) return;
    const built: unknown = vm.runInNewContext(decl + '\n(' + body[1] + ").join('\\n')");
    const source = typeof built === 'string' ? built : '';
    check('shop encoder: the worker carries both SRI hashes and calls importScripts only on a blob URL',
        source.includes(String(pako.integrity)) && source.includes(String(upng.integrity)) &&
        (source.match(/importScripts\(/g) || []).length === 1 && /importScripts\(url\)/.test(source) && /crypto\.subtle\.digest\("SHA-384"/.test(source));

    /* the published files are not in the repository: bytes other than the pinned ones must never run */
    const forged = await runWorker(source, { [pako.url]: 'self.pako = {};', [upng.url]: 'self.UPNG = {};' }, 2);
    check('shop encoder worker: forged library bytes run nothing and fail every job as fatal (importScripts, SecurityError)',
        forged.imported.length === 0 && forged.posts.length === 2 &&
        forged.posts.every(m => /^importScripts failed: SecurityError: /.test(postError(m))), JSON.stringify(forged));
    const missing = await runWorker(source, {}, 1);
    check('shop encoder worker: a failed fetch fails the job as fatal (importScripts, NetworkError)',
        missing.imported.length === 0 && /^importScripts failed: NetworkError: /.test(postError(missing.posts[0])), JSON.stringify(missing));

    /* the same worker with test libraries whose hashes it is given: checked bytes run, pako first, once */
    const libA = 'self.pako = { ok: true };';
    const libB = 'self.UPNG = { encode: function (bufs, w, h, c) { if (!self.pako) throw new Error("pako first"); return new Uint8Array([w & 255, c]).buffer; } };';
    const libs = [{ url: 'https://cdn.test/a@1.0.0/a.js', integrity: sri384(libA) }, { url: 'https://cdn.test/b@1.0.0/b.js', integrity: sri384(libB) }];
    const swapped = source.replace(/^var LIBS = .*;$/m, 'var LIBS = ' + JSON.stringify(libs) + ';');
    const good = await runWorker(swapped, { 'https://cdn.test/a@1.0.0/a.js': libA, 'https://cdn.test/b@1.0.0/b.js': libB }, 2);
    const pngs = good.posts.map((m: unknown) => {
        const png: unknown = isObj(m) ? m['png'] : null;
        return ArrayBuffer.isView(png) ? Array.from(new Uint8Array(png.buffer, png.byteOffset, png.byteLength)) : null;
    });
    check('shop encoder worker: matching bytes are imported once, pako first, from revoked blob URLs, and encode every job',
        swapped !== source && good.fetched.length === 2 && good.imported.join('\n') === libA + '\n' + libB &&
        good.created === 2 && good.revoked === 2 && JSON.stringify(pngs) === JSON.stringify([[0, 8], [0, 8]]), JSON.stringify(good));
}
async function checkShop(pins: Pin[]): Promise<void> {
    const ts = read(UPLOADER_TS);
    const pako = literalPin(ts, 'LM_AGAR_PAKO'), upng = literalPin(ts, 'LM_AGAR_UPNG');
    const recorded = (p: Pin | null): boolean => !!p && SRI.test(String(p.integrity)) && VERSIONED.test(p.url) &&
        pins.some(v => v.url === p.url && v.integrity === p.integrity);
    check('shop encoder: ' + UPLOADER_TS + ' pins pako and UPNG.js with the integrity of ' + VENDOR + ' external',
        recorded(pako) && recorded(upng), JSON.stringify({ pako, upng }));
    if (!pako || !upng) return;
    await checkShopMainThread(pako, upng);
    await checkShopWorker(pako, upng);
}

/* ---- the served third-party files: each vendor.json files[] entry is the file in the checkout ---- */
function checkVendorFiles(): void {
    const raw: unknown = JSON.parse(read(VENDOR));
    const list: unknown = isObj(raw) ? raw['files'] : undefined;
    const problems: string[] = [];
    if (!Array.isArray(list)) problems.push(VENDOR + ': no files list');
    else list.forEach((e: unknown, i: number) => {
        if (!isObj(e) || !isStr(e['path']) || !isStr(e['version']) || !isStr(e['sha256'])) { problems.push(VENDOR + ' files[' + i + ']: needs path, version and sha256'); return; }
        let bytes: Buffer;
        try { bytes = fs.readFileSync(path.join(ROOT, e['path'])); } catch { problems.push(e['path'] + ': missing'); return; }
        /* the LF bytes GitHub Pages serves (a Windows checkout may have CRLF) */
        const lf = Buffer.from(bytes.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
        const got = crypto.createHash('sha256').update(lf).digest('hex');
        if (got !== e['sha256']) problems.push(e['path'] + ': sha256 ' + got + ', ' + VENDOR + ' records ' + e['sha256'] + ' (' + e['version'] + ')');
    });
    check(VENDOR + ': every recorded third-party file has the recorded sha256 (its version is the one named)', problems.length === 0, problems.join('\n       '));
}

/* ---- main ---- */
async function main(): Promise<void> {
    checkVendorFiles();
    const scan = loadScanner();
    const pins = loadPins();
    const exceptions = loadExceptions();
    selfTest(scan);
    const at = process.argv.indexOf('--page');
    const only = at >= 0 ? process.argv.slice(at + 1) : null;
    const pages = only
        ? only.map(f => path.resolve(f))
        : cp.execFileSync('git', ['ls-files', '-z', '--', '*.html', '*.htm'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 })
            .split('\0').filter(f => f && !SKIPPED.test(f)).map(f => path.join(ROOT, f));
    const used = new Set<string>();
    const problems: string[] = [];
    let scripts = 0;
    for (const file of pages) {
        const rel = path.relative(ROOT, file).replace(/\\/g, '/');
        const html = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
        scripts += externalScripts(html, scan).length;
        problems.push(...checkPage(rel, html, scan, pins, exceptions, used));
    }
    /* #260: lib/lm-web-analytics.js adds Cloudflare's beacon (its BEACON) at run time; the script is checked as the
     * page that loads it, so its exception names lib/lm-web-analytics.js, once for every page that loads the file */
    if (!only) {
        const beacon = /var BEACON = '(https:\/\/[^']+)';/.exec(read(WEB_ANALYTICS));
        if (!beacon || !beacon[1]) problems.push(WEB_ANALYTICS + ': no BEACON');
        else {
            const owner = WEB_ANALYTICS.replace(/\.ts$/, '.js');
            scripts++;
            problems.push(...checkPage(owner, '<script src="' + beacon[1] + '"></script>', scan, pins, exceptions, used));
        }
    }
    check(pages.length + ' page(s), ' + scripts + ' external script(s): each pinned with SRI, crossorigin, a fixed release and the ' + VENDOR + ' hash, or a reasoned exception',
        problems.length === 0, problems.join('\n       '));
    if (!only) {
        const stale = exceptions.flatMap(e => e.pages.filter(p => !used.has(e.url + ' ' + p)).map(p => e.url + ' on ' + p));
        check(FIXTURE + ': every exception is still used', stale.length === 0, stale.join('; '));
        const pinnable = exceptions.filter(e => pins.some(p => withoutQuery(p.url) === withoutQuery(e.url) && p.integrity !== null));
        check(FIXTURE + ': no exception for a script ' + VENDOR + ' records a hash for', pinnable.length === 0, pinnable.map(e => e.url).join('; '));
        await checkShop(pins);
    }
    console.log(fail ? 'thirdparty: ' + fail + ' check(s) failed' : 'thirdparty: OK');
    process.exit(fail ? 1 : 0);
}
main().catch((e: unknown) => { console.error(e); process.exit(1); });
