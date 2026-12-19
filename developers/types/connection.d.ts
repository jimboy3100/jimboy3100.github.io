/* The main connection's socket lifecycle fields on window.legendmod (initial values: world-state.js;
 * written by ws-client.js connect / _finishConnect, ws-close.js closeConnection, packet-dispatcher.js for the
 * keys). LmConnection has no index signature: every member of the object is declared, here, in the
 * block below (each group under the file that defines it or writes it first) and in the area files
 * that add theirs. A field whose writes all go through its owner (a setter or one writer) is readonly,
 * as its comment says. A spect.js unit is another object (its own socket, number, connectionGeneration). */
/* a Buffer as LM.shiftMessage / Spect.shiftMessage take it with write set (runtime-globals.js lmShiftMessage) */
interface LmCipherBuffer {
    readonly length: number;
    readUInt8(offset: number): number;
    writeUInt8(value: number, offset: number): unknown;
}
/* #233: one connection's world-update arrival gaps (proto-arena.js LM._lmWuGapStep / _lmWuGapStats): a fixed
 * ring of the last 64 gaps (ms), its next index and count, the last arrival time and the socket it counts */
interface LmWuGap { gaps: Float64Array; i: number; n: number; last: number; sock: unknown; }
interface LmWuGapStats { n: number; avg: number; jitter: number; age: number; }
/* P1 (LmConnection) or a Spect: its socket and its ring */
interface LmWuGapOwner { readonly socket: unknown; _lmWuGap?: LmWuGap | undefined; }
type LmServerType = 'agario' | 'imsolo' | 'agar2' | 'garix' | 'sigmally' | 'senpa' | 'deltio' | 'raga' | 'expandingland' | 'private';
/* the servers whose games are not recorded: their protocol adapters (onMessage, engine/core/protocols/)
 * read their packets, never handleMessage, which
 * records (packet-dispatcher.js) and plays back (Replay Studio) every packet */
type LmUnrecordedServerType = 'sigmally' | 'senpa';
/* the protocols a replay is recorded and read as (LM_REPLAY_PROTOCOLS, replay-runtime.js) */
type LmReplayProtocol = Exclude<LmServerType, LmUnrecordedServerType>;
interface LmGameOverCardControl {
    /* #270 RESP-11: what the card registered beyond its node (its graph's theme hook, its best row refresh) goes with it */
    onRetire(fn: () => void): void;
    canBuild(): boolean;
    attach(el: HTMLElement): boolean;
    isCurrent(): boolean;
    dismiss(restoreMenu?: boolean): void;
    interact(): boolean;
    onSpawn(): void;
    retire(restoreMenu?: boolean): void;
}
interface LmConnection {
    /* custom skins are shown: false while "No skins" (noSkins) is on (app-menu-panels.js at the menu's
     * start, app-visibility.js on each change, the .js-switch-vanilla binding of app-ui-bindings.js);
     * showCustomSkin is the older copy of it */
    showCustomSkins: boolean;
    showCustomSkin: boolean;
    /* free spectate is on (world-state.js: false); written only by lib-guard.js lmSetFreeSpectate,
     * which emits the freeSpectateChange hook on a change */
    readonly isFreeSpectate?: boolean | undefined;
    /* the game server socket; null before the first connect and after closeConnection */
    socket: WebSocket | null;
    /* the socket the connection watchdog (_lmConnWatch) closed: it stays socket until the retry, and a
     * Senpa WASM socket's own close callback after it is not ours (_senpaOurs, onClose ran already) */
    _lmConnWatchClosed?: WebSocket | null;
    /* the URL connect() was given (this.ws = t), null after closeConnection */
    ws: string | null;
    /* one more at each connect(); a delayed step of an older connect() compares it (undefined before the first) */
    _connectSeq?: ConnectionGeneration;
    _lmCursorInitState?: 'starting' | 'bound' | 'failed';
    /* from the host name in connect() (_earlyType); Replays set the recording's (lmReplayApplyType) */
    serverType?: LmServerType | undefined;
    /* Expanding Land / LegendWorld identified (beacon); reset to false at each connect(). Its writer:
     * lmSetLegendWorld (world-state.js, through LmLegendWorldWrite), so it is readonly here */
    readonly isLegendWorld: boolean;
    /* SetBorder's Teams flag belongs to exactly the socket that announced it. */
    _lmElTeamsSocket?: WebSocket | null;
    /* Captured by theme-presets while the live player cells are still available. */
    _elLastPlayerVisualSnapshot?: LmElVisualSnapshot | null;
    /* an official agar.io / miniclippt.com host name */
    integrity: boolean;
    /* the agar.io protocol with keys: the socket's _lwIntegrity, else integrity or delt.io; false
     * from connect() until _finishConnect */
    connectionIntegrity: boolean;
    /* opcode 241 key and the client key made from it (null: none for this connection) */
    protocolKey: number | null;
    clientKey: number | null;
    /* Date.now() of the last packet that reached handleMessage / was handled without a parse error,
     * 0 from each connect / close (_lmResetFreezeDetector), undefined before the first connection */
    lastPacketReceived?: number;
    lastValidPacket?: number;
    /* the last whole world update (Date.now(), 0: none yet); a getter of _lmLastWorldUpdate */
    readonly lastSuccessfulWorldUpdate: number;
    _lmLastWorldUpdate?: number;
    /* the main player is alive (playing) */
    play: boolean;
    STE?: number; MTE?: number; BMTE?: number; BSTE?: number; TTE?: number; PTE?: number;
}
/* The protocol adapters of the main connection (#80 A6, engine/core/protocols/registry.js): one stable
 * object per family, each step given the original connection (no connection, cipher or timer state of
 * its own). onOpen: the handshake and keepalive (LM.onOpen); onMessage: one socket message (LM.onMessage);
 * onClose: stops the family's socket keepalives (LM._clearKeepalives); connect (Garix, Sigmally, Senpa,
 * delt.io only): opens the family's socket for LM.connect after its resets (seq: that connect's _connectSeq),
 * opening and binding it through conn._lmConnBind (Senpa's WASM socket: _lmConnAdopt) and ending with
 * conn._lmConnAfterSocket(true). */
type LmProtocolFamily = 'agario' | 'legacy' | 'raga' | 'garix' | 'sigmally' | 'senpa' | 'deltio';
/* #213 the team orientation state of one game connection (application._lmOriState, updatevnr): gen its
 * generation; why how the frame was set ('': pending); joined: a teammate shares it (a founder no longer
 * gives way); ownQ / ownN our raw quadrant and its ticks in a row, ownSeq counts its changes; cand / candN the vnr the evidence leads
 * to and its ticks in a row; aloneN ticks with nobody in a frame; commits / flips: alignment commits and
 * those that changed vnr; #235 the pending diagnostic (pend why it waits, peers / samples / stale the living
 * teammates with a quadrant, with a fresh sample, with none for 12 s), want / asks / askAt its requests for
 * samples (_lmOriAsk; retries: those of a spectating founder that founded degraded, review 7686333143), degraded
 * 'stale': founded while a teammate's quadrant could not be confirmed */
interface LmOriState {
    gen: number;
    why: '' | 'founder' | 'peer' | 'merge' | 'manual';
    joined: boolean;
    ownQ: number;
    ownN: number;
    ownSeq: number;
    cand: number;
    candN: number;
    aloneN: number;
    commits: number;
    flips: number;
    /* 'unconfirmed' (#235 review 7696427749): a founder nobody joined spent its asks while a teammate showed a quadrant */
    pend: '' | 'reference' | 'relay' | 'baseline' | 'sample' | 'candidate' | 'conflict' | 'alone' | 'stale' | 'unconfirmed';
    peers: number;
    samples: number;
    stale: number;
    want: boolean;
    asks: number;
    askAt: number;
    retries: number;
    degraded: '' | 'stale';
    /* #235 ORI-R235-08: a founder nobody joined, the team ticks in a row each frame (index: vnr) was kept by teammates
     * with a higher relay id (updatevnr) */
    hiRun?: number[];
}
interface LmProtocolAdapter {
    readonly name: LmProtocolFamily;
    connect?(conn: LmConnection, url: string, seq: ConnectionGeneration): void;
    onOpen(conn: LmConnection): void;
    onMessage(conn: LmConnection, message: LmSocketMessage): void;
    onClose(conn: LmConnection): void;
}
type LmProtocolAdapters = Record<LmProtocolFamily, LmProtocolAdapter>;
/* engine/core/protocols/deltio.ts: one delt.io socket's codec state. host: the host + path Delta hashes;
 * fp: the fingerprint (the socket's subprotocol); hostSeed: murmur2(host, 202); keyNext: the xor key armed
 * after the 255 hello; key: the key of the next packet (0: plain); pids: the player ids the server gave
 * this connection (62), the first plays; players: the player table (7); own: own cell ids announced (32);
 * pingId / pingAt: the last ping sent; rtt: the last round trip (ms, -1 none); established: the border
 * (64) came; serverName: its name; spawnNick: a spawn waiting for a player id; unknown: messages ignored */
interface LmDeltioLink {
    host: string;
    fp: string;
    hostSeed: number;
    keyNext: number;
    key: number;
    pids: number[];
    players: Map<number, { color: number; name: string }>;
    own: Set<number>;
    pingId: number;
    pingAt: number;
    rtt: number;
    established: boolean;
    serverName: string;
    spawnNick: string | null;
    unknown: number;
    /* the player's Delta sign-in went out on this socket (opcode 100, once per connection) */
    tokenSent: boolean;
    /* Delta's items of this connection (71-73, 76) */
    items: LmDeltaLinkItems;
}
/* Delta's item catalog, inventory and buff slots (DeltaClient/js/Providers/Protocols/DeltaProtocol.obf.ts) */
interface LmDeltaFamily { id: number; code: string; title: string; icon: string; }
interface LmDeltaItemDef {
    id: number; family: number; cost: number; cooldownSec: number; durationSec: number;
    clearOnDeath: boolean; clearOnSpawn: boolean; canUnuse: boolean; canToggle: boolean;
    code: string; title: string; icon: string;
}
/* readyAt / expiresAt: Date.now() ms, 0 none */
interface LmDeltaOwned { id: number; count: number; readyAt: number; }
interface LmDeltaBuff { family: number; itemId: number; expiresAt: number; enabled: boolean; canToggle: boolean; canUnuse: boolean; }
type LmDeltaAction = 'use' | 'unuse' | 'toggle';
/* the last use result (71): code is an index of LM.delta.useCodes */
interface LmDeltaUse { code: number; itemId: number; family: number; action: LmDeltaAction | null; }
/* seen: an inventory or buff list came on this connection */
interface LmDeltaLinkItems {
    families: Map<number, LmDeltaFamily>;
    defs: Map<number, LmDeltaItemDef>;
    inventory: Map<number, LmDeltaOwned>;
    buffs: Map<number, LmDeltaBuff>;
    lastUse: LmDeltaUse | null;
    reqId: number;
    action: LmDeltaAction | null;
    seen: boolean;
}
/* LM.delta (protocols/deltio.ts): the player's Delta account and P1's Delta items, for the Delta HUD panel */
interface LmDeltaUser { id: string; name: string; email: string; image: string; }
/* ok; network: no answer (offline, refused by the browser, timeout); refused: the server said no (message: its
 * text); verify: the account needs its email confirmed first; invalid: email or password missing, or no sign-in
 * to check; busy: another sign-in runs; popup: blocked; closed: the Google popup closed without an answer;
 * cancelled: a sign-out or a newer sign-in came first */
