// ==UserScript== 
// @name AgarPacketSniffer 
// @namespace agar.io 
// @version v2 
// @description Packet sniffer for Agar.io packets 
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
// ARCHIVED (kept only because its public URL is linked): this sniffer no longer works.
// agar.io stopped serving agario.core.js (403) and the Vue library host altrekker.de is gone,
// so its @require (plain http) was removed (the ExampleScripts/ copy keeps the block old installs read).
// Not maintained; do not install.
_WebSocket = window.WebSocket;
window.key255 = null;
window.key254 = null;
window.encryptionKey = 0;
window.decryptionKey = 0;
$.ajax('https://agar.io/agario.core.js', {
    success: (core: string) => {
        core = core.replace(/function\((\w)\)\{/i, '$& console.log($1);');
        core = core.replace(/;if\((\w)<1\.0\){/i, `;if($1<!true){`); 	
        core = core.replace(/function tm\((w)\){/i, '$& console.log($1);');
        core = core.replace(/c\[h>>2\]=d;d/, 'c\[h>>2\]=d;if(window.gotKey == false || window.gotKey == undefined || window.gotKey == null){window.encryptionKey = d; window.gotKey = true; console.log("Encryption key (host):"+d)}d');
        eval(core);
    },
    dataType: 'text',
    method: 'GET',
    cache: false,
    crossDomain: true
});
$( document ).ready(function() {
	(window.MC as LmSnifferMc)._onPlayerDeath = (window.MC as LmSnifferMc).onPlayerDeath, 
	(window.MC as LmSnifferMc).onPlayerDeath = function(this: unknown) {
        (window.MC as LmSnifferMc)._onPlayerDeath.apply(this, arguments as unknown as unknown[]),  
		$("canvas").hide();
     };
	(window.MC as LmSnifferMc)._onPlayerSpawn = (window.MC as LmSnifferMc).onPlayerSpawn, 
	(window.MC as LmSnifferMc).onPlayerSpawn = function(this: unknown) {
        (window.MC as LmSnifferMc)._onPlayerSpawn.apply(this, arguments as unknown as unknown[]), 
		$("canvas").show();
    }	
});
	

function refer<T, K extends keyof T>(master: object, slave: T, prop: K): void {
    Object.defineProperty(master, prop, {
        get: function() {
            return slave[prop];
        },
        set: function(val: T[K]) {
            slave[prop] = val;
        },
        enumerable: true,
        configurable: true
    });
};
window.WebSocket = function(this: LmSnifferSocket, url: string, protocols?: string | string[]) {
    console.log('Listen');
    if (protocols === undefined) {
        protocols = [];
    }
    var ws = new _WebSocket(url, protocols);
    refer(this, ws, 'binaryType');
    refer(this, ws, 'bufferedAmount');
    refer(this, ws, 'extensions');
    refer(this, ws, 'protocol');
    refer(this, ws, 'readyState');
    refer(this, ws, 'url');
    this.send = function(data: ArrayBuffer) {
        let buf = new Uint8Array(data);
        if (buf[0] == 255) {
            window.key255 = buf;
            console.log(`client key:${(window.MC as LmSnifferMc).CLIENT_VERSION}`);
        } else if (buf[0] == 254) {
            console.log(`Protocol version:${buf[1]}`);
        } else {
            buf = window.decryptPacket(buf); console.log("Buffer sent:",buf);
			if (buf.length>3) console.log(String.fromCharCode.apply(String, buf as unknown as number[]));
        }
        return ws.send.call(ws, data);
    };
    this.close = function() {
        return ws.close.call(ws);
    };
    
    this.onopen = function(_event) {};
    this.onclose = function(_event) {};
    this.onerror = function(_event) {};
    this.onmessage = function(_event) {};
    ws.onopen = function(this: LmSnifferSocket, event: Event) {
        console.log(url);
        if (this.onopen) return this.onopen.call(ws, event);
    }.bind(this);
    ws.onmessage = function(this: LmSnifferSocket, event: MessageEvent) {
        if (this.onmessage)
            return this.onmessage.call(ws, event);
    }.bind(this);
    ws.onclose = function(this: LmSnifferSocket, event: CloseEvent) {
        if (this.onclose) return this.onclose.call(ws, event);
    }.bind(this);
    ws.onerror = function(this: LmSnifferSocket, event: Event) {
        if (this.onerror) return this.onerror.call(ws, event);
    }.bind(this);
} as unknown as typeof WebSocket;
window.WebSocket.prototype = _WebSocket as unknown as WebSocket;
window.decryptPacket = function(data: Uint8Array): Uint8Array {
    for (var i = 0; i < data.length; i++) {
        data[i] = data[i] ^ window.encryptionKey >>> i % 4 * 8 & 255;
    }
    window.encryptionKey = window.rotateKey(window.encryptionKey);
    return data;
};
window.xorBuf = function(data: Uint8Array, key: number): Uint8Array {
    for (var i = 0; i < data.length; i++) {
        data[i] = data[i] ^ key >>> i % 4 * 8 & 255;
    }
    return data;
};
window.rotateKey = function(key: number): number {
    key = Math.imul(key, 1540483477) >> 0;
    key = Math.imul(key >>> 24 ^ key, 1540483477) >> 0 ^ 114296087;
    key = Math.imul(key >>> 13 ^ key, 1540483477) >> 0;
    return key >>> 15 ^ key;
};
