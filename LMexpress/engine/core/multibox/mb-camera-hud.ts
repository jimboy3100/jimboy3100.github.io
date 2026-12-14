// @ts-check
/* mb-camera-hud.js — Multibox rings, play gate, camera boxes, trails, and minimap markers.
 * Extracted from LMexpress/engine/ogario.v4.js (L5096-L5569).
 */
var LM_MB_RING_MIN_SCREEN_PX = 2; /* never thinner than this on screen */
/* the default colour of each player slot (P1 = the main client, P2..P6 = the units in their slots,
 * see lmMbEachPlayer), the defaults of the theme's mbRingColorP1..P6 (theme-presets.js); read
 * through lmMbSlotColor (another number: none) */
/** @type {Record<1 | 2 | 3 | 4 | 5 | 6, string> & { readonly [slot: number]: string | undefined }} */
var LM_MB_RING_DEFAULT_COLORS: Record<1 | 2 | 3 | 4 | 5 | 6, string> & { readonly [slot: number]: string | undefined } = { 1: '#FF2FD6', 2: '#00E5FF', 3: '#A855F7', 4: '#10B981', 5: '#FFB020', 6: '#FF5A36' };
/* The one reader of a player slot's colour (ring, minimap marker and trail, roster chip, camera and
 * viewport boxes, profile badges, phone and off-screen indicators): the theme's colour of that slot
 * (Theme > Basic theming, defaultSettings.mbRingColorP1..P6) when it is a #rgb / #rrggbb value, as
 * #rrggbb (callers may add two alpha digits), else the slot's default; '' for a number that is no
 * slot. A stored value is checked once per change (compared by identity), not per call. A slot
 * colour is never a cell's colour (the look registry, lmMbLookPut / lmMbApplyLook, keeps those). */
/** its theme keys by slot, and the last stored value read per slot with the colour it gave
 * @type {{ keys: readonly string[], raw: unknown[], out: string[] }} */
var _lmMbSlotCol: { keys: readonly string[], raw: unknown[], out: string[] } = { keys: ['', 'mbRingColorP1', 'mbRingColorP2', 'mbRingColorP3', 'mbRingColorP4', 'mbRingColorP5', 'mbRingColorP6'], raw: [], out: [] };
/** @param {number} slot @returns {string} */
function lmMbSlotColor(slot: number): string {
    /* #240: P7 and on (as many slots as profiles) take the colours of P2..P6 in turn (P7 P2's, P8
     * P3's ...): P1's stays the main player's alone, and no theme colour is added per slot */
    if (slot > 6 && slot <= LM_MB_MAX_PLAYERS && slot % 1 === 0) slot = 2 + (slot - 2) % 5;
    var def = LM_MB_RING_DEFAULT_COLORS[slot];
    if (!def) return '';
    var c = _lmMbSlotCol, t: LmThemeByName | null = typeof defaultSettings !== 'undefined' && defaultSettings ? defaultSettings : null;
    var v = t ? t[/** @type {string} a slot 1..6 (def above) */ ((c.keys[slot]) as string)] : undefined;
    if (c.out[slot] && c.raw[slot] === v) return /** @type {string} */ ((c.out[slot]) as string);
    c.raw[slot] = v;
    var ok = typeof v === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) ? v : def;
    return (c.out[slot] = ok.length === 4 ? '#' + ok[1] + ok[1] + ok[2] + ok[2] + ok[3] + ok[3] : ok);
}
var LM_MB_RING_SIZE = 6; /* the ring's width in % of the cell's radius */
/** The slot of the player that owns the cell: 1 = the main player's own cell, 2..6 = the own
 * cell of the unit in that slot (its owner, cell._lmOwner; 2 for a unit without a slot), 0 =
 * neither. Two players: 1 / 2 as before.
 * MB-R01 fix: resolve _lmOwnProxy first — a main-connection copy drawn for a unit's own cell
 * carries _lmOwnProxy = that unit's cell. Without this, a reconciled proxy had no ring.
 * MB-R35: a unit cell is ringed only for a valid owner (lmMbUnitValid: a unit of ours, not closed
 * or removed, in its slot); isPlayerCellMulti without one (an ownerless or stale copy) is no
 * player's (0), never P2 by default. A removed proxy is not resolved.
 * MB-R23 / MB-R35: a unit cell (and a proxy's own cell) must pass the one ownership read
 * (_lmMbOwnLive, mb-ghosts.js: valid owner, its socket's generation, an own id), so an old-
 * generation copy of a valid owner gets no ring; an invalid proxy leaves the main copy as it is
 * (no guessed slot). One read per cell (the proxy's own cell is not checked twice).
 * @param {LmCell | null | undefined} cell
 * @returns {PlayerSlotId | 0} */
function lmMultiboxRingPlayer(cell: LmCell | null | undefined): PlayerSlotId | 0 {
    if (!cell || cell.removed || cell.isFood || cell.isVirus || cell.isEjected) return 0;
    /* resolve the canonical cell: the glow does this too (runtime-globals.js) */
    var px = cell._lmOwnProxy;
    if (px && _lmMbOwnLive(px)) cell = /** @type {LmCell} checked just before */ ((px) as LmCell);
    else if (typeof cell.spectator === 'number' && cell.spectator > 0 && !_lmMbOwnLive(cell)) return 0;
    if (typeof cell.spectator === 'number' && cell.spectator > 0) {
        /* _lmMbOwnLive above: a valid unit owns it */
        var o = /** @type {LmMbUnit} */ ((cell._lmOwner) as LmMbUnit);
        return o.slotId >= 2 ? o.slotId : 2;
    }
    return cell.isPlayerCell ? 1 : 0;
}
/** The slot of the player the mouse and keys move now: 1 = the main player, else the focused
 * unit's (2 with two players). Callers ask "a unit?" with !== 1.
 * @returns {PlayerSlotId} */
function lmMultiboxControlledPlayer(): PlayerSlotId {
    if (window.multiboxPlayerEnabled && typeof lmMbFocusCheck === 'function') lmMbFocusCheck();
    var sp = window.multiboxPlayerEnabled ? getActiveSpect(window.multiboxPlayerEnabled) : null;
    return sp ? (sp.slotId >= 2 ? /** @type {PlayerSlotId} 2 or more */ ((sp.slotId) as PlayerSlotId) : 2) : 1;
}
/* C4: the player the mouse and keys move now, as window.core.split picks it (the selected
 * multibox unit when it exists, else the main player):
 * { index: 0 main | 1 unit, number: unit number (0 for the main player), slotId: its slot (1 the
 *   main player), sourceId: its connection number (0 the main one), playing: it has cells,
 *   cells: its own cells, mass: its total mass, minMass / maxMass: its smallest / biggest cell,
 *   refMass: the one opponents are compared with (maxMass with "biggest cell" selected, else
 *   minMass, as compareCells) }. min / max are measured from the cells here (the cached
 *   playerMin/MaxMass are only kept up while a colouring option is on); all 0 without own cells.
 *   null when there is no client, or no unit is selected and the main player is not in a game.
 *   The result is the same object each time (its cells list too): read it before the next call.
 * lite (actions, up to 100 per second from macro feed): no cells copy, only who gets the action,
 *   also for a dead main player: { target: the unit or legendmod (the object with the send*
 *   methods), transport: 'spect' | 'lm', slotId, sourceId: unit number (0 main), sock, gen:
 *   connection number, life: changes with each life, lifeGen: the life counter (_lmLife, one more
 *   at each spawn), alive }. A unit's life list (playerCellIDs) is replaced at its death and its
 *   next life fills the same list, so a split macro started while it was dead went on into its
 *   next life: lifeGen changes there (the main player's life, _lmLifeStartAt, already did).
 * A focus left on a source that is no unit of ours (closed or removed, a spectator) is moved on
 * first (lmMbFocusCheck); an action asked for at that moment gets no target (target null:
 * window.core.act refuses it), never the player the focus fell back to (it was meant for the
 * unit that went). */
