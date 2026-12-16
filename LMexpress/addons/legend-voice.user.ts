// ==UserScript==
// @name         Legend Voice
// @namespace    https://www.legendmod.ml/voice/
// @version      2.0
// @description  Legend Voice inside agar.io for players without Legend Mod: voice rooms with other players and with Legend Mod players. Microphone off until you turn it on.
// @homepage     https://www.legendmod.ml/voice/
// @author       Jimboy3100
// @license      MIT
// @icon         https://jimboy3100.github.io/LMexpress/assets/icons/CropedImage128.gif
// @match        https://agar.io/*
// @updateURL    https://jimboy3100.github.io/LMexpress/addons/legend-voice.user.js
// @downloadURL  https://jimboy3100.github.io/LMexpress/addons/legend-voice.user.js
// @run-at       document-start
// @noframes
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @sandbox      JavaScript
// @inject-into  page
// ==/UserScript==

/*MIT License

Copyright (c) [2026] [The Legend Mod]

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/

/* #246: Legend Voice inside the agar.io page, for players without Legend Mod (it replaces the talky.io rooms of
 * "Agario Voice Chat Rooms", Greasy Fork 31353). A small button opens a panel; the panel is the standalone page's
 * controls (the vp-* ids of voice/index.html) and its script is the page's own adapter, lib/lm-voice-page.js, on the
 * shared core LMexpress/modules/voice/voice-core.js: one voice implementation, the same relay (opcode 9 room,
 * opcode 48 voice) and rooms as Legend Mod's in-game voice. Nothing is loaded before the first press of the button.
 * The room is Legend Mod's: (server token, clan tag, party code), so players of Legend Mod and of this script on the
 * same server, clan tag and party hear each other. The server token and the party come from the address of agar.io's
 * game socket: window.WebSocket is wrapped only to read the URL it is opened with (every argument goes through as it
 * is; no message, send or event of the socket is touched), and the token is made by Legend Mod's own server codec
 * (app-server-session.js lm-server-codec with runtime-globals.js's region packing, read by address like the tests
 * read them). A new game socket (another server or party) joins the new room. Without a socket address the party
 * of the page address (agar.io/#CODE) is used, with "agar.io" as the server part. A typed room name or server token
 * replaces the server part. On a page with Legend Mod (which has its own voice) it does nothing. */
