// @ts-check
/* frame-step.js: the world frame step, the part of every frame that draws nothing (PERF-R1).
 * drawRender.renderFrame (engine/core/render/render-frame.js) calls lmWorldFrameStep once at the
 * start of each frame and then only draws. The phases, in this order (each one reads what the
 * one before it wrote):
 *   move:    the background-tab recovery (snap the cells and the camera) and the cell moves;
 *            (LMEvents 'gameModeChange' is no phase: its writer lmSetGameMode, world-state.js,
 *            sends it when the mode changes, EV-10a);
 *   camera:  the camera (drawRender.setView) and this frame's view box (LM.camMin/Max), right
 *            after the camera moved: compareCells culls by it (judged against the last frame's
 *            view, the cells at the new place had no opponent colour or split ring for a frame
 *            after a camera jump);
 *   cursor:  LM.getCursorPosition;
 *   sort:    LM.sortCells;
 *   hide:    the multibox hide step (lmMbFrameHide): which copy of a cell seen by several
 *            connections is drawn, before the opponent colours, rings and ranges look at the
 *            cells (they skip the hidden ones);
 *   dl:      Dying Light on or off for this frame's skins and background (lmDlSync);
 *   compare: the opponent colours and rings (LM.compareCells);
 *   chat:    the chat lookup of the bubbles (lmWorldChatLookup).
 * While clientProfiler collects (its HUD or developer mode, or a role timing capture: netOn, also one
 * started by hand, #225 PROF-08), each phase's time goes to clientProfiler.recordPhase and the whole
 * step's to recordStep; off, no clock is read.
 * The file's globals are its two functions (the renderer calls them by name) and its flag.
 */
/**
 * The world frame step of the frame at now (Date.now()).
 * @param {number} now
 * @param {ArrayLike<LmCell | null | undefined>} cells LM.cells, the world's cells (handed in typed:
 *   LmConnection does not declare its cells yet)
 * @param {LmFrameView} view the renderer (drawRender): its camera and its chat lookup
 * @param {string | null} myNick the nick field's value this frame (the renderer reads the page)
 * @param {number} [frameAt] the frame's time (performance.now clock: the requestAnimationFrame
 *   timestamp, else renderFrame's renderStarted; drawRender._lmFrameClock) for the camera glide
 *   (setView); absent: setView reads the clock
 * @param {number} [moveAt] the time the cells move to (moveCell: LM._lmMoveT; the same timestamp on
 *   the Date.now() clock, never past now); absent or later than now: now
 * @param {number} [typingAt] last local input event, only while the chat draft has focus
 * @returns {void}
 */
