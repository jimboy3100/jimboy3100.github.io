/* WebGL text texture and skin canvas checks: the text cache byte budget and trim (lmTextTexBudget,
 * lmTextCacheEvict), the per-cell mass texture redraw rule and pool (lmMassTexDue, lmMassLag,
 * lmMassPoolTrim), the frame-budgeted skin canvas queue and its cap (lmSkinJobPick, lmSkinJobsRun,
 * lmSkinJobDrop), plus the methods that use them (getOrCreateTextTexture, _lmMassTexture,
 * _lmTextFrameBegin, _lmTextIdle, _lmSkinJobAdd ...) run against stubs, with stress runs of
 * hundreds of fresh / overdue cells and 500 finished skin downloads, and a tab visibility change.
 * The code is taken from ogario/ogario.v4.js.
 * node developers/tests/textskin.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import ast = require('./lib/source-ast');
import vm = require('vm');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js')));
const ts = ast.loadCompiler(), srcSf = ast.sourceAst(ts, src, 'ogario.v4.js');
function block(i: number): string {
    let d = 0, j = src.indexOf('{', i);
    for (let k = j; k < src.length; k++) {
        if (src[k] === '{') d++;
        else if (src[k] === '}' && !--d) return src.slice(i, k + 1);
    }
    throw Error('unbalanced block at ' + i);
}
function grab(name: string): string {
    return ast.functionSource(ts, srcSf, name);
}
/* an object-literal method (8 spaces in): returned as "name: function (...) {...}" */
function method(name: string): string {
    const i = src.indexOf('\n        ' + name + '(');
    if (i < 0) throw Error(name + ' not found');
    const body = block(i + 9);
    return name + ': function ' + body.slice(name.length);
}
interface TextPoolEntry { bytes: number; frame: number | undefined }
interface SkinQueueJob { id: string; seen: number }
interface PureTextCtx {
    console: Console;
    lmTextTexBudget?(mem: number | undefined): number;
    lmTextCacheEvict?(m: Map<string, TextPoolEntry>, b: number, maxCount: number, maxBytes: number, curFrame: number, limit?: number): string[];
    lmMassTexDue?(e: { txt: string; style: string; at: number; due: number } | null, txt: string, style: string, now: number, spent: number, budget: number, forced: number, maxForced: number, busy?: boolean): number;
    lmMassLag?(waiting: number, perFrame: number, frameMs: number, minLag: number): number;
    lmMassDue?(now: number, lag: number, rnd: number): number;
    lmMassPoolTrim?(pool: Map<string, { bytes: number; frame: number }>, bytes: number, budget: number, curFrame: number, staleFrames: number, keepAfterFrame: number, limit: number): string[];
    lmSkinJobDrop?(list: SkinQueueJob[], now: number, maxAge: number, softCap: number, hardCap?: number, frameAge?: number): SkinQueueJob[];
    lmSkinJobPick?(list: SkinQueueJob[], now: number, maxAge: number): number;
    lmSkinJobsRun?(q: SkinQueueJob[], budget: number, avg: number, clock: () => number, now: number, maxAge: number, fn: (j: SkinQueueJob) => void): number;
    lmSkinSlack?(): number;
}
const C: PureTextCtx = { console };
vm.createContext(C);
vm.runInContext(['lmTextTexBudget', 'lmTextCacheEvict', 'lmMassTexDue', 'lmMassDue', 'lmMassLag', 'lmMassPoolTrim', 'lmSkinJobPick', 'lmSkinJobsRun', 'lmSkinJobDrop', 'lmSkinSlack'].map(grab).join('\n'), C);
let failed = 0;
const check = (name: string, ok: boolean): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) failed++; };
const MB = 1048576;

/* ---- text cache byte budget ---- */
check('budget: 32 MB when the device memory is unknown', C.lmTextTexBudget!(undefined) === 32 * MB && C.lmTextTexBudget!(NaN) === 32 * MB && C.lmTextTexBudget!(0) === 32 * MB);
check('budget: 8 MB per GB, 16..64 MB', C.lmTextTexBudget!(4) === 32 * MB && C.lmTextTexBudget!(0.5) === 16 * MB && C.lmTextTexBudget!(8) === 64 * MB && C.lmTextTexBudget!(32) === 64 * MB);

const mk = (list: Array<[string, number, number | undefined]>): [Map<string, TextPoolEntry>, number] => {
    const m = new Map<string, TextPoolEntry>(); let b = 0;
    for (const [k, bytes, frame] of list) { m.set(k, { bytes, frame }); b += bytes; }
    return [m, b];
};
let [m, b] = mk([['a', 4 * MB, 1], ['b', 4 * MB, 2], ['c', 1 * MB, 3], ['d', 1 * MB, 9]]);
check('within count and bytes: nothing evicted', C.lmTextCacheEvict!(m, b, 500, 32 * MB, 9).length === 0);
check('over the byte budget: the least recently used go first until under it', C.lmTextCacheEvict!(m, b, 500, 6 * MB, 9).join() === 'a' && C.lmTextCacheEvict!(m, b, 500, 5 * MB, 9).join() === 'a,b');
check('over the count: oldest first until the count fits', C.lmTextCacheEvict!(m, b, 2, 64 * MB, 9).join() === 'a,b');
check('entries drawn in the current/previous frame are never evicted', C.lmTextCacheEvict!(m, b, 500, 1 * MB, 3).join() === 'a,b');
check('evict does not change the map', m.size === 4);
check('entries without a frame stamp can be evicted', C.lmTextCacheEvict!(mk([['x', 5 * MB, undefined], ['y', 1, 5]])[0], 5 * MB + 1, 500, MB, 5).join() === 'x');
/* the old count-only rule kept 500 textures of up to 4 MB: 2 GB */
[m, b] = mk(Array.from({ length: 500 }, (_, i) => ['k' + i, 4 * MB, i]));
const ev = C.lmTextCacheEvict!(m, b, 500, 32 * MB, 1000);
check('500 large textures: trimmed to the byte budget (8 x 4 MB kept)', ev.length === 492 && ev[0] === 'k0' && ev[491] === 'k491');
check('limit: at most limit keys per call', C.lmTextCacheEvict!(m, b, 500, 32 * MB, 1000, 64).length === 64);

/* ---- mass texture redraw rule: 0 no, 1 in budget, 2 over budget (counted) ---- */
const e = { txt: '1234', style: 's', at: 1000, due: 1100 };
check('new cell under the budget: drawn', C.lmMassTexDue!(null, '1', 's', 0, 0, 2, 0, 6) === 1);
check('same text and style: not drawn again', C.lmMassTexDue!(e, '1234', 's', 5000, 0, 2, 0, 6) === 0);
check('new value under the frame budget: drawn', C.lmMassTexDue!(e, '1235', 's', 1001, 1.5, 2, 0, 6) === 1);
check('new value over the budget, before its deadline: waits', C.lmMassTexDue!(e, '1235', 's', 1050, 2.5, 2, 0, 6) === 0);
check('over the budget: past its deadline, a new cell, a new style are urgent', C.lmMassTexDue!(e, '1235', 's', 1100, 9, 2, 0, 6) === 2 &&
    C.lmMassTexDue!(null, '1', 's', 0, 9, 2, 5, 6) === 2 && C.lmMassTexDue!(e, '1234', 't', 1001, 9, 2, 0, 6) === 2);
check('busy (some deferred last frame): the budget goes to urgent ones only', C.lmMassTexDue!(e, '1235', 's', 1050, 0, 2, 0, 6, true) === 0 && C.lmMassTexDue!(e, '1235', 's', 1100, 0, 2, 0, 6, true) === 1);
check('over the budget: no more than maxForced urgent redraws per frame', C.lmMassTexDue!(e, '1235', 's', 5000, 9, 2, 6, 6) === 0 && C.lmMassTexDue!(null, '1', 's', 0, 9, 2, 6, 6) === 0);
check('lag: 100 ms normally; about one round through the waiting cells when busy; at most 2 s', C.lmMassLag!(0, 5, 16, 100) === 100 && C.lmMassLag!(380, 14, 16, 100) === 380 / 14 * 16 && C.lmMassLag!(1e6, 1, 16, 100) === 2000 && C.lmMassLag!(50, 0, 16, 100) === 800);
check('deadline: 100-150 ms after the redraw', C.lmMassDue!(1000, 100, 0) === 1100 && C.lmMassDue!(1000, 100, 1) === 1150);

