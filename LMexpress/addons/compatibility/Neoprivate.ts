// ==UserScript==
// @name         ๏gคгเ๏ รςคภtгเςк by ɴᴇᴏ (private)
// @version      4.3
// @description  OGARio.ovh special add-on with gif's, serverlist, etc.
// @author       ɴᴇᴏ
// @match        *://*.agar.io/*
// @icon         https://cdn.glitch.com/06ad7f69-0eb6-4f4e-9a49-e3ba3481ca33%2Ficon.png
// @downloadURL  https://jimboy3100.github.io/LMexpress/addons/compatibility/Neoprivate.js
// @updateURL    https://jimboy3100.github.io/LMexpress/addons/compatibility/Neoprivate.js
// @grant        none
// @run-at		 document-start
// ==/UserScript==
    /* GM_info only exists when a userscript manager runs this; the browser extension loads it as a plain <script> */
    window.scver = (typeof GM_info !== "undefined" && GM_info && GM_info.script) ? GM_info.script.version : "4.3"; /* its @version */
    /* Removed: the script downloaded and ran code from deltav4.glitch.me (a dead third-party host),
     * replaced window.RegExp dropping flags, and overrode String.prototype.includes globally. */

    /* once & configurable: avoid leaving a permanent non-configurable accessor on WebSocket.prototype */
    (function(): void {
        var existing = Object.getOwnPropertyDescriptor(WebSocket.prototype, "ogarioWS");
        if (existing && !existing.configurable) return;
        Object.defineProperty(WebSocket.prototype, "ogarioWS", {
            configurable: true,
            enumerable: false,
            set: function(this: LmNeoWebSocket, a: unknown) {
                window.ogarioWS = this;
                window.hs && setTimeout(window.hs);
                this._x = a;
            },
            get: function(this: LmNeoWebSocket, _a?: unknown) {
                return this._x;
            }
        });
    })();
