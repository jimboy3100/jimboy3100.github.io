// @ts-check
/* app-input-actions.js — Feed, macro, split and eject actions (feed .. split16).
 * Moved unchanged out of LMexpress/engine/core/app/app-core.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-core.js, so the application object
 * keeps its member order.
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);

    window._lmMergeDescriptors(application, {
        //
        feed(bound) {
            return !!(window.core && window.core.eject && window.core.eject(bound));
        },
        /* One feed of a held or permanent feed. It feeds the player it started on (bind.to,
         * lmActiveUnit(true) at the press) and ends (false) when that player is gone: switched
         * away, dead, reconnected (window.core.act refuses). The phone's held Feed button ends
         * at a switch too (application._lmFocusInputEnd), at a game over or server change
         * (LMmobile.js feedDeath) and when the life of the player you control ends otherwise
         * (_lmLifeInputEnd(true)); without a switch it waits on the same player (a new socket or
         * life of it): a unit number no one has any more (a removed or closed unit) feeds nobody
         * until the focus is on a player again. */
        _lmFeedTick(bind, mode) {
            /** @type {'Botseject' | 'feed'} */
            var send: 'Botseject' | 'feed' = mode === 'bot' ? 'Botseject' : 'feed';
            if (this[send](bind.to)) return true;
            if (mode !== 'held' || typeof window._lmMobileFeedHeld !== 'function' || !window._lmMobileFeedHeld()) return false;
            /* +null is 0 (the main player) */
            var n = +/** @type {number} */ ((window.multiboxPlayerEnabled) as number) || 0, to = lmActiveUnit(true);
            if (to && bind.to && to.focus !== bind.to.focus) return false;
            if (!to || to.target !== (n ? getActiveSpect(n) : window.legendmod)) return true;
            bind.to = to;
            this[send](bind.to);
            return true;
        },
        macroFeedPerm(on) {
            if (on) {
                if (this.feedIntervalPerm) {
                    clearTimeout(this.feedIntervalPerm);
                    this.feedIntervalPerm = null
                    return;
                }
                var app = this, bind = { to: lmActiveUnit(true) };
                var permDelay = function () {
                    return Math.max(10, Number(defaultmapsettings.macroFeeding) || 10);
                };
                var permTick = function () {
                    if (!app.feedIntervalPerm) return;
                    try {
                        if (!app._lmFeedTick(bind, 'perm')) { app.feedIntervalPerm = null; return; }
                        app.feedIntervalPerm = setTimeout(permTick, permDelay());
                    } catch (ePerm) {
                        clearTimeout(/** @type {number} */ ((app.feedIntervalPerm) as number));
                        app.feedIntervalPerm = null;
                        throw ePerm;
                    }
                };
                this.feed();
                this.feedIntervalPerm = setTimeout(permTick, permDelay());
            }
        },
        /* Shared RAF macro-feed loop for bot and player holds (#134 LM-B29): per-run token
         * and try/catch cleanup ensure a throwing send leaves active=false and frame=null. */
        _lmStartMacroFeedLoop(activeKey: 'macrobotFeedActive' | 'macroFeedActive', frameKey: 'macrobotFeedFrame' | 'macroFeedFrame', tokKey: '_lmBotFeedTok' | '_lmHeldFeedTok', feedKind: 'bot' | 'held', initSend: () => void) {
            if (this[activeKey]) return;
            var app = this, bind = { to: lmActiveUnit(true) };
            var tok = ((this[tokKey] || 0) + 1);
            this[tokKey] = tok;
            this[activeKey] = true;
            var lastFeedTime = performance.now();
            var stopRun = function () {
                if (app[tokKey] !== tok) return;
                app[activeKey] = false;
                if (app[frameKey] != null) {
                    window.cancelAnimationFrame(/** @type {number} */ ((app[frameKey]) as number));
                    app[frameKey] = null;
                }
            };
            try {
                initSend();
            } catch (e) {
                stopRun();
                throw e;
            }
            if (app[tokKey] !== tok || !app[activeKey]) return;
            /** @param {number} now */
            function loop(now: number) {
                if (app[tokKey] !== tok || !app[activeKey]) {
                    if (app[tokKey] === tok) app[frameKey] = null;
                    return;
                }
                var delay = Number(defaultmapsettings.macroFeeding) || 10;
                if (delay < 1) delay = 1;
                if (now - lastFeedTime >= delay) {
                    lastFeedTime = (now - lastFeedTime > 4 * delay) ? now : lastFeedTime + delay;
                    try {
                        if (!app._lmFeedTick(bind, feedKind)) {
                            stopRun();
                            return;
                        }
                    } catch (e) {
                        stopRun();
                        throw e;
                    }
                }
                if (app[tokKey] !== tok || !app[activeKey]) {
                    if (app[tokKey] === tok) app[frameKey] = null;
                    return;
                }
                app[frameKey] = window.requestAnimationFrame(loop);
            }
            try {
                app[frameKey] = window.requestAnimationFrame(loop);
            } catch (e) {
                stopRun();
                throw e;
            }
        },
        macrobotFeed(on) {
            if (on) {
                var app = this;
                this._lmStartMacroFeedLoop('macrobotFeedActive', 'macrobotFeedFrame', '_lmBotFeedTok', 'bot', function () { app.Botseject(); });
            } else {
                this._lmBotFeedTok = (this._lmBotFeedTok || 0) + 1;
                this.macrobotFeedActive = false;
                if (this.macrobotFeedFrame != null) {
                    window.cancelAnimationFrame(this.macrobotFeedFrame);
                    this.macrobotFeedFrame = null;
                }
                if (this.feedInterval) {
                    clearInterval(this.feedInterval);
                    this.feedInterval = null;
                }
            }
        },
        macroFeed(on) {
            if (on) {
                var app = this;
                this._lmStartMacroFeedLoop('macroFeedActive', 'macroFeedFrame', '_lmHeldFeedTok', 'held', function () { app.feed(); });
            } else {
                /* E and a mouse button bound to macro feed share this loop: releasing
                 * one stopped the feed while the other was still held */
                if (typeof window._lmMacroFeedHeld === 'function' && window._lmMacroFeedHeld()) {
                    return;
                }
                this._lmHeldFeedTok = (this._lmHeldFeedTok || 0) + 1;
                this.macroFeedActive = false;
                if (this.macroFeedFrame != null) {
                    window.cancelAnimationFrame(this.macroFeedFrame);
                    this.macroFeedFrame = null;
                }
                if (this.feedInterval) {
                    clearInterval(this.feedInterval);
                    this.feedInterval = null;
                }
            }
        },
        dance(on) {
            if (on) {
                LM.dance = true;
            } else {
                LM.dance = false;
            }
        },

        Botsplit(bound) {
            return !!(window.core && window.core.Botsplit && window.core.Botsplit(bound));
        },
        Botseject(bound) {
            return !!(window.core && window.core.Botseject && window.core.Botseject(bound));
        },
        /*Botsmacroeject() {
            if (window.core && window.core.Botsmacroeject) window.core.Botsmacroeject();
        },*/

        /* Who a split macro acts for, as window.core picks it: lmActiveUnit(true) (the player,
         * its socket, connection and life) with the main socket and the session type. */
        _lmMacroId() {
            /* the record gets main and session below */
            var lm = window.legendmod || null, id = /** @type {LmMacroId} */ ((lmActiveUnit(true) || { target: null }) as LmMacroId);
            id.main = lm ? lm.socket : null;
            id.session = typeof window.lmSessionType === 'function' ? window.lmSessionType() : '';
            return id;
        },
        _lmMacroSame(a, b) {
            return a.target === b.target && a.sock === b.sock && a.gen === b.gen && a.main === b.main &&
                a.life === b.life && a.lifeGen === b.lifeGen && a.session === b.session && a.focus === b.focus;
        },
        /* The splits of a split macro, one after the other. gaps[k]: ms from the first split to
         * split k (gaps[0] = 0). Split k is due at its time from the start, as when all timers
         * were set at once (same timing when nothing stalls), but never closer than half its gap
         * to the split really sent before it. A split more than 150 ms late (a stalled tab) ends
         * the macro instead of sending the rest at once; with guard, so does another unit,
         * socket, connection, life or session (a reconnect, server switch, death or replay), and
         * any switch of the player you control (focus, lmMbPlayers.focusSeq): switched away and
         * back between two splits the rest is not sent either, to anyone. That is checked when
         * each split is due. done() runs once at the end, also when the macro is ended early.
         * _lmSplitBusyUntil: while a macro runs (until its last split is due + 150 ms, or its end),
         * autoplay sends no split or eject of its own between its splits (#129, your own input first) */
        _lmSplitRun(gaps, send, guard, done) {
            var app = this, id = guard ? this._lmMacroId() : null;
            var now = lmClockMs;
            var t0 = now(), last = t0, k = 1, ended = false;
            var busy = t0 + gaps[gaps.length - 1] + 150;
            if (!(busy <= (app._lmSplitBusyUntil || 0))) app._lmSplitBusyUntil = busy;
            var end = function () { if (ended) return; ended = true; if (app._lmSplitBusyUntil === busy) app._lmSplitBusyUntil = 0; if (done) { try { done(); } catch (eDone) { } } };
            /** @param {number} i */
            var dueOf = function (i: number) { return Math.max(t0 + gaps[i], last + (gaps[i] - gaps[i - 1]) / 2); };
            var step = function () {
                if (id && !app._lmMacroSame(id, app._lmMacroId())) { end(); return; }
                var tn = now(), due = dueOf(k);
                if (tn < due) {
                    try { setTimeout(step, Math.max(1, Math.ceil(due - tn))); } catch (eTm) { end(); throw eTm; }
                    return;
                }
                if (tn - due > 150) { end(); return; }
                try {
                    send(id);
                } catch (eSend) {
                    end();
                    throw eSend;
                }
                last = tn;
                if (++k >= gaps.length) { end(); return; }
                try { setTimeout(step, Math.max(0, dueOf(k) - now())); } catch (eTm2) { end(); throw eTm2; }
            };
            try {
                send(id);
            } catch (eFirst) {
                end();
                throw eFirst;
            }
            if (gaps.length < 2) { end(); return; }
            try { setTimeout(step, gaps[1]); } catch (eInitTm) { end(); throw eInitTm; }
        },
        doubleBotSplit() {
            var app = this;
            this._lmSplitRun([0, window._lmSplitDelay(1)], function (id) { app.Botsplit(id); }, true);
        },
        popBotSplit() {
            var app = this;
            this._lmSplitRun([0, window._lmPopSplitDelay()], function (id) { app.Botsplit(id); }, true);
        },
        splitBot16() {
            var app = this;
            this._lmSplitRun([0, window._lmSplitDelay(1), window._lmSplitDelay(2), window._lmSplitDelay(3)], function (id) { app.Botsplit(id); }, true);
        },
        /* application.split forwards to core.split (core-init.js, sends to the player you control); doubleSplit here is the timed macro */
        split(bound) {
            if (window.core && window.core.split) window.core.split(bound);
        },
        doubleSplit() {
            var app = this;
            // Imsolo/Agar2: use dedicated server-side atomic double split opcode
            if (LM.serverType === 'imsolo' || LM.serverType === 'agar2') {
                if (window.core && window.core.doubleSplit) window.core.doubleSplit();
                return;
            }
            /* another unit, socket or life since the macro started: the rest is not sent */
            this._lmSplitRun([0, window._lmSplitDelay(1)], function (id) { app.split(id); }, true);
        },
        /* The aim lock (window.lockPosition) is the last crazy double split's (window._lmLockBy):
         * an earlier one that ends after it started does not unlock it; the end of the life of
         * the player you control releases it (_lmLifeInputEnd) */
        crazyDoubleSplit() {
            /* to: the player it is pressed for (lmActiveUnit), whose aim it holds (LM.sendPosition,
             * spect.js _lmAimHeld): switched away meanwhile, the player switched to is not held */
            var _lmTo = typeof lmActiveUnit === 'function' ? lmActiveUnit(true) : null;
            var app = this, lock = window._lmLockBy = { to: _lmTo && _lmTo.target || null };
            var unlock = function () { if (window._lmLockBy !== lock) return; window._lmLockBy = null; window.lockPosition = false; };
            // Imsolo/Agar2: use dedicated server-side atomic double split opcode
            if (LM.serverType === 'imsolo' || LM.serverType === 'agar2') {
                window.lockPosition = true;
                try {
                    if (window.core && window.core.doubleSplit) window.core.doubleSplit();
                    setTimeout(unlock, window._lmSplitDelay(1));
                } catch (eAtomic) {
                    unlock();
                    throw eAtomic;
                }
                return;
            }
            window.lockPosition = true
            this._lmSplitRun([0, window._lmSplitDelay(1)], function (id) { app.split(id); }, true, unlock);
        },
        popSplit() {
            var app = this;
            this._lmSplitRun([0, window._lmPopSplitDelay()], function (id) { app.split(id); }, true);
        },
        tripleSplit() {
            var app = this;
            // Imsolo/Agar2: use dedicated server-side atomic triple split opcode
            if (LM.serverType === 'imsolo' || LM.serverType === 'agar2') {
                if (window.core && window.core.tripleSplit) window.core.tripleSplit();
                return;
            }
            this._lmSplitRun([0, window._lmSplitDelay(1), window._lmSplitDelay(2)], function (id) { app.split(id); }, true);
        },
        split16() {
            var app = this;
            // Imsolo/Agar2: use dedicated server-side atomic quad split opcode
            if (LM.serverType === 'imsolo' || LM.serverType === 'agar2') {
                if (window.core && window.core.quadSplit) window.core.quadSplit();
                return;
            }
            this._lmSplitRun([0, window._lmSplitDelay(1), window._lmSplitDelay(2), window._lmSplitDelay(3)], function (id) { app.split(id); }, true);
        },
    });
    window._lmCore_app_input_actions = true;
})();
