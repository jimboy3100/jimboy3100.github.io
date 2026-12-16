// @ts-check
/* replay-runtime.js — Replay playback controller, seek/pause/bar, and timeline helpers.
 * Extracted from LMexpress/engine/ogario.v4.js (L93597-L93833).
 */


/* An empty world before a replay starts (also used by Replay Studio to seek back). */
function lmReplayResetWorld(owns?: () => boolean): boolean {
    /* #146 LM-B36 / RA-10-02: a replacement connection or a newer same-socket seek owns the
     * client from then on. Do not clear its clock or map event when an old hook returns. */
    var l = legendmod, seq = l._connectSeq, sock = l.socket;
    var current = function () {
        return legendmod === l && l._connectSeq === seq && l.socket === sock && (!owns || owns());
    };
    if (!current()) return false;
    /* the skins map stays: a seek back keeps the recording's skins, and the live recording's game
     * info gets no entry (the server change before the replay saved and emptied it already) */
    application.flushData(true)
    if (!current()) return false;
    /* the world collections, colours per nick, cell identities, jelly index, the ghost list's board
     * rows and the world epoch (AP-01: a compressed 102 message still inflating is dropped): the
     * world reset's 'replay' scope (world-session.js _lmWorldReset) */
    l._lmWorldReset('replay', 'replay world reset')
    if (!current()) return false;
    var epoch = l._lmProtoEpoch;
    /* the merge timing of the world before (a seek, also to the same time, rebuilds it quietly
     * from the packets; the readers already see the new epoch as unknown) */
    if (window._lmHooks) window._lmHooks.emit('replayWorldReset', {});
    if (!current() || l._lmProtoEpoch !== epoch) return false;
    /* AP-04: the opcode-242 server clock was the world before's (a seek handles the recording's
     * 242 again; readers treat null as no anchor and the 242 handler makes a new one) */
    l._lmServerClock = null;
    /* the Expanding Land map event (zone, map deformation) of the world before, as connect() ends
     * it: a seek handles the recording's opcode 200 again (Replay Studio carries mapEvent across a
     * "clear all" checkpoint) */
    if (typeof l._lmResetMapEvent === 'function') l._lmResetMapEvent();
    return current() && l._lmProtoEpoch === epoch;
}
window.lmReplayResetWorld = lmReplayResetWorld;
/* AP-04: the recording's time (ms) at the playback position: the packet being handled
 * (window._lmRpAt, set by Replay Studio's handle) or else the last one handled
 * (playingReplayRecord: packets handled). The times are the recording's own (the Studio's
 * sidecar times, or those of a recording made in this visit, ._lm.t). null outside a replay or
 * when the recording has no time for that packet: lmNativeServerNow then gives no server time. */
/**
 * @param {LmConnection | null | undefined} lm
 * @returns {number | null}
 */
function lmReplayClockMs(lm: LmConnection | null | undefined): number | null {
    if (!lm || !lmIsReplayConn(lm)) return null;
    var arr = lm.playingReplayServer && window.RecordedProtocol ? window.RecordedProtocol[lm.playingReplayServer] : null;
    if (!arr) return null;
    var side = arr._lmSide, t = side && side.t && side.t.length ? side.t : arr._lm && arr._lm.t;
    if (!t) return null;
    /* RP-CLOCK: between the slices of a seek or a step backwards the Studio's committed position (the
     * packets handled, never the target the replay bar holds); null (not the main client, no session):
     * the public count. 0 handled gives -1: unknown */
    var rs = lmReplayStudioApi(), cp = rs && typeof rs.committedPosition === 'function' ? rs.committedPosition(lm) : null;
    var at = typeof window._lmRpAt === 'number' && window._lmRpAt >= 0 ? window._lmRpAt : cp !== null ? cp - 1 : (lm.playingReplayRecord | 0) - 1;
    var v = at >= 0 ? t[at] : undefined;
    return typeof v === 'number' && isFinite(v) ? v : null;
}
window.lmReplayClockMs = lmReplayClockMs;
/* Replay Studio (LMexpress/modules/replaystudio.js seekTo) rebuilds a seek or a step backwards by
 * handling the recording's packets again. While it does, window._lmReplayQuiet is set and the
 * packets change only the world: no sounds (playSound), LMEvents, toasts (the Studio puts a silent
 * toastr in place meanwhile), death recap eats (deathrecap.js), spawn / death / respawn handling,
 * menu, Game Over card, death effects or restart reconnect. 2: the chat lines of this packet are
 * still in the chat box, so displayChatMessage adds none. Every chat line of a replay packet keeps
 * its session (window._lmRpSess) and packet (window._lmRpAt); seeking back to packet from takes
 * the lines of that packet and later ones out of the chat box and the chat histories, so the chat
 * shows the lines up to the replayed moment, each once. */