/* ---- mass pool trim ---- */
{
    const pool = new Map<string, { bytes: number; frame: number }>();
    let bytes = 0;
    const items: Array<[string, number, number]> = [['old', 1, 10], ['a', 1, 95], ['b', 1, 98], ['cur', 1, 99], ['cur2', 1, 100]];
    items.forEach(([k, by, fr]) => { pool.set(k, { bytes: by, frame: fr }); bytes += by; });
    check('pool trim: only stale ones while under the byte budget', C.lmMassPoolTrim!(pool, bytes, 100, 100, 60, 99, 64).join() === 'old');
    check('pool trim: over the budget, least recently drawn next, never the last two frames', C.lmMassPoolTrim!(pool, bytes, 1, 100, 60, 99, 64).join() === 'old,a,b');
    check('pool trim: limit', C.lmMassPoolTrim!(pool, bytes, 1, 100, 60, 99, 2).length === 2 && pool.size === 5);
}
/* PX-77: the scan stops at the limit and keeps budget candidates only while over the budget;
 * the same keys in the same order as the version before it on 2,000 random pools */
{
    type PoolE = { bytes: number; frame: number };
    const oldTrim = new vm.Script('(' + [
        'function (pool, bytes, maxBytes, frame, staleFrames, keepFrame, limit) {',
        '    var out = [], rest = [];',
        '    pool.forEach(function (e, k) {',
        '        if (out.length >= limit) return;',
        '        if (frame - e.frame > staleFrames) { out.push(k); bytes -= e.bytes || 0; }',
        '        else if (e.frame < keepFrame) rest.push([k, e]);',
        '    });',
        '    if (bytes > maxBytes && out.length < limit) {',
        '        rest.sort(function (a, b) { return a[1].frame - b[1].frame; });',
        '        for (var i = 0; i < rest.length && bytes > maxBytes && out.length < limit; i++) { out.push(rest[i][0]); bytes -= rest[i][1].bytes || 0; }',
        '    }',
        '    return out;',
        '}'].join('\n') + ')').runInContext(C) as (p: Map<string, PoolE>, b: number, mb: number, f: number, s: number, k: number, l: number) => string[];
    let seed = 0x5eed74;
    const rnd = (): number => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const ri = (n: number): number => Math.floor(rnd() * n);
    let mismatch = 0, first = '';
    for (let c = 0; c < 2000; c++) {
        const pool = new Map<string, PoolE>(), frame = 1000 + ri(200);
        let bytes = 0;
        for (let i = 0, n = ri(400); i < n; i++) {
            const by = ri(4) ? ri(5000) : 0;
            pool.set('k' + i, { bytes: by, frame: frame - ri(150) });
            bytes += by;
        }
        const maxBytes = ri(3) ? ri(bytes + 1) : bytes + ri(1000), stale = 1 + ri(90), keep = frame - ri(4), limit = ri(80);
        const want = oldTrim(pool, bytes, maxBytes, frame, stale, keep, limit).join(), got = C.lmMassPoolTrim!(pool, bytes, maxBytes, frame, stale, keep, limit).join();
        if (want !== got) { mismatch++; if (!first) first = 'case ' + c + ': ' + want + ' / ' + got; }
    }
    check('pool trim (PX-77): the same ordered keys as the previous version on 2,000 random pools' + (first ? ': ' + first : ''), mismatch === 0);
    /* entries visited: forEach callbacks or iterator steps */
    class VisitMap extends Map<string, PoolE> {
        visits = 0;
        constructor() { super(); }
        override forEach(f: (v: PoolE, k: string, m: Map<string, PoolE>) => void, t?: unknown): void { super.forEach((v, k, m) => { this.visits++; f.call(t, v, k, m); }); }
        override [Symbol.iterator](): IterableIterator<[string, PoolE]> {
            const it = super[Symbol.iterator](), self = this;
            const step: IterableIterator<[string, PoolE]> = { next() { const s = it.next(); if (!s.done) self.visits++; return s; }, [Symbol.iterator]() { return step; } };
            return step;
        }
    }
    const big = (frameOf: (i: number) => number): VisitMap => { const p = new VisitMap(); for (let i = 0; i < 4000; i++) p.set('k' + i, { bytes: 10, frame: frameOf(i) }); return p; };
    const allStale = big(() => 0), stale64 = C.lmMassPoolTrim!(allStale, 40000, 1e9, 1000, 60, 999, 64);
    check('pool trim (PX-77): 4,000 stale entries, limit 64: the scan stops after 64 (' + allStale.visits + ' visited), the first 64 keys',
        stale64.length === 64 && stale64[63] === 'k63' && allStale.visits <= 65);
    const under = big(() => 900), none = C.lmMassPoolTrim!(under, 40000, 1e9, 1000, 200, 999, 64);
    check('pool trim (PX-77): under the budget nothing is evicted', none.length === 0 && under.visits === 4000);
}

/* ---- skin job cap ---- */
{
    const J = (id: string, seen: number): SkinQueueJob => ({ id, seen });
    const list = [J('a', 0), J('b', 4500), J('vis', 4900), J('c', 0), J('d', 3000)];
    check('skin cap: under the cap nothing dropped', C.lmSkinJobDrop!(list, 5000, 1000, 5).length === 0);
    check('skin cap: least recently asked for first (oldest of equal ones), never on screen', C.lmSkinJobDrop!(list, 5000, 1000, 2).map((j) => j.id).join() === 'a,c,d');
    check('skin cap: on-screen jobs are kept even over the cap', C.lmSkinJobDrop!([J('v1', 4999), J('v2', 4998)], 5000, 1000, 0).length === 0);
    /* hard ceiling: 2 x the soft cap, then recent ones go too (least recently asked for first),
     * except those asked for in this frame (last 50 ms) */
    const recent = (n: number, now: number) => Array.from({ length: n }, (_, i) => J('r' + i, now - 100 - (i % 800)));
    let rj = recent(200, 5000);
    let rd = C.lmSkinJobDrop!(rj, 5000, 1000, 96, 192, 50);
    check('hard cap: 200 recent jobs, soft 96 / hard 192: 8 dropped, the least recently asked for', rd.length === 8 && rd.every((j) => j.seen <= 5000 - 100 - 192));
    rj = recent(500, 5000).concat(Array.from({ length: 20 }, (_, i) => J('now' + i, 4990)));
    rd = C.lmSkinJobDrop!(rj, 5000, 1000, 96, 192, 50);
    check('hard cap: 500 recent + 20 drawn this frame: back to 192, the 20 kept', rj.length - rd.length === 192 && !rd.some((j) => j.id.startsWith('now')));
    check('hard cap: only jobs drawn this frame over it: kept', C.lmSkinJobDrop!(Array.from({ length: 300 }, (_, i) => J('f' + i, 4999)), 5000, 1000, 96, 192, 50).length === 0);
    check('hard cap: old jobs still go first', C.lmSkinJobDrop!([J('o', 0)].concat(recent(200, 5000)), 5000, 1000, 96, 192, 50)[0].id === 'o');
}

/* ---- skin canvas queue ---- */
const jobs = (list: Array<[string, number]>): SkinQueueJob[] => list.map(([id, seen]) => ({ id, seen }));
check('pick: nothing to do', C.lmSkinJobPick!([], 0, 1000) === -1);
check('pick: oldest when none is on screen', C.lmSkinJobPick!(jobs([['a', 0], ['b', 0]]), 5000, 1000) === 0);
check('pick: oldest one seen by a draw in the last second first', C.lmSkinJobPick!(jobs([['a', 0], ['b', 3000], ['c', 4500], ['d', 4800]]), 5000, 1000) === 2);
check('pick: a stamp older than a second is not on screen', C.lmSkinJobPick!(jobs([['a', 0], ['b', 3000]]), 5000, 1000) === 0);

/* fake clock: each job costs its own ms */
function runFrame(q: SkinQueueJob[], cost: (j: SkinQueueJob) => number, budget: number, avg: number, now: number) {
    let t = 0;
    const done: string[] = [];
    const a = C.lmSkinJobsRun!(q, budget, avg, () => t, now, 1000, (j) => { done.push(j.id); t += cost(j); });
    return { done, avg: a };
}
let q = jobs(Array.from({ length: 30 }, (_, i) => ['j' + i, 0]));
let r = runFrame(q, () => 1, 4, 0, 5000);
check('budget: 1 ms jobs, 4 ms per frame (the next runs only when it fits)', r.done.length === 4 && q.length === 26 && r.avg === 1);
r = runFrame(q, () => 1, 4, r.avg, 5000);
check('budget: the rest waits for the next frames, in order', r.done.join() === 'j4,j5,j6,j7');
q = jobs([['big', 0], ['b', 0]]);
r = runFrame(q, (j) => j.id === 'big' ? 30 : 1, 4, 0, 5000);
check('the first job of a frame always runs, even a slow one', r.done.join() === 'big' && q.length === 1);
r = runFrame(q, () => 1, 4, r.avg, 5000);
check('a slow average still lets one job per frame run', r.done.join() === 'b' && q.length === 0);
q = jobs([['off1', 0], ['off2', 0], ['vis', 4990], ['off3', 0]]);
r = runFrame(q, () => 1, 2, 0, 5000);
check('on-screen skins go first, then the oldest', r.done.join() === 'vis,off1');
q = [{ id: 'bad', seen: 0 }, { id: 'ok', seen: 0 }];
let t2 = 0;
const ran: string[] = [];
C.lmSkinJobsRun!(q, 4, 0, () => t2, 0, 1000, (j) => { ran.push(j.id); if (j.id === 'bad') throw Error('x'); });
check('a throwing job does not stop the queue', ran.join() === 'bad,ok' && q.length === 0);

