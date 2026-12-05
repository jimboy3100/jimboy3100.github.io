/* The main connection's socket lifecycle fields on window.legendmod (initial values: world-state.js;
 * written by ws-client.js connect / _finishConnect, ws-close.js closeConnection, packet-dispatcher.js for the
 * keys). Only these are typed: every other property of the object stays `any` (LmConnection's index
 * signature, the page's compatibility boundary). A spect.js unit is another object (its own
 * socket, number, connectionGeneration). */
/* a Buffer as LM.shiftMessage / Spect.shiftMessage take it with write set (runtime-globals.js lmShiftMessage) */
interface LmCipherBuffer {
    readonly length: number;
    readUInt8(offset: number): number;
    writeUInt8(value: number, offset: number): unknown;
}
type LmServerType = 'agario' | 'imsolo' | 'agar2' | 'garix' | 'sigmally' | 'senpa' | 'deltio' | 'expandingland' | 'private';
/* the servers whose games are not recorded: their protocol adapters (onMessage, engine/core/protocols/)
 * read their packets, never handleMessage, which
 * records (packet-dispatcher.js) and plays back (Replay Studio) every packet */
type LmUnrecordedServerType = 'sigmally' | 'senpa';
/* the protocols a replay is recorded and read as (LM_REPLAY_PROTOCOLS, replay-runtime.js) */
type LmReplayProtocol = Exclude<LmServerType, LmUnrecordedServerType>;
interface LmConnection {
    [key: string]: any;
    /* custom skins are shown: false while "No skins" (noSkins) is on (app-menu-panels.js at the menu's
     * start, app-visibility.js on each change, the .js-switch-vanilla binding of app-ui-bindings.js);
     * showCustomSkin is the older copy of it */
    showCustomSkins: boolean;
    showCustomSkin: boolean;
    /* free spectate is on (world-state.js: false); written only by lib-guard.js lmSetFreeSpectate,
     * which emits the freeSpectateChange hook on a change */
    isFreeSpectate?: boolean | undefined;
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
     * lmSetLegendWorld (world-state.js) */
    isLegendWorld: boolean;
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
    /* the role timing's stamps on the main connection (profiler.js net.apply / net.tick, LmNetSource) */
    _lmNetAt?: number;
    _lmNetTick?: number;
    STE?: number; MTE?: number; BMTE?: number; BSTE?: number; TTE?: number; PTE?: number;
}
/* The protocol adapters of the main connection (#80 A6, engine/core/protocols/registry.js): one stable
 * object per family, each step given the original connection (no connection, cipher or timer state of
 * its own). onOpen: the handshake and keepalive (LM.onOpen); onMessage: one socket message (LM.onMessage);
 * onClose: stops the family's socket keepalives (LM._clearKeepalives). */
type LmProtocolFamily = 'agario' | 'legacy' | 'garix' | 'sigmally' | 'senpa';
interface LmProtocolAdapter {
    readonly name: LmProtocolFamily;
    onOpen(conn: LmConnection): void;
    onMessage(conn: LmConnection, message: LmSocketMessage): void;
    onClose(conn: LmConnection): void;
}
type LmProtocolAdapters = Record<LmProtocolFamily, LmProtocolAdapter>;
interface Window {
    lmProtocolAdapters: LmProtocolAdapters;
    /* the adapter of the connection's serverType (and connectionIntegrity: agario or legacy), at each call */
    lmProtocolAdapterFor(conn: LmConnection): LmProtocolAdapter;
    /* the stream families' message step: the agar.io cipher when keyed, then handleMessage */
    lmProtocolStreamMessage(conn: LmConnection, message: LmSocketMessage): void;
}
/* The world reset (world-session.js _lmWorldReset, the one place that empties the world collections):
 * 'connection' a connection change, 'connection-keep-spect' a packet flush of this socket (the main
 * client keeps the multibox and spectator sockets' cells), 'replay' a replay start or Replay Studio
 * seek (also raises _lmProtoEpoch), 'main-only' the main connection's world with its socket open (Play
 * under the spawn gate, the main death beside a living unit: the units' cells and the identity keep rule). */
type LmWorldResetScope = 'connection' | 'connection-keep-spect' | 'replay' | 'main-only';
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
/* The members ws-client.js defines (its _lmMergeDescriptors block: the methods take these parameter
 * types) and the fields only it writes; its records: ws-client.d.ts. */
