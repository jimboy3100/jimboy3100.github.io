// @ts-check
/* Legend Mod — Menu visibility helpers (extracted from LMexpress.js L2449-2504).
 *
 * Consolidates menu show/hide functions.  showMenu and showMenu2 had
 * identical bodies in the original — merged into one canonical function.
 *
 * NOTE: showBotNameHud and hideBotNameHud have complex DOM manipulation that
 * references globals like legendmod.botNicks, _lmEscHtml, _lmxE, appendLog2.
 * These are kept as-is since they depend on runtime state from LMexpress.js.
 *
 * Exposes on LM.ui:  showMenu, hideMenu, showSearchHud, hideSearchHud,
 *                     showBotNameHud, hideBotNameHud
 * Depends on: jQuery ($), LM namespace (_namespace.js)
 */
(function () {
    'use strict';
    if (window._lmMenuLoaded) return;
    window._lmMenuLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM || (window.LM = {});
    LM.ui = LM.ui || {};

    /* ---- menu ---------------------------------------------------------- */

    /* #253 UI5-07: the menu's one visibility owner is the application (app-menu-visibility.js: its revision, the
     * auto-respawn menu timer, the slot menu, Agar's MC dialog, the gamepad holds); these legacy helpers go through
     * it, and write #overlays themselves only on a page without it */
    function menuOwner(): LmApplication | null {
        var app = window.application;
        return app && typeof app.showMenu === 'function' && typeof app.hideMenu === 'function' ? app : null;
    }

    /** Show the main menu overlay and activate the main panel tab. */
    function showMenu() {
        var app = menuOwner();
        if (app) app.showMenu(0, 'user'); else $('#overlays').show();
        $('a[href="#main-panel"]').click();
    }

    /** Hide the main menu overlay. */
    function hideMenu() {
        var app = menuOwner();
        if (app) app.hideMenu(); else $('#overlays').hide();
    }

    /* ---- search HUD ---------------------------------------------------- */

    function showSearchHud() {
        if (typeof window._lmOnLegendWebsite === 'function' && !window._lmOnLegendWebsite()) {
            if (typeof window.getInfo === 'function') window.getInfo();
        }
        $('#backgroundFade').fadeIn();
        $('#notes').fadeIn();
        $('#statsInfo').fadeIn();
        $('#searchHud').fadeIn();
        $('#searchLog').fadeIn();
    }

    function hideSearchHud() {
        $('#searchHud').fadeOut();
        $('#backgroundFade').fadeOut();
        $('#notes').fadeOut();
        $('#statsInfo').fadeOut();
        $('#searchLog').fadeOut();
    }

    /* ---- bot name HUD -------------------------------------------------- */

    function showBotNameHud() {
        $('#searchHud').fadeOut();
        var esc  = typeof window._lmEscHtml === 'function' ? window._lmEscHtml : (LM.utils && LM.utils.escapeHtml ? /** @type {(v: unknown) => string} */ ((LM.utils.escapeHtml) as (v: unknown) => string) : String);
        var xE   = typeof window._lmxE     === 'function' ? window._lmxE     : String;
        var log2 = typeof window.appendLog2 === 'function' ? window.appendLog2 : function () { };
        if (window.legendmod.botNicks.length == 0) {
            log2("<span class='main-color'><span id='playerBots'>" + xE('lmx.ex.noBotsFound') + "</span></span> (" + esc(window.legendmod.ws) + "</span>)");
        } else {
            for (var i = 0; i < window.legendmod.botNicks.length; i++) {
                log2("<span class='main-color'><span id='playerBots'>" + esc(window.legendmod.botNicks[i]['nick']) + "</span></span>" +
                    " <span id='botNamesCount'>" + esc(window.legendmod.botNicks[i].occurrence) + "</span><span> (" + esc(window.legendmod.ws) + "</span>)");
            }
        }
        $('#backgroundFade').fadeIn();
        $('#notes').fadeIn();
        $('#searchLog').fadeIn();
    }

    function hideBotNameHud() {
        $('#searchHud').fadeOut();
        $('#backgroundFade').fadeOut();
        $('#statsInfo').fadeOut();
        $('#searchLog').fadeOut();
    }

    /* ---- namespace registration ---------------------------------------- */

    LM.ui.showMenu       = showMenu;
    LM.ui.hideMenu       = hideMenu;
    LM.ui.showSearchHud  = showSearchHud;
    LM.ui.hideSearchHud  = hideSearchHud;
    LM.ui.showBotNameHud = showBotNameHud;
    LM.ui.hideBotNameHud = hideBotNameHud;

    /* ---- backward-compat window globals -------------------------------- */

    /** @type {Record<string, (...args: never[]) => unknown>} Alias transfer only: no calls through this map. */
    var globals: Record<string, (...args: never[]) => unknown> = {
        showMenu:        showMenu,
        showMenu2:       showMenu,   /* merged: identical to showMenu */
        hideMenu:        hideMenu,
        showSearchHud:   showSearchHud,
        hideSearchHud:   hideSearchHud,
        showBotNameHud:  showBotNameHud,
        hideBotNameHud:  hideBotNameHud
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window.lmWinGet(name) !== 'function') window.lmWinSet(name, globals[name]);
    });
})();
