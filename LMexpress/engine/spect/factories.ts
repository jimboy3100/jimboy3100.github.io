// @ts-check
/* factories.js — the Spect factories: a multibox unit in the lowest free player slot (addBox) and
 * opened again there (Spect#rejoin, Quick Respawn's refresh; added here, not moved), the
 * in-game spectator (addSpectator) and a Full Map tile of the plan (addFullSpectator, with the plan
 * cache lmFullMapTilePlan / window.lmFullMapLastPlan it opens from), moved unchanged from
 * LMexpress/engine/spect.js (#80). play.html loads it right after spect.js and
 * engine/spect/mb-login.js: window.addBox, lmFullMapTilePlan and addFullSpectator, which callers test
 * before they open a unit or a tile (app-core, world-session), exist only once Spect and its static
 * state are complete.
 */

/** @returns {Spect | null} */
/* Opens one multibox unit (a playing connection) in the lowest free player slot and returns it;
 * null when Settings "Maximum Multibox players" is reached (lmMbCapacity, P1 and the slots taken
 * or being opened count, Full Map tiles never; checked before a slot is held or a socket made,
 * so a lower maximum closes no open player, it only refuses the next one; the same check as
 * application.mbAddPlayer, for direct callers), when six players are there or another one is
 * being made. Its number is the lowest free one (Spect._lmFreeNumber: Full Map tiles included), so callers take
 * unit.number from the object returned, never a guessed 1. The slot is held before the unit is
 * made and freed again when making it fails. */
function addBox(): Spect | null {
    /* no unit where its socket cannot play (Spect._lmNoUnitServer: a private room's single-use
     * ticket, a replay, Practice, Sigmally / Senpa): refused before a slot is held, the player is
     * told why (the server's own text for Sigmally / Senpa) */
    const noUnit = typeof Spect._lmNoUnitServer === 'function' ? Spect._lmNoUnitServer() : '';
    if (noUnit) {
        if (typeof toastr !== 'undefined') toastr.warning('<b>[' + lmT('game2.tag.multibox') + ']:</b> ' + lmT(noUnit === 'server' ? 'game2.spMbNoServer' : 'game2.spMbNoRoom'));
        return null;
    }
    const reg = typeof lmMbPlayers !== 'undefined' ? lmMbPlayers : null;
    if (reg && (reg._busy || (typeof lmMbCapacity === 'function' && reg.count() >= lmMbCapacity()))) {
        /* delt.io: at most 2 players (lmMbCapacity), told once per refusal (owner 2026-12-15) */
        if (!reg._busy && window.legendmod && window.legendmod.serverType === 'deltio') {
            console.warn('%c[delt.io]%c At most 2 players on delt.io servers: no other unit opened', 'color:#e44', 'color:inherit');
            if (typeof toastr !== 'undefined') toastr.warning('<b>[' + lmT('game2.tag.multibox') + ']:</b> ' + lmT('game2.deltioMaxPlayers'));
        }
        return null;
    }
    const r = reg ? reg.reserve() : null;
    if (reg && !r) return null;
    let spect: Spect | null = null;
    let attached = false;
    if (reg) reg._busy = true;
    try {
        /* MB-R10: the slot just held gets its own profile before the unit can spawn (ensureMbSlots,
         * the one allocator; an import, a load or the profile count may have left it none) */
        if (typeof application !== 'undefined' && application && typeof application.ensureMbSlots === 'function') {
            try { application.ensureMbSlots(); } catch (e) { }
        }
        spect = new Spect({ player: true, slotId: r ? r.slotId : 0, slotEpoch: r ? r.slotEpoch : 0 });
        lmSpects.add(spect);
        if (reg && !reg.attach(spect)) {
            /* a slot or source taken twice: never two units in one */
            return null;
        }
        attached = true;
    } finally {
        if (reg) reg._busy = false;
        if (!attached) {
            if (spect) {
                spect._lmRemoved = true;
                try { spect.closeConnection(); } catch (ce) { }
                try { lmSpects.remove(spect); } catch (re) { }
            }
            if (reg && r) reg.release(r.slotId, r.slotEpoch);
        }
    }
    if (!spect) return null;
    /* the one writer of multiBoxPlayerExists (mb-players.js, core bundle core-01: loaded before this file) */
    lmMbSyncExists();
    if (typeof lmMbPlayerEvent === 'function') lmMbPlayerEvent('playerAdded', spect);
    return spect;
}
window.addBox = addBox;

