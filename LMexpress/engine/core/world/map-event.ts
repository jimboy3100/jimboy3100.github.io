// @ts-check
/* map-event.js — Expanding Land map events.
 * Moved unchanged out of ws-client.js (#80 C1): one of its consecutive slices, merged into
 * LM right after ws-codec.js (the same property order and descriptors).
 */
(function () {
    var LM = window.legendmod;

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
            }
            if (this.decayInfo) this.decayInfo.active = false;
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
            /* The server sends both durations in 25 Hz ticks (40 ms each); store ms */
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
