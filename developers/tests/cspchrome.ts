/* The pages with a Content Security Policy (csp.js PAGES) in headless Chrome (SEC-05): each is served from the
 * checkout at https://www.legendmod.ml (offline: lib/offline.js; the language packs' jsDelivr copy from the
 * checkout too) and
 *  - loads with no policy violation, and each of its scripts runs (lib/lm-i18n.js with its English pack,
 *    lib/lm-public-site.js, lib/lm-theme-bridge.js, the inline scripts);
 *  - refuses an inline script added to it (the policy is in force);
 *  - faq.html and features.html still redirect (their inline script is allowed by its hash);
 *  - relay.html: its script runs, the Close Window link of the language pack closes the window through its
 *    listener (no javascript: URL) without following the link, and its requests carry no referrer (its address
 *    holds the Discord code) while privacy.html's same-site requests do.
 * Skipped when Chrome is not found. A release test (fixtures/features.json chrome), seconds.
 * node developers/tests/cspchrome.js */
'use strict';
import cp = require('node:child_process');
import fs = require('node:fs');
import path = require('node:path');
import offline = require('./lib/offline');
import testchrome = require('./lib/testchrome');
import glbatch = require('./glbatch');
import csp = require('./csp');

const ROOT = path.resolve(__dirname, '..', '..');
const ORIGIN = 'https://www.legendmod.ml';
const JSDELIVR = 'https://cdn.jsdelivr.net/gh/jimboy3100/jimboy3100.github.io@master/';
const TYPES: Record<string, string> = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json',
    '.png': 'image/png', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff' };
/* the global each page script defines */
const GLOBALS: Record<string, string> = { 'lm-i18n.js': 'LMi18n', 'lm-public-site.js': 'LMPublicTheme', 'lm-theme-bridge.js': 'lmThemeBridge' };
/* before every page script: policy violations go to the test (a binding outlives the document), window.close is counted */
const PAGE_HOOK = 'document.addEventListener("securitypolicyviolation", function (e) { if (window.__lmCsp) window.__lmCsp(JSON.stringify(' +
    '{ doc: location.pathname, directive: e.effectiveDirective, blocked: e.blockedURI, line: e.lineNumber })); });' +
    'window.close = function () { window.__lmClosed = (window.__lmClosed || 0) + 1; };';

interface Socket { onmessage: ((ev: { data: string }) => void) | null; onopen: (() => void) | null; send(data: string): void; close(): void }
interface CdpMessage { id?: number; method?: string; sessionId?: string; result?: unknown; error?: unknown; params?: CdpParams }
interface CdpParams { requestId?: string; name?: string; payload?: string; url?: string; resourceType?: string; request?: { url?: string; headers?: Record<string, string> } }
type Send = (method: string, params?: Record<string, unknown>, sessionId?: string) => Promise<unknown>;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
let fail = 0;
const check = (name: string, ok: boolean, more?: string): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || !more ? '' : '\n       ' + more)); if (!ok) fail++; };

