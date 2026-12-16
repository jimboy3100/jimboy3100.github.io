// @ts-check
/* mb-players.js — Multibox player registry, death scope, and slot management.
 * Extracted from LMexpress/engine/ogario.v4.js (L225-L657).
 */
/** @type {LmMbUnit[]} the spect.js connections (units, Full Map tiles, the in-game spectator):
 * made by lib-guard.js, changed only through its owner lmSpects, the same array for the page's life */
var spects: LmMbUnit[] = window.spects;
/* Multibox players (lmMbPlayers): which client plays in which slot. P1 is the main client
 * (window.legendmod), P2..P6 are spect.js units (player true) in window.spects; the registry
 * only points at them, everything else is read from the objects themselves. A unit keeps its
 * slot for its whole life here (reconnects included) and no slot is renumbered when another
 * one goes. Each occupancy of a slot has its own slotEpoch, so a late callback of a removed
 * unit is told apart from the next unit in the same slot. The source is the connection number
 * (spect.number: cell.spectator, composite cell ids, food and look keys), which the Full Map
 * tiles and the in-game spectator share; only players get slots.
 * reserve() holds the lowest free slot while its unit is made (addBox; at most lmMbCapacity()
 * players, reservations included, and none while another one is being made), attach() registers
 * the unit (never a second unit in a slot or under a source), release() frees the slot (a stale
 * epoch frees nothing). ordered (the units in slot order) changes only there. tokenSlot: the
 * one slot whose unit logs in with the other provider's account (spect.js case 242).
 * #240 (owner 2026-12-14): the slots follow the profile count (lmMbSlotCount: 15 profiles =
 * P1..P15). LM_MB_MAX_PLAYERS is the most there can be, the most profiles (54); a slot is only a
 * place: nothing opens, logs in or is allocated for it until a player is started in it. */
var LM_MB_MAX_PLAYERS = 54;
/* how long after the last player's death its menu may still be hidden by a unit spawning (spect.js) */
var LM_MB_DEATH_MENU_MS = 30000;
/** @type {LmMbPlayers} */
var lmMbPlayers: LmMbPlayers = window.lmMbPlayers && window.lmMbPlayers._lm === 1 ? window.lmMbPlayers : (window.lmMbPlayers = /** @type {LmMbPlayers} the lifecycle and selection members are added below (the function at the end of this file) */ ((/** @type {LmMbPlayersCore} */ ((({
    _lm: 1,
    /* index = slot (0 and 1 unused), filled to LM_MB_MAX_PLAYERS: no hole, one shape */
    slots: new Array<LmMbUnit | null>(LM_MB_MAX_PLAYERS + 1).fill(null),
    reserved: new Array<number>(LM_MB_MAX_PLAYERS + 1).fill(0),
    bySource: new Map(),
    ordered: [],
    /* the slot of the player you control (1: P1), read-only: lmSetMbUnit is the one writer (of
     * _activeSlot), so no reader can move it apart from multiboxPlayerEnabled */
    _activeSlot: 1,
    get activeSlot() { return this._activeSlot; },
    /* one more at each change of the player you control (lmSetMbUnit): lmActiveUnit(true) carries
     * it, so an action bound at a press (window.core.act, a split macro) ends at any switch, also
     * at one away and back before its next step */
    focusSeq: 0,
    tokenSlot: 0,
    revision: 0,
    _epoch: 0,
    _busy: false,
    get: function (slot) {
        if (slot === 1) return window.legendmod || null;
        return slot >= 2 && slot <= LM_MB_MAX_PLAYERS ? this.slots[slot] || null : null;
    },
    getBySource: function (n) { return this.bySource.get(+n) || null; },
    isCurrent: function (sp) { return !!sp && sp.slotId >= 2 && sp.slotId <= LM_MB_MAX_PLAYERS && this.slots[sp.slotId] === sp; },
    /* P1 and every slot taken or held */
    count: function () {
        var n = 1;
        for (var i = 2; i <= LM_MB_MAX_PLAYERS; i++) if (this.slots[i] || this.reserved[i]) n++;
        return n;
    },
    reserve: function () {
        if (this._busy) return null;
        for (var i = 2; i <= LM_MB_MAX_PLAYERS; i++) {
            if (this.slots[i] || this.reserved[i]) continue;
            this.reserved[i] = ++this._epoch;
            return { slotId: /** @type {PlayerSlotId} i runs 2 .. LM_MB_MAX_PLAYERS */ ((i) as PlayerSlotId), slotEpoch: this._epoch };
        }
        return null;
    },
    attach: function (sp) {
        var s = sp ? sp.slotId : 0;
        if (!sp || sp.player !== true || !(s >= 2 && s <= LM_MB_MAX_PLAYERS) || this.slots[s] || !sp.slotEpoch || this.reserved[s] !== sp.slotEpoch) return false;
        var o = this.bySource.get(sp.number);
        if ((o && o !== sp) || this.ordered.indexOf(sp) !== -1) return false;
        this.slots[s] = sp;
        this.reserved[s] = 0;
        this.bySource.set(sp.number, sp);
        this._rebuild();
        return true;
    },
    release: function (slot, epoch) {
        if (!(slot >= 2 && slot <= LM_MB_MAX_PLAYERS) || !epoch) return false;
        var sp = this.slots[slot];
        if (sp && sp.slotEpoch === epoch) {
            if (this.bySource.get(sp.number) === sp) this.bySource.delete(sp.number);
            this.slots[slot] = null;
        } else if (!sp && this.reserved[slot] === epoch) this.reserved[slot] = 0;
        else return false;
        if (this.tokenSlot === slot) this.tokenSlot = 0;
        this._rebuild();
        return true;
    },
    /* every unit slot freed (all units closed: the main session ended, LM.flushSpecsData without a carry); returns them */
    releaseAll: function () {
        var gone = this.ordered.slice();
        for (var i = 2; i <= LM_MB_MAX_PLAYERS; i++) { this.slots[i] = null; this.reserved[i] = 0; }
        this.bySource.clear();
        this.tokenSlot = 0;
        this._rebuild();
        return gone;
    },
    _rebuild: function () {
        this.ordered.length = 0;
        for (var i = 2; i <= LM_MB_MAX_PLAYERS; i++) if (this.slots[i]) this.ordered.push(/** @type {LmMbUnit} checked */ ((this.slots[i]) as LmMbUnit));
        this.revision++;
    }
})) as LmMbPlayersCore)) as LmMbPlayers));
/** Look up a multibox unit by its connection number (.number): the registry, else (a unit not
 * made by addBox: an older spect.js, a script) the units in spects.
 * Unit numbers are max(existing)+1, NOT necessarily array index+1.
 * After deleting a middle unit the indices drift. Full Map tiles and the in-game spectator
 * share the numbering (a unit opened while Full Map runs gets 16 or more), but a spectator
 * (player false) is never the unit you control.
 * @param {number | null} unitNumber a connection number (window.multiboxPlayerEnabled; 0 / null: none)
 * @returns {LmMbUnit | null} */
function getActiveSpect(unitNumber: number | null): LmMbUnit | null {
    if (!unitNumber) return null;
    var sp = typeof lmMbPlayers !== 'undefined' ? lmMbPlayers.bySource.get(unitNumber) : null;
    if (sp) return sp;
    if (typeof spects === 'undefined' || !spects) return null;
    for (var i = 0; i < spects.length; i++) {
        if (spects[i] && spects[i].number === unitNumber && spects[i].player !== false) return spects[i];
    }
    return null;
}
/** The slot of a player: 1 for the main client (or none), a unit's slotId, 2 for a unit without
 * one (not made by addBox: the old single unit); lmSetMbUnit passes {} for a unit not found (2)
 * @param {LmConnection | LmMbUnit | { slotId?: PlayerSlotId } | null | undefined} p
 * @returns {PlayerSlotId} */
function lmMbSlotOf(p: LmConnection | LmMbUnit | { slotId?: PlayerSlotId } | null | undefined): PlayerSlotId {
    if (!p || p === window.legendmod) return 1;
    return p.slotId && p.slotId >= 2 ? p.slotId : 2;
}
window.lmMbSlotOf = lmMbSlotOf;
/** The one place that changes the multibox unit you control (window.multiboxPlayerEnabled:
 * a unit number, null = the main player). LMEvents 'multiboxSwap' is sent from here, once per
 * real change, so every path reports it: hotkeys, a unit dying, focus at spawn, reconnects.
 * lmMbPlayers.activeSlot follows it (slot and previousSlot in the event).
 * Only a unit of ours takes it (lmMbUnitValid): a number of a spectator (a Full Map tile, the
 * in-game spectator), of a unit closed or removed, of nobody, or (sp given: the unit that asks)
 * of another object now (a late call of a unit gone, its number given to a new one) leaves the
 * focus where it is while that is valid, else moves it on as for a removed unit
 * (lmMbFallbackUnit). A unit of ours that is offline (lmMbStatus: no socket and no reconnect on
 * the way, nothing brings it back by itself) is treated the same: a dead or connecting one (its
 * socket open or opening, or its reconnect pending) still takes it, as the dead unit chosen to
 * spawn again (application._lmMbFocus: respawn opens its socket first). AUTH-3: offline is read
 * from the written lifecycle state (lmMbStatus(s, true): FAILED / REMOVED), as the roster reads it;
 * spect.js writes it before the focus moves inside its handlers (Spect#onclose: no socket yet),
 * and lib/lifecycle-cover.js compares it with the flags at every such read. So multiboxPlayerEnabled,
 * activeSlot, lmMbFocused and lmActiveUnit name the same player before anything routes an action.
 * Everything is written before the event: a listener that switches, adds or removes players sees
 * the new state and its change stays.
 * @param {number | null} unit a unit's connection number; 0 / null: the main player
 * @param {LmMbUnit} [sp] the unit that asks (selectPlayer): the number must still be its own */
