// @ts-check
/* Legend Mod — Promo/modal window chrome (extracted from LMexpress.js L7891-7971).
 *
 * Shared modal helpers used by all Legend Mod promo windows, the admin panel,
 * the ban list, and the FFA server promo.
 *
 * Exposes on LM.ui:  promoCentre, promoChrome, ffaPromo
 * Depends on: jQuery ($), LM namespace (_namespace.js),
 *             LM.theme.syncThemeVars (theme-sync.js),
 *             LM.theme.themeSendToModalIframes (theme-sync.js)
 */
(function () {
    'use strict';
    if (window._lmPromoLoaded) return;
    window._lmPromoLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM || (window.LM = {});
    LM.ui = LM.ui || {};

    /* ---- helpers -------------------------------------------------------- */

    var xE = window._lmxE || String;

    /* ---- promoCentre --------------------------------------------------- */

    /**
     * Vertically centre a Bootstrap modal dialog.
     * Called when the modal is shown and after content changes.
     */
    /** @param {string} sel */
    function promoCentre(sel: string) {
        centre($(sel).last().find('.modal-dialog'));
    }
    /** @param {LmJQuery} d a dialog */
    function centre(d: LmJQuery) {
        /* #219 the drawn height: a phone draws the dialog at the interface scale (LMmobile.js, from its top
         * centre), so the layout height put a smaller dialog above the centre */
        var r = d[0] ? d[0].getBoundingClientRect().height : 0;
        var h = r || d.outerHeight() || 0;
        if (!h) return;
        d.css('top', Math.max(0, Math.round((window.innerHeight - h) / 2) - 30) + 'px');
    }
    /* #219 UI219-R05: a phone interface scale change draws an open dialog at another height (the scale only, no
     * resize): LMmobile.js' coalesced refit (placedWindowsOnScreen) centres again each shown themed dialog, but
     * not one the player dragged (data-lm-dragged, set when a drag ends): that one keeps its place */
    function promoRecentre() {
        $('.modal.lm-promo').each(/** @this {HTMLElement} */ function (this: HTMLElement) {
            if (!$(this).is(':visible')) return;
            var d = $(this).find('.modal-dialog').first();
            if (d.length && !d.attr('data-lm-dragged')) centre(d);
        });
    }

    /* ---- promoChrome --------------------------------------------------- */

    /**
     * Apply Legend Mod themed chrome to a Bootstrap modal.
     * Injects shared CSS once, adds the lm-promo class, centres the dialog,
     * makes it draggable (if jQuery UI is available), and sends the theme
     * to any iframes inside.
     * @param {string} sel
     */
    function promoChrome(sel: string) {
        /* sync theme vars to :root */
        var sync = (LM.theme && LM.theme.syncThemeVars) || window._lmSyncThemeVars;
        if (typeof sync === 'function') sync();
        /* #200: the window has the main menu panel's look (ui-kit.js --lm-w-bg / --lm-w-head) */
        if (typeof window.lmUiKit === 'function') window.lmUiKit();

        if (!document.getElementById('lm-promo-css')) {
            var st = document.createElement('style');
            st.id = 'lm-promo-css';
            st.textContent =
                '.modal.lm-promo .modal-backdrop{background:#000;opacity:.55}' +
                '.modal.lm-promo{overflow-y:auto;-webkit-overflow-scrolling:touch}' +
                '.modal.lm-promo .modal-dialog{max-width:calc(100vw - 16px);margin-left:auto;margin-right:auto}' +
                '.modal.lm-promo .modal-content{background:var(--lm-w-bg,var(--lm-pc,#00243e));color:var(--lm-tc,#fff);border:1px solid var(--lm-pc2,#002f52);border-top:3px solid var(--lm-mc,#01d9cc);border-radius:var(--lm-radius,6px);box-shadow:0 8px 32px rgba(0,0,0,.5);overflow:hidden;font-family:inherit}' +
                '.modal.lm-promo .modal-header{position:relative;min-height:0;padding:10px 52px 8px;text-align:center;border-bottom:1px solid var(--lm-pc2,#002f52);background:var(--lm-w-head,linear-gradient(180deg,var(--lm-pc2,#002f52) 0%,var(--lm-pc,#00243e) 100%));cursor:move}' +
                '.modal.lm-promo .modal-title{font-family:inherit!important;font-size:16px;font-weight:700;letter-spacing:1px;text-transform:uppercase;line-height:1.4;color:var(--lm-mc,#01d9cc)}' +
                '.modal.lm-promo .modal-header .close{position:absolute;top:6px;right:10px;float:none;margin:0;padding:0;min-width:28px;min-height:28px;display:flex;align-items:center;justify-content:center;border-radius:var(--lm-radius-s,4px);background:rgba(255,255,255,.05);color:var(--lm-tc2,#8096a7);opacity:1;text-shadow:none;font-size:18px;font-weight:400;line-height:1;cursor:pointer}' +
                '.modal.lm-promo .modal-header .close+.close{right:auto;left:10px;font-size:14px;font-weight:700}' +
                '.modal.lm-promo .modal-header .close:hover{color:var(--lm-tc,#fff);background:rgba(255,255,255,.12)}' +
                '.modal.lm-promo iframe{display:block;max-width:100%;max-height:calc(100vh - 100px);border:0;background:var(--lm-pc,#00243e)}' +
                '.modal.lm-promo .modal-body .form-control{background:rgba(0,0,0,.25);color:var(--lm-tc,#fff);border:1px solid var(--lm-pc2,#002f52)}' +
                '.modal.lm-promo .modal-body{background:transparent;color:var(--lm-tc,#fff);padding:12px 15px}' +
                '.modal.lm-promo .modal-body button:not(.btn){background:var(--lm-pc2,#002f52);color:var(--lm-tc,#fff);border:1px solid rgba(255,255,255,.12);border-radius:var(--lm-radius-s,4px);padding:4px 12px;cursor:pointer}' +
                '.modal.lm-promo .modal-body button:not(.btn):hover{background:rgba(255,255,255,.12)}' +
                '.modal.lm-promo .modal-body select.form-control{background:rgba(0,0,0,.25);color:var(--lm-tc,#fff);border:1px solid var(--lm-pc2,#002f52)}' +
                '.modal.lm-promo .modal-body input[type="number"]{background:rgba(0,0,0,.25);color:var(--lm-tc,#fff);border:1px solid var(--lm-pc2,#002f52);border-radius:var(--lm-radius-s,4px);padding:3px 6px}' +
                '.modal.lm-promo .modal-body input[type="file"]{color:var(--lm-tc2,#8096a7)}' +
                '.modal.lm-promo .modal-body input[type="text"]{background:rgba(0,0,0,.25);color:var(--lm-tc,#fff);border:1px solid var(--lm-pc2,#002f52)}' +
                '.modal.lm-promo .modal-footer{background:var(--lm-pc2,#002f52);border-top:1px solid rgba(255,255,255,.08);padding:10px 15px}';
            (document.head || document.documentElement).appendChild(st);
        }

        var m = $(sel).last().addClass('lm-promo');
        var d = m.find('.modal-dialog');
        promoCentre(sel);
        if (typeof d.draggable === 'function') d.draggable({ handle: '.modal-header', cancel: '.close', stop: function () { d.attr('data-lm-dragged', '1'); } });

        /* Send theme to any iframes inside this modal */
        var sendToIframes = (LM.theme && LM.theme.themeSendToModalIframes) || window.lmThemeSendToModalIframes;
        if (typeof sendToIframes === 'function') sendToIframes(sel);
    }

    /* ---- FFA server promo ---------------------------------------------- */

    function ffaPromo() {
        if (window.LM_IS_MOBILE) return;
        if (document.getElementById('LMPromoLegendFFA')) return;
        $('#helloContainer').after(
            '<div class="modal fade in" id="LMPromoLegendFFA" aria-hidden="false" style="display: block;">' +
            '<div class="modal-backdrop fade in"></div>' +
            '<div class="modal-dialog" style="top: calc(50vh - 241.5px); width: 922px;">' +
            '<div class="modal-content">' +
            '<div id="CloseLMPromoLegendFFA2" class="modal-header">' +
            '<button id="CloseLMPromoLegendFFA" type="button" class="close">' +
            '<span aria-hidden="true">&#10005;</span></button>' +
            '<h4 class="modal-title" style="font-family: var(--lm-hud-font, Roboto Condensed, sans-serif)">' +
            '\ud83d\udc51 ' + xE('lmx.ex.ffaServerTitle') + '</h4></div>' +
            '<div id="LMadvertisementLegendFFA">' +
            '<iframe id="legendFFAIframe" src="https://www.legendmod.ml/extras/legendffa.html" ' +
            'width="920" height="550" style="border:none;"></iframe></div>' +
            '</div></div></div>'
        );
        promoChrome('#LMPromoLegendFFA');
        $('#CloseLMPromoLegendFFA').on('click', function () { $('#LMPromoLegendFFA').remove(); });
    }

    /* ---- namespace registration ---------------------------------------- */

    LM.ui.promoCentre = promoCentre;
    LM.ui.promoChrome = promoChrome;
    LM.ui.promoRecentre = promoRecentre;
    LM.ui.ffaPromo    = ffaPromo;

    /* ---- backward-compat window globals -------------------------------- */

    /** @type {Record<string, (...args: never[]) => unknown>} Alias transfer only: no calls through this map. */
    var globals: Record<string, (...args: never[]) => unknown> = {
        lmPromoCentre:      promoCentre,
        lmPromoChrome:      promoChrome,
        LMLegendFFAPromo:   ffaPromo
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window.lmWinGet(name) !== 'function') window.lmWinSet(name, globals[name]);
    });
})();
