// @ts-check
/* mb-looks.js — The shared look (colour) of a player per connection: the one look store
 * _lmMbLooks with its generations and split-piece groups, raw names (lmMbRawName), lmMbLookPut,
 * lmMbLookOf, lmMbTeamRecolour and lmMbLooksReset.
 * One of the multibox reconciliation family, moved unchanged out of multibox/mb-food-dedup.js (#80 D2)
 * and loaded in its order: mb-feed-match.js, mb-looks.js, mb-twins.js, mb-observations.js,
 * mb-motion-conf.js, mb-food-store.js, mb-food-frame.js, mb-food-dedup.js (last: its
 * _lmCore_mb_food_dedup flag marks the whole family loaded). Classic script: its top-level
 * names are the page globals they always were, shared with the other files of the family.
 */
/*
 * The shared colour of a player per connection: a connection gives all cells of one player
 * the same server colour (and agar.io sends it once, with the cell's first packet; live: no
 * colour change for any cell), but each connection another one. Each piece's colour is decided
 * here once for the player (lmMbLookPut: both parsers, every record with a colour), so its other
 * pieces on that connection (split pieces made later, also those no other connection sees) take
 * the colour its first pieces were shown with, not the team / nick / raw colour of that moment;
 * once a copy is matched (lmMbShareLook) the player's look on that connection is the older one.
 * Keyed by connection, exact server colour (_lmServerColor: 0.9 makes two RGB values one) and
 * server name (two players of one name have other colours); bounded, and emptied with the world
 * (lmObsResetAll). An entry: c the colour, t when it was first shown, f set by a profile or team
 * colour (only another such one replaces it), l its live pieces (each with _lmMbLookE: the
 * entry), so a look that changes reaches the pieces that have it (_lmMbLookSpread), no others.
 */
/** @type {Map<string, LmMbLookRec>} */
var _lmMbLooks: Map<string, LmMbLookRec> = new Map();
var LM_MB_LOOKS_MAX = 4096;
/** a look's key (null: no server colour)
 * @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string | null | undefined} raw
 * @param {string | null | undefined} name
 * @returns {string | null} */
function _lmMbLookKey(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string | null | undefined, name: string | null | undefined): string | null {
    return raw ? src + '.' + (gen || 0) + '|' + raw + '|' + (name || '') : null;
}
/* An entry still in the map under its key has ep === _lmMbLooksEp: one taken out here gets 0, and
 * all of them a new number when the map is emptied or source retirement took keys out (including older spect.js
 * _lmDropLooks; its size is then not the one left here, _lmMbLooksN), so an unchanged look is
 * passed over without a map read. */
var _lmMbLooksEp = 1, _lmMbLooksN = 0;
/* room for one more key: at the cap only the oldest goes (clear() also dropped every live
 * player's look). One key map for the looks, raw colours, nicks and split groups of every
 * connection: a look with a live piece (a player in the world whose copies are not stored each
 * frame) goes to the young end instead, as a read does, and the next oldest goes; at most
 * 8 of them per key (bounded work). A live look is never dropped (CC-14: its pieces kept the
 * dropped entry and the player's next piece got a new one, a second colour): with only live looks
 * at the old end the map grows past the cap, up to LM_MB_LOOKS_OVER more keys; at that bound no
 * key is added (false: the caller stores nothing, a new piece keeps the parser's colour). */
var LM_MB_LOOKS_OVER = 512;
/* #115 G03: a key read or stored again goes to the young end of that order, but the map is not
 * reordered for it there (a delete and a set for every coloured record of every packet on every
 * connection left holes in a map of thousands of keys, rehashed and reallocated again and again).
 * The move is noted instead (_lmMbLookTouch: the key, its record and, on the record, qi the index of
 * its last note), and the order is made only where it is read: at the cap (_lmMbLookRoom). The
 * cap's order is the map's order of the keys without a note, then the noted keys in the order of
 * their last note, which is the order the delete and set gave: the cap passes over a noted key at
 * the old end, and replays the notes (_lmMbLookFlush: delete and set, in that order) when only noted
 * keys are left there or many were passed over. A key set while notes wait is noted too (it was set
 * after a noted one). Full notes are packed to each record's last one (_lmMbLookPack, no map work),
 * and replayed when still more than half full. */
var _lmMbDueK: string[] = [], _lmMbDueR: (LmMbLookRec | null)[] = [], _lmMbDueN = 0;
var LM_MB_DUE_MAX = 16384, LM_MB_DUE_SKIP = 64;
/** a key read or stored again: to the young end of the cap's order (noted)
 * @param {string} k
 * @param {LmMbLookRec} e its record
 * @returns {void} */
function _lmMbLookTouch(k: string, e: LmMbLookRec): void {
    if (_lmMbDueN >= LM_MB_DUE_MAX) _lmMbLookPack();
    e.qi = _lmMbDueN;
    _lmMbDueK[_lmMbDueN] = k;
    _lmMbDueR[_lmMbDueN++] = e;
}
/** a new key: set (and noted while notes wait)
 * @param {string} k
 * @param {LmMbLookRec} e its record
 * @returns {void} */
function _lmMbLookIns(k: string, e: LmMbLookRec): void {
    _lmMbLooks.set(k, e);
    if (_lmMbDueN) _lmMbLookTouch(k, e);
}
/** the notes, each record's last one only, in their order
 * @returns {void} */
function _lmMbLookPack(): void {
    var j = 0;
    for (var i = 0; i < _lmMbDueN; i++) {
        var e = _lmMbDueR[i], k = _lmMbDueK[i];
        _lmMbDueR[i] = null;
        _lmMbDueK[i] = '';
        if (!e || e.qi !== i) continue;
        e.qi = j;
        _lmMbDueK[j] = k!;
        _lmMbDueR[j++] = e;
    }
    _lmMbDueN = j;
    if (j > LM_MB_DUE_MAX >> 1) _lmMbLookFlush();
}
/** the notes replayed: the map in the cap's order, no note left
 * @returns {void} */
