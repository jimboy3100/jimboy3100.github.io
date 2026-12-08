// content.js for Legend Express Agar.io Extension
/*MIT License*/

/*
 * The owner records, the agar.io/normal note, the stage records, the init call with its signal and the release record are the
 * userscript's code too (LMexpress.user.js): developers/loader/build.js writes developers/loader/shared.js into
 * both, between the lmx-shared markers. Everything else here is this extension's own adapter.
 */
/* lmx-shared:slot */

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
let chosenLanguage: string | null = null;
try { chosenLanguage = localStorage.getItem('languagemod'); } catch (e) { }
const lang = lmxExtLang(chosenLanguage);
const text = (key: string): string => lmxExtText(key, lang);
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
interface LmxExtDiagnostic extends LmxDiagnostic {
    loader: string;
    version: string;
    mode: string;
    timing: LmxStartTiming;
    source: string;
    release: string;
    conflict: string;
}

interface LmxExtBootCallbacks {
    release: LmxRelease | null;
    abortFetch: () => void;
    cleanupFetch: () => void;
    hasReplacement: (failedRel: LmxRelease | null) => boolean;
}

const now = (): number => { try { return performance.now(); } catch (e) { return 0; } };
const startedAt = now();
const startTiming = lmxStartTiming();
const diag: LmxExtDiagnostic = { loader: 'extension', version: modVersion, mode: path, timing: startTiming, states: [], source: '', release: '', conflict: '' };
/* After agar.io's head ran, its AdinPlay tag may start its ad SDK even after the takeover: its interstitial
 * (no ad unit for agar.io: GPT's "defineOutOfPageSlot(undefined, 5)") is switched off with the shared
 * LMX_AD_GUARD in the takeover page and again in the Legend page (scripts written into a page run in
 * agar.io's world, through writer.js or here). An early start writes no such script. */
let adGuard = startTiming !== 'early';
function go(next: LmxStageName, info?: unknown): void { lmxStage(diag, startedAt, next, info); }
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
function extensionCall<T>(invoke: (done: (result?: T) => void) => void, timeoutMs: number, callback: (result: T | null, problem: string) => void): void {
    let settled = false;
    const finish = (result: T | null, problem: string): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        callback(result, problem);
    };
    const timer = setTimeout(() => finish(null, 'extension-response-timeout'), timeoutMs);
    try {
        invoke((result?: T) => {
            let problem = '';
            try { const error = chrome.runtime.lastError; if (error) problem = error.message || 'extension-api-error'; }
            catch (e) { problem = 'extension-context-unavailable'; }
            finish(result === undefined ? null : result, problem);
        });
    } catch (e) {
        if (settled) throw e;
        finish(null, 'extension-context-unavailable');
    }
}
function extensionMessage(message: LmxExtMessage, timeoutMs: number, callback: (result: LmxExtMessageResponse | null, problem: string) => void): void {
    extensionCall<LmxExtMessageResponse>((done) => chrome.runtime.sendMessage(message, done), timeoutMs, callback);
}

