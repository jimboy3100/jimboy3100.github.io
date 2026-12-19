// @ts-check
/* private-rooms.js — Expanding Land private rooms, border helpers, and debug report.
 * Extracted from LMexpress/engine/ogario.v4.js (L1295-L2109).
 */
var _lmVsGuest = 'https://www.legendmod.ml/LMexpress/assets/icons/profilepic_guest.png';
function _lmVanillaPreviewUrl(): string {
    var hello = document.getElementById('helloContainer');
    if (!hello || hello.getAttribute('data-logged-in') !== '1') return '';
    var map = window.VanillaSkinUrlMap || {}, cdn = window.LM_CUSTOM_SKINS_CDN;
    var configuredTag = typeof window.getAgarUserSetting === 'function'
        ? String(window.getAgarUserSetting('skinUnequippedTag', 'skin_empty') || 'skin_empty')
        : 'skin_empty';
    var resolvePreviewId = function (v: unknown): string {
        if (!v || typeof v !== 'string' || v === 'skin_empty' || v === configuredTag) return '';
        if (v.indexOf('https://') === 0) return v;
        if (v.indexOf('skin_custom') !== -1) return cdn ? cdn + '/' + v.replace(/^U(?=skin_)/, '') + '.png' : '';
        return map[v] || map[v.toLowerCase()] || map['%' + v] || map[('%' + v).toLowerCase()] || '';
    };
    /* #146 RA-17-05: runtime equipment takes precedence; explicit none stops all fallback;
     * unknown runtime allows only current-account UserVanillaSkin (never unscoped storage). */
    var srvId = window.serverEquippedSkinId;
    if (typeof srvId === 'string') {
        if (srvId === '' || srvId === 'skin_empty' || srvId === configuredTag) return '';
        return resolvePreviewId(srvId);
    }
    return resolvePreviewId(window.UserVanillaSkin);
}
function _lmVanillaPreviewSync() {
    /* the class marks the vanilla skin preview images */
    var img =  ((document.querySelectorAll('.vanilla-skin-preview')) as NodeListOf<HTMLImageElement>);
    if (!img.length) return;
    var url = _lmVanillaPreviewUrl() || _lmVsGuest;
    for (var i = 0; i < img.length; i++) {
        if (img[i].getAttribute('src') === url) continue;
        img[i].onerror =  function (this: HTMLImageElement) { this.onerror = null; this.src = _lmVsGuest; };
        img[i].src = url;
    }
    /* the login state lives in #helloContainer[data-logged-in]: follow it */
    var hello =  ((document.getElementById('helloContainer')) as LmHelloContainer | null);
    if (hello && !hello._lmVsObs && window.MutationObserver) {
        hello._lmVsObs = new MutationObserver(function () { _lmVanillaPreviewSync(); });
        hello._lmVsObs.observe(hello, { attributes: true, attributeFilter: ['data-logged-in'] });
    }
}
window._lmVanillaPreviewSync = _lmVanillaPreviewSync;
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _lmVanillaPreviewSync); else setTimeout(_lmVanillaPreviewSync, 0);
document.addEventListener('accountDomainRuntimeReset', function () {
    try { _lmVanillaPreviewSync(); } catch (e) { }
});
/* opening the profile on Expanding Land asks the server for the match history (Champion / Hunter)
 * at most once per 5 minutes; the reply re-evaluates the badges */
document.addEventListener('click', function (e) {
    /* the code checks closest exists (a document target has none) */
    var p = e.target &&  ((e.target) as Element).closest ?  ((e.target) as Element).closest('.agario-profile-picture') : null;
    if (!p || !_lmMhServerAvailable()) return;
    var h = window._lmServerMatchHistory;
    /* the later of the last answer and the last ask (a waiting request keeps the older answer's time) */
    if (h && Date.now() - Math.max(h.at || 0, h.askedAt || 0) < 300000) return;
    _lmMatchHistoryServerRequest();
}, true);
/* Expanding Land private rooms (Private server list option 5003). The room broker creates,
 * lists and joins rooms; every create/join answers with a wss URL holding a single-use ticket
 * valid for 60 s, so that URL is connected to at once and never reconnected to as is: when the
 * room connection ends, the room window offers "Rejoin", which asks the broker for a new ticket.
 * Only the last room code is stored (localStorage 'lmLastRoom'); the password stays in memory.
 * Server strings (room names) are shown with textContent only. */
var _lmRoomApi = 'https://api.legendmod.ml/el-rooms/';
var _lmRoomState: LmRoomState = { code: '', pass: '', url: '', mode: '', name: '', lost: false, idleMin: 0 };
window._lmRoomState = _lmRoomState;
function _lmIsRoomUrl(u: unknown): boolean { return typeof u === 'string' && u.indexOf('/el-room/') !== -1; }
window._lmIsRoomUrl = _lmIsRoomUrl;
/* The last game server that opened in this session (never a replay or a private room ticket, which
 * is single use), kept in memory only: Replay Studio's "Back to game" and the practice arena go back
 * to it. The 10-server list an older version stored (lmServerHistory) is dropped. */
var _lmLastServer: { ws: string, gm: string } | null = null;
try { localStorage.removeItem('lmServerHistory'); } catch (e) { }
window._lmLastServerSet =  function (ws: string | null | undefined) {
    ws = String(ws || '');
    if (!/^wss?:\/\//.test(ws) || ws.length > 600 || (typeof lmIsReplayConn === 'function' ? lmIsReplayConn({ ws: ws }) : ws.indexOf('replay') !== -1) || _lmIsRoomUrl(ws)) return;
    var gm = '';
    try { gm = String($('#gamemode').val() || ''); } catch (e) { }
    _lmLastServer = { ws: ws, gm: gm };
};
/* joins through the Join button path (gameServerJoin), so Expanding Land and private servers keep working */
window._lmJoinPrevServer = function () {
    var cur = window.legendmod && window.legendmod.ws, h = _lmLastServer && _lmLastServer.ws !== cur ? _lmLastServer : null;
    if (!h) { if (window.toastr) toastr.info(_lmTH('noPrevServer', 'No previous server')); return false; }
    try { if (h.gm && $('#gamemode option').filter( function (this: HTMLOptionElement) { return this.value ===  ((h) as { ws: string, gm: string }).gm; }) /* h: checked above */.length) $('#gamemode').val(h.gm); } catch (e) { }
    if (window.application && application.gameServerJoin) application.gameServerJoin(h.ws);
    return true;
};
/* on a private room connection (rooms run --ephemeral: no shop, claims or saves) */
window._lmInPrivateRoom = function () { var lm = window.legendmod; return !!(lm && _lmIsRoomUrl(lm.ws)); };
/* shop entry points: in a room, a short notice instead of a request nobody answers */
var _lmRoomShopNoteAt = 0;
window._lmRoomShopOff = function () {
    if (!window._lmInPrivateRoom()) return false;
    if (Date.now() - _lmRoomShopNoteAt > 1500 && window.toastr) {
        _lmRoomShopNoteAt = Date.now();
        toastr.info(_lmTH('roomShopOff', 'Shop is off in private rooms; nothing is saved.'));
    }
    return true;
};
/* 6 characters, no I, O, 0 or 1; typed codes are case-insensitive */
function _lmRoomCode(c: string | null | undefined): string { c = String(c || '').toUpperCase().replace(/\s+/g, ''); return /^[A-HJ-NP-Z2-9]{6}$/.test(c) ? c : ''; }
window._lmRoomCode = _lmRoomCode;
function _lmRoomUrlOk(u: unknown): u is string { return typeof u === 'string' && u.length < 600 && /^wss:\/\/api\.legendmod\.ml\/el-room\/[A-HJ-NP-Z2-9]{6}\?t=[A-Za-z0-9._~%:+\/=-]+$/.test(u); }
function _lmRoomUrlCode(u: unknown): string { var m = /\/el-room\/([A-HJ-NP-Z2-9]{6})\?/.exec(String(u || '')); return m ? m[1] : ''; }
function _lmRoomShareLink(code: string): string { return 'https://www.legendmod.ml/play.html?room=' + code; }
window._lmRoomShareLink = _lmRoomShareLink;
/* Offline ISO 18004 Byte-mode ECC-M QR generator (Versions 1..6, up to 106 UTF-8 bytes). */
function _lmQrSvg(text: string): SVGSVGElement {
    var bytes: number[] = [];
    for (var ci = 0; ci < text.length; ci++) {
        var cp = text.charCodeAt(ci);
        if (cp >= 0xd800 && cp <= 0xdbff && ci + 1 < text.length) {
            var low = text.charCodeAt(ci + 1);
            if (low >= 0xdc00 && low <= 0xdfff) {
                cp = 0x10000 + ((cp - 0xd800) << 10) + (low - 0xdc00);
                ci++;
            }
        }
        if (cp < 0x80) bytes.push(cp);
        else if (cp < 0x800) { bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f)); }
        else if (cp < 0x10000) { bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f)); }
        else { bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f)); }
    }
    var specs = [
        { ver: 1, total: 26, data: 16, ecPer: 10, blocks: 1, rem: 0, align: [] as number[] },
        { ver: 2, total: 44, data: 28, ecPer: 16, blocks: 1, rem: 7, align: [6, 18] },
        { ver: 3, total: 70, data: 44, ecPer: 26, blocks: 1, rem: 7, align: [6, 22] },
        { ver: 4, total: 100, data: 64, ecPer: 18, blocks: 2, rem: 7, align: [6, 26] },
        { ver: 5, total: 134, data: 86, ecPer: 24, blocks: 2, rem: 7, align: [6, 30] },
        { ver: 6, total: 172, data: 108, ecPer: 16, blocks: 4, rem: 7, align: [6, 34] }
    ];
    var sp = specs[specs.length - 1];
    for (var si = 0; si < specs.length; si++) {
        if (bytes.length + 2 <= specs[si].data) { sp = specs[si]; break; }
    }
    if (bytes.length + 2 > sp.data) {
        bytes = bytes.slice(0, sp.data - 2);
        while (bytes.length > 0 && (bytes[bytes.length - 1] & 0xc0) === 0x80) bytes.pop();
        if (bytes.length > 0 && (bytes[bytes.length - 1] & 0xc0) === 0xc0) bytes.pop();
    }
    var bitBuf: number[] = [];
    var pushBits = function (val: number, len: number) {
        for (var bi = len - 1; bi >= 0; bi--) bitBuf.push((val >> bi) & 1);
    };
    pushBits(4, 4);
    pushBits(bytes.length, 8);
    for (var bIdx = 0; bIdx < bytes.length; bIdx++) pushBits(bytes[bIdx], 8);
    var maxBits = sp.data * 8;
    pushBits(0, Math.min(4, maxBits - bitBuf.length));
    while (bitBuf.length % 8 !== 0) bitBuf.push(0);
    var padToggle = 0;
    while (bitBuf.length < maxBits) {
        pushBits(padToggle ? 0x11 : 0xec, 8);
        padToggle ^= 1;
    }
    var codewords: number[] = [];
    for (var wi = 0; wi < bitBuf.length; wi += 8) {
        var cw = 0;
        for (var k = 0; k < 8; k++) cw = (cw << 1) | bitBuf[wi + k];
        codewords.push(cw);
    }
    var gfMul = function (x: number, y: number): number {
        var r = 0;
        for (var bit = 7; bit >= 0; bit--) {
            r = (r << 1) ^ ((r >> 7) * 0x11d);
            if ((y >> bit) & 1) r ^= x;
        }
        return r;
    };
    var rsDiv = function (deg: number): number[] {
        var res: number[] = [];
        for (var i = 0; i < deg; i++) res.push(0);
        res[deg - 1] = 1;
        var root = 1;
        for (var d = 0; d < deg; d++) {
            for (var j = 0; j < deg; j++) {
                res[j] = gfMul(res[j], root);
                if (j + 1 < deg) res[j] ^= res[j + 1];
            }
            root = gfMul(root, 0x02);
        }
        return res;
    };
    var rsCompute = function (data: number[], div: number[]): number[] {
        var deg = div.length;
        var rem: number[] = [];
        for (var i = 0; i < deg; i++) rem.push(0);
        for (var di = 0; di < data.length; di++) {
            var factor = data[di] ^ rem.shift()!;
            rem.push(0);
            for (var rj = 0; rj < deg; rj++) rem[rj] ^= gfMul(div[rj], factor);
        }
        return rem;
    };
    var blockLen = Math.floor(sp.data / sp.blocks);
    var div = rsDiv(sp.ecPer);
    var dataBlocks: number[][] = [];
    var ecBlocks: number[][] = [];
    for (var bl = 0; bl < sp.blocks; bl++) {
        var slice = codewords.slice(bl * blockLen, (bl + 1) * blockLen);
        dataBlocks.push(slice);
        ecBlocks.push(rsCompute(slice, div));
    }
    var streamBits: number[] = [];
    var emitByte = function (b: number) { for (var k = 7; k >= 0; k--) streamBits.push((b >> k) & 1); };
    for (var col = 0; col < blockLen; col++) {
        for (var bl2 = 0; bl2 < sp.blocks; bl2++) emitByte(dataBlocks[bl2][col]);
    }
    for (var ecol = 0; ecol < sp.ecPer; ecol++) {
        for (var bl3 = 0; bl3 < sp.blocks; bl3++) emitByte(ecBlocks[bl3][ecol]);
    }
    for (var rm = 0; rm < sp.rem; rm++) streamBits.push(0);
    var size = sp.ver * 4 + 17;
    var mods: number[][] = [];
    var isFn: boolean[][] = [];
    for (var row = 0; row < size; row++) {
        mods.push([]);
        isFn.push([]);
        for (var col2 = 0; col2 < size; col2++) { mods[row].push(0); isFn[row].push(false); }
    }
    var setFn = function (r: number, c: number, dark: boolean) {
        if (r >= 0 && r < size && c >= 0 && c < size) { mods[r][c] = dark ? 1 : 0; isFn[r][c] = true; }
    };
    var drawFinder = function (tr: number, tc: number) {
        for (var dr = -1; dr <= 7; dr++) {
            for (var dc = -1; dc <= 7; dc++) {
                var dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
                setFn(tr + dr, tc + dc, dist !== 2 && dist !== 4);
            }
        }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);
    for (var ti = 8; ti < size - 8; ti++) {
        setFn(6, ti, ti % 2 === 0);
        setFn(ti, 6, ti % 2 === 0);
    }
    for (var ai = 0; ai < sp.align.length; ai++) {
        for (var aj = 0; aj < sp.align.length; aj++) {
            var ar = sp.align[ai], ac = sp.align[aj];
            if ((ar < 9 && ac < 9) || (ar < 9 && ac >= size - 8) || (ar >= size - 8 && ac < 9)) continue;
            for (var dr2 = -2; dr2 <= 2; dr2++) {
                for (var dc2 = -2; dc2 <= 2; dc2++) {
                    setFn(ar + dr2, ac + dc2, Math.max(Math.abs(dr2), Math.abs(dc2)) !== 1);
                }
            }
        }
    }
    /* Reserve format info areas before zig-zag data placement */
    for (var fi = 0; fi < 9; fi++) {
        if (fi !== 6) { setFn(8, fi, false); setFn(fi, 8, false); }
    }
    for (var fj = 0; fj < 8; fj++) setFn(8, size - 1 - fj, false);
    for (var fk = 0; fk < 7; fk++) setFn(size - 1 - fk, 8, false);
    setFn(size - 8, 8, true);
    /* Place bitstream in upward/downward 2-column zig-zag */
    var bitPos = 0, dirUp = true;
    for (var right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (var step = 0; step < size; step++) {
            var rr = dirUp ? size - 1 - step : step;
            for (var off = 0; off < 2; off++) {
                var cc = right - off;
                if (!isFn[rr][cc] && bitPos < streamBits.length) {
                    mods[rr][cc] = streamBits[bitPos++];
                }
            }
        }
        dirUp = !dirUp;
    }
    var maskBit = function (m: number, r: number, c: number): number {
        if (m === 0) return (r + c) % 2 === 0 ? 1 : 0;
        if (m === 1) return r % 2 === 0 ? 1 : 0;
        if (m === 2) return c % 3 === 0 ? 1 : 0;
        if (m === 3) return (r + c) % 3 === 0 ? 1 : 0;
        if (m === 4) return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0 ? 1 : 0;
        if (m === 5) return ((r * c) % 2) + ((r * c) % 3) === 0 ? 1 : 0;
        if (m === 6) return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0 ? 1 : 0;
        return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0 ? 1 : 0;
    };
    var writeFormat = function (grid: number[][], m: number) {
        var fmtData = (0 << 3) | m; /* ECC M = 00 */
        var rem = fmtData;
        for (var rbi = 0; rbi < 10; rbi++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
        var fmt = ((fmtData << 10) | rem) ^ 0x5412;
        /* grid[row][col]: the first copy runs down column 8 (bits 0-5, 6 at row 7) and left along
         * row 8 (bit 8 at column 7, bits 9-14 at columns 5..0), as ISO 18004 places it (it was
         * transposed: only the second copy could be read) */
        for (var i = 0; i < 6; i++) grid[i][8] = (fmt >> i) & 1;
        grid[7][8] = (fmt >> 6) & 1;
        grid[8][8] = (fmt >> 7) & 1;
        grid[8][7] = (fmt >> 8) & 1;
        for (var j = 9; j < 15; j++) grid[8][14 - j] = (fmt >> j) & 1;
        for (var k = 0; k < 8; k++) grid[8][size - 1 - k] = (fmt >> k) & 1;
        for (var l = 8; l < 15; l++) grid[size - 15 + l][8] = (fmt >> l) & 1;
        grid[size - 8][8] = 1;
    };
    var bestMask = 0, bestPenalty = Infinity, bestGrid: number[][] = mods;
    for (var mIdx = 0; mIdx < 8; mIdx++) {
        var g: number[][] = [];
        for (var mr = 0; mr < size; mr++) {
            g.push([]);
            for (var mc = 0; mc < size; mc++) g[mr].push(isFn[mr][mc] ? mods[mr][mc] : (mods[mr][mc] ^ maskBit(mIdx, mr, mc)));
        }
        writeFormat(g, mIdx);
        var pen = 0, darkCount = 0;
        for (var pr = 0; pr < size; pr++) {
            var runH = 1, runV = 1;
            for (var pc = 0; pc < size; pc++) {
                if (g[pr][pc]) darkCount++;
                if (pc > 0) {
                    if (g[pr][pc] === g[pr][pc - 1]) { runH++; if (runH === 5) pen += 3; else if (runH > 5) pen += 1; } else runH = 1;
                    if (g[pc][pr] === g[pc - 1][pr]) { runV++; if (runV === 5) pen += 3; else if (runV > 5) pen += 1; } else runV = 1;
                }
                if (pr + 1 < size && pc + 1 < size) {
                    var c0 = g[pr][pc];
                    if (c0 === g[pr][pc + 1] && c0 === g[pr + 1][pc] && c0 === g[pr + 1][pc + 1]) pen += 3;
                }
            }
        }
        pen += Math.floor(Math.abs(darkCount * 100 / (size * size) - 50) / 5) * 10;
        if (pen < bestPenalty) { bestPenalty = pen; bestMask = mIdx; bestGrid = g; }
    }
    void bestMask;
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size);
    svg.setAttribute('width', '148');
    svg.setAttribute('height', '148');
    svg.setAttribute('shape-rendering', 'crispEdges');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.display = 'block';
    var dParts: string[] = [];
    for (var sr = 0; sr < size; sr++) {
        for (var sc = 0; sc < size; sc++) {
            if (bestGrid[sr][sc]) dParts.push('M' + sc + ',' + sr + 'h1v1h-1z');
        }
    }
    var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('fill', '#000000');
    path.setAttribute('d', dParts.join(''));
    svg.appendChild(path);
    return svg;
}
/* Close room: the create reply holds an owner key, the only way to close the room. It is kept in
 * memory and per room code in localStorage 'lmRoomOwnerKeys' ({CODE: {k, t}}, dropped after 6 h,
 * the longest a room lives), so the owner can still close the room after a reload. Never shown or logged. */
var _lmRoomKeyTtl = 6 * 3600 * 1000;
function _lmRoomKeyOk(k: unknown): k is string { return typeof k === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(k); }
function _lmRoomKeys(): Record<string, LmRoomKey> {
    /* o: the stored JSON (localStorage, checked entry by entry below) */
    var o: unknown = null, out: Record<string, LmRoomKey> = {}, now = Date.now(), dropped = false;
    try { o = JSON.parse(localStorage.getItem('lmRoomOwnerKeys') || 'null'); } catch (e) { }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
    var obj: Record<string, unknown> = Object(o);
    Object.keys(obj).forEach(function (c) {
        var rawEntry = obj[c];
        if (!rawEntry || typeof rawEntry !== 'object') { dropped = true; return; }
        var e: Record<string, unknown> = Object(rawEntry);
        var t = Number(e['t']);
        if (_lmRoomCode(c) === c && _lmRoomKeyOk(e['k']) && t > 0 && now - t < _lmRoomKeyTtl && t - now < 60000) out[c] = { k: e['k'], t: t };
        else dropped = true;
    });
    if (dropped) _lmRoomKeysSave(out);
    return out;
}
function _lmRoomKeysSave(o: Record<string, LmRoomKey>) {
    try { if (Object.keys(o).length) localStorage.setItem('lmRoomOwnerKeys', JSON.stringify(o)); else localStorage.removeItem('lmRoomOwnerKeys'); } catch (e) { }
}
function _lmRoomKeepKey(code: string, key: unknown) {
    if (!code || !_lmRoomKeyOk(key)) return;
    _lmRoomState.ownerCode = code;
    _lmRoomState.ownerKey = key;
    var o = _lmRoomKeys();
    o[code] = { k: key, t: Date.now() };
    _lmRoomKeysSave(o);
}
function _lmRoomOwnerKey(code: string): string {
    if (!code) return '';
    var o = _lmRoomKeys();
    if (o[code]) return o[code].k;
    return _lmRoomState.ownerCode === code ? _lmRoomState.ownerKey || '' : '';
}
function _lmRoomDropKey(code: string) {
    if (_lmRoomState.ownerCode === code) { _lmRoomState.ownerCode = ''; _lmRoomState.ownerKey = ''; }
    var o = _lmRoomKeys();
    if (o[code]) { delete o[code]; _lmRoomKeysSave(o); }
}
/* the current room, or after a reload the last room, when this device created it; otherwise (in a
 * friend's room) the newest room this device still owns, so its owner can close it */
function _lmRoomOwnedCode(): string {
    var c = _lmRoomState.code;
    if (!c) { try { c = _lmRoomCode((window.lmStore || window.localStorage).getItem('lmLastRoom')); } catch (e) { c = ''; } }
    if (c && _lmRoomOwnerKey(c)) return c;
    var o = _lmRoomKeys(), best = '', bt = 0;
    Object.keys(o).forEach(function (k) { if (o[k].t > bt) { bt = o[k].t; best = k; } });
    if (!best && _lmRoomState.ownerCode && _lmRoomState.ownerKey) best = _lmRoomState.ownerCode;
    return best;
}
try { _lmRoomKeys(); } catch (e) { }
function _lmRoomConnected(): boolean {
    var lm = window.legendmod;
    /* the room connect still waits (500 ms logout coming from agar.io): no Rejoin, no second ticket */
    if (_lmRoomState.url && lm && _lmRoomState.pendingTimer && lm._accountDomainSwitchTimer === _lmRoomState.pendingTimer) return true;
    return !!(_lmRoomState.url && lm && lm.ws === _lmRoomState.url && lm.socket && lm.socket.readyState <= 1);
}
/* resolves { status, data }; status 0 = network error or no answer in 10 s */
function _lmRoomFetch(path: string, body?: object): Promise<LmRoomReply> {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    /* the timer is made only when ctl is set */
    var tm = ctl ? setTimeout(function () {  ((ctl) as AbortController).abort(); }, 10000) : null;
    var opt: RequestInit = { method: body ? 'POST' : 'GET', cache: 'no-store', credentials: 'omit' };
    if (body) { opt.headers = { 'Content-Type': 'application/json' }; opt.body = JSON.stringify(body); }
    if (ctl) opt.signal = ctl.signal;
    var p: Promise<LmRoomReply>;
    try {
        p = fetch(_lmRoomApi + path, opt).then(function (r) {
            return r.text().then(function (t) { var j = null; try { j = JSON.parse(t); } catch (e) { } return { status: r.status, data: j }; });
        });
    } catch (e) { p = Promise.reject(e); }
    return p.catch(function () { return { status: 0, data: null }; }).then(function (res) { if (tm) clearTimeout(tm); return res; });
}
function _lmRoomErr(status: number, create: boolean): string {
    if (status === 0 || status === 502 || status === 504) return _lmMhT('roomErrNetwork', 'Could not reach the room server. Check your connection and try again.');
    if (status === 403) return _lmMhT('roomErrPassword', 'Wrong password.');
    if (status === 404 && !create) return _lmMhT('roomErrNotFound', 'Room not found. Check the code (a room closes after 10 minutes without players).');
    if (status === 409) return create ? _lmMhT('roomErrOwn', 'You already have an open room.') : _lmMhT('roomErrFull', 'The room is full.');
    if (status === 429) return _lmMhT('roomErrRate', 'Too many requests. Please wait a while and try again.');
    if (status === 503) return _lmMhT('roomErrBusy', 'All private rooms are in use. Try again later.');
    return _lmMhT('roomErrServer', 'The room server could not do this (error {n}). Try again later.').replace('{n}', String(status));
}
window._lmRoomErr = _lmRoomErr;
/* connect to a fresh ticket URL right away (it is single use and expires in 60 s) */
/* * the broker's reply (server JSON) or the create form's values. true: this join owns the connection;
 * false: #232 ARCH-R05 (#253 RC-01) a newer choice made in the synchronous gameModeChange of the mode
 * write (another room, a server, a region or mode pick) owns it: this one shows, remembers and connects
 * nothing, and its caller paints no joined room; a newer choice made during its connect (ARCH-R06b) owns
 * it too: no pending timer, button or success for this one */
var _lmRoomGoSeq = 0;
function _lmRoomGo(url: string, code: string, pass: string, data: { mode?: unknown, name?: unknown } | null | undefined): boolean {
    var goSeq = ++_lmRoomGoSeq;
    /* drop load-balancer replies of an earlier pick; show the room in the list without a change event */
    var gmSeq = window._lmGamemodeSeq = (window._lmGamemodeSeq || 0) + 1;
    if (typeof $ === 'function' && $('#region').val() === 'Private' && $('#gamemode option[value="5003"]').length) $('#gamemode').val('5003');
    var lm = window.legendmod;
    var intent = lm && typeof lm._lmConnIntent === 'function' ? lm._lmConnIntent() : null;
    lmSetGameMode(':ffa', 'private room');
    if (goSeq !== _lmRoomGoSeq || gmSeq !== window._lmGamemodeSeq || (lm && intent && !lm._lmConnOwns(intent))) return false;
    /* another room: the idle-close minutes (known only from this device's create reply) were the old room's */
    if (code !== _lmRoomState.code) _lmRoomState.idleMin = 0;
    _lmRoomState.code = code;
    _lmRoomState.pass = pass || '';
    _lmRoomState.url = url;
    _lmRoomState.mode = data && data.mode === 'teams' ? 'teams' : 'ffa';
    _lmRoomState.name = data && typeof data.name === 'string' ? data.name.slice(0, 24) : '';
    _lmRoomState.lost = false;
    try { (window.lmStore || window.localStorage).setItem('lmLastRoom', code); } catch (e) { }
    /* #232 ARCH-R06b (#253 RC-01): the connect() request this join makes; a newer choice made during it
     * (another room: _lmRoomGoSeq; a server, a region or mode pick, an account-domain wait: the connection's
     * intent) owns the connection: this join arms, paints and reports nothing, and leaves the newer one's state */
    var req = lm ? (lm._lmConnReq || 0) + 1 : 0;
    if (window.core && typeof window.core.connect === 'function') window.core.connect(url);
    if (goSeq !== _lmRoomGoSeq) return false;
    if (lm && typeof lm._lmConnCommitted === 'function' && !lm._lmConnCommitted(req)) return false;
    /* set only while this connect waits for its delayed start */
    _lmRoomState.pendingTimer = window.legendmod && window.legendmod._accountDomainSwitchTimer || null;
    _lmRoomButton();
    return true;
}
/* the room window's pending connection request ends as cancelled (md._lmCancelJoin: the window stays open) */
function _lmRoomCancelJoin(): void {
    var m =  ((document.getElementById('lm-room-modal')) as LmRoomModal | null);
    if (m && m._lmCancelJoin) m._lmCancelJoin();
}
/* POST join with { code } or { id }; done(errorText | null, status). ownsRequest (optional, the room
 * window's ownsModal): checked when the reply comes; false: the request was abandoned (its window
 * closed or replaced, the page root replaced, boot failed): no connect and no done */
/** @param {LmRoomJoinBody} body @param {string} pass @param {(err: string | null, status?: number) => void} done @param {() => boolean} [ownsRequest] */
function _lmRoomJoin(body: LmRoomJoinBody, pass: string, done: (err: string | null, status?: number) => void, ownsRequest?: () => boolean) {
    if (pass) body.password = pass;
    _lmRoomFetch('join', body).then(function (res) {
        if (ownsRequest && !ownsRequest()) return;
        var d = res.data;
        if (res.status === 200 && d && _lmRoomUrlOk(d.url)) {
            /* a newer choice won during the join (ARCH-R05): the window's request ends as a cancelled one */
            if (_lmRoomGo(d.url, _lmRoomUrlCode(d.url), pass, d)) done(null);
            else if (ownsRequest && ownsRequest()) _lmRoomCancelJoin();
        } else done(_lmRoomErr(res.status === 200 ? 500 : res.status, false), res.status);
    });
}
/* called by the connection's onopen for a room URL: the room window shows the room as joined */
window._lmRoomOnOpen =  function (ws: string | null | undefined) {
    if (!ws || ws !== _lmRoomState.url) return;
    _lmRoomState.pendingTimer = null;
    var m =  ((document.getElementById('lm-room-modal')) as LmRoomModal | null);
    if (m && m._lmOnOpen) m._lmOnOpen();
};
/* called by the connection's onClose for a room URL: no auto-reconnect, offer Rejoin */
window._lmRoomOnClose =  function (ws: string | null | undefined) {
    if (!ws || ws !== _lmRoomState.url) return;
    if (_lmRoomState.closing) { _lmRoomState.closeLost = ws; return; }
    _lmRoomState.lost = true;
    _lmRoomButton();
    var m =  ((document.getElementById('lm-room-modal')) as LmRoomModal | null);
    if (m && m._lmPaint) m._lmPaint(_lmMhT('roomLost', 'Disconnected from the private room.'), true);
    else _lmRoomOpen('rejoin');
};
/* the room was closed: forget it and end the connection (the room callbacks no longer match it,
 * so there is no Rejoin and no reconnect) */
function _lmRoomLeave(code: string) {
    var s = _lmRoomState, lm = window.legendmod;
    try { if ((window.lmStore || window.localStorage).getItem('lmLastRoom') === code) (window.lmStore || window.localStorage).removeItem('lmLastRoom'); } catch (e) { }
    if (!code || s.code !== code) return;
    var url = s.url;
    if (s.pendingTimer && lm && lm._accountDomainSwitchTimer === s.pendingTimer) { clearTimeout(s.pendingTimer); lm._accountDomainSwitchTimer = null; }
    s.code = ''; s.pass = ''; s.url = ''; s.mode = ''; s.name = ''; s.lost = false; s.idleMin = 0; s.pendingTimer = null; s.closeLost = '';
    _lmRoomButton();
    if (url && lm && lm.ws === url && lm.socket && lm.socket.readyState <= 1) { try { lm.socket.close(); } catch (e) { } }
}
/* "🔒 Private room CODE" under the menu footer, only after a room was joined in this tab */
function _lmRoomButton(): void {
    var b = document.getElementById('lm-room-btn');
    if (!_lmRoomState.code) { if (b && b.parentNode) b.parentNode.removeChild(b); return; }
    if (!b) {
        var foot = document.getElementById('menu-footer');
        if (!foot || !foot.parentNode) return;
        var ref = document.getElementById('lm-session-stats');
        if (!ref || ref.parentNode !== foot.parentNode) ref = foot;
        b = document.createElement('div');
        b.id = 'lm-room-btn';
        b.className = 'menu-main-color';
        b.style.cssText = 'font-size:11px;text-align:center;margin-top:2px;cursor:pointer;text-decoration:underline;opacity:.85;';
        b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); _lmRoomOpen(); });
        /* ref is foot or a sibling of it: both have the parent checked above */
         ((ref.parentNode) as Node).insertBefore(b, ref.nextSibling);
    }
    b.textContent = '🔒 ' + _lmMhT('room', 'Private room') + ' ' + _lmRoomState.code;
}
/* through the one clipboard write, LM.utils.copyText (modules/utils/clipboard.js: the clipboard API,
 * else a hidden text box; loaded before the engine): 'Copied' on the button once it answers ok */
