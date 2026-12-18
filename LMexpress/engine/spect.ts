// @ts-check
//SPECS v4.8 WORKS UNTIL HERE

/* The Spect unit (#80): this file is the Spect class with the state its connections share; its
 * helpers are classic scripts of engine/spect/ that play.html loads around it:
 *   before it: unit-profile.js (lmUnitProfileIdx, loadMultiCellSkin, lmPreloadUnitSkin), coords.js
 *     (LM_WORLD_SIZE, lmRawToWorld, lmWorldToRaw, lmMainCentre, lmMainScale, lmDisplayFlip, lmXfFwd,
 *     lmXfInv), orientation.js (LM_ORI, lmGhostOrientationCounts, lmDecideOrientation), anchors.js
 *     (lmAnchor*, lmMedian, lmRobustOffset, _lmFoodRef, lmFoodReference) and viewport-plan.js
 *     (lmServerViewSize, lmPlayerViewScale, LM_FULLMAP_EDGE / MIN_SEAM / MAX, lmFullMapAxis,
 *     lmFullMapPlan);
 *   after it: unit-transform.js (its orientation, calibration and transform members), unit-own.js
 *     (its own-cell bookkeeping) (ARCH-A11), unit-socket.js (socket lifecycle, buffers, client key),
 *     unit-spawn.js (login and spawn) and unit-send.js (sends, aim, split) (ARCH-A12), merged into
 *     Spect.prototype, then (see the end of this file) mb-login.js, factories.js and fullmap-health.js. */

/* the connections: made by lib-guard.js (the first core module) and changed only through its owner
 * lmSpects, in place, so this stays the live list */
var spects = window.spects;

/** @type {LmSpectIdx} */
/* The core's indexed-list helpers (lmCellIdx, ogario.v4.js). A cached older core
 * without them gets the plain array operations it was written for. */
var _lmIdxPlain: LmSpectIdx = {
    push: function (a, c) { a.push(c); },
    of: function (a, c) { return a.indexOf(c); },
    remove: function (a, c) { var i = a.indexOf(c); if (i !== -1) a.splice(i, 1); return i !== -1; },
    filter: function (a, _p, keep) { return a.filter(keep); }
};
/** @returns {LmSpectIdx} */
function lmSpectIdx(): LmSpectIdx { return window.lmCellIdx || _lmIdxPlain; }

/** @param {string} msg */
/* A routine protocol note (an opcode that came: '[SPECT] case 102'): written only with the debug
 * switch on (defaultmapsettings.debug, the top bar debug button, as the debug viewports), not for
 * every packet of every connection. Errors and connection failures are logged as before. */
function lmSpectTrace(msg: string) {
    if (typeof defaultmapsettings !== 'undefined' && defaultmapsettings && /** @type {LmDebugSettings} the debug switch is no schema setting */ ((defaultmapsettings) as LmDebugSettings).debug) console.log(msg);
}

/* Socket generations of every spect.js connection come from one counter: a new Spect that
 * reuses a number (Full Map off / on, a removed unit) started at 1 again, so (number,
 * generation) repeated and the old object's cells, anchors and colours passed as its own.
 * Always above the connection's previous one. */
var _lmSpectGenSeq = 0;
/** @param {Spect | null | undefined} sp @returns {ConnectionGeneration} */
function lmSpectNextGen(sp: Spect | null | undefined): ConnectionGeneration {
    _lmSpectGenSeq = Math.max(_lmSpectGenSeq, (sp && sp.connectionGeneration) || 0) + 1;
    return /** @type {ConnectionGeneration} the counter's new value */ ((_lmSpectGenSeq) as ConnectionGeneration);
}

/* "View on middle of both (when close)" is decided by drawRender.getMultiboxFrame()
 * (ogario.v4.js), which replaced lmMultiUnitIsClose(). */

/* scratch of Spect._lmServerViewWorld / _lmServerViewDisplay (used at once, never kept) */
var _lmSvSize = [0, 0], _lmSvWorld = [0, 0, 0, 0];
/* LM-R01: a unit's compressed 102s in the shared inflate queue at once (Spect#_lmOnProto102): five units
 * hold at most 40 of its 64 waiting places, so the main connection's next one is never refused for them.
 * #240 (as many players as profiles): and all units together at most LM_SPECT_INFLATE_ALL (40) whatever
 * their number, so from the sixth unit on the main connection keeps its 24 places too. Each unit's own
 * share is LM_SPECT_INFLATE_ALL split over the players (_lmSpectInflateShare: 8 up to five units, 4 with
 * ten, 2 with fifteen), so a unit is sealed for its own burst, not for another unit's (LM-R01); the total
 * is the last guard (more than 40 units). A sealed unit takes its whole-source recovery as before, never
 * a skipped message. */
var LM_SPECT_INFLATE_MAX = 8;
var LM_SPECT_INFLATE_ALL = 40;
var _lmSpectInflating = 0;
function _lmSpectInflateShare(): number {
    var n = typeof lmMbPlayers !== 'undefined' && lmMbPlayers && lmMbPlayers.ordered ? lmMbPlayers.ordered.length : 0;
    return n > 1 ? Math.max(1, Math.min(LM_SPECT_INFLATE_MAX, Math.floor(LM_SPECT_INFLATE_ALL / n))) : LM_SPECT_INFLATE_MAX;
}
var LM_SPECT_AUDIT_MAX = 4;
var LM_SPECT_QUEUE_MAX = 64;

interface LmSpect102AuditOwner {
    audit: LmProtocolAudit;
    epoch: number | undefined;
    count: number;
}
interface LmSpect102QueueEntry {
    kind: 'raw' | 'compressed';
    ready: boolean;
    failed: boolean;
    type: number;
    msg: LmProtoMessage | null | undefined;
    at: LmSpect102At | null;
    auditEpoch: number | undefined;
}
interface LmSpect102Owner {
    sock: WebSocket | null;
    gen: ConnectionGeneration;
    epoch: number;
    inflates: number;
    auditSub: LmSpect102AuditOwner | null;
    queue: LmSpect102QueueEntry[];
    draining: boolean;
    failed: boolean;
    sealed: boolean;
    failureSignaled: boolean;
}

var _lm102Owners = new WeakMap<Spect, LmSpect102Owner>();

function _lm102OwnerFor(sp: Spect): LmSpect102Owner {
    var existing = _lm102Owners.get(sp);
    if (!existing || existing.sock !== sp.socket || existing.gen !== sp.connectionGeneration || existing.epoch !== sp.slotEpoch) {
        if (existing) existing.sealed = true;
        existing = {
            sock: sp.socket,
            gen: sp.connectionGeneration,
            epoch: sp.slotEpoch,
            inflates: 0,
            auditSub: null,
            queue: [],
            draining: false,
            failed: false,
            sealed: false,
            failureSignaled: false
        };
        _lm102Owners.set(sp, existing);
    }
    return existing;
}

function _lm102OwnerValid(sp: Spect, owner: LmSpect102Owner): boolean {
    return !owner.failed && sp.socket === owner.sock && sp.connectionGeneration === owner.gen &&
        sp.slotEpoch === owner.epoch && !sp.closedByUser;
}
/* Full Map only on a server with at most 180 players, again at 170 or fewer (LM._lmFullMapCrowdCheck) */
var LM_FULLMAP_MAX_PLAYERS = 180, LM_FULLMAP_REOPEN_PLAYERS = 170;
/* a tile camera within 4 of its target has arrived (live: they settle within 0.5). At most half
 * LM_FULLMAP_EDGE, so an arrived corner tile still reaches 4 past the map edge: with 16 a corner
 * camera 16 inward counted as arrived and left 8 x 8 of the map edge unseen. One threshold for
 * the box label and the sender's cadence below. A target is
 * sent at once when it changes, then every 500 ms while the camera glides there (it keeps
 * moving to the last target sent) and once a second once it has arrived: 2 packets a second
 * per spectator at most (it was 20 while gliding, 300 a second for 15 spectators) */
var LM_TILE_SETTLED = 4, LM_TILE_MOVING_MS = 500, LM_TILE_REFRESH_MS = 1000;
/* A spectator's server view counts (coverage, "arrived", the drawn box) only while it is fresh:
 * its camera (opcode 17, sent with every update of a spectating connection) at most
 * LM_CAM_FRESH_MS old and its world (opcode 16) at most LM_TILE_STALE_MS. A camera from a minute
 * ago still counted as the tile's view and hid the ghost cells inside it. */
var LM_CAM_FRESH_MS = 1000, LM_TILE_STALE_MS = 3000;
/* a tile target waits this long after the border for the orientation (Spect._lmTileRaw) */
var LM_TILE_UNVERIFIED_MS = 5000;
/* a clamped/stationary outer Battle Royale camera held within overlap seam of its planned world target */
var LM_TILE_CLAMP_MS = 1500, LM_TILE_CLAMP_WORLD = 64;
/* a unit's own death (opcode 16) waits this long for the server's game over (102 type 62) before
 * its Background auto-respawn goes out without it (Spect._lmArmAutoResp) */
var LM_MB_AUTORESP_FALLBACK_MS = 1500;
/* a unit's spawn requests other than a socket's first ('hello') go at most one in this many ms:
 * after a request at t the next one goes from t + LM_MB_SPAWN_GAP_MS + 1 (Spect._lmSpawnWait) */
var LM_MB_SPAWN_GAP_MS = 2000;
/* a unit's first spawn waits this long at most for its orientation (Spect._lmSpawnHold) */
var LM_MB_SPAWN_HOLD_MS = 3000;
/* a living unit's own cells emptied by a world reset of its socket (ClearAll 18, ClearOwned 20)
 * are no death for this long: its cells come back (32 / their records). After it, or at its game
 * over, a world update without own cells is its death again (Spect._lmOwnLost) */
var LM_MB_RESET_MS = 5000;

class Spect {
    declare tile: number | null;
    declare positionController: number | null;
    declare staticPositionController: number | null;
    declare socketErrorTimer: number | null;
    declare pingInterval: number | null;
    declare mapOffset: number;
    declare fixX: number;
    declare fixY: number;
    declare _lmTQShut: unknown;
    declare static LM_TILE_RENEW_MS: number;
    declare static LM_TILE_WORLD_GRACE_MS: number;
    declare static LM_TILE_GROUP_TICK_MS: number;
    declare static LM_TILE_GROUP_HOLD_MS: number;
    declare static LM_TILE_RENEW_GAP_MS: number;
    declare static LM_NET_OFFLINE_RETRY_MS: number;
    declare static _lmCalibSlot: number;
    declare static _lmGridEpoch: number;
    declare static LM_TILE_Q_MS: number;
    declare static LM_TILE_Q_LAG_MS: number;
    declare static LM_TILE_Q_HARD_MS: number;
    declare static LM_TILE_Q_SHED_MS: number;
    declare static LM_TILE_Q_MAX: number;
    declare static LM_TILE_Q_MAX_BYTES: number;
    declare static _lmTileIllegal: number;
    declare static _lmTileGroup: LmTileGroup;
    declare static _lmTQ: LmTileQueue;
    declare static _lmTileTable: LmTileRow[];
    declare static _lmTileIllegalLast: string;
    declare static _lmTileWarned: Record<string, boolean>;
    declare static _lmTileStep: LmStateTable<LmTileState, Spect> | undefined;
    declare static _lmHexMemo: { f: (r: number, g: number, b: number) => string; k: Int32Array; v: string[] } | undefined;

    /** @param {LmSpectOptions} [options] */
    constructor(options?: LmSpectOptions) {
        options = options || {};
        this.number = Spect._lmFreeNumber();
        this.player = options.player === true;
        /* the player slot (2..6) and its occupancy (lmMbPlayers, addBox); 0 for a spectator */
        this.slotId = this.player && /** @type {number} undefined >= 2 is false */ ((options.slotId) as number) >= 2 ? /** @type {PlayerSlotId} 2 or more */ ((options.slotId) as PlayerSlotId) : 0;
        this.slotEpoch = this.slotId ? options.slotEpoch || 0 : 0;
        this.staticX = options.staticX != null ? options.staticX : null;
        this.staticY = options.staticY != null ? options.staticY : null;
        /* Full Map: staticX / staticY are the tile centre in canonical world coordinates (map
         * centre = 0, the main connection's orientation, no Rotate Map); _lmTileRaw converts it
         * to this connection's raw frame just before each send. */
        this.tile = options.tile != null ? options.tile : null;
        this.socket = null;
        this.connectionGeneration = /** @type {ConnectionGeneration} none yet */ ((0) as ConnectionGeneration);
        this.positionController = null;
        this.staticPositionController = null;
        this.socketErrorTimer = null;
        this.reconnectTimer = null;
        this.pingInterval = null;
        this.mapOffset = 7071 //7071.067811865476
        this.fixX = 1
        this.fixY = 1
        this.closedByUser = false
        /* spectator state (_lmTileStateNow): failed / refused / captcha are kept here, with
         * the reason, by the code that stopped the connection; the others are read live. Written
         * only by _lmTileTo (table Spect._lmTileTable) */
        this._lmTileTo('connecting', 'new', '')
        if (!legendmod.playerCellsMulti) legendmod.playerCellsMulti = []
        this.integrity = null;
        /* this unit's own cells (_lmAdoptOwn / _lmOwnDrop) and its lives (spawns), never reset */
        this._lmOwn = /** @type {LmCell[]} */ (([]) as LmCell[]);
        this._lmLife = 0;
        this.resetConnectionState();
        /* connect() fails after making the socket (the socket factory, a handler): the caller
         * (addBox, addFullSpectator) never gets this object to close, so it is closed here (its
         * socket and timers) and the error goes on, addBox then frees the slot */
        try {
            this.connect()
        } catch (e) {
            try { this.closeConnection() } catch (e2) { }
            throw e
        }
    }
    /* socket (clearAsyncState .. resetConnectionState): spect/unit-socket.js (ARCH-A12) */

    /** @returns {'' | 'room' | 'server'} */
    /* A player unit opens legendmod.ws as it is. In an Expanding Land private room that URL holds the
     * main connection's single-use ticket (private-rooms.js: spent once, refused again, every retry
     * only ran the backoff); a replay or Practice has no game server (LM._lmSpecLocal): 'room'.
     * Sigmally / Senpa / Raga.pw (LM.serverType): a unit speaks only the agar.io handshake (254/255;
     * not Raga's hello and key text, protocols/agario.js), it never
     * spawned there and ran its 9 reconnects to FAILED on every Tab; their spectators are refused
     * the same way (LM._lmSpecReconcile): 'server'. No unit is opened (addBox) or reconnected
     * (connect) there; '' (falsy) where a unit can play. */
    static _lmNoUnitServer(): '' | 'room' | 'server' {
        var lm = typeof legendmod !== 'undefined' ? legendmod : null;
        if (!lm) return '';
        if ((typeof window._lmIsRoomUrl === 'function' && window._lmIsRoomUrl(lm.ws)) ||
            (typeof lm._lmSpecLocal === 'function' && lm._lmSpecLocal())) return 'room';
        return lm.serverType === 'sigmally' || lm.serverType === 'senpa' || lm.serverType === 'raga' ? 'server' : '';
    }

    /** @returns {ConnectionId} */
    /* REVISED 2026-11-30 (GP-11): a new connection's number (its source number: cell.spectator, the
     * per-connection tables of the hide step, the food list and the ghosts, all as long as the highest
     * number) is the lowest one free: no connection in spects holds it, no player slot names it
     * (lmMbPlayers.bySource) and no observation of an earlier connection under it is still listed
     * (lmObsOfSource; a connection's close removes them, flushCellsData, and forgets its food
     * feed / transform / stale state). It was max + 1 of the open ones: a unit started with Full Map
     * on and Full Map off / on put the next grid above the unit, the next unit above that grid, 31
     * more a round (143 after 8 rounds). The socket generation (one counter for every connection)
     * still tells an old socket's cells and callbacks from the new one's. */
    static _lmFreeNumber(): ConnectionId {
        var list = window.spects || [], reg = typeof lmMbPlayers !== 'undefined' ? lmMbPlayers : null, n, i, used, obs;
        for (n = 1; ; n++) {
            for (i = 0, used = false; i < list.length && !used; i++) used = !!list[i] && list[i].number === n;
            if (used || (reg && reg.bySource.has(n))) continue;
            obs = typeof lmObsOfSource === 'function' ? lmObsOfSource(/** @type {ConnectionId} a connection number */ ((n) as ConnectionId)) : null;
            if (!obs || !obs.size) return /** @type {ConnectionId} */ ((n) as ConnectionId);
        }
    }
    /* the device is offline (navigator.onLine false: Wi-Fi lost, a phone between networks): a
     * reconnect then fails at once and is not counted toward the give-up (Spect#onclose) */
    static _lmOffline(): boolean {
        return typeof navigator !== 'undefined' && !!navigator && navigator.onLine === false;
    }

    /* The network came back ('online', profiler.js): every unit and spectator of ours with no socket
     * (waiting on its retry, or given up) that the player or the session did not close (closedByUser:
     * Remove Player, multibox off, Full Map off, a server change, a refused or captcha spectator;
     * _lmRemoved) reconnects with a new budget, each through its own reconnect and generation
     * (_lmReconnectSoon). The units first, in 1 s as _lmServerMove; then the spectators one per
     * LM_TILE_RENEW_GAP_MS, the spacing of the grid's renewals (no burst of 15 sockets). An open or
     * connecting socket is never touched; a second 'online' replaces the armed timers (one connect
     * each). Bounded by spects (6 units, 15 tiles, the follow views). How many were armed. */
    static _lmNetworkBack(): number {
        var list = window.spects || [], n = 0, k = 0;
        for (var pass = 0; pass < 2; pass++) {
            for (var i = 0; i < list.length; i++) {
                var s = list[i];
                if (!s || s.socket || s.closedByUser || s._lmRemoved || !!s.player !== (pass === 0)) continue;
                if (!s.player && !s._lmPassiveRetryAllowed(s.connectionGeneration)) continue;
                s._reconnectAttempts = 0;
                s._openedAt = 0;
                s._lmReconnectSoon(s.player ? 1000 : 1000 + (++k) * Spect.LM_TILE_RENEW_GAP_MS);
                n++;
            }
        }
        return n;
    }
    /* socket (connect .. onmessage): spect/unit-socket.js (ARCH-A12) */

    /** @param {MessageEvent} message @returns {boolean} queued */
    /* The Full Map tile queue (Spect._lmTQ; handoff 2026-11-30 GP-12's "smaller first step"): the
     * socket messages of the passive tiles wait in one queue in arrival order (so each socket's
     * order, its key and every opcode between its world updates stay as they came) and are handled
     * in slices (Spect._lmTQRun). Each socket event only queues; the input, the cursor timers, the
     * frame and the other sockets' messages that came meanwhile run between two slices. Nothing is
     * dropped or merged (world updates are deltas): a message of a socket closed or replaced since
     * (onclose, connect, closeConnection: Full Map off, a server change) is not handled, nor one of a
     * tile the queue renewed (_lmTQShed). GQ-R02, three times of a message: its receive time (the
     * socket event: queued here; the protocol has no server time, so it is also the observation
     * time), the start of its handling (its wait: clientProfiler.net tileQWait) and the time its
     * world update was applied (_lmWorldApplyAt). The stamps that say how recent the server's view
     * is (_lmWorldAt, _lmCamAt, _lmGhostTime: coverage, lmSrcContributes, the source ranks of
     * _lmMbSrcQ, the stale sweep, _lmRxStamp's silence and group rules, the ghost list pairing) are
     * the receive time (_lmMsgRx while a queued message is handled; performance.now() in the socket
     * event otherwise; #125 NET-10: on the monotonic clock, so a wall-clock jump cannot keep a tile
     * fresh; _lmWorldStamp gives the world stamp on the wall clock of the main connection's stamps
     * to the frame's readers); the animation and calibration clock (this.time) is the handling time: a cell
     * moves on screen from when its update is applied. false: handle it now (the queue is off
     * and empty: Spect.LM_TILE_Q_MS 0, or no MessageChannel). */
    _lmTQPut(message: MessageEvent): boolean {
        var Q = Spect._lmTQ, q = Q.q;
        /* a socket the queue renewed and closed: what it still delivers follows deltas that were
         * not applied (its world is flushed by its close) */
        if (this._lmTQShut === this.socket) { Q.dropped++; return true; }
        if (q.length === Q.head) {
            if (!(Spect.LM_TILE_Q_MS > 0)) return false;
            if (!Q.port) {
                var MC = window.MessageChannel;
                if (typeof MC !== 'function') return false;
                var ch = new MC();
                ch.port1.onmessage = Spect._lmTQRun;
                Q.rx = ch.port1;
                Q.port = ch.port2;
            }
        }
        var at = performance.now();
        q.push(this, this.socket, this.connectionGeneration, message, at);
        /* the newest message of this socket put in the queue (_lmTQWaiting) */
        this._lmTQRx = at;
        this._lmTQRxSock = this.socket;
        this._lmTQRxGen = this.connectionGeneration;
        Q.n++;
        Q.bytes += Spect._lmTQSize(message);
        if (Q.bytes > Q.peakBytes) Q.peakBytes = Q.bytes;
        /* the memory backstop: a queue this long or this big (the page did not run its slices;
         * #125 NET-06: LM_TILE_Q_MAX messages or LM_TILE_Q_MAX_BYTES of payload) renews the tile
         * with the most queued messages, or bytes when only the bytes are over (_lmTQShed), never
         * handles the whole queue at once (that held the page for as long as the queue was) */
        if (Spect._lmTQOver(q.length - Q.head, Q.bytes)) Spect._lmTQShed(performance.now(), true);
        if (!Q.posted && q.length > Q.head) { Q.posted = true; /** @type {MessagePort} made with the first message */ ((Q.port) as MessagePort).postMessage(0); }
        return true;
    }