/**
 * @param {unknown} sess the session (window._lmRpSess) the lines were stamped with
 * @param {number} from
 */
function lmReplayChatCut(sess: unknown, from: number) {
    /** @param {{ rp?: unknown, rpi: number } | null | undefined} e a chat history entry (rpi is there whenever rp is: e.rp === sess is checked first) */
    var mine = function (e: { rp?: unknown, rpi: number } | null | undefined) { return e && e.rp === sess && e.rpi >= from; };
    var app = window.application, cut = 0;
    [app && app.chatHistory, app && app.commandHistory].forEach(/** @param {{ rp?: unknown, rpi: number }[] | null | undefined} h */ function (h: { rp?: unknown, rpi: number }[] | null | undefined) {
        if (!h) return;
        for (var i = h.length - 1; i >= 0; i--) if (mine(h[i])) h.splice(i, 1);
    });
    var box = document.getElementById('chat-box'), kids = box && box.children;
    for (var k = kids ? kids.length - 1 : -1; k >= 0; k--) {
        /* kids is set while k >= 0 (k starts at -1 without it), and kids are box's children */
        var el = /** @type {HTMLCollection} */ ((kids) as HTMLCollection)[k];
        if (el.getAttribute && el.getAttribute('data-lm-rp') === String(sess) && +/** @type {string} a line with data-lm-rp (checked first) has data-lm-rpi too */ ((el.getAttribute('data-lm-rpi')) as string) >= from) { /** @type {HTMLElement} */ ((box) as HTMLElement).removeChild(el); cut++; }
    }
    if (cut && window.jQuery) { try { $('#chat-box').perfectScrollbar('update'); } catch (e) { } }
    return cut;
}
window.lmReplayChatCut = lmReplayChatCut;
/* LMEvents 'replayStart' / 'replayStop': once per replay (seeking restarts the playback
 * without a new event); the data is built only while a script listens. start: the packet
 * the playback starts at (Replay Studio passes it). */
/**
 * @param {boolean} on
 * @param {string} [reason]
 * @param {number | string} [start]
 */
function _lmEvReplay(on: boolean, reason?: string, start?: number | string) {
    if (!!window._lmEvReplayOn === on) return;
    window._lmEvReplayOn = on;
    if (on) {
        if (!window.LMEvents._has('replayStart')) return;
        var rec = window.RecordedProtocol && window.legendmod && window.RecordedProtocol[String(window.legendmod.playingReplayServer)];
        window.LMEvents.emit('replayStart', { packets: rec && rec.length ? Math.max(0, rec.length - 2) : 0, start: Math.max(0, parseInt(/** @type {string} parseInt makes a number a string itself */ ((start) as string), 10) || 0) });
    } else {
        if (window.LMEvents._has('replayStop')) window.LMEvents.emit('replayStop', { reason: reason === 'left' ? 'left' : 'stopped' });
        try { if (window.application && typeof window.application._lmApplySpfxBindings === 'function') window.application._lmApplySpfxBindings(); } catch (e) { }
    }
}
/* lmSetReplayPaused / lmSetReplayQuiet: the one writers (centralized-state STATE-14) of the replay
 * pause flag (read by the replay bar and the phone pause button) and of the quiet rebuild flag
 * (Replay Studio handle(): 1 while a packet is shown again or skipped over, 2 while its chat lines
 * are still in the chat box, else 0) */
function lmSetReplayPaused(on: boolean): void { var w: LmReplayFlagsWrite = window; w._lmReplayPaused = !!on; }
function lmSetReplayQuiet(q: 0 | 1 | 2): void { var w: LmReplayFlagsWrite = window; w._lmReplayQuiet = q; }
/* the one reader of window.LMReplayStudio in this file (null until replaystudio.js has run); here, with
 * lmReplayLeave, inside the part the tests take with the setters (lib/source-paths.ts readReplaySetters) */
