// @ts-check
/* Visual easter eggs & canvas safety guard.
 * Extracts openbleedmod, openrotatingmod, settrolling, preventcanvasimagecrash
 * from LMexpress.js (L3495-3511, L4238-4279).
 *
 * Depends on: theme/hud-bg.js (lmHudBgImage, lmHudBgSaved)
 */
(function () {
    'use strict';
    if (window._lmEffectsLoaded) return;
    window._lmEffectsLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.ui = LM.ui || {};

    /* the easter eggs load once per session through the one feature loader (feature-loaders.js) */
    /** Load BleedingMod easter egg once per session. */
    function openbleedmod() {
        var L = window._lmLoader;
        if (L && L.load) L.load('bleedMod', 'https://www.legendmod.ml/LMexpress/utils/BleedingMod.js?v=' + (window.OgVer || ''));
    }

    /** Load rotating500images easter egg once per session. */
    function openrotatingmod() {
        var L = window._lmLoader;
        if (L && L.load) L.load('rotatingMod', 'https://www.legendmod.ml/LMexpress/utils/rotating500images.js?v=' + (window.OgVer || ''));
    }

    /** @type {number[]} */
    var effectTimers: number[] = [];
    var effectGeneration = 0;
    /** @type {HTMLAudioElement | null} the sound of the running effect */
    var trollAudio: HTMLAudioElement | null = null;

    /** @param {string} sel */
    function backgroundSnapshot(sel: string) {
        var el = /** @type {HTMLElement | null} */ ((document.querySelector(sel)) as HTMLElement | null);
        return el ? { el: el, image: el.style.backgroundImage, opacity: el.style.opacity } : null;
    }
    /** @param {string} sel @param {ReturnType<typeof backgroundSnapshot>} snapshot */
    function ownsBackground(sel: string, snapshot: ReturnType<typeof backgroundSnapshot>) {
        return snapshot && document.querySelector(sel) === snapshot.el &&
            snapshot.el.style.backgroundImage === snapshot.image;
    }

    /** Trigger temporary troll audio + GIF overlays and restore HUD backgrounds afterwards. */
    function settrolling() {
        effectTimers.forEach(function (id) { clearTimeout(id); });
        effectTimers = [];
        var generation = ++effectGeneration;
        /** @param {() => void} fn @param {number} delay */
        function later(fn: () => void, delay: number) {
            var id = setTimeout(function () {
                if (effectGeneration !== generation) return;
                var index = effectTimers.indexOf(id);
                if (index < 0) return;
                effectTimers.splice(index, 1);
                fn();
            }, delay);
            effectTimers.push(id);
        }
        /* the effect replaces the one still running: its sound too, as its timers above (#146 LM-B79:
         * a repeated effect played both sounds at once) */
        if (trollAudio) {
            try { trollAudio.pause(); } catch (e) { }
            trollAudio = null;
        }
        try {
            var _lmTrollAudio = trollAudio = new Audio('https://www.legendmod.ml/LMexpress/assets/icons/troll1.mp3');
            var _lmTrollEnd = function () { if (trollAudio === _lmTrollAudio) trollAudio = null; };
            _lmTrollAudio.addEventListener('ended', _lmTrollEnd);
            var _lmTp = _lmTrollAudio.play();
            if (_lmTp && _lmTp.catch) _lmTp.catch(_lmTrollEnd);
        } catch (e) { trollAudio = null; }

        $('#canvas').css('background-image', 'url(" https://media.giphy.com/media/eVy46EWyclTIA/giphy.gif ")').css({ opacity: 0.8 });
        $('#minimap-hud').css('background-image', 'url(" https://www.legendmod.ml/LMexpress/assets/icons/icoeucid.gif ")').css({ opacity: 1 });
        $('#leaderboard-hud').css('background-image', 'url(" https://media.giphy.com/media/VSuWfl1qCiRsk/giphy.gif ")').css({ opacity: 0.8 });

        var canvas = backgroundSnapshot('#canvas');
        var leaderboard = backgroundSnapshot('#leaderboard-hud');
        var minimap = backgroundSnapshot('#minimap-hud');

        later(function () {
            if (!ownsBackground('#canvas', canvas)) return;
            $('#canvas').css('background-image', 'url(" https://media.giphy.com/media/aw9WgvgNd1bQk/giphy.gif ")');
            if (canvas) canvas.image = canvas.el.style.backgroundImage;
        }, 4000);

        later(function () {
            if (canvas && ownsBackground('#canvas', canvas)) {
                var css = typeof _lmCssUrl === 'function' ? _lmCssUrl(window.canvasbimg) : 'none';
                var opacity = canvas.el.style.opacity;
                $('#canvas').css({ 'background-image': css === 'none' ? '' : css,
                    opacity: opacity !== canvas.opacity ? opacity : (css === 'none' ? '' : 1) });
            }
            if (leaderboard && ownsBackground('#leaderboard-hud', leaderboard) &&
                typeof window.lmHudBgImage === 'function' && typeof window.lmHudBgSaved === 'function') {
                var opacity = leaderboard.el.style.opacity;
                window.lmHudBgImage('#leaderboard-hud', window.lmHudBgSaved('leadbimg'));
                if (opacity !== leaderboard.opacity) leaderboard.el.style.opacity = opacity;
            }
        }, 8000);

        later(function () {
            if (minimap && ownsBackground('#minimap-hud', minimap) &&
                typeof window.lmHudBgImage === 'function' && typeof window.lmHudBgSaved === 'function') {
                var opacity = minimap.el.style.opacity;
                window.lmHudBgImage('#minimap-hud', window.lmHudBgSaved('minimapbckimg'));
                if (opacity !== minimap.opacity) minimap.el.style.opacity = opacity;
            }
        }, 27000);
    }

    /** Guard CanvasRenderingContext2D.drawImage against zero-sized images. */
    function preventcanvasimagecrash() {
        if (CanvasRenderingContext2D.prototype._drawImage) return;
        CanvasRenderingContext2D.prototype._drawImage = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = /** @this {CanvasRenderingContext2D & { _drawImage: (this: CanvasRenderingContext2D, ...args: unknown[]) => void }} _drawImage: set just above (Function: applied to the raw arguments) */ function (this: CanvasRenderingContext2D & { _drawImage: (this: CanvasRenderingContext2D, ...args: unknown[]) => void }) {
            var image: { width: number; height: number } | null | undefined = arguments[0]; /* the image source drawn */
            if (!image || image.width < 1 || image.height < 1) {
                return void console.log('Preventing canvas to crash from image width and height');
            }
            this._drawImage.apply(this, arguments as unknown as unknown[]);
        };
    }

    LM.ui.openBleedMod            = openbleedmod;
    LM.ui.openRotatingMod         = openrotatingmod;
    LM.ui.setTrolling             = settrolling;
    LM.ui.preventCanvasImageCrash = preventcanvasimagecrash;

    if (typeof window.openbleedmod !== 'function')            window.openbleedmod            = openbleedmod;
    if (typeof window.openrotatingmod !== 'function')         window.openrotatingmod         = openrotatingmod;
    if (typeof window.settrolling !== 'function')             window.settrolling             = settrolling;
    if (typeof window.preventcanvasimagecrash !== 'function') window.preventcanvasimagecrash = preventcanvasimagecrash;
})();
