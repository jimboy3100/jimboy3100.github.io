// @ts-check
/* fullmap-health.js — the Full Map health for the console and the HUD (window.lmFullMapHealth) and the
 * immediate reconnect of the spectators that gave up (window.lmFullMapRetry), moved unchanged from
 * LMexpress/engine/spect.js (#80). play.html loads it right after the unit factories
 * (engine/spect/factories.js: lmFullMapTilePlan), so it exists only once Spect, its static state and
 * the tile plan do.
 */

/** @returns {LmFullMapHealth} */
/* Full Map state per tile, for the console: lmFullMapHealth() counts the tiles per state
 * (Spect._lmTileStateNow: live / moving / calibrating / stalled / connecting / failed / refused /
 * captcha) and lists them; perTile ages are ms (-1: none yet). crowd / reason: the grid is held
 * closed (LM._lmSpecReconcile) by the player limit (LM._lmFullMapCrowdCheck), by Teams, by a replay
 * or Practice (no game server) or until the main border is known, so the planned tiles are not open.
 * Four different tests, counted and listed per tile (perTile connected / calibrated / covers /
 * contributes), each the predicate the code that uses it runs; they are not the same:
 * - connected: the socket is open (isSocketOpen).
 * - calibrated: border known and orientation VERIFIED (_lmFeedOk; nothing to verify on private
 *   servers).
 * - covering (perTile covers): the view stands for what is there (_lmCoverageOk, the settled
 *   viewport boxes' test and the first of the ghost cells' coverage tests): calibrated, socket
 *   open, a fresh server camera (a moving tile covers where it is) and a world update within
 *   LM_TILE_STALE_MS (3 s). The ghost cells also need it contributing and its world update near
 *   the ghost list's time (LM_GHOST_COV_SLACK / LM_GHOST_COV_MAX_AGE), not counted here.
 * - contributing (perTile contributes): the frame's hide step draws its cells and lets them hide
 *   other copies (ogario.v4.js lmSrcContributes, the very function lmMbFrameHide uses: lmSrcFeeds
 *   and not _lmMbStalled: world updates at most 400 ms behind the main socket's and at most 1 s
 *   old, and a whole world update on this socket: calibrated before the first one is not
 *   contributing). A covering tile may not contribute, and a contributing one may not cover (the frame
 *   does not test the camera); null when that function is not loaded.
 * The state counts are the tile lifecycle, not these tests: live = fresh, calibrated and arrived;
 * stalled = open with no fresh view for LM_TILE_STALE_MS (not the frame's 400 ms / 1 s stall).
 * missing = planned tiles with no spectator at all. */
