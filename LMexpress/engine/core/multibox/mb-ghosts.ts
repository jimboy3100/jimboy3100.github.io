// @ts-check
/* mb-ghosts.js — Cell identity, source staleness, and ghost cell tracker.
 * Extracted from LMexpress/engine/ogario.v4.js (L2110-L2888).
 */
var LM_UNIT_ID_STEP = 4294967296;
/** A unit's cell id (ids.d.ts CellId): the id its connection sent + its number * 2^32.
 * @param {number} id the raw id the unit's connection sent
 * @param {number} unitNumber the unit's connection number (a ConnectionId; callers pass plain numbers)
 * @returns {CellId} */
function lmUnitCellId(id: number, unitNumber: number): CellId {
    return /* made here */ ((id + unitNumber * LM_UNIT_ID_STEP) as CellId);
}
/** @param {number} id a cell.id (CellId) or a raw id
 * @returns {number} the id as its connection sent it */
function lmRawCellId(id: number): number {
    return id % LM_UNIT_ID_STEP;
}
/** Is this cell one of my multibox units' own cells, also as the main connection's copy of it?
 * The main copy never carries isPlayerCellMulti: it is known by the unit cell it hides behind
 * (_lmMbTwin) or by the unit's copy stored under lmUnitCellId(raw id, unit number), as the
 * "Eaten by" check finds an eater.
 * MB-R23: only live evidence counts: a removed cell, a removed twin / proxy (_lmOwnProxy left on a
 * copy after its own cell went) or an own cell of a unit closed for good (_lmRemoved) is none.
 * MB-R23 / MB-R35: the one ownership read for a unit's own cell (rings, glow, "Eaten by"): the
 * flags alone are no evidence. The owner (_lmOwner, set by spect.js _lmAdoptOwn) must be a valid
 * unit of ours (lmMbUnitValid: in its slot, not removed), the cell of its current socket
 * (spectator, _lmGen = the owner's connectionGeneration) under an id still its own (_lmOwnsId: a
 * Set lookup; the ids are replaced at a death / flush). Ownerless, old-socket or old-life copies
 * fail closed. Not steerability (no transformReady / active: a cell is adopted before either).
 * Cheap tests first; nothing allocated (read per drawn cell).
 * @param {LmCell | null | undefined} c
 * @returns {boolean} */
function _lmMbOwnLive(c: LmCell | null | undefined): boolean {
    if (!c || c.removed || !c.isPlayerCellMulti || c.isFood || c.isVirus || c.isEjected) return false;
    var o = c._lmOwner;
    return !!o && o.player === true && c.spectator === o.number && c._lmGen === o.connectionGeneration &&
        typeof o._lmOwnsId === 'function' && o._lmOwnsId(c.id) && lmMbUnitValid(o);
}
/** lmMbOwnUnitCell: the same for a cell of any connection (rawId: the id its connection sent)
 * @param {LmCell | null | undefined} cell
 * @param {number | null} [rawId]
 * @returns {boolean} */
function lmMbOwnUnitCell(cell: LmCell | null | undefined, rawId?: number | null): boolean {
    if (!cell || cell.removed) return false;
    if (cell.isPlayerCellMulti) return _lmMbOwnLive(cell);
    if (typeof cell.spectator === 'number' && cell.spectator > 0) return false;
    /* a link to a unit's own cell whose account now differs from this copy's is no proof (#146
     * LM-COMBO-OWN-EVIDENCE): a record may bring the account after the link was made, and until the
     * next frame's hide step drops the link the eats read it (no 'kill', kill sound, death recap or
     * replay bookmark of that enemy); _lmMbAccountConflict (mb-feed-match.js): only a known
     * different account on agar.io, never an equal or unknown one */
    var conflict = typeof _lmMbAccountConflict === 'function' ? _lmMbAccountConflict : null;
    var tw = cell._lmMbTwin;
    if (tw && typeof tw.spectator === 'number' && tw.spectator > 0 && _lmMbOwnLive(tw) && !(conflict && conflict(cell, tw))) return true;
    if (_lmMbOwnLive(cell._lmOwnProxy) && !(conflict && conflict(cell, cell._lmOwnProxy))) return true;
    /* The raw-id fallback: the main connection's copy (rawId: the id the main socket sent) is a
     * unit's own cell when a playing unit (s.player; Full Map spectator tiles are skipped) has a
     * live own cell under the same raw id. It assumes the server sends a cell's id unchanged to
     * every connection in its world (one id per cell: e.g. a Garix / LegendWorld server with
     * scramble_level 0, protocols/garix-legendworld.md). Where ids are scrambled per
     * connection (MultiOgar / Garix XOR each id with the client's scrambleID) the same cell has other raw ids, so the lookup finds nothing: only a chance equality of a
     * scrambled 32-bit number with one of the unit's few current own ids (_lmOwnsId in
     * _lmMbOwnLive) matches. Its readers (world-cell-updates.js: the 'kill' event, the death
     * recap, the replay's kill bookmark, the Dying Light burst colour) then only treat that one
     * cell as ours. */
    var sps = window.spects, LM = window.legendmod;
    if (rawId == null || !sps || !sps.length || !LM || !LM.indexedCells) return false;
    for (var i = 0; i < sps.length; i++) {
        var s = sps[i], c = s && s.player && LM.indexedCells[lmUnitCellId(rawId, s.number)];
        if (_lmMbOwnLive(c || null) && !(conflict && conflict(cell, c || null))) return true;
    }
    return false;
}
/* cell._lmOwnProxy: the own cell of a multibox unit that this drawn main-connection copy stands
 * for this frame, else null / undefined. While a unit's transform is not verified, the hide step
 * (lmMbFrameHide) hides its own cell where the main connection has its copy at a mirrored place
 * only, and draws that main copy instead; the main copy then carries _lmOwnProxy = the unit's own
 * cell (set only to a live own cell, cleared by the next hide step). It is drawn as ours
 * (lmOwnBodyColor, the skin, the glow, no opponent ring: the look of (cell._lmOwnProxy || cell))
 * and is never an enemy (Dying Light's skin and threat, compareCells, "Eaten by"), but it counts
 * nowhere else: not in playerCells / playerCellsMulti, the unit's own index, its mass or the stats. */
/*
 * lmCellIdentity(cell): a stable, read-only key (a positive integer) for the physical cell a
 * drawn world cell shows, while the copy that draws it changes (the main socket, multibox units,
 * Full Map tiles). The key is given once per physical cell (lazily, the first time it is asked or
 * carried) and goes with the cell from copy to copy: when the hide step hides a copy behind
 * another one (_lmMbTwin: one physical cell) the copy drawn last frame hands its key to the one
 * drawn now (_lmCanonCarry), a copy hidden behind a drawn one takes the drawn one's key, and a
 * removed drawn copy hands it to the hidden copy shown in its place (removeCell, _lmMbHandTo).
 * A cell that never matched another copy keeps its own key; a key is never given to a new cell
 * (a pooled cell's reset drops it). No allocation: one counter and one field per cell.
 */
var _lmCanonNext = 0;
/** @param {LmCell | null | undefined} cell
 * @returns {number} */
function lmCellIdentity(cell: LmCell | null | undefined): number {
    if (!cell) return 0;
    return cell._lmCanonId || (cell._lmCanonId = ++_lmCanonNext);
}
if (typeof window !== 'undefined') window.lmCellIdentity = lmCellIdentity;
/** cell is hidden behind tw this frame (the same physical cell): a switch of the drawn copy (cell
 * was drawn last frame, tw was not) carries cell's key to tw, else cell takes tw's key
 * @param {LmCell} tw
 * @param {LmCell} cell
 * @returns {void} */
function _lmCanonCarry(tw: LmCell, cell: LmCell): void {
    if (tw === cell || tw.removed || cell.removed || tw._lmMbAmb || cell._lmMbAmb) return;
    var a = cell._lmCanonId, b = tw._lmCanonId;
    if (a === b) return;
    if (a && (!b || (cell._lmMbSticky === _lmMbFrame && tw._lmMbSticky !== _lmMbFrame))) tw._lmCanonId = a;
    else if (b) cell._lmCanonId = b;
}
/** May this connection's pellets and cells take part in the reconciliation (spect.js _lmFeedOk:
 * border known and orientation VERIFIED)? A PROVISIONAL or CONFLICTED spectator's cells and
 * pellets could be mirrored or shifted: they are not drawn, hide nothing and are matched with
 * nothing until it is verified (lmFoodFrame, the frame's hide step). A multibox unit's own cells
 * are always drawn, and so are the other cells of a unit already steered (lmMbFrameHide). A
 * connection that is not there (closed, removed from window.spects while its cells are still
 * listed) does not feed: nothing says where its cells are. A spect.js without _lmFeedOk (an
 * older cached copy) feeds as before. A stalled spectator or tile (lmSrcStale) does not feed
 * either until its updates come again. `now` (optional): the caller's clock (lmSrcContributes).
 * @param {LmMbUnit | null | undefined} sp
 * @param {number} [now]
 * @returns {boolean} */
function lmSrcFeeds(sp: LmMbUnit | null | undefined, now?: number): boolean {
    return !!sp && (typeof sp._lmFeedOk !== 'function' || !!sp._lmFeedOk()) && !lmSrcStale(sp, now || Date.now());
}
/* A connection whose socket is open but whose last whole world update is older than this is
 * stalled: its cells stay where they were last seen (a cell eaten or gone since is still listed).
 * agar.io sends a world update about every 40 ms. */
var LM_MB_STALL_MS = 1000;
/* A spectator or Full Map tile (not a played unit) whose last whole world update is this much
 * older than the main socket's, while the main socket's are fresh (its last one at most this
 * long ago), is stalled too: its frozen copies drew the player's own cell a second time and kept
 * a pellet the player ate drawn for the whole stall. Measured against the main socket, so a busy
 * page that delays every socket at once drops nothing; with the main socket not fresh, the
 * absolute LM_MB_STALL_MS. Played units keep the absolute rule of the hide step (their own cells
 * stay drawn and steered). */
var LM_SRC_STALE_MS = 400;
/** @param {number} now Date.now()
 * @returns {boolean} */
function lmSrcMainFresh(now: number): boolean {
    /* (the cast: undefined before the first connection, and undefined > 0 is false as 0 > 0) */
    var LMs = window.legendmod, mw = LMs ? ((LMs._lmLastWorldUpdate) as number) : 0;
    /* MB-R24: when P1 is dead during multibox the main view is centred on
     * the death location — it must not count as authoritative coverage. */
    /* MB-R23: only while a living unit holds it (lmMbMainHeld), not a flag left set */
    if (LMs && LMs.multiBoxPlayerExists && !LMs.play && typeof lmMbLiving === 'function' && lmMbLiving() > 0) return false;
    if (window.mainPlayerDeadMbActive && (typeof lmMbMainHeld !== 'function' || lmMbMainHeld())) return false;
    return mw > 0 && now - mw <= LM_SRC_STALE_MS;
}
/** @param {LmMbUnit} sp
 * @param {number} now Date.now()
 * @returns {boolean} */
function lmSrcStale(sp: LmMbUnit, now: number): boolean {
    /* MB-R24: a dead player's viewport is stale (centred on death location).
     * Only active === false (died / disconnected) counts; null / undefined
     * (not yet spawned, initial) is handled by lmSrcContributes which
     * rejects unspawned players from contribution while allowing them to
     * remain in draw-only mode through lmSrcFeeds. */
    if (sp.player === true) return sp.active === false;
    var w = typeof sp._lmWorldStamp === 'function' ? sp._lmWorldStamp() : 0;
    if (!(w > 0)) return false;
    /* a Full Map tile whose messages wait in the tile queue (Spect#_lmTQWaiting: the page is busy,
     * its server is not silent) is behind, not stalled: its stamp is the newest one received. Its
     * copies then rank as a source behind (_lmMbSrcQ.low reads the applied stamp): drawn where no
     * source in step has the cell, hidden inside a fresh view of one. Before, a queue 400 ms behind
     * the main socket (the bound below; the queue itself sheds a tile only at LM_TILE_Q_SHED_MS, 1 s)
     * took every cell of every tile out of the frame until it caught up: cells seen by the tiles
     * alone vanished and came back while spectating the whole map. The world age stays bounded:
     * LM_MB_STALL_MS on the applied stamp (_lmMbStalled), the queue's shed. */
    var qw = typeof sp._lmTQWaiting === 'function' ? sp._lmTQWaiting() : 0;
    if (qw > w) w = qw;
    /* (the cast: lmSrcMainFresh says it is > 0) */
    if (lmSrcMainFresh(now)) return (window.legendmod._lmLastWorldUpdate!) - w > LM_SRC_STALE_MS;
    return now - w > LM_MB_STALL_MS;
}
/* Ghost cells (drawGhostCells): an agar.io ghost list older than this is not drawn; a spectator's
 * server view counts as coverage when its last world update came at most LM_GHOST_COV_SLACK ms
 * before the list and less than LM_GHOST_COV_MAX_AGE ms ago. */
