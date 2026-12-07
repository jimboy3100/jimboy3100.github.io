/* window.lmCounters = clientProfiler.counters (core/world/profiler.js): fixed diagnostic counters.
 * inc of an unknown name throws while window._lmCountersStrict is set, else it is ignored. */
type LmCounterName = 'invalidPackets' | 'obsoleteSocketCallbacks' | 'obsoleteAsyncProto' | 'textureUploads' | 'duplicateLoadRequests' | 'leaderboardUpdates' | 'illegalConnTransitions' | 'mbInvariantViolations' | 'mbIllegalUnitStep'
    | 'mbHandoffs' | 'mbHandoffGaps' | 'mbTransferRefused' | 'mbLookConverged' | 'mbLookApart' | 'mbLookKept' | 'ghostRejudged' | 'ghostHeld' | 'calibChecks' | 'illegalTileSteps'
    | 'tileQOverdue' | 'tileQRenewals' | 'tileQShed' | 'aimDeferred'
    | 'quickRespSpawned' | 'quickRespCancelled' | 'quickRespFailed' | 'stateCellRefused' | 'pixiResets' | 'protoQueueOverflow';
type LmCounterValues = Record<LmCounterName, number>;
interface LmCounters {
    readonly names: LmCounterName[];
    inc(name: LmCounterName, n?: number): void;
    snapshot(): LmCounterValues;
    snapshotAndReset(): LmCounterValues;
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
