// @ts-check
/* map-event.js — Expanding Land map events.
 * Moved unchanged out of ws-client.js (#80 C1): one of its consecutive slices, merged into
 * LM right after ws-codec.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod = window.legendmod || /** @type {LmConnection} */ (({}) as LmConnection);
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(LM, {
        /* No Expanding Land map event: the zone (mapEvent), the decay notice and the map deformation
         * end. A new connection (connect) and a replay's world reset (lmReplayResetWorld, also each
         * seek back of Replay Studio, which handles the recording's opcode 200 packets again) do it. */
        _lmResetMapEvent() {
            if (window.drawRender && window.drawRender.resetLegendWorldMapDeformation) {
                window.drawRender.resetLegendWorldMapDeformation();
            }
            var me = this.mapEvent;
            if (me) {
                me.active = false;
                me.phase = 0;
                me.replayStart = null;
            }
            if (this.decayInfo) this.decayInfo.active = false;
        },
        /* ms since the current map event began (the zone's progress). In a replay it is the recording's
         * time (lmReplayClockMs) since the opcode 200 packet, so a pause stops it, the speed scales it and
         * a seek puts it where the recording was; live (or a recording without packet times) Date.now(). */
        _lmMapEventElapsed() {
            var me = this.mapEvent;
            if (!me) return 0;
            if (typeof me.replayStart === 'number') {
                var rp = typeof lmReplayClockMs === 'function' ? lmReplayClockMs(this) : null;
                if (rp !== null) return rp - me.replayStart;
            }
            return Date.now() - me.startTime;
        },
        /* ── Expanding Land: Handle map resize events (opcode 200) ── */
        handleMapEvent(eventType, currentSize, targetSize, centerX, centerY, transitionDur, warningDur, currentTier) {
            var me = this.mapEvent;
            if (currentTier >= 0) LM.mapTier = currentTier;
            me.currentSize = currentSize;
            me.targetSize = targetSize;

            me.centerX =
                Number.isFinite(
                    Number(centerX)
                )
                    ? Number(centerX)
                    : 0;

            me.centerY =
                Number.isFinite(
                    Number(centerY)
                )
                    ? Number(centerY)
                    : 0;

            me.startTime = Date.now();
            /* in a replay also the recording's time of this packet (_lmMapEventElapsed) */
            me.replayStart = typeof lmReplayClockMs === 'function' ? lmReplayClockMs(this) : null;
            /* The server sends both durations in 25 Hz ticks (40 ms each); store ms,
             * because the zone overlay divides the elapsed time (_lmMapEventElapsed) by them. */
            me.transitionDuration = transitionDur * 40;
            me.warningDuration = warningDur * 40;
            me.prevMinX = this.mapMinX;
            me.prevMinY = this.mapMinY;
            me.prevMaxX = this.mapMaxX;
            me.prevMaxY = this.mapMaxY;

            switch (eventType) {
                case 1: // MAP_EXPANSION_START
                    me.phase = 1;
                    me.active = true;
                    console.log('%c[LW]%c Expanding: ' + ~~currentSize + ' → ' + ~~targetSize, 'color:#3f3', 'color:inherit');
                    if (typeof toastr !== 'undefined' && !window._lmReplayQuiet) toastr.info('🌍 ' + _lmTH('mapExpanding', 'Map expanding — new territory ahead!'));
                    break;
                case 2: // MAP_CONTRACTION_WARNING
                    me.phase = 2;
                    me.active = true;
                    console.log('%c[LW]%c Warning: shrink in ' + Math.round(warningDur / 25) + 's', 'color:#ff0', 'color:inherit');
                    if (typeof toastr !== 'undefined' && !window._lmReplayQuiet) toastr.warning(_lmTH('mapShrinking', 'Map shrinking in {0}s — move inward').replace('{0}', /** @type {string} */ ((/** @type {unknown} */ (((Math.round(warningDur / 25))) as unknown)) as string))); /* replace turns the number into text */
                    break;
                case 3: // MAP_CONTRACTION_DANGER
                    me.phase = 3;
                    me.active = true;
                    console.log('%c[LW]%c Danger zone active', 'color:#f33', 'color:inherit');
                    if (typeof toastr !== 'undefined' && !window._lmReplayQuiet) toastr.error(_lmTH('dangerZone', 'Danger zone — leave the red area'));
                    break;
                case 4: // MAP_SHRINK_START
                    me.phase = 4;
                    me.active = true;
                    console.log('%c[LW]%c Shrinking', 'color:#f33', 'color:inherit');
                    break;
                case 5: // MAP_RESIZE_COMPLETE
                    me.phase = 0;
                    me.active = false;
                    //console.log('%c[LW]%c Resize complete: ' + ~~currentSize, 'color:#3f3', 'color:inherit');
                    break;
            }
        },
    });
    window._lmCore_ws_map_event = true;
})();
