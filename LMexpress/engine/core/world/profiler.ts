// @ts-check
/* profiler.js — Online auto-reconnect, fingerprint, clientProfiler, _lmG2Tag, and pickPlayerCellBySize.
 * Extracted from LMexpress/engine/ogario.v4.js (L60675-L60984).
 */
(function () {
    var LM = window.legendmod;
    var application = window.application;
    /* Network back while an auto-reconnect is waiting: connect now instead of
     * sitting out the backoff; after the retries gave up, reopen that server
     * (still the current one). Each source through its own owner, generation and
     * budget; an open or connecting socket and a source the player closed are left
     * alone, and a fault of one does not stop the others (LM-R01):
     * - a private server: the one reopen (ws-client.js _lmReopenLost), which Play
     *   after the give-up uses too;
     * - P1 on agar.io: the same arena (master-client.js _lmNetworkBack);
     * - the multibox units and the spectators (Full Map tiles): their own reconnect,
     *   the tiles spaced (spect.js Spect._lmNetworkBack). */
    function networkBack() {
        try { LM._lmReopenLost(); } catch (e) { console.error('[LM] network back (main connection):', e); }
        try {
            if (window.master && typeof window.master._lmNetworkBack === 'function') window.master._lmNetworkBack();
        } catch (e) { console.error('[LM] network back (agar.io reconnect):', e); }
        try {
            if (typeof Spect === 'function' && typeof Spect._lmNetworkBack === 'function') Spect._lmNetworkBack();
        } catch (e) { console.error('[LM] network back (multibox units, spectators):', e); }
    }
    window.addEventListener('online', networkBack);
    /* A mobile handover may keep navigator.onLine true throughout. Treat a
     * reported transport/type change as a recovery hint, not as a reason to
     * close healthy sockets. The same owners above decide whether to reconnect.
     * No additional polling, heartbeats, requests or reconnect loop. */
    if (typeof navigator !== 'undefined') {
        var connection = (navigator as Navigator & { connection?: EventTarget & { type?: string; effectiveType?: string } }).connection;
        if (connection && typeof connection.addEventListener === 'function') {
            var networkKind = function () { return connection ? connection.type || connection.effectiveType || '' : ''; };
            var previousKind = networkKind(), lastHint = 0;
            connection.addEventListener('change', function () {
                var kind = networkKind();
                if (kind === previousKind) return;
                previousKind = kind;
                if (!kind || kind === 'none' || !window.LM_IS_MOBILE || document.hidden || !navigator.onLine) return;
                var now = Date.now();
                if (now - lastHint < 1000) return;
                lastHint = now;
                networkBack();
            });
        }
    }
    /* Protocol inventory (developer tool, off unless window._lmProtocolAuditEnabled = true in the
     * console): which raw opcodes and protobuf (102) types an official agar.io server really
     * sends, per game mode, with min/max size; the last byte of each opcode-69 ghost record
     * and the u16 after the opcode-54 header as value counts. Counts only: no payloads, names,
     * ids, tokens or coordinates. Read with lmProtocolAudit.report(), clear with .reset().
     * AP-23: layers 'raw' (opcode), 'sub' (inner opcode of a compressed 255 block), 'out'
     * (first byte of each message that went out) and 'proto' (102 type, size unknown: min/max
     * null); each row per connection role (main, multibox unit, spectator: a Spect has a
     * boolean .player, the main LM none). protoFields() adds a per-type presence mask of the
     * decoded message's own fields and list lengths of arena state 61 and party 63/64. Every
     * table is bounded; nothing is copied, kept or decoded again.
     * Idea 10 (research, the same opt-in): breakdown, per 102 type x connection role x game mode
     * (a fixed list, the rest 'other'), of how often each field of the type was present
     * (hasOwnProperty: a protobuf default is no observed field) and of the own-field shapes of
     * the records in its lists; and research: the opcode-69 record's last byte per role x playing
     * x mode, against a geometric proxy (ownOverlap: does the ghost's point lie inside one of the
     * main player's own cells at their time-aligned server position; see ownGhost: an overlap,
     * never the ghost's owner, found without the byte or the rank) and per rank slot (bit counts,
     * the change of each bit from the same source's previous list at the same slot: a list slot,
     * not the same physical ghost, whose ghost may differ from one list to the next); the raw
     * opcode-54 header against the board's length, own row and flag-16 friends and against the
     * same source's previous header (a sequence?). Not established and not implemented (they need
     * independent evidence first): the byte against verified viewport visibility, against an
     * independently complete piece count, or the same physical ghost across sockets; the byte
     * and the rank are never ground truth of ownership. A unit or spectator counts only on a
     * socket of the main connection's official arena (integrity, same ws, not closed). reset()
     * starts a new session (epoch): an inflation begun before it is dropped (counted,
     * staleAsync). Counts only, no meaning assumed. */
    window.lmProtocolAudit = (function () {
        var ROLES = ['main', 'unit', 'spect'], LAYERS = ['raw', 'proto', 'sub', 'out'];
        var modes = /** @type {Map<string, Map<number, LmAuditRow>>} */ ((new Map()) as Map<string, Map<number, LmAuditRow>>), nRows = 0, overflow = 0, ghostByte = /** @type {Uint32Array | null} */ ((null) as Uint32Array | null), lb54 = /** @type {Map<number, number>} */ ((new Map()) as Map<number, number>);
        var roleCount = new Uint32Array(3 * 8);
        var ptypes = /** @type {Map<number, LmAuditProtoType>} */ ((new Map()) as Map<number, LmAuditProtoType>), pOverflow = 0;
        var SHAPES = ['61.appeared', '61.changed', '61.disappeared', '61.died', '63.partyCells', '63.totalPartyMembersInArena', '64.partyLeaderboardEntries'];
        /** @type {Float64Array | null} */
        var shape: Float64Array | null = null;
        var hasOwn = Object.prototype.hasOwnProperty;
        /* Idea 10: the session (reset() steps it) and what it dropped of an earlier one */
        var epoch = 0, stale = 0;
        var MODES = [':ffa', ':teams', ':experimental', ':party', ':battleroyale'], NM = MODES.length + 1;
        /* breakdown rows (type x role x mode), at most BD_MAX in all; per row at most LS_MAX list
         * fields of at most LS_NAMES record field names and LS_MASKS shapes, REC_MAX records read */
        var BD_MAX = 192, LS_MAX = 4, LS_NAMES = 16, LS_MASKS = 16, REC_MAX = 32;
        var bd = /** @type {Map<number, LmAuditBdRow>} */ ((new Map()) as Map<number, LmAuditBdRow>), bdOverflow = 0;
        /* 69: per context (role, playing, mode), overlap class (ownGhost) and rank slot: samples +
         * 8 bit counts. Overlap classes, geometry only (report: ghost69.ownOverlap; until
         * 2026-11-30 ghost69.owner with self / other, read by nothing but its test) */
        var RANKS = 16, OVERLAP = ['overlapOwn', 'noOverlap', 'notPlaying', 'unknown'];
        /* an own cell's last server position counts for a ghost list only when received within
         * ALIGN_MS before it (about 5 server ticks; same Date.now() clock); older, it may have moved,
         * and a time after the list's arrival (a clock step) is not aligned either */
        var ALIGN_MS = 200;
        var gx = /** @type {LmAuditGhostTables | null} */ ((null) as LmAuditGhostTables | null), states = /** @type {WeakMap<LmAuditSource, LmAuditSourceState> | null} */ ((null) as WeakMap<LmAuditSource, LmAuditSourceState> | null);
        /* 54: per role LB_W counters (see lb54Board) */
        var DELTA = ['0', '+1', '+2..8', '+9..255', '+256..', '-1', '-2..255', '-256..', 'wrap'], LB_W = 11 + DELTA.length, lbr = /** @type {Uint32Array | null} */ ((null) as Uint32Array | null);
        /** @param {string} m the game mode (any other: 'other') */
        function modeIdx(m: string | undefined) { var i = m === undefined ? -1 : MODES.indexOf(m); return i < 0 ? NM - 1 : i; }
        /* the source's own official context: the main connection itself, or a unit / spectator
         * socket opened on the main connection's current official arena */
        /** @param {LmAuditSource} lm @param {number} role */
        function sourceOk(lm: LmAuditSource, role: number) {
            if (!role) return official(lm);
            var main = window.legendmod;
            return !!main && official(main) && lm.integrity === true && !lm.closedByUser &&
                typeof lm.ws === 'string' && lm.ws === main.ws;
        }
        /* per source (connection object), its current socket only */
        /** @param {LmAuditSource} lm @param {number} role @returns {LmAuditSourceState} */
        function stateOf(lm: LmAuditSource, role: number): LmAuditSourceState {
            var conn = role ? lm.connectionGeneration : lm._connectSeq, m = states || (states = new WeakMap()), st = m.get(lm);
            if (!st || st.conn !== conn) {
                m.set(lm, st = { conn: conn, list: 0, prev: new Int16Array(RANKS).fill(-1), prevList: new Int32Array(RANKS), lb: -1 });
            }
            return st;
        }
        /** @param {Uint32Array} a @param {number} o @param {number} v */
        function bitsAdd(a: Uint32Array, o: number, v: number) {
            a[o]++;
            for (var b = 0; b < 8; b++) if (v & (1 << b)) a[o + 1 + b]++;
        }
        /** @param {Uint32Array} a @param {number} o @returns {LmAuditBits} */
        function bitsOut(a: Uint32Array, o: number): LmAuditBits { return { count: a[o], bits: Array.prototype.slice.call(a, o + 1, o + 9) }; }
        /* the overlap class (OVERLAP index) of a decoded ghost against the main player's own cells
         * at now, the ghost list's arrival. Geometry, a proxy, never identity: an overlapping ghost
         * can be another player's over or under an own cell, or one piece of several. Each own cell
         * by its last server position (targetX / targetY / targetSize, received at updateTime; not
         * the drawn interpolation, a mix of two times); one frame: the cell update and the ghost
         * list are both translated by the map vector at their arrival, so a cell received more
         * than ALIGN_MS before now, or after it (or without a time or server position), is not
         * aligned.
         * 0 overlapOwn: inside an aligned cell; 1 noOverlap: every live own cell aligned, none
         * contains it; 3 unknown: no place, or no overlap while a cell was not aligned (it may
         * have covered the ghost). */
        /** @param {ArrayLike<LmCell | null | undefined>} cells @param {LmAuditGhostPoint | null | undefined} g @param {number} now @returns {number} */
        function ownGhost(cells: ArrayLike<LmCell | null | undefined>, g: LmAuditGhostPoint | null | undefined, now: number): number {
            if (!g || !Number.isFinite(g.x) || !Number.isFinite(g.y)) return 3;
            var misaligned = false;
            for (var i = 0; i < cells.length; i++) {
                var c = cells[i];
                if (!c || c.removed || c.targetSize <= 0) continue; /* gone, or shrunk away */
                var t = c.updateTime, age = now - Number(t), dx = g.x - c.targetX, dy = g.y - c.targetY;
                /* directional: received before the list, at most ALIGN_MS; a later (future) time is not aligned */
                if (!Number.isFinite(t) || t! <= 0 || age < 0 || age > ALIGN_MS || !Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(c.targetSize)) { misaligned = true; continue; }
                if (dx * dx + dy * dy <= c.targetSize * c.targetSize) return 0;
            }
            return misaligned ? 3 : 1;
        }
        /** @param {Uint32Array} a @param {number} o @param {number} x @param {number} y */
        function cmp3(a: Uint32Array, o: number, x: number, y: number) { a[o + (x === y ? 0 : x < y ? 1 : 2)]++; }
        /* DELTA index of header v after prev (wrap: from the top 256 values to the lowest 256) */
        /** @param {number} prev @param {number} v */
        function deltaIdx(prev: number, v: number) {
            var d = v - prev;
            if (prev >= 0xff00 && v <= 0xff) return 8;
            return d === 0 ? 0 : d === 1 ? 1 : d > 1 && d <= 8 ? 2 : d > 8 && d <= 255 ? 3 : d > 255 ? 4 : d === -1 ? 5 : d >= -255 ? 6 : 7;
        }
        /* one decoded message of type (its table t, presence mask, own fields in src) in its row */
        /** @param {LmAuditSource} lm @param {number} role @param {number} type @param {number} mask @param {LmAuditMsg} src */
        function bdAdd(lm: LmAuditSource, role: number, type: number, mask: number, src: LmAuditMsg) {
            var main = role ? window.legendmod : lm, mi = modeIdx(main.gameMode), key = type * 32 + role * 8 + mi, r = bd.get(key), k;
            if (!r) {
                if (bd.size >= BD_MAX) { bdOverflow++; return; }
                bd.set(key, r = { type: type, role: role, mode: mi, count: 0, present: new Uint32Array(31), lists: null, lostLists: 0 });
            }
            r.count++;
            for (var b = 0; b < 31; b++) if (mask & (1 << b)) r.present[b]++;
            for (k in src) {
                if (!hasOwn.call(src, k)) continue;
                var a = src[k];
                if (!Array.isArray(a) || !a.length) continue;
                var ls = r.lists && r.lists.get(k);
                if (!ls) {
                    if ((r.lists || (r.lists = new Map())).size >= LS_MAX) { r.lostLists++; continue; }
                    r.lists.set(k, ls = { records: 0, unread: 0, names: new Map(), masks: new Map(), lostNames: 0, lostMasks: 0 });
                }
                var n = a.length < REC_MAX ? a.length : REC_MAX;
                ls.unread += a.length - n;
                for (var i = 0; i < n; i++) {
                    var rec: unknown = a[i], rm = 0, q;
                    if (!rec || typeof rec !== 'object') continue;
                    ls.records++;
                    for (q in rec) {
                        if (!hasOwn.call(rec, q)) continue;
                        var qb = ls.names.get(q);
                        if (qb === undefined) {
                            if (ls.names.size >= LS_NAMES) { ls.lostNames++; continue; }
                            ls.names.set(q, qb = ls.names.size);
                        }
                        rm |= 1 << qb;
                    }
                    if (ls.masks.has(rm) || ls.masks.size < LS_MASKS) ls.masks.set(rm, (ls.masks.get(rm) || 0) + 1);
                    else ls.lostMasks++;
                }
            }
        }
        /** @param {Map<string, number>} map @returns {string[]} */
        function namesOf(map: Map<string, number>): string[] { var names = /** @type {string[]} */ (([]) as string[]); map.forEach(function (b, name) { names[b] = name; }); return names; }
        /** @param {Map<number, number>} map @param {string[]} names @returns {LmAuditMaskCount[]} */
        function masksOut(map: Map<number, number>, names: string[]): LmAuditMaskCount[] {
            var out = /** @type {LmAuditMaskCount[]} */ (([]) as LmAuditMaskCount[]);
            map.forEach(function (c, mask) { out.push({ fields: names.filter(function (_n, b) { return mask & (1 << b); }), count: c }); });
            return out.sort(function (a, b) { return b.count - a.count; });
        }
        /** @param {LmAuditSource | null | undefined} lm */
        function official(lm: LmAuditSource | null | undefined) {
            return !!lm && lm.serverType === 'agario' && !lm.isLegendWorld &&
                !(typeof lmIsReplayConn === 'function' ? lmIsReplayConn(lm) : String(lm.ws || '').indexOf('replay') !== -1);
        }
        /* 0 main, 1 multibox unit, 2 spectator: no allocation */
        /** @param {LmAuditSource} lm */
        function roleOf(lm: LmAuditSource) { return lm.player === true ? 1 : lm.player === false ? 2 : 0; }
        /** @param {number} i the SHAPES index @param {number} v a length (not >= 0: none) */
        function shapeAdd(i: number, v: number) {
            if (!(v >= 0)) return;
            var s = (shape || (shape = new Float64Array(SHAPES.length * 3))), o = i * 3;
            if (!s[o] || v < s[o + 1]) s[o + 1] = v;
            if (!s[o] || v > s[o + 2]) s[o + 2] = v;
            s[o]++;
        }
        /** @param {LmAuditLen} a @returns {number} */
        function len(a: LmAuditLen): number { return a && typeof a.length === 'number' ? a.length : -1; }
        /** @type {LmProtocolAudit} */
        var api: LmProtocolAudit = {
            /* ep: the session an asynchronous result began in (undefined: now), as protoFields */
            add: function (lm, layer, op, size, ep) {
                if (!window._lmProtocolAuditEnabled || !lm) return;
                if (ep !== undefined && ep !== epoch) return;
                var role = roleOf(lm), main = role ? window.legendmod : lm;
                if (!official(main)) return;
                var li = LAYERS.indexOf(layer);
                if (li < 0) { if (LAYERS.length >= 8) { overflow++; return; } li = LAYERS.push(layer) - 1; }
                roleCount[role * 8 + li]++;
                var mode = main.gameMode || '?', m = modes.get(mode), key = (role * 8 + li) * 65536 + (op & 0xffff);
                var r = m && m.get(key);
                if (!r) {
                    if (nRows >= 512) { overflow++; return; }
                    if (!m) modes.set(mode, m = new Map());
                    var sized = li !== 1;
                    m.set(key, r = { mode: mode, role: ROLES[role], layer: layer, op: op, count: 0, min: sized ? size : null, max: sized ? size : null });
                    nRows++;
                }
                r.count++;
                if (r.min !== null) {
                    if (size < r.min) r.min = size;
                    /* max is null only with min (a 'proto' row) */
                    if (size > /** @type {number} */ ((r.max) as number)) r.max = size;
                }
            },
            /* ws-client sendMessage, after a message went out: key is the client key it was
             * enciphered with in place (0 when not), so the plaintext opcode is the first byte
             * XOR the key's low byte (shiftMessage: byte i ^ key >>> i % 4 * 8) */
            sent: function (lm, message, key) {
                var n = message && message.byteLength;
                if (!window._lmProtocolAuditEnabled || !(n > 0) || !message.buffer) return;
                var b = typeof message.getUint8 === 'function' ? message.getUint8(0) : new Uint8Array(message.buffer, message.byteOffset || 0, 1)[0];
                api.add(lm, 'out', (b ^ key) & 255, n);
            },
            protoFields: function (lm, type, msg, ep) {
                if (!window._lmProtocolAuditEnabled || !lm || !msg || !Number.isInteger(type)) return;
                /* begun in an earlier session (before a reset): not this one's */
                if (ep !== undefined && ep !== epoch) { stale++; return; }
                var role = roleOf(lm);
                if (!official(role ? window.legendmod : lm)) return;
                var t = ptypes.get(type), k, body = /** @type {LmAuditMsg | null} */ ((null) as LmAuditMsg | null);
                if (!t) {
                    if (ptypes.size >= 64) { pOverflow++; return; }
                    ptypes.set(type, t = { field: null, count: 0, bits: new Map(), masks: new Map(), lostNames: 0, lostMasks: 0 });
                }
                t.count++;
                /* the envelope holds type and one sub-message: its own fields are the payload's */
                for (k in msg) {
                    /* an object (checked just before): the sub-message */
                    if (k !== 'type' && hasOwn.call(msg, k) && msg[k] && typeof msg[k] === 'object') { body = /** @type {LmAuditMsg} */ ((msg[k]) as LmAuditMsg); if (t.field === null) t.field = k; break; }
                }
                var src = body || msg, mask = 0;
                for (k in src) {
                    if (!hasOwn.call(src, k) || (src === msg && k === 'type')) continue;
                    var b = t.bits.get(k);
                    if (b === undefined) {
                        if (t.bits.size >= 31) { t.lostNames++; continue; }
                        t.bits.set(k, b = t.bits.size);
                    }
                    mask |= 1 << b;
                }
                if (t.masks.has(mask) || t.masks.size < 64) t.masks.set(mask, (t.masks.get(mask) || 0) + 1);
                else t.lostMasks++;
                if (sourceOk(lm, role)) bdAdd(lm, role, type, mask, src);
                var f;
                if (type === 61 && (f = msg.gameArenaStateField)) {
                    shapeAdd(0, len(f.appeared)); shapeAdd(1, len(f.changed)); shapeAdd(2, len(f.disappeared)); shapeAdd(3, len(f.died));
                } else if (type === 63 && (f = msg.gameArenaPartyCellUpdatesField)) {
                    shapeAdd(4, len(f.gameArenaPartyCells)); shapeAdd(5, Number(f.totalPartyMembersInArena));
                } else if (type === 64 && (f = msg.gameArenaPartyLeaderboardEntriesUpdatesField)) {
                    shapeAdd(6, len(f.gameArenaPartyLeaderboardEntries));
                }
            },
            /* the last byte v of an opcode-69 record; rank (its index in the list) and ghost (its
             * decoded object) for the research, after the whole list was checked */
            ghostByte: function (lm, v, rank, ghost) {
                if (!window._lmProtocolAuditEnabled || !lm) return;
                var role = roleOf(lm);
                if (!sourceOk(lm, role)) return;
                v &= 255;
                (ghostByte || (ghostByte = new Uint32Array(256)))[v]++;
                if (rank === undefined) return;
                var R = gx || (gx = { ctx: new Uint32Array(3 * 2 * NM * 9), own: new Uint32Array(OVERLAP.length * 9), rank: new Uint32Array(RANKS * 9),
                    pairs: new Uint32Array(RANKS), changed: new Uint32Array(RANKS), flips: new Uint32Array(RANKS * 8), rankOverflow: 0 });
                var cells = role === 0 ? lm.playerCells : role === 1 ? lm._lmOwn : null, playing = cells && cells.length > 0 ? 1 : 0;
                bitsAdd(R.ctx, ((role * 2 + playing) * NM + modeIdx((role ? window.legendmod : lm).gameMode)) * 9, v);
                /* overlap with the main player's cells only (a unit's ghosts are in its own frame: unknown) */
                /* playing: cells is a list with cells */
                bitsAdd(R.own, (!playing ? 2 : role === 0 ? ownGhost(/** @type {LmCell[]} */ ((cells) as LmCell[]), ghost, Date.now()) : 3) * 9, v);
                if (!(rank >= 0 && rank < RANKS && rank === (rank | 0))) { R.rankOverflow++; return; }
                bitsAdd(R.rank, rank * 9, v);
                var st = stateOf(lm, role);
                if (rank === 0) st.list++;
                var p = st.prev[rank];
                if (p >= 0 && st.prevList[rank] === st.list - 1) {
                    R.pairs[rank]++;
                    if (p !== v) R.changed[rank]++;
                    for (var b = 0; b < 8; b++) if ((p ^ v) & (1 << b)) R.flips[rank * 8 + b]++;
                }
                st.prev[rank] = v;
                st.prevList[rank] = st.list;
            },
            lb54: function (lm, v) {
                if (!window._lmProtocolAuditEnabled || !lm || !sourceOk(lm, roleOf(lm))) return;
                if (lb54.size < 64 || lb54.has(v)) lb54.set(v, (lb54.get(v) || 0) + 1);
            },
            /* a whole raw-54 board: its header v, rows n, own row (1-based, 0 none) and flag-16
             * friends. Per role: [0] boards, [1..3] v = < > n, [4] no own row, [5..7] v = < > own,
             * [8..10] v = < > friends, [11..] v - previous header of the source (DELTA) */
            lb54Board: function (lm, v, n, own, friends) {
                if (!window._lmProtocolAuditEnabled || !lm) return;
                var role = roleOf(lm);
                if (!sourceOk(lm, role)) return;
                var L = lbr || (lbr = new Uint32Array(3 * LB_W)), o = role * LB_W, st = stateOf(lm, role);
                L[o]++;
                cmp3(L, o + 1, v, n);
                if (own > 0) cmp3(L, o + 5, v, own); else L[o + 4]++;
                cmp3(L, o + 8, v, friends);
                if (st.lb >= 0) L[o + 11 + deltaIdx(st.lb, v)]++;
                st.lb = v;
            },
            /* the current session: an asynchronous result passes the one it began in (add, protoFields) */
            get epoch() { return epoch; },
            report: function () {
                var g = /** @type {Record<number, number>} */ (({}) as Record<number, number>), i, all = /** @type {LmAuditRow[]} */ (([]) as LmAuditRow[]), roles = /** @type {Record<string, Record<string, number>>} */ (({}) as Record<string, Record<string, number>>),
                    proto = /** @type {Record<number, LmAuditProtoReport>} */ (({}) as Record<number, LmAuditProtoReport>), shapes = /** @type {Record<string, { count: number, min: number, max: number }>} */ (({}) as Record<string, { count: number, min: number, max: number }>);
                if (ghostByte) for (i = 0; i < 256; i++) if (ghostByte[i]) g[i] = ghostByte[i];
                modes.forEach(function (m) { m.forEach(function (r) { all.push(Object.assign({}, r)); }); });
                all.sort(function (a, b) {
                    return a.layer < b.layer ? -1 : a.layer > b.layer ? 1 : a.role < b.role ? -1 : a.role > b.role ? 1 :
                        a.mode < b.mode ? -1 : a.mode > b.mode ? 1 : a.op - b.op;
                });
                for (var ro = 0; ro < 3; ro++) for (i = 0; i < LAYERS.length; i++) {
                    if (roleCount[ro * 8 + i]) (roles[ROLES[ro]] || (roles[ROLES[ro]] = {}))[LAYERS[i]] = roleCount[ro * 8 + i];
                }
                ptypes.forEach(function (t, type) {
                    var names = /** @type {string[]} */ (([]) as string[]);
                    t.bits.forEach(function (b, name) { names[b] = name; });
                    var masks = /** @type {LmAuditMaskCount[]} */ (([]) as LmAuditMaskCount[]);
                    t.masks.forEach(function (c, mask) {
                        masks.push({ fields: names.filter(function (_n, b) { return mask & (1 << b); }), count: c });
                    });
                    masks.sort(function (a, b) { return b.count - a.count; });
                    proto[type] = { field: t.field, count: t.count, fields: names, masks: masks, lostNames: t.lostNames, lostMasks: t.lostMasks };
                });
                if (shape) for (i = 0; i < SHAPES.length; i++) if (shape[i * 3]) shapes[SHAPES[i]] = { count: shape[i * 3], min: shape[i * 3 + 1], max: shape[i * 3 + 2] };
                var breakdown = /** @type {LmAuditBreakdownRow[]} */ (([]) as LmAuditBreakdownRow[]);
                bd.forEach(function (r) {
                    var t = ptypes.get(r.type), names = t ? namesOf(t.bits) : [], fields = /** @type {Record<string, number>} */ (({}) as Record<string, number>), lists = /** @type {Record<string, LmAuditListReport>} */ (({}) as Record<string, LmAuditListReport>);
                    for (var b = 0; b < names.length; b++) if (names[b] !== undefined) fields[names[b]] = r.present[b];
                    if (r.lists) r.lists.forEach(function (ls, k) {
                        lists[k] = { records: ls.records, unread: ls.unread, masks: masksOut(ls.masks, namesOf(ls.names)), lostNames: ls.lostNames, lostMasks: ls.lostMasks };
                    });
                    breakdown.push({ type: r.type, role: ROLES[r.role], mode: r.mode < MODES.length ? MODES[r.mode] : 'other', count: r.count, fields: fields, lists: lists, lostLists: r.lostLists });
                });
                breakdown.sort(function (a, b) { return a.type - b.type || (a.role < b.role ? -1 : a.role > b.role ? 1 : a.mode < b.mode ? -1 : a.mode > b.mode ? 1 : 0); });
                var ghost69 = null, lb = null, j;
                if (gx) {
                    var ctx = [], overlap = /** @type {Record<string, LmAuditBits>} */ (({}) as Record<string, LmAuditBits>), ranks = [];
                    for (i = 0; i < 3 * 2 * NM; i++) if (gx.ctx[i * 9]) {
                        j = Math.floor(i / NM);
                        ctx.push(Object.assign({ role: ROLES[j >> 1], playing: !!(j & 1), mode: i % NM < MODES.length ? MODES[i % NM] : 'other' }, bitsOut(gx.ctx, i * 9)));
                    }
                    for (i = 0; i < OVERLAP.length; i++) if (gx.own[i * 9]) overlap[OVERLAP[i]] = bitsOut(gx.own, i * 9);
                    for (i = 0; i < RANKS; i++) if (gx.rank[i * 9]) {
                        ranks.push(Object.assign({ rank: i }, bitsOut(gx.rank, i * 9), { pairs: gx.pairs[i], changed: gx.changed[i], flips: Array.prototype.slice.call(gx.flips, i * 8, i * 8 + 8) }));
                    }
                    /* ranks: per list slot, not per physical ghost; ownOverlap: geometry (alignMs) */
                    ghost69 = { contexts: ctx, ownOverlap: overlap, alignMs: ALIGN_MS, ranks: ranks, rankOverflow: gx.rankOverflow };
                }
                if (lbr) {
                    lb = /** @type {Record<string, LmAuditLb54Role>} */ (({}) as Record<string, LmAuditLb54Role>);
                    for (i = 0; i < 3; i++) {
                        var o = i * LB_W;
                        if (!lbr[o]) continue;
                        var delta = /** @type {Record<string, number>} */ (({}) as Record<string, number>);
                        for (j = 0; j < DELTA.length; j++) if (lbr[o + 11 + j]) delta[DELTA[j]] = lbr[o + 11 + j];
                        lb[ROLES[i]] = {
                            boards: lbr[o], vsEntries: { eq: lbr[o + 1], lt: lbr[o + 2], gt: lbr[o + 3] },
                            vsOwn: { none: lbr[o + 4], eq: lbr[o + 5], lt: lbr[o + 6], gt: lbr[o + 7] },
                            vsFriends: { eq: lbr[o + 8], lt: lbr[o + 9], gt: lbr[o + 10] }, delta: delta
                        };
                    }
                }
                return {
                    rows: all, overflow: overflow, roles: roles, ghostLastByte: g, lb54Header: Object.fromEntries(lb54),
                    proto: proto, protoOverflow: pOverflow, protoShape: shapes,
                    breakdown: breakdown, breakdownOverflow: bdOverflow,
                    research: { epoch: epoch, staleAsync: stale, ghost69: ghost69, lb54: lb }
                };
            },
            reset: function () {
                modes.clear(); nRows = 0; overflow = 0; ghostByte = null; lb54.clear();
                roleCount.fill(0); ptypes.clear(); pOverflow = 0; shape = null;
                LAYERS.length = 4;
                epoch++; stale = 0; bd.clear(); bdOverflow = 0; gx = null; states = null; lbr = null;
            }
        };
        return api;
    })();
    // ── Garix fingerprint: generated lazily on first Garix connection ──
    LM._generateGarixFingerprint = async function () {
        if (LM.garixFingerprint) return; // already generated
        try {
            var canvas = document.createElement("canvas");
            /* no 2D context (null) throws below: the catch reports the failure */
            var ctx = /** @type {CanvasRenderingContext2D} */ ((canvas.getContext("2d")) as CanvasRenderingContext2D);
            ctx.textBaseline = "top";
            ctx.font = "14px Arial";
            ctx.fillStyle = "#f60";
            ctx.fillRect(125, 1, 62, 20);
            ctx.fillStyle = "#069";
            ctx.fillText("garix.io fp", 2, 15);
            ctx.fillStyle = "rgba(102,204,0,0.7)";
            ctx.fillText("garix.io fp", 4, 17);
            var canvasData = canvas.toDataURL();
            var webgl = "";
            try {
                /* no WebGL (null) throws on the next line: the catch leaves webgl "" */
                var gl = /** @type {WebGLRenderingContext} */ ((document.createElement("canvas").getContext("webgl")) as WebGLRenderingContext);
                var ext = gl.getExtension("WEBGL_debug_renderer_info");
                if (ext) webgl = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
            } catch (e) { }
            var raw = [navigator.userAgent, screen.width + "x" + screen.height + "x" + screen.colorDepth, navigator.language, navigator.hardwareConcurrency || 0, new Date().getTimezoneOffset(), canvasData.slice(-50), webgl].join("|");
            var encoder = new TextEncoder();
            var data = encoder.encode(raw);
            var hashBuffer = await crypto.subtle.digest("SHA-256", data);
            var hashArray = Array.from(new Uint8Array(hashBuffer));
            var hex = hashArray.map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
            LM.garixFingerprint = hex.slice(0, 32);
            console.log('[Garix] Fingerprint generated:', LM.garixFingerprint);
        } catch (e) {
            console.warn('[Garix] Fingerprint generation failed:', e);
        }
    };
    try {
        /* in a frame window.top is the top window (null only for a detached one: the catch) */
        if (window.top !== window.self) {
            /** @type {Window} */ ((window.top) as Window).legendmod = LM;
            if (typeof defaultSettings !== 'undefined') /** @type {Window} */ ((window.top) as Window).defaultSettings = defaultSettings;
            if (typeof core !== 'undefined') /** @type {Window} */ ((window.top) as Window).core = core;
            if (typeof application !== 'undefined') /** @type {Window} */ ((window.top) as Window).application = application;
        }
    } catch (e) {
        // Cross-origin restriction blocks this unless CORS is disabled
    }

    /** @param {number} action the action opcode (LM.sendAction) */
    window.sendAction = function (
        action: number
    ) {
        /* window.LM is only a UI stub; the real protocol object is LM / window.legendmod. */
        if (
            LM &&
            typeof LM
                .sendAction ===
                'function'
        ) {
            LM.sendAction(
                action
            );
        }
    };

    /* ═══════════════════════════════════════════════════════════════════════════
     * §7.5 CLIENT-SIDE PROFILER SYSTEM
     *      Sub-millisecond performance tracking for Frame Rendering, WebGL2,
     *      Packet Decoding, Physics, and DevTools Performance timeline.
     * ═══════════════════════════════════════════════════════════════════════════ */
    window.clientProfiler = {
        enabled: false,
        hudVisible: false,
        hudEl: null,
        _lastFrameTs: 0,
        /* Fixed diagnostic counters (window.lmCounters): one number per name below, always on.
         * inc(name[, n]) only adds to that number (no object, no timer, no log); an unknown name
         * throws while window._lmCountersStrict is set (the tests) and is ignored otherwise.
         * snapshot() copies them, snapshotAndReset() copies and clears them, report() adds the
         * main connection's timing (lastPacketReceived / lastValidPacket /
         * lastSuccessfulWorldUpdate, as ms ago). Read on demand: "Copy debug info" and
         * printClientProfile() show report(). Multibox / Full Map work (handoff GP-04 profiler
         * breakdown): mbHandoffs (a drawn copy handed to another, lmMbHandoff), mbHandoffGaps (a
         * change of the drawn copy the hand-over could not smooth: an unavoidable jump),
         * mbTransferRefused (a change of the drawn copy that carried no identity or motion: the
         * pair was not proven one physical cell, #112 C03 / C04-A; also a stalled drawn copy's
         * proven successor not promoted, FM-C07 T07), mbLookConverged (two shown
         * looks of one player on two connections met, one recoloured its pieces once), mbLookApart
         * (a new piece of another account given a look of its own), mbLookKept (one left on the
         * look: no evidence which player it is; #112 FM-C01, _lmMbLookAccount), ghostRejudged /
         * ghostHeld (per frame the ghosts judged again / kept from the verdict cache,
         * _lmGhostMatch), calibChecks (a Full Map / unit food calibration check that ran,
         * Spect#_lmCalibrate), illegalTileSteps (a spectator's tile state step not in
         * Spect._lmTileTable, Spect#_lmTileTo); the Full Map tile queue (spect.js Spect._lmTQRun /
         * _lmTQShed, GQ-R01): tileQOverdue (messages handled past a slice's budget, having waited
         * LM_TILE_Q_LAG_MS), tileQRenewals (tiles renewed because the queue could not keep up),
         * tileQShed (their queued messages, not handled); aimDeferred (a periodic aim held back for one tick
         * because its socket's browser send buffer held 16 KiB or more, lmAimBackpressure, #125 NET-01); stateCellRefused (a value or step refused
         * by an lmStateCell of lib-guard.js that names no counter of its own); pixiResets (PixiJS
         * renderer state resets after raw GL calls on its context, drawRender._lmPixiRawReset);
         * the one reCAPTCHA v3 queue (engine/captcha.js, #136 DEP-01): captchaStaleSkip (a request of
         * a socket that is gone, skipped), captchaAhead (a more urgent request run before an older
         * one), captchaShed (a request dropped past the queue bound), captchaTimeout (an execute()
         * with no answer in 15 s); mbFocusRepairs (a focus left on a unit gone and moved on when read,
         * lmMbFocusCheck: the read-time repair, #253 ROOT-A02-08). */
        counters: (function () {
            /** @type {LmCounterName[]} */
            var NAMES: LmCounterName[] = ['invalidPackets', 'obsoleteSocketCallbacks', 'obsoleteAsyncProto', 'textureUploads', 'duplicateLoadRequests', 'leaderboardUpdates', 'illegalConnTransitions', 'mbInvariantViolations', 'mbIllegalUnitStep',
                'mbHandoffs', 'mbHandoffGaps', 'mbTransferRefused', 'mbLookConverged', 'mbLookApart', 'mbLookKept', 'ghostRejudged', 'ghostHeld', 'calibChecks', 'illegalTileSteps', 'tileQOverdue', 'tileQRenewals', 'tileQShed',
                'aimDeferred', 'quickRespSpawned', 'quickRespCancelled', 'quickRespFailed', 'stateCellRefused', 'pixiResets', 'protoQueueOverflow', 'protoAuditDropped',
                'captchaStaleSkip', 'captchaAhead', 'captchaShed', 'captchaTimeout', 'mbFocusRepairs'];
            var v = /** @type {LmCounterValues} */ ((Object.create(null)) as LmCounterValues), since = Date.now();
            /* #225 PROF-06: what snapshotAndReset cleared, per name (total() adds it back; inc never touches it) */
            var base = new Float64Array(NAMES.length);
            for (var i = 0; i < NAMES.length; i++) v[NAMES[i]] = 0;
            function snapshot() {
                var o = /** @type {LmCounterValues} */ (({}) as LmCounterValues);
                for (var k = 0; k < NAMES.length; k++) o[NAMES[k]] = v[NAMES[k]];
                return o;
            }
            return /** @satisfies {LmCounters} */ ({
                names: NAMES.slice(),
                inc: function (name, n) {
                    if (!(name in v)) {
                        if (window._lmCountersStrict) throw new Error('lmCounters: unknown counter ' + name);
                        return;
                    }
                    v[name] += n === undefined ? 1 : n;
                },
                snapshot: snapshot,
                total: function () {
                    var o = /** @type {LmCounterValues} */ (({}) as LmCounterValues);
                    for (var k = 0; k < NAMES.length; k++) o[NAMES[k]] = base[k] + v[NAMES[k]];
                    return o;
                },
                value: function (name) { var k = NAMES.indexOf(name); return k < 0 ? 0 : base[k] + v[name]; },
                snapshotAndReset: function () {
                    var o = snapshot();
                    for (var k = 0; k < NAMES.length; k++) { base[k] += v[NAMES[k]]; v[NAMES[k]] = 0; }
                    since = Date.now();
                    return o;
                },
                report: function () {
                    var lm = window.legendmod, now = Date.now();
                    /* t undefined (no connection yet): undefined > 0 is false, null */
                    var ago = /** @param {number | undefined} t */ function (t: number | undefined) { return /** @type {number} */ ((t) as number) > 0 ? now - /** @type {number} */ ((t) as number) : null; };
                    return {
                        counters: snapshot(),
                        sinceMs: now - since,
                        connection: lm ? {
                            lastPacketReceivedMsAgo: ago(lm.lastPacketReceived),
                            lastValidPacketMsAgo: ago(lm.lastValidPacket),
                            lastSuccessfulWorldUpdateMsAgo: ago(lm._lmLastWorldUpdate),
                            state: typeof window.lmConnState === 'function' ? window.lmConnState() : null
                        } : null
                    };
                }
            });
        })(),
        /* the role timing: core/world/profiler-net.js (loaded right before this file; its doc there) */
        net: window._lmProfilerNet,
        /* #225 3B: the freeze recorder of the role timing (profiler-net.js): start / stop / mark / report / export / reset */
        freeze: window._lmProfilerNet.freeze,
        netOn: false,
        /* 115 P22: the GPU time of three labelled partial scopes of the PixiJS present (the grid's render
         * texture, the ghost mask, the main stage): WebGL2 with EXT_disjoint_timer_query_webgl2 only;
         * WebGPU and the canvas backend report unavailable, never 0. A bounded capture started by hand
         * only (clientProfiler.gpu.start({ frames, ms }), then printReport(); never with the HUD or the
         * developer mode). The queries are drawRender's (render-pixi-gl.js _lmTimerBegin), one per slot of
         * a ring of 8 that skips when full and never waits. gpuOn: 0 off (all the call sites read), 1
         * capturing, 2 draining (no new query; the issued ones polled until the seal, 1 s after the
         * window closed). A result counts only in the capture that issued it (its epoch, the role
         * timing's epoch, the context generation), for the issue it was made for (#225 PROF-04: each
         * issue's id, never reused: a slot freed and issued again never takes the older query's result)
         * and before the seal; a result that is not a finite number of ns >= 0 is invalid; a slot older
         * than 1 s is a timeout. The window and the drain end by elapsed time also without frames (#225
         * PROF-05: one one-shot timer at a time, and report() / issue() check the time; the queries the
         * renderer made are deleted at its next frame, never waited for). report().status: not-started,
         * capturing, draining, unavailable, no-samples or sealed. Not a frame's whole GPU cost, not
         * comparable with the CPU rows (webglMs is CPU). */
        gpuOn: 0,
        gpu: (function () {
            var LABELS: LmGpuScope[] = ['grid', 'ghost', 'stage'], RING = 8, AGE = 1000, H = window._lmProfilerNet;
            var st = new Uint8Array(RING), lab = new Uint8Array(RING), ep = new Uint32Array(RING), gen = new Float64Array(RING), at = new Float64Array(RING);
            /* each slot's issue id (PROF-04): one more at every issue, never reset */
            var sn = new Float64Array(RING), serial = 0;
            /* #229 PROF-A03: each slot's last issue id that a drop already counted (a result for it later counts nothing more) */
            var gone = new Float64Array(RING);
            var HS = H.histNew(LABELS.length);
            var epoch = 0, netEp = 0, reason: LmGpuUnavailable | '' = '', issued = 0, frames = 0, maxFrames = 600, ms = 10000, openAt = 0, sealAt = 0, sealed = false, started = false;
            /* PROF-05: the one pending one-shot timer (the window's end, then the seal; 0: none) */
            var tmr = 0;
            function zero(): Record<LmGpuCounter, number> {
                return { skippedFull: 0, foreignActive: 0, beginFail: 0, endFail: 0, allocFail: 0, disjoint: 0, lost: 0, stale: 0, timeout: 0, late: 0, unavailable: 0, invalid: 0 };
            }
            var cnt = zero();
            function on(): 0 | 1 | 2 { var p = window.clientProfiler; return p ? p.gpuOn : 0; }
            function setOn(v: 0 | 1 | 2) { var p = window.clientProfiler; if (p) p.gpuOn = v; }
            function netEpoch() { return H ? H.epoch : 0; }
            function clamp(v: number | undefined, d: number, lo: number, hi: number) { return typeof v === 'number' && v === v ? Math.min(hi, Math.max(lo, Math.round(v))) : d; }
            function disarm() { if (tmr && typeof window.clearTimeout === 'function') window.clearTimeout(tmr); tmr = 0; }
            /* a timer in d ms that checks the time (none without window.setTimeout: report() and issue() still check it) */
            function arm(d: number) { disarm(); if (typeof window.setTimeout === 'function') tmr = window.setTimeout(function () { tmr = 0; try { tick(performance.now()); } catch (e) { } }, Math.max(0, d)); }
            function seal() { sealed = true; api.dropAll('timeout'); setOn(0); disarm(); }
            /* the window by its ms and the drain by elapsed time (PROF-05): at now, a window past its ms drains
             * (sealed AGE after its end), a drain past its seal is sealed */
            function tick(now: number) {
                var g = on();
                if (g === 1 && now - openAt >= ms) { setOn(2); sealAt = openAt + ms + AGE; g = 2; }
                if (g !== 2) return;
                if (now >= sealAt) seal(); else if (!tmr) arm(sealAt - now);
            }
            function samples() { var n = 0; for (var k = 0; k < LABELS.length; k++) { var r = H.histRow(HS, k); if (r) n += r.n; } return n; }
            var api: LmClientGpu = {
                start: function (o) {
                    st.fill(0); H.histClear(HS); cnt = zero();
                    epoch++; netEp = netEpoch(); reason = ''; issued = 0; frames = 0; sealed = false; sealAt = 0; started = true;
                    maxFrames = clamp(o && o.frames, 600, 1, 3600); ms = clamp(o && o.ms, 10000, 100, 60000);
                    openAt = performance.now();
                    setOn(1);
                    arm(ms);
                },
                stop: function () { if (on() === 1) { setOn(2); sealAt = performance.now() + AGE; arm(AGE); } },
                issue: function (label, g) {
                    var now = performance.now();
                    if (on() === 1 && now - openAt >= ms) tick(now);
                    if (on() !== 1 || frames >= maxFrames) return -1;
                    for (var i = 0; i < RING; i++) if (!st[i]) {
                        st[i] = 1; lab[i] = LABELS.indexOf(label); ep[i] = epoch; gen[i] = g; at[i] = now; sn[i] = ++serial; issued++;
                        return i;
                    }
                    cnt.skippedFull++;
                    return -1;
                },
                issueId: function (i) { return sn[i] || 0; },
                ended: function (i, id) { if (st[i] === 1 && sn[i] === id) st[i] = 2; },
                result: function (i, ns, g, id) {
                    /* #229 PROF-A03: the time first (a window end or a seal whose timer has not run yet: a stall, a
                     * background tab, the renderer polling before issue()), then the slot's age: a result of an
                     * expired slot is its timeout, counted once, whichever of the timer and the result runs first */
                    var now = performance.now();
                    tick(now);
                    if (!sealed && st[i] && sn[i] === id && now - at[i] > AGE) api.drop(i, 'timeout', id);
                    /* a drop (timeout, the seal, disjoint, lost) already counted this issue */
                    if (gone[i] === id && !st[i]) return;
                    /* after the seal nothing counts (the slots were dropped there): late */
                    if (sealed) { if (sn[i] === id) st[i] = 0; cnt.late++; return; }
                    /* PROF-04: a slot freed (and maybe issued again) since this query began: never credited */
                    if (!st[i] || sn[i] !== id) { cnt.stale++; return; }
                    st[i] = 0;
                    if (!(ns >= 0 && ns < Infinity)) cnt.invalid++;
                    else if (ep[i] !== epoch || netEp !== netEpoch() || gen[i] !== g) cnt.stale++;
                    else H.histPut(HS, lab[i], ns / 1e6);
                },
                /* a slot dropped (id: only while it is still that issue's; none: the owner's own drop) */
                drop: function (i, why, id) { if (st[i] && (id === undefined || sn[i] === id)) { st[i] = 0; gone[i] = sn[i]; cnt[why]++; } },
                dropAll: function (why) { for (var i = 0; i < RING; i++) api.drop(i, why); },
                fail: function (why) { cnt[why]++; },
                unavailable: function (r) { if (reason !== r) { reason = r; cnt.unavailable++; } },
                slot: function (i) { return st[i]; },
                pending: function () { for (var i = 0, n = 0; i < RING; i++) if (st[i]) n++; return n; },
                frame: function () {
                    var now = performance.now(), g = on();
                    if (g === 1) {
                        frames++;
                        /* a new role timing capture (net.start / reset): what was issued before it is stale */
                        if (netEp !== netEpoch()) { netEp = netEpoch(); epoch++; }
                        if (frames >= maxFrames) api.stop();
                    }
                    tick(now);
                    if (!on()) return;
                    for (var i = 0; i < RING; i++) if (st[i] && now - at[i] > AGE) api.drop(i, 'timeout');
                },
                report: function () {
                    tick(performance.now());
                    var g = on(), n = samples();
                    return {
                        status: g === 1 ? 'capturing' : g === 2 ? 'draining' : !started ? 'not-started' : reason && !n ? 'unavailable' : !n ? 'no-samples' : 'sealed', samples: n,
                        on: g === 1, draining: g === 2, epoch: epoch, sealed: sealed, frames: frames, pending: api.pending(),
                        available: reason === '' && issued > 0, reason: reason || (issued ? null : 'not-started'), partial: true, complete: false,
                        scopes: { grid: H.histRow(HS, 0), ghost: H.histRow(HS, 1), stage: H.histRow(HS, 2) },
                        counters: Object.assign({}, cnt),
                        note: 'GPU time of labelled partial scopes (WebGL2 timer queries); not the full GPU cost; not comparable to CPU percentiles' // i18n-ok: developer report JSON
                    };
                },
                reset: function () {
                    setOn(0); st.fill(0); H.histClear(HS); cnt = zero(); disarm();
                    epoch++; reason = ''; issued = 0; frames = 0; sealed = false; started = false;
                }
            };
            return api;
        })(),
        /* #225 section 2: the one capture contract over the owners above (net: the role timing; gpu: its GPU scopes;
         * the HUD rows; lmCounters), no profiler of its own. start({ ms?, gpu? }): a capture by hand (net.start(),
         * independent of the HUD and the developer mode), bounded to ms when given (a one-shot timer, and every
         * call checks the time), with a GPU capture too when gpu is true or its options; stop(); reset() (the data
         * cleared, a running capture goes on from now); state; snapshot(): the versioned report (schema lm-profile,
         * version 1), frozen once stopped: build, the renderer actually used, mode (live / practice / replay),
         * workload (units and tiles in window.spects), visibility, relevant settings, DPR and canvas size, FPS cap
         * and the refresh's source, at the start and at the end; the keys that changed between them or broke the
         * capture (a hidden page, a Replay hold, a focus switch: incomparable) and lmCounters' deltas. No nick,
         * server address, token, room, chat or position. The old APIs (net.*, gpu.*, printReport, the HUD) stay
         * as they were. */
        capture: (function () {
            var state: 'idle' | 'capturing' | 'stopped' = 'idle', t0 = 0, t1 = 0, endAt = 0, tmr = 0, gpuMode = false;
            /* #225 review: the GPU options of this capture (a reset while capturing starts its GPU capture again); the
             * once-a-second context watch (A to B and back to A between the start and the end) and the keys it saw
             * change; the legacy rows and the freeze summary frozen at the stop */
            var gpuOpt: { frames?: number; ms?: number } | undefined, watch = 0, seen: Record<string, true> = {};
            var frLegacy: Record<string, LmProfileLegacyRow> | null = null, frFreeze: LmFreezeReport | null = null;
            var ctx0: LmProfileContext | null = null, ctx1: LmProfileContext | null = null, c0: LmCounterValues | null = null, c1: LmCounterValues | null = null;
            /* #229 PROF-A02: refreshHz / refreshSource (setExpectedRafHz) and visibility are compared too; settings holds the
             * effective cell physics mode (classic / jelly / liquid), not the old jelly switch (false for classic and liquid) */
            var KEYS: (keyof LmProfileContext)[] = ['renderer', 'mode', 'units', 'tiles', 'visibility', 'dpr', 'width', 'height', 'fpsCap', 'refreshHz', 'refreshSource', 'glGen', 'connection', 'settings'];
            /* #229 PROF-A01: the report made once at the stop (later reads get a detached copy, never live owners' data);
             * netEp: the role timing epoch this capture owns (a direct net.start() / net.reset() while it runs starts another
             * epoch: this capture is then superseded, stopped without its net report and incomparable); gpuEp: its GPU
             * capture's epoch at the stop: only that capture's own drain may still complete the frozen gpu report */
            var frozen: LmProfileReport | null = null, netEp = -1, gpuEp = -1, gpuDone = true, superseded = false;
            function P(): LmClientProfiler { return window.clientProfiler as LmClientProfiler; }
            function disarm() { if (tmr && typeof window.clearTimeout === 'function') window.clearTimeout(tmr); tmr = 0; }
            /* a bounded capture past its end stops now (the timer, or the next call without one); one whose role timing was
             * stopped directly (net.stop()) ends with it; one whose role timing epoch moved (a direct net.start() / reset())
             * is superseded */
            function due() {
                if (state !== 'capturing') return;
                var p = P();
                if (p.net.epoch !== netEp) { superseded = true; api.stop(); }
                else if ((endAt && performance.now() >= endAt) || !p.netOn) api.stop();
            }
            /* a detached copy of report data (plain objects and arrays; numbers, strings, null as they are) */
            function detach<T>(v: T): T { return dup(v, 0) as T; }
            function dup(v: unknown, d: number): unknown {
                if (v === null || typeof v !== 'object' || d > 32) return v;
                if (Array.isArray(v)) { var a: unknown[] = []; for (var i = 0; i < v.length; i++) a.push(dup(v[i], d + 1)); return a; }
                if (Object.getPrototypeOf(v) !== Object.prototype) return v;
                var o: Record<string, unknown> = {}, s = v as Record<string, unknown>;
                for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) o[k] = dup(s[k], d + 1);
                return o;
            }
            function unwatch() { if (watch && typeof window.clearInterval === 'function') window.clearInterval(watch); watch = 0; }
            /* the context keys that differ from the start now (none before a start) */
            function look() {
                if (!ctx0) return;
                var c = context();
                for (var i = 0; i < KEYS.length; i++) if (ctx0[KEYS[i]] !== c[KEYS[i]]) seen[KEYS[i]] = true;
            }
            function legacyRows(p: LmClientProfiler): Record<string, LmProfileLegacyRow> | null {
                p._refreshAvgs();
                if (!p.stats.frameCount) return null;
                var legacy: Record<string, LmProfileLegacyRow> = {};
                for (var c in p._avgKeys) {
                    var a = parseFloat(p.stats[p._avgKeys[c]]), tm = c !== 'cpu';
                    legacy[c] = { n: p.windowN[c] || 0, mean: a === a ? a : null, min: tm ? p.stats[(c + 'MinMs') as `${LmProfTimed}MinMs`] : null, max: tm ? p.stats[(c + 'MaxMs') as `${LmProfTimed}MaxMs`] : null };
                }
                return legacy;
            }
            function freezeNow(p: LmClientProfiler) { return p.freeze && (p.freeze.on || p.freeze.report().incidents.length) ? p.freeze.report() : null; }
            function context(): LmProfileContext {
                var dr = window.drawRender, px = dr ? dr._lmPixi : null, sp = window.spects, units = 0, tiles = 0, dms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
                if (sp) for (var i = 0; i < sp.length; i++) { var s = sp[i]; if (!s) continue; if (s.player === true) units++; else if (s.tile != null) tiles++; }
                var hz = P().net.expectedRafHz(), lm = window.legendmod;
                return {
                    renderer: px && !px.lost && dr && typeof dr._lmPixiBackendOf === 'function' ? 'pixi-' + dr._lmPixiBackendOf(px) : 'canvas2d',
                    mode: window._lmEvReplayOn ? 'replay' : window.LMPractice && window.LMPractice.on ? 'practice' : 'live',
                    units: units, tiles: tiles,
                    visibility: typeof document !== 'undefined' && document.visibilityState ? document.visibilityState : 'unknown',
                    dpr: +window.devicePixelRatio || 1, width: dr ? +dr.canvasWidth || 0 : 0, height: dr ? +dr.canvasHeight || 0 : 0,
                    fpsCap: dms ? +dms.fpsLimit || 0 : 0, refreshHz: hz, refreshSource: hz ? 'configured' : 'unknown',
                    glGen: dr ? +dr._lmGlGen || 0 : 0, connection: lm ? +(lm._connectSeq || 0) : 0,
                    settings: dms ? [dms.renderBackend, !!dms.glAntialias, physicsOf(dms), !!dms.dyingLight, !!dms.showGrid].join(',') : ''
                };
            }
            /* #229 PROF-A02: the effective cell physics mode, by the settings owner's reader (map-settings.js lmCellPhysicsOf) */
            function physicsOf(dms: LmSettingsValues): string {
                var m = typeof lmCellPhysicsOf === 'function' ? lmCellPhysicsOf(dms as unknown as LmStoredSettings) : dms.cellPhysicsMode;
                return m || '';
            }
            /* #225 3G: export(): the snapshot through a bounded copy: depth 10, 256 entries per array or object (the rest
             * counted in a '_cut' entry), strings of 200 characters, a key that may name a person or a place (nick,
             * name, url, ws, server, address, ip, token, room, chat, skin, tag, message, peer, sdp, candidate) dropped and
             * a string holding a URL, an address or an @ replaced; over 512 KiB the net histogram tables go first */
            var DENY = /^(nick|url|ws|server|address|addr|ip|host|token|room|chat|skin|skins|tag|clan|message|msg|peer|peers|sdp|candidate|candidates|email|user|account)$/i;
            var BAD = /(wss?|https?):\/\/|\b\d{1,3}(\.\d{1,3}){3}\b|@|[0-9a-f]{0,4}(:[0-9a-f]{0,4}){4,}/i;
            function clean(v: unknown, d: number): unknown {
                if (v === null || typeof v === 'number' || typeof v === 'boolean') return v === v ? v : null;
                if (typeof v === 'string') return BAD.test(v) ? '[removed]' : v.length > 200 ? v.slice(0, 200) : v;
                if (typeof v !== 'object' || d > 10) return null;
                if (Array.isArray(v)) {
                    var a: unknown[] = [];
                    for (var i = 0; i < v.length && i < 256; i++) a.push(clean(v[i], d + 1));
                    if (v.length > 256) a.push({ _cut: v.length - 256 });
                    return a;
                }
                var o: Record<string, unknown> = {}, n = 0, cut = 0, src = v as Record<string, unknown>;
                for (var k in src) {
                    if (!Object.prototype.hasOwnProperty.call(src, k) || DENY.test(k)) continue;
                    if (n >= 256) { cut++; continue; }
                    o[k] = clean(src[k], d + 1); n++;
                }
                if (cut) o['_cut'] = cut;
                return o;
            }
            var api: LmProfileCapture = {
                get state() { due(); return state; },
                export: function () {
                    var r = clean(api.snapshot(), 0) as Record<string, unknown>, out = { schema: 'lm-profile-export', version: 1, maxBytes: 524288, trimmed: [] as string[], report: r };
                    var js = JSON.stringify(out), net = r['net'] as Record<string, unknown> | null;
                    if (js.length > 524288 && net) { delete net['histogram']; delete net['labels']; out.trimmed.push('net.histogram', 'net.labels'); js = JSON.stringify(out); }
                    if (js.length > 524288) { r['net'] = null; out.trimmed.push('net'); js = JSON.stringify(out); }
                    return js;
                },
                /* the context now (the freeze recorder's incidents take it when they are sealed, #225 3B) */
                context: context,
                start: function (o) {
                    var p = P(), ms = o && typeof o.ms === 'number' && o.ms > 0 ? Math.min(3600000, Math.max(100, Math.round(o.ms))) : 0, g = o ? o.gpu : undefined;
                    disarm(); unwatch();
                    p.net.start();
                    netEp = p.net.epoch; frozen = null; superseded = false; gpuEp = -1; gpuDone = true;
                    /* a GPU capture of the previous wrapper capture does not run on into one without GPU */
                    if (gpuMode && !g) p.gpu.reset();
                    gpuMode = !!g;
                    gpuOpt = g ? (typeof g === 'object' ? g : ms ? { ms: Math.min(60000, ms) } : undefined) : undefined;
                    if (g) p.gpu.start(gpuOpt);
                    state = 'capturing'; t0 = performance.now(); t1 = 0; endAt = ms ? t0 + ms : 0;
                    ctx0 = context(); ctx1 = null; c0 = p.counters.total(); c1 = null; seen = {}; frLegacy = null; frFreeze = null;
                    if (ms && typeof window.setTimeout === 'function') tmr = window.setTimeout(function () { tmr = 0; try { due(); } catch (e) { } }, ms);
                    if (typeof window.setInterval === 'function') watch = window.setInterval(function () { try { due(); if (state === 'capturing') look(); } catch (e) { } }, 1000);
                },
                stop: function () {
                    if (state !== 'capturing') return;
                    var p = P();
                    disarm(); unwatch();
                    /* superseded: the role timing is now another owner's capture (left running) */
                    if (!superseded) p.net.stop();
                    if (gpuMode) p.gpu.stop();
                    state = 'stopped'; t1 = performance.now();
                    look();
                    ctx1 = context(); c1 = p.counters.total();
                    /* the HUD windows and the freeze summary as they were at the stop (not their later rolling state) */
                    frLegacy = legacyRows(p); frFreeze = freezeNow(p);
                    /* #229 PROF-A01: the whole report once, detached (net, gpu, resources as they were at the stop) */
                    frozen = detach(build(p));
                    gpuEp = frozen.gpu ? frozen.gpu.epoch : -1; gpuDone = !frozen.gpu || !frozen.gpu.draining;
                },
                reset: function () {
                    var p = P();
                    due();
                    p.net.reset();
                    if (gpuMode) p.gpu.reset();
                    seen = {}; frLegacy = null; frFreeze = null; frozen = null; superseded = false; gpuEp = -1; gpuDone = true;
                    /* capturing: the capture goes on from now, its GPU capture too (started again) */
                    if (state === 'capturing') { netEp = p.net.epoch; t0 = performance.now(); ctx0 = context(); c0 = p.counters.total(); if (gpuMode) p.gpu.start(gpuOpt); }
                    else { disarm(); unwatch(); gpuMode = false; gpuOpt = undefined; state = 'idle'; t0 = 0; t1 = 0; endAt = 0; ctx0 = null; ctx1 = null; c0 = null; c1 = null; netEp = -1; }
                },
                snapshot: function () {
                    due();
                    var p = P();
                    /* #229 PROF-A01: a stopped capture answers from its frozen report; only its own GPU capture's drain (the same
                     * epoch) may still complete the gpu part, a later GPU capture or reset never (then gpuSuperseded) */
                    if (state === 'stopped' && frozen) {
                        if (!gpuDone && frozen.gpu) {
                            var g = p.gpu.report();
                            if (g.epoch === gpuEp) { frozen.gpu = detach(g); gpuDone = !g.draining; }
                            else { gpuDone = true; frozen.comparable = false; frozen.incomparable.push('gpuSuperseded'); }
                        }
                        return detach(frozen);
                    }
                    return detach(build(p));
                }
            };
            /* the report from the owners now (capturing or idle), or from the stop's frozen pieces (stop() only) */
            function build(p: LmClientProfiler): LmProfileReport {
                var net = superseded ? null : p.net.report(), end = ctx1 || context(), start = ctx0, cn = c1 || p.counters.total(), changed: string[] = [], k, d: Record<string, number> = {};
                if (state === 'capturing') look();
                /* a key that differs at the end, or that the watch saw change (and come back) */
                if (start) for (var i = 0; i < KEYS.length; i++) { k = KEYS[i]; if (start[k] !== end[k] || seen[k]) changed.push(k); }
                /* #229 PROF-A02: a page hidden at the start or the end (a hidden page has no RAF break to count) */
                if (start && (start.visibility === 'hidden' || end.visibility === 'hidden' || (net && net.rafBreaks && net.rafBreaks.visibility)) && changed.indexOf('visibility') < 0) changed.push('visibility');
                if (net && net.rafHeld) changed.push('replayHold');
                if (net && net.aimDiscardedBy && net.aimDiscardedBy.focus) changed.push('focus');
                /* a direct net.start() / reset() took the role timing over: its data is not this capture's */
                if (superseded) changed.push('superseded');
                for (var n in cn) { var v = cn[n as LmCounterName] - (c0 ? c0[n as LmCounterName] : 0); if (v) d[n] = v; }
                var stopped = state === 'stopped', legacy = stopped ? frLegacy : legacyRows(p);
                return {
                    schema: 'lm-profile', version: 1, state: state,
                    durationMs: t0 ? Math.round((t1 || performance.now()) - t0) : null, boundedMs: endAt ? Math.round(endAt - t0) : null,
                    build: typeof window.OgVer === 'number' ? window.OgVer : null,
                    context: { start: start, end: end }, comparable: !!start && !changed.length, incomparable: changed,
                    net: net, gpu: gpuMode ? p.gpu.report() : null, legacy: legacy, counters: d,
                    /* #225 3B: the freeze recorder's summary (its incidents' analyses; the raw rings only in freeze.export()) */
                    freeze: stopped ? frFreeze : freezeNow(p),
                    /* #225 3F: the resource snapshots' comparison (only when some were taken by hand) */
                    resources: p.resources && p.resources.list().length ? p.resources.compare() : null,
                    notes: 'net: the role timing (its labels and units; null when a direct net.start() / reset() superseded the capture); gpu: partial WebGL2 scopes only; legacy: the rolling windows of the HUD rows (the last 120 samples each, not owned by this capture; frozen at its stop; Render CPU Occupancy is not the total CPU load); a stopped capture is one report frozen at its stop (only its own GPU drain may still complete gpu); incomparable also lists a context key the once-a-second watch saw change and come back (a change shorter than that between two looks is not seen); counters: lmCounters during the capture. RAF and submission are not physical presentation; no server latency, packet loss, GPU load or GPU memory is measured.' // i18n-ok: developer report JSON
                };
            }
            return api;
        })(),
        /* #225 3F: low-frequency resource snapshots, taken by hand only (no timer, no listener, nothing per
         * frame): resources.snapshot(label) records one set of counts from the existing owners (the main
         * connection's lists, window.spects and their sockets' send backlog, the Full Map tile queue
         * Spect._lmTQ, drawRender's texture estimate _lmPixiTexMemEstimate (an RGBA8 estimate, not GPU
         * memory) and caches, the PixiJS stage's nodes (a walk bounded to 20000), lmCounters' texture
         * uploads, performance.memory where Chromium reports it); at most 32 records, the oldest dropped.
         * compare() judges each key over the records in order: stable (its range within the key's slack),
         * potentialLeak (the lowest value of each third of the records rises by more than the slack each
         * time: it grows even at the low points, as after each leave), boundedRetention otherwise (a cache
         * that fills and stays, or is released), insufficient below 3 values. Take them at comparable
         * points (after each join, each play, each leave): a heuristic for where to look, not a proof. No
         * nick, server, skin name, chat or position: counts and bytes only. */
        resources: (function () {
            var MAX = 32, WALK = 20000, recs: LmResourceRecord[] = [], dropped = 0, t0 = 0;
            /* bytes keys: a slack of 256 KiB; counts: 8 */
            function slackOf(k: string) { return /bytes|Bytes|tex\.|heap/.test(k) ? 262144 : 8; }
            /* #229 PROF-A05: high-water marks (the largest value so far, not a live resource): verdict highWater, never a leak */
            var HIGH: Record<string, true> = { 'tileQ.peakBytes': true };
            /* a record's detached copy (its values too) */
            function copy(r: LmResourceRecord): LmResourceRecord {
                return { label: r.label, atMs: r.atMs, mode: r.mode, conn: r.conn, playing: r.playing, values: Object.assign({}, r.values) };
            }
            function walk(root: LmPixiWorldContainer | null | undefined): [number, number, boolean] {
                if (!root) return [0, 0, false];
                var st: LmPixiWorldContainer[] = [root], n = 0, shown = 0;
                while (st.length && n < WALK) {
                    var c = st.pop() as LmPixiWorldContainer; n++;
                    if (c.visible !== false && c.renderable !== false) shown++;
                    var ch = c.children;
                    if (ch) for (var i = 0; i < ch.length; i++) st.push(ch[i] as LmPixiWorldContainer);
                }
                return [n, shown, st.length > 0];
            }
            function take(): Record<string, number | null> {
                var v: Record<string, number | null> = {}, lm = window.legendmod, dr = window.drawRender, sp = window.spects;
                v['world.cells'] = lm && lm.cells ? lm.cells.length : null;
                v['world.food'] = lm && lm.food ? lm.food.length : null;
                v['world.foodMulti'] = lm && lm.foodMulti ? lm.foodMulti.length : null;
                v['world.removed'] = lm && lm.removedCells ? lm.removedCells.length : null;
                v['world.viruses'] = lm && lm.viruses ? lm.viruses.length : null;
                v['world.indexed'] = lm && lm.indexedCells ? Object.keys(lm.indexedCells).length : null;
                var units = 0, tiles = 0, other = 0, open = lm && lm.socket && lm.socket.readyState === 1 ? 1 : 0, buf = lm && lm.socket ? +lm.socket.bufferedAmount || 0 : 0;
                if (sp) for (var i = 0; i < sp.length; i++) {
                    var s = sp[i]; if (!s) continue;
                    if (s.player === true) units++; else if (s.tile != null) tiles++; else other++;
                    if (s.socket && s.socket.readyState === 1) { open++; buf += +s.socket.bufferedAmount || 0; }
                }
                v['spects.units'] = units; v['spects.tiles'] = tiles; v['spects.other'] = other;
                v['sockets.open'] = open; v['sockets.bufferedBytes'] = buf;
                var Q = typeof Spect !== 'undefined' ? Spect._lmTQ : null;
                /* the messages waiting now (5 slots each); Q.n counts every message ever queued (cumulative) */
                v['tileQ.depth'] = Q ? (Q.q.length - Q.head) / 5 : null; v['tileQ.bytes'] = Q ? Q.bytes : null; v['tileQ.peakBytes'] = Q ? Q.peakBytes : null;
                v['cumulative.tileQueued'] = Q ? Q.n : null;
                var px = dr ? dr._lmPixi : null, est: LmTexMemEstimate | null = null;
                try { est = dr && typeof dr._lmPixiTexMemEstimate === 'function' ? dr._lmPixiTexMemEstimate() : null; } catch (e) { est = null; }
                var ek: (keyof LmTexMemEstimate)[] = ['labelAtlas', 'labels', 'skins', 'slots', 'fx', 'virusShadows', 'renderTargets', 'bridges', 'total'];
                for (var j = 0; j < ek.length; j++) v['tex.' + ek[j] + 'Bytes'] = est ? +est[ek[j]] || 0 : null;
                v['cache.glText'] = dr && dr.glTextCache ? dr.glTextCache.size : null;
                v['cache.massTex'] = dr && dr._lmMassTex ? dr._lmMassTex.size : null;
                v['cache.bigTex'] = px && px.bigTex ? px.bigTex.size : null;
                v['cache.removedTex'] = px && px.removedTex ? px.removedTex.size : null;
                var app = window.application, sk = app ? app.customSkinsCache : null;
                v['cache.skins'] = sk ? Object.keys(sk).length : null;
                /* #229 PROF-A05: a lost renderer or no stage is unknown (null), never 0 nodes; a walk cut at WALK is a lower
                 * bound (pixi.walkCut 1: compare() calls the pixi.* keys incomplete, never a leak) */
                var stage = px && !px.lost ? (px as LmPixiInitState).stage : null, w = walk(stage);
                v['pixi.nodes'] = stage ? w[0] : null; v['pixi.shown'] = stage ? w[1] : null; v['pixi.walkCut'] = stage ? (w[2] ? 1 : 0) : null;
                v['cumulative.textureUploads'] = window.lmCounters ? window.lmCounters.value('textureUploads') : null;
                /* the heap as it is (no collection forced from the page): it rises between collections */
                var mem = typeof performance !== 'undefined' ? performance.memory : undefined;
                v['heap.usedBytesBeforeGc'] = mem && mem.usedJSHeapSize > 0 ? mem.usedJSHeapSize : null;
                return v;
            }
            var api: LmResourceSnapshots = {
                max: MAX,
                snapshot: function (label) {
                    var now = performance.now(), lm = window.legendmod, cs: LmConnStateInfo | null = null;
                    if (!recs.length) t0 = now;
                    try { cs = typeof window.lmConnState === 'function' ? window.lmConnState() : null; } catch (e) { cs = null; }
                    var r: LmResourceRecord = {
                        label: typeof label === 'string' ? label.slice(0, 32) : '', atMs: Math.round(now - t0),
                        mode: window._lmEvReplayOn ? 'replay' : window.LMPractice && window.LMPractice.on ? 'practice' : 'live',
                        conn: cs ? String(cs.state) : 'unknown', playing: !!(lm && lm.playerCells && lm.playerCells.length),
                        values: take()
                    };
                    recs.push(r);
                    if (recs.length > MAX) { recs.shift(); dropped++; }
                    return copy(r);
                },
                /* #229 PROF-A05: detached copies (a caller's change never reaches the history or a later compare()) */
                list: function () { return recs.map(copy); },
                compare: function () {
                    var keys: Record<string, LmResourceKeyCompare> = {}, leaks: string[] = [], names: Record<string, true> = {}, cut = false;
                    for (var i = 0; i < recs.length; i++) { for (var k in recs[i].values) names[k] = true; if (recs[i].values['pixi.walkCut'] === 1) cut = true; }
                    for (var key in names) {
                        var xs: number[] = [];
                        for (var a = 0; a < recs.length; a++) { var x = recs[a].values[key]; if (typeof x === 'number' && x === x) xs.push(x); }
                        var sl = slackOf(key), o: LmResourceKeyCompare = { n: xs.length, first: null, last: null, min: null, max: null, floors: [], slack: sl, verdict: 'insufficient' };
                        if (xs.length) {
                            o.first = xs[0]; o.last = xs[xs.length - 1]; o.min = Math.min.apply(null, xs); o.max = Math.max.apply(null, xs);
                        }
                        if (xs.length >= 3) {
                            var t = xs.length / 3;
                            for (var p = 0; p < 3; p++) o.floors.push(Math.min.apply(null, xs.slice(Math.floor(p * t), Math.max(Math.floor(p * t) + 1, Math.floor((p + 1) * t)))));
                            var f = o.floors as number[];
                            o.verdict = (o.max as number) - (o.min as number) <= sl ? 'stable' : key.indexOf('cumulative.') === 0 ? 'cumulative' : HIGH[key] ? 'highWater' : f[1] - f[0] > sl / 2 && f[2] - f[1] > sl / 2 ? 'potentialLeak' : 'boundedRetention';
                        }
                        /* #229 PROF-A05: a stage walk cut in any record: the node counts are lower bounds, not judged */
                        if (cut && (key === 'pixi.nodes' || key === 'pixi.shown')) o.verdict = 'incomplete';
                        /* a heap without a forced collection is not listed (its floor rises between collections) */
                        if (o.verdict === 'potentialLeak' && key.indexOf('heap.') !== 0) leaks.push(key);
                        keys[key] = o;
                    }
                    return {
                        schema: 'lm-resources', version: 1, snapshots: recs.length, dropped: dropped,
                        labels: recs.map(function (r) { return r.label; }), keys: keys, potentialLeaks: leaks,
                        notes: 'counts and bytes from the existing owners at the snapshots taken by hand; tex.*: an RGBA8 estimate of the live textures, not GPU memory; heap: Chromium only, before any collection (never listed in potentialLeaks; bench-client --eval measures the heap after a forced GC); cumulative.*: totals that only grow; highWater (tileQ.peakBytes): the largest value so far, not a live resource; incomplete: pixi.nodes / pixi.shown when a stage walk was cut at 20000 nodes (lower bounds); null: not available (a lost renderer is null, never 0); potentialLeak: the floor of each third of the snapshots rises past the slack (a hint, not a proof); boundedRetention: it varies but its floor does not keep rising' // i18n-ok: developer report JSON
                    };
                },
                reset: function () { recs = []; dropped = 0; t0 = 0; }
            };
            return api;
        })(),
        isEnabled() {
            return this.enabled || (typeof defaultmapsettings !== 'undefined' && !!defaultmapsettings.showDevConsole);
        },
        sync() {
            var want = this.isEnabled();
            if (want && !this.hudVisible) { this.hudVisible = true; this._createHUD(); }
            if (!want && this.hudVisible) { this.hudVisible = false; if (this.hudEl) { this.hudEl.remove(); this.hudEl = null; } }
            /* the role timing follows the developer mode's switch, on its changes only (#225 PROF-06): a capture
             * started by hand stays on, and one stopped by hand keeps its report (net.start(true) leaves both) */
            if (want !== this._autoNet) { this._autoNet = want; if (want) { this._legacyReset(); this.net.start(true); } else this.net.stop(true); }
        },
        _autoNet: false,
        /* #225 PROF-10: last (the newest sample), and over the same window of the last 120 samples of each
         * part: the average ('-'), min and max (null) without a sample, n; frameCount / packetCount since the
         * profiler was switched on. Made by _refreshAvgs (HUD 4 times a second, printReport, capture snapshot) */
        stats: {
            frameMs: 0, frameAvgMs: '-', frameMinMs: null, frameMaxMs: null,
            cpuPct: 0, cpuAvgPct: '-',
            webglMs: 0, webglAvgMs: '-', webglMinMs: null, webglMaxMs: null,
            packetMs: 0, packetAvgMs: '-', packetMinMs: null, packetMaxMs: null,
            physicsMs: 0, physicsAvgMs: '-', physicsMinMs: null, physicsMaxMs: null,
            gridMs: 0, gridAvgMs: '-', gridMinMs: null, gridMaxMs: null,
            textMs: 0, textAvgMs: '-', textMinMs: null, textMaxMs: null,
            minimapMs: 0, minimapAvgMs: '-', minimapMinMs: null, minimapMaxMs: null,
            lbMs: 0, lbAvgMs: '-', lbMinMs: null, lbMaxMs: null,
            stepMs: 0, stepAvgMs: '-', stepMinMs: null, stepMaxMs: null,
            frameCount: 0, packetCount: 0
        },
        /* the samples in each part's window (PROF-10), made with the averages */
        windowN: {},
        /* the last time (ms) of each phase of the world frame step (core/world/frame-step.js
         * lmWorldFrameStep, in its order), set while the profiler is on */
        phases: { move: 0, camera: 0, cursor: 0, sort: 0, hide: 0, dl: 0, compare: 0, chat: 0 },
        /* the last 120 samples of each part in a ring (oldest at head - n) */
        _history: (function () {
            /** @type {Record<string, LmProfRing>} */
            var h: Record<string, LmProfRing> = {};
            ['frame', 'cpu', 'webgl', 'packet', 'physics', 'grid', 'text', 'minimap', 'lb', 'step'].forEach(function (c) { h[c] = { buf: new Float64Array(120), head: 0, n: 0 }; });
            return h;
        })(),
        /* the averages shown, made when shown (HUD 4 times a second, printReport) */
        _avgKeys: { frame: 'frameAvgMs', cpu: 'cpuAvgPct', webgl: 'webglAvgMs', packet: 'packetAvgMs', physics: 'physicsAvgMs', grid: 'gridAvgMs', text: 'textAvgMs', minimap: 'minimapAvgMs', lb: 'lbAvgMs', step: 'stepAvgMs' },
        _hudAt: -Infinity,
        _push(cat, ms) {
            var r = this._history[cat];
            if (!r) return;
            r.buf[r.head] = ms;
            r.head = r.head === 119 ? 0 : r.head + 1;
            if (r.n < 120) r.n++;
        },
        _avg(cat) {
            var r = this._history[cat];
            if (!r || !r.n) return '0.00';
            /* oldest first, the order the sum always had */
            var sum = 0, i = r.head - r.n;
            if (i < 0) i += 120;
            for (var k = 0; k < r.n; k++) { sum += r.buf[i]; if (++i === 120) i = 0; }
            return (sum / r.n).toFixed(cat === 'cpu' ? 1 : 2);
        },
        /* the averages, and (PROF-10) min, max and n of the same window */
        _refreshAvgs() {
            for (var c in this._avgKeys) {
                var r = this._history[c], n = r.n, mn = Infinity, mx = -Infinity;
                this.stats[this._avgKeys[c]] = n ? this._avg(c) : '-';
                this.windowN[c] = n;
                if (c === 'cpu') continue;
                for (var k = 0; k < n; k++) { var v = r.buf[k]; if (v < mn) mn = v; if (v > mx) mx = v; }
                this.stats[(c + 'MinMs') as `${LmProfTimed}MinMs`] = n ? mn : null;
                this.stats[(c + 'MaxMs') as `${LmProfTimed}MaxMs`] = n ? mx : null;
            }
        },
        /* the profiler switched on (sync): every window, last value and count starts empty (PROF-10) */
        _legacyReset() {
            for (var c in this._history) { this._history[c].head = 0; this._history[c].n = 0; }
            var s = this.stats;
            for (var a in this._avgKeys) {
                s[this._avgKeys[a]] = '-';
                if (a === 'cpu') { s.cpuPct = 0; continue; }
                s[(a + 'Ms') as `${LmProfTimed}Ms`] = 0;
                s[(a + 'MinMs') as `${LmProfTimed}MinMs`] = null;
                s[(a + 'MaxMs') as `${LmProfTimed}MaxMs`] = null;
            }
            s.frameCount = 0; s.packetCount = 0; this.windowN = {};
            this._lastFrameTs = 0; this._hudAt = -Infinity;
        },
        _recordMetric(cat, msKey, ms) {
            if (!this.isEnabled()) return;
            this.stats[msKey] = ms;
            this._push(cat, ms);
        },
        recordFrame(ms) {
            if (this.gpuOn) this.gpu.frame();
            this.sync();
            if (this.netOn) this.net.frame(ms);
            if (!this.isEnabled()) return;
            var now = performance.now();
            var delta = this._lastFrameTs > 0 ? now - this._lastFrameTs : 0;
            this._lastFrameTs = now;
            /* #225 PROF-07: Render CPU Occupancy, the frame's render CPU over the interval since the last recorded
             * frame (not the page's or the main thread's CPU load); no sample at the first frame or after a gap
             * past 250 ms (a hidden page, a pause, a stall: its baseline starts again) */
            if (delta > 0 && delta <= 250) {
                var cpu = Math.min(100, (ms / delta) * 100);
                this.stats.cpuPct = cpu;
                this._push('cpu', cpu);
            }
            this.stats.frameCount++;
            this._recordMetric('frame', 'frameMs', ms);
            if (!this.hudEl) this._createHUD();
            /* the HUD 4 times a second */
            if (now - this._hudAt >= 250) { this._hudAt = now; this._updateHUD(); }
        },
        /* with a role timing capture on, the renderFrame scopes also feed its per-frame exclusive CPU (#225 3A, net.scope) */
        recordWebGL(ms) { if (this.netOn) this.net.scope(2, ms); if (this.isEnabled()) this._recordMetric('webgl', 'webglMs', ms); },
        recordPacket(ms) {
            if (!this.isEnabled()) return;
            this.stats.packetCount++;
            this._recordMetric('packet', 'packetMs', ms);
        },
        recordPhysics(ms) { if (this.netOn) this.net.scope(1, ms); if (this.isEnabled()) this._recordMetric('physics', 'physicsMs', ms); },
        recordGrid(ms) { if (this.netOn) this.net.scope(0, ms); if (this.isEnabled()) this._recordMetric('grid', 'gridMs', ms); },
        recordText(ms) { if (this.isEnabled()) this._recordMetric('text', 'textMs', ms); },
        recordMinimap(ms) { if (this.netOn) this.net.scope(3, ms); if (this.isEnabled()) this._recordMetric('minimap', 'minimapMs', ms); },
        recordLeaderboard(ms) { if (this.isEnabled()) this._recordMetric('lb', 'lbMs', ms); },
        /* a phase of the world frame step that started at start (performance.now()): its time
         * goes to phases (and, with the role timing on, its histogram: no clock read of its own);
         * returns its end, the next phase's start (the caller checked isEnabled) */
        recordPhase(name, start) {
            var end = performance.now();
            this.phases[name] = end - start;
            if (this.netOn) this.net.phase(name, end - start);
            return end;
        },
        /* the whole world frame step (lmWorldFrameStep; "prepare", D-02) */
        recordStep(ms) {
            if (this.netOn) this.net.phase('step', ms);
            if (this.isEnabled()) this._recordMetric('step', 'stepMs', ms);
        },
        toggleHUD() {
            this.enabled = !this.enabled;
            this.hudVisible = this.enabled;
            if (this.hudVisible) {
                this._createHUD();
            } else if (this.hudEl) {
                this.hudEl.remove();
                this.hudEl = null;
            }
        },
        _createHUD() {
            if (this.hudEl || !document.body) return;
            var el = document.createElement('div');
            el.id = 'client-profiler-hud';
            /* #200: the HUD's colours (Themes > HUD: --lm-hud-bg / --lm-hud-tc / --lm-hud-mc), as the other HUD boxes */
            el.style.cssText = 'position:fixed;top:12px;left:12px;z-index:999999;background:var(--lm-hud-bg,rgba(15,15,25,0.88));color:var(--lm-hud-tc,#00ffcc);font-family:Consolas,monospace;font-size:11px;line-height:1.4;padding:8px 12px;border-radius:var(--lm-radius,6px);border:1px solid var(--lm-hud-mc,rgba(0,255,204,0.4));pointer-events:none;box-shadow:0 4px 15px rgba(0,0,0,0.5);min-width:210px;';
            document.body.appendChild(el);
            this.hudEl = el;
            this._updateHUD();
        },
        _updateHUD() {
            if (!this.hudEl) return;
            this._refreshAvgs();
            var s = this.stats;
            this.hudEl.innerHTML =
                '<div style="font-weight:bold;color:#fff;border-bottom:1px solid #334;margin-bottom:4px;padding-bottom:2px;">⚡ ' + lmT('game2.profTitle') + '</div>' +
                '<div><b>' + lmT('game2.profCpu') + ':</b> <span style="color:#ffcc00;font-weight:bold;">' + (s.cpuAvgPct === '-' ? '-' : s.cpuAvgPct + '%') + '</span></div>' +
                '<div><b>' + lmT('game2.profFrame') + ':</b> ' + lmT('game2.profMs', [s.frameMs.toFixed(2), s.frameAvgMs]) + '</div>' +
                '<div><b>' + lmT('game2.profWebgl') + ':</b> ' + lmT('game2.profMs', [s.webglMs.toFixed(2), s.webglAvgMs]) + '</div>' +
                '<div><b>' + lmT('game2.profText') + ':</b> ' + lmT('game2.profMs', [s.textMs.toFixed(2), s.textAvgMs]) + '</div>' +
                '<div><b>' + lmT('game2.profPacket') + ':</b> ' + lmT('game2.profMs', [s.packetMs.toFixed(2), s.packetAvgMs]) + '</div>' +
                '<div><b>' + lmT('game2.profPhysics') + ':</b> ' + lmT('game2.profMs', [s.physicsMs.toFixed(2), s.physicsAvgMs]) + '</div>' +
                '<div><b>' + lmT('game2.profLb') + ':</b> ' + s.lbMs.toFixed(2) + 'ms</div>' + this._hudRows();
        },
        /* #225 3G: the compact rows of the role timing in the same HUD (its theme colours; '-': no sample yet) */
        _hudRows() {
            var h = this.netOn ? this.net.hud() : null;
            if (!h) return '';
            var f = function (v: number | null, u: string) { return v === null ? '-' : (Math.round(v * 10) / 10) + u; };
            return '<div style="border-top:1px solid var(--lm-hud-mc,#334);margin-top:4px;padding-top:2px;"><b>' + lmT('game2.profFps') + ':</b> ' + f(h.fps, '') + '</div>' +
                '<div><b>' + lmT('game2.profP99') + ':</b> ' + f(h.p99Interval, 'ms') + '</div>' +
                '<div><b>' + lmT('game2.profRtt') + ':</b> ' + f(h.rtt, 'ms') + '</div>' +
                '<div><b>' + lmT('game2.profI2s') + ':</b> ' + f(h.inputToSend, 'ms') + '</div>' +
                '<div><b>' + lmT('game2.profStalls') + ':</b> ' + f(h.stallsPerMinute, '') + '</div>' +
                '<div><b>' + lmT('game2.profAge') + ':</b> ' + f(h.worldAge, 'ms') + '</div>';
        },
        printReport() {
            this._refreshAvgs();
            var S = this.stats, W = this.windowN, frameAvg = parseFloat(S.frameAvgMs);
            /* #225 PROF-07 / PROF-10: one window per part (its last 120 samples, n of them); a share of the
             * mean frame only for the scopes inside each frame (they nest: never summed); the packet and the
             * leaderboard are sampled per message / update, never divided by a frame */
            var row = function (c: LmProfTimed, perFrame: boolean, label?: string) {
                var avg = parseFloat(S[(c + 'AvgMs') as `${LmProfTimed}AvgMs`]), mn = S[(c + 'MinMs') as `${LmProfTimed}MinMs`], mx = S[(c + 'MaxMs') as `${LmProfTimed}MaxMs`];
                return { 'Last': S[(c + 'Ms') as `${LmProfTimed}Ms`].toFixed(2) + 'ms', 'Avg': avg === avg ? avg.toFixed(2) + 'ms' : '-', 'Min': mn === null ? '-' : mn.toFixed(2) + 'ms', 'Max': mx === null ? '-' : mx.toFixed(2) + 'ms',
                    'n': W[c] || 0, 'of mean frame': label || (perFrame && avg === avg && frameAvg > 0 ? ((avg / frameAvg) * 100).toFixed(1) + '%' : '-') };
            };
            var cpuAvg = parseFloat(S.cpuAvgPct);
            console.group('%c ⚡ LegendMod Subsystem Performance Profiler ⚡ ', 'background: #1e1e2e; color: #00e5ff; font-weight: bold; font-size: 14px; padding: 4px;');
            console.table({
                '0. Render CPU Occupancy (frame CPU / frame interval)': { 'Last': W['cpu'] ? S.cpuPct.toFixed(1) + '%' : '-', 'Avg': cpuAvg === cpuAvg ? cpuAvg.toFixed(1) + '%' : '-', 'Min': '-', 'Max': '-', 'n': W['cpu'] || 0, 'of mean frame': 'not the total CPU load' },
                '1. Total Frame Draw': row('frame', false, '100%'),
                '2. WebGL2 Batch Submit (CPU)': row('webgl', true),
                '3. Grid & Map Borders': row('grid', true),
                '4. Nick & Mass Text': row('text', true),
                '5. Rings & HUD pass (minimapMs)': row('minimap', true),
                '6. Leaderboard Processing (per update)': row('lb', false, 'per update'),
                '7. Packet 16 Decode (WS, per packet)': row('packet', false, 'per packet'),
                '8. Physics & Jelly Motion': row('physics', true),
                '9. World Frame Step': row('step', true)
            });
            console.log('Each row: its own last 120 samples (n); min and max of the same window. The scopes nest (do not add them up); per update / per packet rows are not frame shares.'); // i18n-ok: developer console report
            console.log('World frame step phases (ms, last frame):', Object.assign({}, this.phases));
            console.log('Total Frames Sampled:', this.stats.frameCount, '| Packets Processed:', this.stats.packetCount);
            console.log('Counters:', this.counters.report());
            if (this.netOn) console.log('Roles:', this.net.report());
            /* a GPU capture's report once one ran (clientProfiler.gpu.start) */
            if (this.gpu.report().epoch) console.log('GPU (partial scopes, not full GPU cost):', this.gpu.report());
            /* #115 P07: the texture memory estimate of the PixiJS renderer, made here only (not per frame) */
            var dr = window.drawRender, tm = dr && typeof dr._lmPixiTexMemEstimate === 'function' ? dr._lmPixiTexMemEstimate() : null;
            if (tm) {
                var mb: Record<string, string> = {};
                for (var k in tm) mb[k] = (tm[k as keyof LmTexMemEstimate] / 1048576).toFixed(1);
                console.log('Texture memory estimate (MB, width x height x 4 of the live PixiJS textures; not measured GPU memory):', mb);
            }
            /* #225 3F: the resource snapshots taken by hand (clientProfiler.resources.snapshot(label)) */
            if (this.resources.list().length) console.log('Resources (snapshots taken by hand):', this.resources.compare());
            console.groupEnd();
        }
    };

    window.lmCounters = window.clientProfiler.counters;
    /* Read-only copy of the main connection's state (ws-client.js _lmConnTable): the state, the
     * event that set it, for how long, and the last steps. Shown by lmCounters.report(). */
    window.lmConnState = function () {
        var lm = window.legendmod;
        if (!lm) return null;
        return { state: lm._lmConnState || 'idle', why: lm._lmConnWhy || '', forMs: lm._lmConnAt ? Date.now() - lm._lmConnAt : null, recent: (lm._lmConnLog || []).join(' > ') };
    };
    window.toggleClientProfilerHUD = function () {
        if (window.clientProfiler) window.clientProfiler.toggleHUD();
    };
    /* set above, before this console helper can run */
    window.printClientProfile = function () { /** @type {LmClientProfiler} */ ((window.clientProfiler) as LmClientProfiler).printReport(); };
    window.startProfile = /** @param {string} [label] */ function (label?: string) { console.profile(label || 'LegendMod_ClientProfile'); };
    window.stopProfile = /** @param {string} [label] */ function (label?: string) { console.profileEnd(label || 'LegendMod_ClientProfile'); };
/* The bold "[SERVER]:" style prefix of the toasts in the chosen language (game2.tag.* in developers/i18n/src/game2.json). */
})();
/** @param {string} tag @returns {string} '<b>[tag]:</b> ' */
function _lmG2Tag(tag: string): string { /* i18n-ok: the key is game2.tag.<tag> */ return '<b>[' + window.lmT('game2.tag.' + tag) + ']:</b> '; }

