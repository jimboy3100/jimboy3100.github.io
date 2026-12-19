// Native autoplay contracts; these type declarations emit no JavaScript.
type LmApParseValue = string | number | undefined;
interface LmApOwnCandidate { mass?: number; x?: number; y?: number; }
interface LmApNamedMarks extends Array<unknown> { [name: string]: unknown; }
//v7.4
/* Nicks and colours come from other players: escape before .html() with _lmG1e (stats/history-badges.js:
 * LM.utils.escapeHtml, modules/utils/html-escape.js). */

window.autoteammatenicks = [];
window.targetFood = null;
/* Autoplay forces no display setting (#129 AP-07: it reads the server's record of each cell, _apX ..
 * _apNick). The automatic launch (auto-join.js) also respects all player settings. */
/* #137 gap 3: one autoplay for every player. A decision (_apDecide) is made for one player at a
 * time: the main player (calcTarget, at each world update of the main connection) or a multibox
 * unit P2-Pn (lmApUnitTick, from the unit's own cursor loop, spect/unit-send.js sendCursor, at most
 * once per world update of that unit's socket; every playing unit of the Multibox registry, no
 * limit of its own, #240 / #249). While it runs, _apU is the unit (null: the main
 * player), _apSt its state (LmApState: cooldowns, life, stuck watch) and _apMine its own cells;
 * the scratch below is shared, filled again at each decision (they never overlap: one thread).
 * #249 (owner): one global switch. On, every playing player is driven, the main player and each
 * unit, whichever one you control (window.multiboxPlayerEnabled: changing it never stops autoplay);
 * off stops all of them and the cursor steers the one you control again. AP249-F01: the unit you control
 * is driven only where automation is allowed (_apPartyPlace: Practice, Expanding Land); on any other
 * server you steer it, as before #249. */
var _apU: Spect | null = null;
/** @returns {LmApState} */
function _apNewState(): LmApState {
    var LM = typeof window !== 'undefined' ? window.legendmod : undefined;
    return { gen: -1, life: -1, epoch: -1, worldAt: 0,
        coordRev: (LM && LM._lmCoordRev) || 0, coordVnr: (LM && Number.isFinite(LM.vnr) ? (LM.vnr | 0) : 0),
        splitUntil: 0, virusUntil: 0, biggerUntil: 0, smallerUntil: 0, feedUntil: 0,
        stX: 0, stY: 0, stMass: 0, stAt: 0, escUntil: 0, escX: 0, escY: 0, dblAt: 0, dblId: 0, farmK: -1, turnWin: 0 };
}
var _apMainSt: LmApState = _apNewState();
var _apSt: LmApState = _apMainSt;
var _apMine: LmCell[] = [];
/* Where autoplay measures from: the deciding player's own centre, filled at the start of each
 * decision from its cells (none: no decision, #129 AP-15). Not LM.playerX/Y: that is the camera,
 * which with "View on middle of the players" sits between the players. */
var _apMe = { x: 0, y: 0, mass: 0 };
var _apOn = false;
/* one more at each switch on or off: every player's state starts clean at its next decision */
var _apEpoch = 0;
/* the switch as it counts: on, and the main connection not on delt.io (owner 2026-12-15: no bots there,
 * not even autoplay; protocols/deltio.js). AP249-F10: every automatic entry reads this, never _apOn alone */
function _apAllowed(): boolean { return _apOn && !(window.lmDeltio && window.lmDeltio.noAuto()); }
Object.defineProperty(window, 'autoPlay', {
    configurable: true,
    get: _apAllowed,
    /* #129 AP-19: switching autoplay on or off starts it clean (_apReset) */
    set: function (v: unknown) { var on = !!v; if (on !== _apOn) { _apEpoch++; _apReset(_apMainSt); _apPartyReset(0); _apPartyClear(); } _apOn = on; }
});
window.bestDist = 10000;
/* #129 AP-01 / AP-13: one decision per world update. The cells loop only collects what it sees (the
 * dangers, the viruses, the virus we touch, the teammate to feed, the smaller cell to chase); the
 * sandwich case of the dangers and the virus shot are judged after it, on everything collected, and
 * then ONE aim goes out with only the action that belongs to it (_apCommit): whatever order the cells
 * come in, an escape never carries the split or eject meant for another point. Priority, safety
 * first (the v7.4 virus shot at a top-5 danger kept): the virus shot (not while a virus touches us)
 * > escape from the closest danger (with its corner split) > away from the virus we touch > the
 * second split of a double split > the Party role (#249, :party only: hold as the carrier, feed it,
 * the carrier's cyclic split) > feed a teammate > chase or split-eat a smaller cell (once, or
 * twice past one split's reach; never toward a prey where you would be in danger) > the nearest
 * pellet toward the most food (owner 2026-12-14) > toward the map's middle (no food in view, #129
 * AP-15). The points (world coordinates):
 * _apEsc escape, _apAim the one that goes out. */
/* #129 AP-02 / AP-03 / AP-11: the cells of the main connection's list autoplay reads. Never its own
 * (P1's playerCells, _apOwn: by the cell, not by the nick: an enemy named like you is an enemy, and
 * with an empty nick every unnamed cell and virus was skipped), never a cell of another of your players
 * (the one ownership read, lmMbOwnUnitCell, mb-ghosts.js: a valid unit of its generation and ids, its
 * twin or drawn proxy), never a copy from another connection (multibox units, Full Map tiles:
 * spectator > 0; they repeat what the main socket sees, or sit where an unverified transform puts
 * them), never a removed cell or one without a finite place and size. */
var _apOwn: Set<LmCell> = new Set();
/** @param {LmCell | null | undefined} c @returns {c is LmCell} */
function _apSeen(c: LmCell | null | undefined): c is LmCell {
    if (!c || c.removed || _apOwn.has(c) || !_apSrc(c)) return false;
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || !(c.size > 0)) return false;
    /* #137: a unit reads only what its own socket saw (_apSrc); a cell there of another of your
     * players (P1 or another unit) is no danger, prey or teammate (_apFriend). That match by place and
     * size is for player cells only: a virus, food or ejected mass is never one of your players' cells
     * (#146 LM-COMB-AP-HAZARD-01: a virus where your P1 is dropped out of the unit's hazards) */
    if (_apU) return !!(c.isVirus || c.isFood || c.isEjected) || !_apFriend(c);
    return !(typeof lmMbOwnUnitCell === 'function' && lmMbOwnUnitCell(c, c.id));
}
/* the connection a decision reads: the main player's (spectator 0 / none) or the unit's own
 * (spectator = its number), never a Full Map tile's or another unit's
 * @param {LmCell} c @returns {boolean} */
function _apSrc(c: LmCell): boolean {
    if (_apU) return c.spectator === _apU.number;
    return !(typeof c.spectator === 'number' && c.spectator > 0);
}
/* #137: the own cells of your other players as a unit's decision sees them (x, y, radius in
 * _apFrXYR, filled once per unit decision, _apFriends): P1's cells and the live own cells of the
 * other units. A cell the unit's socket saw at the same place with the same size is that cell (its
 * id differs where the server scrambles ids per connection, so the place decides). At most the
 * cells of the players you started (the Multibox capacity, #240): a bounded scan per cell read. */
var _apFrXYR: number[] = [];
function _apFriends(): void {
    var LM = window.legendmod, u = _apU, out = _apFrXYR;
    out.length = 0;
    var add = function (list: LmCell[] | null | undefined): void {
        if (!list) return;
        for (var i = 0; i < list.length; i++) {
            var c = list[i];
            if (!c || c.removed) continue;
            var x = _apX(c), y = _apY(c), r = _apR(c);
            if (Number.isFinite(x) && Number.isFinite(y) && r > 0) out.push(x, y, r);
        }
    };
    if (LM.play) add(LM.playerCells);
    var sps = window.spects;
    if (!sps) return;
    for (var i = 0; i < sps.length; i++) {
        var s = sps[i];
        if (s && s !== u && s.player === true && s.active === true && typeof s.getOwnPlayerCells === 'function') add(s.getOwnPlayerCells());
    }
}
/** @param {LmCell} c @returns {boolean} */
function _apFriend(c: LmCell): boolean {
    var f = _apFrXYR, x = _apX(c), y = _apY(c), r = _apR(c);
    /* the copies of two sockets can be a server tick apart: a small cell moves some 25 in one */
    var near = Math.max(40, r * 0.5), dr = Math.max(10, r * 0.15);
    for (var i = 0; i < f.length; i += 3) {
        var dx = f[i]! - x, dy = f[i + 1]! - y;
        if (dx > near || dx < -near || dy > near || dy < -near) continue;
        if (dx * dx + dy * dy <= near * near && Math.abs(f[i + 2]! - r) <= dr) return true;
    }
    return false;
}
/* #129 AP-12: the decision's scratch, made once and emptied per decision. It made about 15 sparse
 * arrays indexed by cell id on every world update (window.DistanceX / Y / Name / Id, DangerDistance*,
 * VirusDistance*, BadCellsDistance*, FlagDangerCells, FlagVirusCells, SandwichCellCase): nothing else
 * read them (no reader in LMexpress, its addons, ExampleScripts or the loaders). Dense lists: the
 * dangers (place relative to your centre, server name, a top-5 leaderboard name) and the viruses
 * (place); _apSandwich: two dangers on opposite sides. */
var _apDgX: number[] = [], _apDgY: number[] = [], _apDgN: string[] = [], _apDgTop: boolean[] = [];
var _apVrX: number[] = [], _apVrY: number[] = [];
var _apSandwich = false;
var _apEsc: LmApTarget = {};
var _apAim: LmApTarget = {};
/* what one calcTarget saw (reused, filled again at each world update; no world state of its own):
 * _apOthers every cell it read that is not food (#129 AP-09: what a split piece could land near),
 * _apHaz the dangers and the viruses that can pop you (#129 AP-14: what an escape keeps away from) */
var _apOthers: LmCell[] = [];
var _apHaz: LmCell[] = [];
/** @param {LmApTarget} t @returns {LmApTarget} */
function _apClear(t: LmApTarget): LmApTarget {
    t.x = NaN;
    t.y = NaN;
    return t;
}


/* #129 AP-07: what autoplay decides on is the server's latest record of a cell (targetX / targetY /
 * targetSize / targetNick, written by the world update before calcTarget runs), never what the
 * renderer drew: cell.x / y / size move only when a frame is drawn (a background tab, a slow device),
 * cell.mass is the label's number (0 until drawn, a virus's shots left under Canvas2D with "virus
 * mass as shots" but its mass under PixiJS) and cell.nick the drawn name (empty while names are
 * hidden). Mass: radius² / 100, as the server's. */
/** @param {LmCell} c @returns {number} */
function _apX(c: LmCell): number { return Number.isFinite(c.targetX) ? c.targetX : c.x; }
/** @param {LmCell} c @returns {number} */
function _apY(c: LmCell): number { return Number.isFinite(c.targetY) ? c.targetY : c.y; }
/** @param {LmCell} c @returns {number} the radius */
function _apR(c: LmCell): number { return Number.isFinite(c.targetSize) && c.targetSize > 0 ? c.targetSize : c.size > 0 ? c.size : 0; }
/** @param {LmCell} c @returns {number} */
function _apMass(c: LmCell): number { var r = _apR(c); return r * r / 100; }
/** @param {LmCell} c @returns {string} */
function _apNick(c: LmCell): string { return typeof c.targetNick === 'string' ? c.targetNick : String(c.nick || ''); }
/* #129 AP-17: the most cells a player can have (a virus cannot pop a player that has them all): the
 * one owner, application.lmMaxPlayerCells (app-cell-style.js: agar.io's configured value, else what
 * this player's connection has shown, at least 16) */
/** @param {Spect | null} u the unit deciding; null: the main player @returns {number} */
function _apMaxCells(u: Spect | null): number {
    var app = window.application;
    return app && typeof app.lmMaxPlayerCells === 'function' ? app.lmMaxPlayerCells(u || window.legendmod) : 16;
}


/* #129 AP-19: autoplay's own state belongs to one life on one connection: its cooldowns (split,
 * eject, the 1 s HUD notes), the teammates it fed and its HUD note start over at a new life, a
 * reconnect or server change (_connectSeq, _lmLife) and when autoplay is switched on or off. Only
 * autoplay's state: the other players (multibox) and the merge timer keep theirs. */
/* #137: per player (LmApState: the main player's _apMainSt, each unit's _lmAp), with its stuck
 * watch; the HUD note and the fed teammates are the main player's */
/** @param {LmApState} st */
function _apReset(st: LmApState): void {
    st.splitUntil = st.virusUntil = st.biggerUntil = st.smallerUntil = st.feedUntil = 0;
    st.stAt = st.escUntil = 0;
    st.escX = st.escY = 0;
    /* no second split of the last life's double split, no farming heading of it */
    st.dblAt = st.dblId = 0;
    st.farmK = -1;
    /* #129 AP-15: no aim of the last life or connection can go out again */
    _apClear(_apAim);
    _apClear(_apEsc);
    if (st !== _apMainSt) return;
    window.autoteammatenicks = [];
    _apHudKey = '';
    _apHudHtml = '';
    _apHudAt = -Infinity;
}
/* #129 AP-18: the pause HUD note (#pause-hud) is written only when it changes: a new kind of note at
 * once, a new text of the same kind at most every 200 ms (the teammate note, the corner, the
 * sandwich and the shooting notes were written on every world update). The text is lmT's with the
 * names escaped (_lmG1e) as before.
 * @param {string} key the kind of note @param {string} html */
var _apHudKey = '', _apHudHtml = '', _apHudAt = -Infinity;
function _apHud(key: string, html: string): void {
    /* #137: the note is the main player's; a unit's decisions write none */
    if (_apU) return;
    var now = performance.now();
    if (html === _apHudHtml || (key === _apHudKey && now - _apHudAt < 200)) return;
    _apHudKey = key;
    _apHudHtml = html;
    _apHudAt = now;
    /* through the pause HUD's owner (#266 FX-INPUT-11, app-spectator-controls.js) */
    if (window.application && typeof window.application._lmPauseHudNote === 'function') window.application._lmPauseHudNote('auto', html);
}