var LM_GHOST_LIST_MAX_AGE = 3000, LM_GHOST_COV_SLACK = 200, LM_GHOST_COV_MAX_AGE = 500;
/* An agar.io ghost list (opcode 69, rawX) that has not come again for LM_GHOST_LIST_MAX_AGE: its
 * players may be anywhere by now, so neither the game canvas (drawGhostCells) nor the minimap
 * draws it. Lists without a time or rawX (other servers) never expire. */
/** @param {LmConnection} lm
 * @param {number} now Date.now()
 * @returns {boolean} */
function lmGhostListExpired(lm: LmConnection, now: number): boolean {
    var gc = lm.ghostCells;
    return lm.ghostCellsTime > 0 && !!gc && !!gc[0] && gc[0].rawX !== undefined && now - lm.ghostCellsTime > LM_GHOST_LIST_MAX_AGE;
}
/* Which leaderboard row is an opcode-69 ghost's. The list (x, y, mass and a byte per player, no name
 * or id) and the board (opcode 53 / 49: nick, id, flag 8 / isMe for this connection's player) are two
 * packets with no snapshot number. The ghost list is in board order (ghost i is row i: a server builds
 * it from its leaderboard, LegendWorld server.c "Ghost cells from leaderboard", top players first; the
 * board can be longer: Full Map reads the player count from it), but the two come at their own
 * intervals (no agar.io capture of the pair is recorded; nothing pairs them), so the
 * order may have changed between them (two players of about one mass swap ranks, the main player
 * moves up). So a row is taken from the board in effect when the list came (_lmGhostRows) and is
 * known only while nothing says it changed: until the next board comes it is the latest word (weak:
 * 1), and when the next one shows the same row (nick and id) the two boards around the list agree
 * on it (bracketed: 2). That is observed agreement of two snapshots, stronger evidence than one
 * board, not proof that the order stayed the same across the list: it may have changed and changed
 * back between the two boards (a then b then a at that rank, the list made while b was there), and
 * no packet carries a snapshot id that would show it. A row that differs in that next board: the
 * ghost is one of the two players
 * (3: either name, the main player's mark only a hypothesis; the board order changed at some time
 * between the two boards, the list may hold either). A list longer than the board, a board cut short
 * in between (one we did not see may have changed it), a board of an older connection or none since
 * this connection began: not known (0; the ghost is matched as another server's, by mass and place
 * only, and never as the main player's). Close arrival times are not taken as one snapshot.
 * n (optional): the length of the list the rows are of (default: lm.ghostCells'); the ghost tracker
 * (_lmGhostTrk.anchor) reads the list before, whose rows are still in place when the next one came. */
/** @param {LmConnection} lm
 * @param {number} i
 * @param {number} [n]
 * @returns {0 | 1 | 2 | 3} */
function lmGhostRowLevel(lm: LmConnection, i: number, n?: number): 0 | 1 | 2 | 3 {
    var a = lm._lmGhostRows, gc = lm.ghostCells;
    if (n === undefined) n = gc ? (gc.length as number) : 0;
    if (!a || lm._lmGhostRowsBad || (lm._lmGhostRowsSeq || 0) !== (lm._connectSeq || 0) ||
        (lm._lmGhostRowsEpoch || 0) !== (lm._lmProtoEpoch || 0) || n > a.length || !a[i]) return 0;
    var b = lm._lmGhostRowsNext;
    if (!b) return 1;
    var r = b[i];
    if (n > b.length || !r) return 0;
    return r.nick === a[i]?.nick && r.id === a[i]?.id ? 2 : 3;
}
/* Who a ghost is shown as: its label and skin (drawGhostCells), the mass and sector of a leaderboard
 * row, a click on them (targetingLead) and its follow, the teamboard's sector, the spectator
 * director. The same evidence as the matcher's: an opcode-69 ghost is the player of its list's row
 * (the board in effect when the list came) while nothing says the order changed (lmGhostRowLevel 1
 * or 2), else nobody known (one of two players (3) or not known (0): the generic ghost, no name, no
 * skin, no mass or sector on a row). Never the current board's row of its rank: the board moves
 * between lists (rank changes, a player who left), and that row is then another player's. A level
 * is of this connection's list and board only (lmGhostRowLevel), so nothing resolved on one
 * connection is reused on the next. Senpa's minimap list (no rawX) names each record's player
 * itself (name, and cid: his client, the board row's id). */
/** @param {LmConnection} lm
 * @param {number} i
 * @returns {LmLbRow | null} */
function lmGhostRowOf(lm: LmConnection, i: number): LmLbRow | null {
    var gh = lm.ghostCells && lm.ghostCells[i];
    if (!gh || gh.rawX === undefined) return null;
    var lv = lmGhostRowLevel(lm, i);
    /* (level 1 or 2: the list's board row i is there) */
    return lv === 1 || lv === 2 ? lm._lmGhostRows?.[i] ?? null : null;
}
/** the name ghost i is shown with ('' an unnamed player's row), null: not known (the generic ghost)
 * @param {LmConnection} lm
 * @param {number} i
 * @returns {string | null} */
function lmGhostName(lm: LmConnection, i: number): string | null {
    var gh = lm.ghostCells && lm.ghostCells[i];
    if (!gh) return null;
    if (gh.rawX === undefined) return typeof gh.name === 'string' && gh.name ? gh.name : null;
    var r = lmGhostRowOf(lm, i);
    return r ? String(r.nick || '') : null;
}
/* ghost i is the player of `row` (a row of a board: nick and id; agar.io gives most rows id 0, so
 * two players of one nick at swapped ranks are not told apart, a limit of the protocol) */
/** @param {LmConnection} lm
 * @param {number} i
 * @param {LmLbRow | null | undefined} row
 * @returns {boolean} */
function lmGhostIsRow(lm: LmConnection, i: number, row: LmLbRow | null | undefined): boolean {
    var gh = lm.ghostCells && lm.ghostCells[i];
    if (!gh || !row) return false;
    /* Senpa: case 21 gives our own row the id 'isPlayer' (others their client id): it is the record
     * of our own client (_senpaMyClientID, -1 while not known: no record has it) */
    if (gh.rawX === undefined) {
        if (lm._lmLbConn != null && (lm._lmLbConn || 0) !== (lm._connectSeq || 0)) return false;
        return gh.cid != null && (gh.cid === row.id || row.id === 'isPlayer' && gh.cid === lm._senpaMyClientID);
    }
    var r = lmGhostRowOf(lm, i);
    return !!r && r.nick === row.nick && r.id === row.id;
}
/* the ghost of `row`'s player now: its index, -1 none of the list is his, -2 maybe one (a ghost
 * nobody is known for, or two ghosts of that row: two players of one nick and id 0 on agar.io, two
 * records of one cid). The whole list is always read: a hint (the index followed so far) is no
 * evidence, so the answer is the same for any hint and any order of the list. */
/** @param {LmConnection} lm
 * @param {LmLbRow | null | undefined} row
 * @param {number} [_hint] not read
 * @returns {number} */
function lmGhostOfRow(lm: LmConnection, row: LmLbRow | null | undefined, _hint?: number): number {
    var gc = lm.ghostCells, n = gc ? gc.length : 0, at = -1, open = false;
    if (!row) return -1;
    for (var i = 0; i < n; i++) {
        if (!gc[i]) continue;
        if (lmGhostIsRow(lm, i, row)) { if (at >= 0) return -2; at = i; }
        else if (gc[i].rawX !== undefined ? !lmGhostRowOf(lm, i) : gc[i].cid == null) open = true;
    }
    return at >= 0 ? at : open ? -2 : -1;
}
/* LB-R09: the one row of `rows` with the nick `nick` (its index); -1 none, or no nick (an unnamed
 * row is nobody in particular); -2 two or more (bots, players of one nick, the own player named like
 * one of them, whatever their ids: there a nick is no identity) */
/** @param {ArrayLike<LmLbRow | null | undefined> | null | undefined} rows
 * @param {string | null | undefined} nick
 * @returns {number} */
function _lmGhostNickOnce(rows: ArrayLike<LmLbRow | null | undefined> | null | undefined, nick: string | null | undefined): number {
    var at = -1, n = rows ? rows.length : 0, r;
    if (!nick) return -1;
    for (var i = 0; i < n; i++) {
        /* (n > 0: rows is set) */
        r = (rows!)[i];
        if (r && r.nick === nick) { if (at >= 0) return -2; at = i; }
    }
    return at;
}
/* the ghost of the current board's row k (the mass and sector beside it, a click on them), -1 / -2
 * none known to be his. An opcode-69 list (rawX) is in board order: ghost k is his when its list's
 * row is his (the rank rule, lmGhostIsRow). LB-R09: when a board after the list moved the ranks (row
 * k is not ghost k's row), the ghost j whose list row is his (lmGhostIsRow: the list's own evidence,
 * lmGhostRowLevel 1 or 2, never a ghost that is one of two players (3) or not known (0)), only while
 * his nick is on one row of the list's board (j) and on one row of the current board (k), and the
 * list is no longer than the current board (a shorter board may have cut off a second row of the
 * nick). The current board is this connection's (lmGhostRowLevel checks the list's and its board's
 * connection; every whole board since is of the same one). No ghost is named here, one is only found
 * for a row (the same ghost lmGhostOfRow finds reading the whole list).
 * Senpa's minimap records (no rawX) carry their player's client (cid) and
 * nothing ties their order to the board's (case 22 names a record by player id, case 21 a row by
 * client id, each its own count): the one record of that client (lmGhostOfRow; two records of it,
 * or none while a record has no known client: not known) */
/** @param {LmConnection} lm
 * @param {number} k
 * @returns {number} */
function lmGhostAtRow(lm: LmConnection, k: number): number {
    var gc = lm.ghostCells, cur = lm.leaderboard, row = cur && cur[k];
    if (!gc || !row) return -1;
    if (!(gc[0] && gc[0].rawX !== undefined)) return lmGhostOfRow(lm, row, k);
    if (lmGhostIsRow(lm, k, row)) return k;
    /* LB-R09: the board moved since the list */
    if (gc.length > cur.length) return -1;
    var j = _lmGhostNickOnce(lm._lmGhostRows, row.nick);
    if (j < 0 || j === k || _lmGhostNickOnce(cur, row.nick) !== k) return -1;
    return lmGhostIsRow(lm, j, row) ? j : -1;
}
/* the one ghost shown with the name `nick` (lmGhostName), -1 none, -2 two or more (players of one
 * nick: a name is no proof of which one is the player followed, so neither is taken) */
/** @param {LmConnection} lm
 * @param {string | null | undefined} nick
 * @returns {number} */
function lmGhostOfName(lm: LmConnection, nick: string | null | undefined): number {
    var gc = lm.ghostCells, n = gc ? gc.length : 0, at = -1;
    if (!nick) return -1;
    for (var i = 0; i < n; i++) {
        if (gc[i] && lmGhostName(lm, i) === nick) { if (at >= 0) return -2; at = i; }
    }
    return at;
}
/* LB-R17: what is known beside the current board's row k: the one reading of a row's observation
 * for the leaderboard's data column (its rows and the own rows past the limit) and the spectator
 * director's list. Identity is lmGhostAtRow's alone (no copy of it anywhere); the list's age
 * (lmGhostListExpired) is the caller's, its connection the resolver's (lmGhostRowLevel). Fills the
 * caller's reused `out` (no allocation) and returns it:
 *   at      lmGhostAtRow's answer: the ghost known as this row's player, -1 none, -2 maybe one
 *   gi      the ghost whose values are given (-1 none)
 *   mass    its mass, null not known (not a finite mass >= 0; a mass of 0 is a mass, not unknown)
 *   x, y    its place, null not known (either one not finite)
 *   status  LM_OBS_RESOLVED     the row's own ghost (at), with a place
 *           LM_OBS_AMBIGUOUS    the resolver says maybe one (-2): no mass, no place
 *           LM_OBS_NEAR         only when `near` is set: no ghost is known as his (-1), but the
 *                               list's own evidence narrows ghost k to two players and this row
 *                               is one of them (_lmGhostNearRow): an approximate value, never a
 *                               target (at stays -1); failing that (nothing at all known beside
 *                               the row), the ghost of the list that continues his tracked ghost
 *                               of the lists before (_lmGhostTrk.near): approximate the same way
 *           LM_OBS_UNAVAILABLE  nothing: no ghost of his, or his ghost has no place */
var LM_OBS_UNAVAILABLE = 0, LM_OBS_RESOLVED = 1, LM_OBS_AMBIGUOUS = 2, LM_OBS_NEAR = 3;
/** @typedef {{ at: number, gi: number, mass: number | null, x: number | null, y: number | null, status: number }} LmGhostObs
 * lmGhostObsAtRow's answer (x / y: the ghost's place in the world frame, as drawn) */
