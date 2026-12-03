// content.js for Legend Express Agar.io Extension
/*MIT License*/

/*
 * The owner records, the agar.io/normal note, the stage records, the init call with its signal and the release record are the
 * userscript's code too (LMexpress.user.js): developers/loader-build.js writes developers/loader/shared.js into
 * both, between the lmx-shared markers. Everything else here is this extension's own adapter.
 */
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

/*
 * Single owner. With both Legend Express loaders installed (this extension and the userscript) only one
 * may take over agar.io's page. The one that takes over names itself first, in sessionStorage
 * "lm-loader-owner" and html[data-lm-loader], as "<extension|userscript>:<performance.timeOrigin>".
 * A record of the other loader with this page load's timeOrigin means it already owns this page, so
 * this script then does nothing. A record with another timeOrigin is from an earlier page load in this tab.
 */
const ownerMark = 'extension:' + lmxTimeOrigin;
const otherLoaderOwned = otherLoaderOwns();
/* This extension's own record of this page load, found after the page was parsed: Firefox ran this
 * script again in an open tab (the add-on updated, or was disabled and enabled) where an earlier copy of it
 * already runs Legend Mod. That page is left as it is: taking over again would write over the running
 * game while its connections and timers go on. At document_start (a page load) the record is never live. */
const alreadyMine = document.readyState !== 'loading' && lmxOwnerRecords().some((v) => lmxLiveOwner(v) === 'extension');

/*
 * Loads Legend Mod in place of agar.io's own page:
 *   agar.io/ and agar.io/legendmod...  -> Legend Mod's play.html
 *   agar.io/captcha                     -> the captcha helper page (the bots open it)
 * Every other agar.io path is left alone (the userscript, when installed, handles /hslo, /neo ...).
 * agar.io/ itself arrives here as agar.io/legendmod/ (rules_legend.json, while the switch is on): that
 * address is a small page of agar.io's own without agar.io's game scripts and ads, so the
 * browser never downloads or starts them.
 *
 * The page is fetched by background.js, which checks it came over https with a
 * 2xx status, and is then written over agar.io. The last Legend page is kept in chrome.storage.local
 * (the release cache, as the userscript's: a fast start from it, and a start when the server is down).
 */

/* Change to make browsers fetch a fresh play.html instead of a cached copy (also starts a new release cache) */
const pageVersion = 2;
const legendPage = 'https://www.legendmod.ml/play.html?' + pageVersion;
const CACHE_KEY = 'release-' + pageVersion;
const captchaPage = 'https://www.legendmod.ml/LMexpress/engine/captcha.html';
const modVersion = chrome.runtime.getManifest().version;
/* The texts (texts.js, generated from developers/i18n/src) in the language chosen in Legend Mod
 * (agar.io's localStorage languagemod, 1 English ... 16 Italian); never chosen: the browser's, else English. */
let chosenLanguage = null;
try { chosenLanguage = localStorage.getItem('languagemod'); } catch (e) { }
const lang = lmxExtLang(chosenLanguage);
const text = (key) => lmxExtText(key, lang);
/* the popup cannot read agar.io's storage: it shows the language saved here */
try { chrome.storage.local.set({ languagemod: lang }); } catch (e) { }

/*
 * agar.io's own page must be stopped at once: the on/off switch (chrome.storage) only answers
 * asynchronously, and the page download goes through the background worker. Meanwhile the
 * browser went on parsing agar.io's page and started its game (agario.core.js), so a slow
 * worker or download left the player in the vanilla game. The switch is mirrored in agar.io's
 * localStorage (ENABLED_KEY) so the decision is made synchronously here; when the mirror was
 * out of date, the page is reloaded once with the right state.
 */
