/*
 * Legend Express: the bootstrap code both loaders share, the userscript (LMexpress/LMexpress.user.js) and the
 * extension (LMexpress/extension/content.js). developers/loader/build.js compiles this native source
 * to shared.js and writes the generated body into both lmx-shared regions: edit this TS file and run
 *   node developers/loader/build.js
 * Each loader keeps its own browser adapter around it (how it is switched on, fetches the page, writes it
 * over agar.io's and where it keeps its saved release; the release record, dropping it through a store adapter and the failure page
 * built from the loader's texts are shared). Plain ES5 that only declares things and reads the page load's
 * time, so it can come first in both.
 */

type LmxStartTiming = 'early' | 'partial' | 'late';
type LmxStageName = 'ROUTING' | 'TAKEOVER' | 'LOADING' | 'INITIALIZING' | 'READY' | 'FAILED' | 'RECOVERY';
interface LmxDiagnostic { states: [LmxStageName, number][]; info?: string; }
interface LmxReleaseIdentity { format: number; page: string; sum: number; length: number; }
interface LmxRelease extends LmxReleaseIdentity { release: string; time: number; html: string; }
/* Stored JSON fields are untrusted; keep the existing value checks and coercions. */
interface LmxReleaseFields { format?: unknown; page?: unknown; sum?: unknown; length?: unknown; html?: unknown; }
type LmxAttrPair = [string, string];
/* HTML attributes have dynamic names; the union models the actual legacy map.
 * Do not turn it into any or alter the parser's runtime behavior in this batch. */
interface LmxScriptAttrs {
    list: LmxAttrPair[];
    src?: string;
    type?: string;
    [name: string]: string | true | LmxAttrPair[] | undefined;
}
interface LmxScriptToken {
    start: number; end: number; rawAttrs: string; body: string;
    attrs: LmxScriptAttrs; hasSrc: boolean; nonBlock: boolean; isInert: boolean;
}
type LmxScriptStep =
    | { i: number; k: 1; t: string; a: LmxAttrPair[] }
    | { i: number; k: 0 | 2; s: string; t: string; a: LmxAttrPair[]; o: 0 | 1; ay: 0 | 1; df: 0 | 1 };

/* ---- single owner: with both loaders installed only one takes over agar.io's page. The one that does names
 * itself first, in sessionStorage and on <html>, as "<extension|userscript>:<performance.timeOrigin>". ---- */
var LMX_OWNER_KEY = 'lm-loader-owner', LMX_OWNER_ATTR = 'data-lm-loader';
var lmxTimeOrigin = '';
try { lmxTimeOrigin = String(performance.timeOrigin || performance.timing.navigationStart); } catch (e) { }
/* the loader that an owner record names when it is of this page load, else '' (a record with another
 * timeOrigin is from an earlier page load in this tab) */
function lmxLiveOwner(value: unknown): string {
    var m = /^(extension|userscript):(.*)$/.exec(String(value || ''));
    return m && m[2] === lmxTimeOrigin ? m[1]! : '';
}
/* the owner records of this page: sessionStorage, then the <html> attribute */
function lmxOwnerRecords(): (string | null)[] {
    var seen: (string | null)[] = [];
    try { seen.push(sessionStorage.getItem(LMX_OWNER_KEY)); } catch (e) { }
    try { seen.push(document.documentElement ? document.documentElement.getAttribute(LMX_OWNER_ATTR) : null); } catch (e) { }
    return seen;
}
function lmxClaimOwner(mark: string): void {
    try { sessionStorage.setItem(LMX_OWNER_KEY, mark); } catch (e) { }
    try { if (document.documentElement) document.documentElement.setAttribute(LMX_OWNER_ATTR, mark); } catch (e) { }
}

/* ---- agar.io without the mod: the userscript's agar.io/normal leaves the note "go:<time>" (10 s) and sends
 * the tab to agar.io/; that load keeps it as "on", and a reload of it stays without the mod. ---- */
var LMX_VANILLA_KEY = 'lmx-vanilla';
function lmxVanillaWanted(): boolean {
    var note = '', nav = '';
    try { note = sessionStorage.getItem(LMX_VANILLA_KEY) || ''; } catch (e) { return false; }
    var m = /^go:(\d+)$/.exec(note);
    if (m) return Date.now() - Number(m[1]) < 10000;
    if (note !== 'on') return false;
    try {
        var entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
        nav = entry ? entry.type : performance.navigation.type === 1 ? 'reload' : '';
    } catch (e) { }
    return nav === 'reload';
}

/* ---- diagnostics: the stages (ROUTING -> TAKEOVER -> LOADING -> INITIALIZING -> READY, or FAILED / RECOVERY)
 * with their times since startedAt, in sessionStorage "lmx-boot" ---- */
