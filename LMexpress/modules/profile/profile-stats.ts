// @ts-check
/* Legend Mod — Player Profile Stats Modal.
 *
 * Exposes on LM.profile:
 *   showUserStatsModal(stats)
 *
 * Backward-compat global: window.showUserStatsModal
 */
(function () {
    'use strict';
    if (window._lmProfileStatsLoaded) return;
    window._lmProfileStatsLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM = window.LM || {};
    LM.profile = LM.profile || {};

    var _ue = window._lmUE || String;

    /* AP-15: a uint64 count with all its digits. A Long (protobufjs with long.js) or a
     * decimal string is formatted from its digits (BigInt), not through Number, which
     * rounds above 2^53; a plain number as the other cards. The shared formatter
     * (lmUtil.fmtCount, the chosen language's grouping) when the page has it. */
    /** @param {unknown} v a protobufjs Long, a decimal string or a number (server data) */
    function fmtCount(v: unknown) {
        var u = window.lmUtil;
        if (u && typeof u.fmtCount === 'function') {
            var n0 = Number(v);
            return u.fmtCount(v !== null && typeof v === 'object' || typeof v === 'string' && /^\d+$/.test(v) ? v : Number.isFinite(n0) && n0 > 0 ? Math.floor(n0) : 0);
        }
        if (v && typeof v === 'object' && typeof (v as { low?: unknown }).low === 'number' && typeof v.toString === 'function') v = v.toString();
        if (typeof v === 'string' && /^\d+$/.test(v)) {
            try { return typeof BigInt === 'function' ? BigInt(v).toLocaleString() : v; } catch (e) { return v; }
        }
        var n = Number(v);
        return (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0).toLocaleString();
    }
    /* seconds -> "1h 05m 09s", as the account stats of the profile (account/user-info.js) */
    /** @param {unknown} v */
    function fmtSeconds(v: unknown) {
        var s = Math.max(0, Math.floor(Number(v) || 0));
        return (s >= 3600 ? fmtCount(Math.floor(s / 3600)) + 'h ' : '') + ('0' + Math.floor(s % 3600 / 60)).slice(-2) + 'm ' + ('0' + s % 60).slice(-2) + 's';
    }

    /** @param {{ gamesPlayed?: number | string, allTimeScore?: unknown, level?: number | string, highestMass?: number | string, mostCellsEaten?: number | string, cellsEaten?: number | string, longestTimeAlive?: unknown, massConsumed?: unknown } | null | undefined} stats the account stats (server data) */
    function showUserStatsModal(stats: { gamesPlayed?: number | string, allTimeScore?: unknown, level?: number | string, highestMass?: number | string, mostCellsEaten?: number | string, cellsEaten?: number | string, longestTimeAlive?: unknown, massConsumed?: unknown } | null | undefined) {
        var t = /** @type {() => Record<string, string>} */ ((/** @type {Record<string, unknown>} */ ((LM.theme) as Record<string, unknown>)['getModalTheme']) as () => Record<string, string>)();
        var modal = /** @type {(id: string) => HTMLElement} */ ((/** @type {Record<string, unknown>} */ ((LM.ui) as Record<string, unknown>)['createModalOverlay']) as (id: string) => HTMLElement)('lm-stats-modal');

        stats = stats || {};
        _lmLastStats = stats;
        var exact = window.lmUtil && typeof window.lmUtil.averageUint64 === 'function' ? window.lmUtil.averageUint64(stats.allTimeScore, stats.gamesPlayed) : undefined;
        /* Mixed-version installations without the new shared utility keep the previous display.
         * On a current core a missing or unrepresentable count stays unknown. */
        var avgMass = exact === undefined ? ((Number(stats.gamesPlayed) > 0 && stats.allTimeScore != null && isFinite(Number(stats.allTimeScore)))
            ? Math.floor(Number(stats.allTimeScore) / Number(stats.gamesPlayed)).toLocaleString() : '\u2014') : exact === null ? '\u2014' : fmtCount(exact);

        modal.innerHTML =
            '<div class="lm-modal-container" style="background:' + t['pc'] + ';width:500px;">' +
                '<div class="lm-modal-header" style="background:' + t['pc2'] + ';">' +
                    '<div class="lm-modal-title" style="color:' + t['mc'] + ';"><span>👤</span> ' + _ue('statsTitle') + '</div>' +
                    '<button type="button" aria-label="' + _ue('close') + '" class="lm-modal-close" onclick="document.getElementById(\'lm-stats-modal\').remove();">&times;</button>' +
                '</div>' +
                '<div class="lm-modal-body">' +
                    '<div class="lm-stats-grid">' +
                        '<div class="lm-stat-card"><span style="font-size:24px;">🎖️</span><div class="lm-stat-value" style="color:' + t['mc'] + ';">' + (stats.level || 1) + '</div><div class="lm-stat-label">' + _ue('levelWord') + '</div></div>' +
                        '<div class="lm-stat-card"><span style="font-size:24px;">👑</span><div class="lm-stat-value" style="color:' + t['b2'] + ';">' + fmtCount(stats.highestMass) + '</div><div class="lm-stat-label">' + _ue('highestMass') + '</div></div>' +
                        '<div class="lm-stat-card"><span style="font-size:24px;">⚔️</span><div class="lm-stat-value" style="color:' + t['b3'] + ';">' + fmtCount(stats.mostCellsEaten || stats.cellsEaten) + '</div><div class="lm-stat-label">' + _ue('cellsEaten') + '</div></div>' +
                        '<div class="lm-stat-card"><span style="font-size:24px;">🎮</span><div class="lm-stat-value" style="color:' + t['b4'] + ';">' + fmtCount(stats.gamesPlayed) + '</div><div class="lm-stat-label">' + _ue('gamesPlayed') + '</div></div>' +
                        '<div class="lm-stat-card"><span style="font-size:24px;">⏱️</span><div class="lm-stat-value" style="color:' + t['b3'] + ';">' + fmtSeconds(stats.longestTimeAlive) + '</div><div class="lm-stat-label">' + _ue('game2.stLongest') + '</div></div>' +
                        '<div class="lm-stat-card"><span style="font-size:24px;">🍽️</span><div class="lm-stat-value" style="color:' + t['b4'] + ';">' + fmtCount(stats.massConsumed) + '</div><div class="lm-stat-label">' + _ue('massConsumed') + '</div></div>' +
                        '<div class="lm-stat-card" style="grid-column:1 / -1;"><span style="font-size:24px;">⚖️</span><div class="lm-stat-value" style="color:' + t['b2'] + ';">' + avgMass + '</div><div class="lm-stat-label">' + _ue('avgMass') + '</div></div>' +
                    '</div>' +
                '</div>' +
            '</div>';

        document.body.appendChild(modal);
    }

    /* #204: the open window again in another language (its numbers' grouping and its labels); closed: nothing */
    var _lmLastStats: Parameters<typeof showUserStatsModal>[0] = null;
    if (window.LMi18n && typeof window.LMi18n.onChange === 'function') window.LMi18n.onChange(function () {
        if (_lmLastStats && document.getElementById('lm-stats-modal')) { try { showUserStatsModal(_lmLastStats); } catch (e) { } }
    });

    LM.profile.showUserStatsModal = showUserStatsModal;
    window.showUserStatsModal     = showUserStatsModal;
})();