/** @param {LmConnection} lm
 * @param {number} k
 * @param {LmGhostObs} out
 * @param {boolean} [near]
 * @returns {LmGhostObs} out */
function lmGhostObsAtRow(lm: LmConnection, k: number, out: LmGhostObs, near?: boolean): LmGhostObs {
    var at = lmGhostAtRow(lm, k), gc = lm.ghostCells, gi = at >= 0 ? at : at === -1 && near ? _lmGhostNearRow(lm, k) : -1;
    /* Idea 02: only where nothing else is known (no ghost, not maybe one): never RESOLVED (at -1) */
    if (gi < 0 && at === -1 && near) gi = _lmGhostTrk.near(lm, k);
    var gh = gi >= 0 && gc ? gc[gi] : null;
    out.at = at;
    out.gi = gh ? gi : -1;
    out.mass = null;
    out.x = null;
    out.y = null;
    if (!gh) { out.status = at === -2 ? LM_OBS_AMBIGUOUS : LM_OBS_UNAVAILABLE; return out; }
    if (Number.isFinite(gh.mass) && gh.mass >= 0) out.mass = gh.mass;
    if (Number.isFinite(gh.x) && Number.isFinite(gh.y)) {
        out.x = gh.x;
        out.y = gh.y;
        out.status = at >= 0 ? LM_OBS_RESOLVED : LM_OBS_NEAR;
    } else out.status = LM_OBS_UNAVAILABLE;
    return out;
}
/* LB-R17: ghost k when the list's own evidence narrows it to two players and the current board's
 * row k is one of them, else -1. Only an opcode-69 ghost of lmGhostRowLevel 3: the board after the
 * list showed another row at rank k, so the ghost is the player of the list's board's row k or of
 * that next board's row k. Row k is one of them when it is that next board's row k itself (the
 * current board is the next one), or, on a later whole board of this connection no shorter than
 * the list, when its nick is on one row of the current board and the candidate's row k carries that
 * nick and id on one row of its board (a nick seen twice: bots, players of one nick, is no
 * identity; LB-R09). Never a ghost of level 0 (not known) and never by the rank alone: a ghost of
 * level 1 or 2 is known as its list row's player, shown on his row (lmGhostAtRow) or on none, never
 * on another row of its rank. So no ghost given here is resolved exactly on any row (lmGhostAtRow
 * resolves only ghosts of level 1 or 2). Ghost k only on row k: either of its two players' rows
 * could claim it, the rank gives it one row. */
/** @param {LmConnection} lm
 * @param {number} k
 * @returns {number} */
function _lmGhostNearRow(lm: LmConnection, k: number): number {
    var gc = lm.ghostCells, cur = lm.leaderboard, gh = gc && gc[k], row = cur && cur[k], b;
    if (!gh || !row || gh.rawX === undefined || lmGhostRowLevel(lm, k) !== 3) return -1;
    if ((lm._lmLbConn || 0) !== (lm._connectSeq || 0)) return -1;
    b = lm._lmGhostRowsNext;
    /* (level 3: both boards are there) */
    if (!b || !lm._lmGhostRows) return -1;
    if (row === b[k]) return k;
    if (gc.length > cur.length || _lmGhostNickOnce(cur, row.nick) !== k) return -1;
    return _lmGhostRowAt(lm._lmGhostRows, k, row) || _lmGhostRowAt(b, k, row) ? k : -1;
}
/** LB-R17: rows[k] is `row`'s player by its nick (seen once in rows) and id
 * @param {ArrayLike<LmLbRow | null | undefined>} rows
 * @param {number} k
 * @param {LmLbRow} row
 * @returns {boolean} */
function _lmGhostRowAt(rows: ArrayLike<LmLbRow | null | undefined>, k: number, row: LmLbRow): boolean {
    var r = rows[k];
    return !!r && r.nick === row.nick && r.id === row.id && _lmGhostNickOnce(rows, row.nick) === k;
}
/* Idea 02 (2026-11-30): bounded temporal ghost tracking. An opcode-69 list carries no player id; a
 * ghost the rows say nothing about (lmGhostRowLevel 0, or 3 while its two players' rows say nothing
 * for the current board) may still be followed from list to list by where it is and its mass. Once
 * per accepted list (lmGhostRowsList; a board changes only the levels read below, nothing per
 * frame): each ghost of the list before is a track, a few samples of its RAW server place (rawX /
 * rawY: never the Rotate Map place, so a flip moves nothing), mass and time, and maybe an anchor:
 * the row its own list's evidence named it with (level 1 or 2, a nick once on that board), never a
 * guess. The tracks are linked one to one to the ghosts of the new list, or to nothing:
 *   gate   same connection (_connectSeq) and replay epoch (_lmProtoEpoch), the list after the one
 *          before in time and less than LM_GHOST_LIST_MAX_AGE after it, a place within a generous
 *          envelope of the predicted one or the last (jump: the place is the biggest piece's, a split
 *          moves it at once; speed: far above what a leaderboard-size cell does; a gate, not a speed
 *          limit of the game), a mass at most `grow` times (plus growAdd) the one before (a fall of
 *          any size is possible: pieces eaten)
 *   cost   wp * place error / envelope + wm * mass change (log, 1 at `grow` times) + wr * rank change
 *          (the rank weighs least: one rank more or less says little)
 *   solve  the candidates in connected groups: each group of at most `comp` tracks and `comp` ghosts
 *          is solved exhaustively with "unmatched" (cost `miss` per track or ghost left alone) as an
 *          option for each, larger groups are not solved (every track there ends); a link is taken
 *          only when every assignment of its group without it costs at least `margin` more (a tie
 *          or a close second: none)
 * A linked ghost carries its track's anchor at most `hops` lists on without new evidence (a carried
 * hypothesis is no new evidence); at the next list, its own list's evidence naming the same row
 * renews it, naming another row drops it (neither is taken), and two players at its rank (3) keep it
 * only when it is one of them. Everything starts again on another connection, a replay world reset
 * (lmReplayResetWorld raises _lmProtoEpoch), a list not valid (a place or mass not finite, other
 * servers' lists without rawX), a list too old. Read by lmGhostObsAtRow only (near: the leaderboard
 * data column's "~", never a target): _lmGhostTrk.near. Memory: per lm two buffers of CAP tracks x H
 * samples, allocated once; the work arrays once for all. */
/** @typedef {{ rawX?: number, rawY?: number, x: number, y: number, mass: number }} LmGhostCell an entry of
 *   lm.ghostCells: rawX / rawY its place as the packet carries it (coords.d.ts RawServerPosition, main
 *   connection), x / y the drawn one (WorldPosition) */
/** @typedef {{ x: Float64Array, y: Float64Array, m: Float64Array, t: Float64Array, s: Uint8Array, an: Uint8Array,
 *   nick: string[], id: (number | string | null)[], hop: Uint8Array }} LmGhostTrackBuf one buffer of tracks (raw
 *   server places) */
/** @typedef {{ n: number, len: number, t: number, seq: number, ep: number, gc: LmGhostCell[] | null,
 *   cur: LmGhostTrackBuf, prev: LmGhostTrackBuf }} LmGhostTrackState lm._lmGhostTrk */
/** @typedef {{ H: number, CAP: number, jump: number, speed: number, grow: number, growAdd: number,
 *   wp: number, wm: number, wr: number, miss: number, margin: number, comp: number, hops: number,
 *   C: Float64Array, E: Uint8Array, par: Int32Array, seen: Uint8Array, cp: Int32Array, cn: Int32Array,
 *   asg: Int32Array, best: Int32Array, alt: Float64Array, used: Uint8Array, from: Int32Array,
 *   np: number, nn: number, pass: number, bestCost: number,
 *   buf: () => LmGhostTrackBuf,
 *   list: (lm: LmConnection) => void,
 *   anchor: (lm: LmConnection, p: LmGhostTrackBuf, m: number, len: number) => void,
 *   assoc: (p: LmGhostTrackBuf, m: number, gc: LmGhostCell[], n: number, dt: number) => void,
 *   dfs: (a: number, cost: number, k: number) => void,
 *   near: (lm: LmConnection, k: number) => number }} LmGhostTracker */
/* (LmGhostCell, LmGhostTrackBuf, LmGhostTrackState: multibox.d.ts) */
/* (the cast: the methods are null in the literal and set just below, at load, before any call) */
type LmGhostTracker = { H: number, CAP: number, jump: number, speed: number, grow: number, growAdd: number,
  wp: number, wm: number, wr: number, miss: number, margin: number, comp: number, hops: number,
  C: Float64Array, E: Uint8Array, par: Int32Array, seen: Uint8Array, cp: Int32Array, cn: Int32Array,
  asg: Int32Array, best: Int32Array, alt: Float64Array, used: Uint8Array, from: Int32Array,
  np: number, nn: number, pass: number, bestCost: number,
  buf: () => LmGhostTrackBuf,
  list: (lm: LmConnection) => void,
  anchor: (lm: LmConnection, p: LmGhostTrackBuf, m: number, len: number) => void,
  assoc: (p: LmGhostTrackBuf, m: number, gc: LmGhostCell[], n: number, dt: number) => void,
  dfs: (a: number, cost: number, k: number) => void,
  near: (lm: LmConnection, k: number) => number };
var _lmGhostTrk = (((({
    H: 4, CAP: 32, jump: 1000, speed: 0.6, grow: 4, growAdd: 250,
    wp: 1, wm: 0.5, wr: 0.1, miss: 0.5, margin: 0.15, comp: 5, hops: 3,
    /* per (track i, ghost j) at i * CAP + j: the cost and whether j can be i's */
    C: new Float64Array(32 * 32), E: new Uint8Array(32 * 32),
    /* union-find (track i: i, ghost j: CAP + j), visited; one group's tracks and ghosts */
    par: new Int32Array(64), seen: new Uint8Array(64), cp: new Int32Array(32), cn: new Int32Array(32),
    /* the search: an assignment (group track -> group ghost, -1 none), the best one, per track the best
     * cost without its best link, the ghosts taken; per ghost of the new list its track (-1 none) */
    asg: new Int32Array(32), best: new Int32Array(32), alt: new Float64Array(32), used: new Uint8Array(32), from: new Int32Array(32),
    np: 0, nn: 0, pass: 0, bestCost: 0,
    buf: null, list: null, anchor: null, assoc: null, dfs: null, near: null
})) as unknown) as LmGhostTracker);
/* one buffer of tracks: samples (newest first) x, y, mass, time; their count; the anchor (an: 1 set,
 * its nick and id, hop: lists since its evidence) */
_lmGhostTrk.buf = function () {
    var n = _lmGhostTrk.CAP, h = n * _lmGhostTrk.H, nick = new Array(n), id = new Array(n);
    for (var i = 0; i < n; i++) { nick[i] = ''; id[i] = null; }
    return { x: new Float64Array(h), y: new Float64Array(h), m: new Float64Array(h), t: new Float64Array(h), s: new Uint8Array(n),
        an: new Uint8Array(n), nick: nick, id: id, hop: new Uint8Array(n) };
};
/** A whole ghost list came (lmGhostRowsList, before the list's rows are replaced).
 * @param {LmConnection} lm the connection object (legendmod) */
