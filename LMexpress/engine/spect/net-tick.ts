// @ts-check
/* net-tick.js — one 40 ms timer for the periodic sends of every game connection (PERF-09): the
 * main connection's cursor (LM.init, world-init.js), the cursor of each multibox unit and in-game
 * free spectator (Spect.sendCursor) and the camera tick of each Full Map tile every 100 ms
 * (Spect.startStaticPositionController, Spect._lmTileTick). It replaced one setInterval per
 * connection (about 22 with six players and the Full Map on).
 * Each run visits the main connection (rank RANK_MAIN), then the units in slot order (their rank
 * is their slot, P2..P6), then the other spectators (RANK_SPECT) and the tiles (RANK_TILE), each
 * rank in the order it joined. An entry of a longer period (a tile's 100 ms) keeps its own phase:
 * every run adds 40 ms to it and it runs once 100 are collected (every 80 and 120 ms in turn, 100
 * on average, the tiles spread over the runs by the time each started). Every connection sends
 * only on its own socket, so the order of each socket's packets and the profiler's hooks
 * (clientProfiler.net tick / sent, called by the entries) are as before. One entry that throws
 * does not stop the others: the first error is thrown again after the run.
 * The timer runs only while an entry is held: none once Full Map and multibox are off (the main
 * connection's entry holds it for the page's life).
 * play.html and LMexpress.html load it right before spect.js; world-init.js calls it only when
 * LM.init runs (the boot, after every script has loaded), never while a file loads.
 */
interface LmNetTickEntry { id: number; fn: () => void; every: number; rank: number; acc: number; live: boolean }
interface LmNetTick {
    /** the period of the run (ms) */
    readonly MS: number;
    /** the ranks: the main connection first, a unit's rank is its slot (2..6), then the other spectators, then the tiles */
    readonly RANK_MAIN: number;
    readonly RANK_SPECT: number;
    readonly RANK_TILE: number;
    /** fn every `every` ms (MS or less: every run; longer: by its own phase) at rank (lower
     * first); returns the entry's id (never 0) for remove */
    add(fn: () => void, every: number, rank: number): number;
    /** drops the entry (an unknown, null or removed id: nothing); the last one stops the timer */
    remove(id: number | null | undefined): void;
    /** entries held */
    size(): number;
}

var lmNetTick: LmNetTick = (function (): LmNetTick {
    var MS = 40;
    /* the entries in run order; run: this run's copy, emptied to NONE as it goes (no removed
     * connection is kept alive by it) */
    var NONE: LmNetTickEntry = { id: 0, fn: function () { }, every: MS, rank: 0, acc: 0, live: false };
    var list: LmNetTickEntry[] = [], byId = new Map<number, LmNetTickEntry>(), run: LmNetTickEntry[] = [];
    var timer: ReturnType<typeof setInterval> | null = null, seq = 0;
    function runNetTick() {
        /* the entries of this run: one added during it runs from the next, one removed during it
         * (its socket closed by an earlier entry's send) does not run */
        var n = list.length, i, failed = false, err: unknown = null;
        /* a profiler capture (clientProfiler.netOn) times the run and each entry that runs (tickRun /
         * tickEntry, #136 LAT-00); none: no clock is read */
        var CP = window.clientProfiler, P = CP && CP.netOn ? CP.net : null, t0 = P ? performance.now() : 0, te = 0;
        for (i = 0; i < n; i++) run[i] = list[i];
        for (i = 0; i < n; i++) {
            var e = run[i];
            run[i] = NONE;
            if (!e.live) continue;
            if (e.every > MS) {
                e.acc += MS;
                if (e.acc < e.every) continue;
                e.acc -= e.every;
            }
            if (P) te = performance.now();
            try { e.fn(); } catch (x) { if (!failed) { failed = true; err = x; } }
            if (P) P.tickEntry(performance.now() - te);
        }
        if (P) P.tickRun(performance.now() - t0);
        if (failed) throw err;
    }
    return {
        MS: MS, RANK_MAIN: 0, RANK_SPECT: 100, RANK_TILE: 200,
        add: function (fn, every, rank) {
            var e: LmNetTickEntry = { id: ++seq, fn: fn, every: every > MS ? every : MS, rank: rank, acc: 0, live: true };
            var at = list.length;
            while (at > 0 && list[at - 1].rank > rank) at--;
            list.splice(at, 0, e);
            byId.set(e.id, e);
            if (timer === null) timer = setInterval(runNetTick, MS);
            return e.id;
        },
        remove: function (id) {
            var e = id ? byId.get(id) : undefined;
            if (!e) return;
            e.live = false;
            byId.delete(e.id);
            list.splice(list.indexOf(e), 1);
            if (!list.length && timer !== null) {
                clearInterval(timer);
                timer = null;
            }
        },
        size: function () { return list.length; }
    };
})();
