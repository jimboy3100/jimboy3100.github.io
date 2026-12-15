// @ts-check
/* Visual easter eggs & canvas safety guard.
 * Extracts openbleedmod, openrotatingmod, settrolling, preventcanvasimagecrash
 * from LMexpress.js (L3495-3511, L4238-4279).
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

    /* The effect's own layer (#266 FX-RENDER-28): classes whose !important rules lie over the
     * backgrounds the theme owners set on #canvas, #leaderboard-hud and #minimap-hud. The theme's
     * values are never written, so taking a class away shows them again as they are now (also when
     * the theme changed them meanwhile); nothing is rebuilt from the theme. */
    var TROLL_CLASSES = ['lm-troll-a', 'lm-troll-b'];
    var TROLL_CSS =
        '#canvas.lm-troll-a{background-image:url("https://media.giphy.com/media/eVy46EWyclTIA/giphy.gif")!important;opacity:.8!important}' +
        '#canvas.lm-troll-b{background-image:url("https://media.giphy.com/media/aw9WgvgNd1bQk/giphy.gif")!important;opacity:.8!important}' +
        '#minimap-hud.lm-troll-a{background-image:url("https://www.legendmod.ml/LMexpress/assets/icons/icoeucid.gif")!important;opacity:1!important}' +
        '#leaderboard-hud.lm-troll-a{background-image:url("https://media.giphy.com/media/VSuWfl1qCiRsk/giphy.gif")!important;opacity:.8!important}';
    function trollStyle() {
        if (document.getElementById('lm-troll-style')) return;
        var st = document.createElement('style');
        st.id = 'lm-troll-style';
        st.textContent = TROLL_CSS;
        (document.head || document.documentElement).appendChild(st);
    }
    /** @param {string} sel @param {string | null} cls the layer shown, null: none */
    function trollLayer(sel: string, cls: string | null) {
        var el = document.querySelector(sel);
        if (!el) return;
        for (var i = 0; i < TROLL_CLASSES.length; i++) {
            var c = TROLL_CLASSES[i] as string;
            if (c !== cls) el.classList.remove(c);
        }
        if (cls) el.classList.add(cls);
    }

    /** Trigger temporary troll audio + GIF overlays; the HUD backgrounds come back when they end. */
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

        trollStyle();
        trollLayer('#canvas', 'lm-troll-a');
        trollLayer('#minimap-hud', 'lm-troll-a');
        trollLayer('#leaderboard-hud', 'lm-troll-a');

        later(function () { trollLayer('#canvas', 'lm-troll-b'); }, 4000);
        later(function () {
            trollLayer('#canvas', null);
            trollLayer('#leaderboard-hud', null);
        }, 8000);
        later(function () { trollLayer('#minimap-hud', null); }, 27000);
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
