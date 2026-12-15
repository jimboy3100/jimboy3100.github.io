// @ts-check
/* Chat Embeds, Shortcodes & Protocol Command Handler.
 * Extracts _lmYoutubeId, _lmHostIs, _lmSafeChatUrl, MsgCommands1, isLegendExpress,
 * MsgServCommandsreturner2, MsgServCommandsreturner, Universalchatfix
 * from LMexpress.js (L2024-2448) plus the #toast-container / #chat-box embed observer
 * from initializeLM (L6540-6608).
 *
 * Depends on: utils/html-escape.js, i18n/i18n-bridge.js, theme/hud-bg.js,
 *             ui/hud-logs.js (newsubmit), ui/effects.js (settrolling)
 */
(function () {
    'use strict';
    if (window._lmChatEmbedsLoaded) return;
    window._lmChatEmbedsLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.chat = LM.chat || {};

    var xT = window._lmxT || String;
    var _lmxE = window._lmxE || String;
    /** @param {unknown} s */
    var esc = function (s: unknown): string { var e = LM.utils && LM.utils.escapeHtml; return typeof e === "function" ? e(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); }; /* owner: utils/html-escape.js */

    /** @param {string} url */
    function _lmYoutubeId(url: string) {
        var s = String(url || '').trim();
        if (!s) return null;
        var checkUrl = /^https?:\/\//i.test(s) ? s : (/^(?:[\w-]+\.)*(?:youtube(?:-nocookie)?\.com|youtu\.be)\//i.test(s) ? 'https://' + s : '');
        if (!checkUrl || !_lmHostIs(checkUrl, /(?:^|\.)(?:youtube(?:-nocookie)?\.com|youtu\.be)$/)) return null;
        var id = typeof window.getParameterByName === 'function' ? window.getParameterByName('v', checkUrl) : null;
        if (!id) {
            try { id = new URL(checkUrl).searchParams.get('v'); } catch (eYt) { }
        }
        if (!id) {
            var m = checkUrl.match(/(?:youtu\.be\/|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})(?:$|[?&#/])/);
            id = m ? m[1] : null;
        }
        return /^[A-Za-z0-9_-]{11}$/.test(String(id || '')) ? id : null;
    }

    /** @param {string} value @param {RegExp} re */
    function _lmHostIs(value: string, re: RegExp) {
        try { return re.test(new URL(value).hostname.toLowerCase()); } catch (e) { return false; }
    }

    /** @param {unknown} value */
    function _lmSafeChatUrl(value: unknown) {
        return /^https?:\/\/[^\s"'<>`\\]+$/i.test(String(value || ''));
    }

    var SAFE_CHAT_IMG_RE = /^https?:\/\/(?:i\.(?:imgur|hizliresim)\.com\/\w{5,12}|i\.(?:ibb\.co|postimg\.cc)\/\w{5,12}\/[\w.-]{1,120})\.(?:jpg|jpeg|png|gif|webp)\??\d*$/i;
    /** Canonical image URL allowed in chat/media slots (same host & extension rules as parseMessage). @param {unknown} value */
    function _lmSafeChatImgUrl(value: unknown): string | null {
        var s = String(value == null ? '' : value).trim();
        if (!s || s.length > 255 || /[\s"'<>`\\]/.test(s)) return null;
        var norm = s.replace(/^http:\/\//i, 'https://');
        return SAFE_CHAT_IMG_RE.test(norm) ? norm : null;
    }

    /* #193 media over both relays (Agile op 47 13/14 and a legacy [img]/[yt] line over Delta): a copy that
     * came over one is remembered for MEDIA_SEEN_MS so its copy over the other is shown once. The two relays
     * share no sender id and not always the nick (#229 F7: the Delta line carries the Multibox unit's profile
     * nick, the Agile copy the relay's), so the pair is the body alone (two players sending the same picture
     * or video within the window, one over each relay only, still pair: unavoidable without an id both relays
     * share; players sending over both relays each pair with their own copies, as every copy is counted).
     * #193 SH-V07: each copy is counted (a key holds the times of its copies, at most
     * MEDIA_SEEN_PER_KEY), so a repeat sent twice (A A, then the two other copies B B) is shown twice, not
     * three times; at most MEDIA_SEEN_KEYS keys; a connection change of the main connection (another server
     * or room) forgets them, so nothing pairs across rooms. */
    var MEDIA_SEEN_MS = 4000, MEDIA_SEEN_KEYS = 100, MEDIA_SEEN_PER_KEY = 4;
    var mediaSeenBuckets: Record<string, Map<string, number[]>> = { agile: new Map(), delta: new Map() };
    function markMediaSeen(bucket: 'agile' | 'delta', _senderNick: string, legacyBody: string) {
        var map = mediaSeenBuckets[bucket]!;
        var key = String(legacyBody || '');
        var now = Date.now();
        var times = (map.get(key) || []).filter(function (t) { return now - t <= MEDIA_SEEN_MS; });
        times.push(now);
        if (times.length > MEDIA_SEEN_PER_KEY) times.splice(0, times.length - MEDIA_SEEN_PER_KEY);
        map.delete(key);
        map.set(key, times);
        while (map.size > MEDIA_SEEN_KEYS) {
            var first = map.keys().next().value;
            if (first === undefined) break;
            map.delete(first);
        }
    }
    function consumeMediaSeen(bucket: 'agile' | 'delta', _senderNick: string, legacyBody: string): boolean {
        var map = mediaSeenBuckets[bucket]!;
        var key = String(legacyBody || '');
        var times = map.get(key);
        if (!times) return false;
        var now = Date.now();
        var live = times.filter(function (t) { return now - t <= MEDIA_SEEN_MS; });
        /* the oldest copy pairs first */
        var hit = live.length > 0;
        if (hit) live.shift();
        if (live.length) map.set(key, live); else map.delete(key);
        return hit;
    }
    function resetMediaSeen() {
        mediaSeenBuckets['agile']!.clear();
        mediaSeenBuckets['delta']!.clear();
    }
    if (window._lmHooks && typeof window._lmHooks.on === 'function') {
        window._lmHooks.on('worldFlush', function (d: { conn?: unknown; connectionLevel?: boolean } | undefined) {
            if (d && d.connectionLevel && d.conn === window.legendmod) resetMediaSeen();
        });
    }

    /* Links in chat lines (linkify, called by application._lmChatText): a plain http(s) link opens in a
     * new tab; an agar.io party link or #CODE and a server address (ws:// or wss://, a ?sip= link) become
     * join links, which ask first (joinFromChat) and join through _lmAcceptServer. Relay lines are
     * untrusted: only the first LINK_SCAN characters are searched, at most LINK_MAX links per line, a link
     * is at most LINK_LEN long, and every other scheme (javascript:, data:...) stays escaped text. */
    var LINK_SCAN = 600, LINK_MAX = 4, LINK_LEN = 300;
    var LINK_RE = /(?:https?|wss?):\/\/(?:\[[0-9a-fA-F:.%]+\]|[^\s<>"'`\\\[\]])+|(?:www\.)?agar\.io\/[#?][^\s<>"'`\\\[\]]+|#[A-Za-z0-9]{6}(?![A-Za-z0-9])/gi;
    type LmChatLinkTarget = { kind: 'url', href: string } | { kind: 'party', token: string } | { kind: 'server', token: string, pass: string };

    /** an agar.io party code (normalizeAgarPartyToken, config-party.js, when loaded; it marks a mobile
     *  code in _lmLastPartyTokenMobile, which this check leaves as it was) @param {string} code */
    function partyTarget(code: string): LmChatLinkTarget | null {
        var tok = code;
        if (typeof window.normalizeAgarPartyToken === 'function') {
            var mobile = window._lmLastPartyTokenMobile;
            tok = window.normalizeAgarPartyToken(code);
            window._lmLastPartyTokenMobile = !!mobile;
        }
        return /^[A-Z0-9]{4,12}$/.test(tok) ? { kind: 'party', token: tok } : null;
    }

    /** A ?sip= value as the server token box (#server-token, gameServerJoin) takes it: a full address
     *  (ws://, wss://, any scheme) unchanged; only a legacy agar.io server name, live-arena-<id>.agar.io,
     *  becomes its <id>. The [srv] invite and the chat's join links share it: replace() on the whole
     *  value turned wss://live-arena-<id>.agar.io:443 into wss://<id>:443 and cut ".agar.io" out of
     *  any host that held it (LM-B10). @param {unknown} raw */
    function _lmSipToken(raw: unknown): string {
        var s = String(raw == null ? '' : raw).trim();
        if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return s;
        return s.replace(/^live-arena-/, '').replace(/\.agar\.io(?=(?::\d+)?$)/, '');
    }

    /** What a link text of a chat line is: null (stays text), a plain link, a party or a server.
     *  @param {unknown} text */
    function _lmChatLinkTarget(text: unknown): LmChatLinkTarget | null {
        var s = String(text == null ? '' : text);
        if (!s || s.length > LINK_LEN || /[\s"'<>`\\]/.test(s)) return null;
        if (s.charAt(0) === '#') return /^#[A-Z0-9]{6}$/.test(s) ? partyTarget(s.slice(1)) : null;
        var full = /^(?:www\.)?agar\.io\//i.test(s) ? 'https://' + s : s;
        var u: URL;
        try { u = new URL(full); } catch (e) { return null; }
        if (u.protocol === 'ws:' || u.protocol === 'wss:') {
            /* the replay player's own address is not a server */
            if (/(^|\.)imsolo\.pro\.replay$/i.test(u.hostname)) return null;
            return { kind: 'server', token: full, pass: '' };
        }
        if ((u.protocol !== 'http:' && u.protocol !== 'https:') || !_lmSafeChatUrl(full)) return null;
        var host = u.hostname.toLowerCase();
        if (host === 'agar.io' || /\.agar\.io$/.test(host)) {
            var code = u.hash.length > 1 ? u.hash.slice(1) : (u.searchParams.get('party') || '');
            var party = code ? partyTarget(code) : null;
            if (party) return party;
        }
        /* a ?sip= link: the server token as the [srv] invite (MsgServCommandsreturner) takes it;
         * allow safe URI path punctuation such as parentheses (#146 RA-15-06) while rejecting non-ws schemes */
        var sip = _lmSipToken(u.searchParams.get('sip'));
        var sipSchemeOk = !/:\/\//.test(sip) ? !/^(?:javascript|data|vbscript|file|about|blob):/i.test(sip) : /^wss?:\/\//i.test(sip);
        if (sip && sipSchemeOk && /^[\w.\[\]:\/?&=%~+()-]{3,200}$/.test(sip) && !/imsolo\.pro\.replay/i.test(sip)) {
            return { kind: 'server', token: sip, pass: String(u.searchParams.get('pass') || '').slice(0, 40) };
        }
        return { kind: 'url', href: full };
    }

    /** A chat line as HTML: link texts as links, every other part through plain (escape and emoticons).
     *  @param {unknown} raw @param {(s: string) => string} [plain] */
    function _lmChatLinkify(raw: unknown, plain?: (s: string) => string): string {
        var s = String(raw == null ? '' : raw);
        var text = typeof plain === 'function' ? plain : esc;
        var scan = s.slice(0, LINK_SCAN);
        var out = '', last = 0, links = 0, m: RegExpExecArray | null;
        LINK_RE.lastIndex = 0;
        while (links < LINK_MAX && (m = LINK_RE.exec(scan)) !== null) {
            var at = m.index, word = m[0];
            var before = at > 0 ? scan.charAt(at - 1) : '';
            /* Trailing sentence punctuation is not part of the link. Policy:
             * - Balanced ")" belonging to "(" in the URL stays.
             * - Query/fragment "!" and ";" (when non-empty query/fragment exists) stay (#146 B11).
             * - Query "?" when "?" already opened the query stays.
             * - Trailing sentence ".", ",", ":", or standalone/unbalanced punctuation is stripped. */
            while (word.length > 1) {
                var lastCh = word.charAt(word.length - 1);
                if (lastCh === ')') {
                    if (word.split('(').length >= word.split(')').length) break;
                } else if (lastCh === '!' || lastCh === ';') {
                    if (/[?#][^?#]/.test(word.slice(0, -1))) break;
                } else if (lastCh === '?') {
                    if (word.slice(0, -1).indexOf('?') !== -1) break;
                } else if (!/[.,:]/.test(lastCh)) {
                    break;
                }
                word = word.slice(0, -1);
            }
            LINK_RE.lastIndex = at + Math.max(1, word.length);
            /* a link cut by the scan limit, or one glued to the word before it, stays text */
            if ((at + word.length >= LINK_SCAN && s.length > LINK_SCAN) || (before && /[\w.\/#@:-]/.test(before))) continue;
            var t = _lmChatLinkTarget(word);
            if (!t) continue;
            out += (at > last ? text(s.slice(last, at)) : '') + (t.kind === 'url'
                ? '<a class="lm-chat-link" href="' + esc(t.href) + '" target="_blank" rel="noopener noreferrer">' + esc(word) + '</a>'
                : '<a class="lm-chat-link lm-chat-join" data-lm-join="1" role="button" tabindex="0" title="' + _lmxE('lmx.ex.chatJoinTip') + '" style="cursor:pointer;text-decoration:underline;">' + esc(word) + '</a>');
            last = at + word.length;
            links++;
        }
        LINK_RE.lastIndex = 0;
        return links ? out + (last < s.length ? text(s.slice(last)) : '') : text(s);
    }

    type LmToastEl = {
        [index: number]: { nodeType?: number, isConnected?: boolean } | undefined;
        find(selector: string): {
            attr(name: string, val: string): unknown;
            click(fn: () => void): unknown;
        };
    };

    /* Capture only at prompt creation/acceptance; never in a rendering or polling loop.
     * Socket identity and connection generation distinguish reconnects to the same URL.
     * Nick/tag/profile values guard changes that do not replace the connection. */
    function actionContext() {
        var g = window.legendmod, a = window.application;
        return [g, g && g.socket, g && g._connectSeq, g && g.ws,
            g && g.socket && g.socket.readyState, a, a && a.socket, a && a.lastSentClanTag,
            a && a.selectedProfile, a && a.selectedOldProfile, window.multiboxPlayerEnabled,
            $('#nick').val(), $('#clantag').val(), +window._lmRpSess || 0];
    }

    /** @param {ReturnType<typeof actionContext>} snapshot */
    function contextMatches(snapshot: ReturnType<typeof actionContext>) {
        if (typeof window.lmReplayActive === 'function' && window.lmReplayActive()) return false;
        var current = actionContext();
        return snapshot.every(function (value, i) { return value === current[i]; });
    }

    /** @type {{timer?: ReturnType<typeof setTimeout>, hud: HTMLElement | undefined, image: string, opacity: string} | null} */
    var teamBanner: { timer?: ReturnType<typeof setTimeout>, hud: HTMLElement | undefined, image: string, opacity: string } | null = null;

    /** @param {LmToastEl | null | undefined} toast @param {string} selector @param {() => void} action @param {boolean} [contextual] */
    function bindAcceptance(toast: LmToastEl | null | undefined, selector: string, action: () => void, contextual?: boolean) {
        if (!toast || typeof toast.find !== 'function') return;
        var snapshot = contextual ? actionContext() : null;
        var done = false;
        var accept = toast.find(selector);
        function consume() {
            if (done) return false;
            done = true;
            accept.attr('disabled', 'disabled');
            return true;
        }
        accept.click(function () {
            var ev = arguments[0] as { stopPropagation?: () => void } | undefined;
            if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
            if (!consume()) return;
            /* A retained reference to a dismissed notification must not run its action. */
            var el = toast[0];
            if (el && el.nodeType === 1 && !el.isConnected) return;
            if (typeof window.lmReplayActive === 'function' && window.lmReplayActive()) return;
            if (snapshot && !contextMatches(snapshot)) return;
            action();
        });
        toast.find('.btn-nodo-hideall, .btn-nodo-NamePerm, .btn-nodo-troll, .btn-lm-norejoin').click(function () {
            consume();
            if (window.toastr && typeof window.toastr.clear === 'function') window.toastr.clear(toast, { force: true });
        });
    }

    function _lmWarnToast(html: string, width: string, opts?: unknown): LmToastEl | null {
        if (!window.toastr || typeof window.toastr.warning !== 'function') return null;
        var t = (window.toastr.warning as unknown as (m: string, title: string, o?: unknown) => (LmToastEl & { css?: (k: string, v: string) => LmToastEl }) | null | undefined)(html, '', opts);
        if (t && typeof t.css === 'function') return t.css('width', width);
        return t || null;
    }

    var CMD_TOAST_OPTS = { timeOut: 20000, extendedTimeOut: 20000 };
    /* an invite (a link, a clan tag, a server or party with its password): held while Streamer Mode is on (notifications.js) */
    var INVITE_TOAST_OPTS: LmToastrOptions = { timeOut: 20000, extendedTimeOut: 20000, lmPrivate: 'invite' };
    var HELLO_GREETING = 'Hello Team';

    function runTeam5Banner() {
        /* Coalesce overlapping banners; only restore a background we still own.
         * Cleanup is visual only, so it remains safe across a connection change. */
        var hud = $('#top5-hud');
        if (!hud.length) return;
        if (teamBanner) clearTimeout(teamBanner.timer);
        hud.css('background-image', 'url(" https://www.legendmod.ml/LMexpress/assets/icons/icogeneral.gif ")').css({ opacity: 0.8 });
        /** @type {{timer?: ReturnType<typeof setTimeout>, hud: HTMLElement | undefined, image: string, opacity: string}} */
        var banner: { timer?: ReturnType<typeof setTimeout>, hud: HTMLElement | undefined, image: string, opacity: string } = { hud: hud[0], image: hud.css('background-image'), opacity: hud.css('opacity') };
        teamBanner = banner;
        banner.timer = setTimeout(function () {
            if (teamBanner !== banner) return;
            teamBanner = null;
            var currentHud = $('#top5-hud');
            if (currentHud[0] !== banner.hud || currentHud.css('background-image') !== banner.image) return;
            if (typeof window.lmHudBgImage === 'function' && typeof window.lmHudBgSaved === 'function') {
                var opacity = currentHud.css('opacity');
                window.lmHudBgImage('#top5-hud', window.lmHudBgSaved('teambimg'));
                if (opacity !== banner.opacity) currentHud.css('opacity', opacity);
            }
        }, 12000);
    }

    function runHelloNotice(senderNick: string) {
        if (!window.toastr) return;
        /* #182: Never mutate #nick or call newsubmit() from a remote Hello command. */
        toastr.info(esc(window.Premadeletter22) + ' ' + esc(senderNick) + ': ' + esc(HELLO_GREETING), '', { lmPrivate: 'chat' });
    }

    function runHideAllPrompt(senderNick: string) {
        var tHide = _lmWarnToast(
            esc(window.Premadeletter22) + ' ' + esc(senderNick) + ' ' + esc(window.Premadeletter23) +
            '</br> <button class="btn btn-sm btn-primary btn-play btn-do-hideall" style="margin-top: 10px;border-color: darkblue;">' + esc(window.Premadeletter24) + '</button>' +
            '<br><button class="btn btn-sm btn-warning btn-spectate btn-nodo-hideall" style="width: 100%;margin-top: 10px;">' + esc(window.Premadeletter25) + '</button>',
            '210px', CMD_TOAST_OPTS
        );
        bindAcceptance(tHide, '.btn.btn-sm.btn-primary.btn-play.btn-do-hideall', function () {
            /* Settings > HUD Show Everything off (#203), through the normal setter: its switch follows */
            var ms = window.defaultmapsettings, app = window.application;
            if (ms && ms.showEverything !== false && app && typeof app.setSettings === 'function') app.setSettings('showEverything', false);
        }, true);
    }

    function runNamePermPrompt(permPlayer: string) {
        var tName = _lmWarnToast(
            esc(window.Premadeletter22) + ' ' + esc(permPlayer) + ' ' + esc(window.Premadeletter26) + ': ' + esc(permPlayer) +
            ' </br> <button class="btn btn-sm btn-primary btn-play btn-do-NamePerm" style="margin-top: 10px;border-color: darkblue;">' + esc(window.Premadeletter24) + '</button>' +
            '<br><button class="btn btn-sm btn-warning btn-spectate btn-nodo-NamePerm" style="width: 100%;margin-top: 10px;">' + esc(window.Premadeletter25) + '</button>',
            '210px', CMD_TOAST_OPTS
        );
        bindAcceptance(tName, '.btn.btn-sm.btn-primary.btn-play.btn-do-NamePerm', function () {
            $('#nick').val(permPlayer);
            $('#helloContainer').show();
            if (typeof window.newsubmit === 'function') window.newsubmit();
        }, true);
    }

    function runTrollPrompt(senderNick: string) {
        var tTroll = _lmWarnToast(
            esc(window.Premadeletter22) + ' ' + esc(senderNick) + ' ' + esc(window.Premadeletter27) +
            '</br> <button class="btn btn-sm btn-primary btn-play btn-do-troll" style="margin-top: 10px;border-color: darkblue;">' + esc(window.Premadeletter24) + '</button>' +
            '<br><button class="btn btn-sm btn-warning btn-spectate btn-nodo-troll" style="width: 100%;margin-top: 10px;">' + esc(window.Premadeletter25) + '</button>',
            '210px', CMD_TOAST_OPTS
        );
        bindAcceptance(tTroll, '.btn.btn-sm.btn-primary.btn-play.btn-do-troll', function () {
            if (typeof window.settrolling === 'function') window.settrolling();
        }, true);
    }

    var activeRejoinTimer: ReturnType<typeof setInterval> | null = null;
    function clearRejoinTimer() {
        if (activeRejoinTimer !== null) {
            try { clearInterval(activeRejoinTimer); } catch (eC) { }
            activeRejoinTimer = null;
        }
    }

    function formatCountdown(secs: number): string {
        var s = Math.max(0, secs | 0);
        return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
    }

    function runReconnectPrompt(senderNick: string, urgent: boolean) {
        window.LegendClanSymbol = $('#nick').val();
        if (window.LegendClanSymbol && String(window.LegendClanSymbol).indexOf('℄') === 0) return;
        clearRejoinTimer();
        var secsLeft = urgent ? 0 : 120;
        var accepted = false;
        var cancelled = false;
        var snapshot = actionContext();
        var modePrefix = urgent ? _lmxE('lmx.ex.adminRejoinNow') + '<br>' : '';
        var cdHtml = urgent ? '' : '<div class="lm-rejoin-cd" data-lm-rejoin-cd="120" style="margin-top:4px;font-weight:bold;">2:00</div>';
        var rejoinHtml =
            modePrefix +
            _lmxE('lmx.ex.asksReconnect', ['\u0001']).replace('\u0001', function () { return '<b>' + esc(senderNick) + '</b>'; }) +
            cdHtml +
            '<br><button class="btn btn-sm btn-primary btn-lm-rejoin" data-lm-rejoin="' + (urgent ? 'now' : '2min') + '" style="margin-top: 10px;border-color: darkblue;">' + _lmxE('lmx.ex.reconnect') + '</button>' +
            '<br><button class="btn btn-sm btn-warning btn-lm-norejoin" style="width: 100%;margin-top: 10px;">' + esc(window.Premadeletter25) + '</button>';
        var toastOpts = urgent ? CMD_TOAST_OPTS : { timeOut: 130000, extendedTimeOut: 130000, tapToDismiss: false };
        var tRejoin = _lmWarnToast(rejoinHtml, '210px', toastOpts);
        if (!tRejoin) return;
        var executeRejoin = function () {
            clearRejoinTimer();
            if (cancelled || !contextMatches(snapshot)) return;
            if (typeof window.lmReplayActive === 'function' && window.lmReplayActive()) return;
            $('#server-join').click();
            if (window.toastr && typeof window.toastr.clear === 'function') window.toastr.clear(tRejoin, { force: true });
        };
        var updateCdUi = function () {
            if (!tRejoin || typeof tRejoin.find !== 'function') return;
            var cdEl = tRejoin.find('.lm-rejoin-cd') as unknown as { text?: (v: string) => unknown; attr?: (k: string, v: string) => unknown } | undefined;
            if (cdEl && typeof cdEl.text === 'function') cdEl.text(formatCountdown(secsLeft));
            if (cdEl && typeof cdEl.attr === 'function') cdEl.attr('data-lm-rejoin-cd', String(secsLeft));
        };
        var cancelRejoin = function () {
            cancelled = true;
            clearRejoinTimer();
        };
        if (tRejoin && typeof tRejoin.find === 'function') {
            var noBtn = tRejoin.find('.btn-lm-norejoin');
            if (noBtn && typeof noBtn.click === 'function') noBtn.click(cancelRejoin);
        }
        if (!urgent && typeof setInterval === 'function') {
            activeRejoinTimer = setInterval(function () {
                var toastEl = tRejoin ? tRejoin[0] : null;
                if (cancelled || (toastEl && toastEl.nodeType === 1 && !toastEl.isConnected)) { cancelRejoin(); return; }
                secsLeft = Math.max(0, secsLeft - 1);
                updateCdUi();
                if (secsLeft <= 0) {
                    clearRejoinTimer();
                    if (accepted && !cancelled) executeRejoin();
                }
            }, 1000);
        }
        bindAcceptance(tRejoin, '.btn-lm-rejoin', function () {
            if (cancelled) return;
            if (urgent || secsLeft <= 0) {
                executeRejoin();
                return;
            }
            accepted = true;
        }, true);
    }

    var INVITE_CMD_TYPES: Readonly<Record<'tag' | 'url' | 'yut' | 'discord' | 'srv', number>> = {
        tag: 8,
        url: 9,
        yut: 10,
        discord: 11,
        srv: 12
    };
    type LmInviteTag = keyof typeof INVITE_CMD_TYPES;
    type LmParsedInvite = { cmdType: number; tag: LmInviteTag; payload: string; rawPayload: string };

    var recentInvites = new Map<string, number>();
    function inviteSeenRecently(cmdType: number, senderNick: string, payload: string): boolean {
        var now = Date.now();
        var key = cmdType + ':' + senderNick + ':' + payload;
        var exp = recentInvites.get(key) || 0;
        if (exp > now) return true;
        if (recentInvites.size >= 100) {
            recentInvites.forEach(function (v, k) {
                if (v <= now) recentInvites.delete(k);
            });
            while (recentInvites.size >= 100) {
                var oldest = recentInvites.keys().next().value;
                if (oldest === undefined) break;
                recentInvites.delete(oldest);
            }
        }
        recentInvites.set(key, now + 5000);
        return false;
    }

    function normalizeInvitePayload(tag: LmInviteTag, raw: string): string | null {
        var val = String(raw || '').trim();
        for (var i = 0; i < val.length; i++) {
            var cc = val.charCodeAt(i);
            if (cc < 0x20 || cc === 0x7F) return null;
        }
        if (tag === 'tag') {
            return val.length <= 64 ? val : null;
        }
        if (!val) return null;
        if (!/^https?:\/\//i.test(val)) val = 'https://' + val;
        if (!_lmSafeChatUrl(val)) return null;
        if (tag === 'url') return val;
        if (tag === 'yut') {
            var yutId = _lmYoutubeId(val);
            if (!yutId) return null;
            var yutList = typeof window.getParameterByName === 'function' ? window.getParameterByName('list', val) : '';
            return 'https://www.youtube.com/watch?v=' + yutId +
                (/^[A-Za-z0-9_-]{6,64}$/.test(String(yutList || '')) ? '&list=' + yutList : '');
        }
        if (tag === 'discord') {
            return _lmHostIs(val, /(^|\.)(discord\.gg|discord\.com|discordapp\.com)$/) ? val : null;
        }
        if (tag === 'srv') {
            var srvParsed: URL;
            try { srvParsed = new URL(val); } catch (eS) { return null; }
            if (srvParsed.protocol !== 'http:' && srvParsed.protocol !== 'https:') return null;
            var srvHost = srvParsed.hostname.toLowerCase();
            if ((srvHost === 'agar.io' || /\.agar\.io$/.test(srvHost)) && srvParsed.hash.length > 1) {
                var code = String(srvParsed.hash.slice(1)).trim();
                return /^[A-Za-z0-9]{4,16}$/.test(code) ? 'https://agar.io/#' + code : null;
            }
            var sip = _lmSipToken(srvParsed.searchParams.get('sip'));
            if (!sip && typeof window.getParameterByName === 'function') sip = _lmSipToken(window.getParameterByName('sip', val));
            var sipSchemeOk = !/:\/\//.test(sip) ? !/^(?:javascript|data|vbscript|file|about|blob):/i.test(sip) : /^wss?:\/\//i.test(sip);
            return (sip && sipSchemeOk && /^[\w.\[\]:\/?&=%~+()-]{3,200}$/.test(sip) && !/imsolo\.pro\.replay/i.test(sip)) ? val : null;
        }
        return null;
    }

    function parseInvite(text: unknown): LmParsedInvite | null {
        var s = String(text == null ? '' : text).trim();
        var m = /^\[(tag|url|yut|discord|srv)\]([\s\S]*?)\[\/\1\]$/.exec(s);
        if (!m) return null;
        var tag = m[1] as LmInviteTag;
        var rawPayload = m[2]!;
        var norm = normalizeInvitePayload(tag, rawPayload);
        if (norm === null) return null;
        return { cmdType: INVITE_CMD_TYPES[tag], tag: tag, payload: norm, rawPayload: rawPayload };
    }

    function isLegacyProtocolMessage(text: unknown): boolean {
        var s = String(text == null ? '' : text);
        var trimmed = s.trim();
        if (!trimmed) return false;
        if (/^\[(tag|url|yut|discord|srv)\]([\s\S]*?)\[\/\1\]$/.test(trimmed)) return true;
        if (s.includes('Legend.Mod&?player=') || s.includes('https://agar.io/sip=151.80.91.73:1511')) return true;
        return /^\[(DosAttack|DosFight|DosRun)\]([^,\[\]]+),([^,\[\]]+)\[\/\1\]$/.test(trimmed);
    }

    function runUrlInvite(senderNick: string, rawUrl: string) {
        var url = normalizeInvitePayload('url', rawUrl);
        if (!url || inviteSeenRecently(9, senderNick, url)) return;
        var tUrl = _lmWarnToast(
            esc(window.Premadeletter22) + ' ' + esc(senderNick) + ' ' + esc(window.Premadeletter63) +
            ': <a id="visiturl" href="' + esc(url) + '" target="_blank" rel="noopener"><font color="blue">' + esc(url) + '</font></a></br>' +
            ' <button id="acceptURL" class="btn btn-block btn-info" style="margin-top: 10px;border-color: darkblue;">' + esc(window.Premadeletter24) + '</button>' +
            '<br><button class="btn btn-sm btn-warning btn-spectate btn-nodo-hideall" style="width: 100%;margin-top: -10px;">' + esc(window.Premadeletter25) + '</button>',
            '250px', INVITE_TOAST_OPTS
        );
        bindAcceptance(tUrl, '#acceptURL', function () { window.open(url!, '_blank', 'noopener'); });
    }

    function runTagInvite(senderNick: string, rawTag: string) {
        var tag = normalizeInvitePayload('tag', rawTag);
        if (tag === null || inviteSeenRecently(8, senderNick, tag)) return;
        var tTag = _lmWarnToast(
            esc(window.Premadeletter22) + ' ' + esc(senderNick) + ' ' + (tag != '' ? _lmxE('pack.wantsYouToUse') : _lmxE('pack.wantsYouToRemove')) +
            ': <i id="visiturl"><font color="blue">' + esc(tag) + '</font></i></br>' +
            ' <button id="acceptURL" class="btn btn-block btn-info" style="margin-top: 10px;border-color: darkblue;">' + esc(window.Premadeletter24) + '</button>' +
            '<br><button class="btn btn-sm btn-warning btn-spectate btn-nodo-hideall" style="width: 100%;margin-top: -10px;">' + esc(window.Premadeletter25) + '</button>',
            '250px', INVITE_TOAST_OPTS
        );
        bindAcceptance(tTag, '#acceptURL', function () {
            $('#clantag').val(tag!);
            $('#clantag').css('background-color', '#ff6347');
            if (typeof window.newsubmit === 'function') window.newsubmit();
        }, true);
    }

    function runYoutubeInvite(senderNick: string, rawUrl: string) {
        var url = normalizeInvitePayload('yut', rawUrl);
        if (!url || inviteSeenRecently(10, senderNick, url)) return;
        var tYut = _lmWarnToast(
            esc(window.Premadeletter22) + ' ' + esc(senderNick) + ' ' + esc(window.Premadeletter63) +
            ': <a id="visiturl" href="' + esc(url) + '" target="_blank" rel="noopener"><font color="blue">' + esc(url) + '</font></a></br>' +
            ' <button id="acceptURL" class="btn btn-block btn-info" style="margin-top: 10px;border-color: darkblue;">' + esc(window.Premadeletter24) + '</button>' +
            '<br><button class="btn btn-sm btn-warning btn-spectate btn-nodo-hideall" style="width: 100%;margin-top: -10px;">' + esc(window.Premadeletter25) + '</button>',
            '250px', INVITE_TOAST_OPTS
        );
        bindAcceptance(tYut, '#acceptURL', function () { window.open(url!, '_blank', 'noopener'); });
    }

    function runDiscordInvite(senderNick: string, rawUrl: string) {
        var url = normalizeInvitePayload('discord', rawUrl);
        if (!url || inviteSeenRecently(11, senderNick, url)) return;
        var tDc = _lmWarnToast(
            '<img src="https://www.legendmod.ml/LMexpress/assets/icons/icondiscord.png" style="float:left;width:100px;height:100px;">' +
            esc(window.Premadeletter22) + ' ' + esc(senderNick) + ' ' + esc(window.Premadeletter66) +
            ': <a id="visiturl" href="' + esc(url) + '" target="_blank" rel="noopener"><font color="blue">' + esc(url) + '</font></a></br>' +
            ' <button id="acceptURL" class="btn btn-block btn-info" style="margin-top: 10px;border-color: darkblue;">' + esc(window.Premadeletter24) + '</button>' +
            '<br><button class="btn btn-sm btn-warning btn-spectate btn-nodo-hideall" style="width: 100%;margin-top: -10px;">' + esc(window.Premadeletter25) + '</button>',
            '300px', INVITE_TOAST_OPTS
        );
        bindAcceptance(tDc, '#acceptURL', function () { window.open(url!, '_blank', 'noopener'); });
    }

    function runServerInvite(senderNick: string, rawSrv: string) {
        var url = normalizeInvitePayload('srv', rawSrv);
        if (!url || inviteSeenRecently(12, senderNick, url)) return;
        window.MSGCOMMANDS2a = url;
        var serverSip    = window.getParameterByName('sip',  url);
        var serverRegion = window.getParameterByName('r',    url);
        var serverMode   = window.getParameterByName('mode', url);
        var serverPass   = window.getParameterByName('pass', url);

        if (url.indexOf('https://agar.io/#') === 0) {
            window.MSGCOMMANDSA = '#' + url.split('#').pop();
            var tParty = _lmWarnToast(
                '<div><img src="https://www.legendmod.ml/LMexpress/assets/icons/iconagario.png" style="float:left;width:100px;height:100px;">' +
                esc(window.Premadeletter22) + ' ' + esc(senderNick) + ' ' + esc(window.Premadeletter67) +
                '<br>' + _lmxE('lmx.ex.serverPartyMode') + ': ' + esc(String(window.MSGCOMMANDSA)) +
                '<button id="acceptServer" class="btn btn-block btn-info" style="margin-top:10px;border-color:darkblue;">' + esc(window.Premadeletter24) + '</button><br>' +
                '<button class="btn btn-sm btn-warning btn-spectate btn-nodo-hideall" style="width:100%;margin-top:-10px;">' + esc(window.Premadeletter25) + '</button></div>',
                '300px', { timeOut: 10000, extendedTimeOut: 10000, lmPrivate: 'invite' }
            );
            _lmAcceptServer(tParty, String(window.MSGCOMMANDSA).replace(/^#/, ''), null, serverPass);
            return;
        }

        if (!serverSip) {
            console.warn('[LM] Rejected server command without sip:', url);
            return;
        }

        var displayServer = _lmSipToken(serverSip);
        var displayMode   = serverMode || xT('lmx.ex.unknown');
        var displayPass   = serverPass || xT('lmx.ex.noPasswordLoaded');
        var detailsHtml =
            '<div><img src="https://www.legendmod.ml/LMexpress/assets/icons/iconagario.png" style="float:left;width:100px;height:100px;">' +
            esc(window.Premadeletter22) + ' ' + esc(senderNick) + ' ' + esc(window.Premadeletter67) +
            '<br>' + _lmxE('mhServer') + ': ' + esc(displayServer);

        if (serverRegion) {
            detailsHtml += '<br>' + _lmxE('roomMode') + ': ' + esc(displayMode) + '<br>' + _lmxE('pack.region') + ': ' + esc(String(serverRegion));
        }
        detailsHtml +=
            '<br>' + _lmxE('roomPass') + ': ' + esc(String(displayPass)) +
            '<button id="acceptServer" class="btn btn-block btn-info" style="margin-top:10px;border-color:darkblue;">' + esc(window.Premadeletter24) + '</button><br>' +
            '<button class="btn btn-sm btn-warning btn-spectate btn-nodo-hideall" style="width:100%;margin-top:-10px;">' + esc(window.Premadeletter25) + '</button></div>';

        var tServer = _lmWarnToast(detailsHtml, '300px', { timeOut: 10000, extendedTimeOut: 10000, lmPrivate: 'invite' });
        _lmAcceptServer(tServer, null, displayServer, serverPass);
    }

    function runMediaCommand(cmdType: number, senderNick: string, payload: string, senderPid?: number) {
        var legacyBody = '';
        if (cmdType === 13) {
            var imgUrl = _lmSafeChatImgUrl(payload);
            if (!imgUrl) return;
            legacyBody = '[img]' + imgUrl + '[/img]';
        } else if (cmdType === 14) {
            var ytRaw = String(payload || '').trim();
            var ytId = /^[A-Za-z0-9_-]{11}$/.test(ytRaw) ? ytRaw : _lmYoutubeId(ytRaw);
            if (!ytId) return;
            legacyBody = '[yt]' + ytId + '[/yt]';
        } else {
            return;
        }
        var appObj = window.application as (LmApplication & { _lmRenderingAgileMedia?: boolean }) | undefined;
        if (!appObj || typeof appObj.displayChatMessage !== 'function') return;
        var pid = senderPid != null ? senderPid : null;
        if (pid != null && typeof appObj.isChatUserMuted === 'function' && appObj.isChatUserMuted(pid)) return;
        if (typeof appObj.isChatNickMuted === 'function' && appObj.isChatNickMuted(pid, senderNick)) return;
        if (consumeMediaSeen('delta', senderNick, legacyBody)) return;
        markMediaSeen('agile', senderNick, legacyBody);
        var now = new Date().toTimeString().replace(/^(\d{2}:\d{2}).*/, '$1');
        appObj._lmRenderingAgileMedia = true;
        try {
            appObj.displayChatMessage(now, 101, pid, senderNick + ': ' + legacyBody, null, senderNick || null, true, false);
        } finally {
            appObj._lmRenderingAgileMedia = false;
        }
    }

    function receiveAgileCommand(cmdType: number, senderNick: string, payload?: string, senderPid?: number) {
        if (typeof window.lmReplayActive === 'function' && window.lmReplayActive()) return;
        var sender = String(senderNick || '');
        var data = String(payload || '');
        /* a muted chat user (by id or nick, as its chat lines, pictures, videos and drawings): none of
         * its commands, prompts or invites either */
        var pid = typeof senderPid === 'number' && senderPid > 0 ? senderPid : undefined;
        var appObj = window.application;
        if (appObj && pid !== undefined && typeof appObj.isChatUserMuted === 'function' && appObj.isChatUserMuted(pid)) return;
        if (appObj && typeof appObj.isChatNickMuted === 'function' && appObj.isChatNickMuted(pid === undefined ? null : pid, sender)) return;
        switch (cmdType) {
            case 1: runHelloNotice(sender); break;
            case 2: runTeam5Banner(); break;
            case 3: runNamePermPrompt(sender); break;
            case 4: runTrollPrompt(sender); break;
            case 5: runHideAllPrompt(sender); break;
            case 6: runReconnectPrompt(sender, false); break;
            case 7: runReconnectPrompt(sender, true); break;
            case 8: runTagInvite(sender, data); break;
            case 9: runUrlInvite(sender, data); break;
            case 10: runYoutubeInvite(sender, data); break;
            case 11: runDiscordInvite(sender, data); break;
            case 12: runServerInvite(sender, data); break;
            case 13:
            case 14: runMediaCommand(cmdType, sender, data, pid); break;
        }
    }

    /** Process incoming Legend Mod chat shortcodes ([url], [tag], [yut], [discord], [srv], Legend.Mod, [Dos*]).
     *  trusted: false = the line is not from the team (an AgarTool chat line, a replayed line);
     *  only explicit true from a known team input path permits team-only actions.
     *  @param {string} MSGCOMMANDS @param {string} MSGNICK
     *  @param {{ length: number, remove(): unknown } | null | undefined} MSGEL the line's jQuery element (jQuery is untyped) @param {boolean} [trusted] */
    function MsgCommands1(MSGCOMMANDS: string, MSGNICK: string, MSGEL: { length: number, remove(): unknown } | null | undefined, trusted?: boolean) {
        function _lmRemoveCmdMsg() {
            if (MSGEL && MSGEL.length) MSGEL.remove();
        }

        var invCmd = parseInvite(MSGCOMMANDS);
        if (invCmd) {
            if (trusted !== true) { _lmRemoveCmdMsg(); return; }
            if (String($('#nick').val() || '').includes(invCmd.tag) == false) _lmRemoveCmdMsg();
            receiveAgileCommand(invCmd.cmdType, MSGNICK, invCmd.payload);
        } else if (MSGCOMMANDS.includes('Legend.Mod&?player=')) {
            /* the Script commands (Team5, Hello, HideAll, NamePerm, dTroll2): team mates only, as
             * [Dos*]; a line not from the team (AgarTool, a replay) changed the team board and
             * asked to take a nick, hide everything or troll */
            /* the raw command line leaves the chat either way */
            if (trusted !== true) { _lmRemoveCmdMsg(); return; }
            window.playerMsg  =window.getParameterByName('player', MSGCOMMANDS);
            window.commandMsg = window.getParameterByName('com', MSGCOMMANDS);
            window.otherMsg   = window.getParameterByName('do', MSGCOMMANDS);
            _lmRemoveCmdMsg();

            if (window.commandMsg == 'Team5') {
                runTeam5Banner();
            } else if (window.commandMsg == 'Hello') {
                runHelloNotice(String(window.playerMsg || MSGNICK || ''));
            } else if (window.commandMsg == 'HideAll') {
                runHideAllPrompt(String(window.playerMsg || MSGNICK || ''));
            } else if (window.commandMsg == 'NamePerm') {
                runNamePermPrompt(String(window.playerMsg || MSGNICK || ''));
            } else if (window.commandMsg == 'dTroll2') {
                runTrollPrompt(String(window.playerMsg || MSGNICK || ''));
            }
        } else if (MSGCOMMANDS.includes('https://agar.io/sip=151.80.91.73:1511')) {
            /* R03: unauthenticated chat lines (even from teammates) never grant admin reconnect authority;
             * moderator reconnect notices require server-verified Agile opcode 47 (cmdType 6/7). */
            _lmRemoveCmdMsg();
            return;
        } else {
            var tacMatch = /^\[(DosAttack|DosFight|DosRun)\]([^,\[\]]+),([^,\[\]]+)\[\/\1\]$/.exec(String(MSGCOMMANDS || '').trim());
            if (tacMatch) {
                var tacTag = tacMatch[1]!;
                var item = tacTag === 'DosAttack' ? { tag: 'DosAttack', nickFlag: 'DosAttack', key: 'lmx.ex.cmdAttack', pingType: 9 }
                    : tacTag === 'DosFight' ? { tag: 'DosFight', nickFlag: 'DosFight', key: 'lmx.ex.cmdFight', pingType: 10 }
                    : { tag: 'DosRun', nickFlag: 'DosRun', key: 'lmx.ex.cmdRunFrom', pingType: 11 };
                if (String($('#nick').val() || '').includes(item.nickFlag) == false) _lmRemoveCmdMsg();
                /* team mates only (as Hello): a line not from the team (AgarTool, a replay) never draws or notifies */
                if (trusted !== true) return;
                var sxStr = tacMatch[2]!.trim(), syStr = tacMatch[3]!.trim();
                var rawCx = sxStr !== '' ? Number(sxStr) : NaN, rawCy = syStr !== '' ? Number(syStr) : NaN;
                if (!Number.isFinite(rawCx) || !Number.isFinite(rawCy)) return;
                var curSess = typeof window.lmSessionType === 'function' ? window.lmSessionType() : '';
                if (curSess === 'practice' || curSess === 'replay') return;
                var lmObj = window.legendmod;
                if (!lmObj || lmObj.mapOffsetFixed === false || !Number.isFinite(lmObj.mapOffsetX) || !Number.isFinite(lmObj.mapOffsetY)) return;
                var lx = rawCx - lmObj.mapOffsetX, ly = rawCy - lmObj.mapOffsetY;
                if (!Number.isFinite(lx) || !Number.isFinite(ly)) return;
                window.targetingLeadclientX = sxStr;
                window.targetingLeadclientY = syStr;
                window.targetingLeadX = lx;
                window.targetingLeadY = ly;
                var appObj = window.application;
                if (appObj && typeof appObj.addLmPing === 'function' && typeof lmObj.sendWaves === 'function' && Array.isArray(lmObj.Waves)) {
                    var pingColor = typeof appObj.lmPingColor === 'function' ? appObj.lmPingColor(item.pingType) : '#00e6ff';
                    if (lmObj.Waves.length > 30) lmObj.Waves.splice(0, lmObj.Waves.length - 30);
                    lmObj.sendWaves(lx, ly, pingColor, 1000, 'wave:' + String(MSGNICK || item.tag), false);
                    appObj.addLmPing(lx, ly, item.pingType, pingColor);
                }
                var sector = appObj && typeof appObj.calculateMapSector === 'function' ? appObj.calculateMapSector(lx, ly, true) : '';
                /* a function: a nick with $& or $$ was read as a replacement pattern ("$&x" was shown as "amp;x") */
                toastr.warning(_lmxE(item.key, ['\u0001', String(sector || '')]).replace('\u0001', function () { return '<b>' + esc(MSGNICK) + '</b>'; })).css('width', '210px');
            }
        }
    }

    function isLegendExpress() {
        return (window.messageone != '0' && window.messageone != '1') ? 'False' : 'True';
    }

    /** @template T @param {T} val @returns {T} */
    function MsgServCommandsreturner2<T>(val: T): T {
        return val;
    }

    /* Accept button of a server invite: take the sender's tag (pass) and join his party or server */
    /** @param {LmToastEl | null | undefined} toast toastr's jQuery result (untyped) @param {string | null} partyToken
     *  @param {string | null} serverToken @param {unknown} pass */
    function _lmAcceptServer(toast: LmToastEl | null | undefined, partyToken: string | null, serverToken: string | null, pass: unknown) {
        if (!toast || typeof toast.find !== 'function') return;
        bindAcceptance(toast, '#acceptServer', function () {
            if (pass) $('#clantag').val(pass).trigger('change');
            if (partyToken) {
                $('#party-token').val(partyToken);
                $('#join-party-btn-2').first().click();
            } else if (serverToken) {
                $('#server-token').val(serverToken);
                $('#server-join').first().click();
            }
        }, true);
    }

    /** @type {LmToastEl | null} */
    var joinAsk: LmToastEl | null = null;
    /* A join link of a chat line (linkify) was clicked: ask first in a toast, Accept joins through
     * _lmAcceptServer (the [srv] invite's join: #party-token + Join party, #server-token + Join server).
     * One question at a time; nothing while a replay plays. Returns whether it asked.
     * @param {unknown} text the link's text */
    function _lmJoinFromChat(text: unknown): boolean {
        var t = _lmChatLinkTarget(text);
        if (!t || t.kind === 'url') return false;
        if (typeof window.lmReplayActive === 'function' && window.lmReplayActive()) return false;
        if (joinAsk && window.toastr && typeof window.toastr.clear === 'function') window.toastr.clear(joinAsk, { force: true });
        var pass = t.kind === 'server' ? t.pass : '';
        var toast = _lmWarnToast(
            '<div>' + _lmxE(t.kind === 'party' ? 'lmx.ex.chatJoinParty' : 'lmx.ex.chatJoinServer') +
            '<br><b style="word-break:break-all;">' + esc(t.token) + '</b>' +
            (pass ? '<br>' + _lmxE('roomPass') + ': ' + esc(pass) : '') +
            '<button id="acceptServer" class="btn btn-block btn-info" style="margin-top:10px;border-color:darkblue;">' + esc(window.Premadeletter24) + '</button><br>' +
            '<button class="btn btn-sm btn-warning btn-spectate btn-nodo-hideall" style="width:100%;margin-top:-10px;">' + esc(window.Premadeletter25) + '</button></div>',
            '300px', { timeOut: 15000, extendedTimeOut: 15000, lmPrivate: t.kind === 'party' ? 'party' : 'server' }
        );
        if (!toast) return false;
        joinAsk = toast;
        _lmAcceptServer(toast, t.kind === 'party' ? t.token : null, t.kind === 'server' ? t.token : null, pass);
        return true;
    }

    /** The join link of the chat box or a chat popup that el is in, else null: the one test of the click
     * and key handlers here and of the game keys (input-handlers.js: a focused join link keeps Enter,
     * Space and Tab; any other link or button does not, #146 LM-B15-R1).
     * @param {EventTarget | null} el @returns {Element | null} */
    function _lmChatJoinTarget(el: EventTarget | null): Element | null {
        var node = el as Element | null;
        if (!node || typeof node.closest !== 'function') return null;
        var link = node.closest('a[data-lm-join]');
        return link && link.closest('#chat-box, #toast-container') ? link : null;
    }
    window.lmChatJoinTarget = _lmChatJoinTarget;
    /* one delegated listener for the join links of the chat box and the chat popups (no inline handler) */
    /** @param {MouseEvent} e */
    function onChatJoinClick(e: MouseEvent) {
        var link = _lmChatJoinTarget(e.target);
        if (!link) return;
        e.preventDefault();
        /* a mouse click leaves no focus on the link: Space and Enter go on splitting and opening the chat */
        if (e.detail > 0 && typeof (link as HTMLElement).blur === 'function') (link as HTMLElement).blur();
        _lmJoinFromChat(link.textContent);
    }
    /** @param {KeyboardEvent} e */
    function onChatJoinKeyDown(e: KeyboardEvent) {
        if (!e || e.repeat || e.defaultPrevented || (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar')) return;
        var link = _lmChatJoinTarget(e.target);
        if (!link) return;
        e.preventDefault();
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
        _lmJoinFromChat(link.textContent);
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('click', onChatJoinClick);
        document.addEventListener('keydown', onChatJoinKeyDown);
    }

    function MsgServCommandsreturner() {
        window.MSGCOMMANDS2 = String(window.MSGCOMMANDS || '');
        window.MSGCOMMANDS3 = window.MSGCOMMANDS2;
        if (typeof window.lmReplayActive === 'function' && window.lmReplayActive()) {
            return window.MSGCOMMANDS3;
        }
        var parsed = parseInvite(window.MSGCOMMANDS2);
        if (!parsed || parsed.tag !== 'srv') return window.MSGCOMMANDS3;
        window.MSGCOMMANDS2 = parsed.payload;
        runServerInvite(String(window.MSGNICK || ''), window.MSGCOMMANDS2);
        return window.MSGCOMMANDS3;
    }

    function Universalchatfix() {
        if (window.LMBotsEnabled && typeof window.LegendModServerConnect === 'function') {
            window.LegendModServerConnect();
        }
    }

    /** Watch #toast-container and #chat-box via MutationObserver for shortcode processing. */
    function initEmbedObserver() {
        if (window._lmEmbedObserverInit) return;
        window._lmEmbedObserverInit = true;

        /** @type {Element[]} */
        var chatPending: Element[] = [];
        /** @type {number | null} */
        var chatFlushTimer: number | null = null;
        /** @param {Element | null} el */
        function queueChatEl(el: Element | null) {
            if (el && chatPending.indexOf(el) === -1) chatPending.push(el);
        }
        function flushChatEmbeds() {
            chatFlushTimer = null;
            var list = chatPending;
            chatPending = [];
            for (var i = 0; i < list.length; i++) {
                var $el = $(list[i]);
                if (!$el.closest(document.documentElement).length) continue;
                var isToast = $el.is('.toast');
                var msgEl = $el.find('.message-text[data-lm-chat-source]').first();
                if (!msgEl.length || msgEl.attr('data-lm-done')) continue;
                var source = msgEl.attr('data-lm-chat-source');
                msgEl.attr('data-lm-done', '1');
                /* Do not interpret normal notifications, nicknames, historical or replayed chat. */
                if (source !== 'team' && source !== 'public') continue;
                if (typeof window.lmReplayActive === 'function' && window.lmReplayActive()) continue;
                window.MSGCOMMANDS = msgEl.text();
                window.MSGNICK = ($el.find('.message-nick').first().text() as string).replace(/: $/, '');
                if (!window.MSGCOMMANDS) continue;
                try { MsgCommands1(window.MSGCOMMANDS, window.MSGNICK, isToast ? $el : msgEl, source === 'team'); }
                catch (e) { console.warn('[LM] chat command failed:', e); }
            }
        }
        /* mutations: MutationRecords, or one record-like entry for an existing container */
        /** @param {ArrayLike<{ target: Node, addedNodes: ArrayLike<Node> }>} mutations @param {string} selector */
        function processChatEmbeds(mutations: ArrayLike<{ target: Node, addedNodes: ArrayLike<Node> }>, selector: string) {
            for (var i = 0; i < mutations.length; i++) {
                var m = mutations[i];
                var t = m.target && m.target.nodeType === 3 ? m.target.parentNode : m.target;
                if (t && t.nodeType === 1) queueChatEl(/** @type {Element} */ ((t) as Element).closest(selector));
                for (var j = 0; j < m.addedNodes.length; j++) {
                    /** @type {Node | null} */
                    var n: Node | null = m.addedNodes[j];
                    if (n && n.nodeType === 3) n = n.parentNode;
                    if (!n || n.nodeType !== 1) continue;
                    queueChatEl(/** @type {Element} */ ((n) as Element).closest(selector));
                    var inner = /** @type {Element} */ ((n) as Element).querySelectorAll(selector);
                    for (var q = 0; q < inner.length; q++) queueChatEl(inner[q]);
                }
            }
            if (chatPending.length && !chatFlushTimer) chatFlushTimer = setTimeout(flushChatEmbeds, 50);
        }

        function disposeRemovedNodes(mutations: ArrayLike<{ removedNodes?: ArrayLike<Node> }>) {
            var appObj = window.application;
            if (!appObj || typeof appObj._lmDisposeChatMedia !== 'function') return;
            for (var i = 0; i < mutations.length; i++) {
                var rem = mutations[i] && mutations[i]!.removedNodes;
                if (!rem || !rem.length) continue;
                for (var j = 0; j < rem.length; j++) {
                    var rn = rem[j];
                    if (rn && rn.nodeType === 1) appObj._lmDisposeChatMedia(rn);
                }
            }
        }

        var toastObs = new MutationObserver(function (mutations) {
            disposeRemovedNodes(mutations);
            processChatEmbeds(mutations, '.toast.toast-success');
        });
        /** @type {HTMLElement | null} */
        var observedToastEl: HTMLElement | null = null;
        var attachToastObs = function () {
            var el = document.getElementById('toast-container');
            if (el && el !== observedToastEl) {
                observedToastEl = el;
                toastObs.disconnect();
                toastObs.observe(el, { childList: true, subtree: true });
                processChatEmbeds([{ target: el, addedNodes: el.children }], '.toast.toast-success');
            }
        };
        var startBodyAndChatObs = function () {
            attachToastObs();
            if (document.body) {
                new MutationObserver(attachToastObs).observe(document.body, { childList: true, subtree: false });
            }
            var chatBoxEl = document.getElementById('chat-box');
            if (chatBoxEl) {
                new MutationObserver(function (mutations) {
                    disposeRemovedNodes(mutations);
                    processChatEmbeds(mutations, '.message');
                }).observe(chatBoxEl, { childList: true, subtree: true, characterData: true });
            }
        };
        if (document.body) {
            startBodyAndChatObs();
        } else if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
            document.addEventListener('DOMContentLoaded', startBodyAndChatObs, { once: true });
        }
    }

    LM.chat.youtubeId          = _lmYoutubeId;
    LM.chat.hostIs             = _lmHostIs;
    LM.chat.safeChatUrl        = _lmSafeChatUrl;
    LM.chat.safeChatImgUrl     = _lmSafeChatImgUrl;
    LM.chat.markAgileMediaSeen = function (nick: string, body: string) { markMediaSeen('delta', nick, body); };
    LM.chat.consumeAgileMediaSeen = function (nick: string, body: string) { return consumeMediaSeen('agile', nick, body); };
    LM.chat.resetMediaSeen = resetMediaSeen;
    LM.chat.linkify            = _lmChatLinkify;
    LM.chat.linkTarget         = _lmChatLinkTarget;
    LM.chat.joinFromChat       = _lmJoinFromChat;
    LM.chat.handleCommand        = MsgCommands1;
    LM.chat.receiveAgileCommand  = receiveAgileCommand;
    LM.chat.parseInvite          = parseInvite;
    LM.chat.isLegacyProtocolMessage = isLegacyProtocolMessage;
    LM.chat.isLegendExpress    = isLegendExpress;
    LM.chat.parseServerCommand = MsgServCommandsreturner;
    LM.chat.universalChatFix   = Universalchatfix;
    LM.chat.initEmbedObserver  = initEmbedObserver;

    /* the old window names of the same functions: public names older scripts and addons call (#266
     * FX-CHAT-08: kept as thin aliases; LM.chat is the owner, Legend Mod's own code calls it) */
    if (typeof window._lmYoutubeId !== 'function')           window._lmYoutubeId           = _lmYoutubeId;
    if (typeof window._lmHostIs !== 'function')              window._lmHostIs              = _lmHostIs;
    if (typeof window._lmSafeChatUrl !== 'function')         window._lmSafeChatUrl         = _lmSafeChatUrl;
    if (typeof window.MsgCommands1 !== 'function')           window.MsgCommands1           = MsgCommands1;
    if (typeof window.isLegendExpress !== 'function')        window.isLegendExpress        = isLegendExpress;
    if (typeof window.MsgServCommandsreturner2 !== 'function') window.MsgServCommandsreturner2 = MsgServCommandsreturner2;
    if (typeof window.MsgServCommandsreturner !== 'function')  window.MsgServCommandsreturner  = MsgServCommandsreturner;
    if (typeof window.Universalchatfix !== 'function')       window.Universalchatfix       = Universalchatfix;
})();
