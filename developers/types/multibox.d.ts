/* Multibox players (core/multibox/mb-players.js, mb-camera-hud.js; application in core/app/).
 * A unit is a spect.js connection (player true; window.spects also holds the Full Map tiles and the
 * spectator, the same class): only the members the checked files read are typed, no index signature.
 * Selection (no other writer):
 *  - lmMbPlayers.selectPlayer(target, why) is the one selection operation: the user's kinds
 *    ('roster', 'switch', 'api', 'user') go to application._lmMbFocus (a dead unit chosen respawns
 *    first and takes the focus at its spawn, lmMbPendingUnit); every other why is automatic and
 *    never spawns (lmSetMbUnit). mbSelectPlayer / mbSelectAdjacent are its thin wrappers. Every
 *    focus change goes through it but lmSetMbUnit's own check, lmMbFocusCheck.
 *  - lmSetMbUnit is the only writer of window.multiboxPlayerEnabled (unit number, null: the main);
 *    it sets lmMbPlayers.activeSlot (read-only, a getter over _activeSlot), bumps focusSeq on a
 *    real change and emits 'multiboxSwap'.
 *    It spawns nothing.
 *  - lmMbProfileIdx(p) only reads the profile a player plays (-1: unassigned);
 *    application.ensureMbSlots() is the allocator of application.mbSlots. */
