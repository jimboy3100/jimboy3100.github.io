// ==UserScript==
// @name AgarPacketSniffer
// @namespace agar.io
// @version v2.2
// @description Packet sniffer for Agar.io packets (retired)
// @author StrikerJS
// @match *agar.io/*
// @grant none
// ==/UserScript==
// RETIRED (kept only because its public URL is linked): this sniffer does nothing any more.
// agar.io stopped serving agario.core.js (403) and overriding window.WebSocket/window.MC/canvas
// breaks modern clients and Legend Mod sockets. Its metadata no longer pulls jQuery, socket.io or
// Bootstrap into the page and sets no page globals (key255, xorBuf ...) (#133 B1).
(function () {
    'use strict';
    if (typeof console !== 'undefined' && console.info) {
        console.info('[AgarPacketSniffer] Retired: it does nothing; uninstall this archived userscript.');
    }
})();
