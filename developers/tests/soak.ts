/* Short soak (a few seconds instead of an hour of play): the real code is put through many rounds
 * of connect / spawn / death / Full Map on and off, and the timers, intervals, sockets, listeners
 * and heap it leaves behind are counted after every round. Nothing may pile up:
 * 1. spectators (ogario/spect.js with LM._lmSpecSetMode / _lmSpecReconcile / addSpect /
 *    flushSpecsData of ogario.v4.js): Full Map on (15 tiles, handshake, intervals running), a few
 *    tiles dropped by the server and reconnected, in-game spectator, a multibox unit that dies,
 *    a server switch, Full Map off: back to no socket, timer, interval or spectator each round,
 *    and no observation (the cells each tile saw, in the per-connection index lmObsTrack /
 *    lmObsOfSource of ogario.v4.js) left in the index or the world;
 *    the death-menu listeners of a unit are added once only;
 * 1b. Multibox 2.0 (the real lmMbPlayers, application.mbEnable / mbAddPlayer / mbRemovePlayer /
 *    mbDisable, spect.js addBox and the units' own cells, LM.flushCellsData of a server change):
 *    with Full Map off and on by turns, enable, Add Player up to six, a seventh refused (also by a
 *    direct addBox, and with the maximum lowered to 3 the six stay open), a middle
 *    slot (P4) removed and used again, multibox off, three players again and a server change: the
 *    sockets, timeouts, intervals, listeners, the registry (slots, reserved, bySource, ordered),
 *    window.spects, legendmod.playerCellsMulti and each unit's own index are back to none each
 *    round, and the peak and the unit numbers are the same every round;
 * 2. LMEvents (ogario.v4.js) with the death recap module: spawn / death / server change and its
 *    switch off and on: the listener lists keep their size, at most one sampling interval, none
 *    after a death;
 * 2b. the main connection (the real LM.connect / onOpen / onMessage / onClose / closeConnection and
 *    core.connect / disconnect in reconnect.js's stubbed scope, no network): agar.io and a private
 *    Expanding Land server, each opened with its first packets, dropped and reconnected (master's
 *    recovery, the private-server retry) and switched to another server, then Disconnect: every round
 *    ends idle with no socket still holding a handler, no interval, no pending timeout, and the listener
 *    count, peak and connection-state steps of the first round;
 * 3. the heap after a garbage collection grows by less than a few MB over the later rounds;
 * 4. the cursor and tile timers (PERF-09): the six players with the Full Map on hold at most 3
 *    intervals of 40 or 100 ms (one shared run, spect/net-tick.js; one per connection before, about
 *    22), none once Full Map and multibox are off; the run itself (the real net-tick.js): the main
 *    connection, then the units in slot order, the other spectators and the tiles, each tile every
 *    100 ms by its own phase, an entry removed during a run does not run, one that throws does not
 *    stop the others, no timer once the last entry is gone.
 * node developers/tests/soak.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import v8 = require('v8');
import ledger = require('./lib/resource-ledger');
import hostHelpers = require('./lib/host-helpers');
const { readSource: _lmReadSource } = sourcePaths;
/* the fake clock, listener and socket ledgers shared with the other leak tests */
const { clock, listeners, sockets: socketLedger } = ledger;
type Clock = ledger.Clock;

const src = _lmReadSource('ogario/ogario.v4.js'), spectSrc = _lmReadSource('ogario/spect.js'), drSrc = _lmReadSource('ogario/modules/deathrecap.js');
/* DUP-03 / C16 / JS-C04: the shared helpers (runtime-globals.js lmShiftKey / lmShiftMessage / lmGenerateClientKey / lmSendViewBytes) */
const _lmTopFn = (start: string): string => { const i = src.indexOf(start); if (i < 0) throw new Error(start + ' not found'); return src.slice(i, src.indexOf('\n}', i) + 2); };
const shiftSrc = _lmTopFn('function lmShiftKey(') + '\n' + _lmTopFn('function lmShiftMessage(') + '\n' + _lmTopFn('function lmGenerateClientKey(') + '\n' + _lmTopFn('function lmSendViewBytes(') + '\n' + _lmTopFn('function lmSendCipherSequence(') + '\n' + _lmTopFn('function lmApplyMassThresholds(') + '\n' + _lmTopFn('function lmWorldDom(');
let fail = 0;
const check = (n: string, c: boolean, info?: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : '  [' + info + ']')); if (!c) fail++; };
const cut = (s: string, from: string, to: string): string => { const a = s.indexOf(from), b = a < 0 ? -1 : s.indexOf(to, a + from.length); if (a < 0 || b < 0) throw new Error('code not found: ' + from.trim()); return s.slice(a, b); };
const t0 = Date.now();
/* PERF-09: the cursor and tile timers among a clock's intervals (40 ms: a cursor or the shared run,
 * 100 ms: a tile's own timer before the shared run) */
const netIv = (C: Clock): number => { let n = 0; for (const v of C.live.values()) if (v.every === 40 || v.every === 100) n++; return n; };

const heapMB = (): number => process.memoryUsage().heapUsed / 1048576;
v8.setFlagsFromString('--expose_gc');
const gc = vm.runInNewContext('gc') as () => void;

interface SoakSocket {
    url: string; readyState: number; sent: number;
    onopen?: () => void; onclose?: (ev: { code: number }) => void; onmessage?: unknown;
}
interface SoakSpect {
    tile?: unknown; number: number; player?: boolean; slotId?: number; slotEpoch?: number;
    socket: SoakSocket | null; active?: boolean; connectionGeneration?: number;
    _lmFocusClaimed?: boolean; _lmOwn: unknown[]; _lmOwnIds?: Set<number>; playerCellIDs?: number[];
    positionController?: unknown; pingInterval?: unknown;
    handleMessage(dv: DataView): void; setMapOffset(l: number, t: number, r: number, b: number): void;
    terminate(): void; closeConnection(): void; _lmOwnAdd(id: number): void;
}
interface SoakCell {
    id: number; spectator: number; removed: boolean; _lmGen?: number; isFood?: boolean;
    x?: number; y?: number; size?: number; _lmOwner?: unknown; _playerMultiIdx?: number;
    removeCell?(): void;
}
interface SoakLmState {
    ws: string; integrity: boolean; isLegendWorld?: boolean; mapOffsetFixed: boolean;
    _lmFullMapCrowd: boolean; _lmLbSeq: number; gameMode: string; play: boolean;
    multiBoxPlayerExists?: boolean;
    isSocketOpen(): boolean; _lmConnIs(st: string): boolean;
    mapOffsetX: number; mapOffsetY: number; _lmBorderCX: number; _lmBorderCY: number;
    _lmBorderKX: number; _lmBorderKY: number; mapMinX: number; mapMaxX: number; mapMinY: number; mapMaxY: number;
    vector: number[][]; vnr: number; indexedCells: Record<string, SoakCell>; removedCells: unknown[];
    cells: SoakCell[]; food: unknown[]; foodMulti: unknown[]; viruses: unknown[];
    playerCells?: unknown[]; playerCellsMulti: unknown[]; ghostCells: unknown[]; cellcolors: Record<string, unknown>;
    fbOnline: unknown[]; cursorX: number; cursorY: number; rgb2Hex(): string; vanillaskins(): void;
    _lmSpecSetMode?(m: string): void; addSpect?(): void; flushSpecsData?(): void; flushCellsData?(): void;
}

