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
        /* The time from one feed of a macro feed to the next (held, bot and permanent): Settings "Macro
         * feeding" (macroFeeding, 1..160 ms, default 80), at least 10 ms (100 feeds a second at most).
         * The permanent feed always had this floor; the held and bot feeds ran at most one feed per
         * animation frame, so 10 ms gave 30 / 60 / 100 feeds a second at 30 / 60 / 144 fps and 1..9 ms
         * up to the screen's refresh rate. On time (#136 LAT-04) they get the setting at any frame rate,
         * never more than the 100 a second a 144 Hz screen gave at 10 ms. Read at each feed: a change
         * of the setting applies to the next one. */
        _lmMacroFeedGap() {
            return Math.max(10, Number(defaultmapsettings.macroFeeding) || 10);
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
            if (!on) return;
            if (this._lmPermFeedTok || this.feedIntervalPerm != null) {
                this._lmPermFeedTok = null;
                if (this.feedIntervalPerm != null) clearTimeout(this.feedIntervalPerm);
                this.feedIntervalPerm = null;
                return;
            }
            var app = this, bind = { to: lmActiveUnit(true) };
            if (!bind.to || !bind.to.target) return;
            /* Claim the run before the first send: eject hooks may synchronously end this
             * life or toggle/restart the feed. A stale continuation owns no timer. */
            var tok = {};
            this._lmPermFeedTok = tok;
            var stop = function () {
                if (app._lmPermFeedTok !== tok) return;
                app._lmPermFeedTok = null;
                if (app.feedIntervalPerm != null) clearTimeout(app.feedIntervalPerm);
                app.feedIntervalPerm = null;
            };
            var arm = function () {
                if (app._lmPermFeedTok === tok) app.feedIntervalPerm = setTimeout(permTick, app._lmMacroFeedGap());
            };
            var permTick = function () {
                if (app._lmPermFeedTok !== tok) return;
                app.feedIntervalPerm = null;
                try {
                    if (!app._lmFeedTick(bind, 'perm')) { stop(); return; }
                    arm();
                } catch (ePerm) {
                    stop();
                    throw ePerm;
                }
            };
            try {
                this.feed(bind.to);
                arm();
            } catch (ePerm) {
                stop();
                throw ePerm;
            }
        },
        /* The held and bot macro feed (#134 LM-B29, #136 LAT-04): the first feed at the press
         * (initSend), then one each _lmMacroFeedGap() ms by the clock (lmClockMs), at any frame
         * rate: it ran at most one feed per animation frame, 30 a second at 30 fps. One timer per
         * run (timerKey) and at most one feed per run of it, never a queue: a timer late by less
         * than a gap keeps the cadence (the next feed due a gap after the one before, at least half
         * a gap after this one); a stall of a gap or more (a busy main thread) gives one feed and
         * the cadence goes on from then: the feeds it missed are not sent. A hidden tab is fed
         * nothing (the animation frames stopped there too; the release paths end a held key when
         * the tab hides). A per-run token: a stop or a new press ends the run at once (its timer
         * cleared; a timer already due does nothing); a throwing send leaves active false and no
         * timer. */
        _lmStartMacroFeedLoop(activeKey: 'macrobotFeedActive' | 'macroFeedActive', timerKey: 'macrobotFeedTimer' | 'macroFeedTimer', tokKey: '_lmBotFeedTok' | '_lmHeldFeedTok', feedKind: 'bot' | 'held', initSend: (to: LmActiveUnitLite) => void) {
            if (this[activeKey]) return;
            var to0 = lmActiveUnit(true);
            /* a press that found the focus left on a player no longer there (lmMbFocusCheck moved it: no
             * target) starts no run and no timer; the first feed (initSend) goes to the player bound, as
             * the next ones (#146 LM-B91: unbound, it fed the player the focus was moved to) */
            if (!to0 || !to0.target) return;
            var app = this, bind: LmFeedBind = { to: to0 };
            var tok = ((this[tokKey] || 0) + 1);
            this[tokKey] = tok;
            this[activeKey] = true;
            var stopRun = function () {
                if (app[tokKey] !== tok) return;
                app[activeKey] = false;
                if (app[timerKey] != null) {
                    clearTimeout(/** @type {number} */ ((app[timerKey]) as number));
                    app[timerKey] = null;
                }
            };
            try {
                initSend(to0);
            } catch (e) {
                stopRun();
                throw e;
            }
            if (app[tokKey] !== tok || !app[activeKey]) return;
            /* the time the next feed is due (lmClockMs) */
            var due = lmClockMs() + app._lmMacroFeedGap();
            var arm = function () {
                app[timerKey] = setTimeout(step, Math.max(1, Math.ceil(due - lmClockMs())));
            };
            function step() {
                if (app[tokKey] !== tok || !app[activeKey]) {
                    if (app[tokKey] === tok) app[timerKey] = null;
                    return;
                }
                app[timerKey] = null;
                var now = lmClockMs(), gap = app._lmMacroFeedGap();
                if (now >= due) {
                    /* #225 3C: the feeds a stall of a gap or more skipped (not sent: one feed instead) */
                    if (now - due >= gap && window.clientProfiler && window.clientProfiler.netOn) { try { window.clientProfiler.net.feedMissed(Math.floor((now - due) / gap)); } catch (eN) { } }
                    due = now - due >= gap ? now + gap : Math.max(due + gap, now + gap / 2);
                    if (!(typeof document !== 'undefined' && document.hidden)) {
                        try {
                            if (!app._lmFeedTick(bind, feedKind)) {
                                stopRun();
                                return;
                            }
                        } catch (e) {
                            stopRun();
                            throw e;
                        }
                        /* stopped (or pressed again) during the feed */
                        if (app[tokKey] !== tok || !app[activeKey]) return;
                    }
                }
                try {
                    arm();
                } catch (e) {
                    stopRun();
                    throw e;
                }
            }
            try {
                arm();
            } catch (e) {
                stopRun();
                throw e;
            }
        },
        macrobotFeed(on) {
            if (on) {
                var app = this;
                this._lmStartMacroFeedLoop('macrobotFeedActive', 'macrobotFeedTimer', '_lmBotFeedTok', 'bot', function (to) { app.Botseject(to); });
            } else this._lmStopFeed('bot');
        },
        /* #266 FX-INPUT-09: the one stop of a feed loop (its token, flag and timer): macroFeed(false), macrobotFeed(false),
         * the end of a life and a change of the player you control (app-life-events.js) */
        _lmStopFeed(kind: 'bot' | 'held') {
            if (kind === 'bot') {
                this._lmBotFeedTok = (this._lmBotFeedTok || 0) + 1;
                this.macrobotFeedActive = false;
                if (this.macrobotFeedTimer != null) { clearTimeout(this.macrobotFeedTimer); this.macrobotFeedTimer = null; }
                return;
            }
            this._lmHeldFeedTok = (this._lmHeldFeedTok || 0) + 1;
            this.macroFeedActive = false;
            if (this.macroFeedTimer != null) { clearTimeout(this.macroFeedTimer); this.macroFeedTimer = null; }
        },
        macroFeed(on) {
            if (on) {
                var app = this;
                this._lmStartMacroFeedLoop('macroFeedActive', 'macroFeedTimer', '_lmHeldFeedTok', 'held', function (to) { app.feed(to); });
            } else {
                /* E and a mouse button bound to macro feed share this loop: releasing
                 * one stopped the feed while the other was still held */
                /* #225 3C: the release (its input event to the feed stopped), with a role timing capture on */
                var N = window.clientProfiler && window.clientProfiler.netOn ? window.clientProfiler.net : null;
                if (typeof window._lmMacroFeedHeld === 'function' && window._lmMacroFeedHeld()) {
                    if (N) { try { N.feedRelease(1); } catch (eN) { } }
                    return;
                }
                var wasOn = !!this.macroFeedActive;
                this._lmStopFeed('held');
                if (N) { try { N.feedRelease(wasOn ? 0 : 2); } catch (eN) { } }
            }
        },
        dance(on) {
            /* delt.io: no automatic cursor (owner 2026-12-15, protocols/deltio.js noAuto: logged once) */
            if (on && window.lmDeltio && window.lmDeltio.noAuto('dance')) {
                LM.dance = false;
            } else if (on) {
                LM.dance = true;
            } else {
                LM.dance = false;
            }
        },
        /* #266 FX-INPUT-08: this file owns the aim modes: dance (LM.dance), Limit position (window.followStraight)
         * and the crazy double split's aim lock (window.lockPosition, window._lmLockBy). Only these methods write
         * them; the aim senders (ws-aim-auth.js, unit-send.js) and scripts read the same public names. */
        limitPosition(on) {
            window.followStraight = !!on;
        },
        /* the lock of one crazy double split for the player it is pressed for (to); the returned unlock ends only
         * this lock (a later split's lock stays) */
        _lmAimLock(to) {
            var lock = window._lmLockBy = { to: to };
            window.lockPosition = true;
            return function () { if (window._lmLockBy !== lock) return; window._lmLockBy = null; window.lockPosition = false; };
        },
        /* the end of what aims for the player you control: the life (the lock), or also the focus (focus: dance
         * and Limit position too, application._lmFocusInputEnd) */
        _lmAimEnd(focus) {
            if (window._lmLockBy) {
                window._lmLockBy = null;
                window.lockPosition = false;
            }
            if (!focus) return;
            this.dance(false);
            this.limitPosition(false);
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
            /* the router's comparison (lmActionPolicy.sameUnit, #253 MB-A08), and the same main socket and session */
            return lmActionPolicy.sameUnit(a, b) && a.main === b.main && a.session === b.session;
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
         * autoplay sends no split or eject of its own between its splits (#129, your own input first).
         * With macros overlapping (a focus switch starts one for the next player) it is the latest
         * deadline of those still running: a macro's end takes only its own (_lmSplitRuns, one entry
         * per running macro) and never another's protection (#146 LM-B34) */
        _lmSplitRun(gaps, send, guard, done) {
            var app = this, id = guard ? this._lmMacroId() : null;
            var now = lmClockMs;
            var t0 = now(), last = t0, k = 1, ended = false;
            var own = { busy: t0 + gaps[gaps.length - 1] + 150 };
            var runs = app._lmSplitRuns || (app._lmSplitRuns = []);
            runs.push(own);
            if (!(own.busy <= (app._lmSplitBusyUntil || 0))) app._lmSplitBusyUntil = own.busy;
            /* #225 3C: how the macro ended (why: 0 completed, 1 cancelled by another player / socket / life / focus, 2 a split
             * more than 150 ms late, 3 a split refused, 4 a send threw), with a role timing capture on */
            var end = function (why: number) {
                if (ended) return;
                ended = true;
                var N = window.clientProfiler && window.clientProfiler.netOn ? window.clientProfiler.net : null;
                if (N) { try { N.macro(gaps.length, why); } catch (eN) { } }
                /* the latest deadline of the macros still running (an entry past its deadline goes too) */
                var tn = now(), until = 0;
                for (var r = runs.length - 1; r >= 0; r--) {
                    var b = (runs[r] as { busy: number }).busy;
                    if (runs[r] === own || !(b > tn)) { runs.splice(r, 1); continue; }
                    if (b > until) until = b;
                }
                app._lmSplitBusyUntil = until;
                if (done) { try { done(); } catch (eDone) { } }
            };
            /** @param {number} i */
            var dueOf = function (i: number) { return Math.max(t0 + gaps[i], last + (gaps[i] - gaps[i - 1]) / 2); };
            var step = function () {
                if (id && !app._lmMacroSame(id, app._lmMacroId())) { end(1); return; }
                var tn = now(), due = dueOf(k);
                if (tn < due) {
                    try { setTimeout(step, Math.max(1, Math.ceil(due - tn))); } catch (eTm) { end(4); throw eTm; }
                    return;
                }
                if (tn - due > 150) { end(2); return; }
                /* a split that did not go out (core.act refused it, the send failed) ends the macro: the rest
                 * is not sent and autoplay's hold ends with it (#146 LM-B05) */
                var sentK: boolean;
                try {
                    sentK = send(id);
                } catch (eSend) {
                    end(4);
                    throw eSend;
                }
                if (sentK === false) { end(3); return; }
                /* the step's lateness (the scheduling of the macro), with a role timing capture on */
                if (window.clientProfiler && window.clientProfiler.netOn) { try { window.clientProfiler.net.macroStep(tn - due); } catch (eN) { } }
                last = tn;
                if (++k >= gaps.length) { end(0); return; }
                try { setTimeout(step, Math.max(0, dueOf(k) - now())); } catch (eTm2) { end(4); throw eTm2; }
            };
            var sent0: boolean;
            try {
                sent0 = send(id);
            } catch (eFirst) {
                end(4);
                throw eFirst;
            }
            if (sent0 === false || gaps.length < 2) { end(sent0 === false ? 3 : 0); return; }
            try { setTimeout(step, gaps[1]); } catch (eInitTm) { end(4); throw eInitTm; }
        },
        doubleBotSplit() {
            var app = this;
            this._lmSplitRun([0, window._lmSplitDelay(1)], function (id) { return app.Botsplit(id); }, true);
        },
        /* #233: 3 and 5 bot splits (4 is splitBot16), on the same send path and timing as the others */
        tripleBotSplit() {
            var app = this;
            this._lmSplitRun([0, window._lmSplitDelay(1), window._lmSplitDelay(2)], function (id) { return app.Botsplit(id); }, true);
        },
        popBotSplit() {
            var app = this;
            this._lmSplitRun([0, window._lmPopSplitDelay()], function (id) { return app.Botsplit(id); }, true);
        },
        splitBot16() {
            var app = this;
            this._lmSplitRun([0, window._lmSplitDelay(1), window._lmSplitDelay(2), window._lmSplitDelay(3)], function (id) { return app.Botsplit(id); }, true);
        },
        splitBot32() {
            var app = this;
            this._lmSplitRun([0, window._lmSplitDelay(1), window._lmSplitDelay(2), window._lmSplitDelay(3), window._lmSplitDelay(4)], function (id) { return app.Botsplit(id); }, true);
        },
        /* application.split forwards to core.split (core-init.js, sends to the player you control); doubleSplit here is the timed macro */
        /* false: nothing went out (a split macro ends then, _lmSplitRun) */
        split(bound) {
            return !!(window.core && window.core.split && window.core.split(bound));
        },
        doubleSplit() {
            var app = this;
            // Imsolo/Agar2: use dedicated server-side atomic double split opcode
            if (LM.serverType === 'imsolo' || LM.serverType === 'agar2') {
                if (window.core && window.core.doubleSplit) window.core.doubleSplit();
                return;
            }
            /* another unit, socket or life since the macro started: the rest is not sent */
            this._lmSplitRun([0, window._lmSplitDelay(1)], function (id) { return app.split(id); }, true);
        },
        /* The aim lock (window.lockPosition) is the last crazy double split's (window._lmLockBy):
         * an earlier one that ends after it started does not unlock it; the end of the life of
         * the player you control releases it (_lmLifeInputEnd) */
        crazyDoubleSplit() {
            /* to: the player it is pressed for (lmActiveUnit), whose aim it holds (LM.sendPosition,
             * spect.js _lmAimHeld): switched away meanwhile, the player switched to is not held */
            var _lmTo = typeof lmActiveUnit === 'function' ? lmActiveUnit(true) : null;
            var app = this, unlock = this._lmAimLock(_lmTo && _lmTo.target || null);
            // Imsolo/Agar2: use dedicated server-side atomic double split opcode
            if (LM.serverType === 'imsolo' || LM.serverType === 'agar2') {
                var atomicOk = false;
                try {
                    atomicOk = !!(window.core && window.core.doubleSplit && window.core.doubleSplit());
                } catch (eAtomic) {
                    unlock();
                    throw eAtomic;
                }
                if (atomicOk) setTimeout(unlock, window._lmSplitDelay(1));
                else unlock();
                return;
            }
            this._lmSplitRun([0, window._lmSplitDelay(1)], function (id) { return app.split(id); }, true, unlock);
        },
        popSplit() {
            var app = this;
            this._lmSplitRun([0, window._lmPopSplitDelay()], function (id) { return app.split(id); }, true);
        },
        tripleSplit() {
            var app = this;
            // Imsolo/Agar2: use dedicated server-side atomic triple split opcode
            if (LM.serverType === 'imsolo' || LM.serverType === 'agar2') {
                if (window.core && window.core.tripleSplit) window.core.tripleSplit();
                return;
            }
            this._lmSplitRun([0, window._lmSplitDelay(1), window._lmSplitDelay(2)], function (id) { return app.split(id); }, true);
        },
        split16() {
            var app = this;
            // Imsolo/Agar2: use dedicated server-side atomic quad split opcode
            if (LM.serverType === 'imsolo' || LM.serverType === 'agar2') {
                if (window.core && window.core.quadSplit) window.core.quadSplit();
                return;
            }
            this._lmSplitRun([0, window._lmSplitDelay(1), window._lmSplitDelay(2), window._lmSplitDelay(3)], function (id) { return app.split(id); }, true);
        },
    });
    window._lmCore_app_input_actions = true;
})();
