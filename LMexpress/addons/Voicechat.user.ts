// ==UserScript==
// @name         Agario Voice Chat Rooms
// @namespace    Agar.io Voice, Camera, Text Chat Rooms per server (ip/token), per password/clanTag
// @version      2.3
// @description  Agar.io Chat Rooms (Voice, Camera, Text, Share Screen on talky.io) per server and password tag, for Vanilla and mods without a voice button. The same room as the Legend Mod voice button (Legend Mod has it already)
// @homepage     https://jimboy3100.github.io
// @author       Jimboy3100
// @license      MIT
// @icon         https://jimboy3100.github.io/LMexpress/assets/icons/CropedImage128.gif
// @match        https://agar.io/*
// @updateURL    https://jimboy3100.github.io/LMexpress/addons/Voicechat.user.js
// @downloadURL  https://jimboy3100.github.io/LMexpress/addons/Voicechat.user.js
// @run-at       document-start
// @inject-into  page
// @noframes
// @grant        none
// ==/UserScript==

// Agario Voice Chat Rooms by Jimboy3100
//Opens Voice, Camera, Text Chat Rooms per server (ip/token), per password/clanTag for ingame communication

/*MIT License

Copyright (c) [2017] [The Legend Mod]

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
// Start of script

/* The room is the one the Legend Mod voice button opens (LMexpress/modules/boot/event-bindings.js,
 * #VoiceBtn): talky.io/<server token> without a password tag, talky.io/lm-<32 hex of
 * SHA-256(server token + "\n" + tag)> with one. On a Legend Mod page (agar.io/, agar.io/legendmod
 * with Legend Mod installed, play.html) that button is there and this script adds nothing. */