    /* One slice of the tile queue (a MessageChannel task, behind what the page queued meanwhile):
     * messages in order until LM_TILE_Q_MS of the slice are spent (one at least), then the next
     * slice is posted. GQ-R01: a message that waited LM_TILE_Q_LAG_MS still goes in this slice, but
     * only until LM_TILE_Q_HARD_MS of it are spent (a backlog never holds the page longer: before,
     * 100 overdue messages of 1 ms ran as one 100 ms task). A queue that cannot keep up (its oldest
     * message waited LM_TILE_Q_SHED_MS) renews one tile at the start of a slice (_lmTQShed); the
     * order of the others' messages holds. The budget is cooperative: it is checked between
     * messages, so the first message of a slice (always handled) or any single handler can run past
     * LM_TILE_Q_HARD_MS; the age shed at the slice's start counts toward the slice's time. */
    static _lmTQRun() {
        var Q = Spect._lmTQ, q = Q.q, B = Spect.LM_TILE_Q_MS, H = Spect.LM_TILE_Q_HARD_MS, t0 = performance.now(), now = t0;
        /* the live queue timing (clientProfiler.net; off: this one check per slice) */
        var P = window.clientProfiler && window.clientProfiler.netOn ? window.clientProfiler.net : null;
        var head0 = Q.head, depth = (q.length - Q.head) / 5, late = 0, sp = null;
        Q.posted = false; Q.slices++;
        if (depth > 0 && t0 - /** @type {number} slot 4: the time queued */ ((q[Q.head + 4]) as number) >= Spect.LM_TILE_Q_SHED_MS) {
            Spect._lmTQShed(t0, false);
            /* the shed's own time (a renewal, a stale-only purge, or nothing within the renewal gap) is
             * spent: the first surviving message's wait and receive time (GQ-R02) count from after it */
            now = performance.now();
        }
        /* finally: a handler that throws past onmessage's own boundary leaves the rest to the next slice */
        try {
            while (Q.head < q.length) {
                var i = Q.head, at = /** @type {number} slot 4: the time queued */ ((q[i + 4]) as number), el = now - t0;
                if (i > head0 && el >= (B > 0 ? B : H)) {
                    if (el >= H || now - at < Spect.LM_TILE_Q_LAG_MS) break;
                    late++;
                }
                var sock = q[i + 1], gen = q[i + 2], m = /** @type {MessageEvent} slot 3: the event */ ((q[i + 3]) as MessageEvent), w = now - at;
                sp = /** @type {Spect} slot 0: the unit */ ((q[i]) as Spect);
                q[i] = q[i + 1] = q[i + 3] = null;
                Q.head = i + 5;
                Q.bytes -= Spect._lmTQSize(m);
                if (w > Q.lagMax) Q.lagMax = w;
                /* #116 A2: not a message of a socket quarantined since it was queued (a lost world
                 * delta, _lmQuarantineTileDelta, or the shed rule): its close is on the way */
                if (sp.socket === sock && sp.connectionGeneration === gen && !(sp.socket && sp._lmTQShut === sp.socket)) {
                    if (P) { try { P.tileQWait(w, at); } catch (eN) { } }
                    /* its receive time (GQ-R02): when it was queued, on the performance.now() clock
                     * of the stamps (#125 NET-10) */
                    sp._lmMsgRx = at;
                    sp.onmessage(m);
                    sp._lmMsgRx = 0;
                } else Q.dropped++;
                now = performance.now();
            }
        } finally {
            if (sp) sp._lmMsgRx = 0;
            if (late > 0) {
                Q.late += late;
                if (window.lmCounters) window.lmCounters.inc('tileQOverdue', late);
            }
            /* the slice's report comes last: its ms holds the shed, a handler that threw, the compaction
             * and the repost (one clock read, only with the timing on) */
            try {
                /* drained: bytes 0 again (records a test pushed past _lmTQPut never counted) */
                if (Q.head >= q.length) { q.length = 0; Q.head = 0; Q.bytes = 0; }
                else {
                    if (Q.head >= 4096) { q.splice(0, Q.head); Q.head = 0; }
                    if (!Q.posted && Q.port) { Q.posted = true; Q.port.postMessage(0); }
                }
            } finally {
                if (P) { try { P.tileQSlice(depth, performance.now() - t0, late); } catch (eN) { } }
            }
        }
    }

    /** @param {number} now performance.now() @param {boolean} force @returns {boolean} */
    /* GQ-R01, the tile queue's overload rule: the passive tile with the most messages queued (ties:
     * the one first in the queue) is renewed, as a stalled one (_lmTileTick): its socket closed, so
     * its close event flushes its world, resets its state and takes onclose's backoff and budget
     * (its lifecycle steps: _lmUnitSync / _lmTileTo). Its queued messages are taken out, not handled
     * (world updates are deltas: applying the ones after a gap would build a wrong world), counted
     * (Spect._lmTQ.shed, lmCounters tileQShed / tileQRenewals) and logged once; the other tiles'
     * order holds. At most one per LM_TILE_RENEW_GAP_MS, the spacing of the grid's renewals (force:
     * the memory backstop, LM_TILE_Q_MAX queued or LM_TILE_Q_MAX_BYTES of payload, _lmTQOver; with
     * only the bytes over, the tile with the most queued bytes goes, #125 NET-06). Deterministic: the
     * queue alone decides. Returns whether one was renewed. */
    static _lmTQShed(now: number, force: boolean): boolean {
        var Q = Spect._lmTQ, q = Q.q, i, sp, best = null, byBytes = false;
        if (!force && Q.shedAt > 0 && now - Q.shedAt < Spect.LM_TILE_RENEW_GAP_MS) return false;
        var out = Q.head;
        for (i = Q.head; i < q.length; i += 5) {
            sp = /** @type {Spect} slot 0: the unit */ ((q[i]) as Spect);
            if (sp.socket !== q[i + 1] || sp.connectionGeneration !== q[i + 2] || (sp.socket && sp._lmTQShut === sp.socket)) {
                Q.dropped++;
                Q.bytes -= Spect._lmTQSize(q[i + 3]);
                continue;
            }
            sp._lmTQN = 0;
            sp._lmTQB = 0;
            if (out !== i) { q[out] = q[i]; q[out + 1] = q[i + 1]; q[out + 2] = q[i + 2]; q[out + 3] = q[i + 3]; q[out + 4] = q[i + 4]; }
            out += 5;
        }
        q.length = out;
        if (q.length === Q.head) return false;
        if (force) {
            if (!Spect._lmTQOver(q.length - Q.head, Q.bytes)) return false;
            byBytes = q.length - Q.head < 5 * Spect.LM_TILE_Q_MAX;
        } else if (now - /** @type {number} slot 4: the time queued */ ((q[Q.head + 4]) as number) < Spect.LM_TILE_Q_SHED_MS) return false;
        for (i = Q.head; i < q.length; i += 5) {
            sp = /** @type {Spect} slot 0: the unit */ ((q[i]) as Spect);
            sp._lmTQN++;
            sp._lmTQB += Spect._lmTQSize(q[i + 3]);
            if (byBytes ? sp._lmTQB > (best ? best._lmTQB : 0) : sp._lmTQN > (best ? best._lmTQN : 0)) best = sp;
        }
        if (!best) return false;
        var sock = best.socket, gen = best.connectionGeneration, k = Q.head, n = 0;
        /* its messages out, the rest moved up in order (nothing allocated) */
        for (i = Q.head; i < q.length; i += 5) {
            if (q[i] === best && q[i + 1] === sock && q[i + 2] === gen) { n++; Q.bytes -= Spect._lmTQSize(q[i + 3]); continue; }
            if (k !== i) { q[k] = q[i]; q[k + 1] = q[i + 1]; q[k + 2] = q[i + 2]; q[k + 3] = q[i + 3]; q[k + 4] = q[i + 4]; }
            k += 5;
        }
        q.length = k;
        Q.shed += n; Q.renewed++; Q.shedAt = now;
        if (window.lmCounters) { window.lmCounters.inc('tileQRenewals'); window.lmCounters.inc('tileQShed', n); }
        console.warn('[SPECT] Full Map tile ' + best.tile + ' renewed: ' + n + ' of its messages waited too long in the tile queue');
        best._lmTQShut = sock;
        try { if (sock) sock.close(); } catch (e) { }
        return true;
    }
    /** @param {number} count records queued @param {number} bytes their payload @returns {boolean} */
    /* #125 NET-06: the tile queue's memory backstop (_lmTQPut, the forced _lmTQShed): over by its
     * message count or by its queued payload bytes (Spect._lmTQ.bytes: the payload only, not the
     * decoder's or the page's memory) */
    static _lmTQOver(count: number, bytes: number): boolean {
        return count >= 5 * Spect.LM_TILE_Q_MAX || bytes >= Spect.LM_TILE_Q_MAX_BYTES;
    }
    /** @param {LmTileQSlot} m slot 3 of a record @returns {number} */
    /* the bytes of a queued message (its data.byteLength: tile sockets take arraybuffer; else 0), for
     * Spect._lmTQ.bytes / peakBytes (T1-B005B) */
    static _lmTQSize(m: LmTileQSlot): number {
        if (!m || typeof m !== 'object' || !('data' in m)) return 0;
        var d: unknown = m.data;
        return typeof d === 'object' && d !== null && 'byteLength' in d && typeof d.byteLength === 'number' ? d.byteLength : 0;
    }
    /** @returns {number} */
    /* The receive time (on the Date.now() clock, as _lmWorldStamp) of this socket's newest message
     * still waiting in the tile queue, or 0: none waits (the queue is first in, first out, so one
     * put at or after the oldest record still queued was not handled yet). Its server is still
     * serving it; what it has not applied yet is the page's own backlog, which the queue bounds
     * (Spect._lmTQShed at LM_TILE_Q_SHED_MS). lmSrcStale reads it: a tile only behind in the queue
     * is not stalled, its copies are drawn as a source behind (_lmMbSrcQ.low). Not of a socket
     * replaced, closed by the shed (_lmTQShut) or of an older generation. */
    _lmTQWaiting(): number {
        var Q = Spect._lmTQ, q = Q.q, rx = this._lmTQRx || 0;
        if (!(rx > 0) || !this.socket || this._lmTQRxSock !== this.socket || this._lmTQRxGen !== this.connectionGeneration ||
            this._lmTQShut === this.socket || Q.head >= q.length || rx < /** @type {number} slot 4: the time queued */ ((q[Q.head + 4]) as number)) return 0;
        return rx + Spect._lmWallOff();
    }
    /* socket (_lmDecodeError .. _lmDropOtherGenerations): spect/unit-socket.js (ARCH-A12) */