/* ============ 1. spectators: Full Map, in-game spectator, multibox unit ============ */
const S = (() => {
    const C = clock(), docL = listeners(), SL = socketLedger(), sockets = SL.live, WS = SL.WebSocket;
    class FakeDate extends Date { static override now() { return C.now; } }
    const W = 14142.135623730952, h = W / 2;
    const LM: SoakLmState = {
        ws: 'wss://live-arena-abcde.agar.io:443', integrity: true, mapOffsetFixed: true, _lmFullMapCrowd: false, _lmLbSeq: 0, gameMode: ':ffa', play: true,
        isSocketOpen: () => true, _lmConnIs: (st) => st === 'live',
        mapOffsetX: 0, mapOffsetY: 0, _lmBorderCX: 0, _lmBorderCY: 0, _lmBorderKX: 1, _lmBorderKY: 1, mapMinX: -h, mapMaxX: h, mapMinY: -h, mapMaxY: h,
        vector: [[0, 0], [1, 0], [1, 1], [0, 1]], vnr: 0, indexedCells: {}, removedCells: [], cells: [], food: [], foodMulti: [], viruses: [],
        playerCellsMulti: [], ghostCells: [], cellcolors: {}, fbOnline: [], cursorX: 0, cursorY: 0, rgb2Hex: () => '#ffffff', vanillaskins() { }
    };
    const jq = { val: () => '', show() { return jq; }, hide() { return jq; } };
    const ctx: {
        legendmod: SoakLmState; console: { log(): void; warn(): void; error(): void }; Math: Math; Number: NumberConstructor; String: StringConstructor;
        Array: ArrayConstructor; Object: ObjectConstructor; Map: MapConstructor; Set: SetConstructor; WeakSet: WeakSetConstructor; JSON: JSON;
        Uint8Array: Uint8ArrayConstructor; DataView: DataViewConstructor; ArrayBuffer: ArrayBufferConstructor; Float64Array: Float64ArrayConstructor;
        Int32Array: Int32ArrayConstructor; Buffer: BufferConstructor; URL: typeof URL; Date: typeof FakeDate; WebSocket: ledger.LedgerSocketClass;
        Infinity: number; NaN: number; isFinite: typeof isFinite; parseInt: typeof parseInt; parseFloat: typeof parseFloat;
        setTimeout: Clock['setTimeout']; setInterval: Clock['setInterval']; clearTimeout: Clock['clear']; clearInterval: Clock['clear'];
        document: { addEventListener(t: string, f: unknown): void; removeEventListener(t: string, f: unknown): void };
        master: { clientVersion: number; protocolVersion: number }; proLicenceUID: string; clanTagLc: string;
        defaultmapsettings: Record<string, unknown>; defaultSettings: { foodColor: string }; profiles: unknown[]; Premadeletter123: string;
        application: { teamPlayers: unknown[]; menuShown: number; showMenu(): void; writeUint32(a: number[], v: number): void };
        toastr: { warning(): void; error(): void; info(): void }; lmT: (k: string) => string; $: () => typeof jq;
        lmSetMbUnit(n: number | null): void;
        multiboxPlayerEnabled?: number | null; window?: typeof ctx & { spects: SoakSpect[] };
        lmObsUntrack?: (c: SoakCell) => void; lmObsTrack?: (c: SoakCell, n: number) => void;
        _lmSrcObs?: Map<number, Set<unknown>>; addBox?: () => void; spects?: SoakSpect[];
    } = {
        legendmod: LM, console: { log() { }, warn() { }, error() { } }, Math, Number, String, Array, Object, Map, Set, WeakSet, JSON, Uint8Array, DataView, ArrayBuffer,
        Float64Array, Int32Array, Buffer, URL, Date: FakeDate, WebSocket: WS, Infinity, NaN, isFinite, parseInt, parseFloat,
        setTimeout: C.setTimeout, setInterval: C.setInterval, clearTimeout: C.clear, clearInterval: C.clear,
        document: { addEventListener: (t, f) => docL.add(t, f), removeEventListener: (t, f) => docL.remove(t, f) },
        master: { clientVersion: 31100, protocolVersion: 23 }, proLicenceUID: 'x', clanTagLc: '',
        defaultmapsettings: {}, defaultSettings: { foodColor: '#5000ff' }, profiles: [], Premadeletter123: 'LM',
        application: { teamPlayers: [], menuShown: 0, showMenu() { this.menuShown++; }, writeUint32(a, v) { a.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24); } },
        toastr: { warning() { }, error() { }, info() { } }, lmT: (k) => k, $: () => jq,
        lmSetMbUnit(n) { ctx.multiboxPlayerEnabled = n || null; }
    };
    ctx.window = ctx as typeof ctx & { spects: SoakSpect[] };
    vm.createContext(ctx);
    /* the per-connection observation index of the core (a spectator's flushCellsData empties it) */
    vm.runInContext(cut(src, 'var _lmSrcObs = new Map();', '/* Speed of a cell'), ctx);
    /* lmStateTable of lib-guard.js (STATE-2), the body of a tile's and a unit's state steps */
    vm.runInContext(sourcePaths.readOpcodeReaders() + sourcePaths.readStateTable() + shiftSrc + '\n' + spectSrc + '\n;window.Spect = Spect;', ctx);
    /* the core's "Inactive players" rule, which the cursor loop of spect.js reads */
    vm.runInContext(cut(src, 'function lmMbInactiveMoves() {', '/* The HUD editor'), ctx);
    /* the core's "a player of ours alive" test, which spect.js calls on a death */
    vm.runInContext(cut(src, 'function lmMbAlive(p) {', 'window.lmMbAlive = lmMbAlive;'), ctx);
    /* one method of the LM object, up to its closing brace (the comment before the next one left out) */
    const m = (name: string, next: string): string => { const b = cut(src, '        ' + name + '(', next); return b.slice(0, b.lastIndexOf('\n        }') + 10); };
    const methods = [
        m('_lmSpecSetMode', '        _lmFullMapCrowdCheck('), m('_lmFullMapModeOff', '        _lmSpecLocal('), m('_lmSpecLocal', '        _lmSpecReconcile('),
        m('_lmSpecReconcile', '        addSpect('), m('_lmMbStop', '        _lmSpecSetMode('), m('addSpect', '        _lmBorderValid(')
    ];
    vm.runInContext('Object.assign(legendmod, {\n' + methods.join(',\n') + '\n});', ctx);
    /* a spectator's handshake as the server sends it: protocol key (241; the ping interval starts
     * on agar.io), server time (242: spectate, its tile's camera interval, free spectate), border */
    function handshake(sp: SoakSpect): void {
        if (!sp.socket || sp.socket.readyState !== 0) return;
        sp.socket.readyState = 1; sp.socket.onopen!();
        const k = new DataView(new ArrayBuffer(9)); k.setUint8(0, 241); k.setUint32(1, 12345, true);
        sp.handleMessage(k);
        const t = new DataView(new ArrayBuffer(5)); t.setUint8(0, 242); t.setUint32(1, 1700000000, true);
        sp.handleMessage(t);
        sp.setMapOffset(-h, -h, h, h);
    }
    /* cells a tile sees (in the world and its connection's index; removeCell takes them out of both) */
    function observe(sp: SoakSpect, k: number): void {
        for (let i = 0; i < k; i++) {
            const c: SoakCell = { id: sp.number * 1e6 + i, spectator: sp.number, removed: false,
                removeCell() { if (this.removed) return; this.removed = true; ctx.lmObsUntrack!(this); const j = LM.cells.indexOf(this); if (j >= 0) LM.cells.splice(j, 1); } };
            LM.cells.push(c);
            ctx.lmObsTrack!(c, sp.number);
        }
    }
    const obsLeft = (): number => { let n = 0; ctx._lmSrcObs!.forEach((set) => { n += set.size; }); return n + LM.cells.filter((c) => c.spectator > 0).length; };
    const drop = (sp: SoakSpect): void => { const s = sp.socket; if (!s) return; SL.drop(s as ledger.LedgerSocket, 1006); };
    const live = (): number => [...sockets].filter((s) => s.onmessage).length;
    function state() { const c = C.count(); return { sockets: live(), timeouts: c.to, intervals: c.iv, net: netIv(C), spects: ctx.window!.spects.length, doc: docL.size(), obs: obsLeft() }; }
    let peakSockets = 0, peakIntervals = 0, peakNet = 0, roundsOk = 0, maxTiles = 0, sentOk = true, peakObs = 0;
    const after: Array<{ sockets: number; timeouts: number; intervals: number; net: number; spects: number; doc: number; obs: number }> = [];
    function round(r: number): void {
        LM._lmSpecSetMode!('full');
        const tiles = ctx.window!.spects.filter((s) => s.tile != null);
        maxTiles = Math.max(maxTiles, tiles.length);
        tiles.forEach(handshake);
        tiles.forEach((s) => observe(s, 20));
        C.advance(1500);
        if (!tiles.every((s) => s.socket && s.socket.sent > 2)) sentOk = false;
        /* three tiles dropped by the server: each reconnects once after its backoff */
        tiles.slice(0, 3).forEach(drop);
        C.advance(1100);
        tiles.slice(0, 3).forEach(handshake);
        tiles.slice(0, 3).forEach((s) => observe(s, 20));
        LM.addSpect!(); /* the next main border packet: nothing new opens */
        /* a multibox unit that dies with the main player dead: the menu and its listeners */
        ctx.addBox!();
        const unit = ctx.window!.spects[ctx.window!.spects.length - 1];
        unit.socket!.readyState = 1; unit.socket!.onopen!(); unit.active = true; LM.play = false;
        unit.terminate();
        LM.play = true;
        const st = state();
        peakSockets = Math.max(peakSockets, st.sockets); peakIntervals = Math.max(peakIntervals, st.intervals); peakNet = Math.max(peakNet, st.net); peakObs = Math.max(peakObs, st.obs);
        if (r % 4 === 1) {
            /* server switch or lost main connection while Full Map is on (LM.connect / onClose:
             * flushCellsData() flushes the spectators, flushSpecsData) */
            LM.flushSpecsData!();
            LM._lmSpecSetMode!('ingame');
            ctx.window!.spects.forEach(handshake);
            C.advance(500);
            LM._lmSpecSetMode!('off');
        } else {
            LM._lmSpecSetMode!('ingame');
            ctx.window!.spects.filter((s) => s.tile == null && !s.player).forEach(handshake);
            C.advance(500);
            LM._lmSpecSetMode!('off');
            unit.closeConnection();
            ctx.window!.spects = ctx.window!.spects.filter((s) => s !== unit);
        }
        C.advance(60000); /* any late retry would show up as a socket now */
        const end = state();
        after.push(end);
        if (!end.sockets && !end.timeouts && !end.intervals && !end.net && !end.spects && !end.obs) roundsOk++;
    }
    return { round, after, get peakSockets() { return peakSockets; }, get peakIntervals() { return peakIntervals; }, get peakNet() { return peakNet; }, get roundsOk() { return roundsOk; },
        get maxTiles() { return maxTiles; }, get sentOk() { return sentOk; }, get peakObs() { return peakObs; }, menus: () => ctx.application.menuShown };
})();