function lmReplayStudioApi(): LmReplayStudioApi | null { return window.LMReplayStudio || null; }
/* lmReplayLeave: the replay is left, the one owner of that sequence (issue 115 P15). Callers:
 * world/ws-replay.js replayfunctions (a live server was joined) and modules/practice.js start (Practice
 * started, its first start only, once its stand-in URL is set, so Replay Studio sees no replay). Replay
 * Studio ends its session ('left': skins back, Dying Light, overlay; a pending join stays with its
 * holder), replayStop 'left' is sent once (_lmEvReplay is idempotent; the Studio sends it itself when it
 * drives), the pause flag goes, and the replay watched last is no longer kept from the memory budget as
 * the playing one. */
function lmReplayLeave(lm: LmConnection | null | undefined): void {
    var rs = lmReplayStudioApi();
    if (rs && typeof rs.dispose === 'function') { try { rs.dispose('left'); } catch (e) { } }
    if (window._lmEvReplayOn && typeof _lmEvReplay === 'function') { try { _lmEvReplay(false, 'left'); } catch (e) { } }
    lmSetReplayPaused(false);
    if (lm) lm.playingReplayServer = null;
    try { if (window.application && typeof window.application._lmApplySpfxBindings === 'function') window.application._lmApplySpfxBindings(); } catch (e) { }
}
/* #253 ROOT-A14-03: a Replay Studio checkpoint of the connection, owned here (the world/replay runtime), so the
 * Studio no longer knows the connection's field inventory: lmReplayCheckpointTake copies the carried fields (one
 * level deep; frozen values shared) and stamps the orientation and Teams state (lmReplayCarryStamp);
 * lmReplayCheckpointPut validates and mirrors a copy (lmReplayCarryRestore: false, nothing changed, for one that
 * cannot be put back), sets the game mode through its writer (lmSetGameMode: a change sends gameModeChange,
 * EV-10a) and, unless a synchronous listener took the connection (socket, generation) or the caller's session
 * (stillOurs false: null, #146 B69), writes the rest. In the part of this file the tests take with the setters. */
var LM_REPLAY_CARRY: (keyof LmConnection)[] = ['mapMinX', 'mapMinY', 'mapMaxX', 'mapMaxY', 'mapMidX', 'mapMidY', 'mapOffsetX', 'mapOffsetY', 'mapOffset', 'mapOffsetFixed',
    'mapSize', 'mapTier', 'viewMinX', 'viewMinY', 'viewMaxX', 'viewMaxY', '_lmServerBorder', 'isLegendWorld', 'gameMode',
    'viewX', 'viewY', 'viewXTrue', 'viewYTrue', 'scale', 'play', 'playerColor', 'leaderboard', 'playerPosition', 'pieChart', 'ghostCells', 'cellcolors', 'mapEvent',
    'playerCellIDs', '_lmServerClock', 'serverTime', '_lmFullBorder', '_lmBorderCX', '_lmBorderCY', '_lmBorderKX', '_lmBorderKY',
    /* #276 A7-LIFE-09 / -10: the Teams pie's own colours (with its shares) and the Battle Royale state (zone, counts, phase):
     * a seek back kept the later ones */
    'pieChartRgb', 'battleRoyale'];
