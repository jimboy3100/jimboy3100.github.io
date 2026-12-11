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
/** an opcode-16 batch: the records before the first cut one, malformed when a record was cut */
interface LmPpv7Batch { records: LmPpv7Record[]; malformed: boolean; }
/** opcode 20 as sent */
interface LmPpv7Player { id: number; nick: string; skinURL: string; customColor: string; defaultColor: string; }

var lmPpv7Codec = {
    /** opcode 16: from byte 1, records of u16 player id (0 ends the batch), u8 top flags (0: no
     * record), top & 1 u8 down flags; down & 1 u16 client id (ephemeral tab/session id, kept as clientID), & 2 nick, & 4 custom skin,
     * & 8 custom colour, & 16 skin, & 32 colour (texts: u8 length then UTF-16 units; colours: 3 bytes),
     * & 64 u32 account id (intentionally ignored: never treated as authenticated identity); top & 2 i16 x, i16 y, u32 mass, & 4 u8 alive, & 8 i8 quadrant.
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
        var strings = [serverToken, clanTag, region, gamemode, partyToken].map(function (value) {
            var text = (value || "").slice(0, 255);
            var last = text.charCodeAt(text.length - 1);
            return last >= 0xD800 && last <= 0xDBFF ? text.slice(0, -1) : text;
        });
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
    /** the relay's game mode label of LM's mode (opcode 18 on /ws) */
    modeLabel(gameMode: string): string {
        switch (gameMode) {
            case ':battleroyale': return 'BTR';
            case ':teams': return 'TMS';
            case ':experimental': return 'EXP';
            case ':party': return 'PTY';
        }
        return 'FFA';
    }
};
window._lmCore_protocol_ppv7 = true;
