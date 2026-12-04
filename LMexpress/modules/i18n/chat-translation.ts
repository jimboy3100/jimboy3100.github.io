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
    var LM: LmModules = window.LM = window.LM || {};
    LM.i18n = LM.i18n || {};
    /* Local capability contracts for browser APIs absent from the pinned DOM library.
     * Assertions describe the browser boundary without introducing runtime wrappers. */
    interface ChatTranslationInstance {
        translate(text: string): Promise<string>;
    }
    interface ChatDetectionResult {
        confidence: number;
        detectedLanguage: string;
    }
    interface ChatDetectionInstance {
        detect(text: string): Promise<ChatDetectionResult[] | null>;
    }
    interface ChatTranslationFactory {
        create(options: { sourceLanguage: string; targetLanguage: string }): Promise<ChatTranslationInstance>;
    }
    interface ChatDetectionFactory {
        create(): Promise<ChatDetectionInstance>;
    }
    var _lmTrCache: Record<string, Promise<ChatTranslationInstance | null>> = {};
    var _lmDetector: Promise<ChatDetectionInstance | null> | null = null;
    /** Detect the user's preferred non-English language tag from navigator.languages: the first
     *  entry whose language is not English. None: userLanguage stays (navigator.language). The old
     *  rule skipped every tag with a region, so ['fr', 'en-US'] set it to undefined (no translation). */
    function findUserLang() {
        var langs = window.navigator && window.navigator.languages;
        if (!langs) return;
        for (var i = 0; i < langs.length; i++) {
            var tag = String(langs[i] || '');
            if (tag && tag.split('-')[0].toLowerCase() !== 'en') {
                window.userLanguage = tag;
                return;
            }
        }
    }
    /* Translator, or null when it can't be made */
    function _lmTrGet(src: string, dst: string): Promise<ChatTranslationInstance | null> {
        var k = src + '>' + dst;
        if (!_lmTrCache[k]) {
            _lmTrCache[k] = (self.Translator as ChatTranslationFactory).create({
                sourceLanguage: src,
                targetLanguage: dst
            }).catch(function () {
                delete _lmTrCache[k];
                return null;
            });
        }
        return _lmTrCache[k];
    }
    /* Translate one incoming chat text node and append it inline.
 * * * */
    function doMainTranslation(targetNode: Element, bb: string, msgNode?: Element) {
        var dst = String(window.userLanguage || '').split('-')[0];
        if (!dst || !bb || typeof self === 'undefined' || !self.Translator || !self.LanguageDetector) return;
        if (!_lmDetector) {
            _lmDetector = (self.LanguageDetector as ChatDetectionFactory).create().catch(function () {
                _lmDetector = null;
                return null;
            });
        }
         ((_lmDetector) as Promise<ChatDetectionInstance | null>).then(function ( det) { /* made just above */
            if (!det) return null;
            return det.detect(bb).then(function (res: ChatDetectionResult[] | null) {
                var best = res && res[0];
                var src = best && best.confidence >= 0.5 ? String(best.detectedLanguage || '').split('-')[0] : '';
                if (!src || src === 'und' || src === dst) return null;
                return _lmTrGet(src, dst);
            });
        }).then(function ( tr) {
            return tr ? tr.translate(bb) : null;
        }).then(function ( text) {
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
    /* Attach a MutationObserver to #chat-box (waiting up to 2 min for game UI build).
 * tries so far: a number, left out by the first call (window.startTranslating(),
 * boot/init.js); retain the original bitwise coercion, including for omitted arguments. */
    function startTranslating(_lmTry?: number) {
        var targetNode =  ((document.querySelector('#chat-box')) as (Element & { _lmTrObserved?: boolean }) | null);
        if (!targetNode) {
            if ((_lmTry! | 0) < 120) {
                setTimeout(function () { startTranslating((_lmTry! | 0) + 1); }, 1000);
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
                    var msgNode =  ((mutation.addedNodes[ai]) as Element);
                    if (!msgNode || msgNode.nodeType !== 1 || !msgNode.classList) continue;
                    if (!msgNode.classList.contains('message') || msgNode.classList.contains('command')) continue;
                    if (msgNode.getAttribute('data-lm-translated')) continue;
                    var textHost = msgNode.lastChild;
                    var textNode = textHost && textHost.firstChild;
                    if (!textNode || !textNode.textContent) continue;
                    msgNode.setAttribute('data-lm-translated', '1');
                    doMainTranslation(((targetNode) as Element), textNode.textContent, msgNode); /* found at the top */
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