/**
 * @overload
 * @param {true} lite
 * @returns {LmActiveUnitLite | null}
 */
/**
 * @overload
 * @param {boolean} [lite]
 * @returns {LmActiveUnit | null}
 */
/**
 * @param {boolean} [lite]
 * @returns {LmActiveUnitLite | LmActiveUnit | null}
 */
function lmActiveUnit(lite: true): LmActiveUnitLite | null;
function lmActiveUnit(lite?: boolean): LmActiveUnit | null;
function lmActiveUnit(lite?: boolean): LmActiveUnitLite | LmActiveUnit | null {
    var LM = window.legendmod;
    if (!LM) return null;
    if (window.multiboxPlayerEnabled && typeof lmMbFocusCheck === 'function' && lmMbFocusCheck() && lite === true) {
        return { target: null, transport: 'none', slotId: 0, sourceId: 0, sock: null, gen: 0, life: 0, lifeGen: 0, alive: false };
    }
    var n = window.multiboxPlayerEnabled || 0, sp = n ? getActiveSpect(n) : null, src, i;
    if (lite === true) {
        /* focus: the switch counter (lmMbPlayers.focusSeq), one more at each change of the player you control */
        var fq = window.lmMbPlayers ? +window.lmMbPlayers.focusSeq || 0 : 0;
        if (sp) return { target: sp, transport: 'spect', slotId: sp.slotId >= 2 ? sp.slotId : 2, sourceId: n, sock: sp.socket, gen: sp.connectionGeneration, life: sp.playerCellIDs, lifeGen: +sp._lmLife || 0, alive: sp.player === true && sp.active === true, focus: fq };
        return { target: LM, transport: 'lm', slotId: LM.slotId || 1, sourceId: 0, sock: LM.socket, gen: LM._connectSeq || 0, life: window.application ? window.application._lmLifeStartAt : 0, lifeGen: +LM._lmLife || 0, alive: !!LM.play, focus: fq };
    }
    /* one result and one cells list per client, filled again on each call (they were made new
     * on every call) */
    var r = LM._lmActUnit || (LM._lmActUnit = { index: 0, number: 0, slotId: 1, sourceId: 0, playing: false, cells: [], mass: 0, minMass: 0, maxMass: 0, refMass: 0 });
    var cells = r.cells;
    cells.length = 0;
    if (sp) src = typeof sp.getOwnPlayerCells === 'function' ? sp.getOwnPlayerCells() : [];
    else src = LM.playerCells || [];
    for (i = 0; i < src.length; i++) if (src[i] && !src[i].removed) cells.push(src[i]);
    if (!sp && !LM.play && !cells.length) return null;
    var minS = Infinity, maxS = 0;
    for (i = 0; i < cells.length; i++) {
        var s = +cells[i].size || 0;
        if (s < minS) minS = s;
        if (s > maxS) maxS = s;
    }
    var minMass = cells.length ? ~~(minS * minS / 100) : 0, maxMass = cells.length ? ~~(maxS * maxS / 100) : 0;
    r.index = sp ? 1 : 0;
    r.number = r.sourceId = sp ? n : 0;
    r.slotId = sp ? (sp.slotId && sp.slotId >= 2 ? sp.slotId : 2) : 1;
    r.playing = cells.length > 0 && (sp ? true : !!LM.play);
    /* no own cell: 0, not the mass the last life left */
    r.mass = cells.length ? (sp ? +sp.playerMass : +LM.playerMass) || 0 : 0;
    r.minMass = minMass;
    r.maxMass = maxMass;
    r.refMass = LM.selectBiggestCell ? maxMass : minMass;
    return r;
}
window.lmActiveUnit = lmActiveUnit;
/** The own cells of one multibox unit (its number) into out, a list the caller keeps (nothing
 * allocated per frame), from the unit's own index (spect.js getOwnPlayerCells): no scan of
 * LM.playerCellsMulti, which holds the cells of every unit together. Not a unit (a Full Map
 * tile, an in-game spectator, a number no one has): none. A unit of an older spect.js without
 * its own index: its cells in LM.playerCellsMulti, as before.
 * @param {number} n the unit's connection number (a ConnectionId; callers pass plain numbers)
 * @param {LmCell[]} out
 * @returns {LmCell[]} out */
function lmUnitCellsInto(n: number, out: LmCell[]): LmCell[] {
    var sp = n && typeof getActiveSpect === 'function' ? getActiveSpect(n) : null, own, i, c;
    out.length = 0;
    if (!sp || sp.player === false) return out;
    own = typeof sp.getOwnPlayerCells === 'function' ? sp.getOwnPlayerCells() : (window.legendmod && window.legendmod.playerCellsMulti);
    for (i = 0; own && i < own.length; i++) {
        c = own[i];
        if (c && !c.removed && c.spectator === n) out.push(c);
    }
    return out;
}
/** "My position" for what says where you are (LMEvents.api.getPosition, the
 * team position, Agar Tool): the centre of the own cells of the player you control
 * while it is alive, else the main player's, else the camera. LM.playerX/Y is the camera
 * (setView), which follows the focused unit or the middle of both players. Same frame as
 * LM.playerX/Y (add mapOffsetX/Y as before); a multibox unit counts only once it has a place on
 * this map, as in getMultiboxFrame. mass: the mass of that same player (the unit's while its
 * position is sent, else the main player's). null when there is no client.
 * @returns {LmPlayerPoint | null} x / y in the world frame (coords.d.ts WorldPosition, as plain fields) */
function lmMyPosition(): LmPlayerPoint | null {
    return window.legendmod ? lmPlayerPoint(false, false, { x: 0, y: 0, mass: 0 }) : null;
}
window.lmMyPosition = lmMyPosition;
/** Where a player is, for input that means "here, at my cell" (the gamepad stick pushed around it,
 * the phone joystick and Stop on release, Pause, Limit position, the death place): with "View on
 * middle of the players" the camera (LM.playerX/Y, the screen centre) is between the players, so
 * the screen centre is neither of them and the player was steered off course.
 * mainOnly false: the player you control, in lmMyPosition's order (the unit, else the main player,
 * else the camera); true: the main player P1 itself (its own cells' centre viewXTrue/YTrue, also
 * right at its death: playerSize still holds the last frame's cells until the next frame), else
 * the camera. screen: in page px (clientX/Y, as a mousemove gives them), the inverse of
 * getCursorPosition (the frame drawn around drawRender.camX/Y at LM.viewScale); else in the frame
 * of LM.playerX/Y. Fills out { x, y, mass } and returns it (the pad calls it each frame: no
 * allocation). null when there is no client.
 * @template {{ x?: number, y?: number, mass?: number }} T
 * @param {boolean} mainOnly
 * @param {boolean} screen true: x / y in CSS px (coords.d.ts ScreenPosition), false: in the world
 *   frame (WorldPosition), both as the plain fields of out
 * @param {T} out
 * @returns {(T & LmPlayerPoint) | null} */
