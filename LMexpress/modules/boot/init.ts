// @ts-check
/* Main Legend Mod bootstrapper (init, startLM, initializeLM, triggerLMbtns, website boot).
 * Extracted from LMexpress.js (L20-53, L168-197, L3665-3856, L449-460, L5622-6609).
 *
 * Depends on: all prior LMexpress/modules/*.js files.
 */
(function () {
    'use strict';
    if (window._lmBootInitLoaded) return;
    window._lmBootInitLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    var boot = LM.boot = LM.boot || {};

    /** @type {LmBootInitState} */
    var initState: LmBootInitState = 'idle';
    /** @type {MutationObserver | null} */
    var initObserver: MutationObserver | null = null;
    /** @type {ReturnType<typeof setTimeout> | null} */
    var initTimer: ReturnType<typeof setTimeout> | null = null;
    /** @type {HTMLElement | null} */
    var initRoot: HTMLElement | null = null;
    /** @type {(() => void) | null} */
    var engineWait: (() => void) | null = null;
    /** @type {((ev?: Event) => void) | null} */
    var waitPagehide: ((ev?: Event) => void) | null = null;
    var INIT_DOM_WAIT_MS = 15000;

    function engineFailed() {
        if (boot.initState === 'failed' || !!boot.requiredFailed) return true;
        var rootEl = typeof document !== 'undefined' ? document.documentElement : null;
        if (rootEl && typeof rootEl.getAttribute === 'function' && rootEl.getAttribute('data-lmx-init') === 'missing') return true;
        var bs = window._lmBootStatus;
        return !!(bs && (bs.stage === 'failed' || bs.stage === 'stalled' || (bs.failed || 0) > 0 || (bs.executionFailed || 0) > 0));
    }

    /** @param {LmBootInitState} state */
    function publishInitState(state: LmBootInitState) {
        initState = state;
        boot.initState = state;
    }

    function stopInitWait() {
        if (waitPagehide) {
            if (typeof window.removeEventListener === 'function') window.removeEventListener('pagehide', waitPagehide);
            waitPagehide = null;
        }
        if (engineWait) {
            document.removeEventListener('lm-engine-startup-settled', engineWait);
            engineWait = null;
        }
        if (initObserver) {
            try { initObserver.disconnect(); } catch (e) { }
            initObserver = null;
        }
        if (initTimer !== null) {
            clearTimeout(initTimer);
            initTimer = null;
        }
        initRoot = null;
    }

    function cancelServerStartupWork() {
        var srv = LM.server;
        var cancel = srv && srv.cancelAddressWaits;
        if (typeof cancel === 'function') {
            try { cancel(); } catch (e) { console.warn('[LM boot] Address wait cleanup failed:', e); }
        }
        var cancelLaunch = srv && srv.cancelLaunchWork;
        if (typeof cancelLaunch === 'function') {
            try { cancelLaunch(); } catch (e) { console.warn('[LM boot] Launch work cleanup failed:', e); }
        }
    }

    /** @param {unknown} error */
    function failInitState(error: unknown) {
        stopInitWait();
        var preserveError = !!(boot.initError && (boot.requiredFailed || engineFailed()));
        publishInitState('failed');
        cancelServerStartupWork();
        if (!preserveError) boot.initError = String(error && typeof error === 'object' && 'message' in error && error.message ? error.message : error);
        console.error('[LM boot] initialization failed', error);
    }

    if (boot.requiredFailed) {
        failInitState(new Error('Required module failed to load: ' + boot.requiredFailed));
    } else if (engineFailed()) {
        failInitState(new Error(boot.initError || 'Engine initialization failed'));
    } else {
        publishInitState('idle');
    }

    var xT = window._lmxT || String;

    function triggerLMbtns() {
        window.PanelImageSrc = $('#menuBg').val();
        var applyBg = function () {
            if (window.PanelImageSrc !== '' &&
                window.PanelImageSrc !== 'https://cdn.ogario.ovh/static/img/pattern.png' &&
                window.PanelImageSrc !== 'https://www.legendmod.ml/LMexpress/assets/icons/static/img/pattern.png') {
                /* quoted as the menu panels' copy (app-theme-apply.js): a path with a space, a
                 * parenthesis or a quote showed there but not here */
                var css = typeof _lmCssUrl === 'function' ? _lmCssUrl(window.PanelImageSrc) : 'none';
                if (css !== 'none') $('#legend').css('background-image', css);
            }
        };
        /* #266 FX-BOOT-14: once; nothing else writes #legend's background (it was applied again on the copy buttons' blur) */
        applyBg();

        /* Settings > HUD Show Shortcuts and Show Everything (#203; the Tools tab buttons before) once the HUD exists */
        var appV = window.application;
        if (appV && typeof appV.setShortcutsRow === 'function') appV.setShortcutsRow();
        if (appV && typeof appV.setShowEverything === 'function') appV.setShowEverything();

        var fieldMap = [
            ['minimapPicture', 'minimapbckimg', 'setminbgname'],
            ['leadbPicture',   'leadbimg',      'setleadbgname'],
            ['teambPicture',   'teambimg',      'setteambgname'],
            ['canvasPicture',  'canvasbimg',    'setcanvasbgname'],
            ['leadbtext',      'leadbtext',     'setleadbtext'],
            ['teambtext',      'teambtext',     'setteambtext'],
            ['pic1url', 'pic1urlimg', 'setpic1url'], ['pic2url', 'pic2urlimg', 'setpic2url'],
            ['pic3url', 'pic3urlimg', 'setpic3url'], ['pic4url', 'pic4urlimg', 'setpic4url'],
            ['pic5url', 'pic5urlimg', 'setpic5url'], ['pic6url', 'pic6urlimg', 'setpic6url'],
            ['yt1url',  'yt1urlimg',  'setyt1url'],  ['yt2url',  'yt2urlimg',  'setyt2url'],
            ['yt3url',  'yt3urlimg',  'setyt3url'],  ['yt4url',  'yt4urlimg',  'setyt4url'],
            ['yt5url',  'yt5urlimg',  'setyt5url'],  ['yt6url',  'yt6urlimg',  'setyt6url'],
            ['pic1data', 'pic1dataimg', 'setpic1data'], ['pic2data', 'pic2dataimg', 'setpic2data'],
            ['pic3data', 'pic3dataimg', 'setpic3data'], ['pic4data', 'pic4dataimg', 'setpic4data'],
            ['pic5data', 'pic5dataimg', 'setpic5data'], ['pic6data', 'pic6dataimg', 'setpic6data'],
            ['yt1data',  'yt1dataimg',  'setyt1data'],  ['yt2data',  'yt2dataimg',  'setyt2data'],
            ['yt3data',  'yt3dataimg',  'setyt3data'],  ['yt4data',  'yt4dataimg',  'setyt4data'],
            ['yt5data',  'yt5dataimg',  'setyt5data'],  ['yt6data',  'yt6dataimg',  'setyt6data']
        ];
        fieldMap.forEach(function (item) {
            /* value: null sets '' (the DOM's null-to-empty-string setter) */
            var el = /** @type {(HTMLElement & { value: string | null }) | null} */ ((document.getElementById(item[0])) as (HTMLElement & { value: string | null }) | null);
            if (!el) return;
            var storedRd = window.lmUtil.lsRead(item[1]), storedVal = storedRd.value;
            /* null, serialized 'null' or 'undefined' (the settings import of before 2026 wrote it for a field the
             * imported file did not have; a picture field asked the site for /undefined at every load): empty */
            el.value = storedVal && storedVal !== 'null' && storedVal !== 'undefined' ? storedVal : '';
            /* #212: a refused read is marked on the field: its blur setter (hud-bg.js, chat-media.js) keeps
             * the value for this session and writes the key only once it reads as not there */
            if (!storedRd.ok) el.setAttribute('data-lm-unread', '1');
            var setter = el.value !== '' ? window.lmWinGet(item[2]) : undefined;
            if (typeof setter === 'function') setter.call(window);
        });

        ['discwebhook1', 'discwebhook2'].forEach(function (id, idx) {
            var el = /** @type {(HTMLElement & { value: string | null }) | null} */ ((document.getElementById(id)) as (HTMLElement & { value: string | null }) | null);
            if (!el) return;
            var storedHook = window.lmUtil.lsGet(id);
            el.value = storedHook && storedHook !== 'null' ? storedHook : '';
            var val = el.value;
            if (val !== '' && val != null) {
                var fn = idx === 0 ? 'setdiscwebhook1' : 'setdiscwebhook2';
                var setWebhook = window.lmWinGet(fn);
                if (typeof setWebhook === 'function') setWebhook.call(window);
            }
        });

        if (typeof window.lmDyingLightStartup === 'function') window.lmDyingLightStartup();
    }

    /** @param {string} modVersion */
    function initializeLM(modVersion: string) {
        /* a MegaFFA licence is dropped at load (premium.js, #266 FX-BOOT-12) */
        /* by their agar.io text key too */
        if (typeof boot.buildDom !== 'function') throw new Error('Mandatory boot module missing: boot/dom-setup.js');
        if (typeof boot.bindEvents !== 'function') throw new Error('Mandatory boot module missing: boot/event-bindings.js');
        boot.buildDom(modVersion);
        boot.bindEvents();
        if (typeof window.LMserverbox === 'function') window.LMserverbox();
        if (LM.ui && typeof LM.ui.bluebtns === 'function') LM.ui.bluebtns();   /* ui/button-hover.js */
        if (typeof window.SNEZServers === 'function') window.SNEZServers();
        triggerLMbtns();
        if (typeof window.languagemodfun === 'function') window.languagemodfun();
        if (window.jQuery && typeof $('[data-toggle="tooltip"]').tooltip === 'function') {
            /* #minimap-hud toolbar tooltips need placement:'left'; general page tooltips
             * initialize right after startup yields so init.js does not instantiate every
             * tooltip synchronously before first paint (live perf over-250ms). */
            var initTooltips = function () {
                if (!window.jQuery || typeof document === 'undefined') return;
                try {
                    var $miniTips = $('#minimap-hud [data-toggle="tooltip"]');
                    if ($miniTips.length && typeof $miniTips.tooltip === 'function') $miniTips.tooltip({ placement: 'left' });
                    var $restTips = $('[data-toggle="tooltip"]').not('#minimap-hud [data-toggle="tooltip"], #searchBtn');
                    if ($restTips.length && typeof $restTips.tooltip === 'function') $restTips.tooltip();
                } catch (eTip) { }
            };
            setTimeout(initTooltips, 0);
        }
    }

    /** @param {string} modVersion @param {string} [loaderName] */
    function startLM(modVersion: string, loaderName?: string) {
        if (initState === 'running' || initState === 'ready' || initState === 'failed') return;
        if (boot.requiredFailed) {
            failInitState(new Error('Required module failed to load: ' + boot.requiredFailed));
            return;
        }
        if (engineFailed()) {
            failInitState(new Error(boot.initError || 'Engine initialization failed'));
            return;
        }
        if (window._lmStaticInitPending) {
            if (initState === 'idle') init(modVersion, loaderName);
            return;
        }
        /* Preserve direct/legacy callers that claimed window.LMstarted before initState transitioned. */
        if (window.LMstarted && initState === 'idle') return;
        stopInitWait();
        publishInitState('running');
        try {
            window.LMstarted = true;
            window.LMVersion = modVersion;
            if (typeof window._lmxUpdateNotice === 'function') window._lmxUpdateNotice(modVersion, loaderName);
            if (typeof window.adminstuff === 'function') window.adminstuff();
            var result = initializeLM(modVersion);
            if (boot.requiredFailed) throw new Error('Required module failed to load: ' + boot.requiredFailed);
            if (engineFailed()) throw new Error(boot.initError || 'Engine initialization failed');
            publishInitState('ready');
            /* #121: the menu is built and its events bound (user timing mark, once: startLM runs once) */
            try { performance.mark('lm:menu-ready'); } catch (eMark) { }
            /* the boot screen (play.html) goes now, not at its next 200 ms check; it checks every
             * condition itself (files, init state, menu) and keeps polling when one is still missing */
            if (typeof window._lmBootHide === 'function') {
                try { window._lmBootHide(); } catch (eHide) { console.warn('[LM boot] Boot screen hide failed:', eHide); }
            }
            return result;
        } catch (e) {
            failInitState(e);
            return;
        }
    }

    /** @param {string} modVersion @param {string} [loaderName] */
    function init(modVersion: string, loaderName?: string) {
        if (boot.requiredFailed) {
            failInitState(new Error('Required module failed to load: ' + boot.requiredFailed));
            return;
        }
        if (engineFailed()) {
            failInitState(new Error(boot.initError || 'Engine initialization failed'));
            return;
        }
        if (initState !== 'idle') return;
        if (document.getElementById('message-box') && !window._lmStaticInitPending) {
            return startLM(modVersion, loaderName);
        }
        var root = document.documentElement;
        if (!root) {
            failInitState(new Error('missing document root'));
            return;
        }
        initRoot = root;
        publishInitState('waiting');
        var tryStart = function () {
            if (initState !== 'waiting') return;
            if (document.documentElement !== initRoot) {
                stopInitWait();
                cancelServerStartupWork();
                return;
            }
            if (boot.requiredFailed) {
                failInitState(new Error('Required module failed to load: ' + boot.requiredFailed));
                return;
            }
            if (engineFailed()) {
                failInitState(new Error(boot.initError || 'Engine initialization failed'));
                return;
            }
            if (document.getElementById('message-box') && !window._lmStaticInitPending) {
                startLM(modVersion, loaderName);
            }
        };
        try {
            engineWait = tryStart;
            document.addEventListener('lm-engine-startup-settled', engineWait);
            if (typeof MutationObserver === 'function') {
                initObserver = new MutationObserver(tryStart);
                initObserver.observe(root, { childList: true, subtree: true });
            }
            initTimer = setTimeout(function () {
                if (initState !== 'waiting') return;
                if (document.documentElement !== initRoot) {
                    stopInitWait();
                    cancelServerStartupWork();
                    return;
                }
                failInitState(new Error(boot.requiredFailed ? 'Required module failed to load: ' + boot.requiredFailed : engineFailed() ? (boot.initError || 'Engine initialization failed') : window._lmStaticInitPending ? 'engine startup did not complete' : 'required message-box did not appear'));
            }, INIT_DOM_WAIT_MS);
            if (typeof window.addEventListener === 'function' && typeof window.removeEventListener === 'function') {
                /* a page kept in the back/forward cache (persisted) resumes as it was, its wait with it
                 * (#133 N9): only a real unload stops the wait (stopInitWait removes this listener) */
                waitPagehide = function (ev?: Event) {
                    if (ev && (ev as PageTransitionEvent).persisted) return;
                    if (initState === 'waiting') {
                        stopInitWait();
                        cancelServerStartupWork();
                    }
                };
                window.addEventListener('pagehide', waitPagehide);
            }
            tryStart();
        } catch (e) {
            failInitState(e);
        }
    }

    /** Optional presentation and notification setup cannot strand the main boot. */
    function optionalStartup(name: string, run: () => void) {
        try { run(); }
        catch (e) { console.warn('[LM boot] Optional startup failed: ' + name, e); }
    }

    function runImmediateStartup() {
        if (window._lmImmediateStartupDone) return;
        window._lmImmediateStartupDone = true;
        if (boot.requiredFailed || engineFailed()) return;

        try {
            optionalStartup('loadericon', function () { if (typeof window.loadericon === 'function') window.loadericon(); });
            optionalStartup('findUserLang', function () { if (typeof window.findUserLang === 'function') window.findUserLang(); });
            optionalStartup('startTranslating', function () { if (window.userLanguage && typeof window.startTranslating === 'function') window.startTranslating(); });
            if (boot.snapshotThemeInputs) boot.snapshotThemeInputs();
            if (boot.requiredFailed || engineFailed()) return;

            /* legendModFromWebsite: set once by the engine (agar-auth.js, the same host test, #266 FX-BOOT-13) */
            if (typeof window._lmOnLegendWebsite === 'function' && window._lmOnLegendWebsite()) {
                $('#region').val('Private').change();
                if (boot.requiredFailed || engineFailed()) return;
                optionalStartup('hide region', function () { $('#region').hide(); });
                window.modVersion = '1.8';
                init(window.modVersion, 'website');
                if (boot.requiredFailed || engineFailed()) return;
                optionalStartup('spectate icon', function () {
                    var spec = $('.btn.btn-warning.btn-spectate.btn-needs-server').children()[0];
                    if (spec) spec.className = 'ogicon-eye';
                });
                window.lmSetGameMode(':party', 'website');
                $('#gamemode').change(function () {
                    window.lmSetGameMode(':party', 'website');
                });
                optionalStartup('website menu presentation', function () {
                    $('.btn.btn-play-guest.btn-success.btn-needs-server').text(xT('pack.playAsGuest'));
                    $('#ogario-party').hide();
                    $('.quick.quick-bots.ogicon-trophy').hide();
                    $('#hotkeys-cfg').children().show();
                });
            }
            if (boot.requiredFailed || engineFailed()) return;

            optionalStartup('loadersettings', function () { if (typeof window.loadersettings === 'function') window.loadersettings(); });
            if (boot.requiredFailed || engineFailed()) return;
            optionalStartup('urlIpWhenOpened', function () { if (typeof window.urlIpWhenOpened === 'function') window.urlIpWhenOpened(); });
            if (boot.requiredFailed || engineFailed()) {
                cancelServerStartupWork();
                return;
            }

            if (window._lmPendingInitArgs) {
                var pending = window._lmPendingInitArgs;
                window._lmPendingInitArgs = null;
                init(pending[0], pending[1]);
            }
        } catch (e) {
            failInitState(e);
        } finally {
            if (boot.requiredFailed || engineFailed()) {
                if (initState !== 'failed') {
                    failInitState(new Error(boot.requiredFailed ? 'Required module failed to load: ' + boot.requiredFailed : (boot.initError || 'Engine initialization failed')));
                } else {
                    stopInitWait();
                }
            }
        }
    }

    LM.boot.triggerLMbtns       = triggerLMbtns;
    LM.boot.initializeLM        = initializeLM;
    LM.boot.startLM             = startLM;
    LM.boot.init                = init;
    LM.boot.runImmediateStartup = runImmediateStartup;

    window.triggerLMbtns = triggerLMbtns;
    window.initializeLM  = initializeLM;
    window.startLM       = startLM;
    window.init          = init;

    /* When LMexpress.js loaded us dynamically (play.html), finish startup immediately */
    if (window._lmBootLoaderQueued) {
        runImmediateStartup();
    }
})();
