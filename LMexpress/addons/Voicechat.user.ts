// ==UserScript==
// @name         Agario Voice Chat Rooms
// @namespace    Agar.io Voice, Camera, Text Chat Rooms per server (ip/token), per password/clanTag
// @version      3.1
// @description  Retired. Legend Voice now runs inside agar.io as its own script: https://www.legendmod.ml/LMexpress/addons/legend-voice.user.js
// @homepage     https://www.legendmod.ml/
// @author       Jimboy3100
// @license      MIT
// @icon         https://jimboy3100.github.io/LMexpress/assets/icons/CropedImage128.gif
// @match        https://agar.io/*
// @updateURL    https://jimboy3100.github.io/LMexpress/addons/Voicechat.user.js
// @downloadURL  https://jimboy3100.github.io/LMexpress/addons/Voicechat.user.js
// @run-at       document-idle
// @noframes
// @grant        none
// ==/UserScript==

// Agario Voice Chat Rooms by Jimboy3100: retired (3.1), see legend-voice.user.js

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

/* #246: the talky.io rooms are retired, and so is the Legend Voice page this script opened until 3.0 (deleted on the
 * owner's order, 2026-12-16). Legend Voice now runs inside agar.io as its own userscript (legend-voice.user.js, a
 * different script: installed copies of this one keep updating from this address). This script adds nothing to the
 * page: it only says once in the console where Legend Voice is installed from. */
(function () {
    'use strict';
    var INSTALL_URL = 'https://www.legendmod.ml/LMexpress/addons/legend-voice.user.js';

    if (typeof module === 'object' && module && module.exports) { module.exports = { INSTALL_URL: INSTALL_URL }; return; }
    if (location.host !== 'agar.io') return;
    console.log('Agario Voice Chat Rooms is retired. Legend Voice (voice inside agar.io): ' + INSTALL_URL);
})();
//End of Script
declare var module: { exports: unknown } | undefined;