const ENABLED_KEY = 'lmExpressEnabled';
const path = location.pathname.toLowerCase();
const isLegendPath = path === '/' || path.startsWith('/legendmod');
const isCaptchaPath = path === '/captcha' || path === '/captcha/';
let mirroredOn = true;
try { mirroredOn = localStorage.getItem(ENABLED_KEY) !== '0'; } catch (e) { }
let stopped = false;
let takeoverFailed = false;
/*
 * Stages and diagnostics, the same as the userscript's (LMexpress.user.js): ROUTING -> TAKEOVER -> LOADING ->
 * INITIALIZING -> READY, or FAILED / RECOVERY, with their times in sessionStorage "lmx-boot" (written only
 * while this extension handles the page, so the userscript's record of its own pages stays). A static
 * document_start content script starts before agar.io's scripts on a page load; it starts after them
 * (partial or late, the shared lmxStartTiming, read before the takeover) when Firefox runs it in an agar.io
 * tab that was already open as the extension is installed, enabled or updated, and on a switch turned on
 * since the last visit, which first gets one guarded reload (below).
 */
const now = () => { try { return performance.now(); } catch (e) { return 0; } };
const startedAt = now();
const startTiming = lmxStartTiming();
const diag = { loader: 'extension', version: modVersion, mode: path, timing: startTiming, states: [], source: '', release: '', conflict: '' };
/* After agar.io's head ran, its AdinPlay tag may start its ad SDK even after the takeover: its interstitial
 * (no ad unit for agar.io: GPT's "defineOutOfPageSlot(undefined, 5)") is switched off with the shared
 * LMX_AD_GUARD in the takeover page and again in the Legend page (scripts written into a page run in
 * agar.io's world, through writer.js or here). An early start writes no such script. */
let adGuard = startTiming !== 'early';
function go(next, info) { lmxStage(diag, startedAt, next, info); }
/* agar.io without the mod, asked for at agar.io/normal by the Legend Express userscript: it writes agar.io's
 * page here (the same note and rule as LMexpress.user.js vanillaWanted), so this page is left to it */
const vanilla = isLegendPath && lmxVanillaWanted();
if (!alreadyMine && !otherLoaderOwned && !vanilla && (isLegendPath || isCaptchaPath) && mirroredOn) {
    go('ROUTING');
    claimOwner();
    if (stopAgario() && isLegendPath) showLoading();
}

/* Browser callbacks can fail synchronously (an invalidated extension context), return lastError,
 * or disappear when a worker is stopped. Settle once and ignore a response arriving after the deadline. */
function extensionCall(invoke, timeoutMs, callback) {
    let settled = false;
    const finish = (result, problem) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        callback(result, problem);
    };
    const timer = setTimeout(() => finish(null, 'extension-response-timeout'), timeoutMs);
    try {
        invoke((result) => {
            let problem = '';
            try { const error = chrome.runtime.lastError; if (error) problem = error.message || 'extension-api-error'; }
            catch (e) { problem = 'extension-context-unavailable'; }
            finish(result, problem);
        });
    } catch (e) {
        if (settled) throw e;
        finish(null, 'extension-context-unavailable');
    }
}
function extensionMessage(message, timeoutMs, callback) {
    extensionCall((done) => chrome.runtime.sendMessage(message, done), timeoutMs, callback);
}

