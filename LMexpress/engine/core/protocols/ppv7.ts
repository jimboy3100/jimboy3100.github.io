// @ts-check
/* ppv7.js — the team relay codec of Legend Mod (ARCH-A17): PPv7 opcode 16 (the teammates' batch),
 * opcode 20 (one player's nick, skin and colours) and opcode 9 (the Delta room registration). Bytes
 * only: no connection, application, page or translation state, no warning. The relay socket is not a
 * game connection and has no adapter here; what a record means (the teammate list and its cap, the
 * skin cache, the target, the map orientation) and every warning stay with app/app-ppv7.js. The wire
 * formats never change: Legend Mod and Delta clients share them (Delta is read-only).
 */
/** one opcode-16 record as sent; a field the record does not carry stays absent */
interface LmPpv7Record {
    playerID: number;
    nick?: string;
    customSkin?: string;
    customColor?: string;
    pSkin?: string;
    pColor?: string;
    posX?: number;
    posY?: number;
    mass?: number;
    alive?: boolean;
    quadrant?: number;
    clientID?: number;
}
/** one opcode-16 record to send on /delta7 (Delta's ppv7.write): a field set is written with its flag */
interface LmV7Out {
    playerID: number;
    clientID: number;
    nick?: string;
    customSkin?: string;
    customColor?: number;
    pColor?: number;
    x?: number;
    y?: number;
    mass?: number;
    alive?: boolean;
    quadrant?: number;
}
/** opcode 25 (Delta's chat) as read */
interface LmV7Chat { type: number; userID: number; playerID: number; targetID: number; nick: string; text: string; }
/** an opcode-16 batch: the records before the first cut one, malformed when a record was cut */
interface LmPpv7Batch { records: LmPpv7Record[]; malformed: boolean; }
/** opcode 20 as sent */
interface LmPpv7Player { id: number; nick: string; skinURL: string; customColor: string; defaultColor: string; }

