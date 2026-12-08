// ==UserScript== 
// @name AgarPacketSniffer 
// @namespace agar.io 
// @version v2.1 
// @description Packet sniffer for Agar.io packets (retired) 
// @author StrikerJS 
// @require https://ajax.googleapis.com/ajax/libs/jquery/3.2.1/jquery.min.js 
// @require https://code.jquery.com/jquery-latest.js 
// @require https://jimboy3100.github.io/LMexpress/addons/packet-sniffer/AgarPacketSniffer/socket.io_agar.js
// @require https://maxcdn.bootstrapcdn.com/bootstrap/3.3.7/js/bootstrap.min.js 
// @resource https://raw.githubusercontent.com/necolas/css3-github-buttons/master/gh-buttons.css 
// @resource https://maxcdn.bootstrapcdn.com/bootstrap/3.3.7/css/bootstrap.min.css 
// @resource https://raw.githubusercontent.com/necolas/css3-github-buttons/master/gh-icons.png 
// @match *agar.io/* 
// @grant none 
// ==/UserScript== 
// RETIRED (kept only because its public URL is linked): this sniffer no longer hooks game state.
// agar.io stopped serving agario.core.js (403) and overriding window.WebSocket/window.MC/canvas
// breaks modern clients and Legend Mod sockets. Preserves pure key/cipher helpers without side effects.
(function () {
    'use strict';
    window.key255 = null;
    window.key254 = null;
    window.encryptionKey = 0;
    window.decryptionKey = 0;
    window.rotateKey = function(key: number): number {
        key = Math.imul(key, 1540483477) >> 0;
        key = Math.imul(key >>> 24 ^ key, 1540483477) >> 0 ^ 114296087;
        key = Math.imul(key >>> 13 ^ key, 1540483477) >> 0;
        return key >>> 15 ^ key;
    };
    window.xorBuf = function(data: Uint8Array, key: number): Uint8Array {
        var out = new Uint8Array(data ? data.length : 0);
        for (var i = 0; i < out.length; i++) {
            out[i] = data[i] ^ (key >>> ((i % 4) * 8)) & 255;
        }
        return out;
    };
    window.decryptPacket = function(data: Uint8Array): Uint8Array {
        var out = window.xorBuf(data, window.encryptionKey);
        window.encryptionKey = window.rotateKey(window.encryptionKey);
        return out;
    };
    if (typeof console !== 'undefined' && console.info) {
        console.info('[AgarPacketSniffer] Retired: legacy WebSocket/core hooks disabled; uninstall this archived userscript.');
    }
})();