/*
 * Select the actual smallest/biggest player cell by size.
 *
 * NEVER assume playerCells[] is sorted.
 * Multibox, removal, interpolation and packet ordering can all invalidate
 * the old [0] / [length - 1] assumption.
 */
/**
 * @param {ArrayLike<LmCell | null | undefined> | null | undefined} players
 * @param {boolean} selectBiggest
 * @returns {LmCell | null} the biggest (or smallest) cell of the list, null for none
 */
function pickPlayerCellBySize(players: ArrayLike<LmCell | null | undefined> | null | undefined, selectBiggest: boolean): LmCell | null {
    if (!players || !players.length) {
        return null;
    }

    var selected = null;
    var selectedSize =
        selectBiggest
            ? -Infinity
            : Infinity;

    for (
        var i = 0;
        i < players.length;
        i++
    ) {
        var cell =
            players[i];

        if (!cell) {
            continue;
        }

        /*
         * targetSize is the latest authoritative server radius.
         * Fall back to interpolated size when targetSize is unavailable.
         */
        var size =
            Number(
                cell.targetSize
            );

        if (
            !Number.isFinite(size) ||
            size <= 0
        ) {
            size =
                Number(
                    cell.size
                );
        }

        if (
            !Number.isFinite(size) ||
            size <= 0
        ) {
            continue;
        }

        if (
            !selected ||
            (
                selectBiggest
                    ? size > selectedSize
                    : size < selectedSize
            )
        ) {
            selected =
                cell;

            selectedSize =
                size;
        }
    }

    return selected;
}

window._lmG2Tag = _lmG2Tag;
window.pickPlayerCellBySize = pickPlayerCellBySize;
/* Diagnostics may have been enabled before this owner finished loading. */
try { if (window.lmDiag && window.lmDiag.enabled() && window.clientProfiler.freeze.setDiagnosticEnabled) window.clientProfiler.freeze.setDiagnosticEnabled(true); } catch (e) { }
window._lmCore_profiler = true;