function lmWorldFrameStep(now: number, cells: ArrayLike<LmCell | null | undefined>, view: LmFrameView, myNick: string | null, frameAt?: number, moveAt?: number, typingAt?: number): void {
    var LM = window.legendmod, i, cell;
    /* the phases are timed while a role timing capture runs (netOn: also one started by hand with the HUD and the
     * developer mode off, #225 PROF-08) or while the profiler HUD's collection is on */
    var cp = window.clientProfiler, prof: LmClientProfiler | null = null;
    /* the profiler is a diagnostic observer: its failure never stops the step (#256 RC-04,
     * lmWorldStepPhase); a throwing check leaves this frame untimed */
    try { prof = cp && (cp.netOn || cp.isEnabled()) ? cp : null; } catch (e) { prof = null; }
    var t0 = prof ? performance.now() : 0, t = t0;
    /* Background-tab recovery: if >1s since last rendered frame (separate from packet arrival LM.time),
     * snap live cells cleanly to their finite targets (and sync start state so moveCell does not
     * interpolate back from the pre-stall origin while preserving authoritative updateTime). */
    var stalled = !!LM._lmRenderAt && (now - LM._lmRenderAt) > 1000;
    if (stalled) {
        for (i = 0; i < cells.length; i++) {
            cell = cells[i];
            if (!cell || cell.removed) continue;
            if (Number.isFinite(cell.targetX) && Number.isFinite(cell.targetY) && Number.isFinite(cell.targetSize)) {
                cell.startX = cell.x = cell.targetX;
                cell.startY = cell.y = cell.targetY;
                cell.startSize = cell.size = cell.targetSize;
                cell.time = now;
            }
        }
        /* The camera is snapped too (no glide from the old place), by setView below onto this
         * frame's own target: LM.viewX/Y is that target only while it follows the server's view.
         * Snapped to viewX, World Spectate (its mouse pan is added to viewX) jumped back to the
         * unpanned centre and took ~2 s to glide back to where the player had panned (#233 DLM-09). */
    }
    LM._lmRenderAt = now;
    /* No duplicate-id pass over LM.cells here: each id is listed once by
     * construction. A cell is listed only when it is created for an id that
     * indexedCells does not have (main and unit packet handlers), and every removal
     * or reset takes a cell out of both. The pass went over the whole world (a Map entry per
     * cell) after every packet once it held 2500 cells, and found nothing.
     * Test developers/tests/cellindex.js. */
    /* LM.time stays the wall clock (the packets' stamps are never later: ages, matching, chat);
     * the cells are moved to moveAt (the display refresh's time, for even steps) */
    LM.time = now;
    LM._lmMoveT = moveAt !== undefined && moveAt <= now ? moveAt : now;
    for (i = 0; i < cells.length; i++) {
        cell = cells[i];
        if (!cell) continue;
        cell.moveCell();
    }
    if (prof && (t = lmWorldStepPhase(prof, 'move', t)) < 0) prof = null;
    view.setView(frameAt, stalled);
    var invScale = 1.0 / (view.scale || 1);
    /* #253 ROOT-A09-07: the visible box (screen*) and the processing box (cam*) start equal; calMinMax grows only
     * the processing box by the server views */
    LM.camMinX = LM.screenMinX = view.camX - view.canvasWidth * 0.5 * invScale;
    LM.camMinY = LM.screenMinY = view.camY - view.canvasHeight * 0.5 * invScale;
    LM.camMaxX = LM.screenMaxX = view.camX + view.canvasWidth * 0.5 * invScale;
    LM.camMaxY = LM.screenMaxY = view.camY + view.canvasHeight * 0.5 * invScale;
    if (prof && (t = lmWorldStepPhase(prof, 'camera', t)) < 0) prof = null;
    LM.getCursorPosition();
    if (prof && (t = lmWorldStepPhase(prof, 'cursor', t)) < 0) prof = null;
    LM.sortCells();
    if (prof && (t = lmWorldStepPhase(prof, 'sort', t)) < 0) prof = null;
    lmMbFrameHide();
    if (prof && (t = lmWorldStepPhase(prof, 'hide', t)) < 0) prof = null;
    lmDlSync();
    if (prof && (t = lmWorldStepPhase(prof, 'dl', t)) < 0) prof = null;
    LM.compareCells();
    if (prof && (t = lmWorldStepPhase(prof, 'compare', t)) < 0) prof = null;
    lmWorldChatFrame(view, cells, now, myNick, typingAt || 0);
    if (prof && (t = lmWorldStepPhase(prof, 'chat', t)) >= 0) {
        try { prof.recordStep(t - t0); } catch (e) { /* diagnostic only (#256 RC-04) */ }
    }
}
/* The chat phase: what the bubbles show this frame (view._chatLookup, nick -> line, and view._chatAnchors, nick ->
 * the cell that carries it; both renderers read them). Presentation only: it reads the chat histories, Streamer Mode
 * (ui/mini-scripts.js), the speech and typing marks and Legend Voice's speakers, and writes nothing of the world. It
 * runs after the world step's own phases and a failure of one of these optional owners never stops the frame: the
 * maps are left empty (no bubble from a half-built map) and the frame is drawn (#253 A1-04 / ROOT-A14-11, LM-R01).
 * The speech and the typing mark share one look for the own cell that carries them (#253 A4-R05: two scans before). */
/**
 * @param {LmFrameView} view
 * @param {ArrayLike<LmCell | null | undefined>} cells
 * @param {number} now
 * @param {string | null} myNick
 * @param {number} typingAt
 * @returns {void}
 */
/* World-rendered chat suppression (bubbles, typing dots, voice/speaker marks): Streamer Mode
 * and Replay Cinematic's Hide Chat mask suppress world chat without mutating saved preferences or
 * replay history; ordinary Hide Chat only hides HUD chat panels and popups. */