function lmPlayerPoint<T extends { x?: number, y?: number, mass?: number }>(mainOnly: boolean, screen: boolean, out: T): (T & LmPlayerPoint) | null {
    var LM = window.legendmod;
    if (!LM) return null;
    var n = mainOnly ? 0 : window.multiboxPlayerEnabled || 0, sp = n ? getActiveSpect(n) : null, slot = 0;
    if (sp && sp.player && sp.playerCellIDs && sp.playerCellIDs.length && Number.isFinite(sp.playerX) && Number.isFinite(sp.playerY) &&
        (typeof sp.transformReady !== 'function' || sp.transformReady())) {
        out.x = sp.playerX; out.y = sp.playerY; out.mass = +sp.playerMass || 0;
        slot = typeof lmMbSlotOf === 'function' ? lmMbSlotOf(sp) : 2;
    } else if (((LM.play && LM.playerCells && LM.playerCells.length) || (mainOnly && LM.playerSize > 0)) && Number.isFinite(LM.viewXTrue) && Number.isFinite(LM.viewYTrue)) {
        out.x = LM.viewXTrue; out.y = LM.viewYTrue; out.mass = +LM.playerMass || 0;
        slot = 1;
    } else {
        out.x = LM.playerX; out.y = LM.playerY; out.mass = +LM.playerMass || 0;
    }
    /* #255 R01 (review 7707671366): which player that is (its slot: 1 the main player, 0 the camera: none), so the
     * team position's sender leaves exactly that one out of its block (app-ppv7.js _lmTeamUnitsOut), not one at its place */
    (out as T & LmPlayerPoint).slot = slot;
    if (screen) lmWorldToScreen(LM, out);
    return /** @type {T & LmPlayerPoint} x, y and mass written above on every path */ ((out) as T & LmPlayerPoint);
}
/** lmPlayerPoint's screen step, also for any other point of the world frame (lmMbOffscreen): pt.x /
 * pt.y in place to page px (CSS px, coords.d.ts ScreenPosition), the frame drawn around
 * drawRender.camX/Y at LM.viewScale on an LM.canvasWidth x canvasHeight screen. Kept between
 * lmPlayerPoint and its window line: the tests that cut lmPlayerPoint out take it along.
 * @template {{ x?: number, y?: number }} T
 * @param {LmConnection} LM
 * @param {T} pt
 * @returns {T} pt */
function lmWorldToScreen<T extends { x?: number, y?: number }>(LM: LmConnection, pt: T): T {
    var dr = window.drawRender, s = Number.isFinite(LM.viewScale) && Math.abs(LM.viewScale) > 0.000001 ? LM.viewScale : 1;
    var cx = dr && Number.isFinite(dr.camX) ? dr.camX : Number.isFinite(LM.viewX) ? LM.viewX : 0;
    var cy = dr && Number.isFinite(dr.camY) ? dr.camY : Number.isFinite(LM.viewY) ? LM.viewY : 0;
    var w = Number.isFinite(LM.canvasWidth) ? LM.canvasWidth : window.innerWidth, h = Number.isFinite(LM.canvasHeight) ? LM.canvasHeight : window.innerHeight;
    /* no place yet (no camera, no cells): the screen centre, as before (the casts: finite just tested) */
    pt.x = Number.isFinite(pt.x) ? (/** @type {number} */ ((pt.x) as number) - cx) * s + w * 0.5 : w * 0.5;
    pt.y = Number.isFinite(pt.y) ? (/** @type {number} */ ((pt.y) as number) - cy) * s + h * 0.5 : h * 0.5;
    return pt;
}
window.lmPlayerPoint = lmPlayerPoint;
/** C2: what the page shows now: 'practice' (practice arena), 'replay' (a replay plays),
 * 'live' (a real online game with the player you control alive: never a replay or practice),
 * 'worldSpectate' (Expanding Land World Spectate), 'spectate' (spectate / free spectate),
 * 'menu' (anything else: not in a game, dead, connecting). The menu open over a game that
 * goes on is still 'live'.
 * @returns {'practice' | 'replay' | 'live' | 'worldSpectate' | 'spectate' | 'menu'} */
function lmSessionType(): 'practice' | 'replay' | 'live' | 'worldSpectate' | 'spectate' | 'menu' {
    if (window.LMPractice && window.LMPractice.on) return 'practice';
    var LM = window.legendmod;
    if (window._lmEvReplayOn) return 'replay';
    try {
        var rs = window.LMReplayStudio;
        if (rs && typeof rs.isDriving === 'function' && rs.isDriving()) return 'replay';
    } catch (e) { }
    if (LM && LM.playingReplayServer && typeof lmReplayActive === 'function' && lmReplayActive()) return 'replay';
    if (!LM) return 'menu';
    /* the player you control has an own cell (lmActiveUnit's playing), without copying them */
    var u = lmActiveUnit(true), own = null, i;
    /* transport 'spect': target is the unit (lmActiveUnit sets both together) */
    if (u && u.transport === 'spect') own = typeof /** @type {LmMbUnit} */ ((u.target) as LmMbUnit).getOwnPlayerCells === 'function' ? /** @type {LmMbUnit} */ ((u.target) as LmMbUnit).getOwnPlayerCells() : null;
    else if (u && LM.play) own = LM.playerCells;
    for (i = 0; own && i < own.length; i++) if (own[i] && !own[i].removed) return 'live';
    if (typeof lmMbLiving === 'function' && lmMbLiving() > 0) return 'live';
    if (LM._isWorldSpectating) return 'worldSpectate';
    if (LM.isSpectateEnabled || LM.isFreeSpectate) return 'spectate';
    return 'menu';
}
window.lmSessionType = lmSessionType;
/** Why Play needs to wait now, '' when the server works (Play, Play as guest, Login and play and
 * Spectate are off until then): 'connecting' / 'closed' when the main socket is not open, 'stalled'
 * when an agar.io server sent no world update for 3 s (the freeze detector's major freeze), counted
 * from the opening; agar.io streams the world to the menu too. Not judged: no socket (nothing
 * chosen), Practice, replays, the 3 s after the tab comes back, the silence of other servers or of
 * Battle Royale (some send nothing before a spawn), master's "no server found" (Play retries) and
 * a private server's retries given up (_lmConnState 'gave-up': Play reopens it, LM._lmReopenLost).
 * now: performance.now() (_lmND's clock)
 * @param {LmConnection | null | undefined} LM
 * @param {number} now
 * @param {LmMaster | null | undefined} master window.master (master-client.js: _lmFindGaveUp)
 * @returns {'' | 'connecting' | 'closed' | 'stalled'} */
function lmPlayBlockReason(LM: LmConnection | null | undefined, now: number, master: LmMaster | null | undefined): '' | 'connecting' | 'closed' | 'stalled' {
    if (!LM || (master && master._lmFindGaveUp) || LM._lmConnState === 'gave-up' || (window.LMPractice && window.LMPractice.on) || window._lmEvReplayOn || window._lmReplayQuiet) return '';
    /** @type {(WebSocket & { _lmPractice?: boolean }) | null} the Practice arena's stand-in socket carries _lmPractice */
    var s: (WebSocket & { _lmPractice?: boolean }) | null = LM.socket;
    if (!s || s._lmPractice || (typeof lmIsReplayConn === 'function' ? lmIsReplayConn(LM) : String(LM.ws || '').indexOf('replay') !== -1)) return '';
    if (s.readyState === 0) return 'connecting';
    if (s.readyState !== 1) return 'closed';
    var d = LM._lmND;
    if (!d || !d.live || LM.serverType !== 'agario' || LM.gameMode === ':battleroyale') return '';
    if (d.hidden || now - d.visAt < 3000) return '';
    return now - (d.wMsgAt || d.t0) > 3000 ? 'stalled' : '';
}
/** What the menu's Play and Spectate buttons say, from lmPlayBlockReason's reason (#117): the same,
 * except a world stall ('stalled') while the main player is dead on a socket that still works: the
 * current connection's (its _lmND record is this connect's), open, its last message (of any kind)
 * at most 3 s old and ready to send a spawn (LM._lmSpawnReady: handshake, key, protocol). A dead
 * player is not kept from pressing Play or Spectate there; a server silent for 3 s, a closed or
 * connecting socket and a living player keep the reason. Never from the spectators (Full Map,
 * multibox units): only the main connection's own clock. lmPlayGate returns the strict reason;
 * Quick Respawn's one Play for the dead player applies this same exception to it (#136 DEP-06).
 * @param {LmConnection | null | undefined} LM
 * @param {number} now performance.now() (_lmND's clock)
 * @param {'' | 'connecting' | 'closed' | 'stalled'} reason lmPlayBlockReason(LM, now, ...)
 * @returns {'' | 'connecting' | 'closed' | 'stalled'} */
