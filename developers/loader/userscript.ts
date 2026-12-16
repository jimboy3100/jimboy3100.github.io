// Legend Mod by Jimboy3100
/*MIT License*/

/*
 * Legend Express loader (bootstrap controller), hosted: developers/loader/build.js writes it to
 * LMexpress/userscript-loader.js, which the userscript LMexpress/LMexpress.user.js (1.10.0 and later, a small
 * starter: developers/loader/userscript-stub.ts) downloads, keeps and runs with its grants (GM_*, GM). Its
 * metadata (@grant, @connect, @version) is the starter's. Installed userscripts up to 1.9.x hold their own
 * copy of this loader and never load this file.
 *
 * agar.io/<mode> picks what runs in place of agar.io's own page: Legend Mod's play.html (agar.io/,
 * /legendmod, /neo, /mobile and unknown paths), another page (/captcha), a userscript (/hslo,
 * /agartool), a notice (/vanilla, /ogario, /delta), or agar.io's own game page (/normal).
 *
 * Stages: ROUTING -> TAKEOVER -> LOADING -> INITIALIZING -> READY, and FAILED / RECOVERY from any of
 * them (at most one guarded reload per cause, never a loop). Parts, in this order:
 *   owner        only one loader per page: the Legend Express extension or this userscript
 *   router       the mode and the launch link (?sip= ?pass= ?replay= party)
 *   takeover     agar.io's page replaced at once by the loading screen's background: nothing slow before it
 *   environment  Tampermonkey / Violentmonkey (GM_*), Greasemonkey 4 and Safari managers (GM.*), plain fetch
 *   transport    https-only downloads
 *   release      play.html kept in the manager's storage, checked on every visit
 *   loader       the page written, the mod's init(<version>) call after its own scripts
 *   lifecycle    init exactly once, its readiness signal
 *   recovery     a takeover that came after agar.io had started, a cached page that does not start
 *   diagnostics  sessionStorage "lmx-boot": the stages with their times, the source, any conflict
 * The owner records, the agar.io/normal note, the stage records, the init call with its signal and the release record are the
 * extension's code too (extension/content.js): developers/loader/build.js writes developers/loader/shared.js
 * into both, between the lmx-shared markers. Everything else here is this loader's own adapter.
 */