/* the main player's decision, at each world update of the main connection (world-updates.js) */
function calcTarget(): void {
    var LM = window.legendmod;
    try { _apDecide(null, _apMainSt, LM.playerCells, LM._connectSeq, LM._lmLife, LM.food, LM.cells); }
    finally { _apPartyClear(); }
}

/* #137: a unit's own observations (lmObsOfSource: the cells its socket tracks), split into its
 * pellets and its other cells once per decision (reused lists) */
var _apUFood: LmCell[] = [], _apUCells: LmCell[] = [];
/** @param {LmCell} c */
function _apSort(c: LmCell): void { (c.isFood ? _apUFood : _apUCells).push(c); }

/* #137 gap 3: autoplay for a multibox unit, called by its cursor loop (spect/unit-send.js
 * sendCursor, every 40 ms) for every playing unit, the one you control too (#249). true: autoplay
 * drives this unit now (the loop sends nothing else for it); false: the loop goes on as without
 * autoplay (off, not alive, its place not verified yet: a decision through a guessed transform would
 * steer it the wrong way). One decision per world update of its socket (_lmWorldAt): in between the
 * server keeps the last aim, so nothing piles up and a late tick takes only the newest view. The
 * cost is one pass over what its own socket sees (bounded by its view), as the main player's.
 * @param {Spect} u @returns {boolean} */
function lmApUnitTick(u: Spect): boolean {
    /* #249 (owner): one global switch; on, every playing unit is driven whichever one you control (a
     * change of control alone never stops it, where allowed: below); off (J, the phone's AI or Pause button) stops all */
    /* AP249-F10: never on delt.io, the main connection's (_apAllowed) or the unit's own (its Delta link, unit-socket.js) */
    if (!_apAllowed() || u._lmDl || !_apUnitOk(u)) return false;
    /* #249 AP249-F01: driving the unit you control is the #249 expansion, allowed only where automation is
     * (_apPartyPlace: a Practice run, the owner's Expanding Land servers); elsewhere the rule before #249
     * holds: you steer the one you control, autoplay drives the others. AP249-F07: the unit's own connection
     * must be at that place too (_apUnitPlace): during a mode change, a reconnect or a retirement a unit still
     * on another server or outside Practice is not driven while you control it (fail closed) */
    if (window.multiboxPlayerEnabled === u.number && !_apUnitPlace(window.legendmod, u)) return false;
    if (typeof lmObsOfSource !== 'function') return false;
    var st = u._lmAp || (u._lmAp = _apNewState());
    var w = u._lmWorldAt || 0;
    /* AP249-F02: one decision per world update of this socket, life and Autoplay epoch: a new socket,
     * life or switch-on with the same timestamp decides at once (and starts its state clean) */
    if (!w || (w === st.worldAt && st.gen === u.connectionGeneration && st.life === u._lmLife && st.epoch === _apEpoch)) return true;
    /* AP249-F05 (LM-R01): the units' decisions of one 40 ms window stay within _AP_UNIT_BUDGET_MS. A
     * new socket or life decides at once while the window has spent less than _AP_UNIT_FRESH_MS (AP249-F08,
     * _apUnitTurn); otherwise a unit whose turn it is not keeps its last aim (the
     * server holds it, as between two world updates) and decides at its turn on the newest view: no
     * queue, no catch-up */
    var fresh = st.gen !== u.connectionGeneration || st.life !== u._lmLife;
    if (!_apUnitTurn(u.number, st, fresh)) return true;
    st.worldAt = w;
    /* AP249-F08: the whole unit's work is counted (the collection of its view too, not only the decision);
     * AP249-F09: the lists are emptied and the Party scratch released on every exit, a throw in the
     * collection included (the error goes on to the caller as before) */
    var t0 = performance.now();
    try {
        _apUFood.length = _apUCells.length = 0;
        var obs = lmObsOfSource(u.number);
        if (obs) obs.forEach(_apSort);
        _apDecide(u, st, u.getOwnPlayerCells(), u.connectionGeneration, u._lmLife, _apUFood, _apUCells);
    } finally {
        /* the cells are the world's: no reference stays here between decisions (the unit's own cells and
         * state too: the review after AP249-F09) */
        _apUFood.length = _apUCells.length = 0;
        _apPartyClear();
        _apU = null;
        _apOwn.clear();
        _apMine = _apNoCells;
        _apSt = _apMainSt;
        _apUnitSpent(performance.now() - t0);
    }
    return true;
}
/* AP249-F05 (LM-R01, bounded execution): a unit decision costs about the same for every unit (one pass
 * over its view and, in :party, over the team), and every unit's cursor entry runs in the same net
 * tick (net-tick.js). With many units the decisions of one tick took longer than the tick (offline:
 * about 0.3 s for 53 units in :party, developers/tests/autoplay.ts). Each 40 ms window takes at most K
 * unit decisions (K = _AP_UNIT_BUDGET_MS / the mean cost of one, a moving average), in turn: the units
 * that asked in the last window, in slot order, as a ring; each window's turn is the next K of them
 * (from where the last one stopped), each of them once. So every unit decides every (units / K)
 * windows, rounded up, none twice before the others, and no window does more than about the budget.
 * While all units fit (K >= the units), every unit decides at every world update, as before. A unit
 * whose turn has not come keeps its last aim (the server holds it) and decides at its turn on the
 * newest view (no queue, no catch-up). Once a window has spent the budget, no other unit decides in it
 * (a switch-on of many units included: they come in turn); only a new socket or life decides at once while the window
 * has spent less than _AP_UNIT_FRESH_MS (AP249-F08: a burst of new lives comes in over the next windows)
 * (its first aim). A unit's time is its whole entry: the collection of its view and its decision (AP249-F08). The
 * main player's decision (calcTarget) is not counted (it runs once per main world update, outside this loop). A local policy bound, not a
 * live constant. _apWin the window's index, _apWinAt its start, _apWinSpent its decisions' time,
 * _apWinAsk the slots that asked in it, _apWinRing those of the last one, _apWinFrom where its turn
 * starts, _apWinK its K, _apUnitCost the average (ms). */
var _AP_UNIT_BUDGET_MS = 8, _AP_UNIT_WIN_MS = 40, _AP_UNIT_FRESH_MS = 2 * _AP_UNIT_BUDGET_MS;
var _apCoolUntil = -Infinity;
var _apWin = 0, _apWinAt = -Infinity, _apWinSpent = 0, _apWinAsk: number[] = [], _apWinRing: number[] = [], _apWinFrom = 0, _apWinK = Infinity, _apUnitCost = 0;
/** @param {number} slot the unit's slot @param {LmApState} st its state @param {boolean} fresh a new
 * socket or life @returns {boolean} this unit decides now */
function _apUnitTurn(slot: number, st: LmApState, fresh: boolean): boolean {
    var now = performance.now();
    if (now - _apWinAt >= _AP_UNIT_WIN_MS || now < _apWinAt) {
        if (now < _apWinAt) _apCoolUntil = -Infinity;
        _apWin++;
        _apWinAt = now;
        _apWinSpent = 0;
        var ring = _apWinRing;
        _apWinRing = _apWinAsk;
        _apWinAsk = ring;
        _apWinAsk.length = 0;
        _apWinK = _apUnitCost > 0 ? Math.max(1, Math.floor(_AP_UNIT_BUDGET_MS / _apUnitCost)) : Infinity;
        _apWinFrom = _apWinRing.length > _apWinK ? (_apWinFrom + _apWinK) % _apWinRing.length : 0;
    }
    if (_apWinAsk.indexOf(slot) < 0) _apWinAsk.push(slot);
    /* a decision that overran the whole window's budget (a dense view, :party) is never followed at once by
     * another: the first decision of a window is otherwise always admitted, so the tick could be held for
     * the length of a slow decision every window. The units wait out three times its length (a quarter of
     * the time at most); a view that fits the budget never meets this */
    if (now < _apCoolUntil) return false;
    /* AP249-F08: a new socket or life decides at once only while the window has spent less than _AP_UNIT_FRESH_MS
     * (twice the budget): a burst of new lives (many units spawning or reconnecting together) comes in over the next
     * windows, in slot order, at least one a window (each is fresh until it decided once) */
    if (fresh && _apWinSpent >= _AP_UNIT_FRESH_MS) return false;
    if (!fresh) {
        if (_apWinSpent >= _AP_UNIT_BUDGET_MS) return false;
        if (_apWinRing.length > _apWinK) {
            /* its turn: one of the next K of the ring, once in this window */
            var n = _apWinRing.length, i = _apWinRing.indexOf(slot);
            if (i < 0 || (i - _apWinFrom + n) % n >= _apWinK || st.turnWin === _apWin) return false;
        }
    }
    st.turnWin = _apWin;
    return true;
}
/** @param {number} ms the decision's time */
function _apUnitSpent(ms: number): void {
    if (!Number.isFinite(ms) || ms < 0) return;
    _apWinSpent += ms;
    if (ms > _AP_UNIT_BUDGET_MS) _apCoolUntil = performance.now() + 3 * ms;
    _apUnitCost = _apUnitCost ? _apUnitCost * 0.8 + ms * 0.2 : ms;
}
/* a unit autoplay may drive: playing, open, not a free spectator, its place verified (its transform
 * and centre); the same test makes it a Party teammate (_apPartyTeam)
 * @param {Spect} u @returns {boolean} */
function _apUnitOk(u: Spect): boolean {
    if (u.player !== true || u.active !== true || u.isFreeSpectate === true) return false;
    /* AP249-F02: the ownership boundary of every unit decision (not only Party's): a current unit of the
     * Multibox registry, not removed or closed, its socket open, with its own cells */
    if (u._lmRemoved || u.closedByUser || (typeof u.isSocketOpen === 'function' && !u.isSocketOpen())) return false;
    if (typeof lmMbUnitValid === 'function' && !lmMbUnitValid(u)) return false;
    if (typeof u.getOwnPlayerCells !== 'function') return false;
    if (typeof u.transformReady === 'function' && !u.transformReady()) return false;
    if (typeof u._lmCentreOk === 'function' && !u._lmCentreOk()) return false;
    return true;
}

/* One decision for one player (_apU, its state st and own cells), from the pellets and cells it
 * reads (the main player: LM.food and LM.cells; a unit: its own socket's). Sends at most one aim
 * and its one action (_apCommit).
 * @param {Spect | null} u @param {LmApState} st @param {LmCell[]} mine
 * @param {number | undefined} gen @param {number | undefined} life
 * @param {LmCell[]} food @param {LmCell[]} cells */