function lmWorldChatSuppressed(): boolean {
    var streamer = window.LM && window.LM.ui && window.LM.ui.streamer;
    if (streamer && streamer.isActive()) return true;
    var cine = window.LMReplayStudio && window.LMReplayStudio.cine;
    if (cine && typeof cine.isHideChatActive === 'function' && cine.isHideChatActive()) return true;
    return typeof lmSettingOverrideOwner === 'function' && lmSettingOverrideOwner('hideChat') === 'replayCinematic';
}
function lmWorldChatFrame(view: LmFrameView, cells: ArrayLike<LmCell | null | undefined>, now: number, myNick: string | null, typingAt: number): void {
    var chatMap = view._chatLookup || (view._chatLookup = new Map());
    var chatAnchors = view._chatAnchors || (view._chatAnchors = new Map());
    try {
        if (lmWorldChatSuppressed()) {
            chatMap.clear();
            chatAnchors.clear();
            return;
        }
        lmWorldChatLookup(chatMap, now, myNick);
        lmWorldChatAnchors(chatMap, chatAnchors, cells);
        var own = lmWorldVoiceIndicator(chatMap, chatAnchors, cells, now);
        lmWorldTypingIndicator(chatMap, chatAnchors, cells, now, typingAt, own);
        lmWorldRemoteVoiceIndicator(chatMap, chatAnchors, cells, now);
    } catch (e) {
        chatMap.clear();
        chatAnchors.clear();
        if (!lmWorldChatFrame._lmWarned) {
            lmWorldChatFrame._lmWarned = true;
            console.warn('[LM] chat bubbles left out of the frame:', e);
        }
    }
}
/* one warning per page for a failing chat phase (the frame runs 60 times a second) */
lmWorldChatFrame._lmWarned = false;
/* One phase of the step timed by the profiler (clientProfiler.recordPhase): its end, the next phase's
 * start; -1 when the diagnostic call threw. The caller then stops timing this step, and the world step
 * (moves, camera, sort, hide, compare, chat) runs on as with the profiler off (#256 RC-04, #253 A4-R01:
 * an optional observer must never interrupt the game's frame). */
/**
 * @param {LmClientProfiler} prof
 * @param {LmFramePhase} name
 * @param {number} t the phase's start (performance.now())
 * @returns {number}
 */
function lmWorldStepPhase(prof: LmClientProfiler, name: LmFramePhase, t: number): number {
    try {
        var end = prof.recordPhase(name, t);
        return typeof end === 'number' && end >= 0 ? end : -1;
    } catch (e) {
        return -1;
    }
}
/* The chat lookup of the frame at now: nick -> its newest chat or command line of the last 15 s,
 * with the message filters. The bubbles (cell.lmChatLine, canUseWebGLScene) are its only readers
 * and both need showChat: no scan without it. The histories are in arrival order (Date.now
 * stamps), so the newest-first scans stop at the first line past the 15 s. myNick: the nick
 * field's value, read each frame (it is also set without input/change events: profile arrows,
 * auto-join, chat links, and a cached copy then showed your own bubble with "show my own chat" off). */
/**
 * @param {LmFrameView['_chatLookup']} map emptied, then filled
 * @param {number} now
 * @param {string | null} myNick
 * @returns {void}
 */
function lmWorldChatLookup(map: LmFrameView['_chatLookup'], now: number, myNick: string | null): void {
    map.clear();
    /* #270 CHAT-03 / #292 CFG-02: Disable chat and world chat privacy masks clear bubbles (history stays) */
    if (!defaultmapsettings.showChat || defaultmapsettings.disableChat || (typeof lmWorldChatSuppressed === 'function' && lmWorldChatSuppressed())) return;
    var app = window.application;
    var lastSentNick = app.lastSentNick;
    var showOwn = defaultmapsettings.showChatMyOwn;
    /* #270 CHAT-04: a line whose sender is known by id (senderKnown: a relay player id, or a line this client sent) is
     * our own only by that id (ownCellChat), so another player with our nick keeps his bubble with Show my own chat
     * off; a line without a sender id (server chat, a replay) still goes by the nick */
    var ch = app.chatHistory, i, line;
    for (i = ch.length - 1; i >= 0; i--) {
        line = ch[i];
        if (!(now - line.time < 15000)) break;
        if (line.nick && !line.noBubble && !map.has(line.nick)) {
            var msg = line.message;
            if (msg && !msg.includes('emoticon') && !msg.includes('<img src') &&
                !msg.includes('DosAttack') && !msg.includes('DosFight') &&
                !msg.includes('DosRun') && !msg.includes('https://agar.io/sip=151.80.91.73:1511') &&
                /* a Script command line (chat-commands.js), taken out of the chat by chat-embeds.js */
                !msg.includes('Legend.Mod&?player=')) {
                if (showOwn || !(line.senderKnown === true ? line.ownCellChat === true : (line.nick === myNick || line.nick === lastSentNick))) {
                    map.set(line.nick, line);
                }
            }
        }
    }
    var cmd = app.commandHistory;
    for (i = cmd.length - 1; i >= 0; i--) {
        line = cmd[i];
        if (!(now - line.time < 15000)) break;
        /* noBubble: a command with markup (an emoticon picture; displayChatMessage) */
        if (line.nick && !line.noBubble) {
            if (showOwn || !(line.senderKnown === true ? line.ownCellChat === true : (line.nick === myNick || line.nick === lastSentNick))) {
                var existing = map.get(line.nick);
                if (!existing || line.time > existing.time) {
                    map.set(line.nick, line);
                }
            }
        }
    }
}
/* Only deduplicate a line whose sender is known to be this client. Remote
 * chat packets do not identify their individual cells. Never group distinct
 * players by a nickname, colour, mass or proximity alone.
 * The current main-life IDs and live multibox ownership are authoritative.
 * If several local units share a nick, the relay ID alone cannot distinguish
 * them: retain the previous rendering for that ambiguous line. */
