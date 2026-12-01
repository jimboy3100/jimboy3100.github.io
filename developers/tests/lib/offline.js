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
 * LM_TEST_ONLINE=1 turns it off for a deliberate live check (the flags and the page script are left out;
 * the record still counts the sockets).
 * Use: const guard = require('./lib/offline').guard('name');
 *      spawn(chrome, [...flags, ...guard.args, 'about:blank']);
 *      ws.onmessage: guard.event(message) for every CDP message; before Page.navigate: await guard.install(send);
 *      at the end: console.log(guard.summary()). */

const ONLINE = process.env.LM_TEST_ONLINE === '1';
/* the hosts a test page may still load from: the local test servers and the libraries / fonts of play.html */
const ALLOW = ['localhost', '127.0.0.1', 'cdnjs.cloudflare.com', 'cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const DEAD = 'lm-offline.invalid:9';

const isLocalHost = (h) => /^(localhost|127(\.\d+){3}|\[::1\]|::1)$/i.test(String(h || ''));
const hostOf = (u) => { try { return new URL(String(u)).hostname.toLowerCase(); } catch (e) { return ''; } };

function chromeArgs() {
    if (ONLINE) return [];
    return ['--proxy-server=http://' + DEAD, '--proxy-bypass-list=' + ALLOW.join(';'),
        '--host-resolver-rules=MAP * ~NOTFOUND, ' + ALLOW.map((h) => 'EXCLUDE ' + h).join(', ')];
}

/* the page script: a non-local WebSocket is refused (its URL reported through the binding) */
function pageGuard() {
    try {
        var O = window.WebSocket;
        if (!O || O.__lmOffline) return;
        var W = function WebSocket(u, p) {
            var s = String(u), h = null;
            /* a URL that does not parse goes on as it is: WebSocket throws its SyntaxError as before */
            try { h = new URL(s, location.href).hostname; } catch (e) { }
            if (h !== null && !/^(localhost|127(\.\d+){3}|\[::1\]|::1)$/i.test(h)) {
                try { if (typeof window.__lmOfflineWs === 'function') window.__lmOfflineWs(s); } catch (e) { }
                u = 'ws://127.0.0.1:9/lm-offline';
            }
            return p === undefined ? new O(u) : new O(u, p);
        };
        W.prototype = O.prototype;
        ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].forEach(function (k) { W[k] = O[k]; });
        W.__lmOffline = true;
        window.WebSocket = W;
    } catch (e) { }
}
const PAGE_SOURCE = '(' + pageGuard.toString() + ')();';

function guard(name) {
    const refused = new Map(), failed = new Map(), created = [], reqHost = new Map();
    const add = (m, k) => m.set(k, (m.get(k) || 0) + 1);
    let installed = false;
    return {
        args: chromeArgs(),
        online: ONLINE,
        /* before Page.navigate: the socket record (Network), the binding and the page script */
        async install(send) {
            installed = true;
            await send('Network.enable', {});
            await send('Runtime.enable', {});
            if (ONLINE) return;
            await send('Runtime.addBinding', { name: '__lmOfflineWs' });
            await send('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_SOURCE });
            /* the document already open (the about:blank of the tests that never navigate) */
            await send('Runtime.evaluate', { expression: PAGE_SOURCE });
        },
        /* every CDP message of the page's connection */
        event(m) {
            const p = m && m.params;
            if (!p || !m.method) return;
            if (m.method === 'Runtime.bindingCalled' && p.name === '__lmOfflineWs') add(refused, hostOf(p.payload) || String(p.payload).slice(0, 60));
            else if (m.method === 'Network.webSocketCreated') created.push(p.url);
            else if (m.method === 'Network.requestWillBeSent') reqHost.set(p.requestId, hostOf(p.request && p.request.url));
            /* a failed request to a host the guard keeps away (the dead proxy answers ERR_SOCKET_NOT_CONNECTED or ERR_PROXY_CONNECTION_FAILED) */
            else if (m.method === 'Network.loadingFailed' && !ONLINE) {
                const h = reqHost.get(p.requestId);
                if (h && !isLocalHost(h) && ALLOW.indexOf(h) < 0) add(failed, h);
            }
        },
        /* the WebSocket URLs Chrome created for a non-local host (0 while the guard is on) */
        nonLocalSockets() { return created.filter((u) => !isLocalHost(hostOf(u))); },
        summary() {
            const list = (mp) => [...mp.entries()].sort((a, b) => b[1] - a[1]).map(([h, n]) => h + (n > 1 ? ' x' + n : '')).join(', ');
            const nRef = [...refused.values()].reduce((a, b) => a + b, 0), nFail = [...failed.values()].reduce((a, b) => a + b, 0);
            const nonLocal = this.nonLocalSockets();
            if (!installed) return 'offline guard (' + name + '): ' + (ONLINE ? 'OFF (LM_TEST_ONLINE=1)' : 'on') + ' (Chrome flags only, no CDP record)';
            return 'offline guard (' + name + '): ' + (ONLINE ? 'OFF (LM_TEST_ONLINE=1)' : 'on') +
                '; refused ' + nRef + ' WebSocket(s)' + (nRef ? ' (' + list(refused) + ')' : '') +
                ', blocked ' + nFail + ' request(s)' + (nFail ? ' (' + list(failed) + ')' : '') +
                '; non-local sockets opened: ' + nonLocal.length + (nonLocal.length ? ' (' + [...new Set(nonLocal)].slice(0, 5).join(', ') + ')' : '');
        },
    };
}

module.exports = { guard, chromeArgs, ALLOW, PAGE_SOURCE, ONLINE, isLocalHost };
