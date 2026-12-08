// @ts-check
/* post-boot.js — Opt-in legacy mobile gamepad fallback and lazy twemoji parsing.
 *
 * Extracted from LMexpress.sniff3.js.
 */
(function () {
    'use strict';
    if (window._lmPostBootLoaded) return;
    window._lmPostBootLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.boot = LM.boot || {};

    /* once, through the one feature loader (feature-loaders.js), with the release's ?v= (no older cached copy) */
    function opengamepad() {
        var L = window._lmLoader;
        if (L && L.load) L.load('legacyGamepad', 'https://jimboy3100.github.io/LMexpress/addons/gamepad.user.js?v=' + (window.OgVer || ''));
    }

    var isMobileClient = typeof window.isMobile !== 'undefined'
        ? !!window.isMobile
        : /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

    if (typeof window.isMobile === 'undefined') {
        window.isMobile = isMobileClient;
        console.warn('[LM] isMobile not yet loaded — using UA fallback');
    }

    if (isMobileClient) {
        var checkGamepad = function () {
            var optIn = false;
            try { optIn = localStorage.getItem('LMgamepad') === '1'; } catch (e) {}
            if (!window.LM_IS_MOBILE && optIn) opengamepad();
        };
        if (document.readyState === 'complete') checkGamepad();
        else window.addEventListener('load', checkGamepad);
    }

    function parseEmojiLazy() {
        /** @type {(Element & { _lmTwemojiParsed?: boolean }) | undefined} */
        var emojiContainer: (Element & { _lmTwemojiParsed?: boolean }) | undefined = document.getElementsByClassName('emoji-content')[0];
        if (!emojiContainer || !window.twemoji) return false;
        if (emojiContainer._lmTwemojiParsed) return true;
        emojiContainer._lmTwemojiParsed = true;
        window.twemoji.parse(emojiContainer, {
            attributes: function () { return { loading: 'lazy' }; }
        });
        return true;
    }

    if (!parseEmojiLazy() && document.body && typeof MutationObserver !== 'undefined') {
        var obs = new MutationObserver(function () {
            if (parseEmojiLazy()) obs.disconnect();
        });
        obs.observe(document.body, { childList: true, subtree: true });
    }
    /* twemoji is an async script on play.html and LMexpress.html: it may arrive after the picker with no
     * DOM change after it, but the page's load event waits for it, so one more try then */
    if (document.readyState !== 'complete') window.addEventListener('load', function () {
        if (parseEmojiLazy() && obs) obs.disconnect();
    });

    LM.boot.openGamepad = opengamepad;
    if (typeof window.opengamepad === 'undefined') {
        window.opengamepad = opengamepad;
    }
})();
