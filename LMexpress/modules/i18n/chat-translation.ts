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
    /* the text span of a chat box line (.message-text, else its last child as before): a repeat mark
     * (×N, app-chat-upload.js _lmChatRepeat) is added after it */
    function msgTextOf(msgNode: Element): ChildNode | Element | null {
        return (typeof msgNode.querySelector === 'function' && msgNode.querySelector('.message-text')) || msgNode.lastChild;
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
            var trHost = msgNode ? msgTextOf(msgNode) : (targetNode.lastChild && targetNode.lastChild.lastChild);
            if (!trHost) return;
            var box = targetNode && targetNode.nodeType === 1 ? targetNode : null;
            var $box: LmJQuery | null = box && window.jQuery ? window.jQuery(box) : null;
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
                    /* the whole text of the line: its first node only was translated, so a line with a
                     * chat link or an emoticon picture was translated up to there, and one starting
                     * with one not at all */
                    var textHost = msgTextOf(msgNode);
                    var lineText = textHost ? textHost.textContent : '';
                    if (!lineText || !lineText.trim()) continue;
                    msgNode.setAttribute('data-lm-translated', '1');
                    doMainTranslation(((targetNode) as Element), lineText, msgNode); /* found at the top */
                }
            });
        });
        observerMut.observe(targetNode, { childList: true, attributes: false, subtree: false });
    }
    function _lmTrTokenStep(a: number, b: string): number {
        for (var c = 0; c < b.length - 2; c += 3) {
            var d: string | number = b.charAt(c + 2);
            d = 'a' <= d ? d.charCodeAt(0) - 87 : Number(d);
            d = '+' === b.charAt(c + 1) ? a >>> d : a << d;
            a = '+' === b.charAt(c) ? (a + d) & 4294967295 : a ^ d;
        }
        return a;
    }

    function _lmTrToken(text: string): string {
        var b0 = 448196, b1 = 4202325414;
        var bytes: number[] = [];
        for (var i = 0; i < text.length; i++) {
            var h = text.charCodeAt(i);
            if (h < 128) bytes.push(h);
            else if (h < 2048) { bytes.push((h >> 6) | 192, (h & 63) | 128); }
            else if ((h & 64512) === 55296 && i + 1 < text.length && (text.charCodeAt(i + 1) & 64512) === 56320) {
                h = 65536 + ((h & 1023) << 10) + (text.charCodeAt(++i) & 1023);
                bytes.push((h >> 18) | 240, ((h >> 12) & 63) | 128, ((h >> 6) & 63) | 128, (h & 63) | 128);
            } else {
                bytes.push((h >> 12) | 224, ((h >> 6) & 63) | 128, (h & 63) | 128);
            }
        }
        var a = b0;
        for (var j = 0; j < bytes.length; j++) a = _lmTrTokenStep(a + bytes[j], '+-a^+6');
        a = _lmTrTokenStep(a, '+-3^+b+-f') ^ b1;
        if (a < 0) a = (a & 2147483647) + 2147483648;
        var c = a % 1e6;
        return c.toString() + '.' + (c ^ b0);
    }

    function _lmDecodeHtml(s: string): string {
        try {
            var ta = document.createElement('textarea');
            ta.innerHTML = s;
            return ta.value;
        } catch (e) {
            return s;
        }
    }

    /* the longest a "/fr text" chat line waits for its translation: the line is sent when it settles
     * (app-chat-upload.js sendChatMessage), so a model download or a request that never answers
     * sends it untranslated instead of never */
    var OUT_WAIT_MS = 8000;
    /* a typed "/fr text" line: the language and the text to translate into it, else null (the one
     * reader of this syntax: the chat box's enterChatMessage and sendChatMessage use it) */
    var OUT_CMD = /^\/(ar|az|bg|cs|da|de|el|en|es|fa|fi|fr|he|hi|hr|hu|id|it|ja|ko|lt|lv|nl|no|pl|pt|ro|ru|sk|sl|sq|sr|sv|th|tr|uk|vi|zh(?:-[a-z]{2})?)\s+([\s\S]+)$/i;
    function parseOutgoing(text: unknown): { lang: string, body: string } | null {
        var m = typeof text === 'string' ? OUT_CMD.exec(text) : null;
        return m ? { lang: m[1].toLowerCase(), body: m[2].trim() } : null;
    }
    function translateOutgoing(targetLang: string, text: string): Promise<string> {
        var dst = String(targetLang || '').trim().toLowerCase();
        var body = String(text || '');
        if (!dst || !body) return Promise.resolve(body);
        return new Promise<string>(function (resolve) {
            var timer = setTimeout(function () { resolve(body); }, OUT_WAIT_MS);
            translateOutgoingNow(dst, body).then(function (out) { clearTimeout(timer); resolve(out); }, function () { clearTimeout(timer); resolve(body); });
        });
    }
    function translateOutgoingNow(dst: string, body: string): Promise<string> {
        var tryLocal: Promise<string | null> = Promise.resolve(null);
        if (typeof self !== 'undefined' && self.Translator) {
            var srcGuess = String(window.userLanguage || 'en').split('-')[0].toLowerCase() || 'en';
            var detectSrc: Promise<string> = self.LanguageDetector
                ? (self.LanguageDetector as ChatDetectionFactory).create().then(function (det) {
                    return det.detect(body);
                }).then(function (res) {
                    var best = res && res[0];
                    return best && best.confidence >= 0.5 && best.detectedLanguage !== 'und' ? String(best.detectedLanguage).split('-')[0].toLowerCase() : srcGuess;
                }).catch(function () { return srcGuess; })
                : Promise.resolve(srcGuess);
            tryLocal = detectSrc.then(function (src) {
                if (src === dst) return body;
                return _lmTrGet(src, dst).then(function (tr) { return tr ? tr.translate(body) : null; });
            }).catch(function () { return null; });
        }
        return tryLocal.then(function (localOut) {
            if (localOut && localOut !== body) return localOut;
            return new Promise<string>(function (resolve) {
                try {
                    var xhr = new XMLHttpRequest();
                    var tk = _lmTrToken(body);
                    xhr.open('POST', 'https://translate.googleapis.com/translate_a/t?anno=3&client=te&format=html&v=1.0&key&logld=vTE_20230801&sl=auto&tl=' + encodeURIComponent(dst) + '&tc=1&sr=1&tk=' + encodeURIComponent(tk) + '&mode=1', true);
                    xhr.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded');
                    xhr.onload = function () {
                        try {
                            if (xhr.status === 200) {
                                var parsed = JSON.parse(xhr.responseText);
                                var row = Array.isArray(parsed) && Array.isArray(parsed[0]) ? parsed[0][0] : (Array.isArray(parsed) ? parsed[0] : null);
                                if (typeof row === 'string' && row && row.indexOf('>') === -1) {
                                    resolve(_lmDecodeHtml(row));
                                    return;
                                }
                            }
                        } catch (eParse) { }
                        resolve(body);
                    };
                    xhr.onerror = xhr.ontimeout = xhr.onabort = function () { resolve(body); };
                    xhr.timeout = OUT_WAIT_MS;
                    xhr.send('&q=' + encodeURIComponent(body));
                } catch (eXhr) {
                    resolve(body);
                }
            });
        });
    }

    LM.i18n.findUserLang     = findUserLang;
    LM.i18n.startTranslating = startTranslating;
    LM.i18n.translateMessage = doMainTranslation;
    LM.i18n.translateOutgoing = translateOutgoing;
    LM.i18n.parseOutgoing = parseOutgoing;
    if (typeof window.findUserLang !== 'function')      window.findUserLang      = findUserLang;
    if (typeof window.startTranslating !== 'function')  window.startTranslating  = startTranslating;
    if (typeof window._lmTrGet !== 'function')          window._lmTrGet          = _lmTrGet;
    if (typeof window.doMainTranslation !== 'function') window.doMainTranslation = doMainTranslation;
})();