interface LmMbUnit {
    /* true: a multibox player (false: a Full Map tile or the in-game spectator) */
    player: boolean;
    number: ConnectionId;
    slotId: PlayerSlotId;
    /* one per occupancy of the slot (lmMbPlayers.reserve) */
    slotEpoch: number;
    connectionGeneration: ConnectionGeneration;
    socket: WebSocket | null;
    active: boolean;
    /* its lifecycle state, written only by lmMbPlayers.unitTo (Spect._lmUnitSync where its flags change) */
    _lmUnitState?: LmMbUnitState;
    _lmUnitWhy?: string;
    _lmUnitAt?: number;
    /* resetConnectionState: the URL it opened (legendmod.ws), its nick sent (handleSendNick) */
    ws: string | null;
    nick: string | null;
    /* the border is known (opcode 64) */
    mapOffsetFixed: boolean;
    /* Date.now() of its last world update (0: none on this socket) */
    time: number;
    /* Full Map: the tile centre in canonical world coordinates (null: no tile) */
    staticX: number | null;
    staticY: number | null;
    /* its own cells' centre (updatePlayerPosition): undefined until its first own cell */
    playerX: number;
    playerY: number;
    playerSize: number;
    playerMass: number;
    /* the highest playerMass of this socket's life */
    playerScore: number;
    /* the cell ids the server gave it on this socket (a getter / setter of _lmOwnIdList) */
    playerCellIDs: number[];
    /* its lives (spawns), never reset; _lmLifeEnded: the life lmMbUnitLifeEnd recorded */
    _lmLife: number;
    _lmLifeEnded?: number;
    /* lmTimeAlive (history-badges.js): the life's start and end (Date.now(), 0: none) */
    _lmAliveAt?: number;
    _lmAliveEnd?: number;
    /* the split prediction's own ids in spawn order (render-2d-overlays.js markSplitPrediction) */
    _lmSplitOrd?: number[];
    /* the last Limit position direction (0 up, then clockwise in eighths) */
    _lmLineDir?: number;
    /* the opcode 242 anchor of the server clock (lmNativeServerNow), undefined before the first */
    _lmServerClock?: { generation: number; serverMs: number; receivedMono: number; replayMs?: number | null } | null;
    /* the main connection's counter only: undefined on a unit (lmNativeServerNow tells the two apart by it) */
    _connectSeq?: undefined;
    /* the main connection's measured ping: no unit writes one (readers fall back to drawRender.ping) */
    ping?: number | null;
    /* its last leaderboard (opcode 53 / 49: the row of its own player has id 'isPlayer') */
    leaderboard?: LmLbRow[];
    /* one more at each new transform (spect.js: its cells placed again) */
    _lmXfRev?: number;
    /* mb-camera-hud.js: its camera box of its last placed frame (lmMbCameraCollect) and its own-cell
     * count at the last lmPieceSound */
    _lmCamLast?: LmMbBox;
    _lmPrevCells?: number;
    isSocketOpen(): boolean;
    /* the id is one the server gave it on this socket (a Set lookup) */
    _lmOwnsId(id: CellId | number): boolean;
    /* its own cells (_lmAdoptOwn / _lmOwnDrop), the index itself: read only */
    getOwnPlayerCells(): LmCell[];
    _lmOwnDrop(cell: LmCell): boolean;
    /* border known and orientation verified (or a conflicted player) / verified for the reconciliation */
    transformReady(): boolean;
    _lmFeedOk(): boolean;
    _lmWorldStamp(): number;
    _lmFresh(now?: number): boolean;
    _lmCoverageOk(now?: number): boolean;
    /* the server camera on the tile (raw target, default the current one) */
    _lmTileArrived(raw?: number[] | null, now?: number): boolean;
    /* its server view [x0, y0, x1, y1] in the main display space, filled into out (null: unknown) */
    _lmServerViewDisplay(out?: number[], anyAge?: boolean): number[] | null;
    /* ---- what mb-players.js reads and writes (focus, lifecycle state, invariants) ---- */
    /* closed for good (lmMbRemoveUnit); closedByUser: its socket closed on purpose */
    _lmRemoved?: boolean;
    closedByUser: boolean;
    /* the pending reconnect (setTimeout id), null: none */
    reconnectTimer: number | null;
    /* the server's hello came on this socket; integrity / clientKey: the cipher (null: none) */
    connectionOpened: boolean;
    integrity: unknown;
    clientKey: unknown;
    /* Date.now() of the socket's open (0: not open) */
    _openedAt?: number;
    /* a life began once (a dead unit, not one still connecting) */
    _lmSpawnedOnce?: boolean;
    /* the player chose it: take the focus at its spawn / when its place is known (1) or because the
     * player in focus is not alive (2); _lmWantFocusAt: Date.now() of that choice (0: none) */
    _lmFocusOnSpawn?: boolean;
    _lmFocusWait?: number;
    _lmWantFocusAt?: number;
    /* a life on this socket that may take the focus at its spawn */
    openSecond: boolean;
    /* lmMbPlayerEvent: the value its last event of each kind reported */
    _lmEvSeen?: { [type: string]: unknown };
    /* lifecycle flags (core/multibox/README.md "Lifecycle"; spect.js writes them): the generation of a
     * world reset waiting for its decision (0: none) and its Date.now(); dead and idle; the generation
     * a respawn was asked for (-1: before its socket, 0: none); the generations of its first spawn, its
     * automatic respawn and its login popup (-1: none); the automatic respawn timer */
    _lmResetGen?: number;
    _lmResetAt?: number;
    _lmDeadIdle?: boolean;
    _lmIdleReq?: number;
    _lmSpawnGen?: ConnectionGeneration;
    _lmAutoRespGen?: ConnectionGeneration;
    _lmPendGen?: number;
    _lmAutoRespTimer?: number | null;
    /* Date.now() of its last accepted world update (0: none on this socket) */
    _lmWorldAt: number;
    /* its own cells (getOwnPlayerCells gives the same list) */
    _lmOwn?: LmCell[];
    /* a Full Map tile's state (Spect#_lmTileTo, Spect._lmTileTable) */
    _lmTileState?: string;
    /* a respawn of this socket's own went out; the hello allows a spawn; the login popup is bound to it */
    _lmRecovered(): boolean;
    _lmSpawnReady(): boolean;
    _lmPendBound(): boolean;
    /* its life ends (removePlayer: why 'removed'), the socket closes (closeConnection) */
    terminate(why?: string): void;
    closeConnection(): void;
    /* its look again from the profile its slot plays now (lmMbProfileLooksAgain) */
    _lmRefreshProfileSkin(): void;
}
/* spect.js (not checked): the grace of a unit's world reset; a tile's updates are stale after this */
declare var LM_MB_RESET_MS: number;
declare var LM_TILE_STALE_MS: number;
/* the registry as mb-players.js fills it: its read-only members are set there once */
type LmMbPlayersOwn = { -readonly [K in keyof LmMbPlayers]: LmMbPlayers[K] };
/* lmMbPlayers.selectPlayer why: the user's choice (may respawn a dead unit) or an automatic change (never spawns) */
type LmMbSelectWhy = 'roster' | 'switch' | 'api' | 'user' | 'death' | 'lost' | 'disconnect' | 'removed' | 'later' | 'stop' | 'session' | 'play' | 'practice' | 'chosen' | string;
/* the registry itself (the object literal of mb-players.js) */
interface LmMbPlayersCore {
    readonly _lm: 1;
    /* index = slot (0 and 1 unused: P1 is window.legendmod) */
    readonly slots: (LmMbUnit | null)[];
    /* the epoch a slot is held with while its unit is made (addBox), else 0 */
    readonly reserved: number[];
    readonly bySource: Map<number, LmMbUnit>;
    /* the units in slot order; changes only in attach / release / releaseAll */
    readonly ordered: LmMbUnit[];
    /* the slot of the player you control: a getter over _activeSlot, which only lmSetMbUnit writes */
    readonly activeSlot: PlayerSlotId;
    _activeSlot: PlayerSlotId;
    /* one more at each change of the player you control (lmSetMbUnit) */
    focusSeq: number;
    /* the slot whose unit logs in with the other provider's account, 0: none */
    tokenSlot: number;
    revision: number;
    /* the last slotEpoch given (reserve); true while addBox makes a unit (reserve then gives none) */
    _epoch: number;
    _busy: boolean;
    /* ordered and revision made again from slots (attach / release / releaseAll) */
    _rebuild(): void;
    get(slot: number): LmConnection | LmMbUnit | null;
    getBySource(n: number): LmMbUnit | null;
    isCurrent(sp: LmMbUnit | null | undefined): boolean;
    /* P1 and every slot taken or held */
    count(): number;
    reserve(): { slotId: PlayerSlotId; slotEpoch: number } | null;
    attach(sp: LmMbUnit): boolean;
    release(slot: number, epoch: number): boolean;
    releaseAll(): LmMbUnit[];
}
/* with the lifecycle and selection members mb-players.js adds to it at load */
interface LmMbPlayers extends LmMbPlayersCore {
    /* the player lifecycle (core/multibox/README.md "Lifecycle"): the derived state of P1 / a unit /
     * a spectator, read from the flags (writes nothing) */
    readonly ST: Readonly<Record<LmMbUnitStateName, LmMbUnitState>>;
    readonly stateNames: LmMbUnitStateName[];
    unitState(p: LmConnection | LmMbUnit | null | undefined, now?: number): LmMbUnitState;
    stateName(p: LmConnection | LmMbUnit | null | undefined): LmMbUnitStateName;
    /* the transition table [from, why, to] (-1: any state) of the writer unitTo */
    readonly unitTable: ReadonlyArray<[LmMbUnitState | -1, string, LmMbUnitState]>;
    unitStepOk(from: LmMbUnitState, why: string, to: LmMbUnitState): boolean;
    /* the one writer of a unit's _lmUnitState: a step not in unitTable is counted (illegalSteps,
     * lmCounters 'mbIllegalUnitStep', illegalLast) and applied; true when it changed */
    unitTo(u: LmMbUnit, next: LmMbUnitState, why: string): boolean;
    /* unitTo with the state the unit's flags give now (spect.js Spect._lmUnitSync) */
    unitSync(u: LmMbUnit, why: string): boolean;
    /* units in spects whose written state is not the derived one (0: none) */
    stateDrift(): number;
    illegalSteps: number;
    illegalLast?: string;
    /* the one selection operation: target a slot id (1 = P1), a player or null (P1) */
    selectPlayer(target: number | LmConnection | LmMbUnit | null, why?: LmMbSelectWhy): boolean;
    /* the why of the last selection and how many there were */
    selectWhy: string;
    selectCount: number;
    /* the forbidden combinations now (0: none); per kind in invCounts (index: invNames), the first in invFirst / invUnit */
    checkInvariants(now?: number): number;
    readonly invNames: string[];
    readonly invCounts: number[];
    invFirst: number;
    invUnit: number;
    /* developer use, off by default: checkInvariants and stateDrift every ms (0 stops), lmCounters 'mbInvariantViolations' */
    watchInvariants(ms: number): boolean;
}
/* 0 NONE .. 14 STALLED, in the order of lmMbPlayers.stateNames */
type LmMbUnitState = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
type LmMbUnitStateName = 'NONE' | 'CONNECTING' | 'HANDSHAKE' | 'LOGIN_WAIT' | 'LOBBY' | 'SPAWN_REQUESTED' | 'ALIVE' | 'RESET_WAIT' |
    'DEAD_IDLE' | 'RESPAWN_REQUESTED' | 'RECONNECTING' | 'FAILED' | 'REMOVED' | 'OBSERVING' | 'STALLED';
