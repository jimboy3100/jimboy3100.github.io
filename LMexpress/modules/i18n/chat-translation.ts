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
            _lmTrCache[k] = Promise.resolve().then(function () {
                return (self.Translator as ChatTranslationFactory).create({
                    sourceLanguage: src,
                    targetLanguage: dst
                });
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
    /* Shared incoming translation: one request for a given text/language, at most
     * eight outstanding browser jobs and 64 settled results. No network fallback. */
    var incoming = new Map<string, string>();
    var incomingPending = new Map<string, Promise<string | null>>();
    function incomingNow(bb: string, dst: string): Promise<string | null> {
        if (!_lmDetector) {
            _lmDetector = Promise.resolve().then(function () {
                return (self.LanguageDetector as ChatDetectionFactory).create();
            }).catch(function () {
                _lmDetector = null;
                return null;
            });
        }
        return ((_lmDetector) as Promise<ChatDetectionInstance | null>).then(function ( det) { /* made just above */
            if (!det) return null;
            return det.detect(bb).then(function (res: ChatDetectionResult[] | null) {
                var best = res && res[0];
                var src = best && best.confidence >= 0.5 ? String(best.detectedLanguage || '').split('-')[0] : '';
                if (!src || src === 'und' || src === dst) return null;
                return _lmTrGet(src, dst);
            });
        }).then(function ( tr) {
            return tr ? tr.translate(bb) : null;
        }).catch(function () { return null; });
    }
    function translateIncoming(bb: string, dst: string): Promise<string | null> {
        if (!bb || bb.length > 500 || !dst || typeof self === 'undefined' || !self.Translator || !self.LanguageDetector) return Promise.resolve(null);
        var key = dst + '\0' + bb;
        var cached = incoming.get(key);
        if (cached !== undefined) return Promise.resolve(cached);
        var pending = incomingPending.get(key);
        if (pending) return pending;
        if (incomingPending.size >= 8) return Promise.resolve(null);
        /* Bound waiting callers even if a browser model never settles. Keep the
         * actual browser job counted until it settles: no replacement storm. */
        var work = new Promise<string | null>(function (resolve) {
            var deadline = setTimeout(function () { resolve(null); }, 8000);
            void incomingNow(bb, dst).then(function (text) {
                if (text && text !== bb && text.length <= 500) {
                    incoming.set(key, text);
                    if (incoming.size > 64) {
                        var first = incoming.keys().next().value;
                        if (first !== undefined) incoming.delete(first);
                    }
                    resolve(text);
                } else resolve(null);
            }).catch(function () { resolve(null); }).finally(function () {
                clearTimeout(deadline);
                incomingPending.delete(key);
            });
        });
        incomingPending.set(key, work);
        return work;
    }
    function doMainTranslation(targetNode: Element, bb: string, msgNode?: Element) {
        var dst = String(window.userLanguage || '').split('-')[0];
        if (!dst || !bb || typeof self === 'undefined' || !self.Translator || !self.LanguageDetector) return;
        var row = msgNode || targetNode.lastElementChild || (targetNode.lastChild as Element | null);
        var trHost = row ? (msgNode ? msgTextOf(row) : row.lastChild) : null;
        if (!row || !trHost) return;
        var requireEnabled = !!(window.defaultmapsettings && window.defaultmapsettings.showChatTranslation);
        var originalText = trHost.textContent;
        function stillCurrent(): boolean {
            return (!requireEnabled || !!(window.defaultmapsettings && window.defaultmapsettings.showChatTranslation)) &&
                String(window.userLanguage || '').split('-')[0] === dst &&
                targetNode.isConnected !== false && row!.isConnected !== false &&
                (typeof targetNode.contains !== 'function' || targetNode.contains(row!)) &&
                (typeof row!.contains !== 'function' || row!.contains(trHost!)) &&
                (msgNode ? msgTextOf(row!) : row!.lastChild) === trHost &&
                trHost!.textContent === originalText;
        }
        translateIncoming(bb, dst).then(function (text) {
            if (!text || text === bb || !trHost || !stillCurrent()) return;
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
    /* one "/fr text" translation (#146 LM-CHAT-TR-03): done once the caller got its line (in time or at
     * OUT_WAIT_MS); a local step that settles later starts no request, and a request still out then is
     * aborted. end: the time (Date.now) the whole translation must be done by */
    type OutOp = { done: boolean, end: number, xhr: XMLHttpRequest | null };
    function translateOutgoing(targetLang: string, text: string): Promise<string> {
        var dst = String(targetLang || '').trim().toLowerCase();
        var body = String(text || '');
        if (!dst || !body) return Promise.resolve(body);
        var op: OutOp = { done: false, end: Date.now() + OUT_WAIT_MS, xhr: null };
        return new Promise<string>(function (resolve) {
            var finish = function (out: string) {
                if (op.done) return;
                op.done = true;
                clearTimeout(timer);
                var x = op.xhr;
                op.xhr = null;
                if (x) { try { x.abort(); } catch (eAbort) { } }
                resolve(out);
            };
            var timer = setTimeout(function () { finish(body); }, OUT_WAIT_MS);
            Promise.resolve().then(function () {
                return translateOutgoingNow(dst, body, op);
            }).then(finish, function () { finish(body); });
        });
    }
    /* The local translator first. A confident detection of the target language itself, or the local
     * translator's own answer (also one equal to the text: a name), is the result: only no local result
     * (no translator, no model, a failure, an unsure guess of the same language) asks the remote one
     * (#146 LM-CHAT-TR-02: a line already in the language went out to it, its answer replacing it) */
    function translateOutgoingNow(dst: string, body: string, op: OutOp): Promise<string> {
        var tryLocal: Promise<{ text: string } | null> = Promise.resolve(null);
        if (typeof self !== 'undefined' && self.Translator) {
            var srcGuess = String(window.userLanguage || 'en').split('-')[0].toLowerCase() || 'en';
            var guess = { lang: srcGuess, sure: false };
            var detectSrc: Promise<{ lang: string, sure: boolean }> = self.LanguageDetector
                ? Promise.resolve().then(function () {
                    return (self.LanguageDetector as ChatDetectionFactory).create();
                }).then(function (det) {
                    return det.detect(body);
                }).then(function (res) {
                    var best = res && res[0];
                    return best && best.confidence >= 0.5 && best.detectedLanguage !== 'und' ? { lang: String(best.detectedLanguage).split('-')[0].toLowerCase(), sure: true } : guess;
                }).catch(function () { return guess; })
                : Promise.resolve(guess);
            tryLocal = detectSrc.then(function (src) {
                if (op.done) return null;
                if (src.lang === dst) return src.sure ? { text: body } : null;
                return _lmTrGet(src.lang, dst).then(function (tr) { return tr && !op.done ? tr.translate(body) : null; }).then(function (out) {
                    return typeof out === 'string' && out ? { text: out } : null;
                });
            }).catch(function () { return null; });
        }
        return tryLocal.then(function (local) {
            if (local) return local.text;
            /* the caller has its line already: nothing goes out any more */
            var left = op.end - Date.now();
            if (op.done || !(left > 0)) return body;
            return new Promise<string>(function (resolve) {
                try {
                    var xhr = new XMLHttpRequest();
                    op.xhr = xhr;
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
                    xhr.timeout = Math.max(1, Math.ceil(left));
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
    LM.i18n.translateIncoming = translateIncoming;
    LM.i18n.translateOutgoing = translateOutgoing;
    LM.i18n.parseOutgoing = parseOutgoing;
    if (typeof window.findUserLang !== 'function')      window.findUserLang      = findUserLang;
    if (typeof window.startTranslating !== 'function')  window.startTranslating  = startTranslating;
    if (typeof window._lmTrGet !== 'function')          window._lmTrGet          = _lmTrGet;
    if (typeof window.doMainTranslation !== 'function') window.doMainTranslation = doMainTranslation;
})();
