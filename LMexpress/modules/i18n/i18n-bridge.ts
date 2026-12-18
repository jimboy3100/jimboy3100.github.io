// @ts-check
/* Legend Mod — i18n bridge (extracted from LMexpress.js L3512-3658).
 *
 * Thin wrapper around the full language system (languages/lm-i18n.js) and
 * LMexpress/utils/LanguagePackHandler.js.  Provides canonical accessors
 * and extracts the duplicated language-chooser / language-change logic so
 * LMexpress.js doesn't have to hold it inline.
 *
 * Exposes on LM.i18n:
 *   t(key)       — translated string (window.lmT wrapper)
 *   e(key)       — HTML-escaped translated string (_lmxE wrapper)
 *   ur, ue       — _lmxT and _lmxE, also as window._lmUR / _lmUE
 *   escLang(s)   — HTML-escape a raw language string (& < >: LM.utils.escapeBasic)
 *   addScript    — load a script with legendmod.ml → github.io fallback
 *   changeLang   — changeModLanguage
 *   langSetup    — languagemodfun
 *
 * Depends on: jQuery ($), LM namespace (_namespace.js)
 */
(function () {
    'use strict';
    if (window._lmI18nBridgeLoaded) return;
    window._lmI18nBridgeLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM || (window.LM = {});
    LM.i18n = LM.i18n || {};

    /* the one HTML escaper (utils/html-escape.js loads before this file in every list that has it,
     * developers/tests/helperowners.js): & < > " ' ` */
    var escapeHtml = /** @type {(v: unknown) => string} */ ((LM.utils && LM.utils.escapeHtml) as (v: unknown) => string);
    var escapeBasic = /** @type {(v: unknown) => string} */ ((LM.utils && LM.utils.escapeBasic) as (v: unknown) => string);

    /** Return translated string for key k with optional interpolation args.
     * @param {string} k @param {LmShopI18nVars} [v] @returns {string} */
    function _lmxT(k: string, v?: LmShopI18nVars): string {
        return window.lmT ? window.lmT(k, v) : String(k);
    }

    /** Return HTML-escaped translated string for key k with optional interpolation args.
     * @param {string} k @param {LmShopI18nVars} [v] @returns {string} */
    function _lmxE(k: string, v?: LmShopI18nVars): string {
        return escapeHtml(_lmxT(k, v));
    }

    /** Build <option> list HTML for the #legendlanguages select dropdown. */
    function _lmxLanguageOptions() {
        var names = (window.LMi18n && window.LMi18n.names) || ['English', 'Greek', 'Spanish', 'Bulgarian', 'French', 'Arabic', 'Chinese', 'Russian', 'German', 'Turkish', 'Polish', 'Dutch', 'Portuguese (Brazil)', 'Indonesian', 'Japanese', 'Italian']; // i18n-ok: native language names
        var html = '';
        for (var i = 0; i < names.length; i++) {
            html += '<option value="' + (i + 1) + '" data-itr=""' + (i === 0 ? ' selected' : '') + '>' + escapeBasic(names[i]) + '</option>';
        }
        return html;
    }

    /* Expose canonical translation helpers early for all downstream modules */
    if (typeof window._lmxT !== 'function')               window._lmxT               = _lmxT;
    if (typeof window._lmxE !== 'function')               window._lmxE               = _lmxE;
    if (typeof window._lmxLanguageOptions !== 'function') window._lmxLanguageOptions = _lmxLanguageOptions;
    /* the same two helpers under the names the storefront, economy, leagues, profile and extended UI
     * modules take (window._lmUR / _lmUE, LM.i18n.ur / ue; owned here, formerly theme/modal-chrome.js) */
    LM.i18n.ur = _lmxT;
    LM.i18n.ue = _lmxE;
    if (typeof window._lmUR !== 'function')               window._lmUR               = _lmxT;
    if (typeof window._lmUE !== 'function')               window._lmUE               = _lmxE;

    /* ---- canonical accessors ------------------------------------------- */

    /** Get a translated string by key.
     * @param {string} key @param {LmShopI18nVars} [args] @returns {string} */
    function t(key: string, args?: LmShopI18nVars): string {
        return _lmxT(key, args);
    }

    /** Get an HTML-escaped translated string by key.
     * @param {string} key @param {LmShopI18nVars} [args] @returns {string} */
    function e(key: string, args?: LmShopI18nVars): string {
        return _lmxE(key, args);
    }

    /* ---- script loading with fallback ---------------------------------- */

    /**
     * Load a <script> from legendmod.ml through the loader bootstrap (window._lmLoader.script, a new
     * <script> on every call: a failed language file can be loaded again); on failure retry from github.io.
     * @param {string}   src     — the full URL
     * @param {() => void} onload  — called on success
     * @param {() => void} onfail  — called when both origins fail (or no loader is on the page)
     */
    function addScript(src: string, onload: () => void, onfail: () => void) {
        var L = window._lmLoader;
        if (!L || !L.script) { onfail(); return; }
        var script = L.script(src, false, onload, function () {
            script.remove();
            if (src.indexOf('https://www.legendmod.ml/') === 0) {
                addScript(src.replace('https://www.legendmod.ml/', 'https://jimboy3100.github.io/'), onload, onfail);
            } else {
                onfail();
            }
        });
        script.className = 'lm-language-script';
    }

    /* ---- language pack handler ------------------------------------------ */

    /** @type {{ loading: boolean } | undefined} */
    var langHandler: { loading: boolean } | undefined;

    function runLanguageHandler() {
        if (typeof window.lmApplyLanguagePack === 'function') {
            try { window.lmApplyLanguagePack(); } catch (err) { console.error('[Legend] language pack handler', err); }
            return;
        }
        if (!langHandler) langHandler = { loading: false };
        if (langHandler.loading) return;
        langHandler.loading = true;
        var done = function () { /** @type {{ loading: boolean }} */ ((langHandler) as { loading: boolean }).loading = false; }; /* made above */
        addScript('https://www.legendmod.ml/LMexpress/utils/LanguagePackHandler.js', done, done);
    }

    /* ---- language chooser (first-time visit) --------------------------- */

    function langChooserWanted() {
        try {
            var v = localStorage.getItem('languagemod');
            if (v && v !== 'null') return false;
            return !(window.lmStore || window.localStorage).getItem('lmLangAsked');
        } catch (e) { return false; }
    }

    /* EVT-5: the chooser waits for the menu (the menuVisibility hook of app-menu-visibility.js) and for
     * the boot splash to go, not in a 500 ms poll. The menu is already up under the splash, so its
     * removal is watched on the splash's parent. Another menu tab open: it waits for the menu's next
     * show (the main tab is the default on a first visit). Gives up after 300 s, as the poll did. */
    function firstLanguageChooser() {
        if (!window.LMi18n || !langChooserWanted()) return;
        var bootObs: MutationObserver | null = null;
        var cap = 0;
        var finish = function () {
            if (window._lmHooks) window._lmHooks.off('menuVisibility', onVis);
            if (bootObs) { bootObs.disconnect(); bootObs = null; }
            clearTimeout(cap);
        };
        var tryShow = function () {
            if (!langChooserWanted()) { finish(); return; }
            var boot = document.getElementById('lm-boot');
            if (boot) {
                if (!bootObs && boot.parentNode && typeof MutationObserver !== 'undefined') {
                    bootObs = new MutationObserver(function () { if (!document.getElementById('lm-boot')) tryShow(); });
                    bootObs.observe(boot.parentNode, { childList: true });
                }
                return;
            }
            if (bootObs) { bootObs.disconnect(); bootObs = null; }
            if (!$('#main-menu').is(':visible') || !$('#overlays').is(':visible')) return;
            if (window.legendmod && window.legendmod.play) return;
            finish();
            showLanguageChooser();
        };
        var onVis = function (d: LmHookMap['menuVisibility']) { if (d.visible) tryShow(); };
        if (window._lmHooks) window._lmHooks.on('menuVisibility', onVis);
        cap = window.setTimeout(finish, 300000);
        tryShow();
    }

    function showLanguageChooser() {
        if (document.getElementById('lm-lang-first')) return;
        var L = window.LMi18n;
        var esc = function (/** @type {string} */ k: string) { return escapeBasic(window.lmT(k)); };
        var box = $('<div class="modal fade in" id="lm-lang-first" role="dialog" aria-modal="true" aria-hidden="false" style="display:block;">' +
            '<div class="modal-backdrop fade in"></div>' +
            '<div class="modal-dialog" style="width:340px;max-width:calc(100vw - 16px);">' +
            '<div class="modal-content">' +
            '<div class="modal-header"><button type="button" class="close lm-lang-first-close" data-i18n-aria-label="core.close" aria-label="' + esc('core.close') + '">&times;</button>' +
            '<h4 class="modal-title" data-i18n="core.langFirstTitle">' + esc('core.langFirstTitle') + '</h4></div>' +
            '<div class="modal-body" style="text-align:center;max-height:calc(100vh - 150px);overflow:auto;">' +
            '<p data-i18n="core.langFirstText" style="margin:0 0 10px;">' + esc('core.langFirstText') + '</p>' +
            '<span data-lm-lang-picker="manual"></span></div>' +
            '<div class="modal-footer" style="text-align:center;"><button type="button" class="btn btn-success lm-lang-first-ok" data-i18n="core.ok" style="min-width:96px;">' + esc('core.ok') + '</button></div>' +
            '</div></div></div>');
        box.attr('dir', L.dir());
        $('#helloContainer').length ? $('#helloContainer').after(box) : $('body').append(box);
        L.renderPickers(box[0]);
        var sel = box.find('select.lm-lang-select').addClass('form-control').css({ display: 'inline-block', width: 'auto', minWidth: '180px', fontSize: '16px' });
        sel.val(L.num());
        if (typeof window.lmPromoChrome === 'function') window.lmPromoChrome('#lm-lang-first');
        var asked = function () { try { (window.lmStore || window.localStorage).setItem('lmLangAsked', '1'); } catch (err) { } };
        /* the Hotkeys window's "Close window" key (#233): the shared window controller on the close route while it is
         * open (LM.ui.windowControl, modal-chrome.js, #266 FX-UI-19), its own rule (shown: it closes) */
        var lmUi = window.LM && window.LM.ui;
        var ctl = lmUi && typeof lmUi.windowControl === 'function' ? lmUi.windowControl({ root: function () { return box[0] || null; }, close: function () { close(); }, stack: false }) : null;
        var close = function () {
            asked();
            window.removeEventListener('keydown', onKey, true);
            if (ctl) ctl.closed();
            box.remove();
        };
        if (ctl) ctl.listen();
        box.find('.lm-lang-first-close').on('click', close);
        box.find('.modal-backdrop').on('click', close);
        box.find('.lm-lang-first-ok').on('click', function () {
            var n = String(sel.val() || L.num());
            close();
            $('#legendlanguages').val(n);
            if ($('#legendlanguages').length) changeLang(true);
            else L.setLang(n);
        });
        /** @param {KeyboardEvent} ev */
        function onKey(ev: KeyboardEvent) {
            if ((ev.key === 'Enter' || ev.keyCode === 13) && document.activeElement === sel[0]) { ev.preventDefault(); ev.stopImmediatePropagation(); box.find('.lm-lang-first-ok').trigger('click'); }
        }
        window.addEventListener('keydown', onKey, true);
        setTimeout(function () { try { sel[0].focus(); } catch (err) { } }, 50);
    }

    /* ---- main API ------------------------------------------------------ */

    /** Initial language setup (called once on page load). */
    function langSetup() {
        if (!window.languagemod || window.languagemod == 'null') window.languagemod = (window.LMi18n && window.LMi18n.num()) || '1';
        $('#legendlanguages').val(window.languagemod);
        if (window.languagemod != 1) runLanguageHandler();
        firstLanguageChooser();
    }

    /** Handle language change from dropdown or programmatic call.
     * @param {unknown} [fromUser] true when the player chose it (also bound as an event handler) */
    function changeLang(fromUser?: unknown) {
        window.languagemod = $('#legendlanguages').val();
        if (!window.LMi18n) {
            var nextLang = String(window.languagemod);
            var v2Lang = window.lmStore && typeof window.lmStore.syncV2Snapshot === 'function' && window.lmStoreRules && window.lmStoreRules.syncV2 && window.LM && window.LM.settings && window.LM.settings.syncV2SaveLanguage;
            if (v2Lang) {
                try { v2Lang(nextLang); } catch (eV2) { }
                return;
            }
            var prevLang: string | null = null;
            try { prevLang = localStorage.getItem('languagemod'); } catch (eGet) { }
            try {
                localStorage.setItem('languagemod', nextLang);
                if (prevLang !== nextLang && window.LM && window.LM.settings && typeof window.LM.settings.syncPushNow === 'function') {
                    window.LM.settings.syncPushNow(false);
                }
            } catch (err) { }
            return;
        }
        window.LMi18n.setLang(window.languagemod, function (_code: string, ok?: boolean) {
            runLanguageHandler();
            if (window.LM && window.LM.theme && typeof window.LM.theme.themeChanged === 'function') window.LM.theme.themeChanged();
            /* a language whose file could not be loaded is not "changed": its texts show in English
             * until it is chosen again (#146 LM-SOFT-LANG-01) */
            if (fromUser === true && window.toastr) {
                if (ok === false) window.toastr.warning(escapeBasic(window.lmT('modules.i18n.langLoadFailed')));
                else window.toastr.info(escapeBasic(window.lmT('pkg.r23w.langChanged')));
            }
        });
    }

    /* peer language changes (from parent frame) */
    if (window.LMi18n && typeof window.LMi18n.onChange === 'function') {
        window.LMi18n.onChange(/** @param {string} _code @param {string} _prev @param {string} from */ function (_code: string, _prev: string, from: string) {
            var n = window.LMi18n.num();
            if (from !== 'peer' || String(window.languagemod) === n) return;
            window.languagemod = n;
            if (typeof $ === 'function') $('#legendlanguages').val(n);
            runLanguageHandler();
        });
    }

    /* ---- namespace registration ---------------------------------------- */

    LM.i18n.t               = t;
    LM.i18n.e               = e;
    LM.i18n.escLang         = escapeBasic;
    LM.i18n.addScript       = addScript;
    LM.i18n.changeLang      = changeLang;
    LM.i18n.langSetup       = langSetup;
    LM.i18n.languageOptions = _lmxLanguageOptions;

    /* ---- backward-compat window globals -------------------------------- */

    /** @type {Record<string, (...args: never[]) => unknown>} */
    var globals: Record<string, (...args: never[]) => unknown> = {
        languagemodfun:          langSetup,
        changeModLanguage:       changeLang,
        _lmEscLang:              escapeBasic,
        _lmAddLanguageScript:    addScript,
        _lmRunLanguageHandler:   runLanguageHandler,
        _lmLangChooserWanted:    langChooserWanted,
        _lmFirstLanguageChooser: firstLanguageChooser,
        _lmShowLanguageChooser:  showLanguageChooser
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window.lmWinGet(name) !== 'function') window.lmWinSet(name, globals[name]);
    });
})();