/* ============ 1b. Multibox 2.0: up to six players through the player calls, then a server change ============ */
const M = (() => {
    const C = clock(), docL = listeners(), SL = socketLedger(), sockets = SL.live, WS = SL.WebSocket;
    class FakeDate extends Date { static override now() { return C.now; } }
    const W = 14142.135623730952, h = W / 2;
    /* the border the main connection's handshake gives (a server change clears it, the new server's sets it again) */
    const border = { mapOffsetFixed: true, mapOffsetX: 0, mapOffsetY: 0, mapMinX: -h, mapMaxX: h, mapMinY: -h, mapMaxY: h };
    const LM: SoakLmState = Object.assign({
        ws: 'wss://live-arena-abcde.agar.io:443', integrity: true, isLegendWorld: false, _lmFullMapCrowd: false, _lmLbSeq: 0, gameMode: ':ffa', play: true,
        isSocketOpen: () => true, _lmConnIs: (st: string) => st === 'live',
        _lmBorderCX: 0, _lmBorderCY: 0, _lmBorderKX: 1, _lmBorderKY: 1,
        vector: [[0, 0], [1, 0], [1, 1], [0, 1]], vnr: 0, indexedCells: {} as Record<string, SoakCell>, removedCells: [] as unknown[], cells: [] as SoakCell[], food: [] as unknown[], foodMulti: [] as unknown[], viruses: [] as unknown[],
        playerCells: [] as unknown[], playerCellsMulti: [] as unknown[], ghostCells: [] as unknown[], cellcolors: {} as Record<string, unknown>, fbOnline: [] as unknown[], cursorX: 0, cursorY: 0, rgb2Hex: () => '#ffffff', vanillaskins() { }
    }, border);
    const jq = { val: () => '', show() { return jq; }, hide() { return jq; } };
    interface MbReg {
        ordered: SoakSpect[]; bySource: Map<number, SoakSpect>; slots: Array<SoakSpect | null>; reserved: number[];
        _epoch: number; _busy: boolean; tokenSlot: number; activeSlot: number;
        count(): number; get(slot: number): SoakSpect | null;
    }
    const ctx: {
        legendmod: SoakLmState; LM: SoakLmState; console: { log(): void; warn(): void; error(): void }; Math: Math; Number: NumberConstructor; String: StringConstructor;
        Array: ArrayConstructor; Object: ObjectConstructor; Map: MapConstructor; Set: SetConstructor; WeakSet: WeakSetConstructor; JSON: JSON;
        Uint8Array: Uint8ArrayConstructor; DataView: DataViewConstructor; ArrayBuffer: ArrayBufferConstructor; Float64Array: Float64ArrayConstructor;
        Int32Array: Int32ArrayConstructor; Buffer: BufferConstructor; URL: typeof URL; Date: typeof FakeDate; WebSocket: ledger.LedgerSocketClass;
        Infinity: number; NaN: number; isFinite: typeof isFinite; parseInt: typeof parseInt; parseFloat: typeof parseFloat;
        setTimeout: Clock['setTimeout']; setInterval: Clock['setInterval']; clearTimeout: Clock['clear']; clearInterval: Clock['clear'];
        document: { addEventListener(t: string, f: unknown): void; removeEventListener(t: string, f: unknown): void };
        master: { clientVersion: number; protocolVersion: number }; proLicenceUID: string; clanTagLc: string;
        defaultmapsettings: { multiboxAmount: number; [k: string]: unknown }; defaultSettings: { foodColor: string }; profiles: unknown[]; Premadeletter123: string;
        application: {
            teamPlayers: unknown[]; menuShown: number; showMenu(): void; writeUint32(a: number[], v: number): void;
            mbEnable?(): SoakSpect | null; mbDisable?(): number; mbAddPlayer?(): SoakSpect | null; mbRemovePlayer?(s: number): boolean;
        };
        toastr: { warning(): void; error(): void; info(): void }; lmT: (k: string) => string; $: () => typeof jq;
        play(): void; window?: typeof ctx & { spects: SoakSpect[] };
        lmMbPlayers?: MbReg; addBox?: () => SoakSpect | null; multiboxPlayerEnabled?: number | null;
        lmSetMbUnit?(n: number): void;
        LMEvents?: { on(t: string, cb: () => void): void };
        _lmSoakL?: Record<string, unknown[]>;
    } = {
        legendmod: LM, LM, console: { log() { }, warn() { }, error() { } }, Math, Number, String, Array, Object, Map, Set, WeakSet, JSON, Uint8Array, DataView, ArrayBuffer,
        Float64Array, Int32Array, Buffer, URL, Date: FakeDate, WebSocket: WS, Infinity, NaN, isFinite, parseInt, parseFloat,
        setTimeout: C.setTimeout, setInterval: C.setInterval, clearTimeout: C.clear, clearInterval: C.clear,
        document: { addEventListener: (t, f) => docL.add(t, f), removeEventListener: (t, f) => docL.remove(t, f) },
        master: { clientVersion: 31100, protocolVersion: 23 }, proLicenceUID: 'x', clanTagLc: '',
        defaultmapsettings: { multiboxAmount: 6 }, defaultSettings: { foodColor: '#5000ff' }, profiles: [], Premadeletter123: 'LM',
        application: { teamPlayers: [], menuShown: 0, showMenu() { this.menuShown++; }, writeUint32(a, v) { a.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24); } },
        toastr: { warning() { }, error() { }, info() { } }, lmT: (k) => k, $: () => jq,
        play() { LM.play = true; }
    };
    ctx.window = ctx as typeof ctx & { spects: SoakSpect[] };
    vm.createContext(ctx);
    /* the real core: LMEvents (its listener table where the test can count it) .. lmMbPlayers and
     * the multibox functions, lmTimeAlive, the indexed lists (window.lmCellIdx, as the core sets it) */
    const evSrc = cut(src, '/* LMEvents: hooks for user scripts', 'window.OgVer');
    if (evSrc.indexOf('var L = Object.create(null)') < 0) throw new Error('LMEvents listener table not found');
    vm.runInContext(evSrc.replace('var L = Object.create(null)', 'var L = window._lmSoakL = Object.create(null)') + '\n' +
        cut(src, 'function lmTimeAlive(p, n, now) {', '/* Session summary') + '\n' + cut(src, '    function quickSwapDelete(arr, index, idxProp) {', '    var ogarCellPool') +
        '\nwindow.lmCellIdx = { push: indexedPush, of: lmIdxOf, remove: lmIdxRemove, filter: lmIdxFilter };', ctx);
    vm.runInContext(sourcePaths.readOpcodeReaders() + shiftSrc + '\n' + spectSrc + '\n;window.Spect = Spect;', ctx);
    vm.runInContext(cut(src, 'function lmMbInactiveMoves() {', '/* The HUD editor'), ctx);
    const m = (name: string, next: string): string => { const b = cut(src, '        ' + name + '(', next); return b.slice(0, b.lastIndexOf('\n        }') + 10); };
    const lmMethods = [
        m('_lmSpecSetMode', '        _lmFullMapCrowdCheck('), m('_lmFullMapModeOff', '        _lmSpecLocal('), m('_lmSpecLocal', '        _lmSpecReconcile('),
        m('_lmSpecReconcile', '        addSpect('), m('_lmMbStop', '        flushSpecsData('), m('flushSpecsData', '        /* Spectator toggles'), m('addSpect', '        _lmBorderValid('),
        m('flushCellsData', '        _lmMbStop(')
    ];
    const appMethods = [m('_lmMbStart', '        /* Multibox players, one implementation'), m('mbEnable', '        mbDisable('), m('mbDisable', '        mbAddPlayer('),
        m('mbAddPlayer', '        mbRemovePlayer('), m('mbRemovePlayer', '        mbSelectPlayer(')];
    vm.runInContext('Object.assign(legendmod, {\n' + lmMethods.join(',\n') + '\n});\nObject.assign(application, {\n' + appMethods.join(',\n') + '\n});', ctx);
    const app = ctx.application, reg = ctx.lmMbPlayers!;
    function handshake(sp: SoakSpect): void {
        if (!sp.socket || sp.socket.readyState !== 0) return;
        sp.socket.readyState = 1; sp.socket.onopen!();
        const k = new DataView(new ArrayBuffer(9)); k.setUint8(0, 241); k.setUint32(1, 12345, true);
        sp.handleMessage(k);
        if (sp.player) return; /* a unit's login (242) is not part of this */
        const t = new DataView(new ArrayBuffer(5)); t.setUint8(0, 242); t.setUint32(1, 1700000000, true);
        sp.handleMessage(t);
        sp.setMapOffset(-h, -h, h, h);
    }
    const live = (): number => [...sockets].filter((s) => s.onmessage).length;
    /* a unit's life: its socket opens and the server gives it CELLS own cells (opcode 32 after their records) */
    const CELLS = 3, made: SoakSpect[] = [], cells: SoakCell[] = [];
    function bring(u: SoakSpect | null | undefined): SoakSpect | null {
        if (!u) return null;
        made.push(u);
        handshake(u);
        for (let j = 0; j < CELLS; j++) {
            const id = u.number * 1000 + j + 1;
            const c: SoakCell = { id, spectator: u.number, _lmGen: u.connectionGeneration!, removed: false, isFood: false, x: 0, y: 0, size: 60 };
            LM.indexedCells['' + id] = c;
            cells.push(c);
            u._lmOwnAdd(id);
        }
        return u;
    }
    /* per round: the players, their events, what was open at the peak */
    const ev: Record<string, number> = { playerAdded: 0, playerRemoved: 0, playerSpawned: 0 };
    Object.keys(ev).forEach((t) => ctx.LMEvents!.on(t, () => { ev[t]++; }));
    const evL = (): string => JSON.stringify(Object.keys(ctx._lmSoakL!).sort().map((k) => k + ':' + ctx._lmSoakL![k].length));
    const evBase = evL(), docBase = docL.size();
    const slotsOf = (): string => reg.ordered.map((u) => u.slotId).join();
    const bySourceOk = (): boolean => reg.bySource.size === reg.ordered.length && reg.ordered.every((u) => reg.bySource.get(u.number) === u);
    const units = (): SoakSpect[] => ctx.window!.spects.filter((s) => s && s.player);
    const bad: string[] = [], rounds: Array<{ fm: boolean; peak: { sockets: number; intervals: number; net: number; timeouts: number; nums: string }; netOff: number }> = [];
    let roundsOk = 0;
    const need = (r: number, what: string, ok: boolean): boolean => { if (!ok) bad.push('round ' + r + ': ' + what); return ok; };
    function round(r: number): void {
        const fm = r % 2 === 1, b0 = bad.length;
        made.length = 0; cells.length = 0;
        Object.keys(ev).forEach((t) => { ev[t] = 0; });
        if (fm) {
            LM._lmSpecSetMode!('full');
            ctx.window!.spects.forEach(handshake);
            C.advance(300);
        }
        const tiles = live();
        if (fm) need(r, 'Full Map on: 15 tiles', tiles === 15);
        /* enable: one unit (P2); the main player stays controlled until P2's first spawn takes the
         * focus (fbf552277: a unit is not steered before its orientation is known); enable again
         * opens nothing */
        const u2 = bring(app.mbEnable!());
        need(r, 'enable: P2 in slot 2, the main player still controlled until its spawn', !!u2 && u2.slotId === 2 && !ctx.multiboxPlayerEnabled && app.mbEnable!() === u2 && units().length === 1);
        /* Add Player up to six players (Settings "Maximum Multibox players" 6), then no more */
        for (let i = 0; i < 4; i++) bring(app.mbAddPlayer!());
        const epoch = reg._epoch, nums = units().map((u) => u.number).join();
        need(r, 'six players: slots 2..6, one socket each', slotsOf() === '2,3,4,5,6' && reg.count() === 6 && bySourceOk() && live() === tiles + 5 &&
            LM.playerCellsMulti.length === 5 * CELLS && ctx.window!.spects.length === tiles + 5);
        need(r, 'a seventh: none, no socket, no reservation', app.mbAddPlayer!() === null && live() === tiles + 5 && reg._epoch === epoch && units().length === 5);
        /* the maximum at the public entry too (spect.js addBox), and lowered to 3 with six open:
         * nobody closes, nothing opens, no slot is held */
        need(r, 'a direct addBox at six: none, no socket, no reservation', ctx.addBox!() === null && live() === tiles + 5 && reg._epoch === epoch);
        ctx.defaultmapsettings.multiboxAmount = 3;
        need(r, 'maximum lowered to 3: the six stay, addBox / Add Player refuse, no socket', ctx.addBox!() === null && app.mbAddPlayer!() === null &&
            units().length === 5 && live() === tiles + 5 && reg._epoch === epoch && reg.count() === 6);
        ctx.defaultmapsettings.multiboxAmount = 6;
        /* P3..P6 of Add Player never take the focus at their spawn (decision 1), P2 of enable does */
        need(r, 'P2 may take the focus at its spawn, P3..P6 may not', units().map((u) => (u._lmFocusClaimed ? 'c' : '-') + u.slotId).join() === '-2,c3,c4,c5,c6');
        C.advance(200); /* the units' cursor loops (and the tiles') run */
        const peak = { sockets: live(), intervals: C.count().iv, net: netIv(C), timeouts: C.count().to, nums };
        /* remove a middle slot (P4): the others keep their slots and numbers */
        const p4 = reg.get(4)!, n4 = p4.number, e4 = p4.slotEpoch!;
        need(r, 'remove P4', app.mbRemovePlayer!(4) === true && reg.get(4) === null && !reg.bySource.has(n4) && slotsOf() === '2,3,5,6' && bySourceOk() &&
            !p4.socket && !ctx.window!.spects.includes(p4) && p4._lmOwn.length === 0 && LM.playerCellsMulti.length === 4 * CELLS && live() === tiles + 4 &&
            units().map((u) => u.number).join() === nums.split(',').filter((n) => +n !== n4).join());
        /* Add Player again: the free slot 4 with a new slotEpoch */
        const q4 = bring(app.mbAddPlayer!());
        need(r, 'add again: slot 4 reused with a new slotEpoch', !!q4 && q4.slotId === 4 && q4.slotEpoch! > e4 && reg.get(4) === q4 && slotsOf() === '2,3,4,5,6' && bySourceOk() &&
            live() === tiles + 5 && LM.playerCellsMulti.length === 5 * CELLS);
        /* multibox off: every unit closes, the tiles stay */
        need(r, 'disable: five units closed, the tiles stay', app.mbDisable!() === 5 && !reg.ordered.length && !reg.bySource.size && live() === tiles &&
            !units().length && LM.playerCellsMulti.length === 0 && ctx.multiboxPlayerEnabled == null && LM.multiBoxPlayerExists === false);
        /* PERF-09: multibox off: the tiles keep the shared run (Full Map on), nothing else does */
        const netOff = netIv(C);
        need(r, 'disable: the cursor and tile intervals ' + netOff + ' (Full Map ' + (fm ? 'on: the one shared run' : 'off: none') + ')', netOff === (fm ? 1 : 0));
        /* three players again, the focus on P3, then a server change (LM.connect: the connection's own flush) */
        bring(app.mbEnable!()); bring(app.mbAddPlayer!()); bring(app.mbAddPlayer!());
        const p3 = reg.get(3);
        if (need(r, 'P3 there for the focus', !!p3)) ctx.lmSetMbUnit!(p3!.number);
        C.advance(100);
        need(r, 'three players again in slots 2..4', slotsOf() === '2,3,4' && bySourceOk() && live() === tiles + 3 && LM.playerCellsMulti.length === 3 * CELLS);
        LM.flushCellsData!();
        need(r, 'server change: every socket closed, the slots free, focus on P1', live() === 0 && !ctx.window!.spects.length && !reg.ordered.length &&
            ctx.multiboxPlayerEnabled == null && reg.activeSlot === 1);
        Object.assign(LM, border); /* the next server's handshake */
        if (fm) LM._lmSpecSetMode!('off');
        C.advance(60000); /* a late reconnect or retry would show up now */
        const cnt = C.count();
        const end = {
            sockets: live(), timeouts: cnt.to, intervals: cnt.iv, net: netIv(C), spects: ctx.window!.spects.length, doc: docL.size() - docBase, ev: evL() === evBase,
            reg: reg.slots.every((s) => s === null) && reg.reserved.every((x) => x === 0) && reg.bySource.size === 0 && reg.ordered.length === 0 &&
                reg._busy === false && reg.tokenSlot === 0 && reg.activeSlot === 1,
            multi: LM.playerCellsMulti.length, focus: ctx.multiboxPlayerEnabled == null && LM.multiBoxPlayerExists === false,
            own: made.every((u) => u._lmOwn.length === 0 && (!u._lmOwnIds || u._lmOwnIds.size === 0) && (!u.playerCellIDs || !u.playerCellIDs.length) && !u.socket && !u.positionController && !u.pingInterval),
            cells: cells.every((c) => c._lmOwner == null && !(c._playerMultiIdx! >= 0)),
            events: ev.playerAdded === 9 && ev.playerRemoved === 9 && ev.playerSpawned === 9
        };
        need(r, 'back to the baseline ' + JSON.stringify(end), !end.sockets && !end.timeouts && !end.intervals && !end.net && !end.spects && !end.doc && end.ev && end.reg &&
            !end.multi && end.focus && end.own && end.cells && end.events);
        rounds.push({ fm, peak, netOff });
        if (bad.length === b0) roundsOk++;
    }
    /* nothing grows from round to round: the same peak (sockets, intervals, timeouts) and unit numbers per Full Map state */
    function steady(): boolean {
        const ref: Record<string, string> = {};
        return rounds.every((x) => { const k = x.fm ? 'fm' : 'off', s = JSON.stringify(x.peak); if (!(k in ref)) ref[k] = s; return ref[k] === s; });
    }
    return { round, bad, rounds, steady, get roundsOk() { return roundsOk; } };
})();