function _apDecide(u: Spect | null, st: LmApState, mine: LmCell[], gen: number | undefined, life: number | undefined, food: LmCell[], cells: LmCell[]): void {
    var LM = window.legendmod;
    _apU = u;
    _apSt = st;
    _apMine = mine;
    var rev = LM._lmCoordRev || 0;
    var vnr = Number.isFinite(LM.vnr) ? (LM.vnr | 0) : 0;
    if (gen !== st.gen || life !== st.life || st.epoch !== _apEpoch) {
        st.gen = gen;
        st.life = life;
        st.epoch = _apEpoch;
        st.coordRev = rev;
        st.coordVnr = vnr;
        _apReset(st);
    } else if (st.coordRev !== rev || st.coordVnr !== vnr) {
        st.coordRev = rev;
        st.coordVnr = vnr;
        _apStuckRest();
    }
    let target: LmCell | undefined;
    let bestDist = 10000;
    let bestDist2 = 10000;
    let PlayerCell: LmCell;
    /* what the cells loop found (#129 AP-01): the closest danger, the closest virus we touch, the
     * closest teammate to feed (and whether it may be fed now), the closest smaller cell to chase
     * (and whether to split on it) */
    let danger: LmCell | null = null;
    let virusTouch: LmCell | null = null, virusTouchDist = Infinity;
    let mate: LmCell | null = null, mateDist = Infinity, mateFeed = false;
    let prey: LmCell | null = null, preyDist = Infinity, preySplit = false, preyDouble = false;
    /* the prey of a double split whose second split is still to go (st.dblAt), as this update sees it */
    let dblCell: LmCell | null = null;
    _apDgX.length = _apDgY.length = _apDgN.length = _apDgTop.length = _apVrX.length = _apVrY.length = 0;
    _apSandwich = false;
    /* your biggest cell (its server place and mass; with no cell { mass: 0 }: x / y undefined, every
     * comparison false) and the sum of your cells' radii (was LM.playerSize, the drawn sizes) */
    let biggercell: LmApOwnCandidate = { mass: 0 };
    let ownSize = 0, ownN = 0, ownX = 0, ownY = 0, ownMass = 0;

    _apOwn.clear();
    for (var i = 0; i < mine.length; i++) {
        var oc = mine[i];
        if (!oc || oc.removed) continue;
        _apOwn.add(oc);
        var om = _apMass(oc);
        ownSize += _apR(oc);
        ownMass += om;
        ownN++; ownX += _apX(oc); ownY += _apY(oc);
        if (om > biggercell.mass!) {
            biggercell = { mass: om, x: _apX(oc), y: _apY(oc) };
        }
    }
    /* where autoplay measures from: the player's own centre (the mean of its cells' server places, as
     * the drawn LM.viewXTrue), not the camera.
     * #129 AP-15: no usable observation yet (no live cell of its own with a place: dead, before the first
     * spawn, spectating): nothing to steer, so nothing goes out and no earlier aim is kept (it steered
     * from the camera toward the food it saw); "no food" is decided below, with a cell of your own */
    _apOthers.length = 0;
    _apHaz.length = 0;
    if (!ownN || !Number.isFinite(ownX) || !Number.isFinite(ownY)) {
        _apClear(_apAim);
        _apClear(_apEsc);
        return;
    }
    _apMe.x = ownX / ownN;
    _apMe.y = ownY / ownN;
    var maxCells = _apMaxCells(u);

    /* #137: a unit's friends (your other players' cells) once per decision (_apFriend) */
    if (u) _apFriends();
    /* #249 Party: your playing players as one team (only in the :party mode; elsewhere none) */
    _apPartyTeam(u);
    for (var fi = 0; fi < food.length; fi++) { //function to define and eat food
        var f = food[fi];
        /* #129 AP-11: the live food of the deciding player's connection only (as _apSeen) */
        if (f && f.isFood && !f.removed && _apSrc(f) && Number.isFinite(_apX(f)) && Number.isFinite(_apY(f))) {
            let distance = calcDist(_apX(f), _apY(f));
            if (distance < bestDist) {
                //acting
                target = f;
                bestDist = distance;
            }
        } //
    }
    var now = performance.now();
    for (var ci = 0; ci < cells.length; ci++) { //function to define and act to cells
        var seen = cells[ci];
        if (!_apSeen(seen)) continue;
        PlayerCell = seen;
        var cx = _apX(PlayerCell), cy = _apY(PlayerCell), cr = _apR(PlayerCell), cm = _apMass(PlayerCell), nick = _apNick(PlayerCell);
        let distancePlayerCell = calcDist(cx, cy);
        if (st.dblAt && PlayerCell.id === st.dblId) dblCell = PlayerCell;
        /* #129 AP-03: flagged as someone's own but not confirmed by the ownership read (_apSeen): it
         * may still be a danger, never a prey or a teammate to feed */
        var sure = !(PlayerCell.isPlayerCell || PlayerCell.isPlayerCellMulti || PlayerCell._lmOwnProxy);
        /* #129 AP-16: a teammate's nick (on tag) is a teammate only where the team relay reports that
         * teammate (_apMateHere); anyone can take the nick, so elsewhere it is ambiguous: never fed,
         * never chased or split on, still a danger */
        var teamNick = application.lastSentClanTag != "" && window.teammatenicks.includes(nick);
        var mateHere = teamNick && _apMateHere(nick, cx, cy, cr);
        if (teamNick && !mateHere) sure = false;
        if (!PlayerCell.isFood) _apOthers.push(PlayerCell);
        /* a virus that can pop you (as below) near enough to matter for an escape */
        if (PlayerCell.isVirus && biggercell.mass! > 1.25 * cm && mine.length !== maxCells && distancePlayerCell < cr + ownSize + 2 * _AP_LOOK) _apHaz.push(PlayerCell);
        //remember the viruses
        if (PlayerCell.isVirus) {
            _apVrX.push(cx - _apMe.x);
            _apVrY.push(cy - _apMe.y);
        }
        /* a virus pops a cell 1.25 times its mass (125 for a new 100-mass virus, the threshold the
         * shots label gave); at the most cells a player can have it pops nothing */
        if (distancePlayerCell < ownSize + cr && biggercell.mass! > 1.25 * cm && PlayerCell.isVirus && mine.length !== maxCells) { //avoid viruses
            if (distancePlayerCell < virusTouchDist || (distancePlayerCell === virusTouchDist && virusTouch && PlayerCell.id < virusTouch.id)) {
                virusTouch = PlayerCell;
                virusTouchDist = distancePlayerCell;
            }
        } else if (distancePlayerCell < cr + ownSize + 760 && sure && mateHere) { //feed teammates on tag
            if (distancePlayerCell < mateDist || (distancePlayerCell === mateDist && mate && PlayerCell.id < mate.id)) {
                mate = PlayerCell;
                mateDist = distancePlayerCell;
                /* it ejected on every update packet until the bot was tiny: keep at least
                 * 200 mass and feed at most every 100 ms */
                mateFeed = cm > 0 && nick != "" && biggercell.mass! > 200 && now >= st.feedUntil;
            }
        }
        //window.legendmod.cells[0].isPlayerCell is our cell
        else if (_apThreat(PlayerCell, cx, cy, cr, cm, distancePlayerCell, ownSize, biggercell.mass!)) { //avoid danger cells
            _apDgX.push(cx - _apMe.x);
            _apDgY.push(cy - _apMe.y);
            _apDgN.push(nick);
            _apDgTop.push(false);
            _apHaz.push(PlayerCell);
            /* the closest one (its edge): the escape is planned from it after the loop */
            if (distancePlayerCell - cr < bestDist2 || (distancePlayerCell - cr === bestDist2 && danger && PlayerCell.id < danger.id)) {
                bestDist2 = distancePlayerCell - cr;
                danger = PlayerCell;
            }
        } else if (distancePlayerCell < cr + ownSize + _AP_DOUBLE_REACH && cm * 1.4 < biggercell.mass! && biggercell.mass! > 130 && !PlayerCell.isVirus && sure) { //acting when you have the upper hand (never a virus: following one popped the bot)
            /* within 320 of the edges: chased, split on once; farther (up to _AP_DOUBLE_REACH) only a
             * double split catches it (_apDoubleOk), else it is left alone as before */
            var near = distancePlayerCell < cr + ownSize + 320;
            var split = near && cm > 0 && nick != "" && cm * 3 < biggercell.mass! && mine.length == 1 && !(cm * 10 < biggercell.mass! && biggercell.mass! > 260); //split only when you have 1 cell
            var dbl = !near && _apDoubleOk(cm, nick, biggercell.mass!, mine.length);
            if (dbl || (near && (split || (cm * 1.4 < biggercell.mass! && !(cm * 10 < biggercell.mass!))))) { //split-eat or follow cell
                if (distancePlayerCell < preyDist || (distancePlayerCell === preyDist && prey && PlayerCell.id < prey.id)) {
                    prey = PlayerCell;
                    preyDist = distancePlayerCell;
                    preySplit = split || dbl;
                    preyDouble = dbl;
                }
            }
        }
    }
    /* #249 Party: a teammate's cell is kept away from as a virus is (the escape's and the stuck
     * heading's clearance, _apHaz): no flight runs into your own players. Never a danger, prey or
     * pellet (they are not in the view) */
    for (var ti = 0; ti < _apTmC.length; ti++) {
        if (calcDist(_apTmX[ti]!, _apTmY[ti]!) < _apTmR[ti]! + ownSize + 2 * _AP_LOOK) _apHaz.push(_apTmC[ti]!);
    }
    /* #129 AP-13: evaluated once, on everything the loop collected */
    DefineSandwichCellCase(); //announce Sandwich Case when players are on opposite axes
    let shot = false;
    //define if top 5 who are not teammates and on tag are behind the virus, announce, act
    /* leaderboard can have fewer than 5 entries (party/private servers): [n].nick threw and stopped the AI */
    var anyTop = false;
    if (_apDgN.length && ownSize > 140) {
        for (var i = 0; i < _apDgN.length; i++) {
            for (var j = 0; j < LM.leaderboard.length && j < 5; j++) {
                var row = LM.leaderboard[j];
                if (row && _apDgN[i] == row.nick) { _apDgTop[i] = true; anyTop = true; }
            }
        }
    }
    /* not toward a virus while one touches us: that pops the bot */
    if (anyTop) shot = !virusTouch && DefineVirusshootCaseAndShoot(_apClear(_apAim)) === true;
    /* #129 AP-01: one aim and only its own action. #137: the stuck watch (_apStuck) follows the
     * moves of the virus flight, the chase, the food and the way to the middle; a shot, an escape
     * from a danger or a teammate fed is no move to judge (the watch starts again after it) */
    var bigR = Math.sqrt(biggercell.mass! * 100), unstuck = false;
    if (shot || danger || mate) _apStuckRest();
    /* survival first: no chase toward a prey where your biggest cell would be in danger itself (a
     * bigger cell or a virus that pops it near the prey, _apPreySafe); the food then */
    if (prey && !_apPreySafe(prey, bigR, biggercell.mass!, mine.length !== maxCells)) prey = null;
    /* the second split of a double split: at the first decision at least the macro gap
     * (_apDoubleGap) after the first split, on the same prey, and at most 150 ms late (no late
     * burst, as the split macros, _lmSplitRun). A shot, an escape or a virus flight drops it; so does
     * the prey out of view or the time past */
    var dblNow = !!dblCell && now >= st.dblAt && now - st.dblAt <= 150;
    if (st.dblAt && (shot || danger || virusTouch || !dblCell || (now >= st.dblAt && !dblNow))) st.dblAt = 0;
    /* #249 Party: this player's part in the team's cycle (_apPartyRole: none outside the :party mode
     * or alone; a carrier with a shot, a danger or a virus to flee ends the cycle). Safety first: a
     * role acts only below the shot, the escape, the virus flight and a double split under way */
    var role = _apTeamN >= 2 ? _apPartyRole(now, shot || !!danger || !!virusTouch || dblNow) : 0;
    if (shot) {
        /* #129 AP-05: the same eject rules as the teammate feed: at least 200 mass kept, at most
         * one eject every 100 ms (it ejected on every world update: 3 in 80 ms); the aim goes on */
        _apCommit(_apAim, biggercell.mass! > 200 && now >= st.feedUntil ? 21 : 0, 0);
    } else if (danger) {
        PlayerCell = danger;
        if (now >= st.biggerUntil) {
            st.biggerUntil = now + 1000;
            _apHud('close', lmT('game2.apClose', { c: _lmG1e(PlayerCell.color), name: _lmG1e(_apNick(PlayerCell)), mass: ~~_apMass(PlayerCell), x: (parseInt as (value: LmApParseValue) => number)(_apX(PlayerCell) - _apMe.x), y: (parseInt as (value: LmApParseValue) => number)(_apY(PlayerCell) - _apMe.y) }));
        }
        _apClear(_apEsc);
        if (_apSandwich) {
            handleSandwichCellCase(_apEsc);
        } else {
            GeneralAvoiding(_apEsc, PlayerCell); //avoid dangerous cells by going back
        }
        /* avoid being cornered on wall: its split goes with this escape only, and (#129 AP-09) only
         * when no piece of it lands where a bigger cell can eat it (_apSplitSafe) */
        var cornerSplit = avoidCorners(biggercell, _apEsc, { x: _apX(PlayerCell), y: _apY(PlayerCell) }, false);
        _apCommit(_apEsc, cornerSplit && _apSplitSafe(_apEsc) ? 17 : 0, 8000, true);
    } else if (virusTouch) {
        PlayerCell = virusTouch;
        if (now >= st.virusUntil) {
            st.virusUntil = now + 1000;
            _apHud('virus', lmT('game2.apVirusClose', { c: _lmG1e(PlayerCell.color), x: (parseInt as (value: LmApParseValue) => number)(_apX(PlayerCell) - _apMe.x), y: (parseInt as (value: LmApParseValue) => number)(_apY(PlayerCell) - _apMe.y) }));
        }
        /* (watched, never replaced: away from the virus that pops you first) */
        GeneralAvoiding(_apClear(_apAim), PlayerCell);
        _apStuck(_apAim, now, bigR, ownMass, false);
        _apCommit(_apAim, 0, 0, true);
    } else if (dblNow && dblCell) {
        /* its split only where no piece lands where it can be eaten (the pieces are halves now) */
        st.dblAt = 0;
        _apAim.x = _apX(dblCell);
        _apAim.y = _apY(dblCell);
        _apCommit(_apAim, _apSplitSafe(_apAim, 1) ? 17 : 0, 2000);
    } else if (role && _apPartyAct(role, now, biggercell, bigR, mine.length, maxCells, food)) {
        /* #249 Party: the carrier's hold, a feeder's feed or the carrier's cyclic split went out */
    } else if (mate) {
        PlayerCell = mate;
        (window.autoteammatenicks as LmApNamedMarks)[String(PlayerCell.name)] = true;
        _apHud('mate', lmT('game2.apTeammate', { c: _lmG1e(PlayerCell.color), name: _lmG1e(_apNick(PlayerCell)), mass: ~~_apMass(PlayerCell), x: (parseInt as (value: LmApParseValue) => number)(_apX(PlayerCell) - _apMe.x), y: (parseInt as (value: LmApParseValue) => number)(_apY(PlayerCell) - _apMe.y) }));
        _apAim.x = _apX(PlayerCell);
        _apAim.y = _apY(PlayerCell);
        _apCommit(_apAim, mateFeed ? 21 : 0, 0);
    } else if (prey) {
        PlayerCell = prey;
        if (now >= st.smallerUntil) {
            st.smallerUntil = now + 1000;
            _apHud(preySplit ? 'split' : 'follow', lmT(preySplit ? 'game2.apSplitEat' : 'game2.apFollow', { c: _lmG1e(PlayerCell.color), name: _lmG1e(_apNick(PlayerCell)), mass: ~~_apMass(PlayerCell), x: (parseInt as (value: LmApParseValue) => number)(_apX(PlayerCell) - _apMe.x), y: (parseInt as (value: LmApParseValue) => number)(_apY(PlayerCell) - _apMe.y) }));
        }
        _apAim.x = _apX(PlayerCell);
        _apAim.y = _apY(PlayerCell);
        unstuck = _apStuck(_apAim, now, bigR, ownMass, true);
        /* survival first: the split (once, or twice for a double split) only when no piece lands
         * where a bigger cell can eat it or a virus pops it (_apSplitSafe, as the corner split) */
        var splitNow = preySplit && !unstuck && now >= st.splitUntil && _apSplitSafe(_apAim, preyDouble ? 2 : 1);
        if (_apCommit(_apAim, splitNow ? 17 : 0, 2000) && preyDouble) {
            st.dblAt = now + _apDoubleGap();
            st.dblId = PlayerCell.id;
        }
    } else if (target != undefined) {
        /* food-dense farming: the nearest pellet toward the most food around (_apFarm); the
         * nearest pellet when none is near enough to judge */
        var farm = _apFarm(food, bigR, biggercell.mass!, mine.length !== maxCells) || target;
        _apAim.x = _apX(farm);
        _apAim.y = _apY(farm);
        _apStuck(_apAim, now, bigR, ownMass, true);
        _apCommit(_apAim, 0, 0);
    } else {
        /* #129 AP-15: nothing to do and no food in view (known empty: your cells are seen): toward
         * the middle of the map, away from the walls and corners, where it rests (the aim it had
         * before, of another life or an old target, was kept); a map not known yet: stay */
        var mx = (LM.mapMinX + LM.mapMaxX) / 2, my = (LM.mapMinY + LM.mapMaxY) / 2;
        _apAim.x = Number.isFinite(mx) ? mx : _apMe.x;
        _apAim.y = Number.isFinite(my) ? my : _apMe.y;
        _apStuck(_apAim, now, bigR, ownMass, true);
        _apCommit(_apAim, 0, 0);
    }
}

