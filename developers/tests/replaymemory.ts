/* Replay memory checks: only the latest game stays in memory (a new recording frees the older
 * ones at its 11th packet, except a playing or saving one), the memory budget (which recordings
 * are freed, when the current one stops), the size of a packet (a view keeps its whole buffer)
 * and that the Replay Studio data (_lmRecM) stops exactly when the packets stop. Every game is
 * recorded: there is no switch. The code is taken from ogario/ogario.v4.js: the helpers, _lmRecM,
 * _lmRecEv, _lmRecBudgetCheck, _lmRecKeepLatest and the packet recording branch of _lmHandlePacket.
 * node developers/tests/replaymemory.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
function block(start: string): string {
    const i = src.indexOf(start);
    if (i < 0) throw Error(start + ' not found');
    let d = 0;
    for (let k = src.indexOf('{', i); k < src.length; k++) {
        if (src[k] === '{') d++;
        else if (src[k] === '}' && !--d) return src.slice(i, k + 1);
    }
    throw Error(start + ' unbalanced');
}
const fn = (name: string): string => block('\nfunction ' + name + '(').slice(1);

type PktArr = DataView[] & { _lmSaving?: boolean; _lmBytesN?: number; _lmBytes?: number; _lm?: { v: number; t0: number; ct: number; st: number; t: number[]; s: unknown[]; e: unknown[]; c: unknown[] } };
interface RecMemCtx {
    console: { info(): void; log(): void; warn?: () => void };
    infos: number;
    Math: Math;
    Date: DateConstructor;
    Array: ArrayConstructor;
    DataView: DataViewConstructor;
    ArrayBuffer: ArrayBufferConstructor;
    Uint8Array: Uint8ArrayConstructor;
    navigator: { deviceMemory?: number };
    document: { getElementById: (id: string) => unknown; activeElement: unknown };
    window?: RecMemCtx;
    LM_REC_PKT_OVERHEAD?: number;
    lmRecByteBudget?: (m: unknown, mob: boolean) => number;
    lmRecPacketBytes?: (d: DataView | undefined | null) => number;
    lmRecArrBytes?: (a: DataView[] | undefined) => number;
    lmRecRoom?: (p: number, b: number | undefined, f: boolean | undefined) => boolean;
    lmRecBudgetPlan?: (entries: Array<{ key: string; bytes: number; keep: boolean }>, cur: number, budget: number) => { evict: Iterable<string>; stop: boolean; total: number };
    lmRecDrop?: (k: string, prev?: boolean) => boolean;
    _lmRecM?: () => unknown;
    _lmRecEv?: (a: string, b: number) => void;
    _lmTokChanged?: () => void;
    _lmRecTokenOk?: () => boolean;
    recordPacket?: (d: DataView) => void;
    recordNickMeta?: () => void;
    RecordedProtocol?: Record<string, PktArr> & PktArr[];
    RecordedProtocolArenas?: string[];
    RecordedArenasSpecifications?: Record<string, unknown[]> & unknown[][];
    legendmod?: { playingReplayServer: string | null };
    defaultmapsettings?: Record<string, unknown>;
    $?: () => { val(): string };
    _lmRecBudget?: number;
    idbUsed?: number;
    indexedDB?: unknown;
    temporaryRecordedProtocol?: string;
    catholicCalculator?: number;
    _lmRecSlotBytes?: number;
    _lmRecFull?: boolean;
    _lmRecChkAt?: number;
    _lmRecLive?: boolean;
    LMReplayStudio?: { recordingEvicted(k: string): void };
    isMobile?: boolean;
    application?: { lastSentNick: string };
}

const ctx: RecMemCtx = { console: { info() { ctx.infos++; }, log() {} }, infos: 0, Math, Date, Array, DataView, ArrayBuffer, Uint8Array, navigator: {}, document: { getElementById: () => null, activeElement: null } };
ctx.window = ctx;
vm.createContext(ctx);
const overhead = /\nvar LM_REC_PKT_OVERHEAD = \d+;/.exec(src);
if (!overhead) throw Error('LM_REC_PKT_OVERHEAD not found');
const tokVars = /\nvar _lmTokGen = 0, _lmRecTokMemo = [^\n]*;/.exec(src);
if (!tokVars) throw Error('_lmTokGen not found');
vm.runInContext([overhead[0], tokVars[0], fn('_lmTokChanged'), fn('_lmRecTokenOk'), fn('lmRecRoom'), fn('lmRecByteBudget'), fn('lmRecPacketBytes'), fn('lmRecArrBytes'), fn('lmRecBudgetPlan'), fn('lmRecCanEvict'), fn('lmRecDrop'), fn('_lmTokenBoxValue'),
    block('window._lmRecM = function') + ';', block('window._lmRecEv = function') + ';', block('window._lmRecBudgetCheck = function') + ';',
    block('window._lmRecKeepLatest = function') + ';'].join('\n'), ctx);
/* the packet recording branch and nick metadata writer, run on the same lifecycle flag */
vm.runInContext('function recordPacket(data) { var _recServerToken;\n' +
    block('if (window._lmRecLive && lmRecRoom(') + '\n}\n' +
    'function recordNickMeta() {\n' +
    block('if (window._lmRecLive && window.RecordedArenasSpecifications') + '\n}', ctx);