/* ============ 2. LMEvents + death recap: spawn / death / server change ============ */
const E = (() => {
    const C = clock();
    class El {
        children: El[] = []; style: Record<string, unknown> = {}; textContent = ''; parentNode: El | null = null;
        id?: string;
        get firstChild(): El | null { return this.children[0] || null; }
        get nextSibling(): El | null { const a = this.parentNode ? this.parentNode.children : []; return a[a.indexOf(this) + 1] || null; }
        appendChild(c: El): El { c.parentNode = this; this.children.push(c); return c; }
        removeChild(c: El): El { this.children = this.children.filter((x) => x !== c); c.parentNode = null; return c; }
        getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; }
        querySelector(): El | null { return null; }
        contains?: () => boolean;
    }
    const body = new El(), byId: Record<string, El> = {};
    body.contains = () => false;
    const store: Record<string, string> = {};
    const ctx: {
        Date: { now(): number }; Math: Math; Number: NumberConstructor; String: StringConstructor; Array: ArrayConstructor; Object: ObjectConstructor;
        Float64Array: Float64ArrayConstructor; Int32Array: Int32ArrayConstructor; Uint16Array: Uint16ArrayConstructor; Infinity: number;
        isFinite: typeof isFinite; WeakSet: WeakSetConstructor;
        console: { log(): void; warn(): void; error(): void };
        setTimeout: Clock['setTimeout']; setInterval: Clock['setInterval']; clearTimeout: Clock['clear']; clearInterval: Clock['clear'];
        localStorage: { getItem(k: string): string | null; setItem(k: string, v: unknown): void };
        document: { getElementById(id: string): El | null; createElement(): El; body: El };
        innerWidth: number; innerHeight: number; lmT: (k: string) => string;
        legendmod5: { gameOverStats: boolean };
        legendmod: { play: boolean; playerCells: unknown[]; cells: unknown[]; playerMass: number; ws: string };
        window?: typeof ctx;
        LMDeathRecap?: { sync(): void };
        LMEvents?: { emit(name: string, data: unknown): void };
        _lmSoakL?: Record<string, unknown[]>;
    } = {
        Date: { now: () => C.now }, Math, Number, String, Array, Object, Float64Array, Int32Array, Uint16Array, Infinity, isFinite, WeakSet,
        console: { log() { }, warn() { }, error() { } },
        setTimeout: C.setTimeout, setInterval: C.setInterval, clearTimeout: C.clear, clearInterval: C.clear,
        localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
        document: { getElementById: (id) => (byId[id] && byId[id].parentNode ? byId[id] : null), createElement: () => new El(), body },
        innerWidth: 915, innerHeight: 412, lmT: (k) => k,
        legendmod5: { gameOverStats: true },
        legendmod: { play: false, playerCells: [], cells: [], playerMass: 0, ws: 'wss://x' }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    /* the real LMEvents, with its (private) listener table kept where the test can count it */
    const evSrc = cut(src, '/* LMEvents: hooks for user scripts', 'window.spects = window.spects || [];');
    if (evSrc.indexOf('var L = Object.create(null)') < 0) throw new Error('LMEvents listener table not found');
    vm.runInContext(evSrc.replace('var L = Object.create(null)', 'var L = window._lmSoakL = Object.create(null)'), ctx);
    /* the core's "a player of ours alive" test, which deathrecap.js asks (D-1) */
    vm.runInContext(cut(src, 'function lmMbAlive(p) {', 'window.lmMbAlive = lmMbAlive;'), ctx);
    vm.runInContext(drSrc, ctx);
    ctx.LMDeathRecap!.sync();
    const ev = ctx.LMEvents!, lm = ctx.legendmod;
    const counts = (): number[] => ['spawn', 'death', 'serverChange'].map((n) => (ctx._lmSoakL![n] || []).length);
    let maxIv = 0, ivAfterDeath = 0, listOk = true;
    const base = JSON.stringify(counts());
    function round(r: number): void {
        lm.play = true; lm.playerCells = [{ size: 100, x: 0, y: 0 }]; lm.playerMass = 100;
        ev.emit('spawn', { time: C.now });
        C.advance(1200);
        maxIv = Math.max(maxIv, C.count().iv);
        lm.play = false; lm.playerCells = [];
        ev.emit('death', { time: C.now, mass: 100, msAlive: 1200, unit: 0, scope: 'all' });
        ivAfterDeath = Math.max(ivAfterDeath, C.count().iv);
        if (r % 5 === 0) ev.emit('serverChange', { from: 'a', to: 'b' });
        if (r % 7 === 0) { ctx.legendmod5.gameOverStats = false; ctx.LMDeathRecap!.sync(); ctx.legendmod5.gameOverStats = true; ctx.LMDeathRecap!.sync(); }
        C.advance(10000);
        if (JSON.stringify(counts()) !== base) listOk = false;
    }
    return { round, base, get maxIv() { return maxIv; }, get ivAfterDeath() { return ivAfterDeath; }, get listOk() { return listOk; }, pending: () => C.count(), listeners: counts };
})();