/* lmActiveUnit(true): the player actions go to, with the facts bound at a press */
interface LmActiveUnitLite {
    target: LmConnection | LmMbUnit | null;
    transport: 'lm' | 'spect' | 'none';
    slotId: PlayerSlotId | 0;
    sourceId: number;
    sock: WebSocket | null;
    gen: number;
    life: unknown;
    lifeGen: number;
    alive: boolean;
    focus?: number;
}
/* lmActiveUnit(): one object per client, filled again on each call; null: nothing of the main plays */
interface LmActiveUnit {
    index: 0 | 1;
    number: number;
    slotId: PlayerSlotId;
    sourceId: number;
    playing: boolean;
    /* own cells (cell-model.js objects, not typed yet) */
    cells: any[];
    mass: number;
    minMass: number;
    maxMass: number;
    refMass: number;
}
/* the multibox part of window.application (core/app/app-core.js, app-menu.js) */
interface LmApplicationMultibox {
    /* slot - 1 -> profile index (P1 index 0); null: none; written by ensureMbSlots */
    mbSlots: (ProfileId | null)[];
    selectedProfile: ProfileId;
    selectedOldProfile: ProfileId;
    ensureMbSlots(): void;
    /* false: sp is no unit of ours (removed, a spectator) */
    _lmMbFocus(sp: LmMbUnit | null): boolean;
}
/* lmMbPlayers, lmSetMbUnit, lmMbFocusCheck, lmMbAlive, lmMbUnitValid, lmMbSlotOf, lmMbProfileIdx,
 * getActiveSpect, lmMbMainHeld, spects ...: mb-players.js (checked), typed by its JSDoc */
/* lmActiveUnit: mb-camera-hud.js (checked), typed by its JSDoc */
/* mb-food-dedup.js (not checked): a unit's world updates stopped for more than LM_MB_STALL_MS; the
 * cell's connection feeds this frame (_lmMbFeed) */
declare function _lmMbStalled(sp: LmMbUnit | LmConnection, now: number): boolean;
declare function _lmMbFeeds(c: LmCell): boolean;
/* a leaderboard row (opcode 53 / 49): the nick shown and its id ('isPlayer': this connection's player) */
interface LmLbRow { nick: string; id: number | string; }
