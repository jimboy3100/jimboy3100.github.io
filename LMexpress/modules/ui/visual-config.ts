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

        /* like the colours: a radius the configuration no longer has (or not a number) takes its
         * variable off, it kept the old one (#146 LM-B82) */
        var rawRadius = window.getAgarMinimapSetting('playerDotRadius', null);
        var dotRadius = Number(rawRadius);
        if (rawRadius !== null && rawRadius !== undefined && rawRadius !== '' && Number.isFinite(dotRadius) && dotRadius >= 0) {
            root.style.setProperty('--lm-agar-minimap-player-dot-radius', String(dotRadius) + 'px');
        } else {
            root.style.removeProperty('--lm-agar-minimap-player-dot-radius');
        }

        /* the shrinking banner shown now takes the new colours (#146 LM-B83: it kept the old ones
         * until the next phase event) */
        var banner = document.getElementById('br-hud-banner');
        if (banner && banner.style.display !== 'none') paintBanner(banner);

        return true;
    }

    /** @param {HTMLElement} banner */
    function paintBanner(banner: HTMLElement) {
        // Only the confirmed shrinking phase uses the danger presentation.
        if (banner.dataset['lmBrPhase'] !== '5') {
            banner.style.background = 'var(--lm-w-bg, rgba(20,25,32,0.85))';
            banner.style.borderColor = 'var(--lm-mc, #94a3b8)';
            banner.style.boxShadow = 'none';
            banner.style.animation = 'none';
            return;
        }
        banner.style.animation = '';
        var dangerFill = resolveParsedSettingColor('dangerAreaFillColor', 'rgba(255,0,0,0.25)');
        var dangerOutline = resolveParsedSettingColor('dangerAreaOutlineColor', '#ff0000');
        banner.style.background = dangerFill;
        banner.style.borderColor = dangerOutline;
        banner.style.boxShadow = '0 0 18px ' + dangerOutline;
    }

    /* #311: existing official phase owner, no new arena state or movement instructions.
     * The known phase IDs are documented by AP-13; no inference for other values. */
    document.addEventListener('battleRoyalePhaseUpdate', function (e) {
        var lm = window.legendmod;
        var phase = e.detail;
        var phaseId = phase && lm && lm.serverType === 'agario' && !lm.isLegendWorld && lm.gameMode === ':battleroyale' ? phase.phaseId : 0;
        var key: string | null;
        switch (phaseId) {
            case 1: key = 'lmx.ui.brWaiting'; break;
            case 2: key = 'lmx.ui.brStarting'; break;
            case 3: key = 'lmx.ui.brInProgress'; break;
            case 4: key = 'lmx.ui.brCountdown'; break;
            case 5: key = 'lmx.ui.brShrinking'; break;
            default: key = null;
        }
        var banner = document.getElementById('br-hud-banner');
        if (!key) {
            if (banner) {
                banner.style.display = 'none';
                delete banner.dataset['lmBrPhase'];
                banner.removeAttribute('data-i18n');
                banner.textContent = '';
            }
            return;
        }
        if (!banner) {
            banner = document.createElement('div');
            banner.id = 'br-hud-banner';
            banner.style.pointerEvents = 'none';
            banner.setAttribute('role', 'status');
            document.body.appendChild(banner);
        }
        if (banner.dataset['lmBrPhase'] === String(phaseId) && banner.style.display === 'flex') return;
        banner.dataset['lmBrPhase'] = String(phaseId);
        banner.setAttribute('data-i18n', key);
        banner.textContent = lmT(key);
        paintBanner(banner);
        banner.style.display = 'flex';
    });

    applyAgarVisualConfiguration();

    LM.ui.applyAgarVisualConfiguration = applyAgarVisualConfiguration;
    window.applyAgarVisualConfiguration = applyAgarVisualConfiguration;
})();
