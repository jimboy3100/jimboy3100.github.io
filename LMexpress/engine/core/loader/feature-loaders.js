/* feature-loaders.js — Expanding Land link rewriter and modular feature script loaders.
 * Extracted from LMexpress/engine/ogario.v4.js (L93834-L94118).
 */
(function () {
    var _elRewriteMap = [
        { match: /(?:www\.)?legendmod\.ml\/vanillaskins/g, replace: 'www.legendmod.ml/LMexpress/skins/vanilla' },
        { match: /(?:www\.)?legendmod\.ml\/lowresskins/g, replace: 'www.legendmod.ml/LMexpress/skins/lowres' },
        { match: /jimboy3100\.github\.io/g, replace: 'www.legendmod.ml' },
        { match: /(?:www\.)?legendmod\.ml\/agario\/live\/flags/g, replace: 'www.legendmod.ml/agario/live/flags' }
    ];
    var _elRewriteSelector = 'a[href*="legendmod.ml"], [src*="legendmod.ml"], [style*="legendmod.ml"]';
    function _rewriteValue(value) {
        _elRewriteMap.forEach(function (r) { value = value.replace(r.match, r.replace); });
        return value;
    }
    /* Assign only when the value really changes: setting iframe.src (even to the
     * same URL) reloads the frame. */
    function _rewriteElement(el) {
        var v;
        if (el.href && (v = _rewriteValue(el.href)) !== el.href) el.href = v;
        if (el.src && (v = _rewriteValue(el.src)) !== el.src) el.src = v;
        if (el.style && el.style.cssText && (v = _rewriteValue(el.style.cssText)) !== el.style.cssText) el.style.cssText = v;
    }
    function _rewriteExpandingLinks(root) {
        root = root || document;
        if (root.nodeType === 1 && root.matches && root.matches(_elRewriteSelector)) _rewriteElement(root);
        root.querySelectorAll(_elRewriteSelector).forEach(_rewriteElement);
    }
    /* Initial pass */
    _rewriteExpandingLinks();
    /* Watch for new elements added to the DOM */
    if (typeof MutationObserver !== 'undefined') {
        new MutationObserver(function (mutations) {
            mutations.forEach(function (m) {
                m.addedNodes.forEach(function (n) {
                    /* Scan only the added subtree, not its parent (often document.body). */
                    if (n.nodeType === 1) _rewriteExpandingLinks(n);
                });
            });
        }).observe(document.documentElement, { childList: true, subtree: true });
    }

    /* lm-loader bootstrap (begin): the same block in every public loader (LMexpress.js,
     * LMexpress.sniff*.js, legend.sniff2.js, lm_extended_ui.js, engine/ogario.v4.js) and in
     * engine/core/loader/feature-loaders.js. Each of them can be the first Legend Mod file a page,
     * userscript or extension loads, so none can wait for a shared file: the first one to run
     * installs window._lmLoader, the others use it. developers/tests/loader-contract.js keeps
     * the copies identical. */
    var L = window._lmLoader || (window._lmLoader = {
        /* folder and ?query (none: ?v=OgVer) of the running loader: document.currentScript when
         * its file name matches re, else the last <script> that does, else dflt */
        self: function (re, dflt) {
            var src = dflt, cs = document.currentScript, all = document.scripts || [], i = all.length, u;
            if (cs && re.test(cs.src || '')) src = cs.src;
            else while (i--) if (re.test(all[i].src || '')) { src = all[i].src; break; }
            try { u = new URL(src, location.href); } catch (e) { u = new URL(dflt); }
            return { dir: u.origin + u.pathname.replace(/[^/]*$/, ''), ver: u.search || (window.OgVer ? '?v=' + encodeURIComponent(String(window.OgVer)) : '') };
        },
        /* one <script>; ordered ones (async = false) run in the order they were added */
        script: function (src, ordered, onload, onerror) {
            var s = document.createElement('script');
            s.charset = 'utf-8';
            s.async = !ordered;
            s.onload = onload || null;
            s.onerror = onerror || null;
            s.src = src;
            (document.head || document.documentElement).appendChild(s);
            return s;
        },
        /* ordered scripts base + path + ver for each path or [path, flag] (skipped while
         * window[flag] is set); returns the added ones by path */
        add: function (base, list, ver) {
            for (var i = 0, out = {}, e; i < list.length; i++) {
                e = typeof list[i] === 'string' ? [list[i]] : list[i];
                if (!(e[1] && window[e[1]])) out[e[0]] = this.script(base + e[0] + ver, true);
            }
            return out;
        }
    });
    /* lm-loader bootstrap (end) */
    /* Feature scripts: one load path for all of them. L.load(id, url) adds the script once and
     * returns its promise (a second call while it loads or after it loaded gets the same one; a
     * failed one is loaded again), L.isLoaded(id), L.retry(id) loads a failed one again. */
    if (!L.load) (function () {
        var feats = {};
        L.load = function (id, url) {
            var f = feats[id];
            if (f && f.state !== 'failed') { window.lmCounters && window.lmCounters.inc('duplicateLoadRequests'); return f.promise; }
            if (f && f.el) f.el.remove();
            var n = feats[id] = { url: url || (f && f.url), state: 'loading' };
            n.promise = new Promise(function (resolve, reject) {
                var fail = function () { n.state = 'failed'; reject(new Error('[LM] ' + id + ' did not load')); };
                try { n.el = L.script(n.url, false, function () { n.state = 'loaded'; resolve(); }, fail); } catch (e) { fail(); }
            });
            n.promise.catch(function () { });
            return n.promise;
        };
        L.isLoaded = function (id) { return !!feats[id] && feats[id].state === 'loaded'; };
        L.retry = function (id) { return feats[id] ? L.load(id) : Promise.reject(new Error('[LM] ' + id + ' was never loaded')); };
    })();
    var v = function () { return window.OgVer || ''; }; /* version: no stale cached copy after an update */

    /* Auto-load Extended UI Features Module */
    L.load('extendedUi', 'https://www.legendmod.ml/LMexpress/lm_extended_ui.js?v=' + v());
    /* HUD helpers: merge sound, relative mass,
     * mass format, zoom hotkeys (each its own option or hotkey; nothing runs while they are off) */
    L.load('hudHelpers', 'https://www.legendmod.ml/LMexpress/modules/hudhelpers.js?v=' + v());
    /* Gamepad / controller support (always on; it reads pads only while one is connected) */
    L.load('gamepad', 'https://www.legendmod.ml/LMexpress/engine/gamepad.js?v=' + v());
    /* Settings profiles are removed: the named sets, the automatic switching rules, the automatic
     * backups, the profile Undo and the old gamepad setups waiting for a profile are deleted from this browser */
    try { ['lmSettingsProfiles', 'lmSettingsProfilesRules', 'lmSettingsBackups', 'lmSettingsProfilesUndo', 'lmSettingsProfilesLast', 'lmGamepadPending'].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) { }
    /* Notification centre (the bell and recording only while its option is on) */
    L.load('notifications', 'https://www.legendmod.ml/LMexpress/modules/notifications.js?v=' + v());
    /* The Command Centre is removed: what it kept (stars, recently used) is deleted from this browser */
    try { localStorage.removeItem('lmCommandCentre'); } catch (e) { }
    /* Spectator director (auto camera, watchlist, camera bookmarks, broadcast HUD, leaderboard history):
     * does nothing until its panel is opened or one of its hotkeys (no default keys) is used */
    L.load('director', 'https://www.legendmod.ml/LMexpress/modules/director.js?v=' + v());
    /* The stream companion is removed: what it kept is deleted from this browser */
    try { localStorage.removeItem('lmCompanionPrivacy'); } catch (e) { }
    /* The Mega FFA giveaway (mass counted on imsolo.pro:2102) is removed: its counter and start date are deleted */
    try { ['totalPlayerMassBigFFA', 'PremiumLimitedDateStart'].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) { }
    /* AgarTool team: AgarTool players with my tag on the same agar.io server as teammates (no socket or timer while its option is off) */
    L.load('agarTool', 'https://www.legendmod.ml/LMexpress/modules/agartool.js?v=' + v());
    /* Death recap (no listeners or timers while its option is off) */
    L.load('deathRecap', 'https://www.legendmod.ml/LMexpress/modules/deathrecap.js?v=' + v());
    /* Game stats for the Replays window's Dashboard, Heatmaps, Coach and Objectives; every game is recorded.
     * A failed download is noted: the Replays window asks for the file again (replaystudio.js) */
    window._lmAnalyticsLoad = function () {
        window._lmAnalyticsLoadFailed = false;
        L.load('analytics', 'https://www.legendmod.ml/LMexpress/modules/analytics.js?v=' + v()).catch(function () { window._lmAnalyticsLoadFailed = true; });
    };
    window._lmAnalyticsLoad();
    /* Replay Studio (timeline, bookmarks, replay library): loaded the first time it is opened.
     * lmReplayStudio('open') opens the window. */
    var _lmRsQueue = null;
    window.lmReplayStudio = function (action, arg) {
        if (window.LMReplayStudio && typeof window.LMReplayStudio.run === 'function') return window.LMReplayStudio.run(action, arg);
        if (_lmRsQueue) { _lmRsQueue.push([action, arg]); return; }
        _lmRsQueue = [[action, arg]];
        L.load('replayStudio', 'https://www.legendmod.ml/LMexpress/modules/replaystudio.js?v=' + v()).then(function () {
            var q = _lmRsQueue || [];
            _lmRsQueue = null;
            if (window.LMReplayStudio && typeof window.LMReplayStudio.run === 'function') q.forEach(function (a) { window.LMReplayStudio.run(a[0], a[1]); });
        }, function () {
            _lmRsQueue = null;
            if (window.toastr) toastr.error(lmT('game2.replayStudioFailed'));
        });
    };
    /* HUD editor: saved HUD layouts (applied only when one is active); the editor itself loads
     * when it is first opened (Theme > HUD, a hotkey with no default key) */
    L.load('hudEditor', 'https://www.legendmod.ml/LMexpress/modules/hudeditor.js?v=' + v());
    /* Practice arena (offline drills against bots, personal bests and ghosts): loaded the first
     * time it is opened. lmPractice('open' | 'close' | 'toggle'); the simulation loads first. */
    var _lmPrQueue = null;
    window.lmPractice = function (action, arg) {
        if (window.LMPractice && typeof window.LMPractice.run === 'function') return window.LMPractice.run(action, arg);
        if (_lmPrQueue) { _lmPrQueue.push([action, arg]); return; }
        _lmPrQueue = [[action, arg]];
        L.load('practiceSim', 'https://www.legendmod.ml/LMexpress/modules/practice-sim.js?v=' + v()).then(function () {
            return L.load('practice', 'https://www.legendmod.ml/LMexpress/modules/practice.js?v=' + v());
        }).then(function () {
            var q = _lmPrQueue || [];
            _lmPrQueue = null;
            if (window.LMPractice && typeof window.LMPractice.run === 'function') q.forEach(function (a) { window.LMPractice.run(a[0], a[1]); });
        }, function () {
            _lmPrQueue = null;
            if (window.toastr) toastr.error(lmT('game2.practiceFailed'));
        });
    };
    /* Small tools: radial command menu, the screenshot window, the Hotkeys window's key check
     * and the HUD hide of Show/hide HUD (Alt+H) with its capture (windows and hotkeys
     * without default keys; nothing runs until one is used) */
    L.load('smallTools', 'https://www.legendmod.ml/LMexpress/modules/smalltools.js?v=' + v());
    /* Accessibility options (no style, canvas or loop while they are off) */
    L.load('accessibility', 'https://www.legendmod.ml/LMexpress/modules/accessibility.js?v=' + v());
    /* Plugin manager (runs only the plugins the player turned on) and the Lab (every
     * experiment off until turned on) */
    L.load('plugins', 'https://www.legendmod.ml/LMexpress/modules/plugins.js?v=' + v());
    L.load('lab', 'https://www.legendmod.ml/LMexpress/modules/lab.js?v=' + v());
    /* The custom macros are removed: the macros kept in this browser are deleted */
    try { localStorage.removeItem('lmCustomMacros'); } catch (e) { }
    /* Discover features guide and "What works on this server" (the link of the "What's new" toast) */
    L.load('discovery', 'https://www.legendmod.ml/LMexpress/modules/discovery.js?v=' + v());
    /* Theme workshop window (its button at the top of the Theme tab);
     * nothing runs until it is opened */
    L.load('themeWorkshop', 'https://www.legendmod.ml/LMexpress/modules/themeworkshop.js?v=' + v());
    /* Window stacking: the window opened or touched last comes in front of the other open ones */
    L.load('winStack', 'https://www.legendmod.ml/LMexpress/modules/winstack.js?v=' + v());
})();
window._lmCore_feature_loaders = true;
window._lmEngineBootReady = true;
if (window._lmStaticInitPending) {
    window._lmStaticInitPending = false;
    if (typeof window.thelegendmodproject === 'function') window.thelegendmodproject();
}