let failed = 0;
const check = (name: string, ok: boolean): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) failed++; };
const C = ctx, MiB = 1048576, O = ctx.LM_REC_PKT_OVERHEAD!;

/* ---- budget by device ---- */
check('budget: unknown memory, desktop 300 MiB', C.lmRecByteBudget!(undefined, false) === 300 * MiB);
check('budget: unknown memory, phone 150 MiB', C.lmRecByteBudget!(undefined, true) === 150 * MiB);
check('budget: 8 GB desktop 320 MiB, phone 160 MiB', C.lmRecByteBudget!(8, false) === 320 * MiB && C.lmRecByteBudget!(8, true) === 160 * MiB);
check('budget: 4 GB desktop 192 MiB', C.lmRecByteBudget!(4, false) === 192 * MiB);
check('budget: small devices never below 64 MiB', C.lmRecByteBudget!(0.5, true) === 64 * MiB && C.lmRecByteBudget!(1, false) === 64 * MiB);
check('budget: nonsense memory value falls back', C.lmRecByteBudget!(-1, false) === 300 * MiB && C.lmRecByteBudget!('x', true) === 150 * MiB);

/* ---- packet sizes ---- */
check('packet: own buffer counts its length', C.lmRecPacketBytes!(new DataView(new ArrayBuffer(100))) === 100);
check('packet: a view keeps its whole buffer', C.lmRecPacketBytes!(new DataView(new ArrayBuffer(5000), 10, 20)) === 5000);
check('packet: empty slot is 0', C.lmRecPacketBytes!(undefined) === 0 && C.lmRecPacketBytes!(null) === 0);
const arr = [new DataView(new ArrayBuffer(10)), new DataView(new ArrayBuffer(30))];
check('recording: size with per packet overhead', C.lmRecArrBytes!(arr) === 40 + 2 * O);
arr.push(new DataView(new ArrayBuffer(50)));
check('recording: size is measured again when it grows', C.lmRecArrBytes!(arr) === 90 + 3 * O);
check('recording: missing or empty is 0', C.lmRecArrBytes!(undefined) === 0 && C.lmRecArrBytes!([]) === 0);

/* ---- room (shared by packets and Studio data) ---- */
check('room: normal recording', C.lmRecRoom!(0, 0, false) && C.lmRecRoom!(89999, 104857599, false));
check('room: 90000 packets stop', !C.lmRecRoom!(90000, 0, false));
check('room: 100 MiB stop', !C.lmRecRoom!(10, 104857600, false));
check('room: budget stop', !C.lmRecRoom!(10, 10, true));
check('room: counter not set yet counts as empty', C.lmRecRoom!(0, undefined, undefined));