/* the saved release comes with the switch (one answer), on the Legend page only */
extensionCall((done) => chrome.storage.local.get(isLegendPath ? { enabled: true, [CACHE_KEY]: null } : { enabled: true }, done), 10000, (result, storageProblem) => {
    if (takeoverFailed) return;
    if (storageProblem || !result) {
        const problem = 'extension-storage-unavailable';
        if (stopped) { go('FAILED', problem); showLoadError(location.href, problem); }
        return;
    }
    const isEnabled = result.enabled !== false;
    console.log('[Legend Express] Extension status:', isEnabled ? 'Enabled' : 'Disabled');
    let mirrorSaved = false;
    try {
        const value = isEnabled ? '1' : '0';
        localStorage.setItem(ENABLED_KEY, value);
        mirrorSaved = localStorage.getItem(ENABLED_KEY) === value;
    } catch (e) { }
    /* the userscript, or an earlier copy of this extension, runs Legend Mod (or agar.io without the mod) on
     * this page: leave it alone, whatever the switch says */
    if (!stopped && (alreadyMine || otherLoaderOwns() || vanilla)) return;

    if (!isEnabled) {
        // If we are on a mod-redirected page but extension is disabled, go back to vanilla agar.io
        if (path.startsWith('/legendmod')) {
            console.log('[Legend Express] Redirecting to vanilla agar.io...');
            /* the agar.io/ rule must be off first, or agar.io/ comes straight back here; at most once
             * in 10 s, so a rule that could not be switched off never makes a reload loop */
            const target = 'https://agar.io/' + (path === '/legendmod/' ? location.search : '') + location.hash;
            if (stopped) go('RECOVERY', 'switched off');
            if (recentlyDone('lmExpressLeft')) {
                const reason = 'extension-reload-guard';
                go('FAILED', reason);
                showLoadError(location.href, reason);
                return;
            }
            extensionMessage({ type: 'syncRules' }, 10000, (response, problem) => {
                if (!problem && response && response.on === false) {
                    location.href = target;
                    return;
                }
                try { sessionStorage.removeItem('lmExpressLeft'); } catch (e) { }
                if (response && response.on === true && !problem) {
                    try {
                        localStorage.setItem(ENABLED_KEY, '1');
                        if (localStorage.getItem(ENABLED_KEY) === '1') {
                            location.reload();
                            return;
                        }
                    } catch (e) { }
                    const reason = 'extension-switch-mirror-unavailable';
                    go('FAILED', reason);
                    showLoadError(location.href, reason);
                    return;
                }
                const reason = 'extension-rules-unavailable';
                go('FAILED', reason);
                showLoadError(location.href, reason);
            });
        } else if (stopped) {
            /* stopped on an out-of-date "on": agar.io's page again, now left alone */
            if (!mirrorSaved || recentlyDone('lmExpressReloadOff')) {
                const reason = 'extension-switch-mirror-unavailable';
                go('FAILED', reason);
                showLoadError(location.href, reason);
                return;
            }
            go('RECOVERY', 'switched off');
            location.reload();
        }
        return;
    }

    if (!stopped) {
        if (!isLegendPath && !isCaptchaPath) return;
        /* Switched on since the last visit (the mirror said off): agar.io's page has been running and may
         * have started its game. Taking over now would leave its scripts, timers and connections running
         * beside Legend Mod, so the page is loaded once more, now taken over at its start. At most once
         * in 10 s: if the mirror could not be saved, the page is taken over late instead of reloading again. */
        go('ROUTING');
        if (mirrorSaved && !recentlyDone('lmExpressReload')) {
            go('RECOVERY', 'late');
            location.reload();
            return;
        }
        diag.timing = 'late';
        diag.conflict = 'late-start';
        adGuard = true;
        claimOwner();
    }
    if (isLegendPath) {
        loadLegendPage(result[CACHE_KEY]);
    } else if (isCaptchaPath) {
        /* The bots open agar.io/captcha and expect the captcha helper page there. */
        loadPage(captchaPage, false);
    }
});

/* True when the other loader (the userscript) named itself owner of this page load */
function otherLoaderOwns() {
    return lmxOwnerRecords().some((value) => {
        const owner = lmxLiveOwner(value);
        return !!owner && owner !== 'extension';
    });
}
function claimOwner() {
    lmxClaimOwner(ownerMark);
    /* agar.io/ sent to agar.io/legendmod/ by rules_legend.json: the address bar shows agar.io/ again, with
     * its ?query and #hash, before anything reads it (the launch link, Legend Mod itself) */
    if (path === '/legendmod/') {
        try { history.replaceState(history.state, '', '/' + location.search + location.hash); } catch (e) { }
    }
}
/* document.open() starts a new <html>: name the owner on it again after every page written */
function markPage() {
    try { document.documentElement.setAttribute(LMX_OWNER_ATTR, ownerMark); } catch (e) { }
}

/* True if recently attempted, or if a persistent guard cannot be established. Never reload blindly. */
function recentlyDone(key) {
    try {
        const now = String(Date.now());
        if (+now - (+sessionStorage.getItem(key) || 0) < 10000) return true;
        sessionStorage.setItem(key, now);
        return sessionStorage.getItem(key) !== now;
    } catch (e) { return true; }
}