type LmDeltaResultCode = 'ok' | 'network' | 'refused' | 'verify' | 'invalid' | 'busy' | 'popup' | 'closed' | 'cancelled';
interface LmDeltaResult { ok: boolean; code: LmDeltaResultCode; message: string; }
type LmDeltaEvent = 'account' | 'items' | 'supporter';
interface LmDeltaAccountApi {
    readonly signedIn: boolean;
    readonly name: string;
    readonly email: string;
    readonly image: string;
    /* a sign-in is running */
    readonly pending: boolean;
    signInGoogle(): Promise<LmDeltaResult>;
    signOut(): void;
    refresh(): Promise<LmDeltaResult>;
}
interface LmDeltaItemView extends LmDeltaOwned { title: string; icon: string; family: number; familyBusy: boolean; }
interface LmDeltaBuffView extends LmDeltaBuff { title: string; familyTitle: string; icon: string; }
/* connected: P1 is on an open delt.io connection */
interface LmDeltaInventory { connected: boolean; seen: boolean; items: LmDeltaItemView[]; buffs: LmDeltaBuffView[]; lastUse: LmDeltaUse | null; }
interface LmDeltaApi {
    readonly shopUrl: string;
    readonly useCodes: readonly string[];
    readonly account: LmDeltaAccountApi;
    readonly supporter: boolean;
    readonly inventory: LmDeltaInventory;
    on(kind: LmDeltaEvent, fn: () => void): () => void;
    useItem(id: number): boolean;
    unuseItem(id: number): boolean;
    toggleBuff(family: number): boolean;
    openShop(): boolean;
}
type LmDeltioSocket = { send(data: ArrayBufferLike): void } | null | undefined;
/* window.lmDeltio (protocols/deltio.ts): Delta's codec, ported with its author's permission */
interface LmDeltioApi {
    readonly PROTOCOL: number;
    readonly VERSION: number;
    readonly MAX_PLAYERS: number;
    murmur2(str: string, seed: number): number;
    rotateKey(k: number): number;
    handshakeSum(hostSeed: number, clientKey: number, fp: string, issuedAt: number): number;
    parseUrl(url: string): string;
    validFp(fp: unknown): boolean;
    makeFp(rnd: () => number): string;
    fingerprint(): string;
    inflate(b: Uint8Array): Uint8Array;
    link(url: string, fp: string): LmDeltioLink;
    hello(): Uint8Array[];
    wire(l: LmDeltioLink, p: Uint8Array): Uint8Array;
    toServer(l: LmDeltioLink, b: Uint8Array): Uint8Array | null;
    fromServer(l: LmDeltioLink, b: Uint8Array, now: number): { agar: Uint8Array[]; reply: Uint8Array[] };
    send(sock: LmDeltioSocket, l: LmDeltioLink, view: ArrayBufferView): boolean;
    receive(sock: LmDeltioSocket, l: LmDeltioLink, data: ArrayBuffer): Uint8Array[];
    open(sock: LmDeltioSocket, l: LmDeltioLink): boolean;
    closed(l: LmDeltioLink | null | undefined, url: string, ev: { code?: number; reason?: string } | null | undefined): boolean;
    noAuto(kind?: string): boolean;
    unitAllowed(unit: { player?: boolean; socket?: WebSocket | null; _lmRemoved?: boolean }): boolean;
    tokenPacket(token: string): Uint8Array | null;
    sendToken(sock: LmDeltioSocket, l: LmDeltioLink): boolean;
    itemPacket(l: LmDeltioLink, op: number, id: number): Uint8Array;
}/* engine/core/protocols/registry.js (each family's file adds its adapter: agario.js, garix.js, senpa.js, sigmally.js) */
interface Window {
    lmProtocolAdapters: LmProtocolAdapters;
    /* engine/core/protocols/deltio.js */
    lmDeltio: LmDeltioApi;
    /* engine/core/boot/runtime-globals.js: hides a delt.io Private list entry for this session */
    _lmDeltioListHide?: (url: string) => void;
    /* the adapter of the connection's serverType (and connectionIntegrity: agario or legacy), at each call */
    lmProtocolAdapterFor(conn: LmConnection): LmProtocolAdapter;
    /* the stream families' message step: the agar.io cipher when keyed, then handleMessage */
    lmProtocolStreamMessage(conn: LmConnection, message: LmSocketMessage): void;
}
/* The world reset (world-session.js _lmWorldReset, the one place that empties the world collections):
 * 'connection' a connection change, 'connection-keep-spect' a packet flush of this socket (the main
 * client keeps the multibox and spectator sockets' cells), 'replay' a replay start or Replay Studio
 * seek (also raises _lmProtoEpoch), 'main-only' the main connection's world with its socket open (Play
 * under the spawn gate, the main death beside a living unit: the units' cells and the identity keep rule),
 * 'main-lost' the main connection's socket lost or opening again on the same server while the multibox
 * units keep theirs (#137 gap 1: the main world goes, the units' cells and the colours per nick stay). */
type LmWorldResetScope = 'connection' | 'connection-keep-spect' | 'replay' | 'main-only' | 'main-lost' | 'spawn-gate' | 'el-resync';
/* #137 gap 1, the multibox units' part when the main connection's socket ends or is replaced
 * (world-session.js _lmMbCarryFor): 'keep' they keep their sockets, 'move' they reconnect to the new
 * server of the same game, '' the session ends (every unit closes) */
type LmMbCarry = '' | 'keep' | 'move';
/* the main centre and scale the kept units' transforms used (lmMainCentre / lmMainScale), until the next
 * connection's border re-anchors them (_lmMbReattach) */
interface LmMbAnchor { cx: number; cy: number; kx: number; ky: number }
interface LmGameOverCardControl {
    canBuild(): boolean;
    attach(el: HTMLElement): boolean;
    isCurrent(): boolean;
    dismiss(restoreMenu?: boolean): void;
    interact(): boolean;
    onSpawn(): void;
    retire(restoreMenu?: boolean): void;
}
interface LmConnection {
    _lmWorldReset(scope: LmWorldResetScope, why: string): void;
    /* the last reset's scope and reason */
    _lmWorldResetLast?: { scope: LmWorldResetScope, why: string };
    /* the cell identities of this connection (updateCells _lmIdMem, _lmCellIdentityScan; emptied by the reset) */
    _lmCellIdentity?: Map<number, LmCellIdentity> | null;
    /* the replay world epoch: one more at each 'replay' reset (a late compressed 102 reply, the merge timing
     * and the ghost list compare it) */
    _lmProtoEpoch?: number;
}
/* the account domain of a server: official agar.io or Expanding Land (the others have no accounts) */
type LmAccountDomain = 'official' | 'expandingland';
/* what LM._lmConnResolve reads from a server URL: its host name, whether it is an official agar.io
 * host (integrity) or an Expanding Land one (el: may get a login token after the beacon), the server
 * type and its account domain (null: none) */
interface LmConnTarget {
    readonly host: string;
    readonly official: boolean;
    readonly el: boolean;
    readonly type: LmServerType;
    readonly domain: LmAccountDomain | null;
}
/* _lmConnBind's options: protocols (the socket's subprotocols: Garix's fingerprint) and the extras of
 * _finishConnect: replay (the replay URL: no watchdog, its error and close are ignored), opened (after
 * onOpen), failed (before onError / onClose) */
interface LmConnBindOpts {
    protocols?: string[];
    replay?: boolean;
    opened?: () => void;
    failed?: (kind: 'error' | 'close', ev: Event) => void;
}
/* The members ws-client.js defines (its _lmMergeDescriptors block: the methods take these parameter
 * types) and the fields only it writes; its records: ws-client.d.ts. */