/* ---- plan ---- */
const E = (key: string, bytes: number, keep?: boolean) => ({ key, bytes, keep: !!keep });
let p = C.lmRecBudgetPlan!([E('a', 50), E('b', 50)], 50, 200);
check('plan: under budget frees nothing', Array.from(p.evict).length === 0 && !p.stop);
p = C.lmRecBudgetPlan!([E('a', 100), E('b', 100), E('c', 100)], 50, 200);
check('plan: oldest freed first, only as many as needed', JSON.stringify(Array.from(p.evict)) === '["a","b"]' && !p.stop && p.total === 150);
p = C.lmRecBudgetPlan!([E('a', 100, true), E('b', 100), E('c', 100)], 50, 200);
check('plan: kept (playing/saving) ones are skipped', JSON.stringify(Array.from(p.evict)) === '["b","c"]' && !p.stop);
p = C.lmRecBudgetPlan!([E('a', 100), E('b', 100)], 250, 200);
check('plan: everything freed and still over: stop', Array.from(p.evict).length === 2 && p.stop);
p = C.lmRecBudgetPlan!([E('a', 180, true)], 50, 200);
check('plan: only a kept one left: stop the current one', Array.from(p.evict).length === 0 && p.stop);
p = C.lmRecBudgetPlan!([], 200, 200);
check('plan: exactly at the budget is fine', !p.stop);

/* ---- live: recording, budget check, Studio data ---- */
function session(budget: number) {
    C.RecordedProtocol = [] as unknown as NonNullable<RecMemCtx['RecordedProtocol']>;
    C.RecordedProtocolArenas = [];
    C.RecordedArenasSpecifications = [] as unknown as NonNullable<RecMemCtx['RecordedArenasSpecifications']>;
    C.legendmod = { playingReplayServer: null };
    C.defaultmapsettings = {};
    C.$ = () => ({ val: () => 'wss://live-arena-x.agar.io' });
    C._lmRecBudget = budget;
    C.infos = 0;
}
function keep(key: string, bytes: number) {
    const a: PktArr = [new DataView(new ArrayBuffer(bytes))];
    for (let i = 0; i < 20; i++) a.push(new DataView(new ArrayBuffer(1)));
    C.RecordedProtocol![key] = a;
    C.RecordedProtocolArenas!.push(key);
    C.RecordedArenasSpecifications![key] = [1];
}
function start(key: string) {
    /* what connect() does for a new recording */
    C.temporaryRecordedProtocol = key;
    C.catholicCalculator = 0;
    C._lmRecSlotBytes = 0;
    C._lmRecFull = false;
    C._lmRecChkAt = 0;
    const slot: PktArr = [];
    C._lmRecLive = true;
    slot._lm = { v: 1, t0: Date.now(), ct: 0, st: 0, t: [], s: [], e: [], c: [] };
    C.RecordedProtocol![key] = slot;
    C.RecordedProtocolArenas!.push(key);
    C.RecordedArenasSpecifications![key] = [1];
}
const pkt = (n: number) => new DataView(new ArrayBuffer(n));

/* ---- only the latest game in memory ---- */
session(4096 * MiB);
keep('game1', 1000); keep('game2', 1000);
C.idbUsed = 0;
C.indexedDB = new Proxy({}, { get() { C.idbUsed!++; return () => null; } });
start('game3');
for (let i = 0; i < 10; i++) C.recordPacket!(pkt(100));
check('latest: 10 packets (a failed connect or reconnect) free nothing yet', C.RecordedProtocolArenas!.join() === 'game1,game2,game3' && !!C.RecordedProtocol!.game1 && !!C.RecordedProtocol!.game2);
C.recordPacket!(pkt(100));
check('latest: the 11th packet frees the previous games', C.RecordedProtocolArenas!.join() === 'game3' && !C.RecordedProtocol!.game1 && !C.RecordedProtocol!.game2 &&
    !C.RecordedArenasSpecifications!.game1 && !C.RecordedArenasSpecifications!.game2 && C.infos === 1);
