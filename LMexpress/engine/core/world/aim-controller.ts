// @ts-check
/* aim-controller.js — Scan trick, cursor position and line split aim.
 * Moved unchanged out of world-cell-updates.js (#80 C1): one of its consecutive slices, merged into
 * LM right after player-metrics.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod;

    window._lmMergeDescriptors(LM, {

        /*
         * ═══════════════════════════════════════════════════════════════════
         * SCAN TRICK MOVEMENT ENGINE
         * ═══════════════════════════════════════════════════════════════════
         */

        /* The Scan Trick has no settings, only its key. Directions while LMB is held too,
         * as before: 16 (22.5 degrees each). */
        SCAN_TRICK_DIRECTIONS: 16,
        /* How far ahead of the cell the aim point goes, exact angle or snapped: the old
         * slider's maximum (10,000,000 world units), the value it always defaulted to. The
         * direction then barely changes while the cell crosses the map (under 0.1 degree),
         * and the point plus the map offset, a mirrored map, the bots' scale or a server
         * subtracting the cell position stays far inside signed Int32 packet coordinates. */
        SCAN_TRICK_DISTANCE: 10000000,

        getScanTrickOrigin() {
            var originX =
                Number.isFinite(this.viewX)
                    ? this.viewX
                    : 0;

            var originY =
                Number.isFinite(this.viewY)
                    ? this.viewY
                    : 0;

            /*
             * While alive, movement should be projected from the controlled
             * player's center rather than from a delayed camera position.
             * A multibox unit you control: from its own centre (client space,
             * like the cursor), the view while it is dead, never the main player.
             */
            var unit = typeof lmActiveUnit === 'function' ? lmActiveUnit(true) : null;
            if (unit && unit.transport === 'spect') {
                var sp = /** @type {LmMbUnit} the target of a spect transport */ ((unit.target) as LmMbUnit);
                if (unit.alive && sp.playerCellIDs && sp.playerCellIDs.length && Number.isFinite(sp.playerX) && Number.isFinite(sp.playerY)) {
                    originX = sp.playerX;
                    originY = sp.playerY;
                }
            } else if (
                this.play &&
                this.playerCells &&
                this.playerCells.length
            ) {
                /* P1's own centre (lmPlayerPoint), not playerX/Y: that is the camera, which with
                 * "View on middle of the players" sits between the players */
                var own = typeof lmPlayerPoint === 'function' ? lmPlayerPoint(true, false, this._lmOwnPt || (this._lmOwnPt = { x: 0, y: 0, mass: 0 })) : null;
                var ownX = own ? own.x : this.playerX, ownY = own ? own.y : this.playerY;
                if (Number.isFinite(ownX)) originX = ownX;
                if (Number.isFinite(ownY)) originY = ownY;
            }

            return {
                x: originX,
                y: originY
            };
        },

        /** @param {boolean} enabled */
        setScanTrickHeld(enabled: boolean) {
            enabled =
                !!enabled;

            /*
             * Ignore duplicate keyboard-repeat events.
             */
            if (
                this.scanTrickHeld ===
                enabled
            ) {
                return;
            }

            this.scanTrickHeld =
                enabled;

            if (!enabled) {
                this.scanTrickActive =
                    false;

                this.scanTrickSnapped =
                    false;
            }

            this.scanTrickRevision =
                (
                    this.scanTrickRevision +
                    1
                ) >>> 0;

            /*
             * Recalculate immediately.
             *
             * Without this, releasing the hotkey could leave the old far
             * target active until the next mousemove or render frame.
             */
            this.getCursorPosition();
        },

        /** @param {boolean} enabled */
        setScanTrickLMB(enabled: boolean) {
            enabled =
                !!enabled;

            if (
                this.scanTrickLMB ===
                enabled
            ) {
                return;
            }

            this.scanTrickLMB =
                enabled;

            if (
                this.scanTrickHeld
            ) {
                this.getCursorPosition();
            }
        },

        releaseScanTrickInput() {
            var wasActive =
                this.scanTrickHeld ||
                this.scanTrickLMB ||
                this.scanTrickActive;

            this.scanTrickHeld =
                false;

            this.scanTrickLMB =
                false;

            this.scanTrickActive =
                false;

            this.scanTrickSnapped =
                false;

            if (wasActive) {
                this.scanTrickRevision =
                    (
                        this.scanTrickRevision +
                        1
                    ) >>> 0;

                this.getCursorPosition();
            }
        },

        /*
         * Return the current direction as a normalized vector.
         *
         * Multibox, split and eject code can use this without deriving the
         * direction again from very large coordinates.
         */
        getScanTrickDirection() {
            var directionX =
                Number(
                    this.scanTrickDirectionX
                );

            var directionY =
                Number(
                    this.scanTrickDirectionY
                );

            var length =
                Math.hypot(
                    directionX,
                    directionY
                );

            if (
                !Number.isFinite(length) ||
                length < 0.000001
            ) {
                return {
                    x: 1,
                    y: 0
                };
            }

            return {
                x:
                    directionX /
                    length,

                y:
                    directionY /
                    length
            };
        },

        /*
         * Central cursor calculation.
         *
         * Normal:
         *
         *     physical screen cursor
         *              ↓
         *     ordinary world cursor
         *
         * Scan Trick:
         *
         *     angle from screen center to mouse
         *              ↓
         *     16 directions while LMB is held too
         *              ↓
         *     far target from player/view origin
         *
         * Line split (wins over both while it runs):
         *
         *     fixed spot on the map, chosen when the key was pressed
         */
        getCursorPosition() {
            if (this.lineSplitActive) {
                /* The unit died or the multibox unit was switched: release the
                 * lock (stopLineSplit runs this function again, unlocked). */
                if (!this.lineSplitStillValid() || !this.lineSplitTarget) {
                    this.stopLineSplit();
                    return;
                }
                this.cursorX = this.lineSplitTarget.x;
                this.cursorY = this.lineSplitTarget.y;
                return;
            }
            var canvasWidth =
                Number.isFinite(
                    this.canvasWidth
                )
                    ? this.canvasWidth
                    : 0;

            var canvasHeight =
                Number.isFinite(
                    this.canvasHeight
                )
                    ? this.canvasHeight
                    : 0;

            var halfWidth =
                canvasWidth * 0.5;

            var halfHeight =
                canvasHeight * 0.5;

            var clientX =
                Number.isFinite(
                    this.clientX
                )
                    ? this.clientX
                    : halfWidth;

            var clientY =
                Number.isFinite(
                    this.clientY
                )
                    ? this.clientY
                    : halfHeight;

            var screenDX =
                clientX -
                halfWidth;

            var screenDY =
                clientY -
                halfHeight;

            var viewScale =
                Number.isFinite(
                    this.viewScale
                ) &&
                Math.abs(
                    this.viewScale
                ) > 0.000001
                    ? this.viewScale
                    : 1;

            /*
             * Aim at what is under the mouse on screen: the centre the frame was
             * drawn around (drawRender.camX/Y). viewX is where the camera is
             * heading; with multibox it was at times a different point (the
             * middle of both players while the camera showed one of them), and
             * the controlled player went off course.
             */
            var screenCam =
                window.drawRender;

            var viewX =
                screenCam &&
                Number.isFinite(
                    screenCam.camX
                )
                    ? screenCam.camX
                    : Number.isFinite(
                        this.viewX
                    )
                        ? this.viewX
                        : 0;

            var viewY =
                screenCam &&
                Number.isFinite(
                    screenCam.camY
                )
                    ? screenCam.camY
                    : Number.isFinite(
                        this.viewY
                    )
                        ? this.viewY
                        : 0;

            /*
             * Calculate the ordinary cursor every time so key release can
             * return to normal movement immediately.
             */
            var normalCursorX =
                screenDX /
                viewScale +
                viewX;

            var normalCursorY =
                screenDY /
                viewScale +
                viewY;

            if (!this.scanTrickHeld) {
                this.scanTrickActive =
                    false;

                this.scanTrickSnapped =
                    false;

                this.cursorX =
                    normalCursorX;

                this.cursorY =
                    normalCursorY;

                return;
            }

            /*
             * Preserve the last valid angle while the mouse is within two
             * pixels of screen center.
             */
            var angle =
                Number.isFinite(
                    this.scanTrickAngle
                )
                    ? this.scanTrickAngle
                    : 0;

            var distanceSquared =
                screenDX *
                    screenDX +
                screenDY *
                    screenDY;

            if (distanceSquared > 4) {
                angle =
                    Math.atan2(
                        screenDY,
                        screenDX
                    );
            }

            /*
             * Snapped to one of 16 directions only while LMB is held too
             * (as Stage.js does); otherwise the exact angle.
             */
            var snapped =
                !!this.scanTrickLMB;

            if (snapped) {
                var directions =
                    this.SCAN_TRICK_DIRECTIONS;

                var step =
                    Math.PI *
                    2 /
                    directions;

                angle =
                    Math.round(
                        angle /
                        step
                    ) *
                    step;
            }

            /*
             * Normalize to [0, 2π).
             */
            angle %=
                Math.PI * 2;

            if (angle < 0) {
                angle +=
                    Math.PI * 2;
            }

            var directionX =
                Math.cos(angle);

            var directionY =
                Math.sin(angle);

            var projectionDistance =
                this.SCAN_TRICK_DISTANCE;

            var origin =
                this
                    .getScanTrickOrigin();

            var cursorX =
                origin.x +
                directionX *
                projectionDistance;

            var cursorY =
                origin.y +
                directionY *
                projectionDistance;

            this.scanTrickAngle =
                angle;

            this.scanTrickDirectionX =
                directionX;

            this.scanTrickDirectionY =
                directionY;

            this.scanTrickCursorX =
                cursorX;

            this.scanTrickCursorY =
                cursorY;

            this.scanTrickActive =
                true;

            this.scanTrickSnapped =
                snapped;

            this.cursorX =
                cursorX;

            this.cursorY =
                cursorY;
        },
        /*
         * ═══════════════════════════════════════════════════════════════
         * LINE SPLIT
         * ═══════════════════════════════════════════════════════════════
         *
         * One key press locks the aim on one fixed spot on the map, on the
         * line from the unit's biggest cell through the cursor, splits
         * lineSplitCount times macroSplitDelay ms apart, and keeps the aim
         * locked for lineSplitHold ms after the last split, so the pieces
         * fly out in one straight line. The same key again cancels.
         *
         * The lock is applied in getCursorPosition(), so everything that
         * sends or draws the cursor uses the locked spot: sendPosition() of
         * the main client, the active multibox unit (it sends
         * legendmod.cursorX/Y) and the cursor helpers. Mouse moves still
         * update clientX/clientY, so the real cursor is back on release.
         * Nothing here depends on the renderer.
         */
        /** @returns {LmLineSplitSettings} */
        getLineSplitSettings(): LmLineSplitSettings {
            /** @param {number | string | null | undefined} value (imported settings) @param {number} min @param {number} max @param {number} fallback @returns {number} */
            function num(value: number | string | null | undefined, min: number, max: number, fallback: number): number {
                value = Number(value);
                if (!Number.isFinite(value)) return fallback;
                return Math.min(max, Math.max(min, value));
            }
            /* Settings can be imported: clamp them here. */
            return {
                splits: Math.round(num(defaultmapsettings.lineSplitCount, 2, 4, 3)),
                /* the same time between splits as the double/triple/16 split macros */
                delay: window._lmSplitDelay(1),
                hold: num(defaultmapsettings.lineSplitHold, 0, 5000, 1000),
                spokes: Math.round(num(defaultmapsettings.starburstSpokes, 2, 4, 4))
            };
        },
        /* The unit a split goes to, as window.core routes it (lmActiveUnit): the active
         * multibox unit, or 0 for the main player. */
        getLineSplitUnitNumber() {
            var unit = lmActiveUnit(true);
            return unit && unit.transport === 'spect' ? unit.sourceId : 0;
        },
        /* Biggest cell of that unit, or null when it has none. */
        /** @param {number} unitNumber 0: the main player @returns {LmCell | null} */
        getLineSplitCell(unitNumber: number): LmCell | null {
            var cells = this.playerCells;
            if (unitNumber) {
                var unit = getActiveSpect(unitNumber);
                if (!unit || typeof unit.getOwnPlayerCells !== 'function') return null;
                cells = unit.getOwnPlayerCells();
            }
            var best = null;
            var bestSize = 0;
            for (var i = 0; cells && i < cells.length; i++) {
                var cell = cells[i];
                if (!cell || cell.removed || !Number.isFinite(cell.x) || !Number.isFinite(cell.y)) continue;
                /* targetSize is the server's latest radius; size is interpolated. */
                var size = Number(cell.targetSize);
                if (!Number.isFinite(size) || size <= 0) size = Number(cell.size);
                if (!Number.isFinite(size) || size <= 0) continue;
                if (!best || size > bestSize) {
                    best = cell;
                    bestSize = size;
                }
            }
            return best;
        },
        /*
         * Where to lock the aim: on the ray from the cell through the cursor,
         * just inside the map border, so the direction stays the same while
         * the cell moves. The server clamps the cursor to the map one axis at
         * a time, which would bend a target past the border. When the cell
         * hugs a wall or aims almost along one, the target slides along the
         * wall instead, as the game moves the cell there. Border unknown: a
         * point 3000 units out. null when there is no usable direction.
         * Client space in and out (the map box is the same box mirrored).
         */
        /** @param {LmCell} cell @param {number} cursorX @param {number} cursorY @returns {{ x: number, y: number } | null} */
        getLineSplitAimPoint(cell: LmCell, cursorX: number, cursorY: number): { x: number, y: number } | null {
            var dx = cursorX - cell.x;
            var dy = cursorY - cell.y;
            var d = Math.hypot(dx, dy);
            if (!(d > 2)) return null;
            var ux = dx / d;
            var uy = dy / d;
            var reach = 1500;
            var minX = this.mapMinX;
            var minY = this.mapMinY;
            var maxX = this.mapMaxX;
            var maxY = this.mapMaxY;
            var known = Number.isFinite(minX) && Number.isFinite(minY) &&
                Number.isFinite(maxX) && Number.isFinite(maxY) &&
                maxX - minX > 200 && maxY - minY > 200 &&
                cell.x >= minX - 1 && cell.x <= maxX + 1 &&
                cell.y >= minY - 1 && cell.y <= maxY + 1;
            if (!known) {
                return { x: cell.x + ux * reach * 2, y: cell.y + uy * reach * 2 };
            }
            /* Distance along the ray to the first wall. */
            var hit = Infinity;
            if (ux > 1e-9) hit = Math.min(hit, (maxX - cell.x) / ux);
            else if (ux < -1e-9) hit = Math.min(hit, (minX - cell.x) / ux);
            if (uy > 1e-9) hit = Math.min(hit, (maxY - cell.y) / uy);
            else if (uy < -1e-9) hit = Math.min(hit, (minY - cell.y) / uy);
            hit = Math.max(0, hit);
            if (hit < reach) {
                var ex = Math.max(minX, Math.min(maxX, cell.x + ux * reach)) - cell.x;
                var ey = Math.max(minY, Math.min(maxY, cell.y + uy * reach)) - cell.y;
                var el = Math.hypot(ex, ey);
                var radius = Number(cell.size) || 0;
                if (el > 1 && (hit < radius || (ex * ux + ey * uy) / el > 0.9986)) {
                    return { x: cell.x + ex, y: cell.y + ey };
                }
            }
            var len = hit - Math.min(hit * 0.5, 2);
            /* Pressed against the wall it aims into: no point to lock on. */
            if (!(len >= 1)) return null;
            return { x: cell.x + ux * len, y: cell.y + uy * len };
        },
        /*
         * Starburst (hk-starburst): the aim spots of its splits, one per spoke. The first spoke
         * points from the cell to the cursor (to the right when the cursor is on the cell), the
         * others follow every 360 / spokes degrees. Each spot is on its ray as a line split's
         * (getLineSplitAimPoint); a ray pressed against a wall gets a point 3000 units out (the
         * server keeps the cell inside the map).
         */
        /** @param {LmCell} cell @param {number} cursorX @param {number} cursorY @param {number} spokes @returns {Array<{ x: number, y: number }>} */
        getStarburstTargets(cell: LmCell, cursorX: number, cursorY: number, spokes: number): Array<{ x: number, y: number }> {
            var dx = cursorX - cell.x;
            var dy = cursorY - cell.y;
            var base = Math.hypot(dx, dy) > 2 ? Math.atan2(dy, dx) : 0;
            var out: Array<{ x: number, y: number }> = [];
            for (var k = 0; k < spokes; k++) {
                var a = base + k * 2 * Math.PI / spokes;
                var ux = Math.cos(a), uy = Math.sin(a);
                var p = this.getLineSplitAimPoint(cell, cell.x + ux * 1000, cell.y + uy * 1000) ||
                    { x: cell.x + ux * 3000, y: cell.y + uy * 3000 };
                out.push({ x: Math.round(p.x), y: Math.round(p.y) });
            }
            return out;
        },
        /* Pause and Auto Play end a running line split too (lineSplit does not start under them):
         * its next split, its lock and its hold stop at the next step or aim tick, and the aim
         * goes to the new mode (#146 LM-B86: the next split went out to Pause's target, or
         * without an aim under Auto Play). */
        lineSplitStillValid() {
            return !this.pause && !window.autoPlay && !!this.lineSplitTarget &&
                this.getLineSplitUnitNumber() === this.lineSplitUnit &&
                !!this.getLineSplitCell(this.lineSplitUnit);
        },
        /* Hotkey action (hk-lineSplit). */
        lineSplit() {
            this.startAimedSplits(false);
        },
        /* Hotkey action (hk-starburst): one split per spoke (starburstSpokes, 2-4), each with the aim
         * locked on the next spoke, the split macros' time apart; the pieces leave in that many
         * streams (4 spokes: 1, 2, 4 and 8 pieces). The same key again cancels. */
        starburst() {
            this.startAimedSplits(true);
        },
        /* Line split and Starburst: the aim lock, the split timer and their end are the same; a
         * Starburst only moves the lock to the next spoke before each split and lets go of the aim
         * one split delay after its last split. One runs at a time: either key cancels a running one. */
        /** @param {boolean} burst */
        startAimedSplits(burst: boolean) {
            if (this.lineSplitActive) {
                this.stopLineSplit();
                return;
            }
            /* Pause and Auto Play steer without the cursor: a lock would do nothing. */
            if (this.pause || window.autoPlay) return;
            var unitNumber = this.getLineSplitUnitNumber();
            var cell = this.getLineSplitCell(unitNumber);
            if (!cell) return;
            /* Still the real cursor here (or Scan Trick's far point: same direction). */
            var cursorX = this.cursorX;
            var cursorY = this.cursorY;
            if (!Number.isFinite(cursorX) || !Number.isFinite(cursorY)) return;
            /** @type {LmLineSplitSettings} */
            var settings: LmLineSplitSettings = this.getLineSplitSettings();
            /* Line split: no direction (cursor on the cell) holds the cursor where it is. */
            var targets = burst ? this.getStarburstTargets(cell, cursorX, cursorY, settings.spokes) :
                [this.getLineSplitAimPoint(cell, cursorX, cursorY) || { x: cursorX, y: cursorY }];
            var splits = burst ? targets.length : settings.splits;
            var hold = burst ? settings.delay : settings.hold;
            var app = this;
            var seq = this.lineSplitSeq = (this.lineSplitSeq + 1) >>> 0;
            /** @param {number} k */
            var aimAt = function (k: number) {
                var t = targets[Math.min(k, targets.length - 1)]!;
                app.lineSplitTarget = { x: Math.round(t.x), y: Math.round(t.y) };
            };
            this.lineSplitActive = true;
            this.lineSplitBurst = burst;
            aimAt(0);
            this.lineSplitUnit = unitNumber;
            this.getCursorPosition();
            this.updateLineSplitStatus();

            /* Imsolo and Agar2 have one opcode for a 2-, 3- and 4-split, which
             * the double, triple and 16 split hotkeys use there too (a line split
             * only: a Starburst turns the aim between its splits). */
            var core = window.core;
            /** @type {'doubleSplit' | 'tripleSplit' | 'quadSplit' | null} */
            var atomic: 'doubleSplit' | 'tripleSplit' | 'quadSplit' | null = null;
            if (!burst && (this.serverType === 'imsolo' || this.serverType === 'agar2')) {
                atomic = /** @type {Record<number, 'doubleSplit' | 'tripleSplit' | 'quadSplit'>} */ (({ 2: 'doubleSplit', 3: 'tripleSplit', 4: 'quadSplit' }) as Record<number, 'doubleSplit' | 'tripleSplit' | 'quadSplit'>)[settings.splits] || null;
            }
            var fired = 0, bound = lmActiveUnit(true), sent;
            var release = function () {
                if (app.lineSplitSeq === seq) app.stopLineSplit();
            };
            var step = function () {
                if (app.lineSplitSeq !== seq || !app.lineSplitActive) return;
                if (!app.lineSplitStillValid()) {
                    app.stopLineSplit();
                    return;
                }
                if (burst && fired > 0) {
                    aimAt(fired);
                    app.getCursorPosition();
                }
                /* window.core sends the split to the unit chosen above; its
                 * sendSplit() sends the (locked) cursor first. Refused (another
                 * socket, connection or life of it since the lock): the lock ends. */
                if (core && atomic && typeof core[atomic] === 'function') {
                    sent = core[atomic](bound);
                    fired = splits;
                } else {
                    sent = core && typeof core.split === 'function' ? core.split(bound) : true;
                    fired++;
                }
                if (sent === false) {
                    app.stopLineSplit();
                    return;
                }
                /* one timer at a time: a late timer sends the next split, never several at once */
                if (fired < splits) {
                    setTimeout(step, settings.delay);
                } else {
                    setTimeout(release, hold);
                }
            };
            step();
        },
        stopLineSplit() {
            if (!this.lineSplitActive) return;
            this.lineSplitActive = false;
            this.lineSplitBurst = false;
            this.lineSplitTarget = null;
            /* Pending split and release timers see a new number and stop. */
            this.lineSplitSeq = (this.lineSplitSeq + 1) >>> 0;
            this.getCursorPosition();
            this.updateLineSplitStatus();
            /* Hand the aim back to the real cursor now, not at the next 40 ms tick. */
            this.sendPosition();
        },
        /* Line split status: a HUD line while the aim is locked, always (it had a switch of its own). */
        updateLineSplitStatus() {
            var text = '';
            if (this.lineSplitActive) {
                /* no x8 / x16: how many pieces come out depends on the cells already split */
                text = lmT(this.lineSplitBurst ? 'settings.hk-starburst' : 'settings.hk-lineSplit');
            }
            if (text === this._lineSplitStatusText) return;
            this._lineSplitStatusText = text;
            var el = document.getElementById('line-split-status');
            if (!el) {
                if (!text) return;
                el = document.createElement('div');
                el.id = 'line-split-status';
                el.className = 'hud';
                el.style.cssText = 'position:fixed;left:50%;top:146px;transform:translateX(-50%);padding:2px 10px;font-size:13px;pointer-events:none;z-index:100;';
                document.body.appendChild(el);
            }
            el.textContent = text;
            el.style.display = text ? 'block' : 'none';
        },
    });
    window._lmCore_world_aim_controller = true;
})();