    /** @returns {this is { socket: WebSocket }} */
    isSocketOpen(): this is { socket: WebSocket } {
        return this.socket !== null && this.socket.readyState === this.socket.OPEN;
    }
    /* socket (createView .. sendAction): spect/unit-socket.js (ARCH-A12) */
    /* login and spawn (_armMultiPendingTimeout .. _lmClearElStartupTimer): spect/unit-spawn.js (ARCH-A12) */
    /** @param {boolean} [fromElapsed] */
    _lmArmElStartupNotice(fromElapsed?: boolean) {
        if (fromElapsed && this._lmElStartupTimer != null) return;
        this._lmClearElStartupTimer();
        if (this._lmServerType !== 'expandingland' ||
            !this.player || this.closedByUser || !this.socket ||
            (this._lmDeadIdle && this._lmHasSpawned &&
             !(typeof lmEffectiveAutoRespawn === 'function' ? lmEffectiveAutoRespawn() :
                 (typeof defaultmapsettings !== 'undefined' && defaultmapsettings.autoResp === true && defaultmapsettings.mbAutoRespawn === true)) &&
             this._lmIdleReq !== this.connectionGeneration)) return;
        const sock = this.socket;
        const gen = this.connectionGeneration;
        const epoch = this.slotEpoch;
        const life = this._lmLife;
        const delay = fromElapsed && this.timeStarted ? Math.max(0, 4000 - (Date.now() - this.timeStarted)) : 4000;
        const id = setTimeout(() => {
            if (this._lmElStartupTimer !== id) return;
            this._lmElStartupTimer = null;
            if (this.closedByUser || this.socket !== sock ||
                this.connectionGeneration !== gen || this.slotEpoch !== epoch ||
                this.active || this._lmLife !== life || this.annoucementTold ||
                (this._lmDeadIdle && this._lmHasSpawned)) return;
            if (this.slotId && typeof lmMbPlayers !== 'undefined' &&
                lmMbPlayers && !lmMbPlayers.isCurrent(this)) return;
            this.annoucementTold = true;
            if (window._lmProtocolAuditEnabled) {
                console.warn('[MB startup]', {
                    slot: this.slotId,
                    generation: gen,
                    stage: this._lmElStartupStage(),
                    integrity: this.integrity,
                    handshake: this.connectionOpened,
                    border: this.mapOffsetFixed,
                    spawnSent: this._lmSpawnGen === gen,
                    ownIds: this.playerCellIDs.length,
                    owned: this.getOwnPlayerCells().length,
                    badUpdates: this._lmBadUpdates || 0,
                    refusal: this._lmElSpawnNotice ? this._lmElSpawnNotice.kind : null
                });
            }
            if (typeof toastr !== 'undefined') toastr.warning('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + lmT('game2.spSlowStart'));
        }, delay);
        this._lmElStartupTimer = id;
    }
    /* login and spawn (_lmSpawnReady .. _lm102): spect/unit-spawn.js (ARCH-A12) */

    //spects[0].sendGplusToken(master.accessToken)
    getTheOppositeSocialToken() {
        if (this._lmServerType === 'expandingland' && !this.integrity) {
            this._lmTryElInitialSpawn();
            return;
        }
        /* the login popup of an earlier socket of this unit and slot is still open (its socket
         * dropped, this is the reconnect): this socket takes over that request (the popup's answer
         * is sent here, lmMbLoginDone) instead of a second popup, whose request made the answer of
         * the one on screen go nowhere. The 60 s guest fallback runs for this socket now. */
        if (window.MultiPending === this && this._lmPendEpoch === this.slotEpoch && this._lmPendGen !== -1 &&
            this._lmPendGen !== this.connectionGeneration && !this.closedByUser) {
            this._lmPendGen = this.connectionGeneration;
            this._armMultiPendingTimeout();
            this._lmUnitSync('hello');
        }
        /* once per socket: not after its token went out (sendAccessToken), while its own login
         * popup is open, or after its first spawn (_lmSpawn): a repeated hello or a late 103
         * sends no token again, opens no second popup and no second guest spawn */
        if (this.accessTokenSent || this._lmSpawnGen === this.connectionGeneration || (window.MultiPending === this && this._lmPendBound())) return;
        /* the server refused this unit's token on its last socket (_lm102, 102 type 20): this hello
         * plays as guest once; the next one logs in again (the popup, the cache being empty) */
        if (this._lmGuestNext) {
            this._lmGuestNext = false;
            /* #240 review PACC-R02: a profile given an account is held instead (lmMbPaccLogin refused),
             * a profile given Guest plays as one; Automatic as before */
            if (typeof lmMbPaccLogin === 'function' && lmMbPaccLogin(this, true)) return;
            this._lmSpawn('hello');
            return;
        }
        /* The one login decision of a unit's socket (owner 2026-12-11), first match wins:
         *   1. its own saved account of before (a reconnect), with a valid token or a silent refresh:
         *      sent (spect/mb-login.js lmMbAccLogin, lmMbAccPick ranks it first);
         *   2. a free saved account of the bank (Settings > MultiBox, localStorage lmMbAccounts; not P1's,
         *      not another live unit's), valid or silently refreshed (one refresh at a time): reserved
         *      (acc.unit) before it is sent; any unit P2-P6, and while one is free nobody is asked;
         *   3. asked (lmMbLoginAsk): only P2 (owner 2026-12-11), when steps 1-2 gave it nothing,
         *      once per arena, one prompt at a time (lmMbTokenSlot), the provider P1 does not play with;
         *      the popup with user activation, else the click notice; a library still loading is waited
         *      for 6 s at most, then a guest with a notice that can still log it in on this socket. The
         *      answer is saved to the bank, reserved and sent on this socket ("taken": a guest);
         *   4. a guest: P3-P6 quietly (never a popup or click notice), P2 after its one prompt
         *      (declined, cancelled or timed out).
         * A token goes only to agar.io's game socket (sendAccessToken) and stays in this browser; a refused
         * one is dropped (_lm102 -> lmMbAccRefused) and a removal frees its account (lmMbAccLive). A token
         * that expires during a life does not end it: the next socket's hello decides again.
         * #240: first of all, a profile given Guest or an account on its badge (spect/mb-login.js
         * lmMbPaccLogin) decides alone: no other account in its place, no prompt. */
        if (typeof lmMbPaccLogin === 'function' && lmMbPaccLogin(this)) return;
        if (lmMbAccLogin(this)) return;
        /* Google id_tokens live 1 h and FB tokens 1-2 h: drop a cached multibox token near its
         * expiry (its saved account's; an account not known: 45 min after its login) or while
         * another player plays with its account, so it is never resent dead or logs that player out. */
        if (master.accessTokenGPlus && !lmMbTokenUsable(this, master.accessTokenGPlus, master.accessTokenGPlusAt)) master.accessTokenGPlus = null;
        if (master.accessTokenFB && !lmMbTokenUsable(this, master.accessTokenFB, master.accessTokenFBAt)) master.accessTokenFB = null;
        if (lmMbLoginAsk(this)) return;
        this._lmSpawn('hello');
    }
    /* sends (sendFbToken .. startStaticPositionController): spect/unit-send.js (ARCH-A12) */

    /** @param {number[] | null} r @param {number[]} [out] @returns {number[] | null} */
    /* A world rectangle [minX, minY, maxX, maxY] in the main connection's display space (its
     * frame, then Rotate Map), where getX draws this connection's cells; sorted again after the
     * flip. null until the main border is fixed. */
    _lmWorldRectDisplay(r: number[] | null, out?: number[]): number[] | null {
        var LM = legendmod;
        if (!r || !LM || !LM.mapOffsetFixed) return null;
        var x0 = lmDisplayFlip(lmMainCentre(0) + r[0] / lmMainScale(0), 0), x1 = lmDisplayFlip(lmMainCentre(0) + r[2] / lmMainScale(0), 0);
        var y0 = lmDisplayFlip(lmMainCentre(1) + r[1] / lmMainScale(1), 1), y1 = lmDisplayFlip(lmMainCentre(1) + r[3] / lmMainScale(1), 1);
        if (!Number.isFinite(x0) || !Number.isFinite(x1) || !Number.isFinite(y0) || !Number.isFinite(y1)) return null;
        var o = out || [0, 0, 0, 0];
        o[0] = Math.min(x0, x1); o[1] = Math.min(y0, y1); o[2] = Math.max(x0, x1); o[3] = Math.max(y0, y1);
        return o;
    }

    /** its server view [x0, y0, x1, y1] in the main display space, filled into out (null: unknown)
     * @param {number[]} [out] @param {boolean} [anyAge] @returns {number[] | null} */
    /* Show viewports: this connection's server view around its server camera, drawn where its
     * cells are drawn. out: an array to fill instead of a new one (the ghost cells' coverage,
     * every frame); anyAge: also from a camera that is not fresh (_lmServerViewWorld) */
    _lmServerViewDisplay(out?: number[], anyAge?: boolean): number[] | null {
        return this._lmWorldRectDisplay(this._lmServerViewWorld(_lmSvWorld, anyAge), out);
    }

    /** @param {number} [now] @param {number[]} [out] @returns {number[] | null} */
    /* The tile centre in this connection's raw frame (what opcode 16 carries); null until this
     * connection's border is fixed too, and until its orientation is verified or
     * LM_TILE_UNVERIFIED_MS after its border (sent with the PROVISIONAL "not mirrored" guess, a
     * mirrored connection flew to the mirror tile first; the timed fallback still sends it so
     * food-only verification can happen). out: an array to fill instead of a new one. */
    _lmTileRaw(now?: number, out?: number[]): number[] | null {
        if (!this.mapOffsetFixed || this.staticX == null || this.staticY == null || !legendmod || !legendmod.mapOffsetFixed) return null;
        /* In Battle Royale (where leaderboard/ghost cells are absent), move immediately when no ghost
         * cells exist so food-based verification and coverage start at once; ordinary modes preserve
         * the full LM_TILE_UNVERIFIED_MS wait even when ghostCells is temporarily empty. */
        var skipUnverifiedWait = legendmod.gameMode === ':battleroyale' && !(legendmod.ghostCells && legendmod.ghostCells.length);
        if (!this._lmFeedOk() && !skipUnverifiedWait && !((now || performance.now()) - (this._lmOffsetFixedAt || 0) >= LM_TILE_UNVERIFIED_MS)) return null;
        /* canonical world -> this connection's raw (scale, mirror and offset; Rotate Map is
         * display only, so it does not move the tile) */
        var x = Math.round(this.worldToRawX(this.staticX)), y = Math.round(this.worldToRawY(this.staticY));
        if (!(Number.isFinite(x) && Number.isFinite(y))) return null;
        if (!out) return [x, y];
        out[0] = x; out[1] = y;
        return out;
    }

    /** @param {number} tx @param {number} ty @param {number} now @returns {boolean} */
    /* Battle-Royale boundary clamp: only when a post-target camera sample arrived on this
     * tile in :battleroyale, stopped moving for >= LM_TILE_CLAMP_MS, and its world-space
     * footprint center still sits within LM_TILE_CLAMP_WORLD (64, the neighbor seam overlap) of
     * its planned tile center (never treats wrong-position/stale cameras or FFA/Party as settled). */
    _lmCamBrClamped(tx: number, ty: number, now: number): boolean {
        if (typeof legendmod === 'undefined' || !legendmod || legendmod.gameMode !== ':battleroyale') return false;
        if (!this._lmPassiveView() || !this.mapOffsetFixed || !legendmod.mapOffsetFixed) return false;
        if (!(this._lmCamAt > (this._lmTileChangedAt || 0)) || !Number.isFinite(this.viewX) || !Number.isFinite(this.viewY)) return false;
        if (!(this._lmTileSentX === tx && this._lmTileSentY === ty && (this._lmTileChangedAt || 0) > 0)) return false;
        if (now - (this._lmTileChangedAt || 0) < LM_TILE_CLAMP_MS || now - (this._lmCamMoveAt || this._lmCamAt) < LM_TILE_CLAMP_MS) return false;
        if (this.staticX == null || this.staticY == null) return false;
        var wx = this.rawToWorldX(this.viewX), wy = this.rawToWorldY(this.viewY);
        return Number.isFinite(wx) && Number.isFinite(wy) &&
            Math.abs(wx - this.staticX) <= LM_TILE_CLAMP_WORLD && Math.abs(wy - this.staticY) <= LM_TILE_CLAMP_WORLD;
    }

    /** @param {number[]} raw @param {number} now @returns {boolean} */
    _lmCamAtTarget(raw: number[], now: number): boolean {
        if (!(this._lmCamAt > 0) || !Number.isFinite(this.viewX) || !Number.isFinite(this.viewY)) return false;
        if (Math.abs(this.viewX - raw[0]) <= LM_TILE_SETTLED && Math.abs(this.viewY - raw[1]) <= LM_TILE_SETTLED) return true;
        return this._lmCamBrClamped(raw[0], raw[1], now);
    }

    /** the server camera on the tile (raw target, default the current one)
     * @param {number[] | null} [raw] @param {number} [now] @returns {boolean} */
    /* is the server camera (opcode 17) on the tile (raw target, default the current one)? Only a
     * fresh camera: an old one is where the camera was, not where it is. Without raw the target
     * goes into this spectator's own array (_lmTileSync runs it per world update: nothing allocated). */
    _lmTileArrived(raw?: number[] | null, now?: number): boolean {
        now = now || performance.now();
        raw = raw || this._lmTileRaw(now, this._lmRawOut || (this._lmRawOut = [0, 0]));
        return !!(raw && this._lmCamFresh(now) && this._lmCamAtTarget(raw, now));
    }

    /** @param {number} [now] @returns {boolean} */
    /* Is the server camera (opcode 17) current? It is at most LM_CAM_FRESH_MS old, or it is a
     * Full Map tile camera that sits on the last target sent (or boundary-clamped within
     * LM_TILE_CLAMP_WORLD in Battle Royale) while the socket is open and world updates keep
     * coming (LM_TILE_STALE_MS). */
    _lmCamFresh(now?: number): boolean {
        if (!(this._lmCamAt > 0)) return false;
        now = now || performance.now();
        if (now - this._lmCamAt <= LM_CAM_FRESH_MS) return true;
        if (!this._lmPassiveView() || !this.isSocketOpen()) return false;
        var w = this._lmWorldAt || 0;
        if (!(w > 0 && now - w <= LM_TILE_STALE_MS)) return false;
        if ((this._lmCamAt > (this._lmTileChangedAt || 0) || this._lmTileSentOn === true) &&
            Math.abs(this.viewX - this._lmTileSentX) <= LM_TILE_SETTLED && Math.abs(this.viewY - this._lmTileSentY) <= LM_TILE_SETTLED) {
            return true;
        }
        return this._lmCamBrClamped(this._lmTileSentX, this._lmTileSentY, now);
    }

    /** @returns {number} */
    /* time of the last whole world update (_lmWorldAt, set by updateCells once it is parsed to
     * its end; 0 before the first one of this socket): when the socket delivered it, not when the
     * tile queue let it be applied (GQ-R02, see _lmTQPut). #125 NET-10: _lmWorldAt is on the
     * performance.now() clock; this is it on the Date.now() clock of the frame's readers and the
     * main connection's stamps (_lmLastWorldUpdate, ghostCellsTime): its age against Date.now() is
     * its monotonic age, also after a wall-clock jump. The tile's own rules read _lmWorldAt. */
    _lmWorldStamp(): number {
        var w = this._lmWorldAt || 0;
        return w > 0 ? w + Spect._lmWallOff() : 0;
    }

    /** @returns {number} */
    /* #125 NET-10: Date.now() - performance.now(), to put a Full Map stamp (performance.now) on the
     * wall clock of the main connection's stamps where the two are compared */
    static _lmWallOff(): number {
        return Date.now() - performance.now();
    }

    /** @param {number} [now] @returns {boolean} */
    /* socket open, camera fresh and a world packet within LM_TILE_STALE_MS */
    _lmFresh(now?: number): boolean {
        /* #116 A2: a tile quarantined after a lost delta is no evidence of what is there */
        if (this._lmTileQuarantined()) return false;
        now = now || performance.now();
        var w = this._lmWorldAt || 0;
        return this.isSocketOpen() && this._lmCamFresh(now) && w > 0 && now - w <= LM_TILE_STALE_MS;
    }

    /** @param {number} [now] @returns {boolean} */
    /* May this connection's server view stand for what is there (ghost cells, the settled
     * viewport box)? Fresh (_lmFresh) and its transform verified (_lmFeedOk). */
    _lmCoverageOk(now?: number): boolean {
        return this._lmFresh(now) && this._lmFeedOk();
    }

    /** @param {number} [now] @returns {Exclude<LmTileState, 'none'>} */
    /* A spectator's state: failed / refused / captcha as stored (the connection was stopped);
     * otherwise connecting (no open socket, or open without a fresh view for less than
     * LM_TILE_STALE_MS), stalled (open, no fresh view after that), calibrating (orientation not
     * verified), moving (a Full Map tile on its way) or live. */
    _lmTileStateNow(now?: number): Exclude<LmTileState, 'none'> {
        var st = this._lmTileState;
        if (st === 'failed' || st === 'refused' || st === 'captcha') return st;
        now = now || performance.now();
        if (!this.isSocketOpen()) st = 'connecting';
        else if (!this._lmFresh(now)) st = this._openedAt && now - this._openedAt > LM_TILE_STALE_MS ? 'stalled' : 'connecting';
        else if (!this._lmFeedOk()) st = 'calibrating';
        else if (this._lmPassiveView() && !this._lmTileArrived(null, now)) st = 'moving';
        else st = 'live';
        this._lmTileTo(st, 'view');
        return st;
    }

    /** @param {number} now @param {Exclude<LmTileState, 'none'>} st */
    /* #317: lightweight per-tile coverage loss reason & recovery duration for lmFullMapHealth. */
    _lmCovSync(now: number, st: Exclude<LmTileState, 'none'>) {
        if (this.player || this.tile == null) return;
        var covers = st !== 'failed' && st !== 'refused' && st !== 'captcha' && this._lmCoverageOk(now);
        if (covers) {
            if (this._lmCovLostAt && this._lmCovLostAt > 0) {
                this._lmLastLossDurationMs = Math.max(0, Math.round(now - this._lmCovLostAt));
                this._lmCovLosses = (this._lmCovLosses || 0) + 1;
                this._lmCovLostAt = 0;
            }
            this._lmCovWas = true;
            this._lmCovLossReason = '';
            return;
        }
        var reason = '';
        if (st === 'failed' || st === 'refused' || st === 'captcha') reason = st;
        else if (!this.isSocketOpen()) reason = 'socket-closed';
        else if (this._lmTileQuarantined()) reason = 'delta-quarantine';
        else if (!(this._lmWorldAt > 0)) reason = 'awaiting-world';
        else if (now - this._lmWorldAt > LM_TILE_STALE_MS) reason = 'world-stale';
        else if (!this._lmCamFresh(now)) reason = 'camera-stale';
        else if (!this._lmFeedOk()) reason = this._lmOri === 'CONFLICTED' ? 'orientation-conflict' : 'calibrating';
        if (reason) this._lmCovLossReason = reason;
        if (this._lmCovWas && !this._lmCovLostAt && !this.closedByUser) this._lmCovLostAt = now;
    }

    /** @param {'refused' | 'captcha'} state @param {string} reason @param {string} text the lmT key of the toast */
    /* A spectator the server will not serve (114 spectate mode full, 85 captcha): closed without
     * a reconnect but kept in spects with its state, so its Full Map slot is not opened again
     * until Full Map goes off and on. One toast per grid: the first tile stopped for this reason. */
    _lmSpectStop(state: 'refused' | 'captcha', reason: string, text: string) {
        var first = !spects.some(/** @this {Spect} */ function (this: Spect, s) { return s && s !== this && !s.player && s._lmTileState === state; }, this);
        this.closeConnection();
        this._lmTileTo(state, 'stop', reason);
        if (first) toastr.warning("<b>[" + _lmG1e(Premadeletter123) + "]:</b> " + _lmG1e(lmT(text)));
    }

    /* opcode 114: refused unless this spectator is served anyway (a fresh view, _lmFresh) within
     * LM_TILE_STALE_MS; the mark goes with the socket (clearAsyncState) */
    _lmRefusePending() {
        if (this._lmRefuseTimer) return;
        var gen = this.connectionGeneration;
        this._lmRefuseTimer = setTimeout(() => {
            this._lmRefuseTimer = null;
            if (this.closedByUser || this.connectionGeneration !== gen || this._lmFresh()) return;
            this._lmSpectStop('refused', 'spectate mode is full (opcode 114)', 'pkg.fmg4w.spRefused');
        }, LM_TILE_STALE_MS);
    }

    /** @param {LmTileState} next @param {string} why @param {string} [reason] @returns {boolean} */
    /* The one writer of _lmTileState (and _lmTileReason when reason is given; _lmTileWhy /
     * _lmTileAt: the last change), on lmStateTable (lib-guard.js) as lmMbPlayers.unitTo / _lmConnTo: a
     * step not in Spect._lmTileTable is counted (lmCounters 'illegalTileSteps', Spect._lmTileIllegal,
     * _lmTileIllegalLast), warned once per pair in developer mode (Spect._lmTileWarned) and still
     * applied. Returns whether the state changed. Nothing allocated unless an illegal pair is warned. */
    _lmTileTo(next: LmTileState, why: string, reason?: string): boolean {
        if (reason !== undefined) this._lmTileReason = reason;
        return Spect._lmTileSteps().to(this, next, why);
    }

    /** @param {LmTileState} from @param {string} why @param {LmTileState} to @returns {boolean} */
    /* Is from > to by why a row of Spect._lmTileTable ('*': any state, '~': any not stopped)? */
    static _lmTileStepOk(from: LmTileState, why: string, to: LmTileState): boolean {
        return Spect._lmTileSteps().ok(from, why, to);
    }

    /* _lmTileTo's transition body over Spect._lmTileTable (lmStateTable), made at the first step */
    static _lmTileSteps(): LmStateTable<LmTileState, Spect> {
        return Spect._lmTileStep || (Spect._lmTileStep = window.lmStateTable<LmTileState, Spect, LmTileState | '*' | '~'>('tile', Spect._lmTileTable, {
            get: function (sp) { return sp._lmTileState === undefined ? 'none' : sp._lmTileState; },
            set: function (sp, next, why) { sp._lmTileState = next; sp._lmTileWhy = why; sp._lmTileAt = Date.now(); },
            is: Spect._lmTileIs, apply: true, devOnly: true, counter: 'illegalTileSteps',
            pair: function (_sp, from, next, why) { return from + ' > ' + next + ' (' + why + ')'; },
            illegal: function (sp, pair) {
                Spect._lmTileIllegal++;
                Spect._lmTileIllegalLast = 'spectator ' + sp.number + ': ' + pair;
            },
            warned: function () { return Spect._lmTileWarned; },
            warn: function (_sp, pair) { return '[SPECT] tile state ' + pair + ' is not in Spect._lmTileTable'; }
        }));
    }

    /** @param {LmTileState | '*' | '~'} p @param {LmTileState} st @returns {boolean} */
    /* state st matches the table's pattern p (a state, or '~': connecting / stalled / calibrating /
     * moving / live, the states _lmTileStateNow reads live) */
    static _lmTileIs(p: LmTileState | '*' | '~', st: LmTileState): boolean {
        return p === st || (p === '~' && st !== 'failed' && st !== 'refused' && st !== 'captcha' && st !== 'none');
    }

    /** @returns {number} */
    /* The last valid packet of this socket that shows the server still serves it: a whole world
     * update (_lmWorldAt, an empty one too), a camera (17, _lmCamAt) or a ghost list (69,
     * _lmGhostTime); 0 before the first one (all three are reset with the socket). */
    _lmRxStamp(): number {
        return Math.max(this._lmWorldAt || 0, this._lmCamAt || 0, this._lmGhostTime || 0);
    }

    /** @param {number} now @returns {boolean} */
    /* Has this tile's server gone silent: open, had valid packets on this socket, none for
     * LM_TILE_STALE_MS, and no run of rejected world updates (packets that arrive but do not parse
     * are its own fault: _lmBadWorldUpdate renews it). A stall with packets arriving (a camera
     * without world updates, a world without a camera) is not silent. */
    _lmSilent(now: number): boolean {
        var rx = this._lmRxStamp();
        return rx > 0 && now - rx > LM_TILE_STALE_MS && !(this._lmBadRun > 0);
    }

    /** @param {number} now @returns {LmTileGroup} */
    /* Full Map group health: the tiles' delays compared with each other, computed once per tick
     * round (the first _lmTileTick of each LM_TILE_GROUP_TICK_MS, no timer of its own) into
     * Spect._lmTileGroup, read by every tile's renewal (_lmRenewOk). Counted: the tiles of this
     * arena (the main connection's server) that are open past LM_TILE_STALE_MS and had valid
     * packets on their socket; not the players (P2-P6), not one that failed, was refused (114),
     * asked for a captcha (85), was closed on purpose or has had nothing yet. Silent: _lmSilent.
     * Correlated: at least 2 silent, at least half of the counted, and at least 3 of them, or with
     * the main connection's world updates (_lmLastWorldUpdate) silent too, or right after a gap in
     * the ticks themselves (the page was not run: a frozen or throttled tab, a long task). Delays
     * that come together are the page, the network or the server, not one tile: renewing every
     * tile at once is a burst of new sockets that does not help. The episode starts at the first
     * correlated round and ends when at most one tile is silent (an isolated stall). Nothing here
     * changes a tile's state, coverage or contribution: a silent tile stays stalled. The state is of
     * one grid (_lmTileGroupScope): a new one starts with none, also within a round. */
    static _lmTileGroupNow(now: number): LmTileGroup {
        var g = Spect._lmTileGroup;
        if (!Spect._lmTileGroupScope() && now >= g.at && now - g.at < Spect.LM_TILE_GROUP_TICK_MS) return g;
        var gap = g.at > 0 && g.eligible > 0 && now - g.at > LM_TILE_STALE_MS;
        var LM = typeof legendmod !== 'undefined' ? legendmod : null, list = window.spects || [];
        var eligible = 0, silent = 0, stalled = 0;
        for (var i = 0; i < list.length; i++) {
            var s = list[i];
            if (!s || s.player || s.tile == null || s.closedByUser || !s.socket) continue;
            var st = s._lmTileState;
            if (st === 'failed' || st === 'refused' || st === 'captcha') continue;
            if (!s.isSocketOpen() || !(/** @type {number} undefined > 0 is false */ ((s._openedAt) as number) > 0) || now - /** @type {number} (above 0) */ ((s._openedAt) as number) <= LM_TILE_STALE_MS) continue;
            if (LM && s.ws !== LM.ws) continue;
            if (!(s._lmRxStamp() > 0)) continue;
            eligible++;
            if (!s._lmFresh(now)) stalled++;
            if (s._lmSilent(now)) silent++;
        }
        /* the main connection's stamp is a Date.now() one (now: performance.now(), #125 NET-10) */
        var mw = LM ? LM._lmLastWorldUpdate : 0, mainSilent = /** @type {number} undefined > 0 is false, as 0 > 0 */ ((mw) as number) > 0 && Date.now() - /** @type {number} (above 0) */ ((mw) as number) > LM_TILE_STALE_MS;
        var correlated = silent >= 2 && 2 * silent >= eligible && (silent >= 3 || mainSilent || gap);
        if (correlated && !g.since) g.since = now;
        else if (g.since && silent <= 1) { g.since = 0; g.holdAt = 0; }
        g.at = now; g.eligible = eligible; g.silent = silent; g.stalled = stalled;
        g.mainSilent = mainSilent; g.gap = gap; g.correlated = correlated;
        return g;
    }

    /** @returns {boolean} */
    /* OP-R09: the group state (Spect._lmTileGroup) is of one grid: the main connection's server
     * (ws), its connection (_connectSeq: the same URL connected again is another one) and the grid
     * (Spect._lmGridEpoch: Full Map off and on, a grid closed and opened again). When one of them
     * changed, every field is reset before a round of the old grid can be returned: a new grid
     * does not take an old episode, hold, spacing or tick gap. A tile reconnected on its own (onclose's
     * backoff, a renewal) or a focus change is the same grid: its episode and bound go on.
     * Returns true when it reset. */
    static _lmTileGroupScope(): boolean {
        var g = Spect._lmTileGroup, LM = typeof legendmod !== 'undefined' ? legendmod : null;
        var ws = LM && LM.ws ? String(LM.ws) : '', seq = LM ? +/** @type {number} +undefined is NaN: 0 */ ((LM._connectSeq) as number) || 0 : 0, grid = Spect._lmGridEpoch;
        if (g.ws === ws && g.seq === seq && g.grid === grid) return false;
        g.ws = ws; g.seq = seq; g.grid = grid;
        g.at = 0; g.eligible = 0; g.silent = 0; g.stalled = 0; g.mainSilent = false; g.gap = false; g.correlated = false;
        g.since = 0; g.holdAt = 0; g.renewAt = 0;
        return true;
    }

    /** @param {number} now @returns {boolean} */
    /* May this stalled tile be renewed now (its LM_TILE_RENEW_MS are over)? Yes when no other
     * tile of the grid was renewed by its stall in the last LM_TILE_RENEW_GAP_MS (#125 NET-07:
     * silent or not; tiles that stall together with packets still coming, cameras without world
     * updates, all reached their LM_TILE_RENEW_MS in one tick round and were closed in one burst;
     * a lone stalled tile is renewed as before). In a correlated delay (Spect._lmTileGroupNow) a
     * silent tile first waits LM_TILE_GROUP_HOLD_MS from the first renewal held in this episode
     * (the delay may end by itself: the queued packets of a resumed page, a short outage). So one
     * renewal of the grid per LM_TILE_RENEW_GAP_MS, each through onclose's backoff and budget.
     * Bounded: a tile waits at most the hold plus one gap per tile, never for good, also while the
     * delay goes on. */
    _lmRenewOk(now: number): boolean {
        var g = Spect._lmTileGroupNow(now);
        if (g.since && this._lmSilent(now)) {
            if (!g.holdAt || now < g.holdAt) g.holdAt = now;
            if (now - g.holdAt < Spect.LM_TILE_GROUP_HOLD_MS) return false;
        }
        /* spaced from the last stall renewal of the grid, also the last tile of a delay (its episode
         * ended when it was the only silent one left) */
        if (g.renewAt > 0 && now >= g.renewAt && now - g.renewAt < Spect.LM_TILE_RENEW_GAP_MS) return false;
        g.renewAt = now;
        return true;
    }

    /** @param {number} [now] */
    _lmTileTick(now?: number) {
        /* #125 NET-10: the Full Map stamps' clock (performance.now) */
        now = now || performance.now();
        /* the grid's health for this round (computed by the first tile of the round) */
        Spect._lmTileGroupNow(now);
        /* A1: a tile whose socket stays open but is no longer served (stalled, as _lmTileStateNow
         * says: open, no fresh view, opened over LM_TILE_STALE_MS ago) kept that socket for good:
         * nothing reconnects an open socket and LM._lmSpecReconcile counts the tile present. After
         * LM_TILE_RENEW_MS (10 s) stalled the socket is closed, so its close event takes onclose's
         * backoff (counted in the reconnect budget, as _lmBadWorldUpdate's renewal); in a delay of
         * the whole grid a bounded while later and one tile at a time (_lmRenewOk). */
        var fresh = this._lmFresh(now);
        var worldAlive = this._lmWorldAt > 0 && now - this._lmWorldAt <= LM_TILE_STALE_MS && this._lmCamAt > 0;
        if (fresh) {
            this._lmUnfreshAt = 0;
            this._lmStallAt = 0;
        } else {
            if (!this._lmUnfreshAt) this._lmUnfreshAt = now;
            var worldAliveHold = worldAlive && (now - this._lmUnfreshAt < Spect.LM_TILE_WORLD_GRACE_MS);
            if (this.isSocketOpen() && this._openedAt && now - this._openedAt > LM_TILE_STALE_MS && !worldAliveHold) {
                if (!this._lmStallAt) this._lmStallAt = now;
                else if (now - this._lmStallAt > Spect.LM_TILE_RENEW_MS && this._lmRenewOk(now)) {
                    this._lmStallAt = 0;
                    this._lmUnfreshAt = 0;
                    try { this.socket.close(); } catch (e) { }
                    /* AUTH-3: its socket closing is no open one any more (onclose follows) */
                    this._lmTileSync(now);
                    return;
                }
            } else this._lmStallAt = 0;
        }
        /* AUTH-3: its written state follows what only time changes (a view, camera or world
         * update getting old, the stall) each tick, not only when lmFullMapHealth reads it */
        this._lmTileSync(now);
        var raw = this._lmTileRaw(now);
        if (!raw) return;
        var changed = raw[0] !== this._lmTileSentX || raw[1] !== this._lmTileSentY;
        /* a camera reported after the target was set (a refresh of the same target does not count:
         * with 17 only on change, comparing with the last send made a settled tile unsettled), or
         * one already on the target when it was set (the centre tile's camera starts there) */
        var settled = !changed && (this._lmCamAt > (this._lmTileChangedAt || 0) || this._lmTileSentOn === true ||
            (now - (this._lmCamMoveAt || this._lmCamAt) >= LM_TILE_CLAMP_MS)) && this._lmTileArrived(raw, now);
        if (!changed && now - this._lmTileSentAt < (settled ? LM_TILE_REFRESH_MS : LM_TILE_MOVING_MS)) return;
        if (this.sendPosition(raw[0], raw[1])) {
            if (changed) {
                this._lmTileChangedAt = now;
                this._lmTileSentOn = this._lmCamAt > 0 && Number.isFinite(this.viewX) && Number.isFinite(this.viewY) &&
                    Math.abs(this.viewX - raw[0]) <= LM_TILE_SETTLED && Math.abs(this.viewY - raw[1]) <= LM_TILE_SETTLED;
            }
            this._lmTileSentAt = now;
            this._lmTileSentX = raw[0];
            this._lmTileSentY = raw[1];
        }
    }
    /* sends (sendBotEject .. sendPosition): spect/unit-send.js (ARCH-A12) */
    /* socket (generateClientKey .. decompressMessage): spect/unit-socket.js (ARCH-A12) */

    /** @param {DataView} view */
    /* One packet of this connection. The opcodes the main connection decodes too (17, 32, 49, 53/54,
     * 64, 69, 241, 242) are read by lmOpcodeReaders (protocols/opcode-readers.js); what they mean for
     * this connection (its own state, checks and _lmDecodeError) stays here and in the _lmOn* methods. */
    handleMessage(view: DataView) {
        const offset = 1;
        let opCode = view.getUint8(0);
        /* AP-23: the raw opcode as the main connection counts it (before 54 -> 53), role from .player */
        if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) { try { window.lmProtocolAudit.add(this, 'raw', opCode, view.byteLength); } catch (eA) { } }
        if (opCode === 54) {
            opCode = 53;
        }
        switch (opCode) {
            case 5: lmSpectTrace('[SPECT] case 5'); break;
            case 50: lmSpectTrace('[SPECT] case 50'); break;
            case 54: lmSpectTrace('[SPECT] case 54'); break;
            case 104: lmSpectTrace('[SPECT] case 104'); break;
            case 160: lmSpectTrace('[SPECT] case 160'); break;
            case 176: lmSpectTrace('[SPECT] case 176'); break;
            case 177: lmSpectTrace('[SPECT] case 177'); break;
            case 178: lmSpectTrace('[SPECT] case 178'); break;
            case 179: lmSpectTrace('[SPECT] case 179'); break;
            case 180: lmSpectTrace('[SPECT] case 180'); break;
            case 17: {
                /* This connection's own server camera (its server space). The main
                 * camera follows the unit's drawn cells instead (playerX/Y, see
                 * drawRender.getMultiboxFrame); these packets used to move it too,
                 * between frames and to a slightly different point.
                 * A short packet or a broken position keeps the last camera (a cut one moved x
                 * only); a scale out of (0.01, 4] keeps the last usable one (else the free
                 * spectate scale, as lmServerViewSize) and the position is still taken. */
                const cam = lmOpcodeReaders.camera17(view, offset);
                if (!cam) { this._lmDecodeError('opcode 17: ' + view.byteLength + ' bytes'); break; }
                if (!Number.isFinite(cam.x) || !Number.isFinite(cam.y)) { this._lmDecodeError('opcode 17: bad camera'); break; }
                this.viewX = cam.x;
                this.viewY = cam.y;
                if (cam.scale > 0.01 && cam.scale <= 4) this.scale = cam.scale;
                else if (!(this.scale > 0.01 && this.scale <= 4)) this.scale = LM_SPECT_FREE_SCALE;
                var camRx = this._lmMsgRx || performance.now();
                if (!Number.isFinite(this._lmCamPrevX) || !Number.isFinite(this._lmCamPrevY) ||
                    Math.abs(cam.x - this._lmCamPrevX) > 1 || Math.abs(cam.y - this._lmCamPrevY) > 1) {
                    this._lmCamPrevX = cam.x;
                    this._lmCamPrevY = cam.y;
                    this._lmCamMoveAt = camRx;
                }
                this._lmCamAt = camRx;
                break;
            }
            case 18:
                this._lmOnClearAll();
                break;
            case 20:
                /* ClearOwned, as on the main connection (packet-dispatcher): which cells are ours is
                 * forgotten, the world stays (ClearAll is 18). A reset, not a death (_lmOwnLost). */
                if (this.player) {
                    this._lmOwnClear(true);
                    this._lmWorldReset();
                }
                break;
            case 32: {
                const ownId = lmOpcodeReaders.ownCell32(view, offset);
                if (ownId === null) {
                    this._lmDecodeError('opcode 32: ' + view.byteLength + ' bytes');
                    break;
                }
                /* the cell is adopted now when its record came first, else when it comes */
                this._lmOwnAdd(this.newID(ownId));
                this._lmHasSpawned = true;
                this.isSpectateEnabled = false
                lmSpectTrace('[SPECT] case 32');
                break;
            }
            case 49: //leaderboard for specific private servers
                this._lmOnBoard49(view, offset);
                break;
            case 53:
                this._lmOnBoard53(view, offset);
                break;
            case 69:
                this._lmOnGhosts69(view, offset);
                break;
            case 85:
                this._lmOnCaptcha85();
                break;
            case 87:
                var _lm87Sock = this.socket, _lm87Gen = this.connectionGeneration, _lm87Self = this, _lm87Settled = false;
                /* the check failed (twice, or reCAPTCHA never loaded, or shed from the queue) or gave no
                 * token: no 88 goes, so the server spawns nothing; the unit's pending focus and respawn
                 * request end now (_lmFocusDrop, as a refused respawn), once, as P1's (_lmOp87's
                 * owner.failed), not after their 25 s grace (lmMbPendingUnit held other spawns back) */
                var _lm87Fail = () => {
                    if (_lm87Settled) return;
                    _lm87Settled = true;
                    if (this.socket !== _lm87Sock || this.connectionGeneration !== _lm87Gen) return;
                    if (this.player === true && !this.active && !this._lmRemoved && !this.closedByUser && typeof this._lmFocusDrop === 'function') this._lmFocusDrop();
                };
                window.agarCaptcha.requestCaptchaV3("play", /** @param {string} a the v3 token */ (a: string) => {
                    if (!a) { _lm87Fail(); return; } /* as the main client */
                    _lm87Settled = true;
                    /* only to the socket that asked: after a reconnect the token went to the new socket unasked */
                    if (this.socket !== _lm87Sock || this.connectionGeneration !== _lm87Gen) return;
                    const b = this.createView(2 + a.length);
                    b.setUint8(0, 88);
                    for (let c = 0; c < a.length; c++) b.setUint8(1 + c, a.charCodeAt(c));
                    b.setUint8(a.length + 1, 0);
                    this.sendMessage(b)
                }, 0, false, {
                    /* A1: the request waits in the one v3 queue (captcha.js) by its class:
                     * skipped there once this socket is gone, and a spectator's failed
                     * check neither toasts nor opens the main menu (the main player's Play);
                     * nor does a unit's while another player has the controls: its "press Play
                     * again" toast and the main menu went to P1 (dead or spectating), whose Play
                     * spawned P1, not the unit (read when the check starts and at its retry) */
                    alive: () => this.socket === _lm87Sock && this.connectionGeneration === _lm87Gen,
                    failed: _lm87Fail,
                    get quiet() { return !_lm87Self.player || +(window.multiboxPlayerEnabled || 0) !== _lm87Self.number; },
                    /* #136 DEP-01: the unit you control first, then another playing unit, the passive
                     * Full Map tiles and spectators last (their check no longer holds a player's) */
                    prio: () => !this.player ? 2 : (+(window.multiboxPlayerEnabled || 0) === this.number ? 0 : 1)
                });
                break;
            case 102:
                this._lmOnProto102(view);
                break;
            case 103:
                this.accessTokenSent = true
                lmSpectTrace('[SPECT] case 103');
                /* MB-R02: only a skin P1's profile still has. P1 given a profile without one while
                 * alive keeps its spawn skin in ogarcopythelb (setPlayerSettings waits for the
                 * death), and that skin may be another player's now (a swap): under P1's nick it
                 * was P1's again (_lmRefreshP1ProfileSkin had cleared it) */
                var _lm103Prof = typeof profiles !== 'undefined' && profiles ? profiles[application.selectedProfile] : null;
                if (!_lm103Prof || _lm103Prof.skinURL === ogarcopythelb.skinURL) application.cacheCustomSkin(ogarcopythelb.nick, ogario.playerColor, ogarcopythelb.skinURL);
                /* (legacy) the server's answer to the login: the token is marked as sent above, so
                 * logging in again here could send none (sendAccessToken) and only opened a popup
                 * or a second guest spawn (getTheOppositeSocialToken is once per socket) */
                break;
            case 114:
                console.error('[Agario] Spectate mode is full')
                lmSpectTrace('[SPECT] case 114');
                /* the server takes no more spectators: the socket stayed open (and counted
                 * toward the per-IP limit) with a tile sender that reached nobody. Whether agar.io
                 * still serves a spectator after a 114 is not known: it is closed only if it gets
                 * no fresh view within LM_TILE_STALE_MS. */
                if (!this.player) this._lmRefusePending();
                break;
            case 226: {
                const ping = view.getUint16(1, true);
                const pong = this.createView(3);
                pong.setUint8(0, 227);
                /* little-endian, like the read above (main client and Delta do the same) */
                pong.setUint16(1, ping, true);
                this.sendMessage(pong);
                break;
            }
            case 241: {
                const cipher = lmOpcodeReaders.cipher241(view, offset);
                if (!cipher) { this._lmDecodeError('opcode 241: ' + view.byteLength + ' bytes'); break; }
                this.protocolKey = cipher.key;
                //console.log('[SPECT] Received protocol key:', this.protocolKey);
                try {
                    this.clientKey = this.generateClientKey(/** @type {string} the URL connect() opened */ ((this.ws) as string), cipher.version);
                } catch (eKey) {
                    this.clientKey = null;
                    console.error('[SPECT] Unit ' + this.number + ': client key generation failed:', eKey);
                }
                /* as the main connection: no key made on a keyed socket (a 241 with no server version after
                 * the protocol key: generateClientKey returns null; or a throw) left it silent (sendMessage
                 * sends nothing without one: no spawn, spectate or ping) until the server dropped it. It is
                 * closed for the normal reconnect (onclose; the backoff counts it) */
                if (this.integrity && this.clientKey == null) {
                    const sock241 = this.socket;
                    this._openedAt = 0;
                    console.error('[SPECT] Unit ' + this.number + ': no client key (no server version), closing the connection');
                    try { if (sock241 && sock241.readyState < 2) sock241.close(); } catch (e) { }
                    break;
                }
                if (this.integrity && !this.pingInterval) this.pingInterval = setInterval(() => this.sendPing(), 3000);
                /* lifecycle: the cipher key (with the hello, the socket takes a spawn: _lmSpawnReady) */
                this._lmUnitSync('hello');
                break;
            }
            case 242: {
                lmSpectTrace('[SPECT] case 242');
                const serverMs = lmOpcodeReaders.clock242(view, offset);
                if (serverMs === null) { this._lmDecodeError('opcode 242: ' + view.byteLength + ' bytes'); break; }
                this._lmOnHello242(serverMs);
                break;
            }
            case 255:
                //this.constantrecalculation2()
                /* MB-R38: a block refused (it does not decode, decodes to nothing, an unknown or cut
                 * inner packet, a cut world update) moves no life on: no recalculation, no death */
                if (this.handleSubmessage(view) === true) this.beforecalculation() //render calculations i put them here to avoid another interval
                break;
            case 16: //specific private servers
                //console.log('[SPECT] case 16');
                /* the message as this view holds it (its byteOffset / byteLength: the LmByteReader
                 * wraps that part of the ArrayBuffer, no copy). MB-R38: only a whole update applied
                 * (updateCells true) is evidence of a death; a refused one leaves the life as it is. */
                if (this.updateCells(new window.LmByteReader(view.buffer, view.byteOffset, view.byteLength), offset) === true) {
                    //jimboy3100
                    this._lmOwnLost(false);
                    this.beforecalculation()
                }
                break;
            case 64: { //specific private servers
                /* setMapOffset keeps the first usable (on agar.io: full-map) border;
                 * taking only the very first packet could fix a partial one. */
                /* a cut border set some of the four sides, then threw */
                const border = lmOpcodeReaders.border64(view, offset);
                if (!border) { this._lmDecodeError('opcode 64: ' + view.byteLength + ' bytes'); break; }
                if (!this.mapOffsetFixed || this._lmServerType === 'expandingland') {
                    if (!this._lmAcceptBorder(border.minX, border.minY, border.maxX, border.maxY)) this._lmDecodeError('opcode 64: invalid border');
                }
                break;
            }
            case 99:
                this._lmOnElNotice99(view);
                break;
            case 203: /* EL: this living unit's own decay stats, Section 2 after the 8-byte shared header */
                if (this.player && this.active && this._lmServerType === 'expandingland' && view.byteLength >= 39 &&
                    legendmod._lmReadElDecay(view, 8, this._lmElDecay)) this._lmElDecayAt = Date.now();
                break;
            case 240:
                this._lmOnElBeacon240(view);
                break;
            case 56:
            case 130:
            case 161:
            case 182:
            case 214:
            case 243:
            case 254:
                break;
            default:
                console.log('[SPECT] Unknown opcode:', view.getUint8(0));
                break;
        }
    }

