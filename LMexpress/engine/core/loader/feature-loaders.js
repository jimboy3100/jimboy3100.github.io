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

    /* Auto-load Extended UI Features Module */
    try {
        var extUiScript = document.createElement('script');
        extUiScript.type = 'text/javascript';
        extUiScript.src = 'https://www.legendmod.ml/LMexpress/lm_extended_ui.js?v=' + (window.OgVer || ''); /* version: no stale cached copy after an update */
        document.body.appendChild(extUiScript);
    } catch (e) {
        console.warn('[LM] Error auto-loading extended UI script:', e);
    }
    /* HUD helpers: merge sound, relative mass,
     * mass format, zoom hotkeys (each its own option or hotkey; nothing runs while they are off) */
    try {
        var hudHelpersScript = document.createElement('script');
        hudHelpersScript.type = 'text/javascript';
        hudHelpersScript.src = 'https://www.legendmod.ml/LMexpress/modules/hudhelpers.js?v=' + (window.OgVer || '');
        hudHelpersScript.charset = 'utf-8';
        document.body.appendChild(hudHelpersScript);
    } catch (e) {
        console.warn('[LM] Error loading HUD helpers script:', e);
    }
    /* Gamepad / controller support (always on; it reads pads only while one is connected) */
    try {
        var gamepadScript = document.createElement('script');
        gamepadScript.type = 'text/javascript';
        gamepadScript.src = 'https://www.legendmod.ml/LMexpress/engine/gamepad.js?v=' + (window.OgVer || '');
        gamepadScript.charset = 'utf-8';
        document.body.appendChild(gamepadScript);
    } catch (e) {
        console.warn('[LM] Error loading gamepad script:', e);
    }
    /* Settings profiles are removed: the named sets, the automatic switching rules, the automatic
     * backups, the profile Undo and the old gamepad setups waiting for a profile are deleted from this browser */
    try { ['lmSettingsProfiles', 'lmSettingsProfilesRules', 'lmSettingsBackups', 'lmSettingsProfilesUndo', 'lmSettingsProfilesLast', 'lmGamepadPending'].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) { }
    /* Notification centre (the bell and recording only while its option is on) */
    try {
        var notifScript = document.createElement('script');
        notifScript.type = 'text/javascript';
        notifScript.src = 'https://www.legendmod.ml/LMexpress/modules/notifications.js?v=' + (window.OgVer || '');
        notifScript.charset = 'utf-8';
        document.body.appendChild(notifScript);
    } catch (e) {
        console.warn('[LM] Error loading notifications script:', e);
    }
    /* The Command Centre is removed: what it kept (stars, recently used) is deleted from this browser */
    try { localStorage.removeItem('lmCommandCentre'); } catch (e) { }
    /* Spectator director (auto camera, watchlist, camera bookmarks, broadcast HUD, leaderboard history):
     * does nothing until its panel is opened or one of its hotkeys (no default keys) is used */
    try {
        var directorScript = document.createElement('script');
        directorScript.type = 'text/javascript';
        directorScript.src = 'https://www.legendmod.ml/LMexpress/modules/director.js?v=' + (window.OgVer || '');
        directorScript.charset = 'utf-8';
        document.body.appendChild(directorScript);
    } catch (e) {
        console.warn('[LM] Error loading spectator director script:', e);
    }
    /* The stream companion is removed: what it kept is deleted from this browser */
    try { localStorage.removeItem('lmCompanionPrivacy'); } catch (e) { }
    /* The Mega FFA giveaway (mass counted on imsolo.pro:2102) is removed: its counter and start date are deleted */
    try { ['totalPlayerMassBigFFA', 'PremiumLimitedDateStart'].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) { }
    /* AgarTool team: AgarTool players with my tag on the same agar.io server as teammates (no socket or timer while its option is off) */
    try {
        var agarToolScript = document.createElement('script');
        agarToolScript.type = 'text/javascript';
        agarToolScript.src = 'https://www.legendmod.ml/LMexpress/modules/agartool.js?v=' + (window.OgVer || '');
        agarToolScript.charset = 'utf-8';
        document.body.appendChild(agarToolScript);
    } catch (e) {
        console.warn('[LM] Error loading AgarTool script:', e);
    }
    /* Death recap (no listeners or timers while its option is off) */
    try {
        var deathRecapScript = document.createElement('script');
        deathRecapScript.type = 'text/javascript';
        deathRecapScript.src = 'https://www.legendmod.ml/LMexpress/modules/deathrecap.js?v=' + (window.OgVer || '');
        deathRecapScript.charset = 'utf-8';
        document.body.appendChild(deathRecapScript);
    } catch (e) {
        console.warn('[LM] Error loading death recap script:', e);
    }
    /* Game stats for the Replays window's Dashboard, Heatmaps, Coach and Objectives; every game is recorded */
    try {
        var analyticsScript = document.createElement('script');
        analyticsScript.type = 'text/javascript';
        analyticsScript.src = 'https://www.legendmod.ml/LMexpress/modules/analytics.js?v=' + (window.OgVer || '');
        analyticsScript.charset = 'utf-8';
        /* a failed download is noted: the Replays window asks for the file again (replaystudio.js) */
        window._lmAnalyticsLoad = function () {
            window._lmAnalyticsLoadFailed = false;
            var s = document.createElement('script');
            s.type = 'text/javascript';
            s.src = 'https://www.legendmod.ml/LMexpress/modules/analytics.js?v=' + (window.OgVer || '');
            s.charset = 'utf-8';
            s.onerror = function () { window._lmAnalyticsLoadFailed = true; };
            document.body.appendChild(s);
        };
        analyticsScript.onerror = function () { window._lmAnalyticsLoadFailed = true; };
        document.body.appendChild(analyticsScript);
    } catch (e) {
        console.warn('[LM] Error loading analytics script:', e);
    }
    /* Replay Studio (timeline, bookmarks, replay library): loaded the first time it is opened.
     * lmReplayStudio('open') opens the window. */
    var _lmRsQueue = null;
    window.lmReplayStudio = function (action, arg) {
        if (window.LMReplayStudio && typeof window.LMReplayStudio.run === 'function') return window.LMReplayStudio.run(action, arg);
        if (_lmRsQueue) { _lmRsQueue.push([action, arg]); return; }
        _lmRsQueue = [[action, arg]];
        try {
            var rsScript = document.createElement('script');
            rsScript.type = 'text/javascript';
            rsScript.src = 'https://www.legendmod.ml/LMexpress/modules/replaystudio.js?v=' + (window.OgVer || '');
            rsScript.charset = 'utf-8';
            rsScript.onload = function () {
                var q = _lmRsQueue || [];
                _lmRsQueue = null;
                if (window.LMReplayStudio && typeof window.LMReplayStudio.run === 'function') q.forEach(function (a) { window.LMReplayStudio.run(a[0], a[1]); });
            };
            rsScript.onerror = function () {
                _lmRsQueue = null;
                rsScript.remove();
                if (window.toastr) toastr.error(lmT('game2.replayStudioFailed'));
            };
            document.body.appendChild(rsScript);
        } catch (e) {
            _lmRsQueue = null;
            console.warn('[LM] Error loading Replay Studio:', e);
        }
    };
    /* HUD editor: saved HUD layouts (applied only when one is active); the editor itself loads
     * when it is first opened (Theme > HUD, a hotkey with no default key) */
    try {
        var hudEditorScript = document.createElement('script');
        hudEditorScript.type = 'text/javascript';
        hudEditorScript.src = 'https://www.legendmod.ml/LMexpress/modules/hudeditor.js?v=' + (window.OgVer || '');
        hudEditorScript.charset = 'utf-8';
        document.body.appendChild(hudEditorScript);
    } catch (e) {
        console.warn('[LM] Error loading HUD editor script:', e);
    }
    /* Practice arena (offline drills against bots, personal bests and ghosts): loaded the first
     * time it is opened. lmPractice('open' | 'close' | 'toggle'); the simulation loads first. */
    var _lmPrQueue = null;
    window.lmPractice = function (action, arg) {
        if (window.LMPractice && typeof window.LMPractice.run === 'function') return window.LMPractice.run(action, arg);
        if (_lmPrQueue) { _lmPrQueue.push([action, arg]); return; }
        _lmPrQueue = [[action, arg]];
        var prFail = function (s) {
            _lmPrQueue = null;
            if (s) s.remove();
            if (window.toastr) toastr.error(lmT('game2.practiceFailed'));
        };
        var prLoad = function (name, next) {
            var s = document.createElement('script');
            s.type = 'text/javascript';
            s.src = 'https://www.legendmod.ml/LMexpress/modules/' + name + '.js?v=' + (window.OgVer || '');
            s.charset = 'utf-8';
            s.onload = next;
            s.onerror = function () { prFail(s); };
            document.body.appendChild(s);
        };
        try {
            prLoad('practice-sim', function () {
                prLoad('practice', function () {
                    var q = _lmPrQueue || [];
                    _lmPrQueue = null;
                    if (window.LMPractice && typeof window.LMPractice.run === 'function') q.forEach(function (a) { window.LMPractice.run(a[0], a[1]); });
                });
            });
        } catch (e) {
            _lmPrQueue = null;
            console.warn('[LM] Error loading the practice arena:', e);
        }
    };
    /* Small tools: radial command menu, the screenshot window, the Hotkeys window's key check
     * and the HUD hide of Show/hide HUD (Alt+H) with its capture (windows and hotkeys
     * without default keys; nothing runs until one is used) */
    try {
        var smallToolsScript = document.createElement('script');
        smallToolsScript.type = 'text/javascript';
        smallToolsScript.src = 'https://www.legendmod.ml/LMexpress/modules/smalltools.js?v=' + (window.OgVer || '');
        smallToolsScript.charset = 'utf-8';
        document.body.appendChild(smallToolsScript);
    } catch (e) {
        console.warn('[LM] Error loading small tools script:', e);
    }
    /* Accessibility options (no style, canvas or loop while they are off) */
    try {
        var a11yScript = document.createElement('script');
        a11yScript.type = 'text/javascript';
        a11yScript.src = 'https://www.legendmod.ml/LMexpress/modules/accessibility.js?v=' + (window.OgVer || '');
        a11yScript.charset = 'utf-8';
        document.body.appendChild(a11yScript);
    } catch (e) {
        console.warn('[LM] Error loading accessibility script:', e);
    }
    /* Plugin manager (runs only the plugins the player turned on) and the Lab (every
     * experiment off until turned on) */
    try {
        var pluginsScript = document.createElement('script');
        pluginsScript.type = 'text/javascript';
        pluginsScript.src = 'https://www.legendmod.ml/LMexpress/modules/plugins.js?v=' + (window.OgVer || '');
        pluginsScript.charset = 'utf-8';
        document.body.appendChild(pluginsScript);
        var labScript = document.createElement('script');
        labScript.type = 'text/javascript';
        labScript.src = 'https://www.legendmod.ml/LMexpress/modules/lab.js?v=' + (window.OgVer || '');
        labScript.charset = 'utf-8';
        document.body.appendChild(labScript);
    } catch (e) {
        console.warn('[LM] Error loading plugins / lab script:', e);
    }
    /* The custom macros are removed: the macros kept in this browser are deleted */
    try { localStorage.removeItem('lmCustomMacros'); } catch (e) { }
    /* Discover features guide and "What works on this server" (the link of the "What's new" toast) */
    try {
        var discoveryScript = document.createElement('script');
        discoveryScript.type = 'text/javascript';
        discoveryScript.src = 'https://www.legendmod.ml/LMexpress/modules/discovery.js?v=' + (window.OgVer || '');
        discoveryScript.charset = 'utf-8';
        document.body.appendChild(discoveryScript);
    } catch (e) {
        console.warn('[LM] Error loading discovery script:', e);
    }
    /* Theme workshop window (its button at the top of the Theme tab);
     * nothing runs until it is opened */
    try {
        var themeWorkshopScript = document.createElement('script');
        themeWorkshopScript.type = 'text/javascript';
        themeWorkshopScript.src = 'https://www.legendmod.ml/LMexpress/modules/themeworkshop.js?v=' + (window.OgVer || '');
        themeWorkshopScript.charset = 'utf-8';
        document.body.appendChild(themeWorkshopScript);
    } catch (e) {
        console.warn('[LM] Error loading theme workshop script:', e);
    }
    /* Window stacking: the window opened or touched last comes in front of the other open ones */
    try {
        var winStackScript = document.createElement('script');
        winStackScript.type = 'text/javascript';
        winStackScript.src = 'https://www.legendmod.ml/LMexpress/modules/winstack.js?v=' + (window.OgVer || '');
        winStackScript.charset = 'utf-8';
        document.body.appendChild(winStackScript);
    } catch (e) {
        console.warn('[LM] Error loading window stacking script:', e);
    }
})();
window._lmCore_feature_loaders = true;
window._lmEngineBootReady = true;
if (window._lmStaticInitPending) {
    window._lmStaticInitPending = false;
    if (typeof window.thelegendmodproject === 'function') window.thelegendmodproject();
}