/* Stop agar.io's page: no more parsing, no more of its scripts (the fetched page replaces it) */
function stopAgario() {
    if (takeoverFailed) return false;
    if (stopped) return true;
    stopped = true;
    go('TAKEOVER');
    /* document.open() drops the rest of agar.io's page and its scripts. Not window.stop(): it marks the
     * page's parser as aborted, and the browser then ignores the later document.open()/write() of the
     * Legend page (the player got a white page) */
    if (!writePage('<!DOCTYPE html><html><head>' + (adGuard ? LMX_AD_GUARD : '') + '</head><body></body></html>')) {
        takeoverFailed = true;
        return false;
    }
    try { document.documentElement.innerHTML = ''; } catch (e) { }
    markPage();
    return true;
}

/* Write a whole page over agar.io's: through writer.js in agar.io's own world (Firefox refuses
 * document.open() from this isolated world), here when writer.js is not there */
function writePage(html) {
    const resultAttr = 'data-lmx-write-result';
    try {
        // Clear any previous acknowledgement before this synchronous request.
        if (document.documentElement) document.documentElement.removeAttribute(resultAttr);
        const claimed = !window.dispatchEvent(new CustomEvent('lmx-write-page', { detail: html, cancelable: true }));
        if (claimed) {
            // A claimed request may have partially written the page. Never retry it in the other world.
            if (!document.documentElement || document.documentElement.getAttribute(resultAttr) !== 'ok') throw Error('Unconfirmed page replacement');
            document.documentElement.removeAttribute(resultAttr);
        } else {
            document.open();
            document.write(html);
            document.close();
        }
        markPage();
        return true;
    } catch (e) {
        go('FAILED', 'extension-page-write-failed');
        console.error('[LMexpress] Page replacement failed', e);
        return false;
    }
}

function loadLegendPage(saved) {
    /*
     * LMexpress.js reads the launch link (?sip=, ?pass=, ?replay=...) from localStorage "url".
     * Save it on every Legend load. It used to be saved on agar.io/ only, so a later
     * visit to agar.io/legendmod re-applied the previous link's server or replay.
     */
    try {
        localStorage.setItem('url', location.href);
    } catch (e) {
        console.error('[LMexpress] Could not save the launch link', e);
    }
    /* per tab too: "url" is shared by every agar.io tab, so two tabs loading at once took each other's link */
    try { sessionStorage.setItem('lm-launch-url', JSON.stringify({ o: performance.timeOrigin, url: location.href })); } catch (e) { }
    loadPage(legendPage, true, saved);
}

/* the release cache in chrome.storage.local (the record is the shared part's: lmxMakeRelease, lmxUsableRelease) */
function saveRelease(release) {
    try { chrome.storage.local.set({ [CACHE_KEY]: release }, () => { void chrome.runtime.lastError; }); } catch (e) { }
}
function dropRelease(then) {
    extensionCall((done) => chrome.storage.local.remove(CACHE_KEY, done), 10000, (_, problem) => {
        if (problem) console.error('[LMexpress] Could not remove cached release: ' + problem);
        if (then) then(problem);
    });
}

/*
 * Fetch a page through background.js and write it over agar.io; a failed download is tried once more.
 * The Legend page has the release cache, as the userscript's: a download that answers within
 * LMX_FRESH_WAIT_MS is used (a new release at once); a slower one is saved for the next visit while the saved
 * copy runs. A saved copy that is damaged, of another page address or not a Legend page is dropped; one older
 * than LMX_CACHE_MAX_MS runs only when the download fails ("stale"). A download that is not a Legend page (a
 * portal or error page) gives way to the saved copy.
 */