for (let i = 0; i < 30; i++) C.recordPacket!(pkt(100));
check('latest: freed once, the current recording goes on', C.infos === 1 && C.catholicCalculator === 41 && C.RecordedProtocol!.game3.length === 41 && !C._lmRecFull);
check('latest: the library (IndexedDB) is not touched', C.idbUsed === 0);
session(4096 * MiB);
keep('watched', 1000); keep('saving', 1000); keep('older', 1000);
C.legendmod!.playingReplayServer = 'watched';
C.RecordedProtocol!.saving._lmSaving = true;
start('now');
for (let i = 0; i < 11; i++) C.recordPacket!(pkt(100));
check('latest: a playing replay and one being saved stay, the others go', C.RecordedProtocolArenas!.join() === 'watched,saving,now' && !C.RecordedProtocol!.older &&
    C.RecordedProtocol!.watched.length === 21 && C.RecordedProtocol!.saving.length === 21);
/* an old saved recordReplays: false does nothing: the game is recorded and the previous one freed */
session(4096 * MiB);
keep('before', 1000);
C.defaultmapsettings!.recordReplays = false;
start('stillOn');
for (let i = 0; i < 100; i++) C.recordPacket!(pkt(100));
check('no switch: an old saved recordReplays false still records, the previous game is freed', C.catholicCalculator === 100 && C._lmRecM!() !== null && C.RecordedProtocolArenas!.join() === 'stillOn');

/* All eviction paths now share this owner. The previous short slot can
 * be released at connection replacement, but saving/playing still win. */
session(4096 * MiB);
keep('watch', 100); keep('save', 100); keep('old', 100); start('current');
C.legendmod!.playingReplayServer = 'watch'; C.RecordedProtocol!.save._lmSaving = true;
const dropped: string[] = [];
C.LMReplayStudio = { recordingEvicted(k) { dropped.push(k); } };
check('eviction owner: current, playing and saving entries cannot be removed',
    !C.lmRecDrop!('current') && !C.lmRecDrop!('watch') && !C.lmRecDrop!('save') && dropped.length === 0);
check('eviction owner: previous-slot permission does not override playing or saving',
    !C.lmRecDrop!('watch', true) && !C.lmRecDrop!('save', true));
check('eviction owner: eligible removal clears list, packets, metadata and notifies Studio',
    C.lmRecDrop!('old') && !C.RecordedProtocol!.old && !C.RecordedArenasSpecifications!.old &&
    C.RecordedProtocolArenas!.join() === 'watch,save,current' && dropped.join() === 'old');
check('eviction owner: connection replacement can release previous short slot',
    C.lmRecDrop!('current', true) && C.RecordedProtocolArenas!.join() === 'watch,save' && dropped.join() === 'old,current');
C.LMReplayStudio = { recordingEvicted() { throw Error('fixture'); } };
C.console.warn = () => {};
keep('another', 100);
check('eviction owner: UI callback exception cannot interrupt recording cleanup',
    C.lmRecDrop!('another') && !C.RecordedProtocol!.another);
delete C.LMReplayStudio;