    /* opcode 18 (ClearAll). No key rotation on 18 (same as the main client since PROTO-3 and Delta). */
    _lmOnClearAll() {
        if (this.player) {
            const ids18 = this._lmServerType === 'expandingland' && this.active === true
                ? this.playerCellIDs.slice() : null;
            const gen18 = this.connectionGeneration;
            const sock18 = this.socket;
            this.flushCellsData();
            if (this.socket !== sock18 || this.connectionGeneration !== gen18) return;
            if (ids18 !== null && this.active === true) this.playerCellIDs = ids18;
            /* a reset, not a death: the next world update without own cells waits (_lmOwnLost) */
            this._lmWorldReset();
        } else {
            /* A spectator is still (free) spectating on the server: only its entities go.
             * Its flags were cleared (the in-game spectator's cursor then stopped following
             * while the server stayed in free spectate), and its old world kept counting
             * as coverage. The camera stays (a settled camera may get no new 17), coverage
             * waits for the next world update and the tile target goes out again at the
             * next tick (as a refresh: the target itself did not change). */
            var spOn = this.isSpectateEnabled, freeOn = this.isFreeSpectate;
            this.flushCellsData();
            this.isSpectateEnabled = spOn;
            lmSetFreeSpectate(this, !!freeOn);
            this.time = 0;
            this._lmWorldAt = 0;
            this._lmTileSentAt = 0;
        }
        lmSpectTrace('[SPECT] case 18');
    }

    /* opcode 49, the leaderboard of some private servers (lmOpcodeReaders.board49): a cut board keeps
     * the previous one (counted as an unreadable packet; it was emptied, then threw half-way) */
    _lmOnBoard49(view: DataView, offset: number) {
        const rows = lmOpcodeReaders.board49(view, offset, Infinity, (b: Uint8Array): string => {
            const rawNick = lmOpcodeReaders.latin1(b);
            try {
                return window.decodeURIComponent(window.escape(rawNick));
            } catch (e) {
                return rawNick || '';
            }
        });
        if (!rows) { this._lmDecodeError('opcode 49: leaderboard cut (' + view.byteLength + ' bytes)'); return; }
        /** @type {LmLbRow[]} */
        const board: LmLbRow[] = [];
        for (let i = 0; i < rows.length; ++i) {
            let nick = rows[i].nick, temp: string | null = null;
            if (nick.includes('}')) {
                temp = nick.split('}')[0].split('{')[1]
                nick = nick.split('}')[1]
            }
            if (!application.customSkinsMap[nick] && temp) {
                core.registerSkin(nick, null, "https://dkyriak.github.io/imsolo/" + temp + ".png", null);
                application.customSkinsMap[nick + "\'s imsolo.pro bot"] = "https://dkyriak.github.io/imsolo/" + temp + ".png"
                //core.registerSkin(nick, null, "https://imsolo.pro/web/skins/" + temp + ".png", null);
            }
            board.push({
                id: rows[i].isMe ? 'isPlayer' : false,
                nick: nick
            });
        }
        this.leaderboard = board;
    }

    /* opcode 53, or a raw 54 (aliased to 53; its u16 header read as the main connection reads it).
     * As the main connection (packet-dispatcher.js case 53) the whole board is read first (rows,
     * friends, own rank: lmOpcodeReaders.board53) and replaces the old one only when complete: a cut
     * header, a name without its 0 or an id flag without its 4 bytes keeps the previous board, friends
     * and rank (counted as an unreadable packet); a whole board without an own row is rank 0. */
    _lmOnBoard53(view: DataView, offset: number) {
        const read = lmOpcodeReaders.board53(view, offset, view.getUint8(0) === 54, (b: Uint8Array): string => {
            /* a whole name that is no UTF-8 is an empty one */
            try { return window.decodeURIComponent(window.escape(lmOpcodeReaders.latin1(b))); } catch (e) { return ''; }
        });
        const _lm54H = read.header54;
        /* the raw header as received (the inventory's histogram), also of a board cut later */
        if (_lm54H >= 0 && window._lmProtocolAuditEnabled && window.lmProtocolAudit) { try { window.lmProtocolAudit.lb54(this, _lm54H); } catch (eA) { } }
        if (read.cut) { this._lmDecodeError('opcode ' + view.getUint8(0) + ': leaderboard cut at a ' + read.cut + ' (' + view.byteLength + ' bytes)'); return; }
        let nextFriends = 0, nextPosition = 0;
        const nextRows = [];
        for (let i = 0; i < read.rows.length; i++) {
            const row = read.rows[i];
            let nick = row.nick;
            /* the id as sent (flag 4: wireId) beside id ('isPlayer' on the own row), as the main connection */
            /** @type {number | 'isPlayer'} */
            let id: number | 'isPlayer' = row.wireId;
            if (row.flags & 8) {
                nick = this.playerNick;
                id = 'isPlayer';
                nextPosition = i + 1;
            }
            if (row.flags & 16) nextFriends++;
            nextRows.push({
                nick: nick,
                id: id,
                wireId: row.wireId,
                hasWireId: row.hasWireId,
                isFriend: !!(row.flags & 16),
                isFBFriend: false
            });
        }
        this.leaderboard = nextRows;
        this.friends = nextFriends;
        this.playerPosition = nextPosition;
        /* a whole 54 only: its header beside the board's length, own row and friends (counts only) */
        if (_lm54H >= 0 && window._lmProtocolAuditEnabled && window.lmProtocolAudit && window.lmProtocolAudit.lb54Board) { try { window.lmProtocolAudit.lb54Board(this, _lm54H, nextRows.length, nextPosition, nextFriends); } catch (eA) { } }
    }