/* ============ 2b. the main connection: connect, open, first packets, a drop or a server switch, the reconnect ============ */
/* The real LM.connect / _finishConnect / _lmConnWatch / onOpen / onMessage / onClose / _lmConnTo /
 * closeConnection / _clearKeepalives, the protocol adapters (their ping intervals) and core.connect /
 * core.disconnect, in a stubbed scope as reconnect.js runs them (whatever the code reads and this test
 * does not give is a callable stub; no network): its timers, intervals, sockets and listeners are the
 * ledger's. A socket is a browser's: close() is CLOSING at once and CLOSED with its close event (when
 * a handler is still set) 30 ms later, so the agar.io > agar.io switch waits for it as in the page. */
interface MainLM {
    socket: object | null; serverType?: string; connectionIntegrity?: boolean; _lmConnState?: string;
    clientKey?: number | null; lastPacketReceived?: number; lastValidPacket?: number; _lmLastWorldUpdate?: number;
    _lmConnTo(next: string, why: string, from?: string): boolean;
}
interface MainCore { connect(url: string): void; disconnect(): void }
const MC = (() => {
    const L = ledger.ledger(), C = L.clock, made: ledger.LedgerSocket[] = [], lf = src.replace(/\r\n/g, '\n');
    /* the engine's address helpers (history-badges.js, loaded before ws-client.js) */
    const HOST = hostHelpers.hostHelpers();
    class BrowserWS extends L.sockets.WebSocket {
        constructor(url: string) { super(url); made.push(this); }
        override close(): void {
            if (this.readyState >= 2) return;
            this.readyState = 2;
            C.setTimeout(() => { super.close(); if (this.onclose) this.onclose({ code: 1000 }); }, 30);
        }
    }
    class FakeDate extends Date { static override now() { return C.now; } }
    const stub: unknown = new Proxy(function () { return stub; }, {
        get: (_t, k) => k === Symbol.toPrimitive ? () => '' : k === 'length' ? 1 : k === 'then' ? undefined : stub, set: () => true, apply: () => stub
    });
    const counts: Record<string, number> = {}, seq: string[] = [];
    let core: MainCore | null = null;
    /* master's recovery after an agar.io drop (master.onDisconnect), in short: a new generation, the same arena 1 s later */
    const master = {
        connectionGeneration: 0, _unexpectedFails: 0, _lmRealmTimer: null, _lmFindGaveUp: false, findServerTimer: 0,
        onConnect() { },
        onDisconnect(info: { ws: string }) {
            master.connectionGeneration++;
            master.findServerTimer = C.setTimeout(() => { master.findServerTimer = 0; if (core) core.connect(info.ws); }, 1000);
        }
    };
    const winRaw: Record<string, unknown> = {
        agarioUID: '', expandingLandUID: '', _lwAuth: null, master, _lmReplayQuiet: false, _lmConnLenient: false,
        LMEvents: { _has: () => false, emit() { } }, lmCounters: { inc: (k: string) => { counts[k] = (counts[k] || 0) + 1; } },
        addEventListener: L.listeners.add, removeEventListener: L.listeners.remove, lmProtocolAdapters: undefined
    };
    const win = new Proxy(winRaw, { get: (t, k) => (typeof k === 'string' && k in t ? t[k] : stub), set: (t, k, v) => { if (typeof k === 'string') t[k] = v; return true; } });
    const base: Record<string, unknown> = {
        window: win, document: { hidden: false, addEventListener: L.listeners.add, removeEventListener: L.listeners.remove },
        WebSocket: BrowserWS, setTimeout: C.setTimeout, clearTimeout: C.clear, setInterval: C.setInterval, clearInterval: C.clear,
        performance: { now: () => C.now }, console: { log() { }, warn() { }, error() { } }, Date: FakeDate,
        Math: Object.assign(Object.create(Math), { random: () => 0.5 }), Object, Array, String, Number, Boolean, JSON, parseInt, URL, URLSearchParams,
        Promise, Error, DataView, ArrayBuffer, Uint8Array, undefined, _lmAddrParts: HOST._lmAddrParts, _lmAddrHostIs: HOST._lmAddrHostIs
    };
    const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : (typeof k === 'string' && k in t ? t[k] : stub) });
    /* the protocol adapters and lmStateTable of lib-guard.js (STATE-2), the body of LM._lmConnTo */
    new Function('scope', 'with (scope) {' + sourcePaths.readProtocolAdapters() + '\n' + sourcePaths.readStateTable() + '}')(scope);
    const body = (parts: string[]): string => parts.map((p) => p.replace(/,\s*$/, '')).join(',\n');
    const LM: MainLM = Object.assign(new Function('scope', 'with (scope) { return ({' + body([
        cut(lf, '        connect(t) {\n', '        replayfunctions() {'),
        cut(lf, '        closeConnection() {\n            /* P1 fix', '        _senpaCanSend() {'),
        cut(lf, '        _lmResetMapEvent() {\n', '        /* ms since the current map event began')
    ]) + '}); }')(scope), {
        flushCellsData() { }, replayfunctions() { }, createView: () => stub, sendMessage() { }, mapEvent: {}, decayInfo: {},
        /* the packet switch (not part of this): the 241 key, the time of a packet and of a world update */
        handleMessage(this: MainLM, view: DataView) {
            this.lastPacketReceived = this.lastValidPacket = C.now;
            if (view.getUint8(0) === 241) this.clientKey = 1;
            if (view.getUint8(0) === 16) this._lmLastWorldUpdate = C.now;
        }
    });
    base.LM = LM; winRaw.legendmod = LM;
    const theCore: MainCore = new Function('scope', 'with (scope) { return ({' + body([cut(lf, '        connect(url) {\n', '        sendNick(nick) {')]) + '}); }')(scope);
    core = theCore; winRaw.core = theCore;
    const to = LM._lmConnTo;
    LM._lmConnTo = function (this: MainLM, n: string, why: string, from?: string): boolean { const r = to.call(this, n, why, from); if (r) seq.push(n); return r; };

    const fire = (s: object, k: string, ev?: unknown): void => { const f: unknown = Reflect.get(s, k); if (typeof f === 'function') f.call(s, ev); };
    const sock = (): ledger.LedgerSocket => { const s = LM.socket; const m = made.find((x) => x === s); if (!m) throw new Error('no main socket'); return m; };
    let peak: Record<string, number> = {};
    const sample = (): void => { const n = L.snapshot(); for (const k of ['sockets', 'intervals', 'timeouts']) peak[k] = Math.max(peak[k] || 0, n[k]); };
    const step = (ms: number): void => { C.advance(ms); sample(); };
    /* the server accepts the socket and sends its first packets (agar.io: the 241 key first); 6 s of play
     * (the 5 s stability timer runs, the ping interval ticks), or less to close it with that timer pending */
    const open = (play = 6000): void => {
        step(50);
        const s = sock(), pk = (op: number): void => { const b = new ArrayBuffer(5); new DataView(b).setUint8(0, op); fire(s, 'onmessage', { data: b }); };
        s.readyState = 1; fire(s, 'onopen'); sample();
        if (LM.connectionIntegrity) pk(241);
        pk(16); sample();
        step(play);
    };
    const AG1 = 'wss://live-arena-abcde.agar.io:443', AG2 = 'wss://live-arena-fghij.agar.io:443', EL1 = 'wss://ffa.legendmod.ml:8080', EL2 = 'wss://eu.expanding.land/ws.lm';
    const handlers = (s: object): number => ['onopen', 'onmessage', 'onerror', 'onclose'].filter((k) => Reflect.get(s, k)).length;
    const rounds: Array<{ ok: boolean; seq: string; peak: string; left: string; made: number }> = [];
    let first: { seq: string; peak: string; listeners: number; diff: string; made: number } | null = null;
    function round(): boolean {
        const before = L.snapshot();
        peak = {}; seq.length = 0; made.length = 0;
        theCore.connect(AG1); open();
        /* agar.io drops it: master's recovery reconnects the same arena */
        L.sockets.drop(sock()); sample(); step(1000); open();
        /* a switch to another arena: the new socket waits for the old one's close */
        theCore.connect(AG2); open();
        /* to a private Expanding Land server (no account: no logout wait) */
        theCore.connect(EL1); open();
        /* it drops: the private-server retry (1 s) reconnects it */
        L.sockets.drop(sock()); sample(); step(1000); open();
        /* a switch to another Expanding Land server, then Disconnect 1 s later, its stability timer still pending */
        theCore.connect(EL2); open(1000);
        theCore.disconnect(); step(1000);
        const n = L.snapshot(), live = made.filter((s) => s.readyState !== 3 || handlers(s) > 0).length;
        const r = { seq: seq.join(), peak: JSON.stringify(peak), made: made.length,
            left: JSON.stringify({ state: LM._lmConnState, sockets: live, intervals: n.intervals, timeouts: n.timeouts, listeners: n.listeners }), ok: false };
        if (!first) { first = { seq: r.seq, peak: r.peak, listeners: n.listeners, diff: JSON.stringify(L.diff(before, n)), made: r.made }; return true; }
        r.ok = LM._lmConnState === 'idle' && live === 0 && n.sockets === 0 && n.intervals === 0 && n.timeouts === 0 && n.listeners === first.listeners &&
            r.seq === first.seq && r.peak === first.peak && r.made === first.made && !counts.illegalConnTransitions;
        rounds.push(r);
        return r.ok;
    }
    return { round, rounds, counts, get first() { return first; }, get ok() { return rounds.filter((x) => x.ok).length; } };
})();

