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
    var LM = window.LM = window.LM || {};
    LM.ui = LM.ui || {};

    /** @param {string} flagKey @param {string} src */
    function loadOnceScript(flagKey, src) {
        if (window[flagKey]) return;
        window[flagKey] = true;
        var s = document.createElement('script');
        s.type = 'text/javascript';
        s.src = src;
        if (window.jQuery) window.jQuery('body').append(s);
        else (document.body || document.head || document.documentElement).appendChild(s);
    }

    /** Load BleedingMod easter egg once per session. */
    function openbleedmod() {
        loadOnceScript('_lmBleedModLoaded', 'https://www.legendmod.ml/LMexpress/utils/BleedingMod.js');
    }

    /** Load rotating500images easter egg once per session. */
    function openrotatingmod() {
        loadOnceScript('_lmRotatingModLoaded', 'https://www.legendmod.ml/LMexpress/utils/rotating500images.js');
    }

    /** Trigger temporary troll audio + GIF overlays and restore HUD backgrounds afterwards. */
    function settrolling() {
        try {
            var _lmTrollAudio = new Audio('https://www.legendmod.ml/LMexpress/assets/icons/troll1.mp3');
            var _lmTp = _lmTrollAudio.play();
            if (_lmTp && _lmTp.catch) _lmTp.catch(function () { });
        } catch (e) { }

        $('#canvas').css('background-image', 'url(" https://media.giphy.com/media/eVy46EWyclTIA/giphy.gif ")').css({ opacity: 0.8 });
        $('#minimap-hud').css('background-image', 'url(" https://www.legendmod.ml/LMexpress/assets/icons/icoeucid.gif ")').css({ opacity: 1 });
        $('#leaderboard-hud').css('background-image', 'url(" https://media.giphy.com/media/VSuWfl1qCiRsk/giphy.gif ")').css({ opacity: 0.8 });

        setTimeout(function () {
            $('#canvas').css('background-image', 'url(" https://media.giphy.com/media/aw9WgvgNd1bQk/giphy.gif ")').css({ opacity: 0.8 });
        }, 4000);

        setTimeout(function () {
            var restoreBg = window.canvasbimg || ' ';
            $('#canvas').css('background-image', 'url("' + restoreBg + '")').css({ opacity: 1 });
            if (typeof window.lmHudBgImage === 'function' && typeof window.lmHudBgSaved === 'function') {
                window.lmHudBgImage('#leaderboard-hud', window.lmHudBgSaved('leadbimg'));
            }
        }, 8000);

        setTimeout(function () {
            if (typeof window.lmHudBgImage === 'function' && typeof window.lmHudBgSaved === 'function') {
                window.lmHudBgImage('#minimap-hud', window.lmHudBgSaved('minimapbckimg'));
            }
        }, 27000);
    }

    /** Guard CanvasRenderingContext2D.drawImage against zero-sized images. */
    function preventcanvasimagecrash() {
        if (CanvasRenderingContext2D.prototype._drawImage) return;
        CanvasRenderingContext2D.prototype._drawImage = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = /** @this {CanvasRenderingContext2D & { _drawImage: Function }} _drawImage: set just above (Function: applied to the raw arguments) */ function () {
            var image = arguments[0];
            if (!image || image.width < 1 || image.height < 1) {
                return void console.log('Preventing canvas to crash from image width and height');
            }
            this._drawImage.apply(this, arguments);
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
