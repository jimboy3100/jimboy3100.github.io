// @ts-check
/* replay-recorder.js — The replay recorder's packet budget and samples: the memory budget of the
 * recordings (lmRec*, window._lmRecBudgetCheck / _lmRecKeepLatest), the Replay Studio samples recorded
 * next to the packets (window._lmRecM / _lmRecEv / _lmRecCur / _lmRecSample) and the Dying Light
 * timeline (window._lmRecDl). Split unchanged out of boot/runtime-globals.js and loaded just after it:
 * the packet recording branch (world/ws-replay.js, ws-actions.js, packet-dispatcher.js,
 * agar-world-updates.js) calls these at packet time, and its LMEvents / visibilitychange listeners are
 * registered at load.
 */
/* Replay Studio data recorded next to the packets (LMexpress/modules/replaystudio.js reads it):
 * the time of every packet (ms since the recording started) and a few cheap samples: mass,
 * cells and leaderboard place (4/s, while playing), the cursor (at most 10/s, while playing),
 * own deaths, spawns, kills, virus pops and splits. It lives on the recording's packet array
 * as ._lm, so it is freed together with it. Nothing is kept during a replay or on connections
 * that are not recorded (_lmRecLive is set per connection by its owner, ws-replay.js lmSetRecLive). */
window._lmRecM = function () {
    if (!window._lmRecLive) return null;
    var a = window.RecordedProtocol[String(window.temporaryRecordedProtocol)]; /* String: the key the index made (null: 'null') */
    /* the same limits as the packets (lmRecRoom), so the timeline ends where the packets end */
    return a && a._lm && lmRecRoom(window.catholicCalculator, window._lmRecSlotBytes, window._lmRecFull) ? a._lm : null;
};
/* Replay memory. Every game is recorded, and only the latest game's recording stays in memory:
 * when a new recording becomes a game (window._lmRecKeepLatest) the older ones are freed, except
 * a replay that is playing and one being saved. One recording stops at 90000 packets or 100 MiB,
 * and at a budget that depends on the device (lmRecByteBudget), counted with the kept ones: when
 * it is used up the others are freed (the playing and saving ones stay), then the current
 * recording stops like at 100 MiB. Only memory is freed: the Replay Studio library (IndexedDB)
 * and saved .lm files are not touched. Both checks are called from the packet recording branch. */
var LM_REC_PKT_OVERHEAD = 64; /* the DataView, its ArrayBuffer object and the time slot of a packet */
/**
 * @param {number} count packets recorded
 * @param {number | undefined} bytes their bytes (window._lmRecSlotBytes, unset at first)
 * @param {boolean | undefined} full the budget stopped the recording (window._lmRecFull)
 * @returns {boolean}
 */
function lmRecRoom(count: number, bytes: number | undefined, full: boolean | undefined): boolean {
    return count < 90000 && (bytes || 0) < 104857600 && !full;
}
/**
 * @param {number} deviceMemory GB (navigator.deviceMemory; not a number > 0: unknown)
 * @param {boolean} mobile
 * @returns {number} bytes
 */
function lmRecByteBudget(deviceMemory: number, mobile: boolean): number {
    var mb = deviceMemory > 0 ? Math.max(64, Math.min(mobile ? 160 : 320, deviceMemory * 48)) : (mobile ? 150 : 300);
    return mb * 1048576;
}
/* memory one packet keeps alive: a view over part of a bigger buffer keeps all of it (live
 * packets are views over their own WebSocket buffer, so this is their length) */
/** @param {ArrayBufferView | null | undefined} d @returns {number} */
function lmRecPacketBytes(d: ArrayBufferView | null | undefined): number {
    if (!d) return 0;
    var n = d.byteLength || 0, b = d.buffer && d.buffer.byteLength;
    return b > n ? b : n;
}
/* size of a kept recording, cached on the array until its length changes */
/** @param {LmRecording | null | undefined} a @returns {number} */
function lmRecArrBytes(a: LmRecording | null | undefined): number {
    if (!a || !a.length) return 0;
    if (a._lmBytesN === a.length) return /** @type {number} */ ((a._lmBytes) as number); /* set with _lmBytesN */
    var n = 0;
    for (var i = 0; i < a.length; i++) n += lmRecPacketBytes(a[i]) + LM_REC_PKT_OVERHEAD;
    a._lmBytes = n;
    a._lmBytesN = a.length;
    return n;
}
/* entries: the other kept recordings, oldest first, { key, bytes, keep }; cur: bytes of the one
 * being recorded. Returns the keys to free (oldest first, never keep ones) and whether the
 * current recording still does not fit and has to stop. */
/**
 * @param {{ key: string, bytes: number, keep: boolean }[]} entries
 * @param {number} cur
 * @param {number} budget
 * @returns {{ evict: string[], stop: boolean, total: number }}
 */