function lmWorldChatAnchors(map: LmFrameView['_chatLookup'], anchors: Map<string, LmCell | null>,
    cells: ArrayLike<LmCell | null | undefined>): void {
    anchors.clear();
    for (var [nick, line] of map) {
        if (line['ownCellChat'] === true) anchors.set(nick, null);
    }
    if (!anchors.size) return;
    var lm = window.legendmod;
    /* one Map and one Set for every frame (emptied after use: no cell or owner kept between frames) */
    var owners = lmWorldChatAnchors._lmOwners || (lmWorldChatAnchors._lmOwners = new Map<string, LmMbUnit | LmConnection>());
    var ambiguous = lmWorldChatAnchors._lmAmbiguous || (lmWorldChatAnchors._lmAmbiguous = new Set<string>());
    if (owners.size) owners.clear();
    if (ambiguous.size) ambiguous.clear();
    try {
        for (var i = 0; i < cells.length; i++) {
            var c = cells[i];
            if (!c || c.removed || c.isFood || c.isVirus || c.isEjected || !anchors.has(c.targetNick)) continue;
            var owner = lmWorldChatCellOwner(c, lm);
            if (!owner) continue;
            var previousOwner = owners.get(c.targetNick);
            if (previousOwner && previousOwner !== owner) {
                ambiguous.add(c.targetNick);
                continue;
            }
            owners.set(c.targetNick, owner);
            if (c.invisible === true || c._lmDrawNoText || !(c.size > 40) || !c.isInView()) continue;
            var best = anchors.get(c.targetNick);
            if (lmWorldChatBetterAnchor(c, best, lm)) anchors.set(c.targetNick, c);
        }
        for (var name of ambiguous) anchors.delete(name);
    } finally {
        if (owners.size) owners.clear();
        if (ambiguous.size) ambiguous.clear();
    }
}
/* the reused collections of lmWorldChatAnchors (made at its first use) */
lmWorldChatAnchors._lmOwners = null as Map<string, LmMbUnit | LmConnection> | null;
lmWorldChatAnchors._lmAmbiguous = null as Set<string> | null;
function lmWorldChatCellOwner(c: LmCell, lm: LmConnection): LmMbUnit | LmConnection | null {
    if (c.isPlayerCell && (lm._playerCellIDSet ? lm._playerCellIDSet.has(c.id) :
        lm.playerCellIDs && lm.playerCellIDs.indexOf(c.id) !== -1)) return lm;
    if (_lmMbOwnLive(c)) return c._lmOwner;
    if (_lmMbOwnLive(c._lmOwnProxy)) return c._lmOwnProxy!._lmOwner;
    return null;
}
function lmWorldChatBetterAnchor(c: LmCell, best: LmCell | null | undefined, lm: LmConnection): boolean {
    // Prefer a centre on screen (the visible box, not the processing box calMinMax grows: #253 ROOT-A09-07), then the largest visible piece.
    if (!best) return true;
    var centered = c.x >= lm.screenMinX && c.x <= lm.screenMaxX && c.y >= lm.screenMinY && c.y <= lm.screenMaxY;
    var bestCentered = best.x >= lm.screenMinX && best.x <= lm.screenMaxX && best.y >= lm.screenMinY && best.y <= lm.screenMaxY;
    return (centered && !bestCentered) || (centered === bestCentered &&
        (c.size > best.size || (c.size === best.size && c.id < best.id)));
}
/* Speech-to-text only. The external voice room exposes no speaking identity.
 * No relay traffic, history entry, recording or remote inference. A real chat
 * line takes precedence. Anchor to the controlled unit, not to its nickname.
 * The frame maps are rebuilt normally, so stopping speech removes the mark.
 * Returns the own cell it looked up (lmWorldChatActivityAnchor; null: none), undefined when it did not look:
 * the typing mark of the same frame takes it instead of a second scan (#253 A4-R05). */