function lmReplayCopy1(v: unknown): unknown {
    var obj = function (x: unknown): unknown {
        if (!x || typeof x !== 'object' || Object.isFrozen(x)) return x;
        return Array.isArray(x) ? x.slice() : Object.assign(Object.create(Object.getPrototypeOf(x)), x);
    };
    if (!v || typeof v !== 'object' || Object.isFrozen(v)) return v;
    if (Array.isArray(v)) return v.map(obj);
    return obj(v);
}
function lmReplayCheckpointTake(l: LmConnection): RsCarry {
    var o: RsCarry = {};
    for (var i = 0; i < LM_REPLAY_CARRY.length; i++) o[LM_REPLAY_CARRY[i]!] = lmReplayCopy1(l[LM_REPLAY_CARRY[i]!]);
    /* the colours only when they are this pie's (packet-dispatcher.js _lmPieRgbOf) */
    if (l._lmPieRgbOf !== l.pieChart) o['pieChartRgb'] = null;
    if (typeof lmReplayCarryStamp === 'function') lmReplayCarryStamp(l, o);
    return o;
}
function lmReplayCheckpointPut(l: LmConnection, o: RsCarry, sameSocket: boolean, stillOurs: () => boolean): boolean | null {
    var u: RsCarry = {};
    for (var i = 0; i < LM_REPLAY_CARRY.length; i++) u[LM_REPLAY_CARRY[i]!] = lmReplayCopy1(o[LM_REPLAY_CARRY[i]!]);
    if (typeof lmReplayCarryRestore === 'function' && !lmReplayCarryRestore(l, o, u, sameSocket)) return false;
    var sock = l.socket, seq = l._connectSeq || 0;
    if (typeof u['gameMode'] === 'string' && typeof window.lmSetGameMode === 'function') { window.lmSetGameMode(u['gameMode'], 'replay seek'); delete u['gameMode']; }
    if (l.socket !== sock || (l._connectSeq || 0) !== seq || !stillOurs()) return null;
    /* a checkpoint without the Battle Royale state (none to copy) leaves the connection's object */
    if (!u['battleRoyale'] || typeof u['battleRoyale'] !== 'object') delete u['battleRoyale'];
    Object.assign(l, u);
    /* #276 A7-LIFE-09: the put back colours belong to the put back shares (copies of both), and the pie canvas still
     * showed the later pie: drawn again once (drawPieChart draws only when the shares or colours changed) */
    var pie = l.pieChart, pieRgb = l.pieChartRgb;
    l._lmPieRgbOf = Array.isArray(pie) && Array.isArray(pieRgb) && pieRgb.length === pie.length ? pie : undefined;
    if (l === window.legendmod) {
        try { if (typeof drawRender !== 'undefined' && drawRender && typeof drawRender.drawPieChart === 'function') drawRender.drawPieChart(); } catch (e) { }
        /* #276 A7-LIFE-10: the Battle Royale HUD's lobby line follows the put back state */
        try { if (typeof window._brUpdateSection === 'function') window._brUpdateSection(); } catch (e) { }
    }
    return true;
}
window._lmEvReplay = _lmEvReplay;
/* Replay packets are read as the server they were recorded on sends them (legendmod.serverType).
 * The replay URL imsolo.pro.replay made every replay Imsolo, so agar.io cell updates were read
 * with the MultiOgar layout (flag 0x80 = cell type + party code instead of the extended flags
 * byte) and food/ejected cells broke them. New recordings store the type (._lm.p, written to
 * files and the Replay Studio library as the Studio data's p); for older ones it is guessed from
 * the key (that server's token, or the file name, which a renamed file fools).
 * Sigmally and Senpa are not in it: onMessage reads their packets, never handleMessage, which
 * records them (packet-dispatcher.js) and plays them back (Replay Studio), so replayfunctions opens
 * no recording there (LmUnrecordedServerType). */
/** @type {readonly LmReplayProtocol[]} */
var LM_REPLAY_PROTOCOLS: readonly LmReplayProtocol[] = Object.freeze(['agario', 'imsolo', 'agar2', 'garix', 'deltio', 'raga', 'expandingland', 'private']);
window.LM_REPLAY_PROTOCOLS = LM_REPLAY_PROTOCOLS;
/** @type {[LmReplayProtocol, string[]][]} */
var LM_REPLAY_HOSTS: [LmReplayProtocol, string[]][] = [['agario', ['agario', 'agar.io']], ['imsolo', ['imsolo.pro']], ['agar2', ['agar2.com']], ['garix', ['garix.io']],
    ['deltio', ['delt.io']], ['raga', ['raga.pw']], ['expandingland', ['legendmod.ml', 'expanding.land']]];
/* info.unsure: the key names none of the servers (the type is only the default) */
/**
 * @param {unknown} key
 * @param {{ unsure?: boolean }} [info]
 * @returns {LmReplayProtocol}
 */
function lmReplayGuessType(key: unknown, info?: { unsure?: boolean }): LmReplayProtocol {
    var k = String(key == null ? '' : key).replace(/\.lm$/i, '').toLowerCase();
    for (var i = 0; i < LM_REPLAY_HOSTS.length; i++) {
        for (var j = 0; j < LM_REPLAY_HOSTS[i][1].length; j++) if (k.indexOf(LM_REPLAY_HOSTS[i][1][j]) !== -1) return LM_REPLAY_HOSTS[i][0];
    }
    if (info) info.unsure = true;
    return /[.:\/]/.test(k) ? 'private' : 'agario';
}
/* arr: the recording; the type stored with it (or chosen in Replay Studio) wins over the name */
/**
 * @param {unknown} key
 * @param {unknown} arr a RecordedProtocol entry: an array of DataViews with expando fields (no contract yet)
 * @param {{ unsure?: boolean }} [info]
 * @returns {LmReplayProtocol}
 */