function lmRecBudgetPlan(entries: { key: string, bytes: number, keep: boolean }[], cur: number, budget: number): { evict: string[], stop: boolean, total: number } {
    var total = cur, /** @type {string[]} */ evict: string[] = [], i;
    for (i = 0; i < entries.length; i++) total += entries[i].bytes || 0;
    for (i = 0; i < entries.length && total > budget; i++) {
        if (entries[i].keep) continue;
        evict.push(entries[i].key);
        total -= entries[i].bytes || 0;
    }
    return { evict: evict, stop: total > budget, total: total };
}
/* All recording-removal paths share the same ownership rule. Only the
 * connection replacement path may release its previous (short) live slot. */
/** @param {string} key @param {boolean} [releasePrevious] */
function lmRecCanEvict(key: string, releasePrevious?: boolean) {
    var a = window.RecordedProtocol && window.RecordedProtocol[key];
    return (releasePrevious === true || key !== window.temporaryRecordedProtocol) &&
        key !== (window.legendmod && window.legendmod.playingReplayServer) && !(a && a._lmSaving);
}
/** @param {string} key @param {boolean} [releasePrevious] @returns {boolean} */
function lmRecDrop(key: string, releasePrevious?: boolean): boolean {
    var list = window.RecordedProtocolArenas, rp = window.RecordedProtocol;
    if (!Array.isArray(list) || !rp || !lmRecCanEvict(key, releasePrevious)) return false;
    var idx = list.indexOf(key);
    if (idx !== -1) list.splice(idx, 1);
    delete rp[key];
    if (window.RecordedArenasSpecifications) delete window.RecordedArenasSpecifications[key];
    var studio = window.LMReplayStudio;
    if (studio && typeof studio.recordingEvicted === 'function') {
        try { studio.recordingEvicted(key); } catch (e) { console.warn('[Replays] Eviction notification failed', e); }
    }
    return true;
}
/* called every MiB of recorded packets from the 11th packet of a recording on (first right after
 * window._lmRecKeepLatest: a connection of 10 packets or fewer never frees the last game) */
window._lmRecBudgetCheck = function () {
    var list = window.RecordedProtocolArenas, rp = window.RecordedProtocol, cur = window.temporaryRecordedProtocol;
    if (!Array.isArray(list) || !rp) return;
    /* deviceMemory: undefined outside Chromium, which lmRecByteBudget's > 0 test turns into "unknown" */
    if (!window._lmRecBudget) window._lmRecBudget = lmRecByteBudget(/** @type {number} */ ((navigator.deviceMemory) as number), typeof isMobile !== 'undefined' && isMobile);
    var entries = [];
    for (var i = 0; i < list.length; i++) {
        var k = list[i], a = rp[k];
        if (k === cur) continue;
        entries.push({ key: k, bytes: lmRecArrBytes(a), keep: !lmRecCanEvict(k) });
    }
    var plan = lmRecBudgetPlan(entries, (window._lmRecSlotBytes || 0) + window.catholicCalculator * LM_REC_PKT_OVERHEAD, window._lmRecBudget);
    for (i = 0; i < plan.evict.length; i++) lmRecDrop(plan.evict[i]);
    if (plan.evict.length) console.info('[Replays] Memory budget: freed ' + plan.evict.length + ' older recording(s) from memory');
    if (plan.stop && !window._lmRecFull) {
        window._lmRecFull = true;
        console.info('[Replays] Memory budget reached: this recording stops here');
    }
};
/* Only the latest game stays in memory: frees every other recording except a replay that is
 * playing and one being saved (the keep rule of the budget). Called at the current recording's
 * 11th packet: a connection that got 10 packets or fewer (a failed connect or reconnect, not
 * listed as a replay) frees nothing, so it never costs the last game. */
window._lmRecKeepLatest = function () {
    var list = window.RecordedProtocolArenas, rp = window.RecordedProtocol;
    if (!Array.isArray(list) || !rp) return;
    var freed = 0;
    for (var i = list.length - 1; i >= 0; i--) {
        if (lmRecDrop(list[i])) freed++;
    }
    if (freed) console.info('[Replays] Only the latest game is kept: freed ' + freed + ' older recording(s) from memory');
};
/* event types: d death (best mass), s spawn, k own cell ate a player cell (its mass),
 * v own cell popped a virus, p split sent (1 split, 2 double...), f feeding */