_lmGhostTrk.list = function (lm: LmConnection) {
    var T = _lmGhostTrk, st = lm._lmGhostTrk, gc = lm.ghostCells, len = gc ? gc.length : 0, t = lm.ghostCellsTime;
    var seq = lm._connectSeq || 0, ep = lm._lmProtoEpoch || 0, n = len < T.CAP ? len : T.CAP, H = T.H, ok = len > 0 && t > 0, j, g;
    for (j = 0; ok && j < n; j++) {
        g = gc[j];
        ok = !!g && g.rawX !== undefined && Number.isFinite(g.rawX) && Number.isFinite(g.rawY) && Number.isFinite(g.mass) && g.mass >= 0;
    }
    if (!ok) { if (st) { st.n = 0; st.gc = null; } return; }
    if (!st) st = lm._lmGhostTrk = { n: 0, len: 0, t: 0, seq: 0, ep: 0, gc: null, cur: T.buf(), prev: T.buf() };
    var gap = typeof LM_GHOST_LIST_MAX_AGE === 'number' ? LM_GHOST_LIST_MAX_AGE : 3000;
    var p = st.cur, q = st.prev, m = st.n, from = T.from, i, o, po, s, k, dx, dy, dt;
    if (m > 0 && st.seq === seq && st.ep === ep && t > st.t && t - st.t <= gap) {
        T.anchor(lm, p, m, st.len);
        T.assoc(p, m, gc, n, t - st.t);
    } else for (j = 0; j < n; j++) from[j] = -1;
    for (j = 0; j < n; j++) {
        g = gc[j];
        o = j * H;
        i = from[j];
        s = 0;
        q.an[j] = 0;
        q.nick[j] = '';
        q.id[j] = null;
        if (i >= 0) {
            po = i * H;
            s = p.s[i];
            dx = Number(g.rawX) - p.x[po];
            dy = Number(g.rawY) - p.y[po];
            dt = t - p.t[po];
            /* a step past the speed envelope (a split, a merge: the biggest piece changed): the
             * velocity starts again from this sample */
            if (dx * dx + dy * dy > T.speed * T.speed * dt * dt) s = 0;
            if (s > H - 1) s = H - 1;
            for (k = s; k > 0; k--) {
                q.x[o + k] = p.x[po + k - 1];
                q.y[o + k] = p.y[po + k - 1];
                q.m[o + k] = p.m[po + k - 1];
                q.t[o + k] = p.t[po + k - 1];
            }
            if (p.an[i] && p.hop[i] < T.hops) {
                q.an[j] = 1;
                q.nick[j] = p.nick[i];
                q.id[j] = p.id[i];
                q.hop[j] = p.hop[i] + 1;
            }
        }
        q.s[j] = s + 1;
        q.x[o] = Number(g.rawX);
        q.y[o] = Number(g.rawY);
        q.m[o] = g.mass;
        q.t[o] = t;
    }
    st.cur = q;
    st.prev = p;
    st.n = n;
    st.len = len;
    st.t = t;
    st.seq = seq;
    st.ep = ep;
    st.gc = gc;
};
/* the list before's own evidence, read once it is final (its rows still in place): level 1 or 2 with
 * a nick once on its board names the ghost's player (anchor renewed, hop 0; another row than the one
 * carried: dropped, neither); level 3 keeps a carried anchor only when it is one of its two players */
/** @type {LmGhostTracker['anchor']} */
_lmGhostTrk.anchor = function (lm, p, m, len) {
    var a = lm._lmGhostRows, b = lm._lmGhostRowsNext, i, lv, r;
    /* (a level above 0 needs the list's board) */
    if (!a) return;
    for (i = 0; i < m; i++) {
        lv = lmGhostRowLevel(lm, i, len);
        if (lv === 1 || lv === 2) {
            r = a[i];
            if (!r || !r.nick || _lmGhostNickOnce(a, r.nick) !== i) p.an[i] = 0;
            else if (p.an[i] && (p.nick[i] !== r.nick || p.id[i] !== r.id)) p.an[i] = 0;
            else { p.an[i] = 1; p.nick[i] = r.nick; p.id[i] = r.id; p.hop[i] = 0; }
        } else if (lv === 3 && p.an[i]) {
            r = a[i];
            if (!(r && r.nick === p.nick[i] && r.id === p.id[i])) {
                r = b?.[i];
                if (!(r && r.nick === p.nick[i] && r.id === p.id[i])) p.an[i] = 0;
            }
        }
    }
};
/* the links of the m tracks p to the n ghosts gc dt ms later: from[j] the track of ghost j, -1 none */
/** @type {LmGhostTracker['assoc']} */
_lmGhostTrk.assoc = function (p, m, gc, n, dt) {
    var T = _lmGhostTrk, C = T.C, E = T.E, H = T.H, CAP = T.CAP, par = T.par, seen = T.seen, from = T.from;
    var i, j, e, o, w, g, x0, y0, m0, vx, vy, sp, tt, px, py, reach, mMax, dp, dl, dx, dy, em, rk = m > n ? m : n, lg = Math.log(T.grow);
    for (j = 0; j < n; j++) { from[j] = -1; par[CAP + j] = CAP + j; }
    for (i = 0; i < m; i++) {
        par[i] = i;
        seen[i] = 0;
        o = i * H;
        x0 = p.x[o]; y0 = p.y[o]; m0 = p.m[o]; vx = 0; vy = 0;
        /* the velocity over the track's samples, at most the envelope's speed */
        if (p.s[i] > 1) {
            w = o + p.s[i] - 1;
            tt = p.t[o] - p.t[w];
            if (tt > 0) {
                vx = (x0 - p.x[w]) / tt;
                vy = (y0 - p.y[w]) / tt;
                sp = Math.sqrt(vx * vx + vy * vy);
                if (sp > T.speed) { vx *= T.speed / sp; vy *= T.speed / sp; }
            }
        }
        px = x0 + vx * dt;
        py = y0 + vy * dt;
        reach = T.jump + T.speed * dt + 10 * Math.sqrt(m0);
        mMax = T.grow * m0 + T.growAdd;
        for (j = 0; j < n; j++) {
            g = gc[j];
            e = i * CAP + j;
            dx = Number(g.rawX) - px; dy = Number(g.rawY) - py; dp = Math.sqrt(dx * dx + dy * dy);
            dx = Number(g.rawX) - x0; dy = Number(g.rawY) - y0; dl = Math.sqrt(dx * dx + dy * dy);
            if (dl < dp) dp = dl;
            if (!(dp <= reach) || !(g.mass <= mMax)) { E[e] = 0; continue; }
            em = Math.abs(Math.log((g.mass + 1) / (m0 + 1))) / lg;
            E[e] = 1;
            C[e] = T.wp * dp / reach + T.wm * (em < 1 ? em : 1) + T.wr * Math.abs(i - j) / rk;
            /* one group: the track's and the ghost's roots joined */
            for (w = i; par[w] !== w; w = par[w]);
            for (o = CAP + j; par[o] !== o; o = par[o]);
            if (w !== o) par[w] = o;
        }
    }
    /* each group (its root): its tracks and ghosts, solved when small enough */
    for (i = 0; i < m; i++) {
        if (seen[i]) continue;
        for (w = i; par[w] !== w; w = par[w]);
        T.np = T.nn = 0;
        for (j = i; j < m; j++) {
            for (o = j; par[o] !== o; o = par[o]);
            if (o === w) { seen[j] = 1; if (T.np < CAP) T.cp[T.np] = j; T.np++; }
        }
        for (j = 0; j < n; j++) {
            for (o = CAP + j; par[o] !== o; o = par[o]);
            if (o === w) { if (T.nn < CAP) T.cn[T.nn] = j; T.nn++; }
        }
        if (T.nn === 0 || T.np > T.comp || T.nn > T.comp) continue;
        T.pass = 0;
        T.bestCost = Infinity;
        T.dfs(0, 0, 0);
        T.pass = 1;
        for (j = 0; j < T.np; j++) T.alt[j] = Infinity;
        T.dfs(0, 0, 0);
        for (j = 0; j < T.np; j++) {
            if (T.best[j] >= 0 && T.alt[j] - T.bestCost >= T.margin) from[T.cn[T.best[j]]] = T.cp[j];
        }
    }
};
/* every assignment of the group (track a on: none or a ghost not taken): pass 0 the cheapest, pass 1
 * per track the cheapest one without its best link. Costs only grow down a branch, so a branch is cut
 * at the best so far (pass 0) or at best + margin (pass 1: only whether an alternative comes within
 * the margin matters); the links taken are those of the full search */
/** @type {LmGhostTracker['dfs']} */
_lmGhostTrk.dfs = function (a, cost, k) {
    var T = _lmGhostTrk, b, q, e;
    if (cost >= (T.pass === 0 ? T.bestCost : T.bestCost + T.margin)) return;
    if (a === T.np) {
        cost += T.miss * (T.nn - k);
        if (T.pass === 0) {
            if (cost < T.bestCost) { T.bestCost = cost; for (b = 0; b < T.np; b++) T.best[b] = T.asg[b]; }
        } else {
            for (b = 0; b < T.np; b++) if (T.asg[b] !== T.best[b] && cost < T.alt[b]) T.alt[b] = cost;
        }
        return;
    }
    T.asg[a] = -1;
    T.dfs(a + 1, cost + T.miss, k);
    for (q = 0; q < T.nn; q++) {
        e = T.cp[a] * T.CAP + T.cn[q];
        if (T.used[q] || !T.E[e]) continue;
        T.used[q] = 1;
        T.asg[a] = q;
        T.dfs(a + 1, cost + T.C[e], k + 1);
        T.used[q] = 0;
    }
};
/** The ghost of the current board's row k by its track, -1 none: only on this list (connection, epoch,
 * not expired), the board this connection's and no shorter than the list, row k's nick once on it,
 * one ghost carrying his anchor, with a place; a ghost the list's own evidence names (1, 2) is the
 * resolver's, one of two players (3) only when he is one of them and no other row's "~" already
 * (_lmGhostNearRow), and no other ghost the list's evidence gives him (lmGhostIsRow): one ghost per row.
 * @param {LmConnection} lm the connection object (legendmod)
 * @param {number} k the row
 * @returns {number} */
_lmGhostTrk.near = function (lm: LmConnection, k: number): number {
    var st = lm._lmGhostTrk, gc = lm.ghostCells, cur = lm.leaderboard, row = cur && cur[k], q, n, j, at = -1, lv, r;
    if (!st || !st.n || !row || !row.nick || st.gc !== gc || st.t !== lm.ghostCellsTime) return -1;
    if (st.seq !== (lm._connectSeq || 0) || st.ep !== (lm._lmProtoEpoch || 0) || (lm._lmLbConn || 0) !== st.seq) return -1;
    if (gc.length > cur.length || typeof lmGhostListExpired === 'function' && lmGhostListExpired(lm, Date.now())) return -1;
    if (_lmGhostNickOnce(cur, row.nick) !== k) return -1;
    q = st.cur;
    n = st.n;
    for (j = 0; j < n; j++) {
        if (q.an[j] && q.nick[j] === row.nick && q.id[j] === row.id) { if (at >= 0) return -1; at = j; }
    }
    if (at < 0 || !Number.isFinite(gc[at].x) || !Number.isFinite(gc[at].y)) return -1;
    lv = lmGhostRowLevel(lm, at);
    if (lv === 1 || lv === 2) return -1;
    if (lv === 3) {
        r = lm._lmGhostRows?.[at];
        if (!(r && r.nick === row.nick && r.id === row.id)) {
            r = lm._lmGhostRowsNext?.[at];
            if (!(r && r.nick === row.nick && r.id === row.id)) return -1;
        }
        if (at !== k && _lmGhostNearRow(lm, at) === at) return -1;
    }
    for (j = 0; j < gc.length; j++) if (j !== at && lmGhostIsRow(lm, j, row)) return -1;
    return at;
};
/* for the spectator director (LMexpress/modules/director.js) */
window.lmGhostName = lmGhostName;
window.lmGhostIsRow = lmGhostIsRow;
window.lmGhostOfRow = lmGhostOfRow;
window.lmGhostOfName = lmGhostOfName;
window.lmGhostObsAtRow = lmGhostObsAtRow;
window.LM_OBS_UNAVAILABLE = LM_OBS_UNAVAILABLE;
window.LM_OBS_RESOLVED = LM_OBS_RESOLVED;
window.LM_OBS_AMBIGUOUS = LM_OBS_AMBIGUOUS;
window.LM_OBS_NEAR = LM_OBS_NEAR;
/** a whole board came (53 / 49 / Sigmally 49): the first one after the ghost list closes its bracket
 * @param {LmConnection} lm
 * @returns {void} */
function lmGhostRowsBoard(lm: LmConnection): void {
    lm._lmLbConn = lm._connectSeq || 0;
    if (lm._lmGhostRows && !lm._lmGhostRowsNext && lm._lmGhostRows !== lm.leaderboard) lm._lmGhostRowsNext = lm.leaderboard;
}
/** a board cut short (the previous one kept): the list's bracket is broken (that board may have moved its rows)
 * @param {LmConnection} lm
 * @returns {void} */
function lmGhostRowsBoardCut(lm: LmConnection): void {
    if (lm._lmGhostRows && !lm._lmGhostRowsNext) lm._lmGhostRowsBad = true;
}
/* a whole ghost list came: the board in effect now, if it is this connection's. First the tracks
 * follow it (_lmGhostTrk.list: the list before is read on its own rows, still in place here) */
/** @param {LmConnection} lm
 * @returns {void} */