function lmWorldVoiceIndicator(map: LmFrameView['_chatLookup'], anchors: Map<string, LmCell | null>,
    cells: ArrayLike<LmCell | null | undefined>, now: number): LmCell | null | undefined {
    if (!defaultmapsettings.showChat || defaultmapsettings.disableChat || !defaultmapsettings.showChatMyOwn || !window.voiceStarted ||
        (typeof lmWorldChatSuppressed === 'function' && lmWorldChatSuppressed()) || window._lmReplayQuiet || (typeof window.lmReplayActive === 'function' && window.lmReplayActive())) return undefined;
    var voice = window.LM && window.LM.voice;
    var since = voice && voice.speakingSince;
    // Fail closed after a lost terminal event or a backwards wall-clock change.
    if (!since || now < since || now - since >= 60000) return undefined;
    var best = lmWorldChatActivityAnchor(cells);
    if (!best || map.has(best.targetNick)) return best;
    map.set(best.targetNick, { time: since, message: '\u{1F3A4}', voiceActivity: true });
    anchors.set(best.targetNick, best);
    return best;
}
/* Called by the renderer only while recent input exists. Focus, visibility and
 * the actual input value also cover programmatic clearing and hiding. */
function _lmChatDraftFocused(doc: Document): boolean {
    var el = doc.activeElement as HTMLInputElement | null;
    return defaultmapsettings.showChat && defaultmapsettings.showChatMyOwn && !doc.hidden && doc.hasFocus() &&
        !!el && el.id === 'message' && typeof el.value === 'string' &&
        !!el.value.trim() && el.getClientRects().length > 0;
}
/* found: the own cell the speech mark of this frame already looked up (undefined: look it up here) */
function lmWorldTypingIndicator(map: LmFrameView['_chatLookup'], anchors: Map<string, LmCell | null>,
    cells: ArrayLike<LmCell | null | undefined>, now: number, since: number, found?: LmCell | null): void {
    if (!since || now < since || now - since >= 3000 ||
        !defaultmapsettings.showChat || defaultmapsettings.disableChat || !defaultmapsettings.showChatMyOwn ||
        (typeof lmWorldChatSuppressed === 'function' && lmWorldChatSuppressed()) || window._lmReplayQuiet || (typeof window.lmReplayActive === 'function' && window.lmReplayActive())) return;
    var best = found !== undefined ? found : lmWorldChatActivityAnchor(cells);
    // Never replace an actual message or an already selected speech marker.
    if (!best || map.has(best.targetNick)) return;
    map.set(best.targetNick, { time: since, message: '\u2026', typingActivity: true });
    anchors.set(best.targetNick, best);
}
/* Legend Voice, show who is speaking: a speaker with 1, 2 or 3 sound waves on a teammate who is speaking
 * now (#262). voice-room.js publishes the speaking nicks with the waves of their own last sample of the
 * received audio level (never speech content), without muted, chat-muted or deafened peers and without
 * nicks repeated in the voice room. A remote cell has no player id: the speaker goes on a cell only while
 * exactly one cell of the world carries that nick and it is none of this client's own (main or multibox)
 * cells; otherwise no cell gets it (the team list may still show it). With a chat line or the typing
 * dots of that nick it goes before them on the same line (a frame copy: the history line is not
 * changed); a local speech marker keeps precedence. A list not published for 2 s (voice off, a stopped
 * poll) or a speaker sample older than 1.5 s shows nothing. Never in Replay. */