function lmMenuPlayReason(LM: LmConnection | null | undefined, now: number, reason: '' | 'connecting' | 'closed' | 'stalled'): '' | 'connecting' | 'closed' | 'stalled' {
    if (reason !== 'stalled' || !LM || LM.play) return reason;
    var d = LM._lmND;
    if (!d || !d.live || !LM.socket || LM.socket.readyState !== 1) return reason;
    if ((d.seq || 0) !== (LM._connectSeq || 0)) return reason;
    if (!(d.msgAt > 0 && now >= d.msgAt && now - d.msgAt <= 3000)) return reason;
    if (typeof LM._lmSpawnReady !== 'function' || !LM._lmSpawnReady()) return reason;
    return '';
}
/* Applies lmMenuPlayReason to the menu's play buttons when it changes (each drawn frame asks;
 * nothing is done or allocated while it stays the same); force: apply again (buttons rebuilt or
 * unlocked: unlockButtons, the one writer of their disabled state). The buttons stay visible,
 * disabled with the reason as their title. Toast buttons that reuse these classes are left alone.
 * Returns the strict reason (lmPlayBlockReason, the diagnostics); Quick Respawn
 * (_lmQuickDispatchPlayOnce) waits on it except where lmMenuPlayReason lets the dead player play. A change of what the menu shows is logged
 * once with the main connection's timings (no address, token or account). */
/** @type {string | null} the menu reason applied last (null: none yet) */
var _lmPlayOff: string | null = null;
/** @param {boolean} [force]
 * @returns {string} */
function lmPlayGate(force?: boolean): string {
    var r: '' | 'connecting' | 'closed' | 'stalled' = '', m = '', LM = window.legendmod, now = performance.now();
    try {
        r = lmPlayBlockReason(LM, now, window.master);
        m = lmMenuPlayReason(LM, now, r);
    } catch (e) { m = r; }
    /* #121: the first time the menu allows Play on an open game connection (user timing mark, once
     * per connection: _lmND.playMarked; not the Practice arena's stand-in socket or a replay) */
    var _lmPd = !m && LM ? LM._lmND : null;
    if (_lmPd && _lmPd.live && !_lmPd.playMarked && LM && LM.socket && LM.socket.readyState === 1 && !(LM.socket as WebSocket & { _lmPractice?: boolean })._lmPractice &&
        !(typeof lmIsReplayConn === 'function' && lmIsReplayConn(LM))) {
        _lmPd.playMarked = true;
        try { performance.mark('lm:play-allowed'); } catch (eMark) { }
    }
    if (m === _lmPlayOff && !force) return r;
    if (m !== _lmPlayOff && _lmPlayOff !== null && LM) {
        var d = LM._lmND;
        console.log('[LM PlayGate]', {
            menu: m, strict: r, connectSeq: LM._connectSeq || 0, diagSeq: d ? d.seq || 0 : null, state: LM._lmConnState || null,
            socketState: LM.socket ? LM.socket.readyState : null, mainPlaying: !!LM.play,
            lastMessageAge: d && d.msgAt ? Math.round(now - d.msgAt) : null, worldPacketAge: d && d.wMsgAt ? Math.round(now - d.wMsgAt) : null,
            /* Date.now() clock, not performance.now() */
            worldAppliedAt: LM.lastSuccessfulWorldUpdate || null,
            mainHeld: !!window.mainPlayerDeadMbActive, spawnGate: !!LM._spawnTransitGate
        });
    }
    _lmPlayOff = m;
    if (typeof $ !== 'function') return r;
    var key = m ? 'pkg.playdis.' + m : '';
    $('.btn-play, .btn-play-guest, .btn-login-play, .btn-spectate').each(/** @this {HTMLButtonElement} */ function (this: HTMLButtonElement) {
        if ($(this).closest('#toast-container, .toast').length) return;
        this.disabled = !!m;
        if (m) {
            this.setAttribute('data-lm-play-off', '1');
            this.setAttribute('data-i18n-title', key);
            this.title = lmT(key);
        } else if (this.hasAttribute('data-lm-play-off')) {
            this.removeAttribute('data-lm-play-off');
            this.removeAttribute('data-i18n-title');
            this.removeAttribute('title');
        }
    });
    return r;
}
window.lmPlayGate = lmPlayGate;
/* one reused result: both renderers read it at once, before the next cell asks */
/** @type {{ player: PlayerSlotId | 0, color: string, width: number }} */
var _lmMbRingOut: { player: PlayerSlotId | 0, color: string, width: number } = { player: 0, color: '', width: 0 };
/*
 * The ring of this cell, or null for none: { player, color, width }, width in
 * world units. radius = the cell's drawn radius, scale = the camera zoom.
 * The object is reused (no allocation per cell per frame): read it before
 * asking for the next cell's ring.
 */
/** @param {LmCell} cell
 * @param {number} radius
 * @param {number} scale
 * @returns {LmMbRing | null} */
function lmMultiboxRing(cell: LmCell, radius: number, scale: number): LmMbRing | null {
    var LM = window.legendmod;
    var mbOn = !!(LM && LM.multiBoxPlayerExists);
    var ownOutline = !!defaultmapsettings.cellStrokePlayer;
    if (!mbOn && !ownOutline) return null;
    if (!(radius > 0) || !Number.isFinite(radius)) return null;
    var player = lmMultiboxRingPlayer(cell);
    if (!player) return null;
    if (mbOn && player === lmMultiboxControlledPlayer()) {
        var ringPct = Number(defaultSettings.mbRingWidth) || LM_MB_RING_SIZE;
        var width = radius * ringPct / 100;
        if (scale > 0) width = Math.max(width, LM_MB_RING_MIN_SCREEN_PX / scale);
        _lmMbRingOut.player = player;
        _lmMbRingOut.color = lmMbSlotColor(player);
        _lmMbRingOut.width = Math.min(width, radius);
        return /** @type {LmMbRing} player set to a slot just above (0 returned null) */ ((_lmMbRingOut) as LmMbRing);
    }
    if (!ownOutline) return null;
    var outWidth = Math.max(4, Math.min(8, radius * 0.06));
    if (scale > 0) outWidth = Math.max(outWidth, 3 / scale);
    _lmMbRingOut.player = player;
    _lmMbRingOut.color = '#FFF906';
    _lmMbRingOut.width = Math.min(outWidth, radius);
    return /** @type {LmMbRing} */ ((_lmMbRingOut) as LmMbRing);
}

/*
 * Multibox camera (drawRender.getMultiboxFrame): another player is kept on
 * screen with the one you control when the zoom that fits them both is at
 * least NEAR x the normal zoom; at FAR or less the camera only follows the
 * player you control; in between it blends. NEAR is also the furthest the
 * frame zooms out (the combat zoom stays): "View on middle of all players"
 * centres on all of them, it does not zoom out further to fit them all.
 */
var LM_MB_CAMERA_NEAR = 0.8;
var LM_MB_CAMERA_FAR = 0.6;
/** @param {number} edge0
 * @param {number} edge1
 * @param {number} x
 * @returns {number} */
function lmSmoothstep(edge0: number, edge1: number, x: number): number {
    var t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
}
/** One multibox player for the camera: its centre (cx, cy), size, and the box
 * around its cells (x +- radius), from where they are drawn. out: a box to fill,
 * else a new one. World frame (the frame cell.x / cell.y are drawn in).
 * @param {ArrayLike<LmCell | null | undefined> | null | undefined} cells
 * @param {number} cx
 * @param {number} cy
 * @param {number} size
 * @param {LmMbBox} [out]
 * @returns {LmMbBox} */
