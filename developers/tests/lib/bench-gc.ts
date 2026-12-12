'use strict';
/* The V8 garbage collection and the settled heap growth of a bench scene (lib/bench-client.js).
 * After the scene's measured run, while
 * the scene is still live (packets flowing, frames drawing), a separate window of --measure ms:
 *   HeapProfiler.collectGarbage, Runtime.getHeapUsage (settled heap before),
 *   CDP Tracing of the devtools.timeline and v8 categories (the MinorGC and MajorGC events),
 *   HeapProfiler.collectGarbage, Runtime.getHeapUsage (settled heap after).
 * The forced collections sit outside the trace and are not counted; tracing never runs during the
 * frames whose timings the gate judges. The scene's gc: { secs, count, minor, major, ms, msPerSec,
 * heapGrowthMBps } (ms: GC time in the window; heapGrowthMBps: settled heap growth, MB per second:
 * objects that survive a full collection, a leak). */
import fs = require('fs');

/* the DevTools timeline names of V8's collections (category devtools.timeline,v8) */
const GC_EVENTS = ['MinorGC', 'MajorGC'];
interface GcCounts { count: number; minor: number; major: number; ms: number }
interface GcSample extends GcCounts { secs: number; msPerSec: number; heapGrowthMBps: number }
interface GcSpan { name: string; tid: string; start: number; end: number }
type CdpSend = (method: string, params?: Record<string, unknown>) => Promise<Record<string, unknown> | undefined>;

const r2 = (v: number): number => Math.round(v * 100) / 100;

/* a trace event field, narrowed without a cast */
function field(v: object, k: string): unknown {
    return k in v ? Object.getOwnPropertyDescriptor(v, k)?.value : undefined;
}

/* MinorGC / MajorGC trace events (complete X events, or B/E pairs per thread) as spans (us) */
function gcSpans(events: unknown): GcSpan[] {
    const spans: GcSpan[] = [], open = new Map<string, number[]>();
    (Array.isArray(events) ? events : []).forEach((e: unknown) => {
        if (!e || typeof e !== 'object') return;
        const name = field(e, 'name'), ph = field(e, 'ph'), ts = field(e, 'ts'), dur = field(e, 'dur'), tid = String(field(e, 'tid') ?? '');
        if (typeof name !== 'string' || GC_EVENTS.indexOf(name) < 0 || typeof ts !== 'number') return;
        const key = tid + '|' + name, st = open.get(key) || [];
        if (ph === 'X') spans.push({ name, tid, start: ts, end: ts + (typeof dur === 'number' ? dur : 0) });
        else if (ph === 'B') { st.push(ts); open.set(key, st); }
        else if (ph === 'E' && st.length) spans.push({ name, tid, start: st.pop() || 0, end: ts });
    });
    return spans;
}

/* count, minor, major and ms (rounded to 0.01) of the GC events; one inside another counted one (same
 * thread) is counted once */
function gcSummary(events: unknown): GcCounts {
    const out: GcCounts = { count: 0, minor: 0, major: 0, ms: 0 };
    const spans = gcSpans(events).sort((a, b) => (a.tid < b.tid ? -1 : a.tid > b.tid ? 1 : a.start - b.start || b.end - a.end));
    let tid = '', end = -Infinity;
    spans.forEach((s) => {
        if (s.tid === tid && s.start < end) return;
        tid = s.tid; end = s.end;
        out.count++;
        if (s.name === 'MinorGC') out.minor++; else out.major++;
        out.ms += (s.end - s.start) / 1000;
    });
    out.ms = r2(out.ms);
    return out;
}

/* the scene's gc of a window of secs seconds with settled heaps of before and after bytes */
function gcSample(events: unknown, secs: number, before: number, after: number): GcSample {
    const s = gcSummary(events);
    return { secs: r2(secs), ...s, msPerSec: secs > 0 ? r2(s.ms / secs) : 0, heapGrowthMBps: secs > 0 ? Math.round((after - before) / 1048576 / secs * 1000) / 1000 : 0 };
}