function lmReplaySourceType(key: unknown, arr: unknown, info?: { unsure?: boolean }): LmReplayProtocol {
    var s = arr && (arr as {_lmSide?: {p?: unknown}})._lmSide, m = arr && (arr as {_lm?: {p?: unknown}})._lm;
    var p = s && (s as {p?: unknown}).p ? (s as {p?: unknown}).p : m && (m as {p?: unknown}).p;
    if (LM_REPLAY_PROTOCOLS.indexOf(p as LmReplayProtocol) !== -1) return p as LmReplayProtocol;
    return lmReplayGuessType(key, info);
}
/** @param {string} key */
function lmReplayApplyType(key: string) {
    var info = /** @type {{ unsure?: boolean }} */ (({}) as { unsure?: boolean }), t = lmReplaySourceType(key, window.RecordedProtocol && window.RecordedProtocol[key], info);
    legendmod.serverType = t;
    legendmod.connectionIntegrity = t === 'agario' || t === 'deltio' || t === 'raga';
    if (info.unsure && typeof console.info === 'function') console.info('[Replays] The server is not saved in this replay and its name does not show it: read as ' + t + ' (Replay Studio can change it)');
    return t;
}
window.lmReplayGuessType = lmReplayGuessType;
window.lmReplayApplyType = lmReplayApplyType;
/* RP-HOST: the connection is the replay connection: its state says so, or (a Spect unit has no state,
 * the main client while it connects) its address's host is exactly imsolo.pro.replay. A live address
 * with "replay" in its path (wss://x/replay, wss://live.example/replay?x=1) is not one.
 * The address's answer is kept for the last address read with the same parser (_lmIrcWs, _lmIrcFn):
 * it is asked for every own cell of every world update and every frame (lmPlayGate), and each
 * answer was one URL parse of the same address. */
