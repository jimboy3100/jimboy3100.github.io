// @ts-check
/* opcode-readers.js — the byte readers of the game opcodes that both the main connection
 * (LM._lmHandlePacket, world/packet-dispatcher.js) and every spect.js connection (Spect.handleMessage)
 * decode: 17 camera, 32 own cell, 49 private leaderboard, 53/54 leaderboard, 64 border, 69 ghost
 * cells, 241 cipher key and 242 server time. Each reads bytes only (no connection, world or page
 * state, no translation, no counter) and changes nothing: it returns what the packet holds, or null
 * when the packet is too short for it. What a packet means stays with each caller, on its own
 * connection: its own checks (camera scale range, border acceptance), its own state (board, ghosts,
 * keys, clock) and its own errors (the main connection's warnings, a Spect's _lmDecodeError).
 * 18 (ClearAll), 20 (ClearOwned) and 85 (captcha) carry no payload: there is nothing to read.
 * All offsets are from the start of the view (at: the first byte after the opcode, or after the
 * header the caller has read); names are handed to the caller's decoder as the bytes before their 0.
 */
/** the server camera (opcode 17) */
interface LmOpCamera { x: number; y: number; scale: number; }
/** the map border (opcode 64): gameType -1 when the packet ends after the border */
interface LmOpBorder { minX: number; minY: number; maxX: number; maxY: number; gameType: number; }
/** one row of a 53/54 board as sent: flags (2 name, 4 id, 8 own row, 16 friend) */
interface LmOpBoardRow { flags: number; nick: string; wireId: number; hasWireId: boolean; }
/** a 53/54 board: header54 the raw 54 header (-1: none read), cut '' when the board is whole */
interface LmOpBoard { header54: number; rows: LmOpBoardRow[]; cut: '' | 'header' | 'name' | 'id'; }
/** one row of a 49 board (private servers): isMe the u32 flag, nick decoded by the caller */
interface LmOpBoard49Row { isMe: boolean; nick: string; }
/** one opcode-69 ghost cell as sent (raw server coordinates); tail: the record's last byte (not known) */
interface LmOpGhost { x: number; y: number; mass: number; size: number; tail: number; }
/** opcode 69: ghosts null when the packet is too short for count records */
interface LmOpGhosts { count: number; ghosts: LmOpGhost[] | null; }
/** opcode 241: the protocol key and the server version bytes after it (a view, not a copy) */
interface LmOpCipher { key: number; version: Uint8Array; }