function _lmMbLookFlush(): void {
    for (var i = 0; i < _lmMbDueN; i++) {
        var e = _lmMbDueR[i], k = _lmMbDueK[i]!;
        _lmMbDueR[i] = null;
        _lmMbDueK[i] = '';
        if (!e || e.qi !== i) continue;
        e.qi = -1;
        /* (a key taken out meanwhile stays out) */
        if (_lmMbLooks.get(k) === e) {
            _lmMbLooks.delete(k);
            _lmMbLooks.set(k, e);
        }
    }
    _lmMbDueN = 0;
}
/** @param {LmMbLookRec} [keep] directory currently being populated
 * @returns {boolean} */
function _lmMbLookRoom(keep?: LmMbLookRec): boolean {
    /* (past the cap each new key takes out up to 8 old ones: back under it soon) */
    if (_lmMbLooks.size >= LM_MB_LOOKS_MAX) {
        if (_lmMbDueN > LM_MB_DUE_MAX - 16) _lmMbLookFlush();
        var it = _lmMbLooks.keys(), skip = 0;
        for (var i = 0; i < 8 && _lmMbLooks.size >= LM_MB_LOOKS_MAX;) {
            var nx = skip > LM_MB_DUE_SKIP ? null : it.next();
            if (!nx || nx.done) {
                /* only noted keys left at the old end, or many passed over: the order made */
                if (!_lmMbDueN) break;
                _lmMbLookFlush();
                it = _lmMbLooks.keys();
                skip = 0;
                continue;
            }
            var old = nx.value, oe = _lmMbLooks.get(old);
            /* (noted: past every key without a note in the cap's order) */
            if (oe && oe.qi >= 0) {
                skip++;
                continue;
            }
            i++;
            if (oe && (oe === keep || (oe.l && _lmMbLookLive(oe)) ||
                ('g' in oe && oe.g && oe.g.some(function (ge) { return _lmMbLooks.get(ge.k) === ge && _lmMbLookLive(ge); })))) {
                _lmMbLookTouch(old, oe);
                continue;
            }
            /* a look without a live piece, a raw colour, nick or stale group record */
            if (oe) {
                oe.ep = 0;
                if (oe.l) oe.l = null;
            }
            _lmMbLooks.delete(old);
        }
    }
    return _lmMbLooks.size < LM_MB_LOOKS_MAX + LM_MB_LOOKS_OVER;
}
/* The look under key k given colour (first shown at t; force: a profile or team colour). Of two
 * looks for one player the one set by a profile or team colour wins, then the older one, then (the
 * same age: copies made between two frames) the lower colour string. One order for all looks, so
 * a look only ever goes down it: the same result in any order of the stores, and no look turns
 * back (the last one stored was kept, so a new split piece took whichever copy was stored last:
 * a third colour). A team or profile colour has a revision (r, _lmMbLookRev): one set here
 * (rev 0) is the latest and replaces any look; one given over from another connection's look
 * (lmMbShareLook: rev, its revision) replaces only an older revision, so a stale one coming back
 * from a third connection does not undo a newer one (CC-16). null: no room (_lmMbLookRoom). */
var _lmMbLookRev = 0;
/** the look under key k (see the comment above _lmMbLookRev)
 * @param {string} k
 * @param {string} colour
 * @param {number} t
 * @param {boolean} force
 * @param {string} [name]
 * @param {number} [rev]
 * @param {LmMbLookRec} [keep]
 * @returns {LmMbLook | null} */
function _lmMbLookAt(k: string, colour: string, t: number, force: boolean, name?: string, rev?: number, keep?: LmMbLookRec): LmMbLook | null {
    var e = /* a look's key */ ((_lmMbLooks.get(k)) as LmMbLook | undefined), changed = false, fresh = !e;
    /* (stored again: to the young end, noted below) */
    if (fresh && !_lmMbLookRoom(keep)) return null;
    /* k: its key (the share step gives one connection's look to the other's), n: the player's
     * server name ('' none); ks, kg, kr, kn: the parts lmMbLookPut made k of for a named record
     * (ks -1: none), nk: the nick key of those parts (lmMbNickOwns). A known piece's next record
     * reuses both strings: a key string made again is hashed again by every map call. */
    if (!e) e = { c: colour, t: t, ep: 0, f: !!force, r: force ? rev || ++_lmMbLookRev : 0, l: null, ln: 8, k: k, n: name || '', ks: -1, kg: 0, kr: '', kn: '', nk: '', rk: '', a: 0, ka: 0, qi: -1 };
    else if (e.c !== colour) {
        if (force ? !rev || !e.f || rev > e.r || (rev === e.r && colour < e.c) : !e.f && (t < e.t || (t === e.t && colour < e.c))) {
            e.c = colour;
            e.t = t;
            e.f = !!force;
            e.r = force ? rev || ++_lmMbLookRev : 0;
            changed = true;
        }
    } else {
        /* the same colour: set by a team or profile colour now (CC-15), or a newer revision of it */
        if (force && !e.f) {
            e.f = true;
            e.r = rev || ++_lmMbLookRev;
        } else if (force && /* undefined > r is false */ ((rev) as number) > e.r) e.r = /* (above r) */ (rev!);
        if (t < e.t) e.t = t;
    }
    if (fresh) _lmMbLookIns(k, e);
    else _lmMbLookTouch(k, e);
    e.ep = _lmMbLooksEp;
    _lmMbLooksN = _lmMbLooks.size;
    if (changed) _lmMbLookSpread(e);
    return e;
}
/* a look that changed: the live pieces that have it take it (its own list, no search).
 * #116 D2 (a diagnostic; the colour is spread as before): a piece of another account than the
 * look's (accounts compared: agar.io with integrity; not a team or profile colour) that it recolours
 * is noted in the Full Map fault ring ('look-account-conflict': its source, generation and raw id;
 * no account, name or skin): the look of one player's pieces is no proof that they are its own. */
/** @param {LmMbLook} e
 * @returns {void} */
function _lmMbLookSpread(e: LmMbLook): void {
    var l = e.l, LMp = window.legendmod;
    for (var i = 0; l && i < l.length; i++) {
        var x = l[i];
        if (x._lmMbLookE !== e || x.removed) continue;
        if (x.accID && e.a && x.accID !== e.a && !e.f && x.color !== e.c && LMp && LMp.integrity && LMp.serverType === 'agario' && typeof lmFmFault === 'function') {
            lmFmFault('look-account-conflict', typeof x.spectator === 'number' && x.spectator > 0 ? x.spectator : 0, x._lmGen || 0, x._lmRawId || 0);
        }
        lmMbApplyLook(x, e);
    }
}
/* #116 D2 (a diagnostic): a piece that leaves the look of its account (_lmMbLookAccount's, ka: its
 * accID) for another look of the same parts (the plain one or another account's; not a team or
 * profile colour) undoes FM-C01's separation, which never merges back (a record put without its
 * known cell did, D1). Noted in the Full Map fault ring ('look-key-change': source, generation, raw
 * id; a: 1 when its colour changes with it). Called where a piece takes another look. */
