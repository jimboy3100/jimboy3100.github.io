// ==UserScript==
// @name         Agario Voice Chat Rooms
// @namespace    Agar.io Voice, Camera, Text Chat Rooms per server (ip/token), per password/clanTag
// @version      3.0
// @description  Opens Legend Voice (https://www.legendmod.ml/voice/): voice and camera rooms in the browser for Vanilla agar.io and mods without a voice button. Replaces the retired talky.io rooms.
// @homepage     https://www.legendmod.ml/voice/
// @author       Jimboy3100
// @license      MIT
// @icon         https://jimboy3100.github.io/LMexpress/assets/icons/CropedImage128.gif
// @match        https://agar.io/*
// @updateURL    https://jimboy3100.github.io/LMexpress/addons/Voicechat.user.js
// @downloadURL  https://jimboy3100.github.io/LMexpress/addons/Voicechat.user.js
// @run-at       document-idle
// @noframes
// @grant        GM_registerMenuCommand
// ==/UserScript==

// Agario Voice Chat Rooms by Jimboy3100: since 3.0 a launcher of Legend Voice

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

/* #246: the talky.io rooms are retired. This script only opens the standalone Legend Voice page
 * (voice/index.html) in a new tab, from a small button at the top left of agar.io or from the userscript
 * manager's menu. It reads no game socket, wraps nothing and sends nothing; on a Legend Mod page (which has
 * its own voice buttons) it adds no button. The address stays the same for installed copies (@updateURL). */
(function () {
    'use strict';
    var VOICE_URL = 'https://www.legendmod.ml/voice/';
    var BUTTON_ID = 'lm-legend-voice-launch';
    var MAX_CHECKS = 20;
    var CHECK_MS = 1500;

    // A new tab without access back to agar.io (noopener).
    function openVoice(): void {
        try { window.open(VOICE_URL, '_blank', 'noopener'); } catch (_e) { }
    }

    if (typeof module === 'object' && module && module.exports) { module.exports = { VOICE_URL: VOICE_URL, BUTTON_ID: BUTTON_ID }; return; }
    if (location.host !== 'agar.io') return;

    function legendModPage(): boolean { return !!(window.legendmod || document.getElementById('server-token')); }

    if (typeof GM_registerMenuCommand === 'function') {
        try { GM_registerMenuCommand('Open Legend Voice', openVoice); } catch (_e) { }
    }

    var btn: HTMLButtonElement | null = null;
    function mount(): void {
        if (btn || !document.body || legendModPage() || document.getElementById(BUTTON_ID)) return;
        var b = document.createElement('button');
        b.type = 'button';
        b.id = BUTTON_ID;
        // i18n-ok: a standalone userscript on agar.io has no language packs (a product name and its tooltip)
        b.textContent = 'Legend Voice';
        b.title = 'Open Legend Voice (voice and camera rooms) in a new tab'; // i18n-ok: as above
        b.style.cssText = 'position:fixed;left:8px;top:8px;z-index:2147483000;padding:3px 10px;border:0;border-radius:12px;' +
            'font:12px/1.4 system-ui,sans-serif;background:rgba(124,58,237,.85);color:#fff;opacity:.75;cursor:pointer';
        b.addEventListener('click', function (e: Event) {
            e.preventDefault();
            e.stopPropagation();
            openVoice();
            b.blur();
        });
        document.body.appendChild(b);
        btn = b;
    }

    // Legend Mod may start after this script: a bounded number of checks, then nothing runs any more.
    var checks = 0;
    var timer: ReturnType<typeof setInterval> | null = setInterval(function () {
        checks++;
        if (legendModPage()) {
            if (btn) { btn.remove(); btn = null; }
            if (timer) { clearInterval(timer); timer = null; }
            return;
        }
        mount();
        if (checks >= MAX_CHECKS && timer) { clearInterval(timer); timer = null; }
    }, CHECK_MS);
    mount();
})();
//End of Script
declare var module: { exports: unknown } | undefined;
