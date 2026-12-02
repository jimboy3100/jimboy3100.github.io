// @ts-check
/* Legend Mod — Visual Configuration Bridge & Battle Royale Status Banner.
 *
 * Exposes official GameConfiguration minimap/zone colors as :root CSS variables
 * without overwriting user customization in defaultSettings, and drives #br-hud-banner
 * on 'battleRoyalePhaseUpdate' events.
 *
 * Exposes on LM.ui:
 *   applyAgarVisualConfiguration()
 *
 * Backward-compat global: window.applyAgarVisualConfiguration
 */
(function () {
    'use strict';
    if (window._lmVisualConfigLoaded) return;
    window._lmVisualConfigLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.ui = LM.ui || {};

    var _ue = window._lmUE || String;

    /** @template {string | null} F @param {string} key @param {F} fallback @returns {string | F} */
    function resolveParsedSettingColor<F extends string | null>(key: string, fallback: F): string | F {
        if (typeof window.getAgarMinimapSetting !== 'function' ||
            typeof window.parseAgarRgbaColor !== 'function') {
            return fallback;
        }
        var raw = window.getAgarMinimapSetting(key, null);
        if (!raw) return fallback;
        var parsed = window.parseAgarRgbaColor(raw);
        return (parsed && parsed.valid && parsed.css) ? parsed.css : fallback;
    }

    function applyAgarVisualConfiguration() {
        if (typeof window.getAgarMinimapSetting !== 'function') return false;

        var root = document.documentElement;
        if (!root) return false;

        /** @param {string} name @param {string} key */
        function setColorVariable(name: string, key: string) {
            var css = resolveParsedSettingColor(key, null);
            if (css) root.style.setProperty(name, css);
            else root.style.removeProperty(name);
        }

        setColorVariable('--lm-agar-minimap-fill',       'minimapFillColor');
        setColorVariable('--lm-agar-minimap-outline',    'minimapOutlineColor');
        setColorVariable('--lm-agar-br-danger-fill',     'dangerAreaFillColor');
        setColorVariable('--lm-agar-br-danger-outline',  'dangerAreaOutlineColor');
        setColorVariable('--lm-agar-br-safe-outline',    'safeAreaOutlineColor');
        setColorVariable('--lm-agar-minimap-player-dot', 'playerDotColor');

        var dotRadius = window.getAgarMinimapSetting('playerDotRadius', null);
        if (dotRadius !== null && dotRadius !== undefined) {
            root.style.setProperty('--lm-agar-minimap-player-dot-radius', String(dotRadius) + 'px');
        }

        try {
            document.dispatchEvent(new CustomEvent('lm-agar-visual-config-updated', {
                detail: { source: 'applyAgarVisualConfiguration' }
            }));
        } catch (visualEventError) { }

        return true;
    }

    /* AP-13: phaseId is the original client's Phase_id_enum (agario/mc/agario.js): 1 waiting,
     * 2 starting, 3 initial, 4 countdown, 5 shrink. "Shrinking" only for 5, only in agar.io
     * Battle Royale; any other phase, mode or a null detail (LM.connect: a new server) hides it. */
    var BR_PHASE_SHRINK = 5;
    document.addEventListener('battleRoyalePhaseUpdate', function (e) {
        var lm = window.legendmod;
        var phase = /** @type {CustomEvent<{ phaseId?: number } | null>} */ ((e) as CustomEvent<{ phaseId?: number } | null>).detail;
        if (!(phase && phase.phaseId === BR_PHASE_SHRINK && lm && lm.gameMode === ':battleroyale')) phase = null;
        var banner = document.getElementById('br-hud-banner');
        if (!banner && !phase) return;
        if (!banner) {
            banner = document.createElement('div');
            banner.id = 'br-hud-banner';
            /* an information banner: taps go through to the HUD controls under it */
            banner.style.pointerEvents = 'none';
            document.body.appendChild(banner);
        }

        var dangerFill = resolveParsedSettingColor('dangerAreaFillColor', 'rgba(255,0,0,0.25)');
        var dangerOutline = resolveParsedSettingColor('dangerAreaOutlineColor', '#ff0000');

        if (phase) {
            banner.style.display = 'flex';
            banner.style.background = dangerFill;
            banner.style.borderColor = dangerOutline;
            banner.style.boxShadow = '0 0 18px ' + dangerOutline;
            banner.innerHTML = '<span>☣️ ' + _ue('lmx.ui.brShrinking') + '</span>';
        } else {
            banner.style.display = 'none';
        }
    });

    applyAgarVisualConfiguration();

    LM.ui.applyAgarVisualConfiguration = applyAgarVisualConfiguration;
    window.applyAgarVisualConfiguration = applyAgarVisualConfiguration;
})();