/** @param {LmCell} c
 * @param {LmMbLook} from
 * @param {LmMbLook} to
 * @returns {void} */
function _lmMbLookMoved(c: LmCell, from: LmMbLook, to: LmMbLook): void {
    if (!from.ka || from.ka !== c.accID || to.f || to.ka === from.ka || typeof lmFmFault !== 'function') return;
    var base = from.k.slice(0, from.k.lastIndexOf('\u0003'));
    if (to.k !== base && !(to.ka && to.k === base + '\u0003' + to.ka)) return;
    lmFmFault('look-key-change', typeof c.spectator === 'number' && c.spectator > 0 ? c.spectator : 0, c._lmGen || 0, c._lmRawId || 0, from.c !== to.c ? 1 : 0);
}
/* A piece is on the list of its look once, at _lmMbLookI: it leaves it when it takes another look
 * or is removed (removeCell, lmMbLookLeave), so a list holds no gone piece and no piece twice (a
 * pooled cell made again joined a second time). A flush drops cells without removeCell: those
 * (no longer in LM.indexedCells) are dropped when the list has doubled (bounded, no work per
 * frame). */
/** @param {LmMbLook} e
 * @param {LmCell} cell
 * @returns {void} */
function _lmMbJoin(e: LmMbLook, cell: LmCell): void {
    var l = e.l || (e.l = []);
    if (l.length >= e.ln) {
        var LMp = window.legendmod, ic = LMp ? LMp.indexedCells : null, j = 0;
        for (var i = 0; i < l.length; i++) {
            var x = l[i];
            if (x._lmMbLookE !== e || x.removed || (ic && ic[x.id] !== x)) {
                if (x._lmMbLookE === e) x._lmMbLookE = null;
                continue;
            }
            x._lmMbLookI = j;
            l[j++] = x;
        }
        l.length = j;
        e.ln = Math.max(8, 2 * j);
    }
    cell._lmMbLookI = l.length;
    l.push(cell);
}
/** a piece leaves its look's list (removeCell, another look)
 * @param {LmCell} cell
 * @returns {void} */
function lmMbLookLeave(cell: LmCell): void {
    var e = cell._lmMbLookE, l = e ? e.l : null, i = cell._lmMbLookI!;
    cell._lmMbLookE = null;
    if (!l || l[i] !== cell) return;
    var last = l.pop()!;
    if (last !== cell) {
        l[i] = last;
        last._lmMbLookI = i;
    }
}
/* FM-C01 appearance provenance (#112): a look is one player's on one connection, kept by server
 * colour and name, and two players can have both (one nick, one server colour on that connection:
 * FM-C07 T02); the look then gave one player's colour to the other, also over the other connections
 * the look was shared with. An account is negative evidence only (equal accounts never prove one
 * piece, _lmMbAccountConflict): a look takes the account of the first of its pieces that has one
 * (a), and a new piece of another account on it (the hide step's first frame of the piece, before
 * it is first drawn) that no piece of that look's player could have split off (out of
 * _lmMbNearPiece's reach of each of its pieces of that account or of none) gets a look of its own
 * under its account on that connection (key + '\u0003' + account, ka), in its own server colour:
 * it neither takes nor passes on the other player's colour (counted: lmCounters mbLookApart). A
 * piece in reach stays (no evidence which player it is: mbLookKept), so does one in reach of a
 * piece of its own account left on the look (a late account: a split piece takes its player's
 * colour there, not one of its own), and a piece already drawn keeps its look (a late account
 * recolours nothing). Not a look set by a team or profile colour
 * (given by name on purpose), and only where accounts are compared (agar.io with integrity, as
 * _lmMbAccountConflict). The pieces of the account look keep it (lmMbLookPut and _lmMbLookSet
 * find it by its parts); it never merges back. Called by the hide step for each piece. */
/** @param {LmCell} c
 * @param {boolean} first the piece's first hide step
 * @returns {void} */
function _lmMbLookAccount(c: LmCell, first: boolean): void {
    var e = c._lmMbLookE, acc = c.accID;
    if (!e || !acc || e.a === acc || e.f || c.removed) return;
    if (!e.a) {
        e.a = acc;
        return;
    }
    var LMp = window.legendmod;
    if (!first || !LMp || !LMp.integrity || LMp.serverType !== 'agario' || c.isPlayerCell || c.isPlayerCellMulti) return;
    var l = e.l, px = Number.isFinite(c.targetX) ? c.targetX : c.x, py = Number.isFinite(c.targetY) ? c.targetY : c.y, pr = _lmMbCellRadius(c);
    for (var i = 0; l && i < l.length; i++) {
        var x = l[i];
        if (x === c || x._lmMbLookE !== e || x.removed || (x.accID && x.accID !== e.a && x.accID !== acc)) continue;
        var cx = Number.isFinite(x.targetX) ? x.targetX : x.x, cy = Number.isFinite(x.targetY) ? x.targetY : x.y;
        var dx = cx - px, dy = cy - py, reach = 2 * (_lmMbCellRadius(x) + pr) + LM_MB_SPLIT_NEAR;
        if (!(dx * dx + dy * dy > reach * reach)) {
            if (x.accID !== acc && window.lmCounters) window.lmCounters.inc('mbLookKept');
            return;
        }
    }
    /* the look of this account under the same parts: the plain one when it has this account, else
     * its account look (made once, in the piece's server colour) */
    var base = e.ka ? e.k.slice(0, e.k.lastIndexOf('\u0003')) : e.k, be = _lmMbLooks.get(base);
    var ne = be && 'c' in be && be.a === acc ? be : /* an account look's key */ ((_lmMbLooks.get(base + '\u0003' + acc)) as LmMbLook | undefined) || null;
    if (!ne) {
        ne = _lmMbLookAt(base + '\u0003' + acc, c._lmServerColor || c._lmRawColor || c.color, LMp.time || 1, false, e.n);
        if (!ne) return;
        ne.a = ne.ka = acc;
        ne.ks = e.ks;
        ne.kg = e.kg;
        ne.kr = e.kr;
        ne.kn = e.kn;
    }
    if (lmMbApplyLook(c, ne) && window.lmCounters) window.lmCounters.inc('mbLookApart');
}
/* ClearOwned leaves the cell in the world. Remove only the local appearance
 * override; normal removal/death fades still draw their existing skin. */
