/* Performance budgets of the plain-Node benches (mbframe.js, netbench.js --check; PERF-02).
 *
 * A bench reports its timings in ms of this machine. --check divides each by calibrationMs, the
 * time of the bench-scene calibrate() loop (developers/tests/lib/bench-scene.js: fill, sort and read
 * 200 000 doubles, the median of 7) measured once before the scenes in the same process, and
 * compares the quotient with the limit in developers/bench/perf-budgets.json (generous: several
 * times what a normal run of the current code gives, so a slower or busier machine passes and a
 * real regression of a few ms a frame does not). A row or metric without a limit is reported, not
 * checked. --inject-ms N adds N ms of busy work inside every measured step: the check's own
 * self-test (it must then fail).
 * Garbage collections are counted with PerformanceObserver('gc') over the measured part of each
 * child process (minor = scavenges, major = mark-compact, incremental marking, weak callbacks) with
 * their total ms; the entries arrive asynchronously, after the measured part. */
'use strict';
import fs = require('fs');
import path = require('path');
import perfHooks = require('perf_hooks');
const { performance: realPerf, PerformanceObserver, constants: perfConst } = perfHooks;

export interface GcStats {
    minor: number;
    major: number;
    incremental: number;
    weak: number;
    count: number;
    ms: number;
}
/* one checked row: its name (scene / scenario) and its metrics in ms */
export interface BudgetRow {
    name: string;
    metrics: Record<string, number>;
}
export interface BudgetResult {
    row: string;
    metric: string;
    ms: number;
    value: number;
    limit: number | null;
    ok: boolean;
}
export interface BudgetCheck {
    file: string;
    calibrationMs: number;
    ok: boolean;
    checked: number;
    failures: string[];
    results: BudgetResult[];
}
/* the budget file: per bench, per row (scene / scenario), per metric the limit of ms / calibrationMs */
type BudgetFile = Record<string, Record<string, Record<string, number>> | string>;
interface BenchSceneCalibrate {
    calibrate(clock?: () => number): number;
}

export const BUDGET_FILE = path.join(__dirname, 'perf-budgets.json');

/* the bench-scene calibrate() loop on the real clock (ms; larger is a slower machine) */
export function calibrate(): number {
    const scene: BenchSceneCalibrate = require('../tests/lib/bench-scene.js');
    return scene.calibrate(() => realPerf.now());
}

/* busy work of ms milliseconds (--inject-ms) */
export function spin(ms: number): void {
    if (!(ms > 0)) return;
    const end = realPerf.now() + ms;
    while (realPerf.now() < end) { /* busy */ }
}

export function emptyGc(): GcStats {
    return { minor: 0, major: 0, incremental: 0, weak: 0, count: 0, ms: 0 };
}
export function addGc(into: GcStats, g: GcStats): GcStats {
    into.minor += g.minor; into.major += g.major; into.incremental += g.incremental; into.weak += g.weak; into.count += g.count; into.ms += g.ms;
    return into;
}

/* the mean per run of several runs' GCs (a missing one counts as none) */
export function meanGc(list: readonly (GcStats | undefined)[]): GcStats {
    const g = emptyGc(), n = Math.max(1, list.length), r = (v: number): number => Math.round(v / n * 1000) / 1000;
    for (const x of list) if (x) addGc(g, x);
    return { minor: r(g.minor), major: r(g.major), incremental: r(g.incremental), weak: r(g.weak), count: r(g.count), ms: r(g.ms) };
}
/* the GCs of one process between start() and stop(); collect() waits for the entries (they arrive
 * after the synchronous measured part) and disconnects */
export function gcRecorder(): { start(): void; stop(): void; collect(): Promise<GcStats> } {
    const entries: { startTime: number; duration: number; kind: number }[] = [];
    const obs = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
            const d: unknown = 'detail' in e ? e.detail : undefined;
            const kind = d && typeof d === 'object' && 'kind' in d && typeof d.kind === 'number' ? d.kind : 0;
            entries.push({ startTime: e.startTime, duration: e.duration, kind });
        }
    });
    obs.observe({ entryTypes: ['gc'] });
    let t0 = Infinity, t1 = Infinity;
    return {
        start(): void { t0 = realPerf.now(); },
        stop(): void { t1 = realPerf.now(); },
        collect(): Promise<GcStats> {
            return new Promise((resolve) => {
                setTimeout(() => {
                    obs.disconnect();
                    const g = emptyGc();
                    for (const e of entries) {
                        if (e.startTime < t0 || e.startTime > t1) continue;
                        g.count++; g.ms += e.duration;
                        if (e.kind === perfConst.NODE_PERFORMANCE_GC_MINOR) g.minor++;
                        else if (e.kind === perfConst.NODE_PERFORMANCE_GC_MAJOR) g.major++;
                        else if (e.kind === perfConst.NODE_PERFORMANCE_GC_INCREMENTAL) g.incremental++;
                        else if (e.kind === perfConst.NODE_PERFORMANCE_GC_WEAKCB) g.weak++;
                    }
                    g.ms = Math.round(g.ms * 1000) / 1000;
                    resolve(g);
                }, 30);
            });
        }
    };
}

/* each row's metrics against the bench's limits; prints one line per checked metric */
export function checkBudgets(bench: string, rows: readonly BudgetRow[], calibrationMs: number, file?: string, say?: (s: string) => void): BudgetCheck {
    const f = file || BUDGET_FILE, out = say || ((s: string): void => { console.log(s); });
    const all: BudgetFile = JSON.parse(fs.readFileSync(f, 'utf8'));
    const table = all[bench];
    const limits = table && typeof table === 'object' ? table : {};
    const res: BudgetCheck = { file: path.relative(process.cwd(), f) || f, calibrationMs, ok: true, checked: 0, failures: [], results: [] };
    if (!(calibrationMs > 0)) { res.ok = false; res.failures.push('calibration failed (' + calibrationMs + ' ms)'); }
    out('budgets (' + res.file + ', ' + bench + '): ms / calibrationMs ' + calibrationMs + ' against the limit');
    for (const r of rows) {
        const lim = limits[r.name] || {};
        for (const m of Object.keys(r.metrics)) {
            const ms = r.metrics[m], limit = typeof lim[m] === 'number' ? lim[m] : null;
            const value = calibrationMs > 0 ? Math.round(ms / calibrationMs * 1e5) / 1e5 : NaN;
            const ok = limit === null || value <= limit;
            res.results.push({ row: r.name, metric: m, ms: Math.round(ms * 1000) / 1000, value, limit, ok });
            if (limit === null) continue;
            res.checked++;
            out((ok ? 'ok   ' : 'FAIL ') + r.name + ' ' + m + ' ' + ms.toFixed(3) + ' ms = ' + value.toFixed(4) + ' (limit ' + limit + ')');
            if (!ok) { res.ok = false; res.failures.push(r.name + ' ' + m + ' ' + value + ' > ' + limit); }
        }
    }
    if (!res.checked) { res.ok = false; res.failures.push('no row of ' + bench + ' has a budget in ' + res.file); }
    out(res.ok ? 'budgets: ' + res.checked + ' within the limits' : 'budgets: ' + res.failures.length + ' FAILED');
    return res;
}