interface LmConnection {
    /* opens the game server socket of URL t (closes the old one, resets the per-server state) */
    connect(t: string): void;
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
    _lmConnCloseEnd(): void;
    /* reopens the private server whose retries wait or gave up ('online', Play after the give-up); whether it connected */
    _lmReopenLost(): boolean;
    _lmConnRx(): void;
    /* 'live': handshaking, open or practice (the reader of the state for decisions) */
    _lmConnIs(kind: LmConnKind): boolean;
    _lmConnState?: LmConnState;
    _lmConnWhy?: LmConnWhy;
    _lmConnAt?: number;
    /* the last 8 states */
    _lmConnLog?: LmConnState[];
    /* illegal steps warned once ('from > to') */
    _lmConnWarned?: Record<string, boolean>;
    _lmConnMs?: LmConnMasterSnap | null;
    /* a server joined: the replay left, a new recording slot */
    replayfunctions(): void;
    closeConnection(): void;
    _lmResetSigHandshake(): void;
    _lmClearWorldSpectatePending(): void;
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
    sendSpectate(): void;
    _lmSpawnEndsSpectate(): void;
    sendFreeSpectate(): void;
    sendBotEject(): void;
    sendBotSplit(): void;
    sendEject(): void;
    sendSplit(): void;
    sendDoubleSplit(): void;
    sendTripleSplit(): void;
    sendQuadSplit(): void;
    sendPlayerFreeze(): void;
    /* opcode 5: the Facebook friends (data: the friends list; nothing without it) */
    sendFBIDS(data: ArrayLike<{ id: unknown }> | null | undefined): void;
    /* protocol readiness for main-connection spawn, and last dispatch outcome */
    _lmSpawnReady(): boolean;
    _lmLastSpawnDispatch?: LmSpawnDispatch | null;
    /* the captcha the server asked for holds a pending Quick Respawn: its answer (sendRecaptcha) hands it back */
    _lmQuickAuthDone?: ((ok: boolean) => void) | null;
    _lmPlayBackground?: boolean;
    /* the spawn of the main player (each protocol's own); sendNick2: the <skin>nick / Imsolo form */
    sendNick(nick: string): boolean;
    sendNick2(nick: string): boolean;
    /* the mouse target (autoplay: cell / target2, world coordinates); false or nothing when none went out */
    sendPosition(cell?: { x: number; y: number } | null, target2?: LmApTarget | null, specialcommand?: unknown, periodic?: boolean): false | void;
    /* the login token (opcode oW, default 102; options: 2 Facebook, 4 Google), once per connection */
    sendAccessToken(shapes: string, options: number, oW?: number): boolean;
    sendFbToken(token: string): void;
    sendGplusToken(token: string): void;
    sendRecaptcha(token: string): void;
    setClientVersion(version: number, string: string): void;
    /* the client key from the server URL and the opcode 241 bytes (null: none; a null ip throws) */
    generateClientKey(ip: string | null, options: Uint8Array): number | null;
    /* the packet cipher (runtime-globals.js lmShiftKey / lmShiftMessage) */
    shiftKey(key: number): number;
    shiftMessage<T extends DataView | LmCipherBuffer>(view: T, key: number, write?: boolean): T;
    pingTimer(): void;
    /* opcode 255: the LZ4 block after its size; throws on a packet that does not decode whole */
    decompressMessage(message: DataView): LmPacketBuffer;
    /* Expanding Land opcode 200 (sizes and centre in world units, durations in 25 Hz ticks, tier -1: none) */
    handleMapEvent(eventType: number, currentSize: number, targetSize: number, centerX: number, centerY: number, transitionDur: number, warningDur: number, currentTier: number): void;
    /* no map event any more (zone, decay notice, map deformation): connect and lmReplayResetWorld */
    _lmResetMapEvent(): void;
    /* ms since the map event began; in a replay on the recording's clock (lmReplayClockMs) */
    _lmMapEventElapsed(): number;
    /* every game packet (live and replay), after the cipher */
    handleMessage(data: DataView): void;
    /* a parser threw: a RangeError (cut-short packet) is counted and logged, anything else rethrown */
    _lmBadPacket(tag: string, opcode: number, bytes: number, e: unknown): void;
    _lmBadPacketAt?: number;
    _lmND?: LmNetDiag;
    /* reconnect (onClose's private-server backoff; connect keeps it for its own retries) */
    _reconnTimer?: number | null;
    _reconnAttempts?: number;
    _reconnStartTime?: number;
    _reconnStabilityTimer?: number | null;
    _lmReconnWs?: string | null;
    /* the server the retries gave up on (the 'online' listener reopens it) */
    _lmReconnGaveUpWs?: string | null;
    _lmAutoReconnect?: boolean;
    _connOpenTime?: number;
    /* account-domain switch (official agar.io <-> Expanding Land): the logout wait and its target */
    _accountDomainSwitchTimer?: number | null;
    _lmConnFxTimer?: number | null;
    _lmLoginTimer?: number | null;
    _lmAuthSentSeq?: number;
    _resumeAccountDomainSwitchTarget?: string;
    serverToken?: string;
    _lmLastAccountDomain?: 'official' | 'expandingland';
    /* keepalive and connect timers (cleared on close) */
    pingInterval?: number | null;
    garixPingInterval?: number | null;
    sigPingInterval?: number | null;
    _senpaPingInterval?: number | null;
    imsoloHeartbeatInterval?: number | null;
    _deltioHeartbeatInterval?: number | null;
    _deltioConnTimeout?: number | null;
    /* the client version sent to delt.io (a real one: version 0 turns its cipher off) */
    _deltioClientVersion?: number;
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
    /* the last cursor sendPosition sent (server space) and when (Date.now()) */
    _lmLastCursorX?: number;
    _lmLastCursorY?: number;
    _lmLastCursorAt?: number;
    /* the last feed (opcode 21) told to Replay Studio */
    _lmRecFeedAt?: number;
    /* Full Map spectator mode / missing-tile constructor cooldown state (world-session.ts) */
    _lmSpecRetryAt?: number | undefined;
    _lmSpecRetryFailures?: number | undefined;
    _lmFullMapCrowd?: boolean | undefined;
    _lmFullMapMissing(): boolean;
    _lmSpecReconcile(): number | void;
    _lmFullMapCrowdCheck(): void;
    _lmSpecEligible(): boolean;
    _lmSpecSetMode(mode: string): void;
}