interface LmGameOverCardControl {
    canBuild(): boolean;
    attach(el: HTMLElement): boolean;
    isCurrent(): boolean;
    dismiss(restoreMenu?: boolean): void;
    interact(): boolean;
    onSpawn(): void;
    retire(restoreMenu?: boolean): void;
}
/* #232 ARCH-R05 (#253 RC-01): connect()'s join intent before a synchronous notification (_lmConnIntent) */
interface LmConnIntent {
    readonly seq: ConnectionGeneration | undefined;
    readonly switchTimer: number | null;
    readonly masterGen: number | null;
    /* #232 ARCH-R06: the connect() request (_lmConnReq) the mark belongs to */
    readonly req: number;
}
interface LmConnection {
    /* opens the game server socket of URL t (closes the old one, resets the per-server state) */
    connect(t: string): void;
    /* connect()'s owner steps (ARCH-A8): the server type and account domain of URL t; the account-domain
     * switch (true: it logged out and connects again in 500 ms); the arena orientation reset; the
     * per-connection resets of connection seq; the per-server resets (keepWorldSpec: the pending World
     * Spectate request stays) */
    _lmConnResolve(t: string): LmConnTarget;
    _lmConnAccountSwitch(t: string, r: LmConnTarget): boolean;
    /* carry: the multibox units' part of this connect (#137 gap 1: 'keep' turns the kept units' cells through
     * application._applyAbsoluteVnr) */
    _lmConnResetOrientation(carry?: LmMbCarry): void;
    _lmConnResetLink(seq: ConnectionGeneration, carry?: LmMbCarry): void;
    _lmConnResetServer(t: string, r: LmConnTarget, keepWorldSpec: boolean): void;
    /* #232 ARCH-R05: the join intent before a synchronous notification, and whether its caller still owns
     * the connection after it (no newer connect(), account-domain resume or master attempt) */
    _lmConnIntent(): LmConnIntent;
    _lmConnOwns(mark: LmConnIntent): boolean;
    /* #232 ARCH-R06b: whether connect() request req reached its socket (or its account-domain logout wait)
     * and still owns the connection */
    _lmConnCommitted(req: number): boolean;
    /* the one binding of a new game socket of connection seq: it becomes socket (_lmConnAdopt), and
     * _lmConnBind opens it from its URL and its handlers check it is still the socket of that connect(); then the one
     * post-connect step (masterNow: master.onConnect now, not when the socket opens). _lmConnBind gives null when
     * the WebSocket constructor threw: it ran onClose then, and the caller skips the post-connect step; also
     * when a newer connect() replaced it in socketOpened (#232 ARCH-R08) */
    /* #232 ARCH-R08: false when a newer connect() made in its socketOpened notification owns the connection */
    _lmConnAdopt(sock: WebSocket, seq: ConnectionGeneration): boolean;
    _lmConnBind(url: string, seq: ConnectionGeneration, opts?: LmConnBindOpts): WebSocket | null;
    _lmConnAfterSocket(masterNow: boolean): void;
    /* the WebSocket of connect(), now or after the old agar.io socket closed; app: the connection */
    _finishConnect(url: string, app: LmConnection): void;
    onOpen(): void;
    onMessage(message: LmSocketMessage): void;
    /* the walk over a Senpa world update (raw: the packet with its opcode): the offset after its
     * removals, -1 when a part does not fit; on: hands over each part (null: only check) */
    _lmSenpaWorldWalk(raw: Uint8Array, on: LmSenpaWorldHandlers | null): number;
    onError(t?: unknown): void;
    onClose(t?: LmSocketClose | null): void;
    _lmResetFreezeDetector(): void;
    _lmNetDiagStart(): void;
    _lmNetDiagEnd(): void;
    /* the tab's visibility from the page (app-play-controls.js): hidden, visAt the time of a change (0: none) */
    _lmNetDiagVis(hidden: boolean, visAt: number): void;
    /* a world update was received (callers check _lmND first) */
    _lmWuRx(): void;
    _lmConnPhase(): LmConnPhase;
    /* the connection state machine (ws-lifecycle.js above _lmConnTable): the one writer of _lmConnState;
     * onlyFrom: apply only from that state; whether it was applied */
    _lmConnTable: LmConnRow[];
    _lmConnTo(next: LmConnState, why: LmConnWhy, onlyFrom?: LmConnState): boolean;
    /* its writer (lmStateTable of lib-guard.js), made at the first step */
    _lmConnStep?: LmStateTable<LmConnState, LmConnection, LmConnWhy>;
    _lmConnCloseStart(): void;
    /* the end of onClose: master's decision (master.onDisconnect's result) when it was told */
    _lmConnCloseEnd(master?: LmMasterRecovery | null): void;
    /* retries are over: the closed ws stays reopenable, the player is told, state gave-up */
    _lmReconnGaveUp(lastWs: string | null): void;
    /* reopens the private server whose retries wait or gave up ('online', Play after the give-up); whether it connected */
    _lmReopenLost(): boolean;
    _lmConnRx(): void;
    /* 'live': handshaking, open or practice (the reader of the state for decisions) */
    _lmConnIs(kind: LmConnKind): boolean;
    /* the state, the why and the time (Date.now()) of its last step: only _lmConnTo writes them
     * (LmConnStateWrite) */
    readonly _lmConnState?: LmConnState;
    readonly _lmConnWhy?: LmConnWhy;
    readonly _lmConnAt?: number;
    /* the last 8 states */
    _lmConnLog?: LmConnState[];
    /* illegal steps warned once ('from > to') */
    _lmConnWarned?: Record<string, boolean>;
    /* a server joined: the replay left, a new recording slot */
    replayfunctions(): void;
    closeConnection(): void;
    /* #253 A6-08: the one exit of the main connection for a session that is no server (core.disconnect,
     * Practice's start): a new generation, pending replay joins dropped, the socket closed; newSession: master's
     * pending work superseded and the reconnect backoff reset too. Returns the new generation. */
    _lmLeave(newSession?: boolean): ConnectionGeneration;
    _lmResetSigHandshake(): void;
    _lmClearWorldSpectatePending(): void;
    _lmWorldSpectateOnSend?: ((conn: LmConnection) => void) | null | undefined;
    /* Expanding Land World Spectate (opcode 55, ws-actions): the mode starts only when the 55 went out */
    _lmWorldSpectateSend(): boolean;
    _lmWorldSpectateFlush(): boolean;
    _lmClearServerCounts(): void;
    isSocketOpen(): this is LmOpenConnection;
    _startGarixPing(): void;
    /* Senpa's WASM socket can send (it may have no readyState) */
    _senpaCanSend(): this is LmOpenConnection;
    createView(t: number): DataView;
    /* true when the view's bytes were queued on the open socket */
    sendBuffer(data: DataView): boolean;
    /* through the cipher when the connection has keys; true when it went out */
    sendMessage(message: DataView): boolean;
    /* a one-byte opcode (Sigmally: mapped, Garix 17 / 21: with the tab id); true when it went out */
    sendAction(action: number): boolean;
    _lmSplitSent(): void;
    _lmEjectSent(): void;
    _lmSpectateReset(): void;
    sendSpectate(): boolean;
    _lmSpawnEndsSpectate(): void;
    sendFreeSpectate(): boolean;
    sendBotEject(): boolean;
    sendBotSplit(): boolean;
    sendEject(): boolean;
    sendSplit(): boolean;
    /* a double / triple / quad split (count 2 / 3 / 4, #253 MB-A03) */
    _lmMultiSplit(count: number): boolean;
    sendDoubleSplit(): boolean;
    sendTripleSplit(): boolean;
    sendQuadSplit(): boolean;
    sendPlayerFreeze(): boolean;
    /* opcode 5: the Facebook friends (data: the friends list; nothing without it) */
    sendFBIDS(data: ArrayLike<{ id: unknown }> | null | undefined): void;
    /* #257 FB-R06: sendFBIDS once per connection and login, when opcode 103 acknowledged the login
     * (_lmFbAckSeq/_lmFbAckGen) and the friend list is known (master._lmFbFriendsGen) */
    _lmFbIdsSync(): void;
    _lmFbAckSeq?: number; _lmFbAckGen?: number; _lmFbIdsSentSeq?: number; _lmFbIdsSentGen?: number;
    /* protocol readiness for main-connection spawn, and last dispatch outcome */
    _lmSpawnReady(): boolean;
    _lmSkinForJoin(): string;
    _lmLastSpawnDispatch?: LmSpawnDispatch | null;
    /* the captcha the server asked for holds a pending Quick Respawn: its answer (sendRecaptcha) hands it back */
    _lmCaptchaDone?: ((ok: boolean) => void) | null;
    _lmV2CaptchaId?: number;
    _lmV2CaptchaReq?: { id?: number; seq: number; sock: WebSocket | null; settled?: boolean } | null;
    /* the v3 challenge (opcode 87) of this socket, open until its token or failure (_lmOp87) */
    _lmV3CaptchaReq?: { seq: number; sock: WebSocket | null; settled: boolean } | null;
    _lmPlayBackground?: boolean;
    /* the spawn of the main player (each protocol's own); sendNick2: the <skin>nick / Imsolo form */
    sendNick(nick: string): boolean;
    sendNick2(nick: string): boolean;
    /* the mouse target (autoplay: cell / target2, world coordinates); false or nothing when none went out */
    sendPosition(cell?: { x: number; y: number } | null, target2?: LmApTarget | null, specialcommand?: unknown, periodic?: boolean, forAction?: boolean): false | void | 'sent' | 'held';
    /* the login token (opcode oW, default 102; options: 2 Facebook, 4 Google), once per connection */
    sendAccessToken(shapes: string, options: number, oW?: number): boolean;
    sendFbToken(token: string): void;
    sendGplusToken(token: string): void;
    sendRecaptcha(token: string): void;
    setClientVersion(version: number, string: string): void;
    /* the client key from the server URL and the opcode 241 bytes (null: none; a null ip throws) */
    generateClientKey(ip: string | null, options: Uint8Array, keyText?: string): number | null;
    /* the packet cipher (runtime-globals.js lmShiftKey / lmShiftMessage) */
    shiftKey(key: number): number;
    shiftMessage<T extends DataView | LmCipherBuffer>(view: T, key: number, write?: boolean): T;
    pingTimer(): void;
    /* opcode 255: the LZ4 block after its size; throws on a packet that does not decode whole */
    decompressMessage(message: DataView): LmPacketBuffer;
    /* the one-time async init of its WASM decoder (optional: a test's LM may have the decoder alone) */
    _lmLz4WasmInit?(): void;
    /* Expanding Land opcode 200 (sizes and centre in world units, durations in 25 Hz ticks, tier -1: none) */
    handleMapEvent(eventType: number, currentSize: number, targetSize: number, centerX: number, centerY: number, transitionDur: number, warningDur: number, currentTier: number): void;
    /* no map event any more (zone, decay notice, map deformation): connect and lmReplayResetWorld */
    _lmResetMapEvent(): void;
    /* every game packet (live and replay), after the cipher */
    handleMessage(data: DataView): void;
    /* a parser threw: a RangeError (cut-short packet) is counted and logged, anything else rethrown */
    _lmPktEvidence(cause: string, opcode: unknown, bytes: unknown, errName?: string): LmDiagEvidenceMap;
    _lmBadPacket(tag: string, opcode: number, bytes: number, e: unknown): void;
    _lmBadPacketAt?: number;
    /* the last logged undecodable opcode 102 message of Expanding Land (proto-account.ts: one log every 5 s) */
    _lmProto102FailAt?: number;
    _lmND?: LmNetDiag;
    /* the last hidden value _lmNetDiagVis was given (the _lmND record starts with it) */
    _lmNDHidden?: boolean;
    /* reconnect (onClose's private-server backoff; connect keeps it for its own retries) */
    _reconnTimer?: number | null;
    _reconnAttempts?: number;
    _reconnStartTime?: number;
    _reconnStabilityTimer?: number | null;
    _lmReconnWs?: string | null;
    /* the server the retries gave up on (the 'online' listener reopens it) */
    _lmReconnGaveUpWs?: string | null;
    /* #232 ARCH-R09: the intent that owned the closed connection whose retry waits or gave up (_lmReopenLost) */
    _lmReconnIntent?: LmConnIntent | null;
    _lmAutoReconnect?: boolean;
    _connOpenTime?: number;
    /* account-domain switch (official agar.io <-> Expanding Land): the logout wait and its target */
    _accountDomainSwitchTimer?: number | null;
    _lmConnFxTimer?: number | null;
    _lmLoginTimer?: number | null;
    _lmClosingSocket?: WebSocket | null;
    _lmCloseWaitTimer?: number | null;
    /* #232 ARCH-R06: connect() requests so far (each call, also one that waits for an account-domain logout),
     * and the intent of the latest one that reached its socket or logout wait (_lmConnCommitted) */
    _lmConnReq?: number;
    _lmConnCommit?: LmConnIntent | null;
    _lmPendingFaultDeath?: boolean;
    _lmFaultDeathGen?: number;
    _lmFaultDeathLife?: number;
    _lmRenderAt?: number;
    _lmOwnForgetId?(id: CellId): boolean;
    _lmConsumeFaultDeath(): boolean;
    _lmAuthSentSeq?: number;
    /** Social identity of the token actually sent on the main Agar.io socket (in memory only). */
    _lmAuthAccountId?: string;
    _lmAuthAccountProvider?: 'google' | 'facebook' | '';
    /* sendAccessToken: +1 per login token sent (proto-account.js tells a type-11 reply's login from a newer one) */
    _lmAuthSendSerial?: number;
    _resumeAccountDomainSwitchTarget?: string;
    serverToken?: string;
    _lmLastAccountDomain?: 'official' | 'expandingland';
    /* keepalive and connect timers (cleared on close) */
    pingInterval?: number | null;
    garixPingInterval?: number | null;
    sigPingInterval?: number | null;
    _senpaPingInterval?: number | null;
    imsoloHeartbeatInterval?: number | null;
    /* delt.io (protocols/deltio.ts): this socket's Delta codec state (null: another family) */
    _lmDl?: LmDeltioLink | null;
    /* Raga.pw: the host name its hello (102, 1) sent on this socket, the text its client key is made
     * from (agario.js adapters.raga, packet-dispatcher.js opcode 241; LMexpress/protocols/Raga.md) */
    _lmRagaHost?: string;
    /* Sigmally: the outgoing opcode map and its inverse (from the hello answer, null before it), the
     * ping id; this and the Senpa state below are reset by every connect() */
    sigOpcodeMap: Uint8Array | null;
    sigOpcodeMapInverse: Uint8Array | null;
    sigHandshakeDone: boolean;
    sigPingId: number;
    /* Senpa: the clients and players by id, our client id (-1: none yet) */
    _senpaClients: Record<number, LmSenpaClient>;
    _senpaPlayers: Record<number, LmSenpaPlayer>;
    _senpaMyClientID: number;
    _senpaSpectate: boolean;
    /* the cursor packet's spectate mode: 2 follow top, 1 free roam */
    _senpaSpecMode?: 1 | 2;
    _senpaAuthSent: boolean;
    _senpaSend?: WebSocket['send'];
    /* "Move to last target" (lmMbInactiveMode): the main player's last aim while it was steered,
     * in this socket's raw server space (no Rotate Map, no camera); null or undefined: none.
     * sendPosition writes it, lmSetMbUnit drops it when the focus comes back to the main player */
    _lmAimPt?: LmAimPoint | null;
    /* the last cursor sendPosition sent (server space; undefined: an autoplay special command sent
     * none) and when (Date.now()) */
    _lmLastCursorX?: number | undefined;
    _lmLastCursorY?: number | undefined;
    _lmLastCursorAt?: number;
    /* #125 NET-02: the protocol key, connection (_connectSeq) and life (_lmLife) of that last cursor */
    _lmLastCursorK?: number | null | undefined;
    _lmLastCursorSocket?: WebSocket | null; // actual socket that accepted the last finite aim
    _lmLastCursorGen?: number;
    _lmLastCursorLife?: number;
    /* the last feed (opcode 21) told to Replay Studio */
    _lmRecFeedAt?: number;
    /* Full Map spectator mode / missing-tile constructor cooldown state (world-session.ts) */
    _lmSpecRetryAt?: number | undefined;
    _lmSpecRetryFailures?: number | undefined;
    _lmFullMapCrowd?: boolean | undefined;
    _lmFullMapMissing(): boolean;
    _lmSpecReconcile(): number | void;
    _lmFullMapCrowdCheck(): void;
    _lmSpecSetMode(mode: string): void;
}
/* The records of the connection's world and session fields (the LmConnection block below) */
/* opcode 178 / 249 Battle Royale state (world-state.js initial value; packet-dispatcher.js) */
interface LmBattleRoyale {
    state: number; players: number; startTime: number; shrinkTime: number; timeLeft: number;
    x: number; y: number; radius: number; targetX: number; targetY: number; targetRadius: number; maxRadius: number;
    rank: LmBattleRoyaleRank[]; playerRank: number; joined: boolean;
    /* the lobby countdown notice was given / the round started (packet-dispatcher.js, opcode 178) */
    countdown?: boolean; started?: boolean;
}
/* a row of the Battle Royale ranking (opcode 249) */
interface LmBattleRoyaleRank { place: number; name: string; }
/* the Expanding Land decay stats (opcode 203 Section 2, read by LM._lmReadElDecay; scores x10, threshold
 * x10000, multiplier x100): the main player's LM.decayInfo (world-state.js initial value) and each
 * multibox unit's own Spect._lmElDecay (starts { active: false }: nothing read yet) */
