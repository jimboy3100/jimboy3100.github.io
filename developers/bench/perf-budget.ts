/* Performance budgets of the plain-Node benches (mbframe.js, netbench.js --check; PERF-02).
 *
 * A bench reports its timings in ms of this machine. --check divides each by calibrationMs, the
 * time of the bench-scene calibrate() loop (developers/tests/lib/bench-scene.js: fill, sort and read
 * 200 000 doubles, the median of 7) measured once before the scenes in the same process, and
 * compares the quotient with the limit in developers/bench/perf-budgets.json (generous: several
 * times what a normal run of the current code gives, so a slower or busier machine passes and a
 * real regression of a few ms a frame does not). A row or metric without a limit is reported, not
 * checked. --inject-ms N adds N ms of busy work inside every measured step: the check's own
 * self-test (it must then fail). A calibration that is not a finite time above 0 fails.
 * --strict-budget (checkBudgets' strict, the release admission): the raw ratio, not rounded, is
 * compared; the bench's table, a budget for every row (each row once) and every limited metric must
 * exist, every limit must be a finite number >= 0 and every metric a finite ms >= 0 (an invalid one
 * fails even without a limit). Budgets never change to make a run pass.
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

/* a run's GC record is there and every field a finite number (--strict-budget: a missing one is no
 * evidence of none) */
export function gcComplete(g: GcStats | undefined): boolean {
    return !!g && [g.minor, g.major, g.incremental, g.weak, g.count, g.ms].every(Number.isFinite);
}
/* --strict-budget: the checked rows are the requested ones, each once (none missing, none other) */
export function rowSetFailures(rows: readonly BudgetRow[], want: readonly string[]): string[] {
    const out: string[] = [], names = rows.map((r) => r.name);
    for (const w of new Set(want)) {
        const n = names.filter((x) => x === w).length;
        if (n !== 1) out.push('budget row ' + w + ': ' + n + ' rows, want 1');
    }
    if (new Set(want).size !== want.length) out.push('a row was requested more than once: ' + want.join(','));
    for (const x of new Set(names)) if (want.indexOf(x) < 0) out.push('unexpected budget row ' + x);
    return out;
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

function isTable(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null;
}
/* each row's metrics against the bench's limits in the parsed budget file all (in memory: the
 * self-tests pass their own tables); prints one line per checked metric through say. strict: see the
 * header (--strict-budget); otherwise the rounded ratio and a row or metric without a limit unchecked. */
export function checkBudgetTable(bench: string, rows: readonly BudgetRow[], calibrationMs: number, all: unknown, fileLabel: string, say: (s: string) => void, strict: boolean): BudgetCheck {
    const table = isTable(all) ? all[bench] : undefined;
    const limits: Record<string, unknown> = isTable(table) ? table : {};
    const res: BudgetCheck = { file: fileLabel, calibrationMs, ok: true, checked: 0, failures: [], results: [] };
    const fail = (s: string): void => { res.ok = false; res.failures.push(s); };
    const calOk = Number.isFinite(calibrationMs) && calibrationMs > 0;
    if (!calOk) fail('calibration failed (' + calibrationMs + ' ms)');
    if (strict && !isTable(table)) fail('no budget table: ' + bench);
    say('budgets (' + res.file + ', ' + bench + (strict ? ', strict' : '') + '): ms / calibrationMs ' + calibrationMs + ' against the limit');
    const seen = new Set<string>();
    for (const r of rows) {
        let lim: Record<string, unknown> = {};
        if (strict) {
            if (seen.has(r.name)) fail('duplicate row: ' + r.name);
            seen.add(r.name);
            const found = Object.hasOwn(limits, r.name) ? limits[r.name] : undefined;
            if (isTable(found) && Object.keys(found).length) lim = found;
            else fail('no budget: ' + r.name);
            for (const m of Object.keys(lim)) {
                const v = lim[m];
                if (!(typeof v === 'number' && Number.isFinite(v) && v >= 0)) fail('invalid limit: ' + r.name + ' ' + m + ' (' + String(v) + ')');
                else if (!Object.hasOwn(r.metrics, m)) fail('missing metric: ' + r.name + ' ' + m);
            }
        } else {
            const found = limits[r.name];
            if (isTable(found)) lim = found;
        }
        for (const m of Object.keys(r.metrics)) {
            const ms = r.metrics[m]!, raw = strict ? (Object.hasOwn(lim, m) ? lim[m] : undefined) : lim[m];
            const limit = typeof raw === 'number' && (!strict || (Number.isFinite(raw) && raw >= 0)) ? raw : null;
            const valid = Number.isFinite(ms) && ms >= 0;
            const ratio = calOk ? ms / calibrationMs : NaN, value = strict ? ratio : Math.round(ratio * 1e5) / 1e5;
            const ok = limit === null ? !strict || valid : strict ? valid && ratio <= limit : value <= limit;
            res.results.push({ row: r.name, metric: m, ms: Math.round(ms * 1000) / 1000, value, limit, ok });
            if (limit === null) {
                if (!ok) fail('invalid metric: ' + r.name + ' ' + m + ' (' + ms + ' ms)');
                continue;
            }
            res.checked++;
            say((ok ? 'ok   ' : 'FAIL ') + r.name + ' ' + m + ' ' + ms.toFixed(3) + ' ms = ' + value.toFixed(4) + ' (limit ' + limit + ')');
            if (!ok) fail(strict ? r.name + ' ' + m + ' invalid or above limit (' + ms + ' ms, limit ' + limit + ')' : r.name + ' ' + m + ' ' + value + ' > ' + limit);
        }
    }
    if (!res.checked) fail('no row of ' + bench + ' has a budget in ' + res.file);
    say(res.ok ? 'budgets: ' + res.checked + ' within the limits' : 'budgets: ' + res.failures.length + ' FAILED');
    return res;
}
/* checkBudgetTable on the budget file (default perf-budgets.json); strict: --strict-budget */
export function checkBudgets(bench: string, rows: readonly BudgetRow[], calibrationMs: number, file?: string, say?: (s: string) => void, strict = false): BudgetCheck {
    const f = file || BUDGET_FILE, out = say || ((s: string): void => { console.log(s); });
    const all: unknown = JSON.parse(fs.readFileSync(f, 'utf8'));
    return checkBudgetTable(bench, rows, calibrationMs, all, path.relative(process.cwd(), f) || f, out, strict);
}
