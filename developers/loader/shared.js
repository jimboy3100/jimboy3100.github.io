/*
 * Legend Express: the bootstrap code both loaders share, the userscript (LMexpress/LMexpress.user.js) and the
 * extension (LMexpress/extension/content.js). developers/loader-build.js writes this file into both, between
 * their lmx-shared markers: edit it here and run
 *   node developers/loader-build.js
 * Each loader keeps its own browser adapter around it (how it is switched on, fetches the page, writes it
 * over agar.io's and where it keeps its saved release; the release record itself is shared). Plain ES5 that only declares things and reads the page load's
 * time, so it can come first in both.
 */

/* ---- single owner: with both loaders installed only one takes over agar.io's page. The one that does names
 * itself first, in sessionStorage and on <html>, as "<extension|userscript>:<performance.timeOrigin>". ---- */
var LMX_OWNER_KEY = 'lm-loader-owner', LMX_OWNER_ATTR = 'data-lm-loader';
var lmxTimeOrigin = '';
try { lmxTimeOrigin = String(performance.timeOrigin || performance.timing.navigationStart); } catch (e) { }
/* the loader that an owner record names when it is of this page load, else '' (a record with another
 * timeOrigin is from an earlier page load in this tab) */
function lmxLiveOwner(value) {
    var m = /^(extension|userscript):(.*)$/.exec(String(value || ''));
    return m && m[2] === lmxTimeOrigin ? m[1] : '';
}
/* the owner records of this page: sessionStorage, then the <html> attribute */
function lmxOwnerRecords() {
    var seen = [];
    try { seen.push(sessionStorage.getItem(LMX_OWNER_KEY)); } catch (e) { }
    try { seen.push(document.documentElement ? document.documentElement.getAttribute(LMX_OWNER_ATTR) : null); } catch (e) { }
    return seen;
}
function lmxClaimOwner(mark) {
    try { sessionStorage.setItem(LMX_OWNER_KEY, mark); } catch (e) { }
    try { if (document.documentElement) document.documentElement.setAttribute(LMX_OWNER_ATTR, mark); } catch (e) { }
}

/* ---- agar.io without the mod: the userscript's agar.io/normal leaves the note "go:<time>" (10 s) and sends
 * the tab to agar.io/; that load keeps it as "on", and a reload of it stays without the mod. ---- */
var LMX_VANILLA_KEY = 'lmx-vanilla';
function lmxVanillaWanted() {
    var note = '', nav = '';
    try { note = sessionStorage.getItem(LMX_VANILLA_KEY) || ''; } catch (e) { return false; }
    var m = /^go:(\d+)$/.exec(note);
    if (m) return Date.now() - Number(m[1]) < 10000;
    if (note !== 'on') return false;
    try {
        var entry = performance.getEntriesByType('navigation')[0];
        nav = entry ? entry.type : performance.navigation.type === 1 ? 'reload' : '';
    } catch (e) { }
    return nav === 'reload';
}

/* ---- diagnostics: the stages (ROUTING -> TAKEOVER -> LOADING -> INITIALIZING -> READY, or FAILED / RECOVERY)
 * with their times since startedAt, in sessionStorage "lmx-boot" ---- */
function lmxStage(diag, startedAt, next, info) {
    var t = 0;
    try { t = performance.now(); } catch (e) { }
    diag.states.push([next, Math.round(t - startedAt)]);
    if (info) diag.info = String(info);
    try { sessionStorage.setItem('lmx-boot', JSON.stringify(diag)); } catch (e) { }
}

/* ---- start timing, read before the takeover. early: none of agar.io's scripts ran yet; partial: its page is
 * still being read, but its first scripts ran (agar.io's game code is in its <head>, so it is running); late:
 * its whole page and game ran (a slow manager; an extension enabled or updated on an open agar.io tab). ---- */