function loadPage(pageUrl, isLegendPage, saved) {
    /* Stop agar.io's own page (already done at document_start unless the switch was just turned on) */
    const wasStopped = stopped;
    if (!stopAgario()) return;
    /* the tab stayed white while the page was fetched; play.html shows its own loading screen next */
    if (isLegendPage && !wasStopped) showLoading();

    let bypass = false;
    if (isLegendPage) {
        try { bypass = sessionStorage.getItem('lmx-boot-retry') === '1'; sessionStorage.removeItem('lmx-boot-retry'); } catch (e) { }
    }
    const failedId = isLegendPage ? lmxReadFailedRelease() : null;
    const usable = isLegendPage && !bypass && lmxUsableRelease(saved, pageUrl) ? saved : null;
    const failedMatch = !!(usable && failedId && lmxSameRelease(usable, failedId));
    const cached = failedMatch ? null : usable;
    if (isLegendPage && saved && !usable) {
        diag.conflict = diag.conflict || (bypass ? 'manual-retry' : 'cache-damaged');
        if (!bypass) dropRelease();
    } else if (failedMatch) {
        diag.conflict = diag.conflict || 'cache-init-failed';
    }
    const recent = !!cached && Date.now() - cached.time < LMX_CACHE_MAX_MS;
    let written = false, tries = 0, wait = null, retryTimer = null, fetchAborted = false;
    let savedFreshRelease = null, externalRelease = null, onStorageChanged = null;
    const cleanupFetch = () => {
        if (onStorageChanged) {
            try { chrome.storage.onChanged.removeListener(onStorageChanged); } catch (e) { }
            onStorageChanged = null;
        }
        try {
            if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
                window.removeEventListener('pagehide', abortFetch);
            }
        } catch (e) { }
    };
    const abortFetch = () => {
        fetchAborted = true;
        if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
        cleanupFetch();
    };
    if (isLegendPage) {
        try {
            if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
                window.addEventListener('pagehide', abortFetch);
            }
        } catch (e) { }
        try {
            if (chrome.storage && chrome.storage.onChanged && typeof chrome.storage.onChanged.addListener === 'function') {
                onStorageChanged = (changes, area) => {
                    if (area && area !== 'local') return;
                    if (changes && Object.prototype.hasOwnProperty.call(changes, CACHE_KEY)) {
                        externalRelease = changes[CACHE_KEY] ? changes[CACHE_KEY].newValue : null;
                    }
                };
                chrome.storage.onChanged.addListener(onStorageChanged);
            }
        } catch (e) { onStorageChanged = null; }
    }
    const write = (html, source, release) => {
        if (written || fetchAborted) return;
        written = true;
        if (wait) clearTimeout(wait);
        diag.source = source;
        diag.release = release ? release.release : '';
        if (isLegendPage) {
            writeLegendPage(html, source, {
                release: release || null,
                abortFetch,
                cleanupFetch,
                hasReplacement: (failedRel) => {
                    const rep = (savedFreshRelease && lmxUsableRelease(savedFreshRelease, pageUrl) && !lmxSameRelease(savedFreshRelease, failedRel))
                        ? savedFreshRelease
                        : (externalRelease && lmxUsableRelease(externalRelease, pageUrl) && !lmxSameRelease(externalRelease, failedRel))
                        ? externalRelease
                        : null;
                    return !!rep;
                }
            });
        } else {
            if (writePage(html)) go('READY');
        }
    };
    if (recent) wait = setTimeout(() => write(cached.html, 'cache', cached), LMX_FRESH_WAIT_MS);
    const attempt = () => {
        if (fetchAborted) return;
        go('LOADING', tries++ ? 'retry' : '');
        extensionMessage({ type: 'fetch', url: pageUrl }, 35000, (response, transportProblem) => {
            if (fetchAborted) return;
            /* lastError: the background worker could not answer (e.g. the extension was just reloaded) */
            const fresh = isLegendPage && response && !response.error ? lmxMakeRelease(response.data, pageUrl) : null;
            const problem = transportProblem || (!response ? text('lmx.ext.noAnswer')
                : response.error ? response.error
                : isLegendPage && !fresh ? 'invalid-legend-page'
                : '');
            if (problem) {
                if (written || fetchAborted) return;
                console.error('[LMexpress] Could not load page ' + pageUrl + ' (' + problem + ')');
                if (cached) {
                    write(cached.html, recent ? 'cache' : 'stale', cached);
                    return;
                }
                if (tries < 2) {
                    retryTimer = setTimeout(attempt, 1500);
                    return;
                }
                abortFetch();
                go('FAILED', problem);
                showLoadError(pageUrl, problem);
                return;
            }
            if (!isLegendPage) {
                write(response.data, 'network', null);
                return;
            }
            const blockedFresh = !!(fresh && lmxSameRelease(fresh, lmxReadFailedRelease()));
            if (fresh && !blockedFresh && (!cached || fresh.sum !== cached.sum || Date.now() - cached.time > 3600000)) {
                saveRelease(fresh);
                savedFreshRelease = fresh;
            }
            write(response.data, 'network', fresh);
        });
    };
    attempt();
}