    /* opcode 69 (lmOpcodeReaders.ghosts69): as the main client, a cut list keeps the last ghost cells
     * (it was cleared, then threw half-way) */
    _lmOnGhosts69(view: DataView, offset: number) {
        const list = lmOpcodeReaders.ghosts69(view, offset);
        if (!list) { this._lmDecodeError('opcode 69: ' + view.byteLength + ' bytes'); return; }
        if (!list.ghosts) { this._lmDecodeError('opcode 69: ' + view.byteLength + ' bytes for ' + list.count + ' records'); return; }
        /** @type {LmSpectGhost[]} */
        const ghosts: LmSpectGhost[] = [];
        this.ghostCells = ghosts;
        for (let i = 0; i < list.ghosts.length; i++) {
            const g = list.ghosts[i];
            ghosts.push({
                'x': g.x,
                'y': g.y,
                'size': g.size,
                'mass': g.mass
            });
            /* the record's last byte (not known), with its rank and ghost, as the main connection */
            if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) { try { window.lmProtocolAudit.ghostByte(this, g.tail, i, ghosts[i]); } catch (eA) { } }
        }
        this._lmGhostTime = this._lmMsgRx || performance.now();
        /* Track per-socket ghost packet arrival skew & jitter via EMA (alpha = 0.35) against main ghost time
         * (a Date.now() stamp: this one on that clock, #125 NET-10). */
        var _gMainAt = typeof legendmod !== 'undefined' && legendmod ? (legendmod.ghostCellsTime || 0) : 0;
        if (_gMainAt > 0) {
            var _gRawOff = this._lmGhostTime + Spect._lmWallOff() - _gMainAt;
            if (Math.abs(_gRawOff) <= LM_GHOST_MAX_DT * 2) {
                var _sk = this._lmGhostSkew || (this._lmGhostSkew = { skewEma: _gRawOff, jitterEma: 0, samples: 0, ready: false, lastMainAt: 0, lastRxAt: 0 });
                if (_sk.lastMainAt !== _gMainAt) {
                    var _alpha = 0.35;
                    var _prev = _sk.samples > 0 ? _sk.skewEma : _gRawOff;
                    _sk.skewEma = _sk.samples > 0 ? (_alpha * _gRawOff + (1 - _alpha) * _sk.skewEma) : _gRawOff;
                    _sk.jitterEma = _sk.samples > 0 ? (_alpha * Math.abs(_gRawOff - _prev) + (1 - _alpha) * _sk.jitterEma) : 0;
                    _sk.samples++;
                    _sk.lastMainAt = _gMainAt;
                    _sk.lastRxAt = this._lmGhostTime;
                    _sk.ready = _sk.samples >= 3 && _sk.jitterEma <= 450;
                }
            }
        }
        this.detectOrientation()
    }

    /* opcode 85, the v2 captcha */
    _lmOnCaptcha85() {
        lmSpectTrace('[SPECT] case 85');
        /* A spectator: no unit died and nothing to spawn, so no terminate / menu. It was
         * removed from spects, and LM.addSpect then opened its Full Map tile again (and
         * met the captcha again) on the next border packet. */
        if (!this.player) {
            this._lmSpectStop('captcha', 'captcha requested (opcode 85)', 'pkg.fmg4w.spCaptcha');
            return;
        }
        toastr.warning("<b>[" + _lmG1e(Premadeletter123) + "]:</b> " + lmT('game2.spCaptchaClosed'));
        /* removed like Remove Player (its slot is free again, the others keep theirs) */
        if (typeof lmMbRemoveUnit === 'function') {
            lmMbRemoveUnit(this, 'removed');
            return;
        }
        /* MB-R40: a throw in terminate / closeConnection still closes the socket and
         * takes the unit out of spects (finally; the error goes on after) */
        try {
            this.terminate()
        } finally {
            try {
                /* The v2 captcha is not answered on this socket, so really close the
                 * unit: left connected it stayed in multibox switching and every
                 * respawn() on it got another 85. */
                this.closeConnection()
            } finally {
                lmSpects.remove(this)
                if (window.multiboxPlayerEnabled === this.number) this._lmFocusTo(0, 'removed')
                if (typeof lmMbSyncExists === 'function') lmMbSyncExists()
                else if (this.player && !spects.some(function (s) { return s && s.player; })) legendmod.multiBoxPlayerExists = false
            }
        }
    }

    /* opcode 102, the protobuf channel */
    _lmOnProto102(view: DataView) {
        //this.sendCursor()
        //console.log("[SPECT] SendNick with")
        /* Every 102 used to (re)spawn the unit: honour "Background auto-respawn" after
         * the first life, and never start a new spawn within 2 s of the last one. */
        /* Since these sockets ping every 3 s, the server's pong (type 31) is a 102 too:
         * it must not trigger a spawn (spectators spawned, dead units captcha'd every 3 s). */
        /* Spectator sockets never spawn; which 102 spawns, and how: _lm102Kind / _lmSpawn
         * (an unreadable one never). */
        var _lm102Type = -1, _lm102 = null;
        try {
            _lm102 = window.decodeMobileData(new Uint8Array(view.buffer, view.byteOffset + 1, view.byteLength - 1));
            if (_lm102 && _lm102.uncompressedData) _lm102Type = _lm102.uncompressedData.type;
        } catch (e102) { _lm102 = null; }
        /* AP-23: the decoded type and its field presence, as the main unpackageMessage */
        if (window._lmProtocolAuditEnabled && window.lmProtocolAudit && Number.isInteger(_lm102Type) && _lm102Type >= 0) { try { window.lmProtocolAudit.add(this, 'proto', _lm102Type, 0); window.lmProtocolAudit.protoFields(this, _lm102Type, /** @type {LmProtoEnvelope} decoded (its type was read) */ ((_lm102) as LmProtoEnvelope).uncompressedData); } catch (eA) { } }
        var _lm102Z = !!(_lm102 && !_lm102.uncompressedData && _lm102.compressedData && _lm102.compressedData.length &&
            typeof window.decodeCompressedMobileData === 'function');
        var _lmDecodeZ = window.decodeCompressedMobileData as (
            bytes: Uint8Array | ArrayBuffer,
            stillValid?: () => boolean,
            options?: { optional?: boolean }
        ) => Promise<LmProtoMessage>;
        var owner = _lm102OwnerFor(this);
        if (this.player) {
            if (owner.failed || owner.sealed) {
                if (_lm102Z) window.lmCounters && window.lmCounters.inc('protoQueueOverflow');
                return;
            }
            if (_lm102Z && ((owner.inflates | 0) >= _lmSpectInflateShare() || _lmSpectInflating >= LM_SPECT_INFLATE_ALL)) {
                /* LM-R01 / INT-GAME-01: at most LM_SPECT_INFLATE_MAX of this unit's compressed 102s wait in or run
                 * through the shared inflate queue. Seal the owner so later packets cannot apply over the gap. */
                owner.sealed = true;
                window.lmCounters && window.lmCounters.inc('protoQueueOverflow');
            } else if (owner.queue.length >= LM_SPECT_QUEUE_MAX) {
                owner.sealed = true;
                window.lmCounters && window.lmCounters.inc('protoQueueOverflow');
            } else if (_lm102Z) {
                var _lm102Audit = window._lmProtocolAuditEnabled && window.lmProtocolAudit ? window.lmProtocolAudit.epoch : undefined;
                var _lm102At: LmSpect102At = { life: this._lmLife || 0, active: this.active === true };
                var _lm102Ok = () => _lm102OwnerValid(this, owner);
                var entry: LmSpect102QueueEntry = {
                    kind: 'compressed',
                    ready: false,
                    failed: false,
                    type: -1,
                    msg: null,
                    at: _lm102At,
                    auditEpoch: _lm102Audit
                };
                owner.queue.push(entry);
                owner.inflates = (owner.inflates | 0) + 1;
                _lmSpectInflating++;
                var _lm102P: Promise<LmProtoMessage>;
                try {
                    _lm102P = _lmDecodeZ(/** @type {LmProtoEnvelope & { compressedData: Uint8Array }} decoded, with compressedData (_lm102Z tested it) */ ((_lm102) as LmProtoEnvelope & { compressedData: Uint8Array }).compressedData, _lm102Ok);
                } catch (eZ) {
                    _lm102P = Promise.reject(eZ);
                }
                _lm102P.then(/** @param {LmProtoMessage | null | undefined} u */ (u: LmProtoMessage | null | undefined) => {
                    owner.inflates--;
                    if (_lmSpectInflating > 0) _lmSpectInflating--;
                    /* AP-01: counted as the main connection's stale inflate (no replay here: these
                     * sockets never open for a replay, so no protocol epoch to compare) */
                    if (!_lm102Ok()) {
                        var idx = owner.queue.indexOf(entry);
                        if (idx >= 0) owner.queue.splice(idx, 1);
                        window.lmCounters && window.lmCounters.inc('obsoleteAsyncProto');
                        this._lm102Drain(owner);
                        return;
                    }
                    entry.ready = true;
                    entry.type = u ? u.type : -1;
                    entry.msg = u;
                    this._lm102Drain(owner);
                }, () => {
                    owner.inflates--;
                    if (_lmSpectInflating > 0) _lmSpectInflating--;
                    if (!_lm102Ok()) {
                        var idxR = owner.queue.indexOf(entry);
                        if (idxR >= 0) owner.queue.splice(idxR, 1);
                        window.lmCounters && window.lmCounters.inc('obsoleteAsyncProto');
                        this._lm102Drain(owner);
                        return;
                    }
                    entry.failed = true;
                    entry.ready = true;
                    owner.failed = true;
                    owner.sealed = true;
                    this._lm102Drain(owner);
                });
            } else {
                owner.queue.push({
                    kind: 'raw',
                    ready: true,
                    failed: false,
                    type: _lm102Type,
                    msg: _lm102 && _lm102.uncompressedData ? _lm102.uncompressedData : null,
                    at: null,
                    auditEpoch: undefined
                });
                this._lm102Drain(owner);
            }
        } else {
            /* AP-23 / RA-05-01 / RA-05-02: a passive spectator's compressed envelope, inflated as
             * optional work only for the protocol inventory while it is on, keyed by the
             * generation-owned sub-quota (at most LM_SPECT_AUDIT_MAX per spectator generation) */
            if (_lm102Z && window._lmProtocolAuditEnabled && window.lmProtocolAudit) {
                var _lm102AuditInst = window.lmProtocolAudit;
                var _lm102AAudit = _lm102AuditInst.epoch;
                if (!owner.auditSub || owner.auditSub.audit !== _lm102AuditInst || owner.auditSub.epoch !== _lm102AAudit) {
                    owner.auditSub = { audit: _lm102AuditInst, epoch: _lm102AAudit, count: 0 };
                }
                var auditSub = owner.auditSub;
                if ((auditSub.count | 0) >= LM_SPECT_AUDIT_MAX) {
                    window.lmCounters && window.lmCounters.inc('protoAuditDropped');
                } else {
                    var _lm102AOk = () => _lm102OwnerValid(this, owner) && owner.auditSub === auditSub &&
                        !this.player && !!window._lmProtocolAuditEnabled &&
                        window.lmProtocolAudit === _lm102AuditInst && _lm102AuditInst.epoch === _lm102AAudit;
                    var _lm102AP: Promise<LmProtoMessage> | null = null;
                    auditSub.count++;
                    try {
                        _lm102AP = _lmDecodeZ(/** @type {LmProtoEnvelope & { compressedData: Uint8Array }} decoded, with compressedData (_lm102Z tested it) */ ((_lm102) as LmProtoEnvelope & { compressedData: Uint8Array }).compressedData, _lm102AOk, { optional: true });
                    } catch (eZ) {
                        _lm102AP = Promise.reject(eZ);
                    }
                    if (_lm102AP && typeof _lm102AP.then === 'function') {
                        _lm102AP.then(/** @param {LmProtoMessage | null | undefined} u */ (u: LmProtoMessage | null | undefined) => {
                            auditSub.count--;
                            if (!_lm102AOk()) { window.lmCounters && window.lmCounters.inc('obsoleteAsyncProto'); return; }
                            if (u && Number.isInteger(u.type)) { try { _lm102AuditInst.add(this, 'proto', u.type, 0, _lm102AAudit); _lm102AuditInst.protoFields(this, u.type, u, _lm102AAudit); } catch (eA) { } }
                        }, (err: unknown) => {
                            auditSub.count--;
                            if (!_lm102AOk()) window.lmCounters && window.lmCounters.inc('obsoleteAsyncProto');
                            else if (err && (err as { lmOptionalDropped?: boolean }).lmOptionalDropped) window.lmCounters && window.lmCounters.inc('protoAuditDropped');
                        });
                    } else if (_lm102AP !== null) {
                        auditSub.count--;
                    }
                }
            }
            this._lm102(_lm102Type);
            if (_lm102 && _lm102.uncompressedData) this._lmEconomyFrom(_lm102.uncompressedData);
        }
        lmSpectTrace('[SPECT] case 102');
        //console.log(Date.now() - this.timeStarted, this.player, this.active, this.annoucementTold)
        /* "taking a long time to start": only a first spawn that went out on this socket 4 s ago and
         * brought no life yet. Every 102 (the 3 s pong too) of a unit not alive 4 s after its socket
         * opened said it: one waiting for its login (the popup, its click notice, a saved account's
         * refresh), held after that wait (_lmHoldGuest) or dead and waiting for the player
         * (_lmDeadIdle), where "Please wait..." was wrong: those wait for the player. */
        if (this._lmServerType !== 'expandingland' && Date.now() - this.timeStarted > 4000 && this.player && !this.active && !this.annoucementTold &&
            !(this._lmLife > 0) && this._lmSpawnGen === this.connectionGeneration && Date.now() - (this._lmLastSpawnReq || 0) > 4000) {
            this.annoucementTold = true
            toastr.warning("<b>[" + _lmG1e(Premadeletter123) + "]:</b> " + lmT('game2.spSlowStart'));
        }
    }

    _lm102Drain(owner: LmSpect102Owner) {
        if (owner.draining) return;
        owner.draining = true;
        try {
            while (owner.queue.length > 0) {
                var head = owner.queue[0]!;
                if (!head.ready) break;
                if (head.failed) {
                    owner.failed = true;
                    owner.sealed = true;
                    owner.queue.length = 0;
                    if (!owner.failureSignaled) {
                        owner.failureSignaled = true;
                        window.lmCounters && window.lmCounters.inc('invalidPackets');
                        console.warn('[SPECT] Unit ' + this.number + ': compressed 102 decode failed, closing queue');
                    }
                    break;
                }
                if (!_lm102OwnerValid(this, owner) || this.player !== true) {
                    owner.queue.length = 0;
                    break;
                }
                owner.queue.shift();
                if (head.kind === 'compressed') {
                    if (head.auditEpoch !== undefined && window._lmProtocolAuditEnabled && window.lmProtocolAudit &&
                        window.lmProtocolAudit.epoch === head.auditEpoch && head.msg && Number.isInteger(head.type)) {
                        try {
                            window.lmProtocolAudit.add(this, 'proto', head.type, 0, head.auditEpoch);
                            window.lmProtocolAudit.protoFields(this, head.type, head.msg, head.auditEpoch);
                        } catch (eA) { }
                    }
                    this._lm102(head.type, head.at);
                    if (!_lm102OwnerValid(this, owner) || this.player !== true) {
                        owner.queue.length = 0;
                        break;
                    }
                    this._lmEconomyFrom(head.msg);
                } else {
                    this._lm102(head.type);
                    if (!_lm102OwnerValid(this, owner) || this.player !== true) {
                        owner.queue.length = 0;
                        break;
                    }
                    if (head.msg) this._lmEconomyFrom(head.msg);
                }
            }
        } finally {
            owner.draining = false;
        }
    }

    /* #141 item 14: a player unit's own account economy (coins, DNA, boosts, quests) from a decoded 102
     * of its socket, read only (world/economy-handlers.js lmEconomyRead), after its spawn decision; a
     * failure there is caught and changes nothing of the unit. Spectators and Full Map tiles: none.
     * #236: its own account requests (lmUnitEcoNote) only ever go out later, from its own timer. */
    _lmEconomyFrom(u: LmProtoMessage | null | undefined) {
        if (this.player !== true || !u || typeof legendmod === 'undefined' || !legendmod || typeof legendmod.lmEconomyRead !== 'function') return;
        try { this._lmEconomy = legendmod.lmEconomyRead(this._lmEconomy || null, u, this.connectionGeneration, Date.now()); } catch (eEco) { }
        /* #236 item 1: its free coins and brewing on its own socket, armed for later (a timer, never in
         * this packet's handling); nothing for a guest */
        try { if (typeof legendmod.lmUnitEcoNote === 'function') legendmod.lmUnitEcoNote(this, u.type); } catch (eNote) { }
    }

    /* opcode 242, the hello: the server time (ms, lmOpcodeReaders.clock242), then the login or spawn */
    _lmOnHello242(serverMs: number) {
        this.serverTime = serverMs;
        this.serverTimeDiff = Date.now() - this.serverTime;
        /* AP-04: the main connection's monotonic anchor (lmNativeServerNow), one object
         * per connection; generation: this socket's connectionGeneration */
        const _lmClk = this._lmServerClock || (this._lmServerClock = { generation: 0, serverMs: 0, receivedMono: 0 });
        _lmClk.generation = this.connectionGeneration;
        _lmClk.serverMs = this.serverTime;
        _lmClk.receivedMono = typeof performance !== 'undefined' ? performance.now() : 0;
        this._lmHello = true;

        if (this.player == true) {
            if (this._lmServerType === 'expandingland' && !this.integrity) {
                this._lmUnitSync('hello');
                this._lmTryElInitialSpawn();
                return;
            }
            /* AUTH-3: the hello read (_lmSpawnReady) written before its spawn or login below,
             * whose dead wait test (_lmSpawn: _lmDeadIdle) then finds the state current */
            this._lmUnitSync('hello')
            /* the socket's one login decision (getTheOppositeSocialToken: a saved account, one
             * unit asked, else a guest). A repeated hello after this socket's first spawn went
             * out asks for nothing. */
            if (this._lmSpawnGen !== this.connectionGeneration) {
                /* every socket of the holder logs in the same way, by connection
                 * generation (getTheOppositeSocialToken is once per socket: the token,
                 * then the login answer spawns it). The same server URL as before
                 * (window.MultiWS) sent the token and a spawn at once: a guest spawn
                 * before the login was answered, or while its new popup opened. */
                this.getTheOppositeSocialToken()
            }
            /* lifecycle: the hello read (its spawn or login wrote their own step) */
            this._lmUnitSync('hello')
        } else {
            this.sendSpectate();
        }
        if (this.staticX != null && this.staticY != null) {
            this.startStaticPositionController();
            if (!this.player) {
                /* MB-R30/R31: on a repeated hello, sendSpectate above
                 * resets the server's spectate state. Reset the local
                 * flag so sendFreeSpectate re-sends the free-spectate
                 * packet instead of skipping (the idempotency guard
                 * in sendFreeSpectate compares local vs desired). */
                lmSetFreeSpectate(this, false);
                this.sendFreeSpectate(true)
            }
        }
    }

    /* opcode 99 on Expanding Land: a refused spawn's notice (capacity or entity pool) */
    _lmOnElNotice99(view: DataView) {
        if (this.player && !this.active && this._lmServerType === 'expandingland' &&
            this._lmSpawnGen === this.connectionGeneration && this._lmLastSpawnReq &&
            Date.now() - this._lmLastSpawnReq <= 10000 && view.byteLength >= 7 && view.byteLength <= 1024 && (view.getUint8(1) & 128)) {
            const readZero = (at: number) => { const end = lmOpcodeReaders.zEnd(view, at); return end < 0 ? null : { text: lmOpcodeReaders.latin1(lmOpcodeReaders.bytes(view, at, end)), at: end + 1 }; };
            const from = readZero(5), msg = from && from.text === 'SERVER' ? readZero(from.at) : null;
            if (msg) {
                /** @type {'capacity' | 'entity-pool' | null} */
                const kind = /^(?:Room|Server) has maximum [0-9]+ players\. You can spectate\.$/.test(msg.text) ? 'capacity' :
                    msg.text === 'Too many entities! Try again in a moment.' ? 'entity-pool' : null;
                if (kind) this._lmElSpawnNotice = { kind, at: Date.now() };
            }
        }
    }

    /* opcode 240, the Expanding Land beacon */
    _lmOnElBeacon240(view: DataView) {
        if (!this.integrity && view.byteLength >= 3 && view.getUint8(1) === 0x4c && view.getUint8(2) === 0x57) {
            const newlyIdentified = this._lmServerType !== 'expandingland';
            this._lmServerType = 'expandingland';
            if (newlyIdentified) {
                this._lmArmElStartupNotice(true);
                if (this.viewMinX != null && this.viewMinY != null && this.viewMaxX != null && this.viewMaxY != null) {
                    this.setMapOffset(this.viewMinX, this.viewMinY, this.viewMaxX, this.viewMaxY);
                }
            }
            if (!this._lmElBeacon) {
                this._lmElBeacon = this.sendMessage(new DataView(new Uint8Array([240, 0x4c, 0x4d]).buffer)) === true;
            }
            if (this.player) this._lmTryElInitialSpawn();
        }
    }

    /** @returns {boolean} */
    /*
     * The nick a unit spawns with: its player slot's profile (lmUnitProfileIdx: P2 mbSlots[1],
     * P3 mbSlots[2] ...), whatever Settings "Players glow (profile colors)" (multiBoxShadow) is;
     * the main nick (#nick) only when that profile has none. The glow is how the cells look and
     * nothing else: it used to choose the nick too (the 2020 "Player 1 & 2" option), so with it
     * off a unit spawned with P1's nick while its own cells showed its profile's (_lmAdoptOwn).
     * this.nick is the nick sent: its own cells show it (_lmAdoptOwn), the server's name stays
     * in cell._lmSrvName. A slot without a profile of its own (lmUnitProfileIdx -1: none was
     * free) spawns with no nick and no profile skin, never another profile's (MB-R10: it took
     * profile 0, often P1's).
     */
    handleSendNick(): boolean {
        const mark = this._lmLifeMark();
        const owns = () => this._lmOwnsLife(mark);
        if (!owns()) return false;
        var prof = profiles[lmUnitProfileIdx(this)];
        var nick = !prof ? '' : prof.nick ? prof.nick : this._lmServerType === 'expandingland' ? '' : $("#nick").val();
        /* the request was queued (sendNick): _lmSpawn counts only such a one. MB-R31: a refused
         * one sets no nick and loads no skin (the cells keep showing the nick they spawned with) */
        if (!owns() || this.sendNick(nick, (prof && prof.skinURL) || undefined) !== true || !owns()) return false;
        this.nick = nick;
        if (prof && prof.nick && prof.skinURL) {
            lmPreloadUnitSkin(prof.skinURL);
        }
        return owns();
    }

    /* orientation, calibration and transform (GhostFix .. setMapOffset): spect/unit-transform.js (ARCH-A11) */

    /** its life ends (removePlayer: reason 'removed') @param {string} [reason] */
    /* The unit's life ended. reason: 'death' (no own cell left; the default), 'disconnect' (its
     * socket closed: no death, so no game-over menu while something else of ours lives; it
     * reconnects in its slot and waits there dead, onclose's _lmDeadIdle, until the player or
     * Background auto-respawn spawns it, whose spawn hides the menu shown when it was the last one) or 'removed'
     * (closed for good: Remove Player, a captcha; the menu when nothing of ours lives, but a
     * later spawn does not hide it). */
    terminate(reason?: string, why?: LmMbUnitWhy) {
        reason = reason === 'disconnect' || reason === 'removed' ? reason : 'death';
        /* a life of this unit ends here (once: a second call finds it inactive); wasActive: it was
         * the player you control */
        var wasAlive = this.player === true && this.active === true, wasActive = window.multiboxPlayerEnabled === this.number;
        var died = wasAlive && reason === 'death';
        this.active = false;
        /* #253 ROOT-A02-01: a death's written state (why: the caller's unitTable event, _lmOwnLost) is
         * committed before this life's notifications below (playerDied, the focus move), so their
         * listeners find the unit dead and a respawn chosen there is a legal step */
        /* (#253 ROOT-A02-03, #266 FX-MB-07: a removal is written REMOVED by its owner, lmMbRemoveUnit,
         * before it calls this) */
        if (died && why) this._lmUnitSync(why);
        if (this.player === true && this.slotId && typeof window.legendmod !== 'undefined' && window.legendmod &&
            typeof window.legendmod._lmFollowRetire === 'function') {
            var _lmFk = (reason === 'removed' || reason === 'close')
                ? ('u' + this.slotId + ':' + this.slotEpoch)
                : ('u' + this.slotId + ':' + this.slotEpoch + ':' + (+this._lmLife || 0));
            window.legendmod._lmFollowRetire(_lmFk);
        }
        if (wasAlive && window.application && window.application._lmMmView) window.application._lmMmView.at = 0;
        if (this.player === true && typeof drawRender !== 'undefined' && drawRender && typeof drawRender._lmClearPendingUnit === 'function') drawRender._lmClearPendingUnit(this);
        this._lmElDecay = { active: false }; this._lmElDecayAt = 0; /* its decay stats were this life's */
        /* a focus it waited for ends with the life (a choice of it too) */
        this._lmFocusOnSpawn = false;
        this._lmFocusWait = 0;
        this._lmReadyFocusToken = null;
        if (!wasActive) this._lmWantFocusAt = 0;
        /* the next life on this socket is a new spawn for beforecalculation: with the main player
         * dead it takes the focus (mouse and keys stayed on the dead main player) */
        this.openSecond = false;
        this.playerCellIDs = [];
        lmNetTick.remove(this.positionController);
        this.positionController = null;
        /* its time alive stops (also a lost socket or a removal); a death counts that life as the
         * main player's do (session line, personal bests, match history while controlled) */
        if (typeof lmTimeAlive === 'function') lmTimeAlive(this, 0);
        var life = died && typeof lmMbUnitLifeEnd === 'function' ? lmMbUnitLifeEnd(this, wasActive) : null;
        /* before the focus moves on: 'active' says whether it was the player you control */
        if (died && window.application && typeof window.application._lmPlayGameOverCue === 'function') window.application._lmPlayGameOverCue(this.number);
        if (died && typeof lmMbPlayerEvent === 'function') {
            lmMbPlayerEvent('playerDied', this, reason, {
                mass: life ? life.mass : Math.round(+this.playerScore || 0), msAlive: life ? life.msAlive : 0,
                scope: typeof lmDeathScope === 'function' ? lmDeathScope(this.number) : 'unit'
            });
        }
        /* the life ended, as application.onPlayerDeath resets the main player: the HUD kept the
         * dead unit's score (the next life showed the best score of all lives) and mass numbers */
        if (this.player) {
            this.playerScore = 0;
            this.playerMass = 0;
            this.playerSize = 0;
            this.playerMinMass = 0;
            this.playerMaxMass = 0;
            this.playerSplitCells = 0;
            this.STE = this.MTE = this.BMTE = this.BSTE = this.TTE = this.PTE = 0;
        }

        // Auto-switch active camera to surviving multibox unit if available
        if (window.multiboxPlayerEnabled === this.number) {
            /* no other living unit: the focus stayed on this dead one and spectating then
             * followed nobody (the main camera ignores its view while a unit has focus).
             * lmMbFallbackUnit: after a death with "Auto-switch focus after death" on the next
             * living player after this one in slot order, with it off this one keeps the focus;
             * a lost socket or a removal always moves it on (never to a spectator) */
            var nextUnit = 0;
            if (typeof lmMbFallbackUnit === 'function') nextUnit = lmMbFallbackUnit(this, reason);
            else if (!legendmod.play) {
                for (var s = 0; s < spects.length; s++) {
                    if (spects[s] && spects[s] !== this && lmMbAlive(spects[s])) {
                        nextUnit = spects[s].number;
                        break;
                    }
                }
            }
            this._lmFocusTo(nextUnit, reason);
        }
        // Check if any unit is still alive (main player or other units; a spectator is no player)
        var anyAlive = legendmod.play;
        if (!anyAlive) {
            for (var i = 0; i < spects.length; i++) {
                if (lmMbAlive(spects[i])) { anyAlive = true; break; }
            }
        }
        /* the life of the player you control ended (a death, a lost socket, a removal), or nothing
         * of ours lives: its Pause, permanent feed and keys end with it, before the early return of
         * a lost socket below (the player the focus moved to kept its Pause and permanent feed).
         * A background unit's end leaves the ones of the player you steer. */
        if (wasAlive && (wasActive || !anyAlive) && typeof application !== 'undefined' && application && typeof application._lmLifeInputEnd === 'function') application._lmLifeInputEnd(!died);
        /* a lost socket is no game over while something else of ours lives; the last living
         * player's lost socket left no menu at all (also when it never reconnected) */
        if (wasAlive && !anyAlive && window.application && typeof window.application.sendPlayerDeath === 'function') {
            window.application.sendPlayerDeath();
        }
        if (reason === 'disconnect' && (anyAlive || !wasAlive)) return;

        if (!anyAlive) {
            // Last unit died — show menu
            application.showMenu();
            if (reason === 'removed') return;
            /* the unit's own background respawn (after a lost socket: the one after its reconnect)
             * may hide this menu again (beforecalculation), unless the player uses it first (nick,
             * server list, death card) or it is older than LM_MB_DEATH_MENU_MS: the latch and its release
             * by the player's use of the menu are lmMbPlayers' (setDeathMenuAt, #266 FX-MB-10) */
            if (window.lmMbPlayers) window.lmMbPlayers.setDeathMenuAt(Date.now());
        }
    }

    respawn() {
        /* a living unit has nothing to spawn: choosing it is application._lmMbFocus (_lmFocusWait
         * while its place is not known). The marks below left it a choice waiting to take the focus
         * (lmMbPendingUnit: the roster marked it, lmMbAutoFocusOk held other spawns back) until
         * its death; a dead unit is the one this asks a spawn for. */
        const mark = this._lmLifeMark();
        const owns = () => this._lmOwnsLife(mark);
        if (!owns()) {
            if ((this._lmRemoved || this.closedByUser || (typeof lmMbPlayers !== 'undefined' && lmMbPlayers && !lmMbPlayers.isCurrent(this))) &&
                typeof this._lmFocusDrop === 'function') this._lmFocusDrop();
            return;
        }
        /* the lifecycle gate (lmMbPlayers.unitCan), before any flag changes: a removed unit, or one no
         * longer in its slot, is never revived (no focus mark, no connect); a failed one only through
         * the connect below (its socket not open: that connect is the step) */
        var reg = typeof lmMbPlayers !== 'undefined' && lmMbPlayers, open = this.isSocketOpen();
        if (reg && typeof reg.unitCan === 'function' && !reg.unitCan(this, open ? 'respawn' : 'connect', open ? reg.ST.RESPAWN_REQUESTED : reg.ST.CONNECTING)) {
            if (typeof this._lmFocusDrop === 'function') this._lmFocusDrop();
            return;
        }
        if (!owns()) {
            if ((this._lmRemoved || this.closedByUser || (typeof lmMbPlayers !== 'undefined' && lmMbPlayers && !lmMbPlayers.isCurrent(this))) &&
                typeof this._lmFocusDrop === 'function') this._lmFocusDrop();
            return;
        }
        /* The player switched to this dead unit: keep the focus on it until it
         * spawns (beforecalculation used to hand it back on the next packet). */
        var pendingSel = this._lmPendingSelAuth || null;
        this._lmPendingSelAuth = null;
        this._lmRespAuth = pendingSel || {
            origin: 'explicit',
            slotEpoch: this.slotEpoch,
            connectionGeneration: this.connectionGeneration,
            life: +this._lmLife || 0
        };
        this._lmWantFocusAt = lmMbWantNow();
        this._lmFocusOnSpawn = true;
        /* asked for: its socket's hello / login answer spawns it also with Background auto-respawn
         * off; that connection attempt only (_lmIdleReq, by connection generation: the one being
         * made, or the one connect() below opens). A request that goes nowhere (_lmFocusDrop) or
         * another socket's hello (_lmSpawn) sets the dead wait back */
        if (this._lmDeadIdle || this._lmIdleReq || this._lmHoldGuest) this._lmIdleReq = this.connectionGeneration || -1;
        this._lmDeadIdle = false;
        /* lifecycle: asked for (its request, refusal or new socket below write their own steps) */
        this._lmUnitSync('respawn');
        if (!owns()) return;
        if (this._lmElInitialPending(Date.now())) return;
        if (this.isSocketOpen() && !this._lmSpawnReady()) {
            /* open, its handshake not done: its hello (242) spawns it (a spawn now was dropped
             * without a client key and held the hello's spawn back for 2 s) */
            return;
        } else if (this.isSocketOpen()) {
            /* its login popup is open for this socket, or its saved account's refresh runs
             * (_lmLoginWaits): the login answer (or the guest fallback when it ends) spawns it,
             * not a guest spawn under the login */
            if (this._lmLoginWaits()) return;
            /* Inside the 2 s limit (_lmSpawnWait) the respawn is kept: one request, sent at the
             * first ms the limit allows (_lmArmAutoResp 'manual', also with Background auto-respawn
             * off; it was dropped and its focus waited for ever). Repeated presses (Tab) join that
             * one and never start a captcha + spawn each; a press inside the limit of a request
             * this death already got (_lmRecovered: queued, no life yet) is that request. Once the
             * limit allows the player may ask again. A respawn refused (the send failed) ends the
             * focus it was to take (_lmFocusDrop). */
            var wait = this._lmSpawnWait(Date.now());
            if (wait > 0) {
                if (!this._lmManualPend() && !this._lmRecovered() && !this._lmArmAutoResp(wait, 'manual') && owns()) this._lmFocusDrop();
            } else if (!this._lmSpawn('manual') && owns()) this._lmFocusDrop();
        } else if (this.socket && this.socket.readyState === WebSocket.CONNECTING) {
            /* already connecting: the server's hello (242) or login reply (opcode 102) spawns it */
            return;
        } else {
            /* a manual respawn gets the full retry budget again */
            this._reconnectAttempts = 0;
            this.connect();
            if (!this.socket && !this.isSocketOpen() && typeof this._lmFocusDrop === 'function') {
                this._lmFocusDrop();
                return;
            }
            if (this._lmIdleReq) this._lmIdleReq = this.connectionGeneration;
            if (this._lmRespAuth) this._lmRespAuth.connectionGeneration = this.connectionGeneration;
        }
    }

    /** @param {DataView | LmWuBuffer} message the opcode 255 packet (then the block it inflates to) @returns {boolean} */
    handleSubmessage(message: DataView | LmWuBuffer): boolean {
        /* role timing of the decompression (clientProfiler.net stage lz4; off: this one check) */
        const tz = window.clientProfiler && window.clientProfiler.netOn ? performance.now() : -1;
        try {
            message =
                this.decompressMessage(/** @type {DataView} the opcode 255 packet */ ((message) as DataView));
        } catch (error) {
            /* counted, one warning a minute (see _lmDecodeError); a block that cannot be decoded
             * is a world update lost like a cut one (agar.io sends its updates as opcode 255) */
            this._lmDecodeError(error);
            this._lmBadWorldUpdate('compressed packet decode failed');
            return false;
        }
        if (tz >= 0) { try { /** @type {LmClientProfiler} on: tz was taken */ ((window.clientProfiler) as LmClientProfiler).net.stage(this, 1, tz); } catch (eN) { } }

        if (!message || message.length < 1) {
            this._lmDecodeError('empty decompressed packet');
            this._lmBadWorldUpdate('empty compressed delta');
            return false;
        }

        let offset = 0;
        const innerOpcode = message.readUInt8(offset++);
        /* AP-23: protocol inventory of the inner opcodes (off: this one check) */
        if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) { try { window.lmProtocolAudit.add(this, 'sub', innerOpcode, message.length); } catch (eA) { } }
        switch (innerOpcode) {
            case 16:
                /* MB-R38: a refused update (cut short, counted once by updateCells) is no death */
                if (this.updateCells(message, offset) !== true) return false;
                //jimboy3100
                this._lmOwnLost(false);
                return true;
            case 64:
                /* see the other case 64: the first usable border wins */
                if (message.length < offset + 32) { this._lmDecodeError('opcode 64: ' + message.length + ' bytes'); return false; }
                if (!this.mapOffsetFixed || this._lmServerType === 'expandingland') {
                    if (!this._lmAcceptBorder(
                        message.readDoubleLE(offset),
                        message.readDoubleLE(offset + 8),
                        message.readDoubleLE(offset + 16),
                        message.readDoubleLE(offset + 24)
                    )) {
                        this._lmDecodeError('opcode 64: invalid border');
                        return false;
                    }
                }
                //this.timer=Date.now();
                /* a whole border: recalculated as before (it may end a calibration / focus hold) */
                return true;
            default:
                console.log('[SPECT] Unknown sub opcode:', message.readUInt8(0));
                return false;
        }
    }

    /** @param {LmWuBuffer} view @param {number} offset @returns {boolean} */
    /* true once a whole world update is applied; false when refused (cut short: nothing changed,
     * counted, MB-R38: no evidence of a death for the caller) or when its socket is quarantined
     * (#116 A2: a passive tile that lost a delta applies none after it). A parser fault still
     * throws; on a passive tile it first quarantines that socket (#116 A3: the update may be
     * applied in part), unless a callback replaced the connection meanwhile; on any other
     * connection (a playing unit, an in-game spectator: they keep their socket) its eats and
     * removals are applied first (#119, _lmWuFaultDrops). */
    updateCells(view: LmWuBuffer, offset: number): boolean {
        if (this._lmTileQuarantined()) return false;
        const sock = this.socket, gen = this.connectionGeneration;
        this._lmWuStep = 0;
        /* Liquid physics (#126 A10, A25): the update's accepted motion, staged per record and
         * published only at its commit (liquidMotionCommit below), at its receive time (_lmMsgRx
         * while a queued message is handled) on the performance.now() clock of every source; a
         * refused, quarantined or faulted update publishes none (liquidMotionDrop) */
        let lqMt = 0;
        if (legendmod._lmLqRt) {
            try { lqMt = legendmod.liquidMotionOpen(this.number, gen || 0, this._lmMsgRx || performance.now(), this); } catch (eLqM) { lqMt = 0; }
            if (lqMt && typeof legendmod.liquidEatsDrop === 'function') legendmod.liquidEatsDrop();
        }
        try {
            return this._lmApplyWorldDelta(view, offset, lqMt);
        } catch (e) {
            if (lqMt && legendmod._lmLqRt) {
                if (typeof legendmod.liquidEatsDrop === 'function') legendmod.liquidEatsDrop();
                legendmod.liquidMotionDrop(lqMt);
            }
            if (typeof lmFmFault === 'function') lmFmFault('delta-apply-fault', this.number, gen, 0);
            if (this.socket === sock && this.connectionGeneration === gen && !this._lmQuarantineTileDelta('world apply exception')) this._lmWuFaultDrops(view, offset);
            throw e;
        } finally {
            if (lqMt && legendmod._lmLqRt) {
                if (typeof legendmod.liquidEatsDrop === 'function') legendmod.liquidEatsDrop();
                legendmod.liquidMotionDrop(lqMt);
            }
        }
    }

    /** @param {LmWuBuffer} view @param {number} offset */
    /* #119: a fault while a whole world update was applied on a connection that keeps its socket: a
     * delta sends an eat or a removal once, so one lost kept that cell in the world for good while
     * the next updates went on. Each removed id this socket still holds is removed, and each eat
     * victim when the fault came before the records (_lmWuStep: after them a record may have added
     * its id again), as _lmApplyWorldDelta does; one that throws again does not stop the others.
     * The update stays uncommitted (no coverage, freshness or merge timing) and its error goes on. */
    _lmWuFaultDrops(view: LmWuBuffer, offset: number) {
        const walk = legendmod._lmWorldWalk, lays = legendmod._lmWuLay;
        const rem = typeof walk === 'function' && lays ? walk.call(legendmod, view, offset, null, lays.agar) : -1;
        if (rem < 0) return;
        const ids = this._lmIdsFor();
        const drop = (raw: number, eaten: boolean) => {
            const key = this.newID(raw), cell = this._lmCellOf(ids, raw, key);
            try {
                if (!cell) return this._lmOwnForget(key);
                this._lmOwnDrop(cell);
                cell.removeCell(eaten);
                if (cell.isFood) this._lmFoodRelease(cell);
            } catch (e) { /* the first fault is the one thrown */ }
        };
        let n, i;
        if (!this._lmWuStep) for (n = view.readUInt16LE(offset), i = 0; i < n; i++) drop(view.readUInt32LE(offset + 2 + 8 * i + 4), true);
        for (n = view.readUInt16LE(rem), i = 0; i < n; i++) drop(view.readUInt32LE(rem + 2 + 4 * i), false);
    }

    /** @param {LmWuBuffer} view @param {number} offset @param {number} [_lqMt] @returns {boolean} */
    /* updateCells' check and apply (its contract above) */
    _lmApplyWorldDelta(view: LmWuBuffer, offset: number, _lqMt?: number): boolean {
        let cell;
        let length;
        let id;
        /* role timing of the check + apply (clientProfiler.net; off: this one check) */
        const tApply = window.clientProfiler && window.clientProfiler.netOn ? performance.now() : -1;
        /* All or nothing, as the main client's parsers (NET-03): the packet is walked whole first
         * with the one walker (LM._lmWorldWalk) and a packet cut short or malformed in any section
         * changes nothing (it used to apply its first sections and throw) and is counted
         * (_lmBadWorldUpdate). Walked in the layout of this connection's server (_lmWuLayout), and
         * where that is not the agar.io one, in the agar.io one too: this parser reads only that
         * layout (one record section, the extended flags byte, the account id after the name), so
         * a packet it cannot read whole would still apply its first sections and then throw.
         * A core without the walker (an older cached copy): read unchecked, as before. */
        const walk = legendmod._lmWorldWalk, lays = legendmod._lmWuLay;
        if (typeof walk === 'function' && lays) {
            const lay = this._lmWuLayout();
            if (walk.call(legendmod, view, offset, null, lays[lay]) < 0 || (lay !== 'agar' && walk.call(legendmod, view, offset, null, lays.agar) < 0)) {
                this._lmBadWorldUpdate('world layout validation failed');
                return false;
            }
        }
        /* its stage split: the check pass (clientProfiler.net.stage) */
        if (tApply >= 0) { try { /** @type {LmClientProfiler} on: tApply was taken */ ((window.clientProfiler) as LmClientProfiler).net.stage(this, 2, tApply); } catch (eN) { } }
        /* a world packet applied: the multibox search index kept is checked again before it is
         * searched (mb-food-dedup.js _lmMbGridFor) */
        if (typeof lmMbWorldPacket === 'function') lmMbWorldPacket();
        this.time = Date.now();
        this.removePlayerCell = false;
        /** @type {boolean | -1} */
        /* the feed state the food list's stored one was last compared with in this packet (-1:
         * none): the next pellets of that state need no Map lookups (only lmFoodFrame sets it) */
        let foodChk: boolean | -1 = -1;
        /* this connection's cells by the raw id it sent (no unit id string per record) */
        const ids = this._lmIdsFor();
        let eatEventsLength = view.readUInt16LE(offset);
        offset += 2;
        let mtPop = false; /* an own cell ate a virus (MergeTimerController: a pop, not a split) */
        let mobileKill = false;
        /* the game mode and server kind, the same for every record of the packet (read once):
         * Teams keeps the server colours, Teams / Party take no nick colour (see FOR COLOR below);
         * split pieces come nameless on private servers and Expanding Land */
        const teamsMode = legendmod.gameMode === ':teams';
        const nickMode = !teamsMode && legendmod.gameMode !== ':party';
        const namelessSrv = !this.integrity || legendmod.serverType === 'expandingland';
        /* the same for every record (PERF-06b): list and look helpers, own ids at all (none: a Full
         * Map tile; nothing here adds one, opcode 32 does) */
        const _idx = lmSpectIdx();
        const hasLookName = typeof lmMbLookName === 'function', hasRawName = typeof lmMbRawName === 'function';
        const hasNickOwns = typeof lmMbNickOwns === 'function', hasLookPut = typeof lmMbLookPut === 'function';
        const ownAny = !this._lmOwnIds || this._lmOwnIds.size > 0;
        /* Liquid physics: only the update that opened _lqMt stages motion and eats */
        const lqMt = _lqMt !== undefined ? _lqMt : (legendmod._lmLqRt ? legendmod._lmLqRt.mtk : 0);
        const lqOwns = !!(lqMt && legendmod._lmLqRt && legendmod._lmLqRt.mtk === lqMt);
        /* the teammates' colours by nick for this packet (undefined: not made yet, null: none) */
        let mateCols: Map<string, string> | null | undefined;
        for (length = 0; length < eatEventsLength; length++) {
            const eaterRaw = view.readUInt32LE(offset), victimRaw = view.readUInt32LE(offset + 4);
            const eaterKey = this.newID(eaterRaw);
            const victimKey = this.newID(victimRaw);
            const eaterCell = this._lmCellOf(ids, eaterRaw, eaterKey);
            const victimCell = this._lmCellOf(ids, victimRaw, victimKey);
            if (victimCell && victimCell.isVirus && eaterCell && eaterCell._lmOwner === this) {
                mtPop = true;
                if (this.player) this._lmSndVirusPopAt = Date.now();
            }
            if (!mobileKill && window._lmMobileBrowserFeedback && this.player && victimCell && eaterCell &&
                eaterCell._lmOwner === this && !victimCell.isFood && !victimCell.isEjected &&
                !victimCell.isVirus && !victimCell._lmOwner && !victimCell.isPlayerCell &&
                !victimCell.isPlayerCellMulti && !victimCell._lmOwnProxy &&
                !victimCell._lmMbTwin?.isPlayerCell && !victimCell._lmMbTwin?.isPlayerCellMulti) mobileKill = true;
            /* an own cell eaten leaves this unit's index, playerCellsMulti and playerCellIDs
             * (once: removeCell() below finds it gone); an id still waiting for its record goes too */
            let ownVictim = false;
            if (victimCell) {
                ownVictim = !!this._lmOwnDrop(victimCell);
                if (ownVictim) {
                    this.removePlayerCell = true;
                    if (this.player && eaterCell && eaterCell._lmOwner === this) {
                        this._lmEvMergeN = (this._lmEvMergeN || 0) + 1;
                    }
                }
            } else this._lmOwnForget(victimKey);
            /* Liquid physics (#126, owner decision): the drawn copy of the eater (Full Map, P2-P6)
             * bulges as on the main connection, through the same owner (liquidEat: only a cell
             * holding a slot, none during a replay seek); a look only, never thrown into the packet */
            /* Liquid physics (#126): stage eats during an active transaction so faulted or quarantined
             * updates fire nothing; minimal test mocks without liquidEatStage keep direct liquidEat. */
            if (eaterCell && victimCell && legendmod._lmLqRt) {
                try {
                    if (lqOwns && typeof legendmod.liquidEatStage === 'function') legendmod.liquidEatStage(eaterCell, victimCell, victimCell.x, victimCell.y, victimCell.size, ownVictim);
                    else if (!lqMt && typeof legendmod.liquidEatStage !== 'function' && typeof legendmod.liquidEat === 'function') legendmod.liquidEat(eaterCell, victimCell, victimCell.x, victimCell.y, victimCell.size, ownVictim);
                } catch (eLq) { }
            }

            offset += 8;
            /* The victim is gone even when this connection does not know the eater (out of
             * its view): the server sends no removal for it afterwards, so it stayed drawn. */
            if (victimCell) {
                /* Same eat animation as the main connection: moveCell() runs from
                 * start to target over the animation time, counted from updateTime. */
                victimCell.startX = victimCell.x;
                victimCell.startY = victimCell.y;
                victimCell.startSize = victimCell.size;
                victimCell.targetX = eaterCell ? eaterCell.x : victimCell.x;
                victimCell.targetY = eaterCell ? eaterCell.y : victimCell.y;
                victimCell.targetSize = victimCell.size;
                victimCell.time = victimCell.updateTime = this.time;
                victimCell.removeCell(true);
                if (victimCell.isFood) this._lmFoodRelease(victimCell);
            }
        }
        this._lmWuStep = 1; /* the eats are applied (_lmWuFaultDrops) */
        for (length = 0; ;) {
            id = view.readUInt32LE(offset);
            offset += 4;
            if (id === 0) {
                break;
            }
            let x = view.readInt32LE(offset);
            offset += 4;
            let y = view.readInt32LE(offset);
            offset += 4;
            const size = view.readUInt16LE(offset);
            offset += 2;
            /* this connection's own coordinates and id, as the server sent them */
            const rawX = x, rawY = y, rawId = id;
            /* a connection only receives the cells in its server view: none is hidden or
             * dropped here (a view test and the distance to the main player were computed
             * here and then overridden further down) */
            const invisible = false, remove = false;

            x = this.getX(x);
            y = this.getY(y);

            const flags = view.readUInt8(offset++);
            let extendedFlags = 0;
            if (flags & 128) {
                extendedFlags = view.readUInt8(offset++);
            }
            let color = null
            let skin = null;
            let name = '';
            let accountID = null;
            /* the server's RGB, unscaled (0.9 makes two of them one colour): a player's identity
             * colour (_lmServerColor, as on the main connection), made below for player cells only */
            let sr = 0, sg = 0, sb = 0;
            if (flags & 2) {
                const r = sr = view.readUInt8(offset++);
                const g = sg = view.readUInt8(offset++);
                const b = sb = view.readUInt8(offset++);
                color = Spect._lmHex(~~(r * 0.9), ~~(g * 0.9), ~~(b * 0.9));
            }
            /* the server's colour, before the name, team, profile and food colours below (kept
             * as _lmRawColor: the shared colour of a player on this connection, lmMbLookPut; copies
             * on two connections are not matched by it, each gets its own) */
            let rawColor = color;
            if (flags & 4) {
                skin = Spect._lmWuText(view, offset);
                offset += skin.length + 1;
                /* (the legacy wire text is kept when it is not UTF-8) */
                if (this._lmServerType === 'expandingland') skin = Spect._lmWuUtf8(skin);
            }
            if (flags & 8) {
                const rawName = Spect._lmWuText(view, offset);
                offset += rawName.length + 1;
                name = Spect._lmWuUtf8(rawName);
            }
            const isVirus = flags & 1;
            const isEjected = !!(flags & 32);
            let isFood = extendedFlags & 1;
            const isFriend = extendedFlags & 2;

            if (!this.integrity && this._lmServerType !== 'expandingland') { //fix of food for private servers
                if (size < 21) isFood = 1
            }
            id = this.newID(id);
            /* The unit's own cells take the profile colour, teammates the colour they sent
             * (_lmColorSent, as on the main connection), other named cells the colour first seen
             * for the nick (LM.cellcolors, shared with the main connection, so all connections
             * draw a nick in one colour). Cells without such a colour take the colour this
             * player's copies on the other connections are shown with (lmMbLookPut below,
             * lmMbShareLook in ogario.v4.js): each connection gets its own server colour for one
             * player. As on the main connection, Teams keeps the server's (team) colours and
             * Teams / Party take no nick or teammate colour: a nick's colour from another team
             * painted an enemy, and lmMbShareLook spread it to the main copy. */
            let ownOrTeamColor = false, teamColour = false;
            let nickColours = nickMode;
            const ownRec = !isVirus && !isFood && ownAny && this._lmOwnsId(id);
            /* the known cell of this record (a colour or name sent after its first record; looked
             * up once: the lookup of the cell below is the same and nothing between removes one) */
            /* #116 D1: a record with both its colour and its name is a known cell too (an exclusive
             * or left it out: its look was put without the cell, so an account-split look went back
             * to the name + colour one); _lmCellOf: only this socket's live observation (#116 A4) */
            const knownRead = !!(rawColor || name) && !isVirus && !isFood;
            const known: LmCell | null = knownRead ? this._lmCellOf(ids, rawId, id) : null;
            const knownHere = !!known && known._lmGen === this.connectionGeneration;
            /* a name that comes later for a live piece (a piece can come nameless and get its name
             * a few packets later): its look is decided again, once, as with a colour record */
            let srvKnown = null;
            if (!rawColor && name && knownHere && !known._lmSrvName && known._lmRawColor && !known.isPlayerCell && !ownRec) {
                /* (from the colour it has: a look it shared with another connection's copy stays,
                 * unless the name has a team or nick colour) */
                rawColor = known._lmRawColor;
                color = known.color || rawColor;
                srvKnown = known._lmServerColor || null;
            }
            const srvColor = rawColor && !isFood && !isVirus ? (srvKnown || Spect._lmHex(sr, sg, sb)) : null;
            const idColour = srvColor || rawColor;
            /* a colour sent later without the name (agar.io sends the name once): the name this
             * cell already has (or the player its look was given for), under which its nick colour
             * and shared look are kept */
            const elNameClear = this._lmServerType === 'expandingland' && !!(flags & 8) && !name;
            let colName = name;
            if (!elNameClear && !colName && rawColor && knownHere) {
                /* (lmMbLookName, the resolver of the main parser and the share step: the server name first) */
                colName = known._lmSrvName || (hasLookName ? lmMbLookName(known, this.number, this.connectionGeneration, idColour) : '');
            }
            /* split pieces come without the name on private servers and Expanding Land (a piece
             * there takes its named player's look once it is known); a nameless piece is the one
             * named player of its server colour on this connection, as on the main connection */
            const namelessPieces = !isVirus && !isFood && !isEjected && !!idColour && namelessSrv;
            if (!elNameClear && !colName && idColour && !isVirus && !isFood && !isEjected && hasRawName) {
                /* (only near a live piece of that player: where its split piece can be) */
                colName = lmMbRawName(this.number, this.connectionGeneration, idColour, x, y, size);
            }
            /* ejected mass keeps its server colour; a nick's colour is one live player's on this
             * connection (lmMbNickOwns: two players of one nick are two colours) */
            if (nickColours && (isEjected || (colName && !ownRec && idColour && hasNickOwns &&
                !lmMbNickOwns(this.number, this.connectionGeneration, idColour, colName, knownHere ? known : null)))) nickColours = false;
            let ownCustom = false;
            let nickColour: string | undefined; /* LM.cellcolors[colName], read once */
            if (!isVirus && !isFood && colName !== "") {
                if (ownRec) {
                    var _up = typeof lmUnitProfileIdx === 'function' ? profiles[lmUnitProfileIdx(this)] : profiles[application.selectedOldProfile];
                    if (!teamsMode && defaultmapsettings.myCustomColor && _up) {
                        color = _up.color
                        ownOrTeamColor = ownCustom = true
                    }
                } else if (nickColours) {
                    /* two teammates of one nick (a multiboxer's profiles): the lower colour
                     * string, as on the main connection (_teamColorMap). #115 G11: the colours by
                     * nick are made once per packet, at its first record that needs them (the
                     * whole list was scanned for every named record); the local profile's nick
                     * stays in, as it did here (the main connection's table leaves it out) */
                    if (mateCols === undefined) {
                        const mates = application.teamPlayers;
                        mateCols = null;
                        for (let t = 0; mates && t < mates.length; t++) {
                            const m = mates[t];
                            if (m && m.nick && m.color && m._lmColorSent) {
                                const was: string | undefined = (mateCols || (mateCols = new Map())).get(m.nick);
                                if (was === undefined || m.color < was) mateCols.set(m.nick, m.color);
                            }
                        }
                    }
                    const mateColour = mateCols ? mateCols.get(colName) : undefined;
                    if (mateColour !== undefined) {
                        color = mateColour
                        ownOrTeamColor = teamColour = true
                    }
                }
                if (nickColours) nickColour = legendmod.cellcolors[colName];
                if (nickColours && !ownOrTeamColor && nickColour) {
                    color = nickColour
                    ownOrTeamColor = true
                }
            }
            /* the player's look on this connection (lmMbLookPut, shared with the main parser): its
             * first pieces' colour, or the one its copy on another connection was shown with; a
             * team colour replaces it. Not for the unit's own cells (their profile colour). */
            let look = null;
            if (!elNameClear && !isVirus && !isFood && !isEjected && !ownRec && idColour && color && hasLookPut) {
                /* (a nameless one: the look of its split group, by its cell or place) */
                look = lmMbLookPut(this.number, this.connectionGeneration, idColour, colName, color, teamColour, knownHere ? known : null, x, y, size);
                if (look) color = look.c;
                if (look && name) lmMbRawNote(this.number, this.connectionGeneration, idColour, name, look, namelessPieces, x, y, size);
            }
            /* the nick's colour is the one its piece is shown with, stored after the look was read
             * (stored from the server colour before, the first piece showed the look and every
             * later one the server colour); the profile colour is no colour of the nick (main
             * _lmOwnColorsRestore) */
            if (!isVirus && !isFood && colName !== "" && nickColours && !ownCustom && !nickColour && color) legendmod.cellcolors[colName] = color
            if (isFood && !defaultmapsettings.rainbowFood) {
                color = defaultSettings.foodColor
            }
            /* "Simplified cell colors" (oneColoredSpectator) is drawn by the renderers
             * (lmBodyColorOverride in ogario.v4.js): the cell keeps the colours above */
            cell = null;
            /* every list push stores the cell's slot, so removeCell() never scans (_idx) */
            /* A unit id (id + number * 2^32) is no array index: each use as a key turned the number
             * into a string. A known cell is found by its raw id (_lmCellOf); the string is made
             * only for a cell not known by it (looked up and stored in LM.indexedCells). */
            let idKey = null;
            cell = knownRead ? known : this._lmCellOf(ids, rawId, id);
            if (!cell) {
                idKey = '' + id;
                /* #116 A4: a live object LM.indexedCells holds under this id that is not this socket's
                 * observation is never overwritten in silence: an earlier socket's cell of this unit
                 * goes (as before); anything else breaks the source / generation invariants, so a
                 * passive tile cannot apply the rest of this delta (renewed) and another unit throws
                 * (onmessage's boundary reports it) */
                const held = legendmod.indexedCells[idKey];
                if (held && !held.removed) {
                    if (held.spectator === this.number && held._lmGen !== this.connectionGeneration) held.removeCell();
                    else if (this._lmQuarantineTileDelta('cell index identity collision')) return false;
                    else throw new Error('Spect cell index identity collision');
                }
            }
            if (cell) {
                /* a cell of an earlier socket of this unit under the same id is another cell */
                if (cell._lmGen !== undefined && cell._lmGen !== this.connectionGeneration) {
                    cell.removeCell();
                    cell = null;
                } else {
                    cell.spectator = this.number;
                    /* a colour sent after the cell's first record, or another one, is applied
                     * (as on the main connection); the same server colour again changes nothing
                     * (a shared look or nick colour stays), the unit's own cells keep theirs */
                    /* the player's look: colour, kept look and its age together (lmMbApplyLook) */
                    if (look && !cell.isPlayerCell) lmMbApplyLook(cell, look);
                    else if (rawColor && rawColor !== cell._lmRawColor && !isFood && !isVirus && !cell.isPlayerCell) {
                        cell.color = color;
                        cell._lmMbLook = null;
                    }
                }
            }
            if (!cell) {
                /* a pellet: one this connection removed before (_lmFoodRelease), made new by the
                 * shared take (cell-pool.js lmPelletTake: _lmRenew runs the constructor on it
                 * again); none kept: a new cell of window.legendmod1 (a test's stand-in class never
                 * reaches the pool: _lmFoodRelease keeps only cells that can be made new) */
                const spare = isFood ? this._lmFoodPool : undefined;
                if (spare !== undefined && spare.length) cell = lmPelletTake(spare, id, x, y, size, color, isFood, isVirus, defaultmapsettings.shortMass, defaultmapsettings.virMassShots);
                else cell = new window.legendmod1(id, x, y, size, color, isFood, isVirus, false, defaultmapsettings.shortMass, defaultmapsettings.virMassShots);
                cell.time = this.time;
                cell.spectator = this.number;
                /* one observation of this connection: source, socket generation, raw id, raw coordinates (must precede _lmAdoptOwn) */
                cell._lmSrc = this.number;
                cell._lmGen = this.connectionGeneration;
                cell._lmRawId = rawId;
                cell._lmRawX = rawX;
                cell._lmRawY = rawY;
                cell._lmRawColor = rawColor || null;
                cell._lmServerColor = srvColor;
                /* Assign final entity classification before _lmAdoptOwn runs so virus/ejected
                 * records cannot be mis-adopted while flags are still default false (#134 LM-B26). */
                cell.isFood = isFood;
                cell.isVirus = isVirus;
                cell.isEjected = isEjected;
                /* made in its player's look, which it joins (a change of the look reaches it) */
                if (look) lmMbApplyLook(cell, look);
                const pubKey = idKey !== null ? idKey : '' + id;
                try {
                    lmObsTrack(cell, this.number);
                    if (!isFood && !remove) {
                        if (isVirus && defaultmapsettings.virusesRange) {
                            _idx.push(legendmod.viruses, cell, '_virusIdx');
                        }
                        /* an id the server gave this unit (opcode 32 came first): its own cell */
                        if (ownAny && this._lmOwnsId(id)) this._lmAdoptOwn(cell);
                    } else if (isFood) {
                        /* the connection's pellets (its debug viewport box, _lmConnFoodBoxes); drawn
                         * by the food pass from the reconciled list (lmFoodAdd below), not as cells: added to LM.cells too,
                         * every pellet was drawn once more per connection that saw it */
                        _idx.push(legendmod.foodMulti, cell, '_foodMultiIdx');
                    }
                    if (!isFood && !remove) _idx.push(legendmod.cells, cell, '_cellsIdx');
                    legendmod.indexedCells[pubKey] = cell;
                } catch (obsPubErr) {
                    if (cell._lmOwner === this && typeof this._lmOwnDrop === 'function') {
                        try { this._lmOwnDrop(cell); } catch (dropErr) { }
                    }
                    if (typeof lmObsUntrack === 'function') {
                        try { lmObsUntrack(cell); } catch (uErr) { }
                    }
                    /* the lists and the lookup: the main connection's rollback (cell-index.js
                     * lmCellUnpublish, #253 WE-01); no main player list for a unit's cell */
                    lmCellUnpublish(legendmod, cell, pubKey, legendmod.foodMulti, '_foodMultiIdx', null);
                    throw obsPubErr;
                }
            }

            if (flags & 8) {
                cell.targetNick = name;
                /* the server's name (copies on other connections are compared by it) */
                cell._lmSrvName = name;
                if (elNameClear) {
                    if (cell._lmMbLookE && typeof lmMbLookLeave === 'function') lmMbLookLeave(cell);
                    cell._lmMbLook = null;
                }
            }
            /* only a cell this unit owns now (_lmAdoptOwn): a flag left over is no own cell */
            if (cell.isPlayerCell && cell._lmOwner === this) {
                cell.targetNick = /** @type {string} its own cell: the unit spawned with the nick it sent (handleSendNick) */ ((this.nick) as string)
                cell.isPlayerCellMulti = true
            }
            /*
             * Interpolate like the main connection (updateCells in ogario.v4.js):
             * moveCell() goes from where the cell is drawn now to the new position
             * over the animation time. Unit cells used to set only the target and
             * snap the size, and never set updateTime, so after their first
             * 80-120 ms they jumped to each packet (choppy at the server's tick rate,
             * and so was the camera while following the unit).
             */
            if (rawColor) cell._lmRawColor = rawColor;
            if (srvColor) cell._lmServerColor = srvColor;
            cell._lmRawX = rawX;
            cell._lmRawY = rawY;
            /* the speed, the motion to the new position, the packet time and the kind (the main
             * connection's step, cell-index.js lmCellObserve, #253 WE-01) */
            lmCellObserve(cell, x, y, size, this.time, isFood, isVirus, isEjected);
            cell.invisible = invisible;
            /* Liquid physics: the accepted position of a cell holding a slot, published only when the
             * update commits (liquidMotionStage; a look only, never thrown into the packet) */
            if (lqMt && cell._lmLq && !isFood) { try { legendmod.liquidMotionStage(lqMt, cell._lmLq, cell, x, y); } catch (eLqM) { } }
            /* the observation as this connection sent it (source, socket generation, raw id, raw
             * position) is set where the cell is made / updated above; reprojection and the food
             * checks use those, never the drawn (interpolated, mirrored or snapped) position.
             * Each pellet feeds the calibration anchors once. */
            if (isFood && !cell._lmAnchored) {
                /* its anchor (let go when the cell is reused, _lmFoodRelease) */
                cell._lmAnchored = this._lmAnchorPush(rawX, rawY, size, this.time, cell) || true;
            }
            if (isFood) {
                /* pellets do not move: drawn at the packet position by the food pass */
                cell.x = x;
                cell.y = y;
                cell.size = size;
            }
            /* one entry per pellet of all connections (ogario.v4.js lmFoodAdd) */
            if (isFood && !cell.removed) {
                /* only while this connection's transform is verified (lmFoodFrame adds its
                 * pellets when it becomes so) AND the connection is eligible for food
                 * contribution (MB-R22: a dead player's pellets are from before its death):
                 * the same rule lmFoodFrame stores in _lmFood.feed (_lmFoodFeeds) */
                var feedsNow = _lmFoodFeeds(this);
                if (cell._lmFoodEnt) lmFoodTouch(cell);
                else if (feedsNow) lmFoodAdd(cell);
                /* it feeds otherwise than the last frame saw and may change back before the next
                 * one (hidden tab, food hidden): the next frame looks at its pellets again (compared
                 * with the stored value's own rule: with _lmFeedOk alone a dead unit's every pellet
                 * dropped the entry and the next frame rescanned the whole connection) */
                if (feedsNow !== foodChk) {
                    foodChk = feedsNow;
                    if (typeof _lmFood !== 'undefined' && _lmFood.feed.has(this.number) && _lmFood.feed.get(this.number) !== feedsNow) _lmFood.feed.delete(this.number);
                }
            }

            // In multibox mode or for player cells, cells must NEVER be hidden
            if (this.player || cell.isPlayerCell || cell.isPlayerCellMulti) {
                cell.invisible = false;
            }
            /* Ownership can be adopted before this record's skin is applied.
             * Keep the actual server asset even while a profile overrides it;
             * an empty field clears it, an omitted field leaves it unchanged. */
            if (skin !== null) {
                if (cell._lmOwner === this && cell.isPlayerCell) {
                    cell._lmSrvSkin = skin;
                    var skinProfile = typeof profiles !== 'undefined' && profiles ? profiles[lmUnitProfileIdx(this)] : null;
                    if (!skinProfile || !skinProfile.skinURL) cell.skin = skin;
                } else {
                    if (this._lmServerType === 'expandingland') cell._lmSrvSkin = skin;
                    if (!cell._lmProfileSkin) cell.skin = skin;
                }
            }
            if (extendedFlags & 4) {
                accountID = view.readUInt32LE(offset);
                offset += 4;
                /* AP-05: the main connection's step (cell-index.js lmCellAccount, #253 WE-01) */
                lmCellAccount(cell, accountID, legendmod.fbOnline);
            }
            if (extendedFlags & 2) {
                cell.isFriend = isFriend;
            }
            /* Align spectator registration with main (skin-only flags & 4 and name/combined updates):
             * runs after all cell record fields are parsed, never on food/viruses/ejected mass or in :teams. */
            if (!isVirus && !isFood && !isEjected && (skin || (flags & 8)) && legendmod && legendmod.gameMode && legendmod.gameMode !== ":teams") {
                const regName = name || (cell._lmGen === this.connectionGeneration && (cell._lmSrvName || cell.targetNick)) || '';
                const regColor = color || (cell._lmGen === this.connectionGeneration && (cell._lmRawColor || cell.color)) || null;
                legendmod.vanillaskins(regName, skin, regColor);
            }
        }
        eatEventsLength = view.readUInt16LE(offset);
        offset += 2;
        for (length = 0; length < eatEventsLength; length++) {
            const goneRaw = view.readUInt32LE(offset);
            id = this.newID(goneRaw);
            offset += 4;
            cell = this._lmCellOf(ids, goneRaw, id);
            /* an own cell leaves this unit's index and playerCellIDs once (removeCell() then
             * finds it gone); an id still waiting for its record goes too */
            if (cell) {
                this._lmOwnDrop(cell);
                cell.removeCell();
                if (cell.isFood) this._lmFoodRelease(cell);
            } else this._lmOwnForget(id);
        }
        /* orientation and residual checks (each throttled; see the functions) */
        if (this.mapOffsetFixed && this._lmAnchors) {
            if (legendmod.ghostCellsTime && (!this._lmGhostPair || this._lmGhostPair[0] !== legendmod.ghostCellsTime)) this.detectOrientation();
            this._lmCalibrate(this.time);
        }
        /* a whole world update arrived (Full Map coverage reads it): when the socket delivered it
         * (a tile's waited in the tile queue: its age counts) and when it was applied (GQ-R02) */
        this._lmWorldApplyAt = performance.now();
        this._lmWorldAt = this._lmMsgRx || this._lmWorldApplyAt;
        /* this connection's own arrival gaps, at that receive time (#233 signal bars, proto-arena.js) */
        if (legendmod._lmWuGapStep) legendmod._lmWuGapStep(this, this._lmWorldAt);
        this._lmBadRun = 0;
        /* Liquid physics: this whole update's accepted motion and staged eats, when this connection, its
         * socket generation and its transform (after the calibration above) are the ones it opened with */
        if (lqOwns && legendmod._lmLqRt) {
            const _hasMok = typeof legendmod._lmLqRt.mok === 'number';
            try { legendmod.liquidMotionCommit(this.number, this.connectionGeneration || 0, this); } catch (eLqM) { if (_hasMok) legendmod._lmLqRt.mok = 0; }
            if (!_hasMok || (legendmod._lmLqRt.mok || 0) === lqMt) {
                if (typeof legendmod.liquidEatsCommit === 'function') { try { legendmod.liquidEatsCommit(); } catch (eLqE) { } }
            } else if (typeof legendmod.liquidEatsDrop === 'function') {
                try { legendmod.liquidEatsDrop(); } catch (eLqD) { }
            }
        }
        /* AUTH-3: a spectator's written state follows it (fresh, calibrated, arrived) */
        this._lmTileSync(this._lmWorldAt);
        /* the merge timing state of this unit's own cells: only an update applied whole (a
         * refused one returned false above); its own state apart from every other owner's */
        if (window.MergeTimerController && typeof window.MergeTimerController.onWorldCommit === 'function') window.MergeTimerController.onWorldCommit(this, this.getOwnPlayerCells(), mtPop);
        if (this.player && window._lmMobileBrowserFeedback) {
            if (mtPop) window._lmMobileBrowserFeedback('virus');
            if (mobileKill) window._lmMobileBrowserFeedback('kill');
        }
        if (tApply >= 0) { try { /** @type {LmClientProfiler} on: tApply was taken */ ((window.clientProfiler) as LmClientProfiler).net.apply(this, tApply); } catch (eN) { } }
        return true;
    }

    /** @param {LmWuBuffer} view @param {number} at @returns {string} */
    /* a record's 0-ended text at at, a character a byte (it takes its length + 1 bytes); PERF-06b: no
     * closure of updateCells (one kept the offset of its whole record walk in a context slot) */
    static _lmWuText(view: LmWuBuffer, at: number): string {
        let text = '';
        for (let c = view.readUInt8(at++); c !== 0; c = view.readUInt8(at++)) text += String.fromCharCode(c);
        return text;
    }

    /** @param {string} text @returns {string} */
    /* that text read as UTF-8, the text as it is when it is not UTF-8 (as the main parser's
     * _lmWuUtf8): ASCII text is its own reading, returned without the escape and
     * decodeURIComponent strings of every named record */
    static _lmWuUtf8(text: string): string {
        let i = 0;
        while (i < text.length && text.charCodeAt(i) < 128) i++;
        if (i === text.length) return text;
        try { return window.decodeURIComponent(escape(text)); } catch (e) { return text; }
    }

    /** @param {number} r @param {number} g @param {number} b @returns {string} */
    /* LM.rgb2Hex of colour bytes, kept in a direct-mapped table of 16384 (PERF-06b: a player's colour
     * comes with each of its records, two strings a record); made again for another LM.rgb2Hex */
    static _lmHex(r: number, g: number, b: number): string {
        const f: (r: number, g: number, b: number) => string = legendmod.rgb2Hex;
        let m = Spect._lmHexMemo;
        if (m === undefined || m.f !== f) m = Spect._lmHexMemo = { f: f, k: new Int32Array(16384).fill(-1), v: new Array<string>(16384).fill('') };
        const p = (r << 16) | (g << 8) | b, i = Math.imul(p, -1640531535) >>> 18;
        if (m.k[i] !== p) {
            m.v[i] = f.call(legendmod, r, g, b);
            m.k[i] = p;
        }
        return m.v[i];
    }

    /** @returns {'agar' | 'legacy' | 'garix'} */
    /* This connection's world update layout (a key of LM._lmWuLay): the main client's own choice
     * (garixUpdateCells, updateCells _lmWuLegacy) with this connection's integrity in place of the
     * main one's (as ws-client.js connectionIntegrity: Deltio counts as one without a socket flag).
     * Garix its own; protocol 6-10 records on imsolo, agar2 and private servers and without
     * integrity outside Expanding Land; else agar.io / Expanding Land. */
    _lmWuLayout(): 'agar' | 'legacy' | 'garix' {
        const t = this._lmServerType || (window.legendmod && window.legendmod.serverType);
        if (t === 'garix') return 'garix';
        if (t === 'imsolo' || t === 'agar2' || t === 'private') return 'legacy';
        return this.integrity || t === 'expandingland' || t === 'deltio' ? 'agar' : 'legacy';
    }

    /** @returns {boolean} */
    /* #116 A1: the delta-continuity rule below applies to a passive Full Map tile on the agar.io /
     * Expanding Land layout (the one this parser reads), not to a playing unit, an in-game
     * spectator or another layout */
    _lmTileDeltaRecoveryEnabled(): boolean {
        return this._lmPassiveView() && this._lmWuLayout() === 'agar' &&
            !!(this.integrity || (this._lmServerType || window.legendmod.serverType) === 'expandingland');
    }

    /** @returns {boolean} */
    /* #116 A2: this passive tile's socket is quarantined (_lmTQShut: the latch the tile queue's shed
     * rule and _lmQuarantineTileDelta set; resetConnectionState clears it with the socket): what it
     * still delivers follows a delta that was not applied, so nothing of it is applied and its
     * world is no evidence (_lmFresh, _lmFeedOk) until its close event flushes it */
    _lmTileQuarantined(): boolean {
        return this._lmPassiveView() && !!this.socket && this._lmTQShut === this.socket;
    }

    /** @returns {boolean} */
    /* a passive view held on a place (staticX / staticY): a Full Map tile or a follow view (#137 gap 2,
     * addFollowSpectator); never a player or the in-game spectator. Its messages wait in the tile
     * queue, a lost delta renews it, a settled camera stays fresh and it is 'moving' until it arrives */
    _lmPassiveView(): boolean {
        return this.player !== true && (this.tile != null || this._lmFollow !== undefined);
    }

    /** @param {string} reason @returns {boolean} quarantined (now or before) */
    /* #116 A1: a passive tile that lost a world delta (refused, undecodable, a fault while applied)
     * never goes on with that delta stream: world updates are deltas (a removal or an eat sent once),
     * and one lost left its cells in the world for good, while the next good update reset the run
     * of bad ones (the third in a row renewed it). The socket is latched at once (before the close,
     * the log or any callback) and closed; its close event (onclose) is the one owner of the flush,
     * the backoff (_openedAt 0: this renewal counts in the reconnect budget) and the reconnect. */
    _lmQuarantineTileDelta(reason: string): boolean {
        if (!this._lmTileDeltaRecoveryEnabled()) return false;
        const sock = this.socket;
        if (!sock) return false;
        if (this._lmTQShut === sock) return true;
        this._lmTQShut = sock;
        if (typeof lmFmFault === 'function') lmFmFault('delta-gap', this.number, this.connectionGeneration, 0, this._lmBadRun || 0, this._lmBadUpdates || 0, this._lmWorldStamp(), this._lmWorldApplyAt ? this._lmWorldApplyAt + Spect._lmWallOff() : 0);
        this._openedAt = 0;
        this._lmWorldAt = 0;
        console.warn('[SPECT] Full Map tile ' + this.tile + ': world delta lost (' + reason + '), its socket renewed (generation ' + this.connectionGeneration + ')');
        try {
            if (sock.readyState < 2) sock.close();
        } catch (e) {
            /* the latch stays; the guarded error path closes it */
            this.onerror(sock, this.connectionGeneration);
        }
        return true;
    }

    /* A world update that could not be used (cut short or malformed, or an opcode 255 block that
     * does not decode or decodes to nothing): counted (_lmBadUpdates, lmCounters invalidPackets,
     * as the main client's _lmWuIncomplete). On the agar.io / Expanding Land layout, the one this
     * parser reads, a passive Full Map tile is renewed at the first one (#116,
     * _lmQuarantineTileDelta), an in-game spectator at the third in a row (_lmBadRun): the server
     * sends only what is new or changed (a pellet once, when it comes into view), so a local flush
     * lost the food and still cells until they changed. Closed as a dropped socket closes: onclose
     * drops this generation's cells, counts the attempt (backoff, gives up after 8) and reconnects;
     * the login reply spectates and sets the tile target again. A playing unit keeps its socket and
     * world (it would lose its cells), its next whole update goes on. Other layouts (legacy, Garix)
     * renew nothing, as before NET-03: their whole packets this parser cannot read are refused too,
     * and a renewal would not change that; nor does Deltio without the integrity of the connection
     * (walked in the agar.io layout, renewed as before: never). */
    /** @param {string} [reason] */
    _lmBadWorldUpdate(reason: string = 'invalid world delta') {
        this._lmBadUpdates = (this._lmBadUpdates || 0) + 1;
        window.lmCounters && window.lmCounters.inc('invalidPackets');
        if (this._lmWuLayout() !== 'agar' || !(this.integrity || (this._lmServerType || window.legendmod.serverType) === 'expandingland')) return;
        this._lmBadRun = (this._lmBadRun || 0) + 1;
        if (this._lmQuarantineTileDelta(reason)) return;
        const s = this.socket;
        if (this._lmBadRun === 3 && !this.player && s && !(s.readyState > 1)) {
            /* every renewal counts: no reset of the budget for a socket open > 60 s, so a
             * server sending garbage after a minute backs off and gives up too */
            this._openedAt = 0;
            try { s.close(); } catch (e) { }
        }
    }

    _lmFocusWithOwnCells(): void {
        /* 1: this spawn takes the focus; 2: it takes it because the player in focus is dead */
        var _lmFocusNow = 0;
        var _lmCur = typeof lmMbFocused === 'function' ? lmMbFocused() : (window.multiboxPlayerEnabled ? null : legendmod);
        var _lmSwitchOn = typeof lmMbSwitchOnDeath !== 'function' || lmMbSwitchOnDeath();
        /* a focus due because the player in focus is not alive never takes it over a choice
         * that still waits (another unit chosen, or the dead player in focus chosen and spawning
         * again: lmMbAutoFocusOk); a background reconnect + spawn took it from that choice */
        /** @param {Spect} u @returns {boolean} */
        var _lmAutoOk = function (u: Spect): boolean { return typeof lmMbAutoFocusOk !== 'function' || lmMbAutoFocusOk(u); };
        if (!this.openSecond && !(typeof this._lmSpawnHold === 'function' && this._lmSpawnHold(Date.now()))) {
            this.openSecond = true;
            /* first spawn of this unit, a spawn the player asked for (Tab), or the player you
             * control is not alive (the main cell dead, or the unit you control) with
             * "Auto-switch focus after death" on: focus it. A background reconnect +
             * auto-respawn used to take the focus mid-fight and freeze the main cell, or
             * another living unit's. Not the first spawn either once the player chose another
             * player after this unit was made (_lmFocusClaimed, application._lmMbFocus; set
             * from the start for an extra player of mbAddPlayer): that spawn may wait up to 3 s
             * (_lmSpawnHold) and undid the choice. With the setting off a dead player in focus
             * keeps it: the player chooses the next one himself. */
            _lmFocusNow = (!this._lmSpawnedOnce && !this._lmFocusClaimed) || this._lmFocusOnSpawn || _lmCur === this ? 1 :
                !lmMbAlive(_lmCur) && _lmSwitchOn && _lmAutoOk(this) ? 2 : 0;
            /* the hold ran out without a verified place on the map: that is no proof of the
             * orientation, so the focus does not move to it yet (the camera would show it at a
             * mirrored place); it waits for the place (_lmFocusWait), the player in control
             * stays so, and so does the death menu's latch. Already the player in focus:
             * nothing moves. */
            this._lmFocusWait = 0;
            if (_lmFocusNow && _lmCur !== this && typeof this.transformReady === 'function' && !this.transformReady()) {
                this._lmFocusWait = _lmFocusNow;
                _lmFocusNow = 0;
            }
            this._lmSpawnedOnce = true;
            this._lmFocusClaimed = false;
            this._lmFocusOnSpawn = false;
        } else if (this._lmFocusWait && this.openSecond && typeof this.transformReady === 'function' && this.transformReady()) {
            /* its place is known now: the focus it was due, unless the player chose another
             * player meanwhile (application._lmMbFocus cleared the wait) or, due because the
             * player in focus was dead, that one lives again */
            _lmFocusNow = this._lmFocusWait === 1 || (!lmMbAlive(_lmCur) && _lmSwitchOn && _lmAutoOk(this)) ? 1 : 0;
            this._lmFocusWait = 0;
        }
        if (_lmFocusNow) {
            /* this object (sp): a late call of a unit gone, its number given to a new one,
             * takes nothing (lmSetMbUnit, through the selection operation) */
            this._lmFocusTo(this, 'later');
            /* the choice it waited for is done */
            if (window.multiboxPlayerEnabled === this.number) this._lmWantFocusAt = 0;
            /* The death menu's latch (terminate: the last player died; a dead unit chosen while
             * nothing lives: the switch keys, lmMbDeathMenuDue) is taken only by the spawn that
             * resumes the control: this object is the player in focus now. A spawn in the
             * background (another unit chosen, "Auto-switch focus after death" off), one whose
             * focus waits for its place (_lmFocusWait) or a call lmSetMbUnit refused (a unit
             * gone, its number given to a new one) leaves it to the unit that does: taken by
             * them it was gone when the unit chosen spawned, and the menu stayed over it. Only
             * the first such spawn after that death, not long after (the player may have gone
             * on with the menu). */
            if ((typeof lmMbFocused === 'function' ? lmMbFocused() === this : window.multiboxPlayerEnabled === this.number) && window._lmMbDeathMenuAt) {
                var _lmDeathMenu = Date.now() - window._lmMbDeathMenuAt < LM_MB_DEATH_MENU_MS;
                if (window.lmMbPlayers) window.lmMbPlayers.setDeathMenuAt(0);
                /* the death menu stayed up over the unit now played; not a menu the player
                 * opened (Esc clears the latch) or is using (typing a nick, server list) */
                var _lmAe = typeof document !== 'undefined' && document ? document.activeElement : null;
                if (!legendmod.play && _lmDeathMenu && !(_lmAe && _lmAe.closest && _lmAe.closest('#overlays, .ogario-menu, #helloContainer')) &&
                    typeof application !== 'undefined' && application && typeof application.hideMenu === 'function') {
                    /* hideMenu also drops the auto-respawn's put-off showMenu: it does not bring it back over the unit */
                    application.hideMenu();
                }
            }
        }
    }

    _lmReadyFocusDue(): boolean {
        return this.player === true &&
            this.active === true &&
            (
                !!(this.openSecond && this._lmFocusWait) ||
                !!(!this.openSecond && this._lmSpawnSeenAt)
            );
    }

    _lmScheduleReadyFocus(): void {
        if (!this._lmReadyFocusDue() || (typeof this.transformReady === 'function' && !this.transformReady())) return;
        if (this._lmReadyFocusToken) return;

        const reg = typeof lmMbPlayers !== 'undefined' && lmMbPlayers ? lmMbPlayers : null;
        const sock = this.socket;
        if (!reg || !sock || !this.isSocketOpen() || typeof lmMbUnitValid !== 'function' || !lmMbUnitValid(this)) return;

        const token = {};
        const gen = this.connectionGeneration;
        const life = this._lmLife;
        const epoch = this.slotEpoch;
        const selection = reg.selectCount;
        const focus = reg.focusSeq;
        const mode = this.openSecond ? this._lmFocusWait : 0;
        const heldSpawn = !this.openSecond;
        const want = this._lmWantFocusAt;
        const seen = this._lmSpawnSeenAt;

        this._lmReadyFocusToken = token;

        queueMicrotask(() => {
            if (this._lmReadyFocusToken !== token) return;
            this._lmReadyFocusToken = null;

            if (
                (typeof lmMbPlayers !== 'undefined' && lmMbPlayers ? lmMbPlayers : null) !== reg ||
                reg.selectCount !== selection ||
                reg.focusSeq !== focus ||
                this.socket !== sock ||
                this.connectionGeneration !== gen ||
                this._lmLife !== life ||
                this.slotEpoch !== epoch ||
                this._lmWantFocusAt !== want ||
                !this.isSocketOpen() ||
                typeof lmMbUnitValid !== 'function' ||
                !lmMbUnitValid(this) ||
                !this._lmReadyFocusDue() ||
                (typeof this.transformReady === 'function' && !this.transformReady())
            ) return;

            if (heldSpawn) {
                if (this.openSecond || this._lmSpawnSeenAt !== seen) return;
            } else {
                if (!this.openSecond || this._lmFocusWait !== mode) return;
            }

            if (typeof this._lmCentreOk === 'function' && !this._lmCentreOk()) return;
            const own = this.getOwnPlayerCells();
            if (!own.some(c => c && !c.removed &&
                c._lmGen === gen &&
                Number.isFinite(c.x) && Number.isFinite(c.y) &&
                Number.isFinite(c.size) && c.size > 0 &&
                Number.isFinite(c.targetSize) && c.targetSize > 0)) return;

            this._lmFocusWithOwnCells();
        });
    }

    beforecalculation() {
        if (!this.player) return;
        const ownCells = this.getOwnPlayerCells();
        /* a life that ended while its spawn waited (_lmSpawnHold): the next one waits anew */
        if (!ownCells.length && !this.openSecond) this._lmSpawnSeenAt = 0;
        if (ownCells.length) {
            this._lmFocusWithOwnCells();
        } else if (window.multiboxPlayerEnabled === this.number &&
            /* its focus choice's grace (lmMbWantGrace, #266 FX-MB-09) */
            !(this._lmWantFocusAt && lmMbWantGrace(this)) &&
            /* MB-H1: alive in a world reset of this socket (RESET_WAIT, _lmWorldReset): its cells
             * come back or _lmOwnLost ends the life; the focus stays (it went to the fallback for good) */
            !(this.active === true && this._lmResetGen && this._lmResetGen === this.connectionGeneration)) {
            let nextUnit = 0;
            if (typeof lmMbFallbackUnit === 'function') nextUnit = lmMbFallbackUnit(this, 'lost');
            else {
                for (let i = 0; i < spects.length; i++) {
                    if (spects[i] && spects[i] !== this && lmMbAlive(spects[i])) {
                        nextUnit = spects[i].number;
                        break;
                    }
                }
            }
            this._lmFocusTo(nextUnit, 'lost');
        }
        /* also without own cells: its numbers are 0 then (kept the last cells' until terminate) */
        this.calculatePlayerMassAndPosition(ownCells);
    }

    /** @param {number} now @returns {boolean} */
    /* The first spawn of a life (its focus, the death menu it hides) waits while the unit has no
     * place on this map yet (transformReady: orientation not verified, the camera would show it
     * at a mirrored place), at most LM_MB_SPAWN_HOLD_MS from its first own cell. Then the spawn
     * goes on unverified, but the focus it is due waits until its place is known (beforecalculation,
     * _lmFocusWait): the player in control keeps it, the camera stays on the placed players and the
     * unit holds. */
    _lmSpawnHold(now: number): boolean {
        if (this.transformReady()) {
            this._lmSpawnSeenAt = 0;
            return false;
        }
        if (!this._lmSpawnSeenAt) this._lmSpawnSeenAt = now;
        if (now - this._lmSpawnSeenAt < LM_MB_SPAWN_HOLD_MS) return true;
        this._lmSpawnSeenAt = 0;
        return false;
    }

    /* own cells (getOwnPlayerCells; _lmOwnsId .. recalculatePlayerMass): spect/unit-own.js (ARCH-A11) */

    /** @type {number[]} the cell ids the server gave it on this socket */
    /* The cell ids the server gave this unit (opcode 32) on this socket: playerCellIDs, with
     * _lmOwnIds as its lookup. A new list (a new socket, a death, a flush) replaces both. */
    get playerCellIDs() {
        return this._lmOwnIdList;
    }
    set playerCellIDs(list: number[]) {
        this._lmOwnIdList = list;
        const ids = this._lmOwnIds || (this._lmOwnIds = new Set());
        ids.clear();
        for (let i = 0; list && i < list.length; i++) ids.add(list[i]);
    }
}