var lmOpcodeReaders = {
    /** the index of the 0 that ends the text starting at at, -1 when the packet ends first
     * @param {DataView} view @param {number} at @returns {number} */
    zEnd(view: DataView, at: number): number {
        for (var n = view.byteLength; at < n; at++) if (view.getUint8(at) === 0) return at;
        return -1;
    },
    /** the bytes from at to end (a view of the same buffer)
     * @param {DataView} view @param {number} at @param {number} end @returns {Uint8Array} */
    bytes(view: DataView, at: number, end: number): Uint8Array {
        return new Uint8Array(view.buffer, view.byteOffset + at, end - at);
    },
    /** the bytes as one char each (latin1), for a caller that decodes UTF-8 itself
     * @param {Uint8Array} b @returns {string} */
    latin1(b: Uint8Array): string {
        var t = '';
        for (var i = 0; i < b.length; i++) t += String.fromCharCode(b[i]);
        return t;
    },
    /** opcode 17: f32 x, f32 y, f32 scale @param {DataView} view @param {number} at @returns {LmOpCamera | null} */
    camera17(view: DataView, at: number): LmOpCamera | null {
        if (view.byteLength < at + 12) return null;
        return { x: view.getFloat32(at, true), y: view.getFloat32(at + 4, true), scale: view.getFloat32(at + 8, true) };
    },
    /** opcode 32: the u32 id of a new own cell @param {DataView} view @param {number} at @returns {number | null} */
    ownCell32(view: DataView, at: number): number | null {
        return view.byteLength < at + 4 ? null : view.getUint32(at, true);
    },
    /** opcode 53, or a raw 54 (raw54: a u16 header first): rows of {u8 flags, [name\0 if 2], [u32 id if 4]}
     * until the end of the packet. A cut header, a name without its 0 or an id without its 4 bytes
     * ends the board there (cut says which; the rows before it are returned).
     * @param {DataView} view @param {number} at @param {boolean} raw54
     * @param {(b: Uint8Array) => string} name the caller's name decoder @returns {LmOpBoard} */
    board53(view: DataView, at: number, raw54: boolean, name: (b: Uint8Array) => string): LmOpBoard {
        var n = view.byteLength, header = -1;
        /** @type {LmOpBoardRow[]} */
        var rows: LmOpBoardRow[] = [];
        if (raw54) {
            if (at + 2 > n) return { header54: -1, rows: rows, cut: 'header' };
            header = view.getUint16(at, true);
            at += 2;
        }
        while (at < n) {
            var flags = view.getUint8(at++), nick = '', wireId = 0, hasWireId = false;
            if (flags & 2) {
                var end = this.zEnd(view, at);
                if (end < 0) return { header54: header, rows: rows, cut: 'name' };
                nick = name(this.bytes(view, at, end));
                at = end + 1;
            }
            if (flags & 4) {
                if (at + 4 > n) return { header54: header, rows: rows, cut: 'id' };
                wireId = view.getUint32(at, true);
                hasWireId = true;
                at += 4;
            }
            rows.push({ flags: flags, nick: nick, wireId: wireId, hasWireId: hasWireId });
        }
        return { header54: header, rows: rows, cut: '' };
    },
    /** opcode 49 (private servers, not Garix): u32 count, then count rows of {u32 isMe, name\0}.
     * null when the count, a row or a name's 0 is missing, or more than maxRows rows are announced.
     * @param {DataView} view @param {number} at @param {number} maxRows
     * @param {(b: Uint8Array) => string} name the caller's name decoder @returns {LmOpBoard49Row[] | null} */
    board49(view: DataView, at: number, maxRows: number, name: (b: Uint8Array) => string): LmOpBoard49Row[] | null {
        var n = view.byteLength;
        if (at + 4 > n) return null;
        var count = view.getUint32(at, true);
        at += 4;
        if (count > maxRows) return null;
        /** @type {LmOpBoard49Row[]} */
        var rows: LmOpBoard49Row[] = [];
        for (var i = 0; i < count; i++) {
            if (at + 4 > n) return null;
            var isMe = !!view.getUint32(at, true);
            var end = this.zEnd(view, at + 4);
            if (end < 0) return null;
            rows.push({ isMe: isMe, nick: name(this.bytes(view, at + 4, end)) });
            at = end + 1;
        }
        return rows;
    },
    /** opcode 69: u16 count, then count records of 13 bytes {i32 x, i32 y, u32 mass, u8}; size is
     * the cell size of the mass. null without the count, ghosts null when the records do not fit.
     * @param {DataView} view @param {number} at @returns {LmOpGhosts | null} */
    ghosts69(view: DataView, at: number): LmOpGhosts | null {
        if (view.byteLength < at + 2) return null;
        var count = view.getUint16(at, true);
        at += 2;
        if (at + count * 13 > view.byteLength) return { count: count, ghosts: null };
        /** @type {LmOpGhost[]} */
        var ghosts: LmOpGhost[] = [];
        for (var i = 0; i < count; i++, at += 13) {
            var mass = view.getUint32(at + 8, true);
            ghosts.push({ x: view.getInt32(at, true), y: view.getInt32(at + 4, true), mass: mass, size: ~~Math.sqrt(100 * mass), tail: view.getUint8(at + 12) });
        }
        return { count: count, ghosts: ghosts };
    },
    /** opcode 64: f64 minX, minY, maxX, maxY, then (Expanding Land) an optional u32 game type
     * @param {DataView} view @param {number} at @returns {LmOpBorder | null} */
    border64(view: DataView, at: number): LmOpBorder | null {
        if (view.byteLength < at + 32) return null;
        return {
            minX: view.getFloat64(at, true), minY: view.getFloat64(at + 8, true),
            maxX: view.getFloat64(at + 16, true), maxY: view.getFloat64(at + 24, true),
            gameType: view.byteLength >= at + 36 ? view.getUint32(at + 32, true) : -1
        };
    },
    /** opcode 241: u32 protocol key, then the server version (the rest of the packet)
     * @param {DataView} view @param {number} at @returns {LmOpCipher | null} */
    cipher241(view: DataView, at: number): LmOpCipher | null {
        if (view.byteLength < at + 4) return null;
        return { key: view.getUint32(at, true), version: this.bytes(view, at + 4, view.byteLength) };
    },
    /** opcode 242: the server time, u32 seconds, as milliseconds
     * @param {DataView} view @param {number} at @returns {number | null} */
    clock242(view: DataView, at: number): number | null {
        return view.byteLength < at + 4 ? null : view.getUint32(at, true) * 1000;
    }
};
window._lmCore_opcode_readers = true;