function lmSetMbUnit(unit: number | null, sp?: LmMbUnit) {
    var prev = +/** @type {number} null (the main) gives +null = 0 */ ((window.multiboxPlayerEnabled) as number) || 0, reg = lmMbPlayers;
    var prevSlot = reg.activeSlot || 1;
    var takes = /** @param {LmMbUnit | null} s */ function (s: LmMbUnit | null) { return lmMbUnitValid(s) && lmMbStatus(s, true) !== 'offline'; };
    unit = +/** @type {number} null gives 0 (the main) */ ((unit) as number) || 0;
    if (unit) {
        var want = getActiveSpect(unit);
        if (!takes(want) || (sp && want !== sp)) unit = prev && takes(getActiveSpect(prev)) ? prev : lmMbFallbackUnit(null, 'removed');
    }
    window.multiboxPlayerEnabled = unit || null;
    /** @type {PlayerSlotId} */
    var slot: PlayerSlotId = unit ? lmMbSlotOf(getActiveSpect(unit) || {}) : 1;
    reg._activeSlot = slot;
    if (unit === prev) return;
    reg.focusSeq = (+reg.focusSeq || 0) + 1;
    /* #225 3C: a focus switch, timed to the first queued aim of the player switched to (with a role timing capture on) */
    if (window.clientProfiler && window.clientProfiler.netOn) { try { window.clientProfiler.net.focus(); } catch (eN) { } }
    /* the unit that leaves the control was the last one controlled (_lmCtlSeq: the focusSeq of
     * that change; Quick Respawn's refresh of a unit, application.quickResp, takes the latest) */
    var left = prev ? getActiveSpect(prev) : null;
    if (left) left._lmCtlSeq = reg.focusSeq;
    /* "Move to last target" (lmMbInactiveMode): the player switched to drops its point; this turn
     * in control takes it again from its own aims, one of an earlier turn is never reused */
    var to = unit ? getActiveSpect(unit) : window.legendmod;
    if (to) to._lmAimPt = null;
    /* held input (a held feed, Pause, dance, Limit position, Scan Trick, a line split, the phone's
     * held Feed) ends on the player switched away from and does not go on with the one switched
     * to: it starts there at its next press (application._lmFocusInputEnd) */
    var app = window.application;
    if (app && typeof app._lmFocusInputEnd === 'function') {
        try { app._lmFocusInputEnd(); } catch (e) { }
    }
    if (window.LMEvents._has('multiboxSwap')) window.LMEvents.emit('multiboxSwap', { unit: unit, previous: prev, slot: slot, previousSlot: prevSlot });
}
/** scope of a death for LMEvents 'death' (unit: 0 = the main player, else a multibox unit number):
 * 'unit' while the main player or another multibox unit still lives (only that one is lost, the
 * game goes on), 'all' when nothing of ours lives any more. Full Map / in-game spectators are no
 * units (player false) and never count.
 * @param {number} unit @returns {'unit' | 'all'} */
function lmDeathScope(unit: number): 'unit' | 'all' {
    unit = +unit || 0;
    var lm = window.legendmod, list = window.spects;
    if (unit && lm && lm.play) return 'unit';
    for (var i = 0; list && i < list.length; i++) {
        var s = list[i];
        if (s && s.player && s.active && (+s.number || 0) !== unit) return 'unit';
    }
    return 'all';
}
window.lmDeathScope = lmDeathScope;
/** Single owner of the effective automatic respawn policy (#186 MB-R04): global autoResp must be true,
 * and whenever any multibox slot is attached, mbAutoRespawn must also be true.
 * @returns {boolean} */
function lmEffectiveAutoRespawn(): boolean {
    var ms: Partial<LmSettingsValues> = (typeof defaultmapsettings !== 'undefined' && defaultmapsettings) || {};
    if (ms.autoResp !== true) return false;
    var hasMb = false;
    if (typeof spects !== 'undefined' && spects && spects.length) {
        for (var i = 0; i < spects.length; i++) {
            var s = spects[i];
            if (s && s.player === true && !s._lmRemoved) { hasMb = true; break; }
        }
    }
    if (!hasMb) {
        hasMb = lmMbPlayers.count() > 1;
    }
    return hasMb ? ms.mbAutoRespawn === true : true;
}
window.lmEffectiveAutoRespawn = lmEffectiveAutoRespawn;
/** A player of ours alive: the main client while it plays (LM.play); a spect.js connection only
 * as a playing unit (player) with a life (active). A Full Map or in-game spectator never is,
 * whatever its active flag.
 * @param {LmConnection | LmMbUnit | null | undefined} p @returns {boolean} */
function lmMbAlive(p: LmConnection | LmMbUnit | null | undefined): boolean {
    if (!p) return false;
    if (p === window.legendmod) return !!p.play;
    return p.player === true && p.active === true;
}
window.lmMbAlive = lmMbAlive;
window.lmSetMbUnit = lmSetMbUnit;
/** A multibox unit that may hold the focus: a playing connection of ours (never a Full Map tile or
 * the in-game spectator: player false), not closed for good (_lmRemoved), in its player slot
 * (lmMbPlayers) or, a unit without one (an older spect.js), in spects.
 * @param {LmConnection | LmMbUnit | null | undefined} sp @returns {boolean} */
function lmMbUnitValid(sp: LmConnection | LmMbUnit | null | undefined): boolean {
    if (!sp || sp === window.legendmod || sp.player === false || sp._lmRemoved) return false;
    if (sp.slotId && sp.slotId >= 2) return lmMbPlayers.isCurrent(/** @type {LmMbUnit} not window.legendmod: a spect.js connection */ ((sp) as LmMbUnit));
    var list = window.spects;
    return !!list && list.indexOf(/** @type {LmMbUnit} not window.legendmod */ ((sp) as LmMbUnit)) !== -1;
}
window.lmMbUnitValid = lmMbUnitValid;
/** Does a unit of ours live that may hold the dead main client's view (lmMbAlive and lmMbUnitValid)?
 * The unit lifecycle (lmMbPlayers.unitTo) asks it at every unit step. Nothing allocated.
 * @returns {boolean} */
function lmMbUnitHolds(): boolean {
    var list = window.spects;
    for (var i = 0; list && i < list.length; i++) if (lmMbAlive(list[i]) && lmMbUnitValid(list[i])) return true;
    return false;
}
/** MB-R23: is the dead main client's view held for a multibox unit now (window.mainPlayerDeadMbActive,
 * read through here, never raw)? Its one writer, lmMbPlayers.setMainHeld, sets it at a main death
 * beside a living unit or a unit's spawn while the main client is dead, and the unit lifecycle
 * (lmMbPlayers.unitTo) clears it at the step that leaves no unit of ours living (#266 FX-MB-05: the
 * last one died, lost its socket, failed, closed or was removed), so the main view (its server
 * viewport, its coverage) counts again at once. Read per frame and per packet: the flag only.
 * @returns {boolean} */
function lmMbMainHeld(): boolean {
    return !!window.mainPlayerDeadMbActive;
}
window.lmMbMainHeld = lmMbMainHeld;
/** May the player p take the mouse and keys now: the main client while it plays; a unit of ours
 * with a life and its orientation known (transformReady: verified, or CONFLICTED after it was
 * verified on this socket; a spawn held by Spect._lmSpawnHold is one not verified). A PROVISIONAL
 * unit never is, however long it waits. This is the one test of the manual choice
 * (application._lmMbFocus), the fallbacks (lmMbFallbackUnit, onPlayerDeath) and the spawn focus
 * (Spect.beforecalculation, _lmFocusWait).
 * @param {LmConnection | LmMbUnit | null | undefined} p @returns {boolean} */
function lmMbCanSteer(p: LmConnection | LmMbUnit | null | undefined): boolean {
    if (!p) return false;
    if (p === window.legendmod) return !!p.play;
    return lmMbAlive(p) && lmMbUnitValid(p) && (typeof p.transformReady !== 'function' || p.transformReady());
}
window.lmMbCanSteer = lmMbCanSteer;
/** A living unit that is due the focus but cannot take it yet (its orientation not verified):
 * it takes it once its place is known, while the player in focus is still not alive
 * (Spect.beforecalculation, _lmFocusWait 2); a spawn still held decides that itself.
 * @param {LmMbUnit | null | undefined} sp */
function lmMbFocusLater(sp: LmMbUnit | null | undefined) {
    if (sp && sp.openSecond && !sp._lmFocusWait && lmMbAlive(sp)) sp._lmFocusWait = 2;
}
/* how long a unit the player chose keeps its claim on the focus while it spawns again or its place
 * is found (its _lmWantFocusAt) */
var LM_MB_WANT_FOCUS_MS = 25000;
/* #266 FX-MB-09: the clock of a focus choice (_lmWantFocusAt and its grace): monotonic, performance.now(), so
 * a wall clock set back or forward neither ends a grace early nor makes one last; Date.now() where there is none */
function lmMbWantNow(): number {
    return typeof performance === 'object' && performance && typeof performance.now === 'function' ? performance.now() : Date.now();
}
/** #266 FX-MB-09: is the focus choice of p (its _lmWantFocusAt, the lmMbWantNow() of the choice) still in
 * its grace? A negative age (a stamp of another clock) is over. The one test of that grace:
 * lmMbPendingUnit, lmMbAutoFocusOk, Spect#_lmAdoptOwn and Spect#beforecalculation. Nothing allocated.
 * @param {LmConnection | LmMbUnit | null | undefined} p @param {number} [now] lmMbWantNow() @returns {boolean} */
function lmMbWantGrace(p: LmConnection | LmMbUnit | null | undefined, now?: number): boolean {
    var at = p ? +(p._lmWantFocusAt || 0) : 0;
    if (!at) return false;
    var age = (now === undefined ? lmMbWantNow() : now) - at;
    return age >= 0 && age < LM_MB_WANT_FOCUS_MS;
}
/** @type {LmMbUnit[]} */
var _lmMbPendList: LmMbUnit[] = [];
/** The unit the player chose that waits to take the focus (application._lmMbFocus: a dead one
 * spawning again, a spawn held, an orientation not verified yet; _lmWantFocusAt with
 * _lmFocusOnSpawn or _lmFocusWait), null when none. At most one: a new choice ends the others.
 * @returns {LmMbUnit | null} */
function lmMbPendingUnit(): LmMbUnit | null {
    var u = lmMbUnits(_lmMbPendList), f = +/** @type {number} null (the main) gives 0 */ ((window.multiboxPlayerEnabled) as number) || 0, now = lmMbWantNow();
    for (var i = 0; i < u.length; i++) {
        var s = u[i];
        /* its grace is over (lmMbWantGrace) */
        if ((!lmMbAlive(s) || !lmMbCanSteer(s)) && s._lmWantFocusAt && !lmMbWantGrace(s, now)) continue;
        if (s._lmWantFocusAt && (s._lmFocusOnSpawn || s._lmFocusWait) && +s.number !== f && !s._lmRemoved) return s;
    }
    return null;
}
window.lmMbPendingUnit = lmMbPendingUnit;
/* Play (LM.sendNick: the main player spawns) is a choice of P1, made after any choice of a unit
 * still waiting: those end, as application._lmMbFocus(null) ends them, so that unit's spawn or its
 * place known later takes no focus from P1 (Spect.beforecalculation): its focus mark
 * (_lmFocusOnSpawn), its wait for its place (_lmFocusWait 1) and the grace of the dead unit that
 * had the focus (_lmWantFocusAt). A focus due because the player in focus is not alive
 * (_lmFocusWait 2) stays: it asks again whether P1 lives. The first spawn of the unit multibox
 * starts with keeps its own rule (_lmFocusClaimed: _lmMbStart plays P1 itself). */
function lmMbChoicesEnd() {
    var u = lmMbUnits(_lmMbPendList);
    for (var i = 0; i < u.length; i++) {
        u[i]._lmFocusOnSpawn = false;
        if (u[i]._lmFocusWait === 1) u[i]._lmFocusWait = 0;
        u[i]._lmWantFocusAt = 0;
    }
}
window.lmMbChoicesEnd = lmMbChoicesEnd;
/** May a focus due because the player in focus is not alive (Spect.beforecalculation) go to sp:
 * not over a choice that still waits, another unit chosen (lmMbPendingUnit) or the dead unit in
 * focus chosen and spawning again (its _lmWantFocusAt, 25 s as its own grace). The dead main
 * player chosen does not hold it (Play may never come: the unit takes the focus as before).
 * @param {LmMbUnit} sp @returns {boolean} */