/* the Legend page with the init call, then its readiness signal (as the userscript's) */
function writeLegendPage(html, source, boot) {
    go('INITIALIZING', source);
    let page = lmxAddInitCall(html, modVersion, 'extension');
    /* first in its <head>, before the Legend page's own scripts */
    if (adGuard) page = page.replace(/<head(\s[^>]*)?>/i, (tag) => tag + LMX_AD_GUARD);
    page = lmxPrepareOrderedWrite(page);
    if (!writePage(page)) {
        if (boot && boot.abortFetch) boot.abortFetch();
        return;
    }
    /* document.open() dropped every listener, so they are added after the write (the call comes after the
     * page's script files: it has not run yet) */
    let settled = false, postWriteRoot = null, postHideAttached = false;
    const onPostHide = () => {
        if (postHideAttached) {
            postHideAttached = false;
            try { if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('pagehide', onPostHide); } catch (e) { }
        }
        if (boot && boot.abortFetch) boot.abortFetch();
    };
    const cleanupPostHide = () => {
        if (postHideAttached) {
            postHideAttached = false;
            try { if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('pagehide', onPostHide); } catch (e) { }
        }
    };
    const cleanupSignals = () => {
        try {
            if (typeof document.removeEventListener === 'function') {
                document.removeEventListener('lmx-init-ok', onOk);
                document.removeEventListener('lmx-init-missing', onMissing);
            }
        } catch (e) { }
    };
    // The page's signal normally arrives within two minutes. If the injected init call never
    // executes, report a diagnostic without rewriting or reloading a potentially active page.
    const readinessTimer = setTimeout(() => {
        if (settled) return;
        if (postWriteRoot && document.documentElement !== postWriteRoot) {
            cleanupSignals();
            cleanupPostHide();
            if (boot && boot.abortFetch) boot.abortFetch();
            return;
        }
        if (boot && boot.abortFetch) boot.abortFetch();
        const bs = typeof window !== 'undefined' && window._lmBootStatus;
        const lmb = typeof window !== 'undefined' && window.LM && window.LM.boot;
        const barrierTerminal = !!(bs && (bs.stage === 'failed' || bs.stage === 'stalled' || (bs.failed || 0) > 0 || (bs.executionFailed || 0) > 0)) ||
            !!(lmb && (lmb.requiredFailed || lmb.initState === 'failed'));
        if (barrierTerminal) {
            settled = true;
            cleanupSignals();
            cleanupPostHide();
            if (boot && boot.release) lmxMarkFailedRelease(boot.release);
            go('FAILED', (bs && bs.reason) || (lmb && lmb.initError) || 'init signal timeout');
            return;
        }
        const reason = 'init signal timeout';
        go('FAILED', reason);
        console.error('[LMexpress] ' + reason);
        // If a valid signal comes later, it can still update the diagnostic to READY.
    }, 135000);
    const onOk = () => started(true);
    const onMissing = () => started(false);
    const started = (ok) => {
        if (settled) return;
        if (postWriteRoot && document.documentElement !== postWriteRoot) {
            cleanupSignals();
            cleanupPostHide();
            if (boot && boot.abortFetch) boot.abortFetch();
            return;
        }
        settled = true;
        clearTimeout(readinessTimer);
        cleanupSignals();
        cleanupPostHide();
        if (ok) {
            if (boot && boot.cleanupFetch) boot.cleanupFetch();
            lmxClearFailedRelease();
            try { sessionStorage.removeItem('lmExpressCacheRecoveryPending'); } catch (e) { }
            go('READY');
            return;
        }
        if (boot && boot.abortFetch) boot.abortFetch();
        if (boot && boot.release) lmxMarkFailedRelease(boot.release);
        /* a saved page that does not start the mod: dropped unless a newer replacement is already saved,
         * and the page loaded once more from the server (at most once in 10 s) */
        if (source !== 'network') {
            // A failed init can take two minutes, so a ten-second guard alone permits a reload loop.
            // Permit one automatic cache recovery until a successful init clears the pending marker.
            let recoveryAllowed = false;
            try {
                if (!sessionStorage.getItem('lmExpressCacheRecoveryPending') && !recentlyDone('lmExpressCacheReload')) {
                    sessionStorage.setItem('lmExpressCacheRecoveryPending', '1');
                    recoveryAllowed = true;
                }
            } catch (e) { }
            const preserveReplacement = !!(boot && boot.hasReplacement && boot.hasReplacement(boot.release));
            if (recoveryAllowed) {
                go('RECOVERY', 'cache');
                if (preserveReplacement) {
                    location.reload();
                    return;
                }
                dropRelease((problem) => {
                    if (postWriteRoot && document.documentElement !== postWriteRoot) return;
                    if (problem) { go('FAILED', 'cache removal unavailable'); return; }
                    location.reload();
                });
                return;
            }
            if (!preserveReplacement) dropRelease();
        }
        go('FAILED', lmxInitFailureReason());
    };
    try {
        document.addEventListener('lmx-init-ok', onOk);
        document.addEventListener('lmx-init-missing', onMissing);
        /* a page whose init call ran while it was written (no script files before it) */
        const seen = document.documentElement.getAttribute('data-lmx-init');
        if (seen === 'ok' || seen === 'missing') started(seen === 'ok');
    } catch (e) { }
    try { postWriteRoot = document.documentElement; } catch (e) { }
    if (!settled && !postHideAttached) {
        try {
            if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
                window.addEventListener('pagehide', onPostHide);
                postHideAttached = true;
            }
        } catch (e) { }
    }
}

