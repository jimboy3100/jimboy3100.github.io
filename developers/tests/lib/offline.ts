'use strict';
/* The offline guard of every headless Chrome the tests start: a test page never reaches a game server,
 * the VPS (wss://ffa.legendmod.ml:8080, wss://api.legendmod.ml/lm-ws), a third-party relay
 * (wss://chat.delt.io/ws), agar.io / Miniclip or any other host on the internet. Three layers:
 *  - Chrome flags (args): every request and WebSocket goes to a proxy whose name resolves to nothing
 *    (lm-offline.invalid: it fails at once, also for an IP address), except the local test servers and
 *    the CDNs / fonts of ALLOW; every host name but those resolves to nothing (--host-resolver-rules).
 *    This covers frames, workers and the --dump-dom tests too. Requests a harness answers itself (Fetch.fulfillRequest of the
 *    www.legendmod.ml files from the checkout) never reach the network and still work.
 *  - a page script (install): window.WebSocket opens a non-local URL as ws://127.0.0.1:9/lm-offline,
 *    which fails at once like an unreachable server (onerror, onclose); local sockets and the bench
 *    scenes' stand-in sockets (window.createLegendWebSocket) are unchanged.
 *  - a record (event, summary): the WebSockets the page refused or Chrome created, and the requests
 *    that failed because of the guard; summary() is one line for the test's output.
 *    With install(send, { sessions: true }) the record also covers the page's workers and out-of-process
 *    frames (the bots worker opens its own sockets): Target.setAutoAttach (flatten) attaches them, each
 *    waits until Network is enabled on it and is then resumed, so their webSocketCreated counts too
 *    (only Network and Target go to those sessions). A harness whose send cannot
 *    address a session (no third argument) records the page only, and its summary says "page sockets".
 * LM_TEST_ONLINE=1 turns it off for a deliberate live check (the flags and the page script are left out;
 * the record still counts the sockets).
 * Use: const guard = require('./lib/offline').guard('name');
 *      spawn(chrome, [...flags, ...guard.args, 'about:blank']);
 *      send(method, params, sessionId): a sessionId goes on the message (flatten session of an attached target);
 *      ws.onmessage: guard.event(message) for every CDP message (also those of attached sessions);
 *      before Page.navigate: await guard.install(send, { sessions: true });
 *      at the end: console.log(guard.summary()). */

interface PageGuardWindow {
    __lmOfflineWs?: (url: string) => void;
    WebSocket?: PatchedWebSocketCtor;
}
interface PatchedWebSocketCtor {
    new (url: string | URL, protocols?: string | string[]): unknown;
    prototype: object;
    CONNECTING: number;
    OPEN: number;
    CLOSING: number;
    CLOSED: number;
    __lmOffline?: boolean;
    [key: string]: unknown;
}
declare const window: PageGuardWindow;
declare const location: { href: string };
type CdpSendFn = (method: string, params: Record<string, unknown>, sessionId?: string) => Promise<unknown>;
interface CdpMessageParams {
    requestId?: string;
    name?: string;
    payload?: string;
    url?: string;
    request?: { url?: string };
    sessionId?: string;
    waitingForDebugger?: boolean;
}
interface CdpMessage {
    method?: string;
    sessionId?: string;
    params?: CdpMessageParams;
}
interface GuardInstallOpts {
    sessions?: boolean | undefined;
}
interface OfflineGuard {
    args: string[];
    online: boolean;
    install(send: CdpSendFn, opts?: GuardInstallOpts): Promise<void>;
    event(m: CdpMessage | null | undefined): void;
    nonLocalSockets(): string[];
    summary(): string;
}