function lmGhostRowsList(lm: LmConnection): void {
    var seq = lm._connectSeq || 0;
    _lmGhostTrk.list(lm);
    lm._lmGhostRows = lm._lmLbConn === seq && lm.leaderboard ? lm.leaderboard : null;
    lm._lmGhostRowsNext = null;
    lm._lmGhostRowsBad = false;
    lm._lmGhostRowsSeq = seq;
    lm._lmGhostRowsEpoch = lm._lmProtoEpoch || 0;
}
/* A ghost is hidden by live cells only when they can be its player.
 * Own and unit cells: one player per connection; their mass summed per connection inside the
 * ghost, or within LM_GHOST_REACH times its radius with one of them inside (a split player's
 * pieces fly up to about 900 apart, out of the ghost: the list gives the position of his biggest
 * piece), between LM_GHOST_ID_MIN and the list's upper bound of the ghost's mass (size squared).
 * Summed per connection, so the copies of one cell seen by several connections are not counted
 * twice. Owning a cell is not being that ghost's player: own and unit cells count only with the
 * ghost's name (none for an unnamed ghost), or, the main player's own cells, for the row the
 * leaderboard marks as his (opcode 53 flag 8 / opcode 49 isMe: id 'isPlayer'; that row's nick is
 * the client's, not the server's name). A ghost of another server's list (no row) as before. Only
 * that mark, the next board showing his row at that rank too (lmGhostRowLevel 2: both boards around
 * the list agree, the strongest evidence there is, not proof), makes the ghost taken as his: his
 * mass there hides it whoever else is near. A name, or the mark before the next
 * board, is a hypothesis like the others: the own cells are one group per connection (all of them,
 * never with a cell that is not own there), weighed in _lmGhostGroups against every other player
 * there (a player of the nick of about his mass beside me may be him: drawn). The main connection's
 * cells count only while its world updates are fresh (lmSrcMainFresh, drawGhostCells) and are of
 * its current connection (_lmGen).
 * Other cells only by identity: a named ghost's name (within the reach), no name for an unnamed
 * ghost and any player cell for another server's (inside it only). A name or no name is not one
 * player (two players share a nick, unnamed players are many), so those cells are grouped into
 * players first. Being near each other is not being one player (two players of the nick touch):
 * two pieces on one connection are one player's only when that connection gives them one server
 * colour (it gives all cells of one player the same one, two players of one name other ones;
 * _lmRawColor) and they lie within LM_GHOST_LINK ghost radii of each other's edge; a chain of such
 * pieces is one group, its mass that connection's sum. Copies on two connections are one player
 * only when the hide step matched them as one cell (the copy hidden behind the other, _lmMbTwin),
 * never by where they are (two players at one place seen by two connections; copies are not added
 * up); two pieces one connection joins by colour whose copies another connection shows in two
 * colours (it gives each player its own) are two players. One connection alone cannot tell two
 * players of one nick and one colour touching from one split player (no owner id in the protocol;
 * raw cell ids are per cell): they stay one group (hidden) rather than draw a ghost over every split
 * player. The ghost is hidden when the groups of about his mass are one player and one of them has
 * its biggest piece inside the ghost, and no other player of about his mass may be there: pieces
 * near each other on one connection without one colour (maybe one player, maybe not) of about his
 * mass, none of them his, keep it drawn; a piece heavier than the ghost is no split piece of his
 * (a player of its own). Two such players (two of the nick, or two unnamed, each about his mass):
 * which one he is is not known, the ghost stays drawn. More than LM_GHOST_GROUP_MAX such cells near
 * one ghost are not judged (drawn).
 * The upper bound grows with the list's age (what he ate since): LM_GHOST_ID_FRESH of the ghost's
 * mass for a list just come, LM_GHOST_ID_GROW more per ms, at most LM_GHOST_ID_MAX (1.25 drew the
 * ghost over a player 30 % heavier 0.6 s after the list; twice the ghost's mass stays another
 * player). A list without a time (other servers): LM_GHOST_ID_MAX.
 * A removed cell, a copy the hide step hid (not drawn: a late or stale tile copy) unless the copy
 * it hides behind is drawn (the same cell), a cell of a connection that does not feed (not
 * verified, stalled: _lmMbFeeds, the hide step's test; a unit's own cells too, which stay drawn
 * and steered: where it draws them is no evidence) and a cell of an older socket of its connection
 * (_lmGen) hide nothing. */
var LM_GHOST_ID_MIN = 0.5, LM_GHOST_ID_MAX = 1.5, LM_GHOST_REACH = 2.5;
var LM_GHOST_ID_FRESH = 1.25, LM_GHOST_ID_GROW = 0.00025, LM_GHOST_LINK = 0.5, LM_GHOST_GROUP_MAX = 128;
/** the upper bound of a ghost's mass (times its own) for a list of that age (ms; not finite: no time)
 * @param {number} age
 * @returns {number} */
function lmGhostMassMax(age: number): number {
    if (!(age >= 0 && age < Infinity)) return LM_GHOST_ID_MAX;
    return Math.min(LM_GHOST_ID_MAX, LM_GHOST_ID_FRESH + LM_GHOST_ID_GROW * age);
}
/* drawGhostCells: the ghosts in view sorted by x (their x, y, size squared, kind and name); per
 * ghost and connection the own and unit cells' mass inside the ghost and within the reach, and the
 * mass of the other cells that can be the player (three numbers per slot); those cells, per ghost a
 * list in a pool (cell, connection, inside or not; _lmGhostHead[ghost] the first, _lmGhostCN the
 * next, -1 the end; _lmGhostCnt their number); _lmGhostHit[ghost] 1 when his cells are there. Kept
 * between frames. */
var _lmGhostX = new Float64Array(16), _lmGhostY = new Float64Array(16), _lmGhostR2 = new Float64Array(16);
var _lmGhostKind = new Int32Array(16), /** @type {string[]} */ _lmGhostNames: string[] = [], /** @type {string[]} */ _lmGhostAlt: string[] = [], _lmGhostAcc = new Float64Array(64);
var _lmGhostHead = new Int32Array(16), _lmGhostCnt = new Int32Array(16), _lmGhostHit = new Uint8Array(16);
/* per ghost: its row is the one the leaderboard marks as the main player's (id 'isPlayer'); per
 * connection number: the socket generation of that spectator (NaN: not known) */
var _lmGhostMe = new Uint8Array(16), _lmGhostGen = new Float64Array(16);
var /** @type {(LmCell | null)[]} */ _lmGhostCC: (LmCell | null)[] = [], _lmGhostCS = new Int32Array(64), _lmGhostCI = new Uint8Array(64), _lmGhostCN = new Int32Array(64);
/* The pieces judged per ghost (_lmGhostGroups): at most LM_GHOST_GROUP_MAX cells that are drawn, and
 * the copies hidden behind them (one cell seen by several connections: not counted against it, a cell
 * seen by three connections made three candidates), LM_GHOST_POOL_MAX in all */
var LM_GHOST_POOL_MAX = 2 * LM_GHOST_GROUP_MAX;
var _lmGhostPar = new Int32Array(LM_GHOST_POOL_MAX), _lmGhostPar1 = new Int32Array(LM_GHOST_POOL_MAX), _lmGhostIdx = new Int32Array(LM_GHOST_POOL_MAX);
/* _lmGhostGroups: the possible players (pieces near each other on one connection), the mass of each
 * group and possible player, a group's biggest piece and whether it is inside, a possible player
 * with a piece of his */
var _lmGhostPos = new Int32Array(LM_GHOST_POOL_MAX), _lmGhostMO = new Float64Array(LM_GHOST_POOL_MAX), _lmGhostMP = new Float64Array(LM_GHOST_POOL_MAX);
var _lmGhostBig = new Float64Array(LM_GHOST_POOL_MAX), _lmGhostBigIn = new Uint8Array(LM_GHOST_POOL_MAX), _lmGhostMark = new Uint8Array(LM_GHOST_POOL_MAX);
/* the candidates' sort keys, connection-major (connection * LM_GHOST_CONN_KEY + x: one connection's
 * pieces together, by x), sorted (_lmGhostGroups) */
var _lmGhostXs = new Float64Array(LM_GHOST_POOL_MAX), LM_GHOST_CONN_KEY = 1e6;
/* the sorted pieces' x, y, size, connection, own flag (2) and server colour, read from the cells
 * once per _lmGhostGroups (the pair loops of _lmGhostNear and _lmGhostSeam read them from the cell
 * objects once per pair) */
var _lmGhostSX = new Float64Array(LM_GHOST_POOL_MAX), _lmGhostSY = new Float64Array(LM_GHOST_POOL_MAX), _lmGhostSR = new Float64Array(LM_GHOST_POOL_MAX);
var _lmGhostSS = new Int32Array(LM_GHOST_POOL_MAX), _lmGhostSO = new Uint8Array(LM_GHOST_POOL_MAX), /** @type {unknown[]} cell._lmRawColor */ _lmGhostSC: unknown[] = [];
/* per group (_lmGhostGroups): an own group's mass inside the ghost; its flags (2 own cells); the
 * twin pairs (hidden copy, drawn copy); per piece 1
 * when it is a copy hidden behind a piece judged with it (the same cell); the pieces of all
 * connections by x and the start of each connection's run (the seam pass) */
var _lmGhostMI = new Float64Array(LM_GHOST_POOL_MAX), _lmGhostGF = new Uint8Array(LM_GHOST_POOL_MAX);
var _lmGhostTA = new Int32Array(LM_GHOST_POOL_MAX), _lmGhostTB = new Int32Array(LM_GHOST_POOL_MAX), _lmGhostDup = new Uint8Array(LM_GHOST_POOL_MAX);
var _lmGhostOrd = new Int32Array(LM_GHOST_POOL_MAX), _lmGhostRun = new Int32Array(LM_GHOST_POOL_MAX + 1);
/* per ghost: the square of its reach, the number of copies hidden behind another cell near it */
var _lmGhostRR = new Float64Array(16), _lmGhostCntH = new Int32Array(16);
/* The ghosts' reach boxes in a grid of at most LM_GHOST_GRID_N squares a side (each at least
 * LM_GHOST_GRID_MIN), built when the ghosts in view change (_lmGhostGridKept): _lmGhostGS[square]
 * the start of its ghosts in _lmGhostGL, _lmGhostGS[square + 1] the end. A cell looks only at the
 * ghosts whose box holds its square (a window of the largest ghost's reach in x made 17 ghost tests
 * per cell, 14 % of them in reach). */
var LM_GHOST_GRID_N = 32, LM_GHOST_GRID_MIN = 256;
var _lmGhostGS = new Int32Array(64), _lmGhostGL = new Int32Array(64);
/* the grid's left, top, 1 / square size, squares across and down */
var _lmGhostGB = new Float64Array(5);
/* The grid is a function of the ghosts in view alone (their number, x, y and size squared, in their
 * order): it is kept from frame to frame while all of them are the same numbers, so it is built
 * again with a new list (opcode 69), a ghost culled in or out, a Rotate Map flip (other positions)
 * and a new connection's list, and not in the frames between (it was built every frame: 4 us of the
 * 30 us drawGhostCells of a single player with 5 big ghosts in view). _lmGhostGBn: the number of
 * ghosts it holds (-1: none); _lmGhostGBV their x, y and size squared; _lmGhostGridN: builds (tests). */
var _lmGhostGBn = -1, _lmGhostGBV = new Float64Array(48), _lmGhostGridN = 0;
/* REVISED 2026-11-30 (PFA): a ghost's verdict is held. Judged, its _lmGhostHit (and _lmGhostCnt /
 * _lmGhostCntH) stays for ms (100) unless what it was judged on changes: the ghosts in view
 * (_lmGhostGridKept), that ghost's row (kind, names, mark), a new list (the bound hiR drops), the cells
 * array, the connections (number, feeding, socket generation) or the main connection's freshness;
 * then all ghosts are judged again. Only the cells' movement within those ms is not seen (the list
 * itself is up to 1 s old). Judging every ghost every frame cost 2-4 ms a frame with same-nick crowds
 * (a multiboxer's 6-12 players, each ghost grouping the same 100-256 pieces). After judging them all,
 * ghost j's time is set back by (j % k) / k of ms, so about 1 / k of them come due each frame instead
 * of all in one. at: when judged; due: judged this frame; kind / me / names / alt: its row then;
 * feed / gen: per connection then; judged: verdicts judged (tests); ds / dl: per grid square the ghosts
 * judged this frame (_lmGhostMatch); pick: fills due (one global for all of it).
 * REVISED 2026-11-30 (GP-08): the cells array is the same object while cells leave and come in place
 * (removeCell, indexedPush), so a ghost whose player was eaten, split, merged or came into view kept
 * its verdict up to ms. Each cell that can be a player (size 40+, no pellet, virus or ejected mass)
 * that leaves or joins LM.cells is noted where it was (mark: x, y, its size and 1 for an own or unit
 * cell in pts, the cell and its server name then in pc / pm, pn of them; past dmax (64) one
 * box round the rest, bo / box); pick judges again only the held ghosts whose reach (LM_GHOST_REACH
 * radii) plus that size holds one of them and that it can stand for (_lmGhostMatch's name rule, its
 * name then or now: a new cell's name is set after it is listed; an own or unit cell: any), and
 * forgets them. A cell far from every ghost or of another nick judges nothing again (in a crowd every
 * ghost is near every change), and movement still does not (no packet count: 400+ world updates a
 * second with Full Map). A spectator's new transform (_lmXfRev: its cells placed again) judges all
 * again, as a new socket does (xf: per connection then). */