function lmMbReleaseOwnLook(cell: LmCell): void {
    if (cell._lmProfileSkin) cell.skin = cell._lmSrvSkin !== undefined ? cell._lmSrvSkin : null;
    cell._lmProfileSkin = false;
    if (cell._lmSrvName !== undefined) cell.targetNick = cell._lmSrvName || '';
    if (cell._lmRawColor) cell.color = cell._lmRawColor;
}
/* One place sets a piece's look: its colour, the look it keeps (_lmMbLook) and the look's age
 * together (the main parser set the look and its age without the colour: drawn in one colour,
 * kept as another). Never on a pellet, virus, ejected mass or an own cell (its profile colour).
 * The renderers compare the colour string with the one they cached, so nothing else is reset. */
/** @param {LmCell | null | undefined} cell
 * @param {LmMbLook | null | undefined} e
 * @returns {boolean} false: not set */
function lmMbApplyLook(cell: LmCell | null | undefined, e: LmMbLook | null | undefined): boolean {
    if (!cell || !e || !e.c || cell.removed || cell.isFood || cell.isVirus || cell.isEjected || cell.isPlayerCell || cell.isPlayerCellMulti) return false;
    if (cell.color !== e.c) cell.color = e.c;
    if (cell._lmMbLook !== e.c) cell._lmMbLook = e.c;
    if (cell._lmMbLookT !== e.t) cell._lmMbLookT = e.t;
    if (cell._lmMbLookE !== e) {
        if (cell._lmMbLookE) {
            /* (#116 D2: an account's piece leaving its look, noted) */
            _lmMbLookMoved(cell, cell._lmMbLookE, e);
            lmMbLookLeave(cell);
        }
        cell._lmMbLookE = e;
        _lmMbJoin(e, cell);
    }
    return true;
}
/* The look of a copy matched in the hide step (each frame; force: see lmMbShareLook). Returns the
 * player's look on the copy's connection, which the copy now has. */
/** @param {LmCell} c
 * @param {boolean} force
 * @returns {LmMbLook | null} */
function _lmMbLookSet(c: LmCell, force: boolean): LmMbLook | null {
    if (_lmMbLooks.size !== _lmMbLooksN) {
        _lmMbLooksEp++;
        _lmMbLooksN = _lmMbLooks.size;
    }
    /* stored already under this key with this colour and time, and still there (no key string
     * each frame; no map read while its entry is known to be there). The key's server colour and
     * name are part of it, as the name can come later; a look dropped at the cap or with the world
     * is stored again. Its connection and socket are part of it, and a store set by a team or
     * profile colour (force) passes only a look set by one (CC-15: it stayed a plain look). The
     * player is the one the parsers take (lmMbLookName, CC-12): a nameless piece that took its
     * named player's look keeps it (it was moved to the nameless look of its colour, and left its
     * player's next colour). The piece still has that look (FM-C01-A: one it left or was moved
     * from, or an older caller's bare nameless look, is not passed). */
    var raw = c._lmServerColor || c._lmRawColor, src = typeof c.spectator === 'number' && c.spectator > 0 ? c.spectator :
        /** @type {ConnectionId} the main connection */ ((0) as ConnectionId), gen = c._lmGen;
    var nm = lmMbLookName(c, src, gen, raw), same = _lmMbLookParts(c, raw, src, gen, nm), se = _lmMbLookHeld(c, same);
    if (se && (!force || se.f)) {
        if (se.ep === _lmMbLooksEp) return se;
        if (_lmMbLooks.get(c._lmMbLookSK!) === se) {
            se.ep = _lmMbLooksEp;
            return se;
        }
    }
    /* the key string of the last store, while its parts are the same (two pieces of one player
     * on one connection store their looks in turn, each frame) */
    var k = c._lmMbLookSK !== undefined && same ? c._lmMbLookSK : _lmMbLookKey(src, gen, raw, nm);
    /* (FM-C01: a piece on the look of its account under these parts keeps it, _lmMbLookAccount) */
    var ae = c._lmMbLookE;
    if (k && nm && ae && ae.ka && ae.ka === c.accID && ae.k === k + '\u0003' + ae.ka && _lmMbLooks.get(ae.k) === ae) k = ae.k;
    /* a nameless piece: the look of its split group (lmMbLookPut), not of every nameless piece of
     * that server colour. FM-C01-A: with no live split group of this connection, socket and
     * server colour (none given or refused, the registry emptied, another colour or socket) it
     * has no look here, not the bare nameless one: that joined unrelated nameless players of one
     * server colour. The piece leaves the look it no longer belongs to; its copies share their
     * colour only (lmMbShareLook's copy-only step) until a record gives it a group. (k is the
     * last store's key: the group's own key while it is the same group.) */
    if (k && !nm) {
        var grp = c._lmMbLookE, gk = grp ? grp.k : '';
        if (k !== gk && k.indexOf('\u0001') >= 0) k = _lmMbLookKey(src, gen, raw, nm);
        if (grp && gk && k && (k === gk ? k.indexOf('\u0001') >= 0 : gk.lastIndexOf(k + '\u0001', 0) === 0) && _lmMbLooks.get(gk) === grp) k = gk;
        else {
            if (grp) lmMbLookLeave(c);
            k = null;
        }
    }
    c._lmMbLookSR = raw;
    c._lmMbLookSN = nm;
    c._lmMbLookSS = src;
    c._lmMbLookSG = gen;
    c._lmMbLookSE = null;
    c._lmMbLookSK = k;
    if (!k) return null;
    var e = _lmMbLookAt(k, c.color, c._lmMbLookT!, force, nm);
    if (!e) return null;
    /* (a named look's key parts, as lmMbLookPut notes them: lmMbLookName reads them) */
    if (nm && e.ks === -1 && e.k === k) {
        e.ks = src;
        e.kg = gen;
        e.kr = raw!;
        e.kn = nm;
    }
    /* the player's look there is older or set by a profile or team colour: this copy takes it */
    if (e.c !== c.color) lmMbApplyLook(c, e);
    else if (c._lmMbLookE !== e) {
        if (c._lmMbLookE) {
            _lmMbLookMoved(c, c._lmMbLookE, e);
            lmMbLookLeave(c);
        }
        c._lmMbLookE = e;
        _lmMbJoin(e, c);
    }
    c._lmMbLookSC = c.color;
    c._lmMbLookST = c._lmMbLookT;
    c._lmMbLookSE = e;
    return e;
}
/** are a piece's look parts (exact server colour, connection, socket, player) those of its last
 * store (_lmMbLookSet's _lmMbLookS*)
 * @param {LmCell} c
 * @param {string | null | undefined} raw
 * @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string} nm
 * @returns {boolean} */