function lmxStartTiming() {
    return document.readyState !== 'loading' ? 'late' : lmxAgarScriptRan() ? 'partial' : 'early';
}
function lmxAgarScriptRan() {
    /* a script of agar.io's page (in it from the start) that the page goes on after has run: the parser
     * waits for it. Its inline head scripts count too: they start its ad SDK and pixel, which are async
     * and still run after document.open(). Not counted: scripts added by a manager or another extension
     * (made with createElement, so async; or with an extension, blob: or data: address; or put in
     * <html> itself at document start, before agar.io's <head> existed) and non-JS ones (JSON data, modules). */
    var list = document.getElementsByTagName('script');
    for (var i = 0; i < list.length; i++) {
        var s = list[i];
        if (s === document.currentScript || s.async || s.defer) continue;
        if ((s.type && !/javascript/i.test(s.type)) || (s.src ? !/^https?:/i.test(s.src) : s.parentNode === document.documentElement)) continue;
        for (var n = s; n && n !== document; n = n.parentNode) if (n.nextSibling) return true;
    }
    return false;
}

/* ---- agar.io's ads on a partial or late start: agar.io's head (window.aiptag, then the async AdinPlay tag)
 * may already have started its ad SDK, which still runs after document.open(). Its automatic interstitial has
 * no ad unit in AdinPlay's agar.io config ("agar-io_interstitial", no adserver id), so GPT logged
 * "Invalid arguments: googletag.defineOutOfPageSlot(undefined, 5)" on the Legend page. Legend Mod shows no
 * agar.io ads: this script, written into the head of the page a loader writes over agar.io's, sets
 * aiptag.disableInterstitialAd, AdinPlay's own switch, in agar.io's world, so a tag still downloading starts
 * without it. It never creates or replaces aiptag (agar.io's head made it, with its own cmd queue); an early
 * start never has the tag, so then it is not written. ---- */
var LMX_AD_GUARD = '<script>try { if (window.aiptag) window.aiptag.disableInterstitialAd = true; } catch (e) { }</script>'; /* i18n-ok: code */

/* ---- lifecycle: the mod's init(<version>[, <loader>]) call at the end of the Legend page's body, after its
 * own scripts, with its readiness signal: the DOM events lmx-init-ok / lmx-init-missing (the loaders do not
 * run in the page's world) and html[data-lmx-init] for a page whose call ran while it was being written ---- */
/* LMexpress.js's init is a stand-in (init._lmStub) that keeps the call until modules/boot/init.js puts the
 * real one in its place, and modules/boot/init.js reports completion through LM.boot.initState ("ready" |
 * "failed"). The signal emits "ok" only when init is ready and the page resource barrier (if present) is ready; it emits "missing" on
 * "failed", _lmStubFailed, a thrown init(), or after the bounded wait.
 * A fixed failure category crosses the DOM boundary; detailed exceptions stay in the page console. */