/* ---- the application skin job methods (stubs) ---- */
const tick = () => new Promise<void>((r) => setImmediate(r));
async function skinMethods(): Promise<void> {
    const raf: Array<(() => void) | null> = [], timers: Array<() => void> = [], listeners: Record<string, () => void> = {};
    let dnow = 10000;
    const app: {
        _lmSkinJobMax?: number; _lmSkinDecodeMax?: number; _lmSkinDecodeMs?: number;
        customSkinsCache: Record<string, unknown>; cacheQueue: string[]; cacheQueue2: string[]; cacheQueue3: string[]; cacheQueue4: string[]; cacheQueueSkinAnimated: string[];
        _pendingSkinLoads: Set<string>; touched: string[]; trims: number;
        _lmSkinJobs: unknown[]; _lmSkinJobMap: Map<string, unknown>; _lmSkinDecoding: number;
        _lmSkinDecodeWait: Array<{ url: string }>; _lmSkinJobRaf: number; _lmSkinJobRafKind: string;
        _lmTouchSkin(u: string): void; _lmTrimSkinCache(): void;
        cacheSkin(): void; cacheSkin2(): void; cacheSkin3(): void; cacheSkin4(): void; cacheSkinAnimated(): void;
        _lmSkinJobAdd?(cache: Record<string, unknown>, url: string, img: unknown, mode: string | boolean | undefined, vis: boolean): void;
        _lmSkinJobsSchedule?(): void;
    } = {} as never;
    const sb: {
        app: Record<string, unknown>; Map: MapConstructor; Date: { now(): number }; performance: { now(): number };
        document: { hidden: boolean; addEventListener(t: string, f: () => void): void };
        requestAnimationFrame(f: () => void): number; cancelAnimationFrame(id: number): void;
        setTimeout(f: () => void, ms?: number): number; clearTimeout(id: number): void;
        lmSkinJobsRun: PureTextCtx['lmSkinJobsRun']; lmSkinJobPick: PureTextCtx['lmSkinJobPick'];
        lmSkinJobDrop: PureTextCtx['lmSkinJobDrop']; lmSkinSlack: PureTextCtx['lmSkinSlack']; lmSkinWant: Record<string, number>;
    } = { app: {}, Map, Date: { now: () => dnow }, performance: { now: () => 0 },
        document: { hidden: false, addEventListener: (t, f) => { listeners[t] = f; } },
        requestAnimationFrame: (f) => { raf.push(f); return raf.length; }, cancelAnimationFrame: (id) => { raf[id - 1] = null; },
        /* the job timer (16 ms) is run by the checks; a decode deadline (_lmSkinDecodeMs, 8 s) is kept
         * apart and never fires here (skincache.js checks it with fake timers) */
        setTimeout: (f, ms) => { if (ms !== undefined && ms >= 1000) return -1; timers.push(f); return 1000 + timers.length; }, clearTimeout: () => { },
        lmSkinJobsRun: C.lmSkinJobsRun, lmSkinJobPick: C.lmSkinJobPick, lmSkinJobDrop: C.lmSkinJobDrop, lmSkinSlack: C.lmSkinSlack,
        /* the bit of each skin canvas purpose in a job's want (app-skin-jobs.js lmSkinWant) */
        lmSkinWant: { 'cell-first': 1, 'cell-second': 2, thumbnail: 4, badge: 8, 'legacy-whole': 16 } };
    vm.createContext(sb);
    /* the skin queues' clock (lmClockMs), on this sandbox's performance.now */
    vm.runInContext(grab('lmClockMs'), sb);
    vm.runInContext('Object.assign(app, {' + ['_lmSkinJobAdd', '_lmSkinJobTrim', '_lmSkinJobDropOne', '_lmSkinDecodeNext', '_lmSkinJobsSchedule', '_lmSkinJobRun', '_lmSkinWantOf', '_lmSkinCanvases'].map(method).join(',\n') + '});', sb);
    const made: string[] = [];
    const realApp = sb.app as unknown as typeof app;
    Object.assign(realApp, {
        _lmSkinJobMax: 96, _lmSkinDecodeMax: 6, _lmSkinDecodeMs: 8000,
        customSkinsCache: {} as Record<string, unknown>, cacheQueue: [] as string[], cacheQueue2: [] as string[], cacheQueue3: [] as string[], cacheQueue4: [] as string[], cacheQueueSkinAnimated: [] as string[],
        _pendingSkinLoads: new Set<string>(), touched: [] as string[], trims: 0,
        _lmTouchSkin(u: string) { this.touched.push(u); }, _lmTrimSkinCache() { this.trims++; },
        cacheSkin() { while (this.cacheQueue.length) made.push('c:' + this.cacheQueue.shift()); },
        cacheSkin2() { while (this.cacheQueue2.length) made.push('c2:' + this.cacheQueue2.shift()); },
        cacheSkin3() { while (this.cacheQueue3.length) made.push('c3:' + this.cacheQueue3.shift()); },
        cacheSkin4() { while (this.cacheQueue4.length) made.push('c4:' + this.cacheQueue4.shift()); },
        cacheSkinAnimated() { while (this.cacheQueueSkinAnimated.length) made.push('ca:' + this.cacheQueueSkinAnimated.shift()); }
    });
    const runRaf = (): void => { const f = raf.shift(); if (f) f(); };
    const img1 = { id: 1 }, img2 = { id: 2 };
    realApp._pendingSkinLoads.add('u1');
    realApp._lmSkinJobAdd!(realApp.customSkinsCache, 'u1', img1, undefined, true);
    realApp._lmSkinJobAdd!(realApp.customSkinsCache, 'u1', img2, undefined, true);
    check('job: nothing is published or made inside the load callback', !realApp.customSkinsCache.u1 && made.length === 0 && realApp._pendingSkinLoads.has('u1'));
    check('job: one rAF scheduled, one job per URL', raf.length === 1 && realApp._lmSkinJobs.length === 1);
    runRaf();
    check('job: published from the frame, first image wins, then stamped and trimmed', realApp.customSkinsCache.u1 === img1 && realApp.touched.join() === 'u1' && realApp.trims === 1);
    check('job: the canvas of a plain skin (512 px; the 64 px thumbnail only when asked for, #74 PX-SKIN-VARIANT-DEMAND 3) and no longer pending', made.join() === 'c:u1' && !realApp._pendingSkinLoads.has('u1') && !realApp._lmSkinJobMap.has('u1'));
    made.length = 0;
    realApp._lmSkinJobAdd!(realApp.customSkinsCache, 'u2', {}, true, false);
    realApp._lmSkinJobAdd!(realApp.customSkinsCache, 'u3', {}, 'fbSkin', false);
    realApp._lmSkinJobAdd!(realApp.customSkinsCache, 'u4', {}, 'animatedSkins', false);
    check('jobs added in one burst share one rAF', raf.length === 1);
    runRaf();
    check('2-frame sheet: its first frame (the second only when drawn, #74 PX-SKIN-VARIANT-DEMAND 5); fbSkin: the badge; animatedSkins: the whole picture (no thumbnail)', made.join() === 'c:u2,c4:u3,ca:u4');

    /* image.decode(): queued only after it settles */
    let resolve!: () => void;
    realApp._lmSkinJobAdd!(realApp.customSkinsCache, 'u5', { decode: () => new Promise<void>((r) => { resolve = r; }) }, undefined, false);
    check('decode: not queued before decode() settles', raf.length === 0 && !realApp._lmSkinJobs.length && realApp._lmSkinDecoding === 1);
    resolve();
    await tick();
    check('decode: queued after decode() resolves', raf.length === 1 && realApp._lmSkinJobs.length === 1 && realApp._lmSkinDecoding === 0);
    runRaf();
    realApp._lmSkinJobAdd!(realApp.customSkinsCache, 'u6', { decode: () => Promise.reject(Error('bad')) }, undefined, false);
    await tick();
    check('decode: a rejected decode() still makes the canvases', raf.length === 1);
    runRaf();
    check('decode: published', !!realApp.customSkinsCache.u6);

    /* decode concurrency and the job cap */
    const res: Array<() => void> = [];
    realApp._lmSkinDecodeMax = 2;
    realApp._lmSkinJobMax = 5;
    for (let i = 0; i < 8; i++) {
        realApp._pendingSkinLoads.add('d' + i);
        realApp._lmSkinJobAdd!(realApp.customSkinsCache, 'd' + i, { decode: () => new Promise<void>((r) => res.push(r)) }, undefined, i === 6);
    }
    check('decodes: at most _lmSkinDecodeMax at once', realApp._lmSkinDecoding === 2 && res.length === 2);
    check('cap: waiting jobs beyond the cap dropped, least recently asked for first, on-screen kept',
        realApp._lmSkinDecodeWait.length === 5 && realApp._lmSkinJobMap.size === 7 && realApp._lmSkinJobMap.has('d6') && !realApp._lmSkinJobMap.has('d2') && realApp._lmSkinJobMap.has('d3'));
    check('cap: a dropped skin is no longer pending (asked for again later: from _skinMemoryCache)', !realApp._pendingSkinLoads.has('d2') && realApp._pendingSkinLoads.has('d6'));
    res.shift()!();
    await tick();
    check('decodes: the next starts when one settles, on-screen first', realApp._lmSkinDecoding === 2 && res.length === 2 && !realApp._lmSkinDecodeWait.some((j) => j.url === 'd6'));
    while (res.length) { res.shift()!(); await tick(); }
    for (let f = 0; f < 10 && raf.length; f++) runRaf();
    /* 7 decoded jobs reach the queue frame together: it trims them to the cap (5) first,
     * dropping the least recently asked-for ones, never the on-screen d6 */
    const madeD = ['d0', 'd1', 'd3', 'd4', 'd5', 'd6', 'd7'].filter((u) => realApp.customSkinsCache[u]);
    check('decodes: the queue frame trims to the cap, then every kept job is made', madeD.length === 5 && madeD.includes('d6') && !realApp._lmSkinJobMap.size && realApp._lmSkinDecoding === 0);
    realApp._lmSkinDecodeMax = 6;
    realApp._lmSkinJobMax = 96;

    /* stress: 500 finished downloads in one burst */
    for (let i = 0; i < 500; i++) realApp._lmSkinJobAdd!(realApp.customSkinsCache, 's' + i, {}, undefined, i % 50 === 0);
    check('burst: queued jobs held at the cap (+ on-screen ones)', realApp._lmSkinJobs.length <= 96 + 10 && realApp._lmSkinJobMap.size === realApp._lmSkinJobs.length);
    check('burst: on-screen ones kept', [0, 50, 100, 450].every((i) => realApp._lmSkinJobMap.has('s' + i)));
    for (let f = 0; f < 200 && raf.length; f++) runRaf();
    /* 300 jobs all asked for by draws (recent: the soft cap keeps them), added in one go */
    const asked: string[] = [];
    for (let i = 0; i < 300; i++) { realApp._lmSkinJobAdd!(realApp.customSkinsCache, 'h' + i, {}, undefined, true); asked.push('h' + i); dnow += 1; }
    check('hard cap: 300 recent jobs held at 2 x 96 while they arrive', realApp._lmSkinJobs.length === 192);
    /* they age in the queue without new arrivals: the next queue frame trims again */
    dnow += 2000;
    raf.length = 0;
    realApp._lmSkinJobRaf = 0;
    realApp._lmSkinJobsSchedule!();
    runRaf();
    check('aged jobs: trimmed back to the soft cap on the next queue frame (no new job needed)', asked.filter((u) => realApp.customSkinsCache[u]).length === 96 && !realApp._lmSkinJobMap.size);

    /* visibility: a frame asked for before the tab hid is swapped for a timer */
    for (let f = 0; f < 200 && raf.length; f++) runRaf();
    realApp._lmSkinJobAdd!(realApp.customSkinsCache, 'v1', {}, undefined, false);
    check('visible: an animation frame is asked for', raf.length === 1 && realApp._lmSkinJobRafKind === 'raf');
    sb.document.hidden = true;
    listeners.visibilitychange();
    check('hidden: the frame is cancelled and a timer runs instead', raf[0] === null && realApp._lmSkinJobRafKind === 'timer' && timers.length === 1);
    timers.shift()!();
    check('hidden: the skin is made by the timer', !!realApp.customSkinsCache.v1);
    realApp._lmSkinJobAdd!(realApp.customSkinsCache, 'v2', {}, undefined, false);
    check('hidden: new jobs use a timer too', realApp._lmSkinJobRafKind === 'timer' && timers.length === 1);
    sb.document.hidden = false;
    listeners.visibilitychange();
    timers.shift()!();
    check('visible again: nothing stuck', !!realApp.customSkinsCache.v2 && !realApp._lmSkinJobMap.size);
}