/* Full Map tile renewal (Spect._lmTileTick, _lmRenewOk, _lmTileGroupNow); members of Spect, no
 * new globals. A tile stalled this long is renewed (10 s, as before). The group health is
 * computed once per tick round: the tile senders tick every 100 ms (startStaticPositionController).
 * Silence is LM_TILE_STALE_MS (3 s) without a valid packet, against world updates about every
 * 40 ms and a camera at least once a second (LM_CAM_FRESH_MS). A correlated delay holds the
 * renewals one renewal period more (a short outage or a resumed page gets 20 s instead of 10
 * before its first renewal; the queued packets of a resumed page are handled right away). Every
 * stall renewal of the grid, silent or not (#125 NET-07), is one tile per second: onclose's first
 * backoff step and the tile sender's settled refresh (LM_TILE_REFRESH_MS), so 15 tiles are renewed
 * over about 15 s instead of in one burst. */
Spect.LM_TILE_RENEW_MS = 10000;
Spect.LM_TILE_WORLD_GRACE_MS = 15000;
Spect.LM_TILE_GROUP_TICK_MS = 100;
Spect.LM_TILE_GROUP_HOLD_MS = 10000;
Spect.LM_TILE_RENEW_GAP_MS = 1000;
/* a unit's or spectator's quiet retry while the device is offline (Spect._lmOffline, onclose): not
 * counted; 'online' reconnects at once (Spect._lmNetworkBack) */