const ONLINE = process.env['LM_TEST_ONLINE'] === '1';
/* the hosts a test page may still load from: the local test servers and the libraries / fonts of play.html */
const ALLOW = ['localhost', '127.0.0.1', 'cdnjs.cloudflare.com', 'cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const DEAD = 'lm-offline.invalid:9';

const isLocalHost = (h: string): boolean => /^(localhost|127(\.\d+){3}|\[::1\]|::1)$/i.test(String(h || ''));
const hostOf = (u: unknown): string => { try { return new URL(String(u)).hostname.toLowerCase(); } catch (_e) { return ''; } };

function chromeArgs(): string[] {
    if (ONLINE) return [];
    return ['--proxy-server=http://' + DEAD, '--proxy-bypass-list=' + ALLOW.join(';'),
        '--host-resolver-rules=MAP * ~NOTFOUND, ' + ALLOW.map((h) => 'EXCLUDE ' + h).join(', ')];
}

/* the page script: a non-local WebSocket is refused (its URL reported through the binding) */
function pageGuard(): void {
    try {
        const w = window as unknown as PageGuardWindow & { WebSocket: PatchedWebSocketCtor };
        const O = w.WebSocket;
        if (!O || O.__lmOffline) return;
        const W = function WebSocket(u: string | URL, p?: string | string[]) {
            const s = String(u);
            let h: string | null = null;
            /* a URL that does not parse goes on as it is: WebSocket throws its SyntaxError as before */
            try { h = new URL(s, location.href).hostname; } catch (_e) { }
            if (h !== null && !/^(localhost|127(\.\d+){3}|\[::1\]|::1)$/i.test(h)) {
                try { if (typeof w.__lmOfflineWs === 'function') w.__lmOfflineWs(s); } catch (_e) { }
                u = 'ws://127.0.0.1:9/lm-offline';
            }
            return p === undefined ? new O(u) : new O(u, p);
        } as unknown as PatchedWebSocketCtor;
        W.prototype = O.prototype;
        (['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'] as const).forEach(function (k) { W[k] = O[k]; });
        W.__lmOffline = true;
        w.WebSocket = W;
    } catch (_e) { }
}
const PAGE_SOURCE = '(' + pageGuard.toString() + ')();';

function guard(name: string): OfflineGuard {
    const refused = new Map<string, number>(), failed = new Map<string, number>(), created: string[] = [], reqHost = new Map<string, string>();
    const add = (m: Map<string, number>, k: string): void => { m.set(k, (m.get(k) || 0) + 1); };
    let installed = false, sessions: CdpSendFn | null = null;
    /* workers and out-of-process frames of the page (and theirs) report their own Network events */
    const AUTO = { autoAttach: true, flatten: true, waitForDebuggerOnStart: true };
    return {
        args: chromeArgs(),
        online: ONLINE,
        /* before Page.navigate: the socket record (Network), the binding and the page script;
         * opts.sessions: send takes a sessionId as its third argument (attached targets are recorded too) */
        async install(send: CdpSendFn, opts?: GuardInstallOpts) {
            installed = true;
            await send('Network.enable', {});
            await send('Runtime.enable', {});
            if (opts && opts.sessions) {
                sessions = send;
                await send('Target.setAutoAttach', AUTO);
            }
            if (ONLINE) return;
            await send('Runtime.addBinding', { name: '__lmOfflineWs' });
            await send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_SOURCE });
            /* the document already open (the about:blank of the tests that never navigate) */
            await send('Runtime.evaluate', { expression: PAGE_SOURCE });
        },
        /* every CDP message of the page's connection, those of its attached sessions included */
        event(m: CdpMessage | null | undefined) {
            const p = m && m.params;
            if (!p || !m.method) return;
            /* request ids are per session */
            const rid = (m.sessionId || '') + '/' + (p.requestId || '');
            if (m.method === 'Runtime.bindingCalled' && p.name === '__lmOfflineWs') add(refused, hostOf(p.payload) || String(p.payload).slice(0, 60));
            else if (m.method === 'Network.webSocketCreated' && typeof p.url === 'string') created.push(p.url);
            else if (m.method === 'Network.requestWillBeSent') reqHost.set(rid, hostOf(p.request && p.request.url));
            /* a failed request to a host the guard keeps away (the dead proxy answers ERR_SOCKET_NOT_CONNECTED or ERR_PROXY_CONNECTION_FAILED) */
            else if (m.method === 'Network.loadingFailed' && !ONLINE) {
                const h = reqHost.get(rid);
                if (h && !isLocalHost(h) && ALLOW.indexOf(h) < 0) add(failed, h);
            }
            /* a worker or frame attached: record its network, and attach its own workers / frames */
            else if (m.method === 'Target.attachedToTarget' && sessions && p.sessionId) {
                const sendFn = sessions;
                const sid = p.sessionId, ignore = (): void => { }, step = (method: string, params: Record<string, unknown>) => () => Promise.resolve().then(() => sendFn(method, params, sid)).catch(ignore);
                /* it waits (waitForDebuggerOnStart) until its Network is on, so a socket it opens at once is
                 * recorded too; it is resumed also when a step fails */
                Promise.resolve().then(step('Network.enable', {})).then(step('Target.setAutoAttach', AUTO))
                    .then(p.waitingForDebugger ? step('Runtime.runIfWaitingForDebugger', {}) : ignore);
            }
        },
        /* the WebSocket URLs Chrome created for a non-local host: none of the page while the guard is on (the
         * page script refuses them); a worker's socket (the page script is not in the worker) is listed and
         * fails at the dead proxy of the flags */
        nonLocalSockets() { return created.filter((u) => !isLocalHost(hostOf(u))); },
        summary() {
            const list = (mp: Map<string, number>): string => [...mp.entries()].sort((a, b) => b[1] - a[1]).map(([h, n]) => h + (n > 1 ? ' x' + n : '')).join(', ');
            const nRef = [...refused.values()].reduce((a, b) => a + b, 0), nFail = [...failed.values()].reduce((a, b) => a + b, 0);
            const nonLocal = this.nonLocalSockets();
            if (!installed) return 'offline guard (' + name + '): ' + (ONLINE ? 'OFF (LM_TEST_ONLINE=1)' : 'on') + ' (Chrome flags only, no CDP record)';
            return 'offline guard (' + name + '): ' + (ONLINE ? 'OFF (LM_TEST_ONLINE=1)' : 'on') +
                '; refused ' + nRef + ' WebSocket(s)' + (nRef ? ' (' + list(refused) + ')' : '') +
                ', blocked ' + nFail + ' request(s)' + (nFail ? ' (' + list(failed) + ')' : '') +
                '; non-local ' + (sessions ? 'sockets opened (page and workers)' : 'page sockets opened') + ': ' + nonLocal.length + (nonLocal.length ? ' (' + [...new Set(nonLocal)].slice(0, 5).join(', ') + ')' : '');
        }
    };
}

const api = { guard, chromeArgs, ALLOW, PAGE_SOURCE, ONLINE, isLocalHost };
export = api;