/** @returns {boolean} a new connection is being made */
/* A unit opened again in its slot (Spect#rejoin; here, beside addBox, as spect.js is at its size
 * limit): Quick Respawn's refresh of a unit while the main player lives (application.quickResp),
 * alive or dead (a unit the server holds as "anti", or a dead one with Background auto-respawn
 * off). A living unit's life ends first as at a lost socket (terminate 'disconnect': the focus it
 * held goes on, its held input ends; no death). connect() closes the old socket without its
 * onclose, gives the unit a new connection generation and drops the old socket's cells. The
 * request is respawn()'s without its early return for a living unit (explicit, the dead wait
 * lifted for this connection attempt only, _lmIdleReq): the new socket's hello or login answer
 * spawns it. The player in control keeps the focus; a unit that had it takes it back at its
 * spawn. Never closeConnection (that closes the unit for good). false, nothing done: no player,
 * removed or no longer in its slot (the lifecycle gate), or a server where units do not connect
 * (Spect._lmNoUnitServer). Set only when spect.js defined Spect before (the pages load it first):
 * this file alone defines without it. */
if (typeof Spect === 'function') Spect.prototype.rejoin = function (this: Spect): boolean {
    if (!this.player || Spect._lmNoUnitServer()) return false;
    var reg = typeof lmMbPlayers !== 'undefined' && lmMbPlayers;
    if (reg && typeof reg.unitCan === 'function' && !reg.unitCan(this, 'connect', reg.ST.CONNECTING)) return false;
    var focused = window.multiboxPlayerEnabled === this.number;
    if (this.active) this.terminate('disconnect');
    this._lmPendingSelAuth = null;
    this._reconnectAttempts = 0;
    this.connect();
    this._lmRespAuth = { origin: 'explicit', slotEpoch: this.slotEpoch, connectionGeneration: this.connectionGeneration, life: +this._lmLife || 0 };
    this._lmIdleReq = this.connectionGeneration;
    this._lmDeadIdle = false;
    if (focused) {
        this._lmWantFocusAt = lmMbWantNow();
        this._lmFocusOnSpawn = true;
    }
    this._lmUnitSync('respawn');
    return true;
};

/** the in-game spectator */
function addSpectator() {
    let spect = new Spect();
    lmSpects.add(spect);
}
window.addSpectator = addSpectator;

/** @returns {LmFullMapPlan | null} */
/* The Full Map plan (null: the map needs more than LM_FULLMAP_MAX views). Tiles are world
 * coordinates (lmRawToWorld): the full agar.io map is LM_WORLD_SIZE wide and high in them,
 * whatever the main connection's own scale (its border is 14073..14211 wide), so the plan never
 * changes and is made once (LM.addSpect asks for it on every border packet). */
function lmFullMapTilePlan(): LmFullMapPlan | null {
    if (window.lmFullMapLastPlan) return window.lmFullMapLastPlan;
    var view = lmServerViewSize(LM_SPECT_FREE_SCALE);
    var plan = lmFullMapPlan(LM_WORLD_SIZE, LM_WORLD_SIZE, view[0], view[1], LM_FULLMAP_MAX);
    if (plan) window.lmFullMapLastPlan = plan;
    return plan;
}

/** @param {number} index @returns {Spect | null} */
/*
 * Opens Full Map tile `index` of the plan: one free spectator held on that tile. Which tiles open,
 * and when, is decided by LM._lmSpecReconcile (ogario.v4.js): only from the validated main border
 * (mapOffsetFixed), only the planned tiles that have no spectator yet. It used a fixed 2400 / 1000
 * start, 1024 x 600 x 4.95 steps that only touched (no overlap) and left the grid off centre.
 */
function addFullSpectator(index: number): Spect | null {
    var plan = lmFullMapTilePlan(), t = plan && plan.tiles[index];
    if (!t) return null;
    /* OP-R09: the first tile of a grid (none open) starts a new grid (Spect._lmGridEpoch); a tile
     * opened beside open ones (a missing index) is of the same grid */
    if (!spects.some(function (s) { return s && !s.player && s.tile != null && !s.closedByUser; })) Spect._lmGridEpoch++;
    var spect = new Spect({ staticX: t.x, staticY: t.y, tile: t.index });
    lmSpects.add(spect);
    return spect;
}

/** @param {string} key @param {number} idx @param {number} x @param {number} y @returns {Spect} */
/* Opens follow view idx of the player key (#137 gap 2): a free spectator held on x, y (canonical
 * world coordinates) as a Full Map tile is held on its tile (staticX / staticY, _lmTileTick), with no
 * tile index: no Full Map slot, grid or health counts it. Its owner, LM._lmFollowSync
 * (spectator/spect-controller.js), decides when it opens, where it goes and when it closes. */
function addFollowSpectator(key: string, idx: number, x: number, y: number): Spect {
    var spect = new Spect({ staticX: x, staticY: y });
    spect._lmFollow = { key: key, idx: idx };
    lmSpects.add(spect);
    return spect;
}
