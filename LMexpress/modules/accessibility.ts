// @ts-check
/* Legend Mod accessibility options (Settings > Accessibility, all off by default):
 *   a11yTextScale     larger menu text (1 = unchanged), separate from the HUD scale
 *   a11yHudTextScale  larger HUD text (leaderboard, stats, clock, chat); follows the HUD scale
 *                     (its slider is in Theme > HUD next to the HUD scale; still a gameplay setting)
 * While they are off this file adds no style or loop.
 * (Colour-blind colours and a high-contrast HUD: the theme preset "Colour-blind safe"; the
 * Expanding Land effects (death shake, particles, entrance spin): Reduced motion in
 * Settings > Expanding Land.)
 */
(function () {
    'use strict';
    var W = window;
    if (W._lmA11yLoaded) return;
    W._lmA11yLoaded = true;
    var D = W.document;

    /* ═══ Pure helpers (developers/tests/smalltools.js) ═══ */

    /** @param {unknown} v a setting value (any: the settings objects are untyped page data) @returns {number} */
    function cleanScale(v: unknown): number {
        v = +(v as number);
        return isFinite(v as number) ? Math.min(1.6, Math.max(1, Math.round((v as number) * 100) / 100)) : 1;
    }
    /* one CSS rule that scales a text element relative to its parent (ratio = its own size /
     * the parent's, measured without the rule), so later HUD scale changes still apply */
    /** @param {string} sel @param {number} ratio @param {number} k @returns {string} */
    function scaleRule(sel: string, ratio: number, k: number): string {
        if (!(ratio > 0) || !(k > 0)) return '';
        return sel + '{font-size:' + (Math.round(ratio * k * 10000) / 100) + '% !important;}';
    }

    var core = { cleanScale: cleanScale, scaleRule: scaleRule };
    /** @typedef {{ _core: typeof core, sync?: (force?: boolean) => void, remeasure?: () => void, _hudTimerOn?: () => boolean }} LmA11yApi */
    /** @type {LmA11yApi} */
    type LmA11yApi = { _core: typeof core, sync?: (force?: boolean) => void, remeasure?: () => void, _hudTimerOn?: () => boolean };
    var api: LmA11yApi = W.LMAccessibility = { _core: core };
    if (!D || !D.createElement) return;

    function settings() { return W.legendmod5 || W.defaultmapsettings || {}; }

    /* ═══ Text scale ═══ */

    var MENU_TEXT = ['#og-options label', '#og-options h5', '#og-options .box-label', '#og-options .title-box', '#theme label', '#theme h5', '#theme .title-box', '#theme .box-label',
        '.menu-tabs a', '.submenu-tabs a', '#hotkeys .key-label', '#hotkeys .default-key', '#hotkeys .lm-hk-head', '#main-panel label', '#main-panel .btn', '#profile label',
        '#toast-container .toast-message', '#exp-imp label'];
    var HUD_TEXT = ['#leaderboard-hud', '#top5-hud', '#stats-hud', '#time-hud', '#target-hud', '#pause-hud', '#chat-box',
        /* the newer HUD parts on body: they are made when first used, so they are measured once they exist */
        '#lm-notif-bell', '#lm-notif-panel', '#lm-hh-edge', '#lm-dir-bc', '#lm-pr-hud', '#lm-radial', '#lm-shot-chip'];
    /** @type {HTMLStyleElement | null} */
    var textStyle: HTMLStyleElement | null = null, textSig = '', textSeen = '';
    /** @param {string[]} list */
    function present(list: string[]) { return list.filter(function (sel) { return !!D.querySelector(sel); }).join(); }
    /** @param {string[]} list @param {number} k @param {string[]} out */
    function measure(list: string[], k: number, out: string[]) {
        list.forEach(function (sel) {
            var n = D.querySelector(sel);
            if (!n || !n.parentNode || n.parentNode.nodeType !== 1) return;
            var fs = parseFloat(W.getComputedStyle(n).fontSize), pfs = parseFloat(W.getComputedStyle(/** @type {Element} */ ((n.parentNode) as Element)).fontSize) /* nodeType 1 checked above */;
            if (fs > 0 && pfs > 0) out.push(scaleRule(sel, fs / pfs, k));
        });
    }
    /** @param {number} menuK @param {number} hudK @param {boolean} force */
    function applyText(menuK: number, hudK: number, force: boolean) {
        var sig = menuK + '|' + hudK;
        /* one set of properties for windows and HUD parts that size their text from it */
        var rs = D.documentElement.style;
        rs.setProperty('--lm-font-scale', String(menuK));
        rs.setProperty('--lm-hud-text-scale', String(hudK));
        var seen = hudK !== 1 ? present(HUD_TEXT) : '';
        if (sig === textSig && seen === textSeen && !force) return;
        textSig = sig;
        textSeen = seen;
        if (menuK === 1 && hudK === 1) {
            if (textStyle && textStyle.parentNode) textStyle.parentNode.removeChild(textStyle);
            textStyle = null;
            return;
        }
        if (!textStyle) { textStyle = D.createElement('style'); textStyle.id = 'lm-a11y-text'; D.head.appendChild(textStyle); }
        /* measure the unscaled sizes */
        textStyle.textContent = '';
        /** @type {string[]} */
        var rules: string[] = [];
        if (menuK !== 1) measure(MENU_TEXT, menuK, rules);
        if (hudK !== 1) measure(HUD_TEXT, hudK, rules);
        textStyle.textContent = rules.join('');
    }

    /* ═══ Applying the options ═══ */

    /* HUD parts made later (practice HUD, screenshot chip...) are measured once they
     * exist: looked for every 2 s, only while a HUD text size other than 1 is set */
    /** @type {ReturnType<typeof setInterval> | null} */
    var hudTimer: ReturnType<typeof setInterval> | null = null;
    /** @param {unknown} [force] true: measure again even when nothing changed */
    function sync(force?: unknown) {
        var s = settings(), hudK = cleanScale(s.a11yHudTextScale);
        applyText(cleanScale(s.a11yTextScale), hudK, force === true);
        if (hudK !== 1 && !hudTimer) hudTimer = setInterval(function () { try { sync(); } catch (e) { } }, 2000);
        else if (hudK === 1 && hudTimer) { clearInterval(hudTimer); hudTimer = null; }
    }
    api.sync = sync;
    api.remeasure = function () { sync(true); };

    /* the sliders have no callback in the menu: follow their input here */
    D.addEventListener('input', function (e) {
        var id = e.target && /** @type {HTMLElement} */ ((e.target) as HTMLElement).id;
        if (id === 'a11yTextScale-slider' || id === 'a11yHudTextScale-slider') setTimeout(sync, 0);
    }, true);
    /* menus built later (theme, hotkeys): measure again when the menu opens with a text scale on */
    D.addEventListener('click', function (e) {
        if (textSig && textSig !== '1|1' && e.target && /** @type {Element} */ ((e.target) as Element).closest && /** @type {Element} */ ((e.target) as Element).closest('.menu-tabs a, .hotkeys-link')) setTimeout(function () { sync(true); }, 300);
    }, true);
    if (D.body) sync(); else D.addEventListener('DOMContentLoaded', function () { sync(); });
    /* a profile, preset or import that changes them (ogario.v4.js lmSettingsCommit); the sliders
     * are followed above */
    /** @type {Record<string, number>} */
    var KEYS: Record<string, number> = { a11yTextScale: 1, a11yHudTextScale: 1 };
    if (W.LMEvents && typeof W.LMEvents.on === 'function') {
        W.LMEvents.on('settingsChange', function (d) {
            if (d && KEYS[d.key] === 1) setTimeout(function () { try { sync(); } catch (e) { } }, 0);
        });
    }
    api._hudTimerOn = function () { return !!hudTimer; };
})();