/* ---- the budget: recordings opened from the library during a game count too ---- */
session(10 * MiB);
start('cur');
C.recordPacket!(pkt(100));
check('live: first packet checks the budget', C._lmRecChkAt === 100 + MiB);
for (let i = 0; i < 10; i++) C.recordPacket!(pkt(100));
keep('old1', 3 * MiB); keep('old2', 3 * MiB); keep('old3', 3 * MiB);
check('live: opened after the 11th packet, nothing freed while it fits', C.RecordedProtocolArenas!.length === 4);
for (let i = 0; i < 20; i++) C.recordPacket!(pkt(100 * 1024)); /* 2 MiB */
check('live: over the budget frees the oldest recording only', C.RecordedProtocolArenas!.join() === 'cur,old2,old3' && !C.RecordedProtocol!.old1 && !C.RecordedArenasSpecifications!.old1);
check('live: still recording', !C._lmRecFull && C.catholicCalculator === 31);
C.legendmod!.playingReplayServer = 'old2';
for (let i = 0; i < 40; i++) C.recordPacket!(pkt(100 * 1024));
check('live: the playing replay is kept, the next oldest is freed', C.RecordedProtocolArenas!.join() === 'cur,old2' && !!C.RecordedProtocol!.old2);
for (let i = 0; i < 80 && !C._lmRecFull; i++) C.recordPacket!(pkt(100 * 1024));
check('live: nothing left to free: the current recording stops', C._lmRecFull === true && C.RecordedProtocolArenas!.join() === 'cur,old2');
const n = C.catholicCalculator!, bytes = C._lmRecSlotBytes!, arrCur = C.RecordedProtocol!.cur;
C.recordPacket!(pkt(100));
check('live: no packets after the stop', C.catholicCalculator === n && C._lmRecSlotBytes === bytes && arrCur.length === n);
check('live: times kept for every packet', arrCur._lm!.t.length === n);
check('live: Studio data stops with the packets', C._lmRecM!() === null);
C._lmRecEv!('d', 100);
check('live: no events after the stop', arrCur._lm!.e.length === 0);
check('live: stop reported once', C.infos === 3);
check('live: total stays inside the budget plus one check step', C.lmRecArrBytes!(C.RecordedProtocol!.old2) + bytes + n * O <= 10 * MiB + MiB + 100 * 1024);

/* 100 MiB per recording: Studio data stops too (the timeline desync) */
session(4096 * MiB);
start('big');
C._lmRecChkAt = Infinity; /* only the per recording cap here */
C.recordPacket!(pkt(10));
C._lmRecEv!('s', 0);
check('100 MiB: Studio data while recording', C._lmRecM!() !== null && C.RecordedProtocol!.big._lm!.e.length === 3);
C._lmRecSlotBytes = 104857600 - 5;
C.recordPacket!(pkt(10)); /* crosses 100 MiB: recorded, then stop */
const nb = C.catholicCalculator;
C.recordPacket!(pkt(10));
check('100 MiB: packets stop', nb === 2 && C.catholicCalculator === 2);
C._lmRecEv!('d', 5);
check('100 MiB: Studio data stops exactly then', C._lmRecM!() === null && C.RecordedProtocol!.big._lm!.e.length === 3);

/* a new recording starts fresh */
start('next');
C.recordPacket!(pkt(10));
check('new recording: recording again with Studio data', C.catholicCalculator === 1 && C._lmRecM!() !== null);

/* the budget is worked out once from the device when not set */
session(0);
C._lmRecBudget = 0;
C.navigator = { deviceMemory: 4 };
C.isMobile = true;
start('dev');
C.recordPacket!(pkt(10));
check('device budget: phone with 4 GB gets 160 MiB', C._lmRecBudget === 160 * MiB);

/* ---- the recording's size is kept up while it grows (no walk of the last game at the next one) ---- */
session(4096 * MiB);
start('sized');
for (let i = 0; i < 500; i++) C.recordPacket!(i % 7 ? pkt(100 + i) : new DataView(new ArrayBuffer(4000), 8, 16));
const sized = C.RecordedProtocol!.sized, want = Array.from(sized).reduce((t, d) => t + C.lmRecPacketBytes!(d) + O, 0);
check('size: counted while recording, equal to a full count', sized._lmBytesN === sized.length && sized._lmBytes === want);
let walked = 0;
const realBytes = C.lmRecPacketBytes!;
C.lmRecPacketBytes = (d) => (walked++, realBytes(d));
start('after');
C.recordPacket!(pkt(10)); /* first packet: budget check over the previous game */
C.lmRecPacketBytes = realBytes;
check('size: the next game\'s budget check does not walk the previous recording', walked === 1 && C.lmRecArrBytes!(sized) === want);

