// @ts-check
/* voice-chat.js — Speech-to-text chat recognition & Voice UI configuration.
 *
 * Extracted from LMexpress.sniff3.js (VoiceDeOChat).
 * Mounts controls onto #message-menu and #og-options once #message-box is ready.
 */
(function () {
    'use strict';
    if (window._lmVoiceChatLoaded) return;
    window._lmVoiceChatLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM = window.LM || {};
    LM.voice = LM.voice || {};

    /** @param {string} k @param {LmShopI18nVars} [v] */
    function _lmvoT(k: string, v?: LmShopI18nVars) {
        return window.lmT ? window.lmT(k, v) : String(k);
    }

    /* the text escaped by the one escaper, LM.utils.escapeHtml (utils/html-escape.js), looked up when
     * used: this file can run before it (an old page or saved copy), then the owner's output from the fallback */
    /** @param {unknown} s */
    function escHtml(s: unknown): string {
        var e = LM.utils && LM.utils.escapeHtml;
        return typeof e === 'function' ? e(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); /* owner: utils/html-escape.js */
    }

    /** @param {string} k @param {LmShopI18nVars} [v] */
    function _lmvoE(k: string, v?: LmShopI18nVars) {
        return escHtml(_lmvoT(k, v));
    }

    function initializeVoiceChat() {
        if (document.getElementById('voice-prefix')) return;

        /** @type {Record<string, string>} */
        var langHash: Record<string, string> = {
            'en-US': 'English',
            'default': _lmvoT('lmx.vo.allLanguages'),
            'ja': '日本語',
            'ar': 'عربي',
            'el-GR': 'Ελληνικά',
            'zh-CN': '简体中文',
            'zh-TW': '繁體中文',
            'ko': '한국어',
            'fr': 'French',
            'tr': 'Turkish',
            'de': 'German',
            'es': 'Spanish'
        };

        var cfg: { prefix?: string | null; lang?: string | null } = {};
        /* the prefix is at most 32 characters (UTF-16 units, whole characters kept), the length the
         * settings export carries and its import takes (LM_EXPORT_KEYS, map-settings.js): a longer
         * stored one made every export with the gameplay settings fail */
        var fitPrefix = function (s: string): string {
            if (s.length <= 32) return s;
            var cs = Array.from(s);
            while (cs.join('').length > 32) cs.pop();
            return cs.join('');
        };
        /* a blocked storage throws: as nothing stored. Inline: an old page or saved copy can load this file
         * without utils/_namespace.js (window.lmUtil) */
        try { cfg.prefix = localStorage.getItem('prefix'); cfg.lang = localStorage.getItem('lang'); } catch (e) { }
        if (cfg.prefix != null && cfg.prefix !== fitPrefix(cfg.prefix)) {
            cfg.prefix = fitPrefix(cfg.prefix);
            try { localStorage.setItem('prefix', cfg.prefix); } catch (e) { }
        }
        if (cfg.prefix == null) cfg.prefix = '🎤';
        if (cfg.lang == null) cfg.lang = 'en-US';

        $('#message-box').mousedown(/** @param {{ target: EventTarget | null, stopPropagation(): void, preventDefault(): void }} e */ function (e: { target: EventTarget | null, stopPropagation(): void, preventDefault(): void }) {
            e.stopPropagation();
            if (!$(e.target).is('input, textarea, select')) e.preventDefault();
        });
        $('.team-top-menu').mousedown(function () { return false; });
        $('#message-menu').append('<a href="#" class="chatbox-hide icon-close" style="float:right;">X</a>');
        $('.chatbox-hide').click(function () {
            $('#message-box').css('display', 'none');
        });

        window.SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        /** the browser's SpeechRecognition (not in lib.dom); its events are untyped too
         * @typedef {{ lang: string, start(): void, abort(): void, addEventListener(type: "result", fn: (event: { results: { item(index: number): { item(index: number): { transcript: string } } } }) => void, capture: boolean): void, addEventListener(type: "end", fn: () => void, capture: boolean): void, addEventListener(type: "error", fn: (event: { error: string }) => void, capture: boolean): void }} LmSpeechRecognition */
        /** @type {LmSpeechRecognition | undefined} */
        type LmSpeechRecognition = { lang: string, start(): void, abort(): void, addEventListener(type: "result", fn: (event: { results: { item(index: number): { item(index: number): { transcript: string } } } }) => void, capture: boolean): void, addEventListener(type: "end", fn: () => void, capture: boolean): void, addEventListener(type: "error", fn: (event: { error: string }) => void, capture: boolean): void };
        var recognition: LmSpeechRecognition | undefined;
        var recognitionRunning = false;
        /* failures in a row (network, audio-capture...; not no-speech or a stop): after
         * MAX_FAILS the automatic restart ends with a message instead of retrying forever (#146 B57) */
        var MAX_FAILS = 3;
        var failsInRow = 0;
        /* #146 RA-15-02: each manual voice-listen session owns an attempt token so late result/error/end
         * events after stop + immediate restart cannot leak into the replacement session */
        var nextAttempt = 0;
        var activeAttempt = 0;
        var attemptTimer: ReturnType<typeof setTimeout> | null = null;
        var createRecognition = function (attempt: number): LmSpeechRecognition | undefined {
            if (typeof window.SpeechRecognition === 'undefined') return undefined;
            var rec = /** @type {LmSpeechRecognition} */ ((new window.SpeechRecognition()) as LmSpeechRecognition);
            if (cfg.lang && cfg.lang !== 'default') {
                rec.lang = cfg.lang;
            }
            rec.addEventListener('result', function (event) {
                if (attempt !== activeAttempt || !window.voiceStarted) return;
                failsInRow = 0;
                var textTo = event.results.item(0).item(0).transcript;
                if (window.application && typeof window.application.sendChatMessage === 'function') {
                    window.application.sendChatMessage(101, (cfg.prefix ? cfg.prefix + ' ' : '🎤 ') + textTo);
                }
            }, false);
            rec.addEventListener('end', function () {
                if (rec === recognition) recognitionRunning = false;
                if (attempt !== activeAttempt) return;
                fnRecognitionEnd(attempt);
            }, false);
            rec.addEventListener('error', function (event) {
                if (attempt !== activeAttempt) return;
                if (event && (event.error === 'not-allowed' || event.error === 'service-not-allowed')) {
                    voiceIdle();
                    if (window.toastr) toastr.warning(_lmvoE('lmx.vo.micBlocked'));
                } else if (event && event.error !== 'no-speech' && event.error !== 'aborted' && window.voiceStarted) {
                    failsInRow++;
                    if (failsInRow >= MAX_FAILS) {
                        failsInRow = 0;
                        voiceIdle();
                        if (window.toastr) toastr.warning(_lmvoE('lmx.vo.failed'));
                    }
                }
            }, false);
            return rec;
        };
        if (typeof window.SpeechRecognition === 'undefined') {
            console.warn('SpeechRecognition API is not supported in this browser.');
        }

        $('#message-menu').append('<a href="#" class="voice-start icon-mic" style="float:right;">🎤</a>');
        $('.voice-start').click(function () {
            if (!window.voiceStarted) {
                if (attemptTimer !== null) { clearTimeout(attemptTimer); attemptTimer = null; }
                window.voiceStarted = true;
                failsInRow = 0;
                activeAttempt = ++nextAttempt;
                recognition = createRecognition(activeAttempt);
                recognitionRunning = false;
                doNextStartStep(activeAttempt);
            } else {
                if (attemptTimer !== null) { clearTimeout(attemptTimer); attemptTimer = null; }
                activeAttempt = 0;
                window.voiceStarted = null;
                if (recognition && recognitionRunning) {
                    try { recognition.abort(); } catch (err) { console.warn('[voice] recognition abort failed', err); }
                    recognitionRunning = false;
                }
                $('.voice-start').css('background-color', '');
                $('#VoiceBtn1').css('background-color', '');
            }
        });

        function doNextStartStep(attempt?: number) {
            var myAttempt = typeof attempt === 'number' ? attempt : activeAttempt;
            if (myAttempt && myAttempt === activeAttempt && window.voiceStarted) {
                fnRecognitionStart(myAttempt);
            } else if (!window.voiceStarted && window.toastr) {
                toastr.info(_lmvoE('lmx.vo.stopped'));
            }
        }

        /* a start that cannot happen (no recognizer, start() throws) leaves both buttons and
         * voiceStarted idle, so the next click tries again (#146 B56) */
        function voiceIdle() {
            if (attemptTimer !== null) { clearTimeout(attemptTimer); attemptTimer = null; }
            activeAttempt = 0;
            window.voiceStarted = null;
            recognitionRunning = false;
            $('.voice-start').css('background-color', '');
            $('#VoiceBtn1').css('background-color', '');
        }

        function fnRecognitionStart(attempt?: number) {
            var myAttempt = typeof attempt === 'number' ? attempt : activeAttempt;
            if (!myAttempt || myAttempt !== activeAttempt) return;
            if (!recognition) {
                voiceIdle();
                if (window.toastr) toastr.warning(_lmvoE('lmx.vo.unsupported'));
                return;
            }
            if (recognitionRunning) return;
            try {
                recognition.start();
                if (myAttempt === activeAttempt) recognitionRunning = true;
            } catch (err) {
                console.warn('[voice] recognition start failed', err);
                if (myAttempt === activeAttempt) {
                    voiceIdle();
                    if (window.toastr) toastr.warning(_lmvoE('lmx.vo.failed'));
                }
                return;
            }
            if (myAttempt !== activeAttempt || !window.voiceStarted) return;
            $('.voice-start').css('background-color', 'green');
            $('#VoiceBtn1').css('background-color', 'green');
        }

        function fnRecognitionEnd(attempt?: number) {
            var myAttempt = typeof attempt === 'number' ? attempt : activeAttempt;
            if (!myAttempt || myAttempt !== activeAttempt) return;
            $('.voice-start').css('background-color', '');
            $('#VoiceBtn1').css('background-color', '');
            if (attemptTimer !== null) { clearTimeout(attemptTimer); attemptTimer = null; }
            attemptTimer = setTimeout(function () {
                attemptTimer = null;
                if (myAttempt === activeAttempt) doNextStartStep(myAttempt);
            }, 500);
        }

        $('#og-options').append('<div id="voice-config" class="options-box voiceGroup"></div>');
        $('#voice-config').append('<h5 class="menu-main-color" data-i18n="lmx.vo.title">' + escHtml(_lmvoT('lmx.vo.title')) + '</h5>');
        $('#voice-config').append('<label><span data-i18n="lmx.vo.prefix">' + escHtml(_lmvoT('lmx.vo.prefix')) + '</span><input type="text" id="voice-prefix" maxlength="32" style="width:4em; float:none;"/></label>');
        $('#voice-prefix').val(cfg.prefix);
        $('#voice-prefix').blur(function () { fnConfigSave(); });

        $('#voice-config').append('<label><span data-i18n="lmx.vo.lang">' + escHtml(_lmvoT('lmx.vo.lang')) + '</span><select id="voice-lang"/></select></label>');
        for (var code in langHash) {
            if (!Object.prototype.hasOwnProperty.call(langHash, code)) continue;
            var desc = langHash[code];
            $('#voice-lang').append(
                '<option value="' + escHtml(code) + '"' + (code === cfg.lang ? ' selected' : '') +
                (code === 'default' ? ' data-i18n="lmx.vo.allLanguages"' : '') + '>' +
                escHtml(desc) + '</option>'
            );
        }
        $('#voice-lang').change(function () { fnConfigSave(); });

        function fnConfigSave() {
            cfg.prefix = fitPrefix(String($('#voice-prefix').val() || ''));
            try { localStorage.setItem('prefix', cfg.prefix); } catch (e) { }
            cfg.lang = /** @type {string} */ (($('#voice-lang').val()) as string);
            try { localStorage.setItem('lang', cfg.lang); } catch (e) { }
            if (recognition) {
                recognition.lang = cfg.lang !== 'default' ? cfg.lang : '';
            }
        }

        var observObj = $('#og-settings');
        if (observObj.length) {
            var observCur = observObj.css('display');
            var observer = new MutationObserver(function () {
                var observPre = observCur;
                var observNew = observObj.css('display');
                observCur = observNew;
                if (observNew === 'none' && observPre === 'block') {
                    fnConfigSave();
                }
            });
            observer.observe(observObj[0], { attributes: true, attributeFilter: ['style'] });
        }
    }

    function waitForMessageBox() {
        if (document.getElementById('voice-prefix')) return;
        if (document.getElementById('message-box')) {
            initializeVoiceChat();
            return;
        }
        if (!document.body || typeof MutationObserver === 'undefined') return;
        var obs = new MutationObserver(function () {
            if (document.getElementById('message-box')) {
                obs.disconnect();
                initializeVoiceChat();
            }
        });
        obs.observe(document.body, { childList: true, subtree: true });
    }

    waitForMessageBox();

    LM.voice.init = initializeVoiceChat;
    window._lmvoT = _lmvoT;
    window._lmvoE = _lmvoE;
})();
