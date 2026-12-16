// ==UserScript==
// @name         Legend Voice
// @namespace    https://www.legendmod.ml/voice/
// @version      3.2
// @description  Legend Voice inside agar.io for players without Legend Mod: speaker, microphone and camera buttons at the bottom right, in the same voice and camera rooms as Legend Mod players; cameras show on the players' cells. Microphone and camera off until you turn them on.
// @homepage     https://www.legendmod.ml/
// @author       Jimboy3100
// @license      MIT
// @icon         https://jimboy3100.github.io/LMexpress/assets/icons/CropedImage128.gif
// @match        https://agar.io/*
// @updateURL    https://jimboy3100.github.io/LMexpress/addons/legend-voice.user.js
// @downloadURL  https://jimboy3100.github.io/LMexpress/addons/legend-voice.user.js
// @run-at       document-start
// @noframes
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @sandbox      JavaScript
// @inject-into  page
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
 * "Agario Voice Chat Rooms", Greasy Fork 31353). Three round buttons at the bottom right, nothing else: the speaker
 * (on by default: joined to the voice room and hearing the others; off: all sound muted, and the room left while the
 * microphone is off too), the microphone (off by default; the browser asks for the permission at its first press) and
 * the camera (off by default; the permission asked at its first press, after the consent).
 * The voice is the adapter lib/lm-voice-page.js on the shared core LMexpress/modules/voice/voice-core.js, driven
 * through its window._lmVoicePage calls (join, leave, setMic, setDeafened, state, watch): one voice implementation,
 * the same relay (opcode 9 room, opcode 48 voice) and rooms as Legend Mod's in-game voice. The first click on the page
 * unlocks the audio playback (the adapter's pointerdown).
 * The room is Legend Mod's (server token, party code), with no clan tag, so players of Legend Mod and of this script on
 * the same server and party hear each other. The server token and the party come from the address of agar.io's
 * game socket: window.WebSocket is wrapped only to read the URL it is opened with (every argument goes through as it
 * is; no message, send or event of the socket is touched), and the token is made by Legend Mod's own server codec
 * (app-server-session.js lm-server-codec with runtime-globals.js's region packing, read by address like the tests
 * read them); without the codec the server part is DEFAULT_ROOM. A new game socket (another server or party) joins the
 * new room with the same buttons. On a page with Legend Mod (which has its own voice) it does nothing.
 * Cameras (#245, owner 2026-12-16): Legend Mod's live camera skins, LMexpress/modules/voice/camera-skins.js, loaded with
 * this script's host (window.LmCameraSkinsHost: the same server token and party, the nick of the last spawn): the same
 * camera room as Legend Mod players, who see this player's camera on his cells, and receiving always on. The pictures
 * are drawn on agar.io's own cells, found by their nick where agar.io draws it on the game canvas (3.2: also cells
 * without a skin), clipped to the cell's circle under the nick. No game traffic is changed.
 * The buttons sit over the game view (above the bottom of agar.io's canvas); agar.io's bottom ad strip (#adsBottom)
 * is hidden (owner 2026-12-16), so the game uses the whole height. */
(function () {
    'use strict';
    var HOST = 'https://www.legendmod.ml/';
    // in load order: the translations (site.voice texts), the room codec, the shared core, the camera skins, the adapter
    var SCRIPTS = ['lib/lm-i18n.js', 'LMexpress/engine/core/protocols/ppv7.js', 'LMexpress/modules/voice/voice-core.js',
        'LMexpress/modules/voice/camera-skins.js', 'lib/lm-voice-page.js'];
    // the room's server part when Legend Mod's codec is not available: every userscript player of one party meets there
    var DEFAULT_ROOM = 'agar.io';
    // the name saved by the adapter at a join (lib/lm-voice-page.ts NICK_KEY)
    var NICK_KEY = 'lmVoicePageNick';
    var ROOT_ID = 'lm-voice-us';
    var SPEAKER_ID = 'lm-voice-us-speaker';
    var MIC_ID = 'lm-voice-us-mic';
    var CAM_ID = 'lm-voice-us-cam';
    // the cameras' nicks, the hooks and the buttons' place checked every CAM_MS
    var CAM_MS = 1000;
    // the bounded watch: 200 checks of 1.5 s (5 minutes) put the buttons back if the page takes them out
    var MAX_CHECKS = 200;
    var CHECK_MS = 1500;

    // the typed room name or server token, else the game server's token, else the shared default
    function roomServer(typed: string, token?: string): string {
        var s = String(typed || '').trim().slice(0, 120);
        return s || String(token || '').slice(0, 255) || DEFAULT_ROOM;
    }
    // agar.io's game servers (not this script's relay socket or any other)
    function gameSocketUrl(url: string): boolean {
        return /^wss?:\/\/[^/?#]*(?:\.agar\.io|agario\.miniclippt\.com)(?::\d+)?(?:[/?#]|$)/i.test(url);
    }
    // the party as Legend Mod reads it from the game socket's address (application.createServerToken)
    function partyFromSocket(url: string): string {
        var m = /party_id=([A-Z0-9]{6})/.exec(url);
        return m && m[1] ? m[1] : '';
    }
    // Legend Mod's own server codec, cut out of its two scripts by the markers the tests use (no second copy)
    var CODEC_FILES = ['LMexpress/engine/core/boot/runtime-globals.js', 'LMexpress/engine/core/app/app-server-session.js'];
    function codecSource(runtimeGlobals: string, serverSession: string): string {
        var ra = runtimeGlobals.indexOf('const ranges');
        var aw = runtimeGlobals.indexOf('const awsRegions');
        var rb = aw < 0 ? -1 : runtimeGlobals.indexOf('];', aw);
        var ca = serverSession.indexOf('/* lm-server-codec:begin */');
        var cb = ca < 0 ? -1 : serverSession.indexOf('/* lm-server-codec:end */', ca);
        if (ra < 0 || rb < ra || cb < ca) return '';
        return runtimeGlobals.slice(ra, rb + 2) + '\n' + serverSession.slice(ca, cb);
    }
    type Derive = (ws: string, isRoomUrl: undefined) => { text: string | null | undefined };
    function makeDerive(src: string): Derive | null {
        if (!src) return null;
        try {
            var fn = new Function(src + '\nreturn deriveServerIdentity;')() as unknown;
            return typeof fn === 'function' ? fn as Derive : null;
        } catch (_) { return null; }
    }
    // window.WebSocket wrapped only to read the URL each socket is opened with: the same constructor, prototype,
    // constants and instanceof (a Proxy), every argument passed through unchanged; nothing of a socket is touched
    function wrapSocket(win: { WebSocket: typeof WebSocket }, onUrl: (url: string) => void): typeof WebSocket {
        var Native = win.WebSocket;
        var wrapped = new Proxy(Native, {
            construct: function (target, args, newTarget) {
                try { onUrl(String(args[0])); } catch (_) { }
                return Reflect.construct(target, args, newTarget) as object;
            }
        });
        win.WebSocket = wrapped;
        return wrapped;
    }

    if (typeof module === 'object' && module && module.exports) {
        module.exports = { HOST: HOST, SCRIPTS: SCRIPTS, DEFAULT_ROOM: DEFAULT_ROOM, CODEC_FILES: CODEC_FILES,
            roomServer: roomServer, gameSocketUrl: gameSocketUrl, partyFromSocket: partyFromSocket, codecSource: codecSource,
            makeDerive: makeDerive, wrapSocket: wrapSocket };
        return;
    }
    if (location.host !== 'agar.io') return;

    // the game socket's address (the last one opened), the token made of it, and the room joined
    var gameUrl = '';
    var derive: Derive | null = null;
    var codecDone = false;
    var joinedServer = '';
    var joinedParty = '';
    // the player's choices: the speaker on, the microphone off
    var speakerOn = true;
    var micOn = false;
    // the page's own window (the userscript manager may run this script in a sandbox with its own window object)
    var pageWin = (typeof unsafeWindow !== 'undefined' && unsafeWindow ? unsafeWindow : window) as unknown as Window;
    var NativeSocket = pageWin.WebSocket;
    // each game socket is another game connection (a camera started for one ends with it)
    var socketSeq = 0;
    var socketProxy = wrapSocket(pageWin as unknown as { WebSocket: typeof WebSocket }, function (url) {
        if (!gameSocketUrl(url)) return;
        gameUrl = url;
        socketSeq++;
        follow();
    });
    function serverToken(): string {
        if (!derive || !gameUrl) return '';
        try { return String(derive(gameUrl, undefined).text || ''); } catch (_) { return ''; }
    }
    function loadCodec(): void {
        Promise.all(CODEC_FILES.map(function (f) {
            return fetch(HOST + f, { credentials: 'omit' }).then(function (r) { return r.ok ? r.text() : ''; });
        })).then(function (t) {
            derive = makeDerive(codecSource(t[0] || '', t[1] || ''));
            codecDone = true;
            follow();
        }, function () { codecDone = true; follow(); });
    }

    // Legend Mod on this page (its loader or its key handler marks the page): it has its own voice
    function legendModPage(): boolean {
        var de = document.documentElement;
        return !!(pageWin.legendmod || document.getElementById('server-token') ||
            (de && (de.hasAttribute('data-lm-loader') || de.hasAttribute('data-lm-hotkeys'))));
    }

    // the adapter's calls, once lib/lm-voice-page.js has started (an older cached copy without them counts as none)
    function api(): NonNullable<Window['_lmVoicePage']> | null {
        var a = pageWin._lmVoicePage;
        return a && typeof a.join === 'function' ? a : null;
    }
    // the name typed in agar.io, else the one saved at the last join
    function nickName(): string {
        var game = document.getElementById('nick') as HTMLInputElement | null;
        var n = game && game.value ? game.value.trim() : '';
        if (!n) { try { n = localStorage.getItem(NICK_KEY) || ''; } catch (_) { } }
        // i18n-ok: a nick sent to the voice room, not a text of this page
        return (n || 'Unnamed').slice(0, 24);
    }

    // the camera skins of Legend Mod (camera-skins.js), once loaded
    function cams(): LmCameraSkinsApi | null {
        var c = pageWin.LmCameraSkins;
        return c && typeof c.videoFor === 'function' ? c : null;
    }
    // the nick of the cells: the one the player spawned with last (agar.io's onPlayerSpawn), before that the menu's
    var playNick = '';
    function cellNick(): string {
        if (playNick) return playNick;
        var game = document.getElementById('nick') as HTMLInputElement | null;
        return game && game.value ? game.value.trim().slice(0, 24) : '';
    }
    // the host of camera-skins.js on this page (read by that script when it loads)
    var camHost: LmCameraSkinsHost = {
        room: function () {
            if (retired || !gameUrl || !codecDone) return null;
            // i18n-ok: a nick sent to the camera room, not a text of this page
            return { server: roomServer('', serverToken()), party: partyFromSocket(gameUrl), nick: cellNick() || 'Unnamed' };
        },
        connection: function () { return retired || !gameUrl ? '' : 'game' + socketSeq; },
        receive: function () { return !retired; },
        consent: function () { return typeof pageWin.confirm === 'function' && pageWin.confirm(text('camConsent')); }
    };
    // the camera button pressed before camera-skins.js loaded: started once it has
    var camWanted = false;

    // The voice as the two buttons want it: in the room of the game socket while the speaker or the microphone is on
    // (a new server or party joins the new room), the speaker muted while it is off, the microphone as chosen; the room
    // left when both are off. Waits for the game socket and the codec (a few seconds at most).
    var following = false;
    function follow(): void {
        var a = api();
        if (retired || !a || legendModPage()) return;
        if (!speakerOn && !micOn) {
            if (a.state().inRoom) a.leave();
            joinedServer = joinedParty = '';
            return;
        }
        if (!gameUrl || !codecDone) return;
        var server = roomServer('', serverToken());
        var party = partyFromSocket(gameUrl);
        following = true;
        try {
            if (!a.state().inRoom || server !== joinedServer || party !== joinedParty) {
                joinedServer = server;
                joinedParty = party;
                a.join(server, party, nickName());
            }
            a.setDeafened(!speakerOn);
            a.setMic(micOn);
        } finally { following = false; }
        render();
    }

    // the buttons' titles: the site.voice texts once lib/lm-i18n.js has them, else these
    // i18n-ok: the English of site.voice.deafen, undeafen, micOn, micOff, camOn, camOff, camConsent (before the language files load)
    var EN: Record<string, string> = { deafen: 'Mute all sound', undeafen: 'Unmute all sound', micOn: 'Turn microphone on', micOff: 'Turn microphone off', camOn: 'Turn camera on', camOff: 'Turn camera off', camConsent: 'Your camera picture (no sound) becomes the skin of your cells for the Legend Mod and Legend Voice players on this server. Anyone who sees it can record it, and it may show who and where you are. It goes through the Legend Mod relay server. Start the camera?' };
    function text(key: string): string {
        var full = 'site.voice.' + key;
        var tr = (pageWin as unknown as { lmT?: (key: string) => string }).lmT;
        var v = typeof tr === 'function' ? tr(full) : '';
        return v && v !== full ? v : EN[key] || key;
    }
    function setLook(b: HTMLElement | null, on: boolean, title: string): void {
        if (!b) return;
        if (b.getAttribute('aria-pressed') !== String(on)) b.setAttribute('aria-pressed', String(on));
        if (b.title !== title) { b.title = title; b.setAttribute('aria-label', title); }
    }
    // the buttons show the adapter's state (a refused microphone is shown off) and the voice status or error
    function render(): void {
        var a = api();
        var st = a ? a.state() : null;
        // a microphone the browser refused (or that failed) in the room: shown off; not while follow() moves rooms
        if (st && micOn && !following && st.inRoom && !st.mic) micOn = false;
        var note = st ? (st.error || (st.inRoom ? st.status : '')) : loadError;
        setLook(document.getElementById(SPEAKER_ID), speakerOn, text(speakerOn ? 'deafen' : 'undeafen') + (note ? '\n' + note : ''));
        setLook(document.getElementById(MIC_ID), micOn, text(micOn ? 'micOff' : 'micOn'));
        var c = cams();
        var cs = c ? c.state() : null;
        var camOn = cs ? cs.sending || cs.starting : camWanted;
        setLook(document.getElementById(CAM_ID), camOn, text(camOn ? 'camOff' : 'camOn'));
        camList();
        place();
    }

    function toggleSpeaker(): void {
        speakerOn = !speakerOn;
        follow();
        render();
    }
    function toggleMic(): void {
        micOn = !micOn;
        follow();
        render();
    }
    function toggleCam(): void {
        var c = cams();
        if (c) c.toggle();
        else camWanted = !camWanted;
        render();
    }

    /* ---- the cameras on agar.io's cells ---- */
    // A cell is found by its nick where agar.io draws that nick on the game canvas (#canvas): fillText or strokeText of
    // the nick there, or drawImage of a canvas the nick was written on (a cached nick picture). Its circle is the last
    // arc drawn on the game canvas before the nick, when the nick's centre lies inside it (agar.io fills a cell's circle,
    // then its skin, then its nick). The camera's latest frame is drawn there, clipped to that circle, just before the
    // nick (which stays readable), with or without a skin. Own cells: the nick of the last spawn (or the menu's) while
    // this player's camera is live; other cells: the nicks whose camera camera-skins.js shows. While no camera is shown
    // each hooked call costs one check; no game traffic is touched.
    // a cell nick and its camera (null: this player's own)
    var camNicks = new Map<string, string | null>();
    // the last text written on each other canvas (agar.io's cached nick pictures)
    var canvasText = new WeakMap<object, string>();
    // the last arc on the game canvas (the circle of the cell drawn now)
    var arcX = 0, arcY = 0, arcR = 0, arcOn = false;
    // one picture per drawn nick (strokeText and fillText of one nick draw it once)
    var lastKey = '', lastAt = 0;
    interface Hook { proto: Record<string, unknown>; name: string; orig: unknown; wrap: unknown }
    var hooks: Hook[] = [];
    var mcProto: Record<string, unknown> | null = null;
    var spawnOrig: ((...a: unknown[]) => unknown) | null = null;
    var spawnWrap: ((...a: unknown[]) => unknown) | null = null;
    var gameCanvas: HTMLElement | null = null;
    var camTimer: ReturnType<typeof setInterval> | null = null;

    function isGame(ctx: { canvas?: unknown }): boolean {
        if (!gameCanvas || !gameCanvas.isConnected) gameCanvas = document.getElementById('canvas');
        return !!gameCanvas && ctx.canvas === gameCanvas;
    }

    // the camera of a nick drawn at (cx, cy) on the game canvas, inside the last arc when that arc holds the point
    function drawCam(ctx: CanvasRenderingContext2D, nick: string, cx: number, cy: number): void {
        if (!arcOn || !(arcR > 0)) return;
        var dx = cx - arcX, dy = cy - arcY;
        if (dx * dx + dy * dy > arcR * arcR) return;
        var who = camNicks.get(nick);
        if (who === undefined) return;
        var key = nick + '|' + arcX + '|' + arcY + '|' + arcR;
        var now = performance.now();
        if (key === lastKey && now - lastAt < 8) return;
        var c = cams();
        var v = c ? c.videoFor(who) : null;
        // only a frame that is ready; else agar.io's own cell stays as it is (its colour is never changed)
        if (!v || !(v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0)) return;
        lastKey = key;
        lastAt = now;
        var vw = v.videoWidth, vh = v.videoHeight, d = arcR * 2;
        var scale = Math.max(d / vw, d / vh);
        var w = vw * scale, h = vh * scale;
        ctx.save();
        try {
            ctx.beginPath();
            ctx.arc(arcX, arcY, arcR, 0, Math.PI * 2);
            ctx.clip();
            ctx.drawImage(v, 0, 0, vw, vh, arcX - w / 2, arcY - h / 2, w, h);
        } catch (_) { }
        ctx.restore();
    }

    // one method of CanvasRenderingContext2D wrapped once (given back by retire when nothing wrapped it after us)
    function hook(proto: Record<string, unknown>, name: string, before: (ctx: CanvasRenderingContext2D, args: unknown[]) => void): void {
        var orig = proto[name];
        if (typeof orig !== 'function') return;
        var o = orig as (...a: unknown[]) => unknown;
        var wrap = function (this: CanvasRenderingContext2D, ...args: unknown[]): unknown {
            try { before(this, args); } catch (_) { }
            return o.apply(this, args);
        };
        proto[name] = wrap;
        hooks.push({ proto: proto, name: name, orig: orig, wrap: wrap });
    }

    function onText(ctx: CanvasRenderingContext2D, args: unknown[]): void {
        var text = args[0];
        if (typeof text !== 'string') return;
        if (!isGame(ctx)) { if (ctx.canvas) canvasText.set(ctx.canvas, text); return; }
        if (camNicks.size && camNicks.has(text)) drawCam(ctx, text, +(args[1] as number), +(args[2] as number));
    }

    function installDraw(): void {
        if (hooks.length || retired) return;
        var Ctx = (pageWin as unknown as { CanvasRenderingContext2D?: { prototype: unknown } }).CanvasRenderingContext2D;
        if (!Ctx) return;
        var proto = Ctx.prototype as Record<string, unknown>;
        hook(proto, 'arc', function (ctx, args) {
            if (!camNicks.size || !isGame(ctx)) return;
            arcX = +(args[0] as number);
            arcY = +(args[1] as number);
            arcR = +(args[2] as number);
            arcOn = true;
        });
        hook(proto, 'fillText', onText);
        hook(proto, 'strokeText', onText);
        hook(proto, 'drawImage', function (ctx, args) {
            if (!camNicks.size) return;
            var src = args[0];
            if (!src || typeof src !== 'object') return;
            var text = canvasText.get(src);
            if (text === undefined || !camNicks.has(text) || !isGame(ctx)) return;
            var s = src as { width?: number; height?: number };
            var n = args.length, x: number, y: number, w: number, h: number;
            if (n >= 9) { x = +(args[5] as number); y = +(args[6] as number); w = +(args[7] as number); h = +(args[8] as number); }
            else if (n >= 5) { x = +(args[1] as number); y = +(args[2] as number); w = +(args[3] as number); h = +(args[4] as number); }
            else { x = +(args[1] as number); y = +(args[2] as number); w = +(s.width || 0); h = +(s.height || 0); }
            drawCam(ctx, text, x + w / 2, y + h / 2);
        });
    }

    // agar.io's onPlayerSpawn (its MC object, as the Video Skins userscript hooks it) wrapped once: the nick the cells
    // carry is the menu's at the spawn
    function installSpawn(): void {
        if (spawnWrap || retired) return;
        var mc = (pageWin as unknown as { MC?: unknown }).MC;
        if (!mc || (typeof mc !== 'object' && typeof mc !== 'function')) return;
        var proto = Object.getPrototypeOf(mc) as Record<string, unknown> | null;
        var orig = proto ? proto['onPlayerSpawn'] : null;
        if (!proto || typeof orig !== 'function') return;
        var o = orig as (...a: unknown[]) => unknown;
        var wrap = function (this: unknown, ...args: unknown[]): unknown {
            var game = document.getElementById('nick') as HTMLInputElement | null;
            playNick = game && game.value ? game.value.trim().slice(0, 24) : '';
            return o.apply(this, args);
        };
        proto['onPlayerSpawn'] = wrap;
        mcProto = proto;
        spawnOrig = o;
        spawnWrap = wrap;
    }

    // the nicks with a camera now: this player's own (as soon as his camera is live) and the ones camera-skins.js shows
    // (at most its camera room's size); never an empty nick
    function camList(): void {
        camNicks.clear();
        var c = cams();
        if (!c || retired) return;
        var st = c.state();
        for (var i = 0; i < st.shown.length; i++) if (st.shown[i]) camNicks.set(st.shown[i]!, st.shown[i]!);
        var mine = cellNick();
        if (st.sending && mine) camNicks.set(mine, null);
        if (!camNicks.size) arcOn = false;
    }

    // every CAM_MS: the hooks once agar.io has them, a camera pressed before the camera skins loaded, the nicks
    function syncCams(): void {
        if (retired) return;
        installDraw();
        installSpawn();
        var c = cams();
        if (c && camWanted) { camWanted = false; c.start(); }
        render();
    }

    // the buttons sit inside the game view: above the bottom and left of the right edge of agar.io's canvas
    function place(): void {
        if (!root) return;
        var cv = document.getElementById('canvas');
        var below = 0, beside = 0;
        if (cv) {
            var r = cv.getBoundingClientRect();
            below = Math.max(0, window.innerHeight - r.bottom);
            beside = Math.max(0, window.innerWidth - r.right);
        }
        var b = (below + 12) + 'px', s = (beside + 12) + 'px';
        if (root.style.bottom !== b) root.style.setProperty('bottom', b, 'important');
        if (root.style.right !== s) root.style.setProperty('right', s, 'important');
    }

    // the buttons' place and look win over the game page's own button styles (!important; place() moves them inside the
    // game view); a line crosses the icon out while off. agar.io's bottom ad strip is hidden (owner 2026-12-16).
    var CSS = '#adsBottom{display:none!important}' +
        '#' + ROOT_ID + '{position:fixed!important;right:12px!important;bottom:12px!important;z-index:2147483000!important;' +
        'display:flex!important;gap:6px;visibility:visible!important;opacity:1!important;margin:0!important;padding:0!important}' +
        '#' + ROOT_ID + ' button{display:block!important;width:36px!important;height:36px!important;margin:0!important;padding:0!important;' +
        'border:1px solid rgba(255,255,255,.25);border-radius:50%;background:rgba(124,58,237,.9);color:#fff;cursor:pointer;line-height:0;' +
        'box-shadow:0 2px 6px rgba(0,0,0,.4)}' +
        '#' + ROOT_ID + ' button[aria-pressed=false]{background:rgba(60,60,72,.9)}' +
        '#' + ROOT_ID + ' svg{display:inline-block!important;width:18px;height:18px;vertical-align:middle}' +
        '#' + ROOT_ID + ' button[aria-pressed=true] .off{display:none}';
    // a speaker, a microphone and a camera (drawn, no icon font on agar.io), with the line shown while off
    var STRIKE = '<path class="off" d="M3 3l18 18" stroke="currentColor" stroke-width="2.5" fill="none"/>';
    var ICONS: Record<string, string> = {
        speaker: '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/>',
        mic: '<path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/>',
        cam: '<path d="M17 10.5V7a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3.5l4 4v-11l-4 4z"/>'
    };

    var root: HTMLElement | null = null;
    var style: HTMLStyleElement | null = null;
    // V246-R23/R25: one ordered loader: the next script to load (a failed one is tried again at the next press), the
    // load running, and its generation (retiring ends a load in flight: its late onload loads nothing more)
    var nextScript = 0;
    var loading = false;
    var loadGen = 0;
    var loadError = '';
    var retired = false;

    function loadScripts(gen: number): void {
        if (gen !== loadGen || retired) return;
        if (nextScript >= SCRIPTS.length) {
            loading = false;
            var a = api();
            // V246-R23: every script ran but the adapter did not start (an older or broken copy): said, not hidden
            // i18n-ok: the language files may be what failed
            if (!a) { loadError = 'Legend Voice could not be started. Reload the page to try again.'; render(); return; }
            a.watch(render);
            follow();
            if (camTimer === null) camTimer = setInterval(syncCams, CAM_MS);
            syncCams();
            return;
        }
        var s = document.createElement('script');
        s.src = HOST + SCRIPTS[nextScript];
        s.charset = 'utf-8';
        s.async = false;
        if (nextScript === 0) s.setAttribute('data-areas', 'site-voice');
        s.onload = function () {
            if (gen !== loadGen) return;
            nextScript++;
            loadScripts(gen);
        };
        s.onerror = function () {
            if (gen !== loadGen) return;
            loading = false;
            if (s.parentNode) s.parentNode.removeChild(s);
            // i18n-ok: the language files may be the part that did not load
            loadError = 'Legend Voice could not be loaded. Press a voice button to retry.';
            render();
        };
        (document.head || document.documentElement).appendChild(s);
    }
    // the scripts loaded once (a failed load is tried again from the script that failed)
    function start(): void {
        if (retired || loading || nextScript >= SCRIPTS.length) return;
        loading = true;
        loadError = '';
        loadScripts(++loadGen);
    }

    function ensureStyle(): void {
        if (style && style.isConnected) return;
        style = document.createElement('style');
        style.textContent = CSS;
        (document.head || document.documentElement).appendChild(style);
    }

    function makeButton(id: string, icon: string, onPress: () => void): HTMLButtonElement {
        var b = document.createElement('button');
        b.type = 'button';
        b.id = id;
        b.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + icon + STRIKE + '</svg>';
        b.addEventListener('click', function (e: Event) {
            e.preventDefault();
            e.stopPropagation();
            start();
            onPress();
            b.blur();
        });
        return b;
    }

    function mount(): void {
        if (retired || !document.body || legendModPage()) return;
        ensureStyle();
        if (root && root.isConnected) return;
        var old = document.getElementById(ROOT_ID);
        if (old) old.remove();
        var el = document.createElement('div');
        el.id = ROOT_ID;
        // the adapter starts for these buttons without a form (lib/lm-voice-page.ts init)
        el.setAttribute('data-vp-embedded', '');
        el.append(makeButton(SPEAKER_ID, ICONS['speaker']!, toggleSpeaker), makeButton(MIC_ID, ICONS['mic']!, toggleMic),
            makeButton(CAM_ID, ICONS['cam']!, toggleCam));
        // keys and the wheel on the buttons stay there (agar.io splits, ejects and zooms on the window's keys and wheel)
        ['keydown', 'keyup', 'keypress', 'wheel'].forEach(function (type) {
            el.addEventListener(type, function (e: Event) { e.stopPropagation(); });
        });
        document.body.appendChild(el);
        root = el;
        render();
        place();
        window.addEventListener('resize', place);
        // the canvas takes the height the hidden ad strip had
        try { pageWin.dispatchEvent(new Event('resize')); } catch (_) { }
        // camera-skins.js reads its host when it loads
        pageWin.LmCameraSkinsHost = camHost;
        // the speaker is on by default: the voice starts with the page
        if (nextScript === 0 && !loading) loadCodec();
        start();
    }

    // V246-R25: Legend Mod found on the page (it has its own voice): the room left, the adapter disposed (its
    // listeners and any later connection), a load in flight ended, the buttons and style removed and the WebSocket
    // constructor given back when nothing wrapped it after this script. Once; nothing runs afterwards.
    function retire(): void {
        if (retired) return;
        retired = true;
        loadGen++;
        loading = false;
        var a = pageWin._lmVoicePage;
        if (a && typeof a.dispose === 'function') { try { a.dispose(); } catch (_) { } }
        // the camera stops now; receiving ends at camera-skins' next tick (its host says no)
        var c = cams();
        if (c) { try { c.stop(); } catch (_) { } }
        if (camTimer) { clearInterval(camTimer); camTimer = null; }
        for (var i = 0; i < hooks.length; i++) { var h = hooks[i]!; if (h.proto[h.name] === h.wrap) h.proto[h.name] = h.orig; }
        hooks = [];
        if (mcProto && spawnWrap && mcProto['onPlayerSpawn'] === spawnWrap && spawnOrig) mcProto['onPlayerSpawn'] = spawnOrig;
        spawnWrap = null;
        camNicks.clear();
        window.removeEventListener('resize', place);
        if (root) { root.remove(); root = null; }
        if (style) { style.remove(); style = null; }
        if (pageWin.WebSocket === socketProxy) pageWin.WebSocket = NativeSocket;
        gameUrl = '';
        if (timer) { clearInterval(timer); timer = null; }
    }

    // the microphone from the userscript manager's menu too
    if (typeof GM_registerMenuCommand === 'function') {
        // i18n-ok: the userscript manager's menu, before any language file
        try { GM_registerMenuCommand('Legend Voice: microphone on/off', function () { if (!document.body) return; mount(); start(); toggleMic(); }); } catch (_) { }
    }

    // Bounded watch (MAX_CHECKS x CHECK_MS): the buttons are put back when the game page takes them (or their style)
    // out, and a Legend Mod that starts later retires everything. Each join checks for Legend Mod too.
    var checks = 0;
    var timer: ReturnType<typeof setInterval> | null = setInterval(function () {
        checks++;
        if (legendModPage()) { retire(); return; }
        mount();
        if (checks >= MAX_CHECKS && timer) { clearInterval(timer); timer = null; }
    }, CHECK_MS);
    mount();
})();
declare var module: { exports: unknown } | undefined;
