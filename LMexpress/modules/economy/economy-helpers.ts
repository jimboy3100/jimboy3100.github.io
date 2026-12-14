// @ts-check
/* Legend Mod — Economy Timers, Escape, Wallet & Countdown Helpers.
 *
 * Exposes on LM.economy + backward-compat window.* globals:
 *   getHourlyBonusTimeLeftString
 *   getLiveTimedEventSecondsRemaining
 *   _lmSkipBrewTokenForSlot
 *   getLivePotionSecondsRemaining
 *   _formatLmEconomySeconds
 *   _lmEconomyEscape
 *   _lmGetCurrencyBalance
 *   LM.economy.isQuestRunning (no window global)
 */
(function () {
    'use strict';
    if (window._lmEconomyHelpersLoaded) return;
    window._lmEconomyHelpersLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.economy present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { economy: window.LM.economy || {} });

    var _ur = window._lmUR;

    function getHourlyBonusTimeLeftString() {
        /* the economy handlers put freeCoinTimeLeft on legendmod (economy-handlers.js); application never
         * had it, so the timed-event hourly bonus (_lmTimedEventState.hourlyBonus) was not counted here */
        var ms = (window.legendmod && typeof window.legendmod.freeCoinTimeLeft === 'function')
            ? window.legendmod.freeCoinTimeLeft()
            : (window.hourlyBonusFinalTimer ? Math.max(0, window.hourlyBonusFinalTimer - Date.now()) : 0);
        if (ms <= 0) return _ur('lmx.ui.readyBang');
        var totalSec = Math.floor(ms / 1000);
        var mins = Math.floor(totalSec / 60);
        var secs = totalSec % 60;
        return String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
    }

    /** @param {unknown} readyAtValue a ms time stamp @param {unknown} fallbackSeconds @returns {number | null} */
    function computeRemainingSeconds(readyAtValue: unknown, fallbackSeconds: unknown): number | null {
        var readyAt = Number(readyAtValue);
        if (Number.isFinite(readyAt) && readyAt > 0) {
            return Math.max(0, Math.ceil((readyAt - Date.now()) / 1000));
        }
        var secs = Number(fallbackSeconds);
        if (Number.isFinite(secs)) {
            return Math.max(0, secs);
        }
        return null;
    }

    /** @param {string} eventId a timed event (hourlyBonus ...) @returns {number | null} */
    function getLiveTimedEventSecondsRemaining(eventId: string): number | null {
        if (!eventId || !window._lmTimedEventState) return null;
        var state = window._lmTimedEventState[eventId];
        if (!state) return null;
        return computeRemainingSeconds(state.readyAt, state.nextAvailableInSeconds);
    }

    /* own: (#236) a Multibox account's own skip-brew tokens (its LmUnitEconomy.skipTokens) instead of P1's */
    /** @param {unknown} slot a potion slot number @returns {string} the skip_brew_slot_<n> item id, '' none */
    function getSkipBrewTokenForSlot(slot: unknown, own?: Record<string, number> | null): string {
        /* auth.js getAppUser: application.user, else legendmod.user, else {} */
        var u: LmAppUser | null = own ? null : (LM.auth && typeof LM.auth.getAppUser === 'function' && LM.auth.getAppUser()) ||
                (window.application && window.application.user) ||
                (window.legendmod && window.legendmod.user) || null;
        var tokens = own || (u && u.skipBrew) || {};
        for (var key in tokens) {
            if (!Object.prototype.hasOwnProperty.call(tokens, key)) continue;
            if (!(Number(tokens[key]) > 0) || key.indexOf('skip_brew_slot') === -1) continue;
            if (parseInt(key.split('_slot_')[1], 10) === Number(slot)) return key;
        }
        return '';
    }

    /** @param {LmPotionTiming | null | undefined} potion @returns {number | null} */
    function getLivePotionSecondsRemaining(potion: LmPotionTiming | null | undefined): number | null {
        if (!potion) return null;
        var direct = computeRemainingSeconds(potion.readyAt, potion.secondsRemaining);
        if (direct !== null) return direct;

        if (potion.expires && typeof potion.expires.getTime === 'function') {
            var expiresAt = potion.expires.getTime();
            if (Number.isFinite(expiresAt) && expiresAt > 0) {
                return Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
            }
        }
        return null;
    }

    /** @param {number | string | null | undefined} seconds @returns {string} */
    function formatEconomySeconds(seconds: number | string | null | undefined): string {
        if (seconds === null || seconds === undefined || !Number.isFinite(Number(seconds))) {
            return _ur('waitingServer');
        }
        seconds = Math.max(0, Math.ceil(Number(seconds)));

        if (typeof window.formatAgarDurationSeconds === 'function') {
            return window.formatAgarDurationSeconds(seconds, true);
        }

        var days = Math.floor(seconds / 86400);
        seconds -= days * 86400;
        var hours = Math.floor(seconds / 3600);
        seconds -= hours * 3600;
        var minutes = Math.floor(seconds / 60);
        var secs = seconds % 60;

        var parts = [];
        if (days) parts.push(_ur('lmx.ui.durD', [days]));
        if (hours || days) parts.push(_ur('lmx.ui.durH', [hours]));
        if (minutes || hours || days) parts.push(_ur('lmx.ui.durM', [minutes]));
        if (!days && !hours) parts.push(_ur('lmx.ui.durS', [secs]));
        return parts.join(' ');
    }

    if (!LM.utils || !LM.utils.escapeHtml) throw new Error('economy-helpers.js: utils/html-escape.js loads first');
    var economyEscape = LM.utils.escapeHtml;

    /** @param {unknown} currencyId 'coin' or 'dna' @returns {number} */
    function getCurrencyBalance(currencyId: unknown): number {
        var u = (window.application && window.application.user) ||
                (window.legendmod && window.legendmod.user) || null;
        if (!u) return 0;
        var cid = String(currencyId || '').trim().toLowerCase();
        if (cid === 'coin') return Number(u.coins) || 0;
        if (cid === 'dna') return Number(u.dna) || 0;
        return 0;
    }

    /* a daily quest runs now (window._lmActiveQuests, expiresAt in ms): Claim All, its label
     * and the panel's paid "New quest" button (official: only while no quest runs) */
    /** @returns {boolean} */
    function isQuestRunning(): boolean {
        return (window._lmActiveQuests || []).some(/** @param {LmActiveQuest | null} q */ function (q: LmActiveQuest | null) { return !!q && q.expiresAt > Date.now(); });
    }

    LM.economy.isQuestRunning                    = isQuestRunning;
    LM.economy.getHourlyBonusTimeLeftString      = getHourlyBonusTimeLeftString;
    LM.economy.getLiveTimedEventSecondsRemaining = getLiveTimedEventSecondsRemaining;
    LM.economy.getSkipBrewTokenForSlot           = getSkipBrewTokenForSlot;
    LM.economy.getLivePotionSecondsRemaining     = getLivePotionSecondsRemaining;
    LM.economy.formatSeconds                     = formatEconomySeconds;
    LM.economy.escape                            = economyEscape;
    LM.economy.getCurrencyBalance                = getCurrencyBalance;

    window.getHourlyBonusTimeLeftString      = getHourlyBonusTimeLeftString;
    window.getLiveTimedEventSecondsRemaining = getLiveTimedEventSecondsRemaining;
    window._lmSkipBrewTokenForSlot           = getSkipBrewTokenForSlot;
    window.getLivePotionSecondsRemaining     = getLivePotionSecondsRemaining;
    window._formatLmEconomySeconds           = formatEconomySeconds;
    window._lmEconomyEscape                  = economyEscape;
    window._lmGetCurrencyBalance             = getCurrencyBalance;
})();