function lmWorldRemoteVoiceIndicator(map: LmFrameView['_chatLookup'], anchors: Map<string, LmCell | null>,
    cells: ArrayLike<LmCell | null | undefined>, now: number): void {
    if (!defaultmapsettings.showChat || defaultmapsettings.disableChat || defaultmapsettings.voiceShowSpeaking === false ||
        (typeof lmWorldChatSuppressed === 'function' && lmWorldChatSuppressed()) || window._lmReplayQuiet || (typeof window.lmReplayActive === 'function' && window.lmReplayActive())) return;
    var voice = window.LM && window.LM.voice;
    var list = voice && voice.remoteSpeakers;
    var at = (voice && voice.remoteSpeakersAt) || 0;
    if (!list || !list.length || now < at || now - at >= 2000) return;
    // false: wanted, no cell yet; a cell: the only one so far; null: ambiguous or own.
    // One Map for every frame, emptied after use (no cell kept between frames).
    var match = lmWorldRemoteVoiceIndicator._lmMatch || (lmWorldRemoteVoiceIndicator._lmMatch = new Map<string, LmCell | null | false>());
    if (match.size) match.clear();
    try {
        for (var s = 0; s < list.length; s++) {
            var nick = list[s]!.nick, held = map.get(nick);
            if (nick && lmWorldVoiceWaves(list[s]!, now) && !(held && held['voiceActivity'] === true)) match.set(nick, false);
        }
        if (!match.size) return;
        var lm = window.legendmod;
        for (var i = 0; i < cells.length; i++) {
            var c = cells[i];
            if (!c || c.removed || c.isFood || c.isVirus || c.isEjected || !c.targetNick) continue;
            var prev = match.get(c.targetNick);
            if (prev === undefined || prev === null) continue;
            match.set(c.targetNick, prev === false && !lmWorldChatCellOwner(c, lm) ? c : null);
        }
        for (var k = 0; k < list.length; k++) {
            var sp = list[k]!;
            var cell = match.get(sp.nick);
            if (!cell || cell.invisible === true || cell._lmDrawNoText || !(cell.size > 40) || !cell.isInView()) continue;
            var anchor = anchors.get(sp.nick);
            if (anchor !== undefined && anchor !== cell) continue;
            var line = map.get(sp.nick);
            map.set(sp.nick, line ? Object.assign({}, line, { voiceLevel: lmWorldVoiceWaves(sp, now) })
                : { time: Math.min(sp.since, now), message: '\u{1F50A}', voiceActivity: true, voiceLevel: lmWorldVoiceWaves(sp, now) });
            anchors.set(sp.nick, cell);
        }
        /* emptied by key: Map.clear would make a new table every frame */
        for (var e = 0; e < list.length; e++) match.delete(list[e]!.nick);
    } finally {
        /* Normal keyed retirement above keeps the table; exceptional exits may retain entries. */
        if (match.size) match.clear();
    }
}
/* the reused nick -> cell Map of lmWorldRemoteVoiceIndicator (made at its first use) */
lmWorldRemoteVoiceIndicator._lmMatch = null as Map<string, LmCell | null | false> | null;
/* #262: the sound waves (1-3) of a published speaker at now; 0 (nothing shown) for a sample that is
 * missing, invalid, from the future or older than 1.5 s */
function lmWorldVoiceWaves(sp: { level?: number; at?: number }, now: number): number {
    var w = sp.level, t = sp.at;
    return typeof w === 'number' && (w === 1 || w === 2 || w === 3) && typeof t === 'number' &&
        now >= t && now - t < 1500 ? w : 0;
}
function lmWorldChatActivityAnchor(cells: ArrayLike<LmCell | null | undefined>): LmCell | null {
    var lm = window.legendmod;
    var owner = window.multiboxPlayerEnabled ? getActiveSpect(window.multiboxPlayerEnabled) : lm;
    if (!owner || (owner !== lm && !lmMbUnitValid(owner))) return null;
    var best: LmCell | null = null;
    for (var i = 0; i < cells.length; i++) {
        var c = cells[i];
        if (!c || c.removed || c.isFood || c.isVirus || c.isEjected || c.invisible === true ||
            c._lmDrawNoText || !(c.size > 40) || !c.targetNick || !c.isInView() ||
            lmWorldChatCellOwner(c, lm) !== owner) continue;
        if (lmWorldChatBetterAnchor(c, best, lm)) best = c;
    }
    return best;
}
window._lmCore_world_frame_step = true;