window.lmFullMapHealth = function (): LmFullMapHealth {
    /* mono: the clock of the tiles' stamps and group (performance.now(), #125 NET-10); now: the
     * frame's (lmSrcContributes) */
    var plan = window.lmSpecMode === 'full' ? lmFullMapTilePlan() : null, now = Date.now(), mono = performance.now();
    var contrib = typeof lmSrcContributes === 'function' ? lmSrcContributes : null;
    /** @type {LmFullMapHealth} */
    var h: LmFullMapHealth = { planned: plan ? plan.tiles.length : 0, live: 0, moving: 0, calibrating: 0, stalled: 0, connecting: 0, failed: 0, refused: 0, captcha: 0,
        connected: 0, calibrated: 0, covering: 0, contributing: contrib ? 0 : null, missing: 0, crowd: false, brPending: false, reason: '', perTile: [] };
    var LM = window.legendmod;
    if (plan && LM && typeof LM._lmSpecLocal === 'function' && LM._lmSpecLocal()) h.reason = 'replay or Practice (no game server)';
    else if (plan && LM && typeof LM._lmFullMapModeOff === 'function' && LM._lmFullMapModeOff()) h.reason = 'Teams';
    /* A1: the grid held closed on a private server, the mode kept (LM._lmSpecReconcile) */
    else if (plan && LM && (!LM.integrity || LM.serverType === 'sigmally' || LM.serverType === 'senpa' ||
        LM.serverType === 'raga' || LM.serverType === 'deltio' || (window._lmIsRoomUrl && window._lmIsRoomUrl(LM.ws)))) h.reason = 'private server (opens again on agar.io)';
    else if (plan && LM && typeof LM._lmFullMapWaitRound === 'function' && LM._lmFullMapWaitRound()) {
        h.brPending = true;
        h.reason = 'waiting for the Battle Royale round to start';
    }
    else if (plan && LM && LM.integrity && LM._lmFullMapCrowd !== false) {
        h.crowd = LM._lmFullMapCrowd === true;
        h.reason = h.crowd ? 'more than ' + LM_FULLMAP_MAX_PLAYERS + ' players (opens again at ' + LM_FULLMAP_REOPEN_PLAYERS + ' or fewer)' : 'waiting for the player count';
    }
    else if (plan && LM && !LM.mapOffsetFixed) h.reason = 'waiting for the map border';
    var list = window.spects || [], /** @type {boolean[] | null} */ seen: boolean[] | null = plan ? [] : null;
    for (var i = 0; i < list.length; i++) {
        var s = list[i];
        if (!s || s.player || s.tile == null || typeof s._lmTileStateNow !== 'function') continue;
        var st = s._lmTileStateNow(mono), w = s._lmWorldAt || 0;
        if (typeof s._lmCovSync === 'function') s._lmCovSync(mono, st);
        var connected = s.isSocketOpen(), calibrated = !!s._lmFeedOk();
        var covers = typeof s._lmCoverageOk === 'function' && s._lmCoverageOk(mono);
        var contributes = contrib ? !!contrib(s, now) : null;
        h[st]++;
        if (connected) h.connected++;
        if (calibrated) h.calibrated++;
        if (covers) h.covering++;
        if (contributes) /** @type {number} contributes: lmSrcContributes is there, so 0 or more */ ((h.contributing) as number)++;
        if (seen && s.tile >= 0 && s.tile < h.planned) seen[s.tile] = true;
        h.perTile.push({ tile: s.tile, number: s.number, state: st, reason: s._lmTileReason || '', connected: connected, calibrated: calibrated,
            covers: covers, contributes: contributes, camAge: s._lmCamAt > 0 ? mono - s._lmCamAt : -1, worldAge: w > 0 ? mono - w : -1,
            /* GQ-R02: its last world update's wait in the tile queue (receive to applied, ms) */
            worldWait: w > 0 && s._lmWorldApplyAt >= w ? Math.round(s._lmWorldApplyAt - w) : -1,
            lossReason: s._lmCovLossReason || '',
            lossDurationMs: s._lmCovLostAt && s._lmCovLostAt > 0 ? Math.round(mono - s._lmCovLostAt) : (s._lmLastLossDurationMs || 0),
            losses: s._lmCovLosses || 0,
            ghostSkewMs: s._lmGhostSkew && s._lmGhostSkew.samples > 0 ? Math.round(s._lmGhostSkew.skewEma) : null,
            ghostJitterMs: s._lmGhostSkew && s._lmGhostSkew.samples > 0 ? Math.round(s._lmGhostSkew.jitterEma) : null,
            ghostReady: !!(s._lmGhostSkew && s._lmGhostSkew.ready) });
    }
    for (var t = 0; t < h.planned; t++) if (!/** @type {boolean[]} planned: a plan, so a list */ ((seen) as boolean[])[t]) h.missing++;
    h.perTile.sort(function (a, b) { return a.tile - b.tile; });
    /* the tiles' group health as the last tick round saw it (Spect._lmTileGroupNow): a correlated
     * delay holds and spaces the renewals; the states and tests above stay what they are. Not of
     * an old grid (_lmTileGroupScope, no scan) */
    Spect._lmTileGroupScope();
    var g = Spect._lmTileGroup;
    h.group = { age: g.at > 0 ? mono - g.at : -1, eligible: g.eligible, silent: g.silent, stalled: g.stalled, mainSilent: g.mainSilent, gap: g.gap,
        correlated: g.correlated, delayMs: g.since > 0 ? mono - g.since : 0, holdMs: g.holdAt > 0 ? Math.max(0, Spect.LM_TILE_GROUP_HOLD_MS - (mono - g.holdAt)) : 0 };
    return h;
};
/** @returns {number} */
/* Reconnects the spectators that gave up (8 failed reconnects) at once, without waiting for
 * their 3-minute retry (Spect.onclose): the Full Map tiles and the
 * in-game spectator (it held the in-game mode with nothing open), on the same objects: no new
 * spectator, no second socket. Refused (114) and captcha (85) ones wait for their mode off / on.
 * Returns how many were restarted. */
window.lmFullMapRetry = function (): number {
    var LM = window.legendmod, mode = window.lmSpecMode;
    if (!LM || (mode !== 'full' && mode !== 'ingame')) return 0;
    if (LM._lmSpecLocal() || LM.serverType === 'sigmally' ||
        LM.serverType === 'senpa' || LM.serverType === 'raga' || LM.serverType === 'deltio' ||
        (window._lmIsRoomUrl && window._lmIsRoomUrl(LM.ws)) ||
        !LM.isSocketOpen() || !LM._lmConnIs('live')) return 0;
    if (mode === 'full' && (LM._lmFullMapModeOff() || !LM.integrity ||
        (typeof LM._lmFullMapWaitRound === 'function' && LM._lmFullMapWaitRound()) ||
        LM._lmLbSeq !== (LM._connectSeq || 0) || LM._lmFullMapCrowd !== false ||
        !LM.mapOffsetFixed)) return 0;

    /* Keep the documented result: number of existing failed objects restarted.
     * Newly created missing slots are not included. */
    var list = window.spects || [], n = 0;
    for (var i = 0; i < list.length; i++) {
        var s = list[i];
        if (!s || s.player || s._lmFollow !== undefined || s._lmTileState !== 'failed' || s.socket ||
            (mode === 'full' ? s.tile == null : s.tile != null)) continue;
        s._reconnectAttempts = 0;
        /* A failed manual attempt also needs the existing slow recovery path.
         * connect/drop cleanup retires the previous timer even when connect throws. */
        if (s._lmRetryPassiveConnect('retry', true)) n++;
    }
    if (mode === 'full' && window.lmSpecMode === 'full' && LM._lmFullMapMissing()) {
        LM._lmSpecRetryAt = 0;
        LM._lmSpecRetryFailures = 0;
        LM._lmSpecReconcile();
    }
    return n;
};