function lmMultiboxPlayerBox(cells: ArrayLike<LmCell | null | undefined> | null | undefined, cx: number, cy: number, size: number, out?: LmMbBox): LmMbBox {
    var box = out || { x: 0, y: 0, size: 0, minX: 0, maxX: 0, minY: 0, maxY: 0 };
    box.x = cx; box.y = cy; box.size = size;
    return lmMbBoxCells(cells, box);
}
/** the box around the cells into box, from its centre box.x / box.y. The camera fills its
 * reused boxes this way: numbers passed as arguments to a call that is not inlined are
 * allocated each time, fields are not
 * @template {LmMbBox} B
 * @param {ArrayLike<LmCell | null | undefined> | null | undefined} cells
 * @param {B} box
 * @returns {B} box */
function lmMbBoxCells<B extends LmMbBox>(cells: ArrayLike<LmCell | null | undefined> | null | undefined, box: B): B {
    box.minX = box.maxX = box.x;
    box.minY = box.maxY = box.y;
    for (var i = 0; cells && i < cells.length; i++) {
        var c = cells[i];
        if (!c || c.removed || !Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(c.size) || c.size <= 0) continue;
        var r = c.size;
        if (c.x - r < box.minX) box.minX = c.x - r;
        if (c.x + r > box.maxX) box.maxX = c.x + r;
        if (c.y - r < box.minY) box.minY = c.y - r;
        if (c.y + r > box.maxY) box.maxY = c.y + r;
    }
    return box;
}
/** Our players in slot order: P1 = the main client (window.legendmod), then the playing
 * spect.js units (player true; never a Full Map or in-game spectator) by unit number, alive
 * or not. fn(player, slot, arg) for each (slot 1..), returning true stops. Nothing is
 * allocated: fn and arg are the caller's. The units made by addBox come in their player slots
 * (lmMbPlayers: a slot keeps its number when another unit goes, so P4 stays P4 without P3); a
 * unit without a slot (an older spect.js, a script) by its number as before (slot then counts on
 * past 6).
 * @template A
 * @param {(p: LmConnection | LmMbUnit, slot: number, arg: A) => boolean | void} fn
 * @param {A} arg
 * @returns {void} */
function lmMbEachPlayer<A>(fn: (p: LmConnection | LmMbUnit, slot: number, arg: A) => boolean | void, arg: A): void {
    var LM = window.legendmod, slot = 1, last = 0, next, n, s, i;
    if (LM && fn(LM, 1, arg) === true) return;
    var ord = typeof lmMbPlayers !== 'undefined' ? lmMbPlayers.ordered : null;
    if (ord && ord.length) {
        for (i = 0; i < ord.length; i++) if (fn(ord[i], ord[i].slotId, arg) === true) return;
        return;
    }
    if (typeof spects === 'undefined' || !spects) return;
    for (; ;) {
        next = null;
        for (i = 0; i < spects.length; i++) {
            s = spects[i];
            if (!s || s.player !== true) continue;
            n = +s.number || 0;
            if (n > last && (!next || n < +next.number)) next = s;
        }
        if (!next) return;
        last = +next.number;
        if (fn(next, ++slot, arg) === true) return;
    }
}
/** The camera box of one of our players into out (its centre, size and the box around its
 * cells), or null while it has no place on this map: the main client while it has cells and
 * a view centre (opcode 17); a unit while it has own cells, a position and a known offset /
 * orientation (transformReady). The main client's size is the one out.size holds on entry.
 * @param {LmConnection | LmMbUnit | null | undefined} p
 * @param {LmMbBox} out
 * @returns {LmMbBox | null} */
function lmMbCameraBox(p: LmConnection | LmMbUnit | null | undefined, out: LmMbBox): LmMbBox | null {
    var LM = window.legendmod;
    if (!p) return null;
    var hasValidCell = function (cells: ArrayLike<LmCell | null | undefined> | null | undefined): boolean {
        for (var i = 0; cells && i < cells.length; i++) {
            var c = cells[i];
            if (c && !c.removed && Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.size) && c.size > 0) return true;
        }
        return false;
    };
    if (p === LM) {
        if (!LM.playerCells || !LM.playerCells.length || !Number.isFinite(LM.viewXTrue) || !Number.isFinite(LM.viewYTrue) ||
            !Number.isFinite(out.size) || out.size < 0 || !hasValidCell(LM.playerCells)) return null;
        out.x = LM.viewXTrue;
        out.y = LM.viewYTrue;
        return lmMbBoxCells(LM.playerCells, out);
    }
    /* a unit whose offset/orientation isn't known yet has no place on this map */
    if (!p.player || !p.playerCellIDs || !p.playerCellIDs.length || !Number.isFinite(p.playerX) || !Number.isFinite(p.playerY) ||
        !Number.isFinite(p.playerSize) || p.playerSize <= 0 || (typeof p.transformReady === 'function' && !p.transformReady())) return null;
    var cells = p.getOwnPlayerCells();
    if (!cells.length || !hasValidCell(cells)) return null;
    out.x = p.playerX;
    out.y = p.playerY;
    out.size = p.playerSize;
    return lmMbBoxCells(cells, out);
}
/** lmMbEachPlayer step of drawRender.getMultiboxFrame: the placed players' boxes, in slot order.
 * stall: a unit whose world updates stopped for more than LM_MB_STALL_MS (_lmMbStalled, the rule
 * of the frame's hide step): its cells are where they were last seen, so it does not pull the
 * camera towards it (getMultiboxFrame); the camera may still start on it (the player you
 * control, or the only one placed), and a shorter gap changes nothing. w: getMultiboxFrame's.
 * MB-R35: the mouse and keys stay with the unit in focus also while it has no place (dead,
 * spawning again, orientation not known yet), so the camera stays with it too: on its last place
 * (p._lmCamLast, one object per unit, kept from its last placed frame; stall: it does not move;
 * B007: held only within the main session and slot occupancy it was taken in, none taken by a closed
 * or removed unit),
 * not on another player the input does not reach. A unit in focus never placed keeps the rule
 * above (the main player, else the first placed unit).
 * @param {LmConnection | LmMbUnit} p
 * @param {number} _slot
 * @param {LmMbCamera} f
 * @returns {void} */
function lmMbCameraCollect(p: LmConnection | LmMbUnit, _slot: number, f: LmMbCamera): void {
    var b = f.boxes[f.n] || (f.boxes[f.n] = { x: 0, y: 0, size: 0, minX: 0, maxX: 0, minY: 0, maxY: 0, stall: false, w: 0 });
    var LM = window.legendmod, last = p !== LM ? lmMbCameraHeld(p, LM) : null;
    b.size = f.mainSize;
    if (!lmMbCameraBox(p, b)) {
        if (!last || Number(p.number) !== (+/** @type {number} null (the main) gives +null = 0 */ ((window.multiboxPlayerEnabled) as number) || 0)) return;
        b.x = last.x; b.y = last.y; b.size = last.size;
        b.minX = last.minX; b.maxX = last.maxX; b.minY = last.minY; b.maxY = last.maxY;
        b.stall = true;
        f.who[f.n++] = p;
        f.units++;
        return;
    }
    b.stall = p !== LM && typeof _lmMbStalled === 'function' && _lmMbStalled(p, f.now);
    f.who[f.n++] = p;
    if (p === LM) return;
    f.units++;
    if (p.closedByUser || p._lmRemoved) return;
    if (!last) last = p._lmCamLast || (p._lmCamLast = { x: 0, y: 0, size: 0, minX: 0, maxX: 0, minY: 0, maxY: 0, mainSeq: 0, slotEpoch: 0 });
    last.mainSeq = +(LM._connectSeq || 0); last.slotEpoch = Number(p.slotEpoch) || 0;
    last.x = b.x; last.y = b.y; last.size = b.size;
    last.minX = b.minX; last.maxX = b.maxX; last.minY = b.minY; last.maxY = b.maxY;
}
/** B007: the held box of unit p (lmMbCameraCollect) while it is still this unit's in this main session
 * (legendmod._connectSeq) and slot occupancy (slotEpoch), else null (the focus falls back to the old rule) */