(function () {
    'use strict';
    var HOST = 'https://www.legendmod.ml/';
    // in load order: the translations (site.voice texts), the room codec, the shared core, the page adapter
    var SCRIPTS = ['lib/lm-i18n.js', 'LMexpress/engine/core/protocols/ppv7.js', 'LMexpress/modules/voice/voice-core.js', 'lib/lm-voice-page.js'];
    // the room's server part when no room name or server token is entered: every userscript player of one party
    // (and clan tag) meets there
    var DEFAULT_ROOM = 'agar.io';
    // the name the page adapter saves at a join (lib/lm-voice-page.ts NICK_KEY)
    var NICK_KEY = 'lmVoicePageNick';
    var ROOT_ID = 'lm-voice-us';
    var BUTTON_ID = 'lm-voice-us-btn';
    // the bounded watch: 200 checks of 1.5 s (5 minutes) put the button back if the page takes it out
    var MAX_CHECKS = 200;
    var CHECK_MS = 1500;

    // agar.io's party address is agar.io/#CODE; the code as Legend Mod sends it (upper case)
    function partyFromHash(hash: string): string {
        var m = /^#([A-Za-z0-9]{4,8})$/.exec(hash || '');
        return m && m[1] ? m[1].toUpperCase() : '';
    }
    // the typed room name or server token, else the game server's token, else the shared default
    function roomServer(typed: string, token?: string): string {
        var s = String(typed || '').trim().slice(0, 120);
        return s || String(token || '').slice(0, 255) || DEFAULT_ROOM;
    }
    // agar.io's game servers (not this script's relay socket or any other)
    function gameSocketUrl(url: string): boolean {
        return /^wss?:\/\/[^/?#]*(?:\.agar\.io|agario\.miniclippt\.com)(?::\d+)?(?:[/?#]|$)/i.test(url);
    }
    // the party as Legend Mod reads it from the game socket's address (application.createServerToken)
    function partyFromSocket(url: string): string {
        var m = /party_id=([A-Z0-9]{6})/.exec(url);
        return m && m[1] ? m[1] : '';
    }
    // Legend Mod's own server codec, cut out of its two scripts by the markers the tests use (no second copy)
    var CODEC_FILES = ['LMexpress/engine/core/boot/runtime-globals.js', 'LMexpress/engine/core/app/app-server-session.js'];
    function codecSource(runtimeGlobals: string, serverSession: string): string {
        var ra = runtimeGlobals.indexOf('const ranges');
        var aw = runtimeGlobals.indexOf('const awsRegions');
        var rb = aw < 0 ? -1 : runtimeGlobals.indexOf('];', aw);
        var ca = serverSession.indexOf('/* lm-server-codec:begin */');
        var cb = ca < 0 ? -1 : serverSession.indexOf('/* lm-server-codec:end */', ca);
        if (ra < 0 || rb < ra || cb < ca) return '';
        return runtimeGlobals.slice(ra, rb + 2) + '\n' + serverSession.slice(ca, cb);
    }
    type Derive = (ws: string, isRoomUrl: undefined) => { text: string | null | undefined };
    function makeDerive(src: string): Derive | null {
        if (!src) return null;
        try {
            var fn = new Function(src + '\nreturn deriveServerIdentity;')() as unknown;
            return typeof fn === 'function' ? fn as Derive : null;
        } catch (_) { return null; }
    }
    // window.WebSocket wrapped only to read the URL each socket is opened with: the same constructor, prototype,
    // constants and instanceof (a Proxy), every argument passed through unchanged; nothing of a socket is touched
    function wrapSocket(win: { WebSocket: typeof WebSocket }, onUrl: (url: string) => void): typeof WebSocket {
        var Native = win.WebSocket;
        var wrapped = new Proxy(Native, {
            construct: function (target, args, newTarget) {
                try { onUrl(String(args[0])); } catch (_) { }
                return Reflect.construct(target, args, newTarget) as object;
            }
        });
        win.WebSocket = wrapped;
        return wrapped;
    }

    if (typeof module === 'object' && module && module.exports) {
        module.exports = { HOST: HOST, SCRIPTS: SCRIPTS, DEFAULT_ROOM: DEFAULT_ROOM, CODEC_FILES: CODEC_FILES, partyFromHash: partyFromHash,
            roomServer: roomServer, gameSocketUrl: gameSocketUrl, partyFromSocket: partyFromSocket, codecSource: codecSource,
            makeDerive: makeDerive, wrapSocket: wrapSocket };
        return;
    }
    if (location.host !== 'agar.io') return;

    // the game socket's address (the last one opened), the token made of it, and the server part of the room joined
    var gameUrl = '';
    var derive: Derive | null = null;
    var joinedServer = '';
    var joinedParty = '';
    // the page's own window (the userscript manager may run this script in a sandbox with its own window object)
    var pageWin = (typeof unsafeWindow !== 'undefined' && unsafeWindow ? unsafeWindow : window) as unknown as Window;
    var NativeSocket = pageWin.WebSocket;
    var socketProxy = wrapSocket(pageWin as unknown as { WebSocket: typeof WebSocket }, function (url) {
        if (!gameSocketUrl(url)) return;
        gameUrl = url;
        followServer();
    });
    function serverToken(): string {
        if (!derive || !gameUrl) return '';
        try { return String(derive(gameUrl, undefined).text || ''); } catch (_) { return ''; }
    }
    function loadCodec(): void {
        Promise.all(CODEC_FILES.map(function (f) {
            return fetch(HOST + f, { credentials: 'omit' }).then(function (r) { return r.ok ? r.text() : ''; });
        })).then(function (t) {
            derive = makeDerive(codecSource(t[0] || '', t[1] || ''));
            followServer();
        }, function () { });
    }

    // Legend Mod on this page (its loader or its key handler marks the page): it has its own voice
    function legendModPage(): boolean {
        var de = document.documentElement;
        return !!(pageWin.legendmod || document.getElementById('server-token') ||
            (de && (de.hasAttribute('data-lm-loader') || de.hasAttribute('data-lm-hotkeys'))));
    }

    // the button's place and look win over the game page's own button styles (!important)
    var CSS = '#' + BUTTON_ID + '{position:fixed!important;left:8px!important;top:50%!important;z-index:2147483000!important;' +
        'display:block!important;visibility:visible!important;opacity:1!important;width:34px!important;height:34px!important;' +
        'margin:-17px 0 0 0!important;border:1px solid rgba(255,255,255,.25);border-radius:50%;background:rgba(124,58,237,.9);color:#fff;' +
        'cursor:pointer;padding:0!important;line-height:0;box-shadow:0 2px 6px rgba(0,0,0,.4)}' +
        '#' + BUTTON_ID + ' svg{display:inline-block!important;width:16px;height:16px;vertical-align:middle}' +
        '#' + ROOT_ID + '{position:fixed;left:50px;top:50%;transform:translateY(-50%);z-index:2147483000;width:270px;max-height:80vh;' +
        'overflow:auto;padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,.15);background:rgba(20,23,31,.94);color:#e7eaf0;' +
        'font:13px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.5);text-align:left}' +
        '#' + ROOT_ID + '[hidden]{display:none}' +
        '#' + ROOT_ID + ' *{box-sizing:border-box}' +
        '#' + ROOT_ID + ' h3{margin:0 0 6px;font-size:14px;color:#a78bfa}' +
        '#' + ROOT_ID + ' fieldset{border:0;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:5px}' +
        '#' + ROOT_ID + ' input[type=text]{width:100%;padding:4px 6px;border-radius:6px;border:1px solid #343b4d;background:#0f1218;color:#e7eaf0;font:inherit}' +
        '#' + ROOT_ID + ' .row{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;align-items:center}' +
        '#' + ROOT_ID + ' button{padding:4px 8px;border-radius:6px;border:1px solid #343b4d;background:#1d2230;color:#e7eaf0;cursor:pointer;font:inherit}' +
        '#' + ROOT_ID + ' button:disabled{opacity:.45;cursor:default}' +
        '#' + ROOT_ID + ' button.primary{background:#7c3aed;border-color:#7c3aed;color:#fff}' +
        '#' + ROOT_ID + ' button[aria-pressed=true]{outline:2px solid #a78bfa}' +
        '#' + ROOT_ID + ' #vp-unlock:disabled{display:none}' +
        '#' + ROOT_ID + ' label.vol{display:flex;gap:6px;align-items:center;margin-top:6px}' +
        '#' + ROOT_ID + ' label.vol input{flex:1}' +
        '#' + ROOT_ID + ' #vp-status{margin:6px 0 0;font-weight:600}' +
        '#' + ROOT_ID + ' #vp-error{margin:2px 0 0;color:#ff8a80;min-height:0}' +
        '#' + ROOT_ID + ' #vp-privacy{margin:2px 0 0;color:#a3acbd;font-size:12px}' +
        '#' + ROOT_ID + ' ul{list-style:none;margin:4px 0 0;padding:0}' +
        '#' + ROOT_ID + ' li{display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding:3px 0;border-bottom:1px solid #343b4d}' +
        '#' + ROOT_ID + ' .vp-nick{font-weight:600}' +
        '#' + ROOT_ID + ' .vp-nick::before{content:"\\25CF";color:#5b6475;margin-right:5px}' +
        '#' + ROOT_ID + ' li.vp-speaking .vp-nick,#' + ROOT_ID + ' li.vp-speaking .vp-nick::before{color:#7ddc8f}' +
        '#' + ROOT_ID + ' .vp-mode{color:#a3acbd;font-size:12px;flex:1}' +
        '#' + ROOT_ID + ' .vp-peer-volume{width:70px}' +
        '#' + ROOT_ID + ' .err{color:#ff8a80}';

    // The page's controls with the page's ids and texts (data-i18n: translated once lib/lm-i18n.js has the language)
    var HTML = '<h3 data-i18n="site.voice.title">Legend Voice</h3>' +
        '<form id="vp-form" data-listen-on-join data-embedded autocomplete="off">' +
        '<fieldset id="vp-room">' +
        '<input id="vp-nick" type="text" maxlength="24" placeholder="Your name" data-i18n-placeholder="site.voice.nick">' +
        '<input id="vp-party" type="text" maxlength="16" placeholder="Party code" data-i18n-placeholder="site.voice.party">' +
        '<input id="vp-tag" type="text" maxlength="16" placeholder="Clan tag" data-i18n-placeholder="site.voice.tag">' +
        '<input id="lmvu-room" type="text" maxlength="120" placeholder="Room name or server token" data-i18n-placeholder="site.voice.room">' +
        '<input id="vp-server" type="hidden">' +
        '</fieldset>' +
        // Join stays off until the page adapter has bound it (its first render turns it on)
        '<div class="row"><button id="vp-join" class="primary" type="submit" data-i18n="site.voice.join" disabled>Join room</button>' +
        '<button id="vp-leave-room" type="button" data-i18n="site.voice.leaveRoom" disabled>Leave room</button></div>' +
        '</form>' +
        '<p id="vp-status" role="status" aria-live="polite"></p>' +
        '<p id="vp-privacy"></p>' +
        '<div class="row"><button id="vp-listen" type="button" data-i18n="site.voice.listen" disabled>Listen</button>' +
        '<button id="vp-mic" type="button" aria-pressed="false" data-i18n="site.voice.micOn" disabled>Turn microphone on</button>' +
        '<button id="vp-deafen" type="button" aria-pressed="false" data-i18n="site.voice.deafen" disabled>Mute all sound</button>' +
        '<button id="vp-unlock" type="button" data-i18n="site.voice.unlockAudio" disabled>Enable audio playback</button></div>' +
        '<label class="vol"><span data-i18n="site.voice.speakerVolume">Speaker volume</span><input id="vp-volume" type="range" min="0" max="100" value="100"></label>' +
        '<p id="vp-error" role="alert"></p>' +
        '<h3><span data-i18n="site.voice.people">People</span> (<span id="vp-count">0</span>)</h3>' +
        '<ul id="vp-people"></ul>';

    var btn: HTMLButtonElement | null = null;
    var root: HTMLElement | null = null;
    var style: HTMLStyleElement | null = null;
    // V246-R23/R25: one ordered loader: the next script to load (a failed one is tried again at the next open), the
    // load running, and its generation (retiring the panel ends a load in flight: its late onload loads nothing more)
    var nextScript = 0;
    var loading = false;
    var loadGen = 0;
    var retired = false;

    function byId<T extends HTMLElement>(id: string): T | null {
        return document.getElementById(id) as T | null;
    }
    function inRoom(): boolean {
        var leave = byId<HTMLButtonElement>('vp-leave-room');
        return !!leave && !leave.disabled;
    }
    // the page adapter (lib/lm-voice-page.js) has bound the panel's controls
    function adapterReady(): boolean {
        return !!pageWin._lmVoicePage;
    }

    // the room fields before the page adapter reads them (this listener is added before the adapter's); the form is
    // never sent as a page request. V246-R23/R25: before the adapter is ready, or on a Legend Mod page, a submit does
    // nothing (Join is shown off until then)
    function fillRoom(e: Event): void {
        e.preventDefault();
        if (!adapterReady() || legendModPage()) {
            e.stopImmediatePropagation();
            if (legendModPage()) retire();
            return;
        }
        var server = byId<HTMLInputElement>('vp-server');
        if (server) server.value = joinedServer = wantedServer();
        var party = byId<HTMLInputElement>('vp-party');
        if (party) party.value = joinedParty = party.value.trim().toUpperCase();
    }
    function wantedServer(): string {
        var typed = byId<HTMLInputElement>('lmvu-room');
        return roomServer(typed ? typed.value : '', serverToken());
    }

    // A new game socket (another server, or a party joined or left) or the codec just loaded: the panel takes the
    // party of the socket's address, and a room joined for the old server or party is left for the new one
    // (listening; the microphone off until pressed again). Nothing on a Legend Mod page.
    function followServer(): void {
        if (!root || !gameUrl || legendModPage()) return;
        var p = byId<HTMLInputElement>('vp-party');
        if (p) p.value = partyFromSocket(gameUrl);
        var f = byId<HTMLFormElement>('vp-form');
        if (f && inRoom() && (wantedServer() !== joinedServer || (p ? p.value : '') !== joinedParty)) {
            f.dispatchEvent(new Event('submit', { cancelable: true }));
        }
    }

    // Keys typed in the panel stay in the panel (agar.io splits, ejects and zooms on the window's keys and wheel)
    function keepEvents(el: HTMLElement): void {
        ['keydown', 'keyup', 'keypress', 'wheel'].forEach(function (type) {
            el.addEventListener(type, function (e: Event) { e.stopPropagation(); });
        });
    }

    function showError(text: string): void {
        var err = byId('vp-error');
        if (err) err.textContent = text;
    }

    function loadScripts(gen: number): void {
        if (gen !== loadGen || retired) return;
        if (nextScript >= SCRIPTS.length) {
            loading = false;
            // V246-R23: every script ran but the adapter did not start (an older or broken copy): said, not hidden
            // i18n-ok: the language files may be what failed
            if (!adapterReady()) showError('Legend Voice could not be started. Reload the page to try again.');
            return;
        }
        var s = document.createElement('script');
        s.src = HOST + SCRIPTS[nextScript];
        s.charset = 'utf-8';
        s.async = false;
        if (nextScript === 0) s.setAttribute('data-areas', 'site-voice');
        s.onload = function () {
            if (gen !== loadGen) return;
            nextScript++;
            loadScripts(gen);
        };
        s.onerror = function () {
            if (gen !== loadGen) return;
            loading = false;
            if (s.parentNode) s.parentNode.removeChild(s);
            // i18n-ok: the language files may be the part that did not load
            showError('Legend Voice could not be loaded. Press the voice button again to retry.');
        };
        (document.head || document.documentElement).appendChild(s);
    }

    // the button's and the panel's look, once (again if the page took it out)
    function ensureStyle(): void {
        if (style && style.isConnected) return;
        style = document.createElement('style');
        style.textContent = CSS;
        (document.head || document.documentElement).appendChild(style);
    }

    function buildPanel(): HTMLElement {
        ensureStyle();
        var el = document.createElement('div');
        el.id = ROOT_ID;
        el.hidden = true;
        el.innerHTML = HTML;
        document.body.appendChild(el);
        keepEvents(el);
        var party = byId<HTMLInputElement>('vp-party');
        if (party) party.value = gameUrl ? partyFromSocket(gameUrl) : partyFromHash(location.hash);
        // the first time: the name the player typed in agar.io (later the adapter fills the name saved at a join)
        var saved = '';
        try { saved = localStorage.getItem(NICK_KEY) || ''; } catch (_) { }
        var gameNick = byId<HTMLInputElement>('nick');
        var nick = byId<HTMLInputElement>('vp-nick');
        if (!saved && gameNick && nick && gameNick.value) nick.value = gameNick.value.slice(0, 24);
        var form = byId<HTMLFormElement>('vp-form');
        if (form) form.addEventListener('submit', fillRoom);
        window.addEventListener('hashchange', onHash);
        return el;
    }

    // no game socket seen yet (the script started late): the party of the page address, followed as it changes
    function onHash(): void {
        if (gameUrl || retired) return;
        var code = partyFromHash(location.hash);
        var p = byId<HTMLInputElement>('vp-party');
        if (!p || p.value === code) return;
        p.value = code;
        var f = byId<HTMLFormElement>('vp-form');
        if (f && inRoom()) f.dispatchEvent(new Event('submit', { cancelable: true }));
    }

    function openPanel(show?: boolean): void {
        if (retired) return;
        if (legendModPage()) { retire(); return; }
        if (!root || !root.isConnected) {
            if (root) root.remove();
            root = buildPanel();
            if (!adapterReady() && nextScript === 0 && !loading) loadCodec();
        }
        // V246-R23: a load that failed (or never started) is tried from the script that failed
        if (!loading && nextScript < SCRIPTS.length) {
            loading = true;
            showError('');
            loadScripts(++loadGen);
        }
        root.hidden = show === true ? false : !root.hidden;
    }

    function mount(): void {
        if (retired || !document.body || legendModPage()) return;
        ensureStyle();
        if (btn && btn.isConnected) return;
        var old = document.getElementById(BUTTON_ID);
        if (old) old.remove();
        var b = document.createElement('button');
        b.type = 'button';
        b.id = BUTTON_ID;
        // a microphone (drawn, no icon font on agar.io)
        b.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
            '<path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg>';
        // i18n-ok: a userscript on agar.io has no language files before the panel loads them (the product name)
        b.title = 'Legend Voice';
        b.setAttribute('aria-label', 'Legend Voice'); // i18n-ok: as above
        b.addEventListener('click', function (e: Event) {
            e.preventDefault();
            e.stopPropagation();
            openPanel();
            b.blur();
        });
        document.body.appendChild(b);
        btn = b;
    }

    // V246-R25: Legend Mod found on the page (it has its own voice): the room left, the adapter disposed (its
    // listeners and any later connection), a load in flight ended, the button, panel and style removed and the
    // WebSocket constructor given back when nothing wrapped it after this script. Once; nothing runs afterwards.
    function retire(): void {
        if (retired) return;
        retired = true;
        loadGen++;
        loading = false;
        var api = pageWin._lmVoicePage;
        if (api && typeof api.dispose === 'function') { try { api.dispose(); } catch (_) { } }
        window.removeEventListener('hashchange', onHash);
        if (root) { root.remove(); root = null; }
        if (btn) { btn.remove(); btn = null; }
        if (style) { style.remove(); style = null; }
        if (pageWin.WebSocket === socketProxy) pageWin.WebSocket = NativeSocket;
        gameUrl = '';
        if (timer) { clearInterval(timer); timer = null; }
    }

    // a second way to open the panel: the userscript manager's menu
    if (typeof GM_registerMenuCommand === 'function') {
        // i18n-ok: the userscript manager's menu, before any language file
        try { GM_registerMenuCommand('Open Legend Voice', function () { if (!document.body) return; mount(); openPanel(true); }); } catch (_) { }
    }

    // Bounded watch (MAX_CHECKS x CHECK_MS): the button is put back when the game page takes it (or its style) out, and
    // a Legend Mod that starts later retires everything. Opening the panel and joining check for Legend Mod too.
    var checks = 0;
    var timer: ReturnType<typeof setInterval> | null = setInterval(function () {
        checks++;
        if (legendModPage()) { retire(); return; }
        mount();
        if (checks >= MAX_CHECKS && timer) { clearInterval(timer); timer = null; }
    }, CHECK_MS);
    mount();
})();
declare var module: { exports: unknown } | undefined;