function _lmMbLookParts(c: LmCell, raw: string | null | undefined, src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, nm: string): boolean {
    return c._lmMbLookSR === raw && c._lmMbLookSN === nm && c._lmMbLookSS === src && c._lmMbLookSG === gen;
}
/** the look of the last store while the parts (same), colour and time are its own and the piece
 * still has it, else null
 * @param {LmCell} c
 * @param {boolean} same _lmMbLookParts
 * @returns {LmMbLook | null} */
function _lmMbLookHeld(c: LmCell, same: boolean): LmMbLook | null {
    var se = c._lmMbLookSE;
    return same && c._lmMbLookSC === c.color && c._lmMbLookST === c._lmMbLookT && se && se === c._lmMbLookE ? se : null;
}
/* #115 PERF-04b C-share: what _lmMbLookSet(c, false) returns when it is known to write nothing,
 * found with no write and no map read (undefined: not known, the store is to be made). With no
 * renumbering due (the map's size is the one noted) and the parts of the last store: its look while
 * that store passes it as it is (_lmMbLookHeld and its entry still in the map, ep), or null when
 * that store kept it under no key and no look (it writes the same parts again and returns null). */
/** @param {LmCell} c
 * @returns {LmMbLook | null | undefined} */
function _lmMbLookKnown(c: LmCell): LmMbLook | null | undefined {
    if (_lmMbLooks.size !== _lmMbLooksN) return undefined;
    var raw = c._lmServerColor || c._lmRawColor, src = typeof c.spectator === 'number' && c.spectator > 0 ? c.spectator :
        /** @type {ConnectionId} the main connection */ ((0) as ConnectionId), gen = c._lmGen;
    var same = _lmMbLookParts(c, raw, src, gen, lmMbLookName(c, src, gen, raw)), se = _lmMbLookHeld(c, same);
    if (se) return se.ep === _lmMbLooksEp ? se : undefined;
    return same && !c._lmMbLookSE && c._lmMbLookSK === null ? null : undefined;
}
/* The player a piece's look is kept under, for both parsers and the share step (CC-12): its server
 * name, else the named player whose look it was given (a nameless split piece: lmMbRawName,
 * lmMbRawNote) while that look is still the one of this connection (src), socket (gen) and exact
 * server colour (raw) and still in the registry; '' none. Never written to _lmSrvName (the
 * server's name only). A record with another server colour or another name ends it. */
/** @param {LmCell} c
 * @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string | null | undefined} raw
 * @returns {string} */
function lmMbLookName(c: LmCell, src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string | null | undefined): string {
    if (c._lmSrvName) return c._lmSrvName;
    var e = c._lmMbLookE;
    if (!e || !e.n || !raw || e.ks !== src || e.kg !== gen || e.kr !== raw || e.kn !== e.n) return '';
    return e.ep === _lmMbLooksEp || _lmMbLooks.get(e.k) === e ? e.n : '';
}
/* the shared colour ({c: colour, t: when it was first shown}) of a cell made with this server
 * colour and name on this connection (number and socket generation), or null. A look read
 * goes to the young end too (only when a cell is made): a player still seen keeps it. */
/** @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string | null | undefined} raw
 * @param {string | null | undefined} name
 * @returns {LmMbLook | null} */
function lmMbLookOf(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string | null | undefined, name: string | null | undefined): LmMbLook | null {
    var k = _lmMbLookKey(src, gen, raw, name);
    var e = k ? /* a look's key */ ((_lmMbLooks.get(k)) as LmMbLook | undefined) : undefined;
    if (!e) return null;
    _lmMbLookTouch(/* e found: k is set */ (k!), e);
    return e;
}
/* The look of a player cell's record with a colour, for both parsers (updateCells, spect.js): the
 * player's look on this connection when it has one, else the colour the parser chose (team, nick
 * or server colour), which becomes it. auth: a team colour sent over the relay, which replaces
 * the player's look and reaches its live pieces. raw is the exact server colour. A nameless
 * record (cell: its cell when known; px, py, pr: its place and size) has the look of its split
 * group (_lmMbGroupKey): nameless players of one exact colour on one connection shared one look,
 * so one's copy matched on another connection recoloured the other, thousands of units away. */
/** @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string | null | undefined} raw
 * @param {string} name the server name ('' none)
 * @param {string | null | undefined} colour
 * @param {boolean} auth
 * @param {LmCell | null | undefined} cell
 * @param {number} px (undefined: an older caller, no group)
 * @param {number} py
 * @param {number} pr
 * @returns {LmMbLook | null} */