/** @typedef {{ ms: number, k: number, at: Float64Array, due: Uint8Array, kind: Int32Array, me: Uint8Array,
 *   names: string[], alt: string[], cells: LmCell[] | null, conn: number, main: boolean | null, hi: number,
 *   feed: Uint8Array, gen: Float64Array, xf: Float64Array, judged: number, ds: Int32Array, dl: Int32Array,
 *   dmax: number, pts: Float64Array, pc: (LmCell | null)[], pm: (string | null)[], pn: number, bo: boolean,
 *   box: Float64Array,
 *   pick: (cells: LmCell[], n: number, conn: number, hiR: number, mainOk: boolean) => number,
 *   mark: (c: LmCell) => void }} LmGhostHold */
/* (the cast: pick and mark are null in the literal and set just below, at load, before any call) */
type LmGhostHold = { ms: number, k: number, at: Float64Array, due: Uint8Array, kind: Int32Array, me: Uint8Array,
  names: string[], alt: string[], cells: LmCell[] | null, conn: number, main: boolean | null, hi: number,
  feed: Uint8Array, gen: Float64Array, xf: Float64Array, judged: number, ds: Int32Array, dl: Int32Array,
  dmax: number, pts: Float64Array, pc: (LmCell | null)[], pm: (string | null)[], pn: number, bo: boolean,
  box: Float64Array,
  pick: (cells: LmCell[], n: number, conn: number, hiR: number, mainOk: boolean) => number,
  mark: (c: LmCell) => void };
var _lmGhostHold = (((({
    ms: 100, k: 6, at: new Float64Array(16), due: new Uint8Array(16), kind: new Int32Array(16), me: new Uint8Array(16), names: [], alt: [],
    cells: null, conn: -1, main: null, hi: NaN, feed: new Uint8Array(16), gen: new Float64Array(16), xf: new Float64Array(16), judged: 0,
    ds: new Int32Array(64), dl: new Int32Array(64), dmax: 64, pts: new Float64Array(4 * 64), pc: [], pm: [], pn: 0, bo: false, box: new Float64Array(4),
    pick: null, mark: null
})) as unknown) as LmGhostHold);
/* removeCell / indexedPush (cell-model.js): a cell that left or joined LM.cells */
/** @type {LmGhostHold['mark']} */
_lmGhostHold.mark = function (c) {
    if (c.isFood || c.isVirus || c.isEjected || !(c.size >= 40)) return;
    var H = _lmGhostHold, x = c.x, y = c.y, r = c.size, p, b;
    /* no place known: every held verdict near anything, as the box of the whole world */
    if (!(x > -Infinity && x < Infinity && y > -Infinity && y < Infinity)) { x = 0; y = 0; r = Infinity; }
    if (H.pn < H.dmax) {
        p = H.pts;
        p[H.pn * 4] = x;
        p[H.pn * 4 + 1] = y;
        p[H.pn * 4 + 2] = r;
        p[H.pn * 4 + 3] = c.isPlayerCell || c.isPlayerCellMulti ? 1 : 0;
        H.pc[H.pn] = c;
        H.pm[H.pn] = c._lmSrvName || '';
        H.pn++;
        return;
    }
    b = H.box;
    if (!H.bo) { H.bo = true; b[0] = b[1] = Infinity; b[2] = b[3] = -Infinity; }
    if (x - r < b[0]) b[0] = x - r;
    if (y - r < b[1]) b[1] = y - r;
    if (x + r > b[2]) b[2] = x + r;
    if (y + r > b[3]) b[3] = y + r;
};
/* _lmGhostMatch, before the grid: which ghosts are judged this frame (_lmGhostHold.due); their number */
/** @type {LmGhostHold['pick']} */
_lmGhostHold.pick = function (cells, n, conn, hiR, mainOk) {
    var H = _lmGhostHold, now = Date.now(), gen = _lmGhostGen, j, s, f, g, m = 0;
    var all = H.cells !== cells || H.conn !== conn || H.main !== mainOk || !(hiR >= H.hi) || !_lmGhostGridKept(n);
    var fd = H.feed = _lmMbGrow(H.feed, conn), gn = H.gen = _lmMbGrow(H.gen, conn), xf = H.xf = _lmMbGrow(H.xf, conn);
    for (s = 0; s < conn; s++) {
        f = _lmMbFeed[s] === true ? 1 : 0;
        g = s < gen.length ? gen[s] : NaN;
        if (fd[s] !== f || gn[s] !== g && (g === g || gn[s] === gn[s])) { all = true; fd[s] = f; gn[s] = g; }
    }
    var sps = window.spects, sp;
    for (s = 0; sps && s < sps.length; s++) {
        sp = sps[s];
        if (!sp || !(sp.number > 0 && sp.number < conn)) continue;
        g = sp._lmXfRev || 0;
        if (xf[sp.number] !== g) { all = true; xf[sp.number] = g; }
    }
    var at = H.at = _lmMbGrow(H.at, n), due = H.due = _lmMbGrow(H.due, n), hk = H.kind = _lmMbGrow(H.kind, n), hm = H.me = _lmMbGrow(H.me, n);
    var kind = _lmGhostKind, me = _lmGhostMe, names = _lmGhostNames, alt = _lmGhostAlt, hn = H.names, ha = H.alt;
    var pn = all ? 0 : H.pn * 4, bo = !all && H.bo, pts = H.pts, pc = H.pc, pm = H.pm, box = H.box, gX = _lmGhostX, gY = _lmGhostY, gR2 = _lmGhostR2;
    var q, dx, dy, rr, rj, near, k, c, nm, n0;
    for (j = 0; j < n; j++) {
        /* a cell that can be a player left or came within its reach since it was judged */
        near = false;
        if (pn || bo) {
            rj = Math.sqrt(gR2[j]) * LM_GHOST_REACH;
            k = kind[j];
            for (q = 0; q < pn && !near; q += 4) {
                dx = pts[q] - gX[j];
                dy = pts[q + 1] - gY[j];
                rr = rj + pts[q + 2];
                if (!(dx * dx + dy * dy < rr * rr)) continue;
                c = pc[q >> 2];
                nm = c && c._lmSrvName || '';
                n0 = pm[q >> 2];
                near = pts[q + 3] === 1 || !!c && !!(c.isPlayerCell || c.isPlayerCellMulti) ||
                    (k === 1 ? nm === names[j] || n0 === names[j] || nm !== '' && nm === alt[j] || n0 !== '' && n0 === alt[j] :
                        k === 3 ? nm === names[j] || n0 === names[j] || !nm || !n0 : k !== 2 || !nm || !n0);
            }
            if (!near && bo) near = gX[j] + rj > box[0] && gX[j] - rj < box[2] && gY[j] + rj > box[1] && gY[j] - rj < box[3];
        }
        if (all || near || !(now >= at[j] && now - at[j] < H.ms) || kind[j] !== hk[j] || me[j] !== hm[j] || names[j] !== hn[j] || alt[j] !== ha[j]) {
            at[j] = all ? now - (j % H.k) * H.ms / H.k : now;
            hk[j] = kind[j];
            hm[j] = me[j];
            hn[j] = names[j];
            ha[j] = alt[j];
            due[j] = 1;
            m++;
        } else due[j] = 0;
    }
    H.cells = cells;
    H.conn = conn;
    H.main = mainOk;
    H.hi = hiR;
    /* the cells noted let go (a removed cell is not kept alive by them) */
    for (q = 0; q < H.pn; q++) pc[q] = pm[q] = null;
    H.pn = 0;
    H.bo = false;
    H.judged += m;
    return m;
};
/** @param {number} n the ghosts in view
 * @returns {boolean} */
function _lmGhostGridKept(n: number): boolean {
    var gX = _lmGhostX, gY = _lmGhostY, gR2 = _lmGhostR2, v = _lmGhostGBV, j, k;
    if (n !== _lmGhostGBn) return false;
    for (j = 0, k = 0; j < n; j++, k += 3) {
        if (v[k] !== gX[j] || v[k + 1] !== gY[j] || v[k + 2] !== gR2[j]) return false;
    }
    return true;
}
/** @param {number} n the ghosts in view
 * @returns {void} */
function _lmGhostGrid(n: number): void {
    if (_lmGhostGridKept(n)) return;
    _lmGhostGridN++;
    var gX = _lmGhostX, gY = _lmGhostY, gR2 = _lmGhostR2, gb = _lmGhostGB, j, ix, iy, rr;
    var bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (j = 0; j < n; j++) {
        rr = Math.sqrt(gR2[j]) * LM_GHOST_REACH;
        if (gX[j] - rr < bx0) bx0 = gX[j] - rr;
        if (gX[j] + rr > bx1) bx1 = gX[j] + rr;
        if (gY[j] - rr < by0) by0 = gY[j] - rr;
        if (gY[j] + rr > by1) by1 = gY[j] + rr;
    }
    var inv = 1 / Math.max(LM_GHOST_GRID_MIN, (bx1 - bx0) / LM_GHOST_GRID_N, (by1 - by0) / LM_GHOST_GRID_N);
    var nx = Math.min(LM_GHOST_GRID_N, ((bx1 - bx0) * inv | 0) + 1), ny = Math.min(LM_GHOST_GRID_N, ((by1 - by0) * inv | 0) + 1), nb = nx * ny;
    var gs = _lmGhostGS = _lmMbGrow(_lmGhostGS, nb + 1);
    gs.fill(0, 0, nb + 1);
    /* each square's count, then its end; then (ghosts from the last) each ghost put in place: a
     * square's ghosts in their order, gs[square] its start */
    for (j = 0; j < n; j++) {
        rr = Math.sqrt(gR2[j]) * LM_GHOST_REACH;
        var ix0 = (gX[j] - rr - bx0) * inv | 0, ix1 = Math.min(nx - 1, (gX[j] + rr - bx0) * inv | 0);
        var iy0 = (gY[j] - rr - by0) * inv | 0, iy1 = Math.min(ny - 1, (gY[j] + rr - by0) * inv | 0);
        for (iy = iy0; iy <= iy1; iy++) for (ix = ix0; ix <= ix1; ix++) gs[iy * nx + ix]++;
    }
    for (ix = 1; ix < nb; ix++) gs[ix] += gs[ix - 1];
    gs[nb] = gs[nb - 1];
    var gl = _lmGhostGL = _lmMbGrow(_lmGhostGL, gs[nb]);
    for (j = n - 1; j >= 0; j--) {
        rr = Math.sqrt(gR2[j]) * LM_GHOST_REACH;
        var jx0 = (gX[j] - rr - bx0) * inv | 0, jx1 = Math.min(nx - 1, (gX[j] + rr - bx0) * inv | 0);
        var jy0 = (gY[j] - rr - by0) * inv | 0, jy1 = Math.min(ny - 1, (gY[j] + rr - by0) * inv | 0);
        for (iy = jy0; iy <= jy1; iy++) for (ix = jx0; ix <= jx1; ix++) gl[--gs[iy * nx + ix]] = j;
    }
    gb[0] = bx0;
    gb[1] = by0;
    gb[2] = inv;
    gb[3] = nx;
    gb[4] = ny;
    var v = _lmGhostGBV = _lmMbGrow(_lmGhostGBV, n * 3);
    for (j = 0, ix = 0; j < n; j++, ix += 3) {
        v[ix] = gX[j];
        v[ix + 1] = gY[j];
        v[ix + 2] = gR2[j];
    }
    _lmGhostGBn = n;
}
/* One pass over the cells: each cell finds the ghosts it lies near in that grid (the scan of every
 * cell per ghost took 3 ms a frame with 50 ghosts and 4000 cells). n ghosts, maxSz the largest
 * ghost's size (not used any more: each ghost's own reach), conn the connection slots per ghost,
 * hiR the upper bound of the mass (lmGhostMassMax). Fills _lmGhostHit. */
/** @param {LmCell[]} cells
 * @param {number} n
 * @param {number} _maxSz
 * @param {number} conn
 * @param {number} hiR
 * @param {boolean} mainOk
 * @returns {void} */