Spect.LM_NET_OFFLINE_RETRY_MS = 15000;
/* a Full Map tile's 15 s calibration watch: the gap between two slots (_lmCalibrate) */
Spect._lmCalibSlot = 60;
/* the group health of the last round (Spect._lmTileGroupNow; lmFullMapHealth().group) and its
 * scope (ws, seq, grid: Spect._lmTileGroupScope) */
/** @type {LmTileGroup} */
Spect._lmTileGroup = { ws: '', seq: 0, grid: 0, at: 0, eligible: 0, silent: 0, stalled: 0, mainSilent: false, gap: false, correlated: false, since: 0, holdAt: 0, renewAt: 0 };
/* the Full Map grid: raised when its first tile opens with no other tile open (addFullSpectator):
 * Full Map on, back on after off, a grid opened again after it was closed (server change, Teams,
 * private server, crowd, replay / Practice) */
Spect._lmGridEpoch = 0;
/* The Full Map tile queue (Spect#_lmTQPut, Spect._lmTQRun). LM_TILE_Q_MS: the time of one slice
 * (0: off, each tile message handled in its own socket event as before); LM_TILE_Q_LAG_MS: a message
 * that waited this long is handled in the current slice, while the slice is under LM_TILE_Q_HARD_MS
 * (GQ-R01: half a 60 Hz frame, so a backlog is worked off at most 8 ms per task, the input and the
 * frame between); LM_TILE_Q_SHED_MS: a message waited this long, the queue renews a tile
 * (_lmTQShed; it is the age at which a source stops being drawn, LM_MB_STALL_MS: its view is of no
 * use by then); LM_TILE_Q_MAX: messages queued that renew a tile at once (the memory backstop);
 * LM_TILE_Q_MAX_BYTES: payload bytes queued that do the same (#125 NET-06; 32 MiB, the largest of the
 * candidates 8 / 16 / 32 MiB until measured packet sizes say otherwise).
 * _lmTQ: the queue (5 entries per message: unit, socket, generation, event, performance.now() when
 * queued), the MessageChannel and, for the debug console, n queued, slices, late (handled past the
 * slice time), dropped (their socket gone), shed (not handled: their tile renewed), renewed (tiles),
 * shedAt (performance.now() of the last renewal), lagMax (ms), bytes / peakBytes (the queued
 * events' data.byteLength now and at most since the page loaded: _lmTQSize). */