function lmMbLookPut(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string | null | undefined, name: string, colour: string | null | undefined, auth: boolean, cell: LmCell | null | undefined, px: number, py: number, pr: number): LmMbLook | null {
    if (!raw || !colour) return null;
    if (_lmMbLooks.size !== _lmMbLooksN) {
        _lmMbLooksEp++;
        _lmMbLooksN = _lmMbLooks.size;
    }
    var LMp = typeof window !== 'undefined' ? window.legendmod : null;
    /* a record of a known piece: the key string of its look when that look was stored under these
     * same parts (the same string, no new one); a nameless one's split group keeps its parts too
     * (kn '': no named look has it), so its key is _lmMbGroupKey's first answer with no string made */
    var ce = cell ? cell._lmMbLookE : null, same = !!ce && ce.ks === src && ce.kg === gen && ce.kr === raw && ce.kn === name;
    var k = same && name ? ce!.k : null, b = null;
    /* (lmMbRawName's verdict for this record: a named player and a nameless group both near it) */
    var amb = _lmMbRawAmb;
    _lmMbRawAmb = false;
    if (!name && px !== undefined) {
        if (same && _lmMbLooks.get(ce!.k) === ce) k = ce!.k;
        else {
            k = _lmMbGroupKey(_lmMbLookKey(src, gen, raw, name)!, cell, px, py, pr, amb);
            b = _lmMbNewGroup;
            _lmMbNewGroup = null;
            if (!k) return null;
        }
    } else if (k === null) k = _lmMbLookKey(src, gen, raw, name);
    var e = _lmMbLookAt(k!, colour, (LMp && LMp.time) || 1, !!auth, name, undefined, b || undefined);
    if (!e) return null;
    if (b) {
        _lmMbGroupAdd(b, e);
        /* (a new split group: its key parts, as a named look's) */
        if (e.ks === -1 && e.k === k) {
            e.ks = src;
            e.kg = gen;
            e.kr = raw;
            e.kn = '';
        }
    }
    /* (named: k is the key of these parts, e the entry under it; its parts never change) */
    else if (name && e.ks === -1 && e.k === k) {
        e.ks = src;
        e.kg = gen;
        e.kr = raw;
        e.kn = name;
    }
    return e;
}
/* Where a split piece of a player can be when it is first sent: near one of its live pieces (its
 * place or its last server place), within twice both radii and LM_MB_SPLIT_NEAR */
var LM_MB_SPLIT_NEAR = 200;
/** the squared distance to the nearest of e's live pieces the place can be split from (-1: none)
 * @param {LmMbLook | null | undefined} e
 * @param {number} px
 * @param {number} py
 * @param {number} pr
 * @param {LmCell | null | undefined} not
 * @returns {number} */
function _lmMbNearPiece(e: LmMbLook | null | undefined, px: number, py: number, pr: number, not: LmCell | null | undefined): number {
    var l = e ? e.l : null, best = null, bd = Infinity;
    for (var i = 0; l && i < l.length; i++) {
        var x = l[i];
        if (x === not || x._lmMbLookE !== e || x.removed) continue;
        var cx = Number.isFinite(x.targetX) ? x.targetX : x.x, cy = Number.isFinite(x.targetY) ? x.targetY : x.y;
        var dx = cx - px, dy = cy - py, d2 = dx * dx + dy * dy, reach = 2 * (_lmMbCellRadius(x) + (pr > 0 ? pr : 0)) + LM_MB_SPLIT_NEAR;
        if (d2 <= reach * reach && d2 < bd) { bd = d2; best = x; }
    }
    return best ? bd : -1;
}
/* The split groups of the nameless pieces of one server colour on one connection (key k0 + '\u0002':
 * their looks, g; new group numbers, id): a nameless piece belongs to the group of its cell, else of
 * the nearest live piece it can be split from, else to a new group (_lmMbNewGroup: its bucket, the
 * look is added once made). Only when a nameless record comes with a colour, over that colour's
 * nameless pieces on that connection. A piece in reach of two groups (or of a group and a named
 * player of that colour: amb) is not told apart by its place (CC-13: the nearest, or on a tie the
 * first listed, took its colour for good): it gets a group of its own, in the colour the parser
 * gave (its server colour), until a name, a relay colour or a proven copy decides. A known piece
 * keeps its group as it moves. null: no room for the groups (_lmMbLookRoom). */
/** @type {LmMbLookGroups | null} */
var _lmMbNewGroup: LmMbLookGroups | null = null;
var _lmMbGroupSerial = 0;
/** @param {string} k0
 * @param {LmCell | null | undefined} cell
 * @param {number} px
 * @param {number} py
 * @param {number} pr
 * @param {boolean} amb
 * @returns {string | null} */
function _lmMbGroupKey(k0: string, cell: LmCell | null | undefined, px: number, py: number, pr: number, amb: boolean): string | null {
    var p = k0 + '\u0001', ce = cell ? cell._lmMbLookE : null;
    if (ce && ce.k && ce.k.lastIndexOf(p, 0) === 0 && _lmMbLooks.get(ce.k) === ce) return ce.k;
    var bk = k0 + '\u0002', b = /* a groups key */ ((_lmMbLookUse(bk)) as LmMbLookGroups | undefined);
    if (!b) {
        if (!_lmMbLookRoom()) return null;
        _lmMbLookIns(bk, b = { g: [], id: 0, ep: 0, qi: -1 });
    }
    var best = null, n = 0;
    for (var i = 0; !amb && i < b.g.length; i++) {
        var ge = b.g[i];
        if (_lmMbLooks.get(ge.k) !== ge || _lmMbNearPiece(ge, px, py, pr, cell) < 0) continue;
        best = ge;
        n++;
    }
    if (n === 1) return /* n 1: one group found */ (best!).k;
    _lmMbNewGroup = b;
    /* Keep the bucket shape, while assigning a runtime-unique serial so a recreated directory never collides with a surviving live group key. */
    b.id = ++_lmMbGroupSerial;
    return p + b.id;
}
/** a split group look listed under its groups record (the dead ones dropped at each power of two from 16)
 * @param {LmMbLookGroups} b
 * @param {LmMbLook} e
 * @returns {void} */
function _lmMbGroupAdd(b: LmMbLookGroups, e: LmMbLook): void {
    var g = b.g;
    if (g.length >= 16 && (g.length & (g.length - 1)) === 0) {
        var j = 0;
        for (var i = 0; i < g.length; i++) if (_lmMbLooks.get(g[i].k) === g[i] && _lmMbLookLive(g[i])) g[j++] = g[i];
        g.length = j;
    }
    if (g.indexOf(e) < 0) g.push(e);
}
/* A key read: to the young end of the cap's order (the raw-colour and nick keys were never
 * stored again, so the cap dropped them first) */
/** @param {string} k
 * @returns {LmMbLookRec | undefined} */
function _lmMbLookUse(k: string): LmMbLookRec | undefined {
    var a = _lmMbLooks.get(k);
    if (a !== undefined) _lmMbLookTouch(k, a);
    return a;
}
/* A connection's socket generation ended (the main socket's number changed): its looks, raw
 * colours and nicks go, and the looks let go of their pieces (with Full Map on, the main flush
 * keeps the looks of the other connections, and the old main ones stayed until the cap). Once
 * per generation. */