/* ============ the soak ============ */
const N = 40;
/* ============ 4. the shared 40 ms run (spect/net-tick.js, PERF-09) ============ */
const NT = (() => {
    const C = clock(), log: string[] = [];
    const ctx: {
        setInterval: Clock['setInterval']; clearInterval: Clock['clear']; Map: MapConstructor; Array: ArrayConstructor;
        lmNetTick?: { RANK_MAIN: number; RANK_SPECT: number; RANK_TILE: number; add(fn: () => void, every: number, rank: number): number; remove(id: number | null): void; size(): number };
    } = { setInterval: C.setInterval, clearInterval: C.clear, Map, Array };
    vm.createContext(ctx);
    vm.runInContext(_lmReadSource('LMexpress/engine/spect/net-tick.js'), ctx);
    const T = ctx.lmNetTick, at = (): number => C.now - 1e9;
    if (!T) throw new Error('net-tick.js: no lmNetTick');
    const add = (name: string, every: number, rank: number): number => T.add(() => { log.push(name + '@' + at()); }, every, rank);
    /* joined in a mixed order: a tile, P4, a free spectator, P2, the main connection and a second
     * tile, then a third tile after the first run (another phase) */
    const ids: Record<string, number> = {};
    ids.t1 = add('T1', 100, T.RANK_TILE); ids.p4 = add('P4', 40, 4); ids.sp = add('S', 40, T.RANK_SPECT);
    ids.p2 = add('P2', 40, 2); ids.main = add('P1', 40, T.RANK_MAIN); ids.t3 = add('T3', 100, T.RANK_TILE);
    const oneTimer = netIv(C) === 1 && C.count().iv === 1;
    C.advance(60); ids.t2 = add('T2', 100, T.RANK_TILE);
    C.advance(1200 - 60);
    const runs = (n: string): number[] => log.filter((x) => x.startsWith(n + '@')).map((x) => +x.split('@')[1]);
    const gaps = (a: number[]): number[] => a.slice(1).map((x, i) => x - a[i]);
    const turns = (g: number[]): boolean => g.every((x, i) => (x === 80 || x === 120) && (!i || x !== g[i - 1]));
    const t1 = runs('T1'), t2 = runs('T2'), t3 = runs('T3');
    const inRun = (ms: number): string => log.filter((x) => x.endsWith('@' + ms)).join();
    const first = inRun(40), at120 = inRun(120), at160 = inRun(160), cursors = ['P1', 'P2', 'P4', 'S'].map((n) => runs(n).length);
    /* an entry removed during a run by an earlier one does not run; one that throws does not stop the others */
    log.length = 0;
    const killer = T.add(() => { T.remove(ids.p4); log.push('K'); }, 40, 3);
    const thrower = T.add(() => { throw new Error('boom'); }, 40, 1);
    const run = [...C.live.values()].find((v) => v.every === 40);
    if (!run) throw new Error('net-tick.js: no 40 ms run');
    let threw = '';
    try { run.fn(); } catch (e) { threw = String(e); }
    const removedRun = log.map((x) => x.split('@')[0]).filter((n) => n[0] !== 'T').join();
    T.remove(killer); T.remove(thrower);
    /* every entry gone: no timer; a new entry starts it again */
    for (const k of Object.keys(ids)) T.remove(ids[k]);
    T.remove(ids.main); T.remove(null); /* twice, and no id: nothing */
    const none = T.size() === 0 && C.count().iv === 0;
    const again = T.add(() => { }, 40, 0), restarted = C.count().iv === 1;
    T.remove(again);
    return { oneTimer, first, t1, t2, t3, g1: gaps(t1), g2: gaps(t2), turns: turns(gaps(t1)) && turns(gaps(t2)) && turns(gaps(t3)),
        cursors, at120, at160, threw, removedRun, none, restarted, end: C.count().iv };
})();