/* #137 gap 3: stuck detection. A player that goes for a point (its aim more than its biggest cell's
 * radius and 60 away) but whose centre stays within _apStuckStep of where the watch began and does
 * not grow (2%) for _AP_STUCK_MS is stuck: pressed into a wall or a corner, held between two targets
 * it takes in turn, or blocked by a virus it keeps avoiding. It then takes a new heading
 * (_apStuckHeading) for _AP_STUCK_HOLD_MS, over the chase, the food and the way to the middle (never
 * over an escape from a danger or the flight from a virus), and is watched again after it. A rest
 * (the aim where it is: no food, at the middle) is no stuck. O(1) per decision; the heading, at most
 * once per _AP_STUCK_MS, looks at _AP_DIRS headings as the escape does.
 * @param {LmApTarget} aim the aim of this decision (replaced by the new heading while it holds)
 * @param {number} now @param {number} r its biggest cell's radius @param {number} mass its mass
 * @param {boolean} may the new heading may replace this aim
 * @returns {boolean} the aim was replaced */
var _AP_STUCK_MS = 3000, _AP_STUCK_HOLD_MS = 1500;
function _apStuck(aim: LmApTarget, now: number, r: number, mass: number, may: boolean): boolean {
    var st = _apSt;
    var LM = window.legendmod;
    var rev = (LM && LM._lmCoordRev) || 0;
    var vnr = (LM && Number.isFinite(LM.vnr) ? (LM.vnr | 0) : 0);
    if (st.coordRev !== rev || st.coordVnr !== vnr) {
        st.coordRev = rev;
        st.coordVnr = vnr;
        _apStuckRest();
    }
    if (now < st.escUntil) {
        if (!may) return false;
        aim.x = st.escX;
        aim.y = st.escY;
        return true;
    }
    var ax = Number(aim.x) - _apMe.x, ay = Number(aim.y) - _apMe.y, far = r + 60;
    var dx = _apMe.x - st.stX, dy = _apMe.y - st.stY, step = _apStuckStep(r);
    if (!st.stAt || !(ax * ax + ay * ay > far * far) || dx * dx + dy * dy >= step * step || mass > st.stMass * 1.02) {
        /* a new watch: none yet, a rest, it moved on or it grew */
        st.stX = _apMe.x;
        st.stY = _apMe.y;
        st.stMass = mass;
        st.stAt = now;
        return false;
    }
    if (now - st.stAt < _AP_STUCK_MS) return false;
    st.stAt = 0;
    if (!_apStuckHeading(ax, ay)) return false;
    st.escUntil = now + _AP_STUCK_HOLD_MS;
    if (!may) return false;
    aim.x = st.escX;
    aim.y = st.escY;
    return true;
}
/* how far the centre must get from the watch's start: 3/4 of its radius, but at most a third of what
 * it travels at full speed in _AP_STUCK_MS (2.2 * radius^-0.44 units per ms, the speed model of
 * mb-motion-conf.js): a cell over about 3000 mass covers less than 3/4 of its radius in 3 s (a
 * 5000 mass cell some 370 of 530), so one going straight for a far point was taken as stuck
 * @param {number} r @returns {number} */
function _apStuckStep(r: number): number { return Math.max(40, Math.min(r * 0.75, 2200 * Math.pow(Math.max(r, 1), -0.44))); }
/* the watch starts again (a shot, a danger, a teammate fed) and a held heading ends */
function _apStuckRest(): void { _apSt.stAt = 0; _apSt.escUntil = 0; _apSt.escX = 0; _apSt.escY = 0; }
/* the new heading of a stuck player: of the _AP_DIRS headings around it, not within 45 degrees of
 * the way it could not go (ax, ay: its aim from its centre), the one with the most room: the
 * smallest of its run to the wall and its clearance from every danger and every virus that can pop
 * it (_apHaz) at two points of its next _AP_LOOK (as GeneralAvoiding); the first on a tie. Its aim
 * is where that heading meets the wall (full speed). false: no map known, nothing set.
 * @param {number} ax @param {number} ay @returns {boolean} */
function _apStuckHeading(ax: number, ay: number): boolean {
    var LM = window.legendmod, st = _apSt;
    var minX = LM.mapMinX, minY = LM.mapMinY, maxX = LM.mapMaxX, maxY = LM.mapMaxY;
    var mx = _apMe.x, my = _apMe.y, al = Math.sqrt(ax * ax + ay * ay);
    if (!(al > 0)) return false;
    var best = -Infinity, bx = NaN, by = NaN;
    for (var k = 0; k < _AP_DIRS; k++) {
        var a = k * 2 * Math.PI / _AP_DIRS, ux = Math.cos(a), uy = Math.sin(a);
        if ((ux * ax + uy * ay) / al > 0.7) continue;
        var rx = ux > 1e-9 ? (maxX - mx) / ux : ux < -1e-9 ? (minX - mx) / ux : Infinity;
        var ry = uy > 1e-9 ? (maxY - my) / uy : uy < -1e-9 ? (minY - my) / uy : Infinity;
        var run = Math.max(0, Math.min(rx, ry));
        if (!Number.isFinite(run) || !(run > 0)) continue;
        var reach = Math.min(run, _AP_LOOK), score = run;
        for (var q = 1; q <= 2; q++) {
            var px = mx + ux * reach * q / 2, py = my + uy * reach * q / 2;
            for (var h = 0; h < _apHaz.length; h++) score = Math.min(score, _apClearance(_apHaz[h]!, px, py));
        }
        if (score > best) {
            best = score;
            bx = mx + ux * run;
            by = my + uy * run;
        }
    }
    if (!Number.isFinite(bx) || !Number.isFinite(by)) return false;
    st.escX = Math.round(bx);
    st.escY = Math.round(by);
    return true;
}

/* #129 AP-08: a cell is a danger when it can eat your biggest cell (2.5 times its mass within a split
 * of 760, 1.25 times when it touches: as before, measured from your centre) OR any smaller piece of
 * yours, measured from that piece: one 1000 and one 100 mass cell made a 300 mass enemy prey, while it
 * could eat the 100.
 * @param {LmCell} c @param {number} cx @param {number} cy @param {number} cr @param {number} cm
 * @param {number} dist from your centre @param {number} ownSize @param {number} bigMass
 * @returns {boolean} */
/* Survival first (owner 2026-12-14): a virus eats nothing (what it pops is the virus checks'), and a
 * cell over 5 times a piece of yours can double split onto it (each quarter 1.25 times it) within
 * _AP_DOUBLE_SPLIT of its edge, farther than one split goes. */
function _apThreat(c: LmCell, cx: number, cy: number, cr: number, cm: number, dist: number, ownSize: number, bigMass: number): boolean {
    if (c.isVirus) return false;
    if ((dist < cr + ownSize + 760 && cm > bigMass * 2.5) || (dist < cr + ownSize + 95 && cm > bigMass * 1.25)) return true;
    var own = _apMine;
    for (var i = 0; i < own.length; i++) {
        var o = own[i];
        if (!o || o.removed || o === c) continue;
        var ox = _apX(o), oy = _apY(o), orr = _apR(o), om = _apMass(o);
        if (_apEats(cx, cy, cr, cm, ox, oy, orr, om)) return true;
        if (cm > om * 5) {
            var dx = cx - ox, dy = cy - oy, far = cr + orr + _AP_DOUBLE_SPLIT;
            if (dx * dx + dy * dy < far * far) return true;
        }
    }
    return false;
}
/* how far past its edge a cell's double split reaches: its front quarter goes about a third farther
 * than one split's half (_AP_SPLIT) */
var _AP_DOUBLE_SPLIT = 1000;
/* Can a cell (ex, ey, er, em) eat a piece (px, py, pr, pm)? 1.25 times its mass when it touches
 * (within 95 of its edge), 2.5 times within a split (_AP_SPLIT of its edge), as _apThreat measures.
 * @param {number} ex @param {number} ey @param {number} er @param {number} em
 * @param {number} px @param {number} py @param {number} pr @param {number} pm @returns {boolean} */
function _apEats(ex: number, ey: number, er: number, em: number, px: number, py: number, pr: number, pm: number): boolean {
    if (!(em > pm * 1.25)) return false;
    var dx = ex - px, dy = ey - py, d2 = dx * dx + dy * dy;
    var far = er + pr + _AP_SPLIT, near = er + pr + 95;
    return (d2 < far * far && em > pm * 2.5) || d2 < near * near;
}
/* how far a split throws a piece and reaches (the 760 of the danger and teammate checks) */
var _AP_SPLIT = 760;

/* #129 AP-09: may the corner escape split toward aim? A split halves every piece of yours that can
 * (36 mass and more, as Practice's MIN_SPLIT); one half stays, the other is thrown _AP_SPLIT toward
 * the aim (kept inside the map). Refused when a cell you saw (_apOthers) can eat a thrown half where
 * it lands, can eat a half left behind that it could not eat whole, or a virus pops a half where it
 * lands. Nothing seen there is not proof of safety beyond the view, but it is what the split knows.
 * A double split (n 2, owner 2026-12-14) quarters a piece of 72 mass and more (its halves split
 * again): one quarter stays, the thrown ones land at _AP_SPLIT and at the front quarter's
 * _AP_SPLIT * 1.5, each judged as a thrown half is.
 * #249 Party: nor where a piece (thrown, on its way or left behind) comes near a teammate's cell
 * (_apPartySplitOk); a split-feed's thrown half is meant for the carrier (feedKey).
 * @param {LmApTarget} aim @param {number} [n] the splits: 1 (default) or 2
 * @param {number} [feedKey] the carrier a split-feed throws its half to @returns {boolean} */
function _apSplitSafe(aim: LmApTarget, n?: number, feedKey?: number): boolean {
    var LM = window.legendmod, own = _apMine;
    var ax = Number(aim.x), ay = Number(aim.y);
    if (!Number.isFinite(ax) || !Number.isFinite(ay)) return false;
    for (var i = 0; i < own.length; i++) {
        var o = own[i];
        if (!o || o.removed) continue;
        var om = _apMass(o);
        if (om < 36) continue;
        var two = n === 2 && om >= 72;
        var ox = _apX(o), oy = _apY(o), orr = _apR(o), hm = om / (two ? 4 : 2), hr = Math.sqrt(hm * 100);
        var dx = ax - ox, dy = ay - oy, d = Math.sqrt(dx * dx + dy * dy);
        /* #249: an aim on the cell's own centre gives the throw no direction (the server picks one):
         * nothing can be judged, no split (a Party carrier's cyclic split toward the map's middle while
         * it sat there threw its half onto a teammate, developers/tests/autoplay.ts) */
        if (!(d >= 1)) return false;
        for (var k = 1; k <= (two ? 2 : 1); k++) {
            var reach = k === 1 ? _AP_SPLIT : _AP_SPLIT * 1.5;
            var lx = d > 0 ? ox + dx / d * reach : ox, ly = d > 0 ? oy + dy / d * reach : oy;
            lx = Math.min(Math.max(lx, LM.mapMinX + hr), LM.mapMaxX - hr);
            ly = Math.min(Math.max(ly, LM.mapMinY + hr), LM.mapMaxY - hr);
            if (_apTmC.length && !_apPartySplitOk(ox, oy, lx, ly, hr, k === 1, feedKey)) return false;
            for (var j = 0; j < _apOthers.length; j++) {
                var e = _apOthers[j]!, ex = _apX(e), ey = _apY(e), er = _apR(e), em = _apMass(e);
                if (e.isVirus) {
                    var vx = ex - lx, vy = ey - ly;
                    if (hm > em * 1.25 && vx * vx + vy * vy < (er + hr) * (er + hr)) return false;
                    continue;
                }
                if (_apEats(ex, ey, er, em, lx, ly, hr, hm)) return false;
                if (k === 1 && _apEats(ex, ey, er, em, ox, oy, hr, hm) && !_apEats(ex, ey, er, em, ox, oy, orr, om)) return false;
            }
        }
    }
    return true;
}

/* Double splits (owner 2026-12-14): a prey past one split's chase window (320 of the edges) but
 * within _AP_DOUBLE_REACH is caught by a double split: its front quarter goes about half a throw
 * farther than a half does. Only with one cell (as the single split), a prey with a name and a mass,
 * each quarter of your cell more than 1.5 times it (6 times its mass, as the single split's half 3
 * times), and not a crumb (10 times smaller while you have over 260 mass, as the single split).
 * The split safety (_apSplitSafe n 2) and the prey safety (_apPreySafe) still decide.
 * @param {number} cm the prey's mass @param {string} nick @param {number} bigMass @param {number} own your cells
 * @returns {boolean} */
var _AP_DOUBLE_REACH = 640;
function _apDoubleOk(cm: number, nick: string, bigMass: number, own: number): boolean {
    return cm > 0 && nick != "" && own === 1 && cm * 6 < bigMass && !(cm * 10 < bigMass && bigMass > 260);
}
/* the gap of a double split's two splits: the one split-macro gap (Settings, Macro group:
 * _lmSplitDelay, history-badges.js; 40 ms when it is not loaded) @returns {number} */
function _apDoubleGap(): number {
    return typeof window._lmSplitDelay === 'function' ? window._lmSplitDelay(1) : 40;
}
/* Survival first (owner 2026-12-14): is chasing a prey safe? Not where your biggest cell, at the
 * prey's place, could be eaten by another cell you saw (_apEats, as a danger: 1.25 times touching,
 * 2.5 times within a split) or popped by a virus it would touch there. A bounded pass over what this
 * decision read (_apOthers).
 * @param {LmCell} prey @param {number} bigR @param {number} bigMass @param {boolean} canPop a virus can pop you
 * @returns {boolean} */
function _apPreySafe(prey: LmCell, bigR: number, bigMass: number, canPop: boolean): boolean {
    var px = _apX(prey), py = _apY(prey);
    for (var j = 0; j < _apOthers.length; j++) {
        var e = _apOthers[j]!;
        if (e === prey || e.isEjected) continue;
        var ex = _apX(e), ey = _apY(e), er = _apR(e), em = _apMass(e);
        if (e.isVirus) {
            var vx = ex - px, vy = ey - py;
            if (canPop && bigMass > em * 1.25 && vx * vx + vy * vy < (er + bigR) * (er + bigR)) return false;
            continue;
        }
        if (_apEats(ex, ey, er, em, px, py, bigR, bigMass)) return false;
    }
    return true;
}

