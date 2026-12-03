// ==UserScript==
// @name         Legend Express Agar.io Extension
// @namespace    Legend Express Agario Mod
// @version      1.9.2
// @description  Agario Mod - Legend,Ogario,Kitty,Old Skins,Animated Skins,Language Packs,Manual User Scripts,Chat,60++ Macros/Hotkeys(Tricksplit,Doublesplit,Quick Feeding,Popsplit,Auto Coins,Freeze Cell Macro,Auto respawn)
// @homepage     https://jimboy3100.github.io
// @author       Jimboy3100
// @license      MIT
// @icon         https://jimboy3100.github.io/LMexpress/assets/icons/CropedImage128.gif
// @match        https://agar.io/*
// @downloadURL  https://jimboy3100.github.io/LMexpress/LMexpress.user.js
// @updateURL    https://jimboy3100.github.io/LMexpress/LMexpress.user.js
// @run-at       document-start
// @inject-into  auto
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.deleteValue
// @connect      hslo.io
// @connect      agartool.io
// @connect      imasters.org.ru
// @connect      cdn.ogario.ovh
// @connect      deltav4.glitch.me
// @connect      jimboy3100.github.io
// @connect      legendmod.ml
// ==/UserScript==

// Legend Mod by Jimboy3100
/*MIT License*/

/*
 * Legend Express loader (bootstrap controller).
 *
 * agar.io/<mode> picks what runs in place of agar.io's own page: Legend Mod's play.html (agar.io/,
 * /legendmod, /neo, /mobile and unknown paths), another page (/captcha), a userscript (/hslo,
 * /agartool), a notice (/vanilla, /ogario, /delta), or agar.io's own game page (/normal).
 *
 * Stages: ROUTING -> TAKEOVER -> LOADING -> INITIALIZING -> READY, and FAILED / RECOVERY from any of
 * them (at most one guarded reload per cause, never a loop). Parts, in this order:
 *   owner        only one loader per page: the Legend Express extension or this userscript
 *   router       the mode and the launch link (?sip= ?pass= ?replay= party)
 *   takeover     agar.io's page replaced at once by a local loading screen: nothing slow before it
 *   environment  Tampermonkey / Violentmonkey (GM_*), Greasemonkey 4 and Safari managers (GM.*), plain fetch
 *   transport    https-only downloads
 *   release      play.html kept in the manager's storage, checked on every visit
 *   loader       the page written, the mod's init(<version>) call after its own scripts
 *   lifecycle    init exactly once, its readiness signal
 *   recovery     a takeover that came after agar.io had started, a cached page that does not start
 *   diagnostics  sessionStorage "lmx-boot": the stages with their times, the source, any conflict
 * The owner records, the agar.io/normal note, the stage records, the init call with its signal and the release record are the
 * extension's code too (extension/content.js): developers/loader-build.js writes developers/loader/shared.js
 * into both, between the lmx-shared markers. Everything else here is this loader's own adapter.
 */
(function () {
'use strict';

/* lmx-shared:start */ /* GENERATED from developers/loader/shared.ts by developers/loader-build.js: edit it there */
/* ---- single owner: with both loaders installed only one takes over agar.io's page. The one that does names
 * itself first, in sessionStorage and on <html>, as "<extension|userscript>:<performance.timeOrigin>". ---- */
var LMX_OWNER_KEY = 'lm-loader-owner', LMX_OWNER_ATTR = 'data-lm-loader';
var lmxTimeOrigin = '';
try {
    lmxTimeOrigin = String(performance.timeOrigin || performance.timing.navigationStart);
}
catch (e) { }
/* the loader that an owner record names when it is of this page load, else '' (a record with another
 * timeOrigin is from an earlier page load in this tab) */
function lmxLiveOwner(value) {
    var m = /^(extension|userscript):(.*)$/.exec(String(value || ''));
    return m && m[2] === lmxTimeOrigin ? m[1] : '';
}
/* the owner records of this page: sessionStorage, then the <html> attribute */
function lmxOwnerRecords() {
    var seen = [];
    try {
        seen.push(sessionStorage.getItem(LMX_OWNER_KEY));
    }
    catch (e) { }
    try {
        seen.push(document.documentElement ? document.documentElement.getAttribute(LMX_OWNER_ATTR) : null);
    }
    catch (e) { }
    return seen;
}
function lmxClaimOwner(mark) {
    try {
        sessionStorage.setItem(LMX_OWNER_KEY, mark);
    }
    catch (e) { }
    try {
        if (document.documentElement)
            document.documentElement.setAttribute(LMX_OWNER_ATTR, mark);
    }
    catch (e) { }
}
/* ---- agar.io without the mod: the userscript's agar.io/normal leaves the note "go:<time>" (10 s) and sends
 * the tab to agar.io/; that load keeps it as "on", and a reload of it stays without the mod. ---- */
var LMX_VANILLA_KEY = 'lmx-vanilla';
function lmxVanillaWanted() {
    var note = '', nav = '';
    try {
        note = sessionStorage.getItem(LMX_VANILLA_KEY) || '';
    }
    catch (e) {
        return false;
    }
    var m = /^go:(\d+)$/.exec(note);
    if (m)
        return Date.now() - Number(m[1]) < 10000;
    if (note !== 'on')
        return false;
    try {
        var entry = performance.getEntriesByType('navigation')[0];
        nav = entry ? entry.type : performance.navigation.type === 1 ? 'reload' : '';
    }
    catch (e) { }
    return nav === 'reload';
}
/* ---- diagnostics: the stages (ROUTING -> TAKEOVER -> LOADING -> INITIALIZING -> READY, or FAILED / RECOVERY)
 * with their times since startedAt, in sessionStorage "lmx-boot" ---- */
function lmxStage(diag, startedAt, next, info) {
    var t = 0;
    try {
        t = performance.now();
    }
    catch (e) { }
    diag.states.push([next, Math.round(t - startedAt)]);
    if (info)
        diag.info = String(info);
    try {
        sessionStorage.setItem('lmx-boot', JSON.stringify(diag));
    }
    catch (e) { }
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
        if (s === document.currentScript || s.async || s.defer)
            continue;
        if ((s.type && !/javascript/i.test(s.type)) || (s.src ? !/^https?:/i.test(s.src) : s.parentNode === document.documentElement))
            continue;
        for (var n = s; n && n !== document; n = n.parentNode)
            if (n.nextSibling)
                return true;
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
        ' if (state === "ready" && !(boot && boot.requiredFailed) && !(f && f._lmStubFailed) && !window._lmStaticInitPending && (!pageBoot || pageBoot.stage === "ready")) { lmxInit("ok"); return; }' +
        ' if ((boot && boot.requiredFailed) || state === "failed" || (f && f._lmStubFailed) || n >= 1200) {' +
        ' console.error("[LMexpress] init() did not complete: " + ((boot && boot.requiredFailed) || state === "failed" ? (boot && boot.initError) || "initialization failed" : "modules/boot/init.js did not load"));' +
        ' lmxInit("missing", (boot && boot.requiredFailed) ? "required module failed" : state === "failed" ? "init state failed" : (f && f._lmStubFailed) ? "init module failed" : "init readiness timeout"); return;' +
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
    if (bodyEnd === -1)
        return html + call;
    return html.slice(0, bodyEnd) + call + html.slice(bodyEnd);
}
/* Read only recognized diagnostic categories from the page; never persist arbitrary page text. */
function lmxInitFailureReason() {
    try {
        var reason = document.documentElement && document.documentElement.getAttribute('data-lmx-init-reason');
        if (/^(required module failed|init state failed|init module failed|init readiness timeout|init threw|init unavailable|page execution failed|page resource failed|page startup stalled|page initialization failed)$/.test(reason || ''))
            return reason;
    }
    catch (e) { }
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
    if (!lmxIsLegendHtml(html))
        return null;
    var v = /\?v=(\d+(?:\.\d+)*)/.exec(html);
    return { format: LMX_CACHE_FORMAT, page: page, release: v ? v[1] : '', length: html.length, sum: lmxChecksum(html), time: Date.now(), html: html };
}
function lmxUsableRelease(r, page) {
    return !!r && typeof r === 'object' && r.format === LMX_CACHE_FORMAT && r.page === page && lmxIsLegendHtml(r.html) &&
        r.html.length === r.length && lmxChecksum(r.html) === r.sum;
}
var LMX_FAILED_RELEASE_KEY = 'lmx-failed-release';
function lmxReleaseId(r) {
    if (!r || typeof r !== 'object')
        return null;
    var sum = Number(r.sum), len = Number(r.length), fmt = Number(r.format);
    if (!r.page || !isFinite(sum) || !isFinite(len) || !isFinite(fmt))
        return null;
    return { format: fmt, page: String(r.page), sum: sum, length: len };
}
function lmxSameRelease(a, b) {
    var ia = lmxReleaseId(a), ib = lmxReleaseId(b);
    return !!ia && !!ib && ia.format === ib.format && ia.page === ib.page && ia.sum === ib.sum && ia.length === ib.length;
}
function lmxReadFailedRelease() {
    try {
        return lmxReleaseId(JSON.parse(sessionStorage.getItem(LMX_FAILED_RELEASE_KEY) || 'null'));
    }
    catch (e) {
        return null;
    }
}
function lmxMarkFailedRelease(r) {
    var id = lmxReleaseId(r);
    if (!id)
        return false;
    try {
        sessionStorage.setItem(LMX_FAILED_RELEASE_KEY, JSON.stringify(id));
        return true;
    }
    catch (e) {
        return false;
    }
}
function lmxClearFailedRelease() {
    try {
        sessionStorage.removeItem(LMX_FAILED_RELEASE_KEY);
    }
    catch (e) { }
}
/* ---- ordered DOM script loader: on agar.io a loader writes play.html through document.write(), where
 * Chrome blocks parser-inserted cross-origin <script src=...> tags. Replacing scripts from the first
 * blocking external tag onward with inert placeholders and inserting each batch dynamically via
 * createElement('script') with async = false keeps exact execution order with zero parser-blocking
 * document.write intervention, while letting inline boot/guard tags before it run immediately. ---- */
function lmxDecodeAttr(text) {
    return String(text)
        .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 10)); })
        .replace(/&#x([0-9a-f]+);/gi, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
        .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}
