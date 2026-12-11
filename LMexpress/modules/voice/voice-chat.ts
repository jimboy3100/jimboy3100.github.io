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
    var voice = LM.voice;
    voice.speakingSince = 0;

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
        $('.chatbox-hide').click(function (e?: { preventDefault?: () => void }) {
            if (e && typeof e.preventDefault === 'function') e.preventDefault();
            $('#message-box').css('display', 'none');
        });

        window.SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        /** the browser's SpeechRecognition (not in lib.dom); its events are untyped too
         * @typedef {{ lang: string, start(): void, abort(): void, addEventListener(type: "result", fn: (event: { results: { item(index: number): { item(index: number): { transcript: string } } } }) => void, capture: boolean): void, addEventListener(type: "end" | "speechstart" | "speechend" | "audioend", fn: () => void, capture: boolean): void, addEventListener(type: "error", fn: (event: { error: string }) => void, capture: boolean): void }} LmSpeechRecognition */
        /** @type {LmSpeechRecognition | undefined} */
        type LmSpeechRecognition = { lang: string, start(): void, abort(): void, addEventListener(type: "result", fn: (event: { results: { item(index: number): { item(index: number): { transcript: string } } } }) => void, capture: boolean): void, addEventListener(type: "end" | "speechstart" | "speechend" | "audioend", fn: () => void, capture: boolean): void, addEventListener(type: "error", fn: (event: { error: string }) => void, capture: boolean): void };
        var recognition: LmSpeechRecognition | undefined;
        /* failures in a row (network, audio-capture...; not no-speech or a stop): after
         * MAX_FAILS the automatic restart ends with a message instead of retrying forever (#146 B57) */
        var MAX_FAILS = 3;
        var failsInRow = 0;
        /* #146 RA-15-02: each manual voice-listen session owns an attempt token and per-run
         * recognizer identity so late result/error/end/retry events cannot leak into replacements */
        var nextAttempt = 0;
        var activeAttempt = 0;
        var attemptTimer: ReturnType<typeof setTimeout> | null = null;
        /* The mobile tactical button uses the same recognizer and attempt ownership.
         * A one-shot result never goes through the normal dictation-to-chat path. */
        var once: { result: (text: string) => void; lang: string } | null = null;
        var onceTimer: ReturnType<typeof setTimeout> | null = null;
        function ownsRun(attempt: number, rec: LmSpeechRecognition): boolean {
            return attempt === activeAttempt && !!window.voiceStarted && recognition === rec;
        }
        function indicator(on: boolean) {
            $('.voice-start').css('background-color', on ? 'green' : '');
            if (typeof document.querySelectorAll === 'function') {
                var btns = document.querySelectorAll('.voice-start');
                for (var bi = 0; bi < btns.length; bi++) {
                    btns[bi]!.setAttribute('aria-pressed', String(!!on));
                }
            }
            var tactical = document.getElementById('lm-voice-tactical-btn');
            if (tactical) {
                tactical.classList.toggle('lm-active', on && !!once);
                tactical.setAttribute('aria-pressed', String(on && !!once));
            }
        }
        /* a start that cannot happen (no recognizer, start() throws) leaves both buttons and
         * voiceStarted idle, so the next click tries again (#146 B56) */
        function voiceIdle() {
            if (attemptTimer !== null) { clearTimeout(attemptTimer); attemptTimer = null; }
            if (onceTimer !== null) { clearTimeout(onceTimer); onceTimer = null; }
            once = null;
            var old = recognition;
            recognition = undefined;
            activeAttempt = 0;
            window.voiceStarted = null;
            voice.speakingSince = 0;
            indicator(false);
            if (old) {
                try { old.abort(); } catch (err) { console.warn('[voice] recognition abort failed', err); }
            }
        }
        var createRecognition = function (attempt: number): LmSpeechRecognition | undefined {
            if (typeof window.SpeechRecognition === 'undefined') return undefined;
            var rec = /** @type {LmSpeechRecognition} */ ((new window.SpeechRecognition()) as LmSpeechRecognition);
            if (once) rec.lang = once.lang;
            else if (cfg.lang && cfg.lang !== 'default') {
                rec.lang = cfg.lang;
            }
            // Listening alone is not evidence that the player is speaking.
            rec.addEventListener('speechstart', function () {
                if (!once && ownsRun(attempt, rec)) voice.speakingSince = Date.now();
            }, false);
            var speechIdle = function () {
                if (ownsRun(attempt, rec)) voice.speakingSince = 0;
            };
            rec.addEventListener('speechend', speechIdle, false);
            rec.addEventListener('audioend', speechIdle, false);
            rec.addEventListener('result', function (event) {
                if (!ownsRun(attempt, rec)) return;
                voice.speakingSince = 0;
                failsInRow = 0;
                var results = event && event.results;
                var row = results && (typeof results.item === 'function'
                    ? results.item(0)
                    : (results as unknown as ArrayLike<ArrayLike<{ transcript?: string }>>)[0]);
                var alt = row && (typeof (row as { item?: (i: number) => { transcript?: string } }).item === 'function'
                    ? (row as { item: (i: number) => { transcript?: string } }).item(0)
                    : (row as ArrayLike<{ transcript?: string }>)[0]);
                var textTo = alt && alt.transcript != null ? String(alt.transcript).trim() : '';
                if (!textTo) return;
                if (once) {
                    var deliver = once.result;
                    voiceIdle();
                    deliver(textTo);
                    return;
                }
                var line = (cfg.prefix ? cfg.prefix + ' ' : '🎤 ') + textTo;
                var app = window.application;
                var conn = window.legendmod;
                var sent99 = false;
                var tagEl = typeof document.getElementById === 'function' ? document.getElementById('clantag') as HTMLInputElement | null : null;
                var clantagEmpty = !tagEl || !String(tagEl.value || '').trim();
                var gm = String((conn && conn.gameMode) || '');
                var elTeam = !!(conn && conn.isLegendWorld && (!clantagEmpty || gm === ':teams' || gm === ':teams2'));
                if (conn && !conn.integrity && conn.serverType !== 'sigmally' && conn.serverType !== 'senpa' &&
                    clantagEmpty && !elTeam && typeof conn.isSocketOpen === 'function' &&
                    conn.isSocketOpen() && app && typeof app.buildChat99View === 'function' &&
                    typeof conn.sendMessage === 'function') {
                    var v99 = app.buildChat99View(line);
                    sent99 = conn.sendMessage(v99) !== false;
                }
                var sentRelay = !!(app && typeof app.sendChatMessage === 'function' && app.sendChatMessage(101, line) !== false);
                var sentAt = !!(window.LMAgarTool && typeof window.LMAgarTool.sendChat === 'function' && window.LMAgarTool.sendChat(line, sentRelay || sent99));
                if (!sentRelay && !sent99 && !sentAt && (app || conn) && window.toastr) {
                    toastr.warning(_lmvoE('game1.chat.notConnected'));
                }
            }, false);
            rec.addEventListener('end', function () {
                if (!ownsRun(attempt, rec)) return;
                if (once) { voiceIdle(); return; }
                recognition = undefined;
                voice.speakingSince = 0;
                var scheduled = setTimeout(function () {
                    if (attempt !== activeAttempt || attemptTimer !== scheduled || !window.voiceStarted) return;
                    attemptTimer = null;
                    fnRecognitionStart(attempt);
                }, 500);
                attemptTimer = scheduled;
            }, false);
            rec.addEventListener('error', function (event) {
                if (!ownsRun(attempt, rec)) return;
                voice.speakingSince = 0;
                if (event && (event.error === 'not-allowed' || event.error === 'service-not-allowed')) {
                    voiceIdle();
                    if (window.toastr) toastr.warning(_lmvoE('lmx.vo.micBlocked'));
                } else if (once) {
                    voiceIdle();
                } else if (event && event.error !== 'no-speech' && event.error !== 'aborted') {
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
        function fnRecognitionStart(attempt?: number) {
            var myAttempt = typeof attempt === 'number' ? attempt : activeAttempt;
            if (!myAttempt || myAttempt !== activeAttempt || !window.voiceStarted || recognition) return;
            try {
                var rec = createRecognition(myAttempt);
                if (!rec) {
                    voiceIdle();
                    if (window.toastr) toastr.warning(_lmvoE('lmx.vo.unsupported'));
                    return;
                }
                recognition = rec;
                rec.start();
                if (ownsRun(myAttempt, rec)) indicator(true);
            } catch (err) {
                console.warn('[voice] recognition start failed', err);
                if (myAttempt === activeAttempt) {
                    voiceIdle();
                    if (window.toastr) toastr.warning(_lmvoE('lmx.vo.failed'));
                }
            }
        }
        var voiceApi = LM.voice;
        if (voiceApi) {
            voiceApi.listenOnce = function (result, lang) {
                if (!window.LM_IS_MOBILE || window.lmxNative || document.hidden || !window.SpeechRecognition) return false;
                if (window.voiceStarted) {
                    /* Tapping the tactical button again cancels its own listening session.
                     * Never steal an existing dictation session. */
                    if (once) voiceIdle();
                    return false;
                }
                once = { result: result, lang: lang };
                window.voiceStarted = true;
                activeAttempt = ++nextAttempt;
                failsInRow = 0;
                var attempt = activeAttempt;
                onceTimer = setTimeout(function () { if (once && activeAttempt === attempt) voiceIdle(); }, 6000);
                fnRecognitionStart(attempt);
                return !!once && activeAttempt === attempt;
            };
            voiceApi.cancelOnce = function () { if (once) voiceIdle(); };
        }
        if (typeof window.SpeechRecognition === 'undefined') {
            console.warn('SpeechRecognition API is not supported in this browser.');
        }

        $('#message-menu').append('<a href="#" class="voice-start icon-mic" style="float:right;" aria-pressed="false" title="' + _lmvoE('settings.hk-voiceChat') + '">🎤</a>');
        $('.voice-start').click(function (e?: { preventDefault?: () => void }) {
            if (e && typeof e.preventDefault === 'function') e.preventDefault();
            if (window.voiceStarted) { voiceIdle(); return; }
            window.voiceStarted = true;
            failsInRow = 0;
            activeAttempt = ++nextAttempt;
            fnRecognitionStart(activeAttempt);
        });
        voiceStopDictation = voiceIdle;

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
                if (!once) recognition.lang = cfg.lang !== 'default' ? cfg.lang : '';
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

    var voiceStopDictation: (() => void) | null = null;

    function waitForMessageBox() {
        if (document.getElementById('voice-prefix')) return;
        if (document.getElementById('message-box')) {
            initializeVoiceChat();
            return;
        }
        if (!document.body) {
            if (typeof document.addEventListener === 'function') {
                document.addEventListener('DOMContentLoaded', waitForMessageBox, { once: true });
            }
            return;
        }
        if (typeof MutationObserver === 'undefined') return;
        var obs = new MutationObserver(function () {
            if (document.getElementById('message-box')) {
                obs.disconnect();
                initializeVoiceChat();
            }
        });
        obs.observe(document.body, { childList: true, subtree: true });
    }

    waitForMessageBox();

    var readTeam = false, spoken: SpeechSynthesisUtterance | null = null, lastRead = 0;
    function canReadTeam() {
        return !!window.LM_IS_MOBILE && !window.lmxNative && !document.hidden &&
            typeof window.SpeechSynthesisUtterance === 'function' && !!window.speechSynthesis;
    }
    function stopTeamReading() {
        var old = spoken;
        spoken = null;
        if (old && window.speechSynthesis) {
            try { window.speechSynthesis.cancel(); } catch (e) { }
        }
    }
    /* No cloud voice is selected: team text must not be sent to a synthesis provider.
     * Drop while busy, rather than queueing an unbounded stream of teammate messages. */
    function localTeamVoice(): SpeechSynthesisVoice | undefined {
        var lang = window.LMi18n && typeof window.LMi18n.lang === 'function' ? window.LMi18n.lang() : navigator.language;
        var base = String(lang || 'en').toLowerCase().split('-')[0];
        return window.speechSynthesis.getVoices().find(function (v) { return v.localService && v.lang.toLowerCase().split('-')[0] === base; });
    }
    function speakLocalTeam(text: string) {
        try {
            var synth = window.speechSynthesis;
            if (synth.speaking || synth.pending || spoken) return;
            var voice = localTeamVoice();
            if (!voice) return;
            var u = new SpeechSynthesisUtterance(text.replace(/[\u0000-\u001f\u007f]/g, ' '));
            u.voice = voice; u.lang = voice.lang;
            u.onend = u.onerror = function () { if (spoken === u) spoken = null; };
            spoken = u; lastRead = Date.now();
            synth.speak(u);
        } catch (e) { spoken = null; }
    }
    LM.voice.setTeamReading = function (on) {
        readTeam = on && canReadTeam();
        if (!readTeam) stopTeamReading();
        else if (!window.voiceStarted) speakLocalTeam(_lmvoT('misc.mobile.readTeamReady'));
        return readTeam;
    };
    LM.voice.readTeamMessage = function (nick, text) {
        if (!readTeam || !canReadTeam() || window.voiceStarted || spoken ||
            Date.now() - lastRead < 1500 || !text || /https?:|www\.|[<>\[\]]/i.test(text)) return;
        speakLocalTeam(nick.slice(0, 40) + ': ' + text.slice(0, 160));
    };
    if (typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
            stopTeamReading();
            if (LM.voice && LM.voice.cancelOnce) LM.voice.cancelOnce();
        }
    });
    if (typeof window.addEventListener === 'function') window.addEventListener('pagehide', function () {
        readTeam = false;
        stopTeamReading();
        if (LM.voice && LM.voice.cancelOnce) LM.voice.cancelOnce();
        if (voiceStopDictation) voiceStopDictation();
    });
    LM.voice.init = initializeVoiceChat;
    window._lmvoT = _lmvoT;
    window._lmvoE = _lmvoE;
})();
