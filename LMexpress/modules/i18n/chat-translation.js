// @ts-check
/* On-device chat translation using the browser's Translator + LanguageDetector APIs (Chrome 138+).
 * Extracted from LMexpress.js (L7550-7651).
 *
 * Load order: after _namespace.js, before boot/init.js.
 */
(function () {
    'use strict';
    if (window._lmChatTranslationLoaded) return;
    window._lmChatTranslationLoaded = true;

    /** @type {LmModules} */
    var LM = window.LM = window.LM || {};
    LM.i18n = LM.i18n || {};

    /* Translator / LanguageDetector: the browser's built-in AI APIs (self.Translator ...), not in
     * lib.dom, so their objects are any (compatibility boundary) */
    /** @type {Record<string, Promise<any>>} */
    var _lmTrCache = {};
    /** @type {Promise<any> | null} */
    var _lmDetector = null;

    /** Detect the user's preferred non-English language tag from navigator.languages. */
    function findUserLang() {
        var langs = window.navigator && window.navigator.languages;
        if (!langs) return;
        if (langs[0] && (langs[0] === 'en' || (langs[1] && langs[1].includes('-')))) {
            if (langs[1] && (langs[1] === 'en' || langs[1].includes('-'))) {
                if (langs[2] && (langs[2] === 'en' || langs[2].includes('-'))) {
                    if (langs[3] && !(langs[3] === 'en' || langs[3].includes('-'))) {
                        window.userLanguage = langs[3];
                    }
                } else {
                    window.userLanguage = langs[2];
                }
            } else {
                window.userLanguage = langs[1];
            }
        } else {
            window.userLanguage = langs[0];
        }
    }

    /** @param {string} src @param {string} dst @returns {Promise<any>} a Translator, or null when it can't be made */
    function _lmTrGet(src, dst) {
        var k = src + '>' + dst;
        if (!_lmTrCache[k]) {
            _lmTrCache[k] = self.Translator.create({
                sourceLanguage: src,
                targetLanguage: dst
            }).catch(function () {
                delete _lmTrCache[k];
                return null;
            });
        }
        return _lmTrCache[k];
    }

    /**
     * Translate one incoming chat text node and append it inline.
     * @param {Element} targetNode
     * @param {string} bb
     * @param {Element=} msgNode
     */
    function doMainTranslation(targetNode, bb, msgNode) {
        var dst = String(window.userLanguage || '').split('-')[0];
        if (!dst || !bb || typeof self === 'undefined' || !self.Translator || !self.LanguageDetector) return;
        if (!_lmDetector) {
            _lmDetector = self.LanguageDetector.create().catch(function () {
                _lmDetector = null;
                return null;
            });
        }
        /** @type {Promise<any>} */ (_lmDetector).then(function (/** @type {any} */ det) { /* made just above */
            if (!det) return null;
            return det.detect(bb).then(function (/** @type {Array<{ confidence: number, detectedLanguage: string }> | null} */ res) {
                var best = res && res[0];
                var src = best && best.confidence >= 0.5 ? String(best.detectedLanguage || '').split('-')[0] : '';
                if (!src || src === 'und' || src === dst) return null;
                return _lmTrGet(src, dst);
            });
        }).then(function (/** @type {any} */ tr) {
            return tr ? tr.translate(bb) : null;
        }).then(function (/** @type {string | null} */ text) {
            if (!text || text === bb) return;
            var trHost = msgNode ? msgNode.lastChild : (targetNode.lastChild && targetNode.lastChild.lastChild);
            if (!trHost) return;
            var box = targetNode && targetNode.nodeType === 1 ? targetNode : null;
            var $box = box && window.jQuery ? window.jQuery(box) : null;
            var follow = !!box && (box.scrollHeight - box.scrollTop - box.clientHeight < 40 || !!($box && $box.is(':animated')));
            var trText = document.createElement('span');
            trText.style.color = 'deepskyblue';
            trText.style.textShadow = '1px 1px 1px white';
            trText.textContent = ' [' + text + ']';
            trHost.appendChild(trText);
            if (!box) return;
            if (follow) {
                if ($box) $box.stop(true);
                box.scrollTop = box.scrollHeight;
            }
            if ($box && $box.perfectScrollbar) {
                try { $box.perfectScrollbar('update'); } catch (e) { }
            }
        }).catch(function () { });
    }

    /** Attach a MutationObserver to #chat-box (waiting up to 2 min for game UI build).
     * @param {any} [_lmTry] tries so far: a number, left out by the first call (window.startTranslating(),
     *   boot/init.js); `| 0` turns that into 0, which TS rejects for number | undefined, hence any */
    function startTranslating(_lmTry) {
        var targetNode = /** @type {(Element & { _lmTrObserved?: boolean }) | null} */ (document.querySelector('#chat-box'));
        if (!targetNode) {
            if ((_lmTry | 0) < 120) {
                setTimeout(function () { startTranslating((_lmTry | 0) + 1); }, 1000);
            }
            return;
        }
        if (targetNode._lmTrObserved) return;
        targetNode._lmTrObserved = true;

        var observerMut = new MutationObserver(function (mutationList) {
            if (!window.defaultmapsettings || !window.defaultmapsettings.showChatTranslation) return;
            mutationList.forEach(function (mutation) {
                for (var ai = 0; ai < mutation.addedNodes.length; ai++) {
                    /* an element: other nodes are skipped by the nodeType check below */
                    var msgNode = /** @type {Element} */ (mutation.addedNodes[ai]);
                    if (!msgNode || msgNode.nodeType !== 1 || !msgNode.classList) continue;
                    if (!msgNode.classList.contains('message') || msgNode.classList.contains('command')) continue;
                    if (msgNode.getAttribute('data-lm-translated')) continue;
                    var textHost = msgNode.lastChild;
                    var textNode = textHost && textHost.firstChild;
                    if (!textNode || !textNode.textContent) continue;
                    msgNode.setAttribute('data-lm-translated', '1');
                    doMainTranslation(/** @type {Element} */ (targetNode), textNode.textContent, msgNode); /* found at the top */
                }
            });
        });

        observerMut.observe(targetNode, { childList: true, attributes: false, subtree: false });
    }

    LM.i18n.findUserLang     = findUserLang;
    LM.i18n.startTranslating = startTranslating;
    LM.i18n.translateMessage = doMainTranslation;

    if (typeof window.findUserLang !== 'function')      window.findUserLang      = findUserLang;
    if (typeof window.startTranslating !== 'function')  window.startTranslating  = startTranslating;
    if (typeof window._lmTrGet !== 'function')          window._lmTrGet          = _lmTrGet;
    if (typeof window.doMainTranslation !== 'function') window.doMainTranslation = doMainTranslation;
})();