function lmxStage(diag: LmxDiagnostic, startedAt: number, next: LmxStageName, info?: unknown): void {
    var t = 0;
    try { t = performance.now(); } catch (e) { }
    diag.states.push([next, Math.round(t - startedAt)]);
    if (info) diag.info = String(info);
    try { sessionStorage.setItem('lmx-boot', JSON.stringify(diag)); } catch (e) { }
}

/* ---- start timing, read before the takeover. early: none of agar.io's scripts ran yet; partial: its page is
 * still being read, but its first scripts ran (agar.io's game code is in its <head>, so it is running); late:
 * its whole page and game ran (a slow manager; an extension enabled or updated on an open agar.io tab). ---- */
function lmxStartTiming(): LmxStartTiming {
    return document.readyState !== 'loading' ? 'late' : lmxAgarScriptRan() ? 'partial' : 'early';
}
function lmxAgarScriptRan(): boolean {
    /* a script of agar.io's page (in it from the start) that the page goes on after has run: the parser
     * waits for it. Its inline head scripts count too: they start its ad SDK and pixel, which are async
     * and still run after document.open(). Not counted: scripts added by a manager or another extension
     * (made with createElement, so async; or with an extension, blob: or data: address; or put in
     * <html> itself at document start, before agar.io's <head> existed) and non-JS ones (JSON data, modules). */
    var list = document.getElementsByTagName('script');
    for (var i = 0; i < list.length; i++) {
        var s = list[i]!;
        if (s === document.currentScript || s.async || s.defer) continue;
        if ((s.type && !/javascript/i.test(s.type)) || (s.src ? !/^https?:/i.test(s.src) : s.parentNode === document.documentElement)) continue;
        for (var n: Node | null = s; n && n !== document; n = n.parentNode) if (n.nextSibling) return true;
    }
    return false;
}

/* ---- the background of play.html's loading screen (#lm-boot, boot-screen.ts): the saved menu panel colour and
 * menu image (#269: the theme is a section of the one stored document lmStore, one not moved in yet is under its
 * old key). A loader covers agar.io's page with only this until the boot screen is written over it: no second
 * loading screen (owner 2026-12-16). The image goes through CSSOM, never into HTML. The default image is the
 * adapter's (boot-screen.ts's default menuBg): a page image, not a request of the loader (no @connect). ---- */