/* the console line; no GC events in 4 s or more while the heap grew: the event names may have changed */
function gcText(g: GcSample): string {
    return '    gc: ' + g.count + ' (' + g.minor + '/' + g.major + '), ' + g.ms + ' ms (' + g.msPerSec + ' ms/s), heap ' + (g.heapGrowthMBps >= 0 ? '+' : '') + g.heapGrowthMBps + ' MB/s' +
        (g.count === 0 && g.heapGrowthMBps > 0 && g.secs >= 4 ? ' (warning: no MinorGC/MajorGC trace events; check the names with --gc-dump)' : '');
}

/* the summary table cell: GC n / ms/s / heap MB/s */
function gcCell(g: GcSample | null | undefined): string {
    return g ? g.count + ' / ' + g.msPerSec + ' / ' + g.heapGrowthMBps : '';
}

/* the CDP event sink of the client's socket: Tracing.dataCollected and Tracing.tracingComplete */
class GcTrace {
    events: unknown[] = [];
    done: (() => void) | null = null;
    /* true: a tracing event, taken */
    event(m: { method?: string | undefined; params?: object | undefined }): boolean {
        if (m.method === 'Tracing.dataCollected') {
            const v = m.params ? field(m.params, 'value') : null;
            if (Array.isArray(v)) v.forEach((e: unknown) => this.events.push(e));
            return true;
        }
        if (m.method === 'Tracing.tracingComplete') { if (this.done) this.done(); this.done = null; return true; }
        return false;
    }
}

function usedOf(h: Record<string, unknown> | undefined): number {
    const u = h ? h['usedSize'] : undefined;
    return typeof u === 'number' ? u : 0;
}

/* the window itself (the scene keeps running); dump: a file the GC-named raw events of each scene are
 * appended to (one JSON line per scene), to confirm the event names on a new Chrome */
async function gcWindow(send: CdpSend, trace: GcTrace, ms: number, scene: string, dump?: string): Promise<GcSample> {
    await send('HeapProfiler.enable');
    await send('HeapProfiler.collectGarbage');
    const h0 = usedOf(await send('Runtime.getHeapUsage'));
    trace.events = [];
    const done = new Promise<void>((r) => { trace.done = r; setTimeout(r, ms + 30000); });
    await send('Tracing.start', { traceConfig: { includedCategories: ['devtools.timeline', 'v8'], excludedCategories: ['*'], recordMode: 'recordAsMuchAsPossible' }, transferMode: 'ReportEvents' });
    const t0 = Date.now();
    await new Promise<void>((r) => setTimeout(r, ms));
    const secs = (Date.now() - t0) / 1000;
    await send('Tracing.end');
    await done;
    await send('HeapProfiler.collectGarbage');
    const h1 = usedOf(await send('Runtime.getHeapUsage'));
    await send('HeapProfiler.disable');
    const events = trace.events;
    trace.events = [];
    if (dump) fs.appendFileSync(dump, JSON.stringify({ scene, events: events.filter((e) => !!e && typeof e === 'object' && /GC/.test(String(field(e, 'name')))) }) + '\n');
    return gcSample(events, secs, h0, h1);
}

/* the heap after a forced GC, in bytes (gcWindow's before / after reading; bench-client's --eval
 * extraHeap, 115 P16 L7) */
async function settledHeap(send: CdpSend): Promise<number> {
    await send('HeapProfiler.enable');
    await send('HeapProfiler.collectGarbage');
    const h = usedOf(await send('Runtime.getHeapUsage'));
    await send('HeapProfiler.disable');
    return h;
}

/* the self-check of the benchmark gate (gate, slim): the gc limits gated only on the same GPU and Chrome and an
 * idle machine, the baseline keeps gc, gcSummary of synthetic trace events */