/* ---- getOrCreateTextTexture / _lmMassTexture with a stub GL ---- */
function textMethods(): void {
    let texId = 0;
    const calls: string[] = [];
    const gl = {
        TEXTURE_2D: 1, RGBA: 2, UNSIGNED_BYTE: 3, TEXTURE_MIN_FILTER: 4, TEXTURE_MAG_FILTER: 5, LINEAR: 6, TEXTURE_WRAP_S: 7, TEXTURE_WRAP_T: 8, CLAMP_TO_EDGE: 9,
        createTexture: () => ({ id: ++texId }), deleteTexture: (t: { id: number }) => calls.push('del' + t.id), bindTexture: () => { },
        texImage2D: () => calls.push('img'), texSubImage2D: () => calls.push('sub'), texParameteri: () => { }, isContextLost: () => false,
        /* the GPU copy of an adopted label (_lmTextAdopt) */
        READ_FRAMEBUFFER: 10, COLOR_ATTACHMENT0: 11, TEXTURE0: 12, TEXTURE1: 13, TEXTURE_2D_ARRAY: 14,
        createFramebuffer: () => ({ fb: true }), bindFramebuffer: () => { }, framebufferTexture2D: () => { }, activeTexture: () => { },
        copyTexSubImage3D: () => calls.push('copy')
    };
    const canvas = { width: 0, height: 0 };
    let now = 0, rasterCost = 0, rnd = 0, clockReads = 0;
    const tctx = { font: '', measureText: (t: string) => { now += rasterCost; return { width: t.length * 50 }; }, setTransform() { }, clearRect() { }, scale() { }, strokeText() { }, fillText() { } };
    type TimerFn = (() => void) & { dead?: boolean };
    const timers: TimerFn[] = [];
    let dnow = 100000;
    /* the text pass hold times run on performance.now (lmClockMs), not on Date.now */
    const later = (ms: number): void => { dnow += ms; now += ms; };
    const fakeMath = Object.create(Math) as Math;
    fakeMath.random = () => rnd;
    interface MassEntry { tex: { id: number }; txt: string; w: number; at: number; due: number; bytes: number; frame: number }
    interface TextCacheEntry { w: number; h: number; bytes: number; frame: number }
    interface TextRenderer {
        _lmPixi: { text: Record<string, unknown>; lost: boolean; gl: typeof gl; frameN: number }; _lmTextAtlasOff: boolean;
        _lmPixiTextOwnPut(e: { tex: { id: number } | null; w: number; h: number }, w: number, h: number): boolean;
        glTextCache: Map<string, TextCacheEntry>; glTextCacheMaxSize: number;
        _lmTextBytes: number; _lmMassTex: Map<unknown, MassEntry>; _lmMassBytes: number; _textCanvas: typeof canvas; _textCtx: typeof tctx;
        _lmTextBudget: number; _lmTextFrame: number; _lmTextIdleTimer: number;
        _lmMassSpent?: number; _lmMassForced?: number; _lmTextIdleDraining?: boolean;
        _lmTextFrameBegin(): void;
        getOrCreateTextTexture(txt: string, font: string, fg: string, bg: string, lw: number): TextCacheEntry | null;
        _lmMassTexture(cell: unknown, txt: string, font: string, fg: string, bg: string, lw: number): MassEntry | null;
    }
    const sb: {
        r: TextRenderer | null; Map: MapConstructor; Date: { now(): number }; Math: Math; parseInt: typeof parseInt; Infinity: number;
        window: { navigator: Record<string, unknown>; _lmFontRev?: number }; performance: { now(): number };
        setTimeout(f: () => void): TimerFn; clearTimeout(t: TimerFn | null | undefined): void;
    } = { r: null, Map, Date: { now: () => dnow }, Math: fakeMath, parseInt, Infinity, window: { navigator: {} }, performance: { now: () => { clockReads++; return now; } },
        setTimeout: (f) => { const t: TimerFn = () => { if (!t.dead) f(); }; timers.push(t); return t; }, clearTimeout: (t) => { if (t) t.dead = true; } };
    vm.createContext(sb);
    vm.runInContext(['lmClockMs', 'lmTextTexBudget', 'lmTextCacheEvict', 'lmMassTexDue', 'lmMassDue', 'lmMassLag', 'lmMassPoolTrim', 'lmTextAtlasNew', 'lmTextAtlasAlloc', 'lmTextAtlasFree', 'lmTextAtlasLayers', 'lmTextAtlasStep', 'lmTextAtlasMaxPages'].map(grab).join('\n'), sb);
    vm.runInContext('r = {' + ['getOrCreateTextTexture', '_lmTextCached', '_lmRasterImage', '_lmRasterText', '_lmLabelBase', '_lmMassTexture', '_lmTextFrameBegin', '_lmTextIdle', '_lmTextStore', '_lmTextRelease', '_lmTextAtlasGet', '_lmTextAtlasSlot', '_lmTextAtlasReclaim', '_lmTextAdopt', '_lmTextAtlasBankOf', '_lmTextGl', '_lmTextOk', '_lmTextOwnFree', '_lmTextAtlasPut', '_lmTextAtlasDrop', '_lmTextQuadAt', '_lmGlStReset', '_lmRawGlLost', '_lmRawGlMaxLayers', '_lmRawGlArrayInit', '_lmRawGlFence', '_lmRawGlSyncDone', '_lmRawGlSyncFree', '_lmRawGlOom', '_lmRawGlUnit0', '_lmRawGlAdopt', '_lmRawGlAtlasPut', '_lmRawGlStageCopy', '_lmRawGlAtlasFree'].map(method).join(',\n') + '};', sb);
    const r = sb.r!;
    /* the PixiJS raw context: an own label texture is a texture source there (_lmPixiTextOwnPut),
     * counted here as an upload (img: new size, sub: same size); the label atlas is tested on
     * its own below, so these labels take own textures (_lmTextAtlasOff) */
    const reset = () => Object.assign(r, { _lmPixi: { text: {}, lost: false, gl, frameN: 0 }, _lmTextAtlasOff: true,
        _lmPixiTextOwnPut(e: { tex: { id: number } | null; w: number; h: number; pxSrc?: { destroy(): void } | null }, w: number, h: number) {
            const fresh = !e.tex;
            if (fresh) {
                /* as in PixiJS: the texture is its source's, deleted when _lmTextOwnFree destroys the source */
                const t = gl.createTexture();
                e.tex = t;
                e.pxSrc = { destroy: () => { calls.push('del' + t.id); } };
            }
            calls.push(!fresh && e.w === w && e.h === h ? 'sub' : 'img');
            return true;
        },
        glTextCache: new Map<string, TextCacheEntry>(), glTextCacheMaxSize: 500, _lmTextBytes: 0, _lmMassTex: null as unknown as Map<unknown, MassEntry>, _lmMassBytes: 0,
        _textCanvas: canvas, _textCtx: tctx, _lmTextBudget: 0, _lmTextFrame: 0, _lmTextIdleTimer: 0 });
    reset();
    const F = 'bold 100px Ubuntu';
    const T = 220 * 140 * 4; /* one 4-character text texture */

    r._lmTextFrameBegin();
    const a = r.getOrCreateTextTexture('nick', F, '#fff', '#000', 10);
    check('text: one texture, bytes counted (w x h x 4)', !!(a && a.w === 220 && a.h === 140 && r._lmTextBytes === T && calls.join() === 'img'));
    check('text: a hit uploads nothing', r.getOrCreateTextTexture('nick', F, '#fff', '#000', 10) === a && calls.length === 1);
    r._lmTextBudget = T * 3;
    for (let f = 0; f < 6; f++) {
        r._lmTextFrameBegin();
        r.getOrCreateTextTexture('n' + f + 'xx', F, '#fff', '#000', 10);
    }
    check('text: byte budget holds (3 textures), oldest deleted, bytes match the cache', r.glTextCache.size === 3 && r._lmTextBytes === 3 * T && calls.includes('del1'));
    /* burst over the budget (all drawn in one frame), then only hits on two of them */
    r._lmTextFrameBegin();
    for (let i = 0; i < 10; i++) r.getOrCreateTextTexture('b' + i + 'xx', F, '#fff', '#000', 10);
    check('text: textures drawn in this frame are kept over the budget (no thrash)', r.glTextCache.size >= 10);
    let frames = 0;
    for (; frames < 5 && r._lmTextBytes > r._lmTextBudget; frames++) {
        r._lmTextFrameBegin();
        r.getOrCreateTextTexture('b8xx', F, '#fff', '#000', 10);
        r.getOrCreateTextTexture('b9xx', F, '#fff', '#000', 10);
    }
    check('text: after the burst, with hits only, back under the budget within 2 frames', r._lmTextBytes <= r._lmTextBudget && frames <= 2 && r.glTextCache.has('b9xx|' + F + '|#fff|#000|10'));
    let sum = 0;
    r.glTextCache.forEach((v) => { sum += v.bytes; });
    check('text: byte total always equals the cache contents', sum === r._lmTextBytes);

    /* PX-70: fonts finished loading (window._lmFontRev, runtime-globals.js): a label cached with the
     * fallback font is made again under the new revision (memo too); the old entry stays for the
     * cache's own trimming, the new one hits in that revision */
    reset();
    calls.length = 0;
    r._lmTextFrameBegin();
    interface RevMemo { text: string; font: string; fill: string; stroke: string | null; sw: number; key: string; rev?: number }
    const memo = {} as RevMemo;
    const gt = r.getOrCreateTextTexture as (t: string, f: string, fg: string, bg: string, lw: number, m?: RevMemo) => TextCacheEntry | null;
    const rv0 = gt.call(r, 'nick', F, '#fff', '#000', 10, memo), rv0hit = gt.call(r, 'nick', F, '#fff', '#000', 10, memo);
    sb.window._lmFontRev = 1;
    const rv1 = gt.call(r, 'nick', F, '#fff', '#000', 10, memo), rv1hit = gt.call(r, 'nick', F, '#fff', '#000', 10);
    delete sb.window._lmFontRev;
    check('text: a new font revision rasters the label again (memo or not), then hits; the old revision kept for trimming',
        !!rv0 && rv0hit === rv0 && !!rv1 && rv1 !== rv0 && rv1hit === rv1 && memo.rev === 1 && r.glTextCache.size === 2 && calls.join() === 'img,img' &&
        r.glTextCache.has('nick|' + F + '|#fff|#000|10') && r.glTextCache.has('1 nick|' + F + '|#fff|#000|10'));

    /* mass */
    reset();
    calls.length = 0;
    const cell = {}, cell2 = {};
    r._lmTextFrameBegin();
    const m1 = r._lmMassTexture(cell, '1234', F, '#fff', '#000', 10);
    const m1Tex = m1 && m1.tex; /* released entries drop their texture reference */
    check('mass: new cell gets its own texture, its bytes counted in _lmMassBytes', !!(m1 && calls.join() === 'img' && m1.txt === '1234' && r._lmMassBytes === T));
    /* PX-TEXT-EXACT-WORK B: an unchanged value and style is the same entry, touched in the frame,
     * without a clock read (lmMassTexDue says 0 for it whatever the time) or a redraw */
    r._lmTextFrameBegin();
    const reads0 = clockReads, at0 = m1 && m1.at, due0 = m1 && m1.due;
    const mHit = r._lmMassTexture(cell, '1234', F, '#fff', '#000', 10);
    check('mass: an unchanged value is the same entry, touched, with no clock read and no redraw',
        mHit === m1 && clockReads === reads0 && calls.join() === 'img' && !!m1 && m1.frame === r._lmTextFrame && m1.at === at0 && m1.due === due0 && r._lmMassBytes === T);
    r._lmTextFrameBegin();
    const m2 = r._lmMassTexture(cell, '1235', F, '#fff', '#000', 10);
    check('mass: new value of the same width rewrites the same texture (no new one)', m2 === m1 && calls.join() === 'img,sub' && m2!.txt === '1235' && texId === m1!.tex.id);
    r._lmMassTexture(cell, '12345', F, '#fff', '#000', 10);
    check('mass: a wider value re-specifies the same texture, bytes follow', calls.join() === 'img,sub,img' && m1!.w === 270 && r._lmMassBytes === 270 * 140 * 4);
    check('mass: the text cache is not touched by mass values', r.glTextCache.size === 0 && r._lmTextBytes === 0);
    r._lmTextFrameBegin();
    r._lmMassSpent = 5;
    now = m1!.at + 10;
    r._lmMassTexture(cell, '12346', F, '#fff', '#000', 10);
    check('mass: over the frame budget the previous value stays', m1!.txt === '12345' && calls.length === 3);
    now = m1!.due;
    r._lmMassTexture(cell, '12346', F, '#fff', '#000', 10);
    check('mass: ...until its deadline', m1!.txt === '12346' && r._lmMassForced === 1);
    r._lmMassTexture(cell2, '99', F, '#fff', '#000', 10);
    check('mass: a new cell is drawn over the budget while the per-frame cap allows', r._lmMassTex.get(cell2)!.txt === '99' && r._lmMassForced === 2);
    calls.length = 0;
    for (let f = 0; f < 100; f++) {
        r._lmTextFrameBegin();
        r._lmMassTexture(cell2, '99', F, '#fff', '#000', 10);
    }
    check('mass: textures of cells no longer drawn are deleted, drawn ones kept, bytes follow', !r._lmMassTex.has(cell) && r._lmMassTex.has(cell2) && calls.join() === 'del' + m1Tex!.id && r._lmMassBytes === 120 * 140 * 4);

    /* PX-71: fonts finished loading: every mass text is due again (the revision is part of its
     * style), within the frame budget (2 ms) and the 6 urgent ones a frame, not all in one frame */
    reset();
    calls.length = 0;
    rasterCost = 0.5;
    const revCells = Array.from({ length: 20 }, () => ({}));
    const revFrames: number[] = [];
    const revFrame = (): void => {
        r._lmTextFrameBegin();
        const n0 = calls.length;
        for (const c of revCells) r._lmMassTexture(c, '1000', F, '#fff', '#000', 10);
        revFrames.push(calls.length - n0);
        now += 16;
    };
    for (let f = 0; f < 6; f++) revFrame();
    const settled = revFrames[revFrames.length - 1];
    revFrames.length = 0;
    sb.window._lmFontRev = 1;
    for (let f = 0; f < 4; f++) revFrame();
    delete sb.window._lmFontRev;
    check('mass: a new font revision redraws every mass text within the frame budget (' + revFrames.join(',') + ' a frame, was 0)',
        settled === 0 && revFrames.reduce((x, y) => x + y, 0) === 20 && Math.max.apply(null, revFrames) <= 11 && revFrames[revFrames.length - 1] === 0);
    rasterCost = 0;

    /* stress: 400 fresh cells at once (spawn, zoom out, reconnect), 0.25 ms per raster */
    reset();
    rasterCost = 0.25;
    const cells = Array.from({ length: 400 }, () => ({}));
    const perFrame: number[] = [];
    let shown = 0;
    for (let f = 0; f < 60 && shown < 400; f++) {
        r._lmTextFrameBegin();
        const n0 = calls.length;
        shown = 0;
        for (const c of cells) if (r._lmMassTexture(c, '1000', F, '#fff', '#000', 10)) shown++;
        perFrame.push(calls.length - n0);
        now += 16;
    }
    const maxPer = Math.max.apply(null, perFrame);
    /* 2 ms / 0.25 ms = 8 in the budget (the 8th may end just past it) + 6 urgent */
    check('stress fresh: at most ~14 redraws per frame (was 400 in one frame)', maxPer <= 15);
    check('stress fresh: every cell has its mass within ' + perFrame.length + ' frames', shown === 400 && perFrame.length <= 30);

    /* stress: 400 cells throttled together, then every value changes every frame */
    rnd = 0;
    const sync: number[] = [];
    const dues = new Set<number>();
    for (let f = 0; f < 40; f++) {
        r._lmTextFrameBegin();
        rnd = (f * 0.137) % 1;
        const n0 = calls.length;
        cells.forEach((c) => r._lmMassTexture(c, String(2000 + f), F, '#fff', '#000', 10));
        sync.push(calls.length - n0);
        now += 16;
    }
    r._lmMassTex.forEach((evEntry) => dues.add(Math.round(evEntry.due)));
    check('stress overdue: never more than ~14 redraws per frame', Math.max.apply(null, sync) <= 15);
    check('stress overdue: deadlines are spread (jitter), not all in one frame', dues.size > 10);
    const ages: number[] = [];
    r._lmMassTex.forEach((evEntry) => ages.push(now - evEntry.at));
    check('stress overdue: every cell still updates (oldest shown value ' + Math.round(Math.max.apply(null, ages)) + ' ms old)', Math.max.apply(null, ages) < 800);

    /* mass pool over its own byte budget: cells not drawn in the last two frames go first */
    reset();
    rasterCost = 0;
    r._lmTextBudget = T * 8; /* pool budget: 4 textures */
    const pc = Array.from({ length: 10 }, () => ({}));
    r._lmTextFrameBegin();
    pc.forEach((c) => r._lmMassTexture(c, '1000', F, '#fff', '#000', 10));
    r._lmTextFrameBegin();
    r._lmTextFrameBegin();
    r._lmMassTexture(pc[0], '1000', F, '#fff', '#000', 10);
    r._lmTextFrameBegin();
    check('pool budget: trimmed back to it at once, the recently drawn cell kept', r._lmMassBytes <= T * 4 && r._lmMassTex.has(pc[0]));

    /* the WebGL text pass stops (Canvas2D renderer, WebGL off): everything is freed */
    reset();
    timers.length = 0;
    calls.length = 0;
    r._lmTextFrameBegin();
    r.getOrCreateTextTexture('nick', F, '#fff', '#000', 10);
    r._lmMassTexture(cell, '1234', F, '#fff', '#000', 10);
    r._lmTextFrameBegin();
    check('idle: a check is scheduled while text textures exist', timers.length === 1);
    later(1000);
    r._lmTextFrameBegin();
    later(1500);
    timers.shift()!();
    check('idle: still in use (a pass 1.5 s ago): kept, checked again', r.glTextCache.size === 1 && r._lmMassTex.size === 1 && timers.length === 1);
    later(2500);
    timers.shift()!();
    check('idle: no pass for 2 s: every text texture deleted', r.glTextCache.size === 0 && r._lmMassTex.size === 0 && r._lmTextBytes === 0 && r._lmMassBytes === 0 && calls.filter((c) => c.startsWith('del')).length === 2);
    check('idle: no more checks while nothing is held', timers.length === 0);
    r._lmTextFrameBegin();
    check('idle: textures come back when the pass runs again', !!r._lmMassTexture(cell, '1234', F, '#fff', '#000', 10));

    /* idle freeing is incremental (64 per tick) and stops when the pass comes back */
    reset();
    timers.length = 0;
    calls.length = 0;
    r._lmTextFrameBegin();
    for (let i = 0; i < 100; i++) r.getOrCreateTextTexture('t' + i, F, '#fff', '#000', 10);
    const ic = Array.from({ length: 50 }, () => ({}));
    ic.forEach((c) => r._lmMassTexture(c, '1000', F, '#fff', '#000', 10));
    r._lmTextFrameBegin();
    later(2500);
    timers.shift()!();
    const dels = () => calls.filter((c) => c.startsWith('del')).length;
    check('idle: at most 64 textures deleted per tick, then the next tick is scheduled', dels() === 64 && r._lmMassTex.size === 0 && r.glTextCache.size === 86 && timers.length === 1 && !!r._lmTextIdleDraining);
    timers.shift()!();
    timers.shift()!();
    check('idle: ...until none is left; bytes back to 0', dels() === 150 && !r.glTextCache.size && r._lmTextBytes === 0 && r._lmMassBytes === 0 && timers.length === 0 && !r._lmTextIdleDraining);
    reset();
    timers.length = 0;
    calls.length = 0;
    r._lmTextFrameBegin();
    for (let i = 0; i < 150; i++) r.getOrCreateTextTexture('t' + i, F, '#fff', '#000', 10);
    r._lmTextFrameBegin();
    later(2500);
    timers.shift()!();
    check('idle: freeing started', dels() === 64 && !!r._lmTextIdleDraining);
    const pending = timers[0];
    r._lmTextFrameBegin();
    pending();
    check('idle: the pass runs again: freeing stops, the rest is kept, a normal 2 s check follows', dels() === 64 && r.glTextCache.size === 86 && !r._lmTextIdleDraining && !!pending.dead && timers.length === 2);

    /* trim backoff: everything over the budget is drawn in every frame -> no scan in every frame */
    class CountMap<K = unknown, V = unknown> extends Map<K, V> {
        scans = 0;
        constructor() { super(); }
        override forEach(f: (v: V, k: K, m: Map<K, V>) => void, t?: unknown): void { this.scans++; super.forEach(f, t); }
        override entries(): IterableIterator<[K, V]> { this.scans++; return super.entries(); }
        /* for (... of map) (lmMassPoolTrim) */
        override [Symbol.iterator](): IterableIterator<[K, V]> { this.scans++; return super[Symbol.iterator](); }
    }
    reset();
    r._lmTextBudget = T * 8; /* text cache 8 textures, mass pool 4 */
    const countText = new CountMap<string, TextCacheEntry>();
    const countMass = new CountMap<unknown, MassEntry>();
    r.glTextCache = countText;
    r._lmMassTex = countMass;
    const vc = Array.from({ length: 10 }, () => ({}));
    for (let f = 0; f < 61; f++) {
        r._lmTextFrameBegin();
        for (let i = 0; i < 12; i++) r.getOrCreateTextTexture('v' + i + 'xx', F, '#fff', '#000', 10);
        vc.forEach((c) => r._lmMassTexture(c, '1000', F, '#fff', '#000', 10));
    }
    check('backoff: over budget but all on screen: nothing evicted', r.glTextCache.size === 12 && r._lmMassTex.size === 10);
    check('backoff: text cache scanned ' + countText.scans + 'x in 61 frames (once per 30 at most after the first)', countText.scans <= 13 + 3);
    check('backoff: mass pool scanned ' + countMass.scans + 'x in 61 frames', countMass.scans <= 5);
    countText.scans = 0;
    r._lmTextFrameBegin();
    r.getOrCreateTextTexture('new1', F, '#fff', '#000', 10);
    r._lmTextFrameBegin();
    check('backoff: a new texture (the set changed) is trimmed at once', countText.scans >= 1);

    /* the label atlas with the real shelf allocator: one 64 x 32 page */
    interface AtlasSlot { page: number; x: number; y: number }
    interface AtlasEntry { tex: { id: number } | null; pxSrc?: { destroy(): void } | null; slot: AtlasSlot | null; atlas?: unknown; w: number; h: number; bytes: number; frame: number }
    /* a label's own texture as _lmPixiTextOwnPut leaves it: the GL texture of a PixiJS source, deleted
     * (logged del<id>) when _lmTextOwnFree destroys the source */
    const own = (id: number): { tex: { id: number }; pxSrc: { destroy(): void } } => ({ tex: { id }, pxSrc: { destroy: () => { calls.push('del' + id); } } });
    interface AtlasAlloc { freed: number; maxPages: number }
    interface Atlas { gl: unknown; banks: unknown[]; code: number[]; layers: number; w: number; h: number; alloc: AtlasAlloc; reclaimFrame: number; adoptFrame: number; adoptN: number }
    interface AtlasRenderer {
        _lmTextAtlas: Atlas | null; _lmTextFrame: number; _lmTextBytes: number; glTextCache: Map<string, AtlasEntry>;
        _lmTextAtlasSlot(a: Atlas, w: number, h: number, reclaim: boolean): AtlasSlot | null;
        _lmTextAdopt(e: AtlasEntry): void;
    }
    const sbA = sb as unknown as { lmTextAtlasNew(w: number, h: number, p: number): AtlasAlloc; lmTextAtlasAlloc(a: AtlasAlloc, w: number, h: number): AtlasSlot | null; lmTextAtlasFree(a: AtlasAlloc, s: AtlasSlot): void };
    const ra = r as unknown as AtlasRenderer;
    /* an atlas set here is used (reset turns the atlas off for the own-texture checks above) */
    const newAtlas = (): Atlas => {
        r._lmTextAtlasOff = false;
        return { gl, banks: [{ tex: { id: 900 }, start: 0, n: 1, idle: 0, sync: null, due: 0 }], code: [0], layers: 1, w: 64, h: 32,
            alloc: sbA.lmTextAtlasNew(64, 32, 1), reclaimFrame: -1, adoptFrame: -1, adoptN: 0 };
    };
    /* eight 16 x 16 nick labels fill the page, none drawn lately */
    const fullAtlas = (): Atlas => {
        reset();
        const at = ra._lmTextAtlas = newAtlas();
        ra._lmTextFrame = 10;
        for (let i = 0; i < 8; i++) {
            ra.glTextCache.set('L' + i, { tex: null, slot: sbA.lmTextAtlasAlloc(at.alloc, 16, 16), atlas: at, w: 16, h: 16, bytes: 1024, frame: 1 });
            ra._lmTextBytes += 1024;
        }
        return at;
    };
    const invalid: string[] = [];
    for (const [w, h] of [[NaN, 16], [16, NaN], [0, 16], [-1, 16], [16, 0], [16, 1.5], [65, 16]] as Array<[number, number]>) {
        const at = fullAtlas();
        const slot = ra._lmTextAtlasSlot(at, w, h, true);
        if (slot || ra.glTextCache.size !== 8 || ra._lmTextBytes !== 8192) invalid.push(w + 'x' + h + ': ' + ra.glTextCache.size + ' kept');
    }
    check('atlas slot: NaN, 0, negative, fractional or oversized requests free no label (8192 bytes kept)' + (invalid.length ? ': ' + invalid.join(', ') : ''), invalid.length === 0);
    let at = fullAtlas();
    let got = ra._lmTextAtlasSlot(at, 16, 16, true);
    check('atlas slot: a valid 16 x 16 request on the full page frees one old label and gets its place (0, 0)', !!got && got.x === 0 && got.y === 0 && ra.glTextCache.size === 7 && ra._lmTextBytes === 7168);
    at = fullAtlas();
    got = ra._lmTextAtlasSlot(at, 32, 16, true);
    check('atlas slot: a valid 32 x 16 request frees two', !!got && ra.glTextCache.size === 6 && ra._lmTextBytes === 6144);

    /* reclaim (PX-80): a search that found nothing blocks only the same size in the frame; another
     * size searches with what is left of the frame's 128 entries a map, which never go below 0 */
    interface WalkAtlas extends Atlas { walkLeftC?: number; walkLeftM?: number }
    let wa = fullAtlas() as WalkAtlas;
    const big1 = ra._lmTextAtlasSlot(wa, 32, 32, true), left1 = wa.walkLeftC;
    const big2 = ra._lmTextAtlasSlot(wa, 32, 32, true), left2 = wa.walkLeftC;
    const small1 = ra._lmTextAtlasSlot(wa, 16, 16, true);
    check('reclaim: a failed 32 x 32 search (9 steps, nothing freed) is not repeated for the same size; a 16 x 16 one then frees one label',
        !big1 && !big2 && left1 === 119 && left2 === 119 && !!small1 && small1.x === 0 && small1.y === 0 && ra.glTextCache.size === 7 && ra._lmTextBytes === 7168 && wa.walkLeftC === 118);
    /* 200 own-texture labels first: the walk uses the whole budget before the atlas ones */
    reset();
    wa = ra._lmTextAtlas = newAtlas() as WalkAtlas;
    ra._lmTextFrame = 10;
    for (let i = 0; i < 200; i++) ra.glTextCache.set('S' + i, { ...own(2000 + i), slot: null, w: 16, h: 16, bytes: 1024, frame: 1 });
    for (let i = 0; i < 8; i++) ra.glTextCache.set('L' + i, { tex: null, slot: sbA.lmTextAtlasAlloc(wa.alloc, 16, 16), atlas: wa, w: 16, h: 16, bytes: 1024, frame: 1 });
    const spent = ra._lmTextAtlasSlot(wa, 16, 16, true), leftSpent = wa.walkLeftC;
    const other = ra._lmTextAtlasSlot(wa, 16, 8, true);
    check('reclaim: the 128-entry budget of a frame stops at 0 (not -1) and another size finds nothing more to walk',
        !spent && !other && leftSpent === 0 && wa.walkLeftC === 0 && ra.glTextCache.size === 208);
    ra._lmTextFrame = 11;
    const nextFrame = ra._lmTextAtlasSlot(wa, 16, 16, true);
    check('reclaim: the next frame goes on where the walk stopped and frees an atlas label', !!nextFrame && ra.glTextCache.size === 207);

    /* adoption: a label that found no slot does not stop a smaller one from moving in */
    reset();
    calls.length = 0;
    at = ra._lmTextAtlas = newAtlas();
    ra._lmTextFrame = 1;
    const wide = sbA.lmTextAtlasAlloc(at.alloc, 48, 16)!, gap = sbA.lmTextAtlasAlloc(at.alloc, 16, 16)!;
    sbA.lmTextAtlasAlloc(at.alloc, 64, 16);
    sbA.lmTextAtlasFree(at.alloc, gap);
    const big: AtlasEntry = { ...own(501), slot: null, w: 32, h: 16, bytes: 2048, frame: 1 };
    const small: AtlasEntry = { ...own(502), slot: null, w: 16, h: 16, bytes: 1024, frame: 1 };
    ra._lmTextAdopt(big);
    ra._lmTextAdopt(small);
    check('adopt: a failed 32 x 16 adoption does not block a 16 x 16 one (moved into the free gap, own texture deleted)',
        !big.slot && !!big.tex && !!small.slot && small.slot.x === 48 && small.tex === null && small.atlas === at && calls.join() === 'copy,del502');
    const n0 = at.adoptN;
    ra._lmTextAdopt(big);
    check('adopt: the same size is not tried again until a slot is freed', at.adoptN === n0 && !big.slot);
    sbA.lmTextAtlasFree(at.alloc, wide);
    ra._lmTextFrame = 2;
    ra._lmTextAdopt(big);
    check('adopt: after a slot is freed the larger label moves in', !!big.slot && big.slot.x === 0 && big.tex === null);

    /* idle: the first text frame arms the check even with empty caches (its labels are made after
     * the maintenance); the pass then stops: they are freed */
    reset();
    ra._lmTextAtlas = null;
    timers.length = 0;
    calls.length = 0;
    r._lmTextFrameBegin();
    const armed = timers.length;
    r.glTextCache.set('late', { w: 10, h: 10, bytes: 400, frame: r._lmTextFrame, ...own(777) } as TextCacheEntry);
    r._lmTextBytes = 400;
    later(2100);
    while (timers.length) timers.shift()!();
    check('idle: armed on the first text frame with empty caches, a label made after it is freed once the pass stops',
        armed === 1 && r.glTextCache.size === 0 && r._lmTextBytes === 0 && calls.join() === 'del777' && !r._lmTextIdleTimer);

    /* _lmRasterText: a paint that throws leaves the shared staging canvas (and the direct one)
     * without its clip or transform; NaN / infinite metrics reserve and paint nothing */
    interface RecCtx { depth: number; tf: string; fault: string; paints: number; width: number; [k: string]: unknown }
    const recCtx = (): RecCtx => {
        const saved: string[] = [];
        const c: RecCtx = { depth: 0, tf: 'id', fault: '', paints: 0, width: 40 };
        const op = (name: string, f?: (...a: number[]) => void) => (...a: number[]): void => { if (c.fault === name) throw Error('injected ' + name); if (f) f(...a); };
        Object.assign(c, {
            measureText: () => ({ width: c.width }),
            save: op('save', () => { saved.push(c.tf); c.depth++; }), restore: op('restore', () => { c.tf = saved.pop() || 'id'; c.depth--; }),
            setTransform: op('setTransform', (_a, _b, _c, _d, e, f) => { c.tf = e || f ? 'moved' : 'id'; }),
            beginPath: op('beginPath'), rect: op('rect'), clip: op('clip', () => { c.tf += '+clip'; }), clearRect: op('clearRect'),
            scale: op('scale', () => { c.tf += '+scaled'; }), strokeText: op('strokeText', () => { c.paints++; }), fillText: op('fillText', () => { c.paints++; })
        });
        return c;
    };
    interface RasterRenderer {
        _textCtx: unknown; _textCanvas: { width: number; height: number };
        _lmTextStageAt(a: unknown, w: number, h: number): number[] | null;
        _lmRasterText(t: string, font: string, fill: string, stroke: string | null, sw: number, stage?: unknown): number[] | null;
    }
    const rr = r as unknown as RasterRenderer;
    let reserved = 0;
    rr._lmTextStageAt = () => { reserved++; return [5, 7]; };
    const rasterBad: string[] = [];
    for (const staged of [true, false]) {
        for (const fault of ['setTransform', 'clip', 'clearRect', 'scale', 'strokeText', 'fillText']) {
            if (!staged && fault === 'clip') continue;
            const measure = recCtx(), stageCtx = staged ? recCtx() : measure;
            /* wide text: the raster is scaled down (c.scale) before it is painted */
            measure.width = 4000;
            rr._textCtx = measure;
            stageCtx.fault = fault;
            let threw = false;
            try { rr._lmRasterText('Label', 'bold 20px Ubuntu', '#fff', '#000', 2, staged ? { stage: { ctx: stageCtx } } : undefined); } catch (e) { threw = true; }
            if (!threw || stageCtx.depth !== 0 || stageCtx.tf !== 'id') rasterBad.push((staged ? 'stage ' : 'direct ') + fault + ': depth ' + stageCtx.depth + ' ' + stageCtx.tf);
        }
    }
    check('raster text: a transform, clip, clear, scale, stroke or fill that throws leaves no clip or transform (stage and direct)' + (rasterBad.length ? ': ' + rasterBad.join(', ') : ''), rasterBad.length === 0);
    const okCtx = recCtx(), stCtx = recCtx();
    rr._textCtx = okCtx;
    reserved = 0;
    const placed = rr._lmRasterText('Label', 'bold 20px Ubuntu', '#fff', '#000', 2, { stage: { ctx: stCtx } });
    check('raster text: a staged label still returns its size and place, the stage restored', !!placed && placed.join() === '44,28,5,7' && stCtx.depth === 0 && stCtx.paints === 2 && reserved === 1);
    const nonFinite: string[] = [];
    for (const wv of [NaN, Infinity]) {
        const nc = recCtx(), sc = recCtx();
        nc.width = wv;
        rr._textCtx = nc;
        reserved = 0;
        const got2 = rr._lmRasterText('Label', 'bold 20px Ubuntu', '#fff', '#000', 2, { stage: { ctx: sc } });
        if (got2 !== null || reserved || sc.paints || nc.paints) nonFinite.push(String(wv));
    }
    check('raster text: NaN or infinite metrics give null before any reservation or paint' + (nonFinite.length ? ': ' + nonFinite.join(', ') : ''), nonFinite.length === 0);
    rr._textCtx = tctx;

    /* ---- atlas scratch, adoption failures and bank drop with a GL that counts its objects
     * (PX-72-74), and the slot checks of the quad writer (PX-61) ---- */
    const live = { fb: 0, tex: 0 }, cgLog: string[] = [];
    let fault = '', lost = false, readFb: unknown = null, unit = 0, cgId = 0;
    const injected = (what: string): never => { throw Error('injected ' + what); };
    const cg = Object.assign({}, gl, {
        NEAREST: 20, UNPACK_PREMULTIPLY_ALPHA_WEBGL: 21,
        createFramebuffer: () => fault === 'fbThrow' ? injected('createFramebuffer') : fault === 'fbNull' ? null : (live.fb++, { fb: ++cgId }),
        deleteFramebuffer: (f: unknown) => { if (f) live.fb--; },
        createTexture: () => fault === 'texThrow' ? injected('createTexture') : fault === 'texNull' ? null : (live.tex++, { id: ++cgId }),
        deleteTexture: (t: { id: number } | null) => { if (fault === 'delThrow') injected('deleteTexture'); if (t) { live.tex--; cgLog.push('del' + t.id); } },
        texParameteri: () => { if (fault === 'paramThrow') injected('texParameteri'); },
        bindFramebuffer: (_t: number, f: unknown) => { readFb = f; },
        activeTexture: (u: number) => { unit = u; },
        pixelStorei: () => { }, getParameter: () => false, texImage2D: () => { },
        framebufferTexture2D: () => { if (fault === 'attachThrow') injected('framebufferTexture2D'); },
        copyTexSubImage3D: () => { if (fault === 'copyThrow') injected('copyTexSubImage3D'); if (fault === 'lose') lost = true; cgLog.push('copy'); },
        isContextLost: () => lost,
        deleteSync: () => { if (fault === 'syncThrow') injected('deleteSync'); cgLog.push('sync'); }
    });
    interface CgBank { tex: { id: number } | null; start: number; n: number; idle: number; sync: unknown; due: number; src?: { destroy(): void } | null }
    interface CgAtlas { gl: unknown; banks: CgBank[]; code: number[]; layers: number; w: number; h: number; alloc: AtlasAlloc & { pages: unknown[] }; reclaimFrame: number; adoptFrame: number; adoptN: number; upTex?: unknown; upFb?: unknown }
    interface CgEntry { tex: { id: number } | null; pxSrc?: { destroy(): void } | null; slot: (AtlasSlot & { freed?: boolean }) | null; atlas?: unknown; w: number; h: number; bytes: number; frame: number; premul?: boolean }
    interface CgRenderer {
        _lmPixi: unknown; _lmTextAtlas: CgAtlas | null; _lmTextFrame: number; _lmTextAtlasOff?: boolean;
        _lmTextStageFlush(): void; _lmTextStageQuarantine(a: CgAtlas, l: Array<{ slot: AtlasSlot }>): void;
        _lmTextAdopt(e: CgEntry): void; _lmTextAtlasPut(a: CgAtlas, s: AtlasSlot, w: number, h: number): boolean; _lmTextAtlasDrop(a: CgAtlas): void;
        _lmTextQuadAt(e: CgEntry, x: number, y: number, hw: number, hh: number, oy: number, z: number, alpha: number): boolean;
        glTextAtlasData: Float32Array; glTextAtlasMax: number; _lmTextBatchN: number; _lmTextBatchOn: boolean; _lmPixiTextMiss?: boolean;
        _lmTextFlush(alpha?: number): void; _lmPixiTextOwnQuad(e: CgEntry): boolean;
    }
    const rc = r as unknown as CgRenderer;
    const quarantined: unknown[] = [];
    rc._lmTextStageFlush = () => { };
    rc._lmTextStageQuarantine = (_a, l) => { quarantined.push(l[0].slot); };
    const cgAtlas = (pages: number): CgAtlas => {
        const banks: CgBank[] = [], code: number[] = [];
        for (let p = 0; p < pages; p++) {
            /* as _lmPixiTexArray makes them: a PixiJS source that deletes its GL texture when destroyed */
            const tex = cg.createTexture() as { id: number };
            banks.push({ tex, start: p, n: 1, idle: 0, sync: null, due: 0, src: { destroy: () => cg.deleteTexture(tex) } });
            code.push(p << 12);
        }
        return { gl: cg, banks, code, layers: pages, w: 64, h: 32, alloc: sbA.lmTextAtlasNew(64, 32, pages) as CgAtlas['alloc'], reclaimFrame: -1, adoptFrame: -1, adoptN: 0 };
    };
    const cgReset = (pages: number): CgAtlas => {
        reset();
        rc._lmPixi = { text: {}, lost: false, gl: cg, frameN: 0 };
        fault = '';
        lost = false;
        readFb = null;
        unit = cg.TEXTURE0;
        live.fb = live.tex = 0;
        cgLog.length = quarantined.length = 0;
        rc._lmTextFrame = 1;
        rc._lmTextAtlasOff = false;
        return (rc._lmTextAtlas = cgAtlas(pages));
    };
    /* a label's own texture as _lmPixiTextOwnPut makes it: the GL texture of a PixiJS source */
    const ownEntry = (w: number, h: number): CgEntry => {
        const tex = cg.createTexture() as { id: number };
        return { tex, pxSrc: { destroy: () => cg.deleteTexture(tex) }, slot: null, w, h, bytes: w * h * 4, frame: 1 };
    };

    /* PX-72: the adoption and the direct upload share one scratch framebuffer, in either order */
    let ca = cgReset(1);
    rc._lmTextAdopt(ownEntry(16, 16));
    const fbAfterAdopt = live.fb;
    let put = rc._lmTextAtlasPut(ca, sbA.lmTextAtlasAlloc(ca.alloc, 16, 16)!, 16, 16);
    check('scratch: an adoption then a direct upload leave one framebuffer and one scratch texture',
        fbAfterAdopt === 1 && put && live.fb === 1 && !!ca.upFb && !!ca.upTex && live.tex === 1 + 1 && readFb === null && unit === cg.TEXTURE0);
    ca = cgReset(1);
    put = rc._lmTextAtlasPut(ca, sbA.lmTextAtlasAlloc(ca.alloc, 16, 16)!, 16, 16);
    const fbPut = ca.upFb;
    rc._lmTextAdopt(ownEntry(16, 16));
    check('scratch: a direct upload then an adoption: the adoption takes the same framebuffer', put && live.fb === 1 && ca.upFb === fbPut);

    /* PX-72: a scratch allocation that fails part way publishes no half pair and leaks nothing;
     * the next upload makes both */
    const partial: string[] = [];
    for (const [f, owned] of [['texNull', false], ['texThrow', false], ['fbNull', false], ['fbThrow', false], ['paramThrow', false], ['texNull', true], ['texThrow', true]] as Array<[string, boolean]>) {
        ca = cgReset(1);
        if (owned) rc._lmTextAdopt(ownEntry(16, 16));
        const base = live.tex;
        fault = f;
        const slot = sbA.lmTextAtlasAlloc(ca.alloc, 16, 16)!;
        let threw = false, ok = false;
        try { ok = rc._lmTextAtlasPut(ca, slot, 16, 16); } catch (e) { threw = true; }
        const clean = !ok && !threw && !ca.upTex && !ca.upFb && live.fb === 0 && live.tex === base && quarantined.includes(slot) && readFb === null && unit === cg.TEXTURE0;
        fault = '';
        const retry = rc._lmTextAtlasPut(ca, sbA.lmTextAtlasAlloc(ca.alloc, 16, 16)!, 16, 16);
        if (!clean || !retry || live.fb !== 1 || live.tex !== base + 1) partial.push(f + (owned ? ' (framebuffer owned)' : '') + ': fb ' + live.fb + ' tex ' + (live.tex - base));
    }
    check('scratch: a failed texture / framebuffer / parameter step leaves no handle (also one owned before), the slot quarantined, the retry makes one pair' +
        (partial.length ? ': ' + partial.join(', ') : ''), partial.length === 0);

    /* PX-73: a failed copy, a missing bank or a lost context gives the reserved slot back and keeps
     * the label's own texture; the same label moves in on the next try */
    const adoptBad: string[] = [];
    for (const f of ['copyThrow', 'attachThrow', 'fbNull', 'fbThrow', 'bank', 'lose']) {
        ca = cgReset(1);
        const e = ownEntry(16, 16), own = e.tex, freed0 = ca.alloc.freed;
        if (f === 'bank') ca.code[0] = 1 << 12;
        else fault = f;
        rc._lmTextAdopt(e);
        const kept = !e.slot && e.tex === own && e.atlas === undefined && !cgLog.includes('del' + own!.id) && ca.alloc.freed === freed0 + 1;
        /* the read framebuffer and texture unit are restored while the context lives */
        const restored = f === 'lose' || (readFb === null && unit === cg.TEXTURE0);
        fault = '';
        lost = false;
        if (f === 'bank') ca.code[0] = 0;
        rc._lmTextFrame++;
        rc._lmTextAdopt(e);
        const moved = !!e.slot && e.tex === null && e.atlas === ca && cgLog.filter((x) => x === 'del' + own!.id).length === 1;
        if (!kept || !restored || !moved) adoptBad.push(f + ': kept ' + kept + ' restored ' + restored + ' moved ' + moved);
    }
    check('adopt: copy, attach, framebuffer, bank or context-loss failure frees the slot, keeps the own texture, restores the bindings; the retry moves it in' +
        (adoptBad.length ? ': ' + adoptBad.join(', ') : ''), adoptBad.length === 0);

    /* PX-74: the bank drop leaves pages, codes and allocator pages consistent even when its fence
     * or texture delete throws, and still deletes the texture after a fence that threw */
    const dropBad: string[] = [];
    for (const f of ['', 'syncThrow', 'delThrow']) {
        ca = cgReset(2);
        sbA.lmTextAtlasAlloc(ca.alloc, 64, 32);
        sbA.lmTextAtlasAlloc(ca.alloc, 64, 32);
        const pages0 = ca.alloc.pages.length, last = ca.banks[1];
        last.sync = { fence: 1 };
        fault = f;
        let threw = false;
        try { rc._lmTextAtlasDrop(ca); } catch (e) { threw = true; }
        fault = '';
        const texGone = f === 'delThrow' || cgLog.includes('del' + last.tex!.id);
        if (threw || pages0 !== 2 || ca.banks.length !== 1 || ca.layers !== 1 || ca.code.length !== 1 || ca.alloc.pages.length !== 1 || !texGone)
            dropBad.push((f || 'normal') + ': banks ' + ca.banks.length + ' layers ' + ca.layers + ' code ' + ca.code.length + ' pages ' + ca.alloc.pages.length + ' texture deleted ' + texGone);
    }
    check('bank drop: 1 bank / 1 layer / 1 code / 1 allocator page after a normal drop, a deleteSync throw or a texture delete throw' +
        (dropBad.length ? ': ' + dropBad.join(', ') : ''), dropBad.length === 0);

    /* PX-61: the quad writer queues a slot only of the current atlas, not given back, whose page
     * has a bank code; otherwise the label's own texture is drawn, or the PixiJS frame misses it */
    ca = cgReset(1);
    const flushes: number[] = [];
    let ownQuads = 0;
    Object.assign(rc, { glTextAtlasData: new Float32Array(4 * 11), glTextAtlasMax: 4, _lmTextBatchN: 0, _lmTextBatchOn: true });
    rc._lmTextFlush = () => { flushes.push(rc._lmTextBatchN); rc._lmTextBatchN = 0; };
    rc._lmPixiTextOwnQuad = () => { ownQuads++; return true; };
    const slotEntry = (): CgEntry => ({ tex: null, slot: sbA.lmTextAtlasAlloc(ca.alloc, 16, 16), atlas: ca, w: 16, h: 16, bytes: 1024, frame: 1 });
    const quadBad: string[] = [];
    /* (read after the call: not the value set before it) */
    const missed = (): boolean => rc._lmPixiTextMiss === true;
    const quad = (name: string, e: CgEntry, want: 'queued' | 'own' | 'miss', code?: number): void => {
        rc._lmTextBatchN = 0;
        rc._lmPixiTextMiss = false;
        ownQuads = 0;
        const got = rc._lmTextQuadAt(e, 10, 20, 8, 8, 0, 0.5, -1);
        const ok = want === 'queued' ? got && rc._lmTextBatchN === 1 && !rc._lmPixiTextMiss && rc.glTextAtlasData[10] === code
            : want === 'own' ? got && rc._lmTextBatchN === 0 && ownQuads === 1 && !rc._lmPixiTextMiss
                : !got && rc._lmTextBatchN === 0 && ownQuads === 0 && missed();
        if (!ok) quadBad.push(name + ': returned ' + got + ' queued ' + rc._lmTextBatchN + ' own ' + ownQuads + ' miss ' + rc._lmPixiTextMiss);
    };
    quad('valid slot', slotEntry(), 'queued', 0);
    const pm = slotEntry();
    pm.premul = true;
    quad('valid premultiplied slot', pm, 'queued', -1);
    const foreign = slotEntry();
    foreign.atlas = cgAtlas(1);
    quad('slot of another atlas', foreign, 'miss');
    const freedE = slotEntry();
    sbA.lmTextAtlasFree(ca.alloc, freedE.slot!);
    quad('slot given back', freedE, 'miss');
    const noCode = slotEntry();
    noCode.slot!.page = 3;
    quad('page without a bank code', noCode, 'miss');
    const withOwn = slotEntry();
    withOwn.atlas = null as unknown as undefined;
    withOwn.tex = { id: 4242 };
    quad('invalid slot with an own texture', withOwn, 'own');
    check('quad (PX-61): a slot is queued only from the current atlas, not given back, with a page code; else its own texture or a PixiJS miss' +
        (quadBad.length ? ': ' + quadBad.join(', ') : ''), quadBad.length === 0 && flushes.length === 0);
}

skinMethods().then(() => {
    textMethods();
    console.log(failed ? failed + ' check(s) failed' : 'all text/skin canvas checks passed');
    process.exit(failed ? 1 : 0);
}, (e) => { console.error(e); process.exit(1); });
