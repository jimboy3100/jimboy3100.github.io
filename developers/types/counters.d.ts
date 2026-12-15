/* window.lmCounters = clientProfiler.counters (core/world/profiler.js): fixed diagnostic counters.
 * inc of an unknown name throws while window._lmCountersStrict is set, else it is ignored. */
type LmCounterName = 'invalidPackets' | 'obsoleteSocketCallbacks' | 'obsoleteAsyncProto' | 'textureUploads' | 'duplicateLoadRequests' | 'leaderboardUpdates' | 'illegalConnTransitions' | 'mbInvariantViolations' | 'mbIllegalUnitStep'
    | 'mbHandoffs' | 'mbHandoffGaps' | 'mbTransferRefused' | 'mbLookConverged' | 'mbLookApart' | 'mbLookKept' | 'ghostRejudged' | 'ghostHeld' | 'calibChecks' | 'illegalTileSteps'
    | 'tileQOverdue' | 'tileQRenewals' | 'tileQShed' | 'aimDeferred'
    | 'quickRespSpawned' | 'quickRespCancelled' | 'quickRespFailed' | 'stateCellRefused' | 'pixiResets' | 'protoQueueOverflow' | 'protoAuditDropped'
    /* engine/captcha.js (#136 DEP-01): a request of a socket that is gone skipped, a more urgent request
     * run before an older one, a request dropped past the queue bound, an execute() that timed out */
    | 'captchaStaleSkip' | 'captchaAhead' | 'captchaShed' | 'captchaTimeout'
    /* mb-players.js lmMbFocusCheck (#253 ROOT-A02-08): a focus left on a unit gone, moved on when read */
    | 'mbFocusRepairs';
type LmCounterValues = Record<LmCounterName, number>;
interface LmCounters {
    readonly names: LmCounterName[];
    inc(name: LmCounterName, n?: number): void;
    snapshot(): LmCounterValues;
    snapshotAndReset(): LmCounterValues;
    /* #225 PROF-06: every counter since the page loaded (the resets of snapshotAndReset added back) */
    total(): LmCounterValues;
    /* #225 3B: one counter's total (as total()[name]) without making an object (the freeze recorder, per frame) */
    value(name: LmCounterName): number;
    /* the counters, ms since the last reset, and the main connection's timing (ms ago, null: never) */
    report(): {
        counters: LmCounterValues;
        sinceMs: number;
        connection: {
            lastPacketReceivedMsAgo: number | null;
            lastValidPacketMsAgo: number | null;
            lastSuccessfulWorldUpdateMsAgo: number | null;
            /* window.lmConnState() (null: not defined) */
            state: LmConnStateInfo | null;
        } | null;
    };
}
/* window.lmCounters only (lm-globals.d.ts Window): it is absent until profiler.js ran */