function lmMbAutoFocusOk(sp: LmMbUnit): boolean {
    var p = lmMbPendingUnit(), f = lmMbFocused();
    if (p && p !== sp) return false;
    return !(f && f !== sp && f !== window.legendmod && !lmMbAlive(f) && lmMbWantGrace(f));
}
window.lmMbAutoFocusOk = lmMbAutoFocusOk;
/** The multibox units in slot order (lmMbPlayers.ordered), then any unit in spects without a
 * slot (not made by addBox), into out (a new list without it). Spectators never.
 * @param {LmMbUnit[]} [out] @returns {LmMbUnit[]} */
function lmMbUnits(out?: LmMbUnit[]): LmMbUnit[] {
    out = out || [];
    out.length = 0;
    var reg = lmMbPlayers, list = window.spects, i, s;
    for (i = 0; i < reg.ordered.length; i++) out.push(reg.ordered[i]);
    for (i = 0; list && i < list.length; i++) {
        s = list[i];
        if (s && s.player === true && !reg.isCurrent(s) && out.indexOf(s) === -1) out.push(s);
    }
    return out;
}
window.lmMbUnits = lmMbUnits;
/** @type {LmMbUnit[]} */
var _lmMbList: LmMbUnit[] = [];
/** how many of our players live (the main one and the units) @returns {number} */
function lmMbLiving(): number {
    var n = lmMbAlive(window.legendmod) ? 1 : 0, u = lmMbUnits(_lmMbList);
    for (var i = 0; i < u.length; i++) if (lmMbAlive(u[i])) n++;
    return n;
}
/** The focus checked before it is read: left on a source that is no unit of ours any more (closed
 * or removed without a transition, a spectator) it is moved on through lmSetMbUnit, the one
 * place that changes it. true when it was moved.
 * @returns {boolean} */
function lmMbFocusCheck(): boolean {
    var n = +/** @type {number} null (the main) gives 0 */ ((window.multiboxPlayerEnabled) as number) || 0;
    if (!n || lmMbUnitValid(getActiveSpect(n))) return false;
    /* #253 ROOT-A02-08: counted, so the paths that still leave a focus behind can be found; at 0
     * across the suites this repair can become the invariant check (focusInvalid) it backs up */
    if (window.lmCounters) window.lmCounters.inc('mbFocusRepairs');
    lmSetMbUnit(n);
    return true;
}
window.lmMbFocusCheck = lmMbFocusCheck;
/** the player the mouse and keys move now: the focused unit, else the main client
 * @returns {LmConnection | LmMbUnit | null} */
function lmMbFocused(): LmConnection | LmMbUnit | null {
    lmMbFocusCheck();
    var n = +/** @type {number} null (the main) gives 0 */ ((window.multiboxPlayerEnabled) as number) || 0;
    return n ? getActiveSpect(n) : window.legendmod || null;
}
/** true while the player you control is a living multibox unit (a playing connection with a life,
 * never a spectator), whatever the main player does: dead or spectating, the unit plays on and
 * takes the keys, mouse buttons, pad and phone buttons (window.core.act sends them to it), so no
 * death menu is put over it and a spectate click or tap is not taken from it
 * @returns {boolean} */
function lmMbSteersLiving(): boolean {
    var n = +/** @type {number} null (the main) gives 0 */ ((window.multiboxPlayerEnabled) as number) || 0;
    return !!n && lmMbAlive(getActiveSpect(n));
}
window.lmMbSteersLiving = lmMbSteersLiving;
/** Settings "Auto-switch focus after death" (on unless set to false) @returns {boolean} */
function lmMbSwitchOnDeath(): boolean {
    return !(typeof defaultmapsettings !== 'undefined' && defaultmapsettings && defaultmapsettings.mbSwitchAfterDeath === false);
}
window.lmMbSwitchOnDeath = lmMbSwitchOnDeath;
/** Where the focus goes when the player sp loses it (sp: a unit or the main player). A connection
 * number, 0 = the main player.
 * - reason 'death' (its last cell went) or 'lost' (the unit in focus has no life, beforecalculation):
 *   with "Auto-switch focus after death" on, the next living player after it in slot order, the
 *   main player included and wrapping round (P2 dies: P3, P4 ... P1; with two players P2 -> P1 as
 *   before), else 0. With it off the focus stays on the dead player (its own number) while it is
 *   still there and connected (a socket open or opening: it spawns again there); the player
 *   chooses another one himself. A dead unit without a socket (dropped, reconnecting or given up)
 *   is no player awaiting its respawn: as below.
 * - any other reason (its socket closed, it was removed or closed): the main player while it plays,
 *   else the next living unit after it in slot order (wrapping round), else 0. Whatever the death
 *   setting says: a player that is gone cannot keep the focus.
 * A unit is taken only when it can be steered (lmMbCanSteer): a living one whose orientation is
 * not verified yet is passed and, when nothing else is found, takes the focus once its place is
 * known (lmMbFocusLater). Never a spectator (lmMbUnits lists playing units only).
 * @param {LmConnection | LmMbUnit | null | undefined} sp @param {string} reason
 * @returns {number} a connection number, 0: the main player */
function lmMbFallbackUnit(sp: LmConnection | LmMbUnit | null | undefined, reason: string): number {
    var lm = window.legendmod, main = !sp || sp === lm;
    var u = lmMbUnits(_lmMbList), n = u.length, k = main ? -1 : u.indexOf(/** @type {LmMbUnit} not main: a unit */ ((sp) as LmMbUnit)), i, s, /** @type {LmMbUnit | null} */ later: LmMbUnit | null = null;
    var pick = /** @param {LmMbUnit} x @returns {boolean} */ function (x: LmMbUnit): boolean {
        if (!x || x === sp || !lmMbAlive(x)) return false;
        if (lmMbCanSteer(x)) return true;
        if (!later) later = x;
        return false;
    };
    if ((reason === 'death' || reason === 'lost') && (main || k !== -1)) {
        if (!lmMbSwitchOnDeath()) {
            if (main) return 0;
            if (!/** @type {LmMbUnit} not main: a unit */ ((sp) as LmMbUnit)._lmRemoved && /** @type {LmMbUnit} */ ((sp) as LmMbUnit).socket) return +/** @type {LmMbUnit} */ ((sp) as LmMbUnit).number || 0;
        } else {
            for (i = k + 1; i < n; i++) if (pick(u[i])) return +u[i].number || 0;
            if (!main && lmMbAlive(lm)) return 0;
            for (i = 0; i < k; i++) if (pick(u[i])) return +u[i].number || 0;
            lmMbFocusLater(later);
            return 0;
        }
    }
    if (lm && lm.play) return 0;
    for (i = 1; i <= n; i++) {
        s = u[(k + i + n) % n];
        if (pick(s)) return +s.number || 0;
    }
    lmMbFocusLater(later);
    return 0;
}
window.lmMbFallbackUnit = lmMbFallbackUnit;
/** After the main player's death: the death menu only when nothing of ours lives any more, not
 * while another player still plays (also with "Auto-switch focus after death" off, the focus then
 * staying on the dead main player: Play, the switch keys or the roster go on from there). When a
 * dead unit in focus is spawning again at the player's request, its spawn hides that menu again
 * (the latch of spect.js terminate).
 * @returns {boolean} */
function lmMbDeathMenuDue(): boolean {
    /* lmMbSteersLiving (the living unit you control) is one case of lmMbLiving */
    if (lmMbSteersLiving() || lmMbLiving()) return false;
    var f = +/** @type {number} null (the main) gives 0 */ ((window.multiboxPlayerEnabled) as number) ? getActiveSpect(+/** @type {number} not null here */ ((window.multiboxPlayerEnabled) as number)) : null;
    if (f && f._lmFocusOnSpawn) lmMbPlayers.setDeathMenuAt(Date.now());
    return true;
}
window.lmMbDeathMenuDue = lmMbDeathMenuDue;
/** #240 (owner 2026-12-14): how many player slots there are, P1 included: the profile count (the
 * profiles list, else Settings "Profiles", 10 to 54), at most LM_MB_MAX_PLAYERS. The one reader of
 * that number: the right-click P1..Pn menu, the slot badges, the allocation of profiles to slots and
 * Add Player's limit. A slot is a place only: nothing opens for it.
 * @returns {number} */
function lmMbSlotCount(): number {
    var n = typeof profiles !== 'undefined' && profiles && profiles.length ? profiles.length :
        typeof defaultmapsettings !== 'undefined' && defaultmapsettings ? Math.floor(+defaultmapsettings.profileNumber) || 0 : 0;
    return n >= 2 ? Math.min(LM_MB_MAX_PLAYERS, n) : 2;
}
window.lmMbSlotCount = lmMbSlotCount;
/** how many players Add Player may open (the main one included): Settings "Maximum Multibox players"
 * (2 up to the slot count, lmMbSlotCount). It opens nothing by itself, and a lower value (or fewer
 * profiles) closes no player already playing: Add Player only waits until fewer play.
 * @returns {number} */
function lmMbCapacity(): number {
    /* delt.io: at most 2 players, P1 and one unit (owner 2026-12-15; protocols/deltio.js) */
    if (window.legendmod && window.legendmod.serverType === 'deltio') return 2;
    var d = typeof defaultmapsettings !== 'undefined' && defaultmapsettings ? Math.floor(+defaultmapsettings.multiboxAmount) : 0;
    return d >= 2 ? Math.min(lmMbSlotCount(), d) : 2;
}
window.lmMbCapacity = lmMbCapacity;
/** The profile a player plays: application.mbSlots[slot - 1] (P1 index 0, P2 index 1 ...), else
 * the selected profile (P1) or, while nothing is assigned at all (mbSlots empty), the second
 * selected one (P2). It only reads: application.ensureMbSlots is the one place that gives a slot
 * a profile (the first one no slot has: Add Player, a load, an import, the profile count). A slot
 * without one, or with a profile an earlier slot plays, is unassigned: -1 (profiles[-1] is
 * nothing, the player keeps the default look), never a copy of another player's profile
 * (MB-R10). The glow calls it per cell: no allocation.
 * MB-R10 (strict read): only a whole number naming an existing profile (0 .. profiles.length - 1)
 * is an index; any other entry (99, 2.5, "5", NaN, a profile cut away by the profile count) and
 * a player that is none (a Full Map tile / spectator: player false; a slot outside 1..6) is
 * unassigned (-1), P1 included. Inline tests, no closure (called per cell).
 * @param {LmConnection | LmMbUnit | null | undefined} p @returns {ProfileId | -1} */