/* ---- #46 recording authority (_lmRecLive) and _lmRecTokenOk box-memoization helper ---- */
{
    const store = new WeakMap<object, string>();
    class Box {
        isConnected = false;
        _lmTyped?: boolean;
        _lmWrote?: string;
        get value() { return store.get(this) || ''; }
        set value(v: string) { store.set(this, String(v)); }
    }
    const el = new Box();
    el.isConnected = true;
    el.value = 'wss://live-arena-x.agar.io';
    let lookups = 0;
    C.document = { getElementById: (id) => (lookups++, id === 'server-token' ? el : null), activeElement: null };
    C.$ = () => ({ val: () => el.value });
    session(4096 * MiB);
    C.$ = () => ({ val: () => el.value });
    start('tok');
    C.application = { lastSentNick: 'LiveNick' };
    lookups = 0;
    for (let i = 0; i < 50; i++) { C._lmRecTokenOk!(); C.recordPacket!(pkt(10)); }
    C.recordNickMeta!();
    check('token helper: the box is read once across 50 checks; live session records packet + nick',
        lookups === 2 && C.catholicCalculator === 50 && C.RecordedArenasSpecifications!.tok[3] === 'LiveNick');
    el.value = 'replay^abc';
    const tokFalseOnReplay = !C._lmRecTokenOk!();
    C.recordPacket!(pkt(10));
    C.application.lastSentNick = 'EditedBoxNick';
    C.recordNickMeta!();
    check('#46: live flag still records packet, time and nick even when box value is replay^abc',
        tokFalseOnReplay && C.catholicCalculator === 51 && C.RecordedProtocol!.tok._lm!.t.length === 51 &&
        C.RecordedArenasSpecifications!.tok[3] === 'EditedBoxNick');
    el.value = 'wss://imsolo.pro:2109/x';
    const tokFalseOn2109 = !C._lmRecTokenOk!();
    el.value = 'wss://live.example/replay?match=1';
    const tokTrueOnPath = C._lmRecTokenOk!();
    el.value = 'wss://live-arena-y.agar.io';
    const tokTrueOnLive = C._lmRecTokenOk!();
    /* with _lmRecLive=false and a retained slot + live-looking box, no packet/time/counter/timeline/nick mutates */
    C._lmRecLive = false;
    const preLen = C.RecordedProtocol!.tok.length, preCnt = C.catholicCalculator, preBytes = C._lmRecSlotBytes;
    const preTLen = C.RecordedProtocol!.tok._lm!.t.length;
    C.application.lastSentNick = 'ShouldNotOverwrite';
    C.recordPacket!(pkt(10));
    C._lmRecEv!('d', 99);
    C.recordNickMeta!();
    check('#46: _lmRecLive=false blocks packet, counter, bytes, timeline, event and nick mutation despite retained slot + live box',
        tokFalseOn2109 && tokTrueOnPath && tokTrueOnLive &&
        C.catholicCalculator === preCnt && C._lmRecSlotBytes === preBytes &&
        C.RecordedProtocol!.tok.length === preLen && C.RecordedProtocol!.tok._lm!.t.length === preTLen &&
        C.RecordedProtocol!.tok._lm!.e.length === 0 && C._lmRecM!() === null &&
        C.RecordedArenasSpecifications!.tok[3] === 'EditedBoxNick');
    el._lmTyped = true; el._lmWrote = 'replay^typed'; C._lmTokChanged!();
    const typedSeen = !C._lmRecTokenOk!();
    el._lmTyped = false; C._lmTokChanged!();
    const backSeen = C._lmRecTokenOk!();
    check('token helper: typing state change is reflected when box value changes', typedSeen && backSeen);
    lookups = 0;
    el.isConnected = false;
    C._lmRecTokenOk!();
    check('token helper: a box taken out of the page is read again', lookups === 2);
    C.document = { getElementById: () => null, activeElement: null };
}

console.log(failed ? failed + ' FAILED' : 'all replay memory checks passed');
process.exit(failed ? 1 : 0);