function lmxBootBackground(box: HTMLElement, defaultImage: string): void {
    var color = '#282a33', image = defaultImage;
    try {
        var doc: unknown = null;
        try { doc = JSON.parse(localStorage.getItem('lmStore') || 'null'); } catch (e) { }
        var own: unknown = doc && typeof doc === 'object' && Object.prototype.hasOwnProperty.call(doc, 'ogarioThemeSettings') ? (doc as Record<string, unknown>)['ogarioThemeSettings'] : undefined;
        var theme = (own && typeof own === 'object' ? own : JSON.parse(localStorage.getItem('ogarioThemeSettings') || '{}')) as { menuPanelColor?: unknown; menuBg?: unknown };
        if (typeof theme.menuPanelColor === 'string' && /^#[0-9a-f]{3,8}$/i.test(theme.menuPanelColor)) color = theme.menuPanelColor;
        if (typeof theme.menuBg === 'string') image = theme.menuBg.trim();
    } catch (e) { }
    var st = box.style;
    st.backgroundColor = color;
    st.backgroundSize = '100vw 100vh';
    st.backgroundPosition = 'center';
    st.backgroundRepeat = 'no-repeat';
    if (image && !/[\u0000-\u001f\u007f\\]/.test(image) &&
        (!/^[a-z][a-z0-9+.-]*:/i.test(image) || /^(?:https?:|blob:|data:image\/)/i.test(image))) {
        st.backgroundImage = 'url("' + image.replace(/"/g, '\\"') + '")';
    }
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
function lmxAddInitCall(html: string, version: string, loaderName?: string): string {
    /* JSON quoting, with "<" escaped so the version text can never close the script tag */
    var args = JSON.stringify(version).replace(/</g, '\\u003c') + (loaderName ? ', ' + JSON.stringify(loaderName) : '');
    var call = '<script>' +
        '(function () {' +
        ' var root = document.documentElement, timer = null, settled = false;' +
        ' var rootMissing = function () { try { return !!(root && typeof root.getAttribute === "function" && root.getAttribute("data-lmx-init") === "missing"); } catch (e) { return false; } };' +
        ' var lmxInit = function (s, reason) {' +
        ' clearTimeout(timer); timer = null;' +
        ' if (settled || !root || document.documentElement !== root || rootMissing()) { settled = true; return; }' +
        ' settled = true;' +
        ' if (reason) root.setAttribute("data-lmx-init-reason", reason);' +
        ' root.setAttribute("data-lmx-init", s);' +
        ' document.dispatchEvent(new Event("lmx-init-" + s));' +
        ' };' +
        ' var lmxStarted = function (n) {' +
        ' if (settled || !root || document.documentElement !== root || rootMissing()) { clearTimeout(timer); timer = null; settled = true; return; }' +
        ' var f = window.init, boot = window.LM && window.LM.boot, state = boot && boot.initState;' +
        ' var pageBoot = window._lmBootStatus;' +
        ' if (pageBoot && pageBoot.stage === "failed") {' +
        ' lmxInit("missing", pageBoot.executionFailed ? "page execution failed" : pageBoot.failed ? "page resource failed" : "page initialization failed"); return;' +
        ' }' +
        ' if (state === "ready" && !(boot && boot.requiredFailed) && !(f && f._lmStubFailed) && !window._lmStaticInitPending && (!pageBoot || pageBoot.stage === "ready")) { lmxInit("ok"); return; }' +
        ' if ((boot && boot.requiredFailed) || state === "failed" || (f && f._lmStubFailed) || n >= 1200) {' +
        ' console.error("[LMexpress] init() did not complete: " + ((boot && boot.requiredFailed) || state === "failed" ? (boot && boot.initError) || "initialization failed" : "modules/boot/init.js did not load"));' +
        ' lmxInit("missing", (boot && boot.requiredFailed) ? "required module failed" : state === "failed" ? "init state failed" : (f && f._lmStubFailed) ? "init module failed" : (pageBoot && pageBoot.stage === "stalled") ? "page startup stalled" : "init readiness timeout"); return;' +
        ' }' +
        ' timer = setTimeout(function () { lmxStarted(n + 1); }, 100);' +
        ' };' +
        ' var preBoot = window.LM && window.LM.boot;' +
        ' if (rootMissing() || (preBoot && (preBoot.requiredFailed || preBoot.initState === "failed")) || (window.init && window.init._lmStubFailed)) {' +
        ' lmxInit("missing", (preBoot && preBoot.requiredFailed) ? "required module failed" : "init state failed");' +
        ' }' +
        ' else if (typeof window.init === "function") {' +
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
function lmxInitFailureReason(): string {
    try {
        var reason = document.documentElement && document.documentElement.getAttribute('data-lmx-init-reason');
        if (/^(required module failed|init state failed|init module failed|init readiness timeout|init threw|init unavailable|page execution failed|page resource failed|page startup stalled|page initialization failed)$/.test(reason || '')) return reason!;
    } catch (e) { }
    return 'init missing';
}

function lmxEscapeHtml(text: unknown): string {
    return String(text).replace(/[&<>"']/g, function (ch) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch as '&' | '<' | '>' | '"' | "'"];
    });
}

/* ---- release cache: the record of a saved play.html, the same in both loaders (each keeps it in its own
 * storage). A saved copy is used only when it is whole (length and FNV-1a checksum), is a Legend page and is
 * of this page address; LMX_FRESH_WAIT_MS is how long a fresh download may take before the saved copy runs,
 * LMX_CACHE_MAX_MS how old a saved copy may be to run before the download (older: only when it fails). ---- */
var LMX_CACHE_FORMAT = 2, LMX_FRESH_WAIT_MS = 400, LMX_CACHE_MAX_MS = 3 * 24 * 3600 * 1000;
function lmxChecksum(text: string): number {
    var h = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h;
}
function lmxIsLegendHtml(html: unknown): html is string {
    return typeof html === 'string' && html.length > 1000 && html.indexOf('/LMexpress/LMexpress.js') >= 0 && /<\/html>/i.test(html);
}
/* the record to save for a downloaded page, or null when it is not a Legend page (a portal or error page) */
function lmxMakeRelease(html: unknown, page: string): LmxRelease | null {
    if (!lmxIsLegendHtml(html)) return null;
    var v = /\?v=(\d+(?:\.\d+)*)/.exec(html);
    return { format: LMX_CACHE_FORMAT, page: page, release: v ? v[1]! : '', length: html.length, sum: lmxChecksum(html), time: Date.now(), html: html };
}
function lmxUsableRelease(r: unknown, page: string): r is LmxRelease {
    var rec = r as LmxReleaseFields | null | undefined;
    return !!rec && typeof rec === 'object' && rec.format === LMX_CACHE_FORMAT && rec.page === page && lmxIsLegendHtml(rec.html) &&
        rec.html.length === rec.length && lmxChecksum(rec.html) === rec.sum;
}
var LMX_FAILED_RELEASE_KEY = 'lmx-failed-release';
function lmxReleaseId(r: unknown): LmxReleaseIdentity | null {
    var rec = r as LmxReleaseFields | null | undefined;
    if (!rec || typeof rec !== 'object') return null;
    var sum = Number(rec.sum), len = Number(rec.length), fmt = Number(rec.format);
    if (!rec.page || !isFinite(sum) || !isFinite(len) || !isFinite(fmt)) return null;
    return { format: fmt, page: String(rec.page), sum: sum, length: len };
}
function lmxSameRelease(a: unknown, b: unknown): boolean {
    var ia = lmxReleaseId(a), ib = lmxReleaseId(b);
    return !!ia && !!ib && ia.format === ib.format && ia.page === ib.page && ia.sum === ib.sum && ia.length === ib.length;
}
function lmxReadFailedRelease(): LmxReleaseIdentity | null {
    try { return lmxReleaseId(JSON.parse(sessionStorage.getItem(LMX_FAILED_RELEASE_KEY) || 'null')); } catch (e) { return null; }
}
function lmxMarkFailedRelease(r: LmxReleaseFields | null | undefined): boolean {
    var id = lmxReleaseId(r);
    if (!id) return false;
    try { sessionStorage.setItem(LMX_FAILED_RELEASE_KEY, JSON.stringify(id)); return true; } catch (e) { return false; }
}
function lmxClearFailedRelease(): void {
    try { sessionStorage.removeItem(LMX_FAILED_RELEASE_KEY); } catch (e) { }
}
/* Dropping the saved release: each loader passes its storage as a small adapter bound to its cache key.
 * get answers the saved value and '' (or a problem when the storage could not be read); remove answers ''
 * or a problem. A removal that fails is logged and handed on, so the caller shows a failure, never a loop. */
interface LmxReleaseStore {
    get(cb: (value: unknown, problem: string) => void): void;
    remove(cb: (problem: string) => void): void;
    removeIfSame?(expected: LmxRelease, cb: (problem: string) => void): void;
}
function lmxDropRelease(store: LmxReleaseStore, then?: (problem: string) => void): void {
    store.remove(function (problem) {
        if (problem) console.error('[LMexpress] Could not remove cached release: ' + problem);
        if (then) then(problem);
    });
}
/* Drop the saved release only when confirmed identical via transactional compare-and-delete.
 * Read failures/timeouts preserve storage (unknown state is not treated as safe to wipe, #133 N3),
 * and non-transactional stores rely on session failed-release exclusion rather than racing another tab (#133 N4). */
function lmxDropReleaseIfSame(store: LmxReleaseStore, page: string, failedRelease: LmxRelease | null | undefined, then?: (problem: string, preserved?: boolean) => void): void {
    if (!failedRelease) { if (then) then('', true); return; }
    store.get(function (cur, problem) {
        if (problem) {
            if (then) then(problem, true);
            return;
        }
        if (!cur || (lmxUsableRelease(cur, page) && !lmxSameRelease(cur, failedRelease))) {
            if (then) then('', true);
            return;
        }
        if (typeof store.removeIfSame === 'function') {
            store.removeIfSame(failedRelease, function (rmErr) {
                if (rmErr) console.error('[LMexpress] Could not remove cached release: ' + rmErr);
                if (then) then(rmErr, false);
            });
            return;
        }
        if (then) then('', true);
    });
}

/* ---- the failure page written over agar.io's (whose page is already gone) instead of a blank tab. Each
 * loader passes its texts: the heading, the Try again link (to this address) and the way out, a link when
 * otherUrl is given, else plain text; lang and rtl set <html lang> and dir. ---- */
interface LmxLoadErrorTexts { couldNotLoad: string; tryAgain: string; other: string; otherUrl?: string; lang?: string; rtl?: boolean; }
function lmxLoadErrorPage(url: string, problem: string, texts: LmxLoadErrorTexts): string {
    var other = texts.otherUrl ? '<a style="color:#6cf;" href="' + lmxEscapeHtml(texts.otherUrl) + '">' + lmxEscapeHtml(texts.other) + '</a>' : lmxEscapeHtml(texts.other);
    return '<!DOCTYPE html><html' + (texts.lang ? ' lang="' + lmxEscapeHtml(texts.lang) + '"' : '') + (texts.rtl ? ' dir="rtl"' : '') +
        '><head><meta charset="utf-8"><title>Legend Express</title></head>' +
        '<body style="background:#111;color:#eee;font:16px sans-serif;padding:40px;">' +
        '<h2 id="lmx-error">' + lmxEscapeHtml(texts.couldNotLoad) + '</h2>' +
        '<p>' + lmxEscapeHtml(url) + ' (' + lmxEscapeHtml(problem) + ')</p>' +
        '<p><a style="color:#6cf;" href="' + lmxEscapeHtml(location.href) + '">' + lmxEscapeHtml(texts.tryAgain) + '</a>' +
        ' &middot; ' + other + '</p>' +
        '</body></html>';
}

/* ---- ordered DOM script loader: on agar.io a loader writes play.html through document.write(), where
 * Chrome blocks parser-inserted cross-origin <script src=...> tags. Replacing scripts from the first
 * blocking external tag onward with inert placeholders. Native preload downloads ordered scripts in
 * parallel without executing them. Insert one executable script at a time, after its preload is ready,
 * so a terminal load error does not activate the remaining scripts. An optional preload gets a shared
 * four-second grace when it reaches the head; required dependencies keep the batch deadline. Without
 * preload support, insert one script at a time using its normal load/error events. ---- */
function lmxDecodeAttr(text: unknown): string {
    return String(text)
        .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 10)); })
        .replace(/&#x([0-9a-f]+);/gi, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
        .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function lmxParseScriptAttrs(raw: string): LmxScriptAttrs {
    var out: LmxScriptAttrs = { list: [] }, seen: Record<string, true | undefined> = {};
    var re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g, m;
    while ((m = re.exec(raw || ''))) {
        var name = m[1]!.toLowerCase();
        if (name === '/') continue;
        var val = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : (m[4] !== undefined ? m[4] : ''));
        var decoded = lmxDecodeAttr(val);
        out[name] = decoded;
        if (m[2] === undefined && m[3] === undefined && m[4] === undefined) out['has_' + name] = true;
        if (!seen[name]) { seen[name] = true; out.list.push([name, decoded]); }
    }
    return out;
}

function lmxIsJsScriptType(type: unknown): boolean {
    if (!type) return true;
    var mime = String(type).split(';')[0]!.replace(/^\s+|\s+$/g, '').toLowerCase();
    return !mime || /^(?:text|application)\/(?:x-)?(?:ecma|java|live|j)?script$/i.test(mime);
}

function lmxScriptPolicyForUrl(src: unknown): 'required' | 'recoverable' | 'optional' {
    if (!src) return 'required';
    var h = '', p = '';
    var s = String(src);
    try {
        if (typeof URL === 'function') {
            var u = new URL(s, 'https://www.legendmod.ml/');
            h = u.hostname || '';
            p = u.pathname || '';
        }
    } catch (e) { }
    if (!p) {
        var m = /^[a-z]+:\/\/([^/?#:]+)(?::\d+)?(\/[^?#]*)?/i.exec(s);
        if (m) { h = m[1]!; p = m[2] || '/'; }
        else { p = s.split(/[?#]/)[0]!; if (p.charAt(0) !== '/') p = '/' + p; }
    }
    return lmScriptPolicy(h, p);
}

function lmxIsOptionalScriptUrl(src: unknown, hasOpt: boolean): boolean {
    if (hasOpt) return true;
    if (!src) return false;
    /* #253 A3-01: a 'recoverable' vendor plugin is not required here either: the runner goes on to lib-guard.js
     * (it downloads the plugin again; the page's boot screen keeps the failed tag pending until that verdict)
     * instead of failing the boot first; a recovery that fails still fails the boot there. */
    return lmxScriptPolicyForUrl(src) !== 'required';
}

/* lm-script-policy:begin */
/* #253 ROOT-A10-01: the one declaration of which Legend Mod scripts the page needs. Canonical in the boot
 * screen (modules/boot/inline/boot-screen.ts); LMexpress.ts and the loaders' ordered runner (developers/loader/shared.ts)
 * hold generated copies: node developers/loader/build.js --core, then build-typescript.js --write and build.js.
 * 'required': a failed download fails the boot. 'recoverable': a vendor plugin engine/core/boot/lib-guard.js
 * downloads again (owner decision 2026-12-12): a failed tag waits for that verdict (_lmBootRecover) instead of
 * failing the boot before lib-guard.js runs. 'optional': no gameplay path waits for it, every reader checks
 * what it uses (LM-R01); so is every script outside the Legend Mod hosts and folders. host '': a relative URL. */
function lmScriptPolicy(host: string, path: string): 'required' | 'recoverable' | 'optional' {
    if (host && !/^(?:www\.)?legendmod\.ml$|^jimboy3100\.github\.io$/i.test(host)) return 'optional';
    if (path.indexOf('/LMexpress/') !== 0 && path.indexOf('/lib/jquery-') !== 0 && !/^\/languages\/lm-(?:i18n|en)\.js$/i.test(path)) return 'optional';
    if (path.indexOf('/LMexpress/addons/') === 0 || path === '/LMexpress/lm_extended_ui.js') return 'optional';
    if (/\/LMexpress\/engine\/(?:skinregistry|skinresolver|quadtree|wasm_quadtree|mergetimer)\.js$/i.test(path)) return 'optional';
    if (/\/LMexpress\/modules\/(?:dyinglight\/dyinglight|ui\/(?:promo|effects|leaderboard-skins|skin-changer|button-hover|copy-tools)|voice\/(?:voice-(?:core|room)|camera-skins)|i18n\/chat-translation|server\/agar-versions|shop\/shop-loader)\.js$/i.test(path)) return 'optional';
    if (/^\/LMexpress\/vendor\/(?:perfect-scrollbar\.jquery|bootstrap-colorpicker|rangeslider|bootstrap-3\.4\.1|toastr|switchery)\.min\.js$/i.test(path)) return 'recoverable';
    return 'required';
}
/* lm-script-policy:end */

function lmxPrepareOrderedWrite(html: string): string {
    if (typeof html !== 'string' || !/<script\b/i.test(html)) return html;
    var tokRe = /(<!--[\s\S]*?-->|<title\b[^>]*>[\s\S]*?<\/title\s*>|<textarea\b[^>]*>[\s\S]*?<\/textarea\s*>|<noscript\b[^>]*>[\s\S]*?<\/noscript\s*>)|(<script\b((?:[^>"']|"[^">]*"|'[^'>]*')*)>([\s\S]*?)<\/script\s*>)/gi;
    var tokens: LmxScriptToken[] = [], m, firstBlockingExt = -1;
    while ((m = tokRe.exec(html))) {
        if (!m[2]) continue;
        var attrs = lmxParseScriptAttrs(m[3]!);
        var isClassicJs = lmxIsJsScriptType(attrs.type);
        var hasSrc = typeof attrs.src === 'string' && attrs.src.length > 0;
        var nonBlock = ('async' in attrs) || ('defer' in attrs) || /^module$/i.test(String(attrs.type || '').trim());
        var isInert = !isClassicJs && !/^module$/i.test(String(attrs.type || '').trim());
        if (!isInert && hasSrc && !nonBlock && firstBlockingExt < 0) firstBlockingExt = tokens.length;
        tokens.push({ start: m.index, end: tokRe.lastIndex, rawAttrs: m[3]!, body: m[4]!, attrs: attrs, hasSrc: hasSrc, nonBlock: nonBlock, isInert: isInert });
    }
    if (firstBlockingExt < 0) return html;
    var out = '', last = 0, steps: LmxScriptStep[] = [], id = 0;
    for (var i = 0; i < tokens.length; i++) {
        var t = tokens[i]!;
        if (i < firstBlockingExt || t.isInert) continue;
        out += html.slice(last, t.start);
        last = t.end;
        var extra: LmxAttrPair[] = [];
        for (var j = 0; j < t.attrs.list.length; j++) {
            var pair = t.attrs.list[j]!, k = pair[0], v = pair[1];
            if (k === 'src' || k === 'type' || k === 'async' || k === 'defer') continue;
            extra.push([k, v]);
        }
        var scriptType = /^module$/i.test(String(t.attrs.type || '').trim()) ? 'module' : '';
        if (t.hasSrc) {
            var opt: 0 | 1 = lmxIsOptionalScriptUrl(t.attrs.src, 'data-optional' in t.attrs) ? 1 : 0;
            out += '<script type="application/x-lmx-pending" data-lmx-script="' + id + '"' + (opt ? ' data-optional' : '') + '></script>';
            // A recoverable vendor or core bundle may be optional on failure but
            // still has ordered consumers. Only explicitly independent extras may
            // leave the blocking queue. Their prerequisite scripts have run when
            // pump reaches their marker.
            var independent = opt === 1 && 'data-lmx-independent' in t.attrs;
            var kind: 0 | 2 = t.nonBlock || independent ? 2 : 0;
            steps.push({ i: id, k: kind, s: t.attrs.src!, t: scriptType, a: extra, o: opt, ay: ('async' in t.attrs || independent) ? 1 : 0, df: ('defer' in t.attrs) ? 1 : 0 });
        } else {
            out += '<script type="application/x-lmx-pending" data-lmx-script="' + id + '">' + t.body + '</script>';
            steps.push({ i: id, k: 1, t: scriptType, a: extra });
        }
        id++;
    }
    out += html.slice(last);
    var payload = JSON.stringify(steps).replace(/</g, '\\u003c');
    var runner = '<script id="lmx-script-runner">(function(){' + /* i18n-ok: code */
        'var steps=' + payload + ',markers={},seen={},dups={},list=document.querySelectorAll("script[data-lmx-script]"),root=document.documentElement,hasOwn=Object.prototype.hasOwnProperty,i,idx=0,aborted=false,activeClean=null,preloads={};' +
        'function rootMissing(){try{return !!(root&&typeof root.getAttribute==="function"&&root.getAttribute("data-lmx-init")==="missing");}catch(e){return false;}}' +
        'function live(){if(aborted||!root||document.documentElement!==root||rootMissing())return false;var st=window._lmBootStatus,b=window.LM&&window.LM.boot;if((st&&(st.stage==="failed"||st.stage==="stalled"))||(b&&(b.requiredFailed||b.initState==="failed"))||(window.init&&window.init._lmStubFailed))return false;return true;}' +
        'function clearMarkers(){for(var k in markers){if(hasOwn.call(markers,k)){var m=markers[k];delete markers[k];if(m&&m.parentNode)try{m.type="application/x-lmx-cancelled";m.textContent="";m.parentNode.removeChild(m);}catch(e){}}}}' +
        'function abortStale(){if(aborted)return;aborted=true;if(typeof window!=="undefined"&&window._lmRunnerAbort===abortStale)window._lmRunnerAbort=null;if(activeClean){try{activeClean(true);}catch(e){}}clearMarkers();if(root&&typeof document!=="undefined"&&document.documentElement===root&&typeof window!=="undefined"&&typeof window.stop==="function"){try{window.stop();}catch(e){}}}' +
        'try{if(typeof window!=="undefined")window._lmRunnerAbort=abortStale;}catch(e){}' +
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
        'function failStartup(src,stalled){' +
        'if(!live()){abortStale();return;}' +
        'abortStale();' +
        'var boot=(window.LM=window.LM||{}).boot=window.LM.boot||{};' +
        'if(!stalled)boot.requiredFailed=src;boot.initState="failed";boot.initError=(stalled?"Ordered optional script timed out: ":"Required script failed: ")+src;' +
        'if(window.init&&window.init._lmStub)window.init._lmStubFailed=true;' +
        'if(!root.getAttribute("data-lmx-init")){' +
        'root.setAttribute("data-lmx-init-reason",stalled?"page startup stalled":"required module failed");' +
        'root.setAttribute("data-lmx-init","missing");' +
        'try{document.dispatchEvent(new Event("lmx-init-missing"));}catch(e){}' +
        '}' +
        '}' +
        'function validMarker(id){var k=String(id);if(hasOwn.call(dups,k)||!hasOwn.call(markers,k))return null;var m=markers[k];if(!m||!m.parentNode)return null;if(m.isConnected===false)return null;if(typeof root.contains==="function"){try{if(!root.contains(m))return null;}catch(e){}}if(m.tagName&&String(m.tagName).toUpperCase()!=="SCRIPT")return null;return m;}' +
        'function validateRequiredPlan(fromIdx){var j;for(j=fromIdx;steps.length>j;j++){var st=steps[j];if((st.k===1||orderedRequired(st))&&!validMarker(st.i))return st.s||((st.k===1?"inline-":"script-")+st.i);}return null;}' +
        'function spawnNonBlock(step){' +
        'if(!live()){abortStale();return false;}' +
        'var m=validMarker(step.i);' +
        'if(!m){if(!step.o){failStartup(step.s||("script-"+step.i));return false;}return true;}' +
        'var el=document.createElement("script");applyAttrs(el,step);' +
        'el.async=!!step.ay||!step.df;if(step.df)el.defer=true;el.src=step.s;' +
        'if(step.o&&typeof el.addEventListener==="function"){el.addEventListener("error",function(){try{if(typeof el.removeAttribute==="function")el.removeAttribute("data-lmx-independent");}catch(e){}});}' +
        'if(!live()||!validMarker(step.i)){if(!step.o)failStartup(step.s||("script-"+step.i));return false;}' +
        'm.parentNode.replaceChild(el,m);' +
        'return true;' +
        '}' +
        'function pump(){' +
        'if(!live()){abortStale();return;}' +
        'var badPlan=validateRequiredPlan(idx);' +
        'if(badPlan){failStartup(badPlan);return;}' +
        'while(live()&&steps.length>idx){' +
        'var step=steps[idx];' +
        'if(step.k===2){idx++;if(!spawnNonBlock(step))return;continue;}' +
        'if(step.k===1){' +
        'idx++;var m=validMarker(step.i);' +
        'if(!m){failStartup("inline-"+step.i);return;}' +
        'var el=document.createElement("script");applyAttrs(el,step);el.text=m.textContent||"";m.parentNode.replaceChild(el,m);' +
        'continue;' +
        '}' +
        'var batch=[];' +
        'while(steps.length>idx&&steps[idx].k===0){batch.push(steps[idx]);idx++;}' +
        'if(!batch.length)continue;' +
        'runBatch(batch);return;' +
        '}' +
        'if(typeof window!=="undefined"&&window._lmRunnerAbort===abortStale)window._lmRunnerAbort=null;' +
        'if(!live())abortStale();' +
        '}' +
        'function orderedRequired(step){if(!step.o)return true;var a=step.a||[];for(var n=0;a.length>n;n++)if(a[n][0]==="data-lm-core")return true;return false;}' +
        'function runBatch(batch){' +
        'var pos=0,settled=false,current=null,wait=null,optTimer=null,optExpired=false;' +
        'if(!live()){abortStale();return;}' +
        'function clean(cancel){clearTimeout(timer);if(optTimer)clearTimeout(optTimer);if(wait){wait.wake=null;wait=null;}if(current){current.clean();if(cancel){current.el.text="";current.el.type="application/x-lmx-cancelled";if(current.el.removeAttribute)try{current.el.removeAttribute("src");}catch(e){}if(current.el.parentNode)try{current.el.parentNode.removeChild(current.el);}catch(e){}}current=null;}if(activeClean===clean)activeClean=null;}' +
        'function fail(src,stalled){if(settled)return;settled=true;clean(true);failStartup(src,stalled);}' +
        'function finish(){if(settled)return;settled=true;clean();pump();}' +
        // An activated ordered script may still execute after its tag is removed.
        // Never resume the page while that execution is unresolved.
        'var timer=setTimeout(function(){if(settled)return;if(!live()){settled=true;abortStale();return;}if(current&&!orderedRequired(batch[pos])){fail(batch[pos].s,true);return;}for(var r=pos;batch.length>r;r++){if(orderedRequired(batch[r])){fail(batch[pos]&&batch[pos].s||batch[r].s||"ordered script timeout");return;}}settled=true;clean(true);pump();},20000);' +
        'activeClean=clean;' +
        'function advance(){' +
        'if(settled)return;if(!live()){settled=true;abortStale();return;}' +
        'while(batch.length>pos){' +
        'var step=batch[pos],required=orderedRequired(step),m=validMarker(step.i),pre=preloads[step.i];' +
        'if(!m){if(required){fail(step.s||("script-"+step.i));return;}pos++;continue;}' +
        'if(pre&&pre.state!==1){' +
        'if(pre.state===-1||(!required&&optExpired)){if(required){fail(step.s);return;}pos++;continue;}' +
        'wait=pre;pre.wake=function(){wait=null;advance();};' +
        'if(!required&&!optTimer&&!optExpired)optTimer=setTimeout(function(){optExpired=true;if(wait&&batch[pos]&&!orderedRequired(batch[pos])){wait.wake=null;wait=null;advance();}},4000);' +
        'return;' +
        '}' +
        'var el=document.createElement("script");applyAttrs(el,step);el.async=false;' +
        'var rec={el:el,clean:function(){el.removeEventListener("load",onLoad);el.removeEventListener("error",onErr);}};current=rec;' +
        'function complete(ok){if(settled||current!==rec)return;rec.clean();current=null;if(!live()){settled=true;abortStale();return;}if(!ok&&required){fail(step.s);return;}pos++;advance();}' +
        'function onLoad(){complete(true);}function onErr(){complete(false);}' +
        'el.addEventListener("load",onLoad);el.addEventListener("error",onErr);el.src=step.s;' +
        'if(!live()||!validMarker(step.i)){rec.clean();current=null;if(!live()){settled=true;abortStale();return;}if(required){fail(step.s);return;}pos++;continue;}' +
        'm.parentNode.replaceChild(el,m);return;' +
        '}' +
        'finish();' +
        '}' +
        'advance();' +
        '}' +
        'function hint(){' +
        'try{' +
        'var h=document.head,l0=document.createElement("link"),j=0;' +
        'if(!h||!l0.relList||typeof l0.relList.supports!=="function"||!l0.relList.supports("preload"))return;' +
        'for(;steps.length>j&&live();j++){' +
        'var st=steps[j];if(st.k!==0||st.t)continue;' +
        '(function(st){var l=document.createElement("link"),a=st.a||[],n,p={state:0,wake:null};' +
        'l.rel="preload";l.as="script";' +
        'for(n=0;a.length>n;n++){var k=a[n][0],v=a[n][1];if(k==="crossorigin"){l.crossOrigin=v||"anonymous";l.setAttribute(k,v);}else if(k==="integrity")l.integrity=v;else if(k==="referrerpolicy")l.referrerPolicy=v;else if(k==="fetchpriority")l.fetchPriority=v;}' +
        'function done(ok){if(p.state)return;p.state=ok?1:-1;l.removeEventListener("load",loaded);l.removeEventListener("error",failed);var wake=p.wake;p.wake=null;if(wake)wake();}' +
        'function loaded(){done(true);}function failed(){done(false);}' +
        'l.addEventListener("load",loaded);l.addEventListener("error",failed);preloads[st.i]=p;l.href=st.s;try{h.appendChild(l);}catch(e){delete preloads[st.i];}' +
        '})(st);' +
        '}' +
        '}catch(e){}' +
        '}' +
        'hint();pump();' +
        '})();</script>';
    var bodyEnd = out.toLowerCase().lastIndexOf('</body>');
    if (bodyEnd === -1) return out + runner;
    return out.slice(0, bodyEnd) + runner + out.slice(bodyEnd);
}