function lmMbProfileIdx(p: LmConnection | LmMbUnit | null | undefined): ProfileId | -1 {
    var app = window.application, slot = lmMbSlotOf(p), /** @type {(ProfileId | null)[] | null} (application may be missing) */ s: (ProfileId | null)[] | null = app && app.mbSlots, v, p1, k;
    var n = typeof profiles !== 'undefined' && profiles ? profiles.length : 0;
    if (!(slot >= 1 && slot <= LM_MB_MAX_PLAYERS && slot % 1 === 0)) return -1;
    if (p && p !== window.legendmod && p.player === false) return -1;
    if (!app) return slot === 1 && n > 0 ? /** @type {ProfileId} the first profile */ ((0) as ProfileId) : -1;
    if (!Array.isArray(s)) s = null;
    p1 = s && s[0] != null ? s[0] : app.selectedProfile;
    if (slot === 1) return typeof p1 === 'number' && p1 >= 0 && p1 < n && p1 % 1 === 0 ? p1 : -1;
    v = s && s[slot - 1] != null ? s[slot - 1] : (slot === 2 && !(s && s.length) ? app.selectedOldProfile : -1);
    if (!(typeof v === 'number' && v >= 0 && v < n && v % 1 === 0) || v === p1) return -1;
    for (k = 1; s && k < slot - 1 && k < s.length; k++) if (s[k] === v) return -1;
    return /** @type {ProfileId} checked: a whole number naming a profile */ ((v) as ProfileId);
}
window.lmMbProfileIdx = lmMbProfileIdx;
/** Capture indices AND immutable skin URLs before an event-driven allocation or profile replacement.
 * The array's original numeric entries stay compatible with callers using only indices. */
function lmMbProfilesNow(was: LmMbProfilesWas): LmMbProfilesWas {
    var lm = window.legendmod;
    was[1] = lm && lm.playerCells && lm.playerCells.length ? lmMbProfileIdx(lm) : undefined;
    for (var sl = 2; sl <= LM_MB_MAX_PLAYERS; sl++) was[sl] = lmMbPlayers.slots[sl] ? lmMbProfileIdx(lmMbPlayers.slots[sl]) : undefined;
    var urls: (string | undefined)[] = [];
    for (var sl = 1; sl <= LM_MB_MAX_PLAYERS; sl++) {
        var idx = was[sl];
        var profile = idx !== undefined && idx >= 0 && typeof profiles !== 'undefined' && profiles ? profiles[idx] : null;
        urls[sl] = idx === undefined ? undefined : (profile && profile.skinURL || '');
    }
    was.skinURLs = urls;
    return was;
}
/** Reapply through existing owners only when a live allocation or its skin URL changed. */
function lmMbProfileLooksAgain(was: LmMbProfilesWas) {
    var app = window.application, now = lmMbProfilesNow([]);
    function changed(sl: number) {
        return was[sl] !== undefined && now[sl] !== undefined && (now[sl] !== was[sl] ||
            !!(was.skinURLs && now.skinURLs && was.skinURLs[sl] !== now.skinURLs[sl]));
    }
    if (changed(1) && app && typeof app._lmRefreshP1ProfileSkin === 'function') app._lmRefreshP1ProfileSkin();
    for (var sl = 2; sl <= LM_MB_MAX_PLAYERS; sl++) {
        var u = lmMbPlayers.slots[sl];
        if (u && changed(sl) && typeof u._lmRefreshProfileSkin === 'function') u._lmRefreshProfileSkin();
    }
}
window.lmMbProfilesNow = lmMbProfilesNow;
window.lmMbProfileLooksAgain = lmMbProfileLooksAgain;
/** legendmod.multiBoxPlayerExists: one writer, true while a unit (player) exists @returns {boolean} */
function lmMbSyncExists(): boolean {
    var lm = window.legendmod, has = lmMbUnits(_lmMbList).length > 0;
    if (lm) lm.multiBoxPlayerExists = has;
    return has;
}
window.lmMbSyncExists = lmMbSyncExists;
/** 'alive', 'dead', 'connecting' (no life on this socket yet) or 'offline' (it gave up
 * reconnecting). written (the roster, application._lmMbRosterHtml): a unit's offline is its
 * written lifecycle state (_lmUnitState FAILED or REMOVED, lmMbPlayers.unitTo), not its flags (no
 * socket, no reconnect timer); a unit not written yet: its flags. Without it the flags as always.
 * lmSetMbUnit's takes reads it written (AUTH-3).
 * @param {LmConnection | LmMbUnit | null | undefined} p @param {boolean=} written
 * @returns {'alive' | 'dead' | 'connecting' | 'offline'} */
function lmMbStatus(p: LmConnection | LmMbUnit | null | undefined, written?: boolean): 'alive' | 'dead' | 'connecting' | 'offline' {
    if (!p) return 'offline';
    if (p === window.legendmod) return p.play ? 'alive' : 'dead';
    if (lmMbAlive(p)) return 'alive';
    var w = written ? /** @type {LmMbUnit} */ ((p) as LmMbUnit)._lmUnitState : undefined;
    if (w !== undefined ? w === lmMbPlayers.ST.FAILED || w === lmMbPlayers.ST.REMOVED : !p.socket && !p.reconnectTimer) return 'offline';
    /* a unit held after its login wait (spect/unit-spawn.js _lmHoldGuest) waits for the player as a dead one */
    if (!p.connectionOpened || (p.active == null && !p._lmSpawnedOnce && p._lmHoldGuest !== true)) return 'connecting';
    return 'dead';
}
window.lmMbStatus = lmMbStatus;
/* LMEvents for one player's change, each once per change of what it is about: 'playerAdded' /
 * 'playerRemoved' (the slot's occupancy, slotEpoch), 'playerSpawned' / 'playerDied' (the life,
 * _lmLife), 'playerDisconnected' (the socket, connectionGeneration). p: the main client or a
 * unit. Nothing is built while nobody listens. extra: fields added to the data ('playerDied':
 * mass, msAlive and scope of that life). */
/** @type {Record<LmPlayerEventName, 'slotEpoch' | '_lmLife' | 'connectionGeneration'>} event -> the field whose change it reports */
var _lmMbEvBy: Record<LmPlayerEventName, 'slotEpoch' | '_lmLife' | 'connectionGeneration'> = { playerAdded: 'slotEpoch', playerRemoved: 'slotEpoch', playerSpawned: '_lmLife', playerDied: '_lmLife', playerDisconnected: 'connectionGeneration' };
/** @param {LmPlayerEventName} type @param {LmConnection | LmMbUnit | null | undefined} p @param {string} [reason]
 * @param {{ [field: string]: unknown }} [extra] */
function lmMbPlayerEvent(type: LmPlayerEventName, p: LmConnection | LmMbUnit | null | undefined, reason?: string, extra?: { [field: string]: unknown }) {
    var by = _lmMbEvBy[type];
    if (!p || !by) return;
    var v = p[by] || 0, seen = p._lmEvSeen || (p._lmEvSeen = {});
    if (seen[type] === v) return;
    seen[type] = v;
    if (!window.LMEvents._has(type)) return;
    var main = p === window.legendmod, slot = lmMbSlotOf(p);
    /** @type {Omit<LmPlayerEvent, keyof LmEventBase> & { [field: string]: unknown }} LmPlayerEvent (modules.d.ts) and the extra fields */
    var d: Omit<LmPlayerEvent, keyof LmEventBase> & { [field: string]: unknown } = {
        slot: slot, source: /** @type {ConnectionId} 0: the main connection */ ((main ? 0 : Number(p.number) || 0) as ConnectionId), slotEpoch: main ? 0 : Number(p.slotEpoch) || 0,
        socketGeneration: /** @type {ConnectionGeneration} 0: before the first connect */ ((main ? +/** @type {number} undefined gives NaN, then 0 */ ((p._connectSeq) as number) || 0 : Number(p.connectionGeneration) || 0) as ConnectionGeneration), life: +p._lmLife || 0,
        role: main ? 'main' : 'unit', active: lmMbFocused() === p,
        living: lmMbLiving(), reason: reason || ''
    };
    if (extra) for (var k in extra) if (!(k in d)) d[k] = extra[k];
    window.LMEvents.emit(type, d);
}
window.lmMbPlayerEvent = lmMbPlayerEvent;
/** Closes one unit for good (removePlayer, a captcha): its life ends ('removed': no death menu
 * latch), the focus moves on if it had it, its socket closes, it leaves spects and its slot is
 * freed (the others keep theirs). Once per unit. With nothing of ours alive after it the menu
 * opens (terminate opens it for a living unit; a dead one, as the one the switch key chose that
 * met a captcha on its spawn, only moved the focus and left no menu).
 * @param {LmMbUnit | null | undefined} sp @param {string} [reason] @returns {boolean} */
function lmMbRemoveUnit(sp: LmMbUnit | null | undefined, reason?: string): boolean {
    if (!sp || sp.player !== true || sp._lmRemoved) return false;
    sp._lmRemoved = true;
    /* #266 FX-MB-07 (stage 1 of the session plan, ARCHITECTURE.md): the removal's written state leads.
     * It is committed here, before every effect of the removal (terminate's notifications, the focus
     * move of a dead unit in focus, the menu), so what they read is the unit REMOVED */
    lmMbPlayers.unitSync(sp, 'remove');
    reason = reason || 'removed';
    var live = sp.active === true && typeof sp.terminate === 'function';
    /* MB-R40: a throw in terminate (a focus switch, a listener) or closeConnection left the unit
     * half removed: socket open, still in spects, slot held, and _lmRemoved rejected every retry.
     * Each step runs; the first error is reported after. Only a removal that could not leave
     * spects or free its slot clears _lmRemoved, so it can be asked again. */
    var err = null, done = false;
    try {
        if (live) sp.terminate(reason);
        else if (+/** @type {number} null (the main) gives 0 */ ((window.multiboxPlayerEnabled) as number) === +sp.number) lmMbPlayers.selectPlayer(getActiveSpect(lmMbFallbackUnit(sp, reason)), reason);
    } catch (e) { err = e; }
    try {
        try { if (typeof sp.closeConnection === 'function') sp.closeConnection(); } catch (e) { err = err || e; }
        lmSpects.remove(sp);
        if (sp.slotId) lmMbPlayers.release(sp.slotId, sp.slotEpoch);
        done = true;
    } finally {
        if (!done) sp._lmRemoved = false;
    }
    if (err) {
        console.error('[MB] Unit ' + sp.number + ': error while removing (removed anyway):', err);
        /* the focus move may be what threw: the removed unit keeps no focus (the main player) */
        if (+/** @type {number} null (the main) gives 0 */ ((window.multiboxPlayerEnabled) as number) === +sp.number) lmMbPlayers.selectPlayer(null, reason);
    }
    /* a removal undone above: its state as its flags give it now (closeConnection, which ran, leaves
     * it REMOVED: a no-op then, as after every completed removal) */
    lmMbPlayers.unitSync(sp, 'remove');
    lmMbSyncExists();
    if (!live && reason !== 'disabled' && !lmMbLiving() && window.application && typeof window.application.showMenu === 'function') window.application.showMenu();
    lmMbPlayerEvent('playerRemoved', sp, reason);
    return true;
}
window.lmMbRemoveUnit = lmMbRemoveUnit;
/** The prompt of step 3 of a unit's login (spect/mb-login.js lmMbLoginMayAsk, owner 2026-12-11): one
 * unit at a time is asked for the other provider's login; tokenSlot is the slot asked last. Another
 * slot is refused only while that unit's prompt is open (window.MultiPending, its login wait): one
 * popup or click notice at a time. Who is asked (P2 only, once per arena) is decided by
 * lmMbLoginMayAsk; one account on two sockets is kept out by the bank's
 * reservation (lmMbAccUser), not here. A unit without a slot (older spect.js) asks as before.
 * @param {LmMbUnit | null | undefined} sp @returns {boolean} */
