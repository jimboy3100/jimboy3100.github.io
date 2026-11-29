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

    var LM = window.LM = window.LM || {};
    LM.profile = LM.profile || {};

    function _ue(k, v) { return typeof window._lmUE === 'function' ? window._lmUE(k, v) : String(k); }

    function showUserStatsModal(stats) {
        var t = LM.theme.getModalTheme();
        var modal = LM.ui.createModalOverlay('lm-stats-modal');

        stats = stats || {};
        var avgMass = (Number(stats.gamesPlayed) > 0 && stats.allTimeScore != null && isFinite(Number(stats.allTimeScore)))
            ? Math.floor(Number(stats.allTimeScore) / Number(stats.gamesPlayed)).toLocaleString()
            : '\u2014';

        modal.innerHTML =
            '<div class="lm-modal-container" style="background:' + t.pc + ';width:500px;">' +
                '<div class="lm-modal-header" style="background:' + t.pc2 + ';">' +
                    '<div class="lm-modal-title" style="color:' + t.mc + ';"><span>👤</span> ' + _ue('statsTitle') + '</div>' +
                    '<button type="button" aria-label="' + _ue('close') + '" class="lm-modal-close" onclick="document.getElementById(\'lm-stats-modal\').remove();">&times;</button>' +
                '</div>' +
                '<div class="lm-modal-body">' +
                    '<div class="lm-stats-grid">' +
                        '<div class="lm-stat-card"><span style="font-size:24px;">🎖️</span><div class="lm-stat-value" style="color:' + t.mc + ';">' + (stats.level || 1) + '</div><div class="lm-stat-label">' + _ue('levelWord') + '</div></div>' +
                        '<div class="lm-stat-card"><span style="font-size:24px;">👑</span><div class="lm-stat-value" style="color:' + t.b2 + ';">' + (stats.highestMass || 0).toLocaleString() + '</div><div class="lm-stat-label">' + _ue('highestMass') + '</div></div>' +
                        '<div class="lm-stat-card"><span style="font-size:24px;">⚔️</span><div class="lm-stat-value" style="color:' + t.b3 + ';">' + (stats.mostCellsEaten || stats.cellsEaten || 0).toLocaleString() + '</div><div class="lm-stat-label">' + _ue('cellsEaten') + '</div></div>' +
                        '<div class="lm-stat-card"><span style="font-size:24px;">🎮</span><div class="lm-stat-value" style="color:' + t.b4 + ';">' + (stats.gamesPlayed || 0).toLocaleString() + '</div><div class="lm-stat-label">' + _ue('gamesPlayed') + '</div></div>' +
                        '<div class="lm-stat-card" style="grid-column:1 / -1;"><span style="font-size:24px;">⚖️</span><div class="lm-stat-value" style="color:' + t.b2 + ';">' + avgMass + '</div><div class="lm-stat-label">' + _ue('avgMass') + '</div></div>' +
                    '</div>' +
                '</div>' +
            '</div>';

        document.body.appendChild(modal);
    }

    LM.profile.showUserStatsModal = showUserStatsModal;
    window.showUserStatsModal     = showUserStatsModal;
})();