function _lmRoomCopy(text: string, btn: HTMLElement | null, label: string) {
    var copy = window.LM && window.LM.utils && window.LM.utils.copyText;
    if (typeof copy === 'function') copy(text, function (ok) { if (ok && btn) { btn.textContent = _lmMhT('roomCopied', 'Copied'); setTimeout(function () { btn.textContent = label; }, 1500); } });
}
/* the room window: tab 'create' | 'join' | 'list' | 'rejoin' (join tab, room box first); code prefills Join */
function _lmRoomOpen(tab?: string, code?: string): LmRoomModal {
    var old =  ((document.getElementById('lm-room-modal')) as LmRoomModal | null);
    if (old && old._lmClose) old._lmClose(true);
    var ds: Partial<LmThemeValues> = typeof defaultSettings !== 'undefined' && defaultSettings ? defaultSettings : {};
    /* var(--lm-*) so the open window follows a theme change; the saved value is the fallback */
    var V = function (n: string, v: string | undefined, d: string): string { return 'var(--lm-' + n + ',' + (v || d) + ')'; };
    /* #200: the window has the main menu panel's look (ui-kit.js --lm-w-bg: the menu picture over the
     * panel colour; --lm-w-head: the title bar), as the other Legend Mod windows */
    if (typeof window.lmUiKit === 'function') window.lmUiKit();
    var mc = V('mc', ds.menuMainColor, '#01d9cc'), pc = V('pc', ds.menuPanelColor, '#00243e'), pc2 = V('pc2', ds.menuPanelColor2, '#002f52');
    var tc = V('tc', ds.menuTextColor, '#ffffff'), tc2 = V('tc2', ds.menuTextColor2, '#8096a7');
    /* * * */
    var el = function <K extends keyof HTMLElementTagNameMap>(tag: K, css?: string, text?: string): HTMLElementTagNameMap[K] { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text !== undefined) e.textContent = text; return e; };
    /* #200 review UI200-R02: a field's backing is the shared field colour (ui-kit.js --lm-w-field: panel colour 2),
     * not 25% black over the window's picture */
    var inCss = 'box-sizing:border-box;width:100%;min-height:34px;padding:6px 8px;font-size:15px;color:' + tc + ';background:var(--lm-w-field,' + pc2 + ');border:1px solid ' + pc2 + ';border-radius:var(--lm-radius-s,4px);outline:none;font-family:inherit;';
    /* the buttons are the menu's buttons (btn-primary, btn-default, btn-danger: the theme's button colours and corners,
     * setMenuButtons); btnCss and btn2Css only size them */
    var btnCss = 'min-height:36px;padding:6px 14px;font-weight:700;font-size:13px;font-family:inherit;';
    var btn2Css = 'min-height:32px;padding:4px 10px;font-size:12px;font-family:inherit;';
    var bt = function (kind: string, css: string, text: string): HTMLButtonElement { var b = el('button', css, text); b.className = 'btn btn-' + kind; return b; };
    var md =  ((el('div', 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);width:460px;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);' +
        'display:flex;flex-direction:column;z-index:999990;background:var(--lm-w-bg,' + pc + ');border:1px solid ' + pc2 + ';border-top:3px solid ' + mc + ';' +
        'border-radius:var(--lm-radius,6px);box-shadow:0 8px 32px rgba(0,0,0,0.5);color:' + tc + ';font-family:inherit;font-size:13px;overflow:hidden;box-sizing:border-box;')) as LmRoomModal);
    md.id = 'lm-room-modal';
    md.className = 'lm-modal-container';
    var head = el('div', 'flex:none;padding:10px 52px 8px 52px;text-align:center;position:relative;border-bottom:1px solid ' + pc2 + ';background:var(--lm-w-head,linear-gradient(180deg,' + pc2 + ' 0%,' + pc + ' 100%));');
    head.appendChild(el('div', 'font-size:16px;font-weight:700;color:' + mc + ';letter-spacing:1px;text-transform:uppercase;', '🔒 ' + _lmMhT('room', 'Private room')));
    var x = el('div', 'position:absolute;top:6px;right:10px;cursor:pointer;font-size:18px;color:' + tc2 + ';line-height:1;min-width:28px;min-height:28px;display:flex;align-items:center;justify-content:center;border-radius:var(--lm-radius-s,4px);background:rgba(255,255,255,0.05);', '✕');
    x.id = 'lm-room-close';
    x.title = _lmMhT('close', 'Close');
    head.appendChild(x);
    md.appendChild(head);
    var scroll = el('div', 'flex:1 1 auto;overflow:auto;-webkit-overflow-scrolling:touch;padding:8px 12px 12px;');
    md.appendChild(scroll);
    /* current room: code, share link, Rejoin */
    var cur = el('div', 'display:none;text-align:center;padding:8px;margin-bottom:8px;border:1px solid ' + pc2 + ';border-radius:var(--lm-radius,6px);background:rgba(0,0,0,0.15);');
    cur.id = 'lm-room-cur';
    var curName = el('div', 'font-size:12px;color:' + tc2 + ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap;');
    curName.id = 'lm-room-curname';
    var curCode = el('div', 'font-size:34px;font-weight:700;letter-spacing:6px;color:' + mc + ';font-family:monospace;line-height:1.2;user-select:all;');
    curCode.id = 'lm-room-curcode';
    var cbtns = el('div', 'display:flex;gap:6px;justify-content:center;flex-wrap:wrap;margin:4px 0;');
    var bCopy = bt('default', btn2Css, _lmMhT('roomCopy', 'Copy code'));
    bCopy.id = 'lm-room-copy';
    bCopy.type = 'button';
    var bCopyLink = bt('default', btn2Css, _lmMhT('roomCopyLink', 'Copy link'));
    bCopyLink.id = 'lm-room-copylink';
    bCopyLink.type = 'button';
    cbtns.appendChild(bCopy);
    cbtns.appendChild(bCopyLink);
    /* phones: the system share sheet (WhatsApp, Discord, ...); only where the browser has it */
    var bShare: HTMLButtonElement | null = null;
    /* not every browser has navigator.share */
    if (((navigator.share) as Navigator['share'] | undefined)) {
        bShare = bt('default', btn2Css, _lmMhT('roomShareBtn', 'Share'));
        bShare.id = 'lm-room-share';
        bShare.type = 'button';
        cbtns.appendChild(bShare);
    }
    var bQr = bt('default', btn2Css, _lmMhT('roomQrBtn', 'QR'));
    bQr.id = 'lm-room-qrbtn';
    bQr.type = 'button';
    bQr.setAttribute('aria-expanded', 'false');
    cbtns.appendChild(bQr);
    var qrWrap = el('div', 'display:none;margin:8px auto 4px;padding:10px;background:#ffffff;border-radius:8px;width:fit-content;');
    qrWrap.id = 'lm-room-qr';
    var qrOpen = false;
    var renderQr = function () {
        while (qrWrap.firstChild) qrWrap.removeChild(qrWrap.firstChild);
        if (!qrOpen || !_lmRoomState.code) {
            qrWrap.style.display = 'none';
            bQr.setAttribute('aria-expanded', 'false');
            return;
        }
        qrWrap.appendChild(_lmQrSvg(_lmRoomShareLink(_lmRoomState.code)));
        qrWrap.style.display = 'block';
        bQr.setAttribute('aria-expanded', 'true');
    };
    var link = el('input', inCss + 'font-size:12px;text-align:center;min-height:28px;padding:3px 6px;');
    link.id = 'lm-room-link';
    link.readOnly = true;
    var curInfo = el('div', 'font-size:11px;color:' + tc2 + ';margin-top:4px;');
    curInfo.id = 'lm-room-curinfo';
    var bRejoin = bt('primary', btnCss + 'margin-top:6px;display:none;', _lmMhT('roomRejoin', 'Rejoin'));
    bRejoin.id = 'lm-room-rejoin';
    bRejoin.type = 'button';
    cur.appendChild(curName);
    cur.appendChild(curCode);
    cur.appendChild(cbtns);
    cur.appendChild(qrWrap);
    cur.appendChild(link);
    cur.appendChild(curInfo);
    cur.appendChild(bRejoin);
    scroll.appendChild(cur);
    /* owner only: Close room (with a confirm step) */
    var own = el('div', 'display:none;text-align:center;padding:6px 8px;margin-bottom:8px;border:1px solid rgba(255,90,90,0.35);border-radius:var(--lm-radius,6px);background:rgba(0,0,0,0.15);');
    own.id = 'lm-room-own';
    var ownName = el('div', 'font-size:12px;color:' + tc2 + ';margin-bottom:4px;');
    ownName.id = 'lm-room-ownname';
    var bCloseRoom = bt('danger', btn2Css, _lmMhT('roomCloseBtn', 'Close room'));
    bCloseRoom.id = 'lm-room-closeroom';
    bCloseRoom.type = 'button';
    var ask = el('div', 'display:none;');
    ask.id = 'lm-room-closeask';
    /* the room and owner key the shown confirm is for (bCloseRoom), null: none asked */
    var closeArm: { code: string, key: string } | null = null;
    ask.appendChild(el('div', 'font-size:13px;font-weight:700;margin-bottom:6px;', _lmMhT('roomCloseAsk', 'Close the room for everyone?')));
    var askBtns = el('div', 'display:flex;gap:6px;justify-content:center;flex-wrap:wrap;');
    var bCloseYes = bt('danger', btnCss, _lmMhT('roomCloseYes', 'Yes, close it'));
    bCloseYes.id = 'lm-room-closeyes';
    bCloseYes.type = 'button';
    var bCloseNo = bt('default', btn2Css, _lmMhT('roomCancel', 'Cancel'));
    bCloseNo.id = 'lm-room-closeno';
    bCloseNo.type = 'button';
    askBtns.appendChild(bCloseYes);
    askBtns.appendChild(bCloseNo);
    ask.appendChild(askBtns);
    own.appendChild(ownName);
    own.appendChild(bCloseRoom);
    own.appendChild(ask);
    scroll.appendChild(own);
    var msg = el('div', 'display:none;padding:6px 8px;margin-bottom:8px;border-radius:var(--lm-radius-s,4px);font-size:12px;background:rgba(0,0,0,0.2);');
    msg.id = 'lm-room-msg';
    msg.setAttribute('role', 'alert');
    scroll.appendChild(msg);
    var tabs = el('div', 'display:flex;gap:6px;justify-content:center;margin-bottom:8px;flex-wrap:wrap;');
    tabs.id = 'lm-room-tabs';
    scroll.appendChild(tabs);
    var panes: Record<string, HTMLDivElement> = {};
    var view = tab === 'join' || tab === 'list' || tab === 'create' ? tab : (tab === 'rejoin' || code ? 'join' : 'create');
    [['create', _lmMhT('roomCreate', 'Create')], ['join', _lmMhT('roomJoin', 'Join')], ['list', _lmMhT('roomPublic', 'Public rooms')]].forEach(function (t) {
        var b = el('div', 'cursor:pointer;font-size:12px;padding:6px 12px;border-radius:var(--lm-radius-s,4px);border:1px solid ' + pc2 + ';', t[1]);
        b.id = 'lm-room-tab-' + t[0];
        b.addEventListener('click', function (e) { e.stopPropagation(); view = t[0]; paint(); if (view === 'list' && !listLoaded) loadList(); });
        tabs.appendChild(b);
        panes[t[0]] = el('div');
        panes[t[0]].id = 'lm-room-pane-' + t[0];
        scroll.appendChild(panes[t[0]]);
    });
    var row = function (pane: HTMLElement, label: string, ctl: HTMLInputElement | HTMLSelectElement, valEl?: HTMLElement) {
        var r = el('div', 'display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;');
        var l = el('label', 'flex:0 0 120px;font-size:12px;color:' + tc2 + ';', label);
        if (ctl.id) l.htmlFor = ctl.id;
        r.appendChild(l);
        var w = el('div', 'flex:1 1 160px;display:flex;align-items:center;gap:8px;min-width:0;');
        w.appendChild(ctl);
        if (valEl) w.appendChild(valEl);
        r.appendChild(w);
        pane.appendChild(r);
    };
    var range = function (id: string, min: number, max: number, val: number): [LmRoomRangeInput, HTMLSpanElement] {
        var r =  ((el('input', 'flex:1 1 auto;min-width:0;accent-color:' + mc + ';')) as LmRoomRangeInput);
        r.type = 'range'; r.min = min; r.max = max; r.step = 1; r.value = val; r.id = id;
        var v = el('span', 'flex:0 0 30px;text-align:right;font-weight:700;color:' + mc + ';', String(val));
        v.id = id + '-val';
        r.addEventListener('input', function () { v.textContent = r.value; });
        return [r, v];
    };
    var text = function (id: string, max: number, ph: string, type: string): HTMLInputElement {
        var i = el('input', inCss);
        i.type = type || 'text'; i.id = id; i.maxLength = max; i.autocomplete = type === 'password' ? 'new-password' : 'off';
        i.spellcheck = false;
        if (ph) i.placeholder = ph;
        return i;
    };
    /* Create */
    var pc_ = panes['create'];
    var selMode = el('select', inCss);
    selMode.id = 'lm-room-mode';
    [['ffa', 'FFA'], ['teams', _lmMhT('roomTeams', 'Teams')]].forEach(function (o) { var op = el('option', 'color:#000;', o[1]); op.value = o[0]; selMode.appendChild(op); });
    row(pc_, _lmMhT('roomMode', 'Mode'), selMode);
    var rb = range('lm-room-bots', 0, 100, 0); row(pc_, _lmMhT('roomBots', 'Bots'), rb[0], rb[1]);
    var rt = range('lm-room-tier', 1, 5, 2); row(pc_, _lmMhT('roomMapSize', 'Map size'), rt[0], rt[1]);
    var rm = range('lm-room-max', 2, 50, 10); row(pc_, _lmMhT('roomMaxPlayers', 'Max players'), rm[0], rm[1]);
    var cName = text('lm-room-name', 24, '', 'text'); row(pc_, _lmMhT('roomNameOpt', 'Room name (optional)'), cName);
    var cPass = text('lm-room-cpass', 32, '', 'password'); row(pc_, _lmMhT('roomPassOpt', 'Password (optional)'), cPass);
    var pubWrap = el('label', 'display:flex;align-items:center;gap:8px;margin-bottom:10px;cursor:pointer;font-size:12px;');
    var cPub = el('input', 'width:18px;height:18px;accent-color:' + mc + ';margin:0;');
    cPub.type = 'checkbox'; cPub.id = 'lm-room-public';
    pubWrap.appendChild(cPub);
    pubWrap.appendChild(el('span', '', _lmMhT('roomListed', 'Show in public rooms')));
    pc_.appendChild(pubWrap);
    var bCreate = bt('primary', btnCss + 'width:100%;', _lmMhT('roomCreateBtn', 'Create room'));
    bCreate.id = 'lm-room-create'; bCreate.type = 'button';
    pc_.appendChild(bCreate);
    /* Join */
    var pj = panes['join'];
    var jCode = text('lm-room-code', 6, 'ABC234', 'text');
    jCode.style.textTransform = 'uppercase';
    jCode.style.letterSpacing = '3px';
    jCode.style.fontFamily = 'monospace';
    jCode.style.fontSize = '18px';
    jCode.setAttribute('autocapitalize', 'characters');
    var last = '';
    try { last = _lmRoomCode((window.lmStore || window.localStorage).getItem('lmLastRoom')); } catch (e) { }
    jCode.value = _lmRoomCode(code) || _lmRoomState.code || last;
    jCode.addEventListener('input', function () { var v = jCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); if (v !== jCode.value) jCode.value = v; });
    row(pj, _lmMhT('roomCode', 'Room code'), jCode);
    var jPass = text('lm-room-jpass', 32, '', 'password'); jPass.autocomplete = 'off';
    row(pj, _lmMhT('roomPassOpt', 'Password (optional)'), jPass);
    var bJoin = bt('primary', btnCss + 'width:100%;', _lmMhT('roomJoinBtn', 'Join room'));
    bJoin.id = 'lm-room-join'; bJoin.type = 'button';
    pj.appendChild(bJoin);
    /* Public rooms */
    var pl = panes['list'];
    var bRefresh = bt('default', btn2Css + 'margin-bottom:8px;', '⟳ ' + _lmMhT('roomRefresh', 'Refresh'));
    bRefresh.id = 'lm-room-refresh'; bRefresh.type = 'button';
    pl.appendChild(bRefresh);
    var list = el('div');
    list.id = 'lm-room-list';
    pl.appendChild(list);
    var listLoaded = false, busy = false;
    /* this window's requests (list, create, join, rejoin) own their replies only while it is the
     * attached room window of the same page root and boot has not failed; close() ends it first */
    var roomRoot = document.documentElement;
    var modalClosed = false;
    var ownsModal = function (): boolean {
        var boot = window.LM && window.LM.boot;
        return !modalClosed && document.documentElement === roomRoot &&
            document.getElementById('lm-room-modal') === md &&
            !(boot && (boot.requiredFailed || boot.initState === 'failed'));
    };
    /* the one pending connection request (create, join, public join or rejoin) of this window: its
     * own function, so a cancelled or older request never owns a reply, also when replies come in
     * reverse order. md._lmCancelJoin (a Join or Connect of another server, app-menu.js) cancels it
     * and keeps the window open; the list and Close room are not connection requests */
    var connectionRequest: (() => boolean) | null = null;
    var beginConnectionRequest = function (): () => boolean {
        var ownsRequest = function (): boolean { return connectionRequest === ownsRequest && ownsModal(); };
        connectionRequest = ownsRequest;
        return ownsRequest;
    };
    md._lmCancelJoin = function () {
        if (!connectionRequest) return;
        connectionRequest = null;
        setBusy(false);
        say('');
    };
    var actions = [bCreate, bJoin, bRefresh, bRejoin, bCloseRoom, bCloseYes];
    var setBusy = function (on: boolean) {
        busy = on;
        actions.forEach(function (b) { b.disabled = on; b.style.opacity = on ? '0.5' : ''; });
        var lj = list.querySelectorAll('button');
        for (var i = 0; i < lj.length; i++) { lj[i].disabled = on; lj[i].style.opacity = on ? '0.5' : ''; }
    };
    var say = function (t: string, isErr?: boolean) {
        msg.style.display = t ? '' : 'none';
        msg.textContent = t || '';
        msg.style.color = isErr ? '#ff8080' : tc;
        msg.style.border = '1px solid ' + (isErr ? 'rgba(255,90,90,0.5)' : pc2);
    };
    var paint = function (note?: string, isErr?: boolean) {
        /* tabs holds only the tab divs made above */
        for (var i = 0; i < tabs.children.length; i++) {
            var on = tabs.children[i].id === 'lm-room-tab-' + view;
             ((tabs.children[i]) as HTMLElement).style.background = on ? mc : 'rgba(255,255,255,0.05)';
             ((tabs.children[i]) as HTMLElement).style.color = on ? pc : tc2;
             ((tabs.children[i]) as HTMLElement).style.fontWeight = on ? '700' : '400';
        }
        Object.keys(panes).forEach(function (k) { panes[k].style.display = k === view ? '' : 'none'; });
        var s = _lmRoomState;
        cur.style.display = s.code ? '' : 'none';
        if (s.code) {
            curCode.textContent = s.code;
            curName.textContent = (s.name ? s.name + ' · ' : '') + (s.mode === 'teams' ? _lmMhT('roomTeams', 'Teams') : 'FFA');
            link.value = _lmRoomShareLink(s.code);
            renderQr();
            curInfo.textContent = _lmMhT('roomShare', 'Share the code or link with your friends.') +
                (s.idleMin > 0 ? ' ' + _lmMhT('roomIdle', 'The room closes after {n} minutes without players.').replace('{n}', String(s.idleMin)) : '');
            bRejoin.style.display = s.lost || !_lmRoomConnected() ? '' : 'none';
        }
        var oc = _lmRoomOwnedCode();
        own.style.display = oc ? '' : 'none';
        /* the confirm asked for another room (or key) than the owned one now: asked again */
        if (!oc || (closeArm && (closeArm.code !== oc || closeArm.key !== _lmRoomOwnerKey(oc)))) { ask.style.display = 'none'; closeArm = null; }
        bCloseRoom.style.display = ask.style.display === 'none' ? '' : 'none';
        /* the room the confirm closes is named while it is asked */
        ownName.style.display = oc && (oc !== s.code || ask.style.display !== 'none') ? '' : 'none';
        ownName.textContent = oc ? _lmMhT('roomYours', 'Your room') + ' ' + oc : '';
        if (note !== undefined) say(note, isErr);
    };
    md._lmPaint = paint;
    /* 'join' closes the window when the room socket opens, 'create' keeps it open (the code to share) */
    var after = '';
    var connected = function (kind?: string) { after = kind || 'join'; say(_lmMhT('roomConnecting', 'Connecting…'), false); paint(); };
    md._lmOnOpen = function () {
        var k = after;
        after = '';
        if (k === 'join') { close(); return; }
        paint(_lmMhT('roomConnected', 'Connected to the room.'), false);
    };
    /* list */
    var loadList = function () {
        if (busy) return;
        listLoaded = true;
        setBusy(true);
        while (list.firstChild) list.removeChild(list.firstChild);
        list.appendChild(el('div', 'padding:12px;text-align:center;color:' + tc2 + ';', _lmMhT('roomLoading', 'Loading…')));
        _lmRoomFetch('list').then(function (res) {
            if (!ownsModal()) return;
            setBusy(false);
            while (list.firstChild) list.removeChild(list.firstChild);
            var rawRooms = res.status === 200 && res.data && Array.isArray(res.data.rooms) ? res.data.rooms : null;
            if (!rawRooms) { list.appendChild(el('div', 'padding:12px;text-align:center;color:#ff8080;', _lmRoomErr(res.status === 200 ? 500 : res.status, false))); return; }
            type LmRoomListItem = { id: string | number; name?: unknown; hasPassword?: unknown; mode?: unknown; players?: unknown; maxPlayers?: unknown };
            var isRoomListItem = function (r: unknown): r is LmRoomListItem {
                if (!r || typeof r !== 'object') return false;
                var rec: Record<string, unknown> = Object(r);
                return typeof rec['id'] === 'string' || typeof rec['id'] === 'number';
            };
            var rooms: LmRoomListItem[] = rawRooms.filter(isRoomListItem).slice(0, 100);
            if (!rooms.length) { list.appendChild(el('div', 'padding:12px;text-align:center;color:' + tc2 + ';', _lmMhT('roomNone', 'No public rooms right now.'))); return; }
            rooms.forEach(/* a listed room (server JSON, checked by the filter) */ function (r) {
                var id = String(r.id).slice(0, 32);
                var item = el('div', 'padding:6px 4px;border-bottom:1px solid rgba(255,255,255,0.06);');
                item.className = 'lm-room-item';
                var line = el('div', 'display:flex;align-items:center;gap:8px;');
                var nm = el('div', 'flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700;', (r.hasPassword ? '🔒 ' : '') + (String(r.name || '').slice(0, 24) || '—'));
                nm.className = 'lm-room-iname';
                if (r.hasPassword) nm.title = _lmMhT('roomProtected', 'Password protected');
                var meta = el('div', 'flex:none;font-size:11px;color:' + tc2 + ';', (r.mode === 'teams' ? _lmMhT('roomTeams', 'Teams') : 'FFA') + ' · ' + Math.max(0, Number(r.players) | 0) + '/' + Math.max(0, Number(r.maxPlayers) | 0));
                var bj = bt('default', btn2Css, _lmMhT('roomJoin', 'Join'));
                bj.className = 'lm-room-ljoin';
                bj.type = 'button';
                line.appendChild(nm);
                line.appendChild(meta);
                line.appendChild(bj);
                item.appendChild(line);
                var go = function (pw: string) {
                    if (busy) return;
                    setBusy(true);
                    say(_lmMhT('roomConnecting', 'Connecting…'), false);
                    var ownsRequest = beginConnectionRequest();
                    _lmRoomJoin({ id: id }, pw, function (err) { connectionRequest = null; setBusy(false); if (err) say(err, true); else connected(); }, ownsRequest);
                };
                if (r.hasPassword) {
                    var pwRow = el('div', 'display:none;gap:6px;margin-top:6px;');
                    var pw = text('', 32, _lmMhT('roomPass', 'Password'), 'password');
                    pw.className = 'lm-room-lpass';
                    pw.autocomplete = 'off';
                    var ok = bt('primary', btnCss, _lmMhT('roomJoin', 'Join'));
                    ok.className = 'lm-room-lpassok';
                    ok.type = 'button';
                    pwRow.appendChild(pw);
                    pwRow.appendChild(ok);
                    item.appendChild(pwRow);
                    bj.addEventListener('click', function (e) { e.stopPropagation(); pwRow.style.display = 'flex'; pw.focus(); });
                    ok.addEventListener('click', function (e) { e.stopPropagation(); go(pw.value); });
                    pw.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.keyCode === 13) { e.preventDefault(); go(pw.value); } });
                } else bj.addEventListener('click', function (e) { e.stopPropagation(); go(''); });
                list.appendChild(item);
            });
        });
    };
    bRefresh.addEventListener('click', function (e) { e.stopPropagation(); loadList(); });
    /* create */
    bCreate.addEventListener('click', function (e) {
        e.stopPropagation();
        if (busy) return;
        var name = String(cName.value || '').trim();
        if (name.length > 24 || /[<>\u0000-\u001f\u007f]/.test(name)) { say(_lmMhT('roomErrName', 'Room name: up to 24 characters, no < or >.'), true); return; }
        var body: LmRoomCreateBody = { mode: selMode.value === 'teams' ? 'teams' : 'ffa', bots: +rb[0].value | 0, tier: +rt[0].value | 0, maxPlayers: +rm[0].value | 0, public: !!cPub.checked };
        var pass = String(cPass.value || '').slice(0, 32);
        if (pass) body.password = pass;
        if (name) body.name = name;
        setBusy(true);
        say(_lmMhT('roomConnecting', 'Connecting…'), false);
        var ownsRequest = beginConnectionRequest();
        _lmRoomFetch('create', body).then(function (res) {
            var d = res.data, c = d && _lmRoomCode(d.code);
            var url = d && _lmRoomUrlOk(d.url) ? d.url : '';
            var created = res.status === 200 && !!c && !!url;
            /* creation can succeed on the broker after the window is gone: keep its owner key (the
             * room can be closed from the next room window), but never connect with an abandoned ticket */
            if (!ownsRequest()) {
                if (d && created && c) _lmRoomKeepKey(c, d.ownerKey);
                return;
            }
            connectionRequest = null;
            setBusy(false);
            if (d && created && c && url) {
                /* a newer choice won during the join (ARCH-R05): the created room keeps its owner key (Close
                 * room, as an abandoned create), and the window shows no joined room */
                var joined = _lmRoomGo(url, c, pass, { mode: d.mode, name: name });
                if (joined) _lmRoomState.idleMin = Math.max(0, Number(d.expiresIdleMin) | 0);
                _lmRoomKeepKey(c, d.ownerKey);
                if (joined) connected('create');
                else if (!connectionRequest) paint('');
            } else say(_lmRoomErr(res.status === 200 ? 500 : res.status, true), true);
        });
    });
    /* join by code */
    var joinCode = function () {
        if (busy) return;
        var c = _lmRoomCode(jCode.value);
        /* codes never hold I, O, 0 or 1 (all four are left out of the alphabet, so none can be
         * mapped to another): a code read with one of them gets told which, not "enter the code" */
        if (!c) { say(/[IO01]/.test(String(jCode.value).toUpperCase()) ? _lmMhT('pkg.r10.roomCodeChars', 'Room codes never contain I, O, 0 or 1: check the code again.') : _lmMhT('roomErrCode', 'Enter the 6-character room code.'), true); return; }
        setBusy(true);
        say(_lmMhT('roomConnecting', 'Connecting…'), false);
        var pw = String(jPass.value || '').slice(0, 32);
        var ownsRequest = beginConnectionRequest();
        _lmRoomJoin({ code: c }, pw, function (err) {
            connectionRequest = null;
            setBusy(false);
            if (err) { say(err, true); return; }
            connected();
        }, ownsRequest);
    };
    bJoin.addEventListener('click', function (e) { e.stopPropagation(); joinCode(); });
    [jCode, jPass].forEach(function (i) { i.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.keyCode === 13) { e.preventDefault(); joinCode(); } }); });
    /* rejoin: a new ticket for the remembered code (and password) */
    bRejoin.addEventListener('click', function (e) {
        e.stopPropagation();
        if (busy || !_lmRoomState.code) return;
        setBusy(true);
        say(_lmMhT('roomConnecting', 'Connecting…'), false);
        var ownsRequest = beginConnectionRequest();
        _lmRoomJoin({ code: _lmRoomState.code }, _lmRoomState.pass, function (err, st) {
            connectionRequest = null;
            setBusy(false);
            /* the broker counts players from a status read every 15 s: the dropped player may still count */
            if (err) say(st === 409 ? _lmMhT('roomErrFullRetry', 'The room is full right now. Try again in a few seconds.') : err, true);
            else connected('join');
        }, ownsRequest);
    });
    /* close room: 204 room closed (leave it), 404 already gone (leave it), 403 key refused; the key is dropped on all three */
    /* the confirm is for the room (and owner key) shown when it was asked: a Yes after another tab
     * changed the owned rooms closed the newest one instead (#146 LM-MED-ROOM-CONFIRM) */
    bCloseRoom.addEventListener('click', function (e) {
        e.stopPropagation();
        if (busy) return;
        var oc = _lmRoomOwnedCode();
        closeArm = oc ? { code: oc, key: _lmRoomOwnerKey(oc) } : null;
        ask.style.display = '';
        paint();
    });
    bCloseNo.addEventListener('click', function (e) { e.stopPropagation(); closeArm = null; ask.style.display = 'none'; paint(); });
    bCloseYes.addEventListener('click', function (e) {
        e.stopPropagation();
        var c = _lmRoomOwnedCode(), k = c && _lmRoomOwnerKey(c), arm = closeArm;
        closeArm = null;
        ask.style.display = 'none';
        if (busy || !k || !arm || arm.code !== c || arm.key !== k) { paint(); return; }
        var s = _lmRoomState, isCur = s.code === c;
        if (isCur) { s.closing = true; s.closeLost = ''; }
        setBusy(true);
        paint(_lmMhT('roomClosing', 'Closing the room…'), false);
        _lmRoomFetch('close', { code: c, ownerKey: k }).then(function (res) {
            /* the broker's answer holds also when this window was closed meanwhile: a closed room is
             * left and its key dropped (it kept the room's code, link and key, and the end of its
             * connection then offered Rejoin to a room that no longer exists); only the window's own
             * text and buttons need it open */
            var owned = ownsModal();
            if (owned) setBusy(false);
            var lostWs = isCur && s.closing ? s.closeLost : '';
            if (isCur) { s.closing = false; s.closeLost = ''; }
            if (res.status === 204 || res.status === 404) {
                _lmRoomDropKey(c);
                after = '';
                _lmRoomLeave(c);
                if (owned) paint(res.status === 204 ? _lmMhT('roomClosed', 'Room closed.') : _lmMhT('roomCloseGone', 'The room is already closed.'), res.status !== 204);
                else {
                    var cm =  ((document.getElementById('lm-room-modal')) as LmRoomModal | null);
                    if (cm && cm._lmPaint) cm._lmPaint();
                }
                return;
            }
            if (res.status === 403) _lmRoomDropKey(c);
            /* the room connection ended meanwhile: the usual Rejoin */
            if (lostWs && typeof window._lmRoomOnClose === 'function') window._lmRoomOnClose(lostWs);
            if (owned) paint(res.status === 403 ? _lmMhT('roomCloseDenied', 'This room cannot be closed from this device.') : _lmRoomErr(res.status, false), true);
        });
    });
    bCopy.addEventListener('click', function (e) { e.stopPropagation(); _lmRoomCopy(_lmRoomState.code, bCopy, _lmMhT('roomCopy', 'Copy code')); });
    bCopyLink.addEventListener('click', function (e) { e.stopPropagation(); _lmRoomCopy(_lmRoomShareLink(_lmRoomState.code), bCopyLink, _lmMhT('roomCopyLink', 'Copy link')); });
    if (bShare) bShare.addEventListener('click', function (e) {
        e.stopPropagation();
        if (!_lmRoomState.code) return;
        /* cancelling the share sheet rejects the promise: nothing to report */
        try { navigator.share({ title: 'Expanding Land', text: _lmMhT('roomShareInvite', 'Join my Expanding Land room') + ' (' + _lmRoomState.code + ')', url: _lmRoomShareLink(_lmRoomState.code) }).catch(function () { }); } catch (err) { }
    });
    bQr.addEventListener('click', function (e) {
        e.stopPropagation();
        qrOpen = !qrOpen;
        renderQr();
    });
    /* typing here never reaches the game hotkeys */
     ((['keydown', 'keyup', 'keypress']) as ('keydown' | 'keyup' | 'keypress')[]).forEach(function (t) { md.addEventListener(t, function (e) { if (e.key !== 'Escape' && e.keyCode !== 27) e.stopPropagation(); }); });
    /* with another window open that closes on Esc, only the one in front closes (winstack.js): the
     * room window closed itself under a newer window, or the older window closed under this one */
    md._lmEsc = true;
    /* the Hotkeys window's "Close window" key (#233) through the shared window controller (modal-chrome.js
     * LM.ui.windowControl, #266 FX-UI-19): only while this window is in front, the press taken and not passed on */
    var lmUi = window.LM && window.LM.ui;
    var ctl = lmUi && typeof lmUi.windowControl === 'function' ? lmUi.windowControl({ root: function () { return md; }, close: function () { close(); } }) : null;
    /* closed without joining: the server list shows the server the player is still on */
    /* true: another window replaces it (an Event when called as HTMLElement._lmClose) */
    var close = function (replaced?: boolean | Event) {
        modalClosed = true;
        connectionRequest = null;
        if (ctl) ctl.closed();
        if (md.parentNode) md.parentNode.removeChild(md);
        if (replaced === true || typeof $ !== 'function') return;
        var prev = window._lmPrivGmPrev;
        if ($('#gamemode').val() === '5003' && !_lmIsRoomUrl(window.legendmod && window.legendmod.ws) && prev && prev !== '5003' &&
            $('#gamemode option[value="' + prev + '"]').length) $('#gamemode').val(prev);
    };
    md._lmClose = close;
    x.addEventListener('click', function (e) { e.stopPropagation(); close(); });
    if (ctl) ctl.opened();
    document.body.appendChild(md);
    paint(tab === 'rejoin' && _lmRoomState.lost ? _lmMhT('roomLost', 'Disconnected from the private room.') : undefined, tab === 'rejoin');
    if (view === 'list') loadList();
    return md;
}
window._lmRoomOpen = _lmRoomOpen;
/* Map border colour: the theme colour, or a slowly cycling rainbow with "Rainbow map borders"
 * (returned as #rrggbb so every border path can parse it). */
function _lmBorderColorNow(): string {
    var base = (typeof defaultSettings !== 'undefined' && defaultSettings.bordersColor) || '#ff0000';
    if (typeof defaultmapsettings === 'undefined' || !defaultmapsettings.rainbowMapBorders) return base;
    /* rainbow map border cycling speed multiplier */
    var _spd = Number(defaultSettings.rainbowMapBordersSpeed) || 1;
    var h = (((Date.now() * _spd * 5) / 100) % 360) / 60, x = 1 - Math.abs(h % 2 - 1), r = 0, g = 0, b = 0;
    if (h < 1) { r = 1; g = x; } else if (h < 2) { r = x; g = 1; } else if (h < 3) { g = 1; b = x; }
    else if (h < 4) { g = x; b = 1; } else if (h < 5) { r = x; b = 1; } else { r = 1; b = x; }
    var hx = function (v: number) { return ('0' + Math.round(v * 255).toString(16)).slice(-2); };
    return '#' + hx(r) + hx(g) + hx(b);
}
/* Translations: window.lmT(key, vars) is LMi18n.t from languages/lm-i18n.js, its texts built from
 * developers/i18n/src/*.json (see developers/i18n/README.md). It answers in the language chosen in
 * Choose Language, else English, else returns the key: the callers that pass their own English check
 * for "=== key". Without the file (it failed to load) every caller shows its English fallback. */
if (typeof window.lmT !== 'function') window.lmT =  function (key: string) { return String(key); };
/* League reset countdown: secondsUntilReset (login field 19, leagues reply field 6) kept as an absolute time. */
window._lmNoteLeaguesReset = /* login field 19 / leagues reply (server data) */ function (info: { secondsUntilReset?: unknown } | null | undefined) {
    if (!info) return;
    var secs = Number(info.secondsUntilReset);
    /* #227 L1-08: a reply without a positive time (the field left out decodes as 0) says nothing about the
     * reset: it keeps the known deadline instead of clearing it (an account reset clears it, agar-auth.js) */
    if (!(secs > 0 && isFinite(secs))) return;
    window._lmLeaguesResetAt = Date.now() + secs * 1000;
};
/* Chat popups had no limit: a spammer could cover the screen for 15 s per message.
 * Keep the newest 6 chat/command popups (system popups are not touched). */