Spect.LM_TILE_Q_MS = 2;
Spect.LM_TILE_Q_LAG_MS = 80;
Spect.LM_TILE_Q_HARD_MS = 8;
Spect.LM_TILE_Q_SHED_MS = 1000;
Spect.LM_TILE_Q_MAX = 1500;
Spect.LM_TILE_Q_MAX_BYTES = 32 * 1024 * 1024;
/** @type {LmTileQueue} */
Spect._lmTQ = { q: [], head: 0, port: null, rx: null, posted: false, n: 0, slices: 0, late: 0, dropped: 0, shed: 0, renewed: 0, shedAt: 0, lagMax: 0, bytes: 0, peakBytes: 0 };
/* A spectator's (Full Map tile, in-game spectator) _lmTileState transitions, rows [from, why, to] as
 * ws-client _lmConnTable ('*': any state, 'none' the unset one; '~': any of connecting / stalled /
 * calibrating / moving / live). A step from a state to itself is always legal. The one writer is
 * Spect#_lmTileTo:
 *   none      new (constructor)                                   connecting
 *   *         connect (connect: a reconnect, lmFullMapRetry, the 3-min retry)   connecting
 *   ~         view (_lmTileStateNow, the state read live)         ~
 *   ~         retries over (onclose, 8 reconnects failed)         failed
 *   ~         stop (_lmSpectStop: 114 not served, 85 captcha)     refused / captcha
 * failed / refused / captcha leave only by connect. _lmTileIllegal: the illegal steps counted
 * (_lmTileIllegalLast the last one), _lmTileWarned: the pairs warned. */
/** @type {LmTileRow[]} */
Spect._lmTileTable = [
    ['none', 'new', 'connecting'], ['*', 'connect', 'connecting'], ['~', 'view', '~'],
    ['~', 'retries over', 'failed'], ['~', 'stop', 'refused'], ['~', 'stop', 'captcha']
];
Spect._lmTileIllegal = 0;
Spect._lmTileIllegalLast = '';
/** @type {Record<string, boolean>} */
Spect._lmTileWarned = {};

/* window.sendAction: its one definition is profiler.js's guarded forward to LM.sendAction (#266 FX-WORLD-29) */

/* Loaded after this file and its unit-*.js members (engine/spect/): the multibox login helpers (mb-login.js:
 * lmMbLoginReq, lmMbLoginDone, lmMbLoginCancelled, MultiTokenReady), then the unit factories
 * (factories.js: addBox, addSpectator, lmFullMapTilePlan, addFullSpectator) and the Full Map health
 * (fullmap-health.js: lmFullMapHealth, lmFullMapRetry). None of them exists before Spect and its
 * static state above, so a unit or tile can be made only once they are complete. */
