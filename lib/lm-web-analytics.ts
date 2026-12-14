/* Cloudflare Web Analytics (#260 WA-01): the one owner of the official beacon on the public pages.
 * Each eligible page loads this file once (defer). It adds Cloudflare's beacon script once per document:
 * - only on the registered site, legendmod.ml and its subdomains (Cloudflare accepts a beacon only from the
 *   registered host name and its subdomains: jimboy3100.github.io, agar.io through the userscript or the
 *   extension, expanding.land, file: and local test servers send nothing);
 * - never twice: not when the document has it already, not in a frame whose same-origin parent has it;
 * - not on the Monitor and quarantine pages, and not when the browser sends Global Privacy Control or
 *   Do Not Track.
 * The beacon is async: no page, game start or gameplay waits for it, and a blocked or failed beacon changes
 * nothing. The token is Cloudflare's public site token for browser HTML, not an API credential.
 * Cookieless: no storage, no identifier of ours; Cloudflare records page loads, timing and the referring
 * host (privacy.html). */
(function (win: Window, doc: Document) {
    'use strict';
    var BEACON = 'https://static.cloudflareinsights.com/beacon.min.js';
    var TOKEN = '52e08ca10e504c7ca230e8d22c6561f1';
    var SELECTOR = 'script[data-cf-beacon]';
    function eligible(): boolean {
        var loc = win.location;
        if (loc.protocol !== 'https:' && loc.protocol !== 'http:') return false;
        if (!/(?:^|\.)legendmod\.ml$/i.test(loc.hostname)) return false;
        if (/^\/(?:monitor|quarantine)\//i.test(loc.pathname)) return false;
        var nav = win.navigator as Navigator & { globalPrivacyControl?: boolean };
        if (nav.globalPrivacyControl === true || nav.doNotTrack === '1') return false;
        return true;
    }
    /* a same-origin parent that has the beacon already counts the visit; a cross-origin one throws */
    function parentHasBeacon(): boolean {
        try {
            return win.parent !== win && !!win.parent.document.querySelector(SELECTOR);
        } catch (_) { return false; }
    }
    try {
        if (!eligible() || doc.querySelector(SELECTOR) || parentHasBeacon()) return;
        var script = doc.createElement('script');
        script.defer = true;
        script.src = BEACON;
        script.setAttribute('data-cf-beacon', JSON.stringify({ token: TOKEN }));
        (doc.head || doc.documentElement).appendChild(script);
    } catch (_) { /* analytics never breaks a page */ }
})(window, document);