S.round(0); E.round(0); M.round(0); MC.round();
gc(); const heap0 = heapMB();
/* a round that leaves something behind ends the soak (leaked intervals would only slow the later rounds down) */
for (let r = 1; r <= N && S.roundsOk === r && M.roundsOk === r && E.listOk && MC.ok === r - 1; r++) { S.round(r); E.round(r); M.round(r); MC.round(); }
gc(); const heap1 = heapMB();

const a = S.after;
check('Full Map on opens the planned tiles (' + S.maxTiles + '), each sends its camera after the handshake', S.maxTiles === 15 && S.sentOk);
check('while on: at most the 15 tiles + 1 unit open (peak ' + S.peakSockets + ' sockets, ' + S.peakIntervals + ' intervals)', S.peakSockets <= 16 && S.peakSockets >= 15 && S.peakIntervals >= 15 && S.peakIntervals <= 33);
check('every round ends with no socket, timeout, interval, spectator or observation left (' + S.roundsOk + '/' + a.length + ' of ' + (N + 1) + ', ' + S.peakObs + ' observations while on, index + world)', S.roundsOk === a.length && S.peakObs === 2 * 15 * 20, JSON.stringify(a.find((x) => x.sockets || x.timeouts || x.intervals || x.spects || x.obs)));
check('a dying unit adds the death-menu listeners once (5), not once per death', a.every((x) => x.doc === 5) && S.menus() === a.length, a.map((x) => x.doc).join(','));
check('multibox: ' + M.roundsOk + '/' + M.rounds.length + ' rounds of six players (enable, add, a seventh refused, remove P4, add again, off, a server change) end with no socket, timer, listener, slot, reservation, source, spect, playerCellsMulti or own cell left',
    M.roundsOk === M.rounds.length && M.rounds.length === N + 1, M.bad.slice(0, 3).join(' / '));
