// ==UserScript==
// @name         ๏gคгเ๏ รςคภtгเςк by ɴᴇᴏ (private)
// @version      4.2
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
    window.scver = (typeof GM_info !== "undefined" && GM_info && GM_info.script) ? GM_info.script.version : "4.2" /* its @version */
    /* Removed: the script downloaded and ran code from deltav4.glitch.me (a dead third-party host) and
     * replaced window.RegExp with a wrapper that dropped the flags argument for the whole page. */

    !function(global: Window & typeof globalThis): undefined {
        function isNative(fn: unknown): boolean {return (/\{\s*\[native code\]\s*\}/).test('' + fn)}
        var orig = global.String.prototype.includes
        if(!isNative(orig)) return;
        global.String.prototype.includes = function(this: string, s: string): boolean {
          if(s == 'jpg' || s == 'gif') return orig.call(this,'jpg') || orig.call(this,'gif');
          return orig.apply(this,arguments as unknown as [string, number?])
        }
    }(window);

    /* once: the property cannot be defined twice (a copy that @requires this file runs it twice) */
    if (!Object.getOwnPropertyDescriptor(WebSocket.prototype,"ogarioWS")) Object.defineProperty(WebSocket.prototype,"ogarioWS",{set:function(this: LmNeoWebSocket, a: unknown){window.ogarioWS=this;window.hs&&setTimeout(window.hs);this._x=a},get:function(this: LmNeoWebSocket, _a?: unknown){return this._x}});
