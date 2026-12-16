// ==UserScript==
// @name         Legend Voice
// @namespace    https://www.legendmod.ml/voice/
// @version      3.0
// @description  Legend Voice inside agar.io for players without Legend Mod: a speaker and a microphone button at the bottom right, in the same voice rooms as Legend Mod players. Microphone off until you turn it on.
// @homepage     https://www.legendmod.ml/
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
 * "Agario Voice Chat Rooms", Greasy Fork 31353). Two round buttons at the bottom right, nothing else: the speaker (on
 * by default: joined to the voice room and hearing the others; off: all sound muted, and the room left while the
 * microphone is off too) and the microphone (off by default; the browser asks for the permission at its first press).
 * The voice is the adapter lib/lm-voice-page.js on the shared core LMexpress/modules/voice/voice-core.js, driven
 * through its window._lmVoicePage calls (join, leave, setMic, setDeafened, state, watch): one voice implementation,
 * the same relay (opcode 9 room, opcode 48 voice) and rooms as Legend Mod's in-game voice. The first click on the page
 * unlocks the audio playback (the adapter's pointerdown).
 * The room is Legend Mod's (server token, party code), with no clan tag, so players of Legend Mod and of this script on
 * the same server and party hear each other. The server token and the party come from the address of agar.io's
 * game socket: window.WebSocket is wrapped only to read the URL it is opened with (every argument goes through as it
 * is; no message, send or event of the socket is touched), and the token is made by Legend Mod's own server codec
 * (app-server-session.js lm-server-codec with runtime-globals.js's region packing, read by address like the tests
 * read them); without the codec the server part is DEFAULT_ROOM. A new game socket (another server or party) joins the
 * new room with the same buttons. On a page with Legend Mod (which has its own voice) it does nothing. */
(function () {
    'use strict';
    var HOST = 'https://www.legendmod.ml/';
    // in load order: the translations (site.voice texts), the room codec, the shared core, the adapter
    var SCRIPTS = ['lib/lm-i18n.js', 'LMexpress/engine/core/protocols/ppv7.js', 'LMexpress/modules/voice/voice-core.js', 'lib/lm-voice-page.js'];
    // the room's server part when Legend Mod's codec is not available: every userscript player of one party meets there
    var DEFAULT_ROOM = 'agar.io';
    // the name saved by the adapter at a join (lib/lm-voice-page.ts NICK_KEY)
    var NICK_KEY = 'lmVoicePageNick';
    var ROOT_ID = 'lm-voice-us';
    var SPEAKER_ID = 'lm-voice-us-speaker';
    var MIC_ID = 'lm-voice-us-mic';
    // the bounded watch: 200 checks of 1.5 s (5 minutes) put the buttons back if the page takes them out
    var MAX_CHECKS = 200;
    var CHECK_MS = 1500;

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
        module.exports = { HOST: HOST, SCRIPTS: SCRIPTS, DEFAULT_ROOM: DEFAULT_ROOM, CODEC_FILES: CODEC_FILES,
            roomServer: roomServer, gameSocketUrl: gameSocketUrl, partyFromSocket: partyFromSocket, codecSource: codecSource,
            makeDerive: makeDerive, wrapSocket: wrapSocket };
        return;
    }
    if (location.host !== 'agar.io') return;

    // the game socket's address (the last one opened), the token made of it, and the room joined
    var gameUrl = '';
    var derive: Derive | null = null;
    var codecDone = false;
    var joinedServer = '';
    var joinedParty = '';
    // the player's choices: the speaker on, the microphone off
    var speakerOn = true;
    var micOn = false;
    // the page's own window (the userscript manager may run this script in a sandbox with its own window object)
    var pageWin = (typeof unsafeWindow !== 'undefined' && unsafeWindow ? unsafeWindow : window) as unknown as Window;
    var NativeSocket = pageWin.WebSocket;
    var socketProxy = wrapSocket(pageWin as unknown as { WebSocket: typeof WebSocket }, function (url) {
        if (!gameSocketUrl(url)) return;
        gameUrl = url;
        follow();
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
            codecDone = true;
            follow();
        }, function () { codecDone = true; follow(); });
    }

    // Legend Mod on this page (its loader or its key handler marks the page): it has its own voice
    function legendModPage(): boolean {
        var de = document.documentElement;
        return !!(pageWin.legendmod || document.getElementById('server-token') ||
            (de && (de.hasAttribute('data-lm-loader') || de.hasAttribute('data-lm-hotkeys'))));
    }

    // the adapter's calls, once lib/lm-voice-page.js has started (an older cached copy without them counts as none)
    function api(): NonNullable<Window['_lmVoicePage']> | null {
        var a = pageWin._lmVoicePage;
        return a && typeof a.join === 'function' ? a : null;
    }
    // the name typed in agar.io, else the one saved at the last join
    function nickName(): string {
        var game = document.getElementById('nick') as HTMLInputElement | null;
        var n = game && game.value ? game.value.trim() : '';
        if (!n) { try { n = localStorage.getItem(NICK_KEY) || ''; } catch (_) { } }
        // i18n-ok: a nick sent to the voice room, not a text of this page
        return (n || 'Unnamed').slice(0, 24);
    }

    // The voice as the two buttons want it: in the room of the game socket while the speaker or the microphone is on
    // (a new server or party joins the new room), the speaker muted while it is off, the microphone as chosen; the room
    // left when both are off. Waits for the game socket and the codec (a few seconds at most).
    var following = false;
    function follow(): void {
        var a = api();
        if (retired || !a || legendModPage()) return;
        if (!speakerOn && !micOn) {
            if (a.state().inRoom) a.leave();
            joinedServer = joinedParty = '';
            return;
        }
        if (!gameUrl || !codecDone) return;
        var server = roomServer('', serverToken());
        var party = partyFromSocket(gameUrl);
        following = true;
        try {
            if (!a.state().inRoom || server !== joinedServer || party !== joinedParty) {
                joinedServer = server;
                joinedParty = party;
                a.join(server, party, nickName());
            }
            a.setDeafened(!speakerOn);
            a.setMic(micOn);
        } finally { following = false; }
        render();
    }

    // the buttons' titles: the site.voice texts once lib/lm-i18n.js has them, else these
    // i18n-ok: the English of site.voice.deafen, undeafen, micOn, micOff (before the language files load)
    var EN: Record<string, string> = { deafen: 'Mute all sound', undeafen: 'Unmute all sound', micOn: 'Turn microphone on', micOff: 'Turn microphone off' };
    function text(key: string): string {
        var full = 'site.voice.' + key;
        var tr = (pageWin as unknown as { lmT?: (key: string) => string }).lmT;
        var v = typeof tr === 'function' ? tr(full) : '';
        return v && v !== full ? v : EN[key] || key;
    }
    function setLook(b: HTMLElement | null, on: boolean, title: string): void {
        if (!b) return;
        if (b.getAttribute('aria-pressed') !== String(on)) b.setAttribute('aria-pressed', String(on));
        if (b.title !== title) { b.title = title; b.setAttribute('aria-label', title); }
    }
    // the buttons show the adapter's state (a refused microphone is shown off) and the voice status or error
    function render(): void {
        var a = api();
        var st = a ? a.state() : null;
        // a microphone the browser refused (or that failed) in the room: shown off; not while follow() moves rooms
        if (st && micOn && !following && st.inRoom && !st.mic) micOn = false;
        var note = st ? (st.error || (st.inRoom ? st.status : '')) : loadError;
        setLook(document.getElementById(SPEAKER_ID), speakerOn, text(speakerOn ? 'deafen' : 'undeafen') + (note ? '\n' + note : ''));
        setLook(document.getElementById(MIC_ID), micOn, text(micOn ? 'micOff' : 'micOn'));
    }

    function toggleSpeaker(): void {
        speakerOn = !speakerOn;
        follow();
        render();
    }
    function toggleMic(): void {
        micOn = !micOn;
        follow();
        render();
    }

    // the buttons' place and look win over the game page's own button styles (!important); a line crosses the icon out
    // while off
    var CSS = '#' + ROOT_ID + '{position:fixed!important;right:10px!important;bottom:10px!important;z-index:2147483000!important;' +
        'display:flex!important;gap:6px;visibility:visible!important;opacity:1!important;margin:0!important;padding:0!important}' +
        '#' + ROOT_ID + ' button{display:block!important;width:36px!important;height:36px!important;margin:0!important;padding:0!important;' +
        'border:1px solid rgba(255,255,255,.25);border-radius:50%;background:rgba(124,58,237,.9);color:#fff;cursor:pointer;line-height:0;' +
        'box-shadow:0 2px 6px rgba(0,0,0,.4)}' +
        '#' + ROOT_ID + ' button[aria-pressed=false]{background:rgba(60,60,72,.9)}' +
        '#' + ROOT_ID + ' svg{display:inline-block!important;width:18px;height:18px;vertical-align:middle}' +
        '#' + ROOT_ID + ' button[aria-pressed=true] .off{display:none}';
    // a speaker and a microphone (drawn, no icon font on agar.io), with the line shown while off
    var STRIKE = '<path class="off" d="M3 3l18 18" stroke="currentColor" stroke-width="2.5" fill="none"/>';
    var ICONS: Record<string, string> = {
        speaker: '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/>',
        mic: '<path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/>'
    };

    var root: HTMLElement | null = null;
    var style: HTMLStyleElement | null = null;
    // V246-R23/R25: one ordered loader: the next script to load (a failed one is tried again at the next press), the
    // load running, and its generation (retiring ends a load in flight: its late onload loads nothing more)
    var nextScript = 0;
    var loading = false;
    var loadGen = 0;
    var loadError = '';
    var retired = false;

    function loadScripts(gen: number): void {
        if (gen !== loadGen || retired) return;
        if (nextScript >= SCRIPTS.length) {
            loading = false;
            var a = api();
            // V246-R23: every script ran but the adapter did not start (an older or broken copy): said, not hidden
            // i18n-ok: the language files may be what failed
            if (!a) { loadError = 'Legend Voice could not be started. Reload the page to try again.'; render(); return; }
            a.watch(render);
            follow();
            render();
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
            loadError = 'Legend Voice could not be loaded. Press a voice button to retry.';
            render();
        };
        (document.head || document.documentElement).appendChild(s);
    }
    // the scripts loaded once (a failed load is tried again from the script that failed)
    function start(): void {
        if (retired || loading || nextScript >= SCRIPTS.length) return;
        loading = true;
        loadError = '';
        loadScripts(++loadGen);
    }

    function ensureStyle(): void {
        if (style && style.isConnected) return;
        style = document.createElement('style');
        style.textContent = CSS;
        (document.head || document.documentElement).appendChild(style);
    }

    function makeButton(id: string, icon: string, onPress: () => void): HTMLButtonElement {
        var b = document.createElement('button');
        b.type = 'button';
        b.id = id;
        b.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + icon + STRIKE + '</svg>';
        b.addEventListener('click', function (e: Event) {
            e.preventDefault();
            e.stopPropagation();
            start();
            onPress();
            b.blur();
        });
        return b;
    }

    function mount(): void {
        if (retired || !document.body || legendModPage()) return;
        ensureStyle();
        if (root && root.isConnected) return;
        var old = document.getElementById(ROOT_ID);
        if (old) old.remove();
        var el = document.createElement('div');
        el.id = ROOT_ID;
        // the adapter starts for these buttons without a form (lib/lm-voice-page.ts init)
        el.setAttribute('data-vp-embedded', '');
        el.append(makeButton(SPEAKER_ID, ICONS['speaker']!, toggleSpeaker), makeButton(MIC_ID, ICONS['mic']!, toggleMic));
        // keys and the wheel on the buttons stay there (agar.io splits, ejects and zooms on the window's keys and wheel)
        ['keydown', 'keyup', 'keypress', 'wheel'].forEach(function (type) {
            el.addEventListener(type, function (e: Event) { e.stopPropagation(); });
        });
        document.body.appendChild(el);
        root = el;
        render();
        // the speaker is on by default: the voice starts with the page
        if (nextScript === 0 && !loading) loadCodec();
        start();
    }

    // V246-R25: Legend Mod found on the page (it has its own voice): the room left, the adapter disposed (its
    // listeners and any later connection), a load in flight ended, the buttons and style removed and the WebSocket
    // constructor given back when nothing wrapped it after this script. Once; nothing runs afterwards.
    function retire(): void {
        if (retired) return;
        retired = true;
        loadGen++;
        loading = false;
        var a = pageWin._lmVoicePage;
        if (a && typeof a.dispose === 'function') { try { a.dispose(); } catch (_) { } }
        if (root) { root.remove(); root = null; }
        if (style) { style.remove(); style = null; }
        if (pageWin.WebSocket === socketProxy) pageWin.WebSocket = NativeSocket;
        gameUrl = '';
        if (timer) { clearInterval(timer); timer = null; }
    }

    // the microphone from the userscript manager's menu too
    if (typeof GM_registerMenuCommand === 'function') {
        // i18n-ok: the userscript manager's menu, before any language file
        try { GM_registerMenuCommand('Legend Voice: microphone on/off', function () { if (!document.body) return; mount(); start(); toggleMic(); }); } catch (_) { }
    }

    // Bounded watch (MAX_CHECKS x CHECK_MS): the buttons are put back when the game page takes them (or their style)
    // out, and a Legend Mod that starts later retires everything. Each join checks for Legend Mod too.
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