function lmMbTokenSlot(sp: LmMbUnit | null | undefined): boolean {
    if (!sp || !(sp.slotId >= 2)) return true;
    var reg = lmMbPlayers, h = reg.tokenSlot, holder = h && h !== sp.slotId ? reg.slots[h] : null;
    if (holder && window.MultiPending === holder && holder._lmPendBound()) return false;
    if (!reg.isCurrent(sp)) return false;
    reg.tokenSlot = sp.slotId;
    return true;
}
window.lmMbTokenSlot = lmMbTokenSlot;
/* The player lifecycle state machine (owner plan "explicit lifecycle state machines").
 * lmMbPlayers.unitState(p) derives ONE state number from the flags the code keeps (the socket's
 * readyState, connectionGeneration, active, _lmResetGen, _lmDeadIdle, _lmIdleReq, _lmSpawnGen /
 * _lmRecovered, the auto-respawn timer, MultiPending / _lmPendBound, _lmRemoved, closedByUser,
 * reconnectTimer, a tile's _lmTileState); P1 (window.legendmod) from LM._lmConnState and LM.play. It
 * writes nothing (no _lmTileStateNow, no lmMbFocused: both write).
 * Each unit (player true) also carries its written state, _lmUnitState, with one writer:
 * lmMbPlayers.unitTo(u, next, why), enforcing as _lmConnTo of ws-client.js for the main connection:
 * a step not in unitTable [from, why, to] (-1: any state) is refused (the written state stays),
 * counted (lmCounters 'mbIllegalUnitStep', lmMbPlayers.illegalSteps, illegalLast) and warned once
 * per pair in developer mode; window._lmMbLenient = true (the escape, from the console or a
 * userscript) applies it again as before enforcement. spect.js calls it (Spect._lmUnitSync ->
 * unitSync: the state its flags give now) right where those flags change, so the written state
 * equals unitState(u) after every step (stateDrift() counts the units where it does not). Refusing
 * the written step alone would stop nothing (the flags, and so the behaviour, changed already): the
 * actions that would revive a unit ask unitCan(u, why, next) first, before any flag changes, and
 * are not taken when it says no (spect.js: _lmSpawn, every spawn request: the hello, the login
 * answer, the game over and death's auto-respawn, respawn; respawn itself; _lmAdoptOwn, the own
 * cell that starts a life): a REMOVED or FAILED unit (written, or by its flags) or one no longer in
 * its slot is never revived by a stray event or an old socket's packet. Spectators and P1 have no
 * written state (P1: the connection machine, _lmConnState).
 * checkInvariants() counts the combinations of flags that must never be (INV below,
 * core/multibox/README.md), allocation-free; watchInvariants(ms) runs it and stateDrift() on a timer
 * (developer use, off by default) and adds what it finds to lmCounters 'mbInvariantViolations'.
 * selectPlayer(target, why) is the one selection operation (below).
 * Members of lmMbPlayers, no new global. */