function lmxParseScriptAttrs(raw) {
    var out = { list: [] }, seen = {};
    var re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g, m;
    while ((m = re.exec(raw || ''))) {
        var name = m[1].toLowerCase();
        if (name === '/')
            continue;
        var val = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : (m[4] !== undefined ? m[4] : ''));
        var decoded = lmxDecodeAttr(val);
        out[name] = decoded;
        if (m[2] === undefined && m[3] === undefined && m[4] === undefined)
            out['has_' + name] = true;
        if (!seen[name]) {
            seen[name] = true;
            out.list.push([name, decoded]);
        }
    }
    return out;
}
function lmxIsJsScriptType(type) {
    if (!type)
        return true;
    var mime = String(type).split(';')[0].replace(/^\s+|\s+$/g, '').toLowerCase();
    return !mime || /^(?:text|application)\/(?:x-)?(?:ecma|java|live|j)?script$/i.test(mime);
}
function lmxIsOptionalScriptUrl(src, hasOpt) {
    if (hasOpt)
        return true;
    if (!src)
        return false;
    var h = '', p = '';
    var s = String(src);
    try {
        if (typeof URL === 'function') {
            var u = new URL(s, 'https://www.legendmod.ml/');
            h = u.hostname || '';
            p = u.pathname || '';
        }
    }
    catch (e) { }
    if (!p) {
        var m = /^[a-z]+:\/\/([^/?#:]+)(?::\d+)?(\/[^?#]*)?/i.exec(s);
        if (m) {
            h = m[1];
            p = m[2] || '/';
        }
        else {
            p = s.split(/[?#]/)[0];
            if (p.charAt(0) !== '/')
                p = '/' + p;
        }
    }
    if (h && !/^(?:www\.)?legendmod\.ml$|^jimboy3100\.github\.io$/i.test(h))
        return true;
    if (p.indexOf('/LMexpress/') !== 0 && p.indexOf('/lib/jquery-') !== 0 && !/^\/languages\/lm-(?:i18n|en)\.js$/i.test(p))
        return true;
    if (/\/LMexpress\/engine\/(?:skinregistry|skinresolver|quadtree|wasm_quadtree|mergetimer)\.js$/i.test(p))
        return true;
    return /\/LMexpress\/(?:addons\/|lm_extended_ui\.js$|modules\/(?:dyinglight\/dyinglight|ui\/(?:promo|effects))\.js$)/i.test(p);
}
function lmxPrepareOrderedWrite(html) {
    if (typeof html !== 'string' || !/<script\b/i.test(html))
        return html;
    var tokRe = /(<!--[\s\S]*?-->|<title\b[^>]*>[\s\S]*?<\/title\s*>|<textarea\b[^>]*>[\s\S]*?<\/textarea\s*>|<noscript\b[^>]*>[\s\S]*?<\/noscript\s*>)|(<script\b((?:[^>"']|"[^">]*"|'[^'>]*')*)>([\s\S]*?)<\/script\s*>)/gi;
    var tokens = [], m, firstBlockingExt = -1;
    while ((m = tokRe.exec(html))) {
        if (!m[2])
            continue;
        var attrs = lmxParseScriptAttrs(m[3]);
        var isClassicJs = lmxIsJsScriptType(attrs.type);
        var hasSrc = typeof attrs.src === 'string' && attrs.src.length > 0;
        var nonBlock = ('async' in attrs) || ('defer' in attrs) || /^module$/i.test(String(attrs.type || '').trim());
        var isInert = !isClassicJs && !/^module$/i.test(String(attrs.type || '').trim());
        if (!isInert && hasSrc && !nonBlock && firstBlockingExt < 0)
            firstBlockingExt = tokens.length;
        tokens.push({ start: m.index, end: tokRe.lastIndex, rawAttrs: m[3], body: m[4], attrs: attrs, hasSrc: hasSrc, nonBlock: nonBlock, isInert: isInert });
    }
    if (firstBlockingExt < 0)
        return html;
    var out = '', last = 0, steps = [], id = 0;
    for (var i = 0; i < tokens.length; i++) {
        var t = tokens[i];
        if (i < firstBlockingExt || t.isInert)
            continue;
        out += html.slice(last, t.start);
        last = t.end;
        var extra = [];
        for (var j = 0; j < t.attrs.list.length; j++) {
            var pair = t.attrs.list[j], k = pair[0], v = pair[1];
            if (k === 'src' || k === 'type' || k === 'async' || k === 'defer')
                continue;
            extra.push([k, v]);
        }
        var scriptType = /^module$/i.test(String(t.attrs.type || '').trim()) ? 'module' : '';
        if (t.hasSrc) {
            out += '<script type="application/x-lmx-pending" data-lmx-script="' + id + '"></script>';
            var kind = t.nonBlock ? 2 : 0;
            var opt = lmxIsOptionalScriptUrl(t.attrs.src, 'data-optional' in t.attrs) ? 1 : 0;
            steps.push({ i: id, k: kind, s: t.attrs.src, t: scriptType, a: extra, o: opt, ay: ('async' in t.attrs) ? 1 : 0, df: ('defer' in t.attrs) ? 1 : 0 });
        }
        else {
            out += '<script type="application/x-lmx-pending" data-lmx-script="' + id + '">' + t.body + '</script>';
            steps.push({ i: id, k: 1, t: scriptType, a: extra });
        }
        id++;
    }
    out += html.slice(last);
    var payload = JSON.stringify(steps).replace(/</g, '\\u003c');
    var runner = '<script id="lmx-script-runner">(function(){' + /* i18n-ok: code */
        'var steps=' + payload + ',markers={},seen={},dups={},list=document.querySelectorAll("script[data-lmx-script]"),root=document.documentElement,hasOwn=Object.prototype.hasOwnProperty,i,idx=0,aborted=false,activeClean=null;' +
        'function live(){if(aborted||!root||document.documentElement!==root)return false;var st=window._lmBootStatus;if(st&&(st.stage==="failed"||st.stage==="stalled"))return false;return true;}' +
        'function abortStale(){if(aborted)return;aborted=true;if(activeClean){try{activeClean();}catch(e){}}}' +
        'for(i=0;list.length>i;i++){var mk=list[i],k=mk.getAttribute("data-lmx-script");if(k!==null){if(hasOwn.call(seen,k)){dups[k]=true;delete markers[k];}else{seen[k]=true;markers[k]=mk;}}}' +
        'function applyAttrs(el,step){' +
        'var a=step.a||[],j;' +
        'for(j=0;a.length>j;j++){' +
        'var k=a[j][0],v=a[j][1];' +
        'if(k==="crossorigin"){el.crossOrigin=v||"anonymous";el.setAttribute(k,v);}' +
        'else if(k==="nomodule"){el.noModule=true;}' +
        'else if(k==="charset"){el.charset=v;}' +
        'else if(k==="integrity"){el.integrity=v;}' +
        'else if(k==="referrerpolicy"){el.referrerPolicy=v;}' +
        'else if(k==="fetchpriority"){el.fetchPriority=v;}' +
        'else{el.setAttribute(k,v);}' +
        '}' +
        'if(step.t)el.type=step.t;' +
        '}' +
        'function failRequired(src){' +
        'if(!live()){abortStale();return;}' +
        'abortStale();' +
        'var boot=(window.LM=window.LM||{}).boot=window.LM.boot||{};' +
        'boot.requiredFailed=src;boot.initState="failed";boot.initError="Required script failed: "+src;' +
        'if(window.init&&window.init._lmStub)window.init._lmStubFailed=true;' +
        'if(!root.getAttribute("data-lmx-init")){' +
        'root.setAttribute("data-lmx-init-reason","required module failed");' +
        'root.setAttribute("data-lmx-init","missing");' +
        'try{document.dispatchEvent(new Event("lmx-init-missing"));}catch(e){}' +
        '}' +
        '}' +
        'function validMarker(id){var k=String(id);if(hasOwn.call(dups,k)||!hasOwn.call(markers,k))return null;var m=markers[k];if(!m||!m.parentNode)return null;if(m.isConnected===false)return null;if(typeof root.contains==="function"){try{if(!root.contains(m))return null;}catch(e){}}if(m.tagName&&String(m.tagName).toUpperCase()!=="SCRIPT")return null;return m;}' +
        'function validateRequiredPlan(fromIdx){var j;for(j=fromIdx;steps.length>j;j++){var st=steps[j];if((st.k===1||!st.o)&&!validMarker(st.i))return st.s||((st.k===1?"inline-":"script-")+st.i);}return null;}' +
        'function spawnNonBlock(step){' +
        'if(!live()){abortStale();return false;}' +
        'var m=validMarker(step.i);' +
        'if(!m){if(!step.o){failRequired(step.s||("script-"+step.i));return false;}return true;}' +
        'var el=document.createElement("script");applyAttrs(el,step);' +
        'el.async=!!step.ay||!step.df;if(step.df)el.defer=true;el.src=step.s;' +
        'if(!live()||!validMarker(step.i)){if(!step.o)failRequired(step.s||("script-"+step.i));return false;}' +
        'm.parentNode.replaceChild(el,m);' +
        'return true;' +
        '}' +
        'function pump(){' +
        'if(!live()){abortStale();return;}' +
        'var badPlan=validateRequiredPlan(idx);' +
        'if(badPlan){failRequired(badPlan);return;}' +
        'while(live()&&steps.length>idx){' +
        'var step=steps[idx];' +
        'if(step.k===2){idx++;if(!spawnNonBlock(step))return;continue;}' +
        'if(step.k===1){' +
        'idx++;var m=validMarker(step.i);' +
        'if(!m){failRequired("inline-"+step.i);return;}' +
        'var el=document.createElement("script");applyAttrs(el,step);el.text=m.textContent||"";m.parentNode.replaceChild(el,m);' +
        'continue;' +
        '}' +
        'var batch=[];' +
        'while(steps.length>idx&&steps[idx].k===0){batch.push(steps[idx]);idx++;}' +
        'if(!batch.length)continue;' +
        'runBatch(batch);return;' +
        '}' +
        'if(!live())abortStale();' +
        '}' +
        'function runBatch(batch){' +
        'var left=batch.length,settled=false,items=[];' +
        'if(!live()){abortStale();return;}' +
        'for(var v=0;batch.length>v;v++){var bs=batch[v];if(!bs.o&&!validMarker(bs.i)){failRequired(bs.s||("script-"+bs.i));return;}}' +
        'var timer=setTimeout(function(){' +
        'if(settled)return;settled=true;' +
        'cleanAll();' +
        'if(!live()){abortStale();' +
        'for(var n=0;items.length>n;n++){var it=items[n];if(!it.done&&it.el.parentNode)try{it.el.parentNode.removeChild(it.el);}catch(e){}}' +
        'return;}' +
        'var bad=null,n;' +
        'for(n=0;items.length>n;n++){var it=items[n];if(!it.done&&!it.opt&&!bad)bad=it.src;if(!it.done&&it.el.parentNode)try{it.el.parentNode.removeChild(it.el);}catch(e){}}' +
        'if(bad){failRequired(bad);return;}' +
        'pump();' +
        '},45000);' +
        'function cleanAll(){clearTimeout(timer);if(activeClean===cleanAll)activeClean=null;for(var n=0;items.length>n;n++)items[n].clean();}' +
        'activeClean=cleanAll;' +
        'for(var n=0;batch.length>n;n++){(function(step){' +
        'if(settled||!live()){settled=true;abortStale();return;}' +
        'var m=validMarker(step.i);' +
        'if(!m){' +
        'if(!step.o){settled=true;cleanAll();for(var k=0;items.length>k;k++){var it=items[k];if(!it.done&&it.el.parentNode)try{it.el.parentNode.removeChild(it.el);}catch(e){}}failRequired(step.s||("script-"+step.i));return;}' +
        'left--;if(left===0&&!settled){settled=true;cleanAll();pump();}return;' +
        '}' +
        'var el=document.createElement("script");applyAttrs(el,step);el.async=false;' +
        'var rec={el:el,src:step.s,opt:!!step.o,done:false,clean:function(){el.removeEventListener("load",onLoad);el.removeEventListener("error",onErr);}};' +
        'function onLoad(){if(rec.done)return;rec.done=true;rec.clean();if(settled)return;if(!live()){settled=true;abortStale();return;}left--;if(left===0){settled=true;cleanAll();pump();}}' +
        'function onErr(){if(rec.done)return;rec.done=true;rec.clean();if(settled)return;if(!live()){settled=true;abortStale();return;}if(!rec.opt){settled=true;cleanAll();for(var k=0;items.length>k;k++){var it=items[k];if(!it.done&&it.el.parentNode)try{it.el.parentNode.removeChild(it.el);}catch(e){}}failRequired(rec.src);return;}left--;if(left===0){settled=true;cleanAll();pump();}}' +
        'el.addEventListener("load",onLoad);el.addEventListener("error",onErr);' +
        'items.push(rec);' +
        'el.src=step.s;' +
        'if(!validMarker(step.i)){rec.clean();items.pop();if(!step.o){settled=true;cleanAll();for(var k=0;items.length>k;k++){var it=items[k];if(!it.done&&it.el.parentNode)try{it.el.parentNode.removeChild(it.el);}catch(e){}}failRequired(step.s||("script-"+step.i));return;}left--;if(left===0&&!settled){settled=true;cleanAll();pump();}return;}' +
        'm.parentNode.replaceChild(el,m);' +
        '})(batch[n]);}' +
        '}' +
        'pump();' +
        '})();</script>';
    var bodyEnd = out.toLowerCase().lastIndexOf('</body>');
    if (bodyEnd === -1)
        return out + runner;
    return out.slice(0, bodyEnd) + runner + out.slice(bodyEnd);
}
/* lmx-shared:end */

/* ---- owner: the first statement. Another loader of this same page load (same timeOrigin) already
 * owns it: do nothing. A value from an earlier page load in this tab is not live. ---- */
var LOADER = 'userscript';
var timeOrigin = lmxTimeOrigin;
var OWNER = LOADER + ':' + timeOrigin;
if (lmxOwnerRecords().some(lmxLiveOwner)) return;
function claimOwner() { lmxClaimOwner(OWNER); }
claimOwner();

/* ---- router ---- */
var startedAt = 0;
try { startedAt = performance.now(); } catch (e) { }
/* Change to make browsers fetch a fresh play.html instead of a cached copy (also starts a new release cache) */
var pageVersion = 2;
var legendPage = 'https://www.legendmod.ml/play.html?' + pageVersion;
/*
 * page:   HTML page written over agar.io
 * script: userscript fetched and run
 * legend: the page is Legend Mod's play.html, so it gets the init(<version>) call and the release cache
 * extra:  userscript run on top of the Legend page
 * base:   address the page's relative links resolve against (written at agar.io/normal/ too)
 * notice: { title, text, host, link, linkText } page shown instead (the mod's server is gone): text keys,
 *         host goes into the text's {0}
 */
var modes = {
    legendmod: { page: legendPage, legend: true },
    /* agar.io without the mod: agar.io serves its game only at "/" (/normal, like every other path, is
     * its 404 page). Its front page is downloaded and written here only where the tab cannot simply be
     * sent to agar.io/ untouched (see vanilla below) */
    normal:    { page: 'https://agar.io/', base: 'https://agar.io/' },
    hslo:      { script: 'https://hslo.io/install.user.js' },
    agartool:  { script: 'https://www.agartool.io/agartool.user.js' },
    /* Checked 2026-11: imasters.org.ru no longer answers over https (http only, which is
     * refused here), cdn.ogario.ovh does not resolve, and deltav4.glitch.me only redirects to
     * the Delta install page. Show a page with the right link instead of a blank page. */
    vanilla:   { notice: { title: 'lmx.us.vanillaOffline', text: 'lmx.us.noHttps', host: 'imasters.org.ru' } },
    ogario:    { notice: { title: 'lmx.us.ogarioOffline', text: 'lmx.us.serverGone', host: 'cdn.ogario.ovh' } },
    delta:     { notice: { title: 'lmx.us.deltaSeparate', text: 'lmx.us.deltaOwnScript', link: 'https://greasyfork.org/scripts/399197-delta-v4', linkText: 'lmx.us.deltaInstall' } },
    neo:       { page: legendPage, legend: true, extra: 'https://jimboy3100.github.io/LMexpress/addons/compatibility/Neoprivate.js' },
    mobile:    { page: legendPage, legend: true, extra: 'https://www.legendmod.ml/LMexpress/addons/gamepad.user.js' },
    captcha:   { page: 'https://www.legendmod.ml/LMexpress/engine/captcha.html' }
};
/* "/Normal/" and "/normal" are the same mode */
var modeName = location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
var mode = Object.prototype.hasOwnProperty.call(modes, modeName) ? modes[modeName] : modes.legendmod;
/*
 * vanilla: agar.io/normal plays agar.io without the mod in agar.io's own page, not a copy downloaded and
 * written over another one. /normal leaves a note in sessionStorage (VANILLA_KEY "go:<time>", 10 s) and sends
 * the tab to agar.io/; that load sees the note, keeps it as "on" and leaves agar.io's page alone (this loader
 * stays the owner, so the extension leaves it alone too). A reload of that page stays without the mod;
 * any other visit to agar.io/ loads Legend Mod and drops the note. Where that cannot work, agar.io's front
 * page is downloaded and written as before (modes.normal): with the Legend Express extension switched on,
 * agar.io/ arrives as /legendmod/ (its redirect rule comes before any script), and without sessionStorage
 * /normal does it itself. The extension (content.js) reads the same note.
 */
var VANILLA_KEY = LMX_VANILLA_KEY;
var vanillaWanted = lmxVanillaWanted;
if (modeName === 'normal' && !vanillaWanted()) {
    var noted = false;
    try { sessionStorage.setItem(VANILLA_KEY, 'go:' + Date.now()); noted = /^go:/.test(sessionStorage.getItem(VANILLA_KEY) || ''); } catch (e) { }
    if (noted) {
        location.replace('https://agar.io/' + location.search + location.hash);
        return;
    }
} else if (modeName === '' || modeName === 'legendmod') {
    if (vanillaWanted()) {
        try { sessionStorage.setItem(VANILLA_KEY, 'on'); } catch (e) { }
        if (modeName === '') {
            try { sessionStorage.setItem('lmx-boot', JSON.stringify({ loader: LOADER, mode: '/', states: [['ROUTING', 0], ['READY', 0]], info: 'vanilla' })); } catch (e) { }
            return;
        }
        mode = modes.normal;
    } else {
        try { sessionStorage.removeItem(VANILLA_KEY); } catch (e) { }
    }
}
/* early, partial or late (the shared lmxStartTiming): a partial or late start gets the same recovery */
var timing = lmxStartTiming();
var startedLate = timing !== 'early';

/* ---- takeover: agar.io's page is replaced by a loading screen in the player's menu colours.
 * document.open() stops its parser and drops the rest of it with its scripts. Not window.stop(): it
 * marks the parser as aborted, and the browser then ignored the later write of the mode's page
 * (a white page). Nothing of agar.io is disabled: WebSocket, timers, fetch... stay as they are.
 * One exception on a partial or late start: AdinPlay's interstitial is switched off in agar.io's world at the
 * takeover (LMX_AD_GUARD of the shared part: agar.io's ad SDK may already have started). ---- */
var themeBg = '#00243e', themeBar = '#01d9cc';
var adGuard = startedLate ? LMX_AD_GUARD : '';
try {
    var savedTheme = JSON.parse(localStorage.getItem('ogarioThemeSettings') || '{}');
    if (/^#[0-9a-f]{3,8}$/i.test(savedTheme.menuPanelColor || '')) themeBg = savedTheme.menuPanelColor;
    if (/^#[0-9a-f]{3,8}$/i.test(savedTheme.menuMainColor || '')) themeBar = savedTheme.menuMainColor;
} catch (e) { }
/* the same look as play.html's own loading screen (#lm-boot), which takes over from it */
try {
    writeDocument('<!DOCTYPE html><html ' + LMX_OWNER_ATTR + '="' + OWNER + '"><head><meta charset="utf-8">' + adGuard +
        '<meta name="viewport" content="width=device-width, initial-scale=1"><title>Legend Mod</title></head>' +
        '<body style="margin:0;background:' + themeBg + ';"><div id="lmx-loading" style="position:fixed;left:0;top:0;right:0;bottom:0;' +
        'z-index:2147483000;background:' + themeBg + ';color:#fff;font:15px/1.5 Ubuntu,Arial,sans-serif;display:flex;' + /* i18n-ok: style */
        'align-items:center;justify-content:center;"><div style="width:min(360px,80vw);text-align:center;">' +
        '<div style="font-size:26px;font-weight:700;letter-spacing:1px;">Legend Mod</div>' +
        '<div id="lmx-loading-text" style="margin:10px 0 12px;opacity:.85;min-height:22px;"></div>' +
        '<div style="height:6px;border-radius:3px;background:rgba(255,255,255,.15);overflow:hidden;">' +
        '<div style="height:100%;width:3%;border-radius:3px;background:' + themeBar + ';"></div></div>' +
        '<div id="lmx-loading-note" style="margin-top:8px;font-size:12px;opacity:.6;min-height:18px;"></div></div></div></body></html>');
} catch (e) { }
claimOwner();
var tookOverAt = 0;
try { tookOverAt = performance.now(); } catch (e) { }

/*
 * Texts in the language chosen in Legend Mod (agar.io's localStorage languagemod, 1 English ... 16 Italian;
 * never chosen: the browser's, else English). A userscript cannot load the mod's language files, so
 * developers/i18n/extension.js writes them in here from developers/i18n/src (lmx.us.*, lmx.ext.*, boot.loading).
 */
/* i18n:texts-start */ /* GENERATED by developers/i18n/extension.js: change the texts in developers/i18n/src */
var LMX_US_TEXTS = {
    "boot.loading": ["Loading... please wait", "\u03a6\u03cc\u03c1\u03c4\u03c9\u03c3\u03b7... \u03c0\u03b1\u03c1\u03b1\u03ba\u03b1\u03bb\u03ce \u03c0\u03b5\u03c1\u03b9\u03bc\u03ad\u03bd\u03b5\u03c4\u03b5", "Cargando... por favor espere", "\u0417\u0430\u0440\u0435\u0436\u0434\u0430\u043d\u0435... \u043c\u043e\u043b\u044f, \u0438\u0437\u0447\u0430\u043a\u0430\u0439\u0442\u0435", "Chargement... veuillez patienter", "\u062c\u0627\u0631\u064d \u0627\u0644\u062a\u062d\u0645\u064a\u0644... \u064a\u0631\u062c\u0649 \u0627\u0644\u0627\u0646\u062a\u0638\u0627\u0631", "\u8f09\u5165\u4e2d... \u8acb\u7a0d\u5019", "\u0417\u0430\u0433\u0440\u0443\u0437\u043a\u0430... \u043f\u043e\u0436\u0430\u043b\u0443\u0439\u0441\u0442\u0430, \u043f\u043e\u0434\u043e\u0436\u0434\u0438\u0442\u0435", "Wird geladen... bitte warten", "Y\u00fckleniyor... l\u00fctfen bekleyin", "\u0141adowanie... prosz\u0119 czeka\u0107", "Laden... even geduld", "Carregando... aguarde", "Memuat... harap tunggu", "\u8aad\u307f\u8fbc\u307f\u4e2d...\u304a\u5f85\u3061\u304f\u3060\u3055\u3044", "Caricamento... attendere"],
    "lmx.ext.library": ["Mod library (GitHub)", "\u0392\u03b9\u03b2\u03bb\u03b9\u03bf\u03b8\u03ae\u03ba\u03b7 mod (GitHub)", "Biblioteca del mod (GitHub)", "\u0411\u0438\u0431\u043b\u0438\u043e\u0442\u0435\u043a\u0430 \u043d\u0430 \u043c\u043e\u0434\u0430 (GitHub)", "Biblioth\u00e8que du mod (GitHub)", "\u0645\u0643\u062a\u0628\u0629 \u0627\u0644\u0645\u0648\u062f (GitHub)", "\u6a21\u7d44\u8cc7\u6e90\u5eab\uff08GitHub\uff09", "\u0411\u0438\u0431\u043b\u0438\u043e\u0442\u0435\u043a\u0430 \u043c\u043e\u0434\u0430 (GitHub)", "Mod-Bibliothek (GitHub)", "Mod k\u00fct\u00fcphanesi (GitHub)", "Biblioteka moda (GitHub)", "Modbibliotheek (GitHub)", "Biblioteca do mod (GitHub)", "Pustaka mod (GitHub)", "MOD\u30e9\u30a4\u30d6\u30e9\u30ea (GitHub)", "Libreria mod (GitHub)"],
    "lmx.ext.tryAgain": ["Try again", "\u0394\u03bf\u03ba\u03af\u03bc\u03b1\u03c3\u03b5 \u03be\u03b1\u03bd\u03ac", "Reintentar", "\u041e\u043f\u0438\u0442\u0430\u0439 \u043e\u0442\u043d\u043e\u0432\u043e", "R\u00e9essayer", "\u062d\u0627\u0648\u0644 \u0645\u0631\u0629 \u0623\u062e\u0631\u0649", "\u518d\u8a66\u4e00\u6b21", "\u041f\u043e\u043f\u0440\u043e\u0431\u043e\u0432\u0430\u0442\u044c \u0441\u043d\u043e\u0432\u0430", "Erneut versuchen", "Tekrar dene", "Spr\u00f3buj ponownie", "Opnieuw proberen", "Tentar novamente", "Coba lagi", "\u518d\u8a66\u884c", "Riprova"],
    "lmx.ext.website": ["Legend Mod website", "\u0399\u03c3\u03c4\u03cc\u03c4\u03bf\u03c0\u03bf\u03c2 Legend Mod", "Web de Legend Mod", "\u0421\u0430\u0439\u0442 \u043d\u0430 Legend Mod", "Site de Legend Mod", "\u0645\u0648\u0642\u0639 Legend Mod", "Legend Mod \u7db2\u7ad9", "\u0421\u0430\u0439\u0442 Legend Mod", "Legend-Mod-Website", "Legend Mod web sitesi", "Strona Legend Mod", "Legend Mod-website", "Site do Legend Mod", "Situs Legend Mod", "Legend Mod\u306e\u30a6\u30a7\u30d6\u30b5\u30a4\u30c8", "Sito di Legend Mod"],
    "lmx.us.couldNotLoad": ["Legend Express could not load this mode", "\u03a4\u03bf Legend Express \u03b4\u03b5\u03bd \u03bc\u03c0\u03cc\u03c1\u03b5\u03c3\u03b5 \u03bd\u03b1 \u03c6\u03bf\u03c1\u03c4\u03ce\u03c3\u03b5\u03b9 \u03b1\u03c5\u03c4\u03ae \u03c4\u03b7 \u03bb\u03b5\u03b9\u03c4\u03bf\u03c5\u03c1\u03b3\u03af\u03b1", "Legend Express no pudo cargar este modo", "Legend Express \u043d\u0435 \u0443\u0441\u043f\u044f \u0434\u0430 \u0437\u0430\u0440\u0435\u0434\u0438 \u0442\u043e\u0437\u0438 \u0440\u0435\u0436\u0438\u043c", "Legend Express n'a pas pu charger ce mode", "\u062a\u0639\u0630\u0651\u0631 \u0639\u0644\u0649 Legend Express \u062a\u062d\u0645\u064a\u0644 \u0647\u0630\u0627 \u0627\u0644\u0648\u0636\u0639", "Legend Express \u7121\u6cd5\u8f09\u5165\u6b64\u6a21\u5f0f", "Legend Express \u043d\u0435 \u0441\u043c\u043e\u0433 \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044c \u044d\u0442\u043e\u0442 \u0440\u0435\u0436\u0438\u043c", "Legend Express konnte diesen Modus nicht laden", "Legend Express bu modu y\u00fckleyemedi", "Legend Express nie m\u00f3g\u0142 wczyta\u0107 tego trybu", "Legend Express kon deze modus niet laden", "O Legend Express n\u00e3o conseguiu carregar este modo", "Legend Express gagal memuat mode ini", "Legend Express\u306f\u3053\u306e\u30e2\u30fc\u30c9\u3092\u8aad\u307f\u8fbc\u3081\u307e\u305b\u3093\u3067\u3057\u305f", "Legend Express non \u00e8 riuscito a caricare questa modalit\u00e0"],
    "lmx.us.deltaInstall": ["Open the Delta install page", "\u0386\u03bd\u03bf\u03b9\u03b3\u03bc\u03b1 \u03c4\u03b7\u03c2 \u03c3\u03b5\u03bb\u03af\u03b4\u03b1\u03c2 \u03b5\u03b3\u03ba\u03b1\u03c4\u03ac\u03c3\u03c4\u03b1\u03c3\u03b7\u03c2 \u03c4\u03bf\u03c5 Delta", "Abrir la p\u00e1gina de instalaci\u00f3n de Delta", "\u041e\u0442\u0432\u043e\u0440\u0438 \u0441\u0442\u0440\u0430\u043d\u0438\u0446\u0430\u0442\u0430 \u0437\u0430 \u0438\u043d\u0441\u0442\u0430\u043b\u0438\u0440\u0430\u043d\u0435 \u043d\u0430 Delta", "Ouvrir la page d'installation de Delta", "\u0627\u0641\u062a\u062d \u0635\u0641\u062d\u0629 \u062a\u062b\u0628\u064a\u062a Delta", "\u958b\u555f Delta \u5b89\u88dd\u9801\u9762", "\u041e\u0442\u043a\u0440\u044b\u0442\u044c \u0441\u0442\u0440\u0430\u043d\u0438\u0446\u0443 \u0443\u0441\u0442\u0430\u043d\u043e\u0432\u043a\u0438 Delta", "Delta-Installationsseite \u00f6ffnen", "Delta kurulum sayfas\u0131n\u0131 a\u00e7", "Otw\u00f3rz stron\u0119 instalacji Delta", "Open de installatiepagina van Delta", "Abrir a p\u00e1gina de instala\u00e7\u00e3o do Delta", "Buka halaman instalasi Delta", "Delta\u306e\u30a4\u30f3\u30b9\u30c8\u30fc\u30eb\u30da\u30fc\u30b8\u3092\u958b\u304f", "Apri la pagina di installazione di Delta"],
    "lmx.us.deltaOwnScript": ["Delta has its own userscript.", "\u03a4\u03bf Delta \u03ad\u03c7\u03b5\u03b9 \u03b4\u03b9\u03ba\u03cc \u03c4\u03bf\u03c5 \u03c3\u03b5\u03bd\u03ac\u03c1\u03b9\u03bf \u03c7\u03c1\u03ae\u03c3\u03c4\u03b7.", "Delta tiene su propio userscript.", "Delta \u0438\u043c\u0430 \u0441\u043e\u0431\u0441\u0442\u0432\u0435\u043d \u043f\u043e\u0442\u0440\u0435\u0431\u0438\u0442\u0435\u043b\u0441\u043a\u0438 \u0441\u043a\u0440\u0438\u043f\u0442.", "Delta a son propre userscript.", "\u0644\u062f\u0649 Delta \u0633\u0643\u0631\u0628\u062a \u0645\u0633\u062a\u062e\u062f\u0645 \u062e\u0627\u0635 \u0628\u0647.", "Delta \u6709\u81ea\u5df1\u7684\u4f7f\u7528\u8005\u8173\u672c\u3002", "\u0423 Delta \u0435\u0441\u0442\u044c \u0441\u043e\u0431\u0441\u0442\u0432\u0435\u043d\u043d\u044b\u0439 \u044e\u0437\u0435\u0440\u0441\u043a\u0440\u0438\u043f\u0442.", "Delta hat ein eigenes Userscript.", "Delta'n\u0131n kendi kullan\u0131c\u0131 beti\u011fi var.", "Delta ma w\u0142asny skrypt u\u017cytkownika.", "Delta heeft een eigen userscript.", "O Delta tem seu pr\u00f3prio script.", "Delta memiliki userscript sendiri.", "Delta\u306b\u306f\u72ec\u81ea\u306e\u30e6\u30fc\u30b6\u30fc\u30b9\u30af\u30ea\u30d7\u30c8\u304c\u3042\u308a\u307e\u3059\u3002", "Delta ha il proprio userscript."],
    "lmx.us.deltaSeparate": ["Delta is installed separately", "\u03a4\u03bf Delta \u03b5\u03b3\u03ba\u03b1\u03b8\u03af\u03c3\u03c4\u03b1\u03c4\u03b1\u03b9 \u03be\u03b5\u03c7\u03c9\u03c1\u03b9\u03c3\u03c4\u03ac", "Delta se instala por separado", "Delta \u0441\u0435 \u0438\u043d\u0441\u0442\u0430\u043b\u0438\u0440\u0430 \u043e\u0442\u0434\u0435\u043b\u043d\u043e", "Delta s'installe s\u00e9par\u00e9ment", "\u064a\u064f\u062b\u0628\u064e\u0651\u062a Delta \u0628\u0634\u0643\u0644 \u0645\u0646\u0641\u0635\u0644", "Delta \u9700\u53e6\u5916\u5b89\u88dd", "Delta \u0443\u0441\u0442\u0430\u043d\u0430\u0432\u043b\u0438\u0432\u0430\u0435\u0442\u0441\u044f \u043e\u0442\u0434\u0435\u043b\u044c\u043d\u043e", "Delta wird separat installiert", "Delta ayr\u0131 olarak kurulur", "Delta instaluje si\u0119 osobno", "Delta wordt apart ge\u00efnstalleerd", "O Delta \u00e9 instalado separadamente", "Delta diinstal secara terpisah", "Delta\u306f\u5225\u9014\u30a4\u30f3\u30b9\u30c8\u30fc\u30eb\u3057\u307e\u3059", "Delta si installa separatamente"],
    "lmx.us.donate": ["Donate to Legend Mod", "\u0394\u03c9\u03c1\u03b5\u03ac \u03c3\u03c4\u03bf Legend Mod", "Donar a Legend Mod", "\u0414\u0430\u0440\u0438 \u043d\u0430 Legend Mod", "Faire un don \u00e0 Legend Mod", "\u062a\u0628\u0631\u0651\u0639 \u0644\u0640 Legend Mod", "\u8d0a\u52a9 Legend Mod", "\u041f\u043e\u0434\u0434\u0435\u0440\u0436\u0430\u0442\u044c Legend Mod", "F\u00fcr Legend Mod spenden", "Legend Mod'a ba\u011f\u0131\u015f yap", "Wesprzyj Legend Mod", "Doneer aan Legend Mod", "Doar para o Legend Mod", "Donasi untuk Legend Mod", "Legend Mod\u306b\u5bc4\u4ed8", "Dona a Legend Mod"],
    "lmx.us.network": ["network error", "\u03c3\u03c6\u03ac\u03bb\u03bc\u03b1 \u03b4\u03b9\u03ba\u03c4\u03cd\u03bf\u03c5", "error de red", "\u043c\u0440\u0435\u0436\u043e\u0432\u0430 \u0433\u0440\u0435\u0448\u043a\u0430", "erreur r\u00e9seau", "\u062e\u0637\u0623 \u0641\u064a \u0627\u0644\u0634\u0628\u0643\u0629", "\u7db2\u8def\u932f\u8aa4", "\u043e\u0448\u0438\u0431\u043a\u0430 \u0441\u0435\u0442\u0438", "Netzwerkfehler", "a\u011f hatas\u0131", "b\u0142\u0105d sieci", "netwerkfout", "erro de rede", "kesalahan jaringan", "\u30cd\u30c3\u30c8\u30ef\u30fc\u30af\u30a8\u30e9\u30fc", "errore di rete"],
    "lmx.us.noHttps": ["Its server ({0}) no longer serves the script over https.", "\u039f server \u03c4\u03bf\u03c5 ({0}) \u03b4\u03b5\u03bd \u03c0\u03b1\u03c1\u03ad\u03c7\u03b5\u03b9 \u03c0\u03bb\u03ad\u03bf\u03bd \u03c4\u03bf \u03c3\u03b5\u03bd\u03ac\u03c1\u03b9\u03bf \u03bc\u03ad\u03c3\u03c9 https.", "Su servidor ({0}) ya no ofrece el script por https.", "\u0421\u044a\u0440\u0432\u044a\u0440\u044a\u0442 \u043c\u0443 ({0}) \u0432\u0435\u0447\u0435 \u043d\u0435 \u043f\u0440\u0435\u0434\u043e\u0441\u0442\u0430\u0432\u044f \u0441\u043a\u0440\u0438\u043f\u0442\u0430 \u043f\u0440\u0435\u0437 https.", "Son serveur ({0}) ne fournit plus le script en https.", "\u062e\u0627\u062f\u0645\u0647 ({0}) \u0644\u0645 \u064a\u0639\u062f \u064a\u0642\u062f\u0651\u0645 \u0627\u0644\u0633\u0643\u0631\u0628\u062a \u0639\u0628\u0631 https.", "\u5176\u4f3a\u670d\u5668\uff08{0}\uff09\u5df2\u4e0d\u518d\u900f\u904e https \u63d0\u4f9b\u8173\u672c\u3002", "\u0415\u0433\u043e \u0441\u0435\u0440\u0432\u0435\u0440 ({0}) \u0431\u043e\u043b\u044c\u0448\u0435 \u043d\u0435 \u043e\u0442\u0434\u0430\u0451\u0442 \u0441\u043a\u0440\u0438\u043f\u0442 \u043f\u043e https.", "Sein Server ({0}) liefert das Skript nicht mehr \u00fcber https.", "Sunucusu ({0}) art\u0131k beti\u011fi https \u00fczerinden sunmuyor.", "Jego serwer ({0}) nie udost\u0119pnia ju\u017c skryptu przez https.", "Zijn server ({0}) levert het script niet meer via https.", "O servidor ({0}) n\u00e3o fornece mais o script via https.", "Servernya ({0}) tidak lagi menyediakan skrip melalui https.", "\u30b5\u30fc\u30d0\u30fc\uff08{0}\uff09\u306fhttps\u3067\u30b9\u30af\u30ea\u30d7\u30c8\u3092\u914d\u4fe1\u3057\u3066\u3044\u307e\u305b\u3093\u3002", "Il server ({0}) non fornisce pi\u00f9 lo script via https."],
    "lmx.us.notHttps": ["not https", "\u03cc\u03c7\u03b9 https", "no es https", "\u043d\u0435 \u0435 https", "pas en https", "\u0644\u064a\u0633 https", "\u4e0d\u662f https", "\u043d\u0435 https", "kein https", "https de\u011fil", "nie https", "geen https", "n\u00e3o \u00e9 https", "bukan https", "https\u3067\u306f\u3042\u308a\u307e\u305b\u3093", "non https"],
    "lmx.us.ogarioOffline": ["OGARio is offline", "\u03a4\u03bf OGARio \u03b5\u03af\u03bd\u03b1\u03b9 \u03b5\u03ba\u03c4\u03cc\u03c2 \u03bb\u03b5\u03b9\u03c4\u03bf\u03c5\u03c1\u03b3\u03af\u03b1\u03c2", "OGARio no est\u00e1 disponible", "OGARio \u0435 \u043e\u0444\u043b\u0430\u0439\u043d", "OGARio est hors ligne", "OGARio \u063a\u064a\u0631 \u0645\u062a\u0627\u062d", "OGARio \u5df2\u96e2\u7dda", "OGARio \u043d\u0435\u0434\u043e\u0441\u0442\u0443\u043f\u0435\u043d", "OGARio ist offline", "OGARio \u00e7evrim d\u0131\u015f\u0131", "OGARio jest niedost\u0119pny", "OGARio is offline", "O OGARio est\u00e1 offline", "OGARio offline", "OGARio\u306f\u30aa\u30d5\u30e9\u30a4\u30f3\u3067\u3059", "OGARio \u00e8 offline"],
    "lmx.us.playLegend": ["Play with Legend Mod", "\u03a0\u03b1\u03af\u03be\u03b5 \u03bc\u03b5 \u03c4\u03bf Legend Mod", "Jugar con Legend Mod", "\u0418\u0433\u0440\u0430\u0439 \u0441 Legend Mod", "Jouer avec Legend Mod", "\u0627\u0644\u0639\u0628 \u0645\u0639 Legend Mod", "\u4f7f\u7528 Legend Mod \u904a\u73a9", "\u0418\u0433\u0440\u0430\u0442\u044c \u0441 Legend Mod", "Mit Legend Mod spielen", "Legend Mod ile oyna", "Graj z Legend Mod", "Spelen met Legend Mod", "Jogar com Legend Mod", "Main dengan Legend Mod", "Legend Mod\u3067\u30d7\u30ec\u30a4", "Gioca con Legend Mod"],
    "lmx.us.playNoMods": ["Play without mods", "\u03a0\u03b1\u03af\u03be\u03b5 \u03c7\u03c9\u03c1\u03af\u03c2 mods", "Jugar sin mods", "\u0418\u0433\u0440\u0430\u0439 \u0431\u0435\u0437 \u043c\u043e\u0434\u043e\u0432\u0435", "Jouer sans mods", "\u0627\u0644\u0639\u0628 \u0628\u062f\u0648\u0646 \u0645\u0648\u062f\u0627\u062a", "\u4e0d\u4f7f\u7528\u6a21\u7d44\u904a\u73a9", "\u0418\u0433\u0440\u0430\u0442\u044c \u0431\u0435\u0437 \u043c\u043e\u0434\u043e\u0432", "Ohne Mods spielen", "Modsuz oyna", "Graj bez mod\u00f3w", "Spelen zonder mods", "Jogar sem mods", "Main tanpa mod", "MOD\u306a\u3057\u3067\u30d7\u30ec\u30a4", "Gioca senza mod"],
    "lmx.us.playVanilla": ["Play agar.io without the mod", "\u03a0\u03b1\u03af\u03be\u03b5 agar.io \u03c7\u03c9\u03c1\u03af\u03c2 \u03c4\u03bf mod", "Jugar a agar.io sin el mod", "\u0418\u0433\u0440\u0430\u0439 agar.io \u0431\u0435\u0437 \u043c\u043e\u0434\u0430", "Jouer \u00e0 agar.io sans le mod", "\u0627\u0644\u0639\u0628 agar.io \u0628\u062f\u0648\u0646 \u0627\u0644\u0645\u0648\u062f", "\u4e0d\u4f7f\u7528\u6a21\u7d44\u73a9 agar.io", "\u0418\u0433\u0440\u0430\u0442\u044c \u0432 agar.io \u0431\u0435\u0437 \u043c\u043e\u0434\u0430", "agar.io ohne den Mod spielen", "agar.io'yu mod olmadan oyna", "Graj w agar.io bez moda", "agar.io spelen zonder de mod", "Jogar agar.io sem o mod", "Main agar.io tanpa mod", "MOD\u306a\u3057\u3067agar.io\u3092\u30d7\u30ec\u30a4", "Gioca ad agar.io senza mod"],
    "lmx.us.redirected": ["redirected off https to {0}", "\u03b1\u03bd\u03b1\u03ba\u03b1\u03c4\u03b5\u03cd\u03b8\u03c5\u03bd\u03c3\u03b7 \u03b5\u03ba\u03c4\u03cc\u03c2 https \u03c0\u03c1\u03bf\u03c2 {0}", "redirigido fuera de https a {0}", "\u043f\u0440\u0435\u043d\u0430\u0441\u043e\u0447\u0435\u043d\u043e \u0438\u0437\u0432\u044a\u043d https \u043a\u044a\u043c {0}", "redirig\u00e9 hors https vers {0}", "\u0623\u064f\u0639\u064a\u062f \u0627\u0644\u062a\u0648\u062c\u064a\u0647 \u062e\u0627\u0631\u062c https \u0625\u0644\u0649 {0}", "\u88ab\u91cd\u65b0\u5c0e\u5411\u96e2\u958b https \u81f3 {0}", "\u043f\u0435\u0440\u0435\u043d\u0430\u043f\u0440\u0430\u0432\u043b\u0435\u043d\u043e \u0431\u0435\u0437 https \u043d\u0430 {0}", "ohne https umgeleitet nach {0}", "https d\u0131\u015f\u0131na y\u00f6nlendirildi: {0}", "przekierowano poza https do {0}", "zonder https doorgestuurd naar {0}", "redirecionado de https para {0}", "dialihkan dari https ke {0}", "https\u304b\u3089{0}\u306b\u30ea\u30c0\u30a4\u30ec\u30af\u30c8\u3055\u308c\u307e\u3057\u305f", "reindirizzato da https a {0}"],
    "lmx.us.restartOnce": ["Agar.io started first: restarting once so that only Legend Mod runs", "\u03a4\u03bf Agar.io \u03be\u03b5\u03ba\u03af\u03bd\u03b7\u03c3\u03b5 \u03c0\u03c1\u03ce\u03c4\u03bf: \u03b3\u03af\u03bd\u03b5\u03c4\u03b1\u03b9 \u03bc\u03af\u03b1 \u03b5\u03c0\u03b1\u03bd\u03b5\u03ba\u03ba\u03af\u03bd\u03b7\u03c3\u03b7 \u03ce\u03c3\u03c4\u03b5 \u03bd\u03b1 \u03c4\u03c1\u03ad\u03c7\u03b5\u03b9 \u03bc\u03cc\u03bd\u03bf \u03c4\u03bf Legend Mod", "Agar.io arranc\u00f3 primero: reiniciando una vez para que solo funcione Legend Mod", "Agar.io \u0441\u0442\u0430\u0440\u0442\u0438\u0440\u0430 \u043f\u044a\u0440\u0432\u0438: \u0440\u0435\u0441\u0442\u0430\u0440\u0442\u0438\u0440\u0430\u043d\u0435 \u0432\u0435\u0434\u043d\u044a\u0436, \u0437\u0430 \u0434\u0430 \u0440\u0430\u0431\u043e\u0442\u0438 \u0441\u0430\u043c\u043e Legend Mod", "Agar.io a d\u00e9marr\u00e9 en premier : red\u00e9marrage unique pour que seul Legend Mod tourne", "\u0628\u062f\u0623 Agar.io \u0623\u0648\u0644\u0627\u064b: \u0625\u0639\u0627\u062f\u0629 \u062a\u0634\u063a\u064a\u0644 \u0645\u0631\u0629 \u0648\u0627\u062d\u062f\u0629 \u0644\u064a\u0639\u0645\u0644 Legend Mod \u0648\u062d\u062f\u0647", "Agar.io \u5148\u555f\u52d5\u4e86\uff1a\u91cd\u65b0\u555f\u52d5\u4e00\u6b21\uff0c\u8b93\u53ea\u6709 Legend Mod \u57f7\u884c", "Agar.io \u0437\u0430\u043f\u0443\u0441\u0442\u0438\u043b\u0441\u044f \u043f\u0435\u0440\u0432\u044b\u043c: \u043e\u0434\u0438\u043d \u043f\u0435\u0440\u0435\u0437\u0430\u043f\u0443\u0441\u043a, \u0447\u0442\u043e\u0431\u044b \u0440\u0430\u0431\u043e\u0442\u0430\u043b \u0442\u043e\u043b\u044c\u043a\u043e Legend Mod", "Agar.io ist zuerst gestartet: einmaliger Neustart, damit nur Legend Mod l\u00e4uft", "Agar.io \u00f6nce ba\u015flad\u0131: yaln\u0131zca Legend Mod \u00e7al\u0131\u015fs\u0131n diye bir kez yeniden ba\u015flat\u0131l\u0131yor", "Agar.io uruchomi\u0142 si\u0119 pierwszy: jednorazowy restart, aby dzia\u0142a\u0142 tylko Legend Mod", "Agar.io startte eerst: \u00e9\u00e9n keer herstarten zodat alleen Legend Mod draait", "O Agar.io iniciou primeiro: reiniciando uma vez para que s\u00f3 o Legend Mod rode", "Agar.io berjalan lebih dulu: memulai ulang sekali agar hanya Legend Mod yang berjalan", "Agar.io\u304c\u5148\u306b\u8d77\u52d5\u3057\u307e\u3057\u305f\uff1aLegend Mod\u3060\u3051\u304c\u52d5\u304f\u3088\u3046\u4e00\u5ea6\u3060\u3051\u518d\u8d77\u52d5\u3057\u307e\u3059", "Agar.io \u00e8 partito per primo: riavvio una volta perch\u00e9 giri solo Legend Mod"],
    "lmx.us.serverGone": ["Its server ({0}) no longer exists.", "\u039f server \u03c4\u03bf\u03c5 ({0}) \u03b4\u03b5\u03bd \u03c5\u03c0\u03ac\u03c1\u03c7\u03b5\u03b9 \u03c0\u03b9\u03b1.", "Su servidor ({0}) ya no existe.", "\u0421\u044a\u0440\u0432\u044a\u0440\u044a\u0442 \u043c\u0443 ({0}) \u0432\u0435\u0447\u0435 \u043d\u0435 \u0441\u044a\u0449\u0435\u0441\u0442\u0432\u0443\u0432\u0430.", "Son serveur ({0}) n'existe plus.", "\u062e\u0627\u062f\u0645\u0647 ({0}) \u0644\u0645 \u064a\u0639\u062f \u0645\u0648\u062c\u0648\u062f\u064b\u0627.", "\u5176\u4f3a\u670d\u5668\uff08{0}\uff09\u5df2\u4e0d\u5b58\u5728\u3002", "\u0415\u0433\u043e \u0441\u0435\u0440\u0432\u0435\u0440 ({0}) \u0431\u043e\u043b\u044c\u0448\u0435 \u043d\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442.", "Sein Server ({0}) existiert nicht mehr.", "Sunucusu ({0}) art\u0131k yok.", "Jego serwer ({0}) ju\u017c nie istnieje.", "Zijn server ({0}) bestaat niet meer.", "O servidor ({0}) n\u00e3o existe mais.", "Servernya ({0}) sudah tidak ada.", "\u30b5\u30fc\u30d0\u30fc\uff08{0}\uff09\u306f\u5b58\u5728\u3057\u307e\u305b\u3093\u3002", "Il server ({0}) non esiste pi\u00f9."],
    "lmx.us.status": ["status {0}", "\u03ba\u03b1\u03c4\u03ac\u03c3\u03c4\u03b1\u03c3\u03b7 {0}", "estado {0}", "\u0441\u0442\u0430\u0442\u0443\u0441 {0}", "statut {0}", "\u0627\u0644\u062d\u0627\u0644\u0629 {0}", "\u72c0\u614b {0}", "\u0441\u0442\u0430\u0442\u0443\u0441 {0}", "Status {0}", "durum {0}", "status {0}", "status {0}", "status {0}", "status {0}", "\u30b9\u30c6\u30fc\u30bf\u30b9 {0}", "stato {0}"],
    "lmx.us.timeout": ["timed out after {0} s", "\u03bb\u03ae\u03be\u03b7 \u03c7\u03c1\u03cc\u03bd\u03bf\u03c5 \u03bc\u03b5\u03c4\u03ac \u03b1\u03c0\u03cc {0} \u03b4", "tiempo agotado tras {0} s", "\u0438\u0437\u0442\u0435\u0447\u0435 \u0432\u0440\u0435\u043c\u0435\u0442\u043e \u0441\u043b\u0435\u0434 {0} s", "d\u00e9lai d\u00e9pass\u00e9 apr\u00e8s {0} s", "\u0627\u0646\u062a\u0647\u062a \u0627\u0644\u0645\u0647\u0644\u0629 \u0628\u0639\u062f {0} \u062b", "{0} \u79d2\u5f8c\u903e\u6642", "\u0432\u0440\u0435\u043c\u044f \u043e\u0436\u0438\u0434\u0430\u043d\u0438\u044f \u0438\u0441\u0442\u0435\u043a\u043b\u043e \u0447\u0435\u0440\u0435\u0437 {0} \u0441", "Zeit\u00fcberschreitung nach {0} s", "{0} sn sonra zaman a\u015f\u0131m\u0131", "przekroczono czas po {0} s", "time-out na {0} s", "tempo limite ap\u00f3s {0} s", "waktu habis setelah {0} dtk", "{0}\u79d2\u3067\u30bf\u30a4\u30e0\u30a2\u30a6\u30c8", "tempo scaduto dopo {0} s"],
    "lmx.us.vanillaOffline": ["Vanilla mod is offline", "\u03a4\u03bf Vanilla mod \u03b5\u03af\u03bd\u03b1\u03b9 \u03b5\u03ba\u03c4\u03cc\u03c2 \u03bb\u03b5\u03b9\u03c4\u03bf\u03c5\u03c1\u03b3\u03af\u03b1\u03c2", "El mod Vanilla no est\u00e1 disponible", "Vanilla \u043c\u043e\u0434\u044a\u0442 \u0435 \u043e\u0444\u043b\u0430\u0439\u043d", "Le mod Vanilla est hors ligne", "\u0645\u0648\u062f Vanilla \u063a\u064a\u0631 \u0645\u062a\u0627\u062d", "Vanilla \u6a21\u7d44\u5df2\u96e2\u7dda", "\u041c\u043e\u0434 Vanilla \u043d\u0435\u0434\u043e\u0441\u0442\u0443\u043f\u0435\u043d", "Der Vanilla-Mod ist offline", "Vanilla modu \u00e7evrim d\u0131\u015f\u0131", "Mod Vanilla jest niedost\u0119pny", "De Vanilla-mod is offline", "O mod Vanilla est\u00e1 offline", "Mod Vanilla offline", "Vanilla MOD\u306f\u30aa\u30d5\u30e9\u30a4\u30f3\u3067\u3059", "Il mod Vanilla \u00e8 offline"]
};
/* i18n:texts-end */
var lmxLang = (function () {
    var n = 0;
    try { n = parseInt(localStorage.getItem('languagemod'), 10) || 0; } catch (e) { }
    if (n >= 1 && n <= 16) return n;
    var codes = ['en', 'el', 'es', 'bg', 'fr', 'ar', 'zh', 'ru', 'de', 'tr', 'pl', 'nl', 'pt', 'id', 'ja', 'it'];
    var two = String(navigator.language || '').slice(0, 2).toLowerCase();
    /* older Android WebViews report Indonesian with the old code "in" */
    var i = codes.indexOf(two === 'in' ? 'id' : two);
    return i >= 0 ? i + 1 : 1;
})();
/* the text of key in the chosen language (English when it has none); {0} {1} take vars[0] vars[1] */
function lmxText(key, vars) {
    var row = LMX_US_TEXTS[key];
    var text = row ? (row[lmxLang - 1] || row[0]) : key;
    return vars == null ? text : text.replace(/\{(\d+)\}/g, function (m, i) { return vars[i] != null ? String(vars[i]) : m; });
}
function setLoadingText(id, text) {
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = text;
    if (lmxLang === 6) el.dir = 'rtl';
}
setLoadingText('lmx-loading-text', lmxText('boot.loading'));

/* ---- environment: GM_* (Tampermonkey, Violentmonkey), GM.* (Greasemonkey 4, Safari managers) ---- */
var hasGM = typeof GM !== 'undefined' && GM;
var gmInfo = typeof GM_info !== 'undefined' ? GM_info : (hasGM && GM.info) || { script: { version: '1.9.2' } };
var gmXhr = typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest
    : hasGM && typeof GM.xmlHttpRequest === 'function' ? function (o) { return GM.xmlHttpRequest(o); } : null;
var modVersion = String((gmInfo.script && gmInfo.script.version) || '1.9.2');
var requestTimeoutMs = 30000;
/* The /neo and /mobile add-on scripts run this long after the Legend page is written */
var extraScriptDelayMs = 5000;
/* the manager's own storage (not agar.io's localStorage, which Legend Mod exports with the settings);
 * synchronous in Tampermonkey and Violentmonkey, a promise in Greasemonkey 4; else localStorage */
var store = {
    get: function (key, cb) {
        try { if (typeof GM_getValue === 'function') { cb(GM_getValue(key, null)); return; } } catch (e) { }
        try { if (hasGM && typeof GM.getValue === 'function') { GM.getValue(key, null).then(cb, function () { cb(null); }); return; } } catch (e) { }
        var v = null;
        try { v = JSON.parse(localStorage.getItem('lmx-' + key) || 'null'); } catch (e) { }
        cb(v);
    },
    set: function (key, value) {
        try { if (typeof GM_setValue === 'function') { GM_setValue(key, value); return; } } catch (e) { }
        try { if (hasGM && typeof GM.setValue === 'function') { GM.setValue(key, value).then(null, function () { }); return; } } catch (e) { }
        try { localStorage.setItem('lmx-' + key, JSON.stringify(value)); } catch (e) { }
    },
    remove: function (key, cb) {
        var done = false, timer = null;
        function settle(problem) {
            if (done) return;
            done = true;
            if (timer) clearTimeout(timer);
            if (cb) cb(problem || '');
        }
        if (cb) timer = setTimeout(function () { settle('cache removal unavailable'); }, 10000);
        try {
            if (typeof GM_deleteValue === 'function') { GM_deleteValue(key); settle(''); return; }
        } catch (e) { settle('cache removal unavailable'); return; }
        try {
            if (hasGM && typeof GM.deleteValue === 'function') {
                var p = GM.deleteValue(key);
                if (p && typeof p.then === 'function') {
                    p.then(function () { settle(''); }, function () { settle('cache removal unavailable'); });
                } else {
                    settle('');
                }
                return;
            }
        } catch (e) { settle('cache removal unavailable'); return; }
        try { localStorage.removeItem('lmx-' + key); settle(''); } catch (e) { settle('cache removal unavailable'); }
    }
};
function dropRelease(then) {
    store.remove(CACHE_KEY, function (problem) {
        if (problem) console.error('[LMexpress] Could not remove cached release: ' + problem);
        if (then) then(problem);
    });
}
function peekSyncRelease() {
    try { if (typeof GM_getValue === 'function') return GM_getValue(CACHE_KEY, null); } catch (e) { }
    if (hasGM && typeof GM.getValue === 'function' && typeof GM_deleteValue !== 'function') return undefined;
    try { return JSON.parse(localStorage.getItem('lmx-' + CACHE_KEY) || 'null'); } catch (e) { }
    return undefined;
}
function hasReplacementRelease(failedRelease, replacementA, replacementB) {
    var rA = replacementA && lmxUsableRelease(replacementA, legendPage) ? replacementA : null;
    if (rA && !lmxSameRelease(rA, failedRelease)) return true;
    var rB = replacementB && lmxUsableRelease(replacementB, legendPage) ? replacementB : null;
    if (rB && !lmxSameRelease(rB, failedRelease)) return true;
    var cur = peekSyncRelease();
    return !!(cur && lmxUsableRelease(cur, legendPage) && !lmxSameRelease(cur, failedRelease));
}

/* ---- diagnostics ---- */
var diag = {
    loader: LOADER, version: modVersion, manager: String(gmInfo.scriptHandler || '') + (gmInfo.version ? ' ' + gmInfo.version : ''),
    mode: modeName || '/', timing: timing, startMs: Math.round(startedAt), takeoverMs: Math.round(tookOverAt - startedAt),
    states: [], source: '', release: '', conflict: ''
};
var writeGen = 0;
function go(next, info) { lmxStage(diag, startedAt, next, info); }
go('ROUTING');
go('TAKEOVER');

/* ---- recovery: a takeover after agar.io had started cannot stop its already running code (game socket,
 * timers, worker). One reload fixes it when the manager was only slow this time (the first page after the
 * browser started). Guarded per tab for a minute: never a loop. Where a reload did not help, the next
 * visits for 3 days do not reload; the Legend page then cancels agar.io's leftover timers and frames. ---- */
var RECOVER_KEY = 'lmx-recover', NO_RELOAD_KEY = 'lmx-late-noreload', NO_RELOAD_MS = 3 * 24 * 3600 * 1000;
var CACHE_RELOAD_KEY = 'lmxUserCacheReload', CACHE_RECOVER_KEY = 'lmxUserCacheRecoveryPending';
function recentRecovery(kind) {
    try {
        var r = JSON.parse(sessionStorage.getItem(RECOVER_KEY) || 'null');
        return !!r && r.kind === kind && Date.now() - r.t < 60000;
    } catch (e) { return false; }
}
/* the reload is guarded with sessionStorage: without it (blocked storage) there is no reload at all */
function guardedReload(kind, url) {
    try {
        sessionStorage.setItem(RECOVER_KEY, JSON.stringify({ kind: kind, t: Date.now() }));
        if (!recentRecovery(kind)) return false;
    } catch (e) { return false; }
    go('RECOVERY', kind);
    if (url && url !== location.href) location.replace(url); else location.reload();
    return true;
}
function cacheRecoveryBlocked() {
    try {
        if (sessionStorage.getItem(CACHE_RECOVER_KEY) === '1') return true;
        var last = Number(sessionStorage.getItem(CACHE_RELOAD_KEY) || 0);
        return !!last && Date.now() - last < 60000;
    } catch (e) { return true; }
}
function guardedCacheReload() {
    if (cacheRecoveryBlocked()) return false;
    try {
        var now = String(Date.now());
        sessionStorage.setItem(CACHE_RELOAD_KEY, now);
        sessionStorage.setItem(CACHE_RECOVER_KEY, '1');
        if (sessionStorage.getItem(CACHE_RELOAD_KEY) !== now || sessionStorage.getItem(CACHE_RECOVER_KEY) !== '1') return false;
    } catch (e) { return false; }
    go('RECOVERY', 'cache');
    location.reload();
    return true;
}
function clearCacheRecovery() {
    try { sessionStorage.removeItem(CACHE_RECOVER_KEY); } catch (e) { }
}
/* the link agar.io was opened with: a late start comes after agar.io's own code, which may have
 * changed the address (its path or query) */
function launchUrl() {
    if (startedLate) {
        try {
            var nav = performance.getEntriesByType('navigation')[0];
            var navUrl = nav && String(nav.name || '');
            if (navUrl.indexOf(location.origin + '/') === 0 && navUrl.split('#')[0] !== location.href.split('#')[0]) {
                return navUrl.indexOf('#') < 0 ? navUrl + location.hash : navUrl;
            }
        } catch (e) { }
    }
    return location.href;
}
var cancelLeftovers = false;
if (startedLate) {
    var noReload = false;
    try { noReload = Date.now() - (+localStorage.getItem(NO_RELOAD_KEY) || 0) < NO_RELOAD_MS; } catch (e) { }
    if (recentRecovery('late')) {
        /* reloaded a moment ago and still late: reloading does not help in this browser */
        try { localStorage.setItem(NO_RELOAD_KEY, String(Date.now())); } catch (e) { }
        noReload = true;
    }
    if (!noReload) {
        setLoadingText('lmx-loading-note', lmxText('lmx.us.restartOnce'));
        if (guardedReload('late', launchUrl())) return;
    }
    diag.conflict = 'late-start';
    cancelLeftovers = true;
    console.warn('[LMexpress] agar.io had started before Legend Express: its running code cannot be stopped without a reload');
} else if (recentRecovery('late')) {
    /* the reload helped: a later late start in this tab gets its own reload */
    diag.conflict = 'late-start-reloaded';
    try { sessionStorage.removeItem(RECOVER_KEY); localStorage.removeItem(NO_RELOAD_KEY); } catch (e) { }
}

var menu = typeof GM_registerMenuCommand === 'function' ? GM_registerMenuCommand : null;
if (menu) {
    try {
        menu(lmxText('lmx.ext.website'), function () {
            window.open('https://jimboy3100.github.io');
        }, 'w');
        menu(lmxText('lmx.ext.library'), function () {
            window.open('https://github.com/jimboy3100/jimboy3100.github.io/');
        }, 'l');
        menu(lmxText('lmx.us.donate'), function () {
            window.open('https://www.paypal.com/cgi-bin/webscr?cmd=_s-xclick&hosted_button_id=CM3GDVCW6PBF6');
        }, 'd');
    } catch (e) { }
}

/*
 * LMexpress.js reads the launch link (?sip=, ?pass=, ?replay=...) from localStorage "url".
 * Save it on every visit that loads the Legend page. It used to be saved on agar.io/ only,
 * so a later visit to agar.io/legendmod re-applied the previous link's server or replay.
 */
if (mode.legend) {
    /* agar.io/ sent to agar.io/legendmod/ by the Legend Express extension's redirect rule (both loaders
     * installed, this one first): the address bar shows agar.io/ again with its ?query and #hash, as the
     * extension does, before the launch link is saved */
    if (location.pathname === '/legendmod/') {
        try { history.replaceState(history.state, '', '/' + location.search + location.hash); } catch (e) { }
    }
    try {
        localStorage.setItem('url', launchUrl());
    } catch (e) {
        console.error('[LMexpress] Could not save the launch link', e);
    }
    /* per tab too: "url" is shared by every agar.io tab, so two tabs loading at once took each other's link */
    try { sessionStorage.setItem('lm-launch-url', JSON.stringify({ o: timeOrigin, url: launchUrl() })); } catch (e) { }
}

/* the release cache (below) */
var CACHE_KEY = 'release-' + pageVersion;

go('LOADING');
if (mode.notice) {
    showLoaderPage(lmxText(mode.notice.title), lmxText(mode.notice.text, [mode.notice.host]), mode.notice.link, mode.notice.linkText && lmxText(mode.notice.linkText));
    go('READY');
} else if (mode.legend) {
    loadLegendPage();
} else if (mode.page) {
    loadPage(mode.page);
} else {
    runUserscript(mode.script, true);
}

/* ---- release cache: the last play.html, checked on every visit. A fresh copy that answers within
 * LMX_FRESH_WAIT_MS is used (a new release at once); a slower one is saved for the next visit while the saved
 * copy runs. A saved copy that is damaged (its checksum), older than LMX_CACHE_MAX_MS or not a Legend page is
 * not used; one that does not start the mod (no init) is dropped and the page loaded once more. ---- */
/* the release record (lmxMakeRelease, lmxUsableRelease) is the shared part's */
function loadLegendPage() {
    store.get(CACHE_KEY, function (saved) {
        var bypass = false;
        try { bypass = sessionStorage.getItem('lmx-boot-retry') === '1'; sessionStorage.removeItem('lmx-boot-retry'); } catch (e) { }
        var failedId = lmxReadFailedRelease();
        var usable = !bypass && lmxUsableRelease(saved, legendPage) ? saved : null;
        var failedMatch = !!(usable && failedId && lmxSameRelease(usable, failedId));
        var cached = failedMatch ? null : usable;
        if (saved && !usable) {
            diag.conflict = diag.conflict || (bypass ? 'manual-retry' : 'cache-damaged');
            try { sessionStorage.setItem('lmx-boot', JSON.stringify(diag)); } catch (e) { }
            if (!bypass) store.remove(CACHE_KEY);
        } else if (failedMatch) {
            diag.conflict = diag.conflict || 'cache-init-failed';
            try { sessionStorage.setItem('lmx-boot', JSON.stringify(diag)); } catch (e) { }
        }
        var recent = cached && Date.now() - cached.time < LMX_CACHE_MAX_MS;
        var written = false, latestSaved = null, externalSaved = null, retryTimer = null, fetchAborted = false;
        var gmListenerId = null;
        function cleanupFetch() {
            if (gmListenerId !== null && typeof GM_removeValueChangeListener === 'function') {
                try { GM_removeValueChangeListener(gmListenerId); } catch (e) { }
                gmListenerId = null;
            }
            try {
                if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
                    window.removeEventListener('pagehide', abortFetch);
                }
            } catch (e) { }
        }
        function abortFetch() {
            fetchAborted = true;
            if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
            cleanupFetch();
        }
        try {
            if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
                window.addEventListener('pagehide', abortFetch);
            }
        } catch (e) { }
        if (typeof GM_addValueChangeListener === 'function') {
            try {
                gmListenerId = GM_addValueChangeListener(CACHE_KEY, function (name, oldVal, newVal, remote) {
                    if (remote && newVal) externalSaved = newVal;
                });
            } catch (e) { gmListenerId = null; }
        }
        var write = function (html, source, release) {
            if (written || fetchAborted) return;
            written = true;
            clearTimeout(wait);
            diag.source = source;
            diag.release = release ? release.release : '';
            writeLegendPage(html, source, {
                release: release || null,
                abortFetch: abortFetch,
                cleanupFetch: cleanupFetch,
                hasReplacement: function (failedRel) {
                    return hasReplacementRelease(failedRel, latestSaved, externalSaved);
                }
            });
        };
        var wait = recent ? setTimeout(function () { write(cached.html, 'cache', cached); }, LMX_FRESH_WAIT_MS) : null;
        var tries = 0;
        var fetchFresh = function () {
            if (fetchAborted) return;
            tries++;
            fetchText(legendPage, true, function (html) {
                if (fetchAborted) return;
                var fresh = lmxMakeRelease(html, legendPage);
                var blockedFresh = !!(fresh && lmxSameRelease(fresh, lmxReadFailedRelease()));
                if (fresh && !blockedFresh && (!cached || fresh.sum !== cached.sum || Date.now() - cached.time > 3600000)) {
                    store.set(CACHE_KEY, fresh);
                    latestSaved = fresh;
                }
                /* not a Legend page (a portal or error page): the saved release, when there is one */
                if (!fresh) {
                    if (written || fetchAborted) return;
                    if (cached) { write(cached.html, recent ? 'cache' : 'stale', cached); return; }
                    if (tries < 2) { retryTimer = setTimeout(fetchFresh, 1500); return; }
                    abortFetch();
                    showLoadError(legendPage, 'invalid-legend-page');
                    return;
                }
                write(html, 'network', fresh);
            }, function (problem, err, retry) {
                if (written || fetchAborted) return;
                if (cached) { write(cached.html, recent ? 'cache' : 'stale', cached); return; }
                if (retry && tries < 2) { retryTimer = setTimeout(fetchFresh, 1500); return; }
                console.error('[LMexpress] Could not load page ' + legendPage + ' (' + problem + ')', err || '');
                abortFetch();
                showLoadError(legendPage, problem);
            });
        };
        fetchFresh();
    });
}

/* ---- loader + lifecycle: the Legend page written over agar.io, then init(<version>) once ---- */
function writeLegendPage(html, source, boot) {
    var gen = ++writeGen;
    go('INITIALIZING', source);
    var page = addInitCall(html);
    if (cancelLeftovers) page = addLeftoverCancel(page);
    page = lmxPrepareOrderedWrite(page);
    var settled = false, handledFailure = false, activeRoot = null, postWriteRoot = null, extraTimer = null, pageUnloading = false, hideAttached = false, postHideAttached = false;
    function onHide() {
        pageUnloading = true;
        cancelExtra();
        if (boot && boot.abortFetch) boot.abortFetch();
    }
    function cancelExtra() {
        if (extraTimer) { clearTimeout(extraTimer); extraTimer = null; }
        if (hideAttached) {
            hideAttached = false;
            try { if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('pagehide', onHide); } catch (e) { }
        }
        if (postHideAttached) {
            postHideAttached = false;
            try { if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('pagehide', onHide); } catch (e) { }
        }
    }
    var readinessTimer = setTimeout(function () {
        if (settled || gen !== writeGen) return;
        if (postWriteRoot && document.documentElement !== postWriteRoot) {
            cancelExtra();
            if (boot && boot.abortFetch) boot.abortFetch();
            return;
        }
        if (boot && boot.abortFetch) boot.abortFetch();
        var bs = typeof window !== 'undefined' && window._lmBootStatus;
        var lmb = typeof window !== 'undefined' && window.LM && window.LM.boot;
        var barrierTerminal = !!(bs && (bs.stage === 'failed' || bs.stage === 'stalled' || (bs.failed || 0) > 0 || (bs.executionFailed || 0) > 0)) ||
            !!(lmb && (lmb.requiredFailed || lmb.initState === 'failed'));
        if (barrierTerminal) {
            settled = true;
            cancelExtra();
            if (boot && boot.release) lmxMarkFailedRelease(boot.release);
            go('FAILED', (bs && bs.reason) || (lmb && lmb.initError) || 'init signal timeout');
            return;
        }
        go('FAILED', 'init signal timeout');
    }, 135000);
    function scheduleExtra() {
        if (!mode.extra || extraTimer || pageUnloading || gen !== writeGen) return;
        if (!hideAttached) {
            try {
                if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
                    window.addEventListener('pagehide', onHide);
                    hideAttached = true;
                }
            } catch (e) { }
        }
        extraTimer = setTimeout(function () {
            extraTimer = null;
            if (gen !== writeGen || pageUnloading || (activeRoot && document.documentElement !== activeRoot)) {
                cancelExtra();
                return;
            }
            runUserscript(mode.extra, false, function () {
                return gen === writeGen && !pageUnloading && (!activeRoot || document.documentElement === activeRoot);
            }, cancelExtra);
        }, extraScriptDelayMs);
    }
    if (!writePage(page, function (started) {
        if (gen !== writeGen) return;
        if (postWriteRoot && document.documentElement !== postWriteRoot) {
            cancelExtra();
            if (boot && boot.abortFetch) boot.abortFetch();
            return;
        }
        if (started) {
            if (settled) return;
            settled = true;
            clearTimeout(readinessTimer);
            clearCacheRecovery();
            lmxClearFailedRelease();
            if (boot && boot.cleanupFetch) boot.cleanupFetch();
            if (!mode.extra) cancelExtra();
            try { activeRoot = activeRoot || document.documentElement; } catch (e) { }
            go('READY');
            scheduleExtra();
            return;
        }
        if (settled || handledFailure) return;
        settled = true;
        handledFailure = true;
        clearTimeout(readinessTimer);
        cancelExtra();
        if (boot && boot.abortFetch) boot.abortFetch();
        if (boot && boot.release) lmxMarkFailedRelease(boot.release);
        /* a saved page that does not start the mod: drop it unless a newer replacement is already saved, and reload once */
        if (source !== 'network') {
            if (boot && boot.hasReplacement && boot.hasReplacement(boot.release)) {
                if (guardedCacheReload()) return;
                go('FAILED', lmxInitFailureReason());
                return;
            }
            dropRelease(function (problem) {
                if (gen !== writeGen || (postWriteRoot && document.documentElement !== postWriteRoot)) return;
                if (problem) { go('FAILED', problem); return; }
                if (guardedCacheReload()) return;
                go('FAILED', lmxInitFailureReason());
            });
            return;
        }
        go('FAILED', lmxInitFailureReason());
    })) {
        clearTimeout(readinessTimer);
        cancelExtra();
        if (boot && boot.abortFetch) boot.abortFetch();
        go('FAILED', 'userscript-page-write-failed');
        return;
    }
    try { activeRoot = document.documentElement; postWriteRoot = activeRoot; } catch (e) { }
    if (!settled && !handledFailure && !postHideAttached) {
        try {
            if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
                window.addEventListener('pagehide', onHide);
                postHideAttached = true;
            }
        } catch (e) { }
    }
}

/* Write a page over agar.io. onStart (Legend page only) hears the init call's signal: true when init
 * finished ready, false when it failed or was missing. Check data-lmx-init after write too so a synchronous
 * signal during page-world writes cannot be missed. */
function writePage(html, onStart) {
    var finished = false;
    var ok = function () { finish(true); };
    var missing = function () { finish(false); };
    function finish(started) {
        if (finished || !onStart) return;
        finished = true;
        try {
            if (typeof document.removeEventListener === 'function') {
                document.removeEventListener('lmx-init-ok', ok);
                document.removeEventListener('lmx-init-missing', missing);
            }
        } catch (e) { }
        onStart(started);
    }
    try {
        writeDocument(html, function () {
            if (!onStart) return;
            document.addEventListener('lmx-init-ok', ok);
            document.addEventListener('lmx-init-missing', missing);
        });
    } catch (e) {
        console.error('[LMexpress] Page replacement failed', e);
        return false;
    }
    claimOwner();
    if (onStart && !finished) {
        try {
            var root = document.documentElement;
            var seen = root && typeof root.getAttribute === 'function' ? root.getAttribute('data-lmx-init') : null;
            if (seen === 'ok' || seen === 'missing') finish(seen === 'ok');
        } catch (e) { }
    }
    return true;
}

/* document.open() + write() of a whole page. Firefox refuses document.open() from a manager's sandbox
 * ("The operation is insecure": Greasemonkey 4, and other managers when they run a script in their content
 * mode), so there agar.io's own world writes the page, from a script element. afterOpen runs once the new
 * page has started: before its parser goes on, or, from the page's world, right after the write (the init
 * call comes after the page's script files, so it has not run yet). */
function writeDocument(html, afterOpen) {
    var opened = false;
    try {
        document.open();
        opened = true;
    } catch (e) {
        if (!writeFromPageWorld(html)) throw e;
    }
    if (afterOpen) afterOpen();
    if (opened) {
        document.write(html);
        document.close();
    }
}
/* true when the page's world wrote it (a new <html>); false when it could not (e.g. a policy against inline scripts) */
function writeFromPageWorld(html) {
    var root = document.documentElement;
    try {
        var code = document.createElement('script');
        code.textContent = 'document.open(); document.write(' + JSON.stringify(html) + '); document.close();'; /* i18n-ok: code */
        (document.head || root || document).appendChild(code);
    } catch (e) {
        return false;
    }
    return document.documentElement !== root;
}

/* Htmlscript: fetch an HTML page and write it over agar.io */
function loadPage(pageUrl) {
    fetchText(pageUrl, false, function (html) {
        go('INITIALIZING');
        if (mode.base) html = html.replace(/<head(\s[^>]*)?>/i, function (head) { return head + '<base href="' + mode.base + '">'; });
        if (writePage(html)) go('READY');
        else go('FAILED', 'userscript-page-write-failed');
    }, function (problem, err) {
        console.error('[LMexpress] Could not load page ' + pageUrl + ' (' + problem + ')', err || '');
        showLoadError(pageUrl, problem);
    });
}

/*
 * Userscript: fetch a userscript and run it with this loader's GM_info and GM_xmlhttpRequest.
 * replacesPage: the script is the whole mode (an empty page, as before), so a failed download gets the error page.
 */
function runUserscript(scriptUrl, replacesPage, isLive, onDone) {
    if (isLive && !isLive()) { if (onDone) onDone(); return; }
    fetchText(scriptUrl, false, function (code) {
        if (onDone) onDone();
        if (isLive && !isLive()) return;
        if (replacesPage) {
            go('INITIALIZING');
            try { document.documentElement.innerHTML = ''; } catch (e) { }
        }
        try {
            new Function('GM_info', 'GM_xmlhttpRequest', code)(gmInfo, gmXhr);
        } catch (err) {
            console.error('[LMexpress] Error running userscript from ' + scriptUrl, err);
            if (replacesPage) {
                showLoadError(scriptUrl, 'script-error');
                return;
            }
        }
        if (replacesPage) go('READY');
    }, function (problem, err) {
        if (onDone) onDone();
        if (isLive && !isLive()) return;
        console.error('[LMexpress] Not running userscript from ' + scriptUrl + ' (' + problem + ')', err || '');
        if (replacesPage) {
            showLoadError(scriptUrl, problem);
        }
    });
}

/* the mod's init(<version>) call after the Legend page's own scripts, with its readiness signal (shared part) */
function addInitCall(html) { return lmxAddInitCall(html, modVersion); }

/* A late start where reloading does not help: agar.io's timers and animation frames, still running in the
 * page, are cancelled before the Legend page's first script (the ids before it are all agar.io's).
 * The timer and frame functions themselves stay untouched for Legend Mod. */
function addLeftoverCancel(html) {
    var code = '<script>(function () { try { var i, t = setTimeout(function () { }, 0);' +
        ' for (i = Math.max(1, t - 50000); i <= t; i++) clearTimeout(i);' +
        ' var f = requestAnimationFrame(function () { });' +
        ' for (i = Math.max(1, f - 50000); i <= f; i++) cancelAnimationFrame(i); } catch (e) { } })();</script>'; /* i18n-ok: code */
    var head = /<head[^>]*>/i.exec(html);
    if (!head) return html;
    var at = head.index + head[0].length;
    return html.slice(0, at) + code + html.slice(at);
}

/* ---- transport ---- */
function isHttps(url) {
    return /^https:\/\//i.test(String(url || ''));
}

/* Returns why a response is not usable, or '' if it is. An error page (404/5xx) or a redirect away from https is not the code we asked for. */
function responseProblem(res) {
    if (!res || !(res.status >= 200 && res.status < 300)) {
        return lmxText('lmx.us.status', [res ? res.status : '-']);
    }
    if (res.finalUrl && !isHttps(res.finalUrl)) {
        return lmxText('lmx.us.redirected', [res.finalUrl]);
    }
    return '';
}

/* GET a URL over https and hand its text to onText, or a reason to onFail(problem, err, retry).
 * retry: a network error, a time-out or a server error (5xx), worth one more try.
 * fresh: asks the server whether the copy in the browser's cache is still current. */
function fetchText(url, fresh, onText, onFail) {
    var done = false;
    var ok = function (text) { if (!done) { done = true; onText(text); } };
    var fail = function (problem, err, retry) { if (!done) { done = true; onFail(problem, err, !!retry); } };
    /* Never fetch code that is not served over https */
    if (!isHttps(url)) {
        fail(lmxText('lmx.us.notHttps'));
        return;
    }
    if (gmXhr) {
        try {
            gmXhr({
                method: 'GET',
                url: url,
                timeout: requestTimeoutMs,
                nocache: !!fresh,
                revalidate: !!fresh,
                onload: function (res) {
                    var problem = responseProblem(res);
                    if (problem) {
                        fail(problem, null, res && res.status >= 500);
                        return;
                    }
                    ok(res.responseText);
                },
                onerror: function (err) {
                    fail(lmxText('lmx.us.network'), err, true);
                },
                ontimeout: function () {
                    fail(lmxText('lmx.us.timeout', [requestTimeoutMs / 1000]), null, true);
                }
            });
            return;
        } catch (e) { }
    }
    /* a manager without GM_xmlhttpRequest: the Legend Mod servers allow cross-origin reads */
    if (typeof fetch !== 'function') {
        fail(lmxText('lmx.us.network'));
        return;
    }
    var abort = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () {
        if (abort) abort.abort();
        fail(lmxText('lmx.us.timeout', [requestTimeoutMs / 1000]), null, true);
    }, requestTimeoutMs);
    fetch(url, { cache: fresh ? 'no-cache' : 'default', credentials: 'omit', signal: abort ? abort.signal : undefined }).then(function (res) {
        var problem = responseProblem({ status: res.status, finalUrl: res.url });
        if (problem) {
            clearTimeout(timer);
            fail(problem, null, res.status >= 500);
            return;
        }
        return res.text().then(function (text) { clearTimeout(timer); ok(text); });
    }).then(null, function (err) {
        clearTimeout(timer);
        fail(lmxText('lmx.us.network'), err, true);
    });
}

/* Shown instead of a blank white page (agar.io's page is already gone). */
function showLoaderPage(title, text, linkUrl, linkText) {
    var page = '<!doctype html><html' + (lmxLang === 6 ? ' dir="rtl"' : '') + '><head><meta charset="utf-8"><title>Legend Mod</title></head>' +
        '<body style="margin:0;background:#00243e;color:#fff;font:16px Ubuntu,Arial,sans-serif;text-align:center;padding-top:20vh">' +
        '<h2 style="margin:0 0 12px">' + lmxEscapeHtml(title) + '</h2><div style="opacity:.8">' + lmxEscapeHtml(text) + '</div><br>' +
        (linkUrl ? '<a style="color:#ffd200" href="' + lmxEscapeHtml(linkUrl) + '" target="_blank" rel="noopener">' + lmxEscapeHtml(linkText || linkUrl) + '</a> &nbsp;&middot;&nbsp; ' : '') +
        '<a style="color:#ffd200" href="https://agar.io/legendmod">' + lmxEscapeHtml(lmxText('lmx.us.playLegend')) + '</a> &nbsp;&middot;&nbsp; ' +
        '<a style="color:#ffd200" href="https://agar.io/normal">' + lmxEscapeHtml(lmxText('lmx.us.playNoMods')) + '</a>' +
        '</body></html>';
    writePage(page);
}

/* agar.io's page is already gone, so say what failed instead of leaving a blank tab */
function showLoadError(url, problem) {
    go('FAILED', problem);
    var page = '<!DOCTYPE html><html' + (lmxLang === 6 ? ' dir="rtl"' : '') + '><head><meta charset="utf-8"><title>Legend Express</title></head>' +
        '<body style="background:#111;color:#eee;font:16px sans-serif;padding:40px;">' +
        '<h2 id="lmx-error">' + lmxEscapeHtml(lmxText('lmx.us.couldNotLoad')) + '</h2>' +
        '<p>' + lmxEscapeHtml(url) + ' (' + lmxEscapeHtml(problem) + ')</p>' +
        '<p><a style="color:#6cf;" href="' + lmxEscapeHtml(location.href) + '">' + lmxEscapeHtml(lmxText('lmx.ext.tryAgain')) + '</a>' +
        ' &middot; <a style="color:#6cf;" href="https://agar.io/normal">' + lmxEscapeHtml(lmxText('lmx.us.playVanilla')) + '</a></p>' +
        '</body></html>';
    writePage(page);
}

})();