/** @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @returns {void} */
function lmMbLooksDropSrc(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined): void {
    lmMbLooksRetireSource(src, gen || 0, true);
}
/* Retire one socket generation, or every generation of a source. The main socket
 * releases its record references immediately; Spect retains the existing lazy
 * size/epoch invalidation and record lifetime after deleting its keys. */
function lmMbLooksRetireSource(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, releasePieces: boolean): void {
    var p = src + '.' + (gen === undefined ? '' : gen), n = p.length;
    _lmMbLooks.forEach(function (v, k) {
        var ch = k.charAt(n);
        if (k.lastIndexOf(p, 0) === 0 && (gen === undefined || ch === '|' || ch === '#')) {
            if (releasePieces) {
                if (v.l) v.l = null;
                v.ep = 0;
            }
            _lmMbLooks.delete(k);
        }
    });
}
/* A record without a name on one connection, by its exact server colour: the one named player of
 * that colour there (key without a name part: one '|'), '' when none is known or it cannot be
 * told (n null). A private server or Expanding Land sends split pieces without their name; agar.io
 * mostly with it, but a piece can come nameless and get its name a few packets later (live Full
 * Map capture), so there too a nameless piece takes the one named player of its colour; one that
 * cannot be told keeps its own until its name comes. */
/* The raw colour key src + '.' + gen + '|' + raw, made once per server colour of a connection's
 * socket generation (#115 W9 C3): lmMbRawName asks it for every nameless record of every packet,
 * and a new string each time was concatenated, flattened and hashed for the map read. One table
 * per connection, for its current generation (another generation: a new table); emptied past
 * LM_MB_RAW_KEYS colours. */
var _lmMbRawKeys: Map<ConnectionId, { g: number; m: Map<string, string> }> = new Map();
var LM_MB_RAW_KEYS = 2048;
/** @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string} raw
 * @returns {string} */
function _lmMbRawKey(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string): string {
    var g: number = gen || 0, t = _lmMbRawKeys.get(src);
    if (t === undefined || t.g !== g) {
        t = { g: g, m: new Map<string, string>() };
        _lmMbRawKeys.set(src, t);
    }
    var k = t.m.get(raw);
    if (k === undefined) {
        if (t.m.size >= LM_MB_RAW_KEYS) t.m.clear();
        t.m.set(raw, k = src + '.' + g + '|' + raw);
    }
    return k;
}
/* (px, py, pr: the nameless record's place and size; a piece not near a live piece of that player
 * is not a split piece of it: a nameless player of the same exact colour that came later took
 * the noted player's colour, its team colour too). Near a live nameless piece of that colour as well
 * (CC-13): which of the two it was split from is not known, so neither (_lmMbRawAmb: the record's
 * lmMbLookPut gives it a group of its own, not the nameless one near it). */
var _lmMbRawAmb = false;
/** @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string | null | undefined} raw
 * @param {number} px (undefined: an older caller, not by place)
 * @param {number} py
 * @param {number} pr
 * @returns {string} */
function lmMbRawName(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string | null | undefined, px: number, py: number, pr: number): string {
    _lmMbRawAmb = false;
    var a = raw ? /* a raw colour key */ ((_lmMbLookUse(_lmMbRawKey(src, gen, raw))) as LmMbRawRec | undefined) : undefined;
    if (!a || !a.n) return '';
    if (px === undefined) return a.n;
    if (_lmMbNearPiece(/* a look's key */ ((_lmMbLooks.get(/* raw is set (a found) */ (_lmMbLookKey(src, gen, raw, a.n)!))) as LmMbLook | undefined), px, py, pr, null) < 0) return '';
    var g = _lmMbGroupsOf(src, gen, raw), amb = _lmMbNearPiece(/* a look's key */ ((_lmMbLooks.get(/* raw is set */ (_lmMbLookKey(src, gen, raw, '')!))) as LmMbLook | undefined), px, py, pr, null) >= 0;
    for (var i = 0; !amb && g && i < g.length; i++) amb = _lmMbLooks.get(g[i].k) === g[i] && _lmMbNearPiece(g[i], px, py, pr, null) >= 0;
    if (!amb) return a.n;
    _lmMbRawAmb = true;
    return '';
}
/* the nameless split groups of one server colour on one connection (live ones) */
/** @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string | null | undefined} raw
 * @returns {LmMbLook[] | null} */
function _lmMbGroupsOf(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string | null | undefined): LmMbLook[] | null {
    var b = /* a groups key */ ((_lmMbLooks.get(_lmMbLookKey(src, gen, raw, '') + '\u0002')) as LmMbLookGroups | undefined);
    return b ? b.g : null;
}
/* A named record's player noted for its server colour (e: its look; px, py, pr: the record's
 * place and size); another name with that colour: no nameless piece of it can be told apart (n
 * null). before: split pieces come without the name (private server, Expanding Land): the
 * nameless split groups that came first near this piece take the player's look once it is known.
 * Else (agar.io) a nameless player of that colour may be there (live nameless pieces): no
 * nameless piece can be told apart either. */
/** @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string | null | undefined} raw
 * @param {string} name
 * @param {LmMbLook | null} e
 * @param {boolean} before
 * @param {number} px (undefined: an older caller, every group)
 * @param {number} py
 * @param {number} pr
 * @returns {void} */