(/** @param {LmMbPlayersOwn} reg the registry (its read-only members are set here, once) */ function (reg: LmMbPlayersOwn) {
    /** @type {Readonly<Record<LmMbUnitStateName, LmMbUnitState>>} unit lifecycle states (numbers on the hot side; names for debugging only) */
    var ST: Readonly<Record<LmMbUnitStateName, LmMbUnitState>> = { NONE: 0, CONNECTING: 1, HANDSHAKE: 2, LOGIN_WAIT: 3, LOBBY: 4, SPAWN_REQUESTED: 5, ALIVE: 6, RESET_WAIT: 7,
        DEAD_IDLE: 8, RESPAWN_REQUESTED: 9, RECONNECTING: 10, FAILED: 11, REMOVED: 12, OBSERVING: 13, STALLED: 14 };
    /** @type {LmMbUnitStateName[]} */
    var NAMES: LmMbUnitStateName[] = ['NONE', 'CONNECTING', 'HANDSHAKE', 'LOGIN_WAIT', 'LOBBY', 'SPAWN_REQUESTED', 'ALIVE', 'RESET_WAIT',
        'DEAD_IDLE', 'RESPAWN_REQUESTED', 'RECONNECTING', 'FAILED', 'REMOVED', 'OBSERVING', 'STALLED'];
    /* invariant ids (index into invCounts; 0 unused) */
    var I_DEADIDLE_SENT = 1, I_REMOVED_HOLDS = 2, I_SLOT = 3, I_FOCUS = 4, I_LOGIN = 5, I_ALIVE_NOCELL = 6,
        I_STALE_RESET = 7, I_ALIVE_NOSOCK = 8, I_RESP_ALIVE = 9, I_GEN_AHEAD = 10, I_TOKEN = 11;
    /** @type {string[]} */
    var INV: string[] = ['', 'deadIdleSpawnSent', 'removedHolds', 'slotMismatch', 'focusInvalid', 'loginOrphan', 'aliveNoCells',
        'staleReset', 'aliveNoSocket', 'autoRespAlive', 'genAhead', 'tokenSlotEmpty'];
    /** @type {number[]} */
    var counts: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    var /** @type {-1} any state */ A: -1 = -1, S = ST;
    /* the transitions of unitTo: [from, why, to]; a step from a state to itself is always legal (no
     * change), any other step without a row is refused (unitTo) and an action that would make one
     * from REMOVED or FAILED is not taken (unitCan). Events with no row ('world rejected', 'game
     * over (old life)', 'game over (old socket)') may change nothing: a malformed packet or an
     * obsolete game over is no evidence about a life (handoff 2026-11-30 sections 2-3). */
    /** @type {Array<[LmMbUnitState | -1, string, LmMbUnitState]>} */
    var TABLE: Array<[LmMbUnitState | -1, LmMbUnitWhy, LmMbUnitState]> = [
        /* connect() refused (a private room's ticket, a replay, Practice: Spect._lmNoUnitServer) */
        [S.NONE, 'add', S.CONNECTING], [A, 'connect', S.CONNECTING], [A, 'connect', S.FAILED],
        /* a private server has no cipher / hello to wait for: open is ready (HANDSHAKE skipped) */
        [S.CONNECTING, 'socket open', S.HANDSHAKE], [S.CONNECTING, 'socket open', S.OBSERVING], [S.CONNECTING, 'socket open', S.LOBBY],
        [S.CONNECTING, 'socket open', S.DEAD_IDLE], [S.CONNECTING, 'socket open', S.RESPAWN_REQUESTED],
        [S.HANDSHAKE, 'hello', S.LOBBY], [S.HANDSHAKE, 'hello', S.SPAWN_REQUESTED], [S.HANDSHAKE, 'hello', S.LOGIN_WAIT],
        [S.HANDSHAKE, 'hello', S.DEAD_IDLE], [S.HANDSHAKE, 'hello', S.RESPAWN_REQUESTED], [S.HANDSHAKE, 'hello', S.OBSERVING],
        [S.LOBBY, 'hello', S.SPAWN_REQUESTED], [S.LOBBY, 'hello', S.LOGIN_WAIT], [S.LOBBY, 'hello', S.DEAD_IDLE], [S.LOBBY, 'hello', S.RESPAWN_REQUESTED],
        [S.DEAD_IDLE, 'hello', S.RESPAWN_REQUESTED], [S.DEAD_IDLE, 'hello', S.LOGIN_WAIT], [S.RESPAWN_REQUESTED, 'hello', S.DEAD_IDLE],
        /* a respawn asked for while connecting, then this socket's login popup (its answer spawns it) */
        [S.RESPAWN_REQUESTED, 'hello', S.LOGIN_WAIT],
        [S.LOGIN_WAIT, 'login answer', S.SPAWN_REQUESTED], [S.LOGIN_WAIT, 'login answer', S.RESPAWN_REQUESTED], [S.LOGIN_WAIT, 'login answer', S.DEAD_IDLE],
        [S.LOGIN_WAIT, 'login end', S.SPAWN_REQUESTED], [S.LOGIN_WAIT, 'login end', S.RESPAWN_REQUESTED], [S.LOGIN_WAIT, 'login end', S.DEAD_IDLE],
        [S.LOGIN_WAIT, 'login end', S.LOBBY],
        /* the login answer of a socket whose popup did not wait (the token was cached) */
        [S.LOBBY, 'login answer', S.SPAWN_REQUESTED], [S.LOBBY, 'login answer', S.RESPAWN_REQUESTED], [S.LOBBY, 'login answer', S.DEAD_IDLE],
        [S.DEAD_IDLE, 'login answer', S.RESPAWN_REQUESTED],
        [S.LOBBY, 'respawn', S.SPAWN_REQUESTED], [S.LOBBY, 'game over', S.SPAWN_REQUESTED], [S.LOBBY, 'game over', S.DEAD_IDLE],
        [S.LOBBY, 'auto-respawn', S.SPAWN_REQUESTED], [S.LOBBY, 'auto-respawn', S.RESPAWN_REQUESTED],
        [S.LOBBY, 'spawn sent', S.SPAWN_REQUESTED], [S.SPAWN_REQUESTED, 'own cell', S.ALIVE], [S.RESPAWN_REQUESTED, 'own cell', S.ALIVE],
        /* a spawn of the socket's own (its hello, a login answer) went out under the open popup */
        [S.LOGIN_WAIT, 'own cell', S.ALIVE],
        [S.LOBBY, 'own cell', S.ALIVE],
        [S.ALIVE, 'world reset', S.RESET_WAIT], [S.RESET_WAIT, 'cells back', S.ALIVE],
        [S.RESET_WAIT, 'world update', S.DEAD_IDLE], [S.RESET_WAIT, 'world update', S.RESPAWN_REQUESTED],
        [S.RESET_WAIT, 'game over', S.DEAD_IDLE], [S.RESET_WAIT, 'game over', S.RESPAWN_REQUESTED],
        [S.ALIVE, 'death', S.DEAD_IDLE], [S.ALIVE, 'death', S.RESPAWN_REQUESTED],
        [S.ALIVE, 'world update', S.DEAD_IDLE], [S.ALIVE, 'world update', S.RESPAWN_REQUESTED],
        [S.DEAD_IDLE, 'game over', S.RESPAWN_REQUESTED], [S.LOBBY, 'game over', S.RESPAWN_REQUESTED],
        [S.DEAD_IDLE, 'auto-respawn', S.RESPAWN_REQUESTED], [S.DEAD_IDLE, 'respawn', S.RESPAWN_REQUESTED],
        [S.LOBBY, 'respawn', S.RESPAWN_REQUESTED], [S.RECONNECTING, 'respawn', S.RESPAWN_REQUESTED], [S.FAILED, 'respawn', S.CONNECTING],
        [S.SPAWN_REQUESTED, 'respawn', S.RESPAWN_REQUESTED], [S.SPAWN_REQUESTED, 'request refused', S.LOBBY], [S.SPAWN_REQUESTED, 'request refused', S.DEAD_IDLE],
        [S.RESPAWN_REQUESTED, 'request refused', S.DEAD_IDLE], [S.RESPAWN_REQUESTED, 'request refused', S.LOBBY],
        /* the respawn's timer runs while its socket is closing (readyState 2, its onclose not yet
         * come): nothing sent, the flags already give the reconnect */
        [S.RESPAWN_REQUESTED, 'request refused', S.RECONNECTING],
        [S.OBSERVING, 'stale', S.STALLED], [S.STALLED, 'fresh', S.OBSERVING],
        [A, 'socket close', S.RECONNECTING], [A, 'socket close', S.FAILED], [S.RECONNECTING, 'retry timer', S.CONNECTING],
        [S.RECONNECTING, 'retries over', S.FAILED], [S.FAILED, 'retry timer', S.CONNECTING], [A, 'stopped', S.FAILED],
        [A, 'remove', S.REMOVED]
    ];
    var RESET_MS = function () { return typeof LM_MB_RESET_MS !== 'undefined' ? LM_MB_RESET_MS : 5000; };
    var STALE_MS = function () { return typeof LM_TILE_STALE_MS !== 'undefined' ? LM_TILE_STALE_MS : 3000; };
    /** @param {LmMbUnit} p @returns {number} */
    function ownCount(p: LmMbUnit): number {
        var o = typeof p.getOwnPlayerCells === 'function' ? p.getOwnPlayerCells() : p._lmOwn;
        return o && o.length ? o.length : 0;
    }
    /** @param {LmConnection | LmMbUnit} p @returns {boolean} the socket open (isSocketOpen, as spect.js reads it) */
    function sockOpen(p: LmConnection | LmMbUnit): boolean {
        return typeof p.isSocketOpen === 'function' ? !!p.isSocketOpen() : !!p.socket && p.socket.readyState === 1;
    }
    /** P1 (window.legendmod): its connection state (ws-client.js _lmConnState) and LM.play
     * @param {LmConnection} lm @returns {LmMbUnitState} */
    function p1State(lm: LmConnection): LmMbUnitState {
        var c = lm._lmConnState;
        if (c === 'connecting') return ST.CONNECTING;
        if (c === 'handshaking') return ST.HANDSHAKE;
        if (c === 'closing' || c === 'reconnect-wait') return ST.RECONNECTING;
        if (c === 'gave-up' || c === 'outdated') return ST.FAILED;
        if (c === 'idle' && !lm.play) return ST.NONE;
        return lm.play ? ST.ALIVE : ST.LOBBY;
    }
    /** A Full Map tile / the in-game spectator (player false): never a life
     * @param {LmConnection | LmMbUnit} p a spect.js connection (unitState returned for window.legendmod)
     * @returns {LmMbUnitState} */
    function spectState(p: LmConnection | LmMbUnit): LmMbUnitState {
        var t = p._lmTileState, s = p.socket;
        if (t === 'failed' || t === 'refused' || t === 'captcha') return ST.FAILED;
        if (p._lmRemoved || (p.closedByUser && !s)) return ST.REMOVED;
        if (!s) return p.reconnectTimer ? ST.RECONNECTING : ST.FAILED;
        if (s.readyState === 0) return ST.CONNECTING;
        if (!sockOpen(p)) return p.closedByUser ? ST.REMOVED : ST.RECONNECTING;
        if (!p.connectionOpened || (p.integrity && !p.clientKey)) return ST.HANDSHAKE;
        /* the Full Map stamps' clock (_openedAt, _lmFresh: performance.now(), #125 NET-10), not now's */
        var mono = performance.now();
        if (typeof p._lmFresh === 'function' && !p._lmFresh(mono) && p._openedAt && mono - p._openedAt > STALE_MS()) return ST.STALLED;
        return ST.OBSERVING;
    }
    /** The one derived state of a player (P1, a unit) or a spectator; reads only.
     * @param {LmConnection | LmMbUnit | null | undefined} p @param {number=} _now Date.now() (kept for its
     * callers: a spectator's stall is on its own clock, performance.now(), #125 NET-10) @returns {LmMbUnitState} */
    function unitState(p: LmConnection | LmMbUnit | null | undefined, _now?: number): LmMbUnitState {
        if (!p) return ST.NONE;
        if (p === window.legendmod) return p1State(p);
        if (p.player !== true) return spectState(p);
        var s = p.socket, gen = +p.connectionGeneration || 0, life = +p._lmLife || 0;
        if (p._lmRemoved) return ST.REMOVED;
        /* no socket: its reconnect on the way, closed for good, or given up / not opened (offline) */
        if (!s) return p.closedByUser ? ST.REMOVED : p.reconnectTimer ? ST.RECONNECTING : ST.FAILED;
        if (s.readyState === 0) return ST.CONNECTING;
        if (!sockOpen(p)) return p.closedByUser ? ST.REMOVED : ST.RECONNECTING;
        /* a reset of this socket waits for its decision (_lmOwnLost clears _lmResetGen at the next
         * accepted world update with own cells, or ends the life) */
        if (p.active === true) return p._lmResetGen && p._lmResetGen === gen ? ST.RESET_WAIT : ST.ALIVE;
        if (typeof p._lmSpawnReady === 'function' ? !p._lmSpawnReady() : !p.connectionOpened) return ST.HANDSHAKE;
        if (window.MultiPending === p && (typeof p._lmPendBound !== 'function' || p._lmPendBound())) return ST.LOGIN_WAIT;
        /* a respawn asked for counts for its own connection attempt only (_lmIdleReq: this generation,
         * -1 before the socket it opens); another socket's hello finds the unit dead again (_lmSpawn) */
        if (life > 0 && (p._lmAutoRespTimer || (p._lmIdleReq && (p._lmIdleReq === gen || p._lmIdleReq === -1)) ||
            (typeof p._lmRecovered === 'function' && p._lmRecovered()))) return ST.RESPAWN_REQUESTED;
        /* the unit's first spawn went out on this socket (a later one is a respawn: _lmRecovered) */
        if (life === 0 && gen && p._lmSpawnGen === gen) return ST.SPAWN_REQUESTED;
        return life > 0 && p._lmDeadIdle ? ST.DEAD_IDLE : ST.LOBBY;
    }
    /** @param {number} k @param {LmMbUnit | null} p */
    function bad(k: number, p: LmMbUnit | null) {
        counts[k]++;
        if (!reg.invFirst) { reg.invFirst = k; reg.invUnit = p ? +p.number || 0 : 0; }
    }
    /** @param {LmMbUnit} u @param {number} _now */
    function unitChecks(u: LmMbUnit, _now: number) {
        if (u._lmRemoved) { bad(I_REMOVED_HOLDS, u); return; }
        var gen = +u.connectionGeneration || 0;
        if (u.active === true) {
            if (!u.socket || u.closedByUser) bad(I_ALIVE_NOSOCK, u);
            if (u._lmAutoRespTimer) bad(I_RESP_ALIVE, u);
            if (u._lmResetGen && u._lmResetGen !== gen) bad(I_STALE_RESET, u);
            /* an accepted world update (_lmWorldAt) outside the reset grace found it without own
             * cells and it still lives (_lmOwnLost ends such a life at that update) */
            if (ownCount(u) === 0 && u._lmWorldAt > 0 && !(u._lmResetGen && u._lmResetGen === gen && u._lmWorldAt - (u._lmResetAt || 0) < RESET_MS())) bad(I_ALIVE_NOCELL, u);
        } else if (u._lmDeadIdle && typeof u._lmRecovered === 'function' && u._lmRecovered()) bad(I_DEADIDLE_SENT, u);
        /* not set yet (undefined): the comparison is false */
        if (/** @type {number} */ ((u._lmSpawnGen) as number) > gen || /** @type {number} */ ((u._lmAutoRespGen) as number) > gen || /** @type {number} */ ((u._lmIdleReq) as number) > gen || (window.MultiPending === u && /** @type {number} */ ((u._lmPendGen) as number) > gen)) bad(I_GEN_AHEAD, u);
    }
    /** Counts the forbidden combinations now (0: none); per kind in invCounts, the first one in
     * invFirst / invUnit. Reads only, allocates nothing.
     * @param {number=} now @returns {number} */
    function checkInvariants(now?: number): number {
        now = now || Date.now();
        var i, k, u, n = 0, list = window.spects, max = LM_MB_MAX_PLAYERS;
        for (k = 0; k < counts.length; k++) counts[k] = 0;
        reg.invFirst = 0; reg.invUnit = 0;
        /* the registry: one unit per slot, in its own slot, under its source, listed in order */
        for (i = 2; i <= max; i++) {
            u = reg.slots[i];
            if (!u) continue;
            n++;
            if (u.slotId !== i || u.player !== true || reg.reserved[i] || reg.bySource.get(+u.number) !== u || reg.ordered.indexOf(u) === -1 || !list || list.indexOf(u) === -1) bad(I_SLOT, u);
            for (k = i + 1; k <= max; k++) if (reg.slots[k] === u) bad(I_SLOT, u);
        }
        if (reg.ordered.length !== n || reg.bySource.size !== n) bad(I_SLOT, null);
        if (reg.tokenSlot && !reg.slots[reg.tokenSlot]) bad(I_TOKEN, null);
        for (i = 0; list && i < list.length; i++) if (list[i] && list[i].player === true) unitChecks(list[i], now);
        /* the login popup's unit: still ours and with a socket or its reconnect */
        var mp = window.MultiPending;
        if (mp && typeof mp === 'object' && mp.player === true &&
            (mp._lmRemoved || mp.closedByUser || (!mp.socket && !mp.reconnectTimer) || !list || list.indexOf(mp) === -1)) bad(I_LOGIN, mp);
        /* the focus: on a unit of ours that is not removed / offline, activeSlot naming its slot */
        var f = +/** @type {number} null (the main) gives 0 */ ((window.multiboxPlayerEnabled) as number) || 0;
        u = null;
        if (f) {
            u = reg.bySource.get(f) || null;
            for (i = 0; !u && list && i < list.length; i++) if (list[i] && +list[i].number === f) u = list[i];
            if (u) {
                k = unitState(u, now);
                if (u.player !== true || k === ST.REMOVED || k === ST.FAILED || reg.activeSlot !== lmMbSlotOf(u)) bad(I_FOCUS, u);
            }
        } else if (reg.activeSlot !== 1) bad(I_FOCUS, null);
        for (k = 1, n = 0; k < counts.length; k++) n += counts[k];
        return n;
    }
    /* the shared transition body (lmStateTable, lib-guard.js) over TABLE: a step to the same state is
     * a no-op; an illegal one is refused (window._lmMbLenient: applied), counted (lmCounters
     * 'mbIllegalUnitStep', illegalSteps, illegalLast) and warned once per pair in developer mode; made
     * at the first step */
    var STEP: LmStateTable<LmMbUnitState, LmMbUnit, LmMbUnitWhy> | null = null;
    function steps(): LmStateTable<LmMbUnitState, LmMbUnit, LmMbUnitWhy> {
        return STEP || (STEP = window.lmStateTable<LmMbUnitState, LmMbUnit, LmMbUnitState | -1, LmMbUnitWhy>('unit', TABLE, {
            get: function (u) { return u._lmUnitState === undefined ? ST.NONE : u._lmUnitState; },
            set: function (u, next, why) {
                u._lmUnitState = next;
                u._lmUnitWhy = why;
                u._lmUnitAt = Date.now();
            },
            wildcard: A,
            counter: 'mbIllegalUnitStep',
            lenient: function () { return window._lmMbLenient === true; },
            pair: function (_u, from, next, why) { return NAMES[from] + ' > ' + NAMES[next] + ' (' + why + ')'; },
            illegal: function (u, pair) {
                reg.illegalSteps++;
                /* the last one, for "Copy debug info" and the tests */
                reg.illegalLast = 'unit ' + u.number + ': ' + pair;
            },
            devOnly: true,
            warn: function (u, pair, _why, applied) {
                return '[MB] unit ' + u.number + ' state ' + pair + ' is not in lmMbPlayers.unitTable: ' + (applied ? 'applied (window._lmMbLenient)' : 'refused');
            }
        }));
    }
    /** @param {LmMbUnitState} from @param {string} why @param {LmMbUnitState} to @returns {boolean} */
    function unitStepOk(from: LmMbUnitState, why: LmMbUnitWhy, to: LmMbUnitState): boolean {
        return steps().ok(from, why, to);
    }
    /** The one writer of a unit's _lmUnitState (players only), enforcing as _lmConnTo: a step not in
     * the table is refused (the written state stays), counted (lmCounters 'mbIllegalUnitStep',
     * illegalSteps, illegalLast) and warned once per pair in developer mode; window._lmMbLenient =
     * true (the escape) applies it as before enforcement. Returns whether it changed. Nothing
     * allocated unless an illegal pair is warned once in developer mode.
     * @param {LmMbUnit} u @param {LmMbUnitState} next @param {string} why @returns {boolean} */
    function unitTo(u: LmMbUnit, next: LmMbUnitState, why: LmMbUnitWhy): boolean {
        if (!u || u.player !== true) return false;
        var changed = steps().to(u, next, why);
        /* #266 FX-MB-05: the dead main client's view is held only while a unit of ours lives; the step
         * that leaves none living releases it here, once (a watchdog on the main world updates did it
         * 1.5 s later) */
        if (window.mainPlayerDeadMbActive && !lmMbUnitHolds()) setMainHeld(false, 'no living unit (' + why + ')');
        return changed;
    }
    /** The state the unit's flags give now, written (spect.js Spect._lmUnitSync, where they change)
     * @param {LmMbUnit} u @param {string} why @returns {boolean} */
    function unitSync(u: LmMbUnit, why: LmMbUnitWhy): boolean {
        return u && u.player === true ? unitTo(u, unitState(u), why) : false;
    }
    /** Side-effect free: may the action of event why, which takes u to next, be taken now? Asked
     * before any flag changes where an illegal step would do harm (spect.js: _lmSpawn, respawn,
     * _lmAdoptOwn); no: the action is not taken, so its flags stay and the written state with them.
     * A unit taken out of the roster (_lmRemoved, lmMbRemoveUnit) or no longer in its slot (an old
     * object: removed, the slot given to another) never. A unit REMOVED or FAILED, by its written
     * state or by its flags, only by a row of the table from there (its connect: a failed unit's
     * respawn or retry, a unit closed with the session and still in its slot). Any other unit: yes
     * (its own checks decide, unitTo writes the step). Not a player: yes. Nothing allocated.
     * @param {LmMbUnit | null | undefined} u @param {string} why @param {LmMbUnitState} next @returns {boolean} */
    function unitCan(u: LmMbUnit | null | undefined, why: LmMbUnitWhy, next: LmMbUnitState): boolean {
        if (!u || u.player !== true) return true;
        if (u._lmRemoved || (u.slotId && !reg.isCurrent(u))) return false;
        var w = u._lmUnitState, d = unitState(u);
        if ((w === ST.REMOVED || w === ST.FAILED) && !unitStepOk(w, why, next)) return false;
        return !((d === ST.REMOVED || d === ST.FAILED) && !unitStepOk(d, why, next));
    }
    /** Units whose written state is not the one their flags give (0: none); nothing allocated.
     * A unit never written (made outside spect.js) is not counted. @returns {number} */
    function stateDrift(): number {
        var list = window.spects, n = 0, u;
        for (var i = 0; list && i < list.length; i++) {
            u = list[i];
            if (u && u.player === true && u._lmUnitState !== undefined && u._lmUnitState !== unitState(u)) n++;
        }
        return n;
    }
    /* selectPlayer: the kinds of a user's choice (application._lmMbFocus: a dead player chosen
     * spawns again); every other why is an automatic focus change (lmSetMbUnit: never a spawn) */
    /** @type {Object<string, boolean>} */
    var USER_WHY: Record<string, boolean> = { user: true, roster: true, 'switch': true, 'switch-respawn': true, select: true, api: true };
    /** #118: may the switch keys (application.mbSelectAdjacent) respawn this dead player? Only one
     * confirmed dead on a socket that takes a spawn now: a unit of ours in its slot after a life
     * (DEAD_IDLE, or LOBBY with a life before: a respawn refused), never one connecting, in its
     * handshake or login, a first spawn or a respawn already asked for (an automatic one included:
     * it is joined, not sent again), its reset waiting, reconnecting, failed or removed; P1 in its
     * lobby on an open socket ready for a spawn, not spectating, with no Play of its own on the way
     * (a Quick Respawn request of application, or a Play of a user's choice of P1, of the menu or of its
     * auto-respawn on this socket and life in the last 15 s, _lmP1Play: noteP1Play). The roster's
     * choice does not ask this: it recovers an offline unit too. Reads only; cold path (a switch key press).
     * @param {LmConnection | LmMbUnit | null | undefined} p @returns {boolean} */
    /* #253 ROOT-A02-06: P1's life identity (its socket, connection generation and life), taken by the Play and
     * focus records below; p1Holds(m, lm, life) is their one check (life false: the socket and generation only) */
    function p1Mark(lm: LmConnection): LmP1LifeMark {
        return { socket: lm.socket || null, gen: +(lm._connectSeq || 0) || 0, life: +lm._lmLife || 0 };
    }
    function p1Holds(m: LmP1LifeMark, lm: LmConnection, life: boolean): boolean {
        var now = p1Mark(lm);
        return m.socket === now.socket && m.gen === now.gen && (!life || m.life === now.life);
    }
    function p1PlayInFlight(now?: number): boolean {
        var lm = window.legendmod;
        if (!lm || lm.play || lm._lmRemoved || lm.isSpectateEnabled || lm._isWorldSpectating) return false;
        if (lm._lmConnState !== 'practice' && !sockOpen(lm)) return false;
        var app = window.application, q = app ? app._lmQuickReq : null;
        if (app && q && q.target === lm && (typeof app._lmQuickValid !== 'function' || app._lmQuickValid(q))) return true;
        var m = reg._lmP1Play;
        var refused = lm._lmLastSpawnDispatch && lm._lmLastSpawnDispatch.kind === 'refused' && lm._lmLastSpawnDispatch.reason !== 'alive';
        now = now || Date.now();
        /* a Play stamped before a wall clock set back (a negative age) holds nothing back: it did until the clock caught up */
        var playAge = m ? now - m.at : -1;
        return !!(m && !refused && p1Holds(m, lm, true) && playAge >= 0 && playAge < 15000);
    }
    function switchRecoverable(p: LmConnection | LmMbUnit | null | undefined): boolean {
        if (!p || lmMbAlive(p)) return false;
        var lm = window.legendmod, st = unitState(p);
        if (p === lm) {
            if (st !== ST.LOBBY || !sockOpen(p) || p.isSpectateEnabled || p._isWorldSpectating) return false;
            if (typeof p._lmSpawnReady === 'function' && !p._lmSpawnReady()) return false;
            return !p1PlayInFlight();
        }
        if (p.player !== true || !lmMbUnitValid(p)) return false;
        /* a unit that never lived, waiting for the player after its login wait ran out (spect/unit-spawn.js
         * _lmLoginEnd, _lmHoldGuest) */
        if (st === ST.DEAD_IDLE || (st === ST.LOBBY && ((+p._lmLife || 0) > 0 || p._lmHoldGuest === true))) return true;
        /* a spawn request older than 15 s, or made before a wall clock set back (a negative age) */
        var reqAge = Date.now() - (p._lmLastSpawnReq || 0);
        if ((st === ST.RESPAWN_REQUESTED || st === ST.SPAWN_REQUESTED) && !p._lmAutoRespTimer && !p._lmIdleReq &&
            !!p._lmLastSpawnReq && !(reqAge >= 0 && reqAge < 15000)) return true;
        return false;
    }
    /** The switch keys' choice of a player (application.mbSelectAdjacent; owner 2026-12-11: "p1,p2,p3
     * means it should change player with tab"): every player in slot order, the dead ones too.
     * 'switch': a living one, or a unit not alive that is still ours (connecting, in its handshake or
     * login, its spawn or respawn on the way, reconnecting): chosen without a spawn of the key's own
     * (the select-only choice of application._lmMbFocus). 'switch-respawn': a dead one the key may spawn
     * (switchRecoverable), or the dead P1 with a Play already on the way (p1PlayInFlight: chosen, that
     * Play joined, no second one). '': passed, nothing to control: a unit removed, failed or offline
     * (no socket and no reconnect), not in its slot, a spectator (Full Map tile); P1 without an open
     * socket ready for a spawn, or spectating. Reads only; cold path (a switch key press).
     * @param {LmConnection | LmMbUnit | null | undefined} p @returns {'' | 'switch' | 'switch-respawn'} */
    function switchKind(p: LmConnection | LmMbUnit | null | undefined): '' | 'switch' | 'switch-respawn' {
        if (!p) return '';
        if (lmMbAlive(p)) return 'switch';
        if (switchRecoverable(p)) return 'switch-respawn';
        if (p === window.legendmod) return p1PlayInFlight() ? 'switch-respawn' : '';
        if (p.player !== true || !lmMbUnitValid(p)) return '';
        var st = unitState(p);
        return st === ST.FAILED || st === ST.REMOVED ? '' : 'switch';
    }
    /** The one writer of _lmP1Play: a Play of the dead P1 was pressed now (a user's choice of P1,
     * application._lmMbFocus; the menu's Play, application.onPlay; its auto-respawn, application.autoResp), on its socket, connection
     * generation and life. switchRecoverable presses no second one for it within 15 s (#118, #120:
     * the switch key pressed while P1's auto-respawn spawn was on the way sent a second Play). */
    function noteP1Play(): void {
        var lm = window.legendmod;
        if (lm) { var m = p1Mark(lm); reg._lmP1Play = { socket: m.socket, gen: m.gen, life: m.life, at: Date.now() }; }
    }
    /** Pending focus choice for dead P1 while a living multibox survivor keeps control (#186 MB-R01 / R10). */
    function noteP1Focus(): void {
        var lm = window.legendmod;
        if (!lm) return;
        var m = p1Mark(lm), life = m.life;
        reg._lmP1Focus = {
            socket: m.socket,
            gen: m.gen,
            life: life,
            nextLife: life + 1,
            selSeq: reg.selectCount || 0,
            at: Date.now()
        };
    }
    function clearP1Focus(): void {
        reg._lmP1Focus = null;
    }
    function p1Pending(now?: number): boolean {
        var f = reg._lmP1Focus, lm = window.legendmod;
        if (!f || !lm || lm.play || lm._lmRemoved || lm.isSpectateEnabled || lm._isWorldSpectating) {
            if (f && (!lm || lm._lmRemoved || lm.isSpectateEnabled || lm._isWorldSpectating)) reg._lmP1Focus = null;
            return false;
        }
        var sess = typeof window.lmSessionType === 'function' ? window.lmSessionType() : '';
        if (sess === 'practice' || sess === 'replay') {
            reg._lmP1Focus = null;
            return false;
        }
        var refused = lm._lmLastSpawnDispatch && lm._lmLastSpawnDispatch.kind === 'refused' && lm._lmLastSpawnDispatch.reason !== 'alive';
        now = now || Date.now();
        var age = now - f.at;
        if (refused || age < 0 || age >= 25000 || !p1Holds(f, lm, true)) {
            reg._lmP1Focus = null;
            return false;
        }
        return true;
    }
    function settleP1Focus(force?: boolean): boolean {
        var f = reg._lmP1Focus, lm = window.legendmod;
        if (!f) return false;
        var refused = lm && lm._lmLastSpawnDispatch && lm._lmLastSpawnDispatch.kind === 'refused' && lm._lmLastSpawnDispatch.reason !== 'alive';
        var age = Date.now() - f.at;
        if (!lm || lm._lmRemoved || refused || age < 0 || age >= 25000 || !p1Holds(f, lm, false)) {
            reg._lmP1Focus = null;
            return false;
        }
        var sess = typeof window.lmSessionType === 'function' ? window.lmSessionType() : '';
        if (sess === 'practice' || sess === 'replay') {
            reg._lmP1Focus = null;
            return false;
        }
        var curLife = +lm._lmLife || 0;
        if (!force) {
            if (!lm.play) {
                if (curLife !== f.life) reg._lmP1Focus = null;
                return false;
            }
            if (curLife !== f.nextLife) {
                reg._lmP1Focus = null;
                return false;
            }
            if (!lm.playerCells || !lm.playerCells.length) {
                return false;
            }
        }
        reg._lmP1Focus = null;
        return selectPlayer(null, 'chosen');
    }
    /** The one selection operation. target: a slot id (1 = P1, 2-6), a player object (a unit or
     * window.legendmod), or null (P1). why: 'roster' (the roster chip, mbSelectPlayer), 'switch'
     * (Tab, middle click, the pad: mbSelectAdjacent, the next player in slot order: never a spawn),
     * 'switch-respawn' (the switch keys to a dead player: refused unless switchRecoverable, or P1 with
     * a Play on the way, joined), 'api' / 'user' (scripts): the user's choice,
     * application._lmMbFocus (a dead unit chosen respawns; the choice may wait for its spawn or its
     * place on the map). Any other why is automatic and never spawns: 'death' / 'lost' (the switch
     * after a death), 'disconnect' / 'removed' (the camera fallback of a lost or removed unit),
     * 'later' (a focus due once the unit's place is known or its spawn came), 'stop' (multibox
     * ends: LM._lmMbStop), 'session' (the main session ended and closed every unit, or a server change of
     * the same game whose units reconnect there: LM.flushCellsData / flushSpecsData), 'play' (P1 plays: sendNick), 'practice'
     * (a Practice session starts), 'chosen' (the focus write that ends a user's choice, from
     * application._lmMbFocus: part of that selection, so selectWhy / selectCount keep the user's
     * why): lmSetMbUnit, which stays the only writer of window.multiboxPlayerEnabled, activeSlot and
     * focusSeq. Every focus change goes through here but lmSetMbUnit's own check (lmMbFocusCheck).
     * Returns false for a slot without a player or a choice _lmMbFocus refused.
     * @param {number | LmConnection | LmMbUnit | null} target @param {LmMbSelectWhy=} why @returns {boolean} */
    function selectPlayer(target: number | LmConnection | LmMbUnit | null, why?: LmMbSelectWhy): boolean {
        var lm = window.legendmod, p = null;
        why = why || 'api';
        if (typeof target === 'number') {
            if (target !== 1) { p = /** @type {LmMbUnit | null} slots 2-6 hold units */ ((reg.get(target)) as LmMbUnit | null); if (!p) return false; }
        } else if (target && target !== lm) p = /** @type {LmMbUnit} a player other than window.legendmod: a unit */ ((target) as LmMbUnit);
        /* #118: the switch keys spawn only a player confirmed dead on a socket that takes it (nothing counted);
         * the dead P1 with a Play on the way is chosen too: _lmMbFocus joins that Play (no second one) */
        if (why === 'switch-respawn' && !switchRecoverable(p || lm) && !(!p && p1PlayInFlight())) return false;
        if (why !== 'chosen') {
            reg.selectWhy = why;
            reg.selectCount++;
        }
        if (why === 'switch' || why === 'stop' || why === 'session' || why === 'practice') {
            clearP1Focus();
        }
        if (USER_WHY[why] === true) {
            var app = window.application;
            if (!app || typeof app._lmMbFocus !== 'function') return false;
            reg._lmFocusCtx = {
                origin: why === 'select' || why === 'switch' ? 'select-only' : 'selection',
                selectionSeq: reg.selectCount
            };
            try {
                return app._lmMbFocus(p) !== false;
            } finally {
                reg._lmFocusCtx = null;
            }
        }
        /* the unit itself as the one that asks (lmSetMbUnit sp): a number given to another unit since takes nothing */
        if (p) lmSetMbUnit(+p.number || 0, p);
        else lmSetMbUnit(0);
        return true;
    }
    /* STATE-13: the one writer of window.mainPlayerDeadMbActive (the dead main client's view held
     * for a unit; read through lmMbMainHeld; released by unitTo when no unit lives). why: the last
     * change's reason (debugging). */
    function setMainHeld(on: boolean, why: string): void { window.mainPlayerDeadMbActive = !!on; reg.mainHeldWhy = why; }
    /* STATE-13: the one writer of window._lmMbDeathMenuAt, the death menu's latch (0: none; else
     * when it showed: a unit's spawn may hide it for LM_MB_DEATH_MENU_MS). #266 FX-MB-10: the latch
     * owns its release too: the player using that menu first (a key, a press, a typed nick, a focus in
     * #overlays, .ogario-menu or #helloContainer) ends it, through one capture listener per event type,
     * added at the first latch (spect.js terminate added them for its own latch only). The listener is kept
     * on the registry (reg._menuUse), which a second run of this file keeps too: one set per page, never a
     * second one (#266 FX-MB-10-R01); it ends the latch through the registry's current writer */
    function setDeathMenuAt(at: number): void {
        window._lmMbDeathMenuAt = +at || 0;
        if (!window._lmMbDeathMenuAt || reg._menuUse || typeof document === 'undefined' || !document || !document.addEventListener) return;
        var use = reg._menuUse = function (e: Event) {
            var /** @type {Partial<Element> | null | undefined} */ t: Partial<Element> | null | undefined = e && e.target as Partial<Element> | null;
            if (t && t.closest && t.closest('#overlays, .ogario-menu, #helloContainer')) reg.setDeathMenuAt(0);
        };
        ['keydown', 'mousedown', 'touchstart', 'input', 'focusin'].forEach(function (type) {
            document.addEventListener(type, use, { capture: true, passive: true });
        });
    }
    var /** @type {ReturnType<typeof setInterval> | null} */ watch: ReturnType<typeof setInterval> | null = null, /** @type {boolean[]} by invariant id (0: the drift) */ warned: boolean[] = [];
    /** Developer use, off by default: checkInvariants and stateDrift every ms (at least 250; 0
     * stops), what they find added to lmCounters 'mbInvariantViolations', one warning per kind.
     * @param {number} ms @returns {boolean} running */
    function watchInvariants(ms: number): boolean {
        if (watch) { clearInterval(watch); watch = null; }
        ms = +ms || 0;
        if (ms > 0) watch = setInterval(function () {
            var d = stateDrift(), v = checkInvariants();
            if (d) {
                if (window.lmCounters) window.lmCounters.inc('mbInvariantViolations', d);
                if (!warned[0]) { warned[0] = true; console.warn('[MB] ' + d + ' unit(s) with a written lifecycle state other than their flags give'); }
            }
            if (!v) return;
            if (window.lmCounters) window.lmCounters.inc('mbInvariantViolations', v);
            if (!warned[reg.invFirst]) {
                warned[reg.invFirst] = true;
                console.warn('[MB] lifecycle invariant ' + INV[reg.invFirst] + ' (unit ' + reg.invUnit + ', ' + NAMES[unitState(reg.bySource.get(reg.invUnit) || null)] + ')');
            }
        }, Math.max(250, ms));
        return !!watch;
    }
    reg.ST = ST;
    reg.stateNames = NAMES;
    reg.invNames = INV;
    reg.invCounts = counts;
    reg.invFirst = 0;
    reg.invUnit = 0;
    reg.unitTable = TABLE;
    reg.unitState = unitState;
    /** @param {LmConnection | LmMbUnit | null | undefined} p @returns {LmMbUnitStateName} the state's name (debugging) */
    reg.stateName = function (p: LmConnection | LmMbUnit | null | undefined): LmMbUnitStateName { return NAMES[unitState(p)]; };
    reg.unitStepOk = unitStepOk;
    reg.checkInvariants = checkInvariants;
    reg.watchInvariants = watchInvariants;
    reg.illegalSteps = reg.illegalSteps || 0;
    reg.unitTo = unitTo;
    reg.unitSync = unitSync;
    reg.unitCan = unitCan;
    reg.stateDrift = stateDrift;
    reg.selectWhy = reg.selectWhy || '';
    reg.selectCount = reg.selectCount || 0;
    reg.selectPlayer = selectPlayer;
    reg.p1PlayInFlight = p1PlayInFlight;
    reg.switchRecoverable = switchRecoverable;
    reg.switchKind = switchKind;
    reg.noteP1Play = noteP1Play;
    reg.noteP1Focus = noteP1Focus;
    reg.clearP1Focus = clearP1Focus;
    reg.p1Pending = p1Pending;
    reg.settleP1Focus = settleP1Focus;
    reg.setMainHeld = setMainHeld;
    reg.mainHeldWhy = reg.mainHeldWhy || '';
    reg.setDeathMenuAt = setDeathMenuAt;
    /* #266 FX-MB-20: the rewrite of a registry kept from an older copy of this file (activeSlot as a plain
     * field) is gone: one version of this file runs on a page (play.html core bundle core-01 and its
     * fallback load the same file), and a second run of it keeps the registry with its getter */
})(lmMbPlayers);
window._lmCore_mb_players = true;
