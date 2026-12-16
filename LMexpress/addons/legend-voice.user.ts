// ==UserScript==
// @name         Legend Voice
// @namespace    https://www.legendmod.ml/voice/
// @version      1.0
// @description  Legend Voice inside agar.io for players without Legend Mod: voice rooms with other players and with Legend Mod players. Microphone off until you turn it on.
// @homepage     https://www.legendmod.ml/voice/
// @author       Jimboy3100
// @license      MIT
// @icon         https://jimboy3100.github.io/LMexpress/assets/icons/CropedImage128.gif
// @match        https://agar.io/*
// @updateURL    https://jimboy3100.github.io/LMexpress/addons/legend-voice.user.js
// @downloadURL  https://jimboy3100.github.io/LMexpress/addons/legend-voice.user.js
// @run-at       document-idle
// @noframes
// @grant        none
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
 * The room: the party code of the address (agar.io/#CODE), an optional clan tag, and an optional room name or Legend
 * Mod server token (the Server token box of Legend Mod's menu: Legend Mod players of that server, clan tag and party
 * are in the same room). It reads no game socket, wraps nothing of agar.io and sends nothing to the game. On a page
 * with Legend Mod (which has its own voice) it does nothing. */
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
    var MAX_CHECKS = 20;
    var CHECK_MS = 1500;

    // agar.io's party address is agar.io/#CODE; the code as Legend Mod sends it (upper case)
    function partyFromHash(hash: string): string {
        var m = /^#([A-Za-z0-9]{4,8})$/.exec(hash || '');
        return m && m[1] ? m[1].toUpperCase() : '';
    }
    function roomServer(typed: string): string {
        var s = String(typed || '').trim().slice(0, 120);
        return s || DEFAULT_ROOM;
    }

    if (typeof module === 'object' && module && module.exports) {
        module.exports = { HOST: HOST, SCRIPTS: SCRIPTS, DEFAULT_ROOM: DEFAULT_ROOM, partyFromHash: partyFromHash, roomServer: roomServer };
        return;
    }
    if (location.host !== 'agar.io') return;

    // Legend Mod on this page (its loader or its key handler marks the page): it has its own voice
    function legendModPage(): boolean {
        var de = document.documentElement;
        return !!(window.legendmod || document.getElementById('server-token') ||
            (de && (de.hasAttribute('data-lm-loader') || de.hasAttribute('data-lm-hotkeys'))));
    }

    var CSS = '#' + BUTTON_ID + '{position:fixed;left:8px;top:50%;z-index:2147483000;width:34px;height:34px;margin-top:-17px;' +
        'border:1px solid rgba(255,255,255,.25);border-radius:50%;background:rgba(124,58,237,.9);color:#fff;cursor:pointer;' +
        'padding:0;line-height:0;box-shadow:0 2px 6px rgba(0,0,0,.4)}' +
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
        '<form id="vp-form" data-listen-on-join autocomplete="off">' +
        '<fieldset id="vp-room">' +
        '<input id="vp-nick" type="text" maxlength="24" placeholder="Your name" data-i18n-placeholder="site.voice.nick">' +
        '<input id="vp-party" type="text" maxlength="16" placeholder="Party code" data-i18n-placeholder="site.voice.party">' +
        '<input id="vp-tag" type="text" maxlength="16" placeholder="Clan tag" data-i18n-placeholder="site.voice.tag">' +
        '<input id="lmvu-room" type="text" maxlength="120" placeholder="Room name or server token" data-i18n-placeholder="site.voice.room">' +
        '<input id="vp-server" type="hidden">' +
        '</fieldset>' +
        '<div class="row"><button id="vp-join" class="primary" type="submit" data-i18n="site.voice.join">Join room</button>' +
        '<button id="vp-leave-room" type="button" data-i18n="site.voice.leaveRoom" disabled>Leave room</button></div>' +
        '</form>' +
        '<p id="vp-status" role="status" aria-live="polite"></p>' +
        '<p id="vp-privacy"></p>' +
        '<div class="row"><button id="vp-mic" type="button" aria-pressed="false" data-i18n="site.voice.micOn" disabled>Turn microphone on</button>' +
        '<button id="vp-deafen" type="button" aria-pressed="false" data-i18n="site.voice.deafen" disabled>Mute all sound</button>' +
        '<button id="vp-unlock" type="button" data-i18n="site.voice.unlockAudio" disabled>Enable audio playback</button></div>' +
        '<label class="vol"><span data-i18n="site.voice.speakerVolume">Speaker volume</span><input id="vp-volume" type="range" min="0" max="100" value="100"></label>' +
        '<p id="vp-error" role="alert"></p>' +
        '<h3><span data-i18n="site.voice.people">People</span> (<span id="vp-count">0</span>)</h3>' +
        '<ul id="vp-people"></ul>';

    var btn: HTMLButtonElement | null = null;
    var root: HTMLElement | null = null;
    var loading = false;

    function byId<T extends HTMLElement>(id: string): T | null {
        return document.getElementById(id) as T | null;
    }
    function inRoom(): boolean {
        var leave = byId<HTMLButtonElement>('vp-leave-room');
        return !!leave && !leave.disabled;
    }

    // the room fields before the page adapter reads them (this listener is added before the adapter's); the form is
    // never sent as a page request, also while the adapter is still loading
    function fillRoom(e: Event): void {
        e.preventDefault();
        var server = byId<HTMLInputElement>('vp-server');
        var typed = byId<HTMLInputElement>('lmvu-room');
        if (server) server.value = roomServer(typed ? typed.value : '');
        var party = byId<HTMLInputElement>('vp-party');
        if (party) party.value = party.value.trim().toUpperCase();
    }

    // Keys typed in the panel stay in the panel (agar.io splits, ejects and zooms on the window's keys and wheel)
    function keepEvents(el: HTMLElement): void {
        ['keydown', 'keyup', 'keypress', 'wheel'].forEach(function (type) {
            el.addEventListener(type, function (e: Event) { e.stopPropagation(); });
        });
    }

    function loadScripts(i: number): void {
        if (i >= SCRIPTS.length) return;
        var s = document.createElement('script');
        s.src = HOST + SCRIPTS[i];
        s.charset = 'utf-8';
        s.async = false;
        if (i === 0) s.setAttribute('data-areas', 'site-voice');
        s.onload = function () { loadScripts(i + 1); };
        s.onerror = function () {
            var err = byId('vp-error');
            // i18n-ok: the language files may be the part that did not load
            if (err) err.textContent = 'Legend Voice could not be loaded. Reload the page to try again.';
        };
        (document.head || document.documentElement).appendChild(s);
    }

    function buildPanel(): HTMLElement {
        var style = document.createElement('style');
        style.textContent = CSS;
        (document.head || document.documentElement).appendChild(style);
        var el = document.createElement('div');
        el.id = ROOT_ID;
        el.hidden = true;
        el.innerHTML = HTML;
        document.body.appendChild(el);
        keepEvents(el);
        var party = byId<HTMLInputElement>('vp-party');
        if (party) party.value = partyFromHash(location.hash);
        // the first time: the name the player typed in agar.io (later the adapter fills the name saved at a join)
        var saved = '';
        try { saved = localStorage.getItem(NICK_KEY) || ''; } catch (_) { }
        var gameNick = byId<HTMLInputElement>('nick');
        var nick = byId<HTMLInputElement>('vp-nick');
        if (!saved && gameNick && nick && gameNick.value) nick.value = gameNick.value.slice(0, 24);
        var form = byId<HTMLFormElement>('vp-form');
        if (form) form.addEventListener('submit', fillRoom);
        // the party changes (the player joins or leaves one): the panel takes the new code; in a room it joins the
        // new party's room (listening, the microphone off until pressed again)
        window.addEventListener('hashchange', function () {
            var code = partyFromHash(location.hash);
            var p = byId<HTMLInputElement>('vp-party');
            if (!p || p.value === code) return;
            p.value = code;
            var f = byId<HTMLFormElement>('vp-form');
            if (f && inRoom()) f.dispatchEvent(new Event('submit', { cancelable: true }));
        });
        return el;
    }

    function toggle(): void {
        if (!root) {
            root = buildPanel();
            if (!loading) { loading = true; loadScripts(0); }
        }
        root.hidden = !root.hidden;
    }

    function mount(): void {
        if (btn || !document.body || legendModPage() || document.getElementById(BUTTON_ID)) return;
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
            toggle();
            b.blur();
        });
        document.body.appendChild(b);
        btn = b;
    }

    // Legend Mod may start after this script: a bounded number of checks, then nothing runs any more. Legend Mod
    // found: the voice joined here is left and the button and panel go (Legend Mod's own voice takes over).
    var checks = 0;
    var timer: ReturnType<typeof setInterval> | null = setInterval(function () {
        checks++;
        if (legendModPage()) {
            if (inRoom()) { var leave = byId<HTMLButtonElement>('vp-leave-room'); if (leave) leave.click(); }
            if (root) { root.remove(); root = null; }
            if (btn) { btn.remove(); btn = null; }
            if (timer) { clearInterval(timer); timer = null; }
            return;
        }
        mount();
        if (checks >= MAX_CHECKS && timer) { clearInterval(timer); timer = null; }
    }, CHECK_MS);
    mount();
})();
declare var module: { exports: unknown } | undefined;