function lmMbCameraHeld(p: LmConnection | LmMbUnit, LM: LmConnection): LmMbCameraHold | null {
    var h = p._lmCamLast;
    return h && h.mainSeq === +(LM._connectSeq || 0) && h.slotEpoch === (Number(p.slotEpoch) || 0) ? h : null;
}
/** Rotate Map (_retranslateAllOnFlip 5b): a unit's held box follows the map, placed or not: centre
 * reflected with legendmod.translateX/Y (the map bounds, not a sign flip), the mirrored min/max swapped,
 * size kept */
function lmMbCameraHoldFlip(sp: LmConnection | LmMbUnit, xFlipped: boolean, yFlipped: boolean, LM: LmConnection): void {
    var h = sp._lmCamLast, a;
    if (!h) return;
    if (xFlipped) { h.x = LM.translateX(h.x); a = h.minX; h.minX = LM.translateX(h.maxX); h.maxX = LM.translateX(a); }
    if (yFlipped) { h.y = LM.translateY(h.y); a = h.minY; h.minY = LM.translateY(h.maxY); h.maxY = LM.translateY(a); }
}
/*
 * Minimap: a dot for each of our players placed on the map (P1 and every playing unit, as the
 * camera places them), in its slot colour; the player you control full size with the own dot's
 * stroke and drawn last, the others smaller. false (nothing drawn) while no multibox unit plays
 * or none of our players is placed: the own dot is drawn as before. ctx: the minimap canvas,
 * r / l: map offsets, n: scale, th: defaultSettings, trail: Settings > Minimap showMiniMapTrail
 * (each unit's trail, under all the dots; P1's is drawn by the minimap draw). Nothing allocated
 * per frame (the dots' places and the trails are reused).
 */
/** @typedef {{ miniMapMyCellSize: number, miniMapMyCellStrokeSize: number, miniMapMyCellStrokeColor: string,
 *   miniMapMyCellColor: string }} LmMbMiniMapTheme the defaultSettings fields the dots read */
/** @typedef {{ ctx: CanvasRenderingContext2D | null, r: number, l: number, n: number, th: LmMbMiniMapTheme | null,
 *   active: LmConnection | LmMbUnit | null, drawn: number, aIdx: number, trail: boolean, seen: number, map: number,
 *   now: number, dots: { x: number, y: number, slot: number }[], box: LmMbBox }} LmMbMiniMap */
/** @typedef {LmMbMiniMap & { ctx: CanvasRenderingContext2D, th: LmMbMiniMapTheme }} LmMbMiniMapWalk
 * _lmMbMm while lmMbMiniMapMarkers walks the players (ctx and th set) */
/** @type {LmMbMiniMap} */
type LmMbMiniMapTheme = { miniMapMyCellSize: number, miniMapMyCellStrokeSize: number, miniMapMyCellStrokeColor: string,
  miniMapMyCellColor: string };
type LmMbMiniMap = { ctx: CanvasRenderingContext2D | null, r: number, l: number, n: number, th: LmMbMiniMapTheme | null,
  active: LmConnection | LmMbUnit | null, drawn: number, aIdx: number, trail: boolean, seen: number, map: number,
  now: number, dots: { x: number, y: number, slot: number }[], box: LmMbBox };
type LmMbMiniMapWalk = LmMbMiniMap & { ctx: CanvasRenderingContext2D, th: LmMbMiniMapTheme };
var _lmMbMm: LmMbMiniMap = { ctx: null, r: 0, l: 0, n: 0, th: null, active: null, drawn: 0, aIdx: -1,
    trail: false, seen: 0, map: 0, now: 0, dots: [],
    box: { x: 0, y: 0, size: 0, minX: 0, maxX: 0, minY: 0, maxY: 0 } };
/*
 * Minimap trail of one of our players (Settings > Minimap, showMiniMapTrail): its points tr (a
 * reused array of at most LM_MINIMAP_TRAIL_MAX, about a minute at a point every
 * LM_MINIMAP_TRAIL_MS); when tick (the player's own clock, kept by the caller) a point at x / y,
 * the oldest one reused once full; a jump of over a quarter of the map (respawn, multibox swap)
 * starts it again. Drawn half transparent in col from the oldest point to x / y. One rule for
 * P1's (application._lmTrail, the minimap draw) and each unit's (_lmMbTrails, lmMbMiniMapMarkers).
 */
var LM_MINIMAP_TRAIL_MS = 500, LM_MINIMAP_TRAIL_MAX = 120;
/** @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number }[]} tr drawn (world frame) points
 * @param {number} x
 * @param {number} y
 * @param {boolean} tick
 * @param {number} mapSize
 * @param {number} r
 * @param {number} l
 * @param {number} n
 * @param {string} col
 * @returns {void} */
function lmMiniMapTrail(ctx: CanvasRenderingContext2D, tr: { x: number, y: number }[], x: number, y: number, tick: boolean, mapSize: number, r: number, l: number, n: number, col: string): void {
    if (tick) {
        var last = tr[tr.length - 1], pt = null;
        if (last && Math.abs(last.x - x) + Math.abs(last.y - y) > (mapSize || 14000) / 4) tr.length = 0;
        if (tr.length >= LM_MINIMAP_TRAIL_MAX) pt = tr.shift();
        if (pt) { pt.x = x; pt.y = y; } else pt = { x: x, y: y };
        tr.push(pt);
    }
    if (tr.length < 2) return;
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = col;
    ctx.beginPath();
    ctx.moveTo((tr[0].x + r) * n, (tr[0].y + l) * n);
    for (var i = 1; i < tr.length; i++) ctx.lineTo((tr[i].x + r) * n, (tr[i].y + l) * n);
    ctx.lineTo((x + r) * n, (y + l) * n);
    ctx.stroke();
    ctx.restore();
}
/* The units' minimap trails by slot (2..LM_MB_MAX_PLAYERS, made once per slot that played): pts
 * (drawn coordinates, flipped by _retranslateAllOnFlip), p / epoch: the unit they belong to (another
 * unit or slotEpoch in the slot starts them again), map: the map size, t: the time of the last point,
 * walk: the minimap walk (_lmMbTrailWalk) that last visited it. */
/** @type {(LmMbTrail | null)[]} */
var _lmMbTrails: (LmMbTrail | null)[] = [null, null];
var _lmMbTrailWalk = 0;
/* empties the unit trails of every slot the walk keep did not visit (0: all of them); #240: a walk
 * stamp per trail instead of a bit per slot (slots above 30 do not fit in a number's bits) */
/** @param {number} keep
 * @returns {void} */
function lmMbTrailsClear(keep: number): void {
    for (var i = 2; i < _lmMbTrails.length; i++) {
        var e = _lmMbTrails[i];
        if (e && (!keep || e.walk !== keep)) { e.pts.length = 0; e.p = null; }
    }
}
/** one unit's trail, sampled at its dot (b: its camera box, null while not placed). Cleared as
 * P1's: not playing (a death), a map size change, a jump; and when its slot has another unit.
 * @param {LmConnection | LmMbUnit} p
 * @param {number} slot
 * @param {LmMbBox | null} b
 * @param {LmMbMiniMapWalk} m
 * @returns {void} */