/* Food-dense farming (owner 2026-12-14): with nothing to flee, feed or chase, the pellet to go for is
 * the nearest one in the heading with the most food around you, not the nearest pellet alone. The
 * pellets within _AP_FARM_R past your biggest cell's edge are counted into _AP_DIRS headings, each
 * weighted by nearness (1 / (1 + d / 300)), and each heading scores its own and half of its two
 * neighbours' (a cluster on a border counts once). A pellet a virus that pops you sits on is not
 * counted (your cell would touch it there). The heading of the last decision is kept while it scores
 * at least 0.8 of the best (no swinging between two clusters). Bounded: at most _AP_FARM_MAX
 * pellets in the order of the list, the headings a fixed 16. null: no pellet near enough.
 * @param {LmCell[]} food @param {number} bigR @param {number} bigMass @param {boolean} canPop
 * @returns {LmCell | null} */
var _AP_FARM_R = 1200, _AP_FARM_MAX = 1024;
var _apFarmW: number[] = [], _apFarmD: number[] = [], _apFarmC: (LmCell | null)[] = [];
/* #249 AP249-F05: the viruses that pop you, picked out of _apHaz once per call (it also holds the
 * dangers and, in :party, every teammate cell near you: the pellet loop went over all of them, the
 * pellets times your teammates' cells per decision); emptied before it returns */
var _apFarmV: LmCell[] = [];
function _apFarm(food: LmCell[], bigR: number, bigMass: number, canPop: boolean): LmCell | null {
    var st = _apSt, n = _AP_DIRS, W = _apFarmW, D = _apFarmD, C = _apFarmC, V = _apFarmV;
    for (var k = 0; k < n; k++) { W[k] = 0; D[k] = Infinity; C[k] = null; }
    var lim = _AP_FARM_R + bigR, used = 0, any = false;
    V.length = 0;
    if (canPop) {
        for (var h0 = 0; h0 < _apHaz.length; h0++) {
            var v0 = _apHaz[h0]!;
            if (v0.isVirus && bigMass > _apMass(v0) * 1.25) V.push(v0);
        }
    }
    for (var fi = 0; fi < food.length && used < _AP_FARM_MAX; fi++) {
        var f = food[fi];
        if (!f || !f.isFood || f.removed || !_apSrc(f)) continue;
        var fx = _apX(f), fy = _apY(f);
        if (!Number.isFinite(fx) || !Number.isFinite(fy)) continue;
        var dx = fx - _apMe.x, dy = fy - _apMe.y;
        if (dx > lim || dx < -lim || dy > lim || dy < -lim) continue;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d > lim) continue;
        used++;
        var hit = false;
        for (var h = 0; h < V.length; h++) {
            if (_apClearance(V[h]!, fx, fy) < bigR) { hit = true; break; }
        }
        if (hit) continue;
        var kk = Math.round(Math.atan2(dy, dx) * n / (2 * Math.PI));
        kk = ((kk % n) + n) % n;
        W[kk]! += 1 / (1 + d / 300);
        if (d < D[kk]!) { D[kk] = d; C[kk] = f; }
        any = true;
    }
    V.length = 0;
    if (!any) return null;
    var best = -1, bestS = 0, keepS = -1;
    for (var k2 = 0; k2 < n; k2++) {
        if (!C[k2]) continue;
        var s = W[k2]! + 0.5 * (W[(k2 + n - 1) % n]! + W[(k2 + 1) % n]!);
        if (s > bestS) { bestS = s; best = k2; }
        if (k2 === st.farmK) keepS = s;
    }
    if (keepS >= 0 && keepS >= bestS * 0.8) best = st.farmK;
    if (best < 0) return null;
    st.farmK = best;
    return C[best] || null;
}

/* #129 AP-16: is a cell with a teammate's nick that teammate? Its nick alone is not enough (anyone
 * can take it): the team relay (application.teamPlayers, the alive record of the last 3 s) must
 * report a player of that nick where the cell is (the reported centre within the cell's radius and
 * _AP_MATE_NEAR: a second of movement and the spread of its pieces). Relay positions are in the
 * minimap's frame, made world places as the teammate arrows do (hudhelpers.js: less mapOffsetX / Y,
 * none for Expanding Land's raw coordinates).
 * @param {string} nick @param {number} cx @param {number} cy @param {number} cr @returns {boolean} */
var _AP_MATE_NEAR = 1000;
function _apMateHere(nick: string, cx: number, cy: number, cr: number): boolean {
    var LM = window.legendmod, tp = application.teamPlayers, now = Date.now();
    if (!nick || !tp) return false;
    for (var i = 0; i < tp.length; i++) {
        var tm = tp[i];
        if (!tm || !tm.alive || tm.nick !== nick || !Number.isFinite(tm.x) || !Number.isFinite(tm.y)) continue;
        if (!(now - (tm.updateTime || 0) < 3000)) continue;
        var raw = LM.isLegendWorld && (tm._elRawCoords || tm.x < 0 || tm.y < 0);
        var dx = tm.x - (raw ? 0 : (+LM.mapOffsetX || 0)) - cx, dy = tm.y - (raw ? 0 : (+LM.mapOffsetY || 0)) - cy;
        var lim = cr + _AP_MATE_NEAR;
        if (dx * dx + dy * dy <= lim * lim) return true;
    }
    return false;
}

/* #249 coordination: one state in the existing Autoplay engine. It proposes responsibilities
 * using current owned-cell observations; it does not own player creation, connections or input.
 * The existing action guards remain the final authority. Only a Practice run and the owner's own
 * Expanding Land servers are admitted (_apPartyPlace). */
type LmApPartyRoleName = 'carrier' | 'supporter' | 'farmer' | 'scout' | 'reserve' | 'recovering';
interface LmApPartyMember {
    key: number; identity: string; cells: LmCell[]; big: LmCell | null; bigM: number;
    mass: number; count: number; ready: boolean;
}
interface LmApPartySample { at: number; safe: boolean; splitReady: boolean; }
interface LmApPartyRecharge { floor: number; at: number; dropped: boolean; }
interface LmApPartyState {
    epoch: number; sig: string; session: LmConnection | null;
    phase: number; at: number; cycle: number; carrier: number; supporter: number;
    split: boolean; sf: Record<number, number>; roles: Record<number, LmApPartyRoleName>;
    samples: Record<number, LmApPartySample>; recharge: Record<number, LmApPartyRecharge>;
    carrierMass: number; donorMass: number; sent: number;
    /* AP249-F03: the mass the carrier's own view saw reach it during this plan (_apPartyReceipt), and
     * what it watches: id, mass and kind (0 an ejected blob of its view, 1 a piece of the supporter) */
    recv: number; wId: number[]; wM: number[]; wK: number[];
}
var _AP_PT_SPREAD = 0, _AP_PT_FEED = 1, _AP_PT_SPLIT = 2, _AP_PT_RECOVER = 3;
/* These are local simulation policy bounds, not live physics. Timeouts only cancel or release a
 * plan; elapsed time alone never starts a transfer or a split. */
var _AP_PARTY_SETTLE_MS = 250, _AP_PARTY_SAMPLE_MS = 500, _AP_PARTY_FEED_MS = 8000,
    _AP_PARTY_SPLIT_MS = 1000, _AP_PARTY_RECOVER_MS = 1000, _AP_PARTY_RECOVER_MAX = 15000,
    _AP_PARTY_SF_MS = 400, _AP_PARTY_SEND_MAX = 4;
/* AP249-F03: the mass the carrier must see reach it before its split (as the observed gain was before),
 * the most blobs and pieces it watches at once */
var _AP_PARTY_RECV_MIN = 40, _AP_PARTY_WATCH = 32;
var _AP_PARTY_KEEP = 200, _AP_PARTY_GAP = 200, _AP_PARTY_FAR = 450, _AP_PARTY_GUARD = 60, _AP_PARTY_THROW = 600;
function _apPartyNew(now: number): LmApPartyState {
    return { epoch: _apEpoch, sig: '', session: null, phase: _AP_PT_SPREAD, at: now, cycle: 0,
        carrier: -1, supporter: -1, split: false, sf: {}, roles: {}, samples: {}, recharge: {},
        carrierMass: 0, donorMass: 0, sent: 0, recv: 0, wId: [], wM: [], wK: [] };
}
var _apParty: LmApPartyState = _apPartyNew(0);
function _apPartyReset(now: number): void { _apParty = _apPartyNew(now); }
/* this decision's team (sorted by key, _apTeamN of the reused records), the teammates' cells (not the
 * deciding player's) and their members' keys; emptied after each decision of a unit */
var _apTeam: LmApPartyMember[] = [];
var _apTeamN = 0;
var _apTmC: LmCell[] = [];
var _apTmK: number[] = [];
/* AP249-F05: each teammate cell's place and radius (_apX / _apY / _apR), read once per decision for
 * the guard, the split and route checks (they compared every cell of yours with every one of theirs) */
var _apTmX: number[] = [], _apTmY: number[] = [], _apTmR: number[] = [];
var _apSelf = 0;
var _apNoCells: LmCell[] = [];
function _apPartyClear(): void {
    _apTeamN = 0;
    _apTmC.length = 0;
    _apTmK.length = 0;
    _apTmX.length = _apTmY.length = _apTmR.length = 0;
    for (var i = 0; i < _apTeam.length; i++) { _apTeam[i]!.cells = _apNoCells; _apTeam[i]!.big = null; }
}
/* the team of the deciding player (u; null: the main player, key 1): nobody outside the :party mode
 * @param {Spect | null} u @returns {number} the members */
function _apPartyTeam(u: Spect | null): number {
    var LM = window.legendmod;
    _apPartyClear();
    _apSelf = u ? u.number : 1;
    if (!_apAllowed() || !LM || LM.gameMode !== ':party' || !_apPartyPlace(LM)) {
        if (_apParty.sig) _apPartyReset(performance.now());
        return 0;
    }
    if (u && !_apUnitPlace(LM, u)) return 0;
    if (LM.play) _apPartyAdd(1, '1:' + LM._connectSeq + ':' + LM._lmLife, LM.playerCells, !LM.pause);
    var sps = window.spects;
    if (sps) {
        for (var i = 0; i < sps.length; i++) {
            var s = sps[i];
            /* (_apUnitOk holds the whole ownership test: registry, removal, closed, socket, cells) */
            if (s && s.number > 1 && _apUnitOk(s) && _apUnitPlace(LM, s)) {
                _apPartyAdd(s.number, s.number + ':' + s.slotEpoch + ':' + s.connectionGeneration + ':' + s._lmLife,
                    s.getOwnPlayerCells(), typeof s._lmAimHeld !== 'function' || !s._lmAimHeld());
            }
        }
    }
    var T = _apTeam, n = _apTeamN;
    for (var a = 1; a < n; a++) {
        for (var b = a; b > 0 && T[b - 1]!.key > T[b]!.key; b--) { var sw = T[b]!; T[b] = T[b - 1]!; T[b - 1] = sw; }
    }
    for (var m = 0; m < n; m++) {
        var mb = T[m]!;
        if (mb.key === _apSelf) continue;
        for (var c = 0; c < mb.cells.length; c++) {
            var tc = mb.cells[c];
            if (_apPartyCellOk(tc)) { _apTmC.push(tc); _apTmK.push(mb.key); _apTmX.push(_apX(tc)); _apTmY.push(_apY(tc)); _apTmR.push(_apR(tc)); }
        }
    }
    if (n < 2) { if (_apParty.sig) _apPartyReset(performance.now()); }
    return n;
}
/* #249 place gate (owner decision, kept from 0b80ddb74): Party cooperation only where automation is
 * allowed: a Practice run (its stand-in socket's _lmPractice) or the owner's own Expanding Land
 * (LegendWorld) servers (_isExpandingLandClient, el-teams.js, the one Expanding Land client test).
 * On agar.io and every other third-party server the Party code stays off. */
function _apPartyPlace(LM: LmConnection): boolean {
    return _apPartyLocalSocket(LM.socket) || (typeof _isExpandingLandClient === 'function' && _isExpandingLandClient(LM));
}
/* AP249-F07: a unit is at the main player's permitted place by its own connection, not by the main one's alone:
 * in Practice its own Practice stand-in socket; on Expanding Land a socket that is no Practice stand-in, that
 * identified itself as Expanding Land (_lmServerType, unit-socket.js connect and the server's own identification)
 * and that was opened on the main connection's address (u.ws, set at each connect). A unit still on the server of
 * before (a mode or server change, a reconnect not done yet) or a retired one fails, so it is not driven while you
 * control it and is no Party teammate. */
function _apUnitPlace(LM: LmConnection, u: Spect): boolean {
    if (!LM || !u) return false;
    if (_apPartyLocalSocket(LM.socket)) return _apPartyLocalSocket(u.socket);
    return _apPartyPlace(LM) && !_apPartyLocalSocket(u.socket) && u._lmServerType === 'expandingland' && typeof LM.ws === 'string' && u.ws === LM.ws;
}
function _apPartyLocalSocket(socket: unknown): boolean {
    var sock = socket as { _lmPractice?: unknown } | null | undefined;
    return !!sock && sock._lmPractice === true;
}
/** @param {LmCell | null | undefined} c @returns {c is LmCell} */
function _apPartyCellOk(c: LmCell | null | undefined): c is LmCell {
    return !!c && !c.removed && Number.isFinite(_apX(c)) && Number.isFinite(_apY(c)) && _apR(c) > 0;
}
/** @param {number} key @param {LmCell[] | null | undefined} cells */
function _apPartyAdd(key: number, identity: string, cells: LmCell[] | null | undefined, ready: boolean): void {
    if (!cells) return;
    for (var k = 0; k < _apTeamN; k++) if (_apTeam[k]!.key === key) return;
    var big: LmCell | null = null, bigM = 0, mass = 0, count = 0;
    for (var i = 0; i < cells.length; i++) {
        var c = cells[i];
        if (!_apPartyCellOk(c)) continue;
        var m = _apMass(c);
        mass += m; count++;
        if (m > bigM) { bigM = m; big = c; }
    }
    if (!big) return;
    var r = _apTeam[_apTeamN] || (_apTeam[_apTeamN] = { key: 0, identity: '', cells: _apNoCells, big: null, bigM: 0, mass: 0, count: 0, ready: false });
    r.key = key;
    r.identity = identity;
    r.mass = mass; r.count = count; r.ready = ready;
    r.cells = cells;
    r.big = big;
    r.bigM = bigM;
    _apTeamN++;
}
/** @param {number} key @returns {LmApPartyMember | null} */
function _apPartyMember(key: number): LmApPartyMember | null {
    for (var i = 0; i < _apTeamN; i++) if (_apTeam[i]!.key === key) return _apTeam[i]!;
    return null;
}
/* The shared coordinator consumes only the existing current roster and each player's last local
 * safety decision. Missing/stale observations prohibit cooperation rather than invent readiness.
 * Numeric action roles 1/2/3 are retained for the existing action owner; named roles are the
 * coordination contract for the other Party workstreams. */