function lmxAddInitCall(html, version, loaderName) {
    /* JSON quoting, with "<" escaped so the version text can never close the script tag */
    var args = JSON.stringify(version).replace(/</g, '\\u003c') + (loaderName ? ', ' + JSON.stringify(loaderName) : '');
    var call = '<script>' +
        '(function () {' +
        ' var root = document.documentElement, timer = null, settled = false;' +
        ' var lmxInit = function (s, reason) {' +
        ' clearTimeout(timer); timer = null;' +
        ' if (settled || !root || document.documentElement !== root) { settled = true; return; }' +
        ' settled = true;' +
        ' if (reason) root.setAttribute("data-lmx-init-reason", reason);' +
        ' root.setAttribute("data-lmx-init", s);' +
        ' document.dispatchEvent(new Event("lmx-init-" + s));' +
        ' };' +
        ' var lmxStarted = function (n) {' +
        ' if (settled || !root || document.documentElement !== root) { clearTimeout(timer); timer = null; settled = true; return; }' +
        ' var f = window.init, boot = window.LM && window.LM.boot, state = boot && boot.initState;' +
        ' var pageBoot = window._lmBootStatus;' +
        ' if (pageBoot && (pageBoot.stage === "failed" || pageBoot.stage === "stalled")) {' +
        ' lmxInit("missing", pageBoot.executionFailed ? "page execution failed" : pageBoot.failed ? "page resource failed" : pageBoot.stage === "stalled" ? "page startup stalled" : "page initialization failed"); return;' +
        ' }' +
        ' if (state === "ready" && (!pageBoot || pageBoot.stage === "ready")) { lmxInit("ok"); return; }' +
        ' if (state === "failed" || (f && f._lmStubFailed) || n >= 1200) {' +
        ' console.error("[LMexpress] init() did not complete: " + (state === "failed" ? (boot && boot.initError) || "initialization failed" : "modules/boot/init.js did not load"));' +
        ' lmxInit("missing", state === "failed" ? (boot.requiredFailed ? "required module failed" : "init state failed") : (f && f._lmStubFailed) ? "init module failed" : "init readiness timeout"); return;' +
        ' }' +
        ' timer = setTimeout(function () { lmxStarted(n + 1); }, 100);' +
        ' };' +
        ' if (typeof window.init === "function") {' +
        ' try { window.init(' + args + '); lmxStarted(0); }' +
        ' catch (e) { console.error("[LMexpress] init() failed", e); lmxInit("missing", "init threw"); }' +
        ' }' +
        ' else { console.error("[LMexpress] init() is missing: LMexpress.js did not load"); lmxInit("missing", "init unavailable"); }' +
        '})();' +
        '</script>';
    var bodyEnd = html.toLowerCase().lastIndexOf('</body>');
    if (bodyEnd === -1) return html + call;
    return html.slice(0, bodyEnd) + call + html.slice(bodyEnd);
}

/* Read only recognized diagnostic categories from the page; never persist arbitrary page text. */
function lmxInitFailureReason() {
    try {
        var reason = document.documentElement && document.documentElement.getAttribute('data-lmx-init-reason');
        if (/^(required module failed|init state failed|init module failed|init readiness timeout|init threw|init unavailable|page execution failed|page resource failed|page startup stalled|page initialization failed)$/.test(reason || '')) return reason;
    } catch (e) { }
    return 'init missing';
}

function lmxEscapeHtml(text) {
    return String(text).replace(/[&<>"']/g, function (ch) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
}

/* ---- release cache: the record of a saved play.html, the same in both loaders (each keeps it in its own
 * storage). A saved copy is used only when it is whole (length and FNV-1a checksum), is a Legend page and is
 * of this page address; LMX_FRESH_WAIT_MS is how long a fresh download may take before the saved copy runs,
 * LMX_CACHE_MAX_MS how old a saved copy may be to run before the download (older: only when it fails). ---- */
var LMX_CACHE_FORMAT = 2, LMX_FRESH_WAIT_MS = 400, LMX_CACHE_MAX_MS = 3 * 24 * 3600 * 1000;
function lmxChecksum(text) {
    var h = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h;
}
function lmxIsLegendHtml(html) {
    return typeof html === 'string' && html.length > 1000 && html.indexOf('/LMexpress/LMexpress.js') >= 0 && /<\/html>/i.test(html);
}
/* the record to save for a downloaded page, or null when it is not a Legend page (a portal or error page) */
function lmxMakeRelease(html, page) {
    if (!lmxIsLegendHtml(html)) return null;
    var v = /\?v=(\d+(?:\.\d+)*)/.exec(html);
    return { format: LMX_CACHE_FORMAT, page: page, release: v ? v[1] : '', length: html.length, sum: lmxChecksum(html), time: Date.now(), html: html };
}
function lmxUsableRelease(r, page) {
    return !!r && typeof r === 'object' && r.format === LMX_CACHE_FORMAT && r.page === page && lmxIsLegendHtml(r.html) &&
        r.html.length === r.length && lmxChecksum(r.html) === r.sum;
}