function lmMbMiniMapTrailStep(p: LmConnection | LmMbUnit, slot: number, b: LmMbBox | null, m: LmMbMiniMapWalk): void {
    if (!(slot >= 2 && slot <= LM_MB_MAX_PLAYERS && slot % 1 === 0)) return;
    while (_lmMbTrails.length <= slot) _lmMbTrails.push(null);
    var e = _lmMbTrails[slot] || (_lmMbTrails[slot] = { pts: [], p: null, epoch: 0, map: 0, t: 0, walk: 0 });
    var live = !!b && p.active === true, epoch = Number(p.slotEpoch) || 0;
    e.walk = m.seen;
    if (!live || e.p !== p || e.epoch !== epoch || e.map !== m.map) {
        e.pts.length = 0; e.p = p; e.epoch = epoch; e.map = m.map;
        if (!live) return;
    }
    /* (or the clock set back: no point for as long as it went back) */
    var tick = m.now - e.t >= LM_MINIMAP_TRAIL_MS || m.now < e.t;
    if (tick) e.t = m.now;
    /* (live: b is set) */
    lmMiniMapTrail(m.ctx, e.pts, /** @type {LmMbBox} */ ((b) as LmMbBox).x, /** @type {LmMbBox} */ ((b) as LmMbBox).y, tick, m.map, m.r, m.l, m.n, lmMbSlotColor(slot) || m.th.miniMapMyCellColor);
}
/** one dot at b.x / b.y (b: a box, so no coordinate is passed as a number)
 * @param {LmMbMiniMapWalk} m
 * @param {{ x: number, y: number }} b
 * @param {number} slot
 * @param {boolean} active
 * @returns {void} */
function lmMbMiniMapDot(m: LmMbMiniMapWalk, b: { x: number, y: number }, slot: number, active: boolean): void {
    var ctx = m.ctx, th = m.th, size = th.miniMapMyCellSize;
    ctx.beginPath();
    ctx.arc((b.x + m.r) * m.n, (b.y + m.l) * m.n, active ? size : size * 0.75, 0, Math.PI * 2, false);
    ctx.closePath();
    if (active && th.miniMapMyCellStrokeSize > 0) {
        ctx.lineWidth = th.miniMapMyCellStrokeSize;
        ctx.strokeStyle = th.miniMapMyCellStrokeColor;
        ctx.stroke();
    }
    ctx.fillStyle = lmMbSlotColor(slot) || th.miniMapMyCellColor;
    ctx.fill();
}
/** @param {LmConnection | LmMbUnit} p
 * @param {number} slot
 * @param {LmMbMiniMapWalk} m
 * @returns {void} */
function lmMbMiniMapStep(p: LmConnection | LmMbUnit, slot: number, m: LmMbMiniMapWalk): void {
    var b = lmMbCameraBox(p, m.box);
    if (m.trail && slot >= 2) lmMbMiniMapTrailStep(p, slot, b, m);
    if (!b) return;
    var d = m.dots[m.drawn] || (m.dots[m.drawn] = { x: 0, y: 0, slot: 0 });
    d.x = b.x; d.y = b.y; d.slot = slot;
    if (p === m.active) m.aIdx = m.drawn;
    m.drawn++;
}
/** @param {CanvasRenderingContext2D | null | undefined} ctx
 * @param {number} r
 * @param {number} l
 * @param {number} n
 * @param {LmMbMiniMapTheme | null | undefined} th defaultSettings
 * @param {boolean} trail
 * @returns {boolean} */
function lmMbMiniMapMarkers(ctx: CanvasRenderingContext2D | null | undefined, r: number, l: number, n: number, th: LmMbMiniMapTheme | null | undefined, trail: boolean): boolean {
    var LM = window.legendmod, i;
    if (!LM || !LM.multiBoxPlayerExists || !ctx || !th) {
        lmMbTrailsClear(0);
        return false;
    }
    var m = _lmMbMm, focus = window.multiboxPlayerEnabled ? getActiveSpect(window.multiboxPlayerEnabled) : null;
    m.ctx = ctx; m.r = r; m.l = l; m.n = n; m.th = th; m.active = focus || LM; m.drawn = 0; m.aIdx = -1;
    /* this walk's stamp (never 0: lmMbTrailsClear(0) empties every trail) */
    _lmMbTrailWalk = _lmMbTrailWalk >= 0x3fffffff ? 1 : _lmMbTrailWalk + 1;
    m.trail = !!trail; m.seen = _lmMbTrailWalk; m.map = LM.mapSize; m.now = m.trail ? Date.now() : 0;
    /* (LmMbMiniMapWalk: ctx and th set just above, cleared after the walk) */
    lmMbEachPlayer(lmMbMiniMapStep, /** @type {LmMbMiniMapWalk} */ ((m) as LmMbMiniMapWalk));
    /* the trail of a slot not visited (its unit removed, multibox ended) or with the setting off */
    lmMbTrailsClear(m.seen);
    for (i = 0; i < m.drawn; i++) if (i !== m.aIdx) lmMbMiniMapDot(/** @type {LmMbMiniMapWalk} */ ((m) as LmMbMiniMapWalk), m.dots[i], m.dots[i].slot, false);
    if (m.aIdx >= 0) lmMbMiniMapDot(/** @type {LmMbMiniMapWalk} */ ((m) as LmMbMiniMapWalk), m.dots[m.aIdx], m.dots[m.aIdx].slot, true);
    m.ctx = m.th = m.active = null;
    return m.drawn > 0;
}
/*
 * Off-screen markers (Settings > Multibox, mbOffscreenArrows; modules/hudhelpers.js draws them on
 * its edge canvas, the 2D layer above the game canvas in every renderer): each of our other players
 * (lmMbEachPlayer: P1 and the units in their slots, never a Full Map tile or the in-game spectator;
 * never the one you control) that is ALIVE (lmMbPlayers.unitState: a dead unit, one in RESET_WAIT,
 * a spectator are not), whose world updates have not stopped (_lmMbStalled, the camera's rule), with
 * a place on this map (lmMbCameraBox, the minimap dot's place: a unit only once its orientation is
 * known, so a mirrored map is already in the drawn frame) and its centre outside the w x h screen
 * (CSS px, lmWorldToScreen: the transform the frame is drawn with). Into _lmMbOff.list[0 .. n): screen
 * x / y, slot, the slot colour (read as the ring and the minimap dot read it) and the label: P2, with
 * dist "P2 3.4k" (world units from the player you control, lmPlayerPoint). Nothing allocated per
 * frame: the entries are reused and a slot's label is made again only when its distance moves by
 * 100 units. n 0 while multibox is off.
 */
/** @typedef {{ x: number, y: number, slot: number, color: string, label: string }} LmMbOffMark */
/** @typedef {{ n: number, list: LmMbOffMark[], w: number, h: number, dist: boolean, meOk: boolean, now: number,
 *   active: LmConnection | LmMbUnit | null, box: LmMbBox, pt: { x: number, y: number }, me: LmPlayerPoint,
 *   labels: string[], keys: number[] }} LmMbOff */
/** @type {LmMbOff} */
type LmMbOffMark = { x: number, y: number, slot: number, color: string, label: string };
type LmMbOff = { n: number, list: LmMbOffMark[], w: number, h: number, dist: boolean, meOk: boolean, now: number,
  active: LmConnection | LmMbUnit | null, box: LmMbBox, pt: { x: number, y: number }, me: LmPlayerPoint,
  labels: string[], keys: number[] };
var _lmMbOff: LmMbOff = { n: 0, list: [], w: 0, h: 0, dist: false, meOk: false, now: 0, active: null,
    box: { x: 0, y: 0, size: 0, minX: 0, maxX: 0, minY: 0, maxY: 0 }, pt: { x: 0, y: 0 }, me: { x: 0, y: 0, mass: 0 },
    labels: [], keys: [] };