function lmMbRawNote(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string | null | undefined, name: string, e: LmMbLook | null, before: boolean, px: number, py: number, pr: number): void {
    if (!raw || !name) return;
    /* (the raw colour key kept on the look of these parts, as its nick key: no new string) */
    var same = !!e && e.ks === src && e.kg === gen && e.kr === raw && e.kn === name;
    var k = same && e!.rk ? e!.rk : _lmMbRawKey(src, gen, raw), a = /** @type {LmMbRawRec | undefined} a raw colour key */ ((_lmMbLookUse(k)) as LmMbRawRec | undefined);
    if (same) e!.rk = k;
    if (a) {
        if (a.n !== null && a.n !== name) a.n = null;
        return;
    }
    var e0 = e ? /** @type {LmMbLook | undefined} a look's key */ ((_lmMbLooks.get(/** @type {string} raw is set */ ((_lmMbLookKey(src, gen, raw, '')) as string))) as LmMbLook | undefined) : undefined, g = e ? _lmMbGroupsOf(src, gen, raw) : null, live = false, i;
    if (e0 === e) e0 = undefined;
    if (e0 && _lmMbLookLive(e0)) live = true;
    for (i = 0; !live && g && i < g.length; i++) if (g[i] !== e && _lmMbLooks.get(g[i].k) === g[i] && _lmMbLookLive(g[i])) live = true;
    if (!_lmMbLookRoom()) return;
    _lmMbLookIns(k, { n: before || !live ? name : null, ep: 0, qi: -1 });
    if (!before) return;
    _lmMbMoveNameless(e0, e);
    /* the one split group near this piece; two or more near it (CC-13): one may be another
     * nameless player of this colour, none is moved */
    var one = null;
    for (i = 0; g && i < g.length; i++) {
        if (g[i] === e || _lmMbLooks.get(g[i].k) !== g[i]) continue;
        if (px === undefined) _lmMbMoveNameless(g[i], e);
        else if (_lmMbNearPiece(g[i], px, py, pr, null) >= 0) {
            if (one) return;
            one = g[i];
        }
    }
    if (one) _lmMbMoveNameless(one, e);
}
/** the live nameless pieces of look e0 take look e
 * @param {LmMbLook | null | undefined} e0
 * @param {LmMbLook | null} e
 * @returns {void} */
function _lmMbMoveNameless(e0: LmMbLook | null | undefined, e: LmMbLook | null): void {
    var l = e0 ? e0.l : null;
    for (var i = l ? l.length - 1 : -1; i >= 0; i--) {
        var x = /* i >= 0: l is set */ (l!)[i];
        if (x && x._lmMbLookE === e0 && !x.removed && !x._lmSrvName) lmMbApplyLook(x, e);
    }
}
/* Is the player of this exact server colour the one a nick's colour (team or nick colour) belongs
 * to on this connection? The nick's player (key src.gen#name: its server colour) is the first one
 * seen, while one of its pieces lives (in the world: a flush drops cells without marking them);
 * then the next one. Different players share nicks: the nick colour was per nick, so a second
 * player of that nick at the same time, and its nameless pieces, took the first one's colour. */
/* (cell: the record's known piece, optional: the nick key kept on its look when the look's parts
 * are these, lmMbLookPut) */
/** @param {ConnectionId} src
 * @param {ConnectionGeneration | 0 | undefined} gen
 * @param {string | null | undefined} raw
 * @param {string} name
 * @param {LmCell | null} [cell]
 * @returns {boolean} */
function lmMbNickOwns(src: ConnectionId, gen: ConnectionGeneration | 0 | undefined, raw: string | null | undefined, name: string, cell?: LmCell | null): boolean {
    if (!raw || !name) return true;
    var ce = cell ? cell._lmMbLookE : null, same = !!ce && ce.ks === src && ce.kg === gen && ce.kn === name;
    var k = same && ce!.nk ? ce!.nk : src + '.' + (gen || 0) + '#' + name, a;
    if (same) ce!.nk = k;
    a = /* a nick key */ ((_lmMbLookUse(k)) as LmMbNickRec | undefined);
    if (!a) {
        if (_lmMbLookRoom()) _lmMbLookIns(k, { r: raw, ep: 0, qi: -1 });
        return true;
    }
    if (a.r === raw) return true;
    var e = /* a look's key */ ((_lmMbLooks.get(/* a.r is a server colour */ (_lmMbLookKey(src, gen, a.r, name)!))) as LmMbLook | undefined);
    if (e && _lmMbLookLive(e)) return false;
    a.r = raw;
    return true;
}
/** has the look a live piece (in the world)
 * @param {LmMbLook} e
 * @returns {boolean} */
function _lmMbLookLive(e: LmMbLook): boolean {
    var l = e.l, LMp = window.legendmod, ic = LMp ? LMp.indexedCells : null;
    for (var i = 0; l && i < l.length; i++) {
        var x = l[i];
        if (x._lmMbLookE === e && !x.removed && (!ic || ic[x.id] === x)) return true;
    }
    return false;
}
/** has the look a piece drawn last frame (the hide step's _lmMbSticky; #112 FM-C01 convergence report)
 * @param {LmMbLook} e
 * @returns {boolean} */
function _lmMbLookShown(e: LmMbLook): boolean {
    var l = e.l;
    for (var i = 0; l && i < l.length; i++) {
        var x = l[i];
        if (x._lmMbLookE === e && !x.removed && x._lmMbSticky === _lmMbFrame) return true;
    }
    return false;
}
/* A teammate's relay colour changed (the main parser compares the team colours per packet): its
 * live pieces on every connection take it, once (their looks, so their nameless pieces too); not
 * another player of that nick (lmMbNickOwns). */
/** @param {ArrayLike<LmCell> | null | undefined} cells LM.cells
 * @param {string} nick
 * @param {string} colour
 * @returns {void} */
function lmMbTeamRecolour(cells: ArrayLike<LmCell> | null | undefined, nick: string, colour: string): void {
    for (var i = 0; cells && i < cells.length; i++) {
        var c = cells[i], e = c ? c._lmMbLookE : null;
        if (!e || c._lmSrvName !== nick || e.c === colour || c.removed) continue;
        var o = /* a nick key */ ((_lmMbLooks.get((typeof c.spectator === 'number' && c.spectator > 0 ? c.spectator : 0) + '.' + (c._lmGen || 0) + '#' + nick)) as LmMbNickRec | undefined);
        if (o && o.r !== (c._lmServerColor || c._lmRawColor)) continue;
        e.c = colour;
        e.f = true;
        /* the latest relay colour: a new revision (_lmMbLookAt) */
        e.r = ++_lmMbLookRev;
        _lmMbLookSpread(e);
    }
}
/** the look registry emptied (lmObsResetAll)
 * @returns {void} */
function lmMbLooksReset(): void {
    _lmMbLooks.clear();
    /* (no note waits: their keys are gone) */
    _lmMbDueK.length = 0;
    _lmMbDueR.length = 0;
    _lmMbDueN = 0;
    _lmMbLooksEp++;
    _lmMbLooksN = 0;
}

window._lmCore_mb_looks = true;