function _apPartySafe(m: LmApPartyMember, now: number): boolean {
    var v = _apParty.samples[m.key];
    return !!v && m.ready && v.safe && now >= v.at && now - v.at <= _AP_PARTY_SAMPLE_MS;
}
function _apPartyCarrierReady(m: LmApPartyMember, now: number): boolean {
    return _apPartySafe(m, now) && m.count === 1 && m.bigM >= 2 * _AP_PARTY_KEEP;
}
function _apPartyDist(a: LmApPartyMember, b: LmApPartyMember): number {
    return a.big && b.big ? Math.hypot(_apX(a.big) - _apX(b.big), _apY(a.big) - _apY(b.big)) : Infinity;
}
function _apPartyRoles(now: number): void {
    var P = _apParty, c = _apPartyMember(P.carrier);
    for (var i = 0; i < _apTeamN; i++) {
        var m = _apTeam[i]!;
        P.roles[m.key] = !_apPartySafe(m, now) ? 'recovering' :
            m.key === P.supporter ? 'supporter' :
            m.count > 1 || !!P.recharge[m.key] ? 'recovering' :
            m.key === P.carrier ? 'carrier' : m.bigM < 2 * _AP_PARTY_KEEP ? 'farmer' :
            c && _apPartyDist(m, c) > 1600 ? 'scout' : 'reserve';
    }
}
function _apPartyRecover(now: number, dropCarrier: boolean): void {
    var P = _apParty;
    if (P.phase === _AP_PT_FEED || P.phase === _AP_PT_SPLIT) P.cycle++;
    P.phase = _AP_PT_RECOVER;
    P.at = now;
    if (dropCarrier) P.carrier = -1;
    P.supporter = -1;
    P.split = false;
    P.sf = {};
    P.sent = 0;
    _apPartyWatchReset(P);
}
function _apPartyWatchReset(P: LmApPartyState): void {
    P.recv = 0;
    P.wId.length = P.wM.length = P.wK.length = 0;
}
/* #249 AP249-F03: what reached the carrier, as the carrier's own decision sees it (self is the carrier,
 * _apOthers is its view). A blob (isEjected) or a piece of the supporter touching one of the carrier's
 * cells is watched; one gone at the carrier's next decision (out of its view, or out of the supporter's
 * cells while the supporter still plays) was taken at the carrier and counts as received, its mass. One
 * that drifted off is dropped. A send that went out, a pellet the carrier ate or a mass change elsewhere
 * is no receipt. Owner-free (the protocol names no blob's owner): the offline fixtures check it against
 * the simulator's own events (developers/tests/autoplay.ts). Bounded: _AP_PARTY_WATCH entries, a pass
 * over this decision's cells and the supporter's. */
var _apPartySeenW: boolean[] = [];
function _apPartyReceipt(c: LmApPartyMember, d: LmApPartyMember): void {
    var P = _apParty, ids = P.wId, ms = P.wM, ks = P.wK, n = ids.length, seen = _apPartySeenW, i: number, j: number;
    seen.length = n;
    for (i = 0; i < n; i++) seen[i] = false;
    if (n) {
        for (j = 0; j < _apOthers.length; j++) {
            var e = _apOthers[j]!;
            if (!e.isEjected || e.removed) continue;
            for (i = 0; i < n; i++) if (ks[i] === 0 && ids[i] === e.id) seen[i] = true;
        }
        for (j = 0; j < d.cells.length; j++) {
            var sc = d.cells[j];
            if (!_apPartyCellOk(sc)) continue;
            for (i = 0; i < n; i++) if (ks[i] === 1 && ids[i] === sc.id) seen[i] = true;
        }
        for (i = 0; i < n; i++) if (!seen[i]) P.recv += ms[i]!;
    }
    ids.length = ms.length = ks.length = 0;
    seen.length = 0;
    for (j = 0; j < _apOthers.length && ids.length < _AP_PARTY_WATCH; j++) {
        var b = _apOthers[j]!;
        if (b.isEjected && !b.removed && _apPartyTouch(c, b)) { ids.push(b.id); ms.push(_apMass(b)); ks.push(0); }
    }
    if (d.count < 2) return;
    for (j = 0; j < d.cells.length && ids.length < _AP_PARTY_WATCH; j++) {
        var p = d.cells[j];
        if (_apPartyCellOk(p) && _apPartyTouch(c, p)) { ids.push(p.id); ms.push(_apMass(p)); ks.push(1); }
    }
}
/** @returns {boolean} the cell x touches one of the member's cells */
function _apPartyTouch(m: LmApPartyMember, x: LmCell): boolean {
    var px = _apX(x), py = _apY(x), pr = _apR(x);
    if (!Number.isFinite(px) || !Number.isFinite(py)) return false;
    for (var i = 0; i < m.cells.length; i++) {
        var o = m.cells[i];
        if (!_apPartyCellOk(o)) continue;
        var dx = _apX(o) - px, dy = _apY(o) - py, lim = _apR(o) + pr;
        if (dx * dx + dy * dy < lim * lim) return true;
    }
    return false;
}
function _apPartyRole(now: number, unsafe: boolean): number {
    var P = _apParty, n = _apTeamN, LM = window.legendmod;
    var sig = String(LM._connectSeq) + ':' + String(LM._lmLife);
    for (var i = 0; i < n; i++) sig += '|' + _apTeam[i]!.identity;
    if (n < 2) return 0;
    if (P.epoch !== _apEpoch || P.session !== LM || P.sig !== sig || now < P.at) {
        _apPartyReset(now); P = _apParty;
        P.session = LM; P.sig = sig;
    }
    var self = _apPartyMember(_apSelf);
    if (!self) return 0;
    var blocked = unsafe || _apMacroBusy();
    P.samples[_apSelf] = { at: now, safe: !blocked && self.ready, splitReady: now >= _apSt.splitUntil };
    /* A donor that actually sent mass is not eligible again until its own observed mass recovers.
     * This stops alternating redistribution from repeatedly consuming the same team mass. */
    for (var j = 0; j < n; j++) {
        var m = _apTeam[j]!;
        var charge = P.recharge[m.key];
        if (!charge) continue;
        if (m.mass < charge.floor - 1) charge.dropped = true;
        /* Other members decide against the same snapshot immediately after a send. Do not
         * mistake that pre-transfer mass for replenishment. */
        if (P.phase === _AP_PT_FEED && m.key === P.supporter) continue;
        if ((charge.dropped && m.mass >= charge.floor) || (!charge.dropped && now - charge.at >= _AP_PARTY_RECOVER_MAX)) delete P.recharge[m.key];
    }
    var c = _apPartyMember(P.carrier), d = _apPartyMember(P.supporter);
    if ((P.phase === _AP_PT_FEED || P.phase === _AP_PT_SPLIT) &&
        (!c || !_apPartySafe(c, now) || !d || !_apPartySafe(d, now))) {
        _apPartyRecover(now, !c || !_apPartySafe(c, now));
        _apPartyRoles(now); return 0;
    }
    if (P.phase === _AP_PT_RECOVER) {
        /* A timeout releases the plan, never forces a new action. A fragmented carrier cannot
         * become ready until its actual cell count recovers. */
        if (now - P.at < _AP_PARTY_RECOVER_MS ||
            (c && !_apPartyCarrierReady(c, now) && now - P.at < _AP_PARTY_RECOVER_MAX)) {
            _apPartyRoles(now); return 0;
        }
        P.phase = _AP_PT_SPREAD; P.at = now;
    }
    if (P.phase === _AP_PT_SPREAD) {
        if (now - P.at < _AP_PARTY_SETTLE_MS) { _apPartyRoles(now); return 0; }
        /* Keep a viable carrier across plans. A larger teammate alone is not a reason to rotate.
         * Elect the largest single-cell ready member only when the previous carrier is unavailable. */
        if (c && _apPartySafe(c, now) && c.mass >= 2 * _AP_PARTY_KEEP && c.count > 1) {
            _apPartyRoles(now); return 0;
        }
        if (!c || !_apPartyCarrierReady(c, now)) {
            c = null;
            for (var k = 0; k < n; k++) {
                var m2 = _apTeam[k]!;
                if (_apPartyCarrierReady(m2, now) && !P.recharge[m2.key] && (!c || m2.bigM > c.bigM)) c = m2;
            }
            P.carrier = c ? c.key : -1;
        }
        if (!c) { _apPartyRoles(now); return 0; }
        d = null;
        var nearest = Infinity;
        for (var q = 0; q < n; q++) {
            var m3 = _apTeam[q]!;
            if (m3.key === c.key || !_apPartySafe(m3, now) || m3.count !== 1 ||
                m3.bigM < 2 * _AP_PARTY_KEEP || P.recharge[m3.key]) continue;
            var dist = _apPartyDist(c, m3);
            /* Prefer nearby ready surplus; do not make a distant player traverse the arena just
             * because a timer fired. Existing geometry/action checks still decide every send. */
            if (dist <= 1600 && dist < nearest) { d = m3; nearest = dist; }
        }
        if (!d) { _apPartyRoles(now); return 0; }
        P.supporter = d.key; P.carrierMass = c.mass; P.donorMass = d.mass;
        P.phase = _AP_PT_FEED; P.at = now; P.sent = 0; P.split = false; P.sf = {};
        _apPartyWatchReset(P);
    }
    if (P.phase === _AP_PT_FEED && c && d) {
        /* AP249-F03: a transfer is what the carrier saw reach it (_apPartyReceipt), with the supporter's
         * own loss and the carrier's gain; not a send that went out nor a gain of its own (pellets) */
        if (self.key === c.key) _apPartyReceipt(c, d);
        var gain = c.mass - P.carrierMass;
        var transferObserved = P.sent > 0 && P.recv >= _AP_PARTY_RECV_MIN && gain > 0 && d.mass < P.donorMass;
        var inFlight = now < (P.sf[d.key] || 0);
        if (!inFlight && transferObserved && _apPartyCarrierReady(c, now)) {
            P.phase = _AP_PT_SPLIT; P.at = now;
        } else if (now - P.at >= _AP_PARTY_FEED_MS || (!inFlight && d.bigM <= _AP_PARTY_KEEP)) {
            _apPartyRecover(now, false); _apPartyRoles(now); return 0;
        }
    }
    if (P.phase === _AP_PT_SPLIT) {
        if (P.split || !c || !_apPartyCarrierReady(c, now) || now - P.at >= _AP_PARTY_SPLIT_MS) {
            _apPartyRecover(now, false); _apPartyRoles(now); return 0;
        }
    }
    _apPartyRoles(now);
    if (blocked || !self.ready) return 0;
    if (P.phase === _AP_PT_FEED) return self.key === P.carrier ? 1 : self.key === P.supporter ? 2 : 0;
    return P.phase === _AP_PT_SPLIT && self.key === P.carrier && P.samples[self.key]!.splitReady ? 3 : 0;
}
/* Record only a successful existing transport action, not an intent. One bounded transfer plan
 * may issue a single split-feed or at most four ejects; the donor then has to replenish. */
function _apPartySent(split: boolean, now: number): void {
    var P = _apParty;
    if (!P.recharge[_apSelf]) P.recharge[_apSelf] = { floor: P.donorMass, at: now, dropped: false };
    P.sent = split ? _AP_PARTY_SEND_MAX : P.sent + 1;
    if (split) P.sf[_apSelf] = now + _AP_PARTY_SF_MS;
}
/* the deciding player's part (_apPartyRole); false: nothing of the team to do now (its own play goes on)
 * @param {number} role @param {number} now @param {LmApOwnCandidate} big your biggest cell
 * @param {number} bigR its radius @param {number} ownN your cells @param {number} maxCells
 * @param {LmCell[]} food @returns {boolean} an aim went to the transport */