/** @param {LmConnection | LmMbUnit} p
 * @param {number} slot
 * @param {LmMbOff} o
 * @returns {void} */
function lmMbOffscreenStep(p: LmConnection | LmMbUnit, slot: number, o: LmMbOff): void {
    var LM = window.legendmod;
    if (p === o.active || lmMbPlayers.unitState(p, o.now) !== lmMbPlayers.ST.ALIVE) return;
    if (p !== LM && typeof _lmMbStalled === 'function' && _lmMbStalled(p, o.now)) return;
    var b = lmMbCameraBox(p, o.box), pt = o.pt, key = -1;
    if (!b) return;
    pt.x = b.x; pt.y = b.y;
    lmWorldToScreen(LM, pt);
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y) || (pt.x >= 0 && pt.x <= o.w && pt.y >= 0 && pt.y <= o.h)) return;
    var m = o.list[o.n] || (o.list[o.n] = { x: 0, y: 0, slot: 0, color: '', label: '' });
    m.x = pt.x; m.y = pt.y; m.slot = slot;
    m.color = lmMbSlotColor(slot) || '#FFFFFF';
    if (o.dist) {
        if (!o.meOk) { o.meOk = true; lmPlayerPoint(false, false, o.me); }
        key = Math.round(Math.sqrt((b.x - o.me.x) * (b.x - o.me.x) + (b.y - o.me.y) * (b.y - o.me.y)) / 100);
        if (!Number.isFinite(key)) key = -1;
    }
    if (o.keys[slot] !== key || o.labels[slot] === undefined) {
        o.keys[slot] = key;
        o.labels[slot] = 'P' + slot + (key < 0 ? '' : ' ' + (key < 10 ? String(key * 100) : key < 100 ? (key / 10).toFixed(1) + 'k' : Math.round(key / 10) + 'k'));
    }
    m.label = /** @type {string} set just above */ ((o.labels[slot]) as string);
    o.n++;
}
/** @param {number} w the screen's width (CSS px)
 * @param {number} h its height
 * @param {boolean} dist the labels with the distance
 * @returns {LmMbOff} _lmMbOff, its list[0 .. n) filled */
function lmMbOffscreen(w: number, h: number, dist: boolean): LmMbOff {
    var o = _lmMbOff, LM = window.legendmod;
    o.n = 0;
    if (!LM || !LM.multiBoxPlayerExists || !(w > 0) || !(h > 0)) return o;
    var focus = window.multiboxPlayerEnabled ? getActiveSpect(window.multiboxPlayerEnabled) : null;
    o.active = focus || LM; o.w = w; o.h = h; o.dist = !!dist; o.meOk = false; o.now = Date.now();
    lmMbEachPlayer(lmMbOffscreenStep, o);
    o.active = null;
    return o;
}
window.lmMbOffscreen = lmMbOffscreen;
/*
 * Rows (0-based) of the leaderboard lb that are our multibox units, into out (in rank order,
 * reused). The evidence is each unit's own leaderboard: its server marks the row of that
 * connection's player (opcode 53 flag 8 / opcode 49 isMe: id 'isPlayer'). That rank of lb counts
 * when it shows the same nick (both lists come from the same server, a packet apart) and is not
 * the main player's own row. A nick alone is no evidence: anybody may play under it.
 */
/** @type {{ lb: ArrayLike<LmLbRow | null | undefined> | null, out: number[] | null }} */
var _lmMbLb: { lb: ArrayLike<LmLbRow | null | undefined> | null, out: number[] | null } = { lb: null, out: null };
/** @param {LmConnection | LmMbUnit} p
 * @param {number} slot
 * @param {{ lb: ArrayLike<LmLbRow | null | undefined>, out: number[] }} a _lmMbLb during the walk
 * @returns {void} */
function lmMbLbStep(p: LmConnection | LmMbUnit, slot: number, a: { lb: ArrayLike<LmLbRow | null | undefined>, out: number[] }): void {
    if (slot === 1 || !lmMbAlive(p) || !p.leaderboard) return;
    var own = p.leaderboard, k, j;
    for (k = 0; k < own.length; k++) if (own[k] && own[k].id === 'isPlayer') break;
    if (k >= own.length) return;
    var row = a.lb[k];
    if (!row || row.id === 'isPlayer' || !row.nick || row.nick !== own[k].nick || a.out.indexOf(k) >= 0) return;
    for (j = a.out.length; j > 0 && a.out[j - 1] > k; j--) a.out[j] = a.out[j - 1];
    a.out[j] = k;
}
/** @param {ArrayLike<LmLbRow | null | undefined> | null | undefined} lb
 * @param {number[]} out
 * @returns {number[]} out */
function lmMbLeaderboardRows(lb: ArrayLike<LmLbRow | null | undefined> | null | undefined, out: number[]): number[] {
    out.length = 0;
    if (!lb || !lb.length) return out;
    _lmMbLb.lb = lb; _lmMbLb.out = out;
    /* (lb and out set just above, cleared after the walk) */
    lmMbEachPlayer(lmMbLbStep, /** @type {{ lb: ArrayLike<LmLbRow | null | undefined>, out: number[] }} */ ((_lmMbLb) as { lb: ArrayLike<LmLbRow | null | undefined>, out: number[] }));
    _lmMbLb.lb = _lmMbLb.out = null;
    return out;
}
/** Optional piece-limit sounds (like Delta, Settings > Sounds x16Sound / non16Sound), for each
 * player by its own cells (the main client's LM.playerCells, a multibox unit's own cells): played
 * once when that count reaches the piece limit of its connection (application.lmMaxPlayerCells: 16,
 * agar.io's configured value, or what a private server has shown) or merges back below it. n: its
 * own-cell count now; alive: it plays. No cell (none yet, a death) sets the count to 0, so a new life
 * is no merge below the limit. Every count also teaches lmMaxPlayerCells (lmPieceCount), after the
 * sound: a new highest count is not "the limit reached" again at each new piece.
 * @param {LmConnection | LmMbUnit} p
 * @param {number} n
 * @param {boolean} alive
 * @returns {void} */
function lmPieceSound(p: LmConnection | LmMbUnit, n: number, alive: boolean): void {
    var d = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
    var app = window.application;
    if (alive && n > 0 && d && (d.x16Sound || d.non16Sound) && app) {
        var prev = Number(p._lmPrevCells) | 0;
        var cap = typeof app.lmMaxPlayerCells === 'function' ? app.lmMaxPlayerCells(p) : 16;
        var pos = p as { playerX?: number; playerY?: number; viewX?: number; viewY?: number };
        var wx = typeof pos.playerX === 'number' && isFinite(pos.playerX) ? pos.playerX : pos.viewX;
        var wy = typeof pos.playerY === 'number' && isFinite(pos.playerY) ? pos.playerY : pos.viewY;
        if (d.x16Sound && prev < cap && n >= cap) app.playSound(app._lmOptSound('x16'), wx, wy);
        else if (d.non16Sound && prev >= cap && n < cap) app.playSound(app._lmOptSound('non16'), wx, wy);
    }
    if (app && typeof app.lmPieceCount === 'function') app.lmPieceCount(p, n);
    p._lmPrevCells = n;
}
window.lmPieceSound = lmPieceSound;
/* OgVer set above at 3.554 (HEAD version) */


/*
 * Capture the authenticated Agar.io account identifiers from the
 * official client's existing user_login event.
 *
 * The official client passes Core.user as the second event argument.
 * This requires no Play click and no arena connection.
 *
 * Never remove the existing opcode-102 UID extraction later in this
 * file. That remains the network fallback.
 */
window._lmCore_mb_camera_hud = true;