interface LmElDecayInfo {
    active: boolean; totalScore?: number; threshold?: number; multiplier?: number;
    virusCount?: number; virusScore?: number; virusMaxSecs?: number;
    splitCount?: number; splitScore?: number; splitMaxSecs?: number;
    ejectCount?: number; ejectScore?: number; ejectMaxSecs?: number;
    dangerCount?: number; dangerScore?: number; dangerMaxSecs?: number;
    decayCount?: number; decayScore?: number; decayMaxSecs?: number;
    /* only while the notice carries them (_lmReadElDecay deletes them otherwise) */
    inDangerZone?: boolean; dangerPhaseSecs?: number; decayIntervalSecs?: number;
}
/* the Facebook friend arrow (opcode 160, packet-dispatcher.js; drawn round the own cells and on the
 * minimap through LM._lmFbArrowLive): where and on which connection it was seen */
interface LmFbArrow {
    visible?: boolean; x?: number; y?: number; nick?: string; seenAt?: number; seq?: number;
}
/* an Imsolo ghost cell (its opcode 69 list): the player id, place, mass, colour and name */
interface LmImsoloGhost { id: number; x: number; y: number; mass: number; color: string; name: string; }
/* a map ping (app-ppv7.js addLmPing): world place, type, label, colour and time (Date.now()) */
/* own: placed by us (our frame, turned with the map); else a teammate's (the team's frame) */
interface LmMapPing { x: number; y: number; type: number; label: string; color: string; time: number; own?: boolean; }
/* the threat ring caches of calculatePlayerMassAndPosition (player-metrics.js): pooled records */
type LmThreatCache = (LmThreatRec & { targetX: number; targetY: number })[] & { _pool?: (LmThreatRec & { targetX: number; targetY: number })[] };
/* a server or full-map border (map-bounds.js), on the connection generation that set it */
type LmMapBorder = Readonly<{ minX: number; minY: number; maxX: number; maxY: number; epoch: 0 | ConnectionGeneration }>;
/* the last server disconnect (proto-account.js, type 20): read by the master client's reconnect */
interface LmLastDisconnect {
    reason: number | null | undefined; time: number; ws: string | null; socket: WebSocket | null; connectSeq: ConnectionGeneration | undefined;
}
/* who ate the main player: the world update's eat record or the server's lmKiller (server: true, cellId) */
interface LmKillerRecord {
    nick: string; mass: number; virus: boolean; bot?: boolean; server?: boolean; at: number; cellId?: number | undefined;
    seq?: number; life?: number; finalEat?: boolean; coordRev?: number | undefined; x?: number | undefined; y?: number | undefined; canonId?: number | undefined; accId?: number | undefined;
    /* The observed eating cell's incarnation; a reused raw ID/nickname is not proof. */
    cellRef?: LmCell | undefined;
}
/* what a click or tap landed on (follow-target.js _lmSpecClickAt): an element, or another event target
 * (a touch's), which is no canvas */
type LmSpecClickTarget = EventTarget & { tagName?: string; closest?: Element['closest'] };
interface LmSpecCellHistEntry {
    t: number; misses: number; x: number; y: number; size: number; mass: number; canon?: number | undefined;
}
/* the cell free spectate follows (follow-target.js): picked or the killer (id, anyColor, wait: until it
 * is in view) */
interface LmSpecCellRecord {
    id?: number; nick: string; color?: string; anyColor?: boolean; x: number; y: number; mass: number;
    at: number; wait?: number; seq: number;
    /* Watch killer hard acquisition start timestamp & provisional ghost indicator (#134 LM-B02) */
    startedAt?: number | undefined; provisional?: boolean | undefined; watchKiller?: boolean; killerCanon?: number | undefined;
    killerCell?: LmCell | undefined;
    /* tracked cell ids and optional trusted account id for identity-preserving follow (#134 LM-B01/B37/B38) */
    cellIds?: Record<number, number> | undefined; canonIds?: Record<number, number> | undefined; cellMass?: Record<number, number> | undefined; obsMass?: Record<string, number> | undefined; foreignIds?: Record<number, number> | undefined; cellHist?: Record<number, LmSpecCellHistEntry> | undefined; canonHist?: Record<number, LmSpecCellHistEntry> | undefined; accId?: number | undefined;
    /* coordinate orientation revision when captured / transformed (#146 LM-B21) */
    coordRev?: number | undefined;
    liveMassAt?: number | undefined;
    retiredIds?: Record<number, number> | undefined;
    /* the tracked cells' mass by the server's sizes (targetSize) when last in view: the split test compares
     * it, since the drawn sizes (mass) shrink over the animation after the split packet */
    tm?: number | undefined;
    /* its distance from the view when last seen (null: not known) */
    vd?: number | null;
    /* his last cell in view was eaten (_lmSpecCellEaten): the eater's cell id, when, and the follow
     * of the eater that _lmSpecCellPos passes to */
    eater?: number; eatAt?: number; next?: LmSpecCellRecord | null;
    /* the eaten cell's observations (its id, its Full Map twins) and canonical id: not followed for 2 s
     * after the eat, so a tile's late copy of it does not cancel the pass to the eater (#146 LM-B24) */
    deadIds?: Record<number, number> | undefined; deadCanon?: number | undefined;
}
/* Array.prototype.stDev (replay-runtime.js, not enumerable): the population standard deviation of
 * the numbers (ws-codec.js logs it for the ping samples) */
interface Array<T> { stDev(): number; }
/* the session summary of a game over (ui/match-results.js showSessionStats; massConsumed: typed as
 * the decoded field, which the uint64 of userStats widens to a Long) */
type LmSessionStats = {
    playersEaten?: number; topPosition?: number; finalPosition?: number; highestMass?: number; finalMass?: number;
    timeTotal?: number; longestTimeAlive?: number; timeInLeaderboard?: number; massConsumed?: number | LmProtoLong; foodEaten?: number;
    normalCellsEaten?: number; virusesEaten?: number;
};
/* Liquid physics (#126, world/world-state.js): the constants of the material kernel */
interface LmLiquidConstants {
    step: number; maxSteps: number; maxFrameMs: number; sampleGap: number; minSample: number; minRadius: number;
    velocityTau: number; accelerationTau: number; maxVelocity: number; maxAcceleration: number;
    omega: number; zeta: number; accelerationGain: number; maxOffset: number; maxInternalSpeed: number;
    maxSpin: number; spinResponse: number; spinDecay: number; pressureDecay: number; maxPressure: number;
    membraneLimit: number; membraneTau: number; contactTau: number; contactShear: number; motherSlow: number; motherTau: number; maxImpulses: number; impulseKick: number; maxContact: number; sleepEpsilon: number;
    maxSlots: number; pairCap: number; minDiameter: number; swapRatio: number; swapCap: number;
    splitAmp: number; splitLife: number; feedAmp: number; feedLife: number; reactMinDiameter: number; feedCap: number;
    /* the map wall (#126 A26 §3): band, range and maximum of the flattening, approach gain, ease in
     * and out per second, slide turn */
    wallBand: number; wallRange: number; wallMax: number; wallApproach: number; wallAttack: number; wallRelease: number; wallShear: number;
    /* the wall's own motion (#126 A28 §2): the longest time (s) between two border changes that gives its speed */
    wallMotionGap: number;
    /* virus and pop events (#126 A26 §4-§6): windows and waits in ms, amplitudes, lives in s, pushes */
    popWindow: number; popAmp: number; popLife: number; popKick: number; popSplitWindow: number; popSplitAmp: number; popSplitKick: number;
    pieceWait: number; pieceCap: number; shotAmp: number; shotLife: number; shotRecoil: number; shotKick: number;
    /* the most eats of one main world update held until it commits (#126 A24, A28 §7) */
    eatCap: number;
}
/* a queued piece of a confirmed pop, popsplit or virus shot (liquidPiece, liquidShot): its cell (null:
 * free), source and socket generation, launch direction, bulge, push, the parent's phase (NaN: none)
 * and the frame clock time it waits until */
/* an eat of the main world update being applied, held until it commits (liquidEatStage): eater
 * (null: free) and its slot with that slot's life (es, est), the victim's kind (liquidEatKind) and
 * slot with its life (vs, vst; null: none), where the victim was, its size before the eat, whether
 * it was a player's (#134 LM-B05: no victim object is kept) */
interface LmLiquidEat {
    eater: LmCell | null; es: LmLiquidSlot | null; est: number; kind: number; vs: LmLiquidSlot | null; vst: number;
    sx: number; sy: number; size: number; player: boolean; tok?: number;
}
interface LmLiquidPiece {
    cell: LmCell | null; src: number; gen: ConnectionGeneration | 0 | undefined;
    x: number; y: number; amp: number; kick: number; ph: number; until: number;
    /* the coordinate frame of the launch (x, y): the main view's Rotate Map and the source's display
     * transform epoch when it was queued (liquidPieceFrame, #146 LM-B32) */
    vnr: number; xf: number;
}
/* one impulse of a slot: direction (x, y) in cell radii, strength -1..1, age and life in seconds */
interface LmLiquidImpulse { x: number; y: number; strength: number; age: number; life: number; }
/* One Liquid slot: the cell it details this frame (null: free), its lifetime token (stamp), the
 * frame it was last seen, the continuity keys (source, socket generation, transform epochs), the
 * last accepted velocity sample time (in a replay the recording's time of the accepted target
 * position px, py), the last accepted radius (size: targetSize), the kernel state (old*: the previous step, for the
 * interpolation), the contact sweep row (x .. co) and the fill's material values (mx, my, mp). */
interface LmLiquidSlot {
    cell: LmCell | null; stamp: number; seen: number;
    src: number; gen: ConnectionGeneration | 0 | undefined; xf: number; xv: number;
    velAt: number; px: number; py: number; size: number; sampled: boolean;
    vx: number; vy: number; ax: number; ay: number; qx: number; qy: number; ux: number; uy: number;
    oldQx: number; oldQy: number; phase: number; oldPhase: number; spin: number;
    pressure: number; oldPressure: number; h2c: number; h2s: number; oldH2c: number; oldH2s: number;
    contactX: number; contactY: number; contactStrength: number;
    impulses: LmLiquidImpulse[]; impulseCount: number; awake: boolean;
    x: number; y: number; rad: number; l: number; r: number; t: number; b: number;
    cx: number; cy: number; cs: number; co: number;
    mx: number; my: number; mp: number;
    /* the map wall (#126 A26 §3): [0..4] the eased value of the left, right, top, bottom and circle
     * wall, [5..9] their previous step's values, [10..14] this frame's targets; wnx, wny the
     * circle's outward normal at the cell */
    wall: Float64Array; wnx: number; wny: number;
    /* the frame clock time this cell last ate a virus and of its last confirmed pop (NaN: none), the
     * frame of its last accepted eat as a virus (fed) */
    virAt: number; popAt: number; fed: number;
    /* the deepest contact's slide this frame (radii a second; liquidPair) */
    csh: number;
    /* the contact tensor (#126 A27 §4.1): this frame's sum over every contact (t2c, t2s) and its blend
     * (k2c, k2s); a mother virus: the class this frame (mt 0 or 1) and its eased share (mom) */
    t2c: number; t2s: number; k2c: number; k2s: number; mom: number; mt: number;
    /* accepted motion (#126 A10, A25: liquidMotionStage .. liquidAccepted): mk the token of the
     * update it is staged in (0: none) and msx, msy the staged position; ok the token of the last
     * published position (0: none) and oc the last one read, ost the slot stamp, osrc, ogen, oxf, oxv
     * the source, socket generation and transform epochs it was published under, ox, oy the position
     * and oat its update's receive time (ms, performance.now()) */
    mk: number; msx: number; msy: number;
    ok: number; oc: number; ost: number; osrc: number; ogen: number; oxf: number; oxv: number;
    ox: number; oy: number; oat: number;
}
/* The Liquid runtime: every slot made (at most maxSlots), the free ones, this frame's live ones,
 * the admission and sweep scratch lists, the frame counter, the step clock (clock ms, acc s,
 * alpha the interpolation between the last two steps) and the last stamp given. */