var _lmIrcWs = '', _lmIrcFn: typeof _lmAddrParts | null = null, _lmIrcHit = false;
function lmIsReplayConn(lm: { readonly _lmConnState?: LmConnState | undefined, readonly ws?: string | null | undefined } | null | undefined): boolean {
    if (!lm) return false;
    if (lm._lmConnState === 'replay') return true;
    var ws = lm.ws;
    if (typeof ws !== 'string' || !ws) return false;
    if (typeof _lmAddrParts !== 'function') return /^(?:wss?:\/\/)?imsolo\.pro\.replay(?:[:/?#]|$)/i.test(ws);
    if (ws !== _lmIrcWs || _lmAddrParts !== _lmIrcFn) {
        _lmIrcHit = _lmAddrParts(ws).host === 'imsolo.pro.replay';
        _lmIrcWs = ws;
        _lmIrcFn = _lmAddrParts;
    }
    return _lmIrcHit;
}
window.lmIsReplayConn = lmIsReplayConn;
/* RP-CARRY: what a Replay Studio checkpoint (its grab) keeps besides the copied fields, read here so
 * the module reads no private connection member: the orientation (vnr) it was taken in and whether
 * the Expanding Land Teams state was this socket's. No socket is stored. */
function lmReplayCarryStamp(l: LmConnection, o: RsCarry): void {
    o['_lmCarryVnr'] = l.vnr;
    o['_lmCarryTeams'] = !!(l.socket && l._lmElTeamsSocket === l.socket);
}
/* [flipX, flipY] of each vnr (app-ppv7.js _resetRotationVectorTable) */
var LM_REPLAY_VNR_FLIPS: ReadonlyArray<readonly [number, number]> = [[0, 0], [1, 0], [1, 1], [0, 1]];
/* Puts checkpoint o back through u (its copied fields; the caller assigns u to l). false, with u and
 * l unchanged, when it cannot be trusted (taken before the stamp, a vnr out of 0..3, the map bounds a
 * flip needs missing): the caller rebuilds from an older point. A rotation since it was taken mirrors
 * the camera and the ghost cells about the map's middle (translateX / translateY: min + max - x), on
 * copies: the stored checkpoint never changes. The full border comes back only for this connection
 * (its epoch), the Teams state only on the same socket; isLegendWorld through its one writer. */
function lmReplayCarryRestore(l: LmConnection, o: RsCarry, u: RsCarry, sameSocket: boolean): boolean {
    var ov = o['_lmCarryVnr'], cv = l.vnr;
    var vnrOk = function (v: unknown): v is number { return typeof v === 'number' && (v | 0) === v && v >= 0 && v <= 3; };
    var fin = function (v: unknown): v is number { return typeof v === 'number' && isFinite(v); };
    if (!vnrOk(ov) || !vnrOk(cv)) return false;
    var fx = LM_REPLAY_VNR_FLIPS[ov][0] ^ LM_REPLAY_VNR_FLIPS[cv][0], fy = LM_REPLAY_VNR_FLIPS[ov][1] ^ LM_REPLAY_VNR_FLIPS[cv][1];
    var x0 = o['mapMinX'], x1 = o['mapMaxX'], y0 = o['mapMinY'], y1 = o['mapMaxY'];
    var sx = fin(x0) && fin(x1) && x1 > x0 ? x0 + x1 : NaN, sy = fin(y0) && fin(y1) && y1 > y0 ? y0 + y1 : NaN;
    if ((fx && !isFinite(sx)) || (fy && !isFinite(sy))) return false;
    if (fx || fy) {
        var mx = function (v: unknown): unknown { return fx && typeof v === 'number' ? sx - v : v; };
        var my = function (v: unknown): unknown { return fy && typeof v === 'number' ? sy - v : v; };
        u['viewX'] = mx(u['viewX']); u['viewXTrue'] = mx(u['viewXTrue']); u['viewY'] = my(u['viewY']); u['viewYTrue'] = my(u['viewYTrue']);
        if (Array.isArray(u['ghostCells'])) u['ghostCells'] = u['ghostCells'].map(function (c: unknown) {
            if (!c || typeof c !== 'object') return c;
            var g: { x?: unknown, y?: unknown } = c;
            return Object.assign({}, c, { x: mx(g.x), y: my(g.y) });
        });
    }
    var fb: { epoch?: unknown } | null = u['_lmFullBorder'] && typeof u['_lmFullBorder'] === 'object' ? u['_lmFullBorder'] : null;
    if (!fb || fb.epoch !== (l._connectSeq || 0)) u['_lmFullBorder'] = u['_lmBorderCX'] = u['_lmBorderCY'] = u['_lmBorderKX'] = u['_lmBorderKY'] = null;
    if ('isLegendWorld' in u && typeof lmSetLegendWorld === 'function') { delete u['isLegendWorld']; lmSetLegendWorld(o['isLegendWorld'] === true, 'replay seek', l); }
    l._lmElTeamsSocket = o['_lmCarryTeams'] === true && sameSocket && l.socket ? l.socket : null;
    return true;
}
/* The replay connection (token replay^<key>) is open: empty the world and let Replay Studio
 * (LMexpress/modules/replaystudio.js) play the recording. ticket (RP-PENDING): the join Replay Studio
 * asked for (its pending request, through application.offerReplayTicket and the app's 500 ms timer, or
 * directly on the same socket), checked before anything changes: a stale one (the Studio closed,
 * another recording chosen, the join replaced) leaves the world alone. A tagged call never falls
 * back to the Studio's watch (no second request, no recursion). */
/**
 * @param {string} temp the replay key
 * @param {number} [startAt]
 * @param {unknown} [ticket] opaque here: the Studio compares it by identity
 */
function playReplayLM(temp: string, startAt?: number, ticket?: unknown) {
    if (temp && window.RecordedProtocol && Object.prototype.hasOwnProperty.call(window.RecordedProtocol, temp) && window.RecordedProtocol[temp]) {
        var rs = lmReplayStudioApi();
        if (ticket !== undefined && !(rs && typeof rs.acceptJoin === 'function' && rs.acceptJoin(temp, ticket))) return;
        lmSetReplayPaused(false);
        /* a connect() made inside the reset's hooks owns the connection: this join commits nothing to it
         * (no replay key, protocol or take-over; #146 LM-B36) */
        if (!lmReplayResetWorld()) return;

        legendmod.playingReplayRecord = 0

        legendmod.playingReplayServer = temp
        lmReplayApplyType(temp)
        /* Replay Studio drives the playback it started itself (real packet times, stepping, seeking) */
        if (rs && typeof rs.takeOver === 'function' && rs.takeOver(temp, startAt, ticket)) { lmReplayBarTick.run(); return; }
        if (ticket !== undefined) return;
        /* joined some other way (a typed replay^ token, the recent servers list): the Studio
         * opens on this recording and plays it (its own request is tagged) */
        if (typeof window.lmReplayStudio === 'function') window.lmReplayStudio('watch', [temp, startAt || 0]);
    }
}

/* Replay controls of the replay bar and the phone buttons: pause/resume and seek.
 * Replay Studio plays every replay and runs them. */
function lmReplayActive() {
    var rs = lmReplayStudioApi();
    return !!(rs && typeof rs.isDriving === 'function' && rs.isDriving());
}
function lmReplayNeedActive() {
    if (lmReplayActive()) return true;
    if (window.toastr) toastr.info(lmT('game2.replayOnly'));
    return false;
}
/* the Studio's command() once lmReplayNeedActive() said it drives: replaystudio.js adds isDriving and
 * command together, so the command test never fails there */
function lmReplayTogglePause() {
    var rs = lmReplayNeedActive() ? lmReplayStudioApi() : null;
    if (rs && rs.command) rs.command('pause');
}
/** @param {number} delta */
function lmReplaySeek(delta: number) {
    var rs = lmReplayNeedActive() ? lmReplayStudioApi() : null;
    if (rs && rs.command) rs.command('seek', delta);
}
window.lmReplayTogglePause = lmReplayTogglePause;
window.lmReplaySeek = lmReplaySeek;
/* Watch a recording from one packet on (Death recap step links): Replay Studio seeks when that
 * recording already plays, else joins it without adding the replay to the recent servers
 * list. False when the recording is gone. */
/**
 * @param {string} slot the replay key
 * @param {number} packet
 */
function lmReplayWatchAt(slot: string, packet: number) {
    if (!slot || !window.RecordedProtocol || !window.RecordedProtocol[slot] || window.RecordedProtocol[slot].length < 12) return false;
    if (typeof window.lmReplayStudio !== 'function') return false;
    var last = window.RecordedProtocol[slot].length - 2;
    window.lmReplayStudio('watch', [slot, Math.max(0, Math.min(last, packet | 0))]);
    return true;
}
window.lmReplayWatchAt = lmReplayWatchAt;
/* Replay progress bar: shown only while a replay plays; click to seek there. */
function lmReplayBarTick() {
    var bar = document.getElementById('lm-replay-bar');
    var srv = window.legendmod && window.legendmod.playingReplayServer;
    if (!srv || !lmReplayActive()) {
        if (bar && bar.style.display !== 'none') bar.style.display = 'none';
        return;
    }
    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'lm-replay-bar';
        bar.title = lmT('game2.replaySeekTip');
        bar.setAttribute('data-i18n-title', 'game2.replaySeekTip');
        bar.style.cssText = 'position:fixed;left:30%;width:40%;bottom:14px;height:10px;z-index:200;cursor:pointer;' +
            'background:rgba(0,0,0,0.45);border:1px solid rgba(255,255,255,0.25);border-radius:var(--lm-radius,6px);pointer-events:auto;';
        /* #146 LM-C15: no overflow:hidden on the bar, which clipped its own count shown above it (top:-16px);
         * the fill keeps the round ends itself */
        bar.innerHTML = '<div class="lm-rb-fill" style="height:100%;width:0;border-radius:inherit;background:var(--lm-mc,' + ((window.defaultSettings && defaultSettings.menuMainColor) || '#01d9cc') + ');"></div>' +
            '<span class="lm-rb-txt" style="position:absolute;right:6px;top:-16px;font-size:10px;color:#fff;text-shadow:0 0 3px #000;pointer-events:none;"></span>';
        bar.addEventListener('mousedown', function (e) {
            e.preventDefault();
            e.stopPropagation();
            var s = window.legendmod && window.legendmod.playingReplayServer;
            if (!s || !window.RecordedProtocol || !window.RecordedProtocol[s]) return;
            var r = /** @type {HTMLElement} */ ((bar) as HTMLElement).getBoundingClientRect();
            var f = Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1)));
            /* the end is the recording's length, as the Studio's (REC.n, packets handled): length - 2 sought
             * two packets short of the right edge */
            var last = window.RecordedProtocol[s].length;
            /* to the packet clicked: a delta from playingReplayRecord missed it while a seek still
             * ran (the Studio adds a delta to the seek's target, the bar shows the packets handled) */
            var rs = lmReplayNeedActive() ? lmReplayStudioApi() : null;
            if (rs && rs.command) rs.command('seekTo', Math.round(f * last));
        });
        document.body.appendChild(bar);
    }
    var rec = window.RecordedProtocol && Object.prototype.hasOwnProperty.call(window.RecordedProtocol, srv) ? window.RecordedProtocol[srv] : null;
    var total = Math.max(1, rec && rec.length ? rec.length : 0);
    var cur = Math.max(0, Math.min(total, window.legendmod.playingReplayRecord || 0));
    if (bar.style.display === 'none') bar.style.display = '';
    /* higher while a HUD layout puts the stats line at the bottom centre, under the bar */
    var _lmHe = window.LMHudEditor, _lmLay = _lmHe && _lmHe.owns('stats') ? _lmHe.get(_lmHe.active()) : null;
    var _lmSt = _lmLay && _lmLay.c ? _lmLay.c['stats'] : null;
    var _lmBb = _lmSt && _lmSt.h === 'c' && _lmSt.v === 'b' ? '40px' : '14px';
    if (bar.style.bottom !== _lmBb) bar.style.bottom = _lmBb;
    /* the two children set in the innerHTML above: the fill <div> and the text <span> */
    /** @type {HTMLElement} */ ((bar.firstChild) as HTMLElement).style.width = (cur / total * 100).toFixed(1) + '%';
    /** @type {ChildNode} */ ((bar.lastChild) as ChildNode).textContent = (window._lmReplayPaused ? '\u275A\u275A ' : '') + cur + ' / ' + total;
}
/* The replay bar's 250 ms tick runs only while Replay Studio drives a replay (resource-lifecycle LC-7):
 * lmReplayBarTick.run starts it at the take-over (playReplayLM); the tick that finds no replay driven
 * hides the bar (the final hide tick) and clears it. No replay: no timer. */