/* a request of the page, answered from the checkout (a folder: a stub page, as the redirect target) */
function answer(url: string): { status: number; type: string; body: Buffer } {
    const u = new URL(url);
    const rel = decodeURIComponent(url.startsWith(JSDELIVR) ? u.pathname.slice(new URL(JSDELIVR).pathname.length) : u.pathname.slice(1));
    if (!rel || rel.endsWith('/')) return { status: 200, type: 'text/html', body: Buffer.from('<!DOCTYPE html><title>stub</title>') };
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return { status: 404, type: 'text/plain', body: Buffer.from('not found') };
    return { status: 200, type: TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', body: fs.readFileSync(file) };
}
function valueOf(reply: unknown): unknown {
    const r = isObj(reply) ? reply.result : undefined;
    return isObj(r) ? r.value : undefined;
}

async function main(): Promise<void> {
    const chrome: unknown = glbatch.findChrome();
    const WS: unknown = Reflect.get(globalThis, 'WebSocket');
    if (typeof chrome !== 'string' || typeof WS !== 'function') { console.log('skipped: Chrome or Node 22+ not found'); return; }
    const outDir = path.join(__dirname, 'out');
    fs.mkdirSync(outDir, { recursive: true });
    const profile = fs.mkdtempSync(path.join(outDir, 'csp-'));
    const port = 9950 + Math.floor(Math.random() * 40);
    /* no live server or other internet host (lib/offline.js; LM_TEST_ONLINE=1: off) */
    const guard = offline.guard('cspchrome');
    const proc = cp.spawn(chrome, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check',
        ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...guard.args, 'about:blank'], { stdio: 'ignore' });
    let sock: Socket | null = null;
    try {
        let target = '';
        for (let i = 0; i < 150 && !target; i++) {
            try {
                const list: unknown = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
                const page = Array.isArray(list) ? list.find((t: unknown) => isObj(t) && t.type === 'page') : undefined;
                if (isObj(page) && typeof page.webSocketDebuggerUrl === 'string') target = page.webSocketDebuggerUrl;
            } catch { await sleep(200); }
        }
        if (!target) throw new Error('Chrome did not start');
        const ws: Socket = Reflect.construct(WS, [target]);
        sock = ws;
        let id = 0;
        const pending = new Map<number, (r: unknown) => void>();
        const send: Send = (method, params = {}, sessionId) => new Promise((res) => {
            const n = ++id; pending.set(n, res);
            ws.send(JSON.stringify(sessionId ? { id: n, method, params, sessionId } : { id: n, method, params }));
        });
        const violations: Array<{ doc: string; directive: string; blocked: string }> = [];
        const requests: Array<{ url: string; referer: string }> = [];
        ws.onmessage = (ev) => {
            const m: CdpMessage = JSON.parse(ev.data);
            if (m.id && pending.has(m.id)) { const fn = pending.get(m.id); pending.delete(m.id); if (fn) fn(m.result || m.error); return; }
            guard.event(m);
            const p = m.params;
            if (m.method === 'Runtime.bindingCalled' && p && p.name === '__lmCsp' && p.payload) violations.push(JSON.parse(p.payload));
            if (m.method !== 'Fetch.requestPaused' || !p || !p.requestId || !p.request || !p.request.url) return;
            const headers = p.request.headers || {};
            requests.push({ url: p.request.url, referer: headers['Referer'] || headers['referer'] || '' });
            const a = answer(p.request.url);
            void send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: a.status,
                responseHeaders: [{ name: 'Content-Type', value: a.type + (/^text\/|javascript/.test(a.type) ? '; charset=utf-8' : '') }], body: a.body.toString('base64') });
        };
        await new Promise<void>((r) => { ws.onopen = r; });
        await send('Page.enable');
        await guard.install(send, { sessions: true });
        await send('Fetch.enable', { patterns: [{ urlPattern: ORIGIN + '/*' }, { urlPattern: JSDELIVR + '*' }] });
        await send('Runtime.addBinding', { name: '__lmCsp' });
        await send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_HOOK });
        const evaluate = async (expression: string): Promise<unknown> => valueOf(await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }));
        const open = async (url: string): Promise<void> => {
            violations.length = 0; requests.length = 0;
            await send('Page.navigate', { url });
            for (let i = 0; i < 50 && (await evaluate('document.readyState')) !== 'complete'; i++) await sleep(100);
            /* the language pack: English is loaded with the page's area */
            await evaluate('new Promise(function (r) { if (window.LMi18n) LMi18n.ready(r); else r(); setTimeout(r, 3000); })');
            await sleep(300);
        };

        for (const page of Object.keys(csp.PAGES)) {
            const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
            const relay = /relay\.html$/.test(page);
            const redirect = /data-lm-redirect=/.test(html);
            await open(ORIGIN + '/' + page + (relay ? '?code=csp-test-code&state=' + encodeURIComponent(ORIGIN + '|n1') : ''));
            const own = violations.filter((v) => v.doc === '/' + page);
            check(page + ': loads with no policy violation', own.length === 0, JSON.stringify(own));
            if (redirect) {
                const at = String(await evaluate('location.href'));
                check(page + ': its inline redirect runs (allowed by its hash)', at.startsWith(ORIGIN + '/#'), at);
                continue;
            }
            const scripts = Array.from(html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g), (m) => path.posix.basename((m[1] || '').split('?')[0] || ''));
            for (const s of scripts) {
                const g = GLOBALS[s];
                check(page + ': ' + s + ' ran' + (g ? ' (window.' + g + ')' : ''), !!g && (await evaluate('typeof window.' + g)) === 'object', g ? 'window.' + g + ' missing' : 'no known global for ' + s);
            }
            const key = (/data-i18n="([^"]+)"/.exec(html) || [])[1] || '';
            check(page + ': its English language pack is loaded (' + key + ')', !!key && (await evaluate('!!(window.LMi18n && LMi18n.has(' + JSON.stringify(key) + ', "en"))')) === true);
            violations.length = 0;
            const ran = await evaluate('(function () { var s = document.createElement("script"); s.textContent = "window.__lmInjected = 1"; document.head.appendChild(s); return window.__lmInjected === 1; })()');
            await sleep(200);
            check(page + ': an added inline script is refused (the policy is in force)', ran === false && violations.some((v) => v.directive === 'script-src-elem' && v.blocked === 'inline'), 'ran ' + String(ran) + ', ' + JSON.stringify(violations));
            if (relay) {
                violations.length = 0;
                check(page + ': its login script runs', String(await evaluate('document.getElementById("debug").textContent')).indexOf('BroadcastChannel sent') >= 0);
                const click = '(function () { var a = document.querySelector("[data-lm-close-window]"); if (!a) return "no link"; var n = window.__lmClosed || 0; a.click();' +
                    ' return (window.__lmClosed || 0) - n + " " + location.hash + " " + a.getAttribute("href"); })()';
                const close = await evaluate(click);
                check(page + ': Close Window closes the window through its listener, without following the link', close === '1  #', String(close));
                /* the link the language pack writes (data-i18n-html), in German */
                const de = await evaluate('new Promise(function (r) { LMi18n.setLang("de", { save: false }, function () { setTimeout(function () {' +
                    ' var a = document.querySelector("[data-lm-close-window]"); r(a ? a.textContent : "no link"); }, 100); }); setTimeout(function () { r("timeout"); }, 3000); })');
                const closeDe = await evaluate(click);
                check(page + ': the language pack\'s Close Window link (' + String(de) + ') closes the window the same way', de === 'Fenster schließen' && closeDe === '1  #', String(de) + ' / ' + String(closeDe));
                const own3 = violations.filter((v) => v.doc === '/' + page);
                check(page + ': no policy violation after the language change', own3.length === 0, JSON.stringify(own3));
                await evaluate('new Promise(function (r) { LMi18n.setLang("en", { save: false }, r); setTimeout(r, 3000); })');
                const own2 = requests.filter((r) => r.url.startsWith(ORIGIN + '/') && !/relay\.html/.test(r.url));
                check(page + ': its requests carry no referrer (' + own2.length + ' requests)', own2.length > 0 && own2.every((r) => !r.referer), JSON.stringify(own2.filter((r) => r.referer)));
            } else if (page === 'privacy.html') {
                const same = requests.filter((r) => r.url.startsWith(ORIGIN + '/lib/'));
                check(page + ': its same-site script requests carry the referrer (the relay\'s check sees one)', same.length > 0 && same.every((r) => r.referer === ORIGIN + '/' + page), JSON.stringify(same));
            }
        }
        ws.close();
    } finally {
        if (sock) console.log(guard.summary());
        testchrome.cleanupProfile(profile, { pid: proc.pid });
    }
    console.log(fail ? 'cspchrome: ' + fail + ' check(s) failed' : 'cspchrome: OK');
    process.exitCode = fail ? 1 : 0;
}
main().catch((e: unknown) => { console.error(e); process.exit(1); });