window._lmTrimChatToasts = function () {
    var chat = $('#toast-container > .toast').filter( function (this: HTMLElement) { return $(this).find('.message-nick, .command-nick').length > 0; });
    if (chat.length > 6) {
        var drop = chat.slice(0, chat.length - 6);
        if (window.application && typeof window.application._lmDisposeChatMedia === 'function') {
            window.application._lmDisposeChatMedia(drop);
        }
        drop.remove();
    }
};
window._lmPurchaseFailToast =  function (what: string, reason: unknown) {
    if (!window.toastr) return;
    var code = Number(reason);
    /* what: the tag, already in the chosen language and escaped */
    if (code === 2) toastr.error('<b>[' + what + ']:</b> ' + lmT('game1.purchase.notEnough'));
    else if (code === 3) toastr.error('<b>[' + what + ']:</b> ' + lmT('game1.purchase.unavailable'));
    else toastr.warning('<b>[' + what + ']:</b> ' + lmT('game1.purchase.failed'));
};
/* Last 30 uncaught errors, kept in memory only for "Copy debug info" (Settings tab). */
window._lmRecentErrors = window._lmRecentErrors || [];
window._lmErrorGroups = window._lmErrorGroups || { byKey: {}, list: [], dropped: 0 };
function lmKeepRecentError(msg: unknown, at?: number) {
    var list = window._lmRecentErrors;
    if (!Array.isArray(list)) return;
    var ts = typeof at === 'number' && isFinite(at) ? at : Date.now();
    var stamp = typeof Date === 'function' ? new Date(ts).toISOString().slice(11, 19) : '00:00:00';
    list.push(stamp + ' ' + String(msg).slice(0, 300));
    if (list.length > 30) list.shift();
}
function lmRecordResourceError(file: string, tag: unknown, rel: unknown, at?: number, online?: boolean) {
    var ts = typeof at === 'number' && isFinite(at) ? at : Date.now();
    lmKeepRecentError(file ? 'failed to load ' + file : 'error', ts);
    try { lmNoteErrorGroup('resource', '', file, 0, '', tag, ts, lmDiagResourceStage(rel, online)); } catch (e) { }
}
function lmDrainEarlyResources(): void {
    var early = window._lmEarlyResources;
    if (!Array.isArray(early) || !early.length) return;
    window._lmEarlyResources = [];
    for (var i = 0; i < early.length; i++) {
        var item = early[i];
        if (item && typeof item.file === 'string' && item.file) {
            lmRecordResourceError(item.file, item.tag, item.rel, item.at, item.online);
        }
    }
}
(function () {
    /* the grouping must never throw out of an error handler */
    function group(kind: string, msg: unknown, file: unknown, line: unknown, stack: unknown, tag: unknown, by?: string, errObj?: unknown) {
        try { lmNoteErrorGroup(kind, msg, file, line, stack, tag, Date.now(), by, errObj); } catch (e) { }
    }
    window.addEventListener('error', function (e) {
        if (!e) return;
        var where = e.filename ? ' @' + String(e.filename).split('/').slice(3).join('/') + ':' + e.lineno : '';
        /* a resource error's target: the script or image that failed (the event has no message) */
        var target = e.target && e.target !== window ?  ((e.target) as HTMLImageElement) : null;
        var err: { stack?: unknown } | null | undefined = e.error;
        /* the failed file's address only for its kind (lmResourceCategory): it is never kept */
        if (!e.message && target && target.tagName) {
            var file = target.src || (target as unknown as { href?: string }).href || '';
            var rel = target.tagName.toLowerCase() === 'link' ? (target as unknown as HTMLLinkElement).rel : target.tagName.toLowerCase();
            lmRecordResourceError(file, target.tagName, rel);
        } else {
            lmKeepRecentError((e.message || (target && target.src ? 'failed to load ' + target.src : 'error')) + where);
            group('error', e.message, e.filename, e.lineno, err && err.stack, '', undefined, err);
        }
    }, true);
    window.addEventListener('unhandledrejection', function (e) {
        var r: { message?: string; stack?: unknown } | null | undefined = e && e.reason; /* an Error or any other value (its message: undefined) */
        lmKeepRecentError('unhandled promise: ' + (r && (r.message || r)) );
        group('rejection', r && typeof r === 'object' ? r.message : r, '', 0, r && typeof r === 'object' ? r.stack : '', '', undefined, r);
    });
    window._lmErrorListenerReady = true;
})();
/* #254 BGI-02/03: the same errors grouped, in memory only (nothing is sent from here). One group per
 * signature: kind, origin class, source file, the top first-party function and the message with every
 * volatile or private part taken out (addresses, numbers, quoted values, long ids); a repeat only counts
 * (10,000 identical errors are one group with n = 10000). At most 50 groups (a settled group makes room:
 * lmErrorGroupAdd, #264 DCE-01); what finds no room is counted in `dropped`. Errors of other origins (extensions, user scripts, a cross-origin "Script error.") and failed
 * resources are kept as their own classes: they are not Legend Mod faults. Line numbers change with every
 * build: they stay in the first sample (`at`), never in the signature. */
var LM_ERROR_GROUPS_MAX = 50;
var LM_FIRST_PARTY_HOSTS = ['www.legendmod.ml', 'legendmod.ml', 'jimboy3100.github.io'];
/* #254 BGI-R06: one normalization for client and server. This version and every rule of lmNormalizeErrorText
 * equal NORMALIZATION_VERSION and normalizeText of server/lm-server/diagnostics.ts (bugintel.js compares them);
 * a change of either rule changes both and this number */
var LM_ERROR_NORMALIZATION_VERSION = 1;
function lmNormalizeErrorText(msg: unknown): string {
    return String(msg == null ? '' : msg).slice(0, 300)
        .replace(/[a-z][a-z0-9+.-]*:\/\/[^\s'"()<>]*/gi, '<url>')
        .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '<email>')
        /* only the property of a TypeError ("reading 'x'", "setting 'x'") stays; any other quoted value goes */
        .replace(/\((reading|setting) '([A-Za-z_$][\w$]{0,40})'\)/g, '($1 `$2`)')
        .replace(/'[^']*'|"[^"]*"/g, '?')
        .replace(/[A-Za-z0-9_-]{24,}/g, '#')
        .replace(/\d+(\.\d+)*/g, '#')
        .replace(/[^\x20-\x7e]/g, '?')
        .replace(/@/g, '?')
        .replace(/\s+/g, ' ').trim().slice(0, 160);
}
/* #264 DCE-R10: approved exception templates (exact sync with server SAFE_ERROR_TEMPLATES); unknown free-form strings
 * (which can embed unquoted player nicks, DOM values, or tokens) fail closed to '[redacted]' */
var LM_DIAG_MAX_FRAMES = 10;
var LM_DIAG_ERR_TYPES = ['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'URIError', 'EvalError', 'DOMException', 'Unknown'];
var LM_SAFE_ERROR_PATTERNS: RegExp[] = [
    /^$/,
    /^(?:error|rejected|Script error\.?|Out of memory|QuotaExceededError|WebGL context lost|Load failed|Failed to fetch|NetworkError when attempting to fetch resource)$/,
    /^(?:[A-Za-z]+Error:\s*)?Cannot (?:read|set|delete|destructure) propert(?:y|ies)(?: of (?:undefined|null|[a-z]+)(?: \((?:reading|setting) `[A-Za-z_$][\w$]{0,40}`\))?)?$/,
    /^(?:[A-Za-z]+Error:\s*)?(?:Maximum call stack size exceeded|Invalid array length|Assignment to constant variable|Unexpected end of JSON input|Unexpected token \?|ResizeObserver loop(?: completed with undelivered notifications| limit exceeded)?)$/,
    /^(?:[A-Za-z]+Error:\s*)?\? is not (?:a function|a constructor|iterable|defined|an object|null|undefined)$/,
    /^(?:[A-Za-z]+Error:\s*)?Failed to (?:execute|construct) \?(?: on \?)?$/,
    /^token refresh failed$/
];
function lmSafeErrorText(norm: string): string {
    for (var i = 0; i < LM_SAFE_ERROR_PATTERNS.length; i++) {
        if (LM_SAFE_ERROR_PATTERNS[i]!.test(norm)) return norm;
    }
    return '[redacted]';
}
/* a script address as an origin class and a source: only http/https with an allowlisted host gives cls='first' (#264 DCE-R09) */
function lmErrorSource(file: unknown, pageHost: string): { cls: string; src: string } {
    var f = String(file == null ? '' : file);
    if (!f) return { cls: 'unknown', src: '-' };
    var m = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)/i.exec(f);
    if (!m) return { cls: 'ext', src: /^VM\d|userscript/i.test(f) ? 'userscript' : 'other-origin' };
    var proto = m[1] ? m[1].toLowerCase() : '', host = m[2] ? m[2].toLowerCase() : '', p = m[3] || '';
    if (/-extension$/.test(proto)) return { cls: 'ext', src: 'extension' };
    if (/\.user\.js$|userscript/i.test(p)) return { cls: 'ext', src: 'userscript' };
    if (proto !== 'http' && proto !== 'https') return { cls: 'ext', src: 'other-origin' };
    var firstHost = host === pageHost.toLowerCase() || LM_FIRST_PARTY_HOSTS.indexOf(host) >= 0;
    if (!firstHost && host === 'cdn.jsdelivr.net') {
        var jsd = /^\/gh\/jimboy3100\/jimboy3100\.github\.io@[^/]+\/(.+)$/.exec(p);
        if (jsd && jsd[1]) { p = '/' + jsd[1]; firstHost = true; }
    } else if (!firstHost && host === 'raw.githubusercontent.com') {
        var rawgh = /^\/jimboy3100\/jimboy3100\.github\.io\/(?:refs\/heads\/)?[^/]+\/(.+)$/.exec(p);
        if (rawgh && rawgh[1]) { p = '/' + rawgh[1]; firstHost = true; }
    }
    if (!firstHost) return { cls: 'ext', src: 'other-origin' };
    var clean = p.replace(/^\/+/, '');
    return /^[A-Za-z0-9._/-]{1,100}$/.test(clean) ? { cls: 'first', src: clean } : { cls: 'first', src: 'page' };
}
/* #264 DCE-R09 / DCE-15A: parse Chrome/V8 (`at fn (url)`, `at async fn`, `at new C`, `at fn [as alias]`, `at url`) and Firefox/Safari (`fn@url`, `@url`)
 * without guessing `http` as a function; keep up to 10 first-party frames and report true pre-cap depth in totalFrames */
function lmParseStackMeta(stack: unknown, pageHost: string): { frames: string[]; totalFrames: number } {
    var out: string[] = [], totalFrames = 0;
    var lines = String(stack == null ? '' : stack).slice(0, 8000).split('\n');
    for (var i = 0; i < lines.length; i++) {
        var ln = (lines[i] || '').trim();
        if (!ln || ln.indexOf('://') < 0) continue;
        totalFrames++;
        if (out.length >= LM_DIAG_MAX_FRAMES) continue;
        var mod = '', rawFn = '', url = '', lno = '', cno = '';
        var ff = /^([A-Za-z_$][\w$.<>]{0,60})?@(https?:\/\/[^\s)]+?):(\d{1,7})(?::(\d{1,7}))?$/.exec(ln);
        if (ff) {
            rawFn = ff[1] || ''; url = ff[2] || ''; lno = ff[3] || ''; cno = ff[4] || '';
        } else {
            var ch = /^(?:at\s+)?(?:(async|new|get|set)\s+)?(?:([A-Za-z_$][\w$.<>]{0,60})(?:\s+\[as\s+[^\]]{1,40}\])?\s+)?\(?(https?:\/\/[^\s)]+?):(\d{1,7})(?::(\d{1,7}))?\)?$/.exec(ln);
            if (!ch) continue;
            mod = ch[1] || ''; rawFn = ch[2] || ''; url = ch[3] || ''; lno = ch[4] || ''; cno = ch[5] || '';
        }
        var s = lmErrorSource(url, pageHost);
        if (s.cls !== 'first') continue;
        var baseFn = rawFn ? rawFn.replace(/[<>]/g, '') : '';
        var fn = baseFn ? (mod ? mod + '.' + baseFn : baseFn).slice(0, 60) : '';
        out.push(s.src + ':' + lno + (cno ? ':' + cno : '') + (fn ? ' ' + fn : ''));
    }
    return { frames: out, totalFrames: Math.min(200, totalFrames) };
}
function lmErrorFrames(stack: unknown, pageHost: string): string[] {
    return lmParseStackMeta(stack, pageHost).frames;
}
function lmErrorClass(err: unknown, stack: unknown): string {
    var raw = '';
    if (err && typeof err === 'object' && typeof (err as { name?: unknown }).name === 'string') raw = String((err as { name?: unknown }).name);
    else {
        var hm = /^([A-Za-z]+Error|DOMException):/.exec(String(stack || ''));
        if (hm && hm[1]) raw = hm[1];
    }
    return LM_DIAG_ERR_TYPES.indexOf(raw) >= 0 ? raw : (raw ? 'Error' : '');
}
function lmErrorCauses(err: unknown): string[] | undefined {
    var out: string[] = [];
    var seen: unknown[] = [];
    var cur = err as { cause?: unknown; errors?: unknown } | null | undefined;
    for (var i = 0; cur && typeof cur === 'object' && i < 2; i++) {
        if (seen.indexOf(cur) >= 0) break;
        seen.push(cur);
        var nxt = cur.cause !== undefined ? cur.cause : (Array.isArray(cur.errors) && cur.errors.length ? cur.errors[0] : undefined);
        if (!nxt || typeof nxt !== 'object') break;
        var c = lmErrorClass(nxt, '');
        if (c) out.push(c);
        cur = nxt as { cause?: unknown; errors?: unknown };
    }
    return out.length ? out : undefined;
}
function lmErrorCausesMeta(err: unknown, host: string): { cause?: string[]; causeFrames?: string[][] } {
    var cause: string[] = [], causeFrames: string[][] = [], seen: unknown[] = [];
    var cur = err as { cause?: unknown; errors?: unknown } | null | undefined;
    for (var i = 0; cur && typeof cur === 'object' && i < 2; i++) {
        if (seen.indexOf(cur) >= 0) break;
        seen.push(cur);
        var nxt = cur.cause !== undefined ? cur.cause : (Array.isArray(cur.errors) && cur.errors.length ? cur.errors[0] : undefined);
        if (!nxt || typeof nxt !== 'object') break;
        var c = lmErrorClass(nxt, '');
        if (c) cause.push(c);
        try {
            var rStack = (nxt as { stack?: unknown }).stack;
            if (typeof rStack === 'string' && rStack) {
                var parsed = lmParseStackMeta(rStack, host).frames.slice(0, 5);
                if (parsed.length) causeFrames.push(parsed);
            }
        } catch (_eC) { }
        cur = nxt as { cause?: unknown; errors?: unknown };
    }
    var res: { cause?: string[]; causeFrames?: string[][] } = {};
    if (cause.length) res.cause = cause;
    if (causeFrames.length) res.causeFrames = causeFrames;
    return res;
}
/* #264 DCE-01: a new group when the store is full. Before, a full store stayed full for the page's life (a delivered
 * group was never retired), so after 50 signatures every new fault was only counted. Now a group whose counts are all
 * settled (delivered, refused, given up, or cleared by a switch-off) and that no batch in flight holds goes first, the
 * least important and the oldest first; failing that, a more important newcomer (first-party, then a code) takes the
 * place of a less important group whose unsent count is then added to `dropped` (the batch reports it). Otherwise
 * the newcomer is only counted in `dropped`. The store stays at 50 groups; the delta and batch rules do not change
 * (a retired signature that comes back is a new group sending its own counts). */
function lmErrorGroupRank(g: LmErrorGroup): number {
    return g.cls === 'first' ? 0 : g.cls === 'code' ? 1 : 2;
}
function lmErrorGroupAdd(store: LmErrorGroups, g: LmErrorGroup): boolean {
    if (store.list.length >= LM_ERROR_GROUPS_MAX) {
        var held = typeof lmDiagState !== 'undefined' && lmDiagState.pending ? lmDiagState.pending.parts : [];
        var best = -1, bestScore = 0, rank = lmErrorGroupRank(g);
        for (var i = 0; i < store.list.length; i++) {
            var x = store.list[i];
            if (!x) continue;
            var inFlight = false;
            for (var j = 0; j < held.length; j++) { var p = held[j]; if (p && p.g === x) { inFlight = true; break; } }
            if (inFlight) continue;
            var settled = (x.sent || 0) >= x.n, r = lmErrorGroupRank(x);
            if (!settled && r <= rank) continue;
            /* settled first, then the least important, then the oldest */
            var score = (settled ? 0 : 4e15) + (2 - r) * 1e15 + x.last;
            if (best < 0 || score < bestScore) { best = i; bestScore = score; }
        }
        if (best < 0) { store.dropped++; return false; }
        var out = store.list[best];
        if (out) {
            store.dropped += Math.max(0, out.n - (out.sent || 0));
            delete store.byKey[out.key];
            if (typeof lmErrorGroupMemo !== 'undefined' && lmErrorGroupMemo.last && lmErrorGroupMemo.last.key === out.key) lmErrorGroupMemo.last = null;
        }
        store.list.splice(best, 1);
    }
    store.byKey[g.key] = g;
    store.list.push(g);
    return true;
}
/* #264 DCE-02: the context of a group's first occurrence, as fixed words: the game mode (the connection's serverType,
 * or replay), whether a life is played, the tab's visibility, the role in control, and what the call site adds (a
 * failed file's producer: the nearest app element id; a relay's attempt and next step; a stage; a duration bucket).
 * Read once per new group, never per repeat or frame. Keys and values equal the server's CTX rule (diagnostics.ts);
 * a value that does not fit is left out. */
var LM_DIAG_CTX_VALUE = /^[A-Za-z][A-Za-z0-9_-]{0,40}$|^[0-9]{1,6}$/;
/* the whole context as sent (the same form the server checks) */
var LM_DIAG_CTX = /^(mode|state|vis|role|by|try|next|stage|took)=([A-Za-z][A-Za-z0-9_-]{0,40}|[0-9]{1,6})(,(mode|state|vis|role|by|try|next|stage|took)=([A-Za-z][A-Za-z0-9_-]{0,40}|[0-9]{1,6})){0,8}$/;
/* #264 DCE-02: the role in control when a group first occurred, from the role owners: a multibox unit when
 * window.multiboxPlayerEnabled names one (lmSetMbUnit, its only writer), else the main connection spectating
 * (isSpectateEnabled, not playing) or the main player; "-fullmap" while the spectator mode is Full Map
 * (window.lmSpecMode, lmSpecSetMode). It is the session's role, not proof of which connection raised it (a code of a
 * unit or a Full Map tile names that itself). The server accepts these six words only. */
function lmDiagRole(lm: { play?: unknown; isSpectateEnabled?: unknown } | undefined): string {
    var role = window.multiboxPlayerEnabled != null ? 'unit' : lm && !lm.play && lm.isSpectateEnabled === true ? 'spectator' : 'main';
    return window.lmSpecMode === 'full' ? role + '-fullmap' : role;
}
function lmDiagCtx(extra?: Record<string, string>): string {
    var out: string[] = [];
    try {
        var lm = window.legendmod as unknown as { serverType?: unknown; play?: unknown; isSocketOpen?: () => boolean; isSpectateEnabled?: unknown } | undefined;
        var st = lm && typeof lm.serverType === 'string' && /^[a-z0-9]{1,20}$/.test(lm.serverType) ? lm.serverType : 'none';
        out.push('mode=' + (window._lmReplayQuiet ? 'replay' : st));
        out.push('state=' + (lm && lm.play ? 'playing' : lm && typeof lm.isSocketOpen === 'function' && lm.isSocketOpen() ? 'menu' : 'offline'));
        out.push('vis=' + (typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 'hidden' : 'visible'));
        out.push('role=' + lmDiagRole(lm));
        if (extra) for (var k in extra) if (/^(by|try|next|stage|took)$/.test(k) && LM_DIAG_CTX_VALUE.test(String(extra[k]))) out.push(k + '=' + extra[k]);
    } catch (e) { }
    return out.join(',');
}
/* #278: fixed IDs derived from tracked play.html static scripts/preloads and bundle/revision.json.
 * Independently allowlisted at intake; existing ctx keys remain readable by v1/v2/v3 collectors.
 * No arbitrary DOM id, URL, query, user skin, or path is placed in the report. */