/* the saved release comes with the switch (one answer), on the Legend page only */
extensionCall<LmxExtStorageGetResult>((done) => chrome.storage.local.get(isLegendPath ? { enabled: true, [CACHE_KEY]: null } : { enabled: true }, done), 10000, (result, storageProblem) => {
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
function otherLoaderOwns(): boolean {
    return lmxOwnerRecords().some((value) => {
        const owner = lmxLiveOwner(value);
        return !!owner && owner !== 'extension';
    });
}
function claimOwner(): void {
    lmxClaimOwner(ownerMark);
    /* agar.io/ sent to agar.io/legendmod/ by rules_legend.json: the address bar shows agar.io/ again, with
     * its ?query and #hash, before anything reads it (the launch link, Legend Mod itself) */
    if (path === '/legendmod/') {
        try { history.replaceState(history.state, '', '/' + location.search + location.hash); } catch (e) { }
    }
}
/* document.open() starts a new <html>: name the owner on it again after every page written */
function markPage(): void {
    try { document.documentElement.setAttribute(LMX_OWNER_ATTR, ownerMark); } catch (e) { }
}

/* True if recently attempted, or if a persistent guard cannot be established. Never reload blindly. */
function recentlyDone(key: string): boolean {
    try {
        const now = String(Date.now());
        if (+now - (+(sessionStorage.getItem(key) || '') || 0) < 10000) return true;
        sessionStorage.setItem(key, now);
        return sessionStorage.getItem(key) !== now;
    } catch (e) { return true; }
}

/* Stop agar.io's page: no more parsing, no more of its scripts (the fetched page replaces it) */
function stopAgario(): boolean {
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
function writePage(html: string): boolean {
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

function loadLegendPage(saved: unknown): void {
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
function saveRelease(release: LmxRelease): void {
    try { chrome.storage.local.set({ [CACHE_KEY]: release }, () => { void chrome.runtime.lastError; }); } catch (e) { }
}
/* the saved release in chrome.storage.local, for the shared lmxDropRelease / lmxDropReleaseIfSame (a function,
 * hoisted like the ones it replaced, so a storage callback that answers at once can already use it) */
function releaseStore(): LmxReleaseStore {
    return {
        get: (cb) => extensionCall<LmxExtStorageGetResult>((done) => chrome.storage.local.get({ [CACHE_KEY]: null }, done), 10000,
            (res, problem) => cb(res ? res[CACHE_KEY] : undefined, problem)),
        remove: (cb) => extensionCall<void>((done) => chrome.storage.local.remove(CACHE_KEY, done), 10000, (_, problem) => cb(problem))
    };
}
function dropRelease(then?: (problem: string) => void): void { lmxDropRelease(releaseStore(), then); }
function dropReleaseIfSame(failedRelease: LmxRelease | null | undefined, pageUrl: string, then?: (problem: string, preserved?: boolean) => void): void {
    lmxDropReleaseIfSame(releaseStore(), pageUrl, failedRelease, then);
}

/*
 * Fetch a page through background.js and write it over agar.io; a failed download is tried once more.
 * The Legend page has the release cache, as the userscript's: a download that answers within
 * LMX_FRESH_WAIT_MS is used (a new release at once); a slower one is saved for the next visit while the saved
 * copy runs. A saved copy that is damaged, of another page address or not a Legend page is dropped; one older
 * than LMX_CACHE_MAX_MS runs only when the download fails ("stale"). A download that is not a Legend page (a
 * portal or error page) gives way to the saved copy.
 */
function loadPage(pageUrl: string, isLegendPage: boolean, saved?: unknown): void {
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
    const cached: LmxRelease | null = failedMatch ? null : usable;
    if (isLegendPage && saved && !usable) {
        diag.conflict = diag.conflict || (bypass ? 'manual-retry' : 'cache-damaged');
        if (!bypass) dropRelease();
    } else if (failedMatch) {
        diag.conflict = diag.conflict || 'cache-init-failed';
    }
    const recent = !!cached && Date.now() - cached.time < LMX_CACHE_MAX_MS;
    let written = false, tries = 0, wait: ReturnType<typeof setTimeout> | null = null, retryTimer: ReturnType<typeof setTimeout> | null = null, fetchAborted = false;
    let savedFreshRelease: LmxRelease | null = null, externalRelease: unknown = null;
    let onStorageChanged: ((changes: Record<string, LmxExtStorageChange | undefined>, area?: string) => void) | null = null;
    const cleanupFetch = (): void => {
        if (onStorageChanged) {
            try { chrome.storage.onChanged!.removeListener(onStorageChanged); } catch (e) { }
            onStorageChanged = null;
        }
        try {
            if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
                window.removeEventListener('pagehide', abortFetch);
            }
        } catch (e) { }
    };
    const abortFetch = (): void => {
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
                        externalRelease = changes[CACHE_KEY] ? changes[CACHE_KEY]!.newValue : null;
                    }
                };
                chrome.storage.onChanged.addListener(onStorageChanged);
            }
        } catch (e) { onStorageChanged = null; }
    }
    const write = (html: string, source: string, release: LmxRelease | null): void => {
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
    if (recent && cached) wait = setTimeout(() => write(cached.html, 'cache', cached), LMX_FRESH_WAIT_MS);
    let fetchStartMs = Date.now();
    const attempt = (): void => {
        if (fetchAborted) return;
        fetchStartMs = Date.now();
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
                write(response!.data || '', 'network', null);
                return;
            }
            const blockedFresh = !!(fresh && lmxSameRelease(fresh, lmxReadFailedRelease()));
            if (!bypass && blockedFresh) {
                if (cached) {
                    write(cached.html, recent ? 'cache' : 'stale', cached);
                    return;
                }
                abortFetch();
                try { sessionStorage.setItem('lmx-boot-retry', '1'); } catch (e) { }
                go('FAILED', 'cache-init-failed');
                showLoadError(pageUrl, 'cache-init-failed');
                return;
            }
            const extRel = externalRelease && lmxUsableRelease(externalRelease, pageUrl) ? externalRelease : null;
            if (fresh && !blockedFresh && (!extRel || extRel.sum === fresh.sum || extRel.time <= fetchStartMs) &&
                (!cached || fresh.sum !== cached.sum || Date.now() - cached.time > 3600000)) {
                saveRelease(fresh);
                savedFreshRelease = fresh;
            }
            write(response!.data || '', 'network', fresh);
        });
    };
    attempt();
}

