// @ts-check
/* world-init.js — Zoom, target position, key setup and LM.init.
 * Moved unchanged out of world-cell-updates.js (#80 C1): one of its consecutive slices, merged into
 * LM right after aim-controller.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod;

    window._lmMergeDescriptors(LM, {

        /** @param {Event & { wheelDelta?: number | undefined, detail?: number | undefined }} t a wheel event (DOMMouseScroll: no wheelDelta, so detail) */
        setZoom(t: Event & { wheelDelta?: number | undefined, detail?: number | undefined }) {
            //t.preventDefault(), this.zoomValue *= Math.pow(defaultmapsettings.zoomSpeedValue2, t.wheelDelta / -120 || t.detail || 0), this.zoomValue > 4 / this.viewScale && (this.zoomValue = 4 / this.viewScale);
            this.zoomValue *= Math.pow(defaultmapsettings.zoomSpeedValue2 + 1, this._lmWheelSteps(t));
            if (this.zoomValue > 4 / this.viewScale) {
                this.zoomValue = 4 / this.viewScale;
            }
            if (this.zoomValue < 0.01) {
                this.zoomValue = 0.01;
            }
        },
        /* The zoom steps of one wheel event, in mouse-wheel notches (the one place that reads wheel events for the
         * zoom). Chrome/Edge's mousewheel (and every event with a wheelDelta, the phones' and gamepad's synthetic
         * ones included): wheelDelta / -120, exactly as before. Firefox's DOMMouseScroll counts lines, 3 a notch,
         * and a page step as +-32768: one notch zoomed by the cube of Chrome's step (#233 DLM-08 8.10); the phones'
         * and gamepad's synthetic DOMMouseScroll already carry notches. A standard wheel event: deltaMode 0 pixels
         * (100 a notch, as Chrome reports a notch), 1 lines (3 a notch), 2 pages (1 a notch); a trackpad's small
         * pixel deltas stay small steps. */
        /** @param {Event & { wheelDelta?: number | undefined, detail?: number | undefined, deltaMode?: number | undefined, deltaY?: number | undefined }} t @returns {number} */
        _lmWheelSteps(t: Event & { wheelDelta?: number | undefined, detail?: number | undefined, deltaMode?: number | undefined, deltaY?: number | undefined }): number {
            if (typeof t.wheelDelta === 'number' || (t.type !== 'DOMMouseScroll' && t.type !== 'wheel')) return Number(t.wheelDelta) / -120 || t.detail || 0;
            if (t.type === 'DOMMouseScroll') {
                var d = Number(t.detail) || 0;
                if (!t.isTrusted) return d;
                if (Math.abs(d) >= 32768) return d > 0 ? 1 : -1;
                return d / 3;
            }
            /* deltaMode first: Firefox reports lines only to a page that reads deltaMode before deltaY */
            var m = t.deltaMode, dy = Number(t.deltaY) || 0;
            return m === 1 ? dy / 3 : m === 2 ? dy : dy / 100;
        },
        /** @param {number} t @param {number} e */
        /** A point in the relay's frame (the drawn world frame plus the map offset): kept for callers that have one.
         * #257 TT-R04: Team Target converts its teammate once (application._lmTargetLocal: Expanding Land's raw
         * coordinates have no offset taken off) and calls _lmSetTargetLocal itself.
         * @param {number} t @param {number} e */
        setTargetPosition(t: number, e: number) {
            this._lmSetTargetLocal(t - this.mapOffsetX, e - this.mapOffsetY);
        },
        /** The target point in the drawn world frame (LM.playerX/Y's, which sendPosition translates).
         * @param {number} tx @param {number} ty */
        _lmSetTargetLocal(tx: number, ty: number) {
            /* #228: a pause holds its own point (resetTargetPosition, sent every 40 ms while paused): a
             * teammate's update ran the paused player to the teammate. The distance is still measured;
             * application._lmTargetReapply sets the teammate's point again when the pause ends. */
            if (!this.pause) {
                this.targetX = tx;
                this.targetY = ty;
            }
            this._lmTargetMeasure(tx, ty);
        },
        /** #257 TT-R04: the distance from the player you control (lmPlayerPoint: the active Multibox player, else P1)
         * to (tx, ty) in the drawn world frame, rounded, into targetDistance. NaN while neither plays: lmPlayerPoint's
         * camera (slot 0, between the players or a spectator's view) is no position of yours. Only measures: the
         * target point (the camera and aim while spectating) is not written.
         * @param {number} tx @param {number} ty @returns {number} */
        _lmTargetMeasure(tx: number, ty: number): number {
            var me = typeof lmPlayerPoint === 'function' ? lmPlayerPoint(false, false, this._lmMePt || (this._lmMePt = { x: 0, y: 0, mass: 0 })) : null;
            var d = me && (me.slot || 0) > 0 && Number.isFinite(me.x) && Number.isFinite(me.y) && Number.isFinite(tx) && Number.isFinite(ty) ?
                Math.round(Math.sqrt(Math.pow(me.x - tx, 2) + Math.pow(me.y - ty, 2))) : NaN;
            this.targetDistance = d;
            window.targetDistance = d;
            return d;
        },
        resetTargetPosition() {
            /* Keep targetX/Y in local space like setTargetPosition; sendPosition translates.
             * P1's own centre (lmPlayerPoint), not playerX/Y: that is the camera, which with "View
             * on middle of the players" sits between the players, and Pause drove P1 to it. */
            var p = typeof lmPlayerPoint === 'function' ? lmPlayerPoint(true, false, this._lmOwnPt || (this._lmOwnPt = { x: 0, y: 0, mass: 0 })) : null;
            this.targetX = p ? p.x : this.playerX;
            this.targetY = p ? p.y : this.playerY;
        },
        init() {
            if (this._lmCursorInitState === 'bound' || this._lmCursorInitState === 'starting') return;
            if (this._lmCursorInitState === 'failed') throw new Error('[LM INPUT] Cursor startup already failed; reload required');
            this._lmCursorInitState = 'starting';
            /** @type {number | null} its entry in the shared 40 ms run (spect/net-tick.js lmNetTick) */
            var positionTimer: number | null = null;
            try {
            var app = this;

            function _lmIsEmulatedTouch(e: MouseEvent): boolean {
                return !!((window.LM_TOUCH_CONTROLS || window.LM_IS_MOBILE) &&
                    (typeof window.lmIsEmulatedMouse === 'function' ? window.lmIsEmulatedMouse(e) : e.isTrusted));
            }
            /* #276 A6-IN-10: the radial menu's layer (smalltools.js #lm-radial) takes the mouse while choosing: the game
             * cursor stays where it was (these capture listeners ran before the layer's own and moved it) */
            function _lmOnRadial(e: MouseEvent): boolean {
                var t = e.target as Element | null;
                return !!t && typeof t.closest === 'function' && !!t.closest('#lm-radial');
            }
            /*
             * ═══════════════════════════════════════════════════════════════
             * SCAN TRICK / CURSOR EVENT LISTENERS
             * ═══════════════════════════════════════════════════════════════
             *
             * Capture mouse raw client coordinates and LMB state globally so
             * angle calculations update cleanly regardless of active UI focus.
             */
            window.addEventListener(
                'mousemove',
                function (e) {
                    /* touch controls (LMmobile.js: phones, a touch laptop with them on): the browser's emulated mousemove after a
                     * tap turned the cell toward the tapped minimap, leaderboard or button; the
                     * joystick steers with its own (untrusted) mouseAt events; a real mouse still
                     * moves it (LMmobile.js lmIsEmulatedMouse) */
                    if (_lmIsEmulatedTouch(e) || _lmOnRadial(e)) return;
                    /* no focus check: a mouse over the game window steers it also while another
                     * window (a second monitor, devtools) has the focus, as before #186 NO FOCUS */
                    /* the role timing of an accepted move (profiler-net.js: dispatch, handler, the
                     * committed aim; off: this one check) */
                    var _lmNi = window.clientProfiler && window.clientProfiler.netOn ? window.clientProfiler.net : null, _lmTi = _lmNi ? performance.now() : 0;
                    /* the pointer is on the page again (World Spectate pans from here on, render-frame) */
                    app._lmPointerOut = false;
                    app.clientX =
                        e.clientX;

                    app.clientY =
                        e.clientY;

                    app.getCursorPosition();
                    /* input delay and the start of input-to-send */
                    if (_lmNi) { try { _lmNi.input(e, _lmTi); } catch (eN) { } }
                },
                true
            );

            window.addEventListener(
                'mousedown',
                function (e) {
                    /* #186 (B): emulated mobile touch taps on HUD/leaderboard/minimap must not move the cursor away from joystick */
                    if (_lmIsEmulatedTouch(e) || _lmOnRadial(e)) return;
                    if (Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
                        app._lmPointerOut = false;
                        app.clientX = e.clientX;
                        app.clientY = e.clientY;
                        app.getCursorPosition();
                    }
                    if (window.application && window.application._lmWindowBlur) return;
                    if (
                        e.button ===
                        0
                    ) {
                        app.setScanTrickLMB(
                            true
                        );
                    }
                },
                true
            );

            window.addEventListener(
                'mouseup',
                function (e) {
                    if (
                        e.button ===
                        0
                    ) {
                        app.setScanTrickLMB(
                            false
                        );
                    }
                },
                true
            );

            var releaseHeldInput = function (pointerOut: boolean) {
                app.releaseScanTrickInput();
                app.stopLineSplit();
                if (pointerOut) app._lmPointerOut = true;
            };
            window.addEventListener(
                'blur',
                function (e) {
                    /* the window's own blur (a field's blur reaches this capture listener too) */
                    releaseHeldInput(e.target === window);
                },
                true
            );
            /* The page hidden (a tab or phone app switch) without a window blur: the hotkeys release their held keys and
             * replay the held buttons' window.onmouseup then (input-handlers.js), which never reaches the mouseup listener
             * above, so the Scan Trick's LMB stayed held (its next use snapped to 16 directions without LMB) and a line
             * split kept its lock. Released here as on a blur (#233 DLM-08). */
            document.addEventListener('visibilitychange', function () {
                if (!document.hidden) return;
                releaseHeldInput(true);
            });

            /* The pointer left the page (out of the window or its frame) or the window lost the
             * focus (Alt+Tab, another app): its last place is not a held direction. World Spectate
             * pans the camera from the cursor (render-frame), and the cursor parked at an edge on
             * the way out kept it panning to the map border while the player was away. The next
             * mousemove (the mouse back, a phone joystick or gamepad aim) pans again. The browser's
             * emulated mouse events after a tap are not the pointer (as mousemove above). */
            window.addEventListener(
                'mouseout',
                function (e) {
                    if (e.relatedTarget) return;
                    if (_lmIsEmulatedTouch(e)) return;
                    app._lmPointerOut = true;
                },
                true
            );

            /* Ctrl+wheel and touchpad pinch (sent as Ctrl+wheel) over the game zoomed the whole
             * page (HUD and menus) besides the game zoom */
            try {
                window.addEventListener('wheel', function (e) {
                    if (e.ctrlKey && e.target && /** @type {Element} a wheel event's target */ ((e.target) as Element).id === 'canvas') e.preventDefault();
                }, { passive: false });
            } catch (e) { }
            /firefox/i.test(navigator.userAgent) ? document.addEventListener('DOMMouseScroll', function (e) {
                app.setZoom(e);
            }, false) : /** @type {HTMLElement & { onmousewheel: unknown }} the old wheel event (not in the DOM types) */ ((document.body) as HTMLElement & { onmousewheel: unknown }).onmousewheel = /** @param {WheelEvent} e */ function (e: WheelEvent) {
                app.setZoom(e);
            };
            /* the cursor every 40 ms: the first entry of the run shared with the units and Full Map
             * tiles (spect/net-tick.js, loaded before the boot calls this) */
            positionTimer = lmNetTick.add(function () {
                /* role timing (profiler.js clientProfiler.net; off: this one check): this run's
                 * delay and, P1 in control, its input-to-send (a cursor went out: sendPosition
                 * stamped _lmLastCursorAt) */
                var net = window.clientProfiler && window.clientProfiler.netOn ? window.clientProfiler.net : null, at = net ? app._lmLastCursorAt : 0;
                if (net) { try { net.tick(app, !window.multiboxPlayerEnabled); } catch (eN) { net = null; } }
                /* runs also while the window has no focus: the cell keeps moving (#186 NO FOCUS is the HUD only) */
                app.sendPosition(undefined, undefined, undefined, true);
                if (net && !window.multiboxPlayerEnabled) { try { net.sent(app._lmLastCursorAt !== at); } catch (eN) { } }
            }, 40, lmNetTick.RANK_MAIN);
            window.master && window.master.clientVersion && this.setClientVersion(window.master.clientVersion, window.master.clientVersionString);
            this._lmCursorInitState = 'bound';
            } catch (e) {
                if (positionTimer !== null) lmNetTick.remove(positionTimer);
                this._lmCursorInitState = 'failed';
                throw e;
            }
        }
    });
    window._lmCore_world_init = true;
})();