/* Same look as play.html's loading screen (#lm-boot), shown until the page is written */
function showLoading() {
    try {
        const box = document.createElement('div');
        box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#00243e;color:#fff;' +
            'font:15px/1.5 Ubuntu,Arial,sans-serif;display:flex;align-items:center;justify-content:center;text-align:center;';
        /* the same text as play.html's loading screen (boot.loading) */
        box.innerHTML = '<div><div style="font-size:26px;font-weight:700;letter-spacing:1px;">Legend Mod</div>' +
            '<div style="margin-top:10px;opacity:.85;"></div></div>';
        box.firstChild.lastChild.textContent = text('boot.loading');
        if (lang === 6) box.firstChild.lastChild.dir = 'rtl';
        document.documentElement.appendChild(box);
    } catch (e) { }
}

/* agar.io's page is already gone, so say what failed instead of leaving a blank tab */
function showLoadError(url, problem) {
    const page = '<!DOCTYPE html><html lang="' + (lang === 13 ? 'pt-BR' : lang === 7 ? 'zh-Hant' : LMX_EXT_CODES[lang - 1]) + '"' + (lang === 6 ? ' dir="rtl"' : '') + '><head><meta charset="utf-8"><title>Legend Express</title></head>' +
        '<body style="background:#111;color:#eee;font:16px sans-serif;padding:40px;">' +
        '<h2>' + lmxEscapeHtml(text('lmx.ext.couldNotLoad')) + '</h2>' +
        '<p>' + lmxEscapeHtml(url) + ' (' + lmxEscapeHtml(problem) + ')</p>' +
        '<p><a style="color:#6cf;" href="' + lmxEscapeHtml(location.href) + '">' + lmxEscapeHtml(text('lmx.ext.tryAgain')) + '</a>' +
        ' &middot; ' + lmxEscapeHtml(text('lmx.ext.switchOff')) + '</p>' +
        '</body></html>';
    writePage(page);
}