var LM_DIAG_RESOURCE_ASSETS: Record<string, string> = {
    'asset-DisMojiPicker': 'LMexpress/vendor/DisMojiPicker.js',
    'asset-LMexpress': 'LMexpress/LMexpress.js',
    'asset-ProLicenceUsersTableJS': 'LMexpress/utils/ProLicenceUsersTableJS.js',
    'asset-_namespace': 'LMexpress/modules/utils/_namespace.js',
    'asset-admin': 'LMexpress/modules/admin/admin.js',
    'asset-agar-versions': 'LMexpress/modules/server/agar-versions.js',
    'asset-anchors': 'LMexpress/engine/spect/anchors.js',
    'asset-animated-skins': 'LMexpress/modules/skins/animated-skins.js',
    'asset-anti': 'LMexpress/engine/anti.js',
    'asset-auth': 'LMexpress/modules/auth/auth.js',
    'asset-auto-join': 'LMexpress/modules/server/auto-join.js',
    'asset-autoplay': 'LMexpress/engine/autoplay.js',
    'asset-ban-system': 'LMexpress/modules/admin/ban-system.js',
    'asset-boot-state': 'LMexpress/modules/boot/boot-state.js',
    'asset-bootstrap-3-4-1-min': 'LMexpress/vendor/bootstrap-3.4.1.min.js',
    'asset-bootstrap-colorpicker-min': 'LMexpress/vendor/bootstrap-colorpicker.min.js',
    'asset-button-hover': 'LMexpress/modules/ui/button-hover.js',
    'asset-camera-skins': 'LMexpress/modules/voice/camera-skins.js',
    'asset-captcha': 'LMexpress/engine/captcha.js',
    'asset-chat-commands': 'LMexpress/modules/chat/chat-commands.js',
    'asset-chat-embeds': 'LMexpress/modules/chat/chat-embeds.js',
    'asset-chat-emphasis': 'LMexpress/modules/chat/chat-emphasis.js',
    'asset-chat-media': 'LMexpress/modules/chat/chat-media.js',
    'asset-chat-panel-toggles': 'LMexpress/modules/chat/chat-panel-toggles.js',
    'asset-chat-translation': 'LMexpress/modules/i18n/chat-translation.js',
    'asset-clipboard': 'LMexpress/modules/utils/clipboard.js',
    'asset-cloud-settings': 'LMexpress/modules/settings/cloud-settings.js',
    'asset-context-menu-min': 'LMexpress/vendor/context-menu.min.js',
    'asset-coords': 'LMexpress/engine/spect/coords.js',
    'asset-copy-tools': 'LMexpress/modules/ui/copy-tools.js',
    'asset-core-01': 'LMexpress/engine/bundle/core-01.js',
    'asset-core-02': 'LMexpress/engine/bundle/core-02.js',
    'asset-core-03': 'LMexpress/engine/bundle/core-03.js',
    'asset-core-04': 'LMexpress/engine/bundle/core-04.js',
    'asset-core-05': 'LMexpress/engine/bundle/core-05.js',
    'asset-core-06': 'LMexpress/engine/bundle/core-06.js',
    'asset-core-07': 'LMexpress/engine/bundle/core-07.js',
    'asset-core-08': 'LMexpress/engine/bundle/core-08.js',
    'asset-core-09': 'LMexpress/engine/bundle/core-09.js',
    'asset-core-10': 'LMexpress/engine/bundle/core-10.js',
    'asset-core-11': 'LMexpress/engine/bundle/core-11.js',
    'asset-core-12': 'LMexpress/engine/bundle/core-12.js',
    'asset-core-13': 'LMexpress/engine/bundle/core-13.js',
    'asset-core-14': 'LMexpress/engine/bundle/core-14.js',
    'asset-core-15': 'LMexpress/engine/bundle/core-15.js',
    'asset-css-color': 'LMexpress/modules/utils/css-color.js',
    'asset-dom-setup': 'LMexpress/modules/boot/dom-setup.js',
    'asset-dyinglight': 'LMexpress/modules/dyinglight/dyinglight.js',
    'asset-effects': 'LMexpress/modules/ui/effects.js',
    'asset-event-bindings': 'LMexpress/modules/boot/event-bindings.js',
    'asset-factories': 'LMexpress/engine/spect/factories.js',
    'asset-feature-loaders': 'LMexpress/engine/core/loader/feature-loaders.js',
    'asset-foggy': 'LMexpress/utils/foggy.js',
    'asset-fullmap-health': 'LMexpress/engine/spect/fullmap-health.js',
    'asset-hotkeysCommand': 'LMexpress/engine/hotkeysCommand.js',
    'asset-html-escape': 'LMexpress/modules/utils/html-escape.js',
    'asset-hud-bg': 'LMexpress/modules/theme/hud-bg.js',
    'asset-hud-fixes': 'LMexpress/modules/ui/hud-fixes.js',
    'asset-hud-logs': 'LMexpress/modules/ui/hud-logs.js',
    'asset-i18n': 'LMexpress/i18n.js',
    'asset-i18n-bridge': 'LMexpress/modules/i18n/i18n-bridge.js',
    'asset-init': 'LMexpress/modules/boot/init.js',
    'asset-inject': 'LMexpress/modules/utils/inject.js',
    'asset-jquery-3-8-0-min': 'lib/jquery-3.8.0.min.js',
    'asset-jquery-ui-1-14-2-draggable': 'LMexpress/vendor/jquery-ui-1.14.2-draggable.js',
    'asset-key-event': 'LMexpress/utils/key-event.js',
    'asset-launch-params': 'LMexpress/modules/boot/launch-params.js',
    'asset-leaderboard-skins': 'LMexpress/modules/ui/leaderboard-skins.js',
    'asset-lm-en': 'languages/lm-en.js',
    'asset-lm-i18n': 'languages/lm-i18n.js',
    'asset-lm-web-analytics': 'lib/lm-web-analytics.js',
    'asset-master-client': 'LMexpress/engine/master/master-client.js',
    'asset-master-config': 'LMexpress/engine/master/master-config.js',
    'asset-master-oauth': 'LMexpress/engine/master/master-oauth.js',
    'asset-mb-login': 'LMexpress/engine/spect/mb-login.js',
    'asset-menu': 'LMexpress/modules/ui/menu.js',
    'asset-mergetimer': 'LMexpress/engine/mergetimer.js',
    'asset-mini-scripts': 'LMexpress/modules/ui/mini-scripts.js',
    'asset-modal-chrome': 'LMexpress/modules/theme/modal-chrome.js',
    'asset-net-tick': 'LMexpress/engine/spect/net-tick.js',
    'asset-object': 'LMexpress/modules/utils/object.js',
    'asset-ogario-v4': 'LMexpress/engine/ogario.v4.js',
    'asset-ogario-v4-master': 'LMexpress/engine/ogario.v4.master.js',
    'asset-ogario-v4-master-regionobj': 'LMexpress/engine/ogario.v4.master.regionobj.js',
    'asset-ogario-v4-static': 'LMexpress/engine/ogario.v4.static.js',
    'asset-orientation': 'LMexpress/engine/spect/orientation.js',
    'asset-panel-toggles': 'LMexpress/modules/ui/panel-toggles.js',
    'asset-perfect-scrollbar-jquery-min': 'LMexpress/vendor/perfect-scrollbar.jquery.min.js',
    'asset-pixi-8-23-0-min': 'LMexpress/vendor/pixi-8.23.0.min.js',
    'asset-post-boot': 'LMexpress/modules/boot/post-boot.js',
    'asset-premium': 'LMexpress/modules/boot/premium.js',
    'asset-promo': 'LMexpress/modules/ui/promo.js',
    'asset-proto-decoder': 'LMexpress/proto.decoder.js',
    'asset-protobuf-min': 'LMexpress/vendor/protobuf.min.js',
    'asset-quadtree': 'LMexpress/engine/quadtree.js',
    'asset-rangeslider-min': 'LMexpress/vendor/rangeslider.min.js',
    'asset-server-search': 'LMexpress/modules/server/server-search.js',
    'asset-settings-io': 'LMexpress/modules/settings/settings-io.js',
    'asset-settings-ui': 'LMexpress/modules/settings/settings-ui.js',
    'asset-shop-loader': 'LMexpress/modules/shop/shop-loader.js',
    'asset-skin-changer': 'LMexpress/modules/ui/skin-changer.js',
    'asset-skin-utils': 'LMexpress/modules/skins/skin-utils.js',
    'asset-skinregistry': 'LMexpress/engine/skinregistry.js',
    'asset-skinresolver': 'LMexpress/engine/skinresolver.js',
    'asset-snez-api': 'LMexpress/modules/server/snez-api.js',
    'asset-snez-relay': 'LMexpress/modules/server/snez-relay.js',
    'asset-spect': 'LMexpress/engine/spect.js',
    'asset-standby-server': 'LMexpress/standby-server.js',
    'asset-switchery-min': 'LMexpress/vendor/switchery.min.js',
    'asset-theme-data': 'LMexpress/modules/theme/theme-data.js',
    'asset-theme-sync': 'LMexpress/modules/theme/theme-sync.js',
    'asset-toastr-min': 'LMexpress/vendor/toastr.min.js',
    'asset-ui-kit': 'LMexpress/modules/theme/ui-kit.js',
    'asset-unit-own': 'LMexpress/engine/spect/unit-own.js',
    'asset-unit-profile': 'LMexpress/engine/spect/unit-profile.js',
    'asset-unit-send': 'LMexpress/engine/spect/unit-send.js',
    'asset-unit-socket': 'LMexpress/engine/spect/unit-socket.js',
    'asset-unit-spawn': 'LMexpress/engine/spect/unit-spawn.js',
    'asset-unit-transform': 'LMexpress/engine/spect/unit-transform.js',
    'asset-userscripts': 'LMexpress/modules/userscripts/userscripts.js',
    'asset-version': 'LMexpress/modules/boot/version.js',
    'asset-viewport-plan': 'LMexpress/engine/spect/viewport-plan.js',
    'asset-voice-chat': 'LMexpress/modules/voice/voice-chat.js',
    'asset-voice-core': 'LMexpress/modules/voice/voice-core.js',
    'asset-voice-room': 'LMexpress/modules/voice/voice-room.js',
    'asset-wasm_quadtree': 'LMexpress/engine/wasm_quadtree.js',
};
function lmDiagResourceAsset(file: unknown): string {
    var m = /^https?:\/\/(?:www\.)?legendmod\.ml\/([^?#]+)(?:[?#].*)?$|^https?:\/\/jimboy3100\.github\.io\/([^?#]+)(?:[?#].*)?$/i.exec(String(file || ''));
    if (!m) return '';
    var path = m[1] || m[2] || '';
    for (var key in LM_DIAG_RESOURCE_ASSETS) {
        if (Object.prototype.hasOwnProperty.call(LM_DIAG_RESOURCE_ASSETS, key) && LM_DIAG_RESOURCE_ASSETS[key] === path) return key;
    }
    return '';
}
function lmDiagResourceStage(rel: unknown, onlineOverride?: boolean): string {
    var r = String(rel || '').toLowerCase();
    var stage = /^(preload|modulepreload|stylesheet|script|img|audio|video|source|iframe)$/.test(r) ? r : 'other';
    var online = typeof onlineOverride === 'boolean'
        ? (onlineOverride ? 'online' : 'offline')
        : (typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean' ? 'unknown' : navigator.onLine ? 'online' : 'offline');
    return stage + '-' + online;
}
/* #264 DCE-02: the kind of a file that did not load, as a fixed word: a first-party file by its folder or type, any
 * other address only as "external", "inline" (data:/blob:) or "none". The address itself is never kept or sent.
 * The list equals RESOURCE_CATEGORIES of server/lm-server/diagnostics.ts (bugintel.js compares them). */
var LM_RESOURCE_CATEGORIES = ['skin', 'avatar', 'icon', 'font', 'audio', 'video', 'shader', 'script', 'style', 'library', 'image', 'page', 'external', 'inline', 'none'];
function lmResourceCategory(file: unknown, pageHost: string): string {
    var f = String(file == null ? '' : file);
    if (!f) return 'none';
    if (/^(data|blob):/i.test(f)) return 'inline';
    var m = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)/i.exec(f);
    var host = m && m[2] ? m[2].toLowerCase() : '';
    if (!m || (host !== pageHost.toLowerCase() && LM_FIRST_PARTY_HOSTS.indexOf(host) < 0)) return 'external';
    var p = (m[3] || '').toLowerCase();
    if (/\/skins?\//.test(p)) return 'skin';
    if (/avatar/.test(p)) return 'avatar';
    if (/\.(woff2?|ttf|otf)$/.test(p) || /\/fonts?\//.test(p)) return 'font';
    if (/\.(mp3|ogg|wav|m4a)$/.test(p)) return 'audio';
    if (/\.(mp4|webm)$/.test(p)) return 'video';
    if (/shader|\.(glsl|wgsl)$/.test(p)) return 'shader';
    if (/\/(vendor|lib)\//.test(p)) return 'library';
    if (/\.js$/.test(p)) return 'script';
    if (/\.css$/.test(p)) return 'style';
    if (/\/icons?\//.test(p) || /\.ico$/.test(p)) return 'icon';
    if (/\.(png|jpe?g|gif|webp|svg)$/.test(p)) return 'image';
    return 'page';
}
/* the last error's raw parts, its group key and the sample it counted on (see lmNoteErrorGroup) */
var lmErrorGroupMemo: { last: { raw: string; key: string; alt: LmErrorSample | null } | null } = { last: null };
/* #264 DCE-R02 / DCE-13 / DCE-R05 / DCE-R06 / DCE-R07: a group keeps its primary occurrence's frames (at) or
 * evidence (ev), up to 3 other samples of distinct shape, plus separate tracking for missing-evidence (`noEv`)
 * and 5th+ overflow shapes (`evOther`) so neither contaminates the primary shape. Each sample refreshes with its
 * latest frames/measurements and captures its own event-time context (`ctx`). */
var LM_ERROR_SAMPLES_MAX = 3;
function lmDiagCallerKeyFrames(frames: readonly string[] | undefined): string[] {
    if (!frames || !frames.length) return [];
    var out: string[] = [];
    for (var i = 0; i < frames.length && out.length < 3; i++) {
        out.push(String(frames[i] || '').replace(/:\d+(?::\d+)?/, ''));
    }
    return out;
}
function lmErrorShape(at: string[] | undefined, ev: LmDiagEvidenceMap | undefined, stackSample?: LmDiagStackSample): string {
    var callerSrc = stackSample && stackSample.exceptionFrames && stackSample.exceptionFrames.length ? stackSample.exceptionFrames
        : stackSample && stackSample.detectorFrames && stackSample.detectorFrames.length ? stackSample.detectorFrames
        : at;
    var caller = lmDiagCallerKeyFrames(callerSrc).join('|');
    if (ev) {
        var keys = typeof LM_DIAG_EVIDENCE_SHAPE !== 'undefined' ? LM_DIAG_EVIDENCE_SHAPE : [];
        var parts: string[] = [];
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i]!;
            if (ev[k] !== undefined) parts.push(k + '=' + String(ev[k]));
        }
        return parts.join(',') + (caller ? '@caller:' + caller : '');
    }
    return caller;
}
function lmErrorGroupSample(g: LmErrorGroup, at: string[], ev: LmDiagEvidenceMap | undefined, ctx?: string, snap?: {
    ops?: string[]; state?: LmDiagStateDtoMap; decision?: LmDiagDecisionMap;
    errType?: string; stackTotal?: number; cause?: string[];
    stackSample?: LmDiagStackSample; freezeSummary?: LmDiagFreezeSummary; configuration?: LmDiagConfiguration;
}): LmErrorSample | null {
    var hasStackSample = !!(snap && snap.stackSample && ((snap.stackSample.exceptionFrames && snap.stackSample.exceptionFrames.length) || (snap.stackSample.detectorFrames && snap.stackSample.detectorFrames.length)));
    if (g.cls !== 'first' && !(g.cls === 'code' && (ev || at.length > 0 || hasStackSample))) return null;
    var applySnap = function (target: {
        ops?: string[]; state?: LmDiagStateDtoMap; decision?: LmDiagDecisionMap;
        errType?: string; stackTotal?: number; cause?: string[];
        stackSample?: LmDiagStackSample; freezeSummary?: LmDiagFreezeSummary; configuration?: LmDiagConfiguration;
    }, allowReplace: boolean) {
        if (!snap) return;
        if (allowReplace || !target.ops) { if (snap.ops && snap.ops.length) target.ops = snap.ops; else if (allowReplace) delete target.ops; }
        if (allowReplace || !target.state) { if (snap.state) target.state = snap.state; else if (allowReplace) delete target.state; }
        if (allowReplace || !target.decision) { if (snap.decision) target.decision = snap.decision; else if (allowReplace) delete target.decision; }
        if (allowReplace || !target.errType) { if (snap.errType) target.errType = snap.errType; else if (allowReplace) delete target.errType; }
        if (allowReplace || !target.stackTotal) { if (snap.stackTotal) target.stackTotal = snap.stackTotal; else if (allowReplace) delete target.stackTotal; }
        if (allowReplace || !target.cause) { if (snap.cause && snap.cause.length) target.cause = snap.cause; else if (allowReplace) delete target.cause; }
        if (snap.stackSample) target.stackSample = snap.stackSample; else if (allowReplace && !target.stackSample) delete target.stackSample;
        if (snap.freezeSummary) target.freezeSummary = snap.freezeSummary; else if (allowReplace && !target.freezeSummary) delete target.freezeSummary;
        if (allowReplace && snap.configuration) target.configuration = snap.configuration;
    };
    var shape = lmErrorShape(at, ev, snap && snap.stackSample);
    var primaryShape = lmErrorShape(g.at, g.ev, g.stackSample);
    if (ev && !g.ev) {
        /* #264 DCE-R06 (missing -> observed order): primary stays evidence-free; observed episodes use alt/overflow */
    } else if (shape === primaryShape) {
        /* #264 DCE-R05 / DCE-R20 / DCE-22: refresh primary only when frames & sample provenance match (never erase existing stack/config with unsampled repeat) */
        var refreshedStack = g.cls === 'first' || !g.at.length || at.length > 0 || hasStackSample;
        if (at && at.length) g.at = at;
        if (ev) g.ev = ev;
        if (ctx) g.ctx = ctx; else if (refreshedStack) delete g.ctx;
        applySnap(g, refreshedStack);
        return null;
    }
    var targetShape = shape;
    var list = g.alt || (g.alt = []);
    for (var i = 0; i < list.length; i++) {
        var s = list[i];
        if (s && s.shape === targetShape) {
            s.n++;
            var altRefreshed = g.cls === 'first' || !s.at.length || at.length > 0 || hasStackSample;
            if (at && at.length) s.at = at;
            if (ev) s.ev = ev;
            if (ctx) s.ctx = ctx; else if (altRefreshed) delete s.ctx;
            applySnap(s, altRefreshed);
            return s;
        }
    }
    if (list.length >= LM_ERROR_SAMPLES_MAX) {
        /* #264 DCE-R07: 5th+ distinct evidence/caller shape goes to explicit overflow instead of being attributed to primary */
        if (ev) { g.evOther = (g.evOther || 0) + 1; if (ctx && !g.evOtherCtx) g.evOtherCtx = ctx; }
        return null;
    }
    var ns: LmErrorSample = { at: at, shape: targetShape, n: 1, sent: 0 };
    if (ev) ns.ev = ev;
    if (ctx) ns.ctx = ctx;
    applySnap(ns, true);
    list.push(ns);
    return ns;
}
/* #264 DCE-R18..R22 / DCE-15B / DCE-15C / DCE-16A / DCE-16B: domain-scoped causal rings and strict allowlisted
 * decision/operation/state attribution so unrelated subsystems never cross-contaminate and off-mode drops history. */
var _lmDiagNextEp = 0;
var _lmDiagOps: string[] = [];
var _lmDiagOpsByOp: Record<string, string[]> = Object.create(null) as Record<string, string[]>;
var _lmDiagOpMeta: Record<string, Array<{ tok: string; at: number; gen: number; ep?: number }>> = Object.create(null) as Record<string, Array<{ tok: string; at: number; gen: number; ep?: number }>>;
var _lmDiagLastDecision: LmDiagDecisionMap | null = null;
var _lmDiagDecisionsByOp: Record<string, LmDiagDecisionMap> = Object.create(null) as Record<string, LmDiagDecisionMap>;
var _lmDiagDecisionMeta: Record<string, Array<{ dec: LmDiagDecisionMap; at: number; gen: number; ep?: number }>> = Object.create(null) as Record<string, Array<{ dec: LmDiagDecisionMap; at: number; gen: number; ep?: number }>>;
var LM_DIAG_CAUSAL_TTL_MS = 120000;
function lmDiagBeginEp(): number {
    return typeof lmDiagState !== 'undefined' && lmDiagState.on ? ++_lmDiagNextEp : 0;
}
var LM_DIAG_DECISION_AGE_BUCKETS = ['0-99', '100-249', '250-999', '1000-2999', '3000-9999', '10000+'];
var LM_DIAG_OP_OWNERS = ['setting-writer', 'lib-guard', 'world', 'multibox', 'fullmap', 'mb-unit', 'fullmap-tile', 'ws-lifecycle', 'ws-actions', 'ws-spawn', 'app-respawn', 'standby-server', 'unit-socket', 'render-pixi', 'feature-loaders', 'voice-core', 'replaystudio', 'action-policy', 'boot-screen', 'storage'];
var LM_DIAG_OP_STAGES = ['connect', 'connecting', 'open', 'opened', 'close', 'retry', 'give-up', 'failover', 'ready', 'init', 'fallback', 'context-lost', 'split', 'feed', 'spectate', 'spawn', 'respawn', 'flush', 'load', 'save', 'stop', 'handshake-sends-failed', 'key-generation-failed', 'pre-241', 'pre-world', 'active', 'not-created', 'never-opened', 'hello', 'world', 'primary', 'agile', 'primary-ready', 'primary-unready', 'agile-ready', 'agile-unready', 'lmsettingwrite', 'state-table', 'cansplit', 'canfeed', 'canrespawn', 'spawnready', 'pixifail', 'mediaacquire', 'featureload', 'clipsave', 'conntransition', 'spectateready'];
var LM_DIAG_OP_OUTCOMES = ['ok', 'started', 'completed', 'refused', 'blocked', 'failed', 'timeout', 'cancelled', 'deferred', 'ignored-expected', 'not-ready', 'stale', 'lost', 'closed', 'connecting', 'reconnect-wait', 'gave-up', 'outdated'];
var LM_DIAG_DECISION_OWNERS = ['setting-writer', 'lib-guard', 'world', 'multibox', 'fullmap', 'ws-lifecycle', 'ws-actions', 'ws-spawn', 'app-respawn', 'render-pixi', 'voice-core', 'replaystudio', 'feature-loaders', 'action-policy'];
var LM_DIAG_DECISION_GATES = ['lmSettingWrite', 'state-table', 'canSplit', 'canFeed', 'canRespawn', 'spawnReady', 'pixiFail', 'mediaAcquire', 'featureLoad', 'clipSave', 'connTransition', 'spectateReady'];
var LM_DIAG_DECISION_RESULTS = ['blocked', 'deferred', 'ignored-expected', 'not-ready', 'failed', 'completed', 'refused'];
var LM_DIAG_DECISION_REASONS = ['invalid-legacy-choice', 'invalid-value', 'unknown-key', 'override-active', 'illegal-step', 'stale-generation', 'socket-not-open', 'not-playing', 'no-owned-cells', 'missing-key', 'send-failed', 'permission-denied', 'quota-exceeded', 'timeout', 'unsupported', 'busy', 'replay-quiet', 'setting-disabled', 'library', 'init', 'sigmally-incomplete', 'unknown'];
var LM_DIAG_DECISION_OVERRIDES = ['autoplay', 'replayCinematic', 'themeworkshop', 'dyinglight', 'mbPreset', 'none'];
var LM_DIAG_DECISION_ENUM_VALS = ['classic', 'jelly', 'liquid', 'webgl', 'webgpu', 'canvas', 'auto', 'exact', 'short', 'on', 'off', 'default', '0', '1', '2', '3'];
var LM_DIAG_OP_RE = /^[a-zA-Z0-9_.-]{1,28}:[a-z0-9_-]{1,24}:[a-z0-9_-]{1,20}$/;
var LM_DIAG_SAFE_SETTING_KEYS = ['errorReports', 'autoResp', 'mbAutoRespawn', 'showMiniMap', 'showMiniMapTrail', 'disableChat', 'highDPI', 'webgl2Acceleration', 'cellPhysicsMode', 'renderBackend', 'legendRanking', 'voiceCamera'];
/* #264 DCE-R22: per-owner stage/gate allowlists and per-setting permitted value matrix */
var LM_DIAG_DECISION_OWNER_GATES: Record<string, string[]> = {
    'setting-writer': ['lmSettingWrite'],
    'lib-guard': ['state-table'],
    'world': ['state-table', 'connTransition'],
    'multibox': ['state-table', 'connTransition'],
    'fullmap': ['state-table', 'connTransition'],
    'ws-lifecycle': ['connTransition'],
    'ws-actions': ['canSplit', 'canFeed', 'spectateReady'],
    'ws-spawn': ['spawnReady', 'canRespawn'],
    'app-respawn': ['canRespawn', 'spawnReady'],
    'render-pixi': ['pixiFail'],
    'voice-core': ['mediaAcquire'],
    'replaystudio': ['clipSave'],
    'feature-loaders': ['featureLoad'],
    'action-policy': ['canSplit', 'canFeed', 'canRespawn', 'spectateReady']
};
var LM_DIAG_OP_OWNER_STAGES: Record<string, string[]> = {
    'setting-writer': ['lmsettingwrite', 'save', 'load', 'flush'],
    'lib-guard': ['state-table', 'connect', 'connecting', 'open', 'opened', 'close', 'retry', 'give-up', 'failover', 'ready'],
    'world': ['state-table', 'conntransition', 'connect', 'connecting', 'open', 'opened', 'close', 'retry', 'give-up', 'failover', 'ready'],
    'multibox': ['state-table', 'conntransition', 'connect', 'connecting', 'open', 'opened', 'close', 'retry', 'give-up', 'failover', 'ready'],
    'fullmap': ['state-table', 'conntransition', 'connect', 'connecting', 'open', 'opened', 'close', 'retry', 'give-up', 'failover', 'ready'],
    'mb-unit': ['not-created', 'never-opened', 'opened', 'hello', 'world', 'connect', 'connecting', 'open', 'close', 'retry', 'give-up', 'failover'],
    'fullmap-tile': ['not-created', 'never-opened', 'opened', 'hello', 'world', 'connect', 'connecting', 'open', 'close', 'retry', 'give-up', 'failover'],
    'unit-socket': ['not-created', 'never-opened', 'opened', 'hello', 'world', 'connect', 'connecting', 'open', 'close', 'retry', 'give-up', 'failover'],
    'ws-lifecycle': ['connecting', 'handshake-sends-failed', 'key-generation-failed', 'pre-241', 'pre-world', 'active', 'connect', 'open', 'opened', 'close', 'retry', 'give-up', 'conntransition'],
    'standby-server': ['primary', 'agile', 'primary-ready', 'primary-unready', 'agile-ready', 'agile-unready', 'connect', 'open', 'close', 'retry', 'failover'],
    'ws-actions': ['cansplit', 'canfeed', 'spectateready', 'split', 'feed', 'spectate'],
    'action-policy': ['cansplit', 'canfeed', 'canrespawn', 'spectateready', 'split', 'feed', 'spectate'],
    'ws-spawn': ['spawnready', 'canrespawn', 'spawn', 'respawn', 'init', 'ready'],
    'app-respawn': ['canrespawn', 'spawnready', 'spawn', 'respawn', 'init', 'ready'],
    'render-pixi': ['pixifail', 'init', 'fallback', 'context-lost', 'ready'],
    'feature-loaders': ['featureload', 'load', 'ready'],
    'boot-screen': ['init', 'load', 'ready', 'stop'],
    'voice-core': ['mediaacquire', 'init', 'open', 'close', 'stop'],
    'replaystudio': ['clipsave', 'save', 'flush', 'load', 'stop'],
    'storage': ['flush', 'load', 'save']
};
var LM_DIAG_SETTING_ALLOWED: Record<string, Array<boolean | string>> = {
    errorReports: [true, false, 'on', 'off'],
    autoResp: [true, false, 'on', 'off'],
    mbAutoRespawn: [true, false, 'on', 'off'],
    showMiniMap: [true, false, 'on', 'off'],
    showMiniMapTrail: [true, false, 'on', 'off'],
    disableChat: [true, false, 'on', 'off'],
    highDPI: [true, false, 'on', 'off'],
    webgl2Acceleration: [true, false, 'on', 'off'],
    legendRanking: [true, false, 'on', 'off', 'default', '0', '1', '2', '3'],
    voiceCamera: [true, false, 'on', 'off'],
    cellPhysicsMode: ['classic', 'jelly', 'liquid'],
    renderBackend: ['auto', 'webgl', 'webgpu', 'canvas']
};
/* #264 DCE-R18b: attribute decisions and causal ops to the exact operation (not broad subsystem) so split/feed/spawn/reconnect stay separate */
function lmDiagOpKeyOf(key: string, gateOrStage?: string): string {
    var k = String(key || '').toLowerCase(), g = String(gateOrStage || '').toLowerCase();
    if (k === 'ws-actions' || /\/ws-actions\.js$/.test(k)) {
        if (g.indexOf('feed') >= 0 || g.indexOf('eject') >= 0) return 'world.action.feed';
        if (g.indexOf('spectate') >= 0) return 'world.action.spectate';
        return 'world.action.split';
    }
    if (k === 'ws-spawn' || k === 'app-respawn' || k === 'login.failed' || /\/(ws-spawn|app-respawn)\.js$/.test(k)) return 'world.spawn';
    if (k === 'world.illegal-step' || k === 'multibox.illegal-step' || k === 'fullmap.illegal-step') return 'state.table.' + k.split('.')[0];
    if ((k === 'world' || k === 'multibox' || k === 'fullmap' || k === 'lib-guard') && g === 'state-table') return 'state.table.' + (k === 'lib-guard' ? 'world' : k);
    if (k === 'setting-writer' || /^(settings\.|caught\.settings|storage\.)/.test(k) || /\/(setting-writer|app-settings-storage)\.js$/.test(k)) return 'setting.write';
    if (/^(render|render-pixi|caught\.render)/.test(k) || /render\//.test(k)) return 'render.pipeline';
    if (/^(relay\.|standby-server|app-ppv7)/.test(k)) return 'relay.connection';
    if (/^(multibox\.|mb-unit|unit-socket|unit-own|mb-players)/.test(k)) return 'multibox.connection';
    if (/^(fullmap\.|fullmap-tile|spect|follow-target)/.test(k)) return 'fullmap.connection';
    if (/^(loader\.|boot-screen|feature-loaders)/.test(k) || /loader\//.test(k)) return 'loader';
    if (/^(voice\.|replay\.|voice-core|replaystudio|shop\.|challenges\.)/.test(k)) return 'media';
    if (/^(perf\.)/.test(k)) return 'perf';
    if (k === 'ws-lifecycle' || /^(world\.|caught\.connect|deltio\.)/.test(k) || /\/(ws-lifecycle|ws-client|proto-arena)\.js$/.test(k)) return 'world.connection';
    return 'other';
}
function lmDiagOp(owner: string, stage: string, outcome: string, expectedGen?: number, ep?: number): void {
    try {
        if (typeof lmDiagState !== 'undefined' && (!lmDiagState.on || (expectedGen !== undefined && expectedGen !== lmDiagState.gen))) return;
        var o = String(owner || '').trim();
        var s = String(stage || '').toLowerCase().trim();
        var r = String(outcome || '').toLowerCase().trim();
        var allowedStages = Object.prototype.hasOwnProperty.call(LM_DIAG_OP_OWNER_STAGES, o) ? LM_DIAG_OP_OWNER_STAGES[o] : undefined;
        if (LM_DIAG_OP_OWNERS.indexOf(o) < 0 || LM_DIAG_OP_STAGES.indexOf(s) < 0 || LM_DIAG_OP_OUTCOMES.indexOf(r) < 0 || !allowedStages || allowedStages.indexOf(s) < 0) return;
        var tok = o + ':' + s + ':' + r;
        if (!LM_DIAG_OP_RE.test(tok)) return;
        _lmDiagOps.push(tok);
        if (_lmDiagOps.length > 24) _lmDiagOps.shift();
        var opKey = lmDiagOpKeyOf(o, s);
        var now = Date.now(), genNow = typeof lmDiagState !== 'undefined' ? lmDiagState.gen : 0;
        var metaList = _lmDiagOpMeta[opKey] || (_lmDiagOpMeta[opKey] = []);
        var item: { tok: string; at: number; gen: number; ep?: number } = { tok: tok, at: now, gen: genNow };
        if (ep !== undefined) item.ep = ep;
        metaList.push(item);
        if (metaList.length > 12) metaList.shift();
        var opList = _lmDiagOpsByOp[opKey] || (_lmDiagOpsByOp[opKey] = []);
        opList.push(tok);
        if (opList.length > 12) opList.shift();
    } catch (e) { }
}
function lmDiagDecision(owner: string, gate: string, result: string, reason: string, extra?: { settingKey?: string; saved?: boolean | string; effective?: boolean | string; override?: string }, expectedGen?: number, ep?: number): void {
    try {
        if (typeof lmDiagState !== 'undefined' && (!lmDiagState.on || (expectedGen !== undefined && expectedGen !== lmDiagState.gen))) return;
        var o = String(owner || '').trim(), g = String(gate || '').trim();
        var res = String(result || '').trim(), why = String(reason || '').toLowerCase().trim();
        var allowedGates = Object.prototype.hasOwnProperty.call(LM_DIAG_DECISION_OWNER_GATES, o) ? LM_DIAG_DECISION_OWNER_GATES[o] : undefined;
        if (LM_DIAG_DECISION_OWNERS.indexOf(o) < 0 || LM_DIAG_DECISION_GATES.indexOf(g) < 0 || !allowedGates || allowedGates.indexOf(g) < 0) return;
        if (LM_DIAG_DECISION_RESULTS.indexOf(res) < 0) res = 'blocked';
        if (LM_DIAG_DECISION_REASONS.indexOf(why) < 0) why = 'unknown';
        var d: LmDiagDecisionMap = { owner: o, gate: g, result: res, reason: why };
        if (extra && typeof extra.settingKey === 'string' && LM_DIAG_SAFE_SETTING_KEYS.indexOf(extra.settingKey) >= 0) {
            d['settingKey'] = extra.settingKey;
            var perSetting = Object.prototype.hasOwnProperty.call(LM_DIAG_SETTING_ALLOWED, extra.settingKey) ? LM_DIAG_SETTING_ALLOWED[extra.settingKey] : undefined;
            var cleanSettingVal = function (val: unknown): boolean | string | undefined {
                var norm: boolean | string | undefined = typeof val === 'boolean' ? val : (typeof val === 'string' || typeof val === 'number' ? String(val) : undefined);
                if (norm === undefined) return undefined;
                if (typeof norm === 'string' && LM_DIAG_DECISION_ENUM_VALS.indexOf(norm) < 0) return undefined;
                return perSetting && perSetting.indexOf(norm) >= 0 ? norm : undefined;
            };
            var sv = cleanSettingVal(extra.saved), ev = cleanSettingVal(extra.effective);
            if (sv !== undefined) d['saved'] = sv;
            if (ev !== undefined) d['effective'] = ev;
            if (typeof extra.override === 'string' && LM_DIAG_DECISION_OVERRIDES.indexOf(extra.override) >= 0) d['override'] = extra.override;
        }
        var opKey = lmDiagOpKeyOf(o, g);
        var now = Date.now(), genNow = typeof lmDiagState !== 'undefined' ? lmDiagState.gen : 0;
        _lmDiagLastDecision = d;
        _lmDiagDecisionsByOp[opKey] = d;
        var dList = _lmDiagDecisionMeta[opKey] || (_lmDiagDecisionMeta[opKey] = []);
        var dMeta: { dec: LmDiagDecisionMap; at: number; gen: number; ep?: number } = { dec: d, at: now, gen: genNow };
        if (ep !== undefined) dMeta.ep = ep;
        dList.push(dMeta);
        if (dList.length > 8) dList.shift();
        lmDiagOp(o, g.toLowerCase(), res, expectedGen, ep);
    } catch (e) { }
}
/* #264 DCE-R23: only verified episode IDs (ep > 0) attach causal ops & decisions to incident groups;
 * un-episoded calls preserve absence so domain coincidence or stale unrelated blockers never misattribute. */
function lmDiagCaptureCoherent(opKey: string, subject: string, includeState: boolean, errObj?: unknown, stack?: unknown, cls?: string, ep?: number, ownerState?: LmDiagOwnerState): {
    ops?: string[]; state?: LmDiagStateDtoMap; decision?: LmDiagDecisionMap; errType?: string; stackTotal?: number; cause?: string[]; stackSample?: LmDiagStackSample;
} {
    var out: { ops?: string[]; state?: LmDiagStateDtoMap; decision?: LmDiagDecisionMap; errType?: string; stackTotal?: number; cause?: string[]; stackSample?: LmDiagStackSample } = {};
    if (typeof lmDiagState === 'undefined' || !lmDiagState.on) return out;
    var now = Date.now(), genNow = lmDiagState.gen;
    var fresh = function (at: number, gen: number): boolean { return gen === genNow && at <= now + 5000 && (now - at) <= LM_DIAG_CAUSAL_TTL_MS; };
    var hasEp = typeof ep === 'number' && ep > 0;
    var metaList = typeof _lmDiagOpMeta !== 'undefined' ? _lmDiagOpMeta[opKey] : undefined;
    if (metaList && metaList.length) {
        var keptMeta = metaList.filter(function (m) { return !!m && fresh(m.at, m.gen); });
        _lmDiagOpMeta[opKey] = keptMeta;
        _lmDiagOpsByOp[opKey] = keptMeta.map(function (m) { return m.tok; });
        if (hasEp) {
            var scoped = keptMeta.filter(function (m) { return m.ep === ep; });
            if (scoped.length) out.ops = scoped.slice(-12).map(function (m) { return m.tok; });
        }
    }
    var dRaw = typeof _lmDiagDecisionMeta !== 'undefined' ? _lmDiagDecisionMeta[opKey] : undefined;
    var dList: Array<{ dec: LmDiagDecisionMap; at: number; gen: number; ep?: number }> = Array.isArray(dRaw) ? dRaw : (dRaw ? [dRaw] : []);
    if (dList.length) {
        var keptDecs = dList.filter(function (m) { return !!m && fresh(m.at, m.gen); });
        if (keptDecs.length) _lmDiagDecisionMeta[opKey] = keptDecs;
        else { delete _lmDiagDecisionMeta[opKey]; delete _lmDiagDecisionsByOp[opKey]; }
        if (hasEp) {
            for (var di = keptDecs.length - 1; di >= 0; di--) {
                var dMatch = keptDecs[di]!;
                if (dMatch.ep === ep) {
                    var cloned: LmDiagDecisionMap = {};
                    for (var dk in dMatch.dec) if (Object.prototype.hasOwnProperty.call(dMatch.dec, dk)) cloned[dk] = dMatch.dec[dk]!;
                    var age = lmDiagBucketMs(Math.max(0, now - dMatch.at));
                    if (LM_DIAG_DECISION_AGE_BUCKETS.indexOf(age) >= 0) cloned['ageB'] = age;
                    out.decision = cloned;
                    break;
                }
            }
        }
    }
    if (includeState && (typeof window.legendmod !== 'undefined' || ownerState)) out.state = lmDiagStateDto(subject, ownerState);
    if (cls === 'first') {
        var host = String((typeof location !== 'undefined' && location.host) || '');
        var et = lmErrorClass(errObj, stack);
        if (et) out.errType = et;
        var parsedUncaught = stack ? lmParseStackMeta(stack, host) : { frames: [] as string[], totalFrames: 0 };
        if (parsedUncaught.totalFrames) out.stackTotal = parsedUncaught.totalFrames;
        var cMeta = lmErrorCausesMeta(errObj, host);
        if (cMeta.cause && cMeta.cause.length) out.cause = cMeta.cause;
        var ss: LmDiagStackSample = {
            kind: parsedUncaught.frames.length ? 'uncaught-exception' : 'unavailable'
        };
        if (parsedUncaught.frames.length) {
            ss.exceptionFrames = parsedUncaught.frames;
            ss.exceptionTotal = parsedUncaught.totalFrames;
            if (et) ss.exceptionType = et;
            if (cMeta.causeFrames && cMeta.causeFrames.length) ss.causeFrames = cMeta.causeFrames;
        } else {
            ss.unavailableReason = 'no-error-stack';
        }
        out.stackSample = ss;
    }
    return out;
}
function lmDiagClearCausalBuffers(): void {
    _lmDiagOps.length = 0;
    _lmDiagLastDecision = null;
    for (var dk in _lmDiagOpsByOp) delete _lmDiagOpsByOp[dk];
    for (var ok in _lmDiagDecisionsByOp) delete _lmDiagDecisionsByOp[ok];
    for (var mk in _lmDiagOpMeta) delete _lmDiagOpMeta[mk];
    for (var dmk in _lmDiagDecisionMeta) delete _lmDiagDecisionMeta[dmk];
}
function lmDiagBucketCount(n: unknown): string {
    var x = typeof n === 'number' && Number.isFinite(n) ? n : -1;
    if (x < 0) return 'unknown';
    if (x === 0) return '0';
    if (x < 10) return '1-9';
    if (x < 100) return '10-99';
    if (x < 500) return '100-499';
    if (x < 2000) return '500-1999';
    return '2000+';
}
function lmDiagBucketMs(ms: number): string {
    if (!(ms >= 0) || !Number.isFinite(ms)) return 'unknown';
    if (ms < 100) return '0-99';
    if (ms < 250) return '100-249';
    if (ms < 1000) return '250-999';
    if (ms < 3000) return '1000-2999';
    if (ms < 10000) return '3000-9999';
    return '10000+';
}
/* #264 DCE-R24: explicitly mark whether state describes main/global summary vs owner-supplied unit/tile state */
function lmDiagStateDto(subject?: string, ownerState?: LmDiagOwnerState): LmDiagStateDtoMap {
    var rawSubj = String((ownerState && ownerState.subject) || subject || '');
    var dto: LmDiagStateDtoMap = {
        subject: /^(main|world|relay|unit|spectator|fullmap|settings|loader|render)$/.test(rawSubj) ? rawSubj : 'main',
        scope: 'main-summary'
    };
    try {
        var lm = window.legendmod as unknown as {
            serverType?: unknown; play?: unknown; isSpectateEnabled?: unknown; isSocketOpen?: () => boolean;
            _lmLastWorldUpdate?: unknown; cells?: unknown[]; playerCells?: unknown[]; socket?: { readyState?: unknown } | null;
        } | undefined;
        dto['mode'] = window._lmReplayQuiet ? 'replay' : (lm && typeof lm.serverType === 'string' && /^(agario|expandingland|deltio|senpa|garix|sigmally|room|replay|none)$/.test(lm.serverType) ? lm.serverType : (lm && lm.serverType ? 'other' : 'none'));
        var isPlay = false, isSpec = false, sockState = 'none';
        try { isPlay = !!(lm && lm.play); } catch (e0) { }
        try { isSpec = !!(lm && lm.isSpectateEnabled === true); } catch (e1) { }
        try {
            var rs = lm && lm.socket ? lm.socket.readyState : (lm && typeof lm.isSocketOpen === 'function' && lm.isSocketOpen() ? 1 : -1);
            sockState = rs === 0 ? 'connecting' : rs === 1 ? 'open' : rs === 2 ? 'closing' : rs === 3 ? 'closed' : 'none';
        } catch (e2) { }
        dto['life'] = isPlay ? 'playing' : isSpec ? 'spectating' : sockState === 'open' ? 'menu' : 'offline';
        dto['sockState'] = sockState;
        try {
            var lw = lm ? Number(lm._lmLastWorldUpdate) : 0;
            dto['worldAgeB'] = lw > 0 ? lmDiagBucketMs(Date.now() - lw) : 'none';
        } catch (e3) { dto['worldAgeB'] = 'unknown'; }
        try { dto['cellsB'] = lm && Array.isArray(lm.cells) ? lmDiagBucketCount(lm.cells.length) : 'unknown'; } catch (e4) { dto['cellsB'] = 'unknown'; }
        try { dto['ownCellsB'] = lm && Array.isArray(lm.playerCells) ? lmDiagBucketCount(lm.playerCells.length) : 'unknown'; } catch (e5) { dto['ownCellsB'] = 'unknown'; }
        dto['ren'] = lmDiagRenderer();
        dto['vis'] = typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 'hidden' : 'visible';
        dto['fullMap'] = window.lmSpecMode === 'full' ? 'active' : 'inactive';
        try {
            var spList = Array.isArray(window.spects) ? window.spects : null;
            var mbCount = 0;
            if (spList) for (var si = 0; si < spList.length; si++) if (spList[si] && spList[si]!.player) mbCount++;
            dto['mbUnitsB'] = lmDiagBucketCount(mbCount);
        } catch (e6) { dto['mbUnitsB'] = 'unknown'; }
        try {
            var ds = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
            if (ds) {
                dto['cfgAutoResp'] = ds.autoResp === false ? 'off' : 'on';
                dto['cfgMbAutoResp'] = ds.mbAutoRespawn === false ? 'off' : 'on';
                dto['cfgRender'] = ds.renderBackend === 'webgl' || ds.renderBackend === 'webgpu' || ds.renderBackend === 'canvas' ? ds.renderBackend : 'auto';
                dto['cfgWebgl2'] = ds.webgl2Acceleration === false ? 'off' : 'on';
                dto['cfgPhysics'] = ds.cellPhysicsMode === 'jelly' || ds.cellPhysicsMode === 'liquid' ? ds.cellPhysicsMode : 'classic';
                dto['cfgHighDpi'] = ds.highDPI === false ? 'off' : 'on';
                dto['cfgChat'] = ds.disableChat ? 'on' : 'off';
            }
        } catch (e7) { }
        if (ownerState && typeof ownerState === 'object') {
            var hasOwnerField = false;
            if (typeof ownerState.life === 'string' && /^(playing|spectating|menu|offline)$/.test(ownerState.life)) { dto['life'] = ownerState.life; hasOwnerField = true; }
            if (typeof ownerState.sockState === 'string' && /^(connecting|open|closing|closed|none)$/.test(ownerState.sockState)) { dto['sockState'] = ownerState.sockState; hasOwnerField = true; }
            if (typeof ownerState.worldAgeB === 'string' && /^(none|0-99|100-249|250-999|1000-2999|3000-9999|10000\+|unknown)$/.test(ownerState.worldAgeB)) { dto['worldAgeB'] = ownerState.worldAgeB; hasOwnerField = true; }
            if (typeof ownerState.cellsB === 'string' && /^(0|1-9|10-99|100-499|500-1999|2000\+|unknown)$/.test(ownerState.cellsB)) { dto['cellsB'] = ownerState.cellsB; hasOwnerField = true; }
            if (typeof ownerState.ownCellsB === 'string' && /^(0|1-9|10-99|100-499|500-1999|2000\+|unknown)$/.test(ownerState.ownCellsB)) { dto['ownCellsB'] = ownerState.ownCellsB; hasOwnerField = true; }
            if (hasOwnerField) dto['scope'] = ownerState.scope === 'main-summary' ? 'main-summary' : 'affected-owner';
        }
    } catch (e) { }
    return dto;
}
/* every count of a group is done (a switch-off or switch-on: nothing of before is sent). #254 BGI-R32: `rearm` forces
 * the first post-enable recurrence to capture a fresh representative sample/context while keeping local `g.n` for Copy debug info */
function lmErrorGroupSettled(g: LmErrorGroup): void {
    g.sent = g.n;
    g.noEv = 0; g.noEvSent = 0; delete g.noEvCtx;
    g.evOther = 0; g.evOtherSent = 0; delete g.evOtherCtx;
    delete g.alt; delete g.ops; delete g.state; delete g.decision; delete g.errType; delete g.stackTotal; delete g.cause;
    delete g.stackSample; delete g.freezeSummary; delete g.configuration;
    g.rearm = true;
}
function lmNoteErrorGroup(kind: string, msg: unknown, file: unknown, line: unknown, stack: unknown, tag: unknown, now: number, by?: string, errObj?: unknown, ep?: number): LmErrorGroup | null {
    var store = window._lmErrorGroups;
    var host = String((window.location && location.host) || '');
    var diagOn = typeof lmDiagState === 'undefined' || lmDiagState.on;
    /* #254 BGI-R06: an error repeated in a loop (the usual burst) has the same message, address and stack:
     * the last parse is reused, so a burst costs a string compare per error, not a stack parse */
    var raw = kind + '\u0000' + String(msg == null ? '' : msg).slice(0, 300) + '\u0000' + String(file == null ? '' : file).slice(0, 300) + '\u0000' + line +
        '\u0000' + String(stack == null ? '' : stack).slice(0, 4000) + '\u0000' + String(tag == null ? '' : tag) + '\u0000' + host;
    if (kind === 'resource') raw += '\u0000' + String(by || '');
    var last = lmErrorGroupMemo.last;
    if (last && last.raw === raw) {
        var lg = store.byKey[last.key];
        if (lg && !lg.rearm) { lg.n++; lg.last = now; if (last.alt) last.alt.n++; return lg; }
    }
    var cls: string, src: string, text: string, at: string[] = [], why = '', resourceAsset = '';
    if (kind === 'resource') {
        cls = 'resource';
        var t = String(tag == null ? '' : tag).toLowerCase();
        src = /^(img|script|link|audio|video|source|iframe)$/.test(t) ? t : 'other';
        text = 'failed to load';
        /* #264 DCE-02: what kind of file it was (a fixed word); its address never leaves */
        why = lmResourceCategory(file, host);
        resourceAsset = lmDiagResourceAsset(file);
    } else {
        text = lmNormalizeErrorText(msg) || (kind === 'rejection' ? 'rejected' : 'error');
        var parsedStack = lmParseStackMeta(stack, host);
        at = parsedStack.frames;
        var s = lmErrorSource(file, host);
        if (s.cls === 'unknown' && at.length) {
            var top = (at[0] || '').split(':')[0] || '';
            s = { cls: 'first', src: top };
        }
        /* a cross-origin script error says only "Script error." with no address */
        if (s.cls === 'unknown' && /^Script error\.?$/.test(text)) s = { cls: 'ext', src: 'cross-origin' };
        cls = s.cls; src = s.src;
        if (!at.length && cls === 'first' && typeof line === 'number' && line > 0) at = [src + ':' + line];
    }
    var fn = at.length ? ((at[0] || '').split(' ')[1] || '') : why;
    var key = kind + '|' + cls + '|' + src + '|' + fn + '|' + text + (resourceAsset ? '|' + resourceAsset : '') + (kind === 'resource' && by && /^(preload|modulepreload|stylesheet|script|img|audio|video|source|iframe|other)-(online|offline|unknown)$/.test(by) ? '|' + by : '');
    var g = store.byKey[key];
    var opKey = lmDiagOpKeyOf(src, fn);
    var snap: {
        ops?: string[]; state?: LmDiagStateDtoMap; decision?: LmDiagDecisionMap;
        errType?: string; stackTotal?: number; cause?: string[];
        stackSample?: LmDiagStackSample; freezeSummary?: LmDiagFreezeSummary; configuration?: LmDiagConfiguration;
    } = diagOn ? lmDiagCaptureCoherent(opKey, 'main', cls === 'first', errObj, stack, cls, ep) : {};
    if (diagOn && cls === 'first' && typeof lmBuildDiagnosticConfiguration === 'function') {
        var cfgSnap = lmBuildDiagnosticConfiguration();
        if (cfgSnap) snap.configuration = cfgSnap.config;
    }
    var extra = kind === 'resource' ? { ...(resourceAsset ? { by: resourceAsset } : { by: 'host-' + lmDiagHostClass(file) }), ...(by && /^(preload|modulepreload|stylesheet|script|img|audio|video|source|iframe|other)-(online|offline|unknown)$/.test(by) ? { stage: by } : {}) } : by ? { by: by } : undefined;
    var ctx = diagOn ? lmDiagCtx(extra) : undefined;
    var buildStr = lmDiagBuildString();
    if (g) {
        if (g.rearm) {
            /* #254 BGI-R32: replace pre-enablement sample and context on first recurrence in the new reporting session */
            g.rearm = false;
            g.at = at;
            g.build = buildStr;
            if (ctx) g.ctx = ctx; else delete g.ctx;
            if (snap.errType) g.errType = snap.errType; else delete g.errType;
            if (snap.stackTotal) g.stackTotal = snap.stackTotal; else delete g.stackTotal;
            if (snap.cause) g.cause = snap.cause; else delete g.cause;
            if (snap.stackSample) g.stackSample = snap.stackSample; else delete g.stackSample;
            if (snap.ops) g.ops = snap.ops; else delete g.ops;
            if (snap.state) g.state = snap.state; else delete g.state;
            if (snap.decision) g.decision = snap.decision; else delete g.decision;
            if (snap.configuration) g.configuration = snap.configuration; else delete g.configuration;
            lmErrorGroupMemo.last = { raw: raw, key: key, alt: null };
            g.n++; g.last = now;
            if (cls === 'first' && typeof lmDiagSoon === 'function') lmDiagSoon();
            return g;
        }
        /* #264 DCE-R02 / DCE-R20: another caller chain or matching refresh captures coherent snapshot on its own sample */
        var alt = lmErrorGroupSample(g, at, undefined, ctx, snap);
        lmErrorGroupMemo.last = { raw: raw, key: key, alt: alt };
        g.n++; g.last = now;
        return g;
    }
    lmErrorGroupMemo.last = { raw: raw, key: key, alt: null };
    g = { key: key, kind: kind, cls: cls, src: src, text: text, at: at, build: buildStr, first: now, last: now, n: 1 };
    if (why) g.why = why;
    if (ctx) g.ctx = ctx;
    if (snap.errType) g.errType = snap.errType;
    if (snap.stackTotal) g.stackTotal = snap.stackTotal;
    if (snap.cause) g.cause = snap.cause;
    if (snap.stackSample) g.stackSample = snap.stackSample;
    if (snap.ops) g.ops = snap.ops;
    if (snap.state) g.state = snap.state;
    if (snap.decision) g.decision = snap.decision;
    if (snap.configuration) g.configuration = snap.configuration;
    if (!lmErrorGroupAdd(store, g)) return null;
    /* a new first-party fault may ask the sender for an earlier batch (it does nothing while off) */
    if (cls === 'first' && typeof lmDiagSoon === 'function') lmDiagSoon();
    return g;
}
/* #254 BGI-R06: the error groups as the incidents of the server's report schema (validateBatch of
 * server/lm-server/diagnostics.ts, schema v1). Only the sender below sends them (the setting
 * errorReports); this is the one client side of the wire contract, tested against the
 * server. Only a first-party script path keeps its text and frames; a first-party fault outside a script path
 * (an inline page script) and a fault of no known source go as counts without source or text, so one such
 * group never makes the server refuse the whole batch. Equal incidents are sent once with their counts added. */
var LM_ERROR_WIRE_PATH = /^(LMexpress|lib|js|ExampleScripts)\/[A-Za-z0-9._/-]{1,90}\.js$/;
function lmErrorWirePath(p: string): boolean {
    return LM_ERROR_WIRE_PATH.test(p) && p.split('/').every(function (s) { return s !== '' && s !== '.' && s !== '..'; });
}
function lmErrorWireIncidents(): Array<{ kind: string; cls: string; src: string; text?: string; at?: string[]; n: number }> {
    var list = (window._lmErrorGroups && window._lmErrorGroups.list) || [];
    return lmErrorWireOf(list.map(function (g) { return { g: g, n: g.n }; }));
}
/* the wire incidents of the given groups with the given counts (the sender gives the counts not yet sent). #254 BGI-R15:
 * a count is at most the schema's 1000000, also for equal incidents added together; an entry's n is cut to what its
 * incident carries, so the sender settles exactly what was sent and the rest goes in a later batch */
var LM_DIAG_V1_RECONNECT_KEYS = ['obj', 'close', 'clean', 'phase', 'tries', 'max', 'nRefused', 'nNoOpen', 'nOpen', 'nWorld', 'worldAgeS', 'episodeS', 'net', 'vis', 'next', 'main', 'tiles', 'tilesOpen'];
function lmErrorWireOf(entries: Array<{ g: LmErrorGroup; n: number; alt?: LmErrorSample; noEv?: boolean; evOther?: boolean }>, v1Only?: boolean | number): Array<{ kind: string; cls: string; src: string; text?: string; at?: string[]; evOther?: boolean; n: number }> {
    var out: Array<{ kind: string; cls: string; src: string; text?: string; at?: string[]; evOther?: boolean; n: number }> = [];
    var seen: Record<string, { n: number }> = {};
    var schemaVer = v1Only === true ? 1 : v1Only === false ? 2 : (typeof v1Only === 'number' ? v1Only : 3);
    var isV1 = schemaVer === 1, isV3 = schemaVer >= 3;
    var maxFrames = isV1 ? 5 : (typeof LM_DIAG_MAX_FRAMES === 'number' ? LM_DIAG_MAX_FRAMES : 10);
    for (var i = 0; i < entries.length && out.length < 50; i++) {
        var e = entries[i];
        var g = e && e.g;
        if (!e || !g || !(e.n > 0)) continue;
        var first = g.cls === 'first' && lmErrorWirePath(g.src);
        var cls = g.cls === 'first' && !first ? 'unknown' : g.cls;
        var src = cls === 'unknown' ? '-' : g.src;
        /* #264 DCE-R21b: older c9abc9403 v1 endpoint does not recognize storage.flush-failed / storage.merge-conflict or expanded v2 evidence/evOther */
        var rawWhy = (cls === 'code' || cls === 'resource') && g.why && LM_DIAG_WHY.test(g.why) ? g.why : '';
        if (isV1 && cls === 'code' && (src === 'storage.flush-failed' || src === 'storage.merge-conflict')) {
            var v1StorageWhy = src === 'storage.merge-conflict' ? 'merge-conflict' : 'flush';
            src = 'settings.save-failed';
            if (!rawWhy) rawWhy = v1StorageWhy;
        }
        /* #264 DCE-R02 / DCE-13 / DCE-R06 / DCE-R07 / DCE-R20 / DCE-22: sample's own coherent frames, evidence, stackSample, freezeSummary, state, decision & ops */
        var sampleAt = e.noEv || e.evOther ? [] : e.alt ? e.alt.at : g.at;
        var rawEv = cls === 'code' && !e.noEv && !e.evOther ? (e.alt ? e.alt.ev : g.ev) : undefined;
        var ev: LmDiagEvidenceMap | undefined = rawEv;
        if (isV1 && rawEv) {
            if (src === 'fullmap.reconnect-gave-up' || src === 'multibox.reconnect-gave-up') {
                var cleanV1Ev: LmDiagEvidenceMap = {}, hasV1Key = false;
                for (var vi = 0; vi < LM_DIAG_V1_RECONNECT_KEYS.length; vi++) {
                    var vk = LM_DIAG_V1_RECONNECT_KEYS[vi]!;
                    if (Object.prototype.hasOwnProperty.call(rawEv, vk) && rawEv[vk] !== undefined && !Array.isArray(rawEv[vk])) {
                        cleanV1Ev[vk] = rawEv[vk]!;
                        hasV1Key = true;
                    }
                }
                ev = hasV1Key ? cleanV1Ev : undefined;
            } else {
                ev = undefined;
            }
        }
        var evOther = !isV1 && cls === 'code' && !!e.evOther && !ev;
        /* #264 DCE-R25: missing representative context must stay absent rather than inheriting primary g.ctx */
        var sampleCtx = e.alt ? e.alt.ctx : e.noEv ? g.noEvCtx : evOther ? g.evOtherCtx : g.ctx;
        var sampleOps = !isV1 && !e.noEv && !evOther ? (e.alt ? e.alt.ops : g.ops) : undefined;
        var sampleState = !isV1 && !e.noEv && !evOther ? (e.alt ? e.alt.state : g.state) : undefined;
        var sampleDec = !isV1 && !e.noEv && !evOther ? (e.alt ? e.alt.decision : g.decision) : undefined;
        var sampleStack = isV3 && !e.noEv && !evOther ? (e.alt ? e.alt.stackSample : g.stackSample) : undefined;
        var sampleFreeze = isV3 && !e.noEv && !evOther ? (e.alt ? e.alt.freezeSummary : g.freezeSummary) : undefined;
        var cleanFrame = function (f: string): boolean {
            var m = /^([^:]+):\d{1,7}(?::\d{1,7})?(?: [A-Za-z_$][\w$.]{0,60})?$/.exec(f);
            return !!m && lmErrorWirePath(m[1] || '');
        };
        var frames = (first || (!isV1 && cls === 'code')) ? sampleAt.filter(cleanFrame).slice(0, maxFrames) : [];
        var text = first ? lmSafeErrorText(g.text) : '';
        var why = rawWhy;
        var inc: {
            kind: string; cls: string; src: string; text?: string; at?: string[]; why?: string; ctx?: string; ev?: LmDiagEvidenceMap; evOther?: boolean;
            errType?: string; stackTotal?: number; cause?: string[]; stackSample?: LmDiagStackSample; freezeSummary?: LmDiagFreezeSummary;
            ops?: string[]; state?: LmDiagStateDtoMap; decision?: LmDiagDecisionMap; n: number;
        } = { kind: g.kind, cls: cls, src: src, n: 0 };
        if (first) {
            inc.text = text; inc.at = frames;
            var sErrType = e.alt ? e.alt.errType : g.errType;
            var sStackTotal = e.alt ? e.alt.stackTotal : g.stackTotal;
            var sCause = e.alt ? e.alt.cause : g.cause;
            if (!isV1 && sErrType && LM_DIAG_ERR_TYPES.indexOf(sErrType) >= 0) inc.errType = sErrType;
            if (!isV1 && typeof sStackTotal === 'number' && sStackTotal > frames.length) inc.stackTotal = sStackTotal;
            if (!isV1 && sCause && sCause.length) inc.cause = sCause.slice(0, 2);
        } else if (!isV1 && cls === 'code' && frames.length) {
            inc.at = frames;
        }
        if (isV3 && sampleStack && (first || cls === 'code')) {
            var ssClean: LmDiagStackSample = { kind: sampleStack.kind };
            if (sampleStack.exceptionFrames && sampleStack.exceptionFrames.length) ssClean.exceptionFrames = sampleStack.exceptionFrames.filter(cleanFrame).slice(0, maxFrames);
            if (sampleStack.exceptionType && LM_DIAG_ERR_TYPES.indexOf(sampleStack.exceptionType) >= 0) ssClean.exceptionType = sampleStack.exceptionType;
            if (typeof sampleStack.exceptionTotal === 'number' && sampleStack.exceptionTotal > 0) ssClean.exceptionTotal = Math.min(200, Math.floor(sampleStack.exceptionTotal));
            if (sampleStack.causeFrames && sampleStack.causeFrames.length) {
                var cfList: string[][] = [];
                for (var ci = 0; ci < sampleStack.causeFrames.length && ci < 2; ci++) {
                    var cf = (sampleStack.causeFrames[ci] || []).filter(cleanFrame).slice(0, 5);
                    if (cf.length) cfList.push(cf);
                }
                if (cfList.length) ssClean.causeFrames = cfList;
            }
            if (sampleStack.detectorFrames && sampleStack.detectorFrames.length) ssClean.detectorFrames = sampleStack.detectorFrames.filter(cleanFrame).slice(0, maxFrames);
            if (sampleStack.asyncOriginFrames && sampleStack.asyncOriginFrames.length) ssClean.asyncOriginFrames = sampleStack.asyncOriginFrames.filter(cleanFrame).slice(0, maxFrames);
            if (sampleStack.unavailableReason) ssClean.unavailableReason = sampleStack.unavailableReason;
            if (ssClean.kind !== 'unavailable' || ssClean.asyncOriginFrames || ssClean.unavailableReason === 'long-task-api' || (cls === 'code' && ssClean.unavailableReason === 'no-error-stack')) {
                inc.stackSample = ssClean;
            }
        }
        if (isV3 && sampleFreeze && cls === 'code') inc.freezeSummary = sampleFreeze;
        if (why) inc.why = why;
        if (sampleCtx && LM_DIAG_CTX.test(sampleCtx)) inc.ctx = sampleCtx;
        if (ev) inc.ev = ev;
        else if (evOther) inc.evOther = true;
        if (sampleOps && sampleOps.length) inc.ops = sampleOps.slice(-12);
        if (sampleState) inc.state = sampleState;
        if (sampleDec) inc.decision = sampleDec;
        // A wire-equivalent incident alone may absorb another occurrence.
        // Include all retained evidence, including causal operations and freeze measurements.
        var key = JSON.stringify(inc);
        var known = seen[key];
        if (known) {
            e.n = Math.min(e.n, 1000000 - known.n);
            known.n += e.n;
            continue;
        }
        e.n = Math.min(1000000, e.n);
        inc.n = e.n;
        seen[key] = inc;
        out.push(inc);
    }
    return out;
}
/* #254 BGI-02: typed diagnostic codes of the subsystem boundaries (render context loss and fallback, a failed
 * feature download, a settings save the storage refused, the Daily Challenges ledger, the Replay library,
 * microphone or camera refused or failed, the game, Multibox, Full Map and relay reconnects that gave up, long
 * main-thread tasks). A code is a fixed word counted in the same groups as the errors (in memory only); no
 * text, value or address goes with it. Each names its category. The list equals DIAG_CODES of
 * server/lm-server/diagnostics.ts (bugintel.js compares them). Expected outcomes keep their own code
 * (voice.media-denied is a refused permission, not a fault); a connection or download code is not counted
 * while the device is offline. */
var LM_DIAG_CODES: Record<string, string> = {
    'render.context-lost': 'errors', 'render.fallback': 'errors', 'loader.feature-failed': 'errors', 'settings.save-failed': 'errors',
    'challenges.ledger-failed': 'errors', 'challenges.ledger-corrupt': 'errors', 'replay.library-failed': 'errors', 'replay.storage-full': 'errors',
    'voice.media-denied': 'errors', 'voice.media-failed': 'errors',
    'world.reconnect-gave-up': 'connection', 'multibox.reconnect-gave-up': 'connection', 'fullmap.reconnect-gave-up': 'connection',
    'relay.primary-refused': 'connection', 'relay.agile-unready': 'connection',
    'perf.long-task': 'performance',
    /* #264 DCE-03 (each at its owner; the reason is a fixed word of the call site, never a value of the player):
     * the game socket refused before the world (why: the phase) or closed abnormally while playing (why: dropped,
     * timeout, overflow, server, other); packets the guard rejected (why: handler, truncated); world updates that
     * stalled 200 ms to 3 s while connected and visible; delt.io refusing this client or asking for a captcha; a
     * real login failure (why: google, server-refused; a cancelled popup is not one); a purchase the server refused
     * for another reason than missing coins; errors caught and survived at the main boundaries (render frame,
     * socket open, settings load); a Replay Studio clip that saved nothing (empty) or failed (DCE-09) */
    'world.refused': 'connection', 'world.closed-abnormal': 'connection', 'world.packet-rejected': 'errors', 'world.stall': 'performance',
    'deltio.refused': 'connection', 'deltio.captcha': 'connection', 'login.failed': 'errors', 'shop.purchase-failed': 'errors',
    'caught.render': 'errors', 'caught.connect': 'errors', 'caught.settings': 'errors', 'replay.clip-empty': 'errors', 'replay.clip-failed': 'errors',
    /* #264 DCE-03, at existing boundaries only: the page's start as the boot screen recorded it (lmDiagBootNote: failed
     * or stalled; or done only after a fallback, a failed optional file or 30 s); a feature download that failed or
     * timed out (L.load of feature-loaders.ts, by: the feature id); a state step its table forbids (lmStateTable of
     * lib-guard.ts, the one transition writer: the main connection, a multibox unit, a Full Map tile or the in-game
     * spectator; why: the step's word, stage: from-to-to) */
    'loader.boot-failed': 'errors', 'loader.boot-degraded': 'errors',
    'world.illegal-step': 'errors', 'multibox.illegal-step': 'errors', 'fullmap.illegal-step': 'errors',
    'storage.flush-failed': 'errors', 'storage.merge-conflict': 'errors'
};
/* a code's reason: a fixed lower-case word of its call site (the server checks the same form) */
var LM_DIAG_WHY = /^[a-z][a-z0-9-]{0,23}$/;
/* #264 DCE-13 / DCE-14: the evidence a code may carry, registered per code: each field a list of fixed words, an
 * integer range [min, max], or an ordered token trail { seq, max }; it equals EVIDENCE of server/lm-server/diagnostics.ts
 * (bugintel.js compares them). A field that does not fit is left out (not available), never sent. */
type LmDiagEvidenceRule = string[] | [number, number] | { seq: string[]; max: number };
var LM_DIAG_EV_COUNT: [number, number] = [0, 99];
var LM_DIAG_EV_SECONDS: [number, number] = [0, 86400];
var LM_DIAG_EV_MS: [number, number] = [0, 300000];
var LM_DIAG_EV_CLOSE = ['normal', 'away', 'abnormal', 'policy', 'too-big', 'server-error', 'restart', 'try-later', 'app', 'other', 'none', 'unknown'];
var LM_DIAG_EV_SERVER = ['agario', 'expandingland', 'deltio', 'senpa', 'garix', 'sigmally', 'room', 'other'];
var LM_DIAG_EV_NET = ['online', 'offline'];
var LM_DIAG_EV_VIS = ['visible', 'hidden'];
var LM_DIAG_EV_REN = ['webgl2', 'webgpu', 'canvas', 'other'];
var LM_DIAG_EV_ROLE = ['main', 'unit', 'spectator', 'fullmap', 'follow', 'other'];
var LM_DIAG_EV_GAMEMODE = ['ffa', 'party', 'teams', 'exp', 'battleroyale', 'custom', 'private', 'other'];
var LM_DIAG_EV_HOSTCLASS = ['first-party', 'jsdelivr', 'github', 'cloudflare', 'google', 'facebook', 'discord', 'imgur', 'skin-host', 'external', 'inline', 'extension', 'unknown'];
var LM_DIAG_EV_ERRNAME = ['ReferenceError', 'TypeError', 'RangeError', 'SyntaxError', 'URIError', 'EvalError', 'DOMException', 'NotAllowedError', 'NotFoundError', 'NotReadableError', 'OverconstrainedError', 'SecurityError', 'AbortError', 'QuotaExceededError', 'TimeoutError', 'NetworkError', 'LmFeatureLoadTimeout', 'Error', 'other'];
var LM_DIAG_EV_ERRREASON = ['popup-blocked', 'popup-closed', 'iframe-init', 'cookies-disabled', 'network', 'timeout', 'token-expired', 'token-missing', 'realm-11', 'realm-12', 'server-refused', 'server-5xx', 'server-4xx', 'quota', 'permission-denied', 'no-device', 'device-busy', 'overconstrained', 'corrupt-json', 'read-blocked', 'csp-blocked', 'security', 'other', 'unknown'];
var LM_DIAG_EV_PROVIDER = ['google', 'facebook', 'discord', 'agario-realm', 'guest', 'deltio', 'indexeddb', 'localstorage', 'webrtc', 'other', 'na'];
var LM_DIAG_EV_ASSETCLASS = ['core-bundle', 'feature-module', 'vendor', 'plugin', 'banned-list', 'skin-asset', 'external', 'unknown'];
var LM_DIAG_EV_FAILKIND = ['network', 'timeout', 'exec', 'missing-url', 'missing-symbol', 'csp', 'unknown'];
var LM_DIAG_EV_SLOWPHASE = ['scripts', 'execution', 'init', 'menu', 'auth', 'optional', 'none', 'unknown'];
var LM_DIAG_EV_FEATURE = ['bannedUid', 'extendedUi', 'hudHelpers', 'gamepad', 'gamepadUI', 'hudEditorUI', 'legendLegacy', 'liveGame', 'skinResolver', 'mobile', 'legacyGamepad', 'discordSip', 'dyingLight', 'bleedMod', 'rotatingMod', 'lmShopScript', 'skinsAndDeals', 'boot', 'other'];
var LM_DIAG_EV_ENDPOINT = ['agar-ws', 'el-room', 'custom-ws', 'relay', 'unknown'];
var LM_DIAG_RECONNECT_EVIDENCE: Record<string, LmDiagEvidenceRule> = {
    obj: ['tile', 'spectator', 'follow', 'player'],
    close: LM_DIAG_EV_CLOSE,
    clean: ['yes', 'no', 'unknown'],
    phase: ['not-created', 'never-opened', 'opened', 'hello', 'world'],
    tries: LM_DIAG_EV_COUNT, max: LM_DIAG_EV_COUNT, nRefused: LM_DIAG_EV_COUNT, nNoOpen: LM_DIAG_EV_COUNT, nOpen: LM_DIAG_EV_COUNT, nWorld: LM_DIAG_EV_COUNT,
    worldAgeS: LM_DIAG_EV_SECONDS, episodeS: LM_DIAG_EV_SECONDS,
    net: LM_DIAG_EV_NET, vis: LM_DIAG_EV_VIS, next: ['slow-retry', 'stop'], main: ['ok', 'down'],
    tiles: LM_DIAG_EV_COUNT, tilesOpen: LM_DIAG_EV_COUNT,
    trail: { seq: ['not-created', 'never-opened', 'opened', 'hello', 'world'], max: 16 },
    closeCode: [0, 9999],
    server: LM_DIAG_EV_SERVER,
    gameMode: LM_DIAG_EV_GAMEMODE,
    endpointKind: LM_DIAG_EV_ENDPOINT,
    hadErr: ['yes', 'no'],
    errorMs: LM_DIAG_EV_MS,
    hs: { seq: ['tx254', 'tx255', 'rx241', 'key-ok', 'key-fail', 'world'], max: 6 },
    pver: [0, 999],
    clientVer: [0, 999999999],
    lastRxOp: [0, 255],
    lastTxOp: [0, 255],
    stop: ['socket-budget', 'find-budget', 'realm-budget', 'master-stopped', 'private-budget', 'outdated', 'no-reconnect', 'unknown']
};
var LM_DIAG_WORLD_EVIDENCE: Record<string, LmDiagEvidenceRule> = {
    phase: ['connecting', 'handshake-sends-failed', 'key-generation-failed', 'pre-241', 'pre-world', 'active'],
    close: LM_DIAG_EV_CLOSE,
    closeCode: [0, 9999],
    clean: ['yes', 'no', 'unknown'],
    origin: ['local-watchdog', 'local-overflow', 'local-throw', 'remote-or-net', 'unknown'],
    server: LM_DIAG_EV_SERVER,
    gameMode: LM_DIAG_EV_GAMEMODE,
    endpointKind: LM_DIAG_EV_ENDPOINT,
    tokenState: ['present', 'none', 'na'],
    authOk: ['yes', 'no', 'na'],
    reconnWhy: ['initial', 'same-server', 'new-server', 'realm', 'party', 'version', 'network', 'region', 'play', 'private', 'other'],
    world: ['yes', 'no'],
    tries: LM_DIAG_EV_COUNT, max: LM_DIAG_EV_COUNT,
    openS: LM_DIAG_EV_SECONDS, worldAgeS: LM_DIAG_EV_SECONDS,
    openMs: LM_DIAG_EV_MS, errorMs: LM_DIAG_EV_MS, visAgeMs: LM_DIAG_EV_MS,
    lastRxOp: [0, 255], lastSubOp: [0, 255], lastTxOp: [0, 255],
    dcReason: [0, 999],
    net: LM_DIAG_EV_NET, vis: LM_DIAG_EV_VIS, ren: LM_DIAG_EV_REN,
    next: ['retry', 'stop', 'outdated', 'none'],
    stop: ['socket-budget', 'find-budget', 'realm-budget', 'master-stopped', 'private-budget', 'outdated', 'no-reconnect', 'unknown'],
    discTries: LM_DIAG_EV_COUNT, discMax: LM_DIAG_EV_COUNT,
    pver: [0, 999],
    clientVer: [0, 999999999],
    hadErr: ['yes', 'no'],
    hs: { seq: ['tx254', 'tx255', 'rx241', 'key-ok', 'key-fail', 'world'], max: 6 },
    trail: { seq: ['idle', 'connecting', 'replay', 'handshaking', 'open', 'closing', 'reconnect-wait', 'gave-up', 'outdated', 'practice'], max: 16 },
    attemptHist: { seq: ['sock-open', 'sock-err', 'sock-close', 'retry-sched', 'find-req', 'find-ok', 'find-fail', 'realm-recover', 'give-up'], max: 16 }
};
var LM_DIAG_RELAY_EVIDENCE: Record<string, LmDiagEvidenceRule> = {
    role: ['primary', 'agile'],
    close: LM_DIAG_EV_CLOSE,
    closeCode: [0, 9999],
    clean: ['yes', 'no', 'unknown'],
    origin: ['local', 'policy', 'abnormal', 'remote', 'unknown'],
    by: ['stall', 'echo', 'id', 'send', 'retired', 'close', 'other', 'none'],
    ready: ['yes', 'no'],
    server: LM_DIAG_EV_SERVER,
    hadErr: ['yes', 'no'],
    errorMs: LM_DIAG_EV_MS,
    tries: LM_DIAG_EV_COUNT,
    openS: LM_DIAG_EV_SECONDS,
    retryS: [0, 3600],
    net: LM_DIAG_EV_NET, vis: LM_DIAG_EV_VIS,
    next: ['agile-failover', 'retry-backoff', 'retry-5min', 'stop']
};
var LM_DIAG_LOADER_EVIDENCE: Record<string, LmDiagEvidenceRule> = {
    kind: ['boot', 'feature'],
    stage: ['loading', 'ready', 'stalled', 'failed', 'download', 'timeout'],
    req: ['required', 'optional', 'feature'],
    obj: LM_DIAG_EV_FEATURE,
    hostClass: LM_DIAG_EV_HOSTCLASS,
    failKind: LM_DIAG_EV_FAILKIND,
    slowPhase: LM_DIAG_EV_SLOWPHASE,
    assetClass: LM_DIAG_EV_ASSETCLASS,
    tries: LM_DIAG_EV_COUNT,
    ok: [0, 500], fail: [0, 500], pend: [0, 500], rec: [0, 500],
    elapsedS: [0, 3600],
    net: LM_DIAG_EV_NET
};
var LM_DIAG_RENDER_EVIDENCE: Record<string, LmDiagEvidenceRule> = {
    from: ['webgl', 'webgpu', 'canvas', 'canvas2d', 'pixi', 'unknown'],
    to: ['webgl', 'webgpu', 'canvas', 'canvas2d', 'none', 'unknown'],
    cause: ['library', 'timeout', 'unsupported', 'init', 'context-lost', 'frame-error', 'unknown'],
    errName: LM_DIAG_EV_ERRNAME,
    stage: ['prepare', 'scene', 'after-frame', 'present', 'init', 'library', 'context', 'other'],
    cells: LM_DIAG_EV_COUNT,
    state: ['playing', 'menu', 'idle', 'offline', 'unknown'],
    rebuilt: ['yes', 'no', 'unknown'],
    step: [0, 10],
    vis: LM_DIAG_EV_VIS,
    frameErr: [0, 999]
};
var LM_DIAG_PERF_EVIDENCE: Record<string, LmDiagEvidenceRule> = {
    kind: ['long-task', 'stall', 'major-stall'],
    stallKind: ['packet-gap', 'packet-rejected', 'main-thread-freeze', 'render-slow', 'mixed', 'unknown'],
    ms: LM_DIAG_EV_MS,
    server: LM_DIAG_EV_SERVER,
    gameMode: LM_DIAG_EV_GAMEMODE,
    role: LM_DIAG_EV_ROLE,
    state: ['playing', 'menu', 'idle', 'offline', 'unknown'],
    vis: LM_DIAG_EV_VIS,
    ren: LM_DIAG_EV_REN,
    pps: [0, 500],
    bufKB: [0, 65536],
    fz: ['on', 'off'],
    fzStalls: LM_DIAG_EV_COUNT,
    fzMaxMs: LM_DIAG_EV_MS,
    ltAttr: ['self', 'same-origin', 'cross-origin', 'multiple', 'unknown', 'na'],
    ltContainer: ['window', 'iframe', 'embed', 'object', 'unknown', 'na'],
    ltSource: LM_DIAG_EV_HOSTCLASS,
    loafHost: LM_DIAG_EV_HOSTCLASS,
    loafType: ['classic-script', 'module-script', 'event-listener', 'user-callback', 'resolve-promise', 'reject-promise', 'layout-only', 'other', 'na'],
    loafStyleMs: LM_DIAG_EV_MS,
    rxOp: [0, 255],
    ownCells: LM_DIAG_EV_COUNT,
    mbUnits: LM_DIAG_EV_COUNT,
    suppressor: ['yes', 'no', 'na'],
    packetHandledAgeMs: LM_DIAG_EV_MS,
    validPacketAgeMs: LM_DIAG_EV_MS,
    callbackAgeMs: LM_DIAG_EV_MS,
    packetRejectedDelta: [0, 500],
    packetIgnoredDelta: [0, 500],
    packetAbortedDelta: [0, 500],
    worldRejectedDelta: [0, 500],
    rafGapMaxMs: LM_DIAG_EV_MS,
    rafFrames: [0, 500],
    exposureS: LM_DIAG_EV_SECONDS,
    prevStallMs: LM_DIAG_EV_MS,
    visAgeMs: LM_DIAG_EV_MS
};
var LM_DIAG_PACKET_EVIDENCE: Record<string, LmDiagEvidenceRule> = {
    cause: ['handler', 'truncated', 'other'],
    op: [0, 255],
    opPrev: [0, 255],
    opPrev2: [0, 255],
    bytes: [0, 1000000],
    compressed: ['yes', 'no', 'unknown'],
    pver: [0, 999],
    clientVer: [0, 999999999],
    errName: LM_DIAG_EV_ERRNAME,
    role: LM_DIAG_EV_ROLE,
    server: LM_DIAG_EV_SERVER,
    state: ['playing', 'menu', 'idle', 'offline', 'unknown']
};
var LM_DIAG_OP_EVIDENCE: Record<string, LmDiagEvidenceRule> = {
    stage: ['load', 'migrate', 'write', 'flush', 'readback', 'open', 'save', 'stop', 'getUserMedia', 'connect', 'handshake', 'login', 'purchase', 'step', 'other'],
    outcome: ['refused', 'quota', 'corrupt', 'denied', 'empty', 'error', 'captcha', 'server-refused', 'google', 'forbidden', 'unknown'],
    obj: ['main', 'unit', 'tile', 'spectator', 'storage', 'audio', 'video', 'library', 'clip', 'account', 'shop', 'deltio', 'settings', 'socket', 'ledger'],
    code: [0, 9999],
    httpStatus: [0, 999],
    provider: LM_DIAG_EV_PROVIDER,
    errName: LM_DIAG_EV_ERRNAME,
    errReason: LM_DIAG_EV_ERRREASON,
    mediaKind: ['audio', 'video', 'both', 'na'],
    server: LM_DIAG_EV_SERVER,
    role: LM_DIAG_EV_ROLE,
    state: ['playing', 'menu', 'idle', 'offline', 'unknown'],
    vis: LM_DIAG_EV_VIS,
    applied: ['yes', 'no', 'na']
};
var LM_DIAG_EVIDENCE: Record<string, Record<string, LmDiagEvidenceRule>> = {
    'fullmap.reconnect-gave-up': LM_DIAG_RECONNECT_EVIDENCE,
    'multibox.reconnect-gave-up': LM_DIAG_RECONNECT_EVIDENCE,
    'world.reconnect-gave-up': LM_DIAG_WORLD_EVIDENCE,
    'world.refused': LM_DIAG_WORLD_EVIDENCE,
    'world.closed-abnormal': LM_DIAG_WORLD_EVIDENCE,
    'relay.primary-refused': LM_DIAG_RELAY_EVIDENCE,
    'relay.agile-unready': LM_DIAG_RELAY_EVIDENCE,
    'loader.boot-failed': LM_DIAG_LOADER_EVIDENCE,
    'loader.boot-degraded': LM_DIAG_LOADER_EVIDENCE,
    'loader.feature-failed': LM_DIAG_LOADER_EVIDENCE,
    'render.fallback': LM_DIAG_RENDER_EVIDENCE,
    'render.context-lost': LM_DIAG_RENDER_EVIDENCE,
    'caught.render': LM_DIAG_RENDER_EVIDENCE,
    'perf.long-task': LM_DIAG_PERF_EVIDENCE,
    'world.stall': LM_DIAG_PERF_EVIDENCE,
    'world.packet-rejected': LM_DIAG_PACKET_EVIDENCE,
    'deltio.refused': LM_DIAG_OP_EVIDENCE,
    'deltio.captcha': LM_DIAG_OP_EVIDENCE,
    'login.failed': LM_DIAG_OP_EVIDENCE,
    'shop.purchase-failed': LM_DIAG_OP_EVIDENCE,
    'caught.connect': LM_DIAG_OP_EVIDENCE,
    'caught.settings': LM_DIAG_OP_EVIDENCE,
    'settings.save-failed': LM_DIAG_OP_EVIDENCE,
    'storage.flush-failed': LM_DIAG_OP_EVIDENCE,
    'storage.merge-conflict': LM_DIAG_OP_EVIDENCE,
    'challenges.ledger-failed': LM_DIAG_OP_EVIDENCE,
    'challenges.ledger-corrupt': LM_DIAG_OP_EVIDENCE,
    'replay.library-failed': LM_DIAG_OP_EVIDENCE,
    'replay.storage-full': LM_DIAG_OP_EVIDENCE,
    'replay.clip-empty': LM_DIAG_OP_EVIDENCE,
    'replay.clip-failed': LM_DIAG_OP_EVIDENCE,
    'voice.media-denied': LM_DIAG_OP_EVIDENCE,
    'voice.media-failed': LM_DIAG_OP_EVIDENCE,
    'world.illegal-step': LM_DIAG_OP_EVIDENCE,
    'multibox.illegal-step': LM_DIAG_OP_EVIDENCE,
    'fullmap.illegal-step': LM_DIAG_OP_EVIDENCE
};
/* the fields that make two episodes different samples (the server's EVIDENCE_SHAPE) */
var LM_DIAG_EVIDENCE_SHAPE = ['obj', 'close', 'closeCode', 'clean', 'phase', 'next', 'stop', 'reconnWhy', 'dcReason', 'authOk', 'net', 'vis', 'main', 'role', 'origin', 'server', 'gameMode', 'endpointKind', 'from', 'to', 'cause', 'stage', 'outcome', 'kind', 'stallKind', 'req', 'state', 'ren', 'applied', 'ready', 'hostClass', 'failKind', 'slowPhase', 'assetClass', 'provider', 'errName', 'errReason', 'ltAttr', 'ltSource', 'loafHost', 'loafType', 'mediaKind', 'compressed'];
function lmDiagEvidence(code: string, ev: LmDiagEvidenceMap | undefined): LmDiagEvidenceMap | undefined {
    var schema = ev ? LM_DIAG_EVIDENCE[code] : undefined;
    if (!ev || !schema) return undefined;
    var out: LmDiagEvidenceMap = {}, any = false;
    for (var k in schema) {
        var rule = schema[k], v = ev[k];
        if (!rule || v === undefined) continue;
        if (Array.isArray(rule)) {
            if (typeof rule[0] === 'string' ? typeof v === 'string' && (rule as string[]).indexOf(v) >= 0
                : typeof v === 'number' && Math.floor(v) === v && v >= (rule[0] as number) && v <= (rule[1] as number)) { out[k] = v; any = true; }
        } else if (rule && Array.isArray((rule as { seq: string[]; max: number }).seq)) {
            var sr = rule as { seq: string[]; max: number };
            if (Array.isArray(v) && v.length > 0 && v.length <= sr.max) {
                var cleanSeq: string[] = [], seqOk = true;
                for (var si = 0; si < v.length; si++) {
                    if (typeof v[si] !== 'string' || sr.seq.indexOf(v[si]!) < 0) { seqOk = false; break; }
                    cleanSeq.push(v[si]!);
                }
                if (seqOk) { out[k] = cleanSeq; any = true; }
            }
        }
    }
    return any ? out : undefined;
}
/* #264 DCE-18 / DCE-22: capture verified first-party original exceptions, detector call sites, and validated async initiation stacks */
var LM_DIAG_CAPTURE_STRIP = /(?:^|\s|\.)(?:lmDiagCaptureCodeCallSite|lmDiagCaptureStackSample|lmDiagAsyncOrigin|lmDiagCode)$/;
function lmDiagCaptureCodeCallSite(code: string): string[] {
    if (code === 'perf.long-task') return [];
    try {
        var raw = String((new Error(code)).stack || '');
        if (!raw) return [];
        var host = String((typeof location !== 'undefined' && location.host) || '');
        var parsed = lmParseStackMeta(raw, host).frames;
        while (parsed.length && LM_DIAG_CAPTURE_STRIP.test(parsed[0] || '')) parsed.shift();
        var max = typeof LM_DIAG_MAX_FRAMES === 'number' ? LM_DIAG_MAX_FRAMES : 10;
        return parsed.slice(0, max);
    } catch (e) { return []; }
}
function lmDiagAsyncOrigin(owner: string, operation: string, ep?: number): LmDiagAsyncOrigin | null {
    if (typeof lmDiagState === 'undefined' || !lmDiagState.on) return null;
    if (LM_DIAG_OP_OWNERS.indexOf(owner) < 0 || typeof operation !== 'string' || !operation) return null;
    try {
        var raw = String((new Error('diag-origin')).stack || '');
        if (!raw) return null;
        var host = String((typeof location !== 'undefined' && location.host) || '');
        var frames = lmParseStackMeta(raw, host).frames;
        while (frames.length && LM_DIAG_CAPTURE_STRIP.test(frames[0] || '')) frames.shift();
        if (!frames.length) return null;
        return Object.freeze({
            ep: typeof ep === 'number' && ep > 0 ? ep : 0,
            consentGen: lmDiagState.gen,
            startedAt: Date.now(),
            owner: owner,
            operation: operation,
            frames: Object.freeze(frames.slice(0, typeof LM_DIAG_MAX_FRAMES === 'number' ? LM_DIAG_MAX_FRAMES : 10))
        });
    } catch (e) { return null; }
}
function lmDiagCaptureStackSample(code: string, origin?: LmDiagOrigin, ep?: number): LmDiagStackSample {
    var host = String((typeof location !== 'undefined' && location.host) || '');
    var out: LmDiagStackSample = { kind: 'unavailable' };
    var hasErrObj = false;
    try {
        var err = origin && origin.error;
        if (err && typeof err === 'object') {
            hasErrObj = true;
            var raw = (err as { stack?: unknown }).stack;
            if (typeof raw === 'string' && raw) {
                var parsed = lmParseStackMeta(raw, host);
                if (parsed.frames.length) {
                    out.kind = 'caught-exception';
                    out.exceptionFrames = parsed.frames;
                    out.exceptionTotal = parsed.totalFrames;
                    var et = lmErrorClass(err, raw);
                    if (et) out.exceptionType = et;
                    var cMeta = lmErrorCausesMeta(err, host);
                    if (cMeta.causeFrames && cMeta.causeFrames.length) out.causeFrames = cMeta.causeFrames;
                }
            }
        } else if (err !== undefined && err !== null) {
            hasErrObj = true;
        }
    } catch (_eErr) { }
    if (code !== 'perf.long-task') {
        var det = lmDiagCaptureCodeCallSite(code);
        if (det.length) {
            out.detectorFrames = det;
            if (out.kind === 'unavailable') out.kind = 'detection-site';
        }
    } else if (out.kind === 'unavailable') {
        out.unavailableReason = 'long-task-api';
    }
    try {
        var tok = origin && origin.asyncOrigin;
        var st = typeof lmDiagState !== 'undefined' ? lmDiagState : null;
        if (tok && st && st.on && tok.consentGen === st.gen &&
            (Date.now() - tok.startedAt) <= LM_DIAG_CAUSAL_TTL_MS &&
            (!ep || !tok.ep || tok.ep === ep) &&
            Array.isArray(tok.frames) && tok.frames.length) {
            out.asyncOriginFrames = tok.frames.slice(0, typeof LM_DIAG_MAX_FRAMES === 'number' ? LM_DIAG_MAX_FRAMES : 10);
        }
    } catch (_eAo) { }
    if (out.kind === 'unavailable' && !out.unavailableReason) {
        out.unavailableReason = hasErrObj ? 'no-error-stack' : 'browser-no-stack';
    }
    return out;
}
function lmDiagCodeNeedsStack(g: LmErrorGroup | undefined, ev: LmDiagEvidenceMap | undefined, origin?: LmDiagOrigin): boolean {
    if (!g || g.rearm) return true;
    var list = g.alt || [];
    var hasRoom = list.length < (typeof LM_ERROR_SAMPLES_MAX === 'number' ? LM_ERROR_SAMPLES_MAX : 3);
    if (origin && origin.error) {
        if (hasRoom) return true;
        var c = g.n + 1;
        return (c & (c - 1)) === 0;
    }
    if (origin && origin.freeze) return true;
    if (!ev) {
        if (!hasRoom) return false;
        var nextN = g.n + 1;
        return nextN <= 8 || (nextN & (nextN - 1)) === 0;
    }
    var shape = lmErrorShape([], ev);
    if (g.ev && lmErrorShape([], g.ev) === shape) return true;
    for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i]!.shape === shape) return false;
    }
    return hasRoom;
}
function lmDiagCode(code: string, why?: string, extra?: Record<string, string>, evidence?: LmDiagEvidenceMap, ep?: number, ownerState?: LmDiagOwnerState, origin?: LmDiagOrigin): void {
    try {
        if (!Object.prototype.hasOwnProperty.call(LM_DIAG_CODES, code)) return;
        var cat = LM_DIAG_CODES[code];
        if ((cat === 'connection' || code.indexOf('loader.') === 0) && typeof navigator !== 'undefined' && navigator.onLine === false) return;
        var store = window._lmErrorGroups;
        if (!store) return;
        var diagOn = typeof lmDiagState === 'undefined' || lmDiagState.on;
        var w = typeof why === 'string' && LM_DIAG_WHY.test(why) ? why : '';
        var key = 'code|code|' + code + (w ? '|' + w : ''), now = Date.now();
        /* #264 DCE-R11: while telemetry is OFF, count locally without reading heavy evidence, context, or state snapshots */
        var ev = diagOn ? lmDiagEvidence(code, evidence) : undefined;
        var ctx = diagOn ? lmDiagCtx(extra) : undefined;
        var opKey = lmDiagOpKeyOf(code);
        var defaultSubj = code.indexOf('multibox.') === 0 ? 'unit' : (code.split('.')[0] || 'main');
        var g = store.byKey[key];
        var needStack = diagOn && lmDiagCodeNeedsStack(g, ev, origin);
        var stackSample = needStack ? lmDiagCaptureStackSample(code, origin, ep) : undefined;
        var codeAt = stackSample ? (stackSample.exceptionFrames && stackSample.exceptionFrames.length ? stackSample.exceptionFrames : stackSample.detectorFrames || []) : [];
        var snap: {
            ops?: string[]; state?: LmDiagStateDtoMap; decision?: LmDiagDecisionMap;
            errType?: string; stackTotal?: number; cause?: string[];
            stackSample?: LmDiagStackSample; freezeSummary?: LmDiagFreezeSummary; configuration?: LmDiagConfiguration;
        } = diagOn ? lmDiagCaptureCoherent(opKey, defaultSubj, true, undefined, undefined, undefined, ep, ownerState) : {};
        if (stackSample) {
            snap.stackSample = stackSample;
            if (stackSample.exceptionType) snap.errType = stackSample.exceptionType;
            if (stackSample.exceptionTotal) snap.stackTotal = stackSample.exceptionTotal;
        }
        if (diagOn && origin && origin.freeze) snap.freezeSummary = origin.freeze;
        if (diagOn && needStack && typeof lmBuildDiagnosticConfiguration === 'function') {
            var cfgSnap = lmBuildDiagnosticConfiguration();
            if (cfgSnap) snap.configuration = cfgSnap.config;
        }
        var buildStr = lmDiagBuildString();
        /* #264 DCE-13 / DCE-R05 / DCE-R06 / DCE-R18 / DCE-R20 / DCE-18 / DCE-22 / #254 BGI-R32: coherent domain-scoped sample capture */
        if (g) {
            g.n++; g.last = now;
            if (g.rearm) {
                g.rearm = false;
                if (codeAt.length) g.at = codeAt;
                if (ev) g.ev = ev; else delete g.ev;
                if (ctx) g.ctx = ctx; else delete g.ctx;
                if (snap.ops) g.ops = snap.ops; else delete g.ops;
                if (snap.state) g.state = snap.state; else delete g.state;
                if (snap.decision) g.decision = snap.decision; else delete g.decision;
                if (snap.stackSample) g.stackSample = snap.stackSample; else delete g.stackSample;
                if (snap.freezeSummary) g.freezeSummary = snap.freezeSummary; else delete g.freezeSummary;
                if (snap.configuration) g.configuration = snap.configuration; else delete g.configuration;
                g.build = buildStr;
                return;
            }
            if (ev || codeAt.length || (stackSample && stackSample.exceptionFrames && stackSample.exceptionFrames.length)) lmErrorGroupSample(g, codeAt, ev, ctx, snap);
            else if (g.ev) { g.noEv = (g.noEv || 0) + 1; if (ctx && !g.noEvCtx) g.noEvCtx = ctx; }
            return;
        }
        var ng: LmErrorGroup = { key: key, kind: 'code', cls: 'code', src: code, text: '', at: codeAt, build: buildStr, first: now, last: now, n: 1 };
        if (w) ng.why = w;
        if (ev) ng.ev = ev;
        if (ctx) ng.ctx = ctx;
        if (snap.ops) ng.ops = snap.ops;
        if (snap.state) ng.state = snap.state;
        if (snap.decision) ng.decision = snap.decision;
        if (snap.stackSample) ng.stackSample = snap.stackSample;
        if (snap.freezeSummary) ng.freezeSummary = snap.freezeSummary;
        if (snap.configuration) ng.configuration = snap.configuration;
        lmErrorGroupAdd(store, ng);
    } catch (e) { }
}
window.lmDiagCode = lmDiagCode;
/* #254 BGI-03: the sender of the error groups and codes. One setting, "Send anonymous error reports"
 * (errorReports, Settings > Configuration, on by default, owner 2026-12-15): on sends every category (errors,
 * connection failures, long freezes); off stops at once. The sender starts off at load and is started with the
 * loaded setting by the settings menu (app-menu-build.js), switched by app-menu.js; each send checks the
 * setting again. While on: at most one batch a minute, only the counts added since the last batch (deltas),
 * empty batches are skipped, one request at a time with a 15 s timeout, at most 3 retries of the same batch id
 * (bounded backoff with jitter; the server counts a batch id once), then the batch is dropped and counted;
 * nothing is kept on disk. A new first-party error group may ask for an earlier batch (5 s), within the same
 * one-a-minute limit. Switching off cancels the request in flight, the timers and the pending batch, and clears
 * the counts not yet sent. Nothing runs in the frame loop: a timer serializes at most 16 KB a minute. A random
 * reporting session id is made for each page and each switch-on (no account, no device id). A delivery at a
 * page close or a crash is not guaranteed. */
var LM_DIAG_ENDPOINT = 'https://api.legendmod.ml/diag/v1/report';
var LM_DIAG_CONFIG_ENDPOINT = 'https://api.legendmod.ml/diag/v1/config';
/* the consent key of the old opt-in (it only ever held a "yes"; off removed it): removed at load */
var LM_DIAG_CONSENT_KEY = 'lmDiagConsent';
var LM_DIAG_INTERVAL_MS = 60000;
/* #323 a batch of health figures alone (nothing else to report) waits this long, as routine freezes did */
var LM_DIAG_HEALTH_MS = 300000;
var LM_DIAG_SOON_MS = 5000;
var LM_DIAG_MAX_BYTES = 16000;
var LM_DIAG_RETRIES = 3;
var LM_DIAG_TIMEOUT_MS = 15000;
var lmDiagState: LmDiagState = {
    on: false, session: '', timer: null, timerAt: 0, ctrl: null, pending: null,
    tries: 0, retryAt: 0, lastAt: 0, droppedSent: 0, schemaCap: 3, stats: { sent: 0, refused: 0, lost: 0, retried: 0, configOmitted: 0, invalidOmitted: 0 }, longTasks: null, gen: 0
};
var _lmDiagCfgCache: { hash: string; config: LmDiagConfiguration } | null = null;
var _lmDiagSentConfigs: Record<string, number> = {};
function lmDiagRandom(n: number): string {
    var abc = 'abcdefghijklmnopqrstuvwxyz0123456789', out = '';
    var c = typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function' ? crypto : null;
    var buf = new Uint8Array(n);
    if (c) c.getRandomValues(buf); else for (var i = 0; i < n; i++) buf[i] = Math.floor(Math.random() * 256);
    for (var j = 0; j < n; j++) out += abc.charAt((buf[j] || 0) % 36);
    return out;
}
/* the setting errorReports (map-settings.js): only an explicit false is off */
function lmDiagSettingOn(): boolean {
    return typeof defaultmapsettings === 'undefined' || !defaultmapsettings || defaultmapsettings.errorReports !== false;
}
function lmDiagRenderer(): string {
    var renderer = 'other';
    try {
        // drawRender's PixiJS state is read through a narrow shape: only the backend's fixed name is used.
        var dr = window.drawRender as unknown as { _lmPixi?: unknown; _lmPixiOff?: boolean; _lmPixiBackendOf?: (p: unknown) => string } | undefined;
        if (dr && dr._lmPixi && typeof dr._lmPixiBackendOf === 'function') {
            var k = dr._lmPixiBackendOf(dr._lmPixi);
            renderer = k === 'webgpu' ? 'webgpu' : k === 'canvas' ? 'canvas' : 'webgl2';
        } else if (dr && dr._lmPixiOff) renderer = 'canvas';
    } catch (e) { }
    return renderer;
}
/* the coarse environment of the schema (fixed words only; the user agent itself never leaves) */
function lmDiagEnv(): { browser: string; os: string; device: string; renderer: string } {
    var ua = String((typeof navigator !== 'undefined' && navigator.userAgent) || '');
    var browser = /SamsungBrowser/.test(ua) ? 'samsung' : /Edg\//.test(ua) ? 'edge' : /OPR\/|Opera/.test(ua) ? 'opera' : /Firefox\//.test(ua) ? 'firefox' :
        /Chrome\/|CriOS/.test(ua) ? 'chrome' : /Safari\//.test(ua) ? 'safari' : 'other';
    var os = /Android/.test(ua) ? 'android' : /iPhone|iPad|iPod/.test(ua) ? 'ios' : /CrOS/.test(ua) ? 'chromeos' : /Windows/.test(ua) ? 'windows' :
        /Mac OS X|Macintosh/.test(ua) ? 'mac' : /Linux/.test(ua) ? 'linux' : 'other';
    var device = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) ? 'tablet' : /Mobi|iPhone|Android/.test(ua) ? 'phone' : 'desktop';
    return { browser: browser, os: os, device: device, renderer: lmDiagRenderer() };
}
function lmDiagCategory(g: LmErrorGroup): string {
    return g.kind === 'code' ? (LM_DIAG_CODES[g.src] || '') : 'errors';
}
/* #264 DCE-03: the start of this page, from the record the boot screen keeps (window._lmBootStatus,
 * modules/boot/inline/boot-screen.ts: its stage, reason, failed files, fallbacks and elapsed time). The sender reads it
 * once a page, when it builds a batch (so only while the reports are on, and after the boot): a boot that failed or
 * stalled (loader.boot-failed, why: the stage, stage: the boot screen's reason word, by: the first file named), or one
 * that ended only after a supported fallback, a failed optional file (a core bundle file: its modules came one by one)
 * or 30 s (loader.boot-degraded). A boot that never ran this script reports nothing (no sender ran). Only a
 * first-party file's name goes, any other host as "external"; never an address. */
function lmDiagErrName(err: unknown): string {
    var raw = err && typeof err === 'object' && typeof (err as { name?: unknown }).name === 'string'
        ? String((err as { name: string }).name).trim() : '';
    return LM_DIAG_EV_ERRNAME.indexOf(raw) >= 0 ? raw : raw ? 'other' : 'Error';
}
function lmDiagErrReason(err: unknown, httpStatus?: number): string {
    if (typeof httpStatus === 'number' && httpStatus >= 500 && httpStatus <= 599) return 'server-5xx';
    if (typeof httpStatus === 'number' && httpStatus >= 400 && httpStatus <= 499) return 'server-4xx';
    var name = lmDiagErrName(err);
    if (name === 'NotAllowedError') return 'permission-denied';
    if (name === 'NotFoundError') return 'no-device';
    if (name === 'NotReadableError' || name === 'AbortError') return 'device-busy';
    if (name === 'OverconstrainedError') return 'overconstrained';
    if (name === 'QuotaExceededError') return 'quota';
    if (name === 'SecurityError') return 'security';
    if (name === 'TimeoutError' || name === 'LmFeatureLoadTimeout') return 'timeout';
    if (name === 'NetworkError') return 'network';
    var msg = err && typeof err === 'object' ? String((err as { message?: unknown; error?: unknown }).error || (err as { message?: unknown }).message || '') : String(err || '');
    if (/popup_blocked/i.test(msg)) return 'popup-blocked';
    if (/popup_closed/i.test(msg)) return 'popup-closed';
    if (/idpiframe/i.test(msg)) return 'iframe-init';
    if (/cookie/i.test(msg)) return 'cookies-disabled';
    if (/token/i.test(msg)) return 'token-expired';
    if (/network|fetch|offline/i.test(msg)) return 'network';
    if (/timeout/i.test(msg)) return 'timeout';
    return msg ? 'other' : 'unknown';
}
function lmDiagHostClass(url: unknown): string {
    var f = String(url == null ? '' : url).trim();
    if (!f) return 'unknown';
    if (/^(data|blob):/i.test(f)) return 'inline';
    if (/^(?:chrome|moz|safari|edge)-extension:/i.test(f)) return 'extension';
    var m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#:]+)/i.exec(f);
    var host = (m && m[1] ? m[1] : f).toLowerCase();
    if (!host || /^\/\//.test(f) && !host) return 'unknown';
    if (LM_FIRST_PARTY_HOSTS.indexOf(host) >= 0) return 'first-party';
    if (/jsdelivr\.net$/i.test(host)) return 'jsdelivr';
    if (/github(?:usercontent)?\.com$/i.test(host)) return 'github';
    if (/cdnjs\.cloudflare\.com$|cloudflare/i.test(host)) return 'cloudflare';
    if (/googleapis\.com$|googleusercontent\.com$|gstatic\.com$|google\.com$/i.test(host)) return 'google';
    if (/facebook\.(com|net)$|fbcdn\.net$/i.test(host)) return 'facebook';
    if (/discord(?:app)?\.(com|net|gg)$/i.test(host)) return 'discord';
    if (/imgur\.com$/i.test(host)) return 'imgur';
    if (/skins?\.|imsolo\.pro$/i.test(host)) return 'skin-host';
    return 'external';
}
function lmDiagServerFamily(lm?: unknown): string {
    var c = (lm || (typeof window !== 'undefined' ? window.legendmod : null)) as { serverType?: unknown; ws?: unknown; integrity?: unknown } | null;
    if (!c) return 'other';
    var wsStr = String(c.ws || '');
    if (wsStr.indexOf('/el-room/') !== -1) return 'room';
    if (c.serverType === 'expandingland' || c.serverType === 'deltio' || c.serverType === 'senpa' || c.serverType === 'garix' || c.serverType === 'sigmally' || c.serverType === 'agario') return String(c.serverType);
    if (String(c.serverType || '') === 'agar' || c.integrity) return 'agario';
    return 'other';
}
function lmDiagGameMode(lm?: unknown): string {
    var c = (lm || (typeof window !== 'undefined' ? window.legendmod : null)) as { gameMode?: unknown } | null;
    var m = (typeof window !== 'undefined' && window.master && typeof window.master.gameMode === 'string' && window.master.gameMode) || (c && typeof c.gameMode === 'string' ? c.gameMode : '');
    var s = String(m || '').toLowerCase();
    if (s.indexOf('party') >= 0) return 'party';
    if (s.indexOf('team') >= 0) return 'teams';
    if (s.indexOf('exp') >= 0) return 'exp';
    if (s.indexOf('battle') >= 0 || s.indexOf('royale') >= 0) return 'battleroyale';
    if (s.indexOf('ffa') >= 0) return 'ffa';
    if (s.indexOf('private') >= 0) return 'private';
    return s ? 'other' : 'custom';
}
var lmDiagBoot = { seen: false };
function lmDiagBootFile(paths: unknown): string {
    var p = Array.isArray(paths) && typeof paths[0] === 'string' ? paths[0] : '';
    if (!p) return '';
    if (!/^(www\.)?legendmod\.ml\/|^jimboy3100\.github\.io\//i.test(p)) return 'external';
    return lmDiagResourceAsset('https://' + p) || 'unregistered';
}
function lmDiagBootHost(paths: unknown): string {
    var p = Array.isArray(paths) && typeof paths[0] === 'string' ? paths[0] : '';
    if (!p) return 'unknown';
    return lmDiagHostClass(/^[a-z]+:\/\//i.test(p) ? p : 'https://' + p);
}
function lmDiagBootNote(): void {
    if (lmDiagBoot.seen) return;
    var bs = window._lmBootStatus;
    if (!bs || (bs.stage !== 'ready' && bs.stage !== 'stalled' && bs.stage !== 'failed')) return;
    lmDiagBoot.seen = true;
    var ms = typeof bs.elapsedMs === 'number' ? bs.elapsedMs : 0;
    var took = ms >= 60000 ? 'over-60s' : ms >= 30000 ? 'over-30s' : ms >= 10000 ? 'over-10s' : 'under-10s';
    var net = typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online';
    var cap = function (v: unknown) { var n = Math.round(Number(v) || 0); return n < 0 ? 0 : n > 500 ? 500 : n; };
    var elapsedS = Math.max(0, Math.min(3600, Math.round(ms / 1000)));
    if (bs.stage !== 'ready') {
        var named = (bs.failures || []).concat(bs.executionFailures || [], bs.waiting || []);
        var bReason = String(bs.reason || '');
        var fKind = bs.failed > 0 ? 'network' : bs.executionFailed > 0 ? 'exec' : bReason.indexOf('timeout') >= 0 || bs.stage === 'stalled' ? 'timeout' : 'unknown';
        var sPhase = bReason === 'menu-missing' || bReason.indexOf('initialization') >= 0 ? 'init' : bs.queued > 0 || bs.pending > 0 ? 'scripts' : bs.executionFailed > 0 ? 'execution' : 'unknown';
        lmDiagCode('loader.boot-failed', bs.stage, { stage: bReason, by: lmDiagBootFile(named), took: took },
            { kind: 'boot', stage: bs.stage, req: 'required', failKind: fKind, slowPhase: sPhase, hostClass: lmDiagBootHost(named), ok: cap(bs.loaded), fail: cap(bs.failed), pend: cap(bs.pending), rec: cap(bs.recovered), elapsedS: elapsedS, net: net });
        return;
    }
    var why = bs.recovered > 0 ? 'fallback' : bs.optionalFailed > 0 ? 'optional-failed' : ms >= 30000 ? 'slow' : '';
    if (!why) return;
    var isOpt = why === 'optional-failed';
    var recPaths = (bs.recoveries || []).map(function (r) { return r.path; });
    var namedPaths = why === 'fallback' ? recPaths : isOpt ? bs.optionalFailures : [];
    var file = lmDiagBootFile(namedPaths);
    lmDiagCode('loader.boot-degraded', why, file ? { by: file, took: took } : { took: took },
        { kind: 'boot', stage: 'ready', req: isOpt ? 'optional' : 'required', failKind: isOpt ? 'network' : why === 'slow' ? 'timeout' : 'unknown', slowPhase: isOpt ? 'optional' : ms >= 30000 ? 'scripts' : 'none', hostClass: lmDiagBootHost(namedPaths), ok: cap(bs.loaded), fail: cap(isOpt ? bs.optionalFailed : bs.failed), pend: cap(bs.pending), rec: cap(bs.recovered), elapsedS: elapsedS, net: net });
}
/* the next batch: the counts not yet sent, first-party faults first, cut to 16 KB (what does not fit waits for
 * the next batch); null when there is nothing to send */
/* #264 DCE-18: capture full privacy-safe Legend Mod settings JSON (only schema-validated booleans, finite numbers,
 * and fixed choice enums from LM_SETTINGS_DEFAULTS/LM_SETTINGS_SCHEMA; never URLs, user text, or Facebook IDs). */
function lmDiagSafeSettingVal(key: string, val: unknown, def: unknown, schema: Record<string, LmSettingRule> | undefined): LmDiagSettingPrimitive | undefined {
    var rule = schema && Object.prototype.hasOwnProperty.call(schema, key) ? schema[key] : undefined;
    if (typeof def === 'boolean') return typeof val === 'boolean' ? val : undefined;
    if (typeof def === 'number') return typeof val === 'number' && Number.isFinite(val) && Math.abs(val) <= 1e7 ? val : undefined;
    if (typeof def === 'string') {
        if (typeof val !== 'string') return undefined;
        if (rule && Array.isArray(rule.choices) && rule.choices.indexOf(val) >= 0) return val;
        if (/^(left|right|middle|mouse[45])Click$/.test(key) && /^[A-Za-z0-9_.-]{1,24}$/.test(val)) return val;
    }
    return undefined;
}
function lmDiagConfigDigest(text: string): string {
    var h1 = 2166136261, h2 = 2166136261;
    for (var i = 0; i < text.length; i++) {
        var c = text.charCodeAt(i);
        h1 ^= c;
        h1 = Math.imul(h1, 16777619) >>> 0;
        h2 ^= (c + i) & 0xffff;
        h2 = Math.imul(h2, 16777619) >>> 0;
    }
    return ('00000000' + h1.toString(16)).slice(-8) + ('00000000' + h2.toString(16)).slice(-8);
}
function lmDiagParseJson(raw: unknown): unknown {
    try {
        if (!raw || typeof raw !== 'string') return null;
        return JSON.parse(raw);
    } catch (e) { return null; }
}
function lmDiagStoreGet(): { getItem: (k: string) => string | null } | null {
    try {
        var st = window.lmStore || (typeof window.localStorage !== 'undefined' ? window.localStorage : null);
        return st && typeof st.getItem === 'function' ? st : null;
    } catch (e) { return null; }
}
function lmDiagSafeThemeVal(_key: string, val: unknown, def: unknown, rule: unknown): LmDiagSettingPrimitive | undefined {
    if (typeof def === 'boolean') return typeof val === 'boolean' ? val : undefined;
    if (typeof def === 'number') return typeof val === 'number' && Number.isFinite(val) && Math.abs(val) <= 1e7 ? val : undefined;
    if (typeof def === 'string') {
        if (typeof val !== 'string' || val.length > 60) return undefined;
        var rObj = rule as { choices?: readonly string[]; color?: boolean } | null | undefined;
        if (rObj && Array.isArray(rObj.choices) && rObj.choices.indexOf(val) >= 0) return val;
        if (rObj && rObj.color && /^(?:#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/i.test(val)) return val;
    }
    return undefined;
}
function lmBuildDiagnosticConfiguration(): { hash: string; config: LmDiagConfiguration } | undefined {
    try {
        var defs = typeof LM_SETTINGS_DEFAULTS !== 'undefined' ? LM_SETTINGS_DEFAULTS as unknown as Record<string, unknown> : null;
        var effObj = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings as unknown as Record<string, unknown> : null;
        if (!defs || !effObj) return undefined;
        var schema = typeof LM_SETTINGS_SCHEMA !== 'undefined' ? LM_SETTINGS_SCHEMA as unknown as Record<string, LmSettingRule> : undefined;
        var savedObj = typeof lmSettingsUserView === 'function' ? lmSettingsUserView() as unknown as Record<string, unknown> : effObj;
        var heldObj = typeof lmSettingsHeldSnapshot === 'function' ? lmSettingsHeldSnapshot() : {};
        var effective: Record<string, LmDiagSettingPrimitive> = {};
        var savedDiff: Record<string, LmDiagSettingPrimitive> = {};
        var nonDefault: Record<string, LmDiagSettingPrimitive> = {};
        var omittedSet: Record<string, 'private-or-freeform' | 'invalid' | 'unavailable'> = {};
        var overridesOut: Record<string, LmDiagConfigOverride> = {};
        var sTotal = 0, sIncl = 0, sExcl = 0;
        for (var k in defs) {
            if (!Object.prototype.hasOwnProperty.call(defs, k) || !/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/.test(k)) continue;
            sTotal++;
            var defVal = defs[k];
            var ev = lmDiagSafeSettingVal(k, effObj[k], defVal, schema);
            if (ev === undefined) {
                omittedSet[k] = typeof defVal === 'string' && !(schema && schema[k] && Array.isArray(schema[k].choices)) ? 'private-or-freeform' : 'invalid';
                sExcl++;
                continue;
            }
            effective[k] = ev;
            sIncl++;
            if (ev !== defVal) nonDefault[k] = ev;
            var sv = lmDiagSafeSettingVal(k, savedObj ? savedObj[k] : undefined, defVal, schema);
            if (sv !== undefined && sv !== ev) savedDiff[k] = sv;
            var h = heldObj && Object.prototype.hasOwnProperty.call(heldObj, k) ? heldObj[k] : undefined;
            if (h && typeof h.owner === 'string' && /^[A-Za-z0-9_.-]{1,32}$/.test(h.owner)) {
                var hf = lmDiagSafeSettingVal(k, h.forced, defVal, schema);
                if (hf !== undefined) {
                    var ho: LmDiagConfigOverride = { owner: h.owner, forced: hf };
                    var hu = lmDiagSafeSettingVal(k, h.user, defVal, schema);
                    if (hu !== undefined) ho.user = hu;
                    if (h.lock === true) ho.lock = true;
                    overridesOut[k] = ho;
                }
            }
        }
        if (!sIncl) return undefined;
        var setSection: LmDiagConfiguration['settings'] = {
            effective: effective,
            coverage: { schemaKeys: sTotal, included: sIncl, excluded: sExcl }
        };
        if (Object.keys(savedDiff).length) setSection.savedDiff = savedDiff;
        if (Object.keys(nonDefault).length) setSection.nonDefault = nonDefault;
        if (Object.keys(overridesOut).length) setSection.overrides = overridesOut;
        if (Object.keys(omittedSet).length) setSection.omitted = omittedSet;
        var capSrc: Record<string, string> = {
            settings: 'live',
            theme: 'unavailable',
            hotkeys: 'unavailable',
            gamepad: 'unavailable',
            hud: 'unavailable',
            mobile: 'unavailable',
            extras: 'stored'
        };
        var config: LmDiagConfiguration = { version: 1, captureSource: capSrc, settings: setSection };
        /* #264 DCE-21: Theme snapshot from LM_THEME_DEFAULTS / LM_THEME_SCHEMA / LMThemeWorkshop.cleanThemeView(defaultSettings) */
        var tDefs = typeof LM_THEME_DEFAULTS !== 'undefined' ? LM_THEME_DEFAULTS as unknown as Record<string, unknown> : null;
        var tLive = typeof defaultSettings !== 'undefined' ? defaultSettings as unknown as Record<string, unknown> : null;
        var tSchema = typeof LM_THEME_SCHEMA !== 'undefined' ? LM_THEME_SCHEMA as unknown as Record<string, unknown> : undefined;
        if (tDefs && tLive) {
            capSrc['theme'] = 'live';
            var tw = window.LMThemeWorkshop;
            var tChosenObj = (tw && typeof tw.cleanThemeView === 'function' ? tw.cleanThemeView(tLive as unknown as LmThemeValues) : tLive) as unknown as Record<string, unknown>;
            var tChosen: Record<string, LmDiagSettingPrimitive> = {};
            var tEffDiff: Record<string, LmDiagSettingPrimitive> = {};
            var tOmit: Record<string, 'private-or-freeform' | 'invalid' | 'unavailable'> = {};
            var tFlags: Record<string, boolean> = {};
            var tTotal = 0, tIncl = 0, tExcl = 0;
            for (var tk in tDefs) {
                if (!Object.prototype.hasOwnProperty.call(tDefs, tk) || !/^[a-zA-Z][a-zA-Z0-9_]{0,47}$/.test(tk)) continue;
                tTotal++;
                var tDefVal = tDefs[tk];
                var tRule = tSchema && Object.prototype.hasOwnProperty.call(tSchema, tk) ? tSchema[tk] : undefined;
                var tc = lmDiagSafeThemeVal(tk, tChosenObj ? tChosenObj[tk] : undefined, tDefVal, tRule);
                if (tc === undefined) {
                    tOmit[tk] = 'private-or-freeform';
                    tExcl++;
                    var rawVal = tChosenObj ? tChosenObj[tk] : undefined;
                    if (typeof rawVal === 'string' && rawVal && rawVal !== tDefVal) {
                        if (tk === 'menuBg') tFlags['hasCustomMenuBg'] = true;
                        else if (tk === 'customBackground') tFlags['hasCustomBackground'] = true;
                        else if (tk === 'customCursor') tFlags['hasCustomCursor'] = true;
                        else if (/^hud.*Image$/.test(tk)) tFlags['hasHudImages'] = true;
                        else if (/^hud.*Title$/.test(tk)) tFlags['hasHudTitles'] = true;
                    }
                    continue;
                }
                tChosen[tk] = tc;
                tIncl++;
                var te = lmDiagSafeThemeVal(tk, tLive[tk], tDefVal, tRule);
                if (te !== undefined && te !== tc) tEffDiff[tk] = te;
            }
            if (tIncl) {
                var thOut: NonNullable<LmDiagConfiguration['theme']> = {
                    coverage: { schemaKeys: tTotal, included: tIncl, excluded: tExcl },
                    chosen: tChosen
                };
                if (Object.keys(tEffDiff).length) thOut.effectiveDiff = tEffDiff;
                if (Object.keys(tOmit).length) thOut.omitted = tOmit;
                if (Object.keys(tFlags).length) thOut.flags = tFlags;
                config.theme = thOut;
            }
        }
        /* #264 DCE-21: Hotkeys (validated key tokens + registered commands only; never typed command strings) */
        if (typeof hotkeys !== 'undefined' && hotkeys && typeof hotkeys === 'object') {
            capSrc['hotkeys'] = 'live';
            var hkCmds = typeof hotkeysCommand !== 'undefined' && hotkeysCommand ? hotkeysCommand as unknown as Record<string, unknown> : null;
            var hkBindings: Record<string, string> = {};
            var hkKnown = hkCmds ? Object.keys(hkCmds) : [];
            var boundByCmd: Record<string, boolean> = {};
            var hkKeys = Object.keys(hotkeys);
            for (var hi = 0; hi < hkKeys.length && hi < 200; hi++) {
                var keyTok = hkKeys[hi]!;
                var cmdId = (hotkeys as Record<string, unknown>)[keyTok];
                if (typeof cmdId !== 'string' || !/^[A-Za-z0-9_-]{1,48}$/.test(cmdId)) continue;
                if (hkCmds && !Object.prototype.hasOwnProperty.call(hkCmds, cmdId) && cmdId.indexOf('spec-') !== 0) continue;
                var cleanKey = /^spec-/.test(keyTok) ? (typeof cmdId === 'string' && /^[A-Za-z0-9 _+.*\/-]{1,24}$/.test(cmdId) ? cmdId : '') : (/^[A-Za-z0-9 _+.*\/-]{1,24}$/.test(keyTok) ? keyTok : '');
                if (!cleanKey) continue;
                if (keyTok.indexOf('spec-') === 0) {
                    hkBindings[keyTok] = cleanKey;
                } else {
                    hkBindings[cmdId] = cleanKey;
                    boundByCmd[cmdId] = true;
                }
            }
            var hkUnbound: string[] = [];
            for (var ki = 0; ki < hkKnown.length && hkUnbound.length < 60; ki++) {
                var kc = hkKnown[ki]!;
                if (/^[A-Za-z0-9_-]{1,48}$/.test(kc) && !boundByCmd[kc]) hkUnbound.push(kc);
            }
            var hkOut: NonNullable<LmDiagConfiguration['hotkeys']> = { bindings: hkBindings, knownCount: hkKnown.length };
            if (hkUnbound.length) hkOut.unbound = hkUnbound;
            config.hotkeys = hkOut;
        }
        var stCfg = lmDiagStoreGet();
        /* #264 DCE-21: Gamepad mapping (live owner if loaded, else validated stored copy without forced init) */
        var padRaw: unknown = window.LMGamepad && typeof window.LMGamepad.getMap === 'function' ? window.LMGamepad.getMap() : null;
        if (padRaw) capSrc['gamepad'] = 'live';
        else {
            var storedPad = lmDiagParseJson(stCfg ? stCfg.getItem('lmGamepad') : null) as { map?: unknown } | null;
            if (storedPad && storedPad.map && typeof storedPad.map === 'object') { padRaw = storedPad.map; capSrc['gamepad'] = 'stored'; }
        }
        if (padRaw && typeof padRaw === 'object' && !Array.isArray(padRaw)) {
            var padOut: Record<string, string> = {};
            for (var pb in padRaw as Record<string, unknown>) {
                if (!/^\d{1,2}$/.test(pb)) continue;
                var pa = (padRaw as Record<string, unknown>)[pb];
                if (typeof pa === 'string' && /^(?:none|menu|hk-[A-Za-z0-9_-]{1,40}|split|feed|doubleSplit|split16|multiboxSwap|respawn)$/.test(pa)) {
                    padOut[pb] = pa;
                }
            }
            if (Object.keys(padOut).length) config.gamepad = padOut;
        }
        /* #264 DCE-21: HUD layout geometry & prefs (no private layout names) */
        var hudStore = lmDiagParseJson(stCfg ? stCfg.getItem('lmHudLayouts') : null) as { active?: unknown; list?: unknown[]; prefs?: { snap?: unknown; grid?: unknown } } | null;
        if (hudStore && Array.isArray(hudStore.list)) {
            capSrc['hud'] = window.LMHudEditor ? 'live' : 'stored';
            var actName = typeof hudStore.active === 'string' ? hudStore.active : '';
            var hudOut: NonNullable<LmDiagConfiguration['hud']> = { hasActiveLayout: !!actName, layoutCount: Math.min(20, hudStore.list.length) };
            if (hudStore.prefs && typeof hudStore.prefs === 'object') {
                hudOut.prefs = {};
                if (typeof hudStore.prefs.snap === 'boolean') hudOut.prefs.snap = hudStore.prefs.snap;
                if (typeof hudStore.prefs.grid === 'number' && Number.isFinite(hudStore.prefs.grid)) hudOut.prefs.grid = Math.max(0, Math.min(64, Math.round(hudStore.prefs.grid)));
            }
            if (actName) {
                for (var li = 0; li < hudStore.list.length; li++) {
                    var le = hudStore.list[li] as { name?: unknown; c?: Record<string, unknown> } | null;
                    if (le && le.name === actName && le.c && typeof le.c === 'object') {
                        var boxes: NonNullable<NonNullable<LmDiagConfiguration['hud']>['boxes']> = {};
                        for (var bk in le.c) {
                            if (!/^[a-zA-Z][a-zA-Z0-9]{0,24}$/.test(bk)) continue;
                            var bv = le.c[bk] as Record<string, unknown> | null;
                            if (!bv || typeof bv !== 'object') continue;
                            var bo: { h?: string; x?: number; v?: string; y?: number; s?: number; lock?: boolean; hide?: boolean } = {};
                            if (bv['h'] === 'l' || bv['h'] === 'r' || bv['h'] === 'c') bo.h = bv['h'];
                            if (typeof bv['x'] === 'number' && Number.isFinite(bv['x'])) bo.x = Math.max(-10000, Math.min(10000, Math.round(bv['x'])));
                            if (bv['v'] === 't' || bv['v'] === 'b' || bv['v'] === 'c') bo.v = bv['v'];
                            if (typeof bv['y'] === 'number' && Number.isFinite(bv['y'])) bo.y = Math.max(-10000, Math.min(10000, Math.round(bv['y'])));
                            if (typeof bv['s'] === 'number' && Number.isFinite(bv['s']) && bv['s'] >= 0.1 && bv['s'] <= 5) bo.s = Math.round(bv['s'] * 1000) / 1000;
                            if (bv['lock'] === true) bo.lock = true;
                            if (bv['hide'] === true) bo.hide = true;
                            if (Object.keys(bo).length) boxes[bk] = bo;
                        }
                        if (Object.keys(boxes).length) hudOut.boxes = boxes;
                        break;
                    }
                }
            }
            config.hud = hudOut;
        }
        /* #264 DCE-21: Mobile prefs & current touch geometry (no named layout strings) */
        var mPrefs = lmDiagParseJson(stCfg ? stCfg.getItem('lm-mobile-prefs') : null) as Record<string, unknown> | null;
        var mLay = lmDiagParseJson(stCfg ? stCfg.getItem('lm-mobile-layouts') : null) as { current?: { landscape?: { controls?: Record<string, unknown> }; portrait?: { controls?: Record<string, unknown> } }; named?: Record<string, unknown> } | null;
        if (mPrefs || mLay) {
            capSrc['mobile'] = 'stored';
            var mobOut: NonNullable<LmDiagConfiguration['mobile']> = {};
            if (mPrefs && typeof mPrefs === 'object' && !Array.isArray(mPrefs)) {
                var mp: Record<string, LmDiagSettingPrimitive> = {};
                for (var pk in mPrefs) {
                    if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(pk)) continue;
                    var pv = mPrefs[pk];
                    if (typeof pv === 'boolean' || (typeof pv === 'number' && Number.isFinite(pv)) || (typeof pv === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(pv))) mp[pk] = pv;
                }
                if (Object.keys(mp).length) mobOut.prefs = mp;
            }
            if (mLay && typeof mLay === 'object') {
                if (mLay.named && typeof mLay.named === 'object' && !Array.isArray(mLay.named)) mobOut.namedCount = Math.min(20, Object.keys(mLay.named).length);
                var curOri = mLay.current && (mLay.current.landscape || mLay.current.portrait);
                if (curOri && curOri.controls && typeof curOri.controls === 'object') {
                    var mc: NonNullable<NonNullable<LmDiagConfiguration['mobile']>['currentControls']> = {};
                    for (var cid in curOri.controls) {
                        if (!/^[a-zA-Z0-9]{1,20}$/.test(cid)) continue;
                        var ce = curOri.controls[cid] as Record<string, unknown> | null;
                        if (ce && typeof ce['cx'] === 'number' && Number.isFinite(ce['cx']) && typeof ce['cy'] === 'number' && Number.isFinite(ce['cy'])) {
                            var ctrlObj: { cx: number; cy: number; w?: number; h?: number } = { cx: Math.round(ce['cx'] * 1000) / 1000, cy: Math.round(ce['cy'] * 1000) / 1000 };
                            if (typeof ce['w'] === 'number' && Number.isFinite(ce['w'])) ctrlObj.w = Math.round(ce['w'] * 1000) / 1000;
                            if (typeof ce['h'] === 'number' && Number.isFinite(ce['h'])) ctrlObj.h = Math.round(ce['h'] * 1000) / 1000;
                            mc[cid] = ctrlObj;
                        }
                    }
                    if (Object.keys(mc).length) mobOut.currentControls = mc;
                }
            }
            if (Object.keys(mobOut).length) config.mobile = mobOut;
        }
        /* #264 DCE-21: Other feature preferences (strict scalar/enum projection; zero watch names, replay ghosts, prefixes, or skins) */
        var extOut: NonNullable<LmDiagConfiguration['extras']> = {};
        var langRaw = stCfg ? stCfg.getItem('lang') : null;
        if (langRaw && /^(?:default|[A-Za-z]{2,3}(?:-[A-Za-z]{2,4})?)$/.test(langRaw)) extOut['lang'] = langRaw;
        var spfxRaw = stCfg ? stCfg.getItem('isActualUsingSpecialEffectsSkin') : null;
        if (spfxRaw && /^[A-Za-z0-9_]{1,32}(?:;[A-Za-z0-9_]{1,32})?$/.test(spfxRaw)) extOut['specialEffect'] = spfxRaw;
        var radRaw = lmDiagParseJson(stCfg ? stCfg.getItem('lmRadialMenu') : null) as { items?: unknown[] } | null;
        if (radRaw && Array.isArray(radRaw.items)) {
            var radItems = radRaw.items.filter(function (x): x is string { return typeof x === 'string' && /^hk-[A-Za-z0-9_-]{1,40}$/.test(x); }).slice(0, 16);
            if (radItems.length) extOut['radialMenu'] = radItems;
        }
        var notifRaw = lmDiagParseJson(stCfg ? stCfg.getItem('lmNotificationPrefs') : null) as { muted?: Record<string, unknown> } | null;
        if (notifRaw && notifRaw.muted && typeof notifRaw.muted === 'object') {
            var mutedList = Object.keys(notifRaw.muted).filter(function (k) { return /^[a-zA-Z0-9_-]{1,24}$/.test(k) && !!notifRaw!.muted![k]; }).slice(0, 20);
            if (mutedList.length) extOut['mutedNotifications'] = mutedList;
        }
        var slotsRaw = lmDiagParseJson(stCfg ? stCfg.getItem('lmMbProfileSlots') : null) as { slots?: unknown[] } | null;
        if (slotsRaw && Array.isArray(slotsRaw.slots)) {
            extOut['mbProfileSlots'] = slotsRaw.slots.slice(0, 6).map(function (x) { return typeof x === 'number' && x >= 0 && x < 1000 && Math.floor(x) === x ? x : null; });
        }
        var pCfg = lmDiagParseJson(stCfg ? stCfg.getItem('lmPracticeCfg') : null) as Record<string, unknown> | null;
        if (pCfg && typeof pCfg === 'object' && !Array.isArray(pCfg)) {
            var pSafe: Record<string, LmDiagSettingPrimitive> = {};
            for (var pk2 in pCfg) {
                if (!/^[a-zA-Z0-9_-]{1,24}$/.test(pk2)) continue;
                var pv2 = pCfg[pk2];
                if (typeof pv2 === 'boolean' || (typeof pv2 === 'number' && Number.isFinite(pv2))) pSafe[pk2] = pv2;
            }
            if (Object.keys(pSafe).length) extOut['practiceCfg'] = pSafe;
        }
        var twRaw = lmDiagParseJson(stCfg ? stCfg.getItem('lmThemeWorkshop') : null) as { themes?: unknown[] } | null;
        if (twRaw && Array.isArray(twRaw.themes)) extOut['themeWorkshopPresetCount'] = Math.min(100, twRaw.themes.length);
        if ((stCfg ? stCfg.getItem('lmPresetUndo') : null) !== null) extOut['hasPresetUndo'] = true;
        if (Object.keys(extOut).length) config.extras = extOut;
        var hash = lmDiagConfigDigest(JSON.stringify(config));
        if (_lmDiagCfgCache && _lmDiagCfgCache.hash === hash) return _lmDiagCfgCache;
        return (_lmDiagCfgCache = { hash: hash, config: config });
    } catch (e) { return undefined; }
}
function lmDiagSettingsSnapshot(): LmDiagSettingsSnapshot | undefined {
    var built = lmBuildDiagnosticConfiguration();
    if (!built) return undefined;
    var s = built.config.settings;
    var out: LmDiagSettingsSnapshot = { effective: s.effective };
    if (s.savedDiff) out.savedDiff = s.savedDiff;
    if (s.nonDefault) out.nonDefault = s.nonDefault;
    return out;
}
function lmDiagBuildString(): string {
    var v = window.OgVer;
    if (typeof v === 'number' && Number.isFinite(v)) {
        return Math.round(v * 1000) === Math.round(v * 100) * 10 ? v.toFixed(3) : String(v);
    }
    return String(v || '');
}
function lmDiagBuild(): LmDiagBatch | null {
    var st = lmDiagState, store = window._lmErrorGroups;
    var build = lmDiagBuildString();
    if (!store || !/^\d{1,2}\.\d{1,4}(\.\d{1,4})?$/.test(build)) return null;
    lmDiagBootNote();
    var rank = function (g: LmErrorGroup): number { return g.cls === 'first' ? 0 : g.cls === 'code' ? 1 : 2; };
    var parts: LmDiagBatch['parts'] = [];
    for (var i = 0; i < store.list.length; i++) {
        var g = store.list[i];
        if (!g || !lmDiagCategory(g)) continue;
        var d = g.n - (g.sent || 0);
        /* #264 DCE-R02 / DCE-13 / DCE-R06 / DCE-R07: allocate counts across distinct samples, evidence-free hits, overflow shapes, then primary */
        var others: LmDiagBatch['parts'] = [];
        for (var a = 0; g.alt && a < g.alt.length && d > 0; a++) {
            var smp = g.alt[a], sd = smp ? Math.min(d, smp.n - smp.sent) : 0;
            if (smp && sd > 0) { others.push({ g: g, n: sd, alt: smp }); d -= sd; }
        }
        var nd = Math.min(d, Math.max(0, (g.noEv || 0) - (g.noEvSent || 0)));
        if (nd > 0) { others.push({ g: g, n: nd, noEv: true }); d -= nd; }
        var od = Math.min(d, Math.max(0, (g.evOther || 0) - (g.evOtherSent || 0)));
        if (od > 0) { others.push({ g: g, n: od, evOther: true }); d -= od; }
        if (d > 0) parts.push({ g: g, n: d });
        for (var o = 0; o < others.length; o++) { var op = others[o]; if (op) parts.push(op); }
    }
    parts.sort(function (a, b) { return rank(a.g) - rank(b.g); });
    parts = parts.slice(0, 50);
    var dropped = Math.max(0, Math.min(1000000, store.dropped - st.droppedSent));
    /* #264 DCE-R01: groups dropped while every kept one is settled still go (a batch of the dropped count alone) */
    var healthNow = st.schemaCap === 1 || st.schemaCap === 2 ? null : lmDiagHealthDelta();
    if (!parts.length && !dropped && !(healthNow && healthNow.counts)) return null;
    if (!st.session) st.session = lmDiagRandom(16);
    var id = lmDiagRandom(24), env = lmDiagEnv();
    lmDiagHealth.built = healthNow ? { id: id, snap: healthNow.snap } : null;
    var wireVer = st.schemaCap === 1 ? 1 : st.schemaCap === 2 ? 2 : 3;
    /* A batch configuration belongs to its retained sample, not the current
     * settings at flush time or an unrelated sample in the batch. */
    var configOf = function (pt: LmDiagBatch['parts'][number]): LmDiagConfiguration | undefined {
        if (pt.noEv || pt.evOther) return undefined;
        return pt.alt ? pt.alt.configuration : pt.g.configuration;
    };
    var capturedCfg = wireVer >= 2 && parts[0] ? configOf(parts[0]) : undefined;
    if (wireVer >= 2) parts = parts.filter(function (pt) { return configOf(pt) === capturedCfg; });
    var cfgPair = capturedCfg ? { hash: lmDiagConfigDigest(JSON.stringify(capturedCfg)), config: capturedCfg } : undefined;
    var settingsSnap: LmDiagSettingsSnapshot | undefined = wireVer === 2 && cfgPair ? {
        effective: cfgPair.config.settings.effective,
        ...(cfgPair.config.settings.savedDiff ? { savedDiff: cfgPair.config.settings.savedDiff } : {}),
        ...(cfgPair.config.settings.nonDefault ? { nonDefault: cfgPair.config.settings.nonDefault } : {})
    } : undefined;
    var encodeBatch = function (incList: unknown[], cfgObj?: LmDiagConfiguration, cfgHash?: string, setLegacy?: LmDiagSettingsSnapshot): string {
        var payload: Record<string, unknown> = { v: wireVer, batchId: id, session: st.session, build: build, env: env, incidents: incList, dropped: dropped };
        if (wireVer >= 3) {
            /* Every executed core bundle must carry the same generated build
             * stamp. Mixed or legacy cached bundles are deliberately unverified. */
            var ids = window as unknown as { _lmCoreBundleRan?: Record<string, boolean>; _lmDiagBundleRevision?: Record<string, string> };
            var ran = ids._lmCoreBundleRan, stamps = ids._lmDiagBundleRevision;
            if (ran && stamps) {
                var names = Object.keys(ran).filter(function (k) { return ran![k] === true; });
                var rev = names.length ? stamps[names[0]!] : '';
                var expected = Object.keys(LM_DIAG_RESOURCE_ASSETS).filter(function (k) { return /^asset-core-\d+$/.test(k); }).map(function (k) { return k.slice(6) + '.js'; });
                if (rev && /^[0-9a-f]{64}$/.test(rev) && names.length === expected.length &&
                    expected.every(function (k) { return ran![k] === true && stamps![k] === rev; })) payload['revision'] = rev;
            }
            if (cfgHash) payload['configHash'] = cfgHash;
            if (cfgObj) payload['configuration'] = cfgObj;
            if (healthNow && Object.keys(healthNow.wire).length) payload['health'] = healthNow.wire;
        } else if (wireVer === 2 && setLegacy) {
            payload['settings'] = setLegacy;
        }
        return JSON.stringify(payload);
    };
    for (; ;) {
        var incidents = lmErrorWireOf(parts, wireVer);
        var body = wireVer >= 3
            ? encodeBatch(incidents, cfgPair ? cfgPair.config : undefined, cfgPair ? cfgPair.hash : undefined)
            : encodeBatch(incidents, undefined, undefined, settingsSnap);
        if (body.length <= LM_DIAG_MAX_BYTES) {
            return { id: id, body: body, parts: parts, dropped: dropped, ...(cfgPair ? { configHash: cfgPair.hash, configuration: cfgPair.config } : {}) };
        }
        if (wireVer >= 3 && cfgPair) {
            /* #264 DCE-21: keep /report <= 16 KiB by referencing configHash (uploaded once via bounded /diag/v1/config) */
            var hashOnlyBody = encodeBatch(incidents, undefined, cfgPair.hash);
            if (hashOnlyBody.length <= LM_DIAG_MAX_BYTES) {
                return { id: id, body: hashOnlyBody, parts: parts, dropped: dropped, configHash: cfgPair.hash, configuration: cfgPair.config };
            }
        }
        if (parts.length <= 1) {
            if (wireVer === 2 && settingsSnap && (settingsSnap.nonDefault || settingsSnap.savedDiff)) {
                var slimSettings: LmDiagSettingsSnapshot = { effective: {} };
                if (settingsSnap.nonDefault) slimSettings.nonDefault = settingsSnap.nonDefault;
                if (settingsSnap.savedDiff) slimSettings.savedDiff = settingsSnap.savedDiff;
                body = encodeBatch(incidents, undefined, undefined, slimSettings);
                if (body.length <= LM_DIAG_MAX_BYTES) return { id: id, body: body, parts: parts, dropped: dropped };
            }
            if (wireVer === 2 && settingsSnap) {
                body = encodeBatch(incidents, undefined, undefined, undefined);
                if (body.length <= LM_DIAG_MAX_BYTES) return { id: id, body: body, parts: parts, dropped: dropped };
            }
            if (incidents[0]) {
                /* Do not discard every diagnostic field at once. For a rare oversized
                 * single incident, remove only as much as the wire cap requires.
                 * Exception stacks are the strongest code-location evidence, freeze
                 * measurements are the strongest stall evidence, and a connection
                 * state's phase/guard is more useful than its detection-site stack.
                 * The registered typed event and safe episode evidence always remain. */
                var slim = incidents[0] as Record<string, unknown>;
                var isPerf = slim['src'] === 'perf.long-task' || slim['src'] === 'world.stall';
                var sample = slim['stackSample'] as { kind?: string } | undefined;
                var hasThrow = !!sample && sample.kind === 'caught-exception';
                var trimOrder = isPerf
                    ? ['stackSample', 'ops', 'decision', 'state', 'freezeSummary']
                    : hasThrow
                        ? ['freezeSummary', 'ops', 'decision', 'state', 'stackSample']
                        : ['freezeSummary', 'stackSample', 'ops', 'decision', 'state'];
                for (var ti = 0; ti < trimOrder.length && body.length > LM_DIAG_MAX_BYTES; ti++) {
                    var tk = trimOrder[ti]!;
                    if (tk === 'state' && slim['state'] && typeof slim['state'] === 'object') {
                        /* State DTO fields are individually validated by the receiver.
                         * Drop redundant configuration first, preserving the affected
                         * owner's lifecycle, socket state and last world age when possible.
                         * Copy first: the wire must not mutate the retained local sample. */
                        var stateSlim = Object.assign({}, slim['state']) as Record<string, unknown>;
                        slim['state'] = stateSlim;
                        var stateDrop = ['cfgChat', 'cfgHighDpi', 'cfgPhysics', 'cfgWebgl2', 'cfgRender',
                            'cfgMbAutoResp', 'cfgAutoResp', 'mbUnitsB', 'fullMap', 'ren', 'cellsB', 'ownCellsB', 'vis', 'mode'];
                        for (var si = 0; si < stateDrop.length && body.length > LM_DIAG_MAX_BYTES; si++) {
                            delete stateSlim[stateDrop[si]!];
                            body = encodeBatch([slim], undefined, wireVer >= 3 && cfgPair ? cfgPair.hash : undefined, undefined);
                        }
                        if (body.length <= LM_DIAG_MAX_BYTES) break;
                    }
                    delete slim[tk];
                    body = encodeBatch([slim], undefined, wireVer >= 3 && cfgPair ? cfgPair.hash : undefined, undefined);
                }
            }
            if (body.length > LM_DIAG_MAX_BYTES) return null;
            return { id: id, body: body, parts: parts, dropped: dropped, ...(wireVer >= 3 && cfgPair ? { configHash: cfgPair.hash, configuration: cfgPair.config } : {}) };
        }
        parts.pop();
    }
}
/* the counts of a batch are done (delivered, refused or given up): they are never sent again */
function lmDiagSettle(b: LmDiagBatch): void {
    for (var i = 0; i < b.parts.length; i++) {
        var p = b.parts[i];
        if (!p) continue;
        p.g.sent = (p.g.sent || 0) + p.n;
        if (p.alt) p.alt.sent += p.n;
        if (p.noEv) p.g.noEvSent = (p.g.noEvSent || 0) + p.n;
        if (p.evOther) p.g.evOtherSent = (p.g.evOtherSent || 0) + p.n;
    }
    lmDiagState.droppedSent += b.dropped;
    var hb = lmDiagHealth.built;
    if (hb && hb.id === b.id) { lmDiagHealth.sent = hb.snap; lmDiagHealth.built = null; }
    lmDiagState.pending = null;
    lmDiagState.tries = 0;
}
function lmDiagSchedule(ms: number): void {
    var st = lmDiagState;
    if (!st.on) return;
    var at = Date.now() + Math.max(0, ms);
    if (st.timer !== null && st.timerAt <= at) return;
    if (st.timer !== null) clearTimeout(st.timer);
    var gen = st.gen;
    st.timerAt = at;
    st.timer = setTimeout(function () {
        st.timer = null;
        st.timerAt = 0;
        if (gen !== st.gen) return;
        lmDiagFlush();
        if (st.on && gen === st.gen) lmDiagSchedule(LM_DIAG_INTERVAL_MS);
    }, Math.max(0, ms));
}
/* a new first-party error: the next batch in 5 s, never sooner than a minute after the last one */
function lmDiagSoon(): void {
    var st = lmDiagState;
    if (!st.on) return;
    lmDiagSchedule(Math.max(LM_DIAG_SOON_MS, st.lastAt + LM_DIAG_INTERVAL_MS - Date.now()));
}
function lmDiagFlush(): void {
    var st = lmDiagState;
    if (!st.on || st.ctrl) return;
    /* the setting changed without the switch (an import, a profile): off stops here, before any request */
    if (!lmDiagSettingOn()) { lmDiagStop(); return; }
    /* one batch a minute: a retry keeps its own (backoff) time */
    if (st.tries ? Date.now() < st.retryAt : st.lastAt && Date.now() - st.lastAt < LM_DIAG_INTERVAL_MS) return;
    // Keep the first report prompt. Subsequent low-severity-only batches can wait:
    // critical errors, connection events and other new work still piggyback all counts.
    // Retry an already-built batch unchanged, and never delay dropped-count reports.
    if (!st.pending && st.lastAt && window._lmErrorGroups) {
        var store = window._lmErrorGroups;
        var interval = 0;
        if (store.dropped === st.droppedSent) {
            for (var i = 0; i < store.list.length; i++) {
                var g = store.list[i];
                if (!g || !lmDiagCategory(g) || g.n <= (g.sent || 0)) continue;
                interval = LM_DIAG_INTERVAL_MS;
                break;
            }
        }
        if (!interval && store.dropped === st.droppedSent) interval = LM_DIAG_HEALTH_MS;
        if (interval > LM_DIAG_INTERVAL_MS) {
            // Stable per-session jitter (0–29 seconds) avoids a synchronized retry wave.
            var spread = 0;
            for (var j = 0; j < st.session.length; j++) spread = (spread * 31 + st.session.charCodeAt(j)) % 30;
            var remaining = st.lastAt + interval + spread * 1000 - Date.now();
            if (remaining > 0) { lmDiagSchedule(remaining); return; }
        }
    }
    if (!st.pending) st.pending = lmDiagBuild();
    var b = st.pending;
    if (!b || typeof fetch !== 'function') return;
    var gen = st.gen, ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    st.ctrl = ctrl || { abort: function () { } };
    st.lastAt = Date.now();
    /* DCE-25-A7-02: the deadline owns completion, even if abort or body decoding never settles.
     * done runs once; a late response cannot settle a newer attempt. Retries keep the same batch id. */
    var finished = false;
    var timeout = setTimeout(function () {
        try { if (ctrl) ctrl.abort(); } catch (e) { }
        done(0);
    }, LM_DIAG_TIMEOUT_MS);
    var done = function (status: number, supportedSchema?: number) {
        if (finished) return;
        finished = true;
        clearTimeout(timeout);
        if (gen !== st.gen) return;            /* switched off meanwhile: everything was cleared */
        st.ctrl = null;
        if (!b) return;
        if (status === 202) {
            st.stats.sent++;
            lmDiagSettle(b);
            return;
        }
        /* A rejected field is not an unsupported protocol. Only an explicit
         * lower capability authorizes a downgrade. */
        if (status === 400 && (supportedSchema === 1 || supportedSchema === 2) && supportedSchema < (st.schemaCap || 3)) {
            st.schemaCap = supportedSchema;
            st.pending = null;
            st.tries = 0;
            st.retryAt = 0;
            st.lastAt = 0;
            lmDiagFlush();
            return;
        }
        /* refused by the schema: sending it again cannot help */
        if (status === 400 || status === 413) { st.stats.refused++; lmDiagSettle(b); return; }
        if (++st.tries > LM_DIAG_RETRIES) { st.stats.lost++; lmDiagSettle(b); return; }
        st.stats.retried++;
        /* the same batch id again (the server counts it once): 10, 20, 40 s plus up to half of it at random */
        var wait = 5000 * Math.pow(2, st.tries);
        wait += Math.floor(Math.random() * wait / 2);
        st.retryAt = Date.now() + wait;
        lmDiagSchedule(wait);
    };
    var init: RequestInit = {
        method: 'POST', body: b.body, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', mode: 'cors',
        /* text/plain: a simple request, no preflight; the server reads the body as JSON */
        headers: { 'content-type': 'text/plain' }
    };
    if (ctrl) init.signal = ctrl.signal;
    /* A definite config-only refusal did not ingest the incident batch. Preserve its safe incident
     * evidence and id; remove only the refused optional attachment, once. Never downgrade on a generic 400. */
    var omitConfiguration = function (): boolean {
        if (!b || finished || gen !== st.gen || !st.on) return false;
        try {
            var payload = JSON.parse(b.body) as Record<string, unknown>;
            if (!Object.prototype.hasOwnProperty.call(payload, 'configuration') &&
                !Object.prototype.hasOwnProperty.call(payload, 'configHash') &&
                !Object.prototype.hasOwnProperty.call(payload, 'settings')) return false;
            delete payload['configuration'];
            delete payload['configHash'];
            delete payload['settings'];
            b.body = JSON.stringify(payload);
            delete b.configHash;
            delete b.configuration;
            init.body = b.body;
            st.stats.configOmitted++;
            return true;
        } catch (e) { return false; }
    };
    // The collector validates atomically. Only its explicit bounded invalid-entry indices
    // authorize removal; the other wire records and batch ID remain unchanged.
    var omitInvalidIncidents = function (raw: unknown): boolean {
        if (!b || finished || gen !== st.gen || !st.on || !Array.isArray(raw) || !raw.length || raw.length > 50) return false;
        try {
            var payload = JSON.parse(b.body) as { incidents?: Array<{ n: number }>; dropped?: number };
            var list = payload.incidents;
            if (!Array.isArray(list)) return false;
            var bad = new Set<number>();
            for (var i = 0; i < raw.length; i++) {
                var index = raw[i];
                if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= list.length || bad.has(index)) return false;
                bad.add(index);
            }
            var removed = 0;
            payload.incidents = list.filter(function (inc, index) { if (!bad.has(index)) return true; removed += inc.n; return false; });
            if (!Number.isSafeInteger(removed) || removed < 1) return false;
            payload.dropped = Math.min(1000000, (payload.dropped || 0) + removed);
            b.body = JSON.stringify(payload);
            init.body = b.body;
            st.stats.invalidOmitted += removed;
            return true;
        } catch (e) { return false; }
    };
    var sendReport = function () {
        if (finished || gen !== st.gen || !st.on || !b) return;
        if (!lmDiagSettingOn()) { lmDiagStop(); return; }
        try {
            fetch(LM_DIAG_ENDPOINT, init).then(function (r) {
                if (r.status !== 400 || typeof r.json !== 'function') { done(r.status); return; }
                Promise.resolve().then(function () { return r.json(); }).then(function (raw: unknown) {
                    if (finished || gen !== st.gen) return;
                    var msg = raw as { error?: unknown; supportedSchema?: unknown; reason?: unknown; invalidIncidents?: unknown } | null;
                    if (msg && msg.error === 'invalid report' && (msg.reason === 'configuration' || msg.reason === 'settings') && omitConfiguration()) {
                        sendReport();
                        return;
                    }
                    if (msg && msg.error === 'invalid report' && msg.reason === 'validation' && omitInvalidIncidents(msg.invalidIncidents)) {
                        sendReport();
                        return;
                    }
                    var cap = msg && msg.error === 'unsupported schema' ? msg.supportedSchema : undefined;
                    done(r.status, typeof cap === 'number' ? cap : undefined);
                }, function () { done(r.status); });
            }, function () { done(0); });
        } catch (e) { done(0); }
    };
    /* Hash-only reports must not be accepted before their configuration is
     * stored. Use the same request slot, timeout and cancellation generation. */
    if (st.schemaCap === 3 && b.configHash && b.configuration && b.body.indexOf('"configuration":') < 0 && !_lmDiagSentConfigs[b.configHash]) {
        var cfgHash = b.configHash;
        var cfgPayload = JSON.stringify({ v: 3, session: st.session, build: lmDiagBuildString(), configHash: cfgHash, configuration: b.configuration });
        if (cfgPayload.length > 32000) {
            if (omitConfiguration()) sendReport(); else done(413);
            return;
        }
        try {
            fetch(LM_DIAG_CONFIG_ENDPOINT, { ...init, body: cfgPayload }).then(function (r) {
                if (finished || gen !== st.gen || !st.on) return;
                if (r.status !== 202) {
                    if ((r.status === 400 || r.status === 413) && omitConfiguration()) sendReport();
                    else done(r.status);
                    return;
                }
                if (Object.keys(_lmDiagSentConfigs).length >= 64) {
                    for (var dk in _lmDiagSentConfigs) delete _lmDiagSentConfigs[dk];
                }
                _lmDiagSentConfigs[cfgHash] = 1;
                sendReport();
            }, function () { done(0); });
        } catch (eCfg) { done(0); }
    } else sendReport();
}
/* long main-thread tasks (100 ms or more, plus repeated 50-99 ms short-freeze bursts, visible page) while on;
 * uses PerformanceObserver only — nothing measured per frame; optional bounded read of freeze.report() when already active */
var lmDiagShortBurst = { start: 0, count: 0, maxMs: 0, maxStart: 0 };
var lmPendingLoafTargets: Array<{ t0: number; t1: number; key: string; at: number }> = [];
/* #323 Routine freezes (under 500 ms: 50-99 ms bursts, 100-249 ms, 250-499 ms) and ordinary world stalls are part of
 * normal play: they are counted in a few integers sent inside the next batch (the "health" field, with the visible
 * time they happened in), never as incidents, and without the profiler scans, settings snapshots and stack work an
 * incident needs. Freezes of 500 ms and more, major stalls, stalls with a measured cause and the stall that makes
 * ten in one session stay incidents. */
var LM_DIAG_STALL_REPEAT = 10;
var lmDiagHealth: LmDiagHealth = { f50: 0, f100: 0, f250: 0, stPlaying: 0, stIdle: 0, visMs: 0, visAt: 0, stalls: 0, sent: { f50: 0, f100: 0, f250: 0, stPlaying: 0, stIdle: 0, visMs: 0 }, built: null };
function lmDiagHealthTick(): void {
    var h = lmDiagHealth, now = Date.now();
    if (h.visAt) h.visMs += Math.max(0, now - h.visAt);
    h.visAt = lmDiagState.on && typeof document !== 'undefined' && document.visibilityState === 'visible' ? now : 0;
}
function lmDiagHealthReset(): void {
    var h = lmDiagHealth;
    h.f50 = h.f100 = h.f250 = h.stPlaying = h.stIdle = h.visMs = h.stalls = 0;
    h.sent = { f50: 0, f100: 0, f250: 0, stPlaying: 0, stIdle: 0, visMs: 0 };
    h.built = null;
    h.visAt = 0;
}
/* what is new since the last delivered batch (counts: a count changed, so a batch is worth sending; the visible time
 * only rides along); the totals it covers settle with the batch */
function lmDiagHealthDelta(): { wire: Record<string, number>; snap: LmDiagHealth['sent']; counts: boolean } {
    var h = lmDiagHealth;
    lmDiagHealthTick();
    var snap = { f50: h.f50, f100: h.f100, f250: h.f250, stPlaying: h.stPlaying, stIdle: h.stIdle, visMs: h.visMs };
    var wire: Record<string, number> = {}, any = false;
    var keys: Array<'f50' | 'f100' | 'f250' | 'stPlaying' | 'stIdle'> = ['f50', 'f100', 'f250', 'stPlaying', 'stIdle'];
    for (var i = 0; i < keys.length; i++) {
        var k = keys[i]!, d = Math.min(100000, snap[k] - h.sent[k]);
        if (d > 0) { wire[k] = d; any = true; }
    }
    var vis = Math.min(86400, Math.floor((snap.visMs - h.sent.visMs) / 1000));
    if (vis > 0) wire['visSec'] = vis;
    /* only the whole seconds sent settle: the remainder rides with the next batch */
    snap.visMs = h.sent.visMs + Math.max(0, vis) * 1000;
    return { wire: wire, snap: snap, counts: any };
}
function lmDiagRoutineCountOnly(why: string, code = 'perf.long-task'): boolean {
    if (!lmDiagState.on) return false;
    var h = lmDiagHealth;
    if (code === 'perf.long-task') {
        if (why === 'repeated-50ms') h.f50++;
        else if (why === 'over-100ms') h.f100++;
        else if (why === 'over-250ms') h.f250++;
        else return false;
        return true;
    }
    if (code !== 'world.stall' || (why !== 'playing' && why !== 'idle')) return false;
    /* a session with this many ordinary stalls has a connection or machine problem: that one is an incident */
    if (++h.stalls === LM_DIAG_STALL_REPEAT) return false;
    if (why === 'playing') h.stPlaying++; else h.stIdle++;
    return true;
}
function lmDiagMeasuredTask(start: number, ms: number): LmDiagOrigin | undefined {
    try {
        var fz = window.clientProfiler && window.clientProfiler.freeze;
        var summary = fz && (fz.on || fz.diagnosticOnly) && fz.summarizeInterval ? fz.summarizeInterval(start, start + ms) : null;
        return summary ? { freeze: summary } : undefined;
    } catch (e) { return undefined; }
}
function lmDiagPerfSnap(ms: number, entry?: PerformanceEntry, summary?: LmDiagFreezeSummary | null): LmDiagEvidenceMap {
    var lm = window.legendmod as unknown as { play?: unknown; isSocketOpen?: () => boolean; serverType?: unknown; ws?: unknown; integrity?: unknown; playerCells?: unknown[] } | undefined;
    var ev: LmDiagEvidenceMap = {
        kind: 'long-task',
        ms: Math.max(0, Math.min(300000, Math.round(ms))),
        state: lm && lm.play ? 'playing' : lm && typeof lm.isSocketOpen === 'function' && lm.isSocketOpen() ? 'menu' : 'offline',
        vis: typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 'hidden' : 'visible',
        ren: lmDiagRenderer(),
        fz: 'off',
        gameMode: lmDiagGameMode(lm),
        role: window.lmSpecMode === 'full' ? 'fullmap' : (window.multiboxPlayerEnabled != null ? 'unit' : lm && !lm.play && (lm as { isSpectateEnabled?: unknown }).isSpectateEnabled === true ? 'spectator' : 'main')
    };
    if (lm && (lm.serverType || lm.ws || lm.integrity)) {
        ev['server'] = lmDiagServerFamily(lm);
    }
    if (lm && Array.isArray(lm.playerCells)) ev['ownCells'] = Math.max(0, Math.min(99, lm.playerCells.length));
    if (Array.isArray(window.spects)) {
        var mbN = 0;
        for (var si = 0; si < window.spects.length; si++) if (window.spects[si] && window.spects[si]!.player) mbN++;
        ev['mbUnits'] = Math.max(0, Math.min(99, mbN));
    }
    try {
        var attrList = entry ? (entry as unknown as { attribution?: Array<{ name?: string; containerType?: string; containerSrc?: string }> }).attribution : null;
        if (Array.isArray(attrList) && attrList[0]) {
            var a0 = attrList[0];
            var an = String(a0.name || '');
            ev['ltAttr'] = (an === 'self' || an === 'same-origin' || an === 'multiple' || an === 'unknown') ? an : an.indexOf('cross-origin') >= 0 ? 'cross-origin' : 'unknown';
            var ct = String(a0.containerType || '');
            ev['ltContainer'] = (ct === 'window' || ct === 'iframe' || ct === 'embed' || ct === 'object') ? ct : 'unknown';
            ev['ltSource'] = a0.containerSrc ? lmDiagHostClass(a0.containerSrc) : 'na';
        } else {
            ev['ltAttr'] = 'na'; ev['ltContainer'] = 'na'; ev['ltSource'] = 'na';
        }
    } catch (_eAttr) { }
    try {
        var topLoaf = summary && Array.isArray(summary.loafScripts) && summary.loafScripts[0] ? summary.loafScripts[0] : null;
        if (topLoaf) {
            ev['loafHost'] = topLoaf.hostClass;
            ev['loafType'] = topLoaf.invokerType;
            if (typeof topLoaf.styleMs === 'number' && Number.isFinite(topLoaf.styleMs)) ev['loafStyleMs'] = Math.max(0, Math.min(300000, Math.round(topLoaf.styleMs)));
        }
    } catch (eLoEv) { }
    try {
        var fz = window.clientProfiler && window.clientProfiler.freeze;
        if (fz && (fz.on || fz.diagnosticOnly)) ev['fz'] = 'on';
        if (fz && fz.on) {
            var rep = fz.report();
            if (rep && Array.isArray(rep.incidents)) {
                ev['fzStalls'] = Math.max(0, Math.min(99, rep.incidents.length));
                var fmax = 0;
                for (var fi = 0; fi < rep.incidents.length; fi++) {
                    var inc = rep.incidents[fi];
                    if (inc && typeof inc.stallMs === 'number' && inc.stallMs > fmax) fmax = inc.stallMs;
                }
                if (fmax > 0) ev['fzMaxMs'] = Math.max(0, Math.min(300000, Math.round(fmax)));
            }
        }
    } catch (eFz) { }
    return ev;
}
function lmDiagPatchPendingLoaf(rec: { t0: number; t1: number; scripts: LmDiagLoafScript[] }): void {
    if (!lmDiagState.on || !rec || !Array.isArray(rec.scripts) || !rec.scripts.length) return;
    var store = window._lmErrorGroups;
    if (!store || !store.byKey) return;
    var topLoaf = rec.scripts[0]!;
    var kept: typeof lmPendingLoafTargets = [];
    for (var pi = 0; pi < lmPendingLoafTargets.length; pi++) {
        var item = lmPendingLoafTargets[pi]!;
        if (rec.t0 <= item.t1 + 40 && rec.t1 >= item.t0 - 40) {
            var g = store.byKey[item.key];
            if (g && (!g.sent || g.sent < g.n)) {
                if (g.freezeSummary && !g.freezeSummary.loafScripts) g.freezeSummary.loafScripts = rec.scripts;
                if (g.alt && g.alt.length) {
                    var lastAlt = g.alt[g.alt.length - 1];
                    if (lastAlt && lastAlt.sent === 0 && lastAlt.freezeSummary && !lastAlt.freezeSummary.loafScripts) lastAlt.freezeSummary.loafScripts = rec.scripts;
                }
                if (g.ev && !g.ev['loafHost'] && !g.sent && !g.alt) {
                    g.ev['loafHost'] = topLoaf.hostClass;
                    g.ev['loafType'] = topLoaf.invokerType;
                    if (typeof topLoaf.styleMs === 'number' && Number.isFinite(topLoaf.styleMs)) g.ev['loafStyleMs'] = Math.max(0, Math.min(300000, Math.round(topLoaf.styleMs)));
                }
                continue;
            }
        }
        if (Date.now() - item.at < 15000) kept.push(item);
    }
    lmPendingLoafTargets = kept.slice(-8);
}
function lmDiagLongTasks(on: boolean): void {
    var st = lmDiagState;
    if (!on) {
        lmDiagShortBurst.start = 0; lmDiagShortBurst.count = 0; lmDiagShortBurst.maxMs = 0; lmDiagShortBurst.maxStart = 0;
        lmPendingLoafTargets = [];
        if (st.longTasks) { try { st.longTasks.disconnect(); } catch (e) { } st.longTasks = null; }
        return;
    }
    if (st.longTasks || typeof PerformanceObserver !== 'function') return;
    try {
        var types = PerformanceObserver.supportedEntryTypes || [];
        if (types.indexOf('longtask') < 0) return;
        var observerGen = st.gen;
        var enabledAt = typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : 0;
        var obs = new PerformanceObserver(function (list) {
            /* DCE-25-A7-05: ignore queued callbacks of a retired consent generation/observer. */
            if (!st.on || st.gen !== observerGen || st.longTasks !== obs) return;
            if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
            var es = list.getEntries();
            /* #264 DCE-03 / DCE-R03: >=100 ms long tasks AND >=3 short 50-99 ms stalls within 10 s */
            for (var i = 0; i < es.length; i++) {
                var en = es[i], ms = en ? en.duration : 0;
                if (!en || !Number.isFinite(en.startTime) || en.startTime < enabledAt || !Number.isFinite(ms)) continue;
                if (ms >= 100) {
                    var ltWhy = ms >= 1000 ? 'over-1s' : ms >= 500 ? 'over-500ms' : ms >= 250 ? 'over-250ms' : 'over-100ms';
                    if (lmDiagRoutineCountOnly(ltWhy)) continue;
                    var ltTask = lmDiagMeasuredTask(en!.startTime, ms);
                    lmDiagCode('perf.long-task', ltWhy, undefined, lmDiagPerfSnap(ms, en, ltTask && ltTask.freeze), undefined, undefined, ltTask);
                    if (!(ltTask && ltTask.freeze && ltTask.freeze.loafScripts && ltTask.freeze.loafScripts.length)) {
                        if (lmPendingLoafTargets.length >= 8) lmPendingLoafTargets.shift();
                        lmPendingLoafTargets.push({ t0: en!.startTime, t1: en!.startTime + ms, key: 'code|code|perf.long-task|' + ltWhy, at: Date.now() });
                    }
                } else if (ms >= 50) {
                    if (!lmDiagShortBurst.count || en.startTime < lmDiagShortBurst.start || en.startTime - lmDiagShortBurst.start > 10000) {
                        lmDiagShortBurst.start = en.startTime; lmDiagShortBurst.count = 1; lmDiagShortBurst.maxMs = ms;
                        lmDiagShortBurst.maxStart = en!.startTime;
                    } else {
                        lmDiagShortBurst.count++;
                        if (ms > lmDiagShortBurst.maxMs) { lmDiagShortBurst.maxMs = ms; lmDiagShortBurst.maxStart = en!.startTime; }
                        if (lmDiagShortBurst.count >= 3) {
                            var maxBurst = lmDiagShortBurst.maxMs, burstStart = lmDiagShortBurst.maxStart;
                            lmDiagShortBurst.start = 0; lmDiagShortBurst.count = 0; lmDiagShortBurst.maxMs = 0; lmDiagShortBurst.maxStart = 0;
                            if (lmDiagRoutineCountOnly('repeated-50ms')) continue;
                            var btTask = lmDiagMeasuredTask(burstStart, maxBurst);
                            lmDiagCode('perf.long-task', 'repeated-50ms', undefined, lmDiagPerfSnap(maxBurst, en, btTask && btTask.freeze), undefined, undefined, btTask);
                        }
                    }
                }
            }
        });
        obs.observe({ type: 'longtask', buffered: false });
        st.longTasks = obs;
    } catch (e) { st.longTasks = null; }
}
/* the setting switched on or off (and its loaded value); off clears everything pending at once */
function lmDiagSetEnabled(on: boolean): boolean {
    var st = lmDiagState;
    if (!on) { lmDiagStop(); return false; }
    if (st.on) return true;
    st.on = true;
    st.schemaCap = 3;
    var fz = window.clientProfiler && window.clientProfiler.freeze;
    if (fz && fz.setDiagnosticEnabled) { try { fz.setDiagnosticEnabled(true); } catch (e) { } }
    if (fz && fz.setLoafListener) { try { fz.setLoafListener(lmDiagPatchPendingLoaf); } catch (e) { } }
    lmDiagHealthReset();
    lmDiagHealthTick();
    if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', lmDiagHealthTick);
    lmDiagLongTasks(true);
    /* only what happens from now on is sent: earlier counts/samples and causal rings are cleared from pending baseline */
    var list = (window._lmErrorGroups && window._lmErrorGroups.list) || [];
    for (var i = 0; i < list.length; i++) { var g = list[i]; if (g) lmErrorGroupSettled(g); }
    lmErrorGroupMemo.last = null;
    if (typeof lmDiagClearCausalBuffers === 'function') lmDiagClearCausalBuffers();
    st.session = lmDiagRandom(16);
    st.droppedSent = window._lmErrorGroups ? window._lmErrorGroups.dropped : 0;
    lmDiagSchedule(LM_DIAG_INTERVAL_MS);
    return true;
}
function lmDiagStop(): void {
    var st = lmDiagState;
    st.gen++;
    st.on = false;
    // Withdrawal prevents a later opt-in from uploading an earlier boot record.
    lmDiagBoot.seen = true;
    var fz = window.clientProfiler && window.clientProfiler.freeze;
    if (fz && fz.setLoafListener) { try { fz.setLoafListener(null); } catch (e) { } }
    if (fz && fz.setDiagnosticEnabled) { try { fz.setDiagnosticEnabled(false); } catch (e) { } }
    if (st.timer !== null) clearTimeout(st.timer);
    st.timer = null;
    st.timerAt = 0;
    if (st.ctrl) { try { st.ctrl.abort(); } catch (e) { } }
    st.ctrl = null;
    st.pending = null;
    st.tries = 0;
    st.session = '';
    lmDiagLongTasks(false);
    if (typeof document !== 'undefined' && document.removeEventListener) document.removeEventListener('visibilitychange', lmDiagHealthTick);
    lmDiagHealthReset();
    /* the counts, samples, and causal buffers are cleared on withdrawal: nothing collected while off survives */
    var list = (window._lmErrorGroups && window._lmErrorGroups.list) || [];
    for (var i = 0; i < list.length; i++) { var g = list[i]; if (g) lmErrorGroupSettled(g); }
    lmErrorGroupMemo.last = null;
    _lmDiagCfgCache = null;
    for (var sck in _lmDiagSentConfigs) delete _lmDiagSentConfigs[sck];
    if (typeof lmDiagClearCausalBuffers === 'function') lmDiagClearCausalBuffers();
    st.droppedSent = window._lmErrorGroups ? window._lmErrorGroups.dropped : 0;
}
/* #254 BGI-R10 / #264 DCE-R12: is the player themselves toggling "Send anonymous error reports"?
 * Uses an explicit transient intent flag from the settings UI handler (`withSwitchIntent`), with `window.event`
 * fallback only for direct synthetic click tests; never relies solely on deprecated `window.event`. */
var lmDiagSwitchIntent = false;
function lmDiagOwnSwitch(): boolean {
    if (typeof lmDiagSwitchIntent !== 'undefined' && lmDiagSwitchIntent) return true;
    try {
        var ev = typeof window.event === 'object' && window.event ? window.event : null;
        var tg = ev && ev.target instanceof Element ? ev.target : null;
        return !!tg && (tg.id === 'errorReports' || !!tg.closest('[data-lm-key="errorReports"]'));
    } catch (e) { return false; }
}
/* #254 BGI-R10: the setting errorReports was written (application.setSettings: the switch, an import, a sync pull, a
 * settings history Restore, a script). Off stops the sender at once, from anywhere. Once off, only the player's own
 * switch turns the reports on again: any other writer that brings back on is refused (false: the setting stays off,
 * the caller writes it back). The value loaded at the start (on by default, owner 2026-12-15) is setEnabled's. */
function lmDiagSetting(on: boolean, was: unknown): boolean {
    if (on && was === false && !lmDiagOwnSwitch()) { lmDiagSetEnabled(false); return false; }
    lmDiagSetEnabled(on);
    return true;
}
window.lmDiag = {
    enabled: function () { return lmDiagState.on; },
    setEnabled: lmDiagSetEnabled,
    withSwitchIntent: function <T>(fn: () => T): T {
        var prev = lmDiagSwitchIntent;
        lmDiagSwitchIntent = true;
        try { return fn(); } finally { lmDiagSwitchIntent = prev; }
    },
    op: lmDiagOp,
    decision: lmDiagDecision,
    gen: function () { return lmDiagState.gen; },
    ep: lmDiagBeginEp,
    bucketMs: lmDiagBucketMs,
    stateDto: lmDiagStateDto,
    asyncOrigin: lmDiagAsyncOrigin,
    scopeFrame: function () {
        if (!lmDiagState.on) return '';
        var frames = lmDiagCaptureCodeCallSite('scope');
        return frames.find(function (s) { return !/(?:^|[ .])(?:scopeFrame|scLeave|leaveScope)$/.test(s); }) || '';
    },
    buildConfig: function () { var c = lmBuildDiagnosticConfiguration(); if (c) return c.config; return { version: 1, captureSource: { settings: 'unavailable', theme: 'unavailable', hotkeys: 'unavailable', gamepad: 'unavailable', hud: 'unavailable', mobile: 'unavailable', extras: 'unavailable' }, settings: { effective: {} } }; },
    errName: lmDiagErrName,
    errReason: lmDiagErrReason,
    hostClass: lmDiagHostClass,
    gameMode: lmDiagGameMode,
    serverFamily: lmDiagServerFamily,
    exportReport: function (directCopy?: boolean) { lmCopyDebugInfo(directCopy); },
    setting: lmDiagSetting
};
/* #254 BGI-R08: another tab of the site whose saved settings switch the reports off stops them in this page at once
 * (the request in flight too); BGI-R10: this page's setting and its switch show the off too (in memory: the stored
 * value is already off). This page's own switch decides again. A switch-on elsewhere starts nothing here. (A
 * switch-off the browser storage refused to keep is in effect for the page and the settings owner warns that it was
 * not kept: application.saveSettings.) */
function lmDiagOtherTab(e: { key: string | null; newValue: string | null }): void {
    if (e.key !== 'ogarioSettings') return;
    try {
        var v: unknown = JSON.parse(String(e.newValue || 'null'));
        if (!(v && typeof v === 'object' && (v as Record<string, unknown>)['errorReports'] === false)) return;
        if (lmDiagState.on) lmDiagSetEnabled(false);
        if (typeof defaultmapsettings === 'undefined' || !defaultmapsettings || defaultmapsettings.errorReports === false || typeof lmSettingWrite !== 'function') return;
        lmSettingWrite('errorReports', false, 'repair');
        var app = window.application;
        if (app && typeof app._lmOptionUi === 'function') app._lmOptionUi('errorReports');
    } catch (eP) { }
}
/* #269: the settings are a section of the one stored document: its owner tells of another tab's change */
try {
    if (window.lmStore && typeof window.lmStore.on === 'function') window.lmStore.on('ogarioSettings', function (text) { lmDiagOtherTab({ key: 'ogarioSettings', newValue: text }); });
    else if (typeof window.addEventListener === 'function') window.addEventListener('storage', lmDiagOtherTab);
} catch (e) { }
/* the old opt-in's key: never an explicit "no" (off removed it), so there is nothing to carry over */
try { window.localStorage.removeItem(LM_DIAG_CONSENT_KEY); } catch (e) { }
/* #264 DCE-17E: local-only marker for previous unclean tab exit (never silently uploaded) */
var _lmDiagPrevUnclean = false;
try {
    if (typeof window.sessionStorage !== 'undefined') {
        _lmDiagPrevUnclean = window.sessionStorage.getItem('lmDiagSessionOpen') === '1';
        window.sessionStorage.setItem('lmDiagSessionOpen', '1');
        if (typeof window.addEventListener === 'function') {
            window.addEventListener('pagehide', function () { try { window.sessionStorage.removeItem('lmDiagSessionOpen'); } catch (e) { } });
            window.addEventListener('pageshow', function (e) { if (e.persisted) try { window.sessionStorage.setItem('lmDiagSessionOpen', '1'); } catch (err) { } });
        }
    }
} catch (eS) { }
/* #264 DCE-17C: opt-in user-saved local healthy baseline comparison (never background captured) */
function lmDiagHealthySnap(): { build: string; renderer: string; mode: string } {
    var lm = window.legendmod as unknown as { serverType?: unknown } | undefined;
    var mode = lm && typeof lm.serverType === 'string' && /^[a-z0-9_-]{1,24}$/i.test(lm.serverType) ? lm.serverType : 'none';
    return { build: String(window.OgVer || ''), renderer: lmDiagRenderer(), mode: mode };
}
/* "Copy debug info" (Settings): the one self-contained report for a bug report (also populates sections for reviewed export). */
function lmDebugReport(outSections?: { env: string; health: string; groups: string; checklist: string }): string {
    var envLines: string[] = [], healthLines: string[] = [], groupLines: string[] = [], checkLines: string[] = [];
    try {
        var gpu = '';
        try {
            var _px = window.drawRender && drawRender._lmPixi ? ((drawRender._lmPixi.renderer) as { gl?: WebGL2RenderingContext } | null) : null;
            var _gl = (_px && _px.gl) || null;
            var _dbg = _gl && _gl.getExtension('WEBGL_debug_renderer_info');
            gpu = _dbg && _gl ? _gl.getParameter(_dbg.UNMASKED_RENDERER_WEBGL) : (_gl ? 'WebGL2' : 'no WebGL');
        } catch (e) { gpu = '?'; }
        var lm = window.legendmod || {};
        var val = function (sel: string) { var e = ((document.querySelector(sel)) as HTMLSelectElement | null); return e ? e.value : undefined; };
        envLines.push('Legend Mod build ' + window.OgVer + ', loader ' + (window.LMVersion || '?'));
        envLines.push('Page: ' + location.hostname + ', browser: ' + navigator.userAgent);
        envLines.push('Screen: ' + window.innerWidth + 'x' + window.innerHeight + ' @' + (window.devicePixelRatio || 1) + ', GPU: ' + gpu);
        envLines.push('Server: ' + (lm.ws || '-') + ' (' + (lm.serverType || '-') + '), region ' + val('#region') + ', mode ' + val('#gamemode'));
        var wv = window.application && window.application._lmWaveStats;
        if (wv) envLines.push('Team waves: received ' + wv.received + ', shown ' + wv.shown + ', drawn ' + wv.rendered + ', expired ' + wv.expired +
            ', own echo ' + wv.ownEcho + ', duplicate ' + wv.duplicate + ', before the map ' + wv.noMap + ', malformed ' + wv.malformed +
            '; sent ' + wv.sent + ', not sent ' + wv.notSent + ', route ' + (wv.route || '-'));
        if (window.lmCounters) envLines.push('Counters: ' + JSON.stringify(lmCounters.report()));
        /* #264 DCE-R11 / R18 / 17B / 17C: telemetry health, domain-scoped causal transitions & healthy comparison */
        var eg = window._lmErrorGroups;
        var st = typeof lmDiagState !== 'undefined' ? lmDiagState : null;
        if (st) healthLines.push('Diagnostics health: enabled=' + st.on + ', schemaCap=' + (st.schemaCap || 2) + ', sent=' + st.stats.sent + ', refused=' + st.stats.refused + ', lost=' + st.stats.lost + ', retried=' + st.stats.retried + ', configOmitted=' + st.stats.configOmitted + ', invalidOmitted=' + st.stats.invalidOmitted + ', dropped=' + (eg ? eg.dropped : 0));
        if (typeof _lmDiagOps !== 'undefined' && _lmDiagOps.length) healthLines.push('Recent operations (unattributed temporal log, ' + _lmDiagOps.length + '): ' + _lmDiagOps.slice(-12).join(' -> '));
        if (typeof _lmDiagDecisionsByOp !== 'undefined') {
            var dkList = Object.keys(_lmDiagDecisionsByOp);
            for (var dIdx = 0; dIdx < dkList.length; dIdx++) {
                var domK = dkList[dIdx]!;
                var dmRaw = typeof _lmDiagDecisionMeta !== 'undefined' ? _lmDiagDecisionMeta[domK] : undefined;
                var dmArr = Array.isArray(dmRaw) ? dmRaw : (dmRaw ? [dmRaw] : []);
                var dmTop = dmArr.length ? dmArr[dmArr.length - 1] : undefined;
                var dmEpTag = dmTop && typeof dmTop.ep === 'number' && dmTop.ep > 0 ? ', ep=' + dmTop.ep : ', unattributed-recent';
                if (_lmDiagDecisionsByOp[domK]) healthLines.push('Decision (' + domK + dmEpTag + '): ' + JSON.stringify(_lmDiagDecisionsByOp[domK]));
            }
        }
        var baselineDiff = 'unavailable (no saved healthy baseline)';
        try {
            var bRaw = typeof window.localStorage !== 'undefined' ? window.localStorage.getItem('lmDiagHealthyBaseline') : null;
            if (bRaw) {
                var bObj = JSON.parse(bRaw) as { build?: unknown; renderer?: unknown; mode?: unknown } | null;
                if (bObj && typeof bObj === 'object') {
                    var curMode = lm && typeof (lm as { serverType?: unknown }).serverType === 'string' && /^[a-z0-9_-]{1,24}$/i.test(String((lm as { serverType?: unknown }).serverType)) ? String((lm as { serverType?: unknown }).serverType) : 'none';
                    var curRen = typeof lmDiagRenderer === 'function' ? lmDiagRenderer() : 'other';
                    var curBuild = String(window.OgVer || ''), bDiffs: string[] = [];
                    if (String(bObj.build || '') !== curBuild) bDiffs.push('build ' + String(bObj.build || '?') + ' -> ' + curBuild);
                    if (String(bObj.renderer || '') !== curRen) bDiffs.push('renderer ' + String(bObj.renderer || '?') + ' -> ' + curRen);
                    if (String(bObj.mode || '') !== curMode) bDiffs.push('mode ' + String(bObj.mode || '?') + ' -> ' + curMode);
                    baselineDiff = bDiffs.length ? bDiffs.join('; ') : 'matches saved healthy baseline (' + curBuild + ', ' + curRen + ')';
                }
            }
        } catch (eB) { }
        healthLines.push('Baseline context (not same-operation control): ' + baselineDiff);
        healthLines.push('Previous tab state: ' + (typeof _lmDiagPrevUnclean !== 'undefined' && _lmDiagPrevUnclean ? 'unclean-exit (crash/reload before pagehide)' : 'normal'));
        var errs = window._lmRecentErrors || [];
        groupLines.push('Last errors (' + errs.length + '):');
        for (var i = 0; i < errs.length; i++) groupLines.push('  ' + errs[i]);
        if (eg && eg.list.length) {
            groupLines.push('Error groups (' + eg.list.length + (eg.dropped ? ', ' + eg.dropped + ' more errors not grouped' : '') + '):');
            var top = eg.list.slice().sort(function (a, b) { return b.n - a.n; }).slice(0, 15);
            for (var j = 0; j < top.length; j++) {
                var g = top[j];
                if (g) groupLines.push('  ' + g.n + 'x ' + g.cls + ' ' + g.kind + ' ' + g.src + ': ' + g.text + (g.at.length ? ' [' + g.at.join(' < ') + ']' : '') + ' (build ' + g.build + ')');
            }
        }
        checkLines.push('Blind spots & DevTools recovery checklist (local review only):');
        checkLines.push('  - Fatal boot/tab-kill failures before script init: capture Chrome DevTools Console + Network HAR (strip tokens/cookies).');
        checkLines.push('  - Short main-thread stalls (<100 ms): inspect DevTools Performance trace (optional freeze recorder stays manual).');
        checkLines.push('  - WebSocket close 1006 / external relay: abnormal closure is not proof of server refusal; inspect server status & online state.');
    } catch (e) { envLines.push('debug info error: ' + e); }
    if (outSections) {
        outSections.env = envLines.join('\n');
        outSections.health = healthLines.join('\n');
        outSections.groups = groupLines.join('\n');
        outSections.checklist = checkLines.join('\n');
    }
    var text = [envLines.join('\n'), healthLines.join('\n'), groupLines.join('\n'), checkLines.join('\n')].filter(function (x) { return !!x; }).join('\n');
    try {
        if (window.LMSmallTools && typeof LMSmallTools.redactReport === 'function') {
            var red = LMSmallTools.redactReport(text);
            if (typeof red === 'string' && red) return red.slice(0, 32768);
        }
    } catch (e) { }
    return lmDebugReportMinimal();
}
/* The report without the redaction: only fields that hold no player, room or server data. No server
 * address (its path can name a private room), no error texts (they can hold addresses and names), no
 * page address beyond the host; the counters as numbers only. */
function lmDebugReportMinimal(): string {
    var lines: string[] = [];
    var num = function (v: unknown): string { return typeof v === 'number' && Number.isFinite(v) ? String(v) : '-'; };
    /* a fixed word (a build number, a server type): letters, digits and . _ - only */
    var word = function (v: unknown): string { var w = String(v == null ? '' : v); return /^[A-Za-z0-9._-]{1,40}$/.test(w) ? w : '-'; };
    try {
        var lm = window.legendmod || {};
        lines.push('Legend Mod build ' + word(window.OgVer) + ', loader ' + word(window.LMVersion));
        lines.push('Page: ' + word(location.hostname) + ', browser: ' + String(navigator.userAgent || '').replace(/[^\x20-\x7e]/g, '').slice(0, 200));
        lines.push('Screen: ' + num(window.innerWidth) + 'x' + num(window.innerHeight) + ' @' + num(window.devicePixelRatio || 1));
        lines.push('Server type: ' + word(lm.serverType));
        if (window.lmCounters) {
            /* numbers only, two levels deep (counters.x, connection.lastPacketReceivedMsAgo), at most 80 */
            var safe: Record<string, number> = {}, nSafe = 0;
            var take = function (o: unknown, pre: string, depth: number) {
                if (!o || typeof o !== 'object') return;
                var ks = Object.keys(o as Record<string, unknown>);
                for (var i = 0; i < ks.length && nSafe < 80; i++) {
                    if (!/^[A-Za-z0-9_]{1,40}$/.test(ks[i])) continue;
                    var v = (o as Record<string, unknown>)[ks[i]];
                    if (typeof v === 'number' && Number.isFinite(v)) { safe[pre + ks[i]] = v; nSafe++; }
                    else if (depth < 1) take(v, ks[i] + '.', depth + 1);
                }
            };
            take(lmCounters.report(), '', 0);
            lines.push('Counters: ' + JSON.stringify(safe));
        }
        lines.push('Last errors: ' + num((window._lmRecentErrors || []).length) + ' (texts left out: the privacy filter was not available)');
        var eg = window._lmErrorGroups;
        var stMin = typeof lmDiagState !== 'undefined' ? lmDiagState : null;
        if (stMin) lines.push('Diagnostics health: enabled=' + stMin.on + ', sent=' + num(stMin.stats.sent) + ', refused=' + num(stMin.stats.refused) + ', lost=' + num(stMin.stats.lost) + ', retried=' + num(stMin.stats.retried) + ', configOmitted=' + num(stMin.stats.configOmitted) + ', invalidOmitted=' + num(stMin.stats.invalidOmitted) + ', dropped=' + num(eg ? eg.dropped : 0));
        if (eg && eg.list) {
            var occ = 0;
            for (var j = 0; j < eg.list.length; j++) { var g = eg.list[j]; if (g) occ += g.n; }
            lines.push('Error groups: ' + num(eg.list.length) + ', occurrences ' + num(occ) + ', not grouped ' + num(eg.dropped));
        }
    } catch (e) { lines.push('debug info error'); }
    return lines.join('\n');
}
window.lmDebugReport = lmDebugReport;
/* #264 DCE-16C / DCE-17A / DCE-17E: reviewed local debug export modal (scope, excluded items, byte estimate, section toggles, live redacted preview) */
function lmOpenDebugExportModal(sections: { env: string; health: string; groups: string; checklist: string }, doCopy: (txt: string) => void): void {
    var existing = document.getElementById('lm-debug-export-modal');
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    var md = document.createElement('div');
    md.id = 'lm-debug-export-modal';
    md.style.cssText = 'position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,0.72);display:flex;align-items:center;justify-content:center;padding:16px;';
    var box = document.createElement('div');
    box.style.cssText = 'width:min(680px,96vw);max-height:88vh;display:flex;flex-direction:column;gap:10px;background:#161b26;color:#e6edf3;border:1px solid rgba(255,255,255,0.2);border-radius:10px;padding:14px;font:13px/1.45 sans-serif;';
    var hdr = document.createElement('div');
    hdr.style.cssText = 'display:flex;justify-content:space-between;align-items:center;font-weight:700;font-size:15px;';
    hdr.textContent = _lmMhT('diagExportTitle', 'Reviewed debug export');
    var bClose = document.createElement('button');
    bClose.type = 'button';
    bClose.textContent = '×';
    bClose.setAttribute('aria-label', _lmMhT('close', 'Close'));
    bClose.style.cssText = 'background:transparent;border:0;color:#e6edf3;font-size:20px;cursor:pointer;';
    bClose.onclick = function () { if (md.parentNode) md.parentNode.removeChild(md); };
    hdr.appendChild(bClose);
    var note = document.createElement('div');
    note.style.cssText = 'font-size:12px;color:#9fb1c6;';
    note.textContent = _lmMhT('diagExportScope', 'Excluded automatically: tokens, nicks, clan tags, emails, room URLs, passwords, IPs, and raw packets. Max 32 KiB.');
    var toggles = document.createElement('div');
    toggles.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;font-size:12px;';
    var checks: Record<string, HTMLInputElement> = {};
    var labels: Array<[keyof typeof sections, string]> = [
        ['env', _lmMhT('diagExportEnv', 'Environment & counters')],
        ['health', _lmMhT('diagExportHealth', 'Diagnostics health & causal chain')],
        ['groups', _lmMhT('diagExportGroups', 'Errors & groups')],
        ['checklist', _lmMhT('diagExportChecklist', 'Blind-spot recovery checklist')]
    ];
    var ta = document.createElement('textarea');
    ta.readOnly = true;
    ta.style.cssText = 'width:100%;height:240px;background:#0d1117;color:#dbe4ee;border:1px solid rgba(255,255,255,0.16);border-radius:6px;padding:8px;font:12px/1.4 monospace;resize:vertical;';
    var sizeEl = document.createElement('div');
    sizeEl.style.cssText = 'font-size:12px;color:#8fa6bf;';
    var redactSubset = function (rawText: string): string {
        try {
            if (window.LMSmallTools && typeof LMSmallTools.redactReport === 'function') {
                var red = LMSmallTools.redactReport(rawText);
                if (typeof red === 'string' && red) return red.slice(0, 32768);
            }
        } catch (e) { }
        return lmDebugReportMinimal();
    };
    var rebuildPreview = function () {
        var chosen: string[] = [];
        (['env', 'health', 'groups', 'checklist'] as const).forEach(function (k) {
            if (checks[k] && checks[k].checked && sections[k]) chosen.push(sections[k]);
        });
        var redacted = redactSubset(chosen.join('\n'));
        ta.value = redacted;
        sizeEl.textContent = _lmMhT('diagExportSize', 'Estimated size: {n} bytes').replace('{n}', String(redacted.length));
    };
    labels.forEach(function (pair) {
        var lb = document.createElement('label');
        lb.style.cssText = 'display:flex;align-items:center;gap:4px;cursor:pointer;';
        var cb = document.createElement('input');
        cb.type = 'checkbox'; cb.checked = true;
        cb.onchange = rebuildPreview;
        checks[pair[0]] = cb;
        lb.appendChild(cb);
        lb.appendChild(document.createTextNode(pair[1]));
        toggles.appendChild(lb);
    });
    var actions = document.createElement('div');
    actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;';
    var mkBtn = function (label: string, fn: () => void) {
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.style.cssText = 'padding:6px 12px;border-radius:6px;border:1px solid rgba(255,255,255,0.22);background:#253147;color:#fff;cursor:pointer;';
        b.onclick = fn;
        return b;
    };
    actions.appendChild(mkBtn(_lmMhT('diagExportSaveBaseline', 'Save healthy baseline'), function () {
        try { window.localStorage.setItem('lmDiagHealthyBaseline', JSON.stringify(lmDiagHealthySnap())); } catch (e) { }
        lmDebugReport(sections);
        rebuildPreview();
    }));
    actions.appendChild(mkBtn(_lmMhT('diagExportCopy', 'Copy redacted report'), function () { doCopy(ta.value); }));
    box.appendChild(hdr); box.appendChild(note); box.appendChild(toggles); box.appendChild(ta); box.appendChild(sizeEl); box.appendChild(actions);
    md.appendChild(box);
    rebuildPreview();
    document.body.appendChild(md);
}
function lmCopyDebugInfo(directCopy?: boolean) {
    var sections = { env: '', health: '', groups: '', checklist: '' };
    var text = lmDebugReport(sections);
    var doCopy = function (payload: string) {
        var done = function (ok: boolean) {
            try { if (window.toastr) ok ? toastr.success(lmT('game1.set.debugCopied')) : toastr.warning(lmT('game1.set.debugCopyFailed')); } catch (e) { }
            if (!ok) console.log(payload);
        };
        /* LM.utils.copyText (modules/utils/clipboard.js) takes a hidden text box where the clipboard API
         * is missing or refused (http, iframes) */
        var copy = window.LM && window.LM.utils && window.LM.utils.copyText;
        if (typeof copy === 'function') copy(payload, done);
        else done(false);
    };
    if (!directCopy && typeof document !== 'undefined' && document.body && typeof document.createElement === 'function') {
        lmOpenDebugExportModal(sections, doCopy);
        return;
    }
    doCopy(text);
}
window.lmCopyDebugInfo = lmCopyDebugInfo;
/*
 * ═══════════════════════════════════════════════════════════════════════════
 * MULTIBOX: ONE CELL, SEEN BY SEVERAL CONNECTIONS
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * A multibox unit's cells are stored as server id + unit number * LM_UNIT_ID_STEP.
 * agar.io ids are uint32 (up to ~4.29e9). The step used to be 1e9: an id above
 * 1e9 did not come back with % 1e9 (its copies were never matched, so the cell
 * was drawn twice) and could collide with another cell's id.
 */
lmDrainEarlyResources();
window._lmCore_private_rooms = true;