interface GcCheckRow {
    name: string; errors: number; missingStages: string[]; renderMs: { p50: number }; frameMs: { p50: number; p95: number }; glShare: number;
    counts: { draws: number; pointsSubmitted: number }; world: { cells: number }; gc?: { count?: number; ms?: number; msPerSec: number; heapGrowthMBps: number } | undefined;
}
interface GcCheckRun { meta: { gpu: string; browser: string; errors: string[]; calibrationMs: number }; results: GcCheckRow[] }
type GcGate = (base: GcCheckRun, cur: GcCheckRun) => { fail: string[]; info: string[] };
type GcSlim = (r: GcCheckRow) => { gc?: { heapGrowthMBps: number } | undefined };
function gcSelfCheck(gate: GcGate, slim: GcSlim): string[] {
    const fails: string[] = [];
    const ok = (cond: boolean, msg: string) => { if (!cond) fails.push(msg); };
    const row = (): GcCheckRow => ({ name: 's', errors: 0, missingStages: [], renderMs: { p50: 10 }, frameMs: { p50: 4, p95: 20 }, glShare: 1, counts: { draws: 10, pointsSubmitted: 1000 }, world: { cells: 1001 },
        gc: { count: 10, ms: 20, msPerSec: 5, heapGrowthMBps: 0.5 } });
    const run = (f?: (x: GcCheckRow, m: GcCheckRun['meta']) => void): GcCheckRun => { const x = row(), m = { gpu: 'G', browser: '150.0.1', errors: [], calibrationMs: 100 }; if (f) f(x, m); return { meta: m, results: [x] }; };
    const base = run(), gc = (x: GcCheckRow) => x.gc || { msPerSec: 0, heapGrowthMBps: 0 };
    ok(gate(base, run()).fail.length === 0, 'gc: gate fails an identical run');
    ok(gate(base, run((x) => { gc(x).msPerSec = 60; })).fail.length === 1, 'gc: gate passes 12x GC ms/s (over the limit)');
    ok(gate(base, run((x) => { gc(x).msPerSec = 30; })).fail.length === 0, 'gc: gate fails 6x GC ms/s (within the limit)');
    ok(gate(base, run((x) => { gc(x).heapGrowthMBps = 5; })).fail.length === 1, 'gc: gate passes heap growth 5 MB/s (over the limit)');
    ok(gate(base, run((x) => { gc(x).heapGrowthMBps = 2.5; })).fail.length === 0, 'gc: gate fails heap growth 2.5 MB/s (within the limit)');
    const other = gate(base, run((x, m) => { gc(x).msPerSec = 60; gc(x).heapGrowthMBps = 5; m.gpu = 'H'; }));
    ok(other.fail.length === 0 && other.info.some((m) => /GC/.test(m)) && other.info.some((m) => /heap growth/.test(m)), 'gc: gated on another GPU');
    ok(gate(base, run((x, m) => { gc(x).msPerSec = 60; m.calibrationMs = 200; })).fail.length === 0, 'gc: gated on a busy machine');
    const old = run();
    delete old.results[0].gc;
    ok(gate(old, run((x) => { gc(x).msPerSec = 60; })).fail.length === 0 && gate(base, old).fail.length === 0, 'gc: compared with a run or baseline without gc');
    const sl = slim(row());
    ok(!!(sl.gc && sl.gc.heapGrowthMBps === 0.5), 'gc: the baseline keeps gc');
    const ev = [{ name: 'MinorGC', ph: 'X', ts: 1000, dur: 1000, tid: 1 }, { name: 'MajorGC', ph: 'X', ts: 5000, dur: 3000, tid: 1 },
        { name: 'MinorGC', ph: 'X', ts: 6000, dur: 500, tid: 1 }, { name: 'MinorGC', ph: 'B', ts: 10000, tid: 1 }, { name: 'V8.Execute', ph: 'X', ts: 10500, dur: 100, tid: 1 },
        { name: 'MinorGC', ph: 'E', ts: 12000, tid: 1 }];
    const s = gcSummary(ev), e0 = gcSummary([]), e1 = gcSummary(null);
    ok(s.count === 3 && s.minor === 2 && s.major === 1 && s.ms === 6 && e0.count === 0 && e0.ms === 0 && e1.count === 0, 'gc: gcSummary of X, B/E and nested events: ' + JSON.stringify(s));
    const g = gcSample(ev, 2, 0, 1048576);
    ok(g.msPerSec === 3 && g.heapGrowthMBps === 0.5 && gcCell(g) === '3 / 3 / 0.5' && gcCell(null) === '', 'gc: gcSample ms/s and heap MB/s: ' + JSON.stringify(g));
    const tr = new GcTrace();
    ok(tr.event({ method: 'Tracing.dataCollected', params: { value: ev } }) && tr.events.length === ev.length && !tr.event({ method: 'Page.loadEventFired' }), 'gc: the trace sink takes Tracing.dataCollected');
    return fails;
}

const api = { GC_EVENTS, gcSummary, gcSample, gcText, gcCell, gcWindow, settledHeap, gcSelfCheck, GcTrace };
export = api;