(function () {
'use strict';

interface LmxNoticeSpec {
    title: string;
    text: string;
    host?: string;
    link?: string;
    linkText?: string;
}

interface LmxModeSpec {
    page?: string;
    legend?: boolean;
    base?: string;
    script?: string;
    extra?: string;
    notice?: LmxNoticeSpec;
}

interface LmxUserDiagnostic extends LmxDiagnostic {
    loader: string;
    version: string;
    manager: string;
    mode: string;
    timing: LmxStartTiming;
    startMs: number;
    takeoverMs: number;
    source: string;
    release: string;
    conflict: string;
}

interface LmxLegendBootCallbacks {
    release: LmxRelease | null;
    abortFetch: () => void;
    cleanupFetch: () => void;
    hasReplacement: (failedRel: LmxRelease | null) => boolean;
}

interface LmxResponseLike {
    status: number;
    finalUrl?: string;
}

/* lmx-shared:slot */

/* ---- owner: the first statement. Another loader of this same page load (same timeOrigin) already
 * owns it: do nothing. A value from an earlier page load in this tab is not live. ---- */
var LOADER = 'userscript';
var timeOrigin = lmxTimeOrigin;
var OWNER = LOADER + ':' + timeOrigin;
if (lmxOwnerRecords().some(lmxLiveOwner)) return;
function claimOwner(): void { lmxClaimOwner(OWNER); }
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
var modes: { legendmod: LmxModeSpec; normal: LmxModeSpec; [mode: string]: LmxModeSpec } = {
    legendmod: { page: legendPage, legend: true },
    /* agar.io without the mod: agar.io serves its game only at "/" (/normal, like every other path, is
     * its 404 page). Its front page is downloaded and written here only where the tab cannot simply be
     * sent to agar.io/ untouched (see vanilla below) */
    normal:    { page: 'https://agar.io/', base: 'https://agar.io/' },
    hslo:      { script: 'https://hslo.io/install.user.js' },
    agartool:  { script: 'https://www.agartool.io/agartool.user.js' },
    /* Checked 2026-11: imasters.org.ru no longer answers over https (http only, which is
     * refused here), cdn.ogario.ovh does not resolve, and deltav4.glitch.me only redirects to
     * the Delta install page. Show a page with the right link instead of a blank page. The notice
     * hosts are text only: they have no @connect. */
    vanilla:   { notice: { title: 'lmx.us.vanillaOffline', text: 'lmx.us.noHttps', host: 'imasters.org.ru' } },
    ogario:    { notice: { title: 'lmx.us.ogarioOffline', text: 'lmx.us.serverGone', host: 'cdn.ogario.ovh' } },
    delta:     { notice: { title: 'lmx.us.deltaSeparate', text: 'lmx.us.deltaOwnScript', link: 'https://greasyfork.org/scripts/399197-delta-v4', linkText: 'lmx.us.deltaInstall' } },
    neo:       { page: legendPage, legend: true, extra: 'https://jimboy3100.github.io/LMexpress/addons/compatibility/Neoprivate.js' },
    mobile:    { page: legendPage, legend: true, extra: 'https://www.legendmod.ml/LMexpress/addons/gamepad.user.js' },
    captcha:   { page: 'https://www.legendmod.ml/LMexpress/engine/captcha.html' }
};
/* "/Normal/" and "/normal" are the same mode */
var modeName = location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
var mode: LmxModeSpec = Object.prototype.hasOwnProperty.call(modes, modeName) ? modes[modeName]! : modes.legendmod;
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

/* ---- takeover: agar.io's page is replaced by the background of play.html's loading screen (#lm-boot).
 * document.open() stops its parser and drops the rest of it with its scripts. Not window.stop(): it
 * marks the parser as aborted, and the browser then ignored the later write of the mode's page
 * (a white page). Nothing of agar.io is disabled: WebSocket, timers, fetch... stay as they are.
 * One exception on a partial or late start: AdinPlay's interstitial is switched off in agar.io's world at the
 * takeover (LMX_AD_GUARD of the shared part: agar.io's ad SDK may already have started). ---- */
/* No second loading screen (owner 2026-12-16): only the boot screen's background (lmxBootBackground of the
 * shared part), so play.html's boot screen appears on it with no flash. The note says only a restart. */
var adGuard = startedLate ? LMX_AD_GUARD : '';
try {
    writeDocument('<!DOCTYPE html><html ' + LMX_OWNER_ATTR + '="' + OWNER + '"><head><meta charset="utf-8">' + adGuard +
        '<meta name="viewport" content="width=device-width, initial-scale=1"><title>Legend Mod</title></head>' +
        '<body style="margin:0;background:#282a33;"><div id="lmx-loading" style="position:fixed;left:0;top:0;right:0;bottom:0;' +
        'z-index:2147483000;background-color:#282a33;color:#fff;font:12px/1.5 Ubuntu,Arial,sans-serif;display:flex;' + /* i18n-ok: style */
        'align-items:center;justify-content:center;"><div id="lmx-loading-note" style="opacity:.6;text-align:center;"></div></div></body></html>');
    var loadingBox = document.getElementById('lmx-loading');
    if (loadingBox) {
        /* the default menu picture from Legend Mod's own server: Imgur refuses it on agar.io (403), also where a
         * saved theme still names its Imgur address (boot-screen.ts does the same) */
        var bootImage = 'https://www.legendmod.ml/LMexpress/assets/icons/static/img/menu-bg.webp';
        lmxBootBackground(loadingBox, bootImage);
        if (/i\.imgur\.com\/oNKOdq4\.png/i.test(loadingBox.style.backgroundImage)) loadingBox.style.backgroundImage = 'url("' + bootImage + '")';
    }
} catch (e) { }
claimOwner();
var tookOverAt = 0;
try { tookOverAt = performance.now(); } catch (e) { }

/*
 * Texts in the language chosen in Legend Mod (agar.io's localStorage languagemod, 1 English ... 16 Italian;
 * never chosen: the browser's, else English). A userscript cannot load the mod's language files, so
 * developers/i18n/extension.js writes them in here from developers/i18n/src (lmx.us.*, lmx.ext.*, boot.loading).
 */
/* i18n:texts:slot */
var lmxLang = (function (): number {
    var n = 0;
    try { n = parseInt(localStorage.getItem('languagemod') || '', 10) || 0; } catch (e) { }
    if (n >= 1 && n <= 16) return n;
    var codes = ['en', 'el', 'es', 'bg', 'fr', 'ar', 'zh', 'ru', 'de', 'tr', 'pl', 'nl', 'pt', 'id', 'ja', 'it'];
    var two = String(navigator.language || '').slice(0, 2).toLowerCase();
    /* older Android WebViews report Indonesian with the old code "in" */
    var i = codes.indexOf(two === 'in' ? 'id' : two);
    return i >= 0 ? i + 1 : 1;
})();
/* the text of key in the chosen language (English when it has none); {0} {1} take vars[0] vars[1] */
function lmxText(key: string, vars?: (string | number | undefined)[]): string {
    var row = LMX_US_TEXTS[key];
    var text = row ? (row[lmxLang - 1] || row[0]!) : key;
    return vars == null ? text : text.replace(/\{(\d+)\}/g, function (m, i: string) {
        var val = vars[Number(i)];
        return val != null ? String(val) : m;
    });
}
function setLoadingText(id: string, text: string): void {
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = text;
    if (lmxLang === 6) el.dir = 'rtl';
}

/* ---- environment: GM_* (Tampermonkey, Violentmonkey), GM.* (Greasemonkey 4, Safari managers) ---- */
var gmObj: LmxGmApi | null = typeof GM !== 'undefined' && GM ? GM : null;
var gmInfo: LmxGmInfo = typeof GM_info !== 'undefined' ? GM_info : (gmObj && gmObj.info) || { script: { version: '2.0' } };
var gmXhr: LmxGmXhrFn | null = typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest
    : gmObj && typeof gmObj.xmlHttpRequest === 'function' ? function (o: LmxGmXhrRequest) { return gmObj!.xmlHttpRequest!(o); } : null;
var modVersion = String((gmInfo.script && gmInfo.script.version) || '2.0');
var requestTimeoutMs = 30000;
/* The /neo and /mobile add-on scripts run this long after the Legend page is written */
var extraScriptDelayMs = 5000;
/* the manager's own storage (not agar.io's localStorage, which Legend Mod exports with the settings);
 * synchronous in Tampermonkey and Violentmonkey, a promise in Greasemonkey 4; else localStorage */
var store = {
    get: function (key: string, cb: (value: unknown, problem: string) => void): void {
        /* Isolate storage read from consumer execution (#133 N1) and bound async settlement (#133 N2). */
        var settled = false, timer: ReturnType<typeof setTimeout> | null = null;
        function settle(val: unknown, prob: string): void {
            if (settled) return;
            settled = true;
            if (timer) { clearTimeout(timer); timer = null; }
            cb(val, prob);
        }
        if (typeof GM_getValue === 'function') {
            var syncVal: unknown = null, syncProb = '';
            try { syncVal = GM_getValue(key, null); } catch (e) { syncProb = 'storage-error'; }
            settle(syncVal, syncProb);
            return;
        }
        if (gmObj && typeof gmObj.getValue === 'function') {
            timer = setTimeout(function () { settle(null, 'storage-timeout'); }, 1500);
            try {
                var p = gmObj.getValue(key, null);
                if (p && typeof p.then === 'function') {
                    p.then(function (v) { settle(v, ''); }, function () { settle(null, 'storage-error'); });
                } else {
                    settle(p, '');
                }
            } catch (e) {
                settle(null, 'storage-error');
            }
            return;
        }
        var lsVal: unknown = null, lsProb = '';
        try { lsVal = JSON.parse(localStorage.getItem('lmx-' + key) || 'null'); } catch (e) { lsProb = 'storage-error'; }
        settle(lsVal, lsProb);
    },
    set: function (key: string, value: unknown, cb?: (ok: boolean) => void): void {
        /* Report explicit durability outcome without silently falling back on manager denial (#133 N5). */
        var settled = false, timer: ReturnType<typeof setTimeout> | null = null;
        function settle(ok: boolean): void {
            if (settled) return;
            settled = true;
            if (timer) { clearTimeout(timer); timer = null; }
            if (cb) cb(ok);
        }
        if (typeof GM_setValue === 'function') {
            var syncOk = false;
            try { GM_setValue(key, value); syncOk = true; } catch (e) { syncOk = false; }
            settle(syncOk);
            return;
        }
        if (gmObj && typeof gmObj.setValue === 'function') {
            timer = setTimeout(function () { settle(false); }, 5000);
            try {
                var p = gmObj.setValue(key, value);
                if (p && typeof p.then === 'function') {
                    p.then(function () { settle(true); }, function () { settle(false); });
                } else {
                    settle(true);
                }
            } catch (e) {
                settle(false);
            }
            return;
        }
        var lsOk = false;
        try { localStorage.setItem('lmx-' + key, JSON.stringify(value)); lsOk = true; } catch (e) { lsOk = false; }
        settle(lsOk);
    },
    remove: function (key: string, cb?: (problem: string) => void): void {
        var done = false, timer: ReturnType<typeof setTimeout> | null = null;
        function settle(problem?: string): void {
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
            if (gmObj && typeof gmObj.deleteValue === 'function') {
                var p = gmObj.deleteValue(key);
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
/* the saved release in the manager's storage, for the shared lmxDropReleaseIfSame */
var releaseStore: LmxReleaseStore = {
    get: function (cb) { store.get(CACHE_KEY, cb); },
    remove: function (cb) { store.remove(CACHE_KEY, cb); }
};
function dropReleaseIfSame(failedRelease: LmxRelease | null | undefined, then?: (problem: string, preserved?: boolean) => void): void {
    lmxDropReleaseIfSame(releaseStore, legendPage, failedRelease, then);
}
function peekSyncRelease(): unknown {
    try { if (typeof GM_getValue === 'function') return GM_getValue(CACHE_KEY, null); } catch (e) { }
    if (gmObj && typeof gmObj.getValue === 'function' && typeof GM_deleteValue !== 'function') return undefined;
    try { return JSON.parse(localStorage.getItem('lmx-' + CACHE_KEY) || 'null'); } catch (e) { }
    return undefined;
}
function hasReplacementRelease(failedRelease: LmxRelease | null, replacementA: unknown, replacementB: unknown): boolean {
    var rA = replacementA && lmxUsableRelease(replacementA, legendPage) ? replacementA : null;
    if (rA && !lmxSameRelease(rA, failedRelease)) return true;
    var rB = replacementB && lmxUsableRelease(replacementB, legendPage) ? replacementB : null;
    if (rB && !lmxSameRelease(rB, failedRelease)) return true;
    var cur = peekSyncRelease();
    return !!(cur && lmxUsableRelease(cur, legendPage) && !lmxSameRelease(cur, failedRelease));
}

/* ---- diagnostics ---- */
var diag: LmxUserDiagnostic = {
    loader: LOADER, version: modVersion, manager: String(gmInfo.scriptHandler || '') + (gmInfo.version ? ' ' + gmInfo.version : ''),
    mode: modeName || '/', timing: timing, startMs: Math.round(startedAt), takeoverMs: Math.round(tookOverAt - startedAt),
    states: [], source: '', release: '', conflict: ''
};
var writeGen = 0;
function go(next: LmxStageName, info?: unknown): void { lmxStage(diag, startedAt, next, info); }
go('ROUTING');
go('TAKEOVER');

/* ---- recovery: a takeover after agar.io had started cannot stop its already running code (game socket,
 * timers, worker). One reload fixes it when the manager was only slow this time (the first page after the
 * browser started). Guarded per tab for a minute: never a loop. Where a reload did not help, the next
 * visits for 3 days do not reload; the Legend page then cancels agar.io's leftover timers and frames.
 * The 3-day note is "2:<time>": a note of an older format (a plain time) is dropped, because the 2.0 starter's first
 * run wrote it where only the missing saved loader made the start late. ---- */
var RECOVER_KEY = 'lmx-recover', NO_RELOAD_KEY = 'lmx-late-noreload', NO_RELOAD_MS = 3 * 24 * 3600 * 1000;
var CACHE_RELOAD_KEY = 'lmxUserCacheReload', CACHE_RECOVER_KEY = 'lmxUserCacheRecoveryPending';
/* the late-start reloads: of a saved loader ('late'), of the starter's first run ('late-first'), of a late page whose
 * scripts never started loading ('late-stall'). One of them a minute per tab, whichever it was. */
var LATE_KINDS = ['late', 'late-first', 'late-stall'];
function recentRecovery(kind: string): boolean {
    try {
        var r = JSON.parse(sessionStorage.getItem(RECOVER_KEY) || 'null') as { kind?: unknown; t?: unknown } | null;
        return !!r && r.kind === kind && Date.now() - Number(r.t) < 60000;
    } catch (e) { return false; }
}
function recentLateRecovery(): boolean {
    return LATE_KINDS.some(recentRecovery);
}
/* the reload is guarded with sessionStorage: without it (blocked storage) there is no reload at all */
function reserveRecovery(kind: string): boolean {
    try {
        sessionStorage.setItem(RECOVER_KEY, JSON.stringify({ kind: kind, t: Date.now() }));
        return recentRecovery(kind);
    } catch (e) { return false; }
}
function reloadTo(kind: string, url?: string): void {
    go('RECOVERY', kind);
    if (url && url !== location.href) location.replace(url); else location.reload();
}
function guardedReload(kind: string, url?: string): boolean {
    if (!reserveRecovery(kind)) return false;
    reloadTo(kind, url);
    return true;
}
/* the 3-day note: active, or not (an older format is dropped) */
function lateNoteActive(): boolean {
    try {
        var raw = localStorage.getItem(NO_RELOAD_KEY);
        var m = /^2:(\d+)$/.exec(raw || '');
        if (!m && raw !== null) localStorage.removeItem(NO_RELOAD_KEY);
        return !!m && Date.now() - Number(m[1]) < NO_RELOAD_MS;
    } catch (e) { return false; }
}

/* ---- the starter's saved loader (developers/loader/userscript-stub.ts): the manager's storage, key LOADER_COPY_KEY,
 * { code, time } with the hosted file's first and last lines. The 2.0 starter's first run has none: it downloads
 * the loader, keeps it and runs it, so that start always comes late. Its one reload must find the copy kept, or the
 * reloaded page is late again (and the old 3-day note made every later visit late too). ---- */
var LOADER_COPY_KEY = 'loader-1', LOADER_COPY_URL = 'https://www.legendmod.ml/LMexpress/userscript-loader.js';
var LOADER_COPY_START = '// GENERATED by developers/loader/build.js from ' + 'developers/loader/userscript.ts';
var LOADER_COPY_END = '// lmx-loader' + ':end';
/* a write is given this long to be acknowledged, then this long to settle before the reload; a download this long */
var LOADER_KEEP_WAIT_MS = 3000, LOADER_KEEP_SETTLE_MS = 300, LOADER_FETCH_WAIT_MS = 10000;
type LmxLoaderCopyState = 'saved' | 'fresh' | 'none' | 'unknown';
interface LmxLoaderCopy { code: string; time: number; }
function lmxIsLoaderCode(text: unknown): text is string {
    if (typeof text !== 'string' || text.indexOf(LOADER_COPY_START) !== 0) return false;
    var tail = text.slice(-100).replace(/\s+$/, '');
    return tail.slice(-LOADER_COPY_END.length) === LOADER_COPY_END;
}
/* saved: kept before this page load began (the starter ran it at once); fresh: kept during this page load (the
 * starter's first run); none: no valid copy */
function lmxLoaderCopyState(value: unknown, pageStartMs: number): LmxLoaderCopyState {
    var c = value as { code?: unknown; time?: unknown } | null;
    if (!c || typeof c !== 'object' || !lmxIsLoaderCode(c.code) || typeof c.time !== 'number') return 'none';
    return c.time >= pageStartMs ? 'fresh' : 'saved';
}
/* read at once where the storage is synchronous (Tampermonkey, Violentmonkey); else unknown */
function peekLoaderCopy(): unknown {
    try { if (typeof GM_getValue === 'function') return GM_getValue(LOADER_COPY_KEY, null); } catch (e) { }
    return undefined;
}
/* write the copy and call done once the manager acknowledged it (GM.setValue) or LOADER_KEEP_WAIT_MS passed,
 * then LOADER_KEEP_SETTLE_MS later: done is always called, once */
function keepLoaderCopy(copy: LmxLoaderCopy, done: () => void): void {
    var finished = false, timer: ReturnType<typeof setTimeout> | null = null;
    function finish(): void {
        if (finished) return;
        finished = true;
        if (timer) clearTimeout(timer);
        setTimeout(done, LOADER_KEEP_SETTLE_MS);
    }
    timer = setTimeout(finish, LOADER_KEEP_WAIT_MS);
    try {
        if (gmObj && typeof gmObj.setValue === 'function') {
            var p = gmObj.setValue(LOADER_COPY_KEY, copy);
            if (p && typeof p.then === 'function') { p.then(finish, finish); return; }
        } else if (typeof GM_setValue === 'function') {
            GM_setValue(LOADER_COPY_KEY, copy);
        }
    } catch (e) { }
    finish();
}
/* the copy kept before the first run's reload: the one read now, else the hosted file downloaded once (bounded);
 * done(false) when there is none to keep */
function ensureLoaderCopy(value: unknown, done: (kept: boolean) => void): void {
    if (lmxLoaderCopyState(value, Infinity) !== 'none') {
        var c = value as LmxLoaderCopy;
        keepLoaderCopy({ code: c.code, time: c.time }, function () { done(true); });
        return;
    }
    var settled = false, bound: ReturnType<typeof setTimeout> | null = null;
    function settle(text: string | null): void {
        if (settled) return;
        settled = true;
        if (bound) clearTimeout(bound);
        if (text === null || !lmxIsLoaderCode(text)) { setTimeout(function () { done(false); }, 0); return; }
        keepLoaderCopy({ code: text, time: Date.now() }, function () { done(true); });
    }
    var req = fetchText(LOADER_COPY_URL, true, function (text) { settle(text); }, function () { settle(null); });
    if (!settled) bound = setTimeout(function () { try { req.abort(); } catch (e) { } settle(null); }, LOADER_FETCH_WAIT_MS);
}
/* the late start's choice. reload-first: keep the starter's copy, then the one reload; reload: the one reload of a
 * saved loader's late start; late: no reload. note: the 3-day note kept, set (a reload of a saved loader did not
 * help) or cleared (only the missing copy made the start late) */
function lmxLateChoice(copy: LmxLoaderCopyState, noteActive: boolean, reloadedRecently: boolean): { action: 'reload-first' | 'reload' | 'late'; note: 'keep' | 'set' | 'clear' } {
    if (copy === 'fresh' || copy === 'none') return { action: reloadedRecently ? 'late' : 'reload-first', note: 'clear' };
    if (reloadedRecently) return { action: 'late', note: 'set' };
    return { action: noteActive ? 'late' : 'reload', note: 'keep' };
}
function cacheRecoveryBlocked(): boolean {
    try {
        if (sessionStorage.getItem(CACHE_RECOVER_KEY) === '1') return true;
        var last = Number(sessionStorage.getItem(CACHE_RELOAD_KEY) || 0);
        return !!last && Date.now() - last < 60000;
    } catch (e) { return true; }
}
function guardedCacheReload(): boolean {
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
function clearCacheRecovery(): void {
    try { sessionStorage.removeItem(CACHE_RECOVER_KEY); } catch (e) { }
}
/* the link agar.io was opened with: a late start comes after agar.io's own code, which may have
 * changed the address (its path or query) */
function launchUrl(): string {
    if (startedLate) {
        try {
            var nav = performance.getEntriesByType('navigation')[0];
            var navUrl = nav ? String(nav.name || '') : '';
            if (navUrl.indexOf(location.origin + '/') === 0 && navUrl.split('#')[0] !== location.href.split('#')[0]) {
                return navUrl.indexOf('#') < 0 ? navUrl + location.hash : navUrl;
            }
        } catch (e) { }
    }
    return location.href;
}
var cancelLeftovers = false;
/* a first run's late start that waits for its copy to be kept before the one reload: the mode does not start */
var lateHold = false;
function markLate(): void {
    diag.conflict = 'late-start';
    cancelLeftovers = true;
    console.warn('[LMexpress] agar.io had started before Legend Express: its running code cannot be stopped without a reload');
}
if (startedLate) {
    var copyValue = peekLoaderCopy();
    var pageStartMs = Number(timeOrigin) || (Date.now() - startedAt);
    var choice = lmxLateChoice(copyValue === undefined ? 'unknown' : lmxLoaderCopyState(copyValue, pageStartMs), lateNoteActive(), recentLateRecovery());
    try {
        /* set: reloaded a moment ago with a saved loader and still late, reloading does not help in this browser */
        if (choice.note === 'set') localStorage.setItem(NO_RELOAD_KEY, '2:' + Date.now());
        else if (choice.note === 'clear') localStorage.removeItem(NO_RELOAD_KEY);
    } catch (e) { }
    if (choice.action === 'reload') {
        setLoadingText('lmx-loading-note', lmxText('lmx.us.restartOnce'));
        if (guardedReload('late', launchUrl())) return;
    } else if (choice.action === 'reload-first' && reserveRecovery('late-first')) {
        lateHold = true;
        setLoadingText('lmx-loading-note', lmxText('lmx.us.restartOnce'));
        ensureLoaderCopy(copyValue, function (kept) {
            if (kept) { reloadTo('late-first', launchUrl()); return; }
            /* nothing to keep: a reload would be late again, so this page goes on late */
            lateHold = false;
            markLate();
            startMode();
        });
    }
    if (!lateHold) markLate();
} else if (recentLateRecovery()) {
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
        menu(lmxText('lmx.us.checkUpdates'), checkForUpdates, 'u');
    } catch (e) { }
}

/* ---- "Check for updates" (#233, owner 2026-12-14): the @version of the published userscript (its @updateURL)
 * against this one's. A newer one asks whether to open its install address, where the userscript manager shows
 * its own update page; nothing is installed by itself. One check at a time, bounded by fetchText's time-out. ---- */
var LMX_SCRIPT_URL = 'https://jimboy3100.github.io/LMexpress/LMexpress.user.js';
var updateChecking = false;
/* the @version of a userscript's metadata block, '' when it has none */
function lmxScriptVersion(text: string): string {
    var meta = /\/\/\s*==UserScript==([\s\S]*?)\/\/\s*==\/UserScript==/.exec(String(text || ''));
    var m = meta ? /^\s*\/\/\s*@version\s+(\S+)/m.exec(meta[1] || '') : null;
    return m && m[1] ? m[1] : '';
}
/* dotted numeric versions: -1, 0 or 1, as the mod's _lmxCompareVersions (modules/boot/version.js), which this
 * loader cannot reach (it runs before the mod, in the manager's sandbox) */
function lmxCompareVersions(a: string, b: string): number {
    var x = String(a).split('.'), y = String(b).split('.');
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
        var p = parseInt(x[i] || '', 10) || 0, q = parseInt(y[i] || '', 10) || 0;
        if (p !== q) return p < q ? -1 : 1;
    }
    return 0;
}
function checkForUpdates(): void {
    if (updateChecking) return;
    updateChecking = true;
    fetchText(LMX_SCRIPT_URL, true, function (text: string) {
        updateChecking = false;
        var latest = lmxScriptVersion(text);
        if (!latest) {
            window.alert(lmxText('lmx.us.updateUnknown'));
        } else if (lmxCompareVersions(latest, modVersion) > 0) {
            if (window.confirm(lmxText('lmx.us.updateAvailable', [latest, modVersion]))) window.open(LMX_SCRIPT_URL, '_blank', 'noopener');
        } else {
            window.alert(lmxText('lmx.us.upToDate', [modVersion]));
        }
    }, function (problem: string) {
        updateChecking = false;
        window.alert(lmxText('lmx.us.updateFailed', [problem]));
    });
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
var CACHE_INDEX_KEY = CACHE_KEY + ':idx';
var CACHE_MAX_CANDIDATES = 2;

function startMode(): void {
    go('LOADING');
    if (mode.notice) {
        showLoaderPage(lmxText(mode.notice.title), lmxText(mode.notice.text, [mode.notice.host]), mode.notice.link, mode.notice.linkText ? lmxText(mode.notice.linkText) : undefined);
        go('READY');
    } else if (mode.legend) {
        loadLegendPage();
    } else if (mode.page) {
        loadPage(mode.page);
    } else if (mode.script) {
        runUserscript(mode.script, true);
    }
}
if (!lateHold) startMode();

/* ---- release cache: the last play.html, checked on every visit. A fresh copy that answers within
 * LMX_FRESH_WAIT_MS is used (a new release at once); a slower one is saved for the next visit while the saved
 * copy runs. A saved copy that is damaged (its checksum), older than LMX_CACHE_MAX_MS or not a Legend page is
 * not used; one that does not start the mod (no init) is dropped and the page loaded once more. ---- */
/* the release record (lmxMakeRelease, lmxUsableRelease) is the shared part's */
function loadLegendPage(): void {
    var unloadedBeforeRead = false, activeFetch: { abort: () => void } | null = null;
    var wait: ReturnType<typeof setTimeout> | undefined = undefined;
    var written = false, latestSaved: LmxRelease | null = null, externalSaved: unknown = null, retryTimer: ReturnType<typeof setTimeout> | null = null, fetchAborted = false;
    var gmListenerId: string | number | null = null;
    function cleanupFetch(): void {
        if (gmListenerId !== null && typeof GM_removeValueChangeListener === 'function') {
            try { GM_removeValueChangeListener(gmListenerId); } catch (e) { }
            gmListenerId = null;
        }
        try {
            if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
                window.removeEventListener('pagehide', onEarlyHide);
            }
        } catch (e) { }
    }
    function abortFetch(): void {
        unloadedBeforeRead = true;
        fetchAborted = true;
        if (wait !== undefined) { clearTimeout(wait); wait = undefined; }
        if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
        if (activeFetch) { try { activeFetch.abort(); } catch (e) { } activeFetch = null; }
        cleanupFetch();
    }
    /* a page kept in the back/forward cache (persisted) resumes as it was: its timers continue and a
     * request the browser dropped fails into the retry / error path, so only a real unload aborts (#133 N9) */
    function onEarlyHide(ev?: Event): void {
        if (ev && (ev as PageTransitionEvent).persisted) return;
        abortFetch();
    }
    /* Observe pagehide immediately before storage read completes (#133 N9). */
    try {
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('pagehide', onEarlyHide);
        }
    } catch (e) { }
    type ReleaseIdxEntry = { sum: number; time: number };
    function normalizeIndex(raw: unknown): ReleaseIdxEntry[] {
        if (!Array.isArray(raw)) return [];
        var bySum: Record<number, ReleaseIdxEntry> = {};
        var out: ReleaseIdxEntry[] = [];
        for (var i = 0; i < raw.length; i++) {
            var item = raw[i] as { sum?: unknown; time?: unknown } | null;
            if (!item || typeof item.sum !== 'number' || !isFinite(item.sum) || typeof item.time !== 'number' || !isFinite(item.time)) continue;
            if (!bySum[item.sum] || item.time > bySum[item.sum]!.time) bySum[item.sum] = { sum: item.sum, time: item.time };
        }
        for (var k in bySum) out.push(bySum[k as unknown as number]!);
        out.sort(function (a, b) { return b.time - a.time; });
        return out;
    }
    function readNewestCandidate(idxList: ReleaseIdxEntry[], excludeSum: number, done: (best: LmxRelease | null) => void): void {
        if (!idxList.length) { done(null); return; }
        var failedRef = lmxReadFailedRelease();
        var pending = idxList.length, best: LmxRelease | null = null;
        idxList.forEach(function (entry) {
            if (entry.sum === excludeSum) {
                if (--pending === 0) done(best);
                return;
            }
            store.get(CACHE_KEY + ':r:' + entry.sum, function (candVal, candProb) {
                if (!candProb && candVal && lmxUsableRelease(candVal, legendPage)) {
                    var candRel = candVal as LmxRelease;
                    if ((!failedRef || !lmxSameRelease(candRel, failedRef)) && (!best || candRel.time > best.time)) {
                        best = candRel;
                    }
                }
                if (--pending === 0) done(best);
            });
        });
    }
    store.get(CACHE_KEY, function (saved, readProblem) {
        if (unloadedBeforeRead || fetchAborted) { cleanupFetch(); return; }
        var bypass = false;
        try { bypass = sessionStorage.getItem('lmx-boot-retry') === '1'; sessionStorage.removeItem('lmx-boot-retry'); } catch (e) { }
        var failedId = lmxReadFailedRelease();
        var usable = !bypass && lmxUsableRelease(saved, legendPage) ? (saved as LmxRelease) : null;
        var failedMatch = !!(usable && failedId && lmxSameRelease(usable, failedId));
        var cached: LmxRelease | null = failedMatch ? null : usable;
        /* Sync storage can immediately reconcile bounded immutable :r:<sum> candidates; async managers
         * check :idx alongside fetchFresh() so a stalled index read never delays network bootstrap (#133 T3/T4). */
        if (!bypass && typeof GM_getValue === 'function') {
            try {
                var syncIdx = normalizeIndex(GM_getValue(CACHE_INDEX_KEY, null));
                for (var si = 0; si < syncIdx.length; si++) {
                    if (cached && syncIdx[si]!.sum === cached.sum) continue;
                    var scRaw = GM_getValue(CACHE_KEY + ':r:' + syncIdx[si]!.sum, null);
                    if (scRaw && lmxUsableRelease(scRaw, legendPage)) {
                        var scRel = scRaw as LmxRelease;
                        if ((!failedId || !lmxSameRelease(scRel, failedId)) && (!cached || scRel.time > cached.time)) {
                            cached = scRel;
                        }
                    }
                }
            } catch (_sIdxErr) { }
        }
        if (!readProblem && saved && !usable && !cached) {
            diag.conflict = diag.conflict || (bypass ? 'manual-retry' : 'cache-damaged');
            try { sessionStorage.setItem('lmx-boot', JSON.stringify(diag)); } catch (e) { }
            /* Do not unguardedly wipe shared cache; valid network fetch overwrites it safely (#133 N4). */
        } else if (failedMatch && !cached) {
            diag.conflict = diag.conflict || 'cache-init-failed';
            try { sessionStorage.setItem('lmx-boot', JSON.stringify(diag)); } catch (e) { }
        }
        var recent = !!cached && Date.now() - cached.time < LMX_CACHE_MAX_MS;
        if (typeof GM_addValueChangeListener === 'function') {
            try {
                gmListenerId = GM_addValueChangeListener(CACHE_KEY, function (_name, _oldVal, newVal, remote) {
                    if (remote && newVal) externalSaved = newVal;
                });
            } catch (e) { gmListenerId = null; }
        }
        var write = function (html: string, source: string, release: LmxRelease | null): void {
            if (written || fetchAborted) return;
            written = true;
            if (wait !== undefined) { clearTimeout(wait); wait = undefined; }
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
        wait = recent && cached ? setTimeout(function () { write(cached!.html, 'cache', cached); }, LMX_FRESH_WAIT_MS) : undefined;
        if (!bypass && typeof GM_getValue !== 'function') {
            store.get(CACHE_INDEX_KEY, function (asyncIdxRaw) {
                if (written || fetchAborted) return;
                var asyncIdx = normalizeIndex(asyncIdxRaw);
                if (!asyncIdx.length) return;
                readNewestCandidate(asyncIdx, cached ? cached.sum : -1, function (bestCand) {
                    if (written || fetchAborted || !bestCand) return;
                    if (!cached || bestCand.time > cached.time) {
                        cached = bestCand;
                        recent = Date.now() - cached.time < LMX_CACHE_MAX_MS;
                        store.set(CACHE_KEY, bestCand, function () { });
                        if (wait !== undefined) { clearTimeout(wait); wait = undefined; }
                        if (recent) wait = setTimeout(function () { write(cached!.html, 'cache', cached); }, LMX_FRESH_WAIT_MS);
                    }
                });
            });
        }
        var tries = 0, fetchStartedAt = Date.now();
        var fetchFresh = function (): void {
            if (fetchAborted) return;
            tries++;
            fetchStartedAt = Date.now();
            activeFetch = fetchText(legendPage, true, function (html) {
                activeFetch = null;
                if (fetchAborted) return;
                var fresh = lmxMakeRelease(html, legendPage);
                var blockedFresh = !bypass && !!(fresh && lmxSameRelease(fresh, lmxReadFailedRelease()));
                /* Previously failed network release never displaces a valid cache or boots silently (#133 I1). */
                if (blockedFresh) {
                    if (written || fetchAborted) return;
                    if (cached) { write(cached.html, recent ? 'cache' : 'stale', cached); return; }
                    abortFetch();
                    try { sessionStorage.setItem('lmx-boot-retry', '1'); } catch (e) { }
                    showLoadError(legendPage, 'cache-init-failed');
                    return;
                }
                /* Bounded immutable digest-addressed candidates (:idx max 2) + verified pointer recovery (#133 N8 / R10 / S3 / T3 / T4). */
                if (fresh) {
                    var saveCandidate = fresh;
                    var candKey = CACHE_KEY + ':r:' + saveCandidate.sum;
                    var commitRelease = function (curVal: unknown) {
                        if (fetchAborted) return;
                        var extRel = externalSaved && lmxUsableRelease(externalSaved, legendPage) ? externalSaved : null;
                        var curUsable = curVal && lmxUsableRelease(curVal, legendPage) ? (curVal as LmxRelease) : null;
                        var newerOther = (extRel && extRel.sum !== saveCandidate.sum && extRel.time > fetchStartedAt) ||
                            (curUsable && curUsable.sum !== saveCandidate.sum && curUsable.time > fetchStartedAt);
                        if (!newerOther && (!cached || saveCandidate.sum !== cached.sum || Date.now() - cached.time > 3600000)) {
                            store.set(candKey, saveCandidate, function (candOk) {
                                if (!candOk || fetchAborted) return;
                                store.get(CACHE_INDEX_KEY, function (latestIdxRaw) {
                                    if (fetchAborted) return;
                                    var mergedIdx = normalizeIndex((Array.isArray(latestIdxRaw) ? latestIdxRaw : []).concat([{ sum: saveCandidate.sum, time: saveCandidate.time }]));
                                    var evicted = mergedIdx.slice(CACHE_MAX_CANDIDATES);
                                    var keptIdx = mergedIdx.slice(0, CACHE_MAX_CANDIDATES);
                                    evicted.forEach(function (ev) { store.remove(CACHE_KEY + ':r:' + ev.sum); });
                                    var newestEntry = keptIdx[0];
                                    store.set(CACHE_INDEX_KEY, keptIdx, function () {
                                        if (fetchAborted) return;
                                        if (newestEntry && newestEntry.sum !== saveCandidate.sum && newestEntry.time > saveCandidate.time) return;
                                        var extAfterCand = externalSaved && lmxUsableRelease(externalSaved, legendPage) ? externalSaved : null;
                                        if (extAfterCand && extAfterCand.sum !== saveCandidate.sum && extAfterCand.time > fetchStartedAt) return;
                                        var writePtr = function () {
                                            store.set(CACHE_KEY, saveCandidate, function (savedOk) {
                                                if (!savedOk) return;
                                                latestSaved = saveCandidate;
                                                var newerExt = externalSaved && lmxUsableRelease(externalSaved, legendPage) ? externalSaved : null;
                                                if (newerExt && newerExt.sum !== saveCandidate.sum && newerExt.time > saveCandidate.time) {
                                                    store.set(CACHE_KEY, newerExt, function () { });
                                                    return;
                                                }
                                                store.get(CACHE_INDEX_KEY, function (postIdxRaw) {
                                                    var postIdx = normalizeIndex(postIdxRaw);
                                                    if (postIdx.length && postIdx[0]!.sum !== saveCandidate.sum && postIdx[0]!.time > saveCandidate.time) {
                                                        store.get(CACHE_KEY + ':r:' + postIdx[0]!.sum, function (newerCandVal, ncProb) {
                                                            if (!ncProb && newerCandVal && lmxUsableRelease(newerCandVal, legendPage)) {
                                                                store.set(CACHE_KEY, newerCandVal, function () { });
                                                            }
                                                        });
                                                    }
                                                });
                                            });
                                        };
                                        var syncPtr = peekSyncRelease();
                                        if (syncPtr !== undefined && typeof GM_getValue === 'function') {
                                            var spRel = lmxUsableRelease(syncPtr, legendPage) ? (syncPtr as LmxRelease) : null;
                                            if (spRel && spRel.sum !== saveCandidate.sum && spRel.time > saveCandidate.time) return;
                                            writePtr();
                                        } else if (typeof GM_getValue !== 'function' && gmObj && typeof gmObj.getValue === 'function') {
                                            store.get(CACHE_KEY, function (prePtrVal, prePtrProb) {
                                                if (fetchAborted) return;
                                                var ppRel = !prePtrProb && prePtrVal && lmxUsableRelease(prePtrVal, legendPage) ? (prePtrVal as LmxRelease) : null;
                                                if (ppRel && ppRel.sum !== saveCandidate.sum && ppRel.time > saveCandidate.time) return;
                                                writePtr();
                                            });
                                        } else writePtr();
                                    });
                                });
                            });
                        }
                    };
                    var syncCur = peekSyncRelease();
                    if (syncCur !== undefined && typeof GM_getValue === 'function') commitRelease(syncCur);
                    else if (typeof GM_getValue !== 'function' && gmObj && typeof gmObj.getValue === 'function') {
                        store.get(CACHE_KEY, function (asyncCur, asyncProb) { if (!asyncProb) commitRelease(asyncCur); });
                    } else commitRelease(syncCur);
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
                activeFetch = null;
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
var activeWriteCleanup: (() => void) | null = null;
function writeLegendPage(html: string, source: string, boot: LmxLegendBootCallbacks): void {
    var gen = ++writeGen;
    if (activeWriteCleanup) { try { activeWriteCleanup(); } catch (e) { } activeWriteCleanup = null; }
    go('INITIALIZING', source);
    var page = addInitCall(html);
    if (cancelLeftovers) page = addLeftoverCancel(page);
    page = lmxPrepareOrderedWrite(page);
    var settled = false, handledFailure = false, activeRoot: Element | null = null, postWriteRoot: Element | null = null, extraTimer: ReturnType<typeof setTimeout> | null = null, pageUnloading = false, hideAttached = false, postHideAttached = false;
    function onHide(ev?: Event): void {
        /* into the back/forward cache: the boot resumes with the page (#133 N9) */
        if (ev && (ev as PageTransitionEvent).persisted) return;
        pageUnloading = true;
        clearTimeout(readinessTimer);
        cancelExtra();
        if (activeWriteCleanup) { try { activeWriteCleanup(); } catch (e) { } activeWriteCleanup = null; }
        if (boot && boot.abortFetch) boot.abortFetch();
    }
    function cancelExtra(): void {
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
            if (activeWriteCleanup) { try { activeWriteCleanup(); } catch (e) { } activeWriteCleanup = null; }
            if (boot && boot.abortFetch) boot.abortFetch();
            return;
        }
        if (activeWriteCleanup) { try { activeWriteCleanup(); } catch (e) { } activeWriteCleanup = null; }
        if (boot && boot.abortFetch) boot.abortFetch();
        var bs = typeof window !== 'undefined' ? window._lmBootStatus : undefined;
        var lmb = typeof window !== 'undefined' && window.LM ? window.LM.boot : undefined;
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
    function scheduleExtra(): void {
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
            if (!mode.extra) { cancelExtra(); return; }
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
            dropReleaseIfSame(boot && boot.release, function (problem) {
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
    if (cancelLeftovers && !settled && !handledFailure) {
        watchLateStall(postWriteRoot, function () { return settled || pageUnloading || gen !== writeGen; });
    }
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
function writePage(html: string, onStart?: (started: boolean) => void): boolean {
    var finished = false, attached = false;
    var ok = function (): void { finish(true); };
    var missing = function (): void { finish(false); };
    function cleanupListeners(): void {
        if (!attached) return;
        attached = false;
        try {
            if (typeof document.removeEventListener === 'function') {
                document.removeEventListener('lmx-init-ok', ok);
                document.removeEventListener('lmx-init-missing', missing);
            }
        } catch (e) { }
    }
    function finish(started: boolean): void {
        if (finished || !onStart) return;
        finished = true;
        cleanupListeners();
        if (activeWriteCleanup === cleanupListeners) activeWriteCleanup = null;
        onStart(started);
    }
    try {
        writeDocument(html, function () {
            if (!onStart) return;
            attached = true;
            document.addEventListener('lmx-init-ok', ok);
            document.addEventListener('lmx-init-missing', missing);
        });
    } catch (e) {
        cleanupListeners();
        console.error('[LMexpress] Page replacement failed', e);
        return false;
    }
    if (attached) activeWriteCleanup = cleanupListeners;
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
function writeDocument(html: string, afterOpen?: () => void): void {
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
function writeFromPageWorld(html: string): boolean {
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
function loadPage(pageUrl: string): void {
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
function runUserscript(scriptUrl: string, replacesPage: boolean, isLive?: () => boolean, onDone?: () => void): void {
    if (isLive && !isLive()) { if (onDone) onDone(); return; }
    fetchText(scriptUrl, false, function (code) {
        if (onDone) onDone();
        if (isLive && !isLive()) return;
        if (replacesPage) {
            go('INITIALIZING');
            try { document.documentElement.innerHTML = ''; } catch (e) { }
        }
        try {
            (new Function('GM_info', 'GM_xmlhttpRequest', code) as unknown as (info: LmxGmInfo, xhr: LmxGmXhrFn | null) => void)(gmInfo, gmXhr);
        } catch (err) {
            console.error('[LMexpress] Error running userscript from ' + scriptUrl, err);
            if (replacesPage) {
                showLoadError(scriptUrl, 'script-error');
                return;
            }
        }
        if (replacesPage) go('INITIALIZING', 'userscript-launched');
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
function addInitCall(html: string): string { return lmxAddInitCall(html, modVersion); }

/* A late start where reloading does not help: agar.io's timers and animation frames, still running in the
 * page, are cancelled before the Legend page's first script (the ids before it are all agar.io's).
 * The timer and frame functions themselves stay untouched for Legend Mod. */
function addLeftoverCancel(html: string): string {
    var code = '<script>(function () { try { var i, t = setTimeout(function () { }, 0);' +
        ' for (i = Math.max(1, t - 50000); i <= t; i++) clearTimeout(i);' +
        ' var f = requestAnimationFrame(function () { });' +
        ' for (i = Math.max(1, f - 50000); i <= f; i++) cancelAnimationFrame(i); } catch (e) { } })();</script>'; /* i18n-ok: code */
    var head = /<head[^>]*>/i.exec(html);
    if (!head) return html;
    var at = head.index + head[0].length;
    return html.slice(0, at) + code + html.slice(at);
}

/* A late page runs on top of agar.io's leftover code (its ad stack and game keep running, with whatever they
 * changed in the page), which this loader cannot stop. Where the Legend page's scripts then never load (the boot
 * screen stays at 0 with its first file, standby-server.js, pending), waiting longer does not help: after
 * LATE_STALL_MS without one script loaded, one guarded reload gives a clean page (no other late reload in this tab
 * for a minute, never the 3-day note). Watched from here, after the page is written: its own timers and listeners
 * are not agar.io's, and a script that loaded at all means the page is moving (the boot screen bounds the rest). */
var LATE_STALL_MS = 20000;
function watchLateStall(root: Element | null, done: () => boolean): void {
    var loaded = 0;
    function onLoad(ev: Event): void {
        var t = ev && ev.target as { tagName?: unknown; src?: unknown } | null;
        if (t && String(t.tagName).toUpperCase() === 'SCRIPT' && t.src) loaded++;
    }
    try { document.addEventListener('load', onLoad, true); } catch (e) { return; }
    setTimeout(function () {
        try { document.removeEventListener('load', onLoad, true); } catch (e) { }
        if (loaded || done() || document.documentElement !== root || recentLateRecovery()) return;
        diag.conflict = 'late-stall';
        guardedReload('late-stall', launchUrl());
    }, LATE_STALL_MS);
}

/* ---- transport ---- */
function isHttps(url: unknown): boolean {
    return /^https:\/\//i.test(String(url || ''));
}

/* Returns why a response is not usable, or '' if it is. An error page (404/5xx) or a redirect away from https is not the code we asked for. */
function responseProblem(res: LmxResponseLike | null | undefined): string {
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
function fetchText(url: string, fresh: boolean, onText: (text: string) => void, onFail: (problem: string, err: unknown, retry?: boolean) => void): { abort: () => void } {
    var done = false, watchdog: ReturnType<typeof setTimeout> | null = null, abortHandle: { abort?: () => void } | null = null;
    function clearTimers(): void {
        if (watchdog) { clearTimeout(watchdog); watchdog = null; }
    }
    var ok = function (text: string): void { if (!done) { done = true; clearTimers(); onText(text); } };
    var fail = function (problem: string, err?: unknown, retry?: boolean): void { if (!done) { done = true; clearTimers(); onFail(problem, err, !!retry); } };
    var abortAll = function (): void {
        if (done) return;
        done = true;
        clearTimers();
        if (abortHandle && typeof abortHandle.abort === 'function') {
            try { abortHandle.abort(); } catch (e) { }
        }
    };
    /* Never fetch code that is not served over https */
    if (!isHttps(url)) {
        fail(lmxText('lmx.us.notHttps'));
        return { abort: abortAll };
    }
    if (gmXhr) {
        try {
            /* Loader-owned watchdog settles even if a GM manager hangs or drops callbacks (#133 N6). */
            watchdog = setTimeout(function () {
                if (abortHandle && typeof abortHandle.abort === 'function') {
                    try { abortHandle.abort(); } catch (e) { }
                }
                fail(lmxText('lmx.us.timeout', [requestTimeoutMs / 1000]), null, true);
            }, requestTimeoutMs);
            var reqRet = gmXhr({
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
                },
                onabort: function () {
                    fail(lmxText('lmx.us.network'), new Error('aborted'), false);
                }
            });
            if (reqRet && typeof (reqRet as { abort?: () => void }).abort === 'function') {
                abortHandle = reqRet as { abort: () => void };
            } else if (reqRet && typeof (reqRet as Promise<unknown>).then === 'function') {
                (reqRet as Promise<unknown>).then(null, function (err) {
                    fail(lmxText('lmx.us.network'), err, true);
                });
            }
            return { abort: abortAll };
        } catch (e) { clearTimers(); }
    }
    /* a manager without GM_xmlhttpRequest: the Legend Mod servers allow cross-origin reads */
    if (typeof fetch !== 'function') {
        fail(lmxText('lmx.us.network'));
        return { abort: abortAll };
    }
    var abort = typeof AbortController === 'function' ? new AbortController() : null;
    if (abort) abortHandle = abort;
    watchdog = setTimeout(function () {
        if (abort) abort.abort();
        fail(lmxText('lmx.us.timeout', [requestTimeoutMs / 1000]), null, true);
    }, requestTimeoutMs);
    fetch(url, { cache: fresh ? 'no-cache' : 'default', credentials: 'omit', signal: abort ? abort.signal : null }).then(function (res) {
        var problem = responseProblem({ status: res.status, finalUrl: res.url });
        if (problem) {
            fail(problem, null, res.status >= 500);
            return;
        }
        return res.text().then(function (text) { ok(text); });
    }).then(null, function (err) {
        fail(lmxText('lmx.us.network'), err, true);
    });
    return { abort: abortAll };
}

/* Shown instead of a blank white page (agar.io's page is already gone). */
function showLoaderPage(title: string, text: string, linkUrl?: string, linkText?: string): void {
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
function showLoadError(url: string, problem: string): void {
    go('FAILED', problem);
    writePage(lmxLoadErrorPage(url, problem, {
        couldNotLoad: lmxText('lmx.us.couldNotLoad'), tryAgain: lmxText('lmx.ext.tryAgain'),
        other: lmxText('lmx.us.playVanilla'), otherUrl: 'https://agar.io/normal', rtl: lmxLang === 6
    }));
}

})();