function _apPartyAct(role: number, now: number, big: LmApOwnCandidate, bigR: number, ownN: number, maxCells: number, food: LmCell[]): boolean {
    var LM = window.legendmod, st = _apSt, bigM = big.mass || 0, bx = Number(big.x), by = Number(big.y);
    if (!Number.isFinite(bx) || !Number.isFinite(by)) return false;
    /* a hold, a feed or a split is no move to judge: the stuck watch starts again after it */
    _apStuckRest();
    if (role === 1) {
        /* the carrier holds still (its own centre) for its feeders, which keep off it themselves */
        _apAim.x = _apMe.x;
        _apAim.y = _apMe.y;
        _apCommit(_apAim, 0, 0, true);
        return true;
    }
    if (role === 3) {
        /* once, with room for its pieces (each keeps the feed floor), past the split cooldown */
        if (ownN >= maxCells || bigM < 2 * _AP_PARTY_KEEP || now < st.splitUntil) { _apParty.split = true; return false; }
        var f = _apFarm(food, bigR, bigM, ownN !== maxCells);
        _apAim.x = f ? _apX(f) : (LM.mapMinX + LM.mapMaxX) / 2;
        _apAim.y = f ? _apY(f) : (LM.mapMinY + LM.mapMaxY) / 2;
        if (!Number.isFinite(Number(_apAim.x)) || !Number.isFinite(Number(_apAim.y)) || !_apSplitSafe(_apAim, 1)) { _apParty.split = true; return false; }
        if (_apCommit(_apAim, 17, 2000)) _apParty.split = true;
        return true;
    }
    var c = _apPartyMember(_apParty.carrier);
    if (!c || !c.big) return false;
    /* a feeder's moves are not kept off its carrier (its own gap rules below keep its biggest cell
     * off; its thrown halves are meant to be eaten), only off the other teammates */
    var cb = c.big, cx = _apX(cb), cy = _apY(cb), cr = _apR(cb), cm = _apMass(cb), sfUntil = _apParty.sf[_apSelf] || 0;
    if (now < sfUntil) {
        /* its split-feed's half still on its way: it follows it to the carrier (no new action) */
        _apAim.x = cx;
        _apAim.y = cy;
        _apCommit(_apAim, 0, 0, c.key);
        return true;
    }
    /* (movement, #249: a fragmented carrier is no feed target: the feeder is not kept off the carrier's
     * cells, and a smaller piece of it could be eaten on the way; its own play goes on) */
    if (_apParty.sent >= _AP_PARTY_SEND_MAX || ownN !== 1 || c.count !== 1) return false;
    var dx = cx - bx, dy = cy - by, d = Math.sqrt(dx * dx + dy * dy);
    if (!(d > 0)) return false;
    var gap = d - bigR - cr, stand = cr + bigR + _AP_PARTY_GAP;
    var clear = gap >= _AP_PARTY_GUARD && gap <= _AP_PARTY_FAR && _apPartyLineClear(bx, by, cx, cy);
    if (clear) {
        /* split-feed: one cell, each half keeps the floor, the carrier eats the half (1.4 times it, over
         * the 1.25 a cell needs) and the throw reaches its centre (_AP_PARTY_THROW) */
        var half = bigM / 2, hr = Math.sqrt(half * 100);
        if (_apParty.sent === 0 && ownN === 1 && ownN < maxCells && half >= _AP_PARTY_KEEP && cm > half * 1.4 && d - cr + hr / 3 <= _AP_PARTY_THROW && now >= st.splitUntil) {
            _apAim.x = cx;
            _apAim.y = cy;
            if (_apSplitSafe(_apAim, 1, c.key)) {
                if (_apCommit(_apAim, 17, 2000, c.key)) _apPartySent(true, now);
                else _apPartyRefused(now);
                return true;
            }
        }
        if (bigM >= _AP_PARTY_KEEP + 18 && now >= st.feedUntil) {
            _apAim.x = cx;
            _apAim.y = cy;
            if (_apCommit(_apAim, 21, 0, c.key)) _apPartySent(false, now);
            else _apPartyRefused(now);
            return true;
        }
    }
    /* to (or back to) _AP_PARTY_GAP of the carrier's edge, on its side, inside the map; #249 movement:
     * only along a route clear of every teammate cell and of the viruses that pop you (the stand point
     * turned around the carrier by up to 4 bounded steps); none clear: its own play goes on */
    var base = Math.atan2(-dy, -dx);
    for (var k = 0; k < 5; k++) {
        var turn = base + (k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 8);
        _apAim.x = Math.round(Math.min(Math.max(cx + Math.cos(turn) * stand, LM.mapMinX + bigR), LM.mapMaxX - bigR));
        _apAim.y = Math.round(Math.min(Math.max(cy + Math.sin(turn) * stand, LM.mapMinY + bigR), LM.mapMaxY - bigR));
        if (_apPartyRouteClear(Number(_apAim.x), Number(_apAim.y))) {
            _apCommit(_apAim, 0, 0, c.key);
            return true;
        }
    }
    return false;
}
/* AP249-F03: a transfer the transport refused (or the guard turned away) ends the plan at once: no
 * second try of the same plan, no send counted (the next plan starts after the recovery) */
function _apPartyRefused(now: number): void {
    _apPartyRecover(now, false);
    _apPartyRoles(now);
}
/* #249 movement: may each of your cells go straight from where it is to (x, y)? Not past a teammate's
 * cell (within _AP_PARTY_GUARD of its edge; one already that near may only move away from it) nor past
 * a virus that pops that cell. Static: the places of this decision, no prediction. O(your cells x
 * (teammate cells + this decision's cells)).
 * @param {number} x @param {number} y @returns {boolean} */
function _apPartyRouteClear(x: number, y: number): boolean {
    for (var i = 0; i < _apMine.length; i++) {
        var o = _apMine[i];
        if (!_apPartyCellOk(o)) continue;
        var ox = _apX(o), oy = _apY(o), r = _apR(o), om = _apMass(o);
        for (var j = 0; j < _apTmX.length; j++) {
            var tx = _apTmX[j]!, ty = _apTmY[j]!, lim = r + _apTmR[j]! + _AP_PARTY_GUARD;
            var dx = tx - ox, dy = ty - oy;
            if (dx * dx + dy * dy < lim * lim) {
                var ex = x - tx, ey = y - ty;
                if ((x - ox) * dx + (y - oy) * dy > 0 || ex * ex + ey * ey < lim * lim) return false;
            } else if (_apSegD2(tx, ty, ox, oy, x, y) < lim * lim) return false;
        }
        for (var v = 0; v < _apOthers.length; v++) {
            var vc = _apOthers[v]!;
            if (!vc.isVirus || om <= 1.25 * _apMass(vc)) continue;
            var vr = r + _apR(vc);
            if (_apSegD2(_apX(vc), _apY(vc), ox, oy, x, y) < vr * vr) return false;
        }
    }
    return true;
}
/* the squared distance of (px, py) from the segment (ax, ay) - (bx, by)
 * @param {number} px @param {number} py @param {number} ax @param {number} ay @param {number} bx @param {number} by
 * @returns {number} */
function _apSegD2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
    var vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
    var t = l2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * vx + (py - ay) * vy) / l2)) : 0;
    var ex = ax + vx * t - px, ey = ay + vy * t - py;
    return ex * ex + ey * ey;
}
/* may a feed go from (bx, by) to the carrier at (cx, cy)? Not when a virus (it eats the mass and,
 * fed 7 times, shoots one toward the carrier) or another cell (it takes the mass) is on the line.
 * A bounded pass over what this decision read (_apOthers).
 * @param {number} bx @param {number} by @param {number} cx @param {number} cy @returns {boolean} */
function _apPartyLineClear(bx: number, by: number, cx: number, cy: number): boolean {
    for (var j = 0; j < _apOthers.length; j++) {
        var e = _apOthers[j]!;
        if (e.isEjected) continue;
        var er = _apR(e) + 40;
        if (_apSegD2(_apX(e), _apY(e), bx, by, cx, cy) < er * er) return false;
    }
    return true;
}
/* #249 Party: your cells keep _AP_PARTY_GUARD off every teammate's cell, whatever the masses (cells
 * of about one size that overlap become food for each other once one grows or two of a teammate's
 * pieces merge). An aim that takes one of your cells toward a teammate's cell within that gap, or a
 * cell that already touches one, is replaced by the way away from all of them (their pushes summed,
 * the nearer the stronger; none left: hold). O(your cells x the teammates' cells).
 * @param {LmApTarget} aim @param {number} skip a member whose cells are not kept off (-1: none)
 * @returns {boolean} the aim was replaced */
function _apPartyGuard(aim: LmApTarget, skip: number): boolean {
    var ax = Number(aim.x), ay = Number(aim.y), own = _apMine, TX = _apTmX, TY = _apTmY, TR = _apTmR, rx = 0, ry = 0, hit = false;
    for (var i = 0; i < own.length; i++) {
        var o = own[i];
        if (!_apPartyCellOk(o)) continue;
        var ox = _apX(o), oy = _apY(o), orr = _apR(o);
        for (var j = 0; j < TX.length; j++) {
            if (_apTmK[j] === skip) continue;
            var tr = TR[j]!, tx = TX[j]! - ox, ty = TY[j]! - oy, lim = orr + tr + _AP_PARTY_GUARD;
            var d2 = tx * tx + ty * ty;
            if (d2 >= lim * lim) continue;
            var d = Math.sqrt(d2) || 1;
            if ((ax - ox) * tx + (ay - oy) * ty <= 0 && d >= orr + tr) continue;
            var wt = (lim - d) / lim + 0.1;
            rx -= tx / d * wt;
            ry -= ty / d * wt;
            hit = true;
        }
    }
    if (!hit) return false;
    var rl = Math.sqrt(rx * rx + ry * ry);
    aim.x = Math.round(rl > 1e-6 ? _apMe.x + rx / rl * 600 : _apMe.x);
    aim.y = Math.round(rl > 1e-6 ? _apMe.y + ry / rl * 600 : _apMe.y);
    return true;
}
/* #249 Party (_apSplitSafe): may a piece (hr) thrown from (ox, oy) to (lx, ly) go? Not where it
 * passes or lands within 95 of a teammate's cell, nor (kept) where the piece left behind is that near
 * one; the carrier of a split-feed (feedKey) is the thrown half's target.
 * @param {number} ox @param {number} oy @param {number} lx @param {number} ly @param {number} hr
 * @param {boolean} kept @param {number | undefined} feedKey @returns {boolean} */
function _apPartySplitOk(ox: number, oy: number, lx: number, ly: number, hr: number, kept: boolean, feedKey: number | undefined): boolean {
    for (var j = 0; j < _apTmX.length; j++) {
        var tx = _apTmX[j]!, ty = _apTmY[j]!, lim = hr + _apTmR[j]! + 95;
        if (kept) {
            var kx = tx - ox, ky = ty - oy;
            if (kx * kx + ky * ky < lim * lim) return false;
        }
        if (feedKey !== undefined && _apTmK[j] === feedKey) continue;
        if (_apSegD2(tx, ty, ox, oy, lx, ly) < lim * lim) return false;
    }
    return true;
}

/* #129 AP-04 / AP-10: the one way a decision goes out. The aim first, through the transport
 * (sendPosition; the autoplay branch, Rotate Map applied there). sendPosition returns nothing when an
 * aim went out, so its commit record says it: _lmLastCursorAt is stamped only when the aim was sent
 * (as the role timing of world-init.js reads it), and _lmLastCursorX / Y must be this aim (a dance,
 * a straight line or a held aim sends another point). Only then, on the same connection and life,
 * the action: 17 split (cooldown splitMs) or 21 eject (the teammate feed cooldown of 100 ms). A
 * refused aim or action consumes no cooldown and nothing is queued or retried; none while your own
 * feed runs.
 * #249 Party: an aim that takes a cell of yours onto a teammate's cell is turned away from it first
 * (_apPartyGuard), its action dropped; not the flight from a danger or a virus
 * (flee: its heading already keeps clear of them, _apHaz).
 * @param {LmApTarget} aim @param {0 | 17 | 21} action @param {number} splitMs
 * @param {boolean | number} [unguarded] true: no guard (a flight; the carrier's hold, its feeders keep
 * off it); a member's key: not toward that member (a feeder and its carrier)
 * @returns {boolean} the action went out (false: none asked, or refused) */