lmReplayBarTick.id = 0;
lmReplayBarTick.run = function (): void {
    if (lmReplayBarTick.id) return;
    lmReplayBarTick.id = window.setInterval(function () {
        try { lmReplayBarTick(); } catch (e) { }
        if (!(window.legendmod && window.legendmod.playingReplayServer) || !lmReplayActive()) { window.clearInterval(lmReplayBarTick.id); lmReplayBarTick.id = 0; }
    }, 250);
};

/**
 * @param {Record<string, unknown>[]} arr
 * @param {string} key
 */
function findOcc(arr: Record<string, unknown>[], key: string) {
    /** @type {Record<string, unknown>[]} key value and its "occurrence" count (any: the count is ++'d) */
    let arr2: Record<string, unknown>[] = [];
    /* the leaderboard's nicknames (handleLeaderboard): one Map lookup a row instead of a scan of
     * the groups so far (a long board of a private server: quadratic). The same groups in the same
     * order, each with the first row's value; NaN never equals itself, so each NaN is its own group
     * (as the === below), which a Map would merge. */
    if (key === 'nick') {
        const counts = new Map<unknown, Record<string, unknown>>();
        arr.forEach((x) => {
            const nick = x['nick'];
            if (nick !== nick) { arr2.push({ nick: nick, occurrence: 1 }); return; }
            const row = counts.get(nick);
            if (row) (row["occurrence"] as number)++;
            else {
                const entry: Record<string, unknown> = { nick: nick, occurrence: 1 };
                counts.set(nick, entry);
                arr2.push(entry);
            }
        });
        return arr2 as (Record<string, unknown> & {occurrence: number})[];
    }

    arr.forEach((x) => {

        // Checking if there is any object in arr2
        // which contains the key value
        if (arr2.some((val) => { return val[key] === x[key] })) {

            // If yes! then increase the occurrence by 1
            arr2.forEach((k) => {
                if (k[key] === x[key]) {
                    (k["occurrence"] as number)++
                }
            })

        } else {
            // If not! Then create a new object initialize 
            // it with the present iteration key's value and 
            // set the occurrence to 1
            /** @type {Record<string, unknown>} */
            let a: Record<string, unknown> = {}
            a[key] = x[key]
            a["occurrence"] = 1
            arr2.push(a);
        }
    })

    return arr2 as (Record<string, unknown> & {occurrence: number})[];
    //    let key = "nick"; console.log(findOcc(legendmod.leaderboard, key));
}




/* Make stDev non-enumerable so for-in loops over arrays are not affected */
Object.defineProperty(Array.prototype, 'stDev', {
    /** @this {number[]} */
    value: function stDev(this: number[]) {
        if (!this.length) return 0;
        const average = /** @param {number[]} data */ (data: number[]) => data.reduce((sum, value) => sum + value) / data.length
        return Math.sqrt(average(this.map(value => Math.pow(value - average(this), 2))))
    },
    writable: true,
    configurable: true,
    enumerable: false
});
// Replace legendmod.ml URLs with jimboy3100.github.io / expanding.land equivalents.
// Uses MutationObserver so it catches dynamically created elements too.
/* jimboy3000.github.io is not rewritten: it is an independent skin mirror holding pictures this
 * site has not (LMexpress/engine/skinresolver.js), not another name of www.legendmod.ml. */
window._lmCore_replay_runtime = true;