interface LmLiquidRuntime {
    slots: LmLiquidSlot[]; free: LmLiquidSlot[]; live: LmLiquidSlot[]; cand: LmCell[]; order: LmLiquidSlot[];
    frame: number; clock: number; acc: number; alpha: number; stamp: number;
    /* the new ejected cells of the world update being applied (liquidFeeds) */
    feed: LmCell[];
    /* the system's prefers-reduced-motion query (matches: round contours only) */
    calm: MediaQueryList | null;
    /* the clock domain of the last frame: 0 the frame time, 1 a replay's recording clock
     * (lmReplayClockMs), 2 Practice's simulation ticks (LMPractice.liquidClockMs) */
    dom: number;
    /* this frame's proven map wall (liquidBounds): wk 0 none, 1 the rectangle wl, wt, wr, wb, 2 the
     * circle (wcx, wcy) of radius wa; cap and fix: a contour's per-ray reach and held rays */
    wk: number; wl: number; wt: number; wr: number; wb: number; wcx: number; wcy: number; wa: number;
    cap: Float64Array; fix: Uint8Array;
    /* the wall's speed (#126 A28 §2, liquidWallMotion): wpk the kind of wall of the history (0 none),
     * wep its border epoch, wat the frame clock (ms) of its last accepted change, wg[0..3] that
     * change's geometry (left, top, right, bottom; or centre x, y and radius) and wg[4..7] their
     * speeds (world units a second) */
    wpk: number; wep: number; wat: number; wg: Float64Array;
    /* the queued pieces (pieceCap made at the start) and how many wait (pn) */
    pieces: LmLiquidPiece[]; pn: number;
    /* the held eats of the main world update being applied (eatCap made at the start) and how many (en) */
    eats: LmLiquidEat[]; en: number;
    /* the open world update's accepted motion (liquidMotionOpen): the slots staged (mq, the first mn;
     * at most maxSlots), its token (mtk, 0: none open), source, socket generation and receive time
     * (ms, performance.now()), its coordinate basis at the open (mb[0..4]) and the commit (mb[5..9]),
     * and the accepted transaction token (mok, 0: none or refused) */
    mq: (LmLiquidSlot | null)[]; mn: number; mtk: number; msrc: number; mgen: number; mat: number; mb: Float64Array; mok?: number;
}
/* The world and session fields of the connection and the members its world, app and protocol
 * files merge into it (each group: the file that defines it, or that writes it first) */