function _lmGhostMatch(cells: LmCell[], n: number, _maxSz: number, conn: number, hiR: number, mainOk: boolean): void {
    var gX = _lmGhostX, gY = _lmGhostY, gR2 = _lmGhostR2, kind = _lmGhostKind, names = _lmGhostNames, alt = _lmGhostAlt, me = _lmGhostMe, gen = _lmGhostGen;
    var ns = conn * 3;
    var acc = _lmGhostAcc = _lmMbGrow(_lmGhostAcc, n * ns);
    var head = _lmGhostHead = _lmMbGrow(_lmGhostHead, n), cnt = _lmGhostCnt = _lmMbGrow(_lmGhostCnt, n);
    var cntH = _lmGhostCntH = _lmMbGrow(_lmGhostCntH, n), rr = _lmGhostRR = _lmMbGrow(_lmGhostRR, n);
    var hit = _lmGhostHit = _lmMbGrow(_lmGhostHit, n);
    /* the ghosts judged this frame (_lmGhostHold.pick); the others keep their verdict and counts */
    var H = _lmGhostHold, nd = H.pick(cells, n, conn, hiR, mainOk), due = H.due;
    /* the verdict cache's hits and misses this frame (lmCounters ghostHeld / ghostRejudged) */
    if (window.lmCounters) { window.lmCounters.inc('ghostRejudged', nd); window.lmCounters.inc('ghostHeld', n - nd); }
    if (nd === 0) return;
    acc.fill(0, 0, n * ns);
    head.fill(-1, 0, n);
    for (j = 0; j < n; j++) {
        if (due[j]) cnt[j] = cntH[j] = 0;
    }
    var m = 0, cc = _lmGhostCC;
    var reach2 = LM_GHOST_REACH * LM_GHOST_REACH, j, e;
    for (j = 0; j < n; j++) rr[j] = gR2[j] * reach2;
    /* the grid of the ghosts' reach boxes */
    _lmGhostGrid(n);
    var gb = _lmGhostGB, gs = _lmGhostGS, gl = _lmGhostGL, bx0 = gb[0], by0 = gb[1], inv = gb[2], nx = gb[3], ny = gb[4];
    /* some ghosts held: each square's ghosts judged this frame (H.ds starts, H.dl ghosts, in the
     * grid's order); a cell looks only at those (it looked at every ghost of its square, held ones
     * too: 0.7 ms a frame with 36 ghosts over one crowd) */
    if (nd < n) {
        var nb = nx * ny, ds = H.ds = _lmMbGrow(H.ds, nb + 1), dl = H.dl = _lmMbGrow(H.dl, gs[nb]), nk = 0, qs;
        for (qs = 0; qs < nb; qs++) {
            ds[qs] = nk;
            for (e = gs[qs]; e < gs[qs + 1]; e++) {
                if (due[gl[e]]) dl[nk++] = gl[e];
            }
        }
        ds[nb] = nk;
        gs = ds;
        gl = dl;
    }
    for (var i = 0; i < cells.length; i++) {
        var c = cells[i];
        if (!c || c.isFood || c.isVirus || !(c.size >= 40)) continue;
        if (c.isEjected || c.removed) continue;
        var cx = c.x, cy = c.y;
        var fx = (cx - bx0) * inv, fy = (cy - by0) * inv;
        if (!(fx >= 0 && fx < nx && fy >= 0 && fy < ny)) continue;
        var sq = (fy | 0) * nx + (fx | 0), e0 = gs[sq], e1 = gs[sq + 1];
        if (e0 === e1) continue;
        /* a copy the hide step hid: only behind a drawn copy (the same cell, there) */
        var hid = c.invisible === true || !!c._lmMbPosDup;
        if (hid) {
            var tw = c._lmMbTwin;
            if (!tw || tw.removed || tw.invisible === true || tw._lmMbPosDup) continue;
        }
        var s = typeof c.spectator === 'number' && c.spectator > 0 ? c.spectator : 0;
        /* a connection not in window.spects any more: nothing says where its cells are */
        if (s >= conn) continue;
        /* the main connection without fresh world updates (mainOk, drawGhostCells): its cells,
         * own ones too, stay drawn where they were last seen, no evidence of a player there */
        if (s === 0 && mainOk === false) continue;
        /* a connection that does not feed (not verified, stalled): where its cells are drawn says
         * nothing, a unit's own cells too (drawn and steered all the same) */
        if (!_lmMbFeeds(c)) continue;
        /* a cell of an older socket of that connection, still listed (the main one: _connectSeq) */
        if (c._lmGen !== undefined && s < gen.length && gen[s] === gen[s] && c._lmGen !== gen[s]) continue;
        var own = !!(c.isPlayerCell || c.isPlayerCellMulti), meOk = own && s === 0;
        var name = c._lmSrvName || '', r2 = c.size * c.size;
        for (e = e0; e < e1; e++) {
            j = gl[e];
            /* his name (a named ghost: one of two when the board moved across the list, alt), none
             * (an unnamed one), his name or none (3: a named row and an unnamed one), any (another
             * server's); the name first, the distance only for a cell that can be his (most cells
             * near a ghost are not) */
            var k = kind[j], named = k === 1 ? name === names[j] || name !== '' && name === alt[j] : k === 3 ? name === names[j] || !name : k !== 2 || !name;
            if (!named && !(meOk && me[j] !== 0)) continue;
            var dx = cx - gX[j], dy = cy - gY[j], d2 = dx * dx + dy * dy;
            if (!(d2 < rr[j])) continue;
            var inside = d2 < gR2[j];
            if (own) {
                /* the main player's own cells under the row the board marks as his, the next board
                 * showing it at that rank too (_lmGhostMe 2: the two boards agree, not proof): taken
                 * as his ghost, his mass there is enough, whoever else is near */
                if (meOk && me[j] === 2) {
                    var q = j * ns;
                    if (inside) acc[q] += r2;
                    acc[q + 1] += r2;
                    continue;
                }
                /* owning a cell is not being his player: with his name, or the main player's own
                 * cells under that row before the next board (1), a hypothesis weighed against the
                 * other players there (_lmGhostGroups), its cells within the reach, any size */
            } else {
                /* an unnamed ghost or another server's: the cells inside it only (unnamed ones also
                 * for 3) */
                if (!inside && k !== 1 && !(k === 3 && name)) continue;
                /* heavier than the whole bound: another player */
                if (r2 > hiR * gR2[j]) continue;
            }
            /* at most LM_GHOST_GROUP_MAX drawn cells and LM_GHOST_POOL_MAX pieces in all (a copy
             * hidden behind another cell is that cell: not counted against the first) */
            if (hid) {
                if (++cntH[j] + cnt[j] > LM_GHOST_POOL_MAX) continue;
            } else if (++cnt[j] > LM_GHOST_GROUP_MAX || cnt[j] + cntH[j] > LM_GHOST_POOL_MAX) continue;
            /* the mass of that connection's cells that can be his */
            acc[j * ns + s * 3 + 2] += r2;
            if (m >= _lmGhostCN.length) {
                _lmGhostCS = _lmMbGrow(_lmGhostCS, m + 1);
                _lmGhostCI = _lmMbGrow(_lmGhostCI, m + 1);
                _lmGhostCN = _lmMbGrow(_lmGhostCN, m + 1);
            }
            cc[m] = c;
            _lmGhostCS[m] = s;
            /* 1 inside, 2 an own cell of that connection, 4 a copy the hide step hid */
            _lmGhostCI[m] = (inside ? 1 : 0) | (own ? 2 : 0) | (hid ? 4 : 0);
            _lmGhostCN[m] = head[j];
            head[j] = m++;
        }
    }
    for (j = 0; j < n; j++) {
        if (!due[j]) continue;
        var gLo = LM_GHOST_ID_MIN * gR2[j], gHi = hiR * gR2[j], h = 0, may = false;
        for (q = j * ns, e = q + ns; q < e; q += 3) {
            if (acc[q] >= gLo && acc[q] <= gHi || acc[q] > 0 && acc[q + 1] >= gLo && acc[q + 1] <= gHi) { h = 1; break; }
            /* a group is no heavier than its connection's cells: none of about his mass there */
            if (acc[q + 2] >= gLo) may = true;
        }
        if (!h && may && cnt[j] <= LM_GHOST_GROUP_MAX && cnt[j] + cntH[j] <= LM_GHOST_POOL_MAX) {
            /* (numbers to a call that is not inlined are boxed: in a typed array) */
            _lmGhostNP[3] = gLo;
            _lmGhostNP[4] = gHi;
            h = _lmGhostGroups(j) ? 1 : 0;
        }
        hit[j] = h;
    }
    /* the pool lets go of the cells (removed cells are not kept alive by it) */
    for (i = 0; i < m; i++) cc[i] = null;
}
/* The cells that can be ghost j's player (its list in the pool) grouped into players. A group is
 * one connection's chain of linked pieces: near each other and of one server colour, or all own
 * cells of that connection (one player per connection; never with a cell that is not own there)
 * (its mass that connection's sum: copies are not added up); the groups of connections whose copies
 * the hide step matched are one player seen by several. A possible player is one connection's chain
 * of pieces near each other, whatever their colour. True when the groups between gLo and gHi are of
 * one player, one of them has its biggest piece inside the ghost (an own group: any piece, its mass
 * within the reach or inside it between gLo and gHi), and no possible player between gLo and gHi
 * has none of his pieces. A group whose pieces another connection shows in two server colours (its
 * copies there hidden or drawn; that connection gives each player its own: two players there) is no
 * player. Last (it can only
 * keep the ghost drawn): possible players that are not his, joined across connections by being near
 * each other (a player across a tile seam: part of him seen only by one tile, part only by another;
 * colours say nothing across connections), each cell once (a hidden copy of a piece judged with it
 * adds nothing): one of about his mass there may be him. */
/** @param {Int32Array} u
 * @param {number} a
 * @param {number} b
 * @returns {void} */
function _lmGhostJoin(u: Int32Array, a: number, b: number): void {
    for (; u[a] !== a; a = u[a]) u[a] = u[u[a]];
    for (; u[b] !== b; b = u[b]) u[b] = u[u[b]];
    if (a !== b) u[a] = b;
}
/** @param {number} j the ghost
 * @returns {boolean} */