/** @param {string} type @param {number | string} v */
window._lmRecEv = function (type: string, v: number | string) {
    var m = window._lmRecM();
    if (m && m.e.length < 60000) m.e.push(Date.now() - m.t0, type, Math.round(+v || 0));
};
/** @param {number} x @param {number} y */
window._lmRecCur = function (x: number, y: number) {
    var m = window._lmRecM(), n = Date.now();
    if (!m || n - m.ct < 100 || m.c.length > 120000 || !isFinite(x) || !isFinite(y)) return;
    m.ct = n;
    /* #229 R1: x, y are in the client frame (Rotate Map: legendmod.vector[vnr] flips an axis); a recording
     * with cf 1 keeps them in server coordinates, so the Studio paints them in the playback's frame.
     * translateX/translateY are self-inverse. */
    var lm = window.legendmod, ax = m.cf === 1 && lm && lm.vector ? lm.vector[lm.vnr] : null;
    if (ax && ax[0]) x = lm.translateX(x);
    if (ax && ax[1]) y = lm.translateY(y);
    m.c.push(n - m.t0, Math.round(x), Math.round(y));
};
/** @param {LmConnection} lm */
window._lmRecSample = function (lm: LmConnection) {
    var m = window._lmRecM(), n = Date.now();
    if (!m || n - m.st < 250 || m.s.length > 80000) return;
    m.st = n;
    m.s.push(n - m.t0, Math.round(+lm.playerMass || 0), lm.playerCells ? lm.playerCells.length : 0, ~~lm.playerPosition);
    /* the Dying Light director's clock, every 5 s once the theme was on in this recording */
    if (m.dl && n - (m.dlt || 0) >= 5000) { m.dlt = n; window._lmRecDl(); }
};
/* Dying Light in a recording, so a replay can show that look (LMexpress/utils/dyinglight.js). _lm.dl lists
 * { t, on, i, cy, ck, ps }: ms since the recording started, on (1/0), the intensity, the Day and
 * night setting (1/0), the director's clock at t (ms of visible time since the theme was turned
 * on, its 10 minute cycle position is ck % 600000; absent when the director does not run) and ps 1
 * while that clock stands still (a hidden tab). Only changes are kept: the state at the start
 * (when on), turning on or off, another intensity or Day and night, the clock stopping or going
 * again, or drifting 2 s from the last entry. No dl (older recordings, or the theme never on in
 * this one) means the normal look. */
var LM_REC_DL_MAX = 512;
/** @returns {LmRecDlState | null} */
function lmRecDlState(): LmRecDlState | null {
    var DL = window.LMDyingLight, D = window.LMDyingLightDirector, s = window.defaultmapsettings, info = null, i = '';
    try {
        if (!DL || typeof DL.isEnabled !== 'function' || !DL.isEnabled()) return null;
        i = typeof DL.intensity === 'function' ? DL.intensity() : '';
        info = D && typeof D.info === 'function' ? D.info() : null;
    } catch (e) { return null; }
    /** @type {LmRecDlState} */
    var st: LmRecDlState = { on: 1, i: typeof i === 'string' ? i : '', cy: s && s.dyingLightCycle === false ? 0 : 1 };
    if (info && info.on && isFinite(info.clock)) {
        st.ck = Math.max(0, Math.round(info.clock));
        if (!info.running) st.ps = 1;
    }
    return st;
}
/* the entry to add at t for the state now, or null when nothing changed */
/**
 * @param {LmRecDlEntry[] | null | undefined} list
 * @param {number} t
 * @param {LmRecDlState | null} st
 * @returns {LmRecDlEntry | null}
 */
function lmRecDlNext(list: LmRecDlEntry[] | null | undefined, t: number, st: LmRecDlState | null): LmRecDlEntry | null {
    var last = list && list.length ? list[list.length - 1] : null;
    if (!st) return last && last.on ? { t: t, on: 0 } : null;
    /* last.ck: set whenever st.ck is (the (last.ck == null) === (st.ck == null) test before it) */
    if (last && last.on && last.i === st.i && last.cy === st.cy && !last.ps === !st.ps && (last.ck == null) === (st.ck == null) &&
        (st.ck == null || Math.abs(/** @type {number} */ ((last.ck) as number) + (last.ps ? 0 : t - last.t) - st.ck) < 2000)) return null;
    /** @type {LmRecDlEntry} */
    var e: LmRecDlEntry = { t: t, on: 1, i: st.i, cy: st.cy };
    if (st.ck != null) e.ck = st.ck;
    if (st.ps) e.ps = 1;
    return e;
}
/* at: the time of the change (Date.now() when absent) */
/** @param {number} at (callers without one pass undefined, which fails the at > 0 test) */
window._lmRecDl = function (at: number) {
    var m = window._lmRecM();
    if (!m) return;
    var t = Math.max(0, (at > 0 ? at : Date.now()) - m.t0);
    if (m.dl && m.dl.length && t < m.dl[m.dl.length - 1].t) t = m.dl[m.dl.length - 1].t;
    var e = lmRecDlNext(m.dl, t, lmRecDlState());
    if (!e) return;
    if (!m.dl) m.dl = [];
    if (m.dl.length < LM_REC_DL_MAX) m.dl.push(e);
};
if (window.LMEvents && typeof window.LMEvents.on === 'function') {
    window.LMEvents.on('dyingLightChange', function () { window._lmRecDl(); });
    window.LMEvents.on('settingsChange', function (d) { if (d && d.key === 'dyingLightCycle') window._lmRecDl(); });
}
/* A hidden tab gets no frames, so no 4/s sample sees the director's clock stop there: the stop
 * and the start again are taken at the visibility change itself, read after the director's own
 * handler has paused or resumed it (only once the theme was on in this recording). */
if (typeof document !== 'undefined' && document && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', function () {
        var m = window._lmRecM();
        if (!m || !m.dl) return;
        var at = Date.now();
        setTimeout(function () { window._lmRecDl(at); }, 0);
    });
}

window._lmCore_replay_recorder = true;