/* the Legend page with the init call, then its readiness signal (as the userscript's) */
function writeLegendPage(html: string, source: string, boot: LmxExtBootCallbacks): void {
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
    let settled = false, postWriteRoot: Element | null = null, postHideAttached = false;
    const onPostHide = (): void => {
        if (postHideAttached) {
            postHideAttached = false;
            try { if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('pagehide', onPostHide); } catch (e) { }
        }
        if (boot && boot.abortFetch) boot.abortFetch();
    };
    const cleanupPostHide = (): void => {
        if (postHideAttached) {
            postHideAttached = false;
            try { if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('pagehide', onPostHide); } catch (e) { }
        }
    };
    const cleanupSignals = (): void => {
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
        const bs = typeof window !== 'undefined' ? window._lmBootStatus : undefined;
        const lmb = typeof window !== 'undefined' && window.LM ? window.LM.boot : undefined;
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
    const onOk = (): void => started(true);
    const onMissing = (): void => started(false);
    const started = (ok: boolean): void => {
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
        /* a saved page that does not start the mod: drop it unless a newer replacement is already saved,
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
                dropReleaseIfSame(boot && boot.release, legendPage, (problem) => {
                    if (postWriteRoot && document.documentElement !== postWriteRoot) return;
                    if (problem) { go('FAILED', 'cache removal unavailable'); return; }
                    location.reload();
                });
                return;
            }
            if (!preserveReplacement) dropReleaseIfSame(boot && boot.release, legendPage);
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
function showLoading(): void {
    try {
        const box = document.createElement('div');
        box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#00243e;color:#fff;' +
            'font:15px/1.5 Ubuntu,Arial,sans-serif;display:flex;align-items:center;justify-content:center;text-align:center;';
        /* the same text as play.html's loading screen (boot.loading) */
        box.innerHTML = '<div><div style="font-size:26px;font-weight:700;letter-spacing:1px;">Legend Mod</div>' +
            '<div style="margin-top:10px;opacity:.85;"></div></div>';
        const msg = box.firstChild ? box.firstChild.lastChild as HTMLElement | null : null;
        if (msg) {
            msg.textContent = text('boot.loading');
            if (lang === 6) msg.dir = 'rtl';
        }
        document.documentElement.appendChild(box);
    } catch (e) { }
}

/* agar.io's page is already gone, so say what failed instead of leaving a blank tab */
function showLoadError(url: string, problem: string): void {
    writePage(lmxLoadErrorPage(url, problem, {
        couldNotLoad: text('lmx.ext.couldNotLoad'), tryAgain: text('lmx.ext.tryAgain'), other: text('lmx.ext.switchOff'),
        lang: lang === 13 ? 'pt-BR' : lang === 7 ? 'zh-Hant' : LMX_EXT_CODES[lang - 1], rtl: lang === 6
    }));
}
