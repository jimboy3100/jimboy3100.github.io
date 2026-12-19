/* Replay Studio logic: packet times, bookmarks, clip cutting, .lm files and library entries.
 * Loads ogario/modules/replaystudio.js without a page (only its pure helpers run).
 * node developers/tests/replaystudio.js */
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import fs = require('fs');
import path = require('path');
import i18n = require('./lib/i18n-env');
/* the engine's address helpers (stats/history-badges.js, loaded before ws-client.js and app-menu.js) */
import hostHelpersMod = require('./lib/host-helpers');
import mbplayers = require('./lib/mbplayers');
import fakedom = require('./lib/fakedom');
import sourceAst = require('./lib/source-ast');
import testHelpers = require('./lib/test-helpers');

interface RsTimeResult {
    idx: number[];
    times: number[];
    start: number;
}
interface RsSidecar {
    lmrs?: number;
    t: number[];
    s: Array<number | string>;
    e: Array<number | string>;
    c: number[];
    dl?: DlLookEntry[];
    start?: number;
    est?: boolean;
}
interface DlLookEntry {
    t: number;
    on: number;
    i?: string;
    cy?: number;
    ck?: number;
    ps?: number;
}
interface RsBookmark {
    t: number;
    k: string;
    v: number;
    n?: number;
}
interface RsParsedFile {
    packets: DataView[];
    spec: Array<string | number | Record<string, unknown>>;
    side: RsSidecar;
}
interface RsRecordInput {
    id?: string;
    name?: string;
    tags?: string[];
    date?: number | string;
    server?: string;
    packets?: number;
    duration?: number;
    peakMass?: number;
    bytes?: number;
    key?: string;
    nick?: string;
    marks?: number;
}
interface RsValidatedRecord {
    id: string;
    name: string;
    key: string;
    tags: string[];
    date: number;
    server: string;
    nick: string;
    packets: number;
    duration: number;
    peakMass: number;
    bytes: number;
    marks: number;
}
interface RsLib {
    encodeTimes(t: number[]): number[];
    decodeTimes(d: Array<number | string>, len: number): number[] | null;
    cleanTimes(t: Array<number | undefined>, len: number): number[] | null;
    estTimes(n: number): number[];
    posAtTime(t: number[], len: number, ms: number): number;
    firstAtOrAfter(t: number[], len: number, ms: number): number;
    checkpointBefore(cps: number[], i: number): number;
    makeSidecar(meta: { t: Array<number | undefined>; s: number[]; e: Array<number | string>; c: number[] }, n: number): Omit<RsSidecar, 't'> & { t?: number[] };
    readSidecar(s: unknown, n: number): RsSidecar;
    findSidecar(arr: unknown): RsSidecar | null;
    detectBookmarks(meta: { e: Array<number | string>; s: number[] }, opts?: { endT?: number }): RsBookmark[];
    peakMass(meta: { s: number[]; e: Array<number | string> }): number;
    cutInterval(t: number[], a: number, b: number, opts: { checkpoints?: number[]; compact?: boolean; isCell?: (i: number) => boolean; warmMs?: number; carry?: Array<number | string> }): RsTimeResult;
    carryKind(dv: DataView, el?: boolean): string;
    cutSide(side: { s: number[]; e: Array<number | string>; c: number[] }, startT: number, fromT: number, toT: number): RsSidecar;
    lmFileParts(pk: DataView[], spec: Array<unknown>, side: RsSidecar | null): string[];
    lmFilePartsCooperative(pk: readonly DataView[], frozenSpecJson: string, policy?: { now: () => number; yieldTask: () => Promise<void>; current: () => boolean; sliceMs: number; maxPackets: number } | (() => boolean)): Promise<string[]>;
    parseLmText(txt: string): RsParsedFile;
    fileSpec(spec: unknown[], side: unknown): Array<unknown>;
    packPackets(pk: DataView[]): { buf: ArrayBuffer; lens: ArrayBuffer };
    unpackPackets(buf: ArrayBuffer | string, lens: ArrayBuffer): DataView[] | null;
    validateRecord(rec: RsRecordInput | RsRecordInput[] | null): RsValidatedRecord | null;
    parseTags(s: string): string[];
    searchRecords(list: Array<RsValidatedRecord | null>, q: string): RsValidatedRecord[];
    sortRecords(list: Array<RsValidatedRecord | null>, by: string): RsValidatedRecord[];
    serverLabel(k: string): string;
    /* the size budgets (scripts may change them) */
    LIMITS: { packets: number; packetBytes: number; bytes: number; fileBytes: number };
    sideOut(rs: RsSidecar, n: number): unknown;
}
interface RsClipResult {
    packets: DataView[];
    side: RsSidecar;
    spec: unknown[];
}
interface RsDriveState {
    open?: boolean;
    key: string | null;
    pos: number;
    n: number;
    marks: number;
    driving: boolean;
    playing: boolean;
    seeking: boolean;
    held?: boolean;
    dir: number;
    speed: number;
}
interface RsApi {
    lib: RsLib;
    ui?: object;
    state(): RsDriveState;
    isDriving(): boolean;
    takeOver(k: string, s: unknown, t?: unknown): unknown;
    acceptJoin(k: string, t: unknown): boolean;
    committedPosition(lm: unknown): number | null;
    close(): void;
    dispose(reason: string): void;
    command(cmd: string, arg?: unknown): void;
    run(cmd: string, arg?: unknown): void;
    drive: {
        select(k: string): void;
        play(dir: number): void;
        pause(): void;
        step(dir: number): void;
        speed(v: number): void;
        seek(pos: number, keep?: boolean): void;
        clip(a: number, b: number): RsClipResult | null;
    };
    store: {
        list(): Promise<Array<{ id: string }>>;
        get(id: string): Promise<{ data?: { spec?: unknown[] } } | null>;
    };
}

const _lmReadSource = sourcePaths.readSource;
const _lmResolvePath = sourcePaths.resolvePath;
const HOST = hostHelpersMod.hostHelpers();
const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/modules/' + ('replaystudio.js')));
/* replaystudio.js's checked non-null read (rsNeed): a cut of the file that uses it carries it */
const withNeed = (file: string, part: string): string => {
    const m = /\n( *function rsNeed\(v\) \{\n[\s\S]*?\n {4}\}\n)/.exec(file);
    return (m && part.indexOf('rsNeed(') >= 0 ? m[1] : '') + part;
};
interface InitRsCtx {
    console: Console;
    Date: DateConstructor;
    Math: Math;
    JSON: JSON;
    ArrayBuffer: ArrayBufferConstructor;
    Uint8Array: Uint8ArrayConstructor;
    Uint32Array: Uint32ArrayConstructor;
    DataView: DataViewConstructor;
    Error: ErrorConstructor;
    isFinite: typeof isFinite;
    Number: NumberConstructor;
    String: StringConstructor;
    Array: ArrayConstructor;
    Object: ObjectConstructor;
    setTimeout: typeof setTimeout;
    window?: InitRsCtx;
    LMReplayStudio?: RsApi;
}
const ctx: InitRsCtx = { console, Date, Math, JSON, ArrayBuffer, Uint8Array, Uint32Array, DataView, Error, isFinite, Number, String, Array, Object, setTimeout };
ctx.window = ctx;
vm.createContext(ctx);
/* utils/_namespace.js first, as on every page: replaystudio.js takes its time format from window.lmUtil */
vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/_namespace.js')), ctx);
vm.runInContext(src, ctx);
const L = (ctx.LMReplayStudio && ctx.LMReplayStudio.lib)!;
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
/* checks that finish later (promises): the result is printed after them */
const pending: Array<Promise<unknown>> = [];
check('module exposes its helpers without a page', !!L && typeof L.detectBookmarks === 'function');

/* 1. times */
const t = [0, 40, 41, 120, 120, 1000];
const d = L.encodeTimes(t);
check('times: deltas round trip', same(L.decodeTimes(d, t.length), t));
check('times: wrong length is rejected', L.decodeTimes(d, t.length + 1) === null);
check('times: negative delta is rejected', L.decodeTimes([0, 5, -1], 3) === null);
check('times: non-number is rejected', L.decodeTimes([0, 'x', 1], 3) === null);
check('times: longer than a day is rejected', L.decodeTimes([0, 25 * 3600 * 1000], 2) === null);
check('times: going backwards is clamped when encoding', same(L.decodeTimes(L.encodeTimes([0, 50, 30, 60]), 4), [0, 50, 50, 60]));
check('times: live copy fills one gap', same(L.cleanTimes([0, 10, undefined, 30], 4), [0, 10, 10, 30]));
check('times: live copy with many gaps falls back', L.cleanTimes(new Array<undefined>(100).fill(undefined), 100) === null);
check('times: estimate is 40 ms per packet', same(L.estTimes(3), [0, 40, 80]));
check('position at a time counts packets up to it', L.posAtTime(t, t.length, 120) === 5 && L.posAtTime(t, t.length, -1) === 0 && L.posAtTime(t, t.length, 5000) === 6);
check('first packet at or after a time', L.firstAtOrAfter(t, t.length, 41) === 2 && L.firstAtOrAfter(t, t.length, 42) === 3);
check('checkpoint before an index', L.checkpointBefore([0, 50, 90], 89) === 50 && L.checkpointBefore([0, 50, 90], 90) === 90 && L.checkpointBefore([0], 7) === 0);

/* 2. sidecar */
const meta = { t: [0, 10, 20, 30], s: [0, 100, 1, 0], e: [5, 'd', 900], c: [1, 2, 3] };
const side = L.makeSidecar(meta, 4);
check('sidecar: marked and with deltas', side.lmrs === 1 && same(side.t, [0, 10, 10, 10]));
const rs = L.readSidecar(JSON.parse(JSON.stringify(side)), 4);
check('sidecar: read back', !rs.est && same(rs.t, [0, 10, 20, 30]) && same(rs.e, [5, 'd', 900]) && same(rs.s, [0, 100, 1, 0]));
check('sidecar: other packet count means estimated times', L.readSidecar(side, 5).est === true);
/* live times too broken to clean (cleanTimes null) are not saved (no t), rather than 40 ms
 * estimates passed off as measured: the file reads back as estimated */
const gappy = L.makeSidecar({ t: new Array<undefined>(100).fill(undefined), s: [], e: [], c: [] }, 100);
check('sidecar: unusable live times are not saved (no t) and read back as estimated', !('t' in gappy) && L.readSidecar(JSON.parse(JSON.stringify(gappy)), 100).est === true);
check('sidecar: not an object is ignored', !!L.readSidecar('x', 4).est && L.readSidecar([1], 4).s.length === 0);
const bad = L.readSidecar({ lmrs: 1, s: [0, 1, 2, 3, 'x', 1, 2, 3, 5, 6, 7, 8], e: [1, 'z', 3, 2, 'k', 50, 3, 'k'], c: [1, 2], start: 99 }, 4);
check('sidecar: bad tuples and unknown event types are dropped', same(bad.s, [0, 1, 2, 3, 5, 6, 7, 8]) && same(bad.e, [2, 'k', 50]) && same(bad.c, []) && bad.start === 0);
/* #146 LM-DEEP-REPLAY-04: imported tuples out of time order are put in order (whole tuples, the same
 * time as they came), as the binary search of the overlays (lastIdx) needs */
const disordered = L.readSidecar({ lmrs: 1, c: [0, 0, 0, 1000, 10, 10, 500, 5, 5], e: [700, 'k', 1, 200, 'd', 2, 700, 'v', 3] }, 4);
check('#146 LM-DEEP-REPLAY-04: sidecar tuples out of time order are sorted whole, same times kept in order',
    same(disordered.c, [0, 0, 0, 500, 5, 5, 1000, 10, 10]) && same(disordered.e, [200, 'd', 2, 700, 'k', 1, 700, 'v', 3]));
check('sidecar: found in the game info array', L.findSidecar([1, 'm', 'r', 'n', '{}', side]) === side && L.findSidecar([1, 2]) === null && L.findSidecar(null) === null);

/* 3. bookmarks */
const ev: Array<number | string> = [];
const E = (tm: number, ty: string, v: number): number => ev.push(tm, ty, v);
E(1000, 'k', 100); E(1500, 'k', 50); E(5000, 'k', 30);        // two kills (first two grouped)
E(8000, 'v', 1); E(8500, 'v', 1);                             // one virus bookmark x2
E(10000, 'p', 1);                                             // single split: no bookmark
E(12000, 'p', 1); E(12200, 'p', 1); E(12300, 'p', 1);         // triple split
E(20000, 'p', 2);                                             // double split macro
E(30000, 'd', 5000);
const sm: number[] = [];
const S = (tm: number, m: number, c: number, p: number): number => sm.push(tm, m, c, p);
S(14000, 1000, 1, 3); S(14250, 1000, 1, 1); S(14500, 1000, 1, 1); // reaches 1st
S(14750, 1000, 1, 2); S(15000, 1000, 1, 1);                       // back to 1st within 5 s: no new mark
S(16000, 2000, 1, 1); S(16250, 900, 1, 2);                        // big loss 1100
S(25000, 2000, 1, 2); S(25250, 2000, 10, 2);                      // cells jump +9: split without a sent split
S(29000, 6000, 3, 2); S(29250, 3000, 3, 2);                       // loss right before the death: dropped
const marks = L.detectBookmarks({ e: ev, s: sm });
const kinds = marks.map((m) => m.k + (m.n && m.n > 1 ? m.n : '')).join(',');
check('bookmarks: kinds in time order (' + kinds + ')', kinds === 'kill2,kill,virus2,split3,top1,loss,split2,split9,death');
check('bookmarks: grouped kill sums the mass', marks[0].v === 150 && marks[0].t === 1000);
check('bookmarks: death carries the mass', marks[marks.length - 1].v === 5000);
check('bookmarks: loss amount', marks.find((m) => m.k === 'loss')!.v === 1100);
check('bookmarks: end time limits them', L.detectBookmarks({ e: ev, s: sm }, { endT: 9000 }).length === 3);
const feedLoss = L.detectBookmarks({ e: [16100, 'f', 0], s: [16000, 2000, 1, 0, 16250, 900, 1, 0] });
check('bookmarks: mass lost while feeding is not a loss', feedLoss.length === 0);
const gain = L.detectBookmarks({ e: [], s: [0, 500, 1, 0, 250, 900, 1, 0] });
check('bookmarks: big gain without kill events', gain.length === 1 && gain[0].k === 'gain' && gain[0].v === 400);
check('bookmarks: no gain bookmark when kills are recorded', L.detectBookmarks({ e: [100, 'k', 30], s: [0, 500, 1, 0, 250, 900, 1, 0] }).every((m) => m.k !== 'gain'));
const vir = L.detectBookmarks({ e: [1000, 'v', 1], s: [900, 500, 1, 0, 1100, 500, 12, 0] });
check('bookmarks: cells from a virus pop are not a split', vir.length === 1 && vir[0].k === 'virus');
/* #146 LM-DEEP-REPLAY-10: the windows stay inclusive (a feed 2 s before, a death 1.5 s after) and a long
 * history is not scanned per sample: 30000 samples with 30000 later feeds took seconds (samples x events).
 * The bound is 3000 ms: the linear scan takes tens of ms alone, but a busy machine (tests run in parallel) can
 * stretch it several times; the scan per sample it guards against took several seconds */
{
    const edgeFeed = L.detectBookmarks({ e: [14250, 'f', 0], s: [16000, 2000, 1, 0, 16250, 900, 1, 0] });
    const edgeDeath = L.detectBookmarks({ e: [17750, 'd', 900], s: [16000, 2000, 1, 0, 16250, 900, 1, 0] });
    const n = 30000, ls: number[] = [], le: Array<number | string> = [];
    for (let i = 0; i < n; i++) ls.push(i * 1000, i % 2 ? 100 : 1000, 1, 0);
    for (let i = 0; i < n; i++) le.push(n * 1000 + 10000 + i, 'f', 0);
    const t0 = Date.now();
    const long = L.detectBookmarks({ e: le, s: ls });
    const ms = Date.now() - t0;
    check('#146 LM-DEEP-REPLAY-10: bookmark windows inclusive at their edges; 30000 samples x 30000 feeds in ' + ms + ' ms (< 3000)',
        edgeFeed.length === 0 && edgeDeath.map((m) => m.k).join() === 'death' && long.some((m) => m.k === 'loss') && ms < 3000);
}
check('peak mass from samples and deaths', L.peakMass({ s: sm, e: ev }) === 6000);

/* RA-10-05: valid dense windows (including tied times) must not rescan all previous (bound 3000 ms: a busy machine stretched it past 800 ms)
 * samples. At exactly 2 s, both previous extrema still contribute; just after, they expire. */
{
    const dense: number[] = [];
    for (let i = 0; i < 30000; i++) dense.push(1000, 1000, 1, 0);
    const t0 = Date.now();
    const denseMarks = L.detectBookmarks({ e: [], s: dense });
    const elapsed = Date.now() - t0;
    const edge = L.detectBookmarks({ e: [], s: [0, 1000, 1, 0, 2000, 600, 1, 0] });
    const outside = L.detectBookmarks({ e: [], s: [0, 1000, 1, 0, 2001, 600, 1, 0] });
    const gainEdge = L.detectBookmarks({ e: [], s: [0, 400, 1, 0, 0, 500, 1, 0, 2000, 1000, 1, 0] });
    const gainOutside = L.detectBookmarks({ e: [], s: [0, 400, 1, 0, 0, 500, 1, 0, 2001, 1000, 1, 0] });
    check('RA-10-05: dense sample window (' + elapsed + ' ms), inclusive extrema and expiry',
        denseMarks.length === 0 && elapsed < 3000 && edge.length === 1 && edge[0].k === 'loss' && edge[0].v === 400 &&
        outside.length === 0 && gainEdge.length === 1 && gainEdge[0].k === 'gain' && gainEdge[0].v === 600 && gainOutside.length === 0);
}

/* 4. clips */
const times: number[] = []; for (let i = 0; i < 1000; i++) times.push(i * 100); // 100 s, 10 packets/s
const cell = (i: number): boolean => i % 2 === 1;                               // odd packets are cell updates
const exact = L.cutInterval(times, 600, 700, { checkpoints: [0, 300], compact: false });
check('clip exact: starts at the newest checkpoint', exact.idx[0] === 300 && exact.idx.length === 400 && exact.idx[exact.idx.length - 1] === 699);
check('clip exact: playback starts at In', exact.idx[exact.start] === 600 && exact.times[exact.start] === 30000);
check('clip exact: times rebased to 0', exact.times[0] === 0);
const small = L.cutInterval(times, 600, 700, { checkpoints: [0, 300], compact: true, isCell: cell, warmMs: 10000 });
check('clip small: old cell updates left out', small.idx.length === 100 + 200 && small.idx.filter((i) => i < 500).every((i) => i % 2 === 0));
check('clip small: warm-up keeps everything', small.idx.indexOf(500) !== -1 && small.idx.indexOf(501) !== -1);
check('clip small: start at In, earlier packets at time 0', small.idx[small.start] === 600 && small.times[small.start] === 10000 && small.times[0] === 0);
check('clip: times never go back', small.times.every((v, i, a) => !i || v >= a[i - 1]));
check('clip: In at a checkpoint starts there', L.cutInterval(times, 300, 310, { checkpoints: [0, 300] }).idx[0] === 300);
check('clip: out of range is clamped', L.cutInterval(times, -5, 5000, {}).idx.length === 1000);
/* a clip that starts at a later checkpoint takes the newest packet of each kind from before it */
{
    const bdv = (x0: number, y0: number, x1: number, y1: number, gt?: number): DataView => {
        const v = new DataView(new ArrayBuffer(gt == null ? 33 : 37));
        v.setUint8(0, 64);
        [x0, y0, x1, y1].forEach((x, i) => v.setFloat64(1 + i * 8, x, true));
        if (gt != null) v.setUint32(33, gt, true);
        return v;
    };
    const one = (...b: number[]): DataView => new DataView(new Uint8Array(b).buffer);
    check('carry kinds: borders (handshake with game type, full agar.io, other), beacon, leaderboard, pie, camera',
        typeof L.carryKind === 'function' && L.carryKind(bdv(-7071, -7071, 7071, 7071, 0)) === 'bg' && L.carryKind(bdv(-7071, -7071, 7071, 7071, 0xFFFFFFFF)) === 'bf' && L.carryKind(bdv(0, 0, 14190, 14100)) === 'bf' &&
        L.carryKind(bdv(100, 100, 4350, 2660)) === 'b' && L.carryKind(one(64, 1, 2)) === '' && L.carryKind(one(240, 0x4C, 0x57, 1)) === 'el' && L.carryKind(one(240, 0x4C, 0x4D)) === '' &&
        L.carryKind(one(49, 0)) === 'lb' && L.carryKind(one(53)) === 'lb' && L.carryKind(one(54)) === 'lb' && L.carryKind(one(50)) === 'pie' && L.carryKind(one(17)) === 'cam' &&
        L.carryKind(one(16)) === '' && L.carryKind(one(18)) === '');
    const carry = [1, 'bg', 2, 'el', 5, 'lb', 40, 'b', 120, 'lb', 250, 'cam', 299, 'b', 310, 'lb', 650, 'b'];
    const c1 = L.cutInterval(times, 600, 700, { checkpoints: [0, 300], compact: false, carry });
    check('clip carry: newest of each kind before the checkpoint, in packet order, then the checkpoint (' + c1.idx.slice(0, 6) + ')',
        same(c1.idx.slice(0, 6), [1, 2, 120, 250, 299, 300]) && c1.idx.length === 405 && c1.idx[c1.start] === 600 && c1.times.slice(0, 6).every((v) => v === 0) && c1.times[c1.start] === 30000);
    const c2 = L.cutInterval(times, 600, 700, { checkpoints: [0, 300], compact: true, isCell: cell, warmMs: 10000, carry });
    check('clip carry: compact clips too, times never go back', c2.idx.slice(0, 5).join() === '1,2,120,250,299' && c2.idx[5] === 300 && c2.idx[c2.start] === 600 && c2.times.every((v, i, a) => !i || v >= a[i - 1]));
    check('clip carry: a clip from packet 0 has everything already', same(L.cutInterval(times, 10, 50, { checkpoints: [0, 300], carry }).idx, L.cutInterval(times, 10, 50, { checkpoints: [0, 300] }).idx));
}
const cs = L.cutSide({ s: [5000, 1, 1, 0, 65000, 2, 1, 0], e: [61000, 'k', 30, 80000, 'd', 9], c: [] }, 50000, 50000, 69900);
check('clip: samples and events of the span, rebased', same(cs.s, [15000, 2, 1, 0]) && same(cs.e, [11000, 'k', 30]));

/* 5. .lm files */
const pkInit = [new DataView(new Uint8Array([16, 1, 2, 255]).buffer), new DataView(new Uint8Array([18]).buffer), new DataView(new Uint8Array([0, 200, 7]).buffer, 1, 2)];
const spec = [1700000000000, ':ffa', 'EU', 'nick', '{"a":"https://x/y.png"}'];
const text = L.lmFileParts(pkInit, spec, { lmrs: 1, t: [0, 20, 20], s: [], e: [], c: [] }).join('');
const arr = JSON.parse(text) as unknown[];
check('file: old layout (packets then the game info array)', arr.length === 4 && typeof arr[0] === 'string' && Array.isArray(arr[3]) && arr[3][4] === spec[4]);
const back = L.parseLmText(text);
check('file: packets read back (view offsets kept)', back.packets.length === 3 && same(Array.from(new Uint8Array(back.packets[2].buffer)), [200, 7]) && back.packets[0].getUint8(3) === 255);
check('file: Studio data read back', !back.side.est && same(back.side.t, [0, 20, 40]));
const old = L.parseLmText(JSON.stringify(['\u0010\u0001', '\u0012', [1, 'm', 'r', 'n']]));
check('file: old file without Studio data', old.packets.length === 2 && old.side.est === true);
check('file: old file ending with null', L.parseLmText(JSON.stringify(['\u0010', null])).packets.length === 1);
/* a file saved by the old replay window (LMexpress/replay.js saveTextAsFile, now removed):
 * each packet's whole buffer as a binary string (ab2str, in 32 KB chunks), the game info last */
const oldAb2str = (buf: ArrayBuffer): string => {
    const b = new Uint8Array(buf);
    let o = '';
    for (let i = 0; i < b.length; i += 32768) o += String.fromCharCode(...b.subarray(i, i + 32768));
    return o;
};
const bigBuf = new Uint8Array(70000); for (let i = 0; i < bigBuf.length; i++) bigBuf[i] = (i * 7) & 255;
const oldPk = [new Uint8Array([16, 0, 128, 255]).buffer, new Uint8Array([18]).buffer, bigBuf.buffer];
const oldSpec = [1600000000000, ':party', 'EU-London', 'old nick', '{"old nick":"https://example.com/s.png"}'];
const oldWin = L.parseLmText(JSON.stringify([...oldPk.map(oldAb2str), oldSpec]));
check('file: old replay window file opens (bytes, big packet, game info, estimated times)', oldWin.packets.length === 3 &&
    same(Array.from(new Uint8Array(oldWin.packets[0].buffer)), [16, 0, 128, 255]) && oldWin.packets[2].byteLength === 70000 &&
    oldWin.packets[2].getUint8(69999) === bigBuf[69999] && same(oldWin.spec, oldSpec) && oldWin.side.est === true && oldWin.side.start === 0);
const resaved = JSON.parse(L.lmFileParts(oldWin.packets, oldWin.spec, null).join('')) as unknown[];
check('file: an old file exported again keeps the old layout', resaved.length === 4 && resaved[0] === oldAb2str(oldPk[0]) && same(resaved[3], oldSpec));
let threw = false; try { L.parseLmText('{"a":1}'); } catch (_e) { threw = true; }
check('file: not a replay is rejected', threw);
check('file: game info padded for old readers (skins slot)', same(L.fileSpec([5], null), [5, '', '', '', '{}']));
/* #146 LM-DEEP-REPLAY-08: the Export of a recording in memory with estimated times keeps its samples,
 * events, cursor points and clip start (before: all dropped; the real memoryFile with its helpers) */
{
    const rsJs = _lmReadSource('LMexpress/modules/replaystudio.js').replace(/\r\n/g, '\n');
    const at = rsJs.indexOf('    function memoryFile(key) {');
    const fnSrc = at < 0 ? '' : rsJs.slice(at, rsJs.indexOf('\n    }\n', at) + 6);
    const rec = Object.assign([pkInit[0], pkInit[1]], { _lmSide: L.readSidecar({ lmrs: 1, s: [0, 100, 1, 1], e: [0, 'd', 100], c: [0, 12, 34], start: 1 }, 2) });
    const memoryFile = (new Function('recArr', 'savedSpec', 'makeSidecar', 'sideOut', 'lmFileParts', 'window', fnSrc + '\nreturn memoryFile;') as (...a: unknown[]) => (k: string) => string[] | null)(
        () => rec, (_k: string, s: unknown) => s || [1, 'm', 'r', 'n'], L.makeSidecar, L.sideOut, L.lmFileParts, {});
    const parts = fnSrc ? memoryFile('k') : null;
    const again = parts ? L.parseLmText(parts.join('')) : null;
    check('#146 LM-DEEP-REPLAY-08: an estimated-time recording exported from memory keeps its samples, events, cursor points and clip start',
        !!again && again.side.est === true && same(again.side.s, [0, 100, 1, 1]) && same(again.side.e, [0, 'd', 100]) && same(again.side.c, [0, 12, 34]) && again.side.start === 1);
}
/* #265 MED-RS-ASYNC-BUILD / CRIT-REPLAY-IMPORT: a large file parsed off the main thread whose library entry
 * cannot be built (over a budget, or its packet copy not allocated) is told and settles as null, as the
 * synchronous readLm does (before: the promise rejected and nothing was told); a stale read stays silent */
{
    const rsJs = _lmReadSource('LMexpress/modules/replaystudio.js').replace(/\r\n/g, '\n');
    const at = rsJs.indexOf('    function readLmAsync(text, name, current) {');
    const fnSrc = at < 0 ? '' : rsJs.slice(at, rsJs.indexOf('\n    }\n', at) + 6);
    let told = 0;
    const mk = (build: () => unknown) => (new Function('parseLmTextAsync', 'buildLmEntry', 'importError', fnSrc + '\nreturn readLmAsync;') as (...a: unknown[]) => (t: string, n: string, c: () => boolean) => Promise<unknown>)(
        () => Promise.resolve({ packets: [] }), build, () => { told++; });
    pending.push((async () => {
        let rejected = false;
        const failed = await mk(() => { throw new RangeError('Array buffer allocation failed'); })('x', 'a.lm', () => true).catch(() => { rejected = true; return 'rejected'; });
        const toldFailed = told;
        const stale = await mk(() => { throw new Error('x'); })('x', 'a.lm', () => false).catch(() => 'rejected');
        const ok = await mk(() => ({ entry: 1 }))('x', 'a.lm', () => true);
        check('#265 MED-RS-ASYNC-BUILD: an async import whose entry cannot be built is told once and settles as null; a stale one is silent; a good one returns its entry',
            !!fnSrc && !rejected && failed === null && toldFailed === 1 && stale === null && told === 1 && !!ok && (ok as { entry: number }).entry === 1);
    })());
}
/* owner 2026-12-15 (no reserved keys): while the Studio drives a replay its key block follows the Hotkeys window's
 * bindings (the real listener): split moved to X is blocked, Space bound to Show grid is not, a keyup is never
 * blocked (a hold taken before the replay ends), typing is never blocked. The fixed key list blocked Space and
 * let X split. */
{
    const rsJs = _lmReadSource('LMexpress/modules/replaystudio.js').replace(/\r\n/g, '\n');
    const at = rsJs.indexOf('    var BLOCK_CMDS = {');
    const end = at < 0 ? -1 : rsJs.indexOf('    }, true);\n', at);
    const blockSrc = at < 0 || end < 0 ? '' : rsJs.slice(at, end + 14);
    const lis: Record<string, Array<(e: unknown) => void>> = {};
    const names: Record<number, string> = { 32: 'SPACE', 88: 'X', 87: 'W' };
    const win = {
        hotkeys: { X: 'hk-split', SPACE: 'hk-showGrid', W: 'hk-feed' } as Record<string, string>,
        hotkeysSetup: { getPressedKey: (e: { keyCode: number }) => names[e.keyCode] || '' }
    };
    const doc = { addEventListener: (t: string, f: (e: unknown) => void) => { (lis[t] = lis[t] || []).push(f); } };
    if (blockSrc) (new Function('window', 'document', 'P', 'active', blockSrc) as (...a: unknown[]) => void)(win, doc, { driving: true }, () => true);
    const press = (type: string, keyCode: number, tagName = 'CANVAS') => {
        const ev = { keyCode, target: { tagName }, stopped: false, stopImmediatePropagation() { ev.stopped = true; }, preventDefault() { } };
        (lis[type] || []).forEach((f) => f(ev));
        return ev.stopped;
    };
    const got = [press('keydown', 88), press('keydown', 32), press('keydown', 87), press('keyup', 88), press('keydown', 88, 'INPUT')];
    check('owner 2026-12-15: the Replay Studio key block follows the bindings (split on X blocked, Space on Show grid and a keyup not, typing not) (' + got.join() + ')',
        !!blockSrc && got.join() === 'true,false,true,false,false');
}
check('file: an older Studio object is replaced, not doubled', L.fileSpec([1, 'm', 'r', 'n', '{}', { lmrs: 1 }], { lmrs: 1, x: 1 }).filter((v) => v && typeof v === 'object').length === 1);

/* 6. library entries */
const packed = L.packPackets(pkInit);
const un = L.unpackPackets(packed.buf, packed.lens)!;
check('library: packets pack and unpack', un.length === 3 && un[2].byteLength === 2 && un[2].getUint8(0) === 200 && un[0].buffer !== un[1].buffer);
check('library: damaged lengths are rejected', L.unpackPackets(packed.buf, new Uint32Array([99]).buffer) === null && L.unpackPackets('x', packed.lens) === null);
/* #146 LM-DEEP-REPLAY-09: a stored entry is read within the .lm budgets and its lengths cover its bytes
 * exactly (before: a packet over the limit, bytes over the budget and bytes no packet held were read) */
{
    const lim = L.LIMITS;
    const keep = { packets: lim.packets, packetBytes: lim.packetBytes, bytes: lim.bytes };
    const ab = (n: number): ArrayBuffer => new Uint8Array(n).buffer;
    const lens = (...l: number[]): ArrayBuffer => new Uint32Array(l).buffer;
    lim.packetBytes = 8; lim.bytes = 8; lim.packets = 4;
    const edge = L.unpackPackets(ab(8), lens(4, 4)), empty = L.unpackPackets(ab(0), lens(0));
    const refused = [L.unpackPackets(ab(10), lens(10)), L.unpackPackets(ab(10), lens(2, 2)), L.unpackPackets(ab(6), lens(6, 0, 0, 0, 0))];
    Object.assign(lim, keep);
    const big = L.unpackPackets(ab(lim.packetBytes + 1), lens(lim.packetBytes + 1));
    let bigPack = '';
    try { L.packPackets([new DataView(ab(lim.packetBytes + 1))]); } catch (e) { bigPack = (e as Error).message; }
    check('#146 LM-DEEP-REPLAY-09: library packets within the budgets and covering the stored bytes exactly; exact edges and empty packets kept',
        !!edge && edge.length === 2 && !!empty && empty.length === 1 && refused.every((r) => r === null) && big === null && /too large/.test(bigPack));
}
const good: RsRecordInput = { id: 'r1abc', name: '  My  game\u0007 ', tags: ['Kill', 'kill', ' best ', '', 'x'.repeat(40)], date: 1700000000000, server: 'expanding.land', packets: 120, duration: 60000, peakMass: 12000.4, bytes: 5000 };
const v = L.validateRecord(good);
check('library: valid entry kept, text cleaned', !!v && v.name === 'My  game' && v.peakMass === 12000);
check('library: tags trimmed, lower case, unique, short', !!v && same(v.tags, ['kill', 'best', 'x'.repeat(24)]));
check('library: bad id rejected', L.validateRecord(Object.assign({}, good, { id: '../x' })) === null);
check('library: bad date rejected', L.validateRecord(Object.assign({}, good, { date: 'today' })) === null);
check('library: bad packet count rejected', L.validateRecord(Object.assign({}, good, { packets: 0 })) === null && L.validateRecord(Object.assign({}, good, { packets: 1.5 })) === null);
check('library: not an object rejected', L.validateRecord(null) === null && L.validateRecord([good]) === null);
check('library: bad numbers become 0', L.validateRecord(Object.assign({}, good, { duration: -5, peakMass: NaN }))!.duration === 0);
check('library: tags from text', same(L.parseTags('Kill, #top; funny,,'), ['kill', 'top', 'funny']));
const lst = [L.validateRecord(good), L.validateRecord(Object.assign({}, good, { id: 'r2', name: 'Another', tags: ['top'], date: 1800000000000, peakMass: 5 }))];
check('library: search by tag and words', L.searchRecords(lst, '#top').length === 1 && L.searchRecords(lst, 'my game').length === 1 && L.searchRecords(lst, '').length === 2);
check('library: sort newest / by mass', L.sortRecords(lst, 'new')[0].id === 'r2' && L.sortRecords(lst, 'mass')[0].id === 'r1abc' && L.sortRecords(lst, 'name')[0].name === 'Another');
check('server label from a key', L.serverLabel('wss://eu.expanding.land:443/x?t=1(2)') === 'eu.expanding.land:443' && L.serverLabel('abc1234(3).lm') === 'abc1234');

/* 7. playback: the real driver (RS.drive) on a fake clock, with the game's own replay hooks taken from
 * ogario/ogario.v4.js (LMEvents, _lmEvReplay, lmReplayResetWorld, playReplayLM, replayfunctions,
 * onPlayerDeath) and a small stand-in protocol whose packets add, move, eat and remove cells, set own
 * cells, the border, the camera and the leaderboard, and clear all (18) or own cells (20). The world
 * after every step must equal the packets played forwards from the take-over up to that position. */
{
    const v4 = _lmReadSource(process.argv[3] || _lmResolvePath('ogario/' + ('ogario.v4.js')));
    const NL4 = v4.includes('\r\n') ? '\r\n' : '\n';
    const cut4 = (from: string, to: string): string | null => {
        const a = v4.indexOf(from.replace(/\n/g, NL4));
        const b = v4.indexOf(to.replace(/\n/g, NL4), a + 1);
        return a < 0 || b < 0 ? null : v4.slice(a, b);
    };
    const coreSrc = {
        events: cut4('/* LMEvents: hooks for user scripts', 'window.spects = window.spects'),
        reset: cut4('function lmReplayResetWorld(', 'window.lmReplayResetWorld = lmReplayResetWorld;'),
        /* the world reset lmReplayResetWorld calls (world-session.js, scope 'replay') */
        wreset: cut4('        _lmWorldReset(scope, why) {\n', '        _lmMbStop() {'),
        ev: cut4('function _lmEvReplay(on, reason, start) {', 'window._lmEvReplay = _lmEvReplay;'),
        types: cut4('var LM_REPLAY_PROTOCOLS = ', '/* The replay connection (token replay^<key>)'),
        play: cut4('function playReplayLM(temp, startAt, ticket) {', '/* Replay controls of the replay bar'),
        rf: cut4('        replayfunctions() {\n', '        closeConnection() {'),
        eviction: cut4('function lmRecCanEvict(', '/* called every MiB of recorded packets'),
        /* the Join box value replayfunctions names the recording after (missing in older cores) */
        tbv: cut4('function _lmTokenBoxValue(id) {', '/* The Private list entries') || '',
        death: cut4('        onPlayerDeath(late) {\n', '        findOwnedVanillaSkin() {'),
        /* P1's life owner (app-life-events.js _lmP1LifeTo, _lmP1Life, _lmP1LifeEnd: #266 FX-BOOT-10) that
         * onPlayerSpawn and onPlayerDeath write through. A core whose death has no life owner needs none. */
        life: ((): string | null => {
            if (!/\._lmP1LifeTo\(/.test(cut4('        onPlayerDeath(late) {\n', '        findOwnedVanillaSkin() {') || '')) return '/* no P1 life owner */';
            return cut4('        _lmP1LifeTo(next, step) {\n', '        onPlayerSpawn() {\n');
        })()
    };
    check('game replay hooks found in ogario.v4.js', Object.values(coreSrc).every(Boolean));
    /* the main client's connect() (realConnect below) */
    const connSrc = cut4('        connect(t) {\n', '        onOpen() {\n');
    check('the main client\'s connect() found in ogario.v4.js', !!connSrc);
    /* the Expanding Land map event methods of the main client (opcode 200 handleMapEvent; _lmResetMapEvent
     * is new, missing in older cores) and the recording's clock */
    const mevSrc = (cut4('        _lmResetMapEvent() {\n', '        /* \u2500\u2500 Expanding Land: Handle map resize events') || '') +
        (cut4('        handleMapEvent(eventType', '        /* Every game packet (live and replay) comes here.') || '');
    const rcSrc = cut4('function lmReplayClockMs(lm) {', 'window.lmReplayClockMs = lmReplayClockMs;') || '';
    /* the game's own handlers of what packets do besides the world (chat, sounds, spawn, death, respawn,
     * menu) and its renderer's frame callback; lmReplayChatCut is new (missing in older cores) */
    const sideSrc = {
        chat: cut4('        displayChatMessage(time, caseof, plId, msg, unnamed, srvName, teamCommand, localOwn, route, peer) {\n', '        displayUserList(') || cut4('        displayChatMessage(time, caseof, plId, msg, unnamed, srvName, teamCommand, localOwn) {\n', '        displayUserList('),
        /* playSound with its volume lookup (_lmSoundChannel), up to the next method; not the commented-out copy before it */
        /* the chat box trim displayChatMessage calls (_lmTrimChatBox, a method since f9fd89c585; missing in older cores) */
        trim: cut4('        _lmTrimChatBox() {\n', '        _lmChatScope() {') || '',
        sound: cut4('\n        playSound(audio) {\n', '        setFBIDs() {'),
        spawn: cut4('        onPlayerSpawn() {\n', '        onPlayerDeath(late) {\n'),
        playTrig: cut4('        _lmPlayButton(sel) {\n', '        _lmQuickAudit('),
        /* autoResp with the check it asks first (_lmAutoRespawnDue, #270 RESP-03); an older core: autoResp alone */
        resp: cut4('        _lmAutoRespawnDue() {\n', '        setAutoResp() {') || cut4('        autoResp() {\n', '        setAutoResp() {'),
        /* showMenu(value, mode): its Expanding Land death mode (#266 FX-WORLD-25); an older core: showMenu(value) */
        menu: cut4('        showMenu(value, mode) {\n', '        escapeHTML: function') || cut4('        showMenu(value) {\n', '        escapeHTML: function'),
        /* the menu owner's put-off show (app-menu-visibility.js lmNow, sessionNow, LmMenuPending, pending: #266
         * FX-UI-01 / FX-UI-02) that showMenu and hideMenu use; outside the merged block, so not in ogario.v4.js.
         * A core whose menu has no put-off show needs none. */
        menuOwn: ((): string | null => {
            const m = cut4('        showMenu(value', '        escapeHTML: function') || '';
            if (!/\bpending\./.test(m)) return '/* no put-off show */';
            const mv = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'app', 'app-menu-visibility.js'), 'utf8');
            const end = 'var pending = new LmMenuPending();', a = mv.indexOf('    function lmNow() {'), b = mv.indexOf(end, a);
            return a < 0 || b < 0 ? null : mv.slice(a, b + end.length);
        })(),
        render: cut4('        render() {\n', '        init() {\n'),
        /* the FPS count the game loop calls after a shown frame */
        fps: cut4('        countFps() {\n', '        render() {\n')
    };
    const cutSrc = cut4('function lmReplayChatCut(sess, from) {', 'window.lmReplayChatCut = lmReplayChatCut;');
    const drSrc = _lmReadSource(process.argv[4] || _lmResolvePath('ogario/modules/' + ('deathrecap.js')));
    check('game chat, sound, spawn, death, respawn, menu and render handlers found in ogario.v4.js', Object.values(sideSrc).every(Boolean));
    const pk = (...b: number[]): DataView => new DataView(new Uint8Array(b).buffer);

    interface WorldCell {
        id: number;
        x: number;
        y?: number;
        size: number;
        isPlayerCell?: boolean;
    }
    interface WorldState {
        indexedCells: Record<number, WorldCell>;
        cells: WorldCell[];
        playerCells: WorldCell[];
        playerCellIDs: number[];
        cellcolors: Record<string, string>;
        play: boolean;
        /* the life counted at each spawn (packet-dispatcher.js _lmOp32), onPlayerDeath's one death per life */
        _lmLife?: number;
        mapMinX: number;
        mapMaxX: number;
        mapSize: number;
        _lmServerBorder: Readonly<{ minX: number; maxX: number }> | null;
        viewX: number;
        scale: number;
        leaderboard: Array<{ nick: string; id: number }>;
        playerPosition: number;
        isLegendWorld: boolean;
        mapEvent: { active: boolean; phase: number; startTime?: number };
        handleMapEvent?: (a: number, s1: number, s2: number, x: number, y: number, tr: number, d: number, tier: number) => void;
    }
    interface DriverWorldClient extends WorldState {
        ws: string;
        food: unknown[];
        viruses: unknown[];
        removedCells: unknown[];
        decayInfo: { active: boolean };
        playingReplayRecord?: number;
        playingReplayServer?: string | null;
        gameMode?: string;
        _lmConnState?: string;
        _connectSeq?: number;
        socket?: object | null;
        vnr?: number;
        _lmElTeamsSocket?: object | null;
        _spawnTransitGate?: boolean;
        serverType?: string;
        playerCellsMulti?: unknown[];
        _playerCellIDSet?: Set<number>;
        _lmCellIdentity?: Map<number, unknown> | null;
        _lmGhostRows?: unknown[] | null;
        _lmProtoEpoch?: number;
        quadtree?: unknown;
        clearJellyIndex?: () => void;
        _lmWorldReset?: (scope: string, why: string) => void;
        _lmWorldResetLast?: { scope: string; why: string };
        handleMessage(d: DataView): void;
    }
    interface DriverGlobal {
        console: { log(): void; warn(): void; error: typeof console.error };
        Date: DateConstructor;
        Math: Math;
        JSON: JSON;
        ArrayBuffer: ArrayBufferConstructor;
        Uint8Array: Uint8ArrayConstructor;
        Uint32Array: Uint32ArrayConstructor;
        DataView: DataViewConstructor;
        Error: ErrorConstructor;
        isFinite: typeof isFinite;
        Number: NumberConstructor;
        String: StringConstructor;
        Array: ArrayConstructor;
        Object: ObjectConstructor;
        Map: MapConstructor;
        Set: SetConstructor;
        WeakSet: WeakSetConstructor;
        Promise: PromiseConstructor;
        parseInt: typeof parseInt;
        Boolean: BooleanConstructor;
        window?: DriverGlobal;
        document: Record<string, unknown>;
        performance: { now(): number };
        setTimeout: (fn: () => void, ms: number) => number;
        clearTimeout: (id: number) => void;
        setInterval: () => number;
        clearInterval: () => void;
        requestAnimationFrame: () => number;
        cancelAnimationFrame: () => void;
        localStorage: { getItem(): null; setItem(): void };
        defaultmapsettings: Record<string, unknown>;
        legendmod5?: Record<string, unknown>;
        innerWidth?: number;
        innerHeight?: number;
        chatLimit?: number;
        ogario?: DriverWorldClient;
        toastr?: Record<string, unknown>;
        __env?: Record<string, unknown>;
        /* its map deformation reset; the frame's jelly list the world reset empties (STATE-3 check) */
        drawRender?: { resetLegendWorldMapDeformation?(): void; _jellyCellsScratch?: unknown[]; _lmReplayOverlayFrame?: (() => void) | null; _lmGpuListDrop?(): void; _lmJCandC?: unknown[]; _lmJCandI?: number[] };
        indexedDB?: { open(): Record<string, unknown> };
        LMDyingLight?: { _lm: number; replayLook(o: unknown, off?: boolean): boolean };
        lmDyingLightScript?: () => { then(ok: (a: unknown) => void, bad?: (e: Error) => void): void };
        lmIdxFilter?: <T>(a: T[] | null | undefined, key: string, f: (v: T) => boolean) => T[];
        lmIdxClear?: () => unknown[];
        lmRecDrop?: (k: string) => void;
        lmReplayResetWorld?: () => void;
        /* the per-connection index reset the world reset calls (STATE-3 check) */
        lmObsResetAll?: () => void;
        playReplayLM?: (k: string, s?: unknown, t?: unknown) => unknown;
        lmReplayClockMs?: (lm: unknown) => number | null;
        lmIsReplayConn?: (lm: unknown) => boolean;
        _lmRpAt?: number;
        _lmRpSess?: number;
        temporaryRecordedProtocol?: string | null;
        _lmRecLive?: boolean;
        RecordedProtocol?: Record<string, DataView[] & { _lm?: { p?: string }; _lmSaving?: boolean; _lmSide?: RsSidecar }>;
        RecordedArenasSpecifications?: Record<string, Array<string | number>>;
        RecordedProtocolArenas?: string[];
        _lmEvReplayOn?: boolean;
        _lmReplayPaused?: boolean;
        _lmReplayHoldUntil?: number;
        _lmDROn?: boolean;
        _lmIsRoomUrl?: (u: string) => boolean;
        _lmHooks?: { on(n: string, fn: () => void): void };
        lmReplayStudio?: (a: string, arg?: unknown) => unknown;
        spects?: Array<{ number: number; player?: boolean; active?: boolean }>;
        LMEvents?: {
            on(n: string, fn: (d: { context?: string; reason?: string; mode?: string; previous?: string }) => void): void;
            off(n: string, fn: (d: { context?: string; reason?: string; mode?: string; previous?: string }) => void): void;
            emit(n: string, d?: Record<string, unknown>): void;
            _has(): boolean;
        };
        LMDeathRecap?: { eat(e: unknown, v: unknown, a: boolean, b: boolean, c: number): void };
        $: (sel: string) => {
            val(v?: string): unknown;
            trigger(ev?: string): unknown;
            hide(): unknown;
            text(): string;
            append?(html: string): unknown;
            slice?(a: number, b: number): { remove(): void };
            click?(): unknown;
            show?(): unknown;
            fadeIn?(): unknown;
            fadeOut?(): unknown;
            remove?(): unknown;
            perfectScrollbar?(): unknown;
            stop?(): unknown;
            animate?(): unknown;
            prop?(): number;
            is?(): boolean;
            length?: number;
            0?: { disabled: boolean; closest(): null };
            filter?(fn: (this: unknown, idx: number, el: unknown) => boolean): unknown;
            first?(): unknown;
        };
        jQuery?: DriverGlobal['$'];
        application: {
            ws?: string;
            serverToken?: string;
            customSkinsMap: Record<string, string>;
            chatHistory?: Array<{ message: string }>;
            flushData(keepSkins?: boolean): void;
            gameServerJoin(t: string): void;
            offerReplayTicket?(token: string, t: unknown): void;
            cancelReplayJoin?(t?: unknown): void;
            hideMenu?(): void;
            onPlayerSpawn?(): void;
            onPlayerDeath?(): void;
            showMenu?(v: number): void;
            displayChatMessage?(t: string, c: number, id: number, msg: string): void;
        };
        legendmod: DriverWorldClient;
        LM?: DriverWorldClient;
        LMReplayStudio?: RsApi;
    }
    interface DriverEnv {
        g: DriverGlobal;
        l: DriverWorldClient;
        RS: RsApi;
        handled: number;
        seenCtx: boolean[];
        log: string[];
        ctxLog: string[];
        hist: unknown[];
        costMs: number;
        busy: number;
        stallMs?: number;
        stalled?: (() => void) | null;
        key?: string;
        base?: WorldState;
        hooks?: string[];
        chatLines?: () => number[];
        spawned: () => void;
        died: () => void;
        frame: () => void;
        ate?: (e: WorldCell, v: WorldCell) => void;
        chat?: (n: number) => void;
        toast?: (n: number) => void;
        connect: (t: string) => void;
        add: (key: string, list: DataView[], skins?: Record<string, string>) => string;
        advance: (ms: number, each?: () => void) => void;
        now: () => number;
        ref: (pos: number) => string;
        start: (key: string, pos: number, autoplay: boolean) => void;
        st: () => RsDriveState;
        /* 115 P16 L3: the timers pending on the fake clock; the sizes of LMEvents' listener lists (JSON) */
        pending: () => number;
        lmListeners: () => string;
        /* the app's replay join in this stand-in (app-server-session.js): Replay Studio's offer, the request of the 500 ms timer */
        offer: { token: string; ticket: unknown } | null;
        joinReq: { ticket: unknown; live: boolean } | null;
        played: unknown[];
    }

    function applyPk(w: WorldState, dv: DataView, env: DriverEnv | null): void {
        const op = dv.getUint8(0);
        const a = dv.byteLength > 1 ? dv.getUint8(1) : 0;
        const b = dv.byteLength > 2 ? dv.getUint8(2) : 0;
        const c = dv.byteLength > 3 ? dv.getUint8(3) : 0;
        const del = (id: number): void => {
            const x = w.indexedCells[id];
            if (!x) return;
            delete w.indexedCells[id];
            w.cells = w.cells.filter((e) => e !== x);
            const o = w.playerCellIDs.indexOf(id);
            if (o !== -1) {
                w.playerCellIDs.splice(o, 1);
                w.playerCells = w.playerCells.filter((e) => e !== x);
                if (!w.playerCellIDs.length && w.play) { w.play = false; if (env) env.died(); }
            }
        };
        if (op === 1) {
            del(a);
            const x: WorldCell = { id: a, x: b, size: c };
            w.indexedCells[a] = x; w.cells.push(x);
            w.cellcolors['n' + a] = w.cellcolors['n' + a] || '#' + a;
            if (w.playerCellIDs.indexOf(a) !== -1) { x.isPlayerCell = true; w.playerCells.push(x); }
        } else if (op === 2) del(a);
        else if (op === 3) {
            const e = w.indexedCells[a];
            const v = w.indexedCells[b];
            if (e && v) {
                const own = w.playerCellIDs.indexOf(a) !== -1;
                e.size += v.size;
                del(b);
                if (own && env && env.ate) env.ate(e, v);
            }
        } else if (op === 99) { if (env && env.chat) env.chat(a); }
        else if (op === 250) { if (env && env.toast) env.toast(a); }
        else if (op === 4) { if (w.indexedCells[a]) w.indexedCells[a].x = b; }
        else if (op === 32) {
            if (w.playerCellIDs.indexOf(a) === -1) w.playerCellIDs.push(a);
            const x = w.indexedCells[a];
            if (x && w.playerCells.indexOf(x) === -1) { x.isPlayerCell = true; w.playerCells.push(x); }
            if (!w.play) { w._lmLife = (w._lmLife || 0) + 1; w.play = true; if (env) env.spawned(); }
        } else if (op === 20) { w.playerCellIDs = []; w.playerCells = []; }
        else if (op === 18) {
            w.indexedCells = {}; w.cells = []; w.playerCells = [];
            if (!(w.isLegendWorld && w.play)) w.playerCellIDs = [];
            if (!w.isLegendWorld) { w.mapMinX = -70; w.mapMaxX = 70; w.mapSize = 140; }
        } else if (op === 64 && dv.byteLength >= 33) {
            const x0 = dv.getFloat64(1, true);
            const x1 = dv.getFloat64(17, true);
            w.mapMinX = x0; w.mapMaxX = x1; w.mapSize = x1 - x0;
            w._lmServerBorder = Object.freeze({ minX: x0, maxX: x1 });
        } else if (op === 64) {
            w.mapMinX = -a * 10; w.mapMaxX = a * 10; w.mapSize = a * 20;
            w._lmServerBorder = Object.freeze({ minX: -a * 10, maxX: a * 10 });
        } else if (op === 17) { w.viewX = a; w.scale = b / 10; }
        else if (op === 49) {
            w.leaderboard = [];
            for (let i = 0; i < a; i++) w.leaderboard.push({ nick: 'p' + i + '.' + b, id: i });
            w.playerPosition = a;
        } else if (op === 200) {
            const tr = dv.byteLength >= 43 ? dv.getUint32(34, true) : b;
            if (w.handleMapEvent) w.handleMapEvent(a, 20000, 10000, 0, 0, tr, 50, -1);
            else { const me = w.mapEvent = Object.assign({}, w.mapEvent); me.phase = a >= 1 && a <= 4 ? a : 0; me.active = !!me.phase; }
        }
    }
    function cloneWorld(l: WorldState): WorldState {
        const w: WorldState = {
            indexedCells: {}, cells: [], playerCells: [],
            playerCellIDs: l.playerCellIDs.slice(),
            cellcolors: Object.assign({}, l.cellcolors),
            play: l.play, mapMinX: l.mapMinX, mapMaxX: l.mapMaxX, mapSize: l.mapSize,
            _lmServerBorder: l._lmServerBorder, viewX: l.viewX, scale: l.scale,
            leaderboard: JSON.parse(JSON.stringify(l.leaderboard || [])) as Array<{ nick: string; id: number }>,
            playerPosition: l.playerPosition, isLegendWorld: l.isLegendWorld,
            mapEvent: l.mapEvent && Object.assign({}, l.mapEvent)
        };
        Object.values(l.indexedCells).forEach((x) => { const y = Object.assign({}, x); w.indexedCells[y.id] = y; w.cells.push(y); });
        w.playerCells = l.playerCells.map((x) => w.indexedCells[x.id]).filter(Boolean);
        return w;
    }
    function sig(w: WorldState): string {
        return JSON.stringify({
            cells: Object.values(w.indexedCells).map((x) => [x.id, x.x, x.size]).sort((p, q) => p[0] - q[0]), list: w.cells.length,
            own: w.playerCellIDs.slice().sort(), ownCells: w.playerCells.length, colors: Object.keys(w.cellcolors).sort().length, play: !!w.play,
            border: [w.mapMinX, w.mapMaxX, w.mapSize, w._lmServerBorder && w._lmServerBorder.maxX], cam: [w.viewX, w.scale],
            lb: (w.leaderboard || []).map((e) => e.nick), place: w.playerPosition, zone: w.mapEvent ? [!!w.mapEvent.active, w.mapEvent.phase | 0] : null
        });
    }
    function driverEnv(_packets?: unknown, opts?: { costMs?: number; el?: boolean; real?: boolean; realConnect?: boolean; module?: string }): DriverEnv {
        const o = opts || {};
        let clock = 1000;
        let tid = 0;
        let timers: Array<{ id: number; at: number; fn: () => void }> = [];
        let token = '';
        const g: DriverGlobal = {
            console: { log() { }, warn() { }, error: console.error },
            Date, Math, JSON, ArrayBuffer, Uint8Array, Uint32Array, DataView, Error, isFinite, Number, String, Array, Object, Map, Set, WeakSet, Promise, parseInt, Boolean,
            document: { createElement: () => ({}), getElementById: () => null, addEventListener() { } },
            performance: { now: () => clock },
            setTimeout: (fn, ms) => { timers.push({ id: ++tid, at: clock + Math.max(0, +ms || 0), fn }); return tid; },
            clearTimeout: (id) => { timers = timers.filter((tm) => tm.id !== id); },
            setInterval: () => 0, clearInterval: () => { },
            requestAnimationFrame: () => 0, cancelAnimationFrame: () => { },
            localStorage: { getItem: () => null, setItem() { } },
            defaultmapsettings: {},
            application: {
                customSkinsMap: { bob: 'https://own.example/bob.png' },
                flushData(keepSkins?: boolean) {
                    if (keepSkins) return;
                    const k = g.temporaryRecordedProtocol;
                    if (k && g.RecordedArenasSpecifications && g.RecordedArenasSpecifications[k]) g.RecordedArenasSpecifications[k].push(JSON.stringify(this.customSkinsMap));
                    this.customSkinsMap = Object.create(null) as Record<string, string>;
                },
                gameServerJoin(t2: string) { token = t2; g.setTimeout(() => connect(t2), 5); },
                offerReplayTicket(t2: string, tk: unknown) { env.offer = { token: t2, ticket: tk }; },
                cancelReplayJoin(tk?: unknown) {
                    if (env.joinReq && (tk === undefined || env.joinReq.ticket === tk)) { env.joinReq.live = false; env.joinReq = null; }
                    if (env.offer && (tk === undefined || env.offer.ticket === tk)) env.offer = null;
                }
            },
            $: () => ({ val: () => '', trigger() { }, hide() { }, text: () => '' }),
            legendmod: null as unknown as DriverWorldClient
        };
        g.window = g;
        const l: DriverWorldClient = g.legendmod = {
            ws: 'wss://live.example:443', play: false, indexedCells: {}, cells: [], playerCells: [], playerCellIDs: [], food: [], viruses: [], removedCells: [], cellcolors: Object.create(null) as Record<string, string>,
            mapMinX: -500, mapMaxX: 500, mapSize: 1000, _lmServerBorder: null, viewX: 77, scale: 1, leaderboard: [{ nick: 'live', id: 9 }], playerPosition: 3, isLegendWorld: !!o.el,
            vnr: 0, _connectSeq: 0, socket: null,
            mapEvent: { active: false, phase: 0 }, decayInfo: { active: false }, gameMode: ':ffa',
            handleMessage(dv: DataView) { env.handled++; env.seenCtx.push(!!g._lmEvReplayOn); if (env.costMs) { clock += env.costMs; env.busy += env.costMs; } applyPk(l, dv, env); }
        };
        const realConnect = (url: string, rf: (this: DriverWorldClient) => void): void => {
            const stub: unknown = new Proxy(function () { }, {
                get: (_tgt, k) => k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : stub,
                set: () => true, apply: () => stub, construct: () => stub as object
            });
            /* connect's own steps (ARCH-A8: _lmConnResolve ... _lmConnAfterSocket, cut with it) run for real */
            let steps: Record<string, unknown> = {};
            const self = new Proxy(l, {
                get: (tgt, k) => k in tgt ? Reflect.get(tgt, k) : k === 'flushCellsData' ? () => g.lmReplayResetWorld!() : k === '_finishConnect' ? () => rf.call(l) : typeof k === 'string' && k in steps ? steps[k] : stub
            });
            const win = new Proxy(g, { get: (tgt, k) => k in tgt ? Reflect.get(tgt, k) : stub });
            const base: Record<string, unknown> = {
                window: win, LM: self, setTimeout: () => 0, clearTimeout() { }, setInterval: () => 0, clearInterval() { }, console: { log() { }, info() { }, warn() { }, error() { } },
                Date, Math, Object, Array, String, Number, Boolean, JSON, parseInt, URL, Promise, Map, Set, Error, undefined,
                _lmAddrParts: HOST._lmAddrParts, _lmAddrHostIs: HOST._lmAddrHostIs
            };
            const scope = new Proxy(base, { has: () => true, get: (tgt, k) => k === Symbol.unscopables ? undefined : typeof k === 'string' && k in tgt ? tgt[k] : stub });
            const makeClient = new Function('scope', 'with (scope) { return ({' + connSrc!.replace(/,\s*$/, '') + '}); }') as (sc: unknown) => Record<string, unknown> & { connect(u: string): void };
            const client = makeClient(scope);
            steps = client;
            client.connect.call(self, url);
        };
        /* a connect: a new socket and connection generation (ws-client.js connect), its state; a replay
         * token's request takes the offered ticket (recreateWS) and plays after 500 ms (its timer) */
        const connect = (t2: string): void => {
            token = t2;
            const rf = (vm.runInContext('({' + coreSrc.rf!.replace(/,\s*$/, '') + '}).replayfunctions', g) as (this: DriverWorldClient) => void);
            const offer = env.offer;
            env.offer = null;
            env.joinReq = null;
            l._connectSeq = (l._connectSeq || 0) + 1; l.socket = { n: l._connectSeq };
            if (t2.indexOf('replay') !== -1) {
                if (o.realConnect) realConnect('wss://imsolo.pro.replay:2000', rf);
                else { l.ws = 'wss://imsolo.pro.replay:2000'; rf.call(l); }
                l._lmConnState = 'replay';
                const req = env.joinReq = { ticket: offer && offer.token === t2 ? offer.ticket : undefined, live: true };
                g.setTimeout(() => { if (req.live && env.joinReq === req && String(l.ws).indexOf('replay') !== -1) { env.joinReq = null; g.playReplayLM!(t2.split('^')[1], undefined, req.ticket); } }, 500);
            } else { l.ws = t2; l._lmConnState = 'open'; rf.call(l); }
        };
        const env: DriverEnv = {
            g, l, RS: null as unknown as RsApi, handled: 0, seenCtx: [], log: [], ctxLog: [], hist: [], costMs: o.costMs || 0, busy: 0, offer: null, joinReq: null, played: [],
            spawned: () => g.LMEvents!.emit('spawn', { time: clock }),
            died: () => g.LMEvents!.emit('death', { time: clock, mass: 1, msAlive: 1 }),
            frame: () => { if (l.play) g.LMEvents!.emit('massUpdate', { mass: 10, cells: l.playerCells.length }); },
            connect,
            add: (key, list, skins) => {
                const copy = list.slice() as DataView[] & { _lmSide?: RsSidecar };
                copy._lmSide = { t: list.map((_, i) => i * 40), est: false, s: [], e: [], c: [], start: 0 };
                g.RecordedProtocol![key] = copy; g.RecordedArenasSpecifications![key] = [1700000000000, ':ffa', 'EU', 'nick', JSON.stringify(skins || { bob: 'https://rec.example/bob.png' })];
                g.RecordedProtocolArenas!.push(key);
                return key;
            },
            advance: (ms, each) => {
                const end = clock + ms;
                for (; ;) {
                    timers.sort((p, q) => p.at - q.at || p.id - q.id);
                    const tm = timers[0];
                    if (!tm || tm.at > end) break;
                    timers.shift();
                    if (tm.at > clock) clock = tm.at;
                    if (env.stallMs) { clock += env.stallMs; if (env.stalled) env.stalled(); }
                    tm.fn();
                    env.frame();
                    if (each) each();
                }
                clock = Math.max(clock, end);
            },
            now: () => clock,
            pending: () => timers.length,
            lmListeners: () => {
                const lists = (g as unknown as { _lmEvLists?: Record<string, unknown[]> })._lmEvLists || {};
                return JSON.stringify(Object.keys(lists).sort().map((k) => k + ':' + lists[k].length));
            },
            ref: (pos) => { const w = cloneWorld(env.base!); const list = g.RecordedProtocol![env.key!]; for (let i = 0; i < pos; i++) applyPk(w, list[i], null); return sig(w); },
            start: (key, pos, autoplay) => {
                env.key = key;
                env.RS.drive.select(key);
                const to = env.RS.takeOver;
                env.RS.takeOver = function (k, s, t) { env.base = cloneWorld(l); return to.call(this, k, s, t); };
                if (autoplay) env.RS.drive.play(1); else env.RS.drive.seek(pos, false);
                env.advance(600);
                env.RS.takeOver = to;
            },
            st: () => env.RS.state()
        };
        g.$ = (sel) => ({
            val(v) { if (v === undefined) return sel === '#server-token' ? token : ''; if (sel === '#server-token') token = String(v); return undefined; },
            trigger() { if (sel === '#server-join') g.setTimeout(() => connect(token), 5); },
            hide() { }, text: () => ''
        });
        /* the world reset marks the fades it drops absent (#146 LM-B44: cell-index.js lmIdxClear) */
        g.lmIdxClear = () => [];
        vm.createContext(g);
        /* the game mode's writer a rebuild puts the carried mode back through (world-state.js, EV-10a) */
        vm.runInContext(sourcePaths.readWorldSetters() + sourcePaths.readReplaySetters(), g);
        /* (LMEvents' private listener lists, read by lmListeners) */
        vm.runInContext(coreSrc.eviction + '\n' + coreSrc.tbv + '\n' + coreSrc.events!.replace('function _has(name) {', 'window._lmEvLists = L; function _has(name) {') + '\n' + coreSrc.reset + '\nwindow.lmReplayResetWorld = lmReplayResetWorld;\n' + coreSrc.ev + '\nwindow._lmEvReplay = _lmEvReplay;\n' + coreSrc.types + '\n' + coreSrc.play + '\nwindow.playReplayLM = playReplayLM;\n/* the replay bar (replay-runtime.js) is not loaded here: its on-demand tick start is a no-op */ function lmReplayBarTick() { } lmReplayBarTick.run = function () { };', g);
        Object.assign(l, vm.runInContext('({' + (coreSrc.wreset || '').replace(/,\s*$/, '') + '})', g));
        if (mevSrc && rcSrc) {
            g.LM = l;
            vm.runInContext(rcSrc + '\nwindow.lmReplayClockMs = lmReplayClockMs;', g);
            Object.assign(l, vm.runInContext('({' + mevSrc.replace(/,\s*$/, '') + '})', g) as Record<string, unknown>);
        }
        ['spawn', 'death', 'massUpdate'].forEach((n) => g.LMEvents!.on(n, (d2) => env.ctxLog.push(n + ':' + d2.context)));
        ['replayStart', 'replayStop'].forEach((n) => g.LMEvents!.on(n, (d2) => env.log.push(n + (d2.reason ? ':' + d2.reason : ''))));
        if (o.real) {
            const hooks: string[] = env.hooks = [];
            g.Date = (class extends Date { static override now() { return clock; } }) as unknown as DateConstructor;
            const byId: Record<string, El> = {};
            class El {
                tagName: string;
                children: El[] = [];
                style: Record<string, unknown> = {};
                attrs: Record<string, string> = {};
                _text = '';
                parentNode: El | null = null;
                id = '';
                _made?: boolean;
                constructor(tag: string) { this.tagName = tag; }
                get textContent(): string { return this._text; }
                set textContent(v: string) { this._text = String(v); }
                get childNodes(): El[] { return this.children; }
                get firstChild(): El | null { return this.children[0] || null; }
                get lastChild(): El | null { return this.children[this.children.length - 1] || null; }
                get nextSibling(): El | null { const a = this.parentNode ? this.parentNode.children : []; return a[a.indexOf(this) + 1] || null; }
                appendChild(c: El): El { c.parentNode = this; this.children.push(c); if (c.id) byId[c.id] = c; return c; }
                removeChild(c: El): El { this.children = this.children.filter((x) => x !== c); c.parentNode = null; return c; }
                getAttribute(n: string): string | null { return n in this.attrs ? this.attrs[n] : null; }
                getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; }
            }
            const body = new El('body');
            const box = new El('div');
            box.id = 'chat-box'; body.appendChild(box);
            env.chatLines = () => box.children.map((e) => +(/line (\d+)/.exec(e._text) || [0, -1])[1]);
            /* the menu's guest Play button (_lmTriggerMenuPlay presses a real, enabled one) */
            const playBtn = { disabled: false, closest: () => null, classList: { contains: () => false }, style: {} };
            g.document = { createElement: (t2: string) => { const e = new El(t2); e._made = true; return e; }, getElementById: (id: string) => (byId[id] && byId[id].parentNode ? byId[id] : null), body, hidden: false,
                querySelectorAll: (q2: string) => (q2 === '.btn-play-guest' ? [playBtn] : []), addEventListener() { } };
            g.innerWidth = 915; g.innerHeight = 412;
            const q: DriverGlobal['$'] = (sel) => {
                const obj = {
                    val(v?: string) { if (v === undefined) return sel === '#server-token' ? token : ''; if (sel === '#server-token') token = v; return obj; },
                    trigger() { if (sel === '#server-join') g.setTimeout(() => connect(token), 5); return obj; },
                    append(html: string) {
                        if (sel !== '#chat-box') return obj;
                        const e = new El('div');
                        const s = /data-lm-rp="(\d+)"/.exec(html);
                        const i = /data-lm-rpi="(\d+)"/.exec(html);
                        if (s) e.attrs['data-lm-rp'] = s[1];
                        if (i) e.attrs['data-lm-rpi'] = i[1];
                        e._text = html.replace(/<[^>]*>/g, '');
                        box.appendChild(e);
                        return obj;
                    },
                    slice(a: number, b: number) { const list = sel === '#chat-box .message' ? box.children.slice(a, b) : []; return { remove() { list.forEach((x) => box.removeChild(x)); } }; },
                    click() { if (sel === '.btn-play' || sel === '.btn-play-guest' || (sel as unknown) === playBtn) hooks.push('respawn'); return obj; },
                    show() { if (sel === '#overlays') hooks.push('menu'); return obj; },
                    fadeIn() { if (sel === '#overlays') hooks.push('menu'); return obj; },
                    hide() { if (sel === '#overlays') hooks.push('menu-hide'); return obj; },
                    fadeOut() { if (sel === '#overlays') hooks.push('menu-hide'); return obj; },
                    remove() { return obj; }, perfectScrollbar() { return obj; }, stop() { return obj; }, animate() { return obj; }, prop() { return 0; }, is() { return false; }, text: () => '',
                    length: 1, 0: { disabled: false, closest() { return null; } },
                    filter(fn: (this: unknown, idx: number, el: unknown) => boolean) { return fn.call(obj[0], 0, obj[0]) ? obj : { length: 0, filter() { return this; }, first() { return this; }, click() { } }; },
                    first() { return obj; }
                };
                return obj;
            };
            g.$ = g.jQuery = q;
            const toast = (): void => { hooks.push('toast'); };
            g.toastr = { success: toast, info: toast, warning: toast, error: toast, clear() { }, options: {} };
            g.defaultmapsettings = Object.assign(g.defaultmapsettings, { showChatBox: true, chatSounds: true, autoResp: true });
            g.legendmod5 = g.defaultmapsettings;
            g.chatLimit = 100;
            g.ogario = l; /* the game's ogario is its protocol object (window.legendmod) */
            const noop = (): void => { };
            g.__env = new Proxy({}, { has: (_t, k) => typeof k === 'string' && !(k in g) && !(k in globalThis), get: (tgt, k) => (typeof k === 'string' && k in tgt ? Reflect.get(tgt, k) : noop) });
            const app = vm.runInContext('with (__env) { ' + sideSrc.menuOwn + '\n({' + [coreSrc.life, sideSrc.trim, sideSrc.chat, sideSrc.sound, sideSrc.spawn, sideSrc.playTrig, coreSrc.death, sideSrc.resp, sideSrc.menu].join('').replace(/,\s*$/, '') + '}) }', g) as Record<string, unknown>;
            Object.assign(g.application, app, {
                chatHistory: [], commandHistory: [], teamPlayers: [], messageSound: { currentTime: 0, pause() { }, play() { hooks.push('sound'); } },
                parseMessage: (x: unknown) => x, escapeHTML: (x: unknown) => String(x), addChatUser: noop, isChatUserMuted: () => false,
                sendPlayerSpawn: () => hooks.push('spawn'), sendPlayerDeath: () => hooks.push('death'), setAutoResp: noop,
                updateDeathLocations: noop, unlockButtons: noop, clearOwnCustomSkin: noop, cacheCustomSkin: noop,
                /* the feed and aim mode owner (app-input-actions.js, #266 FX-INPUT-09 / FX-INPUT-08) is not loaded here */
                _lmStopFeed: noop, _lmAimEnd: noop
            });
            if (cutSrc) vm.runInContext(cutSrc + '\nwindow.lmReplayChatCut = lmReplayChatCut;', g);
            ['spawn', 'death', 'chat'].forEach((n) => g.LMEvents!.on(n, () => hooks.push('ev:' + n)));
            i18n(g as unknown as Parameters<typeof i18n>[0]);
            vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/_namespace.js')), g); /* window.lmUtil (deathrecap.js formats through it), as on every page */
            vm.runInContext(drSrc, g);
            /* as the game's packet handlers call them (updateCells, opcode 32, 99, 250, the eat loop) */
            env.spawned = () => { g.application.hideMenu!(); (l as unknown as { playerColor: string }).playerColor = '#ff0000'; g.application.onPlayerSpawn!(); };
            env.died = () => { g.application.onPlayerDeath!(); g.application.showMenu!(300); };
            env.chat = (n) => { g.application.displayChatMessage!('00:00', 101, 7, 'bob: line ' + n); };
            env.toast = (n) => { (g.toastr as { info(s: string): void }).info('notice ' + n); };
            env.ate = (e, v) => { if (g._lmDROn) g.LMDeathRecap!.eat(e, Object.assign({ targetNick: 'p' + v.id }, v), true, false, 30); };
        }
        /* recordings */
        g.RecordedProtocol = {}; g.RecordedArenasSpecifications = {}; g.RecordedProtocolArenas = [];
        vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/_namespace.js')), g);
        vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/html-escape.js')), g);
        /* the UI owner the module's toasts go through (LM.ui.toast), loaded before it as on the page */
        vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/theme/ui-kit.js')), g);
        vm.runInContext(_lmReadSource(o.module || process.argv[2] || _lmResolvePath('ogario/modules/' + ('replaystudio.js'))), g);
        env.RS = g.LMReplayStudio!;
        const take = g.playReplayLM!;
        g.playReplayLM = function (k, s, t) { env.key = k; env.played.push(t); return take(k, s, t); };
        return env;
    }

    if (Object.values(coreSrc).every(Boolean)) {
        /* STATE-3: lmReplayResetWorld empties the world through the world reset (_lmWorldReset 'replay'):
         * every collection, the colours per nick, the cell identities, the jelly index and the frame's
         * jelly list, the ghost list's board rows, and the world epoch (_lmProtoEpoch) rises */
        {
            const e = driverEnv();
            const l = e.l, c: WorldCell = { id: 7, x: 1, size: 30 };
            const idSet = new Set([7]), ident = new Map<number, unknown>([[7, {}]]);
            l.indexedCells = { 7: c }; l.cells = [c]; l.food = [c]; l.viruses = [c]; l.playerCells = [c]; l.playerCellIDs = [7];
            l._playerCellIDSet = idSet; l.removedCells = [c]; l.cellcolors = { a: '#f00' }; l.playerCellsMulti = [c];
            l._lmCellIdentity = ident; l._lmGhostRows = [{}]; l._lmProtoEpoch = 4;
            let jelly = 0, obs = 0;
            l.quadtree = [c]; l.clearJellyIndex = function () { jelly++; this.quadtree = null; };
            const scratch = [c];
            /* (#256 PERF256-V02, #253 ROOT-REVIEW-01) the packers' accepted-body list and jelly candidates go too */
            let gpuDrop = 0;
            const cand: unknown[] = [c], candI = [0];
            e.g.drawRender = { _jellyCellsScratch: scratch, _lmGpuListDrop(): void { gpuDrop++; }, _lmJCandC: cand, _lmJCandI: candI };
            e.g.lmObsResetAll = () => { obs++; };
            const reset = e.g.lmReplayResetWorld;
            if (reset) reset();
            const empty = Object.keys(l.indexedCells).length === 0 && !l.cells.length && !l.food.length && !l.viruses.length && !l.playerCells.length &&
                !l.playerCellIDs.length && idSet.size === 0 && !l.removedCells.length && Object.keys(l.cellcolors).length === 0 &&
                (l.playerCellsMulti || [c]).length === 0 && l._lmCellIdentity === ident && ident.size === 0 && l._lmGhostRows === null &&
                l.quadtree === null && jelly === 1 && !scratch.length && obs === 1 && gpuDrop === 1 && !cand.length && !candI.length;
            const last = l._lmWorldResetLast;
            check('STATE-3: lmReplayResetWorld empties every world collection, the colours, identities, jelly index, the packers\' accepted-body list and jelly candidates and ghost rows, and raises _lmProtoEpoch (4 -> ' + l._lmProtoEpoch + ')',
                !!reset && empty && l._lmProtoEpoch === 5 && !!last && last.scope === 'replay');
            delete e.g.drawRender;
            delete e.g.lmObsResetAll;
        }
        /* the auditor's case: A added, B added, A removed; one step back from 3 shows A and B */
        {
            const e = driverEnv();
            const k = e.add('wss://a.example/1', [pk(1, 1, 10, 5), pk(1, 2, 20, 5), pk(2, 1), pk(4, 2, 30), pk(4, 2, 31), pk(4, 2, 32), pk(4, 2, 33), pk(4, 2, 34), pk(4, 2, 35), pk(4, 2, 36), pk(4, 2, 37), pk(4, 2, 38)]);
            e.start(k, 3, false);
            const at3 = sig(e.l) === e.ref(3);
            e.RS.drive.play(-1);
            let first: string | null = null;
            e.advance(2000, () => { if (first === null && !e.st().seeking && e.st().pos === 2) first = sig(e.l); });
            check('backwards: one step from 3 back to 2 shows A and B again (A was removed by packet 3)', at3 && first === e.ref(2) && Object.keys((JSON.parse(first!) as { cells: unknown }).cells as Record<string, unknown>).length === 2);
        }
        /* a replay of one packet (a tiny .lm file or link) played backwards, one of none played forwards:
         * nothing to play that way, the transport stops at the end (it sought the same packet and
         * played again, without end: a stack overflow, the seek left half done) */
        {
            const out: string[] = [];
            ([[[pk(1, 1, 10, 5)], -1], [[], 1]] as Array<[DataView[], number]>).forEach(([list, dir], i) => {
                const e = driverEnv();
                const k = e.add('wss://tiny.example/' + i, list);
                e.start(k, list.length, false);
                let err = '';
                try { e.RS.drive.play(dir); e.advance(500); } catch (x) { err = (x as Error).name; }
                const s = e.st();
                out.push([err || 'ok', s.driving, s.playing, s.seeking, s.pos].join('/'));
            });
            check('a one-packet replay played backwards and an empty one forwards stop at the end (' + out.join(', ') + ')', out.join() === 'ok/true/false/false/1,ok/true/false/false/0');
        }
        /* a seek past the end while playing (+5 s or a drag to the end in the last seconds, the replay bar's
         * seek command), and to the start while playing backwards: the playback stops there, paused, as
         * playing up to it does; it began the replay again from the other end. Play pressed at the end
         * still starts it again, also after the session stopped there (the Studio closed) */
        {
            const out: string[] = [];
            ([1, -1] as const).forEach((dir) => {
                const e = driverEnv();
                const list: DataView[] = [pk(1, 1, 10, 5)];
                for (let i = 0; i < 40; i++) list.push(pk(4, 1, i));
                const k = e.add('wss://ends.example/' + (dir > 0 ? 'f' : 'b'), list);
                e.start(k, dir > 0 ? 5 : 35, false);
                e.RS.drive.play(dir);
                e.advance(100);
                e.RS.command('seek', dir * 1000);
                e.advance(400);
                const s = e.st();
                out.push(dir + ':' + [s.pos, s.playing, s.seeking, !!e.g._lmReplayPaused, sig(e.l) === e.ref(s.pos)].join('/'));
                if (dir > 0) {
                    /* Play at the end begins again; so does Play after the session ended at the end */
                    e.RS.drive.play(1); e.advance(200);
                    const again = e.st();
                    e.RS.drive.seek(list.length, false); e.advance(100);
                    e.RS.dispose('stopped');
                    e.RS.drive.play(1); e.advance(300);
                    const rejoined = e.st();
                    out.push('again:' + [again.playing, again.pos < 10, rejoined.driving, rejoined.playing, rejoined.pos > 0 && rejoined.pos < 15].join('/'));
                }
            });
            check('a seek past the end while playing (and to the start while playing backwards) stops there, paused; Play at the end begins again (' + out.join(', ') + ')',
                out.join() === '1:41/false/false/true/true,again:true/true/true/true/true,-1:0/false/false/true/true');
        }
        /* add/remove/eat/spawn/border expand+shrink/multibox with checkpoints, both map kinds */
        const big: DataView[] = [pk(64, 50), pk(49, 3, 1), pk(17, 5, 10)];
        for (let i = 1; i <= 12; i++) big.push(pk(1, i, i * 3, 4 + i));
        big.push(pk(32, 1), pk(4, 1, 99), pk(3, 1, 2), pk(3, 1, 3), pk(2, 4), pk(64, 80), pk(17, 9, 12), pk(49, 4, 2)); // eat, remove, border grows
        big.push(pk(32, 5), pk(32, 6), pk(3, 5, 7), pk(20), pk(32, 8), pk(2, 9), pk(18));                               // multibox units, clear own, clear all
        for (let i = 20; i <= 30; i++) big.push(pk(1, i, i, 3));
        big.push(pk(32, 20), pk(3, 20, 21), pk(64, 60), pk(49, 2, 3), pk(2, 22), pk(17, 40, 8), pk(3, 20, 23), pk(18)); // border shrinks, clear all
        for (let i = 40; i <= 50; i++) big.push(pk(1, i, i, 2), pk(4, i, i + 1));
        big.push(pk(32, 40), pk(2, 40), pk(32, 41), pk(64, 70), pk(49, 5, 4), pk(3, 41, 42), pk(2, 43));                 // death and respawn
        for (let i = 0; i < 20; i++) big.push(pk(4, 44, i));
        [false, true].forEach((el) => {
            const name = el ? 'Expanding Land' : 'agar.io-like';
            const e = driverEnv(null, { el });
            const k = e.add('wss://b.example/' + (el ? 'el' : 'ag'), big);
            e.start(k, big.length, false);
            check(name + ': forwards to the end equals the packets', sig(e.l) === e.ref(big.length) && e.st().pos === big.length);
            /* a seek back: the newest complete checkpoint, its border, camera and leaderboard */
            const h0 = e.handled;
            /* the mode changed after the checkpoint: the rebuild puts the checkpoint's back through
             * lmSetGameMode, which sends one gameModeChange (no per-frame compare, EV-10a) */
            e.l.gameMode = ':teams';
            const gmSent: string[] = [];
            const gmOn = (d: { mode?: string; previous?: string }): void => { gmSent.push(d.previous + '>' + d.mode); };
            const ev = e.g.LMEvents;
            if (ev) ev.on('gameModeChange', gmOn);
            e.RS.drive.seek(70, false);
            if (ev) ev.off('gameModeChange', gmOn);
            const cps: number[] = []; for (let i = 0; i < big.length; i++) if (big[i].getUint8(0) === 18) cps.push(i);
            const from = cps.filter((c) => c <= 69).pop()!;
            check(name + ': seek back rebuilds from the newest checkpoint (' + (e.handled - h0) + ' packets) and equals the packets', sig(e.l) === e.ref(70) && e.handled - h0 === 70 - from);
            check(name + ': seek back puts the checkpoint\'s game mode back with one gameModeChange (' + gmSent.join() + ')', e.l.gameMode === ':ffa' && gmSent.join() === 'teams>ffa');
            e.RS.drive.seek(big.length, false);
            /* playing backwards to the start: every step shown equals the packets up to it */
            /* gaps: between two steps backwards (not the first one after starting to go back) */
            let steps = 0;
            const bad: number[] = [];
            let lastPos = e.st().pos;
            let lastAt = -1;
            const gaps: number[] = [];
            const watch = (): void => {
                const s = e.st();
                if (s.seeking || s.pos === lastPos) return;
                steps++;
                if (sig(e.l) !== e.ref(s.pos)) bad.push(s.pos);
                if (s.pos < lastPos && s.dir < 0) { if (lastAt >= 0) gaps.push(e.now() - lastAt); lastAt = e.now(); } else lastAt = -1;
                lastPos = s.pos;
            };
            e.RS.drive.play(-1);
            e.advance(1500, watch);
            /* speed change and pause while going back, forwards again, then back again */
            e.RS.drive.speed(e.st().speed * 2);
            e.advance(1000, watch);
            e.RS.drive.pause();
            lastAt = -1;
            const pPos = e.st().pos;
            const pSig = sig(e.l);
            e.advance(1000, watch);
            check(name + ': pause while going back holds an exact world', e.st().pos === pPos && sig(e.l) === pSig && pSig === e.ref(pPos) && !e.st().playing);
            e.RS.drive.play(1);
            e.advance(700, watch);
            lastAt = -1;
            e.RS.drive.play(-1);
            e.advance(20000, watch);
            check(name + ': backwards in ' + steps + ' steps, each one the world of its position' + (bad.length ? ' (wrong at ' + bad.slice(0, 5).join(',') + ')' : ''), steps > 10 && !bad.length);
            check(name + ': backwards reaches the start, paused, still a replay', e.st().pos === 1 && !e.st().playing && e.g._lmReplayPaused === true && e.g._lmEvReplayOn === true && sig(e.l) === e.ref(1));
            check(name + ': steps backwards are at least 100 ms apart (' + Math.min(...gaps) + ' ms)', gaps.length > 5 && gaps.every((x) => x >= 100));
        });
        /* #146 LM-B69: a gameModeChange listener that puts a new connection on the client while a seek back puts
         * a checkpoint back (the mode goes first, through its writer): the rest of the checkpoint (play, camera,
         * own cell ids) is not written over the new connection, no older checkpoint is tried, the seek stops */
        {
            const e = driverEnv();
            const k = e.add('wss://b69.example/1', big);
            e.start(k, big.length, false);
            const l = e.l as unknown as { gameMode: string; socket: unknown; _connectSeq?: number; play: boolean; viewX: number; playerCellIDs: number[] };
            l.gameMode = ':teams';
            const modes: string[] = [];
            let replaced = false;
            const onMode = (d: { mode?: string }): void => {
                modes.push(String(d.mode));
                if (replaced) return;
                replaced = true;
                Object.assign(l, { socket: { readyState: 1, send() { }, close() { } }, _connectSeq: (l._connectSeq || 0) + 1, play: true, viewX: 777, playerCellIDs: [777] });
            };
            const ev = e.g.LMEvents;
            if (ev) ev.on('gameModeChange', onMode);
            let err = '';
            try { e.RS.drive.seek(70, false); } catch (x) { err = String(x); }
            if (ev) ev.off('gameModeChange', onMode);
            check('LM-B69: a connection put on the client by a gameModeChange listener during a seek back keeps its play, camera and own ids; no older checkpoint is tried (' +
                [err || 'ok', l.play, l.viewX, l.playerCellIDs.join('/'), modes.join('/')].join(' ') + ')',
                !err && replaced && l.play === true && l.viewX === 777 && l.playerCellIDs.join() === '777' && modes.length === 1);
        }
        /* a slow page: every packet costs 2 ms, so one step back rebuilds for up to ~100 ms */
        {
            const e = driverEnv();
            const k = e.add('wss://c.example/1', big);
            e.start(k, big.length, false);
            e.costMs = 2; e.busy = 0;
            const t0 = e.now();
            const h0 = e.handled;
            let bad = 0;
            let lastPos = e.st().pos;
            e.RS.drive.play(-1);
            e.advance(5000, () => { const s = e.st(); if (!s.seeking && s.pos !== lastPos) { lastPos = s.pos; if (sig(e.l) !== e.ref(s.pos)) bad++; } });
            const share = e.busy / (e.now() - t0);
            check('slow page: going back stays exact and rebuilds at most about half of the time (' + Math.round(share * 100) + '%, ' + (e.handled - h0) + ' packets)', !bad && share <= 0.55 && e.st().pos < big.length);
            /* a step pressed while a step backwards is still being rebuilt goes from where that one goes */
            e.RS.drive.seek(big.length, false);
            e.RS.drive.play(-1);
            let target = -1;
            e.advance(3000, () => { if (target < 0 && e.st().seeking && e.st().pos < e.l.playingReplayRecord! - 3) { target = e.l.playingReplayRecord!; e.RS.drive.step(-1); } });
            check('slow page: step back during a rebuilt step lands one before it, exact (' + target + ' -> ' + e.st().pos + ')', target > 0 && e.st().pos === target - 1 && !e.st().playing && sig(e.l) === e.ref(target - 1));
        }
        /* the lifecycle */
        const small = [pk(64, 50), pk(1, 1, 10, 5), pk(32, 1), pk(1, 2, 20, 5), pk(4, 1, 11), pk(4, 1, 12), pk(4, 1, 13), pk(4, 1, 14), pk(4, 1, 15), pk(4, 1, 16), pk(4, 1, 17), pk(4, 1, 18)];
        const noLive = (e: DriverEnv): string[] => e.ctxLog.filter((x) => /:live$/.test(x));
        /* 115 P14 (Replay lifecycle): one session's transport, clock, checkpoints, origin, protocol order and join tickets */
        {
            type P14P = { base: Record<string, unknown> | null; cpRec: Record<number, Record<string, unknown> | null> | null; pending: unknown; ff: unknown };
            type P14Core = { P: P14P; OPT: { speed: number }; inReplay(): boolean; setProto(v: string): void; shownPos(): number };
            const coreOf = (e: DriverEnv): P14Core => (e.RS as unknown as { core: P14Core }).core;
            const atOf = (e: DriverEnv): number => (typeof e.g._lmRpAt === 'number' ? e.g._lmRpAt : -1);
            /* 1. a rebuild in slices: the exact packet order, each slice ends right after the first packet past 25 ms,
             * nothing of a job after a reentrant seek; play, pause and direction changes while it runs */
            const sliceBad: string[] = [];
            [0, 2, 10, 20, 60].forEach((cost) => {
                const e = driverEnv();
                const k = e.add('wss://p14.example/slice' + cost, big);
                e.start(k, big.length, false);
                e.costMs = cost;
                const order: number[] = [];
                const h = e.l.handleMessage;
                e.l.handleMessage = function (d: DataView) { order.push(atOf(e)); h.call(this, d); };
                let n0 = 0;
                const per = cost ? Math.floor(25 / cost) + 1 : Infinity;
                const slice = (): void => { const n = order.length - n0; n0 = order.length; if (e.st().seeking && n && n !== per) sliceBad.push(cost + ':' + n); };
                e.RS.drive.seek(12, false);
                slice();
                e.advance(5000, slice);
                for (let i = 1; i < order.length; i++) if (order[i] !== order[i - 1] + 1 && order[i] > order[i - 1]) sliceBad.push(cost + ' order ' + order[i - 1] + '>' + order[i]);
                if (e.st().pos !== 12 || sig(e.l) !== e.ref(12)) sliceBad.push(cost + ' world');
                e.RS.drive.play(-1); e.advance(700); e.RS.drive.play(1); e.advance(300); e.RS.drive.play(-1); e.advance(400); e.RS.drive.pause();
                e.costMs = 0; e.advance(3000);
                if (sig(e.l) !== e.ref(e.st().pos) || e.st().seeking) sliceBad.push(cost + ' turns at ' + e.st().pos);
            });
            check('P14: a rebuild runs in packet order, each slice ends after the first packet past 25 ms (cost 0/2/10/20/60), exact after play/pause/direction changes' + (sliceBad.length ? ' (' + sliceBad.slice(0, 4).join(', ') + ')' : ''), !sliceBad.length);
            {
                const e = driverEnv();
                const k = e.add('wss://p14.example/reent', big);
                e.start(k, 10, false);
                e.costMs = 3;
                const h = e.l.handleMessage;
                const order2: number[] = [];
                let fired = 0, after = -1;
                e.l.handleMessage = function (d: DataView) {
                    h.call(this, d);
                    if (atOf(e) === 30 && !fired++) { e.RS.drive.seek(20, false); after = order2.length; }
                    order2.push(atOf(e));
                };
                e.RS.drive.seek(60, true);
                e.costMs = 0; e.advance(3000);
                const oldAfter = order2.slice(after + 1).filter((i) => i > 30);
                const okSeek = fired === 1 && e.st().pos === 20 && !e.st().playing && sig(e.l) === e.ref(20) && !oldAfter.length;
                e.costMs = 3;
                let held = false;
                e.l.handleMessage = function (d: DataView) { h.call(this, d); if (atOf(e) === 40 && e.st().seeking) { e.RS.drive.pause(); held = !!e.st().held; } };
                e.RS.drive.seek(60, true);
                e.costMs = 0; e.advance(3000);
                check('P14: a reentrant seek inside a packet ends the old job (no packet of it after), a reentrant pause holds the job to its target, paused (' + [fired, e.st().pos, held].join() + ')',
                    okSeek && held && e.st().pos === 60 && !e.st().playing && !e.st().seeking && sig(e.l) === e.ref(60));
            }
            /* 2. speed: NaN and Infinity change nothing and save nothing */
            {
                const e = driverEnv();
                const k = e.add('wss://p14.example/speed', small);
                e.start(k, 3, false);
                let saves = 0;
                e.g.localStorage = { getItem: () => null, setItem() { saves++; } };
                const sp = e.st().speed, opt = coreOf(e).OPT.speed;
                e.RS.drive.speed(NaN); e.RS.drive.speed(Infinity); e.RS.drive.speed(-Infinity);
                const same0 = e.st().speed === sp && coreOf(e).OPT.speed === opt && saves === 0;
                e.RS.drive.speed(2);
                check('P14: speed NaN / Infinity: speed and its option unchanged, nothing saved; 2 is taken', same0 && e.st().speed === 2 && saves === 1);
                /* #270 RP-01: a speed the list does not offer (1.5x, a script's) plays for this visit only: the stored one stays 2 */
                e.RS.drive.speed(1.5);
                check('#270 RP-01: speed 1.5 plays, but only an offered speed is stored (the next visit reads it back) (' + [e.st().speed, coreOf(e).OPT.speed, saves].join() + ')', e.st().speed === 1.5 && coreOf(e).OPT.speed === 2 && saves === 1);
            }
            /* #270 RP-03: a link's End at the last packet (stopAt = n) pauses and ends the clip once, before the recording's end */
            {
                const e = driverEnv();
                const k = e.add('wss://p14.example/clipend', small);
                e.start(k, 0, false);
                const PP = coreOf(e).P as unknown as { stopAt: number };
                PP.stopAt = small.length;
                e.RS.drive.play(1); e.advance(3000);
                check('#270 RP-03: a clip End at the last packet pauses there and is retired (' + [e.st().pos, PP.stopAt, e.st().playing].join() + ')',
                    e.st().pos === small.length && PP.stopAt === 0 && !e.st().playing);
            }
            /* #270 RP-04: the real urlOpen: a link opened during a live game (leave asked first) plays forwards, as watch() does */
            {
                const rsJs = src.replace(/\r\n/g, '\n');
                const c: Record<string, unknown> = {};
                vm.createContext(c);
                vm.runInContext('var P = { dir: -1, pos: 0, stopAt: 0, inMs: null, outMs: null }, REC = { n: 10 }, leaveOk = 1, started = 0, window = {};\n' +
                    'function open() { } function setTab() { } function rsNeed(v) { return v; } function tAt(i) { return i * 40; } function urlPlan() { return "ask"; }\n' +
                    'function LM() { return {}; } function inReplay() { return false; } function startReplay() { started++; } function ui() { } function watch() { P.dir = 1; }\n' +
                    sourceAst.symbols(rsJs, 'replaystudio.js').symbol('urlOpen') + '\nurlOpen("k", "2", "9");', c);
                const got = vm.runInContext('[P.dir, P.stopAt, started].join()', c) as string;
                check('#270 RP-04: a ?replay= link opened during a live game (leave asked) plays forwards, not in the last direction (' + got + ')', got === '1,10,1');
            }
            /* 3. pause / resume keeps the time between two packets (40 ms apart) */
            {
                const e = driverEnv();
                const k = e.add('wss://p14.example/resume', small);
                e.start(k, 0, false);
                e.RS.drive.play(1); e.advance(60);
                const p2 = e.st().pos;
                e.RS.drive.pause(); e.advance(1000);
                e.RS.drive.play(1); e.advance(19);
                const still = e.st().pos;
                e.advance(2);
                check('P14: pause at 60 ms and play again: the next packet (80 ms) comes 20 ms later, not 40 (' + [p2, still, e.st().pos].join() + ')', p2 === 2 && still === 2 && e.st().pos === 3);
            }
            /* 4. the committed clock between the slices of a rebuild; the 242 anchor before a "clear all" checkpoint */
            {
                const e = driverEnv();
                const list = big.slice();
                const at242 = list.findIndex((d, i) => i > 30 && d.getUint8(0) === 18) - 2;
                list.splice(at242, 0, pk(242, 7));
                const k = e.add('wss://p14.example/clock', list);
                const t = e.g.RecordedProtocol![k]._lmSide!.t as number[];
                const h = e.l.handleMessage;
                e.l.handleMessage = function (d: DataView) {
                    if (d.getUint8(0) === 242) (e.l as unknown as { _lmServerClock: unknown })._lmServerClock = { generation: e.l._connectSeq, serverMs: d.getUint8(1) * 1000, receivedMono: 0, replayMs: t[atOf(e)] };
                    h.call(this, d);
                };
                e.start(k, list.length, false);
                e.costMs = 6;
                const clockBad: string[] = [];
                const watch = (): void => {
                    if (!e.st().seeking) return;
                    const want = e.st().pos > 0 ? t[e.st().pos - 1] : null;
                    if (e.g.lmReplayClockMs!(e.l) !== want) clockBad.push(e.st().pos + '/' + e.l.playingReplayRecord);
                };
                e.RS.drive.play(-1);
                e.advance(4000, watch);
                e.RS.drive.pause(); e.costMs = 0; e.advance(1000);
                e.RS.drive.seek(list.length - 3, false);
                const cpAfter = list.findIndex((d, i) => i > at242 && d.getUint8(0) === 18);
                e.RS.drive.seek(cpAfter + 2, false);
                const sc = (e.l as unknown as { _lmServerClock?: { serverMs: number } | null })._lmServerClock;
                const spect = { ws: 'wss://imsolo.pro.replay:2000', playingReplayServer: k, playingReplayRecord: 5 };
                const live = { ws: 'wss://x.example/replay', _lmConnState: 'open', playingReplayServer: k, playingReplayRecord: 5 };
                check('P14: between reverse slices the clock is the packets handled, never the target (' + clockBad.slice(0, 3).join(' ') + '); the 242 anchor before a checkpoint comes back with it; a Spect unit reads the public count, a live "replay" address none',
                    !clockBad.length && !!sc && sc.serverMs === 7000 && e.g.lmReplayClockMs!(spect) === t[4] && e.g.lmReplayClockMs!(live) === null && e.RS.committedPosition(spect) === null);
            }
            /* 5. #134 LM-B32: forward tick yields on the 25 ms slice budget and stops on reentrant pause */
            {
                const e = driverEnv();
                const many = Array.from({ length: 50 }, (_, i) => pk(20, i + 1));
                const tFixed = new Float64Array(50); /* all due at t=0 inside one slice */
                const k = e.add('wss://p14.example/fwd-budget', many);
                e.g.RecordedProtocol![k]._lmSide!.t = tFixed as unknown as number[];
                e.start(k, 0, false);
                e.costMs = 10; /* > 25 ms after 3 packets */
                e.RS.drive.play(1);
                const firstSlicePos = e.st().pos;
                e.costMs = 0;
                e.advance(200);
                const finishedPos = e.st().pos;

                const e2 = driverEnv();
                const k2 = e2.add('wss://p14.example/fwd-reenter', small);
                e2.g.RecordedProtocol![k2]._lmSide!.t = new Float64Array(small.length) as unknown as number[];
                e2.start(k2, 0, false);
                const h2 = e2.l.handleMessage;
                e2.l.handleMessage = function (d: DataView) {
                    h2.call(this, d);
                    if (atOf(e2) === 2) e2.RS.drive.pause();
                };
                e2.RS.drive.play(1);
                e2.advance(200);
                /* #134 LM-B34: same-session reentrant pause during packet 2 commits pos=3 and resuming does NOT replay packet 2 */
                let p2Handles = 0;
                const e3 = driverEnv();
                const k3 = e3.add('wss://p14.example/fwd-pause-commit', small);
                e3.g.RecordedProtocol![k3]._lmSide!.t = new Float64Array(small.length) as unknown as number[];
                e3.start(k3, 0, false);
                const h3 = e3.l.handleMessage;
                e3.l.handleMessage = function (d: DataView) {
                    if (atOf(e3) === 2) { p2Handles++; e3.RS.drive.pause(); }
                    h3.call(this, d);
                };
                e3.RS.drive.play(1);
                const pausedPos = e3.st().pos;
                e3.RS.drive.play(1);
                e3.advance(200);
                const reentrantSeekEnv = driverEnv();
                const k4 = reentrantSeekEnv.add('wss://p14.example/fwd-seek-reenter', small);
                reentrantSeekEnv.g.RecordedProtocol![k4]._lmSide!.t = new Float64Array(small.length).map((_, i) => i >= 4 ? 1000 : 0) as unknown as number[];
                reentrantSeekEnv.start(k4, 0, false);
                const h4 = reentrantSeekEnv.l.handleMessage;
                let soughtOnce = false;
                reentrantSeekEnv.l.handleMessage = function (d: DataView) {
                    h4.call(this, d);
                    if (!soughtOnce && atOf(reentrantSeekEnv) === 1) { soughtOnce = true; reentrantSeekEnv.RS.command!('seekTo', 4); }
                };
                reentrantSeekEnv.RS.drive.play(1);
                const afterReentrantSeek = reentrantSeekEnv.st().pos;
                check('P14 #134 LM-B32/B34: forward tick honors 25ms slice budget (' + firstSlicePos + '->' + finishedPos + '), commits paused packet (' + pausedPos + ', h=' + p2Handles + '), and does not clobber reentrant seek (' + afterReentrantSeek + ')',
                    firstSlicePos > 0 && firstSlicePos < 10 && finishedPos === 50 && !e2.st().playing && e2.st().pos === 3 &&
                    pausedPos === 3 && p2Handles === 1 && e3.st().pos === small.length && afterReentrantSeek === 4);
            }
            /* 5. checkpoints: all 16 orientation pairs mirror the camera and ghosts on copies; invalid ones are refused */
            {
                const e = driverEnv();
                const restore = (e.g as unknown as { lmReplayCarryRestore: (l: unknown, o: unknown, u: Record<string, unknown>, same: boolean) => boolean }).lmReplayCarryRestore;
                const flips = [[0, 0], [1, 0], [1, 1], [0, 1]];
                const sock = {};
                const bad: string[] = [];
                for (let ov = 0; ov < 4; ov++) for (let cv = 0; cv < 4; cv++) {
                    const o = { _lmCarryVnr: ov, _lmCarryTeams: true, mapMinX: -100, mapMaxX: 300, mapMinY: -50, mapMaxY: 450, viewX: 10, viewXTrue: 11, viewY: 20, viewYTrue: 21,
                        ghostCells: [{ x: 5, y: 6, mass: 1 }], isLegendWorld: true, _lmFullBorder: { epoch: 3 }, _lmBorderCX: 1 };
                    const u: Record<string, unknown> = { viewX: 10, viewXTrue: 11, viewY: 20, viewYTrue: 21, ghostCells: o.ghostCells, isLegendWorld: true, _lmFullBorder: o._lmFullBorder, _lmBorderCX: 1 };
                    const l = { vnr: cv, _connectSeq: 3, socket: sock, isLegendWorld: false, _lmElTeamsSocket: null as unknown };
                    const fx = flips[ov][0] ^ flips[cv][0], fy = flips[ov][1] ^ flips[cv][1];
                    const g0 = (u['ghostCells'] as Array<{ x: number; y: number }>);
                    const ok = restore(l, o, u, true);
                    const g1 = (u['ghostCells'] as Array<{ x: number; y: number }>)[0];
                    if (!ok || u['viewX'] !== (fx ? 190 : 10) || u['viewXTrue'] !== (fx ? 189 : 11) || u['viewY'] !== (fy ? 380 : 20) || u['viewYTrue'] !== (fy ? 379 : 21) ||
                        g1.x !== (fx ? 195 : 5) || g1.y !== (fy ? 394 : 6) || o.ghostCells[0].x !== 5 || o.ghostCells[0].y !== 6 || ((fx || fy) && g0 === u['ghostCells']) ||
                        u['_lmFullBorder'] !== o._lmFullBorder || 'isLegendWorld' in u || l.isLegendWorld !== true || l._lmElTeamsSocket !== sock) bad.push(ov + '>' + cv);
                }
                const lw = { vnr: 1, _connectSeq: 4, socket: sock, _lmElTeamsSocket: sock as unknown };
                const u2: Record<string, unknown> = { _lmFullBorder: { epoch: 3 }, _lmBorderCX: 1 };
                const wrongEpoch = restore(lw, { _lmCarryVnr: 1, _lmCarryTeams: true }, u2, false) && u2['_lmFullBorder'] === null && u2['_lmBorderCX'] === null && lw._lmElTeamsSocket === null;
                const refused = [{}, { _lmCarryVnr: 4 }, { _lmCarryVnr: 1.5 }, { _lmCarryVnr: 0, mapMinX: 5, mapMaxX: 5, mapMinY: 0, mapMaxY: 9 }].every((o) => !restore({ vnr: 1, socket: null }, o, { viewX: 1 }, true));
                check('P14: all 16 vnr pairs mirror view and ghosts about min + max on copies (' + (bad.join(' ') || 'ok') + '); another connection\'s full border and another socket\'s Teams state are dropped; a missing or bad vnr or bounds are refused',
                    !bad.length && wrongEpoch && refused);
                /* in the driver: bad checkpoints are dropped and the rebuild goes from packet zero, exact */
                const k = e.add('wss://p14.example/cp', big);
                e.start(k, big.length, false);
                const P = coreOf(e).P;
                const cps = Object.keys(P.cpRec || {}).map(Number);
                cps.forEach((c) => { const r = P.cpRec![c]; if (r) r['_lmCarryVnr'] = 9; });
                const h0 = e.handled;
                e.RS.drive.seek(big.length - 2, false);
                const fromZero = e.handled - h0 === big.length - 2 && sig(e.l) === e.ref(big.length - 2) && cps.length > 0 && Object.keys(P.cpRec || {}).filter((c) => P.cpRec![+c] && P.cpRec![+c]!['_lmCarryVnr'] === 9).length === 0;
                e.l.vnr = 2;
                const h1 = e.handled;
                e.RS.drive.seek(big.length - 4, false);
                check('P14: checkpoints that cannot be put back are dropped and the rebuild starts at packet zero, exact (' + (e.handled - h0) + ' packets); a rotation since then still rebuilds (' + (e.handled - h1) + ')',
                    fromZero && e.st().pos === big.length - 4 && e.handled - h1 > 0);
            }
            /* 6. the replay connection: the exact host or its state, never "replay" in a live address */
            {
                const e = driverEnv();
                const C = coreOf(e);
                const host = (ws: string, st?: string): boolean => { e.l.ws = ws; if (st) e.l._lmConnState = st; else delete e.l._lmConnState; return C.inReplay(); };
                const res = [host('wss://x/replay', 'open'), host('wss://live.example/replay?x=1', 'open'), host('wss://imsolo.pro.replay:2000'), host('', 'replay'), host('lm-practice:1', 'practice'), host('wss://eu.example:443', 'open')];
                check('P14: inReplay: live /replay addresses false, imsolo.pro.replay and the replay state true, Practice and live false (' + res.join() + ')', res.join() === 'false,false,true,true,false,false');
                /* the scene gate's replay colour filters (Canvas2D fallback) take the same answer: a live address
                 * with "replay" in its path and a saved Studio colour filter keeps the GPU path */
                const gate = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'render', 'render-scene-gate.ts'), 'utf8');
                check('RP-HOST: the scene gate sends only the replay connection (lmIsReplayConn) to Canvas2D for the replay colour filters, never "replay" in a live address',
                    /lmIsReplayConn\(LM\) &&\s*\(\s*window\s*\.replayGreyScale/.test(gate) && !/indexOf\(\s*'replay'\s*\)/.test(gate));
            }
            /* 7. a new array under the same key, while playing and while a seek runs: the session ends, the new one opens at 0;
             * a restart on the same socket puts back the packet-zero state, it is not taken again */
            {
                const e = driverEnv();
                const k = e.add('wss://p14.example/arr', big);
                e.start(k, 10, false);
                const P = coreOf(e).P;
                const base0 = P.base;
                e.RS.close();
                e.l.viewX = 999;
                e.RS.drive.seek(5, false); e.advance(100);
                const restart = e.st().driving && P.base === base0 && e.st().pos === 5 && sig(e.l) === e.ref(5);
                e.RS.drive.play(1); e.advance(100);
                e.g.RecordedProtocol![k] = Object.assign(big.slice(), { _lmSide: e.g.RecordedProtocol![k]._lmSide! });
                e.advance(400);
                const offTimer = !e.st().driving && !e.st().playing;
                e.RS.drive.select(k);
                const atZero = e.st().pos === 0 && e.st().key === k && !e.st().driving;
                e.RS.drive.seek(big.length, false); e.advance(700);
                e.costMs = 20;
                e.RS.drive.seek(3, false);
                e.g.RecordedProtocol![k] = Object.assign(big.slice(), { _lmSide: e.g.RecordedProtocol![k]._lmSide! });
                e.advance(400);
                check('P14: same-key new array during the timer and during a seek ends the session, the new array opens at 0; a same-socket restart reuses the packet-zero state (' + [restart, offTimer, atZero, e.st().driving, e.st().seeking].join() + ')',
                    restart && offTimer && atZero && !e.st().driving && !e.st().seeking);
            }
            /* 8. the protocol chosen again: from packet zero, the type, then back to the target asked for (never a
             * partial index), at 0, during a seek, going backwards, paused and at the end; no new replayStart */
            {
                const protoBad: string[] = [];
                (['zero', 'seek', 'reverse', 'paused', 'end'] as const).forEach((when, i) => {
                    const e = driverEnv();
                    const k = e.add('wss://p14.example/proto' + i, big);
                    e.start(k, when === 'zero' ? 0 : when === 'end' ? big.length : 40, false);
                    if (when === 'seek') { e.costMs = 20; e.RS.drive.seek(12, false); e.advance(30); }
                    if (when === 'reverse') { e.costMs = 20; e.RS.drive.play(-1); e.advance(250); for (let j = 0; j < 100 && !e.st().seeking; j++) e.advance(10); }
                    const C = coreOf(e);
                    const at = C.shownPos(), starts = e.log.filter((x) => x === 'replayStart').length;
                    if ((when === 'seek' || when === 'reverse') && !e.st().seeking) protoBad.push(when + ': no job');
                    C.setProto(i % 2 ? 'imsolo' : 'agario');
                    e.RS.drive.pause();
                    e.costMs = 0; e.advance(2000);
                    if (e.st().pos !== at || sig(e.l) !== e.ref(at) || e.log.filter((x) => x === 'replayStart').length !== starts || e.l.serverType !== (i % 2 ? 'imsolo' : 'agario')) protoBad.push(when + ' ' + at + '>' + e.st().pos);
                });
                check('P14: protocol override at 0, during a seek, going backwards, paused and at the end keeps the target, exact, no new replayStart' + (protoBad.length ? ' (' + protoBad.join(', ') + ')' : ''), !protoBad.length);
            }
            /* 10. an untagged playReplayLM opens watch, which makes exactly one tagged request; a stale ticket returns before the reset */
            {
                const e = driverEnv();
                const k = e.add('wss://p14.example/tag', big);
                e.start(k, 10, false);
                e.RS.close();
                let resets = 0;
                e.g._lmHooks!.on('replayWorldReset', () => { resets++; });
                e.g.lmReplayStudio = (a: string, arg?: unknown) => e.RS.run(a, arg);
                e.played.length = 0;
                e.g.playReplayLM!(k);
                e.advance(200);
                const tagged = e.played.length === 2 && e.played[0] === undefined && !!e.played[1] && typeof e.played[1] === 'object' && resets === 2 && e.st().driving;
                const s0 = sig(e.l), r0 = resets, pos0 = e.st().pos;
                e.g.playReplayLM!(k, 0, {});
                e.g.playReplayLM!(k, 0, e.played[1]);
                check('P14: untagged join: watch makes one tagged request (' + e.played.length + ' calls, ' + r0 + ' resets); stale tickets (a new one, a used one) return before the reset',
                    tagged && resets === r0 && sig(e.l) === s0 && e.st().pos === pos0 && e.st().driving);
            }
            /* #146 LM-B36: a replayWorldReset subscriber that connects elsewhere synchronously (a new
             * generation, socket and server clock): the join commits nothing to that connection (no replay
             * key, its server clock kept, no take-over) */
            {
                const e = driverEnv();
                const k = e.add('wss://p14.example/b36', small);
                e.start(k, 3, false);
                e.RS.close();
                const l = e.l as unknown as { _connectSeq: number; socket: unknown; playingReplayServer: string | null; _lmServerClock: unknown };
                const clock = { generation: 99 };
                let moved = 0;
                e.g._lmHooks!.on('replayWorldReset', () => {
                    if (moved++) return;
                    l._connectSeq = (l._connectSeq || 0) + 1; l.socket = { n: 'replacement' }; l._lmServerClock = clock; l.playingReplayServer = null;
                });
                const n0 = e.played.length;
                e.g.playReplayLM!(k);
                check('#146 B36: a connect inside the replay world reset keeps that connection: no replay key, its server clock, no take-over or watch request (' + JSON.stringify({ moved, key: l.playingReplayServer, clock: l._lmServerClock === clock, played: e.played.length - n0, driving: e.st().driving }) + ')',
                    moved === 1 && l.playingReplayServer === null && l._lmServerClock === clock && e.played.length === n0 + 1 && !e.st().driving);
            }
            /* the same during a seek back (Replay Studio's rebuild, rebuildAt): the replay's packet-zero state
             * or checkpoint is not written over the connection made in the reset (its border, camera,
             * leaderboard, life and game mode stay) and no packet of the replay is handled into it */
            {
                const e = driverEnv();
                const k = e.add('wss://p14.example/b36seek', big);
                e.start(k, 20, false);
                const l = e.l as unknown as { _connectSeq: number; socket: unknown; mapMaxX: number; viewX: number; leaderboard: unknown; play: boolean; gameMode: string };
                const lb = [{ nick: 'new', id: 1 }];
                let moved = 0;
                e.g._lmHooks!.on('replayWorldReset', () => {
                    if (moved++) return;
                    l._connectSeq = (l._connectSeq || 0) + 1; l.socket = { n: 'replacement' };
                    l.mapMaxX = 4242; l.viewX = 4343; l.leaderboard = lb; l.play = true; l.gameMode = ':teams';
                });
                const h0 = e.handled;
                e.RS.drive.seek(5, false);
                e.advance(200);
                const kept = { moved, border: l.mapMaxX, cam: l.viewX, lb: l.leaderboard === lb, play: l.play, gm: l.gameMode, handled: e.handled - h0 };
                check('#146 B36 (seek): a connect inside the world reset of a seek back keeps that connection: no replay state put back over it, no packet handled (' + JSON.stringify(kept) + ')',
                    moved === 1 && l.mapMaxX === 4242 && l.viewX === 4343 && l.leaderboard === lb && l.play === true && l.gameMode === ':teams' && e.handled === h0);
            }
            /* RA-10-02: a seek in the reset hook supersedes the outer seek even on the same
             * socket. Both backward and forward nested targets must rebuild the right world. */
            for (const target of [12, 25]) {
                const e = driverEnv();
                const k = e.add('wss://p14.example/ra1002-' + target, big);
                e.start(k, 20, false);
                const l = e.l as unknown as { _lmServerClock: unknown };
                const clock = { newerSeek: target };
                let resets = 0;
                e.g._lmHooks!.on('replayWorldReset', () => {
                    if (++resets !== 1) return;
                    e.RS.drive.seek(target, false);
                    l._lmServerClock = clock;
                });
                e.RS.drive.seek(5, false);
                e.advance(200);
                check('RA-10-02: nested same-socket seek to ' + target + ' owns world, clock and position',
                    resets === 2 && e.st().pos === target && !e.st().seeking && !e.st().playing &&
                    sig(e.l) === e.ref(target) && l._lmServerClock === clock);
            }
            /* 11. core.disconnect while a join is pending: the request goes, nothing plays; replayStop once */
            {
                const e = driverEnv();
                const k1 = e.add('wss://p14.example/d1', small), k2 = e.add('wss://p14.example/d2', small);
                e.start(k1, 3, false);
                e.RS.drive.select(k2);
                e.RS.drive.play(1);
                e.advance(100);
                const pending = !!e.joinReq && e.joinReq.ticket === coreOf(e).P.pending && !!e.joinReq.ticket;
                const n0 = e.played.length;
                /* core-init.js disconnect: a new generation, the cancel (D-20), closeConnection, idle */
                e.l._connectSeq = (e.l._connectSeq || 0) + 1;
                e.g.application.cancelReplayJoin!();
                e.l.socket = null; e.l.ws = ''; e.l._lmConnState = 'idle';
                e.advance(1000);
                e.connect('wss://live.example:443');
                e.advance(100);
                const stops = e.log.filter((x) => /^replayStop/.test(x)).length;
                check('P14: core.disconnect during a pending join: request cancelled, no playReplayLM, one replayStop (' + e.log.join(' ') + ')',
                    pending && e.played.length === n0 && !e.joinReq && stops === 1 && !e.st().driving);
            }
        }
        {
            const e = driverEnv();
            const k = e.add('wss://d.example/1', small);
            e.start(k, 0, true);
            e.advance(3000);
            const endSt = e.st();
            const endCtx = e.g._lmEvReplayOn;
            const endPaused = e.g._lmReplayPaused;
            e.RS.drive.step(-1); e.advance(100);
            e.RS.drive.seek(3); e.advance(100);
            e.RS.drive.step(1); e.advance(100);
            e.advance(2000);
            check('end -> step -> seek: the end pauses at the last packet and stays a replay', endSt.pos === small.length && !endSt.playing && endSt.driving && endCtx === true && endPaused === true);
            check('end -> step -> seek: every packet is handled as a replay, one replayStart, no replayStop (' + e.log.join(' ') + ')', e.seenCtx.length > small.length && e.seenCtx.every(Boolean) && e.log.join() === 'replayStart');
            check('end -> step -> seek: no live spawn or massUpdate (' + noLive(e).slice(0, 3).join(' ') + ')', e.ctxLog.length > 0 && !noLive(e).length);
            /* reverse end leaves the same state as the end */
            e.RS.drive.play(-1); e.advance(5000);
            const rsSt = e.st();
            check('reverse end: the same as the end (paused at the first packet, still a replay, no event)', rsSt.pos === 1 && !rsSt.playing && rsSt.driving && e.g._lmReplayPaused === true && e.g._lmEvReplayOn === true && e.log.join() === 'replayStart');
        }
        {
            /* another recording chosen while one plays, then the Studio closed, then a live server */
            const e = driverEnv();
            const k1 = e.add('wss://e.example/1', small);
            const k2 = e.add('wss://e.example/2', small, { bob: 'https://rec2.example/bob.png' });
            const dRen: { _lmReplayOverlayFrame?: (() => void) | null } = {};
            e.g.drawRender = dRen;
            e.start(k1, 0, true);
            e.advance(200);
            const during = e.g.application.customSkinsMap['bob'];
            const ovOn = typeof dRen._lmReplayOverlayFrame === 'function';
            e.RS.drive.select(k2);
            check('the replay overlay painter: registered on the game frame while a recording plays, gone when the session ends', ovOn && dRen._lmReplayOverlayFrame == null);
            delete e.g.drawRender;
            const afterSel = e.g.application.customSkinsMap['bob'];
            const selSt = e.st();
            e.RS.close();
            e.advance(2000);
            check('change selection then close: the recording\'s skins were used and are back after the change', during === 'https://rec.example/bob.png' && afterSel === 'https://own.example/bob.png' && e.g.application.customSkinsMap['bob'] === 'https://own.example/bob.png');
            check('change selection then close: the session ended, nothing paused, the stopped replay world is still a replay', !selSt.driving && !selSt.playing && !e.st().driving && e.g._lmReplayPaused === false && e.g._lmEvReplayOn === true && !noLive(e).length);
            e.connect('wss://live.example:443');
            e.advance(100);
            check('change selection then close: joining a live server ends the replay once (' + e.log.join(' ') + ')', e.g._lmEvReplayOn === false && e.log.join() === 'replayStart,replayStop:left');
        }
        {
            /* #253 ROOT-A14-01: a skin the live owners store during a replay (a teammate's new skin) under a
             * name the recording also maps is kept when the replay ends; the names only the replay wrote
             * get their earlier value back (or go) */
            const e = driverEnv();
            const k = e.add('wss://e.example/skins', small, { bob: 'https://rec.example/bob.png', ann: 'https://rec.example/ann.png', cid: 'https://rec.example/cid.png' });
            e.start(k, 0, true);
            e.advance(200);
            const map = e.g.application.customSkinsMap;
            const during = map['bob'] === 'https://rec.example/bob.png' && map['ann'] === 'https://rec.example/ann.png';
            map['bob'] = 'https://live2.example/bob.png';
            map['ann'] = 'https://live2.example/ann.png';
            let cfgRefreshes = 0;
            (e.g.application as unknown as { _lmRefreshConfigSkins(): void })._lmRefreshConfigSkins = () => { cfgRefreshes++; };
            e.RS.close();
            e.advance(2000);
            const after = e.g.application.customSkinsMap;
            check('#253 ROOT-A14-01: live skin writes during a replay survive its end (bob ' + after['bob'] + ', ann ' + after['ann'] + '); untouched names are restored (cid ' + after['cid'] + '); #270 RP-02: the config skins are refreshed once after the restore (' + cfgRefreshes + ')',
                during && after['bob'] === 'https://live2.example/bob.png' && after['ann'] === 'https://live2.example/ann.png' && !('cid' in after) && cfgRefreshes === 1);
        }
        {
            /* #276 SKIN-R03: a recorded skin the skin aliases' reconcile only respelled (canonical URL) is still the
             * replay's and goes back at its end; SKIN-R07: a recorded official skin id (the configuration's URL for
             * it) is an agar.io skin while the replay shows it, and that mark goes with it */
            const e = driverEnv();
            const raw = 'https://www.legendmod.ml/vanillaskins/Doge.png', canon = 'https://jimboy3000.github.io/vanillaskins/Doge.png';
            const g = e.g as unknown as Record<string, unknown>;
            g['VanillaSkinUrlMap'] = { '%Doge': canon };
            const app = e.g.application as unknown as { customSkinsMap: Record<string, string>; vanillaSkinKeys?: Record<string, string>; _skinUrlAlias?: Record<string, string> };
            app.customSkinsMap['R'] = 'https://own.example/original.png';
            (app as unknown as { _lmRefreshConfigSkins(): void })._lmRefreshConfigSkins = () => { };
            const k = e.add('wss://e.example/skins276', small, { R: raw, Only: raw, '%Doge': canon });
            e.start(k, 0, true);
            e.advance(200);
            const marked = !!app.vanillaSkinKeys && app.vanillaSkinKeys['%Doge'] === canon && app.vanillaSkinKeys['R'] === undefined;
            /* the reconcile (_lmReconcileSkinAliases) rewrites the values and records the alias */
            app.customSkinsMap['R'] = canon; app.customSkinsMap['Only'] = canon;
            app._skinUrlAlias = { [raw]: canon };
            e.RS.close();
            e.advance(2000);
            const m = app.customSkinsMap, vk = app.vanillaSkinKeys || {};
            check('#276 SKIN-R03/R07: a replay skin respelled to its canonical URL is restored at the end (R ' + m['R'] + ', Only ' + m['Only'] + '); a recorded official id is marked an agar.io skin during the replay and unmarked after (' + marked + ', ' + vk['%Doge'] + ')',
                marked && m['R'] === 'https://own.example/original.png' && !('Only' in m) && !('%Doge' in m) && vk['%Doge'] === undefined);
        }
        {
            /* #142: Replay cursor & split overlay routes via PixiJS FX layer 3 without allocating lm-rs-overlay DOM canvas,
             * removes any stale DOM overlay once PixiJS takes over, and falls back to DOM canvas when _lmPixiCtxFor returns null */
            const e = driverEnv();
            const k = e.add('wss://ov.example/1', small);
            let pxMode = false, domEnsures = 0, domRemoves = 0, pxLayers: number[] = [], pxArcs = 0;
            const domCanvas = {
                width: 0, height: 0,
                parentNode: { removeChild(n: unknown) { if (n === domCanvas) domRemoves++; } },
                getContext() { return { clearRect() {}, save() {}, restore() {}, setTransform() {}, setLineDash() {}, beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, stroke() {}, fillText() {}, lineWidth: 1, strokeStyle: '', fillStyle: '', font: '', textAlign: '', globalAlpha: 1 }; }
            };
            const pxCtx = {
                save() {}, restore() {}, setTransform() {}, globalAlpha: 1, globalCompositeOperation: 'source-over',
                setLineDash() {}, lineCap: 'butt', lineJoin: 'miter', lineWidth: 1, strokeStyle: '', fillStyle: '', font: '', textAlign: '',
                beginPath() {}, moveTo() {}, lineTo() {}, arc() { pxArcs++; }, stroke() {}, fillText() {}
            };
            const dRen: { scale: number; camX: number; camY: number; canvasWidth: number; canvasHeight: number; _lmReplayOverlayFrame?: (() => void) | null; _lmPixiCtxFor(k: number): unknown } = {
                scale: 0.5, camX: 0, camY: 0, canvasWidth: 1600, canvasHeight: 900,
                _lmPixiCtxFor(kl: number) { pxLayers.push(kl); return pxMode ? pxCtx : null; }
            };
            e.g.drawRender = dRen;
            e.g.document = Object.assign(e.g.document as object, {
                getElementById(id: string) { return id === 'canvas' ? { getBoundingClientRect: () => ({ width: 1600, height: 900 }) } : null; }
            });
            const gRec = e.g as unknown as Record<string, unknown>;
            /* the real ui-kit owner of drawGameOverlay, its two canvas helpers replaced by counting stubs */
            vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/theme/' + 'ui-kit.js')), e.g);
            Object.assign((gRec['LM'] as { ui: object }).ui, {
                ensureOverlayCanvas(_g: unknown, cur: unknown, id: string) { if (id === 'lm-rs-overlay') domEnsures++; return cur || domCanvas; },
                prepareOverlayCanvas(c: typeof domCanvas) { return c.getContext(); }
            });
            e.l.playerCells = [{ id: 1, x: 0, y: 0, size: 120 }];
            e.start(k, 0, true);
            e.advance(200);
            const rec = e.g.RecordedProtocol![k];
            if (rec && rec._lmSide) {
                rec._lmSide.c = [0, 100, 100];
                rec._lmSide.e = [0, 'p', 2];
            }
            e.RS.drive.seek(0, false);
            e.advance(50);
            dRen._lmReplayOverlayFrame!();
            const afterDomFallback = domEnsures === 1 && pxArcs === 0;
            pxMode = true;
            dRen._lmReplayOverlayFrame!();
            const afterPixiNative = domEnsures === 1 && domRemoves === 1 && pxLayers.includes(3) && pxArcs > 0;
            e.RS.close();
            check('replay overlay: native PixiJS FX layer 3 avoids DOM canvas and removes stale fallback (' + JSON.stringify({ domEnsures, domRemoves, pxLayers, pxArcs }) + ')',
                afterDomFallback && afterPixiNative);
        }
        {
            /* #229 R1: the recorded cursor of a recording with cf 1 (server coordinates) is drawn in the playback's
             * frame (Rotate Map flipped x: legendmod.vector[vnr] = [1, 0]); an older one (no cf) as it was kept */
            const arcAt = (c: number[], cf: number | null): string => {
                const e = driverEnv();
                const k = e.add('wss://ovr.example/1', small);
                const arcs: string[] = [];
                const pxCtx = {
                    save() {}, restore() {}, setTransform() {}, globalAlpha: 1, globalCompositeOperation: 'source-over',
                    setLineDash() {}, lineCap: 'butt', lineJoin: 'miter', lineWidth: 1, strokeStyle: '', fillStyle: '', font: '', textAlign: '',
                    beginPath() {}, moveTo() {}, lineTo() {}, arc(x: number, y: number) { arcs.push(x.toFixed(3) + ',' + y.toFixed(3)); }, stroke() {}, fillText() {}
                };
                const dRen = { scale: 0.5, camX: 0, camY: 0, canvasWidth: 1600, canvasHeight: 900, _lmReplayOverlayFrame: null as (() => void) | null, _lmPixiCtxFor() { return pxCtx; } };
                e.g.drawRender = dRen;
                const lw = e.l as unknown as Record<string, unknown>;
                Object.assign(lw, { playerCells: [], vector: [[0, 0], [1, 0], [1, 1], [0, 1]], vnr: 1, translateX: (x: number) => 400 - x, translateY: (y: number) => 600 - y });
                e.start(k, 0, true);
                e.advance(200);
                const rec = e.g.RecordedProtocol![k];
                if (rec && rec._lmSide) {
                    rec._lmSide.c = c;
                    rec._lmSide.e = [];
                    if (cf === 1) (rec._lmSide as { cf?: number }).cf = 1; else delete (rec._lmSide as { cf?: number }).cf;
                }
                e.RS.drive.seek(0, false);
                e.advance(50);
                if (dRen._lmReplayOverlayFrame) dRen._lmReplayOverlayFrame();
                e.RS.close();
                return arcs[0] || '';
            };
            const legacy = arcAt([0, 100, 50], null), server = arcAt([0, 100, 50], 1), mirrored = arcAt([0, 300, 50], null);
            check('#229 R1: a cursor recorded in server coordinates (cf 1) is drawn in the playback frame after a Rotate Map flip; an older recording without cf as it was kept (' + JSON.stringify({ legacy, server, mirrored }) + ')',
                !!legacy && !!server && server === mirrored && server !== legacy);
        }
        if (connSrc) {
            /* R13-1: replay^<key> of a recording no longer in memory joined while replay A plays: connect()
             * runs on the replay URL and empties the world, playReplayLM finds nothing to play; the Studio
             * stops instead of driving A into the emptied world. A recording in memory still plays. */
            const long = small.slice();
            for (let i = 0; i < 80; i++) long.push(pk(4, 2, i));
            const e = driverEnv(null, { realConnect: true });
            const ka = e.add('wss://g.example/a', long);
            const kb = e.add('wss://g.example/b', long);
            e.start(ka, 0, true);
            e.advance(200);
            const was = e.st().driving && e.RS.isDriving() && e.l.playingReplayServer === ka;
            e.g.application.gameServerJoin('replay^gone.lm');
            e.advance(1000);
            const h = e.handled;
            e.advance(1000);
            check('a replay^ token whose recording is gone, joined while a replay plays: the Studio stops (driving ' + e.st().driving + ', playing ' + e.l.playingReplayServer + ')',
                was && !e.st().driving && !e.RS.isDriving() && e.l.playingReplayServer === null && e.handled === h);
            /* the Studio joins replay^<b>: connect() first, playReplayLM 500 ms later gives it its key */
            e.start(kb, 0, true);
            e.advance(200);
            check('then another recording played from the Studio: connect() then playReplayLM, that recording plays', e.l.playingReplayServer === kb && e.RS.isDriving() && e.st().driving && e.st().pos > 0);
        }
        {
            /* R1: a seek back resets the world but keeps the recording's skins, and the live recording's
             * game info gets no entry */
            const e = driverEnv();
            e.g.temporaryRecordedProtocol = 'wss://live.example:443';
            e.g.RecordedArenasSpecifications!['wss://live.example:443'] = [1700000000000, ':ffa', 'EU', 'me'];
            const k = e.add('wss://r1.example/1', small);
            e.start(k, 0, true);
            e.advance(400);
            e.RS.drive.seek(2, false); e.advance(200);
            e.RS.drive.seek(1, false); e.advance(200);
            check("seek back: the recording's skins stay and the live recording's game info gets nothing", e.st().pos === 1 && e.g.application.customSkinsMap['bob'] === 'https://rec.example/bob.png' && e.g.RecordedArenasSpecifications!['wss://live.example:443'].length === 4);
        }
        {
            /* R6: a compressed packet (255) is read opened for what a clip takes along: the leaderboard and
             * camera inside one come with a clip that starts at a later clear all */
            const e = driverEnv();
            (e.l as unknown as { decompressMessage(d: DataView): Buffer }).decompressMessage = (dv) => Buffer.from(new Uint8Array(dv.buffer, dv.byteOffset + 1, dv.byteLength - 1));
            const rec: DataView[] = [pk(255, 49, 3, 1), pk(255, 17, 5, 10), pk(255, 16)];
            for (let i = 1; i <= 8; i++) rec.push(pk(1, i, i * 3, 4 + i));
            const cp = rec.length; rec.push(pk(18));
            for (let i = 10; i <= 20; i++) rec.push(pk(1, i, i, 2));
            const k = e.add('wss://r6.example/1', rec);
            e.start(k, rec.length, false);
            const c = e.RS.drive.clip((cp + 2) * 40, (rec.length - 1) * 40);
            check('clip carry: the leaderboard and camera inside compressed packets go with a clip', !!c && c.packets[0] === rec[0] && c.packets[1] === rec[1] && c.packets[2] === rec[cp]);
        }
        {
            /* R5: the library's IndexedDB connection is opened again after the browser closed it (onclose,
             * as Safari does in the background), after another tab's upgrade (onversionchange) and after a
             * connection closed without an event (InvalidStateError: the operation runs once more) */
            const e = driverEnv();
            interface MockIdb {
                closed: boolean;
                objectStoreNames: { contains(): boolean };
                close(): void;
                onclose?: () => void;
                onversionchange?: () => void;
                transaction(): unknown;
            }
            const dbs: MockIdb[] = [];
            e.g.indexedDB = {
                open() {
                    const rq: { result?: MockIdb; onsuccess?: () => void } = {};
                    const db: MockIdb = {
                        closed: false, objectStoreNames: { contains: () => true }, close() { db.closed = true; },
                        transaction() {
                            if (db.closed) { const x = new Error('closed'); x.name = 'InvalidStateError'; throw x; }
                            const tx: { oncomplete?: () => void; objectStore(): { getAll(): Record<string, unknown> } } = {
                                objectStore: () => ({
                                    getAll() {
                                        const r: { result?: unknown[]; onsuccess?: () => void } = {};
                                        Promise.resolve().then(() => { r.result = []; if (r.onsuccess) r.onsuccess(); if (tx.oncomplete) tx.oncomplete(); });
                                        return r;
                                    }
                                })
                            };
                            return tx;
                        }
                    };
                    dbs.push(db);
                    Promise.resolve().then(() => { rq.result = db; rq.onsuccess!(); });
                    return rq;
                }
            };
            const L2 = (): Promise<boolean> => e.RS.store.list().then((r) => Array.isArray(r), () => false);
            const steps: Array<number | false> = [];
            pending.push(L2().then((ok) => { steps.push(ok && dbs.length); return L2(); })
                .then((ok) => { steps.push(ok && dbs.length); dbs[0].closed = true; dbs[0].onclose!(); return L2(); })
                .then((ok) => { steps.push(ok && dbs.length); dbs[1].closed = true; return L2(); })
                .then((ok) => { steps.push(ok && dbs.length); dbs[2].onversionchange!(); return L2(); })
                .then((ok) => { steps.push(ok && dbs.length); })
                .then(() => check('library: the IndexedDB connection is kept, opened again after onclose, a silent close and onversionchange (' + steps.join() + ')', steps.join() === '1,1,2,3,4')));
        }
        {
            const e = driverEnv();
            const packets = Array.from({ length: 40 }, () => pk(16));
            const k = e.add('wss://retention.example/selected', packets);
            e.RS.drive.select(k);
            e.RS.close();
            check('retention: closing preserves selected recording while it remains owned', e.st().key === k && !e.st().driving);
            e.g.lmRecDrop!(k);
            check('retention: removing closed selected recording releases its analysis state immediately', e.st().key === null && e.st().n === 0 && e.st().marks === 0);
            const saved = e.add('wss://retention.example/saving', packets);
            e.g.RecordedProtocol![saved]._lmSaving = true;
            for (let i = 0; i < 5; i++) e.add('wss://retention.example/old' + i, packets);
            e.connect('wss://retention.example/new');
            check('connection safety limit: saving recording survives oldest-first trimming', !!e.g.RecordedProtocol![saved] && e.g.RecordedProtocolArenas!.length <= 5);
        }
        {
            /* RP-5: typing another address in the Join box while a replay plays (not joined) keeps it playing
             * (the session follows the replay connection, not the box) */
            const e = driverEnv();
            const list: DataView[] = []; for (let i = 0; i < 200; i++) list.push(pk(4, 1, i % 200));
            list.unshift(pk(1, 1, 5, 5));
            const k = e.add('wss://rp5.example/1', list);
            e.start(k, 0, true); e.advance(1000);
            const before = e.st().pos;
            e.g.$('#server-token').val('live-arena-abc'); e.advance(1000);
            const st = e.st();
            check('replay: typing in the server box keeps the replay playing (' + before + ' -> ' + st.pos + ')', st.driving && st.playing && st.pos > before && e.log.indexOf('replayStop:stopped') === -1);
        }
        {
            /* RP-4: Play with the main player dead but a multibox unit still playing: the first Play asks
             * before leaving the live game (the real rule of mb-players.js, lmMbLiving), a second one leaves it */
            const e = driverEnv();
            const toasts: string[] = [];
            e.g.toastr = { info: (t2: string) => toasts.push(t2), success() { }, warning() { }, error() { } };
            mbplayers.living(e.g);
            const list: DataView[] = []; for (let i = 0; i < 40; i++) list.push(pk(4, 1, i));
            const k = e.add('wss://rp4.example/1', list);
            e.g.spects = [{ number: 2, player: true, active: true }];
            e.RS.drive.select(k); e.RS.drive.play(1); e.advance(1000);
            const asked = toasts.length === 1 && e.l.ws.indexOf('replay') === -1;
            e.RS.drive.play(1); e.advance(1000);
            check('replay: Play while only a multibox unit plays asks first, the second Play leaves the game', asked && e.l.ws.indexOf('replay') !== -1 && e.st().driving);
        }
        {
            /* R3: the replay bar seeks to the packet clicked (command seekTo), also while a seek still runs */
            const e = driverEnv(null, { costMs: 4 });
            const k = e.add('wss://r3.example/1', big);
            e.start(k, 0, false);
            e.RS.drive.seek(big.length, false); e.advance(30);
            const mid = e.st().seeking && e.l.playingReplayRecord! > 0 && e.l.playingReplayRecord! < big.length;
            e.RS.command('seekTo', 20); e.advance(5000);
            check('replay bar: a click while a seek runs lands on the packet clicked', mid && e.st().pos === 20 && !e.st().seeking && e.l.playingReplayRecord === 20);
        }
        {
            /* Synchronous packet refusal during seekTo restores window.toastr before emitting the warning toast */
            const e = driverEnv();
            const k = e.add('wss://r-refuse.example/1', big);
            const warnMsgs: string[] = [];
            e.g.toastr = { success() { }, info() { }, warning(s: string) { warnMsgs.push(String(s)); }, error() { }, clear() { }, options: {} };
            e.start(k, 0, false);
            let count = 0;
            const origMsg = e.l.handleMessage;
            e.l.handleMessage = function (ev: DataView) {
                count++;
                if (count === 4) { e.l._lmProtoEpoch = (e.l._lmProtoEpoch || 0) + 1; return; }
                return origMsg.call(this, ev);
            };
            e.RS.command('seekTo', 15);
            e.advance(200);
            check('replay seekTo: synchronous packet refusal still shows warning toast after toasts are un-hushed (' + JSON.stringify(warnMsgs) + ')',
                warnMsgs.length >= 1 && !e.st().seeking);
        }
        {
            /* #253 ROOT-A14-02 / #266 FX-OTHER-02: a toastr put in place while a seek slice runs (a packet's handler, a
             * script that loads the vendor again) stays after the slice; only the seek's own stand-in is taken back
             * (before: the slice's finally put back the toastr of its start over the new one); the frame hold ends with the seek */
            const e = driverEnv();
            const k = e.add('wss://r-toastr.example/1', big);
            const first = { success() { }, info() { }, warning() { }, error() { }, clear() { }, options: {} };
            const later = { success() { }, info() { }, warning() { }, error() { }, clear() { }, options: {} };
            e.g.toastr = first;
            e.start(k, 0, false);
            let count = 0, hushedSeen = false;
            const origMsg = e.l.handleMessage;
            e.l.handleMessage = function (ev: DataView) {
                count++;
                if ((e.g.toastr as { _lmHushed?: boolean })._lmHushed) hushedSeen = true;
                if (count === 3) e.g.toastr = later;
                return origMsg.call(this, ev);
            };
            e.RS.command('seekTo', 15);
            e.advance(5000);
            check('replay seekTo: a toastr replaced during a seek slice stays (the seek takes back only its own stand-in); the frame hold ends with the seek',
                hushedSeen && e.g.toastr === later && !e.st().seeking && !(e.g as { _lmReplayHoldUntil?: number })._lmReplayHoldUntil);
        }
        {
            /* R2: Sigmally and Senpa are not recorded (onMessage reads them, not handleMessage): no slot, and
             * nothing of that game goes to the recording before; other servers get theirs */
            const e = driverEnv();
            e.l.serverType = 'agario'; e.connect('wss://live-a.agar.io:443'); e.advance(10);
            const before = e.g.temporaryRecordedProtocol;
            const badSrv = ['sigmally', 'senpa'].filter((t2) => {
                e.l.serverType = t2;
                e.connect('wss://x.' + t2 + '.example/');
                e.advance(10);
                return e.g.temporaryRecordedProtocol !== null || e.g._lmRecLive !== false || e.g.RecordedProtocolArenas!.some((k) => k.indexOf(t2) !== -1);
            });
            e.l.serverType = 'garix'; e.connect('wss://garix.io/s1'); e.advance(10);
            check('Sigmally / Senpa: no recording slot (' + badSrv.join() + '); a recorded server gets one',
                before === 'wss://live-a.agar.io:443' && !badSrv.length && e.g.temporaryRecordedProtocol === 'wss://garix.io/s1' && e.g.RecordedProtocol!['wss://garix.io/s1']._lm!.p === 'garix');
        }
        {
            /* paused replay -> a live server: everything is back at once (nothing ticks while paused) */
            const e = driverEnv();
            const k = e.add('wss://f.example/1', small);
            e.start(k, 0, true);
            e.advance(200);
            e.RS.drive.pause();
            e.advance(500);
            e.connect('wss://live.example:443');
            const s = e.st();
            check('paused replay -> live: session ended, skins and pause flag back, replayStop left (' + e.log.join(' ') + ')', !s.driving && !s.playing && e.g._lmReplayPaused === false && e.g.application.customSkinsMap['bob'] === 'https://own.example/bob.png' && e.g._lmEvReplayOn === false && e.log.join() === 'replayStart,replayStop:left');
            e.l.play = true; e.advance(300); e.frame();
            check('paused replay -> live: the live game is live again', /massUpdate:live$/.test(e.ctxLog[e.ctxLog.length - 1]));
        }
        /* 115 P16 L3: 20 Replay entry / seek / exit cycles on one page: a recording added, played or
         * opened at a position, seeked forward and back, paused, speed 4, then left for a live server
         * (every second cycle the Studio is disposed first, as lmReplayLeave does). After each cycle
         * and a second on the clock: no timer pending, LMEvents' lists as before, no session driving,
         * not a replay, one replayStart and one replayStop per cycle */
        {
            const e = driverEnv();
            const base = e.pending() + ' ' + e.lmListeners(), bad: string[] = [];
            const count = (re: RegExp): number => e.log.filter((x) => re.test(x)).length;
            for (let i = 0; i < 20; i++) {
                try {
                    e.start(e.add('wss://p16.example/' + i, small), 2, i % 2 === 0);
                    e.RS.drive.seek(9, true); e.advance(100);
                    e.RS.drive.seek(3, false); e.advance(100);
                    e.RS.drive.pause(); e.RS.drive.speed(4); e.advance(100);
                    if (i % 2) e.RS.dispose('left');
                    e.connect('wss://live.example:443');
                    /* in the live server's menu, not playing (a playing one makes the next Play ask first) */
                    e.l.play = false;
                    e.advance(1000);
                } catch (err) { bad.push(i + ' threw ' + String(err)); }
                const at = e.pending() + ' ' + e.lmListeners();
                if (at !== base || e.st().driving || e.g._lmEvReplayOn !== false || count(/^replayStart/) !== i + 1 || count(/^replayStop:left$/) !== i + 1 || e.log.length !== 2 * (i + 1))
                    bad.push(i + ': ' + at + ' ' + e.st().driving + ' ' + e.g._lmEvReplayOn + ' ' + e.log.slice(-3).join());
            }
            check('115 P16 L3: 20 Replay entry / seek / pause / speed / exit cycles: timers and LMEvents lists at base (' + base + '), not driving, not a replay, start / stop paired' + (bad.length ? ' (' + bad.slice(0, 3).join(' | ') + ')' : ''), !bad.length);
        }
        /* 115 P16 L4: live -> Replay -> Practice -> live, 10 cycles on one page (practice-sim.js and
         * practice.js loaded into it, a document the Practice bar is built in, intervals kept in a
         * set). Practice's first start leaves the Replay once (P15 lmReplayLeave: replayStop 'left'),
         * Back to game, then a live join. After each cycle: no interval, timer or Practice session,
         * LMEvents' lists as before, one replayStart and one replayStop per cycle */
        {
            const e = driverEnv();
            const g = e.g as unknown as Record<string, unknown>;
            const live = new Set<number>();
            let iid = 0;
            g['setInterval'] = (): number => { live.add(++iid); return iid; };
            g['clearInterval'] = (id: number): void => { live.delete(id); };
            const el = (): Record<string, unknown> => ({ style: { setProperty() { }, getPropertyValue: () => '' }, classList: { add() { }, remove() { }, toggle() { }, contains: () => false }, dataset: {}, attrs: {},
                appendChild<T>(c: T): T { return c; }, removeChild() { }, addEventListener() { }, removeEventListener() { }, setAttribute() { }, getAttribute: () => null,
                querySelector: () => null, querySelectorAll: () => [], insertBefore() { }, focus() { }, offsetWidth: 0, parentNode: null });
            g['document'] = Object.assign({}, g['document'], { createElement: el, createTextNode: el, head: el(), body: el(), documentElement: el(), activeElement: null, querySelector: () => null, getElementById: () => null, addEventListener() { }, removeEventListener() { } });
            Object.assign(g, { addEventListener() { }, removeEventListener() { }, getComputedStyle: () => ({ getPropertyValue: () => '' }) });
            i18n(g as unknown as Parameters<typeof i18n>[0]);
            vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/' + 'practice-sim.js')), g);
            vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/' + 'practice.js')), g);
            const LP = g['LMPractice'] as { start(c: object, o?: { confirm?: boolean }): boolean; stop(rejoin?: boolean): void; state(): { on: boolean } };
            const lm = e.l as unknown as Record<string, unknown>;
            Object.assign(lm, { closeConnection() { }, flushCellsData() { }, _lmConnTo(s: string) { lm['_lmConnState'] = s; } });
            const base = e.pending() + ' ' + e.lmListeners() + ' ' + live.size, bad: string[] = [];
            const count = (re: RegExp): number => e.log.filter((x) => re.test(x)).length;
            let inUse = -1;
            for (let i = 0; i < 10; i++) {
                let started = false;
                try {
                    e.start(e.add('wss://p16x.example/' + i, small), 0, true);
                    e.advance(200);
                    started = LP.start({}, { confirm: true });
                    if (i === 0) inUse = live.size;
                    e.advance(100);
                    LP.stop(true);
                    e.connect('wss://live.example:443');
                    e.advance(1000);
                } catch (err) { bad.push(i + ' threw ' + String(err)); }
                const at = e.pending() + ' ' + e.lmListeners() + ' ' + live.size;
                if (!started || at !== base || LP.state().on || e.st().driving || e.g._lmEvReplayOn !== false || e.l.ws !== 'wss://live.example:443' ||
                    count(/^replayStart/) !== i + 1 || count(/^replayStop:left$/) !== i + 1 || e.log.length !== 2 * (i + 1))
                    bad.push(i + ': ' + started + ' ' + at + ' ' + LP.state().on + ' ' + e.st().driving + ' ' + e.g._lmEvReplayOn + ' ' + e.log.slice(-3).join());
            }
            check('115 P16 L4: 10 live -> Replay -> Practice -> live cycles: Practice took ' + inUse + ' intervals and gave them back; timers, LMEvents lists and Practice session at base (' + base + '), one replayStart and one replayStop per cycle' + (bad.length ? ' (' + bad.slice(0, 3).join(' | ') + ')' : ''),
                !bad.length && inUse === 2);
        }
        {
            /* #46: replayfunctions uses authoritative application.ws/application.serverToken and strips room tickets, never DOM #server-token */
            const e = driverEnv();
            const callRf = (): void => { (vm.runInContext('({' + coreSrc.rf!.replace(/,\s*$/, '') + '}).replayfunctions', e.g) as (this: DriverWorldClient) => void).call(e.l); };
            const k = e.add('wss://f.example/1', small);
            e.start(k, 0, true);
            e.advance(200);
            e.RS.drive.pause();
            e.advance(100);
            // Live URL containing 'replay' in path/query still disposes Replay Studio and records under live identity
            e.g.$ = () => ({ val() { return 'wss://live.example/replay?match=1'; }, trigger() { }, hide() { }, text: () => '' });
            e.g.application.ws = 'other'; e.g.application.serverToken = 'stale-tok';
            e.l.ws = 'wss://live.example/replay?match=1';
            e.l._lmConnState = 'open';
            callRf();
            const sLiveReplayPath = e.st();
            const liveWithReplayPath = !sLiveReplayPath.driving && e.l.playingReplayServer === null &&
                e.g._lmRecLive === true && e.g.temporaryRecordedProtocol === 'wss://live.example/replay?match=1';

            // Absent #server-token during replay must NEVER create RecordedProtocol[''] or _lmRecLive
            e.g.$ = () => ({ val() { return ''; }, trigger() { }, hide() { }, text: () => '' });
            e.l._lmConnState = 'replay';
            e.l.ws = 'wss://imsolo.pro.replay:2000';
            callRf();
            const replayNoBoxOk = e.g._lmRecLive === false && e.g.temporaryRecordedProtocol === null && !('' in e.g.RecordedProtocol!);

            // Practice session & imsolo.pro:2109/ excluded cleanly
            e.l._lmConnState = 'practice';
            e.l.ws = 'lm-practice://local';
            callRf();
            const practiceExcl = e.g._lmRecLive === false && e.g.temporaryRecordedProtocol === null;
            e.l._lmConnState = 'open';
            e.l.ws = 'wss://imsolo.pro:2109/arena';
            callRf();
            const port2109Excl = e.g._lmRecLive === false && e.g.temporaryRecordedProtocol === null;

            // Tainted *non-replay* and replay UI boxes must NEVER hijack slot identity when application.ws === ws && application.serverToken
            e.g.$ = () => ({ val() { return 'wrong-but-live.example'; }, trigger() { }, hide() { }, text: () => '' });
            e.l.ws = 'wss://live-arena-xyz.agar.io:443';
            e.g.application.ws = 'wss://live-arena-xyz.agar.io:443';
            e.g.application.serverToken = 'righttoken';
            callRf();
            const nonReplayTaintOk = e.g._lmRecLive === true && e.g.temporaryRecordedProtocol === 'righttoken';

            // Official packed arena token + legacy numbered suffix (righttoken(1) / 00abc12)
            e.g.$ = () => ({ val() { return 'replay^typed-in-box'; }, trigger() { }, hide() { }, text: () => '' });
            callRf(); // repeated same application.serverToken allocates suffix (1) cleanly (11-pkt guard on previous? force length>10 so kept)
            e.g.RecordedProtocol!['righttoken'].push(...new Array<DataView>(12).fill(pk(0)));
            e.g.application.serverToken = '00abc12';
            e.l.ws = 'wss://web-arenas-live-v25-0.agario.miniclippt.com/EU-London/1-2-3-4';
            e.g.application.ws = e.l.ws;
            callRf();
            const officialTokOk = e.g._lmRecLive === true && e.g.temporaryRecordedProtocol === '00abc12';
            e.g.application.serverToken = 'righttoken';
            e.l.ws = 'wss://live-arena-xyz.agar.io:443';
            e.g.application.ws = e.l.ws;
            callRf();
            const suffixOk = e.g._lmRecLive === true && e.g.temporaryRecordedProtocol === 'righttoken(1)';

            // Private room URL strips ?t= secret ticket even on fallback (no application.serverToken match)
            e.g._lmIsRoomUrl = (u) => typeof u === 'string' && u.indexOf('/el-room/') !== -1;
            e.l.ws = 'wss://api.legendmod.ml/el-room/ABCDEF?t=secret-mock-ticket';
            e.g.application.ws = e.l.ws;
            e.g.application.serverToken = '';
            callRf();
            const roomStrippedOk = e.g._lmRecLive === true && e.g.temporaryRecordedProtocol === 'wss://api.legendmod.ml/el-room/ABCDEF';

            check('#46: replayfunctions slot/redaction authority ' + JSON.stringify({ liveWithReplayPath, replayNoBoxOk, practiceExcl, port2109Excl, nonReplayTaintOk, officialTokOk, suffixOk, roomStrippedOk, tok: e.g.temporaryRecordedProtocol }),
                liveWithReplayPath && replayNoBoxOk && practiceExcl && port2109Excl && nonReplayTaintOk && officialTokOk && suffixOk && roomStrippedOk);
        }
        {
            /* #46: real extracted app-server-session.js (out of app-skins.js: #80 E2) recreateWS / getWS / createServerToken / gameServerJoin:
             * createServerToken no-match clears stale serverToken; A->B, A->/replay?x=1, disconnect, same-key repeat, deferred join & plain replay */
            const skins = _lmReadSource('LMexpress/engine/core/app/app-server-session.js').replace(/\r\n/g, '\n');
            const aRanges = skins.indexOf('const ranges') >= 0 ? skins.indexOf('const ranges') : v4.indexOf('const ranges');
            const bRegions = (skins.indexOf('const ranges') >= 0 ? skins : v4).indexOf('];', (skins.indexOf('const ranges') >= 0 ? skins : v4).indexOf('const awsRegions')) + 2;
            const rangeTables = (skins.indexOf('const ranges') >= 0 ? skins : v4).slice(aRanges, bRegions);
            const sliceStart = skins.indexOf('        getWS(ws) {');
            const endMarker = skins.indexOf('    });\n    /* lm-server-codec:begin */') >= 0 ? '    });\n    /* lm-server-codec:begin */' : (skins.indexOf('    });\n\n    /* lm-server-codec:begin */') >= 0 ? '    });\n\n    /* lm-server-codec:begin */' : '    });\n\n    window._lmCore_app_skins');
            const sliceEnd = skins.indexOf(endMarker);
            if (sliceStart < 0 || sliceEnd <= sliceStart) throw Error('app-skins ws block missing');
            const ca = skins.indexOf('/* lm-server-codec:begin */');
            const cb = skins.indexOf('/* lm-server-codec:end */', ca);
            const codecSrc = ca >= 0 && cb > ca ? '\n' + skins.slice(ca, cb + '/* lm-server-codec:end */'.length) : '';
            const wsMethods = skins.slice(sliceStart, sliceEnd);
            interface SkinsApp {
                ws?: string;
                serverToken: string;
                createServerToken(): void;
                gameServerJoin(t: string): void;
                recreateWS(u: string): string;
                gameServerConnect(u: string): void;
                getWS(u: string): void;
                offerReplayTicket?(token: string, t: unknown): void;
                cancelReplayJoin?(t?: unknown): void;
            }
            interface SkinsVm {
                window: SkinsVm | null;
                document: Record<string, unknown>;
                legendmod: { ws: string; _connectSeq: number; _lmConnState: string };
                console: { log(): void; warn(): void };
                master: { setRegion(): void; connectionGeneration: number; curValidFindServer: number; findServerTimer: null };
                _lmAddrParts: typeof HOST._lmAddrParts;
                _lmIsRoomUrl: (u: string) => boolean;
                _lmSetTokenBox: (_s: string, v: unknown) => void;
                _lmTokenBoxDone(): void;
                _lmHostOnly: (u: string) => string;
                deleteGamemode(): void;
                changeUrl(): void;
                clearTimeout: (id: number) => void;
                setTimeout: (fn: () => void, ms?: number) => number;
                playReplayLM: (key: string, s?: unknown, t?: unknown) => void;
                LMEvents: { _has: () => boolean; emit(): void };
                $: (sel: string) => { val: (v?: string) => string; trigger(): void };
                core: { connect(url: string): void; disconnect(): void };
                JSON: JSON; Math: Math; String: StringConstructor; Number: NumberConstructor; Array: ArrayConstructor; Object: ObjectConstructor; RegExp: RegExpConstructor; Date: DateConstructor;
                replayToken?: string | null;
                application?: SkinsApp;
            }
            const mkSkinsEnv = () => {
                let clock = 0;
                let tid = 0;
                let timers: Array<{ id: number; at: number; fn: () => void }> = [];
                let tokenBox = '';
                const lastPlayed: Array<{ key: string | undefined; tokAtPlay: string; replayTokAtPlay: string | null | undefined; ticket?: unknown }> = [];
                const coreConnects: string[] = [];
                const lm = { ws: '', _connectSeq: 0, _lmConnState: 'idle' };
                const gSkins: SkinsVm = {
                    window: null, document: {}, legendmod: lm, console: { log() { }, warn() { } },
                    master: { setRegion() { }, connectionGeneration: 0, curValidFindServer: 0, findServerTimer: null },
                    _lmAddrParts: HOST._lmAddrParts,
                    _lmIsRoomUrl: (u) => typeof u === 'string' && u.indexOf('/el-room/') !== -1,
                    _lmSetTokenBox: (_s, v) => { if (_s === '#server-token') tokenBox = String(v == null ? '' : v); },
                    _lmTokenBoxDone() { }, _lmHostOnly: (u) => HOST._lmAddrParts(u)!.host,
                    deleteGamemode() { }, changeUrl() { },
                    clearTimeout: (id) => { timers = timers.filter((tm) => tm.id !== id); },
                    setTimeout: (fn, ms) => { const id = ++tid; timers.push({ id, at: clock + (ms || 0), fn }); return id; },
                    playReplayLM: (key, _s, t) => { lastPlayed.push({ key, tokAtPlay: tokenBox, replayTokAtPlay: gSkins.replayToken, ticket: t }); },
                    LMEvents: { _has: () => false, emit() { } },
                    $: (sel) => ({ val: (v) => v === undefined ? tokenBox : (sel === '#server-token' ? (tokenBox = v) : v), trigger() { } }),
                    core: {
                        connect: (url) => {
                            coreConnects.push(url);
                            lm.ws = url;
                            lm._connectSeq++;
                            lm._lmConnState = HOST._lmAddrParts(url)!.host === 'imsolo.pro.replay' ? 'replay' : 'open';
                            app.getWS(url);
                        },
                        disconnect: () => { lm._connectSeq++; lm._lmConnState = 'idle'; }
                    },
                    JSON, Math, String, Number, Array, Object, RegExp, Date
                };
                gSkins.window = gSkins;
                vm.createContext(gSkins);
                vm.runInContext(rangeTables + codecSrc + '\nvar replayJoinSeq = 0, _lmPendingReplay = null, _lmReplayOffer = null;\nvar application = { serverToken: "", tokenNeedToBtoa: false,\n' +
                    wsMethods + ',\nflushData() { }, flushCells() { } };\nwindow.application = application;', gSkins);
                const app = vm.runInContext('application', gSkins) as SkinsApp;
                const advance = (ms: number): void => {
                    const end = clock + ms;
                    while (timers.length && timers[0].at <= end) { const tm = timers.shift()!; clock = tm.at; tm.fn(); }
                    clock = end;
                };
                return { g: gSkins, lm, app, advance, lastPlayed, coreConnects, getTokenBox: () => tokenBox };
            };

            // 1. createServerToken no-match clears stale serverToken instead of leaking old token
            const eTok = mkSkinsEnv();
            eTok.app.ws = 'wss://old.example:443'; eTok.app.createServerToken();
            const hadOld = eTok.app.serverToken === 'old.example:443';
            eTok.app.ws = 'wss://weird.agar.io/path'; eTok.app.createServerToken();
            const clearedOnNoMatch = eTok.app.serverToken === '';
            eTok.app.ws = 'wss://private.example/agario'; eTok.app.createServerToken();
            const privatePathOk = eTok.app.serverToken === 'private.example/agario';

            // 2. Rapid A -> B within 500ms: plays [B] once, writes replay^B once, clears replayToken
            const eAB = mkSkinsEnv();
            eAB.app.gameServerJoin('replay^A');
            eAB.advance(200);
            eAB.app.gameServerJoin('replay^B');
            eAB.advance(600);
            const abOk = eAB.lastPlayed.length === 1 && eAB.lastPlayed[0].key === 'B' && eAB.getTokenBox() === 'replay^B' && eAB.g.replayToken === null;

            // 3. A -> live URL with /replay?x=1: recreateWS returns live URL cleanly, zero replay playback on live world
            const eLive = mkSkinsEnv();
            eLive.app.gameServerJoin('replay^A');
            const liveUrlRet = eLive.app.recreateWS('wss://live.example/replay?x=1');
            eLive.app.gameServerConnect(liveUrlRet);
            eLive.advance(600);
            const liveOk = liveUrlRet === 'wss://live.example/replay?x=1' && eLive.lastPlayed.length === 0 && eLive.g.replayToken === null;

            // 4. Explicit core.disconnect() after accepted replay aborts playback
            const eDisc = mkSkinsEnv();
            eDisc.app.gameServerJoin('replay^A');
            eDisc.g.core.disconnect();
            eDisc.advance(600);
            const discAbortOk = eDisc.lastPlayed.length === 0 && eDisc.g.replayToken === null;

            // 5. Deferred getWS/acceptance + same-key repeat + direct connect bump after getWS + plain 'replay'
            const eDef = mkSkinsEnv();
            eDef.app.recreateWS('replay^K1');
            eDef.advance(150);
            eDef.lm.ws = 'wss://imsolo.pro.replay:2000'; eDef.lm._connectSeq = 12; eDef.lm._lmConnState = 'replay';
            eDef.app.getWS('wss://imsolo.pro.replay:2000');
            eDef.advance(400);
            const deferredOk = eDef.lastPlayed.length === 1 && eDef.lastPlayed[0].key === 'K1';
            eDef.app.gameServerJoin('replay^K1');
            eDef.advance(600);
            const repeatOk = eDef.lastPlayed.length === 2 && eDef.lastPlayed[1].key === 'K1';
            // Direct core.connect(live) bypasses recreateWS and bumps _connectSeq -> aborts pending replay
            eDef.app.gameServerJoin('replay^K2');
            eDef.g.core.connect('wss://live2.example:443');
            eDef.advance(600);
            const bypassAbortOk = eDef.lastPlayed.length === 2;
            // Plain 'replay' (no ^key)
            eDef.app.gameServerJoin('replay');
            eDef.advance(600);
            const plainOk = eDef.lastPlayed.length === 3 && eDef.lastPlayed[2].key === undefined && eDef.getTokenBox() === 'replay';

            check('#46: app-skins recreateWS/getWS/createServerToken race & ownership ' + JSON.stringify({ hadOld, clearedOnNoMatch, privatePathOk, abOk, liveOk, discAbortOk, deferredOk, repeatOk, bypassAbortOk, plainOk }),
                hadOld && clearedOnNoMatch && privatePathOk && abOk && liveOk && discAbortOk && deferredOk && repeatOk && bypassAbortOk && plainOk);
            /* #74 gate 7: deleteGamemode(true) of a replay join connects the selected Private server at once
             * (its #gamemode change handler, runtime-globals.js: 5001 by default) before the replay URL; that
             * connect's getWS counted as a newer join and the 500 ms timer never started the playback */
            const eGm = mkSkinsEnv();
            eGm.g.deleteGamemode = () => { eGm.g.core.connect('wss://ffa.legendmod.ml:8080'); };
            eGm.app.gameServerJoin('replay^G');
            eGm.advance(600);
            check('#74 gate 7: a replay join whose Private server switch connects first still plays the replay once ' + JSON.stringify({ played: eGm.lastPlayed.map((p) => p.key), connects: eGm.coreConnects, tok: eGm.getTokenBox() }),
                eGm.lastPlayed.length === 1 && eGm.lastPlayed[0].key === 'G' && eGm.coreConnects.join() === 'wss://ffa.legendmod.ml:8080,wss://imsolo.pro.replay:2000' && eGm.getTokenBox() === 'replay^G' && eGm.g.replayToken === null);
            /* 115 P14 RP-PENDING: Replay Studio's join ticket through the real app: offered, taken by recreateWS (also past the
             * Private switch of #74 gate 7), played with the timer; 11 actions at 0 / 1 / 100 / 499 ms of its 500 ms */
            {
                const ciJs = _lmReadSource('LMexpress/engine/core/boot/core-init.js').replace(/\r\n/g, '\n');
                const discSrc = ciJs.slice(ciJs.indexOf('        disconnect() {'), ciJs.indexOf('        sendNick(nick) {'));
                const wcJs = _lmReadSource('LMexpress/engine/core/world/ws-close.js').replace(/\r\n/g, '\n');
                const leaveSrc = wcJs.slice(wcJs.indexOf('        _lmLeave(newSession) {'), wcJs.indexOf('        closeConnection() {')).replace(/,\s*$/, '');
                type SkinsEnv = ReturnType<typeof mkSkinsEnv>;
                /* core-init.js disconnect() itself, on this env's connection and application */
                const disconnect = (x: SkinsEnv): void => {
                    const lmx: SkinsEnv['lm'] & { closeConnection?(): void; _lmConnTo?(s: string): void } = x.lm;
                    lmx.closeConnection = () => { lmx.ws = ''; };
                    lmx._lmConnTo = (s) => { lmx._lmConnState = s; };
                    /* its exit (ws-close.js LM._lmLeave, #253 A6-08), the real method on this env's page */
                    (lmx as { _lmLeave?: unknown })._lmLeave = vm.runInContext('({' + leaveSrc + '})._lmLeave', x.g);
                    (vm.runInContext('(function () { var LM = legendmod; var application = window.application; return ({' + discSrc.replace(/,\s*$/, '') + '}); })()', x.g) as { disconnect(): void }).disconnect();
                };
                const T2 = { t: 2 };
                const appBad: string[] = [];
                const reject = (x: SkinsEnv, T: object): void => x.app.cancelReplayJoin!(T);
                const actions: Array<[string, (x: SkinsEnv, T: object) => void, string]> = [
                    ['close', reject, ''], ['select other', reject, ''], ['import', reject, ''], ['URL load', reject, ''], ['library play', reject, ''], ['eviction', reject, ''],
                    ['core.disconnect', (x) => { disconnect(x); if (x.g.replayToken !== null) appBad.push('disconnect left the token'); }, ''],
                    ['live getWS', (x) => x.g.core.connect('wss://live2.example:443'), ''],
                    ['second join', (x) => { x.app.offerReplayTicket!('replay^B', T2); x.app.gameServerJoin('replay^B'); }, 'B:2'],
                    /* the app plays it; the Studio's acceptJoin refuses a ticket of the replaced array */
                    ['same-key array', () => { }, 'A:1'],
                    ['play again', (x, T) => { x.app.cancelReplayJoin!(T); x.app.offerReplayTicket!('replay^A', T2); x.app.gameServerJoin('replay^A'); }, 'A:2']
                ];
                [0, 1, 100, 499].forEach((d) => actions.forEach(([name, act, want]) => {
                    const x = mkSkinsEnv();
                    const T = { t: 1 };
                    x.app.offerReplayTicket!('replay^A', T);
                    x.app.gameServerJoin('replay^A');
                    x.advance(d);
                    act(x, T);
                    x.advance(1200);
                    const got = x.lastPlayed.map((p) => p.key + ':' + (p.ticket === T ? 1 : p.ticket === T2 ? 2 : '-')).join();
                    if (got !== want) appBad.push(d + ' ' + name + ' ' + got);
                }));
                const xg = mkSkinsEnv();
                const Tg = { t: 1 };
                xg.g.deleteGamemode = () => { xg.g.core.connect('wss://ffa.legendmod.ml:8080'); };
                xg.app.offerReplayTicket!('replay^G', Tg);
                xg.app.gameServerJoin('replay^G');
                xg.advance(600);
                const xu = mkSkinsEnv();
                xu.app.offerReplayTicket!('replay^Z', Tg);
                xu.app.gameServerJoin('replay^U');
                xu.advance(600);
                check('P14 RP-PENDING: the app carries the offered ticket to playReplayLM (past the Private switch: ' + xg.lastPlayed.length + '), only for its token, and 11 actions at 0/1/100/499 ms play what they should' + (appBad.length ? ' (' + appBad.slice(0, 4).join(', ') + ')' : ''),
                    !appBad.length && xg.lastPlayed.length === 1 && xg.lastPlayed[0].ticket === Tg && xu.lastPlayed.length === 1 && xu.lastPlayed[0].ticket === undefined);
            }
        }
        {
            /* a recording imported (or opened from the library) while another plays: the new one plays as its own replay */
            const e = driverEnv();
            const k1 = e.add('wss://g.example/1', small);
            e.start(k1, 0, true);
            e.advance(200);
            const k2 = e.add('imported.lm', small, { bob: 'https://imp.example/bob.png' });
            e.RS.drive.select(k2);
            const mid = e.g.application.customSkinsMap['bob'];
            e.RS.drive.play(1);
            e.advance(3000);
            const s = e.st();
            check('import while active: the old session ends (own skins), the import plays with its skins', mid === 'https://own.example/bob.png' && s.driving && s.key === k2 && s.pos === small.length && e.g.application.customSkinsMap['bob'] === 'https://imp.example/bob.png');
            check('import while active: replayStop for the old recording, replayStart for the new one, all as a replay (' + e.log.join(' ') + ')', e.log.join() === 'replayStart,replayStop:stopped,replayStart' && e.seenCtx.every(Boolean) && !noLive(e).length);
        }
        /* a clip cut from after a "clear all" plays like the full replay from that moment: the border,
         * leaderboard and camera of the packets before that checkpoint go with it, on both map kinds */
        [false, true].forEach((el) => {
            const name = el ? 'Expanding Land' : 'agar.io-like';
            const bd = (x0: number, x1: number, gt?: number): DataView => {
                const v2 = new DataView(new ArrayBuffer(gt == null ? 33 : 37));
                v2.setUint8(0, 64);
                [x0, x0, x1, x1].forEach((x, i) => v2.setFloat64(1 + i * 8, x, true));
                if (gt != null) v2.setUint32(33, gt, true);
                return v2;
            };
            const rec: DataView[] = [bd(-700, 700, 0), pk(240, 0x4C, 0x57, 1), pk(49, 3, 1), pk(17, 5, 10)];
            for (let i = 1; i <= 8; i++) rec.push(pk(1, i, i * 3, 4 + i));
            const o32 = rec.length;
            rec.push(pk(32, 1, 0, 0, 0), pk(18));                                                 // opcode 32 as servers send it (u32 id)
            for (let i = 10; i <= 15; i++) rec.push(pk(1, i, i, 3));
            rec.push(bd(-900, 900), pk(49, 4, 2), pk(17, 9, 12), pk(4, 10, 50), pk(18));          // the map grows, then clear all
            const cp = rec.length - 1;
            for (let i = 20; i <= 30; i++) rec.push(pk(1, i, i, 2));
            rec.push(pk(32, 20));
            for (let i = 0; i < 10; i++) rec.push(pk(4, 20, i));
            const out = rec.length - 1;
            rec.push(bd(-300, 300), pk(49, 2, 9), pk(17, 40, 8), pk(1, 40, 4, 4), pk(18));        // after Out: the map shrinks
            const e = driverEnv(null, { el });
            const k = e.add('wss://clip.example/' + (el ? 'el' : 'ag'), rec);
            e.start(k, rec.length, false);
            const a = cp + 4;
            const want = e.ref(out + 1);
            const c = e.RS.drive.clip(a * 40, out * 40);
            const k2 = e.add('clip-' + name + '.lm', c ? c.packets : [pk(16)]);
            e.start(k2, c ? c.packets.length : 1, false);
            const got = sig(e.l);
            const noColors = (s: string): string => JSON.stringify(Object.assign(JSON.parse(s) as Record<string, unknown>, { colors: 0 }));
            const w = JSON.parse(want) as { border: number[]; lb: string[]; cam: number[] };
            const gotParsed = JSON.parse(got) as { border: number[] };
            check(name + ': a clip from after a clear all ends with the world of the full replay (border ' + gotParsed.border + ' / ' + w.border + ', leaderboard ' + gotParsed.border.length + ' / ' + w.lb.length + ')',
                !!c && noColors(got) === noColors(want) && w.border[0] === (el ? -900 : -70) && w.lb.length === 4 && w.cam[0] === 9);
            /* Expanding Land: the opcode 32 of the own cell living at that clear all (its resync keeps the id, R15-1) */
            const pre = el ? [0, 1, o32, 20, 21, 22] : [0, 1, 20, 21, 22];
            check(name + ': the clip starts at that clear all, with the newest border, beacon, leaderboard and camera from before it at time 0' + (el ? ' and the opcode 32 of the own cell' : ''),
                !!c && c.packets.length === pre.length + (out + 1 - cp) && c.packets[pre.length] === rec[cp] && pre.every((j, i) => c.packets[i] === rec[j]) && c.packets[c.side.start!] === rec[a]);
        });
        /* RP-2: the Expanding Land map event (opcode 200, its zone) follows the replay: a seek back to
         * before it ends it and the map deformation (lmReplayResetWorld, as connect does), its progress runs
         * on the recording's clock (a pause stops it, a seek puts it where the recording was), and a clip
         * cut after a "clear all" takes the newest one before it along (in an Expanding Land recording only:
         * Agar2's and Imsolo's shop reply is opcode 200 too) */
        {
            const mev = (type: number, ticks: number): DataView => {
                const v2 = new DataView(new ArrayBuffer(43));
                v2.setUint8(0, 200); v2.setUint8(1, type); v2.setFloat64(2, 20000, true); v2.setFloat64(10, 10000, true); v2.setUint32(34, ticks, true); v2.setUint32(38, 50, true); v2.setUint8(42, 255);
                return v2;
            };
            const shop = (json: string): DataView => {
                const v2 = new DataView(new ArrayBuffer(11 + json.length + 1));
                v2.setUint8(0, 200); v2.setUint8(1, 4); v2.setUint8(2, 1);
                for (let i = 0; i < json.length; i++) v2.setUint8(11 + i, json.charCodeAt(i));
                return v2;
            };
            const longShop = shop('{"inventory":[],"activeBoosts":[]}');
            check('carry kind: an Expanding Land map event after its beacon, not an Agar2 shop reply (also one of ' + longShop.byteLength + ' bytes)',
                L.carryKind(mev(2, 250), true) === 'me' && L.carryKind(mev(2, 250)) === '' && L.carryKind(pk(200, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0)) === '' &&
                longShop.byteLength >= 42 && L.carryKind(longShop) === '' && L.carryKind(longShop, false) === '');
            {
                /* an Agar2 recording: a clip cut after a clear all does not take a shop reply before it along */
                const e = driverEnv();
                const rec = [pk(64, 50), pk(49, 3, 1), pk(1, 1, 5, 5), longShop, pk(18)];
                const cp = rec.length - 1;
                for (let i = 0; i < 20; i++) rec.push(pk(1, 2 + i, i, 3));
                const k = e.add('wss://agar2.com:8443', rec);
                e.start(k, rec.length, false);
                const c = e.RS.drive.clip((cp + 4) * 40, (rec.length - 1) * 40);
                check('carry: a clip of an Agar2 recording takes no shop reply along (' + (c ? c.packets.length : '-') + ' packets)', !!c && c.packets.indexOf(longShop) === -1 && c.packets.indexOf(rec[1]) !== -1);
            }
            const e = driverEnv(null, { el: true });
            const g = e.g;
            const l = e.l;
            g.Date = (class extends Date { static override now() { return e.now(); } }) as unknown as DateConstructor;
            let resets = 0;
            g.drawRender = { resetLegendWorldMapDeformation() { resets++; } };
            const list: DataView[] = [pk(64, 50), pk(1, 1, 5, 5)];
            for (let i = 0; i < 300; i++) list.push(i === 100 ? mev(2, 250) : pk(4, 1, i % 200)); /* packet 102: a shrink warning, 10 s */
            const k = e.add('wss://ffa.legendmod.ml:8080', list);
            e.start(k, 0, false);
            e.RS.drive.seek(200, false); e.advance(2000);
            const on = l.mapEvent.active === true && l.mapEvent.phase === 2 && sig(l) === e.ref(200);
            const r0 = resets;
            e.RS.drive.seek(50, false); e.advance(2000);
            check('RP-2: a seek back to before a map event ends its zone and the map deformation, as playing forwards',
                on && l.mapEvent.active === false && l.mapEvent.phase === 0 && resets > r0 && sig(l) === e.ref(50));
            e.RS.drive.seek(150, false); e.advance(100); e.advance(5000);
            e.RS.drive.seek(104, false); e.advance(100);
            check('RP-2: a seek back to after the event keeps its zone', l.mapEvent.active === true && l.mapEvent.phase === 2);
            /* a clip from after a clear all: the zone of the warning before it comes along */
            const rec = [pk(64, 50), pk(240, 0x4C, 0x57, 1), pk(1, 1, 5, 5), mev(2, 250), pk(18)];
            const cp = rec.length - 1;
            for (let i = 0; i < 20; i++) rec.push(pk(1, 2 + i, i, 3));
            const k1 = e.add('wss://clip.legendmod.ml:8080', rec);
            e.start(k1, rec.length, false);
            const c = e.RS.drive.clip((cp + 4) * 40, (rec.length - 1) * 40);
            /* a new connection (connect) ends the zone before the clip plays */
            l.mapEvent.active = false as boolean; l.mapEvent.phase = 0;
            const k2 = e.add('clip-zone.lm', c ? c.packets : [pk(16)]);
            e.start(k2, c ? c.packets.length : 1, false);
            check('RP-2: a clip cut after a clear all carries the map event before it (its zone is on)', !!c && c.packets.indexOf(rec[3]) !== -1 && l.mapEvent.active === true && l.mapEvent.phase === 2);
            {
                const e2 = driverEnv(null, { el: true });
                const list2: DataView[] = [pk(64, 50), pk(240, 0x4C, 0x57, 1), pk(1, 1, 5, 5)];
                for (let i = 0; i < 150; i++) list2.push(i === 10 ? mev(2, 250) : i === 50 ? pk(18) : pk(1, 2 + (i % 40), i % 200, 3));
                const kb = e2.add('wss://cp.legendmod.ml:8080', list2);
                e2.start(kb, 0, false);
                e2.RS.drive.seek(140, false); e2.advance(2000);
                const h0 = e2.handled;
                e2.RS.drive.seek(100, false); e2.advance(2000);
                check('RP-2: a seek back to after a passed clear all keeps the map event from before it (zone ' + e2.l.mapEvent.active + ', phase ' + e2.l.mapEvent.phase + ', ' + (e2.handled - h0) + ' packets)',
                    e2.l.mapEvent.active === true && e2.l.mapEvent.phase === 2 && e2.handled - h0 === 100 - 53 && sig(e2.l) === e2.ref(100));
            }
        }
        /* R15-1: an Expanding Land resync's "clear all" while alive keeps the own cell ids and the cells come
         * again with the same ids (R14-1): a seek back to after it rebuilds from that checkpoint with the ids
         * taken there (CARRY), so the own cell is own again and its eat ends the life, as playing forwards;
         * a clip that starts at it plays the opcode 32 of that own cell first */
        {
            const e = driverEnv(null, { el: true });
            const list: DataView[] = [pk(64, 50), pk(240, 0x4C, 0x57, 1), pk(1, 1, 5, 5), pk(32, 1, 0, 0, 0), pk(1, 2, 9, 3)];
            for (let i = 0; i < 40; i++) list.push(pk(4, 1, i));
            const cp = list.length; list.push(pk(18), pk(1, 1, 7, 5), pk(1, 2, 9, 3));
            for (let i = 0; i < 40; i++) list.push(pk(4, 1, 100 + i));
            const eat = list.length; list.push(pk(1, 3, 20, 30), pk(3, 3, 1));
            for (let i = 0; i < 20; i++) list.push(pk(4, 2, i));
            const k = e.add('wss://r15.legendmod.ml:8080', list);
            let died = 0;
            const die0 = e.died;
            e.died = () => { died++; die0(); };
            const deaths = (): number => died;
            const own1 = (): boolean => e.l.playerCellIDs.join() === '1' && !!e.l.indexedCells[1] && e.l.indexedCells[1].isPlayerCell === true && e.l.playerCells.length === 1;
            e.start(k, 0, false);
            e.RS.drive.seek(eat, false); e.advance(2000); /* forwards past the "clear all": its starting state is taken */
            const fwd = own1() && e.l.play === true;
            const h0 = e.handled;
            e.RS.drive.seek(cp + 10, false); e.advance(2000);
            check('R15-1: a seek back to after an Expanding Land resync while alive rebuilds from it (' + (e.handled - h0) + ' packets) and keeps the own cell (ids ' + e.l.playerCellIDs.join() + ')',
                fwd && e.handled - h0 === 10 && own1() && e.l.play === true && sig(e.l) === e.ref(cp + 10));
            const d0 = deaths();
            e.RS.drive.seek(eat + 2, false); e.advance(2000);
            check('R15-1: after that seek back the own cell eaten ends the life', e.l.play === false && !e.l.playerCellIDs.length && deaths() === d0 + 1 && sig(e.l) === e.ref(eat + 2));
            const c = e.RS.drive.clip((cp + 5) * 40, (list.length - 1) * 40);
            const at = c ? c.packets.indexOf(list[cp]) : -1;
            check('R15-1: a clip that starts at the resync takes the opcode 32 of the own cell along, before it', !!c && c.packets.indexOf(list[3]) !== -1 && c.packets.indexOf(list[3]) < at);
            const k2 = e.add('clip-r15.lm', c ? c.packets : [pk(16)]);
            e.start(k2, at + 4, false);
            const clipOwn = own1() && e.l.play === true;
            const d1 = deaths();
            e.RS.drive.seek(c ? c.packets.indexOf(list[eat + 1]) + 1 : 1, false); e.advance(2000);
            check('R15-1: playing that clip the own cell is own and its eat ends the life', clipOwn && e.l.play === false && deaths() === d1 + 1);
        }
        /* RP-3: Play pressed in the menu while an Expanding Land replay shows the recorded player dead: the
         * spawn gate of onPlay (app-menu.js) leaves the replayed world and its cell updates (opcode 16) alone */
        {
            const gateSrc = cut4('            var _lmIsLegend = legendmod.serverType === "expandingland"', '            this.play();');
            const e = driverEnv(null, { el: true });
            const list: DataView[] = [pk(64, 50)];
            for (let i = 1; i <= 30; i++) list.push(pk(1, i, i, 3));
            for (let i = 0; i < 200; i++) list.push(pk(4, 1 + (i % 30), i % 200));
            const k = e.add('wss://ffa.legendmod.ml:8080', list);
            e.start(k, 0, true);
            e.advance(2000);
            const before = Object.keys(e.l.indexedCells).length;
            e.g.lmIdxFilter = (a, _key, f) => (a || []).filter(f); e.g.lmIdxClear = () => [];
            if (gateSrc) (vm.runInContext('(function () {' + gateSrc + '})', e.g) as (this: { ws: string }) => void).call({ ws: e.l.ws, _lmClearSpawnDispatch() { } }); /* what onPlay does before this.play() */
            check('RP-3: Play in an Expanding Land replay leaves the replayed world alone and opens no spawn gate',
                !!gateSrc && e.st().driving && !e.l.play && before === 30 && Object.keys(e.l.indexedCells).length === before && !e.l._spawnTransitGate);
        }
        /* the game's death handler: no session stats, personal bests or match history for a replay; a live
         * death always has its match history (no switch: an old saved recordReplays false is ignored) */
        {
            const noop = (): void => { };
            const calls: string[] = [];
            interface DeathGlobal {
                Math: Math;
                Date: DateConstructor;
                JSON: JSON;
                Object: ObjectConstructor;
                Array: ArrayConstructor;
                String: StringConstructor;
                Number: NumberConstructor;
                console: { log: () => void; warn: () => void };
                window?: DeathGlobal;
                LMEvents: { _has(): boolean; emit(): void };
                defaultmapsettings: Record<string, unknown>;
                ogario: { playerScore: number; play: boolean };
                _lmSessionStats: () => void;
                _lmPersonalBests: () => Record<string, unknown>;
                _lmMatchHistory: () => void;
                $: () => { text: () => string; val: () => string };
                __env?: Record<string, unknown>;
                _lmEvReplayOn?: boolean;
            }
            const g: DeathGlobal = {
                Math, Date, JSON, Object, Array, String, Number, console: { log: noop, warn: noop },
                LMEvents: { _has: () => false, emit: noop },
                defaultmapsettings: {},
                ogario: { playerScore: 900, play: true },
                _lmSessionStats: () => { calls.push('stats'); },
                _lmPersonalBests: () => { calls.push('best'); return {}; },
                _lmMatchHistory: () => { calls.push('history'); },
                $: () => ({ text: () => '', val: () => '' })
            };
            g.window = g;
            g.__env = new Proxy({}, { has: (_t, k) => typeof k === 'string' && !(k in g) && !(k in globalThis), get: () => noop });
            vm.createContext(g);
            const app = vm.runInContext('with (__env) { ({' + coreSrc.life! + coreSrc.death!.replace(/,\s*$/, '') + '}) }', g) as {
                _lmLifeStartAt?: number;
                _lmDeathOf?: unknown;
                onPlayerDeath(): void;
            };
            /* the feed and aim mode owner (app-input-actions.js _lmStopFeed, _lmAimEnd: #266 FX-INPUT-09, FX-INPUT-08) is not loaded here */
            Object.assign(app, { _lmLifeStartAt: Date.now() - 5000, sendPlayerDeath: noop, updateDeathLocations: noop, unlockButtons: noop, autoResp: noop, _lmStopFeed: noop, _lmAimEnd: noop });
            g._lmEvReplayOn = true;
            app.onPlayerDeath();
            const inReplay = calls.slice();
            calls.length = 0; g._lmEvReplayOn = false; app._lmDeathOf = null; g.ogario.play = true; app._lmLifeStartAt = Date.now() - 5000;
            app.onPlayerDeath();
            const liveRes = calls.slice();
            calls.length = 0; g.defaultmapsettings = { recordReplays: false, matchHistory: true }; app._lmDeathOf = null; g.ogario.play = true; app._lmLifeStartAt = Date.now() - 5000;
            app.onPlayerDeath();
            check('death in a replay: no session stats, personal best or match history (' + inReplay.join(',') + '); a live death has them (' + liveRes.join(',') + ')', !inReplay.length && liveRes.join() === 'stats,best,history');
            check('an old saved recordReplays false: a live death still has session stats, personal bests and match history: ' + calls.join(','), calls.join() === 'stats,best,history');
        }
        /* What packets do besides the world (chat lines, sounds, toasts, spawn / death / respawn
         * handling, menu, LMEvents) happens once, when they are played; seeks and steps backwards, which
         * handle packets again to rebuild the world, do none of it. The chat box then shows the lines up to
         * the position, each once. Real handlers of the game (sideSrc). */
        if (Object.values(sideSrc).every(Boolean)) {
            const story: DataView[] = [pk(64, 50), pk(1, 1, 10, 5), pk(32, 1), pk(1, 2, 20, 5), pk(99, 1)];
            for (let i = 0; i < 6; i++) story.push(pk(4, 1, 11 + i));
            story.push(pk(1, 3, 30, 2), pk(1, 6, 40, 2), pk(3, 1, 3), pk(99, 2), pk(250, 1));
            for (let i = 0; i < 6; i++) story.push(pk(4, 2, 21 + i));
            story.push(pk(2, 1));                                                  // own cell gone: death, auto-respawn
            story.push(pk(1, 4, 50, 5), pk(32, 4), pk(99, 3));                      // spawned again
            for (let i = 0; i < 8; i++) story.push(pk(4, 4, 51 + i));
            story.push(pk(3, 4, 6), pk(99, 4), pk(18), pk(1, 7, 5, 5), pk(32, 7));  // eat, clear all (a checkpoint), spawn
            for (let i = 0; i < 10; i++) story.push(pk(4, 7, 60 + i));
            story.push(pk(99, 5));
            for (let i = 0; i < 10; i++) story.push(pk(4, 7, 70 + i));
            const chatAt: Array<[number, number]> = []; story.forEach((dv, i) => { if (dv.getUint8(0) === 99) chatAt.push([i, dv.getUint8(1)]); });
            const linesTo = (pos: number): number[] => chatAt.filter((c) => c[0] < pos).map((c) => c[1]);
            const count = (h: string[], x: string): number => h.filter((y) => y === x).length;
            const e = driverEnv(null, { real: true });
            const k = e.add('wss://h.example/1', story);
            e.start(k, 0, true);
            e.advance(8000);
            const fwd = e.hooks!.slice();
            check('played forwards: chat lines, sounds, toasts, spawn, death, respawn and events happen once each (' + fwd.join(' ') + ')',
                e.st().pos === story.length && JSON.stringify(e.chatLines!()) === JSON.stringify(linesTo(story.length)) &&
                count(fwd, 'sound') === 5 && count(fwd, 'ev:chat') === 5 && count(fwd, 'toast') === 1 &&
                count(fwd, 'spawn') === 2 && count(fwd, 'ev:spawn') === 2 && count(fwd, 'death') === 1 && count(fwd, 'ev:death') === 1 && count(fwd, 'respawn') === 1);
            e.hooks!.length = 0;
            e.costMs = 3;
            const bad: string[] = [];
            let steps = 0;
            const holdBad: string[] = [];
            let sliced = 0;
            let lastPos = e.st().pos;
            const watch = (): void => {
                const s = e.st();
                const hold = e.g._lmReplayHoldUntil || 0;
                if (s.seeking) { sliced++; if (!(hold > e.now())) holdBad.push('none at ' + s.pos); return; }
                if (hold) holdBad.push('left at ' + s.pos);
                if (s.pos === lastPos) return;
                lastPos = s.pos; steps++;
                if (JSON.stringify(e.chatLines!()) !== JSON.stringify(linesTo(s.pos))) bad.push(s.pos + ':' + e.chatLines!().join('.'));
            };
            e.RS.drive.play(-1);
            e.advance(30000, watch);
            const seeks = [40, 9, story.length, 22, 31, 3, 45];
            seeks.forEach((p) => { e.RS.drive.seek(p, false); e.advance(2000, watch); if (JSON.stringify(e.chatLines!()) !== JSON.stringify(linesTo(p))) bad.push('seek ' + p + ':' + e.chatLines!().join('.')); });
            e.RS.drive.step(-1); e.advance(2000, watch);
            if (JSON.stringify(e.chatLines!()) !== JSON.stringify(linesTo(44))) bad.push('step 44:' + e.chatLines!().join('.'));
            e.RS.drive.seek(30, false); e.advance(30, watch);
            const midPos = e.st().pos;
            const midSeeking = e.st().seeking;
            e.RS.drive.seek(35, false); e.advance(3000, watch);
            if (!midSeeking || JSON.stringify(e.chatLines!()) !== JSON.stringify(linesTo(35))) bad.push('seek during seek (' + midPos + ') 35:' + e.chatLines!().join('.'));
            const hist = e.g.application.chatHistory!.map((h) => +(/line (\d+)/.exec(h.message) || [0, -1])[1]);
            check('backwards (' + steps + ' steps) and ' + (seeks.length + 2) + ' seeks: the chat box shows the lines up to the position, each once' + (bad.length ? ' (wrong: ' + bad.slice(0, 4).join(' ') + ')' : ''),
                steps > 10 && !bad.length && JSON.stringify(hist) === JSON.stringify(linesTo(35)));
            check('backwards and seeks: no chat sound, toast, spawn / death / respawn handling, menu or event (' + e.hooks!.slice(0, 8).join(' ') + ')', !e.hooks!.length);
            check('rebuilds in slices hold the last frame (' + sliced + ' slices) and only while they run' + (holdBad.length ? ' (' + holdBad.slice(0, 4).join(', ') + ')' : ''), sliced > 5 && !holdBad.length);
            {
                const stallBad: number[] = [];
                let stallSeen = 0;
                const cost0 = e.costMs;
                e.costMs = 7;
                e.stallMs = 2500;
                e.stalled = () => { const s = e.st(); if (!s.seeking) return; stallSeen++; if (!((e.g._lmReplayHoldUntil || 0) > e.now())) stallBad.push(s.pos); };
                e.RS.drive.seek(story.length, false); e.advance(200000);
                e.RS.drive.seek(40, false); e.advance(200000);
                e.stallMs = 0; e.stalled = null; e.costMs = cost0;
                check('a rebuild on a busy page keeps the frame held between its slices (' + stallSeen + ' stalls' + (stallBad.length ? ', not held at ' + stallBad.slice(0, 4).join(' ') : '') + ')',
                    stallSeen > 2 && !stallBad.length && e.st().pos === 40 && !e.g._lmReplayHoldUntil);
            }
            e.costMs = 0;
            e.RS.drive.seek(2, false); e.advance(500);
            e.hooks!.length = 0;
            e.RS.drive.play(1);
            e.advance(8000);
            const again = e.hooks!.slice();
            check('played forwards again after going back: chat lines, sounds, toast, spawn, death, respawn happen again, once (' + again.join(' ') + ')',
                e.st().pos === story.length && JSON.stringify(e.chatLines!()) === JSON.stringify(linesTo(story.length)) &&
                count(again, 'sound') === 5 && count(again, 'toast') === 1 && count(again, 'spawn') === 2 && count(again, 'death') === 1 && count(again, 'respawn') === 1);
            const lastChat = chatAt[chatAt.length - 1][0];
            e.RS.drive.seek(lastChat, false); e.advance(500);
            e.hooks!.length = 0;
            e.RS.drive.step(1); e.advance(100);
            check('a step forwards onto a chat packet plays it: its line once, with its sound (' + e.hooks!.join(' ') + ')', JSON.stringify(e.chatLines!()) === JSON.stringify(linesTo(lastChat + 1)) && count(e.hooks!, 'sound') === 1);
            {
                /* stopped, then played again on the same replay socket: a new session (_lmRpSess), whose
                 * lines come once; the lines of the session before go (they stayed above the new ones) */
                const sess0 = +(e.g._lmRpSess || 0);
                e.RS.close(); e.advance(100);
                e.RS.drive.seek(5, false); e.advance(2000);
                check('a restart on the same replay socket: the chat shows the new session\'s lines up to the position, none of the session before (' + e.chatLines!().join('.') + ')',
                    e.st().driving && +(e.g._lmRpSess || 0) === sess0 + 1 && JSON.stringify(e.chatLines!()) === JSON.stringify(linesTo(5)));
            }
            {
                /* the game loop (drawRender.render and its scheduler, real code) in a page whose
                 * requestAnimationFrame queues one callback (handle 0 on purpose: the pending flag counts) */
                interface LoopDr {
                    renderFrame(): void; countFps(): void; render(ts?: number): void; _lmScheduleFrame(): void;
                    _lmRafPending?: boolean; _lmFinishRenderTiming(t?: number): void;
                    _lmFrameDue(ts: number): boolean; _lmFpsCap?: number; _lmNextDrawAt?: number | null;
                    fps?: number; renderedFrames?: number; fpsLastRequest?: number | null; renderingDelay?: number;
                    _lmFrameOutcome?: string; _lastRenderErrorMsg?: string; _lmPixi?: { frames?: number; prepareErr?: number; lost?: boolean } | null;
                    _lmPixiPresent(): boolean; _lmPixiFail(e: unknown): void;
                    _lmPracticeOverlayFrame?: (() => void) | null; _lmReplayOverlayFrame?: (() => void) | null;
                }
                const loopEnv = () => {
                    const L = { clock: 5000, frames: 0, rafs: 0, warns: 0, q: [] as Array<(ts: number) => void>, log: [] as string[] };
                    const dms: { fpsLimit?: number } = {};
                    const g2: Record<string, unknown> = {
                        Math, Date, JSON, Object, Array, String, Number, Error, isFinite, console: { log() { }, warn() { L.warns++; }, error() { } },
                        performance: { now: () => L.clock },
                        requestAnimationFrame: (cb: (ts: number) => void) => { L.q.push(cb); L.rafs++; return 0; },
                        defaultmapsettings: dms, application: {},
                        document: { getElementById: () => null, hidden: false },
                        /* the shared net tick (spect/net-tick.js), which render() asks at each frame start
                         * (#136 LAT-01): no slot is due here */
                        lmNetTick: { due: () => false }
                    };
                    g2['window'] = g2;
                    g2['__env'] = new Proxy({}, { has: (_t, k2) => typeof k2 === 'string' && !(k2 in g2) && !(k2 in globalThis), get: (tgt, k2) => (typeof k2 === 'string' && k2 in tgt ? Reflect.get(tgt, k2) : () => { }) });
                    vm.createContext(g2);
                    const dr = g2['drawRender'] = vm.runInContext('with (__env) { ({' + sideSrc.fps! + sideSrc.render!.replace(/,\s*$/, '') + '}) }', g2) as LoopDr;
                    dr.renderFrame = () => { L.frames++; L.log.push('frame'); };
                    dr._lmFinishRenderTiming = () => { };
                    /* fire the pending frame at the clock (or at ts) */
                    const fire = (ts?: number): void => { const cb = L.q.shift(); if (cb) cb(ts === undefined ? L.clock : ts); };
                    return { L, g2, dr, fire, dms };
                };
                {
                    const { L, g2, dr, fire } = loopEnv();
                    let paints = 0;
                    dr._lmReplayOverlayFrame = () => { paints++; };
                    dr._lmScheduleFrame();
                    fire();
                    const f1 = L.frames;
                    g2['_lmReplayHoldUntil'] = L.clock + 1000;
                    fire(); L.clock += 500; fire();
                    const f2 = L.frames;
                    L.clock += 600; fire();
                    const f3 = L.frames;
                    g2['_lmReplayHoldUntil'] = 0; fire();
                    dr.render();
                    check('renderer: no frame (nor overlay) drawn while a rebuild holds it (' + [f1, f2, f3, L.frames, paints, L.rafs].join(',') + '), drawn again when its time is up or it ends, the next frame always asked for, once',
                        f1 === 1 && f2 === 1 && f3 === 2 && L.frames === 3 && paints === 3 && L.rafs === 6 && L.q.length === 1 && dr._lmRafPending === true);
                }
                {
                    /* every way out of a frame asks for exactly one next frame; a direct or reentrant
                     * render() while a frame is pending or running starts no second chain */
                    const { L, g2, dr, fire } = loopEnv();
                    const bad: string[] = [];
                    dr._lmScheduleFrame(); dr._lmScheduleFrame();
                    if (L.q.length !== 1) bad.push('double schedule');
                    const step = (name: string): void => {
                        const r0 = L.rafs;
                        fire();
                        if (L.rafs !== r0 + 1 || L.q.length !== 1 || dr._lmRafPending !== true) bad.push(name + ' ' + (L.rafs - r0) + '/' + L.q.length);
                    };
                    step('drawn');
                    const f0 = L.frames, r0 = L.rafs;
                    dr.render(0);
                    if (L.frames !== f0 || L.rafs !== r0) bad.push('direct render while pending');
                    dr.renderFrame = () => { L.frames++; dr.render(0); };
                    step('reentrant');
                    if (L.frames !== f0 + 1) bad.push('reentrant frames ' + (L.frames - f0));
                    dr.renderFrame = () => { L.frames++; throw new Error('frame'); };
                    step('renderFrame throws');
                    dr.renderFrame = () => { L.frames++; };
                    g2['lmPlayGate'] = () => { throw new Error('gate'); };
                    step('lmPlayGate throws');
                    delete g2['lmPlayGate'];
                    step('drawn again');
                    check('game loop: one frame pending at a time; direct / reentrant render() dropped; one next frame after a frame, a throwing frame and a throwing play gate' + (bad.length ? ' (' + bad.join(', ') + ')' : ''), !bad.length);
                }
                {
                    /* one outcome per drawn frame (D-14): only P.frames moving is a submitted frame;
                     * failed frames are not counted, a throwing profiler does not fail a frame; the
                     * phone look and the after-frame hook wrap drawn and failed frames only */
                    const { L, g2, dr, fire, dms } = loopEnv();
                    const P: { frames: number; prepareErr: number; lost: boolean } = { frames: 0, prepareErr: 0, lost: false };
                    let present: () => boolean = () => { P.frames++; return true; }, profThrow = false, fails = 0;
                    dr._lmPixi = P;
                    dr._lmPixiPresent = () => { L.log.push('present'); return present(); };
                    dr._lmPixiFail = () => { fails++; };
                    dr._lmFinishRenderTiming = () => { L.log.push('rec'); if (profThrow) throw new Error('profiler'); };
                    g2['_lmPhoneVis'] = (on: boolean) => { L.log.push(on ? 'pv+' : 'pv-'); };
                    g2['_lmAfterFrame'] = () => { L.log.push('after'); };
                    dr._lmScheduleFrame();
                    const out: string[] = [];
                    const frame = (name: string): void => {
                        const c0 = dr.renderedFrames || 0, r0 = L.rafs;
                        L.log.length = 0;
                        fire();
                        out.push(name + ':' + dr._lmFrameOutcome + ':' + ((dr.renderedFrames || 0) - c0) + ':' + (L.rafs - r0) + ':' + L.log.join('.'));
                    };
                    frame('gpu');
                    present = () => true; frame('still');
                    present = () => false; frame('false');
                    present = () => { throw new Error('present'); }; frame('throw');
                    present = () => { P.frames++; return true; };
                    const r0 = dr.renderFrame;
                    dr.renderFrame = () => { L.log.push('frame'); throw new Error('prepare'); }; frame('prep');
                    dr.renderFrame = r0;
                    const prepErr = P.prepareErr;
                    const msg0 = dr._lastRenderErrorMsg;
                    profThrow = true; frame('prof'); profThrow = false;
                    const msgSame = dr._lastRenderErrorMsg === msg0;
                    dr._lmPixi = null; frame('canvas');
                    dr._lmPixi = P;
                    g2['_lmReplayHoldUntil'] = L.clock + 50; frame('held'); g2['_lmReplayHoldUntil'] = 0;
                    dms.fpsLimit = 30; L.clock += 100; frame('due'); L.clock += 5; frame('capped'); dms.fpsLimit = 0;
                    const want = ['gpu:submitted:1:1:pv+.frame.present.rec.after.pv-', 'still:canvas:1:1:pv+.frame.present.rec.after.pv-',
                        'false:failed:0:1:pv+.frame.present.after.pv-', 'throw:failed:0:1:pv+.frame.present.after.pv-',
                        'prep:failed:0:1:pv+.frame.after.pv-', 'prof:submitted:1:1:pv+.frame.present.rec.after.pv-',
                        'canvas:canvas:1:1:pv+.frame.rec.after.pv-', 'held:canvas:0:1:', 'due:submitted:1:1:pv+.frame.present.rec.after.pv-', 'capped:submitted:0:1:'];
                    check('frame outcomes: submitted only when P.frames moved, canvas, failed; failed frames not counted; a throwing profiler keeps the frame; held / capped refreshes write nothing (' + out.join(' ') + ')',
                        out.join('|') === want.join('|') && fails === 1 && prepErr === 1 && P.prepareErr === 0 && msgSame);
                    /* the Practice and Replay overlays are painted in the frame, before the present
                     * (Practice first), not on failed frames; a throwing painter fails nothing else
                     * and warns once until it works again */
                    let prThrow = true;
                    dr._lmPracticeOverlayFrame = () => { L.log.push('pr'); if (prThrow) throw new Error('practice'); };
                    dr._lmReplayOverlayFrame = () => { L.log.push('rs'); };
                    out.length = 0;
                    const fails0 = fails;
                    frame('a'); frame('b'); frame('c');
                    const warns3 = L.warns;
                    prThrow = false; frame('ok');
                    prThrow = true; frame('again');
                    dr.renderFrame = () => { L.log.push('frame'); throw new Error('prepare'); }; frame('failed');
                    dr.renderFrame = r0;
                    dr._lmPracticeOverlayFrame = null; dr._lmReplayOverlayFrame = null; frame('none');
                    const drawn = ':submitted:1:1:pv+.frame.pr.rs.present.rec.after.pv-';
                    check('overlays in the frame: Practice, Replay, then the present; a throwing painter keeps the frame and the other painter, warned once per failure streak (' + warns3 + ',' + L.warns + '); none on a frame whose preparation failed (' + out.join(' ') + ')',
                        out.join('|') === ['a', 'b', 'c', 'ok', 'again'].map((n) => n + drawn).join('|') + '|failed:failed:0:1:pv+.frame.after.pv-|none:submitted:1:1:pv+.frame.present.rec.after.pv-' &&
                        warns3 === 1 && L.warns === 2 && P.prepareErr === 0 && fails === fails0);
                }
                {
                    /* 115 P07: the role timing's hooks in the frame (a recording clientProfiler.net): one
                     * rafIn and one rafOut a callback (held or capped: skipped), rafSubmit on a submitted
                     * (with its present's end) or Canvas frame only, rafFail on a failed one (#225 PROF-09), pixiSubmit only around a present,
                     * overlay only when a painter ran, afterFrame only with the hook; the frame's own steps unchanged */
                    const { L, g2, dr, fire, dms } = loopEnv();
                    const P = { frames: 0, prepareErr: 0, lost: false }, calls: string[] = [], out: string[] = [];
                    let present: () => boolean = () => { P.frames++; return true; };
                    Object.assign(dr, { _lmPixi: P, _lmPixiPresent: () => { L.log.push('present'); return present(); }, _lmPixiFail: () => { }, _lmFinishRenderTiming: () => { L.log.push('rec'); } });
                    g2['clientProfiler'] = { netOn: true, net: { rafIn: () => { calls.push('in'); return L.clock; }, rafOut: (_t: number, sk: boolean) => { calls.push(sk ? 'skip' : 'out'); },
                        rafSubmit: (_ts: number, tB: number) => { calls.push(tB >= 0 ? 'sub+' : 'sub'); }, rafFail: () => { calls.push('fail'); }, span: (k: number) => { calls.push(['ov', 'px', 'af'][k]); } } };
                    dr._lmScheduleFrame();
                    const frame = (name: string): void => { calls.length = 0; L.log.length = 0; fire(); out.push(name + ':' + calls.join('.') + ':' + L.log.join('.')); };
                    frame('gpu');
                    dr._lmPixi = null; frame('canvas'); dr._lmPixi = P;
                    present = () => false; frame('failed'); present = () => { P.frames++; return true; };
                    g2['_lmAfterFrame'] = () => { L.log.push('after'); }; dr._lmReplayOverlayFrame = () => { L.log.push('rs'); }; frame('hooks');
                    g2['_lmReplayHoldUntil'] = L.clock + 50; frame('held'); g2['_lmReplayHoldUntil'] = 0;
                    dms.fpsLimit = 30; L.clock += 100; frame('due'); L.clock += 5; frame('capped'); dms.fpsLimit = 0;
                    const want = ['gpu:in.px.sub+.out:frame.present.rec', 'canvas:in.sub.out:frame.rec', 'failed:in.px.fail.out:frame.present', 'hooks:in.ov.px.sub+.af.out:frame.rs.present.rec.after',
                        'held:in.skip:', 'due:in.ov.px.sub+.af.out:frame.rs.present.rec.after', 'capped:in.skip:'];
                    check('role timing hooks: rafIn / rafOut once a callback, skips counted, rafSubmit on submitted and Canvas frames, pixiSubmit / overlay / afterFrame only when they ran (' + out.join(' ') + ')',
                        out.join('|') === want.join('|'));
                }
                {
                    /* countFps: frames shown per second, normalised by the window's real length */
                    const g3: Record<string, unknown> = { performance: { now: () => t } };
                    let t = 0;
                    vm.createContext(g3);
                    const c = vm.runInContext('({' + sideSrc.fps!.replace(/\/\/[^\n]*\n/g, '\n').replace(/,\s*$/, '') + '})', g3) as { countFps(): void; fps?: number; renderingDelay?: number; fpsLastRequest?: number | null };
                    const at = (times: number[]): number | undefined => { for (const x of times) { t = x; c.countFps(); } return c.fps; };
                    const r: Array<number | undefined> = [];
                    c.renderingDelay = 7;
                    r.push(at([...Array.from({ length: 50 }, (_, i) => 1000 + i * 20), 2000]), c.renderingDelay);
                    c.fpsLastRequest = null;
                    r.push(at([...Array.from({ length: 20 }, (_, i) => 10100 + i * 50), 11600]));
                    c.fpsLastRequest = null;
                    r.push(at([...Array.from({ length: 28 }, (_, i) => 20000 + i * 50), 21400]));
                    r.push(at([500, 900, 1400]));
                    check('countFps: 50 frames in a second 50 (renderingDelay 0), 20 frames in a late 1.5 s window 13, 28 in 1.4 s 20; a clock going back starts a new window (' + r.join(',') + ')',
                        r.join() === '50,0,13,20,20');
                }
                {
                    /* the FPS limit (D-01) on the requestAnimationFrame time: the rate at a few refresh
                     * rates (fake clock, +-0.3 ms jitter), then its exact sequences */
                    const { L, g2, dr, fire, dms } = loopEnv();
                    dr._lmScheduleFrame();
                    /* one tick at time t: drawn or not (a skipped tick still asks for the next frame) */
                    const tick = (t: number): boolean => { const f0 = L.frames, r0 = L.rafs; L.clock = t; fire(t); if (L.rafs !== r0 + 1) rates.push('no next frame at ' + t); return L.frames > f0; };
                    const rates: string[] = [];
                    for (const [hz, cap] of [[60, 0], [60, 30], [144, 60], [240, 144]]) {
                        dms.fpsLimit = cap;
                        const t0 = L.clock + 1000, f0 = L.frames;
                        for (let i = 0; i < hz * 2; i++) tick(t0 + i * 1000 / hz + ((i * 7) % 7 - 3) / 10);
                        const want = Math.min(hz, cap || hz) * 2, got = L.frames - f0;
                        if (Math.abs(got - want) > 1) rates.push(hz + ' Hz cap ' + cap + ': ' + got + ' of ' + want);
                    }
                    const seq: string[] = [];
                    const T = L.clock + 1000;
                    dms.fpsLimit = 60;
                    seq.push('cap ' + [tick(T), tick(T + 8), (dms.fpsLimit = 30, tick(T + 9))].join());
                    seq.push('back ' + [tick(T + 50), tick(T + 20)].join());
                    seq.push('gap ' + [tick(T + 320), tick(T + 328), tick(T + 354)].join());
                    seq.push('vis ' + [tick(T + 400), tick(T + 405), (dr._lmNextDrawAt = null, tick(T + 406))].join());
                    seq.push('hold ' + [tick(T + 440), (g2['_lmReplayHoldUntil'] = T + 455, tick(T + 450))].join());
                    g2['_lmReplayHoldUntil'] = 0;
                    seq.push(String(tick(T + 456)));
                    dms.fpsLimit = 0;
                    seq.push('off ' + [tick(T + 457), dr._lmFpsCap, dr._lmNextDrawAt].join());
                    dms.fpsLimit = 60; dr._lmNextDrawAt = null; L.clock = 9000;
                    seq.push('nan ' + [dr._lmFrameDue(NaN), Math.abs((dr._lmNextDrawAt || 0) - 9000 - 1000 / 60) < 1e-6].join());
                    const want = 'cap true,false,true|back true,true|gap true,false,true|vis true,false,true|hold true,false|true|off true,0,|nan true,true';
                    check('FPS limit: the rate at 60 / 144 / 240 Hz (' + (rates.join(', ') || 'ok') + '); a new cap, time going back, a long gap (no catch-up), a cleared deadline and a hold draw at once (' + seq.join('|') + ')',
                        !rates.length && seq.join('|') === want);
                }
            }
        }
        {
            const dlEnv = (dl: DlLookEntry[] | null, withApi: boolean) => {
                const e = driverEnv();
                const calls: Array<DlLookEntry | null> = [];
                const ends: boolean[] = [];
                const k = e.add('wss://dl.example/' + (dl ? 1 : 0), small);
                e.g.RecordedProtocol![k]._lmSide!.t = small.map((_, i) => i * 60000);
                if (dl) e.g.RecordedProtocol![k]._lmSide!.dl = dl;
                const api = {
                    _lm: 1,
                    replayLook(o: DlLookEntry | null, off?: boolean) {
                        calls.push(o ? Object.assign({}, o) : null);
                        if (!o) ends.push(off === true);
                        return true;
                    }
                };
                if (withApi) e.g.LMDyingLight = api;
                return { e, k, calls, ends, api, last: () => calls[calls.length - 1] };
            };
            const dl: DlLookEntry[] = [{ t: 0, on: 1, i: 'nightmare', cy: 1, ck: 100000 }, { t: 360000, on: 0 }, { t: 480000, on: 1, i: 'competitive', cy: 0, ck: 5000, ps: 1 }];
            {
                const { e, k, calls, last } = dlEnv(dl, true);
                e.start(k, 2, false);
                check('DL replay: on at the take-over with the recorded look at the position (' + JSON.stringify(last()) + ')',
                    calls.length >= 1 && JSON.stringify(last()) === JSON.stringify({ on: 1, i: 'nightmare', cy: 1, ck: 160000 }));
                e.RS.drive.seek(5, false); e.advance(100);
                const fwd = last();
                e.RS.drive.seek(1, false); e.advance(100);
                const bck = last();
                check('DL replay: a seek moves the recorded clock with it, forwards and back', !!fwd && fwd.ck === 340000 && !!bck && bck.ck === 100000 && bck.i === 'nightmare');
                e.RS.drive.seek(8, false); e.advance(100);
                check('DL replay: where the recording turned the theme off the normal look comes back', last() === null);
                e.RS.drive.seek(10, false); e.advance(100);
                check('DL replay: turned on again later, with that entry\'s look (clock standing still)', JSON.stringify(last()) === JSON.stringify({ on: 1, i: 'competitive', cy: 0, ck: 5000 }));
                const n = calls.length;
                e.RS.drive.pause(); e.advance(5000);
                check('DL replay: nothing asked while paused', calls.length === n);
                e.RS.close(); e.advance(100);
                check('DL replay: closing the Studio gives the normal look back, once', last() === null && calls.length === n + 1 && !e.st().driving);
                e.advance(3000);
                check('DL replay: nothing asked after the end', calls.length === n + 1);
            }
            {
                const { e, k, ends } = dlEnv(dl, true);
                e.start(k, 2, false);
                e.RS.drive.seek(8, false); e.advance(100);
                e.RS.drive.seek(1, false); e.advance(100);
                e.RS.drive.seek(7, false); e.advance(100);
                check('DL replay: an off point is only an off point (' + ends.join() + ')', ends.length === 2 && ends.every(Boolean));
                e.RS.close(); e.advance(100);
                check('DL replay: closing at an off point still ends the session, once (' + ends.join() + ')', ends.length === 3 && ends[2] === false && !e.st().driving);
            }
            {
                const { e, k, calls, last } = dlEnv(dl, true);
                e.start(k, 0, true);
                e.advance(130000);
                const playing = calls.filter((c): c is DlLookEntry => !!c && c.i === 'nightmare');
                check('DL replay: playing gives the clock again as the position moves (' + playing.map((c) => c.ck).join(',') + ')',
                    playing.length >= 2 && playing.every((c, i) => !i || c.ck! >= playing[i - 1].ck!) && playing[playing.length - 1].ck! > 100000);
                e.connect('wss://live.example:443'); e.advance(100);
                check('DL replay: a live server joined ends the look', last() === null && !e.st().driving);
            }
            {
                const a = dlEnv(dl, true);
                const e = a.e;
                a.e.start(a.k, 2, false);
                const k2 = e.add('wss://dl.example/normal', small);
                e.start(k2, 3, false);
                e.RS.drive.play(1); e.advance(2000); e.RS.drive.seek(1, false); e.advance(100);
                check('DL replay then a normal one: the look ends at the switch and is not asked again', a.last() === null && a.calls.filter((c) => c === null).length === 1 && e.st().key === k2);
            }
            {
                const { e, k, calls } = dlEnv(null, true);
                e.start(k, 0, true); e.advance(3000); e.RS.drive.seek(2, false); e.advance(100); e.RS.close(); e.advance(100);
                check('normal replay: the Dying Light look is never asked for or ended', calls.length === 0);
            }
            {
                const { e, k, calls, api } = dlEnv(dl, false);
                let loads = 0;
                e.g.lmDyingLightScript = () => ({ then(ok) { loads++; e.g.LMDyingLight = api; ok(api); } });
                e.start(k, 2, false);
                check('DL replay without the script: loaded once, then the look', loads === 1 && calls.length === 1 && calls[0]!.ck === 160000);
                const f = dlEnv(dl, false);
                let tries = 0;
                f.e.g.lmDyingLightScript = () => ({ then(_ok, bad) { tries++; if (bad) bad(new Error('x')); } });
                f.e.start(f.k, 2, false);
                f.e.RS.drive.play(1); f.e.advance(5000);
                check('DL replay whose script fails: tried once in the session, the replay plays on', tries === 1 && f.calls.length === 0 && f.e.st().driving);
            }
        }
    }
}

/* the instant replay and the replay hotkeys are removed: a key a player had on one is free again
 * (lmRenameOldHotkeys, run by loadHotkeys); other hotkeys keep their keys */
{
    const v4 = _lmReadSource(_lmResolvePath('ogario/' + ('ogario.v4.js')));
    const a = v4.indexOf('function lmRenameOldHotkeys(map) {');
    const b = v4.indexOf('\n}', a);
    const hk = { '81': 'hk-instantReplay', '': 'hk-instantReplay', '87': 'hk-replayStudio', '88': 'hk-replayPause', '89': 'hk-replayFwd', '90': 'hk-serverPrev', '91': 'hk-serverNext', '70': 'hk-feed' };
    let changed = false;
    if (a > 0 && b > a) changed = vm.runInNewContext(v4.slice(a, b + 2) + '\nlmRenameOldHotkeys(hotkeys);', { hotkeys: hk }) as boolean;
    check('instant replay, replay and Previous / Next server hotkeys: their saved keys are freed, the feed key stays', changed === true && same(hk, { '70': 'hk-feed' }));
}
/* "Back to game" joins the last real server of this session, kept in memory only: the stored
 * 10-server list of the removed previous-server hotkey is dropped at start, replays and private
 * room tickets are never the server to go back to */
{
    const v4 = _lmReadSource(_lmResolvePath('ogario/' + ('ogario.v4.js')));
    const a = v4.indexOf('var _lmLastServer = null;');
    const b = v4.indexOf('/* on a private room connection', a);
    const store: Record<string, string> = { lmServerHistory: '[{"ws":"wss://old"}]' };
    const joined: string[] = [];
    const toasts: string[] = [];
    interface PrevSrvCtx {
        String: StringConstructor;
        JSON: JSON;
        window: PrevSrvCtx | Record<string, unknown>;
        localStorage: { removeItem(k: string): void; setItem(k: string, v: string): void; getItem(k: string): string | null };
        $: () => { val(): string; filter(): { length: number } };
        toastr: { info(t: string): void };
        _lmTH: (k: string, d: string) => string;
        _lmIsRoomUrl: (u: string) => boolean;
        application?: { gameServerJoin(ws: string): void };
        legendmod?: { ws: string };
        _lmLastServerSet?: (ws: string) => void;
        _lmJoinPrevServer?: () => boolean;
    }
    const c: PrevSrvCtx = {
        String, JSON, window: {},
        localStorage: { removeItem(k) { delete store[k]; }, setItem(k, v) { store[k] = v; }, getItem(k) { return store[k] || null; } },
        $: () => ({ val() { return ':ffa'; }, filter() { return { length: 1 }; } }),
        toastr: { info(t2) { toasts.push(t2); } },
        _lmTH: (_k, d2) => d2,
        _lmIsRoomUrl: (u) => u.indexOf('/el-room/') !== -1
    };
    c.window = c; c.application = { gameServerJoin(ws) { joined.push(ws); } };
    vm.createContext(c);
    if (a > 0 && b > a) vm.runInContext(v4.slice(a, b), c);
    check('back to game: the old stored server list is removed', a > 0 && !('lmServerHistory' in store));
    c.legendmod = { ws: 'wss://live-arena-x.agar.io' };
    c._lmLastServerSet!('wss://live-arena-x.agar.io');
    c._lmLastServerSet!('wss://imsolo.pro.replay');
    c._lmLastServerSet!('wss://api.legendmod.ml/el-room/ABCDEF?t=x');
    check('back to game: nothing while still on that server', c._lmJoinPrevServer!() === false && joined.length === 0 && toasts.length === 1);
    c.legendmod.ws = 'wss://imsolo.pro.replay';
    check('back to game: from a replay joins the last real server, nothing is stored', c._lmJoinPrevServer!() === true && joined[0] === 'wss://live-arena-x.agar.io' && Object.keys(store).length === 0);
}
/* the Studio with its page (fakedom) and a small IndexedDB: what Save, Export and a clip keep, and
 * the library copies ?replay= links make */
{
    const { makeEnv } = fakedom;
    /* two object stores keyed by id, answered a moment later as the browser does */
    const fakeIDB = () => {
        const stores: Record<string, Map<string, { id: string; [k: string]: unknown }>> = { meta: new Map(), data: new Map() };
        let busy = 0;
        const later = (f: () => void) => { busy++; setTimeout(() => { try { f(); } finally { busy--; } }, 0); };
        const db = {
            objectStoreNames: { contains: (n: string) => n in stores }, createObjectStore() { }, close() { },
            transaction() {
                const tx: { oncomplete?: () => void; objectStore?: (n: string) => Record<string, unknown> } = {};
                let n = 0;
                const done = (): void => { later(() => { if (!--n && tx.oncomplete) tx.oncomplete(); }); };
                const ask = (f: () => unknown) => {
                    n++;
                    const r: { result?: unknown; onsuccess?: (e: { target: unknown }) => void } = {};
                    later(() => { r.result = f(); if (r.onsuccess) r.onsuccess({ target: r }); done(); });
                    return r;
                };
                tx.objectStore = (name: string) => ({
                    put: (v: { id: string }) => ask(() => { stores[name].set(v.id, v); }),
                    get: (id: string) => ask(() => stores[name].get(id)),
                    getKey: (id: string) => ask(() => (stores[name].has(id) ? id : undefined)),
                    getAll: () => ask(() => [...stores[name].values()]),
                    delete: (id: string) => ask(() => { stores[name].delete(id); })
                });
                return tx;
            }
        };
        return {
            stores,
            /* requests the fake has not answered yet */
            busy: () => busy,
            open() {
                const rq: { result?: typeof db; onupgradeneeded?: () => void; onsuccess?: () => void } = {};
                later(() => { rq.result = db; if (rq.onupgradeneeded) rq.onupgradeneeded(); if (rq.onsuccess) rq.onsuccess(); });
                return rq;
            }
        };
    };
    interface StudioExtra {
        RecordedProtocol?: Record<string, DataView[] & { _lm?: Record<string, unknown> }>;
        RecordedArenasSpecifications?: Record<string, unknown[]>;
        RecordedProtocolArenas?: string[];
        temporaryRecordedProtocol?: string;
        _lmRecLive?: boolean;
        _lmRecM?: () => unknown;
        application?: { customSkinsMap: Record<string, string> };
        location?: { href: string };
        fetch?: () => Promise<unknown>;
        toastr?: Record<string, (m: string) => void>;
    }
    const studio = (extra?: StudioExtra, noUi?: boolean) => {
        const files: string[] = [];
        const envBase: Record<string, unknown> = {
            toastr: { info() { }, success() { }, warning() { }, error() { } }, navigator: {}, performance: { now: () => Date.now() }, indexedDB: fakeIDB(),
            location: { href: 'https://www.legendmod.ml/play.html' }, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() { }, AbortController, TextDecoder,
            RecordedProtocol: {}, RecordedArenasSpecifications: {}, RecordedProtocolArenas: [], confirm: () => true,
            URL: class extends URL { static override createObjectURL() { return 'blob:x'; } static override revokeObjectURL() { } },
            Blob: class { constructor(parts: unknown[]) { files.push(parts.join('')); } }
        };
        const e = makeEnv({}, Object.assign(envBase, extra));
        i18n(e.ctx as unknown as Parameters<typeof i18n>[0]);
        const ce = e.doc.createElement;
        e.doc.createElement = (t2) => { const n = ce(t2); n['click'] = n['click'] || (() => { }); n['remove'] = n['remove'] || (() => { }); return n; };
        for (const p of ['ogario/modules/utils/_namespace.js', 'ogario/modules/utils/html-escape.js', 'ogario/modules/theme/ui-kit.js']) e.run(_lmReadSource(_lmResolvePath(p)));
        e.run(_lmReadSource(process.argv[2] || _lmResolvePath('ogario/modules/' + ('replaystudio.js'))));
        /* its window, which the feature loader loads right after it (ARCH-A19) */
        if (!noUi) e.run(_lmReadSource(_lmResolvePath('ogario/modules/replaystudio/replaystudio-ui.js')));
        const RS = e.ctx['LMReplayStudio'] as RsApi;
        const press = (label: string): boolean => {
            interface WalkEl { tagName?: string; textContent?: string; children?: WalkEl[]; _ls?: Record<string, Array<(ev: unknown) => void>> }
            const all: WalkEl[] = [];
            (function walk(n: WalkEl): void { (n.children || []).forEach((c2) => { all.push(c2); walk(c2); }); })(e.doc.body);
            const lmT = e.ctx['lmT'] as (k: string) => string;
            const b = all.find((n) => n.tagName === 'BUTTON' && n.textContent === lmT('modules.replaystudio.' + label));
            (b && b._ls && b._ls['click'] || []).forEach((f) => f({ preventDefault() { }, stopPropagation() { } }));
            return !!b;
        };
        return { e, RS, files, press };
    };
    const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
    /* the fake IndexedDB answers over several timer hops, so a fixed wait is too short on a busy machine: wait for the state itself */
    const waitFor = async (cond: () => unknown, max = 5000): Promise<void> => { const t = Date.now(); while (!cond() && Date.now() - t < max) await wait(5); };
    /* RP-1: the game being recorded has no skins slot yet (flushSkinsMap adds it at the next server
     * change): Save, Export and a clip of it take its custom skins along, its game info stays as it is */
    {
        const key = 'wss://live.example:8080';
        const rec = [] as unknown as DataView[] & { _lm?: Record<string, unknown> };
        for (let i = 0; i < 40; i++) rec.push(new DataView(new Uint8Array([16, i]).buffer));
        rec._lm = { v: 1, t0: Date.now(), ct: 0, st: 0, t: rec.map((_, i) => i * 40), s: [], e: [], c: [] };
        const skins = { friend: 'https://i.imgur.com/friend.png' };
        const s = studio({
            RecordedProtocol: { [key]: rec }, RecordedArenasSpecifications: { [key]: [1700000000000, ':ffa', 'EU', 'me'] }, RecordedProtocolArenas: [key],
            temporaryRecordedProtocol: key, _lmRecLive: true, application: { customSkinsMap: skins }
        });
        s.RS.run('open', key);
        const has = (sp: unknown): boolean => Array.isArray(sp) && sp[4] === JSON.stringify(skins);
        pending.push((async () => {
            const saved = s.press('save');
            await wait(30);
            const list = await s.RS.store.list();
            const got = list.length ? await s.RS.store.get(list[0].id) : null;
            s.press('export');
            const file = s.files.length ? JSON.parse(s.files[s.files.length - 1]) as unknown[] : null;
            const clip = s.RS.drive.clip(400, 1200);
            check('the recorded game: Save, Export and a clip keep its custom skins, its game info is not changed',
                saved && has(got && got.data && got.data.spec) && has(file && file[file.length - 1]) && has(clip && clip.spec) && (s.e.ctx['RecordedArenasSpecifications'] as Record<string, unknown[]>)[key].length === 4);
        })());
    }
    /* #264 DCE-09d: the rendered controls. The library's "in memory" Save row of a game the memory budget freed after the
     * row was drawn (the real lmRecDrop and lmRecCanEvict, replay/replay-recorder.js): the click said nothing and did
     * nothing; now it says the game is gone and draws the rows again without it. The live game's row is kept. */
    {
        const keyA = 'wss://old.example:8080', keyB = 'wss://live2.example:8080';
        const mk = () => { const r = [] as unknown as DataView[] & { _lm?: Record<string, unknown> }; for (let i = 0; i < 40; i++) r.push(new DataView(new Uint8Array([16, i]).buffer)); return r; };
        const said: string[] = [];
        const s = studio({
            RecordedProtocol: { [keyA]: mk(), [keyB]: mk() }, RecordedArenasSpecifications: { [keyA]: [1700000000000], [keyB]: [1700000001000] },
            RecordedProtocolArenas: [keyA, keyB], temporaryRecordedProtocol: keyB, _lmRecLive: true,
            toastr: { info() { }, success() { }, error() { }, warning: (m: string) => { said.push(m); } }
        });
        const rg = sourceAst.symbols(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'replay', 'replay-recorder.js'), 'utf8'), 'replay-recorder.js');
        s.e.run(rg.symbol('lmRecCanEvict') + '\n' + rg.symbol('lmRecDrop') + '\nwindow.lmRecDrop = lmRecDrop;');
        s.RS.run('open', keyA);
        s.RS.run('view', 'library');
        interface MemEl { tagName?: string; textContent?: string; children?: MemEl[]; _ls?: Record<string, Array<(ev: unknown) => void>> }
        const memRows = (): MemEl[] => {
            const all: MemEl[] = [];
            (function walk(n: MemEl): void { (n.children || []).forEach((c2) => { all.push(c2); walk(c2); }); })(s.e.doc.body as unknown as MemEl);
            return all.filter((n) => n.tagName === 'BUTTON' && /^⬇ /.test(n.textContent || ''));
        };
        const drawn = memRows();
        const rowA = drawn.find((n) => !/●$/.test(n.textContent || ''));
        const dropped = (s.e.ctx['lmRecDrop'] as (k: string) => boolean)(keyA);
        const before = memRows().length;
        (rowA && rowA._ls && rowA._ls['click'] || []).forEach((f) => f({ preventDefault() { }, stopPropagation() { } }));
        const redrawn = memRows().slice(before);
        const lmT = s.e.ctx['lmT'] as (k: string) => string;
        const J = (v: unknown): string => JSON.stringify(v);
        const gone = { drawn: drawn.length, rowA: !!rowA, dropped, said: said.slice(), redrawn: redrawn.map((n) => /●$/.test(n.textContent || '') ? 'live' : 'other') };
        check('#264 DCE-09d: a game freed from memory after its library row was drawn: its Save says it is gone (it did nothing) and the rows are drawn again with the live game only ' + J(gone),
            gone.drawn === 2 && gone.rowA && dropped && J(gone.said) === J([lmT('modules.replaystudio.recGone')]) && J(gone.redrawn) === J(['live']));
    }
    /* #264 DCE-09e: a library Rename (the drawn row's editor, real replaystudio-ui.js) whose save fails keeps the editor
     * with what was typed, and the error shows (the editor was closed before the save ended: the text was lost);
     * a save that works closes it and the row shows the new name */
    {
        const key = 'wss://edit.example:8080';
        const rec = [] as unknown as DataView[] & { _lm?: Record<string, unknown> };
        for (let i = 0; i < 40; i++) rec.push(new DataView(new Uint8Array([16, i]).buffer));
        const errors: string[] = [];
        const s = studio({
            RecordedProtocol: { [key]: rec }, RecordedArenasSpecifications: { [key]: [1700000000000] }, RecordedProtocolArenas: [key],
            temporaryRecordedProtocol: key, _lmRecLive: true,
            toastr: { info() { }, success() { }, warning() { }, error: (m: string) => { errors.push(m); } }
        });
        interface EdEl { tagName?: string; textContent?: string; value?: string; parentNode?: EdEl | null; children?: EdEl[]; _ls?: Record<string, Array<(ev: unknown) => void>>; removeChild?(c: EdEl): void }
        /* the window's elements leave the page on remove(), as in the browser */
        const ce2 = s.e.doc.createElement;
        s.e.doc.createElement = (t2) => { const n = ce2(t2); const x = n as unknown as EdEl; n['remove'] = () => { if (x.parentNode && x.parentNode.removeChild) x.parentNode.removeChild(x); }; return n; };
        const all = (): EdEl[] => { const out: EdEl[] = []; (function walk(n: EdEl): void { (n.children || []).forEach((c2) => { out.push(c2); walk(c2); }); })(s.e.doc.body as unknown as EdEl); return out; };
        const click = (n: EdEl | undefined) => (n && n._ls && n._ls['click'] || []).forEach((f) => f({ preventDefault() { }, stopPropagation() { } }));
        const idb = (s.e.ctx['indexedDB'] as { stores: Record<string, Map<string, { id: string; [k: string]: unknown }>> }).stores;
        s.RS.run('open', key);
        pending.push((async () => {
            s.press('save');
            await waitFor(() => idb['data'].size > 0 && idb['meta'].size > 0);
            s.RS.run('view', 'library');
            await waitFor(() => all().some((n) => n.tagName === 'BUTTON' && n.textContent === '✎'));
            const J2 = (v: unknown): string => JSON.stringify(v) || '';
            const confirmBtn = (inp: EdEl | undefined) => (inp && inp.parentNode && inp.parentNode.children || []).find((n) => n.textContent === '✓');
            const rename = () => { click(all().find((n) => n.tagName === 'BUTTON' && n.textContent === '✎')); return all().find((n) => n.tagName === 'INPUT' && !!confirmBtn(n)); };
            /* the save fails: the entry's packets are gone (another tab deleted it) */
            const inp1 = rename();
            if (inp1) inp1.value = 'Typed name';
            const saved = new Map(idb['data']);
            idb['data'].clear();
            click(confirmBtn(inp1));
            await waitFor(() => errors.length > 0);
            await wait(30);
            const failed = { editor: !!(inp1 && inp1.parentNode && all().indexOf(inp1.parentNode) >= 0), typed: inp1 && inp1.value, errors: errors.length };
            /* the same editor saved again once the entry is back: it closes, the row shows the name */
            saved.forEach((v, k) => idb['data'].set(k, v));
            click(confirmBtn(inp1));
            await waitFor(() => [...idb['meta'].values()].some((m) => m['name'] === 'Typed name') && all().some((n) => n.textContent === 'Typed name'));
            await wait(30);
            const names = [...idb['meta'].values()].map((m) => m['name']);
            const ok = { editor: !!(inp1 && inp1.parentNode && all().indexOf(inp1.parentNode) >= 0), names, shown: all().some((n) => n.textContent === 'Typed name') };
            check('#264 DCE-09e: a library Rename whose save fails keeps the editor with what was typed and shows the error (it was closed and the text lost); a save that works closes it and stores the name ' + J2({ failed, ok }),
                !!inp1 && failed.editor && failed.typed === 'Typed name' && failed.errors === 1 && !ok.editor && J2(names) === J2(['Typed name']) && ok.shown);
        })());
    }
    /* #229 R1: cf (cursor in server coordinates) is kept through Save (makeSidecar), a file read (readSidecar),
     * the stored form (sideOut) and a clip (cutSide); an older file has none; the recorder (replay/replay-recorder.js
     * _lmRecCur) keeps the cursor in server coordinates (the flipped axis translated back) when cf is 1 */
    {
        type Cf = { cf?: number };
        const LC = L as unknown as {
            makeSidecar(m: unknown, n: number): Cf; readSidecar(s: unknown, n: number): Cf & { s: number[]; e: Array<number | string>; c: number[] };
            sideOut(rs: unknown, n: number): Cf; cutSide(side: unknown, b: number, f: number, t: number): Cf;
        };
        const stored = LC.makeSidecar({ t: [0, 10], s: [], e: [], c: [0, 5, 6], cf: 1 }, 2);
        const read = LC.readSidecar(JSON.parse(JSON.stringify(stored)), 2);
        const kept = stored.cf === 1 && read.cf === 1 && LC.sideOut(read, 2).cf === 1 && LC.cutSide(read, 0, 0, 10).cf === 1;
        const legacy = LC.readSidecar({ lmrs: 1, c: [0, 5, 6] }, 2).cf === undefined && LC.readSidecar({ lmrs: 1, cf: 'x' }, 2).cf === undefined &&
            LC.makeSidecar({ t: [0, 10], s: [], e: [], c: [] }, 2).cf === undefined;
        const rg = sourceAst.symbols(fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'replay', 'replay-recorder.js'), 'utf8'), 'replay-recorder.js');
        const m = { cf: 1, c: [] as number[], ct: 0, t0: 0 };
        const rctx = vm.createContext({ Date: { now: () => 1000 }, Math, isFinite, legendmod: { vector: [[0, 0], [1, 0], [1, 1], [0, 1]], vnr: 1, translateX: (x: number) => 400 - x, translateY: (y: number) => 600 - y } }) as vm.Context & Record<string, unknown>;
        rctx['window'] = rctx;
        rctx['_lmRecM'] = () => m;
        vm.runInContext(rg.symbol('window._lmRecCur'), rctx);
        (rctx['_lmRecCur'] as (x: number, y: number) => void)(100, 50);
        const recorded = m.c.join() === '1000,300,50';
        check('#229 R1: cf is kept through Save, a file read, the stored form and a clip (older files have none); the recorder keeps the cursor in server coordinates (' + m.c.join() + ')',
            kept && legacy && recorded);
    }
    /* #229 R2 / R3: a recording a limit stopped (no record from _lmRecM) is not "recording" any more (liveKey null, the
     * window says it stopped); the window says once that a replay holds the main player's game only */
    {
        const key = 'wss://cap.example:8080';
        const rec = [] as unknown as DataView[] & { _lm?: Record<string, unknown> };
        for (let i = 0; i < 40; i++) rec.push(new DataView(new Uint8Array([16, i]).buffer));
        rec._lm = { v: 1, t0: Date.now(), ct: 0, st: 0, t: rec.map((_, i) => i * 40), s: [], e: [], c: [] };
        let room = true;
        const s = studio({
            RecordedProtocol: { [key]: rec }, RecordedArenasSpecifications: { [key]: [1700000000000] }, RecordedProtocolArenas: [key],
            temporaryRecordedProtocol: key, _lmRecLive: true, _lmRecM: () => (room ? rec._lm : null)
        });
        s.RS.run('open', key);
        const core = (s.RS as unknown as { core: { liveKey(): string | null; stoppedKey(): string | null } }).core;
        const liveBefore = core.liveKey() === key && core.stoppedKey() === null;
        room = false;
        const stopped = core.liveKey() === null && core.stoppedKey() === key;
        interface WalkEl { textContent?: string; children?: WalkEl[] }
        const texts: string[] = [];
        (function walk(n: WalkEl): void { (n.children || []).forEach((c2) => { texts.push(c2.textContent || ''); walk(c2); }); })(s.e.doc.body as unknown as WalkEl);
        const lmT = s.e.ctx['lmT'] as (k2: string) => string;
        const onlyMain = texts.some((t2) => t2 === lmT('modules.replaystudio.onlyMain'));
        check('#229 R2: a recording a limit stopped is no longer "recording" (liveKey) and the Studio can say it stopped (stoppedKey)', liveBefore && stopped);
        check('#229 R3: the Studio says that a replay holds the main player\'s game only (Multibox units and Full Map tiles are not recorded)', onlyMain);
    }
    /* ARCH-A19: the core without its window plays and answers state (open() draws nothing and throws
     * nothing); its window file run a second time keeps the first window part */
    {
        const key = 'wss://bare.example:8080';
        const rec = [] as unknown as DataView[];
        for (let i = 0; i < 40; i++) rec.push(new DataView(new Uint8Array([16, i]).buffer));
        const bare = studio({ RecordedProtocol: { [key]: rec }, RecordedArenasSpecifications: { [key]: [1700000000000] }, RecordedProtocolArenas: [key] }, true);
        let threw = false;
        try { bare.RS.run('open', key); bare.RS.drive.select(key); } catch (e) { threw = true; }
        const st = bare.RS.state();
        const full = studio();
        const ui0 = full.RS.ui;
        full.e.run(_lmReadSource(_lmResolvePath('ogario/modules/replaystudio/replaystudio-ui.js')));
        check('ARCH-A19: the core alone opens nothing and answers state and drive (' + st.key + ', ' + st.n + '); the window file run again keeps its first part',
            !threw && !bare.RS.ui && st.open === false && st.key === key && st.n === 40 && !!ui0 && full.RS.ui === ui0);
    }
    /* a recording still made, shown in the Studio: its refresh (once a second) appends the new times to
     * the copy it has (the time missing at the last refresh read again) and finds the bookmarks again
     * only when more samples or events are read; the result is the full rebuild's. Trimmed or replaced
     * times: copied again from the start */
    {
        const key = 'wss://grow.example:8080';
        type LiveMeta = { v: number; t0: number; ct: number; st: number; t: Array<number | undefined>; s: number[]; e: Array<number | string>; c: number[] };
        const rec = [] as unknown as DataView[] & { _lm?: LiveMeta };
        const meta: LiveMeta = { v: 1, t0: 0, ct: 0, st: 0, t: [], s: [], e: [], c: [] };
        rec._lm = meta;
        const grow = (n: number, gapLast: boolean): void => {
            for (let i = rec.length, end = rec.length + n; i < end; i++) {
                rec.push(new DataView(new Uint8Array([16, i & 255]).buffer));
                meta.t[i] = gapLast && i === end - 1 ? undefined : i * 40;
            }
        };
        const sample = (t2: number, m: number, cells: number): void => { meta.s.push(t2, m, cells, 2); };
        grow(30, true);
        sample(0, 500, 1); sample(250, 520, 1); sample(500, 540, 8); sample(5000, 900, 1);
        meta.e.push(400, 'p', 2, 900, 'k', 60);
        const g = studio({ RecordedProtocol: { [key]: rec as unknown as DataView[] & { _lm?: Record<string, unknown> } }, RecordedArenasSpecifications: { [key]: [1700000000000] }, RecordedProtocolArenas: [key], temporaryRecordedProtocol: key, _lmRecLive: true }, true);
        type GrowRec = { t: number[]; marks: unknown[]; refAt: number; endT: number; side: { s: number[]; e: Array<number | string> } };
        const core = (g.RS as unknown as { core: { readonly REC: GrowRec | null; refreshRec(): void } }).core;
        g.RS.drive.select(key);
        const R = core.REC!;
        const refresh = (): void => { R.refAt = 0; core.refreshRec(); };
        const full = (): boolean => same(R.t, L.cleanTimes(meta.t, rec.length)) && same(R.marks, L.detectBookmarks(R.side, { endT: R.endT }));
        const bad: string[] = [];
        const t0 = R.t, m0 = R.marks;
        if (!full()) bad.push('open');
        /* the gap filled, 60 more packets, a sample and an event: appended to the same copy */
        meta.t[29] = 29 * 40; grow(60, false); sample(2000, 400, 1); meta.e.push(2100, 'd', 600);
        refresh();
        if (!full() || R.t !== t0 || R.t[29] !== 29 * 40) bad.push('grown');
        if (R.marks === m0) bad.push('marks not found again');
        /* packets only (no sample or event read anew): the same bookmarks */
        const m1 = R.marks;
        grow(20, false); refresh();
        if (!full() || R.marks !== m1) bad.push('packets only');
        /* the sample at 5000 ms is read once the packets reach it */
        grow(40, false); refresh();
        if (!full() || R.marks === m1) bad.push('sample reached');
        /* trimmed (fewer packets) and other times: the full copy again */
        rec.length = 50; refresh();
        if (!full()) bad.push('trimmed');
        meta.t = meta.t.slice(0, 50).map((v) => (v || 0) + 7); grow(1, false); refresh();
        if (!full() || R.t[0] !== 7) bad.push('replaced');
        rec.push(new DataView(new Uint8Array([16, 0]).buffer)); meta.t[51] = 'x' as unknown as number; refresh();
        if (!full()) bad.push('bad time');
        check('a recording still made: its times are appended to the copy the Studio has, the bookmarks found again only when more samples or events are read; trimmed or replaced times are copied again; the same as a full rebuild' + (bad.length ? ' (' + bad.join(', ') + ')' : ''),
            !bad.length);
    }
    /* RP-6: the same ?replay= link opened again (page reloads, the link shared once more) uses its
     * library entry: one library copy and one recording in memory; another file under that name is
     * stored as its own entry */
    {
        const file = (n: number): string => JSON.stringify([...Array.from({ length: n }, (_, i) => String.fromCharCode(16, i)), [1700000000000, ':ffa', 'EU', 'n', '{}', { lmrs: 1, t: new Array<number>(n).fill(40), s: [], e: [], c: [] }]]);
        let body = file(40);
        const s = studio({
            location: { href: 'https://www.legendmod.ml/play.html' },
            fetch: () => Promise.resolve({ ok: true, status: 200, headers: { get: () => null }, body: null, text: () => Promise.resolve(body) })
        });
        const url = 'https://www.legendmod.ml/replays/final.lm';
        pending.push((async () => {
            /* the link's work runs in promise hops and fake IndexedDB requests: wait until no request is pending (not a fixed time) */
            const settle = async (): Promise<void> => { await wait(5); await waitFor(() => !(s.e.ctx['indexedDB'] as { busy(): number }).busy()); await wait(5); };
            for (let i = 0; i < 3; i++) { s.RS.run('url', [url]); await settle(); }
            const one = await s.RS.store.list();
            const mem = (s.e.ctx['RecordedProtocolArenas'] as string[]).length;
            body = file(50);
            s.RS.run('url', [url]); await settle();
            const two = await s.RS.store.list();
            check('?replay= link opened three times: one library copy, one in memory (' + one.length + ', ' + mem + '); a changed file: its own entry (' + two.length + ')',
                one.length === 1 && mem === 1 && two.length === 2 && s.RS.state().key === (s.e.ctx['RecordedProtocolArenas'] as string[])[1]);
        })());
    }
    /* #146 RA-11-01: materialize compares packet bytes, normalized spec and sidecar before reusing libId */
    {
        const s = studio({});
        type CoreMat = {
            materialize(m: { id: string; key: string; name: string; packets: number }, d: { buf: ArrayBuffer; lens: number[]; spec: unknown[]; side: unknown }): string | null;
        };
        const mat = (s.RS as unknown as { core: CoreMat }).core.materialize;
        const makeData = (b1: number, spec: unknown[], times: number[]) => {
            const packed = vm.runInContext('({ buf: new Uint8Array([16, ' + b1 + ', 16, 2]).buffer, lens: new Uint32Array([2, 2]).buffer })', s.e.ctx) as { buf: ArrayBuffer; lens: number[] };
            return { buf: packed.buf, lens: packed.lens, spec, side: { lmrs: 1, t: times, s: [], e: [], c: [] } };
        };
        const meta = { id: 'lib-same', key: 'match.lm', name: 'match', packets: 2 };
        const k1 = mat(meta, makeData(1, [1000, ':ffa', 'EU'], [10.4, 20.8]));
        const kSame = mat(meta, makeData(1, [1000, ':ffa', 'EU'], [10.4, 20.8]));
        const kChangedByte = mat(meta, makeData(9, [1000, ':ffa', 'EU'], [10.4, 20.8]));
        const kChangedSide = mat(meta, makeData(9, [1000, ':ffa', 'EU'], [10.6, 20.8]));
        const rp = s.e.ctx['RecordedProtocol'] as Record<string, { _lmLib?: string }>;
        check('#146 RA-11-01: materialize reuses exact packet/spec/sidecar match, rejects byte/fractional-timing divergence and clears stale _lmLib (' +
            JSON.stringify({ k1, kSame, kChangedByte, kChangedSide, oldLib1: rp[k1!]?._lmLib, oldLib2: rp[kChangedByte!]?._lmLib }) + ')',
            !!k1 && kSame === k1 && !!kChangedByte && kChangedByte !== k1 && !rp[k1!]?._lmLib &&
            !!kChangedSide && kChangedSide !== kChangedByte && !rp[kChangedByte!]?._lmLib);
        /* a file's game info date that is no date (1e400 parses as Infinity, 1e300 is past the Date range):
         * the library entry takes the time of now, which the library accepts, as a missing date does */
        type CoreBuild = { buildEntry(o: { packets: DataView[]; spec: unknown[]; side: unknown; key: string; name: string }): { meta: { date: number } } };
        const build = (s.RS as unknown as { core: CoreBuild }).core.buildEntry;
        const pk = vm.runInContext('[new DataView(new Uint8Array([16, 1]).buffer), new DataView(new Uint8Array([16, 2]).buffer)]', s.e.ctx) as DataView[];
        const t0 = Date.now();
        const dates = [JSON.parse('[1e400]')[0] as number, 1e300, 1700000000000].map((d) => build({ packets: pk, spec: [d, ':ffa'], side: { lmrs: 1 }, key: 'x.lm', name: 'x' }).meta.date);
        check('library entry: a game info date that is no date takes now (' + dates.join() + ')',
            dates[0]! >= t0 && dates[1]! >= t0 && dates[1]! <= Date.now() && dates[2] === 1700000000000 && !!L.validateRecord({ id: 'r1abc', name: 'x', date: dates[0], packets: 2, duration: 1, peakMass: 0, bytes: 4 }));
    }
}
/* IndexedDB connection/transaction ownership: exercise the canonical helpers
 * with manually delivered browser terminal events. */
{
    const lmRsSrc = _lmReadSource('LMexpress/modules/replaystudio.js').replace(/\r\n/g, '\n');
    const a = lmRsSrc.indexOf('    var dbP = null;');
    const b = lmRsSrc.indexOf('    function libError(', a);
    if (a < 0 || b < a) throw new Error('library ownership helpers not found');
    interface OpenReq {
        result?: MockIdbDb;
        onblocked?: () => void;
        onsuccess?: () => void;
        onupgradeneeded?: () => void;
        transaction?: { abort(): void };
    }
    interface MockIdbTx {
        requests: Array<{ result: unknown }>;
        writes: Array<[string, unknown]>;
        error: null;
        aborted: boolean;
        failMeta?: boolean;
        missing?: boolean;
        onabort?: () => void;
        oncomplete?: () => void;
        abort(): void;
        objectStore(name: string): Record<string, unknown>;
    }
    interface MockIdbDb {
        closed: boolean;
        close(): void;
        transaction(): MockIdbTx;
    }
    const opens: OpenReq[] = [];
    const txs: MockIdbTx[] = [];
    const openTimers = new Map<number, { fn: () => void; ms: number }>();
    let nextOpenTimer = 0;
    const c: {
        navigator: Record<string, unknown>;
        validateRecord: <T>(v: T) => T | null;
        indexedDB: { open(): OpenReq };
        setTimeout(fn: () => void, ms: number): number;
        clearTimeout(id: number): void;
        window?: unknown;
        db?: () => Promise<MockIdbDb>;
        libList?: () => Promise<Array<{ id: string }>>;
        libGet?: (id: string) => Promise<{ meta: { store: string }; data: { store: string } }>;
        libPut?: (meta: Record<string, unknown>, data: Record<string, unknown>) => Promise<unknown>;
        libDelete?: (id: string) => Promise<unknown>;
        libUpdateMeta?: (meta: Record<string, unknown>, fields?: string[]) => Promise<unknown>;
    } = {
        navigator: {}, validateRecord: (v) => v || null,
        indexedDB: { open() { const rq: OpenReq = {}; opens.push(rq); return rq; } },
        setTimeout(fn, ms) { openTimers.set(++nextOpenTimer, { fn, ms }); return nextOpenTimer; },
        clearTimeout(id) { openTimers.delete(id); }
    };
    c.window = c;
    vm.createContext(c);
    vm.runInContext(withNeed(lmRsSrc, lmRsSrc.slice(a, b)), c);
    const tick = (): Promise<void> => new Promise((r) => setImmediate(r));
    const makeDb = (): MockIdbDb => ({
        closed: false, close() { this.closed = true; },
        transaction() {
            const tx: MockIdbTx = {
                requests: [], writes: [], error: null, aborted: false,
                abort() { this.aborted = true; this.writes.length = 0; if (this.onabort) this.onabort(); },
                objectStore(name: string) {
                    return {
                        getAll() { const rq = { result: [{ id: 'r1' }] }; tx.requests.push(rq); return rq; },
                        get(id: string) { const rq = { result: tx.missing ? undefined : { id, store: name } }; tx.requests.push(rq); return rq; },
                        getKey(id: string) { const rq = { result: tx.missing ? undefined : id }; tx.requests.push(rq); return rq; },
                        put(v: unknown) { if (tx.failMeta && name === 'meta') throw new Error('clone fixture'); tx.writes.push([name, v]); },
                        delete(id: string) { tx.writes.push([name, id]); }
                    };
                }
            };
            txs.push(tx);
            return tx;
        }
    });
    const result = <T>(p: Promise<T>): Promise<{ ok: true; v: T } | { ok: false; e: Error }> => p.then((val) => ({ ok: true as const, v: val }), (e: Error) => ({ ok: false as const, e }));
    pending.push((async () => {
        const blocked = result(c.db!());
        const oldOpen = opens[0];
        oldOpen.onblocked!();
        const refused = await blocked;
        const fresh = c.db!();
        const current = opens[1];
        const d1 = makeDb();
        current.result = d1; current.onsuccess!();
        await fresh;
        const late = makeDb(); oldOpen.result = late; oldOpen.onsuccess!();
        check('library: abandoned blocked open closes its late connection, keeps replacement', !refused.ok && late.closed && !d1.closed && c.db!() === fresh);
        let abortedUpgrade = 0;
        oldOpen.transaction = { abort() { abortedUpgrade++; } };
        oldOpen.onupgradeneeded!();
        check('library: abandoned upgrade is aborted without schema mutation', abortedUpgrade === 1);

        let settled = false;
        const list = c.libList!().then((val) => { settled = true; return val; });
        await tick();
        let tx = txs.at(-1)!;
        check('library: list waits for readonly transaction completion, not request result', tx.requests.length === 1 && !settled);
        tx.oncomplete!();
        check('library: completed list returns validated records', (await list)[0].id === 'r1');

        const read = result(c.libGet!('r1'));
        await tick(); tx = txs.at(-1)!; tx.onabort!();
        const aborted = await read;
        check('library: aborted read rejects instead of leaving a pending promise', !aborted.ok && /aborted/.test(aborted.e.message));
        const valid = c.libGet!('r1');
        await tick(); tx = txs.at(-1)!; tx.oncomplete!();
        const both = await valid;
        check('library: successful read obtains metadata and data from same completed transaction', both.meta.store === 'meta' && both.data.store === 'data');

        const original = d1.transaction;
        d1.transaction = function () { const t2 = original.call(this); t2.failMeta = true; return t2; };
        const failed = await result(c.libPut!({ id: 'r1', bytes: 10 }, {}));
        tx = txs.at(-1)!;
        check('library: synchronous second write failure aborts earlier write and preserves original error',
            !failed.ok && /clone fixture/.test(failed.e.message) && tx.aborted && tx.writes.length === 0);
        d1.transaction = original;
        const put = result(c.libPut!({ id: 'r1', bytes: 10 }, {}));
        await tick(); tx = txs.at(-1)!;
        check('library: both writes remain in one readwrite transaction', tx.writes.map((x) => x[0]).join(',') === 'data,meta');
        tx.oncomplete!();
        check('library: successful write resolves after transaction commits', (await put).ok);
        const del = result(c.libDelete!('r1'));
        await tick(); tx = txs.at(-1)!; tx.onabort!();
        check('library: aborted delete reports failure', !(await del).ok);

        /* #146 LM-PERSIST-04: a tags edit writes only the tags onto the stored entry (a rename saved
         * meanwhile stays), and an edit of a deleted replay (entry and packets gone) writes nothing and fails */
        const deliver = (t: MockIdbTx) => { for (const rq of t.requests) { const f = (rq as { onsuccess?: () => void }).onsuccess; if (f) f(); } };
        const tagEdit = result(c.libUpdateMeta!({ id: 'r1', name: 'Stale', tags: ['t'] }, ['tags']));
        await tick(); tx = txs.at(-1)!; deliver(tx); tx.oncomplete!();
        const tagOk = (await tagEdit).ok;
        const written = JSON.stringify(tx.writes);
        d1.transaction = function () { const t2 = original.call(this); t2.missing = true; return t2; };
        const goneEdit = result(c.libUpdateMeta!({ id: 'r1', name: 'Renamed' }, ['name']));
        await tick(); tx = txs.at(-1)!; deliver(tx); tx.oncomplete!();
        const gone = await goneEdit;
        d1.transaction = original;
        check('#146 LM-PERSIST-04: a replay tags edit changes only the tags of the stored entry; an edit of a deleted replay writes nothing and fails (' + written + ')',
            tagOk && written === '[["meta",{"id":"r1","store":"meta","tags":["t"]}]]' && !gone.ok && tx.writes.length === 0);

        /* DCE-25-A6-11: a browser that never terminates an open request
         * must not leave the library permanently waiting on its cached promise. */
        const oldConnection = d1 as MockIdbDb & { onclose(): void };
        oldConnection.onclose();
        const stalled = result(c.db!());
        const stalledOpen = opens.at(-1)!;
        const deadline = [...openTimers.entries()].find(([, t]) => t.ms === 10000);
        if (!deadline) {
            check('DCE-25-A6-11: library open deadline exists', false);
            return; // baseline must fail rather than hang
        }
        openTimers.delete(deadline[0]);
        deadline[1].fn();
        const timedOut = await stalled;
        const replacement = c.db!(), latest = opens.at(-1)!;
        const d2 = makeDb();
        latest.result = d2; latest.onsuccess!();
        await replacement;
        const lateDb = makeDb();
        stalledOpen.result = lateDb; stalledOpen.onsuccess!();
        check('DCE-25-A6-11: library open timeout rejects, late success closes, replacement survives and timer is released',
            !timedOut.ok && /timed out/.test(timedOut.e.message) && latest !== stalledOpen &&
            lateDb.closed && !d2.closed && c.db!() === replacement && openTimers.size === 0);

    })());
}
/* #146 LM-C14, LM-C15: the Studio window above the replay bar as drawn (the phone draws it at 64px, 26px
 * high: x192..448, y270..296 on 640x360), its count above the bar not clipped by the bar */
{
    const uiSrc = _lmReadSource('LMexpress/modules/replaystudio/replaystudio-ui.js').replace(/\r\n/g, '\n');
    const uiAst = sourceAst.symbols(uiSrc, 'replaystudio-ui.js');
    let fn = '';
    try { fn = uiAst.symbol('barClearBottom'); } catch (_e) { fn = ''; }
    class Element { getBoundingClientRect() { return { top: 255, height: 11, width: 40, left: 400, right: 440, bottom: 266 }; } }
    const bar = { style: { display: '', bottom: '14px' }, lastChild: new Element(), getBoundingClientRect: () => ({ left: 192, top: 270, right: 448, bottom: 296, width: 256, height: 26 }) };
    const c: Record<string, unknown> = { Math, Element, innerHeight: 360, W: { style: { top: '' }, offsetHeight: 180 }, document: { getElementById: (id: string) => (id === 'lm-replay-bar' ? bar : null) } };
    vm.createContext(c);
    let phone = '', tall = '';
    if (fn) {
        vm.runInContext(fn, c);
        phone = vm.runInContext('barClearBottom()', c) as string;
        (c['W'] as { offsetHeight: number }).offsetHeight = 300;
        tall = vm.runInContext('barClearBottom()', c) as string;
    }
    check('#146 LM-C14: the Studio window ends above the drawn replay bar and its count (bottom 109px on 640x360, it was 30px over the whole bar); a window too tall for that keeps its stylesheet place; a window moved by hand gets no bottom (' + phone + ', ' + (tall || "''") + ')',
        phone === '109px' && tall === '' && /if \(!W\.style\.top\)\s*W\.style\.bottom = barClearBottom\(\);/.test(uiSrc));
    /* #219 UI219-R02: a placed window that a phone interface scale change draws bigger (the scale changes only the
     * drawn size: no resize, no ResizeObserver) is put back on screen by RS.ui.keepOnScreen (LMmobile.js calls it):
     * 300x100 placed at (700,300) on 1000x400, then drawn 600x200 -> (400,200); its place is not saved */
    {
        const box = { left: 700, top: 300, width: 300, height: 100 };
        const Wk = { style: { left: '700px', top: '300px', bottom: 'auto', transform: 'none', display: '' }, getBoundingClientRect: () => ({ left: box.left, top: box.top, width: box.width, height: box.height }) };
        let saved = 0;
        const kc: Record<string, unknown> = { Math, W: Wk, rsNeed: (x: unknown) => x, window: { innerWidth: 1000, innerHeight: 400, localStorage: { setItem() { saved++; } } } };
        vm.createContext(kc);
        let src3 = '';
        /* keepOnScreen by its declaration (the name is also RS.ui's property) */
        const keepDecl = /\n {4}function keepOnScreen\(\) \{[\s\S]*?\n {4}\}\n/.exec(uiSrc);
        try { src3 = keepDecl ? ['clampPos', 'placeAt'].map((n) => uiAst.symbol(n)).join('\n') + keepDecl[0] : ''; } catch (_e) { src3 = ''; }
        if (src3) {
            vm.runInContext(src3, kc);
            vm.runInContext('keepOnScreen()', kc);
            const before = Wk.style.left + ',' + Wk.style.top;
            box.width = 600; box.height = 200;
            vm.runInContext('keepOnScreen()', kc);
            check('#219 UI219-R02: a placed Studio window drawn bigger after a scale change goes back on screen (' + before + ' -> ' + Wk.style.left + ',' + Wk.style.top + '), not saved; RS.ui gives LMmobile its keepOnScreen',
                before === '700px,300px' && Wk.style.left === '400px' && Wk.style.top === '200px' && saved === 0 && /RS\.ui = \{[^}]*keepOnScreen: keepOnScreen \}/.test(uiSrc));
        } else check('#219 UI219-R02: keepOnScreen found', false);
    }
    /* #219 UI219-R04 (review 7657345412): the real dragBy; a single finger on the title bar moves the window and saves
     * its place; a second pointer (the pinch's second finger, the interface scale's gesture) ends the drag: no
     * capture of the second pointer, the first pointer's capture released, the window back where it was, nothing saved */
    {
        type Ev = { pointerId: number, pointerType: string, isPrimary: boolean, button: number, clientX: number, clientY: number, target: unknown, preventDefault(): void };
        const box = { left: 100, top: 50, width: 300, height: 100 };
        const Wd = { style: { left: '', top: '', bottom: '', transform: '', display: '' } as Record<string, string>, getBoundingClientRect: () => box };
        const hl: Record<string, (e: Ev) => void> = {}, docDown: Array<(e: Ev) => void> = [], caps: number[] = [], rel: number[] = [];
        let saved = 0;
        const handle = { style: {}, addEventListener(t: string, f: (e: Ev) => void) { hl[t] = f; }, setPointerCapture(id: number) { caps.push(id); }, releasePointerCapture(id: number) { rel.push(id); } };
        const dc: Record<string, unknown> = { Math, JSON, W: Wd, rsNeed: (x: unknown) => x, POS_KEY: 'lm-rs-pos', keepOnScreen() { },
            window: { innerWidth: 1000, innerHeight: 400, localStorage: { setItem() { saved++; } }, addEventListener() { } },
            document: { addEventListener(t: string, f: (e: Ev) => void, cap: unknown) { if (t === 'pointerdown' && cap === true) docDown.push(f); } } };
        vm.createContext(dc);
        let src4 = '';
        try { src4 = ['clampPos', 'placeAt', 'dragBy'].map((n) => uiAst.symbol(n)).join('\n'); } catch (_e) { src4 = ''; }
        const r: Record<string, unknown> = {};
        if (src4) {
            vm.runInContext(src4 + '\ndragBy(H, { contains: function () { return false; } });', Object.assign(dc, { H: handle }));
            const ev = (id: number, x: number, y: number, primary = true): Ev => ({ pointerId: id, pointerType: 'touch', isPrimary: primary, button: 0, clientX: x, clientY: y, target: handle, preventDefault() { } });
            const down = (e: Ev) => { docDown.forEach((f) => f(e)); hl['pointerdown']!(e); };
            down(ev(1, 110, 60)); hl['pointermove']!(ev(1, 210, 110)); hl['pointerup']!(ev(1, 210, 110));
            r['single'] = [Wd.style['left'], Wd.style['top'], saved].join();
            Wd.style = { left: '200px', top: '100px', bottom: 'auto', transform: 'none', display: '' };
            caps.length = 0; rel.length = 0;
            down(ev(3, 110, 60)); hl['pointermove']!(ev(3, 150, 90));
            r['moved'] = Wd.style['left'] + ',' + Wd.style['top'];
            down(ev(4, 300, 200, false)); hl['pointermove']!(ev(4, 320, 220)); hl['pointermove']!(ev(3, 100, 100)); hl['pointerup']!(ev(4, 320, 220)); hl['pointerup']!(ev(3, 100, 100));
            r['pinch'] = [Wd.style['left'], Wd.style['top'], Wd.style['bottom'], Wd.style['transform'], saved].join();
            r['caps'] = caps.join(); r['rel'] = rel.join();
        }
        check('#219 UI219-R04: a one-finger title drag moves and saves the Studio window; a second finger (a pinch) ends it: the second pointer is not captured, the first is released, the window goes back, nothing is saved (' + JSON.stringify(r) + ')',
            r['single'] === '200px,100px,1' && r['moved'] === '140px,80px' && r['pinch'] === '200px,100px,auto,none,1' && r['caps'] === '3' && r['rel'] === '3');
    }
    const rt = _lmReadSource('LMexpress/engine/core/replay/replay-runtime.js').replace(/\r\n/g, '\n');
    const tickAt = rt.indexOf('function lmReplayBarTick()');
    const tick = tickAt < 0 ? '' : rt.slice(tickAt, rt.indexOf('lmReplayBarTick.id = 0;', tickAt));
    const head = (/bar\.style\.cssText = [\s\S]*?';\n/.exec(tick) || [''])[0];
    check('#146 LM-C15: the replay bar does not clip its own count (no overflow:hidden; the count sits at top:-16px), the fill keeps the round ends',
        tick.length > 0 && /bar\.style\.cssText = 'position:fixed/.test(head) && !/overflow:hidden/.test(head) && /lm-rb-fill" style="[^"]*border-radius:inherit/.test(tick) && /lm-rb-txt" style="[^"]*top:-16px/.test(tick));
    /* the bar's end is the recording's length (the Studio's REC.n, packets handled): 38 of 40 is 95%, the
     * last packet 100%, a click on the right edge seeks to 40 (length - 2 showed 100% two packets early) */
    {
        interface BarEl { style: Record<string, string>; title: string; firstChild: { style: Record<string, string> } | null; lastChild: { textContent: string } | null; ls: Record<string, (e: unknown) => void>; innerHTML: string; setAttribute(): void; addEventListener(t: string, f: (e: unknown) => void): void; getBoundingClientRect(): { left: number; width: number } }
        let made: BarEl | null = null;
        const cmds: string[] = [];
        const mkBar = (): BarEl => {
            const b: BarEl = {
                style: {}, title: '', firstChild: null, lastChild: null, ls: {},
                set innerHTML(_v: string) { b.firstChild = { style: {} }; b.lastChild = { textContent: '' }; },
                get innerHTML() { return ''; },
                setAttribute() { }, addEventListener(t, f) { b.ls[t] = f; }, getBoundingClientRect: () => ({ left: 100, width: 200 })
            };
            return b;
        };
        const bc: Record<string, unknown> = {
            Math, Object, legendmod: { playingReplayServer: 'k', playingReplayRecord: 38 }, RecordedProtocol: { k: new Array(40).fill(null) },
            lmT: (k: string) => k, lmReplayActive: () => true, lmReplayNeedActive: () => true,
            lmReplayStudioApi: () => ({ command: (c2: string, a: unknown) => { cmds.push(c2 + ':' + a); } }),
            document: { getElementById: () => made, createElement: () => mkBar(), body: { appendChild: (b: BarEl) => { made = b; } } }
        };
        bc['window'] = bc;
        vm.createContext(bc);
        const out: string[] = [];
        if (tick) {
            vm.runInContext(tick, bc);
            const run = (): void => { vm.runInContext('lmReplayBarTick()', bc); out.push(made!.firstChild!.style['width'] + ' ' + made!.lastChild!.textContent); };
            run();
            (bc['legendmod'] as { playingReplayRecord: number }).playingReplayRecord = 40;
            run();
            made!.ls['mousedown']!({ clientX: 300, preventDefault() { }, stopPropagation() { } });
        }
        check('the replay bar ends at the recording\'s last packet: 95% at 38 of 40, 100% at 40, its right edge seeks to 40 (' + out.join(', ') + ', ' + cmds.join() + ')',
            out.join() === '95.0% 38 / 40,100.0% 40 / 40' && cmds.join() === 'seekTo:40');
    }
}
/* #146 LM-C09: the Game Over recap (deathrecap.js placeRecap) beside the card at 915px, inside it at 500px
 * (the card's -142px shift undone), beside it again at 915px; a resize listener places an open card's recap */
{
    const drSrc2 = _lmReadSource('LMexpress/modules/deathrecap.js').replace(/\r\n/g, '\n');
    let fn = '';
    try { fn = sourceAst.symbols(drSrc2, 'deathrecap.js').symbol('placeRecap'); } catch (_e) { fn = ''; }
    type Box = { style: Record<string, string>; parent?: Box | null; appendChild?(el: Box): Box; querySelector?(s: string): Box | null; getBoundingClientRect?(): { top: number } };
    const cardBox: Box = { style: {}, appendChild(el) { el.parent = cardBox; return el; } };
    const modal: Box = { style: { marginLeft: '' }, appendChild(el) { el.parent = modal; return el; }, querySelector: (s) => (s === '.lm-go-card' ? cardBox : null) };
    const el: Box & { _lmWide?: boolean } = { style: {}, parent: null, getBoundingClientRect: () => ({ top: 40 }) };
    const c: Record<string, unknown> = { Math, cardTheme: { v: { pc: '#111', pc2: '#222', mc: '#0cf', tc: '#fff' } }, modal, el };
    c['window'] = c;
    vm.createContext(c);
    const at = (w: number) => { c['innerWidth'] = w; vm.runInContext('placeRecap(modal, el)', c); return [el._lmWide ? 'wide' : 'narrow', el.parent === modal ? 'modal' : el.parent === cardBox ? 'card' : '-', modal.style['marginLeft'] || "''"].join(' '); };
    const seq = fn ? (vm.runInContext(fn, c), [at(915), at(500), at(915)]) : [];
    check('#146 LM-C09: the recap is placed again when the screen crosses 830px with the card open (' + seq.join(' | ') + ')',
        seq.join(' | ') === 'wide modal -142px | narrow card \'\' | wide modal -142px' && /addEventListener\('resize', function \(\) \{[\s\S]{0,400}placeRecap\(modal, el\);\s*renderPanel\(true\);/.test(drSrc2));
}
/* Death Recap eat(): Replay Studio playback and Practice Arena must not record eaten events or update killer state */
{
    const drSrc3 = _lmReadSource('LMexpress/modules/deathrecap.js').replace(/\r\n/g, '\n');
    const c: Record<string, unknown> = {
        Date, Math, Array, Float64Array, Uint16Array, Int32Array, Object, String,
        lmUtil: testHelpers.realLmUtil(),
        _lmEvReplayOn: true,
        _lmReplayQuiet: false,
        LMPractice: { on: false },
        legendmod: { playerSize: 100, playerMass: 100, playerCells: [{}], playerX: 0, playerY: 0, mapSize: 14142 },
        document: { getElementById: () => null },
        setInterval: () => 0, clearInterval() { }
    };
    c['window'] = c;
    vm.createContext(c);
    vm.runInContext(drSrc3, c);
    const dr = c['LMDeathRecap'] as {
        eat(e: unknown, v: unknown, a: boolean, b: boolean, s: number): void;
        killer(): { nick: string; exact: boolean } | null;
        _test: { sample(t: number, m: number, n: number): void; build(): { steps: { kind: string; nick?: string; a?: number }[] } | null };
    };
    dr._test.sample(Date.now() - 3000, 100, 1);
    const eaten = () => dr._test.build()?.steps.filter(s => s.kind === 'eaten') || [];
    const eater = { targetNick: 'ReplayBot', isVirus: false, isPlayerCellMulti: false };
    const victim = { targetNick: 'Me', isVirus: false, isFood: false, isEjected: false, isPlayerCellMulti: false };
    dr.eat(eater, victim, false, true, 50);
    const killerInReplay = dr.killer();
    const replayEvents = eaten();
    c['_lmEvReplayOn'] = false;
    c['LMPractice'] = { on: true };
    dr.eat(eater, victim, false, true, 50);
    const killerInPractice = dr.killer();
    const practiceEvents = eaten();
    c['LMPractice'] = { on: false };
    dr.eat(eater, victim, false, true, 50);
    const killerLive = dr.killer(), liveEvents = eaten();
    Object.assign(c['legendmod'] as object, { _connectSeq: 7, _lmLife: 2,
        _lmKiller: { nick: 'ReplayBot', at: Date.now(), finalEat: true, seq: 7, life: 2 } });
    const verified = dr.killer();
    check('Death Recap: only live eats enter history; a main-player killer requires verified final-eat evidence',
        !replayEvents.length && !practiceEvents.length && liveEvents.length === 1 && liveEvents[0]?.nick === 'ReplayBot' && liveEvents[0]?.a === 25 &&
        killerInReplay === null && killerInPractice === null && killerLive === null && verified?.nick === 'ReplayBot' && verified.exact === true);
}
/* #270 DR-02: the real renderPanel of deathrecap.js: a card of a life with no samples shows no graph, and a language change or
 * an 830px resize (renderPanel(true)) never draws the previous life's recap kept for the API */
{
    const drSrc4 = _lmReadSource('LMexpress/modules/deathrecap.js').replace(/\r\n/g, '\n');
    const c: Record<string, unknown> = {};
    vm.createContext(c);
    vm.runInContext('var made = 0; function mk() { made++; return { style: {}, appendChild: function () { }, setAttribute: function () { }, addEventListener: function () { } }; }\n' +
        'var document = { createElement: mk, body: { contains: function () { return true; } } };\n' +
        'var window = { legendmod: { id: 1 }, LMi18n: { dir: function () { return "ltr"; } } };\n' +
        'var recapEl = { parentNode: {}, firstChild: null, removeChild: function () { }, appendChild: function () { } };\n' +
        'var cardTheme = { v: { mc: "#f00", tc: "#fff", tc2: "#ccc" } }, trackKey = "", recapKey = "", cardRecap = null;\n' +
        'var recap = { steps: [{ kind: "loss" }, { kind: "death" }], slot: 0 };\n' +
        'function keyOf() { return "1:0:0"; } function buildRecap() { return null; } function tr(k) { return k; } function drawSpark() { }\n' +
        'function stepLabel() { return ""; } function stepText() { return ""; }\n' +
        sourceAst.symbols(drSrc4, 'deathrecap.js').symbol('renderPanel') + '\nrenderPanel(); var first = made; made = 0; renderPanel(true);', c);
    const got = vm.runInContext('[first, made].join()', c) as string;
    check('#270 DR-02: a Game Over card of a life with no samples shows the title only, also after a language change or resize, never the previous life\'s recap (' + got + ')', got === '1,1');
}
/* Library UI and import ownership: manually resolve old async operations. The core (replaystudio.js)
 * keeps the selection and the tab, its window (replaystudio/replaystudio-ui.js) the library list */
{
    const lmRsSrc = _lmReadSource('LMexpress/modules/replaystudio.js').replace(/\r\n/g, '\n');
    const lmRsAst = sourceAst.symbols(lmRsSrc, 'replaystudio.js');
    const lmRsUiSrc = _lmReadSource('LMexpress/modules/replaystudio/replaystudio-ui.js').replace(/\r\n/g, '\n');
    const lmRsUiAst = sourceAst.symbols(lmRsUiSrc, 'replaystudio-ui.js');
    interface UiNode {
        textContent: string;
        children: UiNode[];
        style: Record<string, string>;
        title?: string;
        click?: () => void;
        classList: { toggle(): void };
        appendChild(n: UiNode): UiNode;
    }
    const makeNode = (text?: string): UiNode => ({
        textContent: text || '', children: [], style: {}, classList: { toggle() { } },
        appendChild(n) { this.children.push(n); return n; }
    });
    interface Deferred<T> {
        resolve: (val: T) => void;
        reject: (err: Error) => void;
    }
    interface MockReader {
        readyState: number;
        aborted?: boolean;
        onload?: (() => void) | null;
        result?: string;
        readAsText(): void;
        abort(): void;
    }
    const requests: Array<Deferred<RsValidatedRecord[]>> = [];
    const estimates: Array<Deferred<{ usage: number; quota: number }>> = [];
    const saves: Array<Deferred<{ id: string }>> = [];
    const gets: Array<Deferred<{ meta: RsValidatedRecord; data: Record<string, unknown> }>> = [];
    const readers: MockReader[] = [];
    const selected: Array<string | [string, string]> = [];
    const removed: string[] = [];
    const timers = new Map<number, number>();
    const callbacks = new Map<number, () => void>();
    const notices: unknown[] = [];
    let seq = 0;
    let plays = 0;
    const deferred = <T>(list: Array<Deferred<T>>): Promise<T> => new Promise((resolve, reject) => list.push({ resolve, reject }));
    type MemEntry = Array<{ _lmSaving?: boolean; _lmLib?: unknown }> & { _lmSaving?: boolean; _lmLib?: unknown };
    const c: {
        RecordedProtocol: Record<string, MemEntry>;
        RecordedArenasSpecifications: Record<string, unknown[]>;
        RecordedProtocolArenas: string[];
        legendmod: { playingReplayServer?: string | null };
        tab: string;
        uiTimer: number;
        libCache: RsValidatedRecord[];
        libState: string;
        delArm: { timer: number; button: UiNode } | null;
        VIEWS: Record<string, unknown>;
        W: { style: { display: string }; usage: UiNode; mem: UiNode; list: UiNode; q: { value: string }; sort: { value: string } };
        P: { driving: boolean };
        REC: null;
        LIMITS: { fileBytes: number };
        urlJob: { cancel(): void };
        live?: string | null;
        temporaryRecordedProtocol?: string | null;
        RS?: { recordingEvicted?(k: string): void; ui?: { hide(): void; isOpen(): boolean } };
        C?: { readonly tab: string; readonly selGen: number };
        selectionGeneration?: number;
        hide?: () => void;
        isShown?: () => boolean;
        lmRecCanEvict?: ((k: string) => boolean) | undefined;
        lmRecDrop?: ((k: string) => void) | undefined;
        liveKey: () => string | null;
        recArr: (k: string) => MemEntry | null;
        readSidecar: () => Record<string, unknown>;
        recKeys: () => string[];
        sortRecords: <T>(x: T) => T;
        searchRecords: <T>(x: T) => T;
        fmtBytes: typeof String;
        fmtTime: typeof String;
        fmtMass: typeof String;
        serverLabel: typeof String;
        T: (k: string) => string;
        toast: (...a: unknown[]) => void;
        importError: (e: unknown) => void;
        limitErr: (x: string) => Error;
        libList: () => Promise<RsValidatedRecord[]>;
        libGet: () => Promise<{ meta: RsValidatedRecord; data: Record<string, unknown> }>;
        libPut: () => Promise<{ id: string }>;
        libDelete: (id: string) => Promise<void>;
        libError: (e: unknown) => void;
        navigator: { storage: { estimate(): Promise<{ usage: number; quota: number }> } };
        el: (tag: string, css: string, text?: string) => UiNode;
        btn: (label: string, title: string, fn: () => void) => UiNode;
        document: { createTextNode: typeof makeNode };
        editField(): void;
        exportLibrary(): void;
        importText: (txt: string, name: string) => string;
        select: (k: string) => void;
        materialize: (m: RsValidatedRecord, _d: Record<string, unknown>) => string;
        play: () => void;
        setTab: (t: string) => void;
        dispose(): void;
        rejectPendingJoin(): void;
        clearInterval(): void;
        setTimeout: (fn: () => void, delay: number) => number;
        clearTimeout: (id: number) => void;
        FileReader: {
            new(): MockReader;
            LOADING: number;
        };
        window?: unknown;
        deactivateView?: () => void;
        refreshLibrary?: () => void;
        close?: () => void;
        libItem?: (m: RsValidatedRecord) => UiNode;
        clearDeleteArm?: () => void;
        importFile?: (f: { size: number; name: string }) => void;
        addMemory?: (name: string, packets: unknown[], spec: unknown[], side: Record<string, unknown>, lib: unknown) => string | null;
        keepLm?: (name: string, r: { parsed: { packets: unknown[]; spec: unknown[] }; side: Record<string, unknown>; entry: { meta: { id: string }; data: Record<string, unknown> } }, opt: unknown) => string;
        realPlay?: (dir?: number) => void;
        saveMemory?: (k: string) => unknown;
    } = {
        RecordedProtocol: {}, RecordedArenasSpecifications: {}, RecordedProtocolArenas: [], legendmod: {},
        tab: 'library', uiTimer: 0, libCache: [], libState: 'idle', delArm: null, VIEWS: {},
        W: { style: { display: 'flex' }, usage: makeNode(), mem: makeNode(), list: makeNode(), q: { value: '' }, sort: { value: 'new' } },
        P: { driving: false }, REC: null, LIMITS: { fileBytes: 100 }, urlJob: { cancel() { } },
        liveKey: () => c.live || null, recArr: (k) => c.RecordedProtocol[k] || null, readSidecar: () => ({}),
        recKeys: () => [], sortRecords: (x) => x, searchRecords: (x) => x, fmtBytes: String, fmtTime: String, fmtMass: String, serverLabel: String,
        T: (k) => k, toast: (...a) => { notices.push(a); }, importError: (e) => { notices.push(e); }, limitErr: (x) => Error(x),
        libList: () => deferred(requests), libGet: () => deferred(gets), libPut: () => deferred(saves),
        libDelete: (id) => { removed.push(id); return Promise.resolve(); }, libError: (e) => { notices.push(e); },
        navigator: { storage: { estimate: () => deferred(estimates) } },
        el: (_tag, _css, text2) => makeNode(text2), btn: (label, title, fn) => Object.assign(makeNode(label), { title, click: fn }),
        document: { createTextNode: makeNode }, editField() { }, exportLibrary() { },
        importText: (txt, name) => { selected.push([txt, name]); return name; }, select: (k) => { selected.push(k); },
        materialize: (m, _d) => { selected.push('materialize:' + m.id); return m.id; }, play: () => { plays++; },
        setTab: (t2) => { c.tab = t2; }, dispose() { }, rejectPendingJoin() { }, clearInterval() { },
        setTimeout(fn, delay) { timers.set(++seq, delay); callbacks.set(seq, fn); return seq; }, clearTimeout: (id) => { timers.delete(id); },
        FileReader: class implements MockReader {
            static LOADING = 1;
            readyState = 0;
            aborted?: boolean;
            onload?: (() => void) | null;
            result?: string;
            constructor() { readers.push(this); }
            readAsText() { this.readyState = 1; }
            abort() { this.aborted = true; this.readyState = 2; }
        }
    };
    c.window = c;
    c.deactivateView = () => { };
    (c as unknown as Record<string, unknown>)['rampOff'] = () => { };   /* the smart ramp is off in this window */
    /* the core's window hooks (RS.ui) and the live state the window reads (RS.core) */
    c.RS = { ui: { hide: () => c.hide!(), isOpen: () => c.isShown!() } };
    c.C = { get tab() { return c.tab; }, get selGen() { return c.selectionGeneration || 0; } };
    vm.createContext(c);
    const evictionSrc = _lmReadSource('LMexpress/engine/core/replay/replay-recorder.js').replace(/\r\n/g, '\n');
    vm.runInContext(evictionSrc.slice(evictionSrc.indexOf('function lmRecCanEvict('), evictionSrc.indexOf('/* called every MiB of recorded packets')), c);
    vm.runInContext([
        withNeed(lmRsSrc, lmRsAst.span('addMemory', 'memoryFile')),
        withNeed(lmRsSrc, lmRsAst.span('keepLm', 'importText')),
        withNeed(lmRsSrc, lmRsAst.span('selectionGeneration', 'urlJob')),
        withNeed(lmRsSrc, lmRsAst.span('/close', 'refreshLibrary')),
        withNeed(lmRsSrc, lmRsAst.span('/libId', 'backToGame')),
        withNeed(lmRsSrc, lmRsUiAst.span('clearDeleteArm', 'el')),
        withNeed(lmRsSrc, lmRsUiAst.span('/hide', 'marksReset')),
        withNeed(lmRsSrc, lmRsUiAst.span('libraryGeneration', 'editField')),
        /* the real play() beside the window's stub (the transport's start: REC is null here) and Save */
        'var realPlay = ' + lmRsAst.symbol('/play'),
        withNeed(lmRsSrc, lmRsAst.symbol('/saveMemory'))
    ].join('\n'), c);
    const tick = (): Promise<void> => new Promise((r) => setImmediate(r));
    const metaRec = (id: string): RsValidatedRecord => ({ id, name: id, key: id, tags: [], date: 1, server: 'fixture', nick: '', duration: 1, bytes: 1, packets: 1, marks: 0, peakMass: 0 });
    const playButton = (row: UiNode): UiNode => row.children[0].children.find((n) => n.title === 'play')!;
    const deleteButton = (row: UiNode): UiNode => row.children[0].children.find((n) => n.title === 'del')!;
    pending.push((async () => {
        c.refreshLibrary!(); c.refreshLibrary!();
        requests[1].resolve([metaRec('new')]); estimates[1].resolve({ usage: 2, quota: 100 });
        await tick();
        requests[0].resolve([metaRec('old')]); estimates[0].resolve({ usage: 9, quota: 100 });
        await tick();
        check('library UI: older list and quota results cannot overwrite the newest refresh',
            c.libCache[0].id === 'new' && c.W.usage.textContent === 'storage: 2 / 100' && c.libState === 'ok');
        const priorNotices = notices.length;
        c.refreshLibrary!(); c.close!(); requests[2].reject(Error('obsolete')); estimates[2].resolve({ usage: 5, quota: 100 });
        await tick();
        check('library UI: closed window rejects stale error and quota result', c.libState === 'loading' && c.W.usage.textContent === 'storage: 2 / 100' && notices.length === priorNotices);
        c.refreshLibrary!(); check('library UI: hidden window does not query storage', requests.length === 3);
        c.W.style.display = 'flex'; c.tab = 'library';

        c.refreshLibrary!();
        const openError = new Error('IndexedDB open timed out');
        requests[3].reject(openError); estimates[3].resolve({ usage: 2, quota: 100 });
        await tick();
        check('DCE-25-A6-11: current list failure reaches existing library error owner once; obsolete failure remains silent',
            String(c.libState) === 'error' && notices.length === priorNotices + 1 && notices[priorNotices] === openError);

        playButton(c.libItem!(metaRec('one'))).click!();
        playButton(c.libItem!(metaRec('two'))).click!();
        gets[0].resolve({ meta: metaRec('one'), data: {} }); gets[1].resolve({ meta: metaRec('two'), data: {} });
        await tick();
        check('library UI: only latest Play materializes a recording', selected.join(',') === 'materialize:two,two' && plays === 1);
        c.tab = 'library';
        playButton(c.libItem!(metaRec('three'))).click!(); c.close!();
        gets[2].resolve({ meta: metaRec('three'), data: {} }); await tick();
        check('library UI: closing rejects pending playback before unpacking data', plays === 1 && !selected.includes('materialize:three'));
        c.W.style.display = 'flex'; c.tab = 'library';

        const first = deleteButton(c.libItem!(metaRec('same'))); first.click!(); const oldTimer = c.delArm!.timer;
        c.clearDeleteArm!();
        const second = deleteButton(c.libItem!(metaRec('same'))); second.click!(); callbacks.get(oldTimer)!();
        check('library UI: replacement row requires its own delete confirmation', removed.length === 0 && c.delArm!.button === second && second.textContent === 'delSure' && first.textContent === '\u2716');
        second.click!(); await tick();
        check('library UI: confirmed current button deletes exactly once', removed.join(',') === 'same' && c.delArm === null && timers.size === 0);

        c.importFile!({ size: 1, name: 'first.lm' }); const oldReader = readers.at(-1)!; const late = oldReader.onload!;
        c.importFile!({ size: 1, name: 'second.lm' }); const reader = readers.at(-1)!;
        oldReader.result = 'old'; late(); reader.result = 'new'; reader.onload!();
        check('replay import: newer selection cancels reader and rejects old completion',
            !!oldReader.aborted && oldReader.onload === null && reader.onload === null && selected.some((x) => Array.isArray(x) && x.join(',') === 'new,second.lm') && !selected.some((x) => Array.isArray(x) && x[0] === 'old'));
        /* Play (a seek going on playing, a loop to the start, the pause key) while a file is read: the import goes on */
        c.tab = 'library'; c.importFile!({ size: 1, name: 'during.lm' }); const during = readers.at(-1)!;
        c.realPlay!(1);
        during.result = 'during'; if (during.onload) during.onload();
        check('replay import: Play while a file is read keeps the import (it was aborted without a word)',
            !during.aborted && selected.some((x) => Array.isArray(x) && x.join(',') === 'during,during.lm'));
        c.tab = 'library'; c.importFile!({ size: 1, name: 'closed.lm' }); const closing = readers.at(-1)!; const done = closing.onload!; c.close!(); closing.result = 'closed'; done();
        check('replay import: close cancels active reader and rejects already delivered callback', !!closing.aborted && !selected.some((x) => Array.isArray(x) && x[0] === 'closed'));

        const packets = [new DataView(new ArrayBuffer(1))];
        for (let i = 0; i < 10; i++) c.addMemory!('r' + i, packets, [], {}, null);
        c.live = 'r0'; c.temporaryRecordedProtocol = 'r0'; c.legendmod.playingReplayServer = 'r1'; c.RecordedProtocol['r2']._lmSaving = true;
        const k = c.addMemory!('r3', packets, [], {}, null);
        check('replay eviction: live, playing and pending-save entries protected, oldest eligible removed',
            k === 'r3(1)' && c.RecordedProtocolArenas.length === 10 && !!c.RecordedProtocol['r0'] && !!c.RecordedProtocol['r1'] && !!c.RecordedProtocol['r2'] && !c.RecordedProtocol['r3']);
        c.RecordedProtocolArenas.forEach((rk) => { c.RecordedProtocol[rk]._lmSaving = true; });
        const before = c.RecordedProtocolArenas.join(',');
        check('replay eviction: all protected entries refuse import without partial eviction',
            c.addMemory!('blocked', packets, [], {}, null) === null && c.RecordedProtocolArenas.join(',') === before);
        c.RecordedProtocolArenas.forEach((rk) => { c.RecordedProtocol[rk]._lmSaving = false; });
        {
            /* 10 packets or fewer: kept, not listed (recKeys) and not saved; the player is told, once each */
            const n0 = notices.length;
            const shortKey = c.addMemory!('short', packets, [], {}, null);
            const added = notices.slice(n0).map((x) => JSON.stringify(x));
            const n1 = notices.length;
            c.saveMemory!(shortKey!);
            const saveSaid = notices.slice(n1).map((x) => JSON.stringify(x));
            check('a recording of 10 packets or fewer: its import and its Save say it is too short, once each (' + added.join() + ' | ' + saveSaid.join() + ')',
                !!shortKey && added.join() === '["warning","tooShort"]' && saveSaid.join() === '["warning","tooShort"]');
        }
        const rObj = { parsed: { packets, spec: [] as unknown[] }, side: {}, entry: { meta: { id: 'saved' }, data: {} } };
        const saved = c.keepLm!('new-save', rObj, null);
        const owner = c.RecordedProtocol[saved];
        check('replay import: automatic persistence flags recording as saving', owner._lmSaving === true);
        const replacement = packets.slice() as MemEntry;
        c.RecordedProtocol[saved] = replacement;
        saves.at(-1)!.resolve({ id: 'saved' }); await tick();
        check('replay import: late save cannot label replacement recording under same key', !owner._lmSaving && !replacement._lmLib);
        // New lazy module on an older page: the prior eviction rule still works.
        c.lmRecCanEvict = undefined; c.lmRecDrop = undefined;
        c.RecordedProtocol = {}; c.RecordedArenasSpecifications = {}; c.RecordedProtocolArenas = [];
        c.live = null; c.legendmod.playingReplayServer = null;
        for (let i = 0; i < 10; i++) c.addMemory!('r' + i, packets, [], {}, null);
        const legacyRemoved: string[] = [];
        c.RS = { recordingEvicted: (rk) => { legacyRemoved.push(rk); } };
        c.live = 'r0'; c.legendmod.playingReplayServer = 'r1';
        c.RecordedProtocol['r2']._lmSaving = true;
        const legacyKey = c.addMemory!('legacy-new', packets, [], {}, null);
        check('replay eviction: older engine without shared helpers preserves protected entries',
            legacyKey === 'legacy-new' && c.RecordedProtocolArenas.length === 10 &&
            !!c.RecordedProtocol['r0'] && !!c.RecordedProtocol['r1'] && !!c.RecordedProtocol['r2'] && legacyRemoved.length === 1);
    })());
}
/* #146 replay deep paths, each with its real functions of replaystudio.js / replaystudio-ui.js and the
 * rest of the Studio mocked: the transport clock at a turn (LM-DEEP-REPLAY-06), the leave notice's
 * confirmation (05), a save that ends after the recording grew (02), the URL download's library match
 * (01), an Expanding Land clip before its checkpoint was watched (03) and Smart Ramp backwards (07) */
{
    const lmRsSrc = _lmReadSource('LMexpress/modules/replaystudio.js').replace(/\r\n/g, '\n');
    const ast = sourceAst.symbols(lmRsSrc, 'replaystudio.js');
    const lmRsUiSrc = _lmReadSource('LMexpress/modules/replaystudio/replaystudio-ui.js').replace(/\r\n/g, '\n');
    const uiAst = sourceAst.symbols(lmRsUiSrc, 'replaystudio-ui.js');
    const load = (c: Record<string, unknown>, parts: string[]): Record<string, unknown> => {
        /* this realm's buffers (the fixtures' packets pass instanceof ArrayBuffer there) */
        Object.assign(c, { ArrayBuffer, Uint8Array, Uint32Array, DataView, JSON });
        c['window'] = c;
        vm.createContext(c);
        vm.runInContext(withNeed(lmRsSrc, parts.join('\n')), c);
        return c;
    };
    type Fn = (...a: unknown[]) => unknown;
    /* 06: forwards at 1500 ms (packets at 0, 1000, 2000; two handled), then backwards: from 1500 ms */
    {
        const P = { driving: true, playing: true, pos: 2, speed: 1, dir: 1, baseT: 1000, baseWall: 0, resumeT: null as number | null, ff: null, timer: 0 };
        const c = load({
            P, REC: { key: 'k', n: 3, t: [0, 1000, 2000], side: { start: 0 } }, performance: { now: () => 500 },
            cancelPendingSelection() { }, rejectPendingJoin() { }, urlJob: { cancel() { } }, active: () => true, startReplay() { }, seekTo() { }, atEnd() { },
            setPaused() { }, tick() { }, ui() { }, overlayOn() { }, clearTimeout() { }
        }, ['tAt', 'vNow', 'committedTime', 'play'].map((n) => ast.symbol('/' + n)));
        (c['play'] as Fn)(-1);
        check('#146 LM-DEEP-REPLAY-06: a turn while playing goes on from the playback\'s time (1500 ms), not the last packet\'s (' + P.baseT + ')', P.baseT === 1500 && P.dir === -1 && P.resumeT === null);
        for (const speed of [0.25, 1, 4]) {
            Object.assign(P, { dir: -1, speed, baseT: 1000, baseWall: 500 - 500 / speed, resumeT: null });
            (c['play'] as Fn)(1);
            check('RA-10-01: reverse to forward preserves 500 ms at ' + speed + 'x (' + P.baseT + ')',
                P.baseT === 500 && P.dir === 1 && P.resumeT === null);
        }
    }
    /* 05: the notice given for recording A on connection 1 does not let recording B join on connection 2 */
    {
        let now = 10000, joins = 0;
        const notices: string[] = [], recs: Record<string, unknown[]> = { A: [], B: [] };
        const lm: { _connectSeq: number; socket: object } = { _connectSeq: 1, socket: {} };
        const c = load({
            Date: { now: () => now }, P: { pending: null }, LM: () => lm, recArr: (k: string) => recs[k] || null, inReplayOf: () => false, inReplay: () => false,
            urlPlan: () => 'ask', toast: (_k: string, m: string) => { notices.push(m); }, T: (k: string) => k, application: {},
            $: () => ({ val() { }, trigger() { joins++; } })
        }, [ast.through('/leaveOk', 'startReplay')]);
        const start = c['startReplay'] as Fn;
        start('A', 0, true);
        now = 11000; lm._connectSeq = 2; lm.socket = {};
        start('B', 0, true);
        const replaced = joins;
        now = 11500;
        start('B', 0, true);
        const pend = (c['P'] as { pending: { key?: string } | null }).pending;
        check('#146 LM-DEEP-REPLAY-05: the leave notice confirms one recording on one live connection (' + notices.length + ' notices, ' + joins + ' joins)',
            replaced === 0 && notices.length === 2 && joins === 1 && !!pend && pend.key === 'B');
    }
    /* RA-10-04: changing selection invalidates the consent even if A is selected again.
     * A negative wall-clock age is not a valid confirmation. Re-selecting A is harmless. */
    {
        let now = 10000, joins = 0;
        const recs: Record<string, unknown[]> = { A: [], B: [] };
        const lm = { _connectSeq: 1, socket: {} };
        const c = load({
            Date: { now: () => now }, P: { pending: null, driving: false }, REC: { key: 'A', arr: recs['A'] },
            LM: () => lm, recArr: (k: string) => recs[k] || null, inReplayOf: () => false, inReplay: () => false,
            urlPlan: () => 'ask', toast() { }, T: (k: string) => k, application: {}, RS: {},
            $: () => ({ val() { }, trigger() { joins++; } }), ui() { }, cancelPendingSelection() { }, urlJob: { cancel() { } }
        }, [ast.through('/leaveOk', 'startReplay'), ast.symbol('/select')]);
        c['openRec'] = (k: string) => { c['REC'] = { key: k, arr: recs[k] }; };
        const start = c['startReplay'] as Fn, choose = c['select'] as Fn;
        start('A', 0, true); choose('B'); choose('A'); now = 11000;
        start('A', 0, true);
        const changed = joins === 0;
        now = 10000; start('A', 0, true);
        const rollback = joins === 0;
        choose('A'); now = 10500; start('A', 0, true);
        check('RA-10-04: A-B-A and clock rollback require a fresh warning; same selection can confirm',
            changed && rollback && joins === 1);
    }
    /* RA-10-03: exercise the actual private death handler and canonical replay identity.
     * Normal replay death may present the existing menu but must never send a bot packet. */
    {
        const d = _lmReadSource('LMexpress/engine/core/world/packet-dispatcher.js').replace(/\r\n/g, '\n');
        const a = d.indexOf('_lmOp21() {'), b = d.indexOf('\n        },', a);
        const runtime = _lmReadSource('LMexpress/engine/core/replay/replay-runtime.js').replace(/\r\n/g, '\n');
        const rtAst = sourceAst.symbols(runtime, 'replay-runtime.js');
        for (const quiet of [0, 1, 2]) {
            for (const replay of [false, true]) {
                let sent = 0, menu = 0;
                const bots = { isAlive: true, startedBots: true };
                const c = load({ _lmReplayQuiet: quiet, userBots: bots,
                    connectionBots: { send() { sent++; } }, application: { showMenu() { menu++; } },
                    console: { log() { } }
                }, [rtAst.symbol('/lmIsReplayConn')]);
                const op = vm.runInContext('({' + d.slice(a, b + '\n        }'.length) + '})', c) as { _lmOp21: Fn };
                const conn = { serverType: 'imsolo', ws: replay ? 'wss://imsolo.pro.replay' : 'wss://live.example/replay',
                    play: true, playerCellIDs: [1], _playerCellIDSet: new Set([1]) };
                op._lmOp21.call(conn);
                check('RA-10-03: opcode 21, replay=' + replay + ', quiet=' + quiet,
                    !conn.play && conn.playerCellIDs.length === 0 && conn._playerCellIDSet.size === 0 &&
                    sent === (!quiet && !replay ? 1 : 0) && bots.isAlive === (!!quiet || replay) && menu === (quiet ? 0 : 1));
            }
        }
    }
    /* 02: a save started on a live recording of 11 packets that grew to 13 and ended before the copy was stored */
    pending.push((async () => {
        const saves: Array<(m: { id: string; name: string }) => void> = [];
        const stored: number[] = [];
        const arr = Array.from({ length: 11 }, () => new DataView(new ArrayBuffer(1))) as unknown as DataView[] & { _lmLib?: string; _lmSaving?: boolean };
        const ctl = { live: 'A' as string | null, rp: { A: arr } as Record<string, unknown> };
        const c = load({
            RecordedArenasSpecifications: {}, recArr: (k: string) => ctl.rp[k] || null, liveKey: () => ctl.live, savedSpec: () => [], makeSidecar: () => ({}), sideOut: () => ({}),
            defaultName: () => 'n', buildEntry: (o: { packets: unknown[] }) => { stored.push(o.packets.length); return { meta: {}, data: {} }; },
            libPut: () => new Promise((r) => saves.push(r)), toast() { }, T: (k: string) => k, refreshLibrary() { }, ui() { }, importError() { }, libError() { }
        }, [ast.symbol('/saveMemory')]);
        (c['saveMemory'] as Fn)('A');
        arr.push(new DataView(new ArrayBuffer(1)), new DataView(new ArrayBuffer(1)));
        ctl.live = 'B';
        saves[0]({ id: 'stored-A', name: 'x' });
        await new Promise((r) => setImmediate(r));
        const grown = arr._lmLib;
        (c['saveMemory'] as Fn)('A');
        saves[1]({ id: 'stored-A2', name: 'x' });
        await new Promise((r) => setImmediate(r));
        check('#146 LM-DEEP-REPLAY-02: a recording that grew while its copy was stored stays unsaved; saved again it is (' + stored.join(',') + ')',
            grown === undefined && arr._lmLib === 'stored-A2' && !arr._lmSaving && stored.join(',') === '11,13');
    })());
    /* 01: a link's download (same name, packet count and size as a library entry) uses that entry only
     * when its packets are the same */
    pending.push((async () => {
        const kept: Array<string | null> = [];
        const packed = (b: number): { buf: ArrayBuffer; lens: ArrayBuffer } => ({ buf: new Uint8Array([b, 1, 2]).buffer, lens: new Uint32Array([3]).buffer });
        let storedByte = 65;
        const c = load({
            urlLoader: (o: unknown) => o, fetch() { }, LIMITS: { fileBytes: 1 },
            readLm: (_t: string, _n: string) => ({ entry: { meta: { key: 'same.lm', packets: 11, bytes: 7 }, data: Object.assign(packed(66), { spec: [], side: {} }) } }),
            validateRecord: (m: unknown) => m, libList: () => Promise.resolve([{ id: 'A', key: 'same.lm', packets: 11, bytes: 7 }]),
            libGet: () => Promise.resolve({ meta: {}, data: Object.assign(packed(storedByte), { spec: [], side: {} }) }),
            keepLm: (_n: string, _r: unknown, id: string | null) => { kept.push(id); return 'k'; }, urlOpen() { }
        }, [ast.symbol('/sameEntryData'), ast.symbol('/urlJob')]);
        const done = (c['urlJob'] as { done: (t: string, j: { name: string }, cur: () => boolean) => void }).done;
        done('x', { name: 'same.lm' }, () => true);
        await new Promise((r) => setTimeout(r, 0));
        storedByte = 66;
        done('x', { name: 'same.lm' }, () => true);
        await new Promise((r) => setTimeout(r, 0));
        check('#146 LM-DEEP-REPLAY-01: a download of other packets with the same name, count and size is stored apart; the same packets reuse the entry (' + kept.join(',') + ')',
            kept.length === 2 && kept[0] === null && kept[1] === 'A');
    })());
    /* 03: an Expanding Land clip from In = packet 4 (checkpoint 3; own cell 42 declared at packet 1) */
    {
        const arr = Array.from({ length: 7 }, (_v, i) => { const dv = new DataView(new ArrayBuffer(2)); dv.setUint8(0, 100 + i); return dv; });
        const P = { inMs: 160, outMs: 240, cpRec: null as Record<number, unknown> | null };
        const c = load({
            REC: { key: 'k', n: 7, t: [0, 40, 80, 120, 160, 200, 240], arr, cps: [0, 3], carry: [0, 'el'], own: [1, 42], side: {}, spec: [] },
            P, OPT: { compact: false }, toast() { }, T: (k: string) => k, refreshRec() { }, LM: () => null, cutSide: () => ({ s: [], e: [], c: [], dl: [] }),
            encodeTimes: (x: unknown) => x, recProto: () => '', savedSpec: () => [], defaultName: () => 'n', fmtTime: String
        }, ['isNum', 'posAtTime', 'firstAtOrAfter', 'checkpointBefore', 'cutInterval', 'ownBefore', 'makeClip'].map((n) => ast.symbol('/' + n)));
        const clip = (): number[] => ((c['makeClip'] as Fn)() as { packets: DataView[] }).packets.map((d) => d.getUint8(0) - 100);
        const fresh = clip();
        P.cpRec = { 3: { play: true, isLegendWorld: true, playerCellIDs: [42] } };
        const watched = clip();
        check('#146 LM-DEEP-REPLAY-03: an Expanding Land clip keeps its own cell\'s opcode 32 whether its checkpoint was watched (' + watched.join(',') + ') or not (' + fresh.join(',') + ')',
            fresh.join(',') === '0,1,2,3,4,5,6' && watched.join(',') === '0,1,3,4,5,6');
    }
    /* 07: Smart Ramp at 4x forwards (chosen 0.5x), then backwards: the chosen speed */
    {
        const P = { playing: true, ff: null, dir: 1, speed: 0.5 };
        const c: Record<string, unknown> = {
            P, C: { REC: { marks: [] } }, SPEEDS: [0.25, 0.5, 1, 2, 4], tAt: () => 0, shownPos: () => 0, ui() { },
            setSpeed: (v: number) => { P.speed = v; }
        };
        c['window'] = c;
        vm.createContext(c);
        vm.runInContext(['smartRamp', 'HIGHLIGHT_KINDS', 'computeSmartSpeed', 'toggleSmartRamp', 'rampBase', 'rampOff', 'tickSmartRamp'].map((n) => uiAst.symbol('/' + n)).join('\n'), c);
        (c['toggleSmartRamp'] as Fn)();
        const fwd = P.speed;
        P.dir = -1;
        (c['tickSmartRamp'] as Fn)();
        check('#146 LM-DEEP-REPLAY-07: Smart Ramp is forwards only: backwards plays at the chosen speed (' + fwd + 'x then ' + P.speed + 'x)', fwd === 4 && P.speed === 0.5);
    }
}
/* #269: the analytics checks below run the owner's own stored-write rules (its deferred flush, a refused write kept
 * for the session, the halving): their window.lmStore reads and writes the harness storage itself at each call, with
 * no page store and its own deferred document flush between them (as testHelpers.realLmUtil does); the one stored
 * document itself is checked by settings.js */
type AnStorage = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem?(k: string): void };
const directLmStore = (ls: AnStorage) => ({
    getItem: (k: string) => ls.getItem(k),
    setItem: (k: string, v: string) => { ls.setItem(k, v); },
    removeItem: (k: string) => { if (typeof ls.removeItem === 'function') ls.removeItem(k); }
});
/* The stats of the Replays window (analytics.js): a death is stored after the packet handler that
 * reported it (one deferred flush), at pagehide, or first thing when a view reads the games. */
{
    const store: Record<string, string> = {};
    const timers: Array<() => void> = [];
    const winEvents: Record<string, () => void> = {};
    const handlers: Record<string, (e: Record<string, unknown>) => void> = {};
    const an: Record<string, unknown> = {
        console: { log() { }, warn() { }, error() { } }, Date, Math, JSON, Error, isFinite, Number, String, Array, Object, RegExp,
        localStorage: { getItem: (k: string) => (k in store ? store[k] : null), setItem: (k: string, v: string) => { store[k] = String(v); } },
        setTimeout: (f: () => void) => { timers.push(f); return timers.length; },
        clearTimeout() { },
        addEventListener: (type: string, f: () => void) => { winEvents[type] = f; },
        LMEvents: { on: (type: string, f: (e: Record<string, unknown>) => void) => { handlers[type] = f; }, off() { } },
        /* the page's settings global (analytics' Legend Legacy hand-off reads it, #259) */
        defaultmapsettings: {}
    };
    an['lmStore'] = directLmStore(an['localStorage'] as AnStorage);
    an['window'] = an;
    vm.createContext(an);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/_namespace.js')), an);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/analytics.js')), an);
    const games = (): Array<{ slot?: number }> => { const o = JSON.parse(store['lmAnalyticsGames'] || 'null') as { games?: Array<{ slot?: number }> } | null; return (o && o.games) || []; };
    const unitDeath = (slot: number): void => handlers['playerDied']!({ role: 'unit', slot, msAlive: 20000, mass: 500, context: 'live' });
    const api = an['LMAnalytics'] as { paint(host: unknown, which: string): void };
    unitDeath(2);
    unitDeath(3);
    check('stats: a death is not stored in the packet handler; one flush is queued', !store['lmAnalyticsGames'] && timers.length === 1);
    timers.shift()!();
    check('stats: the flush keeps both records (and the objectives)', games().map((g) => g.slot).join() === '2,3' && !!store['lmAnalyticsGoals']);
    unitDeath(4);
    /* a view drawn before the timer: its reader stores the waiting record first (the view itself
     * needs LM.ui.el, not loaded here; paint catches that) */
    api.paint({ querySelector: () => null, firstChild: null, _lmAnView: null }, 'dash');
    check('stats: a reader sees the record still waiting', games().map((g) => g.slot).join() === '2,3,4');
    timers.shift()!();
    check('stats: the timer after a reader adds nothing twice', games().length === 3);
    unitDeath(5);
    winEvents['pagehide']!();
    check('stats: pagehide stores the record still waiting', games().map((g) => g.slot).join() === '2,3,4,5');
    /* #146 LM-CONCEPT-ANALYTICS-01/02: the real core. A short separate life 2 s after a recorded one (it
     * began after that one ended) is not taken for it, while the same life recorded by both still merges
     * once; a long Multibox life that bridges two runs of lives makes one session, never two overlapping */
    type AG = { t: number; ms: number; peak: number; slot?: number; srv?: string; mode?: string };
    const core = (an['LMAnalytics'] as { core: { mergeGames(a: AG[], b: AG[]): AG[]; sessionsOf(g: AG[]): Array<{ start: number; end: number; n: number }> } }).core;
    const T0 = 1e12, M = 60000;
    const kept = core.mergeGames([{ t: T0 + 100000, ms: 5000, peak: 700 }], [{ t: T0 + 102000, ms: 1500, peak: 100 }]).length;
    const same = core.mergeGames([{ t: T0 + 100000, ms: 5000, peak: 700 }], [{ t: T0 + 101000, ms: 5600, peak: 690 }, { t: T0 + 101500, ms: 6000, peak: 680 }]).length;
    const ss = core.sessionsOf([{ t: T0 + 10 * M, ms: 10 * M, peak: 1 }, { t: T0 + 60 * M, ms: 10 * M, peak: 1 }, { t: T0 + 70 * M, ms: 65 * M, peak: 1, slot: 2 }]);
    check('#146 LM-CONCEPT-ANALYTICS-01/02: a separate short life is kept (' + kept + ' lives), one life recorded twice merges one-to-one (' + same + '), a bridging life gives one session (' +
        ss.map((s) => (s.start - T0) / M + '-' + (s.end - T0) / M + ':' + s.n).join(' ') + ')',
        kept === 2 && same === 2 && ss.length === 1 && ss[0]!.start === T0 && ss[0]!.end === T0 + 70 * M && ss[0]!.n === 3);
    const a: AG = { t: T0 + 100000, ms: 1000, peak: 700, srv: 'a', mode: ':teams' };
    const distinct: AG = { t: T0 + 102000, ms: 1000, peak: 100, srv: 'b', mode: 'Teams' };
    const count = (x: AG, y: AG) => core.mergeGames([x], [y]).length;
    check('#146 RA-18-01: disjoint short lives and incompatible known host/mode stay separate',
        count(a, distinct) === 2 && count(a, { ...distinct, srv: 'a' }) === 2 &&
        count(a, { ...distinct, t: a.t + 500 }) === 2 && count(a, { ...a, mode: 'FFA' }) === 2);
    check('#146 RA-18-01: same life aliases and absent legacy metadata still merge; slots stay independent',
        count(a, { ...a, srv: 'A.', mode: 'Teams' }) === 1 && count(a, { t: a.t, ms: a.ms, peak: a.peak }) === 1 &&
        count(a, { ...a, mode: 'unrecognised historical label' }) === 1 && count(a, { ...a, slot: 2 }) === 2 &&
        count(a, { ...a, ms: 0 }) === 1);
    const long: AG = { ...a, ms: 5000 }, fuzzy: AG = { ...long, t: long.t + 1000 }, exact: AG = { ...long };
    const preferred = core.mergeGames([long], [fuzzy, exact]);
    const reversed = core.mergeGames([long], [exact, fuzzy]);
    const ambiguous = core.mergeGames([{ ...long, t: long.t - 1000 }, { ...long, t: long.t + 1000 }], [exact]);
    const resolved = core.mergeGames([long, { ...long, t: long.t + 1800 }], [exact, { ...long, t: long.t + 600 }]);
    check('#146 RA-18-01: exact death takes priority independently of input order; an ambiguous legacy row stays',
        preferred.length === 2 && preferred.includes(fuzzy) && !preferred.includes(exact) &&
        reversed.length === 2 && reversed.includes(fuzzy) && !reversed.includes(exact) && ambiguous.length === 3 && ambiguous.includes(exact) && resolved.length === 2);
}
/* #265 CRIT-16/17/18 (analytics.js flushPending / the Legend Legacy hand-over): a refused write keeps its records for
 * the session and writes them with the next flush; only the records really stored go on, each with the login its life
 * ended under (never a later one) */
{
    const store: Record<string, string> = {};
    const timers: Array<() => void> = [];
    const winEvents: Record<string, () => void> = {};
    const handlers: Record<string, (e: Record<string, unknown>) => void> = {};
    let refuse = false, maxGames = Infinity;
    let login: { user: string; auth: string; session: string } | null = { user: 'a1', auth: 'google:A', session: '1' };
    const handed: Array<{ slots: number[]; user: string }> = [];
    const an: Record<string, unknown> = {
        console: { log() { }, warn() { }, error() { } }, Date, Math, JSON, Error, isFinite, Number, String, Array, Object, RegExp, WeakMap,
        localStorage: {
            getItem: (k: string) => (k in store ? store[k] : null),
            setItem: (k: string, v: string) => {
                if (refuse) throw new Error('QuotaExceededError');
                if (k === 'lmAnalyticsGames' && ((JSON.parse(v) as { games: unknown[] }).games.length > maxGames)) throw new Error('QuotaExceededError');
                store[k] = String(v);
            }
        },
        setTimeout: (f: () => void) => { timers.push(f); return timers.length; },
        clearTimeout() { },
        addEventListener: (type: string, f: () => void) => { winEvents[type] = f; },
        LMEvents: { on: (type: string, f: (e: Record<string, unknown>) => void) => { handlers[type] = f; }, off() { } },
        defaultmapsettings: {},
        LM: { settings: { cloudLogin: () => login } },
        LMLegendLegacy: { lives: (list: Array<{ slot?: number }>, who: { user: string }) => { handed.push({ slots: list.map(g => g.slot || 0), user: who.user }); } }
    };
    an['lmStore'] = directLmStore(an['localStorage'] as AnStorage);
    an['window'] = an;
    vm.createContext(an);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/_namespace.js')), an);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/analytics.js')), an);
    const stored = (): number[] => ((JSON.parse(store['lmAnalyticsGames'] || 'null') as { games?: Array<{ slot?: number }> } | null)?.games || []).map(g => g.slot || 0);
    const unitDeath = (slot: number): void => handlers['playerDied']!({ role: 'unit', slot, msAlive: 20000, mass: 500, context: 'live' });
    const flush = (): void => { while (timers.length) timers.shift()!(); };
    /* CRIT-17: three lives while the storage refuses every write; the storage comes back; the next life's flush */
    refuse = true;
    unitDeath(2); unitDeath(3); unitDeath(4);
    flush();
    const whileRefused = stored().join(), handedRefused = handed.length;
    refuse = false;
    unitDeath(5);
    flush();
    check('#265 CRIT-17 a refused write keeps its lives for the session: nothing is stored or handed over while refused; the next flush stores all four (' + stored().join() + ') and hands them over once',
        whileRefused === '' && handedRefused === 0 && stored().join() === '2,3,4,5' && JSON.stringify(handed) === JSON.stringify([{ slots: [2, 3, 4, 5], user: 'a1' }]));
    /* pagehide tries the refused ones again without a new life */
    refuse = true;
    unitDeath(6);
    flush();
    refuse = false;
    winEvents['pagehide']!();
    check('#265 CRIT-17 pagehide writes the lives a refused write kept', stored().join() === '2,3,4,5,6');
    /* CRIT-18: the storage takes at most 7 games: three new lives, the halving keeps the newest of them */
    for (const k of Object.keys(store)) delete store[k];
    handed.length = 0;
    maxGames = 1;
    unitDeath(7); unitDeath(8); unitDeath(9);
    flush();
    check('#265 CRIT-18 only the lives really stored go to Legend Legacy: the storage kept 1 of 3 (' + stored().join() + '), 1 is handed over, not 3',
        stored().join() === '9' && JSON.stringify(handed) === JSON.stringify([{ slots: [9], user: 'a1' }]));
    maxGames = Infinity;
    /* CRIT-16: a life that ended under A, flushed after the login changed to B, is not B's; a life that ended under B is */
    handed.length = 0;
    unitDeath(10);
    login = { user: 'b2', auth: 'google:B', session: '1' };
    unitDeath(11);
    flush();
    login = null;
    unitDeath(12);
    login = { user: 'b2', auth: 'google:B', session: '1' };
    flush();
    check('#265 CRIT-16 a life goes to the login it ended under only: A\'s life flushed while B is signed in is not handed over (it stays stored locally), B\'s own is; a life that ended signed out goes to nobody',
        JSON.stringify(handed) === JSON.stringify([{ slots: [11], user: 'b2' }]) && stored().slice(-3).join() === '10,11,12');
}
/* #265 CRIT-17/18 with the page store (#269): the store takes a write into its one document and writes that later;
 * a life goes to Legend Legacy only once lmStore.flush() confirms the write, never while the browser refuses it */
{
    const store: Record<string, string> = {};
    const timers: Array<() => void> = [];
    const winEvents: Record<string, Array<() => void>> = {};
    const handlers: Record<string, (e: Record<string, unknown>) => void> = {};
    let refuse = false;
    const handed: number[][] = [];
    const an: Record<string, unknown> = {
        console: { log() { }, warn() { }, error() { } }, Date, Math, JSON, Error, isFinite, Number, String, Array, Object, RegExp, WeakMap,
        localStorage: {
            getItem: (k: string) => (k in store ? store[k] : null),
            setItem: (k: string, v: string) => { if (refuse) throw new Error('QuotaExceededError'); store[k] = String(v); },
            removeItem: (k: string) => { delete store[k]; }
        },
        setTimeout: (f: () => void) => { timers.push(f); return timers.length; },
        clearTimeout() { },
        addEventListener: (type: string, f: () => void) => { (winEvents[type] = winEvents[type] || []).push(f); },
        LMEvents: { on: (type: string, f: (e: Record<string, unknown>) => void) => { handlers[type] = f; }, off() { } },
        defaultmapsettings: {},
        LM: { settings: { cloudLogin: () => ({ user: 'a1', auth: 'google:A', session: '1' }) } },
        LMLegendLegacy: { lives: (list: Array<{ slot?: number }>) => { handed.push(list.map(g => g.slot || 0)); } }
    };
    an['window'] = an;
    vm.createContext(an);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/_namespace.js')), an);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/analytics.js')), an);
    const pageStore = an['lmStore'] as { getItem(k: string): string | null };
    pageStore.getItem('lmAnalyticsGames');
    const stored = (): number[] => {
        const doc = JSON.parse(store['lmStore'] || '{}') as { lmAnalyticsGames?: { games?: Array<{ slot?: number }> } };
        return ((doc.lmAnalyticsGames && doc.lmAnalyticsGames.games) || []).map(g => g.slot || 0);
    };
    const unitDeath = (slot: number): void => handlers['playerDied']!({ role: 'unit', slot, msAlive: 20000, mass: 500, context: 'live' });
    /* the timers queued now; the store re-queues a refused write for its own backoff retry (#264), which would never end a drain-until-empty loop while the storage refuses */
    const flush = (): void => { for (let n = timers.length; n > 0 && timers.length; n--) timers.shift()!(); };
    /* the browser refuses the document's write: the store took the life, the disk did not */
    refuse = true;
    unitDeath(2);
    flush();
    const refusedHand = JSON.stringify(handed), refusedStored = stored().join();
    /* the storage comes back; pagehide flushes: the write is confirmed, then the hand-over */
    refuse = false;
    (winEvents['pagehide'] || []).forEach((f) => f());
    const afterPagehide = JSON.stringify(handed), storedPagehide = stored().join();
    /* refused again, then the next life's flush is confirmed: both go on, once */
    refuse = true;
    unitDeath(3);
    flush();
    refuse = false;
    unitDeath(4);
    flush();
    check('#265 CRIT-17/18 with the store (#269): a refused write hands nothing over (' + refusedHand + ', stored ' + refusedStored + '); a confirmed flush hands the life over once (pagehide: ' +
        afterPagehide + ', then ' + JSON.stringify(handed) + ', stored ' + stored().join() + ')',
        refusedHand === '[]' && refusedStored === '' && afterPagehide === '[[2]]' && storedPagehide === '2' &&
        JSON.stringify(handed) === '[[2],[3,4]]' && stored().join() === '2,3,4');
    /* #265 CRIT-ANALYTICS-CONCURRENT-LOSS: a second tab on the same storage. Both read the document, both record a
     * life, one flushes, the other gets the storage event while its section is changed, then flushes: both lives stay
     * stored once and each tab hands over its own (both orders; a refused flush of the second tab, then its recovery) */
    const winEvents2: Record<string, Array<(e?: unknown) => void>> = {};
    const timers2: Array<() => void> = [];
    const handlers2: Record<string, (e: Record<string, unknown>) => void> = {};
    const handed2: number[][] = [];
    const an2: Record<string, unknown> = Object.assign({}, an, {
        setTimeout: (f: () => void) => { timers2.push(f); return timers2.length; },
        addEventListener: (type: string, f: (e?: unknown) => void) => { (winEvents2[type] = winEvents2[type] || []).push(f); },
        LMEvents: { on: (type: string, f: (e: Record<string, unknown>) => void) => { handlers2[type] = f; }, off() { } },
        LMLegendLegacy: { lives: (list: Array<{ slot?: number }>) => { handed2.push(list.map(g => g.slot || 0)); } }
    });
    an2['window'] = an2;
    delete an2['lmStore']; delete an2['LmStore']; delete an2['lmUtil']; delete an2['_lmAnalyticsLoaded'];
    vm.createContext(an2);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/_namespace.js')), an2);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/analytics.js')), an2);
    (an2['lmStore'] as { getItem(k: string): string | null }).getItem('lmAnalyticsGames');
    const storageTo = (ev: Record<string, Array<(e?: unknown) => void>>): void => (ev['storage'] || []).forEach((f) => f({ key: 'lmStore', newValue: store['lmStore'] || null }));
    const flush2 = (): void => { for (let n = timers2.length; n > 0 && timers2.length; n--) timers2.shift()!(); };
    const death2 = (slot: number): void => handlers2['playerDied']!({ role: 'unit', slot, msAlive: 20000, mass: 500, context: 'live' });
    const sorted = (): string => stored().slice().sort((a, b) => a - b).join();
    handed.length = 0;
    /* A first: A writes 5, B (its section changed, 6 waiting in the store) gets the event, then writes */
    unitDeath(5); death2(6);
    flush();
    storageTo(winEvents2);
    flush2();
    const aFirst = sorted();
    /* B first, then A gets the event and writes */
    storageTo(winEvents);
    unitDeath(7); death2(8);
    flush2();
    storageTo(winEvents);
    flush();
    const bFirst = sorted();
    /* B's write refused while A writes 9; B recovers on its next flush (pagehide) with 10 kept */
    storageTo(winEvents2);
    unitDeath(9);
    refuse = true; death2(10); flush2(); refuse = false;
    flush();
    storageTo(winEvents2);
    (winEvents2['pagehide'] || []).forEach((f) => f());
    const recovered = sorted();
    /* the merge itself: one identity once, a record this tab read and pruned stays out */
    const mergeGames = ((an2['lmStore'] as unknown as { mergers?: Record<string, (m: unknown, t: unknown, b: unknown) => unknown> }).mergers || {})['lmAnalyticsGames'];
    const rec = (t: number, slot: number) => ({ src: 'lm', t, ms: 1000, peak: 500, slot });
    const m = (mergeGames ? mergeGames({ v: 1, games: [rec(2000, 3), rec(3000, 4)] }, { v: 1, games: [rec(1000, 2), rec(2000, 3), rec(3000, 4), rec(4000, 5)] }, { v: 1, games: [rec(1000, 2), rec(2000, 3)] }) : { games: [] }) as { games: Array<{ slot: number }> };
    check('#265 CRIT-ANALYTICS-CONCURRENT-LOSS two tabs: both tabs\' lives stay stored once (A first: ' + aFirst + ', B first: ' + bFirst + ', after a refused write: ' + recovered +
        '), each tab hands over only its own (A ' + JSON.stringify(handed) + ', B ' + JSON.stringify(handed2) + '); the merge keeps one identity once and leaves out a pruned one (' + m.games.map(g => g.slot).join() + ')',
        aFirst === '2,3,4,5,6' && bFirst === '2,3,4,5,6,7,8' && recovered === '2,3,4,5,6,7,8,9,10' &&
        JSON.stringify(handed) === '[[5],[7],[9]]' && JSON.stringify(handed2) === '[[6],[8],[10]]' && m.games.map(g => g.slot).join() === '3,4,5');
    /* #265 (review 7748083105): a merge that cannot resolve the conflict (it throws) leaves the other tab's newer section
     * stored and acknowledges nothing; once it can merge again, both tabs' lives are stored and B hands its own over */
    const store2 = an2['lmStore'] as { merge(k: string, fn: (m: unknown, t: unknown, b: unknown) => unknown): void, flush(): boolean };
    handed.length = 0; handed2.length = 0;
    store2.merge('lmAnalyticsGames', () => { throw new Error('unresolved'); });
    unitDeath(11); death2(12);
    /* B writes before the storage event of A's write reaches it */
    flush();
    flush2();
    const heldFlush = store2.flush(), heldStored = sorted(), heldHand = JSON.stringify(handed2);
    if (mergeGames) store2.merge('lmAnalyticsGames', mergeGames);
    (winEvents2['pagehide'] || []).forEach((f) => f());
    check('#265 unresolved merge: the newer stored section stays (' + heldStored + '), the flush is not confirmed (' + heldFlush + '), B hands nothing over (' + heldHand +
        '); merged later: ' + sorted() + ', B ' + JSON.stringify(handed2),
        heldFlush === false && heldStored === '2,3,4,5,6,7,8,9,10,11' && heldHand === '[]' && sorted() === '2,3,4,5,6,7,8,9,10,11,12' && JSON.stringify(handed2) === '[[12]]');
}
/* #270 STAT-01: the real saveGoals of analytics.js says whether the objectives were stored, and the Add button keeps the
 * typed target (returns before it clears the field) when they were not */
{
    const anSrc = _lmReadSource('LMexpress/modules/analytics.js').replace(/\r\n/g, '\n');
    const c: Record<string, unknown> = {};
    vm.createContext(c);
    vm.runInContext('var ok = true, sets = 0, KEY_GOALS = "lmAnalyticsGoals"; function writable() { return ok; } var U = { lsSetJson: function () { sets++; return true; } };\n' +
        sourceAst.symbols(anSrc, 'analytics.js').symbol('saveGoals'), c);
    const r1 = vm.runInContext('saveGoals({})', c), r2 = vm.runInContext('ok = false; [saveGoals({}), sets].join()', c);
    const keepsDraft = /if \(!saveGoals\(s2\) \|\| !storeConfirmed\(\)\) \{\s*toast\([^;]*;\s*return;\s*\}[\s\S]{0,300}inp\.value = '';/.test(anSrc);
    check('#270 STAT-01: saveGoals reports a refused write; Add keeps the typed objective when it was not stored (' + [r1, r2, keepsDraft].join() + ')',
        r1 === true && r2 === 'false,1' && keepsDraft);
}
/* The recorded life of the main player (analytics.js recorder): its trace is P1's own place, never the
 * player you control (a focused multibox unit) or the camera, in the server's orientation also with Rotate
 * Map (#146 LM-ANALYTICS-01, LM-COMB-AN-FOCUS-01, LM-COMB-AN-FLIP-01); a split is judged on the masses seen
 * within its 5 s, not on the first one after them (#146 LM-ANALYTICS-03) */
{
    const store: Record<string, string> = {};
    const timers: Array<() => void> = [];
    const handlers: Record<string, (e: Record<string, unknown>) => void> = {};
    let now = 1000;
    /* P1 stands still at (-400, 0) (server); P2, focused, at (400, 400); a 1000 map centred on 0 */
    const p1 = { x: -400, y: 0 };
    const LMc = {
        mapSize: 1000, mapOffset: 500, mapOffsetX: 0, mapOffsetY: 0, isLegendWorld: false, playerX: 0, playerY: 0, playerCells: [{}], playerSize: 100, play: true, _lmLastWorldUpdate: 0,
        vector: [[0, 0], [1, 0]], vnr: 0, serverType: 'agario', translateX: (v: number) => -v, translateY: (v: number) => -v
    };
    const an: Record<string, unknown> = {
        console: { log() { }, warn() { }, error() { } }, Math, JSON, Error, isFinite, Number, String, Array, Object, RegExp,
        Date: class extends Date { static override now() { return now; } } as DateConstructor,
        localStorage: { getItem: (k: string) => (k in store ? store[k] : null), setItem: (k: string, v: string) => { store[k] = String(v); } },
        setTimeout: (f: () => void) => { timers.push(f); return timers.length; },
        clearTimeout() { }, addEventListener() { },
        LMEvents: { on: (type: string, f: (e: Record<string, unknown>) => void) => { handlers[type] = f; }, off() { } },
        legendmod: LMc,
        lmMyPosition: () => ({ x: 400, y: 400, mass: 2000 }),
        lmPlayerPoint: (main: boolean, _s: boolean, out: { x: number, y: number, mass: number }) => { out.x = main ? p1.x : 400; out.y = main ? p1.y : 400; out.mass = main ? 500 : 2000; return out; },
        defaultmapsettings: {}
    };
    an['lmStore'] = directLmStore(an['localStorage'] as AnStorage);
    an['window'] = an;
    vm.createContext(an);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/_namespace.js')), an);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/analytics.js')), an);
    const live = { context: 'live' };
    const mass = (t: number, m: number, stamp = t): void => {
        now = t; LMc._lmLastWorldUpdate = stamp; handlers['massUpdate']!({ ...live, mass: m });
    };
    handlers['spawn']!({ ...live, time: 1000 });
    mass(1000, 500);
    /* Rotate Map mirrors X: P1's drawn place is now (400, 0), the server's still (-400, 0) */
    LMc.vnr = 1; p1.x = 400;
    mass(2000, 500);
    now = 3000; handlers['death']!({ ...live, time: 3000, mass: 0, msAlive: 2000 });
    while (timers.length) timers.shift()!();
    const tracks = (JSON.parse(store['lmAnalyticsTracks'] || 'null') as { tracks?: Array<{ p: string; frame?: string; t: number; map: number; shape: string; s: string; d: string }> } | null)?.tracks || [];
    const trace = tracks.length ? tracks[tracks.length - 1]!.p : '';
    check('#146 LM-ANALYTICS-01 / LM-COMB-AN-FOCUS-01 / LM-COMB-AN-FLIP-01: a still P1 keeps one place in its trace with P2 focused and the map mirrored (' + trace + ')',
        trace === 'GgGg');
    type AG = { t: number; ms: number; peak: number; slot?: number; mk?: string; mode?: string; src?: string; spl?: number; splKnown?: number; splBad?: number; splLoss?: number };
    type TR = { p: string; frame?: string; t: number; map: number; shape: string; s: string; d: string };
    const core = (an['LMAnalytics'] as { core: {
        goalProgress(g: { type: string; target: number; mk?: string }, a: AG[], from: number, to: number): { value: number; done: boolean };
        historicalPlayMinutes(a: AG[], mode: string): number[];
        generateDaily(a: AG[], key: string, pb: null, opts: { mode: string }): Array<{ type: string; target: number }>;
        sanitizeGame(g: unknown): AG; coachScores(g: AG): { splits: number | null };
        sanitizeTrack(t: unknown): TR; selectHeatTracks(t: TR[], map: number, frame: string, n: number): TR[];
    } }).core;
    const M = 60000, boundary = new Date(2026, 11, 9).getTime();
    const cross: AG = { t: boundary + M, ms: 60 * M, peak: 100, mode: 'FFA' };
    const parallel: AG[] = [1, 2, 3].map(slot => ({ t: boundary + 10 * M, ms: 10 * M, peak: 100, slot, mode: 'FFA' }));
    const goal = { type: 'playtime', target: 20, mk: 'ffa' };
    const clipped = core.goalProgress(goal, [cross], boundary, boundary + 10 * M);
    const union = core.goalProgress(goal, parallel.concat([{ ...parallel[0]!, t: boundary + 20 * M, ms: 5 * M }, { ...parallel[0]!, mode: 'Teams', t: boundary + 30 * M, ms: 20 * M }]), boundary, boundary + 30 * M);
    check('#146 playtime: cross-midnight/custom clipping, parallel slots, idle gaps, and mode filtering', clipped.value === 1 && !clipped.done && union.value === 15 && !union.done);
    check('#146 playtime: historical days use the same local-midnight union', typeof core.historicalPlayMinutes === 'function' && JSON.stringify(core.historicalPlayMinutes([cross, ...parallel], 'ffa')) === '[59,10]');
    const calibration: AG[] = [];
    for (let d = 0; d < 2; d++) {
        const start = boundary + d * 86400000 + 10 * M;
        for (let i = 0; i < 5; i++) calibration.push({ src: 'lm', t: start + (15 * i + 10) * M, ms: 10 * M, peak: 100, mode: 'FFA' });
        calibration.push({ src: 'lm', slot: 2, t: start + 70 * M, ms: 70 * M, peak: 100, mode: 'FFA' });
    }
    calibration.sort((a, b) => a.t - b.t);
    check('#146 playtime: historical target includes time covered by another slot, not idle or overlapping slot-minutes',
        core.generateDaily(calibration, '2026-12-11', null, { mode: 'ffa' }).find(g => g.type === 'playtime')?.target === 70);
    const future = core.goalProgress(goal, [{ ...cross, t: boundary + 10 * M, ms: 10 * M }], boundary, boundary + 3 * M);
    check('#146 playtime: upper window boundary clips recorded intervals', future.value === 3);
    const recorded = tracks[tracks.length - 1]!;
    const legacy = core.sanitizeTrack({ ...recorded, frame: undefined, p: 'AAGg' });
    const current = core.sanitizeTrack(recorded);
    check('#146 heatmaps: new server provenance survives; legacy positions unchanged and not combined',
        recorded.frame === 'server' && current.frame === 'server' && legacy.frame === 'legacy' && legacy.p === 'AAGg' &&
        typeof core.selectHeatTracks === 'function' && core.selectHeatTracks([legacy, current], current.map, 'server', 25).length === 1 && core.selectHeatTracks([legacy, current], current.map, 'legacy', 25)[0] === legacy);
    /* Fully observed split: 50 mass at 14.999 s counts; 20 at exactly 15 s does not.
     * A later sparse split has no evidence in its window; a third ends in death inside it. */
    LMc.vnr = 0; p1.x = -400;
    handlers['spawn']!({ ...live, time: 9000 });
    mass(9750, 100);
    now = 10000; handlers['split']!({ ...live, time: 10000 });
    for (let t = 10250; t <= 14750; t += 250) mass(t, 100);
    mass(14999, 50); mass(15000, 20);
    mass(19750, 100); now = 20000; handlers['split']!({ ...live, time: 20000 });
    mass(25000, 20);
    mass(29750, 100); now = 30000; handlers['split']!({ ...live, time: 30000 });
    now = 31000; handlers['death']!({ ...live, time: 31000, mass: 0, msAlive: 22000 });
    while (timers.length) timers.shift()!();
    const games = (JSON.parse(store['lmAnalyticsGames'] || 'null') as { games?: Array<AG> } | null)?.games || [];
    const last = games[games.length - 1];
    check('#146 split coverage: observed half loss, unknown sparse split, confirmed death loss',
        !!last && last.spl === 3 && last.splKnown === 2 && last.splBad === 2 && Math.abs((last.splLoss || 0) - 0.75) < 1e-9);
    const old = core.sanitizeGame({ src: 'lm', t: boundary, ms: M, peak: 100, spl: 2, splBad: 0, splLoss: 0 });
    const unknown = core.sanitizeGame({ ...old, splKnown: 0 });
    check('#146 split coverage: legacy counters retained, unknown-only splits excluded from score', old.spl === 2 && old.splKnown === undefined && core.coachScores(old).splits === null && core.coachScores(unknown).splits === null);
    handlers['spawn']!({ ...live, time: 40000 });
    mass(40000, 100); now = 41001; handlers['split']!({ ...live, time: 41001 });
    for (let t = 41250; t < 46001; t += 250) mass(t, 100);
    now = 46001; handlers['death']!({ ...live, time: now, mass: 0, msAlive: 6001 });
    while (timers.length) timers.shift()!();
    const stale = (JSON.parse(store['lmAnalyticsGames']) as { games: AG[] }).games.slice(-1)[0]!;
    check('#146 split coverage: stale pre-split baseline and exact-boundary death remain unknown', stale.spl === 1 && stale.splKnown === 0);
    handlers['spawn']!({ ...live, time: 50000 });
    mass(50000, 100); now = 50250; handlers['split']!({ ...live, time: now });
    mass(50500, 100); mass(54000, 100); mass(55250, 100);
    now = 56000; handlers['death']!({ ...live, time: now, mass: 0, msAlive: 6000 });
    while (timers.length) timers.shift()!();
    const gap = (JSON.parse(store['lmAnalyticsGames']) as { games: AG[] }).games.slice(-1)[0]!;
    check('#146 split coverage: a gap in the middle invalidates apparent success', gap.spl === 1 && gap.splKnown === 0);
    handlers['spawn']!({ ...live, time: 60000 });
    mass(60000, 100); now = 60250; handlers['split']!({ ...live, time: now });
    for (let t = 60500; t < 65250; t += 250) mass(t, 100);
    now = 65250; handlers['death']!({ ...live, time: now, mass: 0, msAlive: 5250 });
    while (timers.length) timers.shift()!();
    const observed = (JSON.parse(store['lmAnalyticsGames']) as { games: AG[] }).games.slice(-1)[0]!;
    check('#146 split coverage: a fully observed split ending at the exact boundary is not a death loss', observed.spl === 1 && observed.splKnown === 1 && observed.splBad === 0 && observed.splLoss === 0);
    LMc.vector = [];
    handlers['spawn']!({ ...live, time: 70000 }); mass(70000, 100);
    now = 71000; handlers['death']!({ ...live, time: now, mass: 0, msAlive: 1000 });
    while (timers.length) timers.shift()!();
    const uncertain = (JSON.parse(store['lmAnalyticsTracks']) as { tracks: TR[] }).tracks.slice(-1)[0]!;
    check('#146 heatmaps: a track without explicit rotation data is not labelled canonical', uncertain.frame === 'legacy');
    /* The event producer runs on the render path. A render tick is not proof of a new world packet. */
    LMc.vector = [[0, 0], [1, 0]];
    const scenarios = ['render-only stall', 'normal coverage', 'late network resume', 'no world stamp', 'stale baseline', 'death with valid baseline', 'exact endpoint', 'packet repeats then resumes', 'future stamp'];
    scenarios.forEach(function (name, i) {
        const start = 80000 + i * 10000, split = start + 250;
        now = start; handlers['spawn']!({ ...live, time: start });
        const baseline = name === 'no world stamp' ? 0 : name === 'stale baseline' ? start - 1500 : name === 'future stamp' ? start + 1000 : start;
        mass(start, 100, baseline);
        now = split; handlers['split']!({ ...live, time: split });
        for (let t = split + 250; t < split + 5000; t += 250) {
            const stamp = name === 'render-only stall' ? start : name === 'no world stamp' ? 0 :
                name === 'late network resume' && t < split + 3000 ? start : name === 'packet repeats then resumes' && t < split + 500 ? start :
                name === 'future stamp' ? t + 100 : t;
            mass(t, name === 'normal coverage' && t === split + 4750 ? 50 : 100, stamp);
            if (name === 'death with valid baseline' && t === split + 250) break;
        }
        now = split + (name === 'death with valid baseline' ? 500 : 5000);
        handlers['death']!({ ...live, time: now, mass: 0, msAlive: now - start });
        while (timers.length) timers.shift()!();
        const saved = (JSON.parse(store['lmAnalyticsGames']) as { games: AG[] }).games.slice(-1)[0]!;
        const expected = name === 'normal coverage' ? [1, 1, 0.5] : name === 'death with valid baseline' ? [1, 1, 1] :
            name === 'exact endpoint' || name === 'packet repeats then resumes' ? [1, 1, 0] : [1, 0, 0];
        check('#146 RA-18-04 committed-world split coverage: ' + name,
            JSON.stringify([saved.spl, saved.splKnown, saved.splLoss]) === JSON.stringify(expected));
    });

    /* #146 RA-18-03: stale playerSize without cells, !play while P2 alive, and NaN viewXTrue never record camera coordinates */
    const LMcView = LMc as Record<string, unknown>;
    LMcView['playerX'] = 400; LMcView['playerY'] = 400;
    const prevPlayerPt = an['lmPlayerPoint'];
    an['lmPlayerPoint'] = () => ({ x: 400, y: 400, mass: 100 });
    const countTracks = (): number => ((JSON.parse(store['lmAnalyticsTracks'] || 'null') as { tracks?: unknown[] } | null)?.tracks || []).length;
    const tracksBefore = countTracks();
    LMc.playerCells = []; LMc.playerSize = 100; LMc.play = true; LMcView['viewXTrue'] = 0; LMcView['viewYTrue'] = 0;
    handlers['spawn']!({ ...live, time: 200000 }); mass(200000, 100);
    LMc.playerCells = [{}]; LMc.play = false;
    mass(201000, 100);
    LMc.play = true; LMcView['viewXTrue'] = NaN; LMcView['viewYTrue'] = 0;
    mass(202000, 100);
    now = 203000; handlers['death']!({ ...live, time: now, mass: 0, msAlive: 3000 });
    while (timers.length) timers.shift()!();
    const afterAdvTracks = (JSON.parse(store['lmAnalyticsTracks'] || 'null') as { tracks: TR[] }).tracks;
    const latestAdv = afterAdvTracks.length > tracksBefore ? afterAdvTracks[afterAdvTracks.length - 1] : null;
    check('#146 RA-18-03: no cells with stale size, !play, or NaN viewXTrue never record camera point',
        !latestAdv || latestAdv.p === '');
    an['lmPlayerPoint'] = prevPlayerPt;
    delete LMcView['viewXTrue']; delete LMcView['viewYTrue']; LMc.playerCells = [{}]; LMc.play = true;
}
/* The account's server match history (Match history view, Expanding Land; stats/history-badges.js):
 * its last reply's games are kept, also while a new request waits. */
{
    const timers: Array<() => void> = [];
    const hb: Record<string, unknown> = {
        console: { log() { }, warn() { }, error() { } }, Date, Math, JSON, Number, String, Array, Object, isFinite,
        setTimeout: (f: () => void) => { timers.push(f); return timers.length; }, clearTimeout() { }, addEventListener() { },
        location: { hostname: 'x' }, document: { getElementById: () => null },
        legendmod: { isLegendWorld: true, isSocketOpen: () => true }, _lwAuth: { state: 'logged_in' }, application: { sendProto: () => true }
    };
    hb['window'] = hb;
    vm.createContext(hb);
    vm.runInContext(_lmReadSource('LMexpress/engine/core/stats/history-badges.js'), hb);
    const games = (): { topPosition: number, playersEaten: number }[] => { const h = hb['_lmServerMatchHistory'] as { games?: { topPosition: number, playersEaten: number }[] } | undefined; return h && h.games ? h.games : []; };
    const reply = hb['_lmMatchHistoryServerReply'] as (m: unknown) => void;
    /* an answer with no request of this account (sent before a logout): not taken */
    reply({ games: [{ topPosition: 1, playersEaten: 9 }] });
    check('match history: an answer with no request of this account is not kept', hb['_lmServerMatchHistory'] === undefined && games().length === 0);
    hb['Date'] = { now: () => Date.now() - 5000 };
    (hb['_lmMatchHistoryServerRequest'] as () => boolean)();
    hb['Date'] = Date;
    reply({ games: [{ topPosition: 1, playersEaten: 6 }] });
    const sent = (hb['_lmMatchHistoryServerRequest'] as () => boolean)();
    const g0 = games()[0];
    check('match history: a new request keeps the last reply\'s games', sent && !!g0 && g0.topPosition === 1 && g0.playersEaten === 6);
}
/* #205 review 7657330812 P2: account A asks, the account switches, B logs in, A's late answer. The request and its
 * answer travel on one ordered socket, the server (LegendWorld client.c, type 1080) answers in order with the account
 * it holds then, and B may ask only once the server confirmed B's login (type 11 sets _lwAuth 'logged_in', its one
 * writer), which it sends after A's answer. So A's answer reaches the client before B can ask, finds no request (the
 * logout cleared it) and is dropped: B's badges never get A's games. A fake ordered socket and server, the real
 * request / reply / availability functions */
{
    type Msg = { type: number, uid?: string, games?: unknown[] };
    const toServer: Msg[] = [], toClient: Msg[] = [];
    const games: Record<string, unknown[]> = { A: [{ topPosition: 1, playersEaten: 25 }], B: [{ topPosition: 3, playersEaten: 2 }] };
    let serverUid: string | null = 'A';
    const serve = () => {
        while (toServer.length) {
            const q = toServer.shift() as Msg;
            if (q.type === 1080 && serverUid) toClient.push({ type: 1081, games: games[serverUid] || [] });
            else if (q.type === 207) serverUid = null;
            else if (q.type === 102) { serverUid = q.uid || null; toClient.push({ type: 11 }); }
        }
    };
    const hb: Record<string, unknown> = {
        console: { log() { }, warn() { }, error() { } }, Date, Math, JSON, Number, String, Array, Object, isFinite,
        setTimeout: () => 0, clearTimeout() { }, addEventListener() { },
        location: { hostname: 'x' }, document: { getElementById: () => null },
        legendmod: { isLegendWorld: true, isSocketOpen: () => true }, _lwAuth: { state: 'logged_in' },
        application: { sendProto: (type: number) => { toServer.push({ type }); return true; } }
    };
    hb['window'] = hb;
    vm.createContext(hb);
    vm.runInContext(_lmReadSource('LMexpress/engine/core/stats/history-badges.js'), hb);
    const request = hb['_lmMatchHistoryServerRequest'] as () => boolean;
    const reply = hb['_lmMatchHistoryServerReply'] as (m: unknown) => void;
    const hist = (): { topPosition: number, playersEaten: number }[] => { const h = hb['_lmServerMatchHistory'] as { games?: { topPosition: number, playersEaten: number }[] } | null | undefined; return h && h.games ? h.games : []; };
    const deliver = () => { while (toClient.length) { const a = toClient.shift() as Msg; if (a.type === 1081) reply({ games: a.games }); else if (a.type === 11) (hb['_lwAuth'] as { state: string }).state = 'logged_in'; } };
    const askedA = request();
    /* logout (agar-auth.js: opcode 207, then _lwResetAuthState, then _clearAccountDomainRuntime clears the history),
     * B's login sent, the login not confirmed yet */
    toServer.push({ type: 207 }); hb['_lwAuth'] = { state: 'idle' }; hb['_lmServerMatchHistory'] = null;
    toServer.push({ type: 102, uid: 'B' }); (hb['_lwAuth'] as { state: string }).state = 'waiting_server';
    const bEarly = request();
    serve();
    const order = toClient.map((x) => x.type).join();
    deliver();
    const afterA = hb['_lmServerMatchHistory'] === null && hist().length === 0;
    const askedB = request(); serve(); deliver();
    const mB = hist();
    const bOwn = askedB && mB.length === 1 && !!mB[0] && mB[0].topPosition === 3 && mB[0].playersEaten === 2; /* B's own game only (A: a win, 25 eaten) */
    /* the source rules this rests on: one writer of 'logged_in' (the type 11 login reply), the logout sends 207 before
     * it resets the login state, and the request needs that state */
    const tsFiles: string[] = [];
    const walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (f.endsWith('.ts')) tsFiles.push(f); } };
    walk(path.join(__dirname, '..', '..', 'LMexpress'));
    const writers = tsFiles.filter((f) => /_lwAuth\.state\s*=\s*['"]logged_in['"]/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.basename(f));
    const protoSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'world', 'proto-account.ts'), 'utf8');
    const oneWriter = writers.join() === 'proto-account.ts' && /_lmProtoLogin\(u\)[\s\S]{0,900}_lwAuth\.state = 'logged_in'/.test(protoSrc);
    const authSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'engine', 'core', 'agar-config', 'agar-auth.ts'), 'utf8');
    const logoutOrder = /setUint8\(0, 207\)[\s\S]{0,200}sendMessage\(logoutView\);\s*\}\s*_lwResetLoginState\(\);/.test(authSrc);
    const gate = /function _lmMhServerAvailable\(\)[\s\S]{0,200}_lwAuth\.state === 'logged_in'/.test(_lmReadSource('LMexpress/engine/core/stats/history-badges.js'));
    check('#205 review P2 match history across an account switch: A asks, logs out, B logs in; B cannot ask before the server confirms its login (type 11, after A\'s answer on the ordered socket), A\'s answer finds no request and is dropped, B gets only its own games; one writer of logged_in, 207 sent before the reset',
        askedA && !bEarly && order === '1081,11' && afterA && bOwn && oneWriter && logoutOrder && gate);
    if (!(askedA && !bEarly && order === '1081,11' && afterA && bOwn && oneWriter && logoutOrder && gate)) console.log('  ' + JSON.stringify({ askedA, bEarly, order, afterA, bOwn, mB, writers, oneWriter, logoutOrder, gate }));
}
/* The old achievement badges are erased (owner order 2026-12-15; read only since #223 B6 before that): history-badges.js
 * has no badge definitions, no record read, no Legacy badges tab and no _lmBadgesSchedule / _lmBadgesOpen; the
 * match history reply writes and toasts nothing; the store lmBadges is deleted once at start by the retired-key
 * removals of feature-loaders.js; no language pack keeps their texts. */
{
    const store = new Map<string, string>();
    const toasts: string[] = [], writes: string[] = [];
    const hb: Record<string, unknown> = {
        console: { log() { }, warn() { }, error() { } }, Date, Math, JSON, Number, String, Array, Object, isFinite,
        setTimeout: () => 0, clearTimeout() { }, addEventListener() { },
        location: { hostname: 'x' }, document: { getElementById: () => null },
        localStorage: { getItem: (k: string) => store.has(k) ? store.get(k) : null, setItem: (k: string, v: string) => { writes.push(k); store.set(k, String(v)); }, removeItem: (k: string) => { writes.push(k); store.delete(k); } },
        toastr: { success: (h: string) => { toasts.push(h); } },
        lmT: (k: string) => k,
        LMi18n: { lang: () => 'en' },
        legendmod: { isLegendWorld: false, user: { userId: 'owner' } }
    };
    hb['window'] = hb;
    vm.createContext(hb);
    vm.runInContext(_lmReadSource('LMexpress/modules/utils/_namespace.js'), hb);
    const hbSrc = _lmReadSource('LMexpress/engine/core/stats/history-badges.js');
    vm.runInContext(hbSrc, hb);
    const gone = ['_lmBadgeDefs', '_lmBdgRead', '_lmBdgLegacy', '_lmDcLegacyHtml', '_lmBadgesSchedule', '_lmBadgesOpen'].every((n) => vm.runInContext('typeof ' + n, hb) === 'undefined') &&
        !/lmBadges'|bdgReq|legacyNote|lm-dc-legacy|'legacy'/.test(hbSrc);
    const tabs = (vm.runInContext('_lmDcTabs', hb) as string[]).join();
    const raw = JSON.stringify({ ag1: { e: ['games1'], f: ['games'], t: 1 } });
    store.set('lmBadges', raw);
    (vm.runInContext('_lmMatchHistoryServerRequest', hb) as () => boolean)();
    (hb['_lmMatchHistoryServerReply'] as (m: unknown) => void)({ games: [{ topPosition: 1, playersEaten: 30 }] });
    const quiet = writes.indexOf('lmBadges') < 0 && toasts.length === 0;
    /* the retired-key removals of feature-loaders.js delete it (bounded: one removeItem, idempotent) */
    const fl = _lmReadSource('LMexpress/engine/core/loader/feature-loaders.js');
    const drop = fl.slice(fl.indexOf('function _dropRetiredFeatureData'), fl.indexOf('_dropRetiredFeatureData();'));
    const dropped = /localStorage\.removeItem\('lmBadges'\)/.test(drop);
    const en = _lmReadSource('languages/lm-en.js');
    const noTexts = !/"bdg(Games|Mass|Eat|Life|Alive|Level|Top|Hunt|Req\w+)"|modules\.daily\.(tabLegacy|legacyNote|legacyNone|legacyNoAccount)/.test(en);
    check('old badges erased: no definitions, record read, Legacy badges tab (tabs ' + tabs + ') or public names; the match history writes and toasts nothing; lmBadges is removed at start; no pack keeps their texts',
        gone && tabs === 'today,month,collection,history' && quiet && dropped && noTexts);
    if (!(gone && tabs === 'today,month,collection,history' && quiet && dropped && noTexts)) console.log('  ' + JSON.stringify({ gone, tabs, quiet, dropped, noTexts, writes, toasts }));
    /* a logout (continuelogout calls _lmBadgesReset): the Daily Challenges entry and window (and the ids of the
     * old Badges button, its window and the trophy line) leave #user-stats; a pending read is dropped (new generation) */
    {
        type El = { id: string, parentNode: { removeChild(e: El): void } | null };
        const host = new Map<string, El>();
        const put = (id: string) => { const e: El = { id, parentNode: { removeChild: (x: El) => { host.delete(x.id); x.parentNode = null; } } }; host.set(id, e); };
        ['lm-daily-challenges', 'lm-daily-modal', 'lm-badges', 'lm-badges-modal', 'lm-live-trophies-profile', 'stats-content'].forEach(put);
        const doc = hb['document'];
        hb['document'] = { getElementById: (id: string) => host.get(id) || null };
        const gen0 = vm.runInContext('_lmDcGen', hb) as number;
        vm.runInContext("_lmDcView.hist = [{ id: 'x' }]; _lmDcView.histScope = 'agario:1';", hb);
        (hb['_lmBadgesReset'] as () => void)();
        const gone = ['lm-daily-challenges', 'lm-daily-modal', 'lm-badges', 'lm-badges-modal', 'lm-live-trophies-profile'].every((id) => !host.has(id)) && host.has('stats-content');
        const forgotten = (vm.runInContext('_lmDcGen', hb) as number) > gen0 && vm.runInContext("_lmDcView.hist.length === 0 && _lmDcView.histScope === ''", hb) === true;
        hb['document'] = doc;
        check('#223 B6 after a logout: the Daily Challenges entry and window (and the old Badges ids) removed, a pending read dropped, the history forgotten', gone && forgotten);
        if (!(gone && forgotten)) console.log('  ' + JSON.stringify({ gone, forgotten, left: [...host.keys()] }));
    }
}
/* #146 LM-MED-CLIP-OWNER / LM-MED-CLIP-END: the real pickVideoMime, stopVideoClip and toggleVideoClip of
 * replaystudio-ui.js. A late error of a stopped clip A leaves the newer clip B recording (its tracks,
 * its timers); a browser-initiated stop of B (its tracks ended) releases the busy state and its timers,
 * still saves the clip, and the next Record click starts a new clip. */
{
    const uiAst = sourceAst.symbols(_lmReadSource('LMexpress/modules/replaystudio/replaystudio-ui.js').replace(/\r\n/g, '\n'), 'replaystudio-ui.js');
    type Trk = { stopped: number; stop(): void };
    type Rec = { state: string; ondataavailable: ((e: { data: { size: number } }) => void) | null; onstop: (() => void) | null; onerror: (() => void) | null; start(): void; stop(): void; tracks: Trk[] };
    const recs: Rec[] = [];
    const live = new Set<number>();
    const deadlines = new Map<number, { run: () => void; ms: number }>();
    let tid = 0, downloads = 0, toasts = 0;
    class MockCanvasElement {
        isConnected = true;
        width = 100;
        height = 100;
        style: Record<string, string> = {};
        captureStream() { const tr: Trk = { stopped: 0, stop() { tr.stopped++; } }; return { tracks: [tr], getTracks: () => [tr] }; }
    }
    const mockCanvas = new MockCanvasElement();
    const cx: Record<string, unknown> = {
        console, Date, Array, Object, String,
        HTMLCanvasElement: MockCanvasElement,
        MediaRecorder: Object.assign(function (this: Rec, s: { tracks: Trk[] }) {
            this.state = 'inactive'; this.ondataavailable = null; this.onstop = null; this.onerror = null; this.tracks = s.tracks;
            this.start = () => { this.state = 'recording'; };
            this.stop = () => { this.state = 'inactive'; };            /* onstop is delivered later by the test */
            recs.push(this);
        }, { isTypeSupported: () => true }),
        Blob: function () { return { size: 5 }; }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() { } },
        document: {
            getElementById: (id: string) => (id === 'canvas' ? mockCanvas : null),
            createElement: () => ({ style: {}, click() { downloads++; }, remove() { } }), body: { appendChild() { } }
        },
        /* the clip's timers come from window.setTimeout / setInterval and are cleared by the globals */
        setTimeout: () => 0, clearTimeout: (h: number) => { live.delete(h); deadlines.delete(h); }, clearInterval: (h: number) => { live.delete(h); },
        toast: () => { toasts++; }, T: (k: string) => k, ui() { }, paint() { }
    };
    cx['window'] = { setTimeout: (run: () => void, ms: number) => { live.add(++tid); deadlines.set(tid, { run, ms }); return tid; }, setInterval: () => { live.add(++tid); return tid; } };
    vm.createContext(cx);
    vm.runInContext('var W = null, clipCap = null, clipStopping = [], CLIP_MAX_MS = 15000, CLIP_STOP_MS = 5000, CLIP_PENDING_MAX = 2;\n' + uiAst.symbol('pickVideoMime') + '\n' + ['takeClipStop', 'clearActiveClip', 'disposeClipRecorder', 'failClip'].map(n => uiAst.symbol(n)).join('\n') + '\n' + uiAst.symbol('stopVideoClip') + '\n' +
        uiAst.symbol('presentedClipCanvas') + '\n' + uiAst.symbol('toggleVideoClip') + '\nfunction busy() { return !!clipCap; }', cx, { filename: 'replaystudio-ui.js#clip' });
    const toggle = cx['toggleVideoClip'] as () => void, stopClip = cx['stopVideoClip'] as (d?: boolean) => void, busy = cx['busy'] as () => boolean;
    toggle();                                             /* A records */
    const A = recs[0]!;
    toggle();                                             /* A stopped normally; its stop event not delivered yet */
    toggle();                                             /* B records */
    const B = recs[1]!;
    A.onerror!();                                         /* A's late error */
    const ownerOk = busy() && B.state === 'recording' && B.tracks[0]!.stopped === 0 && live.size === 2 && toasts === 1;
    if (B.ondataavailable) B.ondataavailable({ data: { size: 5 } });
    B.state = 'inactive'; if (B.onstop) B.onstop();       /* the browser stops B (its tracks ended) */
    const endOk = !busy() && live.size === 0 && downloads === 1 && B.tracks[0]!.stopped >= 1;
    toggle();                                             /* the next click starts a new clip */
    const restartOk = recs.length === 3 && busy();
    check('#146 LM-MED-CLIP-OWNER/END: a late error of stopped clip A leaves clip B recording; a browser stop of B saves it, frees the busy state and its timers; the next click records again',
        ownerOk && endOk && restartOk);

    /* A pending normal stop (waiting for async rec.onstop) discarded later via hide/leave must not download or toast */
    const dPrevDl = downloads, dPrevToasts = toasts;
    toggle();                                             /* stop recs[2] normally (async onstop pending) */
    const C = recs[2]!;
    if (C.ondataavailable) C.ondataavailable({ data: { size: 9 } });
    stopClip(true);                                       /* hide() / onDispose('left') discards pending stop */
    C.state = 'inactive'; if (C.onstop) C.onstop();
    const discardPendingOk = !busy() && C.tracks[0]!.stopped >= 1 && downloads === dPrevDl && toasts === dPrevToasts && !C.onstop;
    check('stopVideoClip(true): pending normal stop is cancelled cleanly on hide/dispose without saving or toasting ' +
        JSON.stringify({ busy: busy(), stopped: C.tracks[0]!.stopped, dl: downloads - dPrevDl, toasts: toasts - dPrevToasts, hasOnstop: !!C.onstop }),
        discardPendingOk);

    /* #264 DCE-09b/c: a stop that asked for a save but saves nothing is told: a recorder that delivered no data says
     * recEmpty, a recorder whose stop throws says recFailed (each with its typed code), both release the clip; a stop
     * with data still saves; a discard stays silent (above) */
    {
        const J = (v: unknown): string => JSON.stringify(v);
        const said: string[] = [], codes: string[] = [];
        const prevToast = cx['toast'];
        cx['toast'] = (_kind: string, msg: string) => { toasts++; said.push(msg); };
        (cx['window'] as { lmDiagCode?: (c: string, w?: string) => void }).lmDiagCode = (c: string, w?: string) => { codes.push(c + ':' + (w || '')); };
        const dl0 = downloads;
        toggle();                                         /* D records */
        const D = recs[recs.length - 1]!;
        toggle();                                         /* D stopped normally, no data came */
        D.state = 'inactive'; if (D.onstop) D.onstop();
        const empty = { said: said.slice(), busy: busy(), dl: downloads - dl0, stopped: D.tracks[0]!.stopped >= 1 };
        toggle();                                         /* E records */
        const E = recs[recs.length - 1]!;
        E.stop = () => { throw new Error('stop failed'); };
        toggle();                                         /* E's stop throws: no stop event will come */
        const failed = { said: said.slice(empty.said.length), busy: busy(), stopped: E.tracks[0]!.stopped >= 1, noHandlers: !E.onstop && !E.onerror };
        toggle();                                         /* F records, with data: still saved */
        const F = recs[recs.length - 1]!;
        toggle();
        if (F.ondataavailable) F.ondataavailable({ data: { size: 7 } });
        F.state = 'inactive'; if (F.onstop) F.onstop();
        const saved = { said: said.slice(empty.said.length + failed.said.length), dl: downloads - dl0 };
        check('#264 DCE-09b/c a clip stop that saves nothing is told: no data says recEmpty (replay.clip-empty), a throwing stop says recFailed (replay.clip-failed), both release the clip and its tracks; a clip with data is saved with recSaved',
            J(empty.said) === J(['recEmpty']) && !empty.busy && empty.dl === 0 && empty.stopped &&
            J(failed.said) === J(['recFailed']) && !failed.busy && failed.stopped && failed.noHandlers &&
            J(saved.said) === J(['recSaved']) && saved.dl === 1 && J(codes) === J(['replay.clip-empty:no-data', 'replay.clip-failed:stop']));
        if (!(J(saved.said) === J(['recSaved']))) console.log('  ' + JSON.stringify({ empty, failed, saved, codes }));
        cx['toast'] = prevToast;
        delete (cx['window'] as { lmDiagCode?: unknown }).lmDiagCode;
    }

    /* DCE-25-A6-01: no terminal stop event, late callback and independent newer recorder. */
    {
        const said: string[] = [], codes: string[] = [];
        const oldToast = cx['toast'];
        cx['toast'] = (_kind: string, msg: string) => { said.push(msg); };
        const win = cx['window'] as { lmDiagCode?: (c: string, w?: string) => void };
        win.lmDiagCode = (c, w) => { codes.push(c + ':' + w); };
        const dl0 = downloads;
        toggle();
        const missing = recs[recs.length - 1]!;
        toggle();
        const staleStop = missing.onstop!;
        const deadline = Array.from(deadlines.values()).find(d => d.ms === 5000);
        toggle(); /* newer clip may record while the earlier save finalizes */
        const newer = recs[recs.length - 1]!;
        deadline?.run();
        staleStop(); /* queued callback must not create another terminal outcome */
        const timeoutOK = !!deadline && busy() && missing.tracks[0]!.stopped === 1 &&
            newer.tracks[0]!.stopped === 0 && !missing.onstop && downloads === dl0 &&
            said.join(',') === 'recFailed' && codes.join(',') === 'replay.clip-failed:stop-timeout';
        toggle(); /* newer becomes pending */
        toggle();
        const third = recs[recs.length - 1]!;
        third.onerror!(); /* this error must not discard newer's pending save */
        const isolated = !busy() && third.tracks[0]!.stopped === 1 && newer.tracks[0]!.stopped === 0 && !!newer.onstop;
        newer.ondataavailable!({ data: { size: 5 } });
        newer.onstop!();
        check('DCE-25-A6-01: pending stop timeout frees tracks, ignores obsolete event; current error leaves prior pending save intact',
            timeoutOK && isolated && downloads === dl0 + 1 &&
            said.join(',') === 'recFailed,recFailed,recSaved' &&
            codes.join(',') === 'replay.clip-failed:stop-timeout,replay.clip-failed:recorder-error');
        stopClip(true);
        cx['toast'] = oldToast;
        delete win.lmDiagCode;
    }

    /* #146 RA-11-02/R1: presentedClipCanvas picks Pixi canvas only when bridge has opacity(0) and ready/non-lost, and stops clip cleanly when presented canvas switches or tracks end */
    let usePixi = true, pxLost = false;
    const mockPixiCanvas = new MockCanvasElement();
    const rsCoreRef: Record<string, unknown> = { core: null };
    (cx['window'] as { drawRender?: unknown }).drawRender = { _lmPixi: { get state() { return 'ready'; }, get lost() { return pxLost; }, canvas: mockPixiCanvas } };
    cx['document'] = {
        getElementById: (id: string) => (id === 'canvas' ? mockCanvas : null),
        createElement: () => ({ style: {}, click() { downloads++; }, remove() { } }),
        body: { appendChild() { } }
    };
    const origInterval = (cx['window'] as { setInterval: () => number }).setInterval;
    const clipIntervals: Array<() => void> = [];
    (cx['window'] as { setInterval: (f: () => void) => number }).setInterval = (f: () => void) => { clipIntervals.push(f); live.add(++tid); return tid; };
    mockCanvas.style['filter'] = 'opacity(0)';
    /* stop clip started at line 3914 cleanly before starting Pixi presentation test */
    recs[2]!.state = 'inactive'; if (recs[2]!.onstop) recs[2]!.onstop();
    recs.length = 0; downloads = 0;
    const pCav = cx['presentedClipCanvas'] as () => unknown;
    const pickedPixi = pCav() === mockPixiCanvas;
    toggle();
    const clipP = recs[0]!;
    pxLost = true;
    const lostTick = clipIntervals.pop()!;
    lostTick();
    if (clipP.ondataavailable) clipP.ondataavailable({ data: { size: 7 } });
    clipP.state = 'inactive'; if (clipP.onstop) clipP.onstop();
    const stoppedOnSwitch = !busy() && downloads === 1;
    mockCanvas.style['filter'] = '';
    const pickedFallback = pCav() === mockCanvas && usePixi;
    (cx['window'] as { setInterval: () => number }).setInterval = origInterval;
    void rsCoreRef;
    check('#146 RA-11-02/R1: presentedClipCanvas follows opacity(0) Pixi presentation and stops active clip if presented canvas is lost/switched (' + JSON.stringify({ pickedPixi, stoppedOnSwitch, pickedFallback }) + ')',
        pickedPixi && stoppedOnSwitch && pickedFallback);
}
/* #136 J-09: cooperative replay serialization preserves exact .lm bytes and cancels cleanly on supersession, close or replacement */
pending.push((async () => {
    const lmRsUiSrc = _lmReadSource('LMexpress/modules/replaystudio/replaystudio-ui.js').replace(/\r\n/g, '\n');
    const lmRsUiAst = sourceAst.symbols(lmRsUiSrc, 'replaystudio-ui.js');
    const raw = Uint8Array.from({ length: 267 }, (_, i) => (i < 7 || i >= 263 ? 0xa5 : i - 7));
    const dv = [
        new DataView(raw.buffer, 7, 256),
        new DataView(new ArrayBuffer(0)),
        new DataView(Uint8Array.from([0, 34, 92, 127, 128, 255]).buffer)
    ];
    const spec = [1700000000000, 'ffa', 'eu', 'Player\u03a9', '{"s":1}'];
    const side = { lmrs: 1, t: [0, 40, 40], s: [0, 100], e: [10, 'k', 250], c: [20, 10, 20], start: 1, p: 'agario', dl: [{ t: 0, on: 1, i: 'immersive', cy: 1 }] } as RsSidecar;
    const expected = L.lmFileParts(dv, spec, side).join('');
    let clock = 0, yields = 0, alive = true;
    const policy = { now: () => ++clock, yieldTask: async () => { yields++; }, current: () => alive, sliceMs: 4, maxPackets: 1 };
    const actualParts = await L.lmFilePartsCooperative(dv, JSON.stringify(L.fileSpec(spec, side)), policy);
    const actual = actualParts.join('');
    const parsed = L.parseLmText(actual);
    check('#136 J-09: cooperative serialization matches synchronous bytes, offsets, Unicode spec and rich sidecar',
        actual === expected && yields === 2 && raw[0] === 0xa5 && raw[263] === 0xa5 &&
        parsed.packets.length === 3 && parsed.packets[0].getUint8(255) === 255 && parsed.side.start === 1);

    let rejectedStale = false;
    try {
        await L.lmFilePartsCooperative(dv, JSON.stringify(L.fileSpec(spec, side)), {
            now: () => ++clock,
            yieldTask: async () => { alive = false; },
            current: () => alive,
            sliceMs: 100,
            maxPackets: 1
        });
    } catch (e) {
        rejectedStale = !!(e && (e as { lmStale?: boolean }).lmStale);
    }
    check('#136 J-09: superseded cooperative export rejects with lmStale and returns no partial output', rejectedStale);

    let rejectedPolicy = false;
    try {
        await L.lmFilePartsCooperative(dv, '[]', { now: () => 0, yieldTask: async () => { }, current: () => true, sliceMs: 0, maxPackets: 1 });
    } catch (_e) {
        rejectedPolicy = true;
    }
    check('#136 J-09: invalid slice policy fails explicitly', rejectedPolicy);

    /* UI export owner cancellation & supersession using real replaystudio-ui.js functions */
    const downloads: Array<{ name: string; text: string }> = [];
    const uiErrors: unknown[] = [];
    const uiToasts: unknown[] = [];
    const gets: Array<{ resolve: (v: unknown) => void; reject: (e: unknown) => void }> = [];
    const recs: Record<string, DataView[] | undefined> = {
        small: [dv[0]],
        large: Array.from({ length: 300 }, (_, i) => dv[i % 3])
    };
    const uc: Record<string, unknown> = {
        C: { tab: 'player', REC: null, selGen: 0 },
        P: { speed: 1 },
        document: {
            createElement: () => ({ href: '', download: '', style: {}, click() { }, remove() { } }),
            body: { appendChild() { } }
        },
        Blob: class {
            parts: string[];
            constructor(parts: string[]) { this.parts = parts; }
        },
        URL: {
            createObjectURL: (b: { parts: string[] }) => b.parts.join(''),
            revokeObjectURL: () => { }
        },
        setTimeout: (fn: () => void) => (void fn, 1),
        recArr: (k: string) => recs[k] || null,
        fileSpec: L.fileSpec,
        lmFileParts: L.lmFileParts,
        lmFilePartsCooperative: L.lmFilePartsCooperative,
        memoryFile: (k: string) => { const a = recs[k]; return a ? L.lmFileParts(a, spec, side) : null; },
        memoryFileCooperative: (k: string, current: () => boolean) => {
            const owner = recs[k];
            if (!owner) return Promise.resolve(null);
            return L.lmFilePartsCooperative(owner, JSON.stringify(L.fileSpec(spec, side)), () => current() && recs[k] === owner);
        },
        unpackPackets: () => recs['large']!.slice(),
        libGet: () => new Promise((resolve, reject) => gets.push({ resolve, reject })),
        libError: (e: unknown) => { uiErrors.push(e); },
        importError: (e: unknown) => { uiErrors.push(e); },
        toast: (...a: unknown[]) => { uiToasts.push(a); },
        T: (k: string) => k,
        rsNeed: <T>(v: T) => v,
        W: null,
        smartRamp: false,
        rampSavedSpeed: 1,
        rampOff: () => { },
        libraryGeneration: 0,
        deactivateView: () => { },
        clearDeleteArm: () => { },
        stopVideoClip: () => { },
        uiTimer: 0
    };
    uc['window'] = uc;
    vm.createContext(uc);
    vm.runInContext([
        withNeed(lmRsUiSrc, lmRsUiAst.span('exportGeneration', 'W')),
        withNeed(lmRsUiSrc, lmRsUiAst.span('/hide', 'marksReset'))
    ].join('\n'), uc);
    (uc['download'] as (parts: string[], name: string) => void) = (parts: string[], name: string) => {
        downloads.push({ name, text: parts.join('') });
    };

    const expMem = uc['exportMemory'] as (k: string) => void;
    const expLib = uc['exportLibrary'] as (m: { id: string; name: string }) => void;
    const hideUi = uc['hide'] as () => void;
    const disposeUi = uc['onDispose'] as (reason: string) => void;
    const tickUi = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

    expMem('small');
    check('#136 J-09 UI: small memory recording exports synchronously without waiting', downloads.length === 1 && downloads[0].name === 'small');

    expMem('large');
    hideUi();
    await tickUi(); await tickUi();
    check('#136 J-09 UI: hiding window cancels in-flight large export cleanly without errors', downloads.length === 1 && uiErrors.length === 0);

    expMem('large');
    expMem('small');
    await tickUi(); await tickUi();
    check('#136 J-09 UI: newer export supersedes prior cooperative export without stale download or error',
        downloads.length === 2 && downloads[1].name === 'small' && uiErrors.length === 0);

    expLib({ id: 'lib1', name: 'first-lib' });
    expLib({ id: 'lib2', name: 'second-lib' });
    gets[0].resolve({ data: { buf: new ArrayBuffer(0), lens: new ArrayBuffer(0), spec, side } });
    await tickUi();
    disposeUi('left');
    gets[1].resolve({ data: { buf: new ArrayBuffer(0), lens: new ArrayBuffer(0), spec, side } });
    await tickUi(); await tickUi();
    check('#136 J-09 UI: superseded and disposed library exports never trigger late downloads', downloads.length === 2 && uiErrors.length === 0);

    /* Clip export (exportPartsFor) large cooperative path + supersession */
    const expParts = uc['exportPartsFor'] as (p: DataView[], sp: unknown[], sd: unknown, n: string) => void;
    let clipDone!: () => void;
    const waitClip = new Promise<void>((resolve) => { clipDone = resolve; });
    const prevDl = uc['download'] as (parts: string[], name: string) => void;
    uc['download'] = (parts: string[], name: string) => {
        prevDl(parts, name);
        if (name === 'clip-large') clipDone();
    };
    expParts(recs['large']!, spec, side, 'clip-large');
    await waitClip;
    check('#136 J-09 UI: large clip export completes cooperatively with valid .lm payload',
        downloads.length === 3 && downloads[2].name === 'clip-large' && L.parseLmText(downloads[2].text).packets.length === 300);
})());

/* #136 J-09 Worker: background Web Worker .lm import parsing, cancellation & main-thread fallback */
pending.push((async () => {
    const blobs = new Map<string, string>();
    let blobSeq = 0;
    const workers: Array<{
        url: string;
        terminated: boolean;
        messages: unknown[];
        onmessage: ((e: { data: unknown }) => void) | null;
        onerror: ((e: { message?: string }) => void) | null;
        onmessageerror: (() => void) | null;
        postMessage(data: unknown): void;
        terminate(): void;
        runWorkerMsg?: (data: unknown) => void;
    }> = [];
    const revokedUrls: string[] = [];
    let workerThrowOnCtor = false;
    let deferReplies = false;
    let queuedWork: Array<() => void> = [];
    const wTimers = new Map<number, () => void>();
    let wTimerSeq = 0;
    interface WorkerMockReader {
        readyState: number;
        aborted?: boolean;
        onload?: (() => void) | null;
        onerror?: (() => void) | null;
        onabort?: (() => void) | null;
        result?: string;
        abort(): void;
    }
    const importedReaders: WorkerMockReader[] = [];
    const uiTabs: string[] = [];
    const errToasts: unknown[] = [];
    const rpStore: Record<string, DataView[] & Record<string, unknown>> = {};
    const specsStore: Record<string, unknown[]> = {};
    const arenasList: string[] = [];
    const libSaved: Array<Record<string, unknown>> = [];
    const fetchQueue: Array<{ resolve(r: unknown): void; reject(e: unknown): void }> = [];

    class FakeBlob {
        text: string;
        constructor(parts: unknown[]) { this.text = parts.map((p) => String(p)).join(''); }
    }
    class FakeWorker {
        url: string;
        terminated = false;
        messages: unknown[] = [];
        onmessage: ((e: { data: unknown }) => void) | null = null;
        onerror: ((e: { message?: string }) => void) | null = null;
        onmessageerror: (() => void) | null = null;
        constructor(url: string) {
            if (workerThrowOnCtor) throw new Error('CSP blocked Worker');
            this.url = url;
            workers.push(this);
        }
        postMessage(data: unknown) {
            if (this.terminated) return;
            this.messages.push(data);
            const exec = () => {
                if (this.terminated) return;
                const src = blobs.get(this.url) || '';
                const selfCtx: Record<string, unknown> = {
                    JSON, Object, Array, Uint8Array, Uint32Array, Error, String, Number, Math,
                    postMessage: (msg: unknown) => {
                        if (!this.terminated && this.onmessage) this.onmessage({ data: msg });
                    }
                };
                selfCtx['self'] = selfCtx;
                vm.createContext(selfCtx);
                vm.runInContext(src, selfCtx, { filename: 'replay-parse-worker.js' });
                const onmsg = selfCtx['onmessage'] as (ev: { data: unknown }) => void;
                onmsg({ data });
            };
            if (deferReplies) queuedWork.push(exec);
            else queueMicrotask(exec);
        }
        terminate() { this.terminated = true; }
    }
    const fakeUrl = Object.assign(function (raw: string) { return new URL(raw); }, {
        createObjectURL(b: FakeBlob) { const u = 'blob:lm-test/' + (++blobSeq); blobs.set(u, b.text); return u; },
        revokeObjectURL(u: string) { revokedUrls.push(u); blobs.delete(u); }
    });
    const wCtx: Record<string, unknown> = {
        console, JSON, Object, Array, Math, Date, Number, String, Boolean, RegExp, Error, TypeError, Promise,
        isFinite, ArrayBuffer, Uint8Array, Uint32Array, DataView,
        Map, Set, URL: fakeUrl, Blob: FakeBlob, Worker: FakeWorker,
        performance: { now: () => Date.now() },
        location: { href: 'https://www.legendmod.ml/play.html' },
        localStorage: { getItem: () => null, setItem() { } },
        document: { body: null, createElement() { return {}; }, addEventListener() { }, removeEventListener() { }, getElementById() { return null; } },
        addEventListener() { }, removeEventListener() { },
        setTimeout(fn: () => void, ms: number) { const id = ++wTimerSeq; if (ms >= 30000) wTimers.set(id, fn); else queueMicrotask(fn); return id; },
        clearTimeout(id: number) { wTimers.delete(id); },
        setInterval: () => 0, clearInterval() { },
        navigator: {},
        FileReader: class implements WorkerMockReader {
            static LOADING = 1;
            readyState = 0;
            aborted?: boolean;
            onload?: (() => void) | null;
            onerror?: (() => void) | null;
            onabort?: (() => void) | null;
            result?: string;
            constructor() { importedReaders.push(this); }
            readAsText() { this.readyState = 1; }
            abort() { this.aborted = true; this.readyState = 2; }
        },
        fetch: () => new Promise((resolve, reject) => { fetchQueue.push({ resolve, reject }); }),
        RecordedProtocol: rpStore,
        RecordedArenasSpecifications: specsStore,
        RecordedProtocolArenas: arenasList,
        LM_REPLAY_PROTOCOLS: ['agario', 'expandingland'],
        lmT: (k: string) => k,
        lmSetReplayPaused() { },
        lmSetReplayQuiet() { },
        toastr: { error: (m: unknown) => errToasts.push(m), warning: (m: unknown) => errToasts.push(m), info() { }, success() { } },
        confirm: () => true,
        indexedDB: {
            open() {
                const req: Record<string, unknown> = {};
                queueMicrotask(() => { if (typeof req['onerror'] === 'function') (req['onerror'] as () => void)(); });
                return req;
            }
        }
    };
    wCtx['window'] = wCtx;
    vm.createContext(wCtx);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/_namespace.js')), wCtx, { filename: '_namespace.js' });
    vm.runInContext(src, wCtx, { filename: 'replaystudio.js' });
    const rsObj = wCtx['LMReplayStudio'] as {
        core: RsLib & {
            tab: string;
            parseLmTextAsync(t: string, opts?: (() => boolean) | { current?: () => boolean; minChars?: number }): Promise<RsParsedFile>;
            importFile(f: { size: number; name: string }): void;
            setTab(t: string): void;
            select(k: string): void;
            close(): void;
            urlJob: { cancel(): void };
        };
        run(act: string, arg?: unknown): void;
        open(key?: string): void;
        close(): void;
        state(): { key: string | null };
        ui: {
            show(): void; hide(): void; place(): void; isOpen(): boolean; paint(): void;
            setTab(t: string, was: string): void; refreshLibrary(): void; marksReset(): void;
        };
    };
    let uiOpen = true;
    rsObj.ui = {
        show() { uiOpen = true; }, hide() { uiOpen = false; }, place() { }, isOpen: () => uiOpen,
        paint() { }, setTab(t) { uiTabs.push(t); }, refreshLibrary() { }, marksReset() { }
    };
    const coreApi = rsObj.core;
    coreApi.setTab('library');

    const smallText = JSON.stringify(['\x10\x01\x02', '\x12\x00', [123456, 'ffa', 'EU', 'Tester', '{}']]);
    const smallRes = await coreApi.parseLmTextAsync(smallText);
    check('#136 J-09 Worker: small .lm text parses without spawning a Worker',
        smallRes.packets.length === 2 && workers.length === 0 && smallRes.packets[0].byteLength === 3);

    const bigPackets: string[] = [];
    for (let i = 0; i < 60; i++) bigPackets.push('\x10' + 'A'.repeat(5000));
    const sideSpec = [999, 'ffa', 'NA', 'WorkerHero', '{}', { lmrs: 1, s: [0, 100, 10, 0], e: [], c: [], p: 'agario' }];
    const bigText = JSON.stringify([...bigPackets, sideSpec]);
    const syncRef = coreApi.parseLmText(bigText);
    const workerRes = await coreApi.parseLmTextAsync(bigText);
    const workerSide = workerRes.side as RsSidecar & { p?: string };
    const sameBytes = workerRes.packets.length === syncRef.packets.length &&
        workerRes.packets.every((dv, idx) => dv.byteLength === syncRef.packets[idx].byteLength && dv.getUint8(0) === syncRef.packets[idx].getUint8(0) && dv.getUint8(10) === syncRef.packets[idx].getUint8(10)) &&
        workerSide.p === 'agario' && workerSide.s.length === 4;
    check('#136 J-09 Worker: large .lm text (>=256KiB) parses in Blob Worker identically to sync parser',
        workers.length === 1 && workers[0].messages.length === 1 && sameBytes && wTimers.size === 1);

    /* Idle timer terminates Worker cleanly without revoking URL until broken */
    const idleFn = Array.from(wTimers.values())[0];
    if (idleFn) idleFn();
    check('#136 J-09 Worker: idle timeout terminates Worker when queue is empty',
        workers[0].terminated === true);

    /* Validation rejection in Worker preserves lmBig without marking Worker broken */
    let bigErr: { lmBig?: boolean; message?: string } | null = null;
    try { await coreApi.parseLmTextAsync('[]', { minChars: 0 }); } catch (e) { bigErr = e as { lmBig?: boolean; message?: string }; }
    const bigPacketsOver = JSON.stringify([...bigPackets.slice(0, 5).map(() => 'x'.repeat((rsObj as unknown as { lib: RsLib }).lib.LIMITS.packetBytes + 1)), []]);
    let overErr: { lmBig?: boolean } | null = null;
    try { await coreApi.parseLmTextAsync(bigPacketsOver, { minChars: 0 }); } catch (e) { overErr = e as { lmBig?: boolean }; }
    const afterInvalidOk = await coreApi.parseLmTextAsync(smallText, { minChars: 0 });
    check('#136 J-09 Worker: invalid payload errors preserve lmBig and keep Worker reusable',
        !!bigErr && !bigErr.lmBig && !!overErr && !!overErr.lmBig && afterInvalidOk.packets.length === 2 && workers.length === 2 && !workers[1].terminated);

    /* File import uses Worker when size >= 256KiB and cancels stale import when superseded or closed */
    deferReplies = true;
    uiOpen = true;
    coreApi.setTab('library');
    const bigText2 = JSON.stringify([...bigPackets.slice(0, 56), [1000, 'ffa', 'NA', 'NewWorker', '{}']]);
    coreApi.importFile({ size: bigText.length, name: 'first-big.lm' });
    const rFirst = importedReaders.at(-1)!;
    rFirst.result = bigText;
    rFirst.onload!();
    const firstJobRun = queuedWork.shift()!;
    coreApi.importFile({ size: bigText2.length, name: 'second-big.lm' });
    const rSecond = importedReaders.at(-1)!;
    rSecond.result = bigText2;
    rSecond.onload!();
    const secondJobRun = queuedWork.shift()!;
    firstJobRun();
    secondJobRun();
    await new Promise((r) => setTimeout(r, 15));
    check('#136 J-09 Worker importFile: superseded Worker import is ignored while newest large import opens player',
        !rpStore['first-big.lm'] && rpStore['second-big.lm'] && rpStore['second-big.lm'].length === 56 &&
        rsObj.state().key === 'second-big.lm' && coreApi.tab === 'player');

    /* Close during in-flight Worker parse terminates Worker cleanly and drops stale completion */
    coreApi.setTab('library');
    coreApi.importFile({ size: bigText.length, name: 'closed-big.lm' });
    const rClose = importedReaders.at(-1)!;
    rClose.result = bigText;
    rClose.onload!();
    const activeW = workers.at(-1)!;
    rsObj.close();
    const staleCloseJob = queuedWork.shift();
    if (staleCloseJob) staleCloseJob();
    await new Promise((r) => setTimeout(r, 15));
    check('#136 J-09 Worker importFile: close() terminates active Worker and rejects stale completion',
        activeW.terminated === true && !rpStore['closed-big.lm']);

    /* URL import (?replay=...) offloads large download parsing to Worker & respects urlJob.cancel() */
    deferReplies = false;
    uiOpen = true;
    rsObj.run('url', ['https://www.legendmod.ml/extras/huge.lm']);
    const resp = { ok: true, status: 200, headers: { get: () => String(bigText.length) }, text: () => Promise.resolve(bigText) };
    fetchQueue.shift()!.resolve(resp);
    await new Promise((r) => setTimeout(r, 20));
    check('#136 J-09 Worker urlJob: large downloaded .lm file parses off main thread and opens',
        rsObj.state().key === 'huge.lm' && rpStore['huge.lm'] && rpStore['huge.lm'].length === 60);

    /* Fatal Worker failure falls back cleanly to main-thread parseLmText and revokes Blob URL */
    errToasts.length = 0;
    const revBefore = revokedUrls.length;
    const failW = workers.at(-1)!;
    const pFatal = coreApi.parseLmTextAsync(bigText);
    if (!failW.terminated && failW.onerror) failW.onerror({ message: 'worker crashed' });
    const resFallback1 = await pFatal;
    workerThrowOnCtor = true;
    const resFallback2 = await coreApi.parseLmTextAsync(bigText);
    check('#136 J-09 Worker: fatal Worker error revokes Blob URL and falls back transparently to main-thread parser',
        resFallback1.packets.length === 60 && resFallback2.packets.length === 60 && revokedUrls.length > revBefore);
    void libSaved;
})());
testHelpers.finishPromise(
    Promise.all(pending).catch((e: Error) => { console.log('FAIL exception ' + (e && e.stack || e)); fail++; }),
    () => {
        console.log(fail ? fail + ' failed' : 'all replay studio checks passed');
        process.exit(fail ? 1 : 0);
    },
    'replaystudio pending'
);