check('multibox: the peak and the unit numbers are the same every round, nothing grows (off ' + JSON.stringify(M.rounds[0] && M.rounds[0].peak) + ', Full Map ' + JSON.stringify(M.rounds[1] && M.rounds[1].peak) + ')', M.steady() && M.rounds.some((x) => x.fm) && M.rounds.some((x) => !x.fm),
    JSON.stringify(M.rounds.slice(0, 2).map((x) => x.peak)));
check('LMEvents: spawn / death / server change listener lists keep their size over ' + (N + 1) + ' lives and switch toggles (' + E.base + ')', E.listOk && E.base === '[1,1,1]', JSON.stringify(E.listeners()));
check('death recap: one sampling interval while alive, none after the death or at the end', E.maxIv === 1 && E.ivAfterDeath === 0 && E.pending().iv === 0, E.maxIv + '/' + E.ivAfterDeath + '/' + E.pending().iv);
/* the steps of a main-connection round: agar.io open, its drop and master's reconnect, a switch to another arena, to
 * Expanding Land, its drop and the retry, a switch to another Expanding Land server, Disconnect */
const MC_SEQ = ['connecting,handshaking,open', 'closing,reconnect-wait', 'connecting,handshaking,open', 'connecting,handshaking,open', 'connecting,handshaking,open',
    'closing,reconnect-wait', 'connecting,handshaking,open', 'connecting,handshaking,open', 'idle'].join();
const mcBad = MC.rounds.filter((x) => !x.ok), mc0 = MC.first;
check('main connection: the first round (agar.io and a private Expanding Land server) walks connect > open, a drop > the reconnect, a server switch and Disconnect (' + (mc0 && mc0.seq.split(',').length) + ' steps, 6 sockets) and adds only the page\'s one network-diagnostics listener (' + (mc0 && mc0.diff) + ')',
    !!mc0 && mc0.seq === MC_SEQ && mc0.made === 6 && mc0.diff === '{"listeners":1}' && mc0.listeners === 1, mc0 ? mc0.seq + ' ' + mc0.diff : 'not run');
check('main connection: ' + MC.ok + '/' + N + ' rounds end idle with 0 sockets with handlers, 0 intervals and 0 pending timeouts, the listener count unchanged and the same peak every round (' + (mc0 && mc0.peak) + ')',
    MC.ok === N && MC.rounds.length === N, JSON.stringify(mcBad.slice(0, 2)) + ' ' + JSON.stringify(MC.counts));
/* PERF-09 */
const fmPeak = M.rounds.find((x) => x.fm), offPeak = M.rounds.find((x) => !x.fm);
check('PERF-09: six players with the Full Map on hold ' + (fmPeak && fmPeak.peak.net) + ' cursor and tile intervals (at most 3; one per connection before, about 22), ' + (offPeak && offPeak.peak.net) + ' with the Full Map off',
    !!fmPeak && !!offPeak && M.rounds.every((x) => x.peak.net <= 3 && x.peak.net >= 1) && fmPeak.peak.sockets === 20, JSON.stringify(M.rounds.slice(0, 2).map((x) => x.peak)));
check('PERF-09: none after multibox off with the Full Map off, the one run of the tiles with it on, none at the end of every round (Full Map and multibox off)',
    M.rounds.every((x) => x.netOff === (x.fm ? 1 : 0)) && M.roundsOk === M.rounds.length, JSON.stringify(M.rounds.slice(0, 2).map((x) => x.netOff)));
check('PERF-09: spectators (15 tiles, a unit): at most 3 cursor and tile intervals while on (' + S.peakNet + '), none after Full Map off', S.peakNet >= 1 && S.peakNet <= 3 && a.every((x) => x.net === 0), S.peakNet);
check('PERF-09 net-tick.js: one timer for every entry, the first run (40 ms) visits the main connection, P2, P4, then the spectator (' + NT.first + ')',
    NT.oneTimer && NT.first === 'P1@40,P2@40,P4@40,S@40', NT.first);
check('PERF-09 net-tick.js: in 1200 ms each cursor ran 30 times (' + NT.cursors + '), each tile by its own phase every 80 and 120 ms in turn, 100 on average (T1 ' + NT.g1.join('/') + ', T2 from 60 ms ' + NT.g2.join('/') + ')',
    NT.cursors.every((n) => n === 30) && NT.turns && NT.t1.length === 12 && NT.t3.length === 12 && NT.t2.length === 11 && NT.t1[0] === 120 && NT.t2[0] === 160,
    JSON.stringify({ t1: NT.t1, t2: NT.t2, t3: NT.t3 }));
check('PERF-09 net-tick.js: a run visits the main connection, the units in slot order, the spectator, then the tiles due in their joining order; a later tile runs in other runs (' + NT.at120 + ' / ' + NT.at160 + ')',
    NT.at120 === 'P1@120,P2@120,P4@120,S@120,T1@120,T3@120' && NT.at160 === 'P1@160,P2@160,P4@160,S@160,T2@160', NT.at120 + ' / ' + NT.at160);
check('PERF-09 net-tick.js: an entry removed during a run (P4 by the one before it) does not run, one that throws does not stop the others and its error comes after the run (' + NT.removedRun + ', ' + NT.threw + ')',
    NT.removedRun === 'P1,P2,K,S' && NT.threw === 'Error: boom', NT.removedRun + ' ' + NT.threw);
check('PERF-09 net-tick.js: the last entry removed stops the timer, a new one starts it, none left', NT.none && NT.restarted && NT.end === 0);
check('heap after GC: +' + (heap1 - heap0).toFixed(2) + ' MB over ' + N + ' rounds (< 4 MB)', heap1 - heap0 < 4);
console.log('soak: ' + a.length + ' rounds in ' + (Date.now() - t0) + ' ms');
console.log(fail ? fail + ' FAILED' : 'all passed');
process.exit(fail ? 1 : 0);
