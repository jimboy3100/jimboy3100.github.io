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

    /* once, through the one feature loader (feature-loaders.js) */
    function opengamepad() {
        var L = window._lmLoader;
        if (L && L.load) L.load('legacyGamepad', 'https://jimboy3100.github.io/LMexpress/addons/gamepad.user.js');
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

    var emojiParseScheduled = false;
    var emojiObs: MutationObserver | null = null;
    function parseEmojiNow() {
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

    // Parsing ~800 emojis synchronously blocks boot (measured ~92 ms). Wait for
    // first picker interaction or browser idle after startup settles.
    function scheduleEmojiLazy(immediate?: boolean) {
        var emojiContainer = document.getElementsByClassName('emoji-content')[0];
        if (!emojiContainer || !window.twemoji) return false;
        if ((emojiContainer as Element & { _lmTwemojiParsed?: boolean })._lmTwemojiParsed) {
            if (emojiObs) { emojiObs.disconnect(); emojiObs = null; }
            return true;
        }
        if (immediate) {
            var done = parseEmojiNow();
            if (done && emojiObs) { emojiObs.disconnect(); emojiObs = null; }
            return done;
        }
        if (emojiObs) { emojiObs.disconnect(); emojiObs = null; }
        if (emojiParseScheduled) return true;
        emojiParseScheduled = true;
        var ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number }).requestIdleCallback;
        var run = function () { parseEmojiNow(); };
        if (typeof ric === 'function') ric(run, { timeout: 1500 });
        else setTimeout(run, 1500);
        return true;
    }

    if (document.addEventListener) {
        var onEmojiInteract = function (ev: Event) {
            var t = ev && ev.target as Element | null;
            if (!t || typeof t.closest !== 'function') return;
            if (t.closest('#chat-emoticons, .show-chat-emoticons')) {
                if (scheduleEmojiLazy(true)) {
                    document.removeEventListener('pointerdown', onEmojiInteract, true);
                    document.removeEventListener('focusin', onEmojiInteract, true);
                }
            }
        };
        document.addEventListener('pointerdown', onEmojiInteract, true);
        document.addEventListener('focusin', onEmojiInteract, true);
    }

    if (!scheduleEmojiLazy(false) && document.body && typeof MutationObserver !== 'undefined') {
        emojiObs = new MutationObserver(function () {
            if (scheduleEmojiLazy(false) && emojiObs) {
                emojiObs.disconnect();
                emojiObs = null;
            }
        });
        emojiObs.observe(document.body, { childList: true, subtree: true });
    }
    /* twemoji is an async script on play.html: it may arrive after the picker with no
     * DOM change after it, but the page's load event waits for it, so one more try then */
    if (document.readyState !== 'complete') window.addEventListener('load', function () {
        scheduleEmojiLazy(false);
    });

    LM.boot.openGamepad = opengamepad;
    if (typeof window.opengamepad === 'undefined') {
        window.opengamepad = opengamepad;
    }
})();