var lmPpv7Codec = {
    /** opcode 16: from byte 1, records of u16 player id (0 ends the batch), u8 top flags (0: no
     * record), top & 1 u8 down flags; down & 1 u16 client id (Delta's connection id, kept as clientID), & 2 nick, & 4 custom skin,
     * & 8 custom colour, & 16 skin, & 32 colour (texts: u8 length then UTF-16 units; colours: 3 bytes),
     * & 64 u32 account id (skipped); top & 2 i16 x, i16 y, u32 mass, & 4 u8 alive, & 8 i8 quadrant.
     * A trailing single byte ends the batch; a record cut short ends it as malformed. null: no packet.
     * @param {DataView} view @returns {LmPpv7Batch | null} */
    read16(view: DataView): LmPpv7Batch | null {
        return lmPpv7Codec.walk16(view, null);
    },
    /** read16's walk; onRecord sees each record that has flags with its bytes [start, end) (from its
     * player id). Also keeps the u16 client id of down flag 1 (Delta's connection id) on the record.
     * @param {DataView} view @param {((rec: LmPpv7Record, start: number, end: number) => void) | null} onRecord
     * @returns {LmPpv7Batch | null} */
    walk16(view: DataView, onRecord: ((rec: LmPpv7Record, start: number, end: number) => void) | null): LmPpv7Batch | null {
        if (!view || view.byteLength < 1) return null;
        var offset = 1;
        var records: LmPpv7Record[] = [];
        function hasBytes(count: number): boolean {
            return count >= 0 && offset + count <= view.byteLength;
        }
        function readUTF16(): string | null {
            if (!hasBytes(1)) return null;
            var len = view.getUint8(offset++);
            if (!hasBytes(len * 2)) return null;
            var str = '';
            for (var i = 0; i < len; i++) {
                str += String.fromCharCode(view.getUint16(offset, true));
                offset += 2;
            }
            return str;
        }
        function readColor(): string | null {
            if (!hasBytes(3)) return null;
            var hex = '#';
            for (var i = 0; i < 3; i++) hex += view.getUint8(offset++).toString(16).padStart(2, '0');
            return hex;
        }
        /* one record from offset; false when it is cut short */
        function readRecord(rec: LmPpv7Record, top: number): boolean {
            var down = 0, s: string | null;
            if (top & 1) {
                if (!hasBytes(1)) return false;
                down = view.getUint8(offset++);
            }
            if (down & 1) {
                if (!hasBytes(2)) return false;
                rec.clientID = view.getUint16(offset, true); /* the sender's connection id */
                offset += 2;
            }
            if (down & 2) { if ((s = readUTF16()) === null) return false; rec.nick = s; }
            if (down & 4) { if ((s = readUTF16()) === null) return false; rec.customSkin = s; }
            if (down & 8) { if ((s = readColor()) === null) return false; rec.customColor = s; }
            if (down & 16) { if ((s = readUTF16()) === null) return false; rec.pSkin = s; }
            if (down & 32) { if ((s = readColor()) === null) return false; rec.pColor = s; }
            if (down & 64) {
                if (!hasBytes(4)) return false;
                offset += 4; /* the u32 account id (not used) */
            }
            if (top & 2) {
                if (!hasBytes(8)) return false;
                rec.posX = view.getInt16(offset, true);
                rec.posY = view.getInt16(offset + 2, true);
                rec.mass = view.getUint32(offset + 4, true);
                offset += 8;
            }
            if (top & 4) {
                if (!hasBytes(1)) return false;
                rec.alive = Boolean(view.getUint8(offset++));
            }
            if (top & 8) {
                if (!hasBytes(1)) return false;
                rec.quadrant = view.getInt8(offset++);
            }
            return true;
        }
        while (hasBytes(2)) {
            var start = offset;
            var playerID = view.getUint16(offset, true);
            offset += 2;
            if (playerID === 0) break;
            if (!hasBytes(1)) return { records: records, malformed: true };
            var top = view.getUint8(offset++);
            if (!top) continue;
            var rec: LmPpv7Record = { playerID: playerID };
            if (!readRecord(rec, top)) return { records: records, malformed: true };
            records.push(rec);
            if (onRecord) onRecord(rec, start, offset);
            if (records.length >= 512) return { records: records, malformed: true };
        }
        return { records: records, malformed: false };
    },
    /** opcode 20: u32 player id at byte 1, then nick, skin URL, custom colour and colour, each UTF-16
     * units ended by a 0 unit; null when the packet is under 5 bytes or a text is not ended
     * @param {DataView} view @returns {LmPpv7Player | null} */
    read20(view: DataView): LmPpv7Player | null {
        if (!view || view.byteLength < 5) return null;
        var offset = 5;
        function readZeroTerminatedUTF16(): string | null {
            var text = '';
            while (offset + 1 < view.byteLength) {
                var codeUnit = view.getUint16(offset, true);
                offset += 2;
                if (codeUnit === 0) return text;
                text += String.fromCharCode(codeUnit);
            }
            return null;
        }
        var nick = readZeroTerminatedUTF16();
        var skinURL = readZeroTerminatedUTF16();
        var customColor = readZeroTerminatedUTF16();
        var defaultColor = readZeroTerminatedUTF16();
        if (nick === null || skinURL === null || customColor === null || defaultColor === null) return null;
        return { id: view.getUint32(1, true), nick: nick, skinURL: skinURL, customColor: customColor, defaultColor: defaultColor };
    },
    /** opcode 20 as read20 reads it
     * @param {number} playerID @param {string} nick @param {string} skinURL @param {string} customColor
     * @param {string} playerColor @returns {DataView} */
    write20(playerID: number, nick: string, skinURL: string, customColor: string, playerColor: string): DataView {
        var strings = [nick, skinURL, customColor, playerColor];
        var size = 5;
        for (var s = 0; s < strings.length; s++) size += (strings[s] || '').length * 2 + 2;
        var view = new DataView(new ArrayBuffer(size));
        view.setUint8(0, 20);
        view.setUint32(1, playerID, true);
        var offset = 5;
        for (var k = 0; k < strings.length; k++) {
            var str = strings[k] || '';
            for (var i = 0; i < str.length; i++) {
                view.setUint16(offset, str.charCodeAt(i), true);
                offset += 2;
            }
            view.setUint16(offset, 0, true);
            offset += 2;
        }
        return view;
    },
    /** opcode 9, the Delta room registration: server token, clan tag, region, game mode and party
     * token, each a u8 length (the caller cuts them to 255) then UTF-16 units
     * @param {string} serverToken @param {string} clanTag @param {string} region @param {string} gamemode
     * @param {string} partyToken @returns {DataView} */
    write9(serverToken: string, clanTag: string, region: string, gamemode: string, partyToken: string): DataView {
        var strings = [serverToken, clanTag, region, gamemode, partyToken];
        var size = 1;
        for (var s = 0; s < strings.length; s++) size += 1 + (strings[s] || '').length * 2;
        var view = new DataView(new ArrayBuffer(size));
        view.setUint8(0, 9);
        var offset = 1;
        for (var k = 0; k < strings.length; k++) {
            var str = strings[k] || '';
            view.setUint8(offset++, str.length & 0xFF);
            for (var i = 0; i < str.length; i++) {
                view.setUint16(offset, str.charCodeAt(i), true);
                offset += 2;
            }
        }
        return view;
    },
    /** the relay's game mode label of LM's mode (opcode 18 on /ws, Delta's AgarioGamemodeLabel on /delta7) */
    modeLabel(gameMode: string): string {
        switch (gameMode) {
            case ':battleroyale': return 'BTR';
            case ':teams': return 'TMS';
            case ':experimental': return 'EXP';
            case ':party': return 'PTY';
        }
        return 'FFA';
    },
    /* ─── /delta7 (Delta's own relay protocol, the opt-in "Team relay: Delta v7"): the bytes of Delta's
     * client (DeltaClient/js/Communications/RootSocket.obf.ts, deltaProtocol.ts and the Shared Writer:
     * little endian, a u8-length text is cut to 255 UTF-16 units, u24 colours big endian). Only the
     * packets below ever go out on /delta7; LM's /ws packets never do. ─── */
    /** a writer of at most cap bytes as Delta's Writer writes */
    _v7Writer(cap: number): LmV7Writer {
        var view = new DataView(new ArrayBuffer(cap));
        var w: LmV7Writer = {
            o: 0,
            u8: function (n: number) { view.setUint8(w.o++, n); },
            i8: function (n: number) { view.setInt8(w.o++, n); },
            u16: function (n: number) { view.setUint16(w.o, n, true); w.o += 2; },
            i16: function (n: number) { view.setInt16(w.o, n, true); w.o += 2; },
            u24: function (n: number) { w.u8((n >>> 16) & 255); w.u8((n >>> 8) & 255); w.u8(n & 255); },
            u32: function (n: number) { view.setUint32(w.o, n, true); w.o += 4; },
            i32: function (n: number) { view.setInt32(w.o, n, true); w.o += 4; },
            /* writeUTF16StringZero */
            s16z: function (s: string) { for (var i = 0; i < s.length; i++) w.u16(s.charCodeAt(i)); w.u16(0); },
            /* writeUTF16StringLength */
            s16l: function (s: string) { if (s.length > 255) s = s.substring(0, 255); w.u8(s.length); for (var i = 0; i < s.length; i++) w.u16(s.charCodeAt(i)); },
            done: function () { return view.buffer.slice(0, w.o) as ArrayBuffer; }
        };
        return w;
    },
    /** the client's first frame: writeUInt16(0), two zero bytes (no opcode) */
    v7Handshake(): ArrayBuffer {
        return new ArrayBuffer(2);
    },
    /** 1 clientRegisterTab: [1][u32 tab id] */
    v7RegisterTab(tabID: number): ArrayBuffer {
        var w = lmPpv7Codec._v7Writer(5);
        w.u8(1); w.u32(tabID >>> 0);
        return w.done();
    },
    /** 2 clientRemoveTab: [2][u16 player id] */
    v7RemoveTab(playerID: number): ArrayBuffer {
        var w = lmPpv7Codec._v7Writer(3);
        w.u8(2); w.u16(playerID & 0xFFFF);
        return w.done();
    },
    /** 9 clientTokenTag as RootSocket.sendRoom sends it: [9][u8 flags] then each text UTF-16 ended by a
     * 0 unit; every one is a string there, so flags are 31. region: Delta's cut (the part before the
     * first '-', 'Private' for an address with s://) */
    v7Room(serverToken: string, clanTag: string, region: string, gameMode: string, partyToken: string): ArrayBuffer {
        var cut = region.indexOf('s://') < 0 ? region.split('-')[0]! : 'Private';
        var texts = [serverToken, clanTag, cut, gameMode, partyToken], cap = 2;
        for (var i = 0; i < texts.length; i++) cap += texts[i]!.length * 2 + 2;
        var w = lmPpv7Codec._v7Writer(cap);
        w.u8(9); w.u8(31);
        for (var k = 0; k < texts.length; k++) w.s16z(texts[k]!);
        return w.done();
    },
    /** 16, one record as ppv7.write writes it: down flags 2 nick, 4 custom skin, 8 custom colour (u24),
     * 32 colour (u24), with 1 (the connection id) whenever one is set; top 1 those, 2 i16 x, i16 y, u32
     * mass, 4 u8 alive, 8 i8 quadrant; then the u16 0 end. null when no field is set. */
    v7Players(rec: LmV7Out): ArrayBuffer | null {
        return lmPpv7Codec.v7PlayersBatch([rec]);
    },
    /** 16, one or more records in a single batch as ppv7.write writes it. Records without any flag set
     * are skipped; returns null when nothing is left. */
    v7PlayersBatch(recs: LmV7Out[]): ArrayBuffer | null {
        if (!recs || !recs.length) return null;
        var items: { rec: LmV7Out; top: number; down: number; pos: boolean }[] = [];
        var cap = 3;
        for (var i = 0; i < recs.length; i++) {
            var rec = recs[i];
            if (!rec) continue;
            var down = (rec.nick !== undefined ? 2 : 0) | (rec.customSkin !== undefined ? 4 : 0) | (rec.customColor !== undefined ? 8 : 0) | (rec.pColor !== undefined ? 32 : 0);
            if (down) down |= 1;
            var pos = rec.x !== undefined && rec.y !== undefined && rec.mass !== undefined;
            var top = (down ? 1 : 0) | (pos ? 2 : 0) | (rec.alive !== undefined ? 4 : 0) | (rec.quadrant !== undefined ? 8 : 0);
            if (!top) continue;
            cap += 3;
            if (down) {
                cap += 3;
                if (down & 2) cap += 1 + 2 * Math.min(rec.nick!.length, 255);
                if (down & 4) cap += 1 + 2 * Math.min(rec.customSkin!.length, 255);
                if (down & 8) cap += 3;
                if (down & 32) cap += 3;
            }
            if (pos) cap += 8;
            if (top & 4) cap += 1;
            if (top & 8) cap += 1;
            items.push({ rec: rec, top: top, down: down, pos: pos });
        }
        if (!items.length) return null;
        var w = lmPpv7Codec._v7Writer(cap);
        var clamp = function (n: number) { return Math.max(-32768, Math.min(32767, Math.round(n) || 0)); };
        w.u8(16);
        for (var k = 0; k < items.length; k++) {
            var item = items[k]!;
            var r = item.rec;
            w.u16(r.playerID & 0xFFFF); w.u8(item.top);
            if (item.top & 1) {
                w.u8(item.down);
                w.u16(r.clientID & 0xFFFF);
                if (item.down & 2) w.s16l(r.nick!);
                if (item.down & 4) w.s16l(r.customSkin!);
                if (item.down & 8) w.u24(r.customColor!);
                if (item.down & 32) w.u24(r.pColor!);
            }
            if (item.pos) {
                w.i16(clamp(r.x!)); w.i16(clamp(r.y!)); w.u32(Math.max(0, Math.min(0xFFFFFFFF, Math.round(r.mass!) || 0)));
            }
            if (item.top & 4) w.u8(r.alive ? 1 : 0);
            if (item.top & 8) w.i8(r.quadrant!);
        }
        w.u16(0);
        return w.done();
    },
    /** 25 message: [25][u8 type 1 chat, 2 command][u16 connection][u16 player][u16 target] then nick and
     * text, each a u8 length and UTF-16 units */
    v7Chat(type: number, userID: number, playerID: number, targetID: number, nick: string, text: string): ArrayBuffer {
        var w = lmPpv7Codec._v7Writer(8 + 2 + 2 * Math.min(nick.length, 255) + 2 * Math.min(text.length, 255));
        w.u8(25); w.u8(type); w.u16(userID & 0xFFFF); w.u16(playerID & 0xFFFF); w.u16(targetID & 0xFFFF);
        w.s16l(nick); w.s16l(text);
        return w.done();
    },
    /** opcode 25 as read; null when it is cut short */
    v7ReadChat(view: DataView): LmV7Chat | null {
        if (!view || view.byteLength < 9) return null;
        var o = 8;
        function text(): string | null {
            if (o + 1 > view.byteLength) return null;
            var len = view.getUint8(o++), s = '';
            if (o + len * 2 > view.byteLength) return null;
            for (var i = 0; i < len; i++, o += 2) s += String.fromCharCode(view.getUint16(o, true));
            return s;
        }
        var nick = text(), msg = nick === null ? null : text();
        if (nick === null || msg === null) return null;
        return { type: view.getUint8(1), userID: view.getUint16(2, true), playerID: view.getUint16(4, true), targetID: view.getUint16(6, true), nick: nick, text: msg };
    },
    /** 45 commander (a wave): [45][u16 connection][u16 player][u8 type][i32 x][i32 y] */
    v7Wave(userID: number, playerID: number, type: number, x: number, y: number): ArrayBuffer {
        var w = lmPpv7Codec._v7Writer(14);
        w.u8(45); w.u16(userID & 0xFFFF); w.u16(playerID & 0xFFFF); w.u8(type & 255); w.i32(x | 0); w.i32(y | 0);
        return w.done();
    },
    /** 247 pong for the server's 246 ping: [247][u32 ping id] */
    v7Pong(pingID: number): ArrayBuffer {
        var w = lmPpv7Codec._v7Writer(5);
        w.u8(247); w.u32(pingID >>> 0);
        return w.done();
    },
    /** 12 peer removal batch for LM: [12][u16 player id...][u16 0]. null when empty. */
    v7RemoveList(ids: number[]): ArrayBuffer | null {
        if (!ids || !ids.length) return null;
        var n = Math.min(ids.length, 512);
        var w = lmPpv7Codec._v7Writer(3 + 2 * n);
        w.u8(12);
        for (var i = 0; i < n; i++) {
            var pid = ids[i]! & 0xFFFF;
            if (pid) w.u16(pid);
        }
        w.u16(0);
        return w.o > 3 ? w.done() : null;
    },
    /** an opcode-16 batch without our own player record(s) (playerID or a local pid lookup map); the same
     * view when none is ours, null when nothing is left. onRecord sees every kept record. */
    v7Without16(view: DataView, ownPlayerIDs: number | number[] | Record<number, unknown>, onRecord: ((rec: LmPpv7Record) => void) | null): DataView | null {
        var keep: number[] = [], own = false;
        var isOwn = function (pid: number): boolean {
            if (typeof ownPlayerIDs === 'number') return pid === ownPlayerIDs;
            if (Array.isArray(ownPlayerIDs)) return ownPlayerIDs.indexOf(pid) >= 0;
            return !!(ownPlayerIDs && ownPlayerIDs[pid]);
        };
        var dec = lmPpv7Codec.walk16(view, function (rec, start, end) {
            if (isOwn(rec.playerID)) { own = true; return; }
            keep.push(start, end);
            if (onRecord) onRecord(rec);
        });
        if (!dec || !keep.length) return null;
        if (!own) return view;
        var size = 3;
        for (var i = 0; i < keep.length; i += 2) size += keep[i + 1]! - keep[i]!;
        var out = new Uint8Array(size), src = new Uint8Array(view.buffer, view.byteOffset, view.byteLength), o = 1;
        out[0] = 16;
        for (var k = 0; k < keep.length; k += 2) { out.set(src.subarray(keep[k]!, keep[k + 1]!), o); o += keep[k + 1]! - keep[k]!; }
        return new DataView(out.buffer); /* the last two bytes stay 0: the end of the batch */
    }
};
/** lmPpv7Codec._v7Writer */
interface LmV7Writer {
    o: number;
    u8(n: number): void; i8(n: number): void; u16(n: number): void; i16(n: number): void; u24(n: number): void;
    u32(n: number): void; i32(n: number): void; s16z(s: string): void; s16l(s: string): void; done(): ArrayBuffer;
}
window._lmCore_protocol_ppv7 = true;
