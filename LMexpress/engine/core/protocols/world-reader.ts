// @ts-check
/* world-reader.js — the binary world update reader of every protocol family that has a record
 * layout (LM._lmWuLay: agar.io / Expanding Land / MultiOgar, protocol 6-10, Garix, Sigmally).
 * Moved unchanged out of LM._lmWorldWalk (agar-world-updates.js), which stays the wrapper that
 * picks the default layout; spect.js connections walk through that wrapper too. It reads bytes
 * only (no connection, world or page state), so it loads before every caller. Senpa's counted
 * records keep their own walker (ws-receive.js _lmSenpaWorldWalk).
 *
 * Callers that change state walk first with onRec absent and apply only after it passed: with
 * onRec, a packet that turns out malformed has already handed its earlier records over. The
 * record object is filled again for each record of one walk; copy what must be kept.
 */
/* The one walk over the layout of a world update (opcode 16, from offset), changing
 * nothing. lay (one of LM._lmWuLay; required here, LM._lmWorldWalk picks the default):
 * u16 eat count + 8 bytes each; records until id 0 (u32 id, i32 x, i32 y, u16 size, u8
 * flags, [u8 ext if 0x80, not protocol 6-10], [rgb if 2], [skin\0 if 4], [name\0 if 8],
 * protocol 6-10: [u16 owner if 0x40], [u16 type, party\0 if 0x80], else [u32 account if
 * ext 4]); u16 remove count + 4 bytes each. Garix and Sigmally differ as _lmWuLay says.
 * Strings are not decoded, only their 0 is found. Returns the offset of the remove list,
 * or -1 when any section, record, string or id 0 end does not fit the packet (bytes after
 * the remove list are left alone). onRec(r), when given, gets each whole record: r.id,
 * r.flags, r.ext, r.bodyOffset (start of fixed body) and the offsets r.rgb, r.skin, r.name, r.acc (-1: absent). */
/** @param {Uint8Array} view @param {number} offset @param {((r: LmWuRecord) => void) | null | undefined} onRec
 * @param {LmWuLayout} lay @returns {number} */
function lmWalkWorldLayout(view: Uint8Array, offset: number, onRec: ((r: LmWuRecord) => void) | null | undefined, lay: LmWuLayout): number {
    var len = view.length, legacy = lay.leg, head = lay.head, fl = lay.fl, pre = lay.pre, sec = lay.sec,
        r = onRec ? /** @type {LmWuRecord} filled for each record */ (({}) as LmWuRecord) : null, flags, ext, id, n;
    if (offset + 2 > len) return -1;
    n = view[offset] | view[offset + 1] << 8;
    offset += 2;
    if (!lay.eat0) offset += 8 * n;
    else for (; n--; offset += 8) {
        if (offset + 4 > len) return -1;
        if (!(view[offset] | view[offset + 1] | view[offset + 2] | view[offset + 3])) { offset += 4; break; }
    }
    for (; ;) {
        if (offset + 4 > len) return -1;
        id = (view[offset] | view[offset + 1] << 8 | view[offset + 2] << 16 | view[offset + 3] << 24) >>> 0;
        offset += 4;
        if (0 === id) { if (--sec) continue; break; }
        if (offset + head > len) return -1;
        var bodyOffset = offset;
        flags = view[offset + fl];
        offset += head;
        if (lay.z) {
            for (; offset < len && view[offset] !== 0; offset++);
            if (offset++ >= len) return -1;
        }
        ext = !legacy && 128 & flags ? view[offset++] : 0;
        if (r) { r.bodyOffset = bodyOffset; r.id = id; r.flags = flags; r.ext = ext; r.rgb = r.skin = r.name = r.acc = -1; }
        if (pre) {
            if (ext & 4) { if (r) r.acc = offset; offset += 4; }
            if (ext & 8) offset += 3;
        }
        if (2 & flags) { if (r) r.rgb = offset; offset += 3; }
        if (4 & flags) {
            if (r) r.skin = offset;
            for (; offset < len && view[offset] !== 0; offset++);
            if (offset++ >= len) return -1;
        }
        if (8 & flags) {
            if (r) r.name = offset;
            for (; offset < len && view[offset] !== 0; offset++);
            if (offset++ >= len) return -1;
        }
        if (legacy) {
            if (0x40 & flags) offset += 2;
            if (0x80 & flags) {
                for (offset += 2; offset < len && view[offset] !== 0; offset++);
                if (offset++ >= len) return -1;
            }
        } else if (!pre && ext & 4) { if (r) r.acc = offset; offset += 4; }
        if (offset > len) return -1;
        if (r) /** @type {(r: LmWuRecord) => void} r is made only with onRec */ ((onRec) as (r: LmWuRecord) => void)(r);
    }
    if (offset + 2 > len) return -1;
    n = view[offset] | view[offset + 1] << 8;
    if (offset + 2 + 4 * n > len) {
        if (!lay.rem0) return -1;
        for (id = offset + 2; id + 4 <= len && (view[id] | view[id + 1] | view[id + 2] | view[id + 3]); id += 4);
        if (id + 4 > len) return -1;
    }
    return offset;
}
window._lmCore_world_reader = true;