function _lmGhostGroups(j: number): boolean {
    var gLo = _lmGhostNP[3], gHi = _lmGhostNP[4];
    /* (the cast: the pool's first entries, those of ghost j's list, are set this frame by _lmGhostMatch) */
    var cc = ((_lmGhostCC) as LmCell[]), cs = _lmGhostCS, ci = _lmGhostCI, idx = _lmGhostIdx, xs = _lmGhostXs, par = _lmGhostPar, one = _lmGhostPar1, pos = _lmGhostPos;
    var mo = _lmGhostMO, mp = _lmGhostMP, big = _lmGhostBig, bigIn = _lmGhostBigIn, mark = _lmGhostMark, mi = _lmGhostMI, gf = _lmGhostGF, dup = _lmGhostDup;
    var tA = _lmGhostTA, tB = _lmGhostTB, nt = 0, m = 0, a, b, x, p, maxR = 0, key, nc = 0, lastS = -1;
    var gR2 = _lmGhostR2[j], gap = LM_GHOST_LINK * Math.sqrt(gR2), CK = LM_GHOST_CONN_KEY;
    /* sorted by connection, then x (at most LM_GHOST_POOL_MAX): the pairs of one connection end where
     * x is too far or the connection's run ends; maxR over the pieces that can be linked (none
     * heavier than the ghost). REVISED 2026-11-30 (PFA): each piece inserted within its run of 8, the
     * runs merged after (one insertion into all of up to 256 pieces was 40 % of this function) */
    for (p = _lmGhostHead[j]; p >= 0; p = _lmGhostCN[p]) {
        var sz = cc[p].size;
        if (sz > maxR && sz * sz <= gR2) maxR = sz;
        key = cs[p] * CK + cc[p].x;
        for (b = m, x = m & ~7, m++; b > x && xs[b - 1] > key; b--) {
            xs[b] = xs[b - 1];
            idx[b] = idx[b - 1];
        }
        xs[b] = key;
        idx[b] = p;
    }
    /* merged two runs at a time, stable (equal keys keep the list's order, as the one insertion did);
     * scratch _lmGhostSX / _lmGhostOrd (filled only after) */
    var fx = xs, fi = idx, tx = _lmGhostSX, ti = _lmGhostOrd, tf, tn, w, q1, q2, ql, qr, qk;
    for (w = 8; w < m; w *= 2) {
        for (qk = 0; qk < m; qk = q2) {
            q1 = Math.min(qk + w, m);
            q2 = Math.min(qk + 2 * w, m);
            for (ql = qk, qr = q1; qk < q2; qk++) {
                if (qr < q2 && (ql >= q1 || fx[qr] < fx[ql])) { tx[qk] = fx[qr]; ti[qk] = fi[qr++]; }
                else { tx[qk] = fx[ql]; ti[qk] = fi[ql++]; }
            }
        }
        tf = fx; fx = tx; tx = tf;
        tn = fi; fi = ti; ti = tn;
    }
    if (fx !== xs) {
        for (qk = 0; qk < m; qk++) { xs[qk] = fx[qk]; idx[qk] = fi[qk]; }
    }
    var sx = _lmGhostSX, sy = _lmGhostSY, sr = _lmGhostSR, ss = _lmGhostSS, so = _lmGhostSO, sc = _lmGhostSC;
    for (a = 0; a < m; a++) {
        par[a] = one[a] = pos[a] = a;
        mo[a] = mp[a] = big[a] = mi[a] = 0;
        mark[a] = gf[a] = dup[a] = 0;
        p = idx[a];
        var cp = cc[p];
        sx[a] = cp.x;
        sy[a] = cp.y;
        sr[a] = cp.size;
        ss[a] = cs[p];
        so[a] = ci[p] & 2;
        sc[a] = cp._lmRawColor;
        if (cs[p] !== lastS) { lastS = cs[p]; nc++; }
    }
    /* two connections: one player only as the copies of one cell the hide step matched (the copy
     * hidden behind the other: _lmMbTwin), not by where they are; its twin found by its key; the
     * pairs kept (hidden, drawn) */
    for (a = 0; a < m; a++) {
        if (!(ci[idx[a]] & 4)) continue;
        var tw = cc[idx[a]]._lmMbTwin!, tk = (typeof tw.spectator === 'number' && tw.spectator > 0 ? tw.spectator : 0) * CK + tw.x, lo = 0, hi = m;
        while (lo < hi) {
            x = (lo + hi) >> 1;
            if (xs[x] < tk) lo = x + 1;
            else hi = x;
        }
        for (; lo < m && xs[lo] === tk; lo++) {
            if (cc[idx[lo]] !== tw) continue;
            if (ss[lo] !== ss[a]) {
                _lmGhostJoin(par, a, lo);
                tA[nt] = a;
                tB[nt++] = lo;
                dup[a] = 1;
            }
            break;
        }
    }
    /* one connection's own cells: its player's, all of them (its run: the nearest before) */
    for (a = 1; a < m; a++) {
        if (!so[a]) continue;
        for (b = a - 1; b >= 0 && ss[b] === ss[a]; b--) {
            if (so[b]) { _lmGhostJoin(one, a, b); break; }
        }
    }
    /* one connection: one player's pieces near each other and of one server colour of that
     * connection (and the possible players of the pieces with a colour); the groups, their mass and
     * biggest piece (inside when one of its biggest is) */
    /* (numbers to a call that is not inlined are boxed: in a typed array) */
    _lmGhostNP[0] = gR2;
    _lmGhostNP[1] = gap;
    _lmGhostNP[2] = maxR;
    _lmGhostNear(m, true);
    for (a = 0; a < m; a++) {
        for (x = a; one[x] !== x; x = one[x]);
        one[a] = x;
        _lmGhostJoin(par, a, x);
    }
    for (a = 0; a < m; a++) {
        for (x = a; par[x] !== x; x = par[x]);
        par[a] = x;
        p = idx[a];
        var r2 = sr[a] * sr[a], g = one[a];
        mo[g] += r2;
        /* an own group (2) and its mass inside the ghost */
        if (ci[p] & 2) {
            gf[g] |= 2;
            if (ci[p] & 1) mi[g] += r2;
        }
        if (r2 > big[g]) {
            big[g] = r2;
            bigIn[g] = ci[p] & 1;
        } else if (r2 === big[g] && (ci[p] & 1)) bigIn[g] = 1;
    }
    var player = -1, anchored = false;
    for (a = 0; a < m; a++) {
        if (one[a] !== a) continue;
        var ownG = (gf[a] & 2) !== 0;
        if (!(mo[a] >= gLo && mo[a] <= gHi) && !(ownG && mi[a] >= gLo && mi[a] <= gHi)) continue;
        /* pieces of about his mass that are two players: not known which one he is */
        if (!ownG && nt > 1 && _lmGhostTwoCols(a, nt)) return false;
        /* two players of about his mass: not known which one he is */
        if (player >= 0 && par[a] !== player) return false;
        player = par[a];
        if (bigIn[a] || ownG && mi[a] > 0) anchored = true;
    }
    if (!anchored) return false;
    /* possible players: pieces near each other on one connection, whatever their colour (the
     * pieces without one now); one of about his mass with none of his pieces may be another player */
    for (a = 0; a < m; a++) _lmGhostJoin(pos, a, one[a]);
    _lmGhostNear(m, false);
    for (a = 0; a < m; a++) {
        for (x = a; pos[x] !== x; x = pos[x]);
        pos[a] = x;
        mp[x] += sr[a] * sr[a];
    }
    for (a = 0; a < m; a++) if (par[a] === player) mark[pos[a]] = 1;
    for (a = 0; a < m; a++) if (pos[a] === a && !mark[a] && mp[a] >= gLo && mp[a] <= gHi) return false;
    /* an own group not his with about his mass inside the ghost: another player there */
    for (a = 0; a < m; a++) if (one[a] === a && (gf[a] & 2) && par[a] !== player && mi[a] >= gLo && mi[a] <= gHi) return false;
    return nc < 2 || !_lmGhostSeam(m, nt, player);
}
/* _lmGhostGroups: group g (one connection's pieces joined by one server colour) is two players when
 * another connection shows the copies of its pieces in two server colours (it gives each player its
 * own), whichever copy of each pair is the drawn one. One pass over the twin pairs (tA hidden, tB
 * drawn): per other connection one colour kept (_lmGhostColS, cleared after), the colour that
 * connection gives the cell a piece of g is, whether its copy there is hidden behind the piece or the
 * piece behind it.
 * REVISED 2026-11-28 (FM-01): the colours were kept per connection and side (hidden here / drawn
 * here), so two players of one nick and one colour here that another connection shows in two
 * colours were told apart only while both copies there were hidden (or both drawn): with one copy
 * drawn on each connection (which copy is drawn is the hide step's choice, no evidence of who the
 * cell is) each side had one colour and the ghost was hidden over them. */
var /** @type {unknown[]} */ _lmGhostColS: unknown[] = [], _lmGhostColT = new Int32Array(64);
/** @param {number} g the group
 * @param {number} nt the twin pairs
 * @returns {boolean} */
function _lmGhostTwoCols(g: number, nt: number): boolean {
    var ss = _lmGhostSS, sc = _lmGhostSC, one = _lmGhostPar1, tA = _lmGhostTA, tB = _lmGhostTB;
    var col = _lmGhostColS, used = 0, two = false, i, k, at, c;
    for (i = 0; i < nt && !two; i++) {
        var h = tA[i], d = tB[i];
        if (one[d] === g) { at = ss[h]; c = sc[h]; }
        else if (one[h] === g) { at = ss[d]; c = sc[d]; }
        else continue;
        if (!c) continue;
        if (col[at] === undefined || col[at] === null) {
            col[at] = c;
            if (used >= _lmGhostColT.length) _lmGhostColT = _lmMbGrow(_lmGhostColT, used + 1);
            _lmGhostColT[used++] = at;
        } else if (col[at] !== c) two = true;
    }
    for (k = 0; k < used; k++) col[_lmGhostColT[k]] = null;
    return two;
}
/* _lmGhostGroups, last: the groups that are not his (one connection's pieces of one server colour,
 * not of the player decided: _lmGhostPar), joined across two connections by one server colour and
 * being within gap of each other's edge (by x over all connections: each connection's run is sorted,
 * merged here), and through the hide step's matched copies; each cell once (a copy hidden behind a piece judged with it adds 0). True when one of them
 * spans two connections or more and is about his mass (another player there: the ghost stays drawn;
 * one connection's possible players were judged before, as they were). Uses _lmGhostPar1 (u),
 * _lmGhostMO (mass) and _lmGhostBig / _lmGhostBigIn (its first connection, two or more) once the
 * groups are decided. */
/** @param {number} m the pieces
 * @param {number} nt the twin pairs
 * @param {number} player the group decided as his
 * @returns {boolean} */
function _lmGhostSeam(m: number, nt: number, player: number): boolean {
    var gR2 = _lmGhostNP[0], gap = _lmGhostNP[1], maxR = _lmGhostNP[2], gLo = _lmGhostNP[3], gHi = _lmGhostNP[4];
    var par = _lmGhostPar, dup = _lmGhostDup, sx = _lmGhostSX, sy = _lmGhostSY, sr = _lmGhostSR, ss = _lmGhostSS, sc = _lmGhostSC;
    var u = _lmGhostPar1, mass = _lmGhostMO, first = _lmGhostBig, multi = _lmGhostBigIn, ord = _lmGhostOrd, run = _lmGhostRun;
    var tA = _lmGhostTA, tB = _lmGhostTB, a, b, i, k, nr = 0, any = false;
    for (a = 0; a < m; a++) {
        /* its one-connection group (one server colour: one player there), or not his */
        u[a] = par[a] === player ? -1 : u[a];
        if (u[a] >= 0) any = true;
        if (a === 0 || ss[a] !== ss[a - 1]) run[nr++] = a;
    }
    if (!any) return false;
    run[nr] = m;
    /* the twins (both not his) are one cell */
    for (i = 0; i < nt; i++) {
        a = tA[i]; b = tB[i];
        if (u[a] >= 0 && u[b] >= 0) _lmGhostJoin(u, a, b);
    }
    /* the runs merged by x (each one sorted): ord */
    var n = 0;
    for (k = 0; k < nr; k++) first[k] = run[k];
    while (n < m) {
        var best = -1, bx = Infinity;
        for (k = 0; k < nr; k++) {
            if (first[k] < run[k + 1] && sx[first[k]] < bx) { bx = sx[first[k]]; best = k; }
        }
        ord[n++] = first[best]++;
    }
    /* pairs of two connections near each other, both not his, of one server colour */
    for (i = 1; i < m; i++) {
        a = ord[i];
        if (u[a] < 0) continue;
        var ar = sr[a];
        if (ar * ar > gR2) continue;
        var ax = sx[a], ay = sy[a], as = ss[a], aCol = sc[a], farX = ar + maxR + gap;
        for (k = i - 1; k >= 0; k--) {
            b = ord[k];
            var dx = ax - sx[b];
            if (dx > farX) break;
            if (u[b] < 0 || ss[b] === as || !aCol || aCol !== sc[b]) continue;
            var br = sr[b];
            if (br * br > gR2) continue;
            var dy = ay - sy[b], lim = ar + br + gap;
            if (dx * dx + dy * dy > lim * lim) continue;
            _lmGhostJoin(u, a, b);
        }
    }
    for (a = 0; a < m; a++) { mass[a] = 0; multi[a] = 0; first[a] = -1; }
    for (a = 0; a < m; a++) {
        if (u[a] < 0) continue;
        for (b = a; u[b] !== b; b = u[b]);
        /* a copy adds neither mass nor a connection (the cell is its twin's) */
        if (dup[a]) continue;
        mass[b] += sr[a] * sr[a];
        if (first[b] < 0) first[b] = ss[a];
        else if (first[b] !== ss[a]) multi[b] = 1;
    }
    for (a = 0; a < m; a++) if (u[a] === a && multi[a] && mass[a] >= gLo && mass[a] <= gHi) return true;
    return false;
}
/* _lmGhostGroups (gR2, gap, maxR, gLo, gHi: _lmGhostNP): the pairs (a, b < a) of pieces of one connection (its run of the sorted pieces: at
 * most maxR + its radius + gap apart in x) within gap of each other's edge, neither heavier than the
 * ghost (gR2: a piece heavier than the ghost is no split piece of his, a player of its own), each
 * pair once; an own cell and one that is not own on that connection never (two players). col: the
 * pairs whose piece a has a server colour, those of one colour join the groups (_lmGhostPar1), the
 * others the possible players (_lmGhostPos); else the pairs whose piece a has none join the possible
 * players. (The groups are joined to the players and possible players after.) */
var _lmGhostNP = new Float64Array(5);
/** @param {number} m the pieces
 * @param {boolean} col
 * @returns {void} */
function _lmGhostNear(m: number, col: boolean): void {
    var xs = _lmGhostXs, sx = _lmGhostSX, sy = _lmGhostSY, sr = _lmGhostSR, ss = _lmGhostSS, so = _lmGhostSO, sc = _lmGhostSC, a, b;
    var gR2 = _lmGhostNP[0], gap = _lmGhostNP[1], maxR = _lmGhostNP[2], one = _lmGhostPar1, pos = _lmGhostPos;
    for (a = 1; a < m; a++) {
        var aCol = sc[a], ar = sr[a];
        if (col !== !!aCol || ar * ar > gR2) continue;
        var ax = sx[a], ak = xs[a], ay = sy[a], as = ss[a], ao = so[a], farX = ar + maxR + gap;
        for (b = a - 1; b >= 0; b--) {
            /* the key (connection-major): past farX or into the run of another connection */
            if (ak - xs[b] > farX) break;
            if (ss[b] !== as) break;
            if (so[b] !== ao) continue;
            var br = sr[b];
            if (br * br > gR2) continue;
            var dx = ax - sx[b], dy = ay - sy[b], lim = ar + br + gap;
            if (dx * dx + dy * dy > lim * lim) continue;
            /* one join per pair: the groups' links are added to the players and possible players after */
            if (col && sc[b] === aCol) _lmGhostJoin(one, a, b);
            else _lmGhostJoin(pos, a, b);
        }
    }
}
/* per connection number, whether it feeds this frame (filled by the frame's hide step); a
 * connection number not filled in is not in window.spects and does not feed */
window._lmCore_mb_ghosts = true;