function _apCommit(aim: LmApTarget, action: 0 | 17 | 21, splitMs: number, unguarded?: boolean | number): boolean {
    var LM = window.legendmod;
    if (unguarded !== true && _apTmC.length && _apPartyGuard(aim, typeof unguarded === 'number' ? unguarded : -1)) action = 0;
    var x = Number(aim.x), y = Number(aim.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (_apU) return _apUnitCommit(_apU, x, y, action, splitMs);
    var at = LM._lmLastCursorAt, gen = LM._connectSeq, life = LM._lmLife;
    LM.sendPosition(undefined, aim);
    if (!action || _apMacroBusy()) return false;
    var v = LM.vector && LM.vector[LM.vnr];
    var cx = v && v[0] ? LM.translateX(x) : x, cy = v && v[1] ? LM.translateY(y) : y;
    if (LM._lmLastCursorAt === at || LM._lmLastCursorX !== cx || LM._lmLastCursorY !== cy ||
        LM._connectSeq !== gen || LM._lmLife !== life || !LM.play) return false;
    if (!_apSendAction(LM, action)) return false;
    var now = performance.now();
    if (action === 17) _apSt.splitUntil = now + splitMs;
    else _apSt.feedUntil = now + 100;
    return true;
}
/* your own input first (#129): while your held or permanent feed runs (application.macroFeedActive,
 * feedIntervalPerm) or a split macro (double, triple, 16 split: _lmSplitBusyUntil, _lmSplitRun)
 * autoplay adds no split or eject of its own, for any player (#137: a macro's keys go to the player
 * you control); the aim goes on. A crazy double split holds the aim itself (the main player's
 * sendPosition, a unit's _lmAimHeld), so nothing follows it either.
 * @returns {boolean} */
function _apMacroBusy(): boolean {
    return !!(application.macroFeedActive || application._lmPermFeedTok || application.feedIntervalPerm || (application._lmSplitBusyUntil || 0) > performance.now());
}
/* #137 gap 3: a unit's decision goes out on its own socket: the aim (world coordinates made raw
 * through the unit's transform, convertX / convertY, as its cursor) by its sendPosition, which says
 * whether it went out; only then its split or eject by its sendAction (the merge timer is told of
 * a split there), with its own cooldowns (_apSt). Nothing while the unit's own crazy double split
 * holds its aim (_lmAimHeld); a refused aim or action consumes no cooldown, nothing is queued.
 * @param {Spect} u @param {number} x @param {number} y @param {0 | 17 | 21} action @param {number} splitMs
 * @returns {boolean} the action went out */
function _apUnitCommit(u: Spect, x: number, y: number, action: 0 | 17 | 21, splitMs: number): boolean {
    if (typeof u._lmAimHeld === 'function' && u._lmAimHeld()) return false;
    if (u.sendPosition(u.convertX(x), u.convertY(y)) !== true) return false;
    if (!action || _apMacroBusy() || u.active !== true) return false;
    if (u.sendAction(action) !== true) return false;
    var now = performance.now();
    if (action === 17) _apSt.splitUntil = now + splitMs;
    else _apSt.feedUntil = now + 100;
    return true;
}

/* #129 AP-10: the split / eject of the server's protocol. Senpa has its own split (22 + unit + count)
 * and eject (23 + unit + macro flag): sendSplit / sendEject (ws-actions.js) build them; their own
 * sendPosition() sends nothing during autoplay (no point given), so the aim above stays. Elsewhere
 * sendAction, which reports whether the action went out (and tells the merge timer of a split).
 * @param {LmConnection} LM @param {17 | 21} action @returns {boolean} */
function _apSendAction(LM: LmConnection, action: 17 | 21): boolean {
    if (LM.serverType === 'senpa') {
        if (!LM._senpaCanSend()) return false;
        return (action === 17 ? LM.sendSplit() : LM.sendEject()) === true;
    }
    return LM.sendAction(action) === true;
}


/* #129 AP-14: the escape from PlayerCell (a danger, or the virus you touch). It was one of the four
 * map corners by the sign of the danger's x / y: up to 45 degrees off "away", through another danger
 * or into a wall. Now _AP_DIRS headings around you, each judged at two points of its next _AP_LOOK
 * of travel (half way and the end, shorter where the wall comes first): its score is the smallest
 * clearance (distance less the radius) there from PlayerCell, every danger and every virus that can
 * pop you (_apHaz). The best heading wins (the first one on a tie, so the result does not depend on
 * the order of the cells), and the aim is the point where it meets the map's edge, as the corners
 * were (full speed). The sandwich case and the corner check (avoidCorners) still apply after it.
 * @param {LmApTarget} target2
 * @param {LmCell} PlayerCell
 */
var _AP_DIRS = 16, _AP_LOOK = 1000;
function GeneralAvoiding(target2: LmApTarget, PlayerCell: LmCell): LmApTarget {
    var LM = window.legendmod;
    var minX = LM.mapMinX, minY = LM.mapMinY, maxX = LM.mapMaxX, maxY = LM.mapMaxY;
    var mx = _apMe.x, my = _apMe.y;
    var best = -Infinity, bx = NaN, by = NaN;
    for (var k = 0; k < _AP_DIRS; k++) {
        var a = k * 2 * Math.PI / _AP_DIRS, ux = Math.cos(a), uy = Math.sin(a);
        /* how far this heading runs before the wall */
        var rx = ux > 1e-9 ? (maxX - mx) / ux : ux < -1e-9 ? (minX - mx) / ux : Infinity;
        var ry = uy > 1e-9 ? (maxY - my) / uy : uy < -1e-9 ? (minY - my) / uy : Infinity;
        var run = Math.max(0, Math.min(rx, ry));
        if (!Number.isFinite(run)) continue;
        var reach = Math.min(run, _AP_LOOK), score = Infinity;
        for (var q = 1; q <= 2; q++) {
            var px = mx + ux * reach * q / 2, py = my + uy * reach * q / 2;
            score = Math.min(score, _apClearance(PlayerCell, px, py));
            for (var h = 0; h < _apHaz.length; h++) score = Math.min(score, _apClearance(_apHaz[h]!, px, py));
        }
        if (score > best) {
            best = score;
            bx = mx + ux * run;
            by = my + uy * run;
        }
    }
    if (Number.isFinite(bx) && Number.isFinite(by)) {
        target2.x = Math.round(bx);
        target2.y = Math.round(by);
    } else {
        /* no map known: the corner away from it, as before */
        target2.x = _apX(PlayerCell) - mx > 0 ? minX : maxX;
        target2.y = _apY(PlayerCell) - my > 0 ? minY : maxY;
    }
    return target2;
}
/** @param {LmCell} c @param {number} x @param {number} y @returns {number} */
function _apClearance(c: LmCell, x: number, y: number): number {
    var dx = _apX(c) - x, dy = _apY(c) - y;
    return Math.sqrt(dx * dx + dy * dy) - _apR(c);
}

/**
 * @param {LmApTarget} target2
 * @param {boolean} [_doFeed] unused
 * @param {boolean} [_VirusCellDontDoTheRest] unused
 * @returns {true | void} true: a shot is set in target2
 */
function DefineVirusshootCaseAndShoot(target2: LmApTarget, _doFeed?: boolean, _VirusCellDontDoTheRest?: boolean): true | void {
    for (var i = 0; i < _apVrX.length; i++) {
        for (var j = 0; j < _apDgX.length; j++) {
            if (!_apDgTop[j]) continue;
            var vx = _apVrX[i], vy = _apVrY[i], bx = _apDgX[j], by = _apDgY[j];
            if (Math.abs(vx) < 700 && Math.abs(vx) > 20 && Math.abs(bx) < 760) {
                if (application.lastSentClanTag != "" || !window.teammatenicks.includes(_apDgN[j])) {
                    /* #129 AP-06: the virus between us and the top player, on the same side (same
                     * quadrant around us): two of its four cases took the OPPOSITE quadrant, a shot
                     * away from him, and two quadrants were missing */
                    if (Math.abs(vx) < Math.abs(bx) && Math.abs(vy) < Math.abs(by) && vx * bx > 0 && vy * by > 0) {
                        AnnounceBadCellShooting(vx, vy, _apDgN[j], bx, by);
                        target2.x = _apMe.x + vx;
                        target2.y = _apMe.y + vy;
                        return true;
                    }
                }
            }
        }
    }
}

/* #129 AP-13: any two dangers on opposite sides (opposite quadrants around us), after the loop has
 * collected them all: it compared only neighbours in the order the cells came in, so a third danger
 * between them hid the sandwich. Announces the first such pair and marks the case (_apSandwich). */
function DefineSandwichCellCase(): void {
    for (var a = 0; a < _apDgX.length; a++) {
        for (var b = a + 1; b < _apDgX.length; b++) {
            //x<0 left y<0 up
            var ax = _apDgX[a], ay = _apDgY[a], bx = _apDgX[b], by = _apDgY[b];
            if ((ax > 0 && ay > 0 && bx < 0 && by < 0) || (ax > 0 && ay < 0 && bx < 0 && by > 0) ||
                (ax < 0 && ay > 0 && bx > 0 && by < 0) || (ax < 0 && ay < 0 && bx > 0 && by > 0)) {
                AnnounceDangerCellOpposite(_apDgN[a], _apDgN[b]);
                _apSandwich = true;
                return;
            }
        }
    }
}

/** @param {LmApTarget} target2 */
function handleSandwichCellCase(target2: LmApTarget): LmApTarget {
    var closestX = 1000;
    var closestY = 1000;
    var negativeX = false;
    var negativeY = false;
    for (var k = 0; k < _apDgX.length; k++) {
        var dx = _apDgX[k], dy = _apDgY[k];
        if (Math.abs(dx) < closestX) {
            closestX = Math.abs(dx);
            negativeX = dx < 0;
        }
        if (Math.abs(dy) < closestY) {
            closestY = Math.abs(dy);
            negativeY = dy < 0;
        }
    }
    if (negativeX) {
        closestX = -closestX;
    }
    if (negativeY) {
        closestY = -closestY;
    }
    //console.log(closestX, closestY);
    //here is the difference with the GeneralAvoiding
    if (Math.abs(-closestX) < Math.abs(-closestY)) {
        target2.x = _apMe.x - closestX;
        target2.y = _apMe.y + closestY;
    } else {
        target2.x = _apMe.x + closestX;
        target2.y = _apMe.y - closestY;
    }
    //target2.x = -closestX; normaly
    //target2.y = -closestY; normaly
    return target2;
}

/**
 * @param {LmCell} biggercell your biggest cell (with none yet { mass: 0 }: its x / y undefined, every comparison false)
 * @param {LmApTarget} target2
 * @param {{ x: number, y: number }} PlayerCell the danger's place (#129 AP-07: its server place)
 * @param {boolean} doSplittoAvoidCorner
 */
function avoidCorners(biggercell: LmApOwnCandidate, target2: LmApTarget, PlayerCell: { x: number; y: number }, doSplittoAvoidCorner: boolean): boolean {
    if (((biggercell.x ?? NaN) < legendmod.mapMinX + 760 || (biggercell.y ?? NaN) < legendmod.mapMinY + 760 || (biggercell.x ?? NaN) > legendmod.mapMaxX - 760 || (biggercell.y ?? NaN) > legendmod.mapMaxY - 760) && (PlayerCell.x < legendmod.mapMinX + 760 || PlayerCell.y < legendmod.mapMinY + 760 || PlayerCell.x > legendmod.mapMaxX - 760 || PlayerCell.y > legendmod.mapMaxY - 760)) {
        let defineCornercaseX: "left" | "right" | undefined, defineCornercaseY: "up" | "down" | undefined, distanceCornerX: number | undefined, distanceCornerY: number | undefined;
        if (PlayerCell.x < legendmod.mapMinX + 760) {
            if ((biggercell.y ?? NaN) < PlayerCell.y) { //if i am more up
                target2.y = legendmod.mapMinY; //go up
            } else {
                target2.y = legendmod.mapMaxY; //go down
            }
            defineCornercaseX = "left";
            distanceCornerX = PlayerCell.x - legendmod.mapMinX;
            _apHud('corner', lmT('game2.apCorner', ['X-', PlayerCell.x]));
        }
        if (PlayerCell.y < legendmod.mapMinY + 760) {
            if ((biggercell.x ?? NaN) < PlayerCell.x) { //if i am more left
                target2.x = legendmod.mapMinX; //go left
            } else {
                target2.x = legendmod.mapMaxX; //go right
            }
            defineCornercaseY = "up";
            distanceCornerY = PlayerCell.y - legendmod.mapMinY;
            _apHud('corner', lmT('game2.apCorner', ['Y-', PlayerCell.y]));
        }
        if (PlayerCell.x > legendmod.mapMaxX - 760) {
            if ((biggercell.y ?? NaN) < PlayerCell.y) { //if i am more up
                target2.y = legendmod.mapMinY; //go up
            } else {
                target2.y = legendmod.mapMaxY; //go down
            }
            defineCornercaseX = "right";
            /* distance to the RIGHT wall (it measured from the left wall, so the
             * "closest wall" choice below was wrong near the right side) */
            distanceCornerX = legendmod.mapMaxX - PlayerCell.x;
            _apHud('corner', lmT('game2.apCorner', ['X+', PlayerCell.x]));
        }
        if (PlayerCell.y > legendmod.mapMaxY - 760) {
            if ((biggercell.x ?? NaN) < PlayerCell.x) { //if i am more left
                target2.x = legendmod.mapMinX;
            } else {
                target2.x = legendmod.mapMaxX; //go right
            }
            defineCornercaseY = "down";
            /* distance to the BOTTOM wall (it measured from the top wall) */
            distanceCornerY = legendmod.mapMaxY - PlayerCell.y;
            _apHud('corner', lmT('game2.apCorner', ['Y+', PlayerCell.y]));
        }
        //min are up left, max are down right
        /* distanceCornerX / Y: set with defineCornercaseX / Y, which each condition below checks */

        if (defineCornercaseX == "left" && defineCornercaseY == "up" && (PlayerCell.x < legendmod.mapMinX + 520 || PlayerCell.y < legendmod.mapMinY + 520 || PlayerCell.x > legendmod.mapMaxX - 520 || PlayerCell.y > legendmod.mapMaxY - 520)) {
            if (Math.abs(/** @type {number} */ (distanceCornerX!)) < Math.abs(/** @type {number} */ (distanceCornerY!))) { //is very left
                target2.x = legendmod.mapMaxX; //go right
            } else { //is very up
                target2.y = legendmod.mapMaxY; //go down 
            }
        } else if (defineCornercaseX == "left" && defineCornercaseY == "down" && (PlayerCell.x < legendmod.mapMinX + 520 || PlayerCell.y < legendmod.mapMinY + 520 || PlayerCell.x > legendmod.mapMaxX - 520 || PlayerCell.y > legendmod.mapMaxY - 520)) {
            if (Math.abs(/** @type {number} */ (distanceCornerX!)) < Math.abs(/** @type {number} */ (distanceCornerY!))) { //is very left
                target2.x = legendmod.mapMaxX; //go right
            } else { //is very down
                target2.y = legendmod.mapMinY; //go up
            }
        } else if (defineCornercaseX == "right" && defineCornercaseY == "up" && (PlayerCell.x < legendmod.mapMinX + 520 || PlayerCell.y < legendmod.mapMinY + 520 || PlayerCell.x > legendmod.mapMaxX - 520 || PlayerCell.y > legendmod.mapMaxY - 520)) {
            if (Math.abs(/** @type {number} */ (distanceCornerX!)) < Math.abs(/** @type {number} */ (distanceCornerY!))) { //is very right
                target2.x = legendmod.mapMinX; //go left (it used mapMaxX: straight into the right wall)
            } else { //is very up
                target2.y = legendmod.mapMaxY; //go down
            }
        } else if (defineCornercaseX == "right" && defineCornercaseY == "down" && (PlayerCell.x < legendmod.mapMinX + 520 || PlayerCell.y < legendmod.mapMinY + 520 || PlayerCell.x > legendmod.mapMaxX - 520 || PlayerCell.y > legendmod.mapMaxY - 520)) {
            if (Math.abs(/** @type {number} */ (distanceCornerX!)) < Math.abs(/** @type {number} */ (distanceCornerY!))) { //is vey right
                target2.x = legendmod.mapMinX; //go left
            } else { //is very down
                target2.y = legendmod.mapMinY; //go up
            }
        }
        doSplittoAvoidCorner = true;
    }
    return doSplittoAvoidCorner; // target2 is changed in place; the caller applies the split flag
}

/**
 * @param {number} x
 * @param {number} y
 */
function calcDist(x: number, y: number): number {
    return Math.round(Math.sqrt(Math.pow(_apMe.x - x, 2) + Math.pow(_apMe.y - y, 2)));
}

/**
 * @param {string} x a nick
 * @param {string} y a nick
 */
function AnnounceDangerCellOpposite(x: string | undefined, y: string | undefined): void {
    _apHud('sandwich', lmT('game2.apDanger', [_lmG1e(x), _lmG1e(y)]));
}

/* the distances come from the window.*Distance* arrays (untyped page state, any) and parseInt reads them
 * as text */
/**
 * @param {LmApParseValue} vx
 * @param {LmApParseValue} vy
 * @param {string} name
 * @param {LmApParseValue} x
 * @param {LmApParseValue} y
 */
function AnnounceBadCellShooting(vx: LmApParseValue, vy: LmApParseValue, name: string | undefined, x: LmApParseValue, y: LmApParseValue): void {
    _apHud('shoot', lmT('game2.apShooting', { name: _lmG1e(name), x: (parseInt as (value: LmApParseValue) => number)(x), y: (parseInt as (value: LmApParseValue) => number)(y), vx: (parseInt as (value: LmApParseValue) => number)(vx), vy: (parseInt as (value: LmApParseValue) => number)(vy) }));
}
