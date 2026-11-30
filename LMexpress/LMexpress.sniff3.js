/* LMexpress.sniff3.js — Thin loader for voice chat and post-boot helpers.
 *
 * Keeps public URL compatibility for play.html, userscripts, and extensions.
 * Code now lives in:
 *   - LMexpress/modules/voice/voice-chat.js
 *   - LMexpress/modules/boot/post-boot.js
 */
(function () {
    'use strict';

    var MODULES = [
        ['voice/voice-chat.js', '_lmVoiceChatLoaded'],
        ['boot/post-boot.js',   '_lmPostBootLoaded']
    ];

    var base = 'https://www.legendmod.ml/LMexpress/modules/';
    var ver = '';
    try {
        var cs = document.currentScript;
        if (cs && cs.src) {
            var q = cs.src.indexOf('?');
            base = (q >= 0 ? cs.src.slice(0, q) : cs.src).replace(/[^/]*$/, '') + 'modules/';
            ver = q >= 0 ? cs.src.slice(q) : '';
        }
    } catch (e) {}

    if (!ver && window.OgVer) ver = '?v=' + encodeURIComponent(String(window.OgVer));

    var head = document.head || document.documentElement;
    for (var i = 0; i < MODULES.length; i++) {
        if (window[MODULES[i][1]]) continue;
        var s = document.createElement('script');
        s.async = false;
        s.type = 'text/javascript';
        s.src = base + MODULES[i][0] + ver;
        head.appendChild(s);
    }
})();