interface LmGameOverCardControl {
    canBuild(): boolean;
    attach(el: HTMLElement): boolean;
    isCurrent(): boolean;
    dismiss(restoreMenu?: boolean): void;
    interact(): boolean;
    onSpawn(): void;
    retire(restoreMenu?: boolean): void;
}
/* user-info.ts displayStats: what the account stats panel shows (a string: exact uint64 digits or a dash) */
interface LmProfileStatsView {
    allTimeScore: number | string;
    gamesPlayed: number;
    avgMass: number | string;
    highestMass: number;
    longestTimeAlive: number;
    massConsumed: number | string;
    mostCellsEaten: number;
}
interface LmConnection {
    /* LMexpress/engine/captcha.ts */
    botscaptcha?: unknown;
    /* an outside bot script's, set with botscaptcha (the captcha calls it only then) */
    readonly sendSpawn2: (token: unknown) => void;
    /* LMexpress/engine/core/account/user-info.ts */
    agarExp(q: number): number;
    displayStats(s: { _lmAllTimeScoreExact?: string; _lmMassConsumedExact?: string; allTimeScore?: number | { toNumber?: () => number; }; massConsumed?: number | { toNumber?: () => number; }; gamesPlayed?: string | number; highestMass?: string | number; longestTimeAlive?: string | number; mostCellsEaten?: string | number; } | null | undefined): void;
    renderUserInfoPanel(i: { displayName?: string; actionCounters?: { potionsObtained?: number; questsCompleted?: number; skinsCreated?: number; } | null; accountAge?: string | number; isNewUser?: boolean; latestCountryCode?: string; } | null | undefined): void;
    /* #204: the last displayStats values and account info (display only), written again in another language */
    _lmStatsView?: LmProfileStatsView | undefined;
    _lmUserInfoView?: Parameters<LmConnection['renderUserInfoPanel']>[0];
    _lmFmtCount(v: unknown, fd?: number): string;
    _lmRenderStats(): void;
    updateUserInfo(i: { level?: string | number; xp?: string | number; userId?: string; realmInfo?: { realmId?: string | undefined; avatarUrl?: string | undefined; } | null; displayName?: string; actionCounters?: { potionsObtained?: number; questsCompleted?: number; skinsCreated?: number; } | null; accountAge?: string | number; isNewUser?: boolean; latestCountryCode?: string; } | null | undefined): void;
    /* LMexpress/engine/core/account/user-settings.ts */
    _skinsHtmlGen?: number | undefined;
    createSkinsHTML(): void;
    getImg(url: string, name: string, callback: (img: HTMLImageElement) => void, tryIndex?: number | undefined): void;
    getLink(link: string | null | undefined): void | [string, string];
    updateUserSettings(s: { key?: number; valueString?: string; valueInt32?: number; }[]): void;
    urlReplaces: Record<string, string>;
    /* LMexpress/engine/core/agar-config/agar-auth.ts */
    _lmElTokenHost?: boolean | undefined;
    friendList?: readonly unknown[] | undefined;
    friendsCache?: unknown;
    loginConfirmed?: boolean | undefined;
    userInfo?: { userWalletItems?: LmWalletItem[] } | null | undefined;
    /* LMexpress/engine/core/app/app-hud.ts */
    multiBoxPlayerExists?: boolean | undefined;
    pps: number;
    serverHz?: number | undefined;
    /* LMexpress/engine/core/app/app-life-events.ts */
    _lmAliveEnd?: number | undefined;
    _lmRefreshBestRow?: (() => void) | undefined;
    _lmRefreshBrStandings?: (() => void) | undefined;
    _lmBrRankAt?: number | undefined;
    _lmGoPotion?: 'won' | 'full' | '' | undefined;
    /* match-results.js: the open game over card's graph drawn again on a theme change (themeChange hook), one at a time */
    _lmGoGraphRedraw?: (() => void) | null | undefined;
    /* LMexpress/engine/core/app/app-menu-panels.ts */
    gameReady?: boolean | undefined;
    targetCanvasScale?: number | undefined;
    /* LMexpress/engine/core/app/app-minimap.ts */
    _lmMmHover?: boolean | undefined;
    /* LMexpress/engine/core/world/world-init.ts: the pointer left the page or the window lost the focus (no World Spectate pan) */
    _lmPointerOut?: boolean | undefined;
    /* LMexpress/engine/core/app/app-play-entry.ts */
    _lmFoodAutoHid?: boolean | undefined;
    /* render-2d-borders-food.js _lmAutoHideFood: the player (lmActiveUnit().number) foodIsHidden belongs to */
    _lmFoodHidOf?: number | undefined;
    _spawnGateTimer?: number | null | undefined;
    _spawnTransitGate?: boolean | undefined;
    /* LMexpress/engine/core/app/app-ppv7.ts */
    bgpi: number;
    delstate: number;
    playerXTrue?: number | undefined;
    playerYTrue?: number | undefined;
    rotcnt?: number | undefined;
    /* truthy: the team orientation is set for this connection (#213: founder or aligned, never turned again) */
    setrot?: number | boolean | undefined;
    /* #213 application._lmOriState; _lmOriGen: counted up by ws-client _lmConnResetOrientation */
    _lmOri?: LmOriState | undefined;
    _lmOriGen?: number | undefined;
    /* LMexpress/engine/core/app/app-profile-identity.ts */
    clanTag?: string | undefined;
    /* LMexpress/engine/core/app/app-profiles.ts */
    profileNumber?: number | undefined;
    /* LMexpress/engine/core/app/app-respawn.ts */
    _lmLife: number;
    /* LMexpress/engine/core/app/app-spectator-controls.ts */
    spectatorFollow?: boolean | undefined;
    /* LMexpress/engine/core/app/app-visibility.ts */
    zoomResetValue?: number | undefined;
    /* LMexpress/engine/core/economy/boosts.ts */
    displayActiveBoosts(items: ({ productId?: string | number; expiresInSeconds?: string | number; _lmExpiresAt?: string | number; } | null | undefined)[] | null | undefined): void;
    /* LMexpress/engine/core/economy/potions.ts */
    _lmArmPotionTimer(): void;
    autobrew(): void;
    _lmPotionAuto(): void;
    lmPotionBrewPick(slots: (LmPotionPick | null | undefined)[], now: number): number;
    lmPotionAutoPick(slots: (LmPotionPick | null | undefined)[], now: number, open: boolean, tokenFor: ((slot: number) => string) | null, tried: Record<string, number>): { slot: number; kind: 'open' | 'skip'; until: number } | null;
    getPotionForOpen(): void;
    newPotion(s: { productId?: string; slot?: string | number; status?: string | number; secondsRemaining?: string | number; } | null | undefined): void;
    updatePotions(slots: ({ productId?: string; slot?: string | number; status?: string | number; secondsRemaining?: string | number; } | null | undefined)[] | null | undefined): void;
    user: LmAppUser;
    /* LMexpress/engine/core/economy/quests.ts */
    displayActiveQuests(items: ({ type?: string; goal?: string | number; progress?: string | number; expiresInSeconds?: string | number; _lmExpiresAt?: string | number; } | null | undefined)[] | null | undefined): void;
    lmQuestDescribe(type: string, goal: unknown): LmQuestDescription;
    /* #236 item 3: the quest progress estimates of the Profiles tab (quests.ts) */
    _lmQuestEst?: LmQuestEstimate[] | undefined;
    _lmQuestKind(type: string): { field: keyof LmSessionStats; lower: boolean } | null;
    _lmQuestShown(raw: number, divisor: number): number;
    _lmQuestAccount(): string;
    _lmQuestModeBound(q: LmActiveQuest | null | undefined): boolean;
    _lmQuestEstimateSync(list: LmActiveQuest[], fresh: boolean): void;
    lmQuestObserveGame(u: LmSessionStats | null | undefined): number;
    /* #236 review: the connection, life, account and account reset epoch the main player's current life
     * started with (spawnAcked: _lmQuestLifeNote); a game over counts only when they are unchanged */
    /* #236 review ECO-R06: est, the quest estimates (instances) listed at that spawn: only they count the life */
    _lmQuestLife?: { seq: number; life: number; acc: string; epoch: number; est: LmQuestEstimate[] } | undefined;
    _lmQuestLifeNote(): void;
    _lmQuestRepaint(): void;
    _lmQuestProgressNode(type: string, est: LmQuestEstimate | null, divisor: number, displayGoal: number): LmJQuery | null;
    /* LMexpress/engine/core/input/input-handlers.ts */
    innerH?: number | undefined;
    innerW?: number | undefined;
    /* LMexpress/engine/core/multibox/mb-camera-hud.ts */
    _lmActUnit?: LmActiveUnit | undefined;
    readonly slotId?: undefined;
    viewXTrue: number;
    /* LMexpress/engine/core/multibox/mb-feed-match.ts */
    srvViewMaxX: number;
    srvViewMinY: number;
    /* LMexpress/engine/core/multibox/mb-ghosts.ts */
    _lmGhostRows?: ArrayLike<LmLbRow | null | undefined> | null | undefined;
    _lmGhostRowsBad?: boolean | undefined;
    _lmGhostRowsNext?: ArrayLike<LmLbRow | null | undefined> | null | undefined;
    _lmGhostRowsSeq?: number | ConnectionGeneration | undefined;
    _lmGhostRowsEpoch?: number | undefined;
    _lmGhostTrk?: LmGhostTrackState | undefined;
    _lmLbConn?: number | ConnectionGeneration | undefined;
    /* LMexpress/engine/core/multibox/mb-twins.ts */
    _lmMbProxyCells: LmCell[];
    /* LMexpress/engine/core/protocols/garix.ts */
    garixClientTime: number;
    garixProtocol: number;
    /* LMexpress/engine/core/protocols/senpa.ts */
    mapSizeH?: number | undefined;
    mapSizeW?: number | undefined;
    /* LMexpress/engine/core/protocols/sigmally.ts */
    _lmMbFramed?: boolean | undefined;
    pingTime?: number | undefined;
    /* LMexpress/engine/core/render/render-2d-areas.ts */
    _lmPieRgbOf?: number[] | undefined;
    pieChartRgb?: string[] | null | undefined;
    /* LMexpress/engine/core/render/render-2d-borders-food.ts */
    spawnX: number;
    spawnY: number;
    /* LMexpress/engine/core/render/render-2d-guides.ts */
    gridPic?: LmBgPic | undefined;
    selected?: CellId | null | undefined;
    /* LMexpress/engine/core/render/render-2d-overlays.ts */
    ghostCellsTime: number;
    /* LMexpress/engine/core/render/render-2d-pixi-removed.ts */
    _isReplay?: boolean | undefined;
    _lmUnitPlaying?: boolean | undefined;
    /* LMexpress/engine/core/render/render-frame.ts */
    _elWorldEntrance?: { active: boolean; startTime: number; } | null | undefined;
    _lmPings?: LmMapPing[] | undefined;
    _lmPrevCells: number;
    /* app-cell-style.ts lmPieceCount: the most own cells shown on the connection generation _lmPieceGen */
    _lmPieceMax?: number;
    _lmPieceGen?: number;
    _lmWeightX?: number | undefined;
    _lmWeightY?: number | undefined;
    pieChart?: number[] | undefined;
    /* LMexpress/engine/core/replay/replay-runtime.ts */
    playingReplayRecord: number;
    playingReplayServer?: string | null | undefined;
    /* LMexpress/engine/core/settings/settings-theme.ts */
    miniMapWidth?: number | undefined;
    /* LMexpress/engine/core/app/app-ppv7.ts */
    _lmCoordRev?: number | undefined;
    /* LMexpress/engine/core/spectator/follow-target.ts */
    _lmSpecCell?: LmSpecCellRecord | null | undefined;
    _lmSpecCellPick(x: number, y: number): LmSpecCellRecord | null | undefined;
    /* #253 ROOT-A15-02: the follow's identity checks (follow-target.ts) */
    _lmSpecGenOk(c: LmCell | null | undefined): boolean;
    _lmSpecDrawnLive(c: LmCell | null | undefined): c is LmCell;
    _lmSpecCellPos(): { x: number; y: number } | null;
    _lmSpecCellStop(): void;
    /* #253 ROOT-A14-07: ends every free spectate follow (leaderboard row and clicked player) as one step */
    _lmSpecFollowStop(): void;
    /* #253 ROOT-A14-07: the Spectator Director's camera point (ws-aim-auth.js), a throw there caught */
    _lmDirCam(): { x: number; y: number } | null;
    _lmSpecCellOf(c: LmCell): LmSpecCellRecord;
    _lmSpecCellNear(t: LmSpecCellRecord, c: LmCell): boolean;
    _lmSpecCellEaten(eaterRawID: number, eaterID: LmCell, victimID: LmCell): void;
    _lmSpecClickAt(target: LmSpecClickTarget | null | undefined, clientX?: number | undefined, clientY?: number | undefined, onlyCheck?: boolean | undefined): boolean;
    _lmSpecFree(): boolean;
    _lmSpecLb?: number | null | undefined;
    _lmSpecLbCheck(): void;
    _lmSpecLbGhost(): { x: number; y: number; } | null;
    _lmSpecLbPt?: { x: number; y: number; } | null | undefined;
    _lmSpecLbRow?: LmLbRow | null | undefined;
    _lmSpecLbSeq?: number | ConnectionGeneration | undefined;
    _lmWatchKiller(): boolean;
    targetingLead(o: number): void;
    viewYTrue: number;
    /* LMexpress/engine/core/spectator/spect-controller.ts */
    _lmFullMapModeOff(): boolean;
    _lmFullMapWaitRound(): boolean;
    /* the follow views (#137 gap 2): their net tick entry (0: none), the last centre and life of each
     * followed player, the connection that state is of, the views placed in this round, the view
     * centres buffer and the open cooldown */
    _lmFollowTick?: number | undefined;
    _lmFollowSeen?: Map<string, LmFollowSeen> | undefined;
    _lmFollowConn?: number | undefined;
    _lmFollowHave?: Set<string> | undefined;
    _lmFollowBuf?: number[] | undefined;
    /* #240: _lmFollowSync's scratch, the first open unit of each slot (emptied after each round) */
    _lmFollowBySlot?: (LmMbUnit | undefined)[] | undefined;
    _lmFollowRetryAt?: number | undefined;
    _lmFollowFailures?: number | undefined;
    _lmFollowWhere(): boolean;
    _lmFollowSync(now?: number): number;
    _lmFollowKick(): void;
    _lmFollowRetire?(keyPrefix?: string): number;
    _lmPartialDeathLife?: number | undefined;
    _lmGameStatsSeen?: { seq: number; life: number } | null | undefined;
    _lmEmitGameStats?(u: LmSessionStats | null | undefined): boolean;
    _lmSpawnAutoRetry?: boolean | undefined;
    _lmSpecHave?: boolean[] | undefined;
    _lmSpecLocal(): boolean;
    addSpect(): void;
    /* LMexpress/engine/core/ui/match-results.ts */
    _lmGameOverCard?: LmGameOverCardControl | null | undefined;
    /** #322: pending 3 s Battle Royale results-card timer. */
    _lmBrCardTimer?: number | ReturnType<typeof setTimeout> | undefined;
    showSessionStats(u: LmSessionStats | null | undefined, brReason?: number, afterBrDelay?: boolean): void;
    /* LMexpress/engine/core/ui/server-browser.ts */
    _lmLbAt: number;
    /* LMexpress/engine/core/world/agar-world-updates.ts */
    _lmKiller?: LmKillerRecord | null | undefined;
    _lmLookSeq?: 0 | ConnectionGeneration | undefined;
    _lmUpdateCellsRun(view: LmWuBuffer, offset: number, lqMt?: number): boolean;
    _lmVirSndAt?: number | undefined;
    _lmWorldWalk(view: Uint8Array, offset: number, onRec?: ((r: LmWuRecord) => void) | null | undefined, lay?: LmWuLayout | undefined): number;
    _lmWuLegacy(): boolean;
    _playerCellIDSet?: Set<number> | undefined;
    _teamColorMap?: Map<string, string> | undefined;
    _teamColorPrev?: Map<string, string> | undefined;
    updateCells(view: LmWuBuffer, offset: number): boolean;
    /* LMexpress/engine/core/world/aim-controller.ts */
    SCAN_TRICK_DIRECTIONS: number;
    SCAN_TRICK_DISTANCE: number;
    _lmOwnPt?: { x: number; y: number; mass: number; } | undefined;
    /* the Limit position / dance aim (lmLineAim, ws-aim-auth.js sendPosition), kept between sends */
    _lmLineAimPt?: { x: number; y: number; } | undefined;
    /* the point under the mouse (getCursorPosition through lmCoords.screenToDisplay), kept between calls */
    _lmCursorPick?: LmScreenPick | undefined;
    getLineSplitAimPoint(cell: LmCell, cursorX: number, cursorY: number): { x: number; y: number; } | null;
    getLineSplitCell(unitNumber: number): LmCell | null;
    getLineSplitSettings(): LmLineSplitSettings;
    getLineSplitUnitNumber(): number;
    getScanTrickDirection(): { x: number; y: number; };
    getScanTrickOrigin(): { x: number; y: number; };
    getStarburstTargets(cell: LmCell, cursorX: number, cursorY: number, spokes: number): Array<{ x: number; y: number; }>;
    lineSplit(): void;
    lineSplitStillValid(): boolean;
    releaseScanTrickInput(): void;
    setScanTrickHeld(enabled: boolean): void;
    setScanTrickLMB(enabled: boolean): void;
    starburst(): void;
    startAimedSplits(burst: boolean): void;
    stopLineSplit(): void;
    updateLineSplitStatus(): void;
    /* LMexpress/engine/core/world/cell-identity-scan.ts */
    _lmCellIdentityScan(view: LmWuBuffer, offset: number): boolean;
    _lmKeepMainSuppressed(): boolean;
    /* LMexpress/engine/core/world/cell-jelly.ts */
    _lmJellyAdoptTmp?: Float64Array | undefined;
    _lmJellyPointType?: LmJellyViewConstructor | undefined;
    /* LMexpress/engine/core/world/economy-handlers.ts */
    _questActivationSent?: Record<string, number | boolean> | undefined;
    freeCoinTimeLeft(): number;
    updateEvents(event: ({ eventId?: string; nextAvailableInSeconds?: string | number; } | null | undefined)[] | null | undefined): void;
    _lmWalletSkinFallback(item: { productId: string; amount: number; }): void;
    updateWalletInfo(items: { type?: number; productId: string; amount: number; }[], questRuns?: boolean): void;
    lmEconomyRead(snap: LmUnitEconomy | null, msg: LmProtoMessage | null | undefined, gen: number, now: number): LmUnitEconomy | null;
    lmEconomySummary(snap: LmUnitEconomy | null, now: number): string;
    lmUnitEcoExpire(s: LmUnitEconomy, now: number): void;
    lmUnitEcoBlock(s: LmUnitEconomy, op: LmUnitEcoOp, now: number): LmUnitEcoBlock;
    lmUnitEcoSend(unit: LmMbUnit, op: LmUnitEcoOp, arg: LmUnitEcoArg, now: number): boolean;
    lmUnitEcoStep(unit: LmMbUnit, now: number): number;
    lmUnitEcoSchedule(unit: LmMbUnit, at: number): void;
    lmUnitEcoNote(unit: LmMbUnit, type: number): void;
    lmUnitEcoAll(): void;
    lmUnitEcoOffer(unit: LmMbUnit | null, productId: string): LmUnitEcoOffer | null;
    /* LMexpress/engine/core/world/leaderboard.ts */
    _lmBuildLbGhostData(_lmLbHidden: Record<number, number | boolean> | boolean[] | null | undefined, _lmLbExtra: number[] | null | undefined): string;
    _lmLbExpFn?: (() => void) | undefined;
    _lmLbExpSeq?: number | ConnectionGeneration | undefined;
    _lmLbExpT?: number | null | undefined;
    _lmLbExtra?: number[] | null | undefined;
    _lmLbGhostExpiryArm(): void;
    _lmLbGhostExpiryFire(): void;
    _lmLbHidden?: Record<number, number | boolean> | boolean[] | null | undefined;
    _lmLbHiddenSeq?: number | ConnectionGeneration | undefined;
    _lmLbNoRows?: boolean | undefined;
    _lmLbObs?: LmGhostObs | undefined;
    _lmMbLbRows?: number[] | undefined;
    _lmPrevLbPos: number;
    _lmPrevLbSeq?: number | ConnectionGeneration | undefined;
    _lmRefreshLbGhostData(): void;
    _lmRefreshPredictedGhosts(): void;
    elPlayerCount?: number | null | undefined;
    handleLeaderboard(): void;
    playerPositionMulti?: number | null | undefined;
    /* LMexpress/engine/core/world/map-bounds.ts */
    _lmApplyFullBorder(left: number, top: number, right: number, bottom: number): void;
    _lmBorderCX?: number | null | undefined;
    _lmBorderCY?: number | null | undefined;
    _lmBorderKX?: number | null | undefined;
    _lmBorderKY?: number | null | undefined;
    _lmBorderValid(minX: number, minY: number, maxX: number, maxY: number): boolean;
    _lmBorderWarnAt?: number | undefined;
    _lmFullBorder?: LmMapBorder | null | undefined;
    _lmFullBorderNow(): LmMapBorder | null;
    _lmBrBorderChanged(left: number, top: number, right: number, bottom: number): boolean;
    _lmOnServerBorder(minX: number, minY: number, maxX: number, maxY: number, src?: string | undefined): boolean;
    _lmReadySeq?: ConnectionGeneration | undefined;
    _lmReapplyServerBorder(why?: string | undefined, always?: boolean | undefined): boolean;
    _lmServerBorder?: LmMapBorder | null | undefined;
    _lmServerBorderNow(): LmMapBorder | null;
    setMapOffset(left: number, top: number, right: number, bottom: number): void;
    /* LMexpress/engine/core/world/native-proto.ts */
    _lmPingApprox?: boolean | undefined;
    _lmPingAt?: number | undefined;
    _lmPingId?: number | undefined;
    /* #125 NET-04: the jitter (ms, null below two) and count of the round trips in _lmPingWait.hist */
    _lmPingJitter?: number | null | undefined;
    _lmPingSamples?: number | undefined;
    /* hist: the last 16 round trips (ms) of this connection, oldest first */
    _lmPingWait?: { seq: number; socket: WebSocket | null; sent: Record<string, number>; count: number; hist?: number[] | undefined } | undefined;
    /* LMexpress/engine/core/world/own-cell-lifecycle.ts */
    _elDeathUiTimer?: number | null | undefined;
    /* #232 ARCH-03 D5: the life whose deferred Expanding Land death is still to be finalised */
    _lmElDeathLife?: number | null | undefined;
    _lmElDeathFlush(): boolean;
    /* #253 ROOT-A02-04: P1's life starts (own-cell-lifecycle.ts), shared by the protocol families; ack: the
     * server acknowledged the spawn. Returns whether it ran to the end */
    _lmLifeStart(ack: boolean): boolean;
    /* #266 FX-WORLD-17 / FX-WORLD-16 (ws-lifecycle.ts): a socket dropped as lost (laterSeq: onClose after the
     * message in progress, for that generation); the one reset of the retry backoff */
    _lmDropAsLost(sock: WebSocket, code: number, why: string, laterSeq?: number): void;
    _lmConnStable(): void;
    _lmOwnCellAdopt(cell: LmCell, color: string | null, rawServerColor: string | null): void;
    /* the one tail of every own-cell adoption: list, time alive, P1 focus (settleFocus), spawn-effect notice */
    _lmOwnCellAdded(cell: LmCell, settleFocus: boolean): void;
    /* #253 WE-03: the main connection's one ownership revocation (own-cell-lifecycle.ts) */
    _lmOwnCellRevoke(cell: LmCell): void;
    _lmOwnColorsRestore(): void;
    _lmOwnDeathCheck(): void;
    /* LMexpress/engine/core/world/packet-dispatcher.ts */
    _cellsDirty?: boolean | undefined;
    _garixCaptchaWarned?: boolean | undefined;
    _lmBotGhostSentAt: number;
    _lmCapsSocket?: WebSocket | undefined;
    _lmClearOwned(): void;
    _lmServerClock?: { generation: number; serverMs: number; receivedMono: number; replayMs?: number | null } | null | undefined;
    _restartReconnTimer?: number | null | undefined;
    elBotCount?: number | null | undefined;
    friends?: number | undefined;
    garixTabID1?: number | undefined;
    garixTabID2?: number | undefined;
    imsoloAuthSuccess?: boolean | undefined;
    imsoloGhostCells?: LmImsoloGhost[] | undefined;
    imsoloPartyFriend?: { x: number; y: number; nick: string; skin: string } | null | undefined;
    imsoloPlayerID?: number | null | undefined;
    imsoloPlayersByID?: Map<number, LmImsoloGhost> | undefined;
    protocolFamily?: string | null | undefined;
    /* LMexpress/engine/core/world/player-metrics.ts */
    _cachePool?: boolean | undefined;
    _lmActCells?: LmCell[] | undefined;
    _lmCellOrder(p: LmCell, q: LmCell): number;
    _lmEvMassAt?: number | undefined;
    _lmEvMergeN?: number | undefined;
    _lmSndPrevCount?: number | undefined;
    _lmSndSpawnAt?: number | undefined;
    _lmSndVirusPopAt?: number | undefined;
    _lmSndLastSlot?: number | undefined;
    _lmSndLife?: number | undefined;
    _lmMassMilestoneTop?: number | undefined;
    _lmStepGameplayCues(p: LmConnection | LmMbUnit, alive: boolean, cellCount: number, mass: number, mergedN: number, wx: number | undefined, wy: number | undefined, hasPos: boolean, slotTag: string, lifeKey?: number): void;
    _lmRebuildCellsIdx(a: LmCell[]): void;
    _playerMaxSize?: number | undefined;
    _playerMinSize?: number | undefined;
    /** own cells counted by calculatePlayerMassAndPosition (removed or broken ones left out) */
    _playerValidCells?: number | undefined;
    calculatePlayerMassAndPosition(): void;
    color2Hex(number: number): string;
    recalculatePlayerMass(): void;
    rgb2Hex(r: number, g: number, b: number): string;
    /** RINGS-STATE: the player you control plays this frame (compareCells): drawHelpers draws the
     * opponent rings and split ranges only then (never in a replay, nor for a dead or removed unit) */
    ringsLive?: boolean | undefined;
    setCellOppColor(isPlayer: boolean, mass: number): string;
    srvViewMaxY: number;
    srvViewMinX: number;
    updateMultiboxUnitPositions(): void;
    /* LMexpress/engine/core/world/private-world-updates.ts */
    _handleSigmallyCellUpdate(data: DataView): boolean;
    _lmSigmallyApply(data: DataView, u8: Uint8Array): boolean;
    _handleSigmallyLeaderboard(data: DataView): void;
    _lmWuBadAt?: number | undefined;
    _lmWuIncomplete(server: string): void;
    _lmBadPktN?: number | undefined;
    _lmLastRxOp?: number | undefined;
    _lmLastRxSubOp?: number | undefined;
    _lmPrevRxOp?: number | undefined;
    _lmPrevRxOp2?: number | undefined;
    _lmLastRxBytes?: number | undefined;
    _lmLastTxOp?: number | undefined;
    _lmRejectPkt?(): void;
    _lmIgnPktN?: number | undefined;
    _lmIgnorePkt?(): void;
    _lmAbortedPktN?: number | undefined;
    _lmAbortPkt?(): void;
    _lmGarixOwnAdopt(cellObj: LmCell, color: string | null): void;
    _lmGarixOwnRevoke(cellObj: LmCell): void;
    _lmGarixReconcileOwn(cellObj: LmCell, id: CellId, accountID: number | null, color: string | null, isFood: boolean, isVirus: boolean, isEjected: boolean): void;
    _lmGarixApply(data: DataView, offset: number): boolean;
    garixUpdateCells(data: DataView, offset: number): boolean;
    playerRawServerColor?: string | null | undefined;
    /* LMexpress/engine/core/world/profiler.ts */
    _generateGarixFingerprint: () => Promise<void>;
    /* LMexpress/engine/core/world/proto-arena.ts */
    _lmKillerMultiAt?: number | undefined;
    _lmWuBadN?: number | undefined;
    /* #233: its own world-update arrival gaps (_lmWuGapStep) and their reader */
    _lmWuGap?: LmWuGap | undefined;
    _lmWuGapStep(c: LmWuGapOwner, at: number): void;
    _lmWuGapStats(c: LmWuGapOwner, now: number): LmWuGapStats | null;
    handleSubmessage(message: DataView | LmPacketBuffer): void;
    ppsLastRequest?: number | undefined;
    totalPackets: number;
    /* LMexpress/engine/core/world/world-cell-updates.ts */
    calculatebgpi(x: number, y: number): number;
    changeWaves(x1: number, y1: number, color1: string, length: number, sender: string, moreAnimation: boolean): void;
    lbgpi?: number | undefined;
    mapMidX: number;
    mapMidY: number;
    megaFFAscore(): void;
    sendWaves(x1: number, y1: number, color1: string, length: number, sender: string, moreAnimation: boolean): void;
    translateX(x: number): number;
    translateY(x: number): number;
    untranslateX(x: number): number;
    untranslateY(x: number): number;
    vanillaskins(y: string | null | undefined, g: string | null | undefined, cellColor?: string | null | undefined): void;
    /* #276 SKIN-R13: the name's skin observation goes when the removed skin id prevSkin gave it */
    _lmSeenRetire(y: string, cellColor: string | null | undefined, prevSkin: string): void;
    _lmVanillaResolver(): LmVanillaSkinResolverCache;
    _lmNameVanillaSkin(y: string): LmNameVanillaSkin | null;
    /* LMexpress/engine/core/world/world-init.ts */
    _lmMePt?: { x: number; y: number; mass: number; } | undefined;
    init(): void;
    resetTargetPosition(): void;
    setTargetPosition(t: number, e: number): void;
    /* #257 TT-R04: the target point in the drawn world frame (setTargetPosition takes the relay's frame); the distance from the player you control, NaN while none plays */
    _lmSetTargetLocal(tx: number, ty: number): void;
    _lmTargetMeasure(tx: number, ty: number): number;
    setZoom(t: Event & { wheelDelta?: number | undefined; detail?: number | undefined; }): void;
    _lmWheelSteps(t: Event & { wheelDelta?: number | undefined; detail?: number | undefined; deltaMode?: number | undefined; deltaY?: number | undefined; }): number;
    /* LMexpress/engine/core/world/world-session.ts */
    _colorByRawMap?: Map<unknown, unknown> | undefined;
    _colorByRawNick?: Map<unknown, unknown> | undefined;
    _lmMbStop(): number;
    flushCellsData(preserveMapGeometry?: boolean | undefined, resync?: boolean): void | false;
    flushSpecsData(carry?: LmMbCarry): void;
    /* #137 gap 1 (multibox README "Main connection lost, server change"): the units' part of the flush in
     * progress (set by _lmFlushConnection, consumed at flush entry), the decision, the flush with it, P1's
     * lost life beside the kept units (true: one of ours lives), the kept units' anchor and its re-anchoring
     * at the next connection's border (the number of units reprojected; the units that had given up
     * reconnect there, _lmMbRevived their count), and the units' handshake made stale by a version change
     * (_lmMbHandshakeChanged: the next connect moves them instead of keeping them) */
    _lmMbCarry?: LmMbCarry | undefined;
    _lmMbAnchor?: LmMbAnchor | null | undefined;
    _lmMbRevived?: number | undefined;
    _lmMbHsStale?: boolean | undefined;
    _lmMbCarryFor(next?: string, nextType?: LmServerType): LmMbCarry;
    _lmFlushConnection(carry: LmMbCarry): void;
    _lmMbMainLost(): boolean;
    _lmMbReattach(): number;
    _lmMbHandshakeChanged(): void;
    /* LMexpress/engine/core/world/world-state.ts */
    SSCellsCache: LmThreatCache;
    STECellsCache: LmThreatCache;
    STEDCellsCache: LmThreatCache;
    Waves: LmWave[];
    _isWorldSpectating: boolean;
    _lineSplitStatusText: string;
    _lmJellyAcc?: number | undefined;
    _lmJellyClock?: number | undefined;
    _lmJellyPass?: number | undefined;
    _lmJellyVisHook?: boolean | undefined;
    _lmLqK: LmLiquidConstants;
    _lmLqRt: LmLiquidRuntime | null;
    _lmLqMsn: number;
    jellyInView(cell: LmCell, pad: number): boolean;
    liquidStart(): LmLiquidRuntime;
    liquidSlotNew(rt: LmLiquidRuntime): LmLiquidSlot;
    liquidRest(s: LmLiquidSlot): void;
    liquidReset(s: LmLiquidSlot): void;
    liquidSrc(cell: LmCell): number;
    liquidKeys(s: LmLiquidSlot, cell: LmCell): void;
    liquidRank(a: LmCell, b: LmCell): number;
    liquidAdmit(rt: LmLiquidRuntime, s: LmLiquidSlot, cell: LmCell): void;
    liquidRelease(rt: LmLiquidRuntime, s: LmLiquidSlot): void;
    liquidEvict(rt: LmLiquidRuntime, below?: number): LmLiquidSlot | null;
    liquidProven(cell: LmCell): boolean;
    liquidAccepted(s: LmLiquidSlot, cell: LmCell): void;
    liquidTrack(s: LmLiquidSlot, cell: LmCell, at: number, x: number, y: number): void;
    liquidSample(s: LmLiquidSlot, cell: LmCell, at: number, wx: number, wy: number): void;
    liquidImpulse(s: LmLiquidSlot, x: number, y: number, strength: number, life: number, press?: number): void;
    liquidFill(s: LmLiquidSlot, a: number): void;
    liquidStep(s: LmLiquidSlot, dt: number): void;
    liquidContacts(rt: LmLiquidRuntime): void;
    liquidSink(ord: LmLiquidSlot[], i: number, end: number): void;
    liquidPair(a: LmLiquidSlot, b: LmLiquidSlot): void;
    liquidBounds(rt: LmLiquidRuntime, cont: boolean): void;
    liquidWallMotion(rt: LmLiquidRuntime, epoch: number, cont: boolean, g0: number, g1: number, g2: number, g3: number, kind: number): void;
    liquidWall(rt: LmLiquidRuntime, s: LmLiquidSlot, cell: LmCell): void;
    liquidPress(gap: number, approach: number): number;
    liquidCaps(rt: LmLiquidRuntime, cell: LmCell, n: number, C: Float64Array, S: Float64Array, base: number): number;
    liquidCapFit(rt: LmLiquidRuntime, buf: number[], n: number, scale: number, k: number, St: number): number;
    liquidEat(eater: LmCell, victim: LmCell, sx: number, sy: number, vSize: number, wasPlayer: boolean): void;
    liquidEatKind(victim: LmCell): number;
    liquidEatOf(eater: LmCell, kind: number, vsl: LmLiquidSlot | null, sx: number, sy: number, vSize: number, wasPlayer: boolean): void;
    liquidEatStage(eater: LmCell, victim: LmCell, sx: number, sy: number, vSize: number, wasPlayer: boolean): void;
    liquidEatsCommit(): void;
    liquidEatsDrop(): void;
    liquidBasis(rt: LmLiquidRuntime, sp: LmMbUnit | null, o: number): void;
    liquidMotionOpen(src: number, gen: number, at: number, sp: LmMbUnit | null): number;
    liquidMotionStage(tok: number, s: LmLiquidSlot, cell: LmCell, x: number, y: number): void;
    liquidMotionCommit(src: number, gen: number, sp: LmMbUnit | null): number;
    liquidMotionDrop(tok: number): void;
    liquidReact(s: LmLiquidSlot, x: number, y: number, amp: number, life: number): void;
    liquidSplit(cell: object, dx: number, dy: number): void;
    liquidFind(rt: LmLiquidRuntime, cell: object): LmLiquidSlot | null;
    liquidSurge(s: LmLiquidSlot, x: number, y: number, amp: number, life: number, kick: number): void;
    liquidPop(cell: object, dx: number, dy: number): void;
    liquidPiece(cell: object, parent: object | null, lx: number, ly: number, share: number, pop: boolean): void;
    liquidDeliver(rt: LmLiquidRuntime): void;
    liquidPieceFrame(p: LmLiquidPiece, set: boolean): boolean;
    liquidShot(rt: LmLiquidRuntime, v: LmCell): void;
    liquidFeedSeen(cell: LmCell): void;
    liquidFeeds(own: LmCell[]): void;
    liquidContour(cell: LmCell, n: number, s: LmLiquidSlot | null, alpha: number, q: number): void;
    prepareLiquidCells(cells: LmCell[], out: LmCell[], now: number, pad: number): LmCell[];
    clearLiquid(cells: LmCell[], src?: number): void;
    _worldSpecPanX: number;
    _worldSpecPanY: number;
    _worldSpectatePending: boolean;
    _worldSpectatePendingUrl: string | null;
    accessTokenSent: boolean;
    arrowFB: LmFbArrow[];
    autoZoom: boolean;
    battleRoyale: LmBattleRoyale;
    biggerCellsCache: LmThreatCache;
    biggerSTECellsCache: LmThreatCache;
    biggerSTEDCellsCache: LmThreatCache;
    biggerTSTECellsCache: LmThreatCache;
    botNicks: (Record<string, unknown> & { occurrence: number })[];
    cAlpha: number;
    cAngle: number;
    cAngle1: number;
    cAngle2: number;
    cRadius: number;
    canvasHeight: number;
    canvasScale: number;
    canvasWidth: number;
    cellcolors: Record<string, string>;
    cells: LmCell[];
    chatableServer: boolean;
    clearJellyIndex(): void;
    clientVersion: number;
    clientVersionString: string;
    clientX: number;
    clientY: number;
    connectionOpened: boolean;
    cursorX: number;
    cursorY: number;
    dance: boolean;
    decayInfo: LmElDecayInfo;
    drawCommander: number | boolean;
    fbOnline: LmFbOnlineUser[];
    food: LmCell[];
    foodIsHidden: boolean;
    garixFingerprint: string | null;
    ghostCells: LmGhostCell[];
    hideSmallBots: boolean;
    holdJellyCells(cells: LmCell[]): void;
    hookJellyIndexHidden(): void;
    indexedCells: Record<string, LmCell>;
    isInView(x: number, y: number, size: number): boolean;
    isSpectateEnabled: boolean;
    jellyFromOk(cell: LmCell, from: LmCell | null | undefined): boolean;
    jellyStepDue(now: number): boolean;
    leaderboard: LmLbRow[];
    lineSplitActive: boolean;
    lineSplitBurst: boolean;
    lineSplitSeq: number;
    lineSplitTarget: { x: number; y: number; } | null;
    lineSplitUnit: number;
    mapEvent: LmElMapEvent;
    mapMaxX: number;
    mapMaxY: number;
    mapMinX: number;
    mapMinY: number;
    mapOffset: number;
    mapOffsetFixed: boolean;
    mapOffsetX: number;
    mapOffsetY: number;
    mapSize: number;
    mapTier: number;
    pause: boolean;
    playerCellIDs: number[];
    playerCells: LmCell[];
    playerCellsMulti: LmCell[];
    playerColor: string | null;
    playerMass: number;
    playerMaxMass: number;
    playerMinMass: number;
    playerNick: string;
    playerPosition: number;
    playerScore: number;
    playerSize: number;
    playerSplitCells: number;
    playerX: number;
    playerXMulti: number;
    playerY: number;
    playerYMulti: number;
    prepareJellyCells(cells: LmCell[], out: LmCell[], hold: boolean, pad: number): LmCell[];
    pressedKeys: Record<number, boolean>;
    protocolVersion: number;
    quadtree: LmJellyCollisionIndex | LmPointQuadTree | null;
    removePlayerCell: boolean;
    removedCells: LmCell[];
    scale: number;
    scanTrickActive: boolean;
    scanTrickAngle: number;
    scanTrickCursorX: number;
    scanTrickCursorY: number;
    scanTrickDirectionX: number;
    scanTrickDirectionY: number;
    scanTrickHeld: boolean;
    scanTrickLMB: boolean;
    scanTrickRevision: number;
    scanTrickSnapped: boolean;
    seedJellyCell(cell: LmCell, from: LmCell): boolean;
    selectBiggestCell: boolean;
    serverTime: number;
    serverTimeDiff: number;
    showFood: boolean;
    smallerCellsCache: LmThreatCache;
    targetDistance: number;
    targetX: number;
    targetY: number;
    targeting: boolean;
    totalPlayerMass: number;
    updateQuadtree(cells: LmCell[]): void;
    viewMaxX: number;
    viewMaxY: number;
    viewMinX: number;
    viewMinY: number;
    viewScale: number;
    viruses: LmCell[];
    xsupportprotoversion: string;
    zoomValue: number;
    /* #266 FX-UI-32: the camera's transient zoom multiplier (the held precision zoom, hudhelpers.js; 1 or unset:
     * none), applied by drawRender.getZoom; the player's zoom (zoomValue) stays */
    _lmZoomMul?: number;
    /* LMexpress/engine/core/world/ws-actions.ts */
    _lmSpawnRetrySeq?: number | undefined;
    /* Sigmally two-command spectator transition: pending until 19 queues; incomplete after refusal.
     * An incomplete mode is not safe to toggle again on that socket. Spawn or handshake reset cancels it. */
    _lmFsTok?: { socket: WebSocket | null; seq: ConnectionGeneration | undefined; state: 'pending' | 'incomplete' } | null | undefined;
    /* LMexpress/engine/core/world/ws-aim-auth.ts */
    _lmAimAttemptSeq?: number | undefined;
    _lmAimCommitSeq?: number | undefined;
    _lmLineDir?: number | undefined;
    distX: number;
    distY: number;
    vector: number[][];
    vnr: number;
    /* LMexpress/engine/core/world/ws-client.ts */
    _lmConnWatch(sock?: WebSocket | null | undefined, phase?: "open" | "data" | undefined): void;
    _lmConnWatchTimer?: number | null | undefined;
    battleRoyalePhase?: LmBattleRoyalePhaseDetail | null | undefined;
    _lmBrPhaseSeq?: number | undefined;
    _lmBrSpecSeq?: number | undefined;
    garixPingCounter: number;
    /* LMexpress/engine/core/world/ws-close.ts */
    _clearKeepalives(): void;
    /* LMexpress/engine/core/world/ws-codec.ts */
    ping?: number | undefined;
    pingArray?: (number | undefined)[] | undefined;
    pingUsed?: number | undefined;
    /* LMexpress/engine/core/world/ws-spawn.ts */
    garixHandshakeDone?: boolean | undefined;
    /* LMexpress/engine/master/master-client.ts */
    _lmLastDisconnect?: LmLastDisconnect | null | undefined;
    /* LMexpress/modules/director.ts */
    _lmSpecLbHud?: (() => void) | undefined;
    /* LMexpress/modules/shop/skin-equip.ts */
    customSkinUrl?: string | undefined;
    /* LMexpress/modules/social/friends.ts */
    accessToken?: string | null | undefined;
    /* LMmobile/LMmobile.ts */
    hudScale?: number | undefined;
    /* developers/tests/lib/bench-scene.ts */
    foodMulti: LmCell[];
    /* the settings mirror (app-settings-storage, app-menu, app-menu-controls, app-visibility,
     * settings-theme): a setting or theme key the connection owns takes the stored value. Which keys
     * those are is known only at run time, so a key it owns is a key of an open record */
    hasOwnProperty(key: PropertyKey): this is Record<string, unknown>;
    /* the multibox unit (Spect, multibox.d.ts) members that code reading a Spect | LmConnection
     * uses. The main connection never has them (undefined), except the ones those readers also
     * keep on it (the last camera box, the events seen, the split order, the alive time) */
    readonly transformReady?: undefined;
    readonly connectionGeneration?: undefined;
    readonly player?: undefined;
    readonly getOwnPlayerCells?: undefined;
    readonly number?: undefined;
    readonly active?: undefined;
    readonly slotEpoch?: undefined;
    readonly _lmWorldStamp?: undefined;
    readonly _lmRemoved?: undefined;
    readonly _lmWantFocusAt?: undefined;
    readonly reconnectTimer?: undefined;
    readonly _lmSpawnedOnce?: undefined;
    readonly _lmTileState?: undefined;
    readonly closedByUser?: undefined;
    readonly _lmFresh?: undefined;
    readonly _openedAt?: undefined;
    readonly _lmResetGen?: undefined;
    readonly _lmPendBound?: undefined;
    readonly _lmAutoRespTimer?: undefined;
    readonly _lmIdleReq?: undefined;
    readonly _lmRecovered?: undefined;
    readonly _lmSpawnGen?: undefined;
    readonly _lmDeadIdle?: undefined;
    readonly _lmHoldGuest?: undefined;
    _lmCamLast?: LmMbCameraHold | undefined;
    _lmEvSeen?: { [type: string]: unknown } | undefined;
    _lmSplitOrd?: number[] | undefined;
    _lmAliveAt?: number | undefined;
    /* Agar Tool's skin lists (addons/compatibility/LMtoAgartool.js reads them; nothing here sets them) */
    readonly customSkins?: unknown;
    readonly vanillaSkins?: unknown;
}