(function () {
    'use strict';

    /* the agar.io part of Legend Mod's server token (createServerToken in
     * LMexpress/engine/core/app/app-skins.js, toLong/ranges/awsRegions in
     * LMexpress/engine/core/boot/runtime-globals.js): only the regions that pack (indices 0-10) */
    var REGIONS = ['us-east-1', 'sa-east-1', 'eu-west-2', 'eu-central-1', 'ap-northeast-1', 'ap-southeast-1',
        'us-east-2', 'us-west-1', 'us-west-2', 'af-south-1', 'ap-east-1'];
    var RANGES = [10, 255, 255, 255, 255];
    function toLong(ip: number[]): number {
        var result = 0;
        for (var i = 0; i < ip.length; i++) {
            var temp = 1;
            for (var j = 0; j < i; j++) temp *= RANGES[j] + 2;
            result += Math.floor((ip[i] / RANGES[i]) * (RANGES[i] + 1) + 0.5) * temp;
        }
        return result;
    }
    function serverToken(wsInput?: unknown): string {
        var ws = String(wsInput || '');
        var m = ws.match(/web-arenas-live-v25-0\.agario\.miniclippt\.com\/(.+)\/(\d+-\d+-\d+-\d+)/);
        if (m) {
            var r = REGIONS.indexOf(m[1]);
            if (r >= 0) return toLong([r].concat(m[2].split('-').map(function (n) { return parseInt(n, 10); }))).toString(36).padStart(7, '0');
            return 'wss://web-arenas-live-v25-0.agario.miniclippt.com/' + m[1] + '/' + m[2];
        }
        if (ws.indexOf('agario.miniclippt.com') > -1) return ws.split('/')[3] || '';
        m = ws.match(/live-arena-([\w\d]+(\.tech)?)\.agar\.io/);
        if (m) return m[1];
        m = ws.match(/livec-arena-([\w\d]+(\.tech)?)\.agar\.io\:[\w\d]+/);
        if (m) return m[0];
        return '';
    }
    /* the room name of a server token and password tag (Legend Mod's #VoiceBtn formula) */
    function roomName(token?: unknown, tag?: unknown): Promise<string> {
        var tokStr = String(token || ''), tagStr = String(tag || '');
        if (tagStr === '' && /^[A-Za-z0-9._-]+$/.test(tokStr)) return Promise.resolve(tokStr); /* a plain token is the room; a whole server address is hashed */
        var subtle = globalThis.crypto && globalThis.crypto.subtle;
        if (!subtle || typeof TextEncoder !== 'function') return Promise.reject(new Error('no SHA-256 in this page'));
        return subtle.digest('SHA-256', new TextEncoder().encode(tokStr + '\n' + tagStr)).then(function (buf) {
            var hex = '', b = new Uint8Array(buf);
            for (var i = 0; i < 16; i++) hex += ('0' + b[i].toString(16)).slice(-2);
            return 'lm-' + hex;
        });
    }

    function isGameSocketUrl(raw?: unknown): boolean {
        try {
            var u = new URL(String(raw || ''));
            if (u.protocol !== 'ws:' && u.protocol !== 'wss:') return false;
            var host = u.hostname.toLowerCase();
            if (host === 'web-arenas-live-v25-0.agario.miniclippt.com') return /^\/[^/]+\/\d+-\d+-\d+-\d+/.test(u.pathname);
            if (/\.agario\.miniclippt\.com$/.test(host)) return true;
            return /^livec?-arena-[^.]+\.(?:tech\.)?agar\.io$/.test(host);
        } catch (_e) {
            return false;
        }
    }

    if (typeof module === 'object' && module.exports) { module.exports = { serverToken: serverToken, roomName: roomName, isGameSocketUrl: isGameSocketUrl, REGIONS: REGIONS, RANGES: RANGES }; return; }
    if (location.host !== 'agar.io') return;

    /* the game socket that sent last: its address counts only while it is still open, so a closed
     * server's token is never used for the room (#133 C5) */
    var lastSock: WebSocket | null = null;
    function liveGameWs(): string {
        try {
            if (lastSock && lastSock.readyState === 1) return String(lastSock.url || '');
        } catch (_e) { }
        lastSock = null;
        return '';
    }
    var unhookSend: (() => void) | null = null;
    var voiceWrapSym = Symbol.for('lmVoiceChatWsSendWrapped');
    /* the page-level marker: a second copy sees the hook even under a newer wrapper of another
     * script, so wrappers do not stack (only the first copy's button is added anyway) (#133 B4) */
    var voiceWin = window as unknown as Record<symbol, boolean | undefined>;
    if (!voiceWin[voiceWrapSym] && !(WebSocket.prototype.send as unknown as Record<symbol, unknown>)[voiceWrapSym]) {
        voiceWin[voiceWrapSym] = true;
        var origSend = WebSocket.prototype.send;
        var wrappedSend = function (this: WebSocket, _data: string | ArrayBufferLike | Blob | ArrayBufferView): unknown {
            var res = origSend.apply(this, arguments as unknown as [string | ArrayBufferLike | Blob | ArrayBufferView]);
            try {
                if (this && this !== lastSock && isGameSocketUrl(this.url)) lastSock = this;
            } catch (_e) { }
            return res;
        };
        (wrappedSend as unknown as Record<symbol, unknown>)[voiceWrapSym] = true;
        WebSocket.prototype.send = wrappedSend as unknown as typeof WebSocket.prototype.send;
        /* on a Legend Mod page (it has its own voice button and window.legendmod.ws) the hook is taken
         * off again, but only while it is still the outermost one: a newer wrapper is never replaced (#133 B4) */
        unhookSend = function (): void {
            if (WebSocket.prototype.send === (wrappedSend as unknown as typeof WebSocket.prototype.send)) {
                WebSocket.prototype.send = origSend;
                voiceWin[voiceWrapSym] = false;
            }
            lastSock = null;
        };
    }

    function legendModPage(): boolean { return !!(window.legendmod || document.getElementById('server-token')); }

    /* told to the player, not only to the console (#133 C5) */
    function tellPlayer(msg: string): void {
        console.warn('[Voice Chat] ' + msg);
        try { window.alert('Voice Chat: ' + msg); } catch (_e) { }
    }
    var _openGen = 0;
    var _pendingPopup: Window | null = null;
    function closeOwnedBlankPopup(w: Window | null): void {
        if (!w || w.closed) return;
        try {
            if (!w.location || w.location.href === 'about:blank' || w.location.href === '') w.close();
        } catch (_e) { }
    }
    function openRoom(): void {
        var gen = ++_openGen;
        /* Close any unnavigated placeholder owned by a superseded click (#133 R7). */
        if (_pendingPopup) { closeOwnedBlankPopup(_pendingPopup); _pendingPopup = null; }
        var tagEl = document.getElementById('clantag') as HTMLInputElement | null;
        var activeWs = (window.legendmod && (window.legendmod as { ws?: string }).ws) ? String((window.legendmod as { ws?: string }).ws) : liveGameWs();
        var token = serverToken(activeWs), tag = tagEl ? String(tagEl.value || '') : '';
        if (!token) {
            tellPlayer('No game server connection yet. Join a server, then click again.');
            return;
        }
        if (tag === '' && /^[A-Za-z0-9._-]+$/.test(token)) {
            /* with "noopener" window.open returns null even when it opened, so a blocked popup could
             * not be told: the blank window loses its opener before it goes to the room */
            var direct = window.open('about:blank', '_blank');
            if (!direct) { tellPlayer('The browser blocked the popup. Allow popups for agar.io and click again.'); return; }
            try { direct.opener = null; } catch (_e) { }
            direct.location.href = 'https://talky.io/' + encodeURIComponent(token);
            return;
        }
        /* opened now, in the click: a window opened after the hash would be a blocked popup */
        var win = window.open('about:blank', '_blank');
        if (!win) {
            tellPlayer('The browser blocked the popup. Allow popups for agar.io and click again.');
            return;
        }
        var popup = win;
        _pendingPopup = popup;
        roomName(token, tag).then(function (room) {
            if (_pendingPopup === popup) _pendingPopup = null;
            if (gen !== _openGen) { closeOwnedBlankPopup(popup); return; }
            if (popup.closed) return; /* user closed placeholder: treat as cancelled, do not reopen */
            try {
                if (popup.location && popup.location.href && popup.location.href !== 'about:blank') return;
            } catch (_e) {
                /* cross-origin navigation means user already navigated away */
                return;
            }
            var url = 'https://talky.io/' + encodeURIComponent(room);
            try { popup.opener = null; } catch (_e) { }
            popup.location.href = url;
        }, function (e: Error) {
            if (_pendingPopup === popup) _pendingPopup = null;
            console.warn('[Voice Chat] ' + e.message);
            if (!popup.closed) closeOwnedBlankPopup(popup);
        });
    }

    /* agar.io's menu is drawn (and redrawn) by its own code: the button goes back after a redraw. The check
     * stops on Legend Mod and at pagehide; only the wait for the first menu is bounded (60 s): once the button
     * was placed, a redraw later in the session gets it back as before (one getElementById per 1.5 s) */
    var pollCount = 0, mountedOnce = false;
    var timer: ReturnType<typeof setInterval> | null = setInterval(function () {
        pollCount++;
        if (legendModPage() || (!mountedOnce && pollCount > 40)) {
            if (timer) { clearInterval(timer); timer = null; }
            if (legendModPage() && unhookSend) { unhookSend(); unhookSend = null; }
            return;
        }
        if (document.getElementById('VoiceBtn')) { mountedOnce = true; return; }
        var spectate = document.querySelector('.btn.btn-warning.btn-spectate') || document.querySelector('.btn-spectate');
        if (!spectate || !spectate.parentNode || !document.head) return;
        if (!document.getElementById('lm-voice-fa')) {
            var css = document.createElement('link');
            css.id = 'lm-voice-fa'; css.rel = 'stylesheet';
            css.href = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/4.7.0/css/font-awesome.min.css';
            document.head.appendChild(css);
        }
        var btn = document.createElement('button');
        btn.id = 'VoiceBtn'; btn.type = 'button';
        btn.className = 'btn btn-warning btn-spectate';
        btn.title = 'Open chat room';
        btn.innerHTML = '<i class="fa fa-microphone"></i> Voice Chat';
        btn.addEventListener('click', function (e) {
            e.preventDefault(); e.stopPropagation();
            openRoom();
            btn.blur();
        });
        spectate.parentNode.insertBefore(btn, spectate.nextSibling);
        mountedOnce = true;
    }, 1500);
    window.addEventListener('pagehide', function (ev: PageTransitionEvent) {
        if (!ev.persisted && timer) { clearInterval(timer); timer = null; }
    });
})();
//End of Script
declare var module: { exports: unknown } | undefined;
