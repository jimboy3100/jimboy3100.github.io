/* The main connection's client: engine/core/world/ws-client.js (checked). Its members of
 * window.legendmod are in connection.d.ts (LmConnection); here the records it reads, keeps and hands
 * over (Senpa, the connection state machine, the play gate's view of the socket, the LZ4 output) and
 * the page globals it calls by their bare name. The fields it shares with the other world files and
 * with packet-dispatcher.js (indexedCells, playerCellIDs, the Garix tab ids, clientKey ...) are
 * declared with LmConnection too. */

/* a socket message as onMessage takes it: a WebSocket MessageEvent (binaryType 'arraybuffer'), or the
 * { data } the Senpa WASM socket's onMessage callback is wrapped in (data: the frame's bytes) */
interface LmSocketMessage { data: ArrayBuffer }
/* what onClose reads of a close: a CloseEvent, a Senpa WASM close, or the record _finishConnect makes
 * for delt.io's 8 s connect timeout ({ code: 4408, reason }); currentTarget / target: the socket that
 * closed (master.onDisconnect) */
interface LmSocketClose {
    code: number;
    reason: string;
    wasClean?: boolean;
    currentTarget?: EventTarget | null;
    target?: EventTarget | null;
}
/* isSocketOpen / _senpaCanSend true: the socket is there */
type LmOpenConnection = LmConnection & { socket: WebSocket };

/* The main connection's state (_lmConnState, one writer: _lmConnTo; the table above _lmConnTable in
 * ws-client.js); idle before the first connect */
type LmConnState = 'idle' | 'connecting' | 'replay' | 'handshaking' | 'open' | 'closing' | 'reconnect-wait'
    | 'gave-up' | 'outdated' | 'practice';
/* the event of a step (_lmConnTable's middle column) */
type LmConnWhy = 'connect' | 'replay url' | 'socket open' | 'server data' | 'socket close' | 'retry timer'
    | 'master recovery' | 'retries over' | 'master gave up' | 'client outdated' | 'no reconnect' | 'disconnect'
    | 'practice start' | 'practice end';
/* the state fields as their one writer sees them (the state table's set in _lmConnTo, ws-lifecycle.js):
 * on LmConnection they are readonly */
interface LmConnStateWrite {
    _lmConnState?: LmConnState;
    _lmConnWhy?: LmConnWhy;
    _lmConnAt?: number;
    _lmConnLog?: LmConnState[];
}
/* _lmConnIs: a group of states ('live': handshaking, open, practice) */
type LmConnKind = 'live';
/* a row of _lmConnTable: from ('*': any), event, to */
type LmConnRow = [LmConnState | '*', LmConnWhy, LmConnState];
/* _lmConnCloseStart: master's recovery counters when onClose began (master-client.js
 * connectionGeneration, _unexpectedFails, _lmRealmTimer, _lmFindGaveUp) */
interface LmConnMasterSnap { g: number; f: number | undefined; rt: number | null | undefined; gu: boolean }

/* _lmND, what the play gate (lmPlayBlockReason) knows of the main connection: a socket is open (live)
 * and since when (t0), when the page handled its last message (msgAt) and its last world update
 * (wMsgAt), the tab hidden or shown again (visAt), plus non-secret handshake/phase readiness flags;
 * performance.now() times, 0: none */
type LmConnPhase = 'connecting' | 'handshake-sends-failed' | 'pre-241' | 'key-generation-failed' | 'pre-world' | 'active';
interface LmNetDiag {
    live: boolean;
    t0: number;
    hidden: boolean;
    visAt: number;
    msgAt: number;
    wMsgAt: number;
    seq?: number;
    openAt?: number;
    sent254?: boolean;
    sent255?: boolean;
    rx241?: boolean;
    keyFailed?: boolean;
    keyReady?: boolean;
    worldApplied?: boolean;
}

/* Senpa (senpa.io): a client of opcode 10 (_senpaClients[clientID]; name / team null when an update
 * said they changed but gave none) and a player of opcode 11 (_senpaPlayers[playerID]) */
interface LmSenpaClient { name: string | null; color: number; team: string | null; isBot: boolean }
interface LmSenpaPlayer { clientID: number; color: number; skin: string | null }
/* an added cell as _lmSenpaWorldWalk hands it to on.add (one object, reused): type 0 player cell
 * (player, color), 1 virus, 2 ejected (color), 3 food, 5 anti-cheat challenge (ac: its bytes) */
interface LmSenpaAddRecord { id: number; x: number; y: number; size: number; type: number; player: number; color: number; ac: Uint8Array | null }
/* the parts of a Senpa world update, in packet order */
interface LmSenpaWorldHandlers {
    eat(eaterID: number, victimID: number): void;
    add(r: LmSenpaAddRecord): void;
    move(cellID: number, x: number, y: number, size: number): void;
    rem(cellID: number): void;
}
/* the Senpa anti-cheat answer the WASM module leaves on CanvasCaptureMediaStreamTrack (Delta
 * senpaModuleAlloc): handed to its _alloc(9, ...) and cleared */
type LmSenpaAcStash = typeof CanvasCaptureMediaStreamTrack & { contextBufferFactory?: unknown };

/* window.buffer.Buffer (the browserified Node Buffer the page loads): decompressMessage's output, the
 * inner packet of opcode 255, read by handleSubmessage, updateCells and Replay Studio */
interface LmPacketBuffer extends Uint8Array {
    readUInt8(offset: number): number;
    readInt8(offset: number): number;
    readUInt16LE(offset: number): number;
    readInt16LE(offset: number): number;
    readUInt32LE(offset: number): number;
    readInt32LE(offset: number): number;
    readFloatLE(offset: number): number;
    readDoubleLE(offset: number): number;
    writeUInt8(value: number, offset: number): number;
}
/* the exports of the inline LZ4 block decoder (decompressMessage's WASM_B64) */
interface LmLz4Exports {
    lz4_decode_block(compressedSize: number, outputSize: number): number;
    get_src_ptr(): number;
    get_dst_ptr(): number;
    memory: WebAssembly.Memory;
}

/* a socket wrapper may say whether its server speaks the agar.io protocol with keys (read by connect
 * and spect.js; play.html's P2P WebSocket proxy sets false on its hash:// sockets) */
interface WebSocket {
    _lwIntegrity?: boolean;
}

/* page globals ws-client.js calls by their bare name (ReqPing: world/native-proto.js, checked) */
declare var Universalchatfix: (() => void) | undefined;           /* an optional chat fix: absent unless a script defines it */
