/* respawn authorization provenance: selection-origin cancels on superseding user selection */
type LmRespawnOrigin = 'explicit' | 'selection' | 'automatic';
interface LmRespawnAuthorization {
    origin: LmRespawnOrigin;
    selectionSeq?: number;
    slotEpoch: number;
    connectionGeneration: number;
    life: number;
}
/* #253 ROOT-A02-06: one life of a unit (Spect#_lmLifeMark): its socket, connection generation, slot
 * occupancy and life; Spect#_lmOwnsLife(mark) checks it still holds after a synchronous callback */
interface LmUnitLifeMark {
    sock: Spect['socket'];
    gen: Spect['connectionGeneration'];
    epoch: Spect['slotEpoch'];
    life: Spect['_lmLife'];
    slot: Spect['slotId'];
}
/* engine/spect.js (checked): the records of the secondary connections (multibox units, Full Map
 * tiles, the in-game spectator: the class Spect, whose members other files use are in multibox.d.ts
 * `interface Spect`). Its functions, constants and the class are typed by its own JSDoc. */

/* new Spect(options): a player in a slot (addBox), a Full Map tile (addFullSpectator: its centre
 * in canonical world coordinates and its index in the plan) or the in-game spectator (none) */
interface LmSpectOptions {
    player?: boolean;
    slotId?: PlayerSlotId | 0;
    slotEpoch?: number;
    staticX?: number;
    staticY?: number;
    tile?: number;
}
/* a follow view (addFollowSpectator, #137 gap 2): the player it follows (LM._lmFollowSync key: 'p1'
 * or a unit's slot:epoch) and its place in that player's group (0..3) */
interface LmFollowView { key: string; idx: number; }
/* LM._lmFollowSync: per followed player, its last centre (world) and when it was last seen alive */
interface LmFollowSeen { x: number; y: number; at: number; }
/* lmFullMapPlan: one view of the grid (its centre in canonical world coordinates) and the plan */
interface LmFullMapTile { index: number; col: number; row: number; x: number; y: number; }
interface LmFullMapPlan {
    cols: number; rows: number; viewW: number; viewH: number; stepX: number; stepY: number;
    seamX: number; seamY: number; marginX: number; marginY: number;
    mapW?: number; mapH?: number;
    tiles: LmFullMapTile[];
}
/* a spectator's state (Spect#_lmTileTo; 'none' before the first one) and a pattern of the table
 * Spect._lmTileTable ('*': any state, '~': any not stopped) */
type LmTileState = 'none' | 'connecting' | 'stalled' | 'calibrating' | 'moving' | 'live' | 'failed' | 'refused' | 'captcha';
type LmTileRow = [LmTileState | '*' | '~', string, LmTileState | '~'];
/* window.lmFullMapHealth(): the tiles counted per state and per test, one record per tile */
interface LmFullMapTileHealth {
    tile: number; number: ConnectionId; state: LmTileState; reason: string; connected: boolean; calibrated: boolean;
    covers: boolean; contributes: boolean | null; camAge: number; worldAge: number; worldWait: number;
    lossReason?: string; lossDurationMs?: number; losses?: number;
    ghostSkewMs?: number | null; ghostJitterMs?: number | null; ghostReady?: boolean;
}
interface LmFullMapGroupHealth {
    age: number; eligible: number; silent: number; stalled: number; mainSilent: boolean; gap: boolean;
    correlated: boolean; delayMs: number; holdMs: number;
}
type LmFullMapStateCounts = { [K in Exclude<LmTileState, 'none'>]: number };
interface LmFullMapHealth extends LmFullMapStateCounts {
    planned: number; connected: number; calibrated: number; covering: number; contributing: number | null;
    missing: number; crowd: boolean; brPending?: boolean; reason: string; perTile: LmFullMapTileHealth[]; group?: LmFullMapGroupHealth;
}
/* Spect._lmTileGroup: the Full Map group health of the last tick round and its scope (_lmTileGroupScope) */
interface LmTileGroup {
    ws: string; seq: number; grid: number; at: number; eligible: number; silent: number; stalled: number;
    mainSilent: boolean; gap: boolean; correlated: boolean; since: number; holdAt: number; renewAt: number;
}
/* Spect._lmTQ, the Full Map tile queue: 5 slots per message in q (the unit, its socket, the socket
 * generation, the message event, performance.now() when queued; the unit, socket and event slots
 * are null once handled), the MessageChannel ports and the counters for the debug console; bytes /
 * peakBytes: the queued events' data.byteLength now and at most (Spect._lmTQSize, T1-B005B) */
type LmTileQSlot = Spect | WebSocket | MessageEvent | number | null;
interface LmTileQueue {
    q: LmTileQSlot[]; head: number; port: MessagePort | null; rx: MessagePort | null; posted: boolean;
    n: number; slices: number; late: number; dropped: number; shed: number; renewed: number; shedAt: number; lagMax: number;
    bytes: number; peakBytes: number;
}
/* the transform of a connection as a snapshot (Spect#_lmXf; lmXfFwd / lmXfInv): ok the border is
 * fixed, same the main frame, centre c, sign s, residual d and scale k per axis, the main centre m
 * and scale mk */
interface LmSpectXf {
    ok: boolean; same: boolean;
    cx: number; cy: number; sx: number; sy: number; dx: number; dy: number; kx: number; ky: number;
    mx: number; my: number; mkx: number; mky: number;
}
/* a top player (opcode 69) in world coordinates, for the orientation (lmGhostOrientationCounts) */
interface LmOriPoint { x: number; y: number; mass: number; }
/* a top player of a connection's opcode 69 list (Spect#ghostCells: its raw position) */
interface LmSpectGhost { x: number; y: number; size: number; mass: number; }
/* a food anchor: one pellet as one connection saw it (Spect#_lmAnchorPush, lmAnchorLive) */
interface LmFoodAnchor {
    sourceId: ConnectionId; generation: ConnectionGeneration; rawId: number | null | undefined;
    rawX: number; rawY: number; size: number; observedAt: number; alive: boolean; cell: LmCell | null; voted: boolean;
}
/* the food anchors' spatial index (lmAnchorGrid): flat arrays per record, a the anchor and u the
 * connection (another connection's pellet), f the main food cell; the typed arrays are made and
 * grown by lmAnchorGrow */
interface LmAnchorGrid {
    n: number; cap: number; q: number; head: Int32Array; pick: Int32Array;
    a: (LmFoodAnchor | null)[]; u: (Spect | null)[]; f: (LmCell | null)[];
    x: Float64Array; y: Float64Array; size: Float64Array; gen: Float64Array;
    next: Int32Array; gx: Int32Array; gy: Int32Array; src: Int32Array; ent: Int32Array; entNext: Int32Array;
    claimQ: Int32Array; claimN: Int32Array;
}
/* lmAnchorGrow: the names of the Float64Array and the Int32Array fields */
type LmAnchorGridF = 'x' | 'y' | 'size' | 'gen';
type LmAnchorGridI = 'next' | 'gx' | 'gy' | 'src' | 'ent' | 'entNext' | 'claimQ' | 'claimN';
/* the reference food of every connection's check (_lmFoodRef, lmFoodReference): built at t from the
 * transforms in sig (sigN numbers; cur: the scratch of the next signature) */
interface LmFoodRef { t: number; grid: LmAnchorGrid | null; sig: number[]; sigN: number; cur: number[]; }
/* as lmFoodReference returns it: built */
interface LmFoodRefBuilt extends LmFoodRef { grid: LmAnchorGrid; }
/* an observed pellet in world coordinates (Spect#_lmCalStats) and its residual against the
 * reference: [dx, dy, index of the observation] */
interface LmAnchorObs { x: number; y: number; size: number; }
type LmAnchorResidual = [number, number, number];
/* lmRobustOffset: the median residual, its inliers and their p95, the second cluster (alt) */
interface LmRobustOffset { n: number; inl: number; mx: number; my: number; p95: number; p95All: number; alt: number; }
/* Spect#_lmCalStats: the same with its residuals */
interface LmCalStats extends LmRobustOffset { res: LmAnchorResidual[]; }
/* a pending d check of Spect#_lmCalibrate (paired only under the same transform and main frame) */
interface LmCalibSnap { x: number; y: number; n: number; vonly: boolean; rev: number; m0: number; m1: number; k0: number; k1: number; }
/* a 102 read while compressed: the unit's life then and whether it lived (Spect#_lm102) */
interface LmSpect102At { life: number; active: boolean; }
/* lmMbLoginReq: the owner of a multibox login popup (ogario.v4.master.js keeps it) */
/* purpose 'multi': a unit waits for it (unit); 'save': Settings > MultiBox "Add account" (unit null,
 * the answer only saved to the account list, spect/mb-login.js lmMbAccAdd) */
interface LmMbLoginReq { unit: Spect | null; id: number | undefined; provider: string; purpose: 'multi' | 'save'; want?: string; onChoice?: () => boolean; }
/* spect/mb-login.js: a saved multibox account (localStorage 'lmMbAccounts': id, provider, name, email,
 * token, exp, used, by); unit / busy / waiters / failAt live in memory only */
interface LmMbAccount {
    id: string;
    provider: 'google' | 'facebook';
    name: string;
    email: string;
    token: string;
    exp: number;
    used: number;
    /* the unit that used it last ('P2' ... ; '' not known), shown in the list */
    by: string;
    unit?: Spect | null;
    busy?: boolean;
    waiters?: Array<(ok: boolean) => void>;
    failAt?: number;
    /* the saved token's revision (lmMbAccSave counts it; a refresh started before a newer one saves nothing) */
    rev?: number;
    /* queued for a unit's login (lmMbAccRefresh unitWaits): before the background refreshes */
    unitWaits?: boolean;
}
/* #240: how a profile's Multibox player logs in (spect/mb-login.js, localStorage lmMbProfileAcc; none
 * stored: Automatic): Guest, or one saved account by its id (never a token) */
type LmMbProfAcc = { k: 'guest' } | { k: 'acc'; id: string };
/* #240 review PACC-R08: the step of the stored bindings before a whole foreign profile list is stored
 * (lmMbPaccForeignText): none ({}), or the key, its text now (for the writer's rollback) and the text to
 * store (null: removed) */
type LmMbPaccListStep = { key?: undefined } | { key: string; prev: string; next: string | null };
interface Window {
    /* spect/mb-login.js (absent on a page without Multibox accounts); app-menu.js importSettings and
     * settings-io.js applyPulledSync call it before they store a whole foreign profile list */
    lmMbPaccForeignText?: (beforeLen: number, afterLen: number, hiddenSame: boolean) => LmMbPaccListStep | null;
    /* #240 review PACC-R08 / R12: app-profiles.js _lmSkinCollectionsToProfiles (this device's own rewrite) */
    lmMbPaccLocalStep?: (total: number) => LmMbPaccLocal | null;
    /** Apply the selected P1 profile at a safe login boundary; true means Play must wait. */
    lmMbPaccMainApply?: (fromPlay?: boolean) => boolean;
    lmMbPaccMainChanging?: () => boolean;
    lmMbPaccMainRefused?: () => boolean;
    lmMbPaccMainRetiringId?: () => string;
    lmMbPaccMainSavedId?: () => string;
    lmMbPaccMainState?: () => 'connecting' | 'reauth' | null;
    lmMbPaccMainRemoved?: (id: string) => void;
    lmMbPaccMainMode?: () => 'auto' | 'guest';
    lmMbPaccRealm?: () => 'agario' | 'expandingland' | 'deltio' | 'none';
    lmMbPaccRealmLeave?: () => void;
    lmMbPaccMainSet?: (mode: 'auto' | 'guest') => boolean;
    lmMbPaccMainReset?: () => void;
    lmMbAccSessionState?: (a: LmMbAccount | null, unit?: Spect | null) => 'confirmed' | 'connecting' | 'failed' | 'inactive';
}
/* #240 review 7707592464 PACC-R08 / R12: the bindings for this device's own rewrite of its profile list
 * (lmMbPaccLocalStep): the places bound (left as they are), the write committed with the profile lists
 * (step(added): null none) and the read again after the commit (done) */
interface LmMbPaccLocal {
    bound: number[];
    step(added: number): LmProfileWrite | null;
    done(): void;
}
/* #240: what the account badge, its menu and the Profiles tab show for a profile (lmMbPaccView):
 * the binding, the assigned slot on Agar.io (0 none; native realms retain their live-slot view),
 * the account (the one it plays with, or
 * the one given), its provider ('' none or unknown), the login state (signedIn only when the game
 * server confirmed it on that socket), a choice that waits for the next login, and the unit.
 * #240 review PACC-R01: acc / provider identify the account sent on the current socket, when known in
 * the bank, never the one chosen; want / wantId / wantProvider are the account chosen (null /
 * '' for Automatic and Guest); held the reason a player waits for the user's choice (lmMbPaccHold:
 * missing, inUse, reauth, send; '' none) */
interface LmMbProfAccView {
    policy: 'auto' | 'guest' | 'acc';
    acc: LmMbAccount | null;
    slot: number;
    provider: '' | 'google' | 'facebook' | 'discord';
    state: 'inactive' | 'connecting' | 'signedIn' | 'guest' | 'reauth' | 'missing' | 'held';
    pending: boolean;
    unit: Spect | null;
    want: LmMbAccount | null;
    wantId: string;
    wantProvider: '' | 'google' | 'facebook';
    held: string;
    /* #240 review PACC-R09: the server confirmed a login on the player's socket, but its account is not in this
     * device's list (removed from the bank while it plays): a connection, not a verified account (never green) */
    anon: boolean;
}
/* spect.js getTheOppositeSocialToken clicks the Google login button of the page (play.html)
 * without a test: the button is assumed there (master-oauth.js tests it) */
interface Document { getElementById(elementId: 'gplusLogin'): HTMLElement; }
/* the core's indexed-list helpers (window.lmCellIdx of ogario.v4.js, or spect.js's plain ones) */
interface LmSpectIdx {
    push(a: LmCell[], c: LmCell, slot?: string): void;
    of(a: LmCell[], c: LmCell, slot?: string): number;
    remove(a: LmCell[], c: LmCell, slot?: string): boolean;
    filter(a: LmCell[], p: unknown, keep: (c: LmCell) => unknown): LmCell[];
}
/* the orientation of a connection against the main one (Spect#_lmOriSet) */
type LmSpectOri = 'WAITING_BORDER' | 'PROVISIONAL' | 'VERIFIED' | 'CONFLICTED';
/* diagnostic stage of an Expanding Land secondary connection (Spect#_lmElStartupStage) */
type LmElStartupStage =
    | 'socket-not-open'
    | 'handshake-not-ready'
    | 'no-valid-border'
    | 'spawn-not-sent'
    | 'waiting-owned-id'
    | 'waiting-owned-record'
    | 'alive-unplaced'
    | 'alive'
    | 'dead-idle';
/* The members spect.js keeps on a connection that are set outside its constructor (most by
 * resetConnectionState, which the constructor runs, the others where they are first needed) and
 * that no other file reads: declared here once, since a member a class method assigns is otherwise
 * possibly undefined at every read. The ones other files use are in multibox.d.ts / app-core.d.ts.
 * A number that is undefined before its first value (a camera, an aim) is read only after that
 * value (a stamp or Number.isFinite checked first), as playerX / playerY. */
interface Spect {
    /* delt.io (core/protocols/deltio.ts): this unit socket's Delta codec state (null: another family) */
    _lmDl?: LmDeltioLink | null;
    /* resetConnectionState: the spare pellets (the world index the raw id index was checked against is
     * the observation index owner's, lmObsIndex.rawFor) */
    _lmFoodPool: LmCell[];
    /* the token went out on this socket; the server answered its login (102 type 11); its hello (242) */
    accessTokenSent: boolean;
    /* the token sendAccessToken sent on this socket ('' none): the one a refusal (_lm102 type 20) drops */
    _lmSentToken: string;
    _lmLoginAnswered: boolean;
    /* the server's hello (242) on this socket (_lmSpawnReady), socket-scoped EL classification,
     * beacon reply tracking, bounded spawn refusal notice, and startup deadline timer */
    _lmHello: boolean;
    _lmServerType: 'expandingland' | null;
    _lmElBeacon: boolean;
    _lmElSpawnNotice: { kind: 'capacity' | 'entity-pool'; at: number } | null;
    /* this unit's own Expanding Land decay stats (its opcode 203 while it lives) and when they were
     * last read (Date.now(); 0: none on this socket or life) */
    _lmElDecay: LmElDecayInfo;
    _lmElDecayAt: number;
    _lmElStartupTimer: number | null;
    /* the cipher: the protocol key (opcode 241), the versions of the handshake (onopen) */
    protocolKey: number | null;
    clientVersion: number | null;
    protocolVersion: number;
    /* the border: -C per axis (opcode 64, setMapOffset), the map box and size, a border kept until
     * the main one is known; when it was fixed */
    mapOffsetX: number;
    mapOffsetY: number;
    mapMinX: number;
    mapMinY: number;
    mapMaxX: number;
    mapMaxY: number;
    mapSize: number;
    _lmPendingBorder: number[] | null;
    /* performance.now() the border was fixed (#125 NET-10: the clock of the Full Map stamps) */
    _lmOffsetFixedAt: number;
    /* the last border packet's sides (opcode 64) */
    viewMinX?: number;
    viewMinY?: number;
    viewMaxX?: number;
    viewMaxY?: number;
    /* the transform: the main frame itself (Expanding Land), scale k and residual d per axis; d
     * verified on shared food (the orientation: _lmOri) */
    _lmSameFrame: boolean;
    _lmKX: number;
    _lmKY: number;
    fix3x: number;
    fix3y: number;
    foodCalibrated: boolean;
    _lmOri: LmSpectOri;
    _lmOriStreakC: number;
    _lmOriStreakN: number;
    _lmOriVerifiedC: number;
    _lmOriConflictAt: number;
    /* the top players (opcode 69, raw), when they came, the last pair of lists compared [main, own]
     * (null: none) and the last vote's time; the counts of the last top-player / food vote */
    ghostCells: LmSpectGhost[];
    _lmGhostTime: number;
    _lmGhostPair: number[] | null;
    _lmGhostVoteT: number;
    _lmGhostCounts?: number[];
    _lmGhostSkew?: { skewEma: number; jitterEma: number; samples: number; ready: boolean; lastMainAt: number; lastRxAt: number } | null;
    _lmFoodCounts?: number[];
    /* the world update of the last own-cell vote; the first own cell of a spawn waiting for the place */
    _lmOwnVoteW: number;
    _lmSpawnSeenAt: number;
    /* food anchors (the ring and its next slot), the d checks and their scratch lists */
    _lmAnchors: LmFoodAnchor[];
    _lmAnchorNext: number;
    _lmCalibAt: number;
    _lmCalibSnaps: LmCalibSnap[];
    _lmCalRaw?: LmFoodAnchor[];
    _lmCalFresh?: LmFoodAnchor[];
    _lmCalPool?: LmAnchorObs[];
    _lmCalObs?: LmAnchorObs[];
    /* the server camera (opcode 17, raw) and its scale; performance.now() it came (0: none on this
     * socket; #125 NET-10: _lmWorldAt, _lmGhostTime, _lmMsgRx, _lmWorldApplyAt, _openedAt,
     * _lmStallAt, _lmTileSentAt, _lmTileChangedAt and _lmOffsetFixedAt are on that clock too) */
    viewX: number;
    viewY: number;
    scale: number;
    _lmCamAt: number;
    _lmCamPrevX: number;
    _lmCamPrevY: number;
    _lmCamMoveAt: number;
    /* the target the server has (sendPosition; null: none): its int32 values, key and time */
    targetX: number | null;
    targetY: number | null;
    _lmPosAt: number;
    _lmPosX?: number;
    _lmPosY?: number;
    _lmPosK?: number | null;
    /* the socket, connection and life that target went out on (a held aim acts only on its own, #253 MB-A01) */
    _lmPosSock?: WebSocket | null;
    _lmPosGen?: ConnectionGeneration;
    _lmPosLife?: number;
    /* "Keep moving": the offset of its last aim in world units (undefined until one went out) */
    distX: number;
    distY: number;
    /* the life of the centre playerX / playerY (calculatePlayerMassAndPosition) */
    _lmCentreLife?: number;
    /* the colour its own cells show (_lmAdoptOwn) */
    playerColor?: string;
    /* the nick its last spawn request went out with (sendNick; read for its own leaderboard row) */
    playerNick: string;
    /* its leaderboard: friends, its own rank (0: none) */
    friends: number;
    playerPosition?: number;
    /* the run of rejected world updates on this socket (_lmBadWorldUpdate) and their total */
    _lmBadRun: number;
    _lmBadUpdates?: number;
    /* #119: 1 once the eats of the world update being applied are (_lmWuFaultDrops reads it) */
    _lmWuStep?: number;
    /* GQ-R02: when its last world update was applied; the receive time of the queued message being
     * handled (0: none); its queued count and bytes while Spect._lmTQShed counts (set there first) */
    _lmWorldApplyAt: number;
    _lmMsgRx: number;
    /* #233: its own world-update arrival gaps (legendmod._lmWuGapStep, proto-arena.js) */
    _lmWuGap?: LmWuGap | undefined;
    _lmTQN: number;
    _lmTQB: number;
    /* the receive time of its newest message put in the tile queue, with that socket and its
     * generation (Spect#_lmTQWaiting) */
    _lmTQRx?: number;
    _lmTQRxSock?: unknown;
    _lmTQRxGen?: ConnectionGeneration;
    /* the packets it could not read, the last warning, the faults logged (_lmDecodeError) */
    _lmDecodeErrors?: number;
    _lmDecodeWarnAt?: number;
    _lmFaultsSeen?: Set<string>;
    /* socket state: the slow start toast told, the server clock (242), the connect time, an own
     * cell eaten in the last update, a spawn seen (opcode 32) */
    openFirst: boolean;
    annoucementTold: boolean;
    serverTime?: number;
    serverTimeDiff?: number;
    timeStarted: number;
    removePlayerCell?: boolean;
    _lmHasSpawned?: boolean;
    /* the login popup it waits for (_lmPendLogin): its id, provider, slot epoch; the 60 s timer;
     * the next hello plays as guest (a refused token) */
    _lmPendId?: number;
    _lmPendProv?: string | null;
    _lmPendEpoch?: number;
    _multiPendingTimer?: number | null;
    _lmGuestNext?: boolean;
    /* saved multibox accounts (spect/mb-login.js): the socket generation whose saved-account login
     * (a silent refresh) runs, and the one that skips the saved accounts (their refresh failed) */
    _lmAccGen?: number;
    _lmAccSkip?: number;
    /* the login request (_lmPendId) that waits for the click signing its saved Google account in again
     * (spect/mb-login.js lmMbAccAskClick: agar.io's gapi.auth2 page has no silent refresh) */
    _lmAccClick?: number;
    /* #240: the socket whose login refreshes the account its profile names (spect/mb-login.js lmMbPaccLogin) */
    _lmPaccGen?: number;
    /* #240 review PACC-R02: the socket held unspawned because its profile's account cannot be used, and
     * why ('missing:g:..'; said once per reason and account) (spect/mb-login.js lmMbPaccHold) */
    _lmPaccHold?: number;
    _lmPaccHoldWhy?: string;
    /* #240 review PACC-R13: the saved account whose token this unit sent, and on which connection
     * (spect/mb-login.js lmMbAccUsedBy; the view names it only on that connection) */
    _lmAccId?: string;
    _lmAccIdGen?: number;
    /* the login request (_lmPendId) whose popup only the click on its notice opens (spect/mb-login.js
     * lmMbLoginClickWait: no user activation for a popup, or the saved Google account above) */
    _lmLoginClick?: number;
    /* spawns: the last request (Date.now()), the life its recovery is for (undefined: none), the
     * kind of the armed timer ('manual' / 'auto', '': none), and selection provenance */
    _lmLastSpawnReq?: number;
    _lmAutoRespFor?: number | undefined;
    _lmRespKind?: string;
    _lmRespAuth?: LmRespawnAuthorization | null;
    _lmPendingSelAuth?: LmRespawnAuthorization | null;
    /* MB-H2: the free spectate the in-game spectator wants (sendFreeSpectate; sendSpectate sends it again
     * on its next socket), undefined before the first switch */
    _lmWantFree?: boolean | undefined;
    /* reconnects in a row (onclose's backoff) */
    _reconnectAttempts?: number;
    /* the spectator state's last step (_lmTileTo) and its reason; the 114 timer; the tile sender
     * (startStaticPositionController: the last raw target sent, NaN before one, when, when it
     * changed, whether the camera sat on it then) and the stall start (_lmTileTick) */
    _lmTileWhy?: string;
    _lmTileAt?: number;
    _lmTileReason?: string;
    _lmRefuseTimer?: number | null;
    _lmTileSentX: number;
    _lmTileSentY: number;
    _lmTileSentAt: number;
    _lmTileChangedAt?: number;
    _lmTileSentOn?: boolean;
    _lmStallAt?: number;
    _lmUnfreshAt?: number;
    _lmCovWas?: boolean;
    _lmCovLostAt?: number;
    _lmCovLossReason?: string;
    _lmLastLossDurationMs?: number;
    _lmCovLosses?: number;
    _lmRawOut?: number[];
    /* the own ids (the playerCellIDs setter: the list and its lookup) */
    _lmOwnIdList: number[];
    _lmOwnIds: Set<number>;
    /* compressed 102s being inflated for the protocol inventory (at most 4; undefined before the
     * first, read as `| 0`) */
    _lm102Audits: number;
    /* a unit's compressed 102s in the shared inflate queue (at most LM_SPECT_INFLATE_MAX; undefined
     * before the first, read as `| 0`) */
    _lm102Inflates: number;
    /* #141 item 14: this unit's account economy from its own 102 answers (lmEconomyRead), read only */
    _lmEconomy?: LmUnitEconomy | null;
    /* #236: its one economy step timer (economy-handlers.js lmUnitEcoSchedule): the timer, when it fires
     * (Date.now() ms) and the connection generation it was armed for */
    _lmEcoTimer?: number;
    _lmEcoAt?: number;
    _lmEcoGen?: number;
    /* the members spect/unit-transform.js merges into Spect.prototype (ARCH-A11): orientation,
     * calibration and the raw / world transform
     */
    transformReady(): boolean;
    _lmFeedOk(): boolean;
    _lmOriSet(state: 'WAITING_BORDER' | 'PROVISIONAL' | 'VERIFIED' | 'CONFLICTED'): void;
    _lmFocusWithOwnCells(): void;
    _lmReadyFocusDue(): boolean;
    _lmScheduleReadyFocus(): void;
    _lmOriIndex(): number;
    _lmOriVote(c: number, why: string): void;
    _lmOwnCellVote(m: number): void;
    detectOrientation(): void;
    setOrientation(fixX: number, fixY: number): void;
    _lmXf(): LmSpectXf;
    _lmApplyTransform(sx: number, sy: number, dx: number, dy: number): void;
    _lmReproject(oldT: LmSpectXf): void;
    _lmForEachUnitCell(fn: (cell: LmCell) => void): void;
    rawToWorldX(x: number): number;
    rawToWorldY(y: number): number;
    worldToRawX(x: number): number;
    worldToRawY(y: number): number;
    mainToRawX(x: number): number;
    mainToRawY(y: number): number;
    rawToMainX(x: number): number;
    rawToMainY(y: number): number;
    getX(x: number): number;
    getY(y: number): number;
    convertX(x: number): number;
    convertY(y: number): number;
    _lmAnchorPush(rawX: number, rawY: number, size: number, now: number, cell?: LmCell | null): LmFoodAnchor | undefined;
    _lmCalibrate(now: number): void;
    _lmCalStats(ref: LmFoodRefBuilt, anchors: LmFoodAnchor[], c: number, needD?: boolean): LmCalStats;
    _lmServerViewWorld(out?: number[], anyAge?: boolean): number[] | null;
    _lmAcceptBorder(l: number, t: number, r: number, b: number): boolean;
    _lmSetElBorder(left: number, top: number, right: number, bottom: number): void;
    setMapOffset(left: number, top: number, right: number, bottom: number): void;
    /* the members spect/unit-own.js merges into Spect.prototype (ARCH-A11): the own-cell bookkeeping */
    getOwnPlayerCells(): LmCell[];
    _lmOwnsId(id: CellId | number): boolean;
    _lmOwnAdd(id: CellId): void;
    _lmOwnForget(id: CellId): void;
    _lmRefreshProfileSkin(): void;
    _lmAdoptOwn(cell: LmCell | null | undefined): boolean;
    _lmOwnDrop(cell: LmCell): boolean;
    _lmOwnClear(keepWorld?: boolean): void;
    _lmClearOwnFlags(cell: LmCell): void;
    _lmIdsFor(): Map<number, LmCell> | null;
    _lmCellOf(ids: Map<number, LmCell> | null, rawId: number, id: CellId): LmCell | null;
    _lmFoodRelease(cell: LmCell): void;
    newID(id: number): CellId;
    calculatePlayerMassAndPosition(ownCells?: LmCell[]): void;
    recalculatePlayerMass(ownCells?: LmCell[]): void;
    /* the members spect/unit-socket.js merges into Spect.prototype (ARCH-A12): the socket lifecycle, the buffers and the client key */
    clearAsyncState(): void;
    sendPing(): void;
    resetConnectionState(): void;
    connect(): void;
    onopen(): void;
    onmessage(message: MessageEvent | DataView): void;
    _lmDecodeError(e: unknown): void;
    onerror(socket: WebSocket, generation: ConnectionGeneration): void;
    onclose(socket: WebSocket | null, generation: ConnectionGeneration): void;
    /* #264 DCE-13: the last close event of this socket (read and cleared by onclose) and the reconnect episode the
     * give-up's diagnostic code describes (_lmRcNote per close, _lmRcEvidence at the give-up) */
    _lmCloseEv?: { code: number; clean: boolean } | null | undefined;
    _lmRcEp?: { t0: number; nRefused: number; nNoOpen: number; nOpen: number; nWorld: number; lastWorld: number; close: string; clean: string; phase: string; trail: string[]; diagEp?: number | undefined; closeCode?: number | undefined; hadErr?: boolean | undefined; errorAt?: number | undefined; openedAt?: number | undefined; lastRxOp?: number | undefined; lastTxOp?: number | undefined; pver?: number | undefined; clientVer?: number | undefined; tx254?: boolean | undefined; tx255?: boolean | undefined; rx241?: boolean | undefined; keyReady?: boolean | undefined; server?: string | undefined; gameMode?: string | undefined; endpointKind?: string | undefined } | undefined;
    _lmLastRxOp?: number | undefined;
    _lmLastTxOp?: number | undefined;
    _lmRcNote(phase: string, worldAt: number, close: { code: number; clean: boolean } | null, refused: boolean): void;
    _lmRcEvidence(): Record<string, string | number | string[]>;
    /* #137 gap 1: the main connection moved to another server of the same game: the unit's socket is
     * dropped as a lost one and its reconnect opens the new server (false: no player of ours) */
    _lmServerMove(): boolean;
    /* #137 gap 1: P1 reconnected to the same server beside the kept units: a unit that had given up
     * reconnects (false: none to revive); its reconnect in 1 s, shared with _lmServerMove */
    _lmReviveGaveUp(): boolean;
    _lmReconnectSoon(delayMs?: number): void;
    _lmPassiveRetryAllowed(generation: number): boolean;
    _lmRetryPassiveConnect(label: string, scheduleSlowOnThrow?: boolean): boolean;
    closeConnection(): void;
    /* #266 FX-MB-23: the socket and state dropped (a new generation), not closed for good; the first error of a step */
    _lmDropSocket(): unknown;
    _lmClearSourceObservations(predicate?: (cell: LmCell) => boolean): unknown;
    flushCellsData(): void;
    _lmDropLooks(generation?: ConnectionGeneration): void;
    _lmDropOtherGenerations(generation: ConnectionGeneration): void;
    createView(value: number): DataView;
    sendBuffer(data: DataView): boolean;
    sendMessage(message: DataView): boolean;
    sendAction(action: number): boolean;
    generateClientKey(ip: string, options: Uint8Array): number | null;
    shiftKey(key: number): number;
    shiftMessage(view: DataView, key: number, write?: boolean): DataView;
    decompressMessage(message: DataView): LmWuBuffer;
    /* the members spect/unit-spawn.js merges into Spect.prototype (ARCH-A12): the login and spawn state */
    _armMultiPendingTimeout(): void;
    /* #266 FX-MB-11: the login wait's one release (MultiPending and its 60 s timer) */
    _lmLoginRelease(): void;
    _lmPendLogin(provider: string): void;
    _lmPendBound(): boolean;
    _lmLoginEnd(guest: boolean, timedOut?: boolean): boolean;
    _lmGuestHolds(): boolean;
    _lmElStartupStage(): LmElStartupStage;
    _lmElInitialPending(now: number): boolean;
    _lmClearElStartupTimer(): void;
    _lmSpawnReady(): boolean;
    _lmTryElInitialSpawn(): boolean;
    _lmLifeMark(): LmUnitLifeMark;
    _lmOwnsLife(mark: LmUnitLifeMark, living?: boolean): boolean;
    _lmDeadWait(why: LmMbUnitWhy, dead: boolean): void;
    _lmAutoRespOff(): boolean;
    _lmSpawnOk(kind: 'hello' | 'login' | 'auto' | 'manual'): boolean;
    _lmLoginWaits(): boolean;
    _lmSpawn(kind: 'hello' | 'login' | 'auto' | 'manual'): boolean;
    _lmRecovered(): boolean;
    _lmSpawnWait(now: number): number;
    _lmArmAutoResp(delay?: number, kind?: 'auto' | 'manual'): boolean;
    _lmCancelAutoResp(): void;
    _lmManualPend(): boolean;
    _lmSelectionObsolete(): boolean;
    _lmCancelSelectionResp(): void;
    _lmFocusDrop(): void;
    _lmUnitSync(why: LmMbUnitWhy): void;
    _lmTileSync(now?: number): void;
    _lmCovSync(now: number, state: Exclude<LmTileState, 'none'>): void;
    _lmFocusTo(target: number | Spect, why: LmMbSelectWhy): void;
    _lmWorldReset(): void;
    _lmOwnLost(force: boolean): boolean;
    _lm102Kind(type: unknown): '' | 'login' | 'auto';
    _lm102(type: number, at?: LmSpect102At | null): boolean;
    /* the members spect/unit-send.js merges into Spect.prototype (ARCH-A12): the login token, cursor and aim, spectate, split and nick sends */
    sendFbToken(token: string): void;
    sendGplusToken(token: string): void;
    sendAccessToken(shapes: string, options: number, oW?: number): void;
    /* #236: this account's own login answered on this socket (account requests allowed) / one 102 envelope sent on it */
    _lmAccountReady(): boolean;
    _lmSendProto102(envelope: Uint8Array): boolean;
    sendCursor(): void;
    _lmAimSend(): boolean;
    _lmAimHeld(): boolean;
    /* a held Limit position / dance key steers this unit (#146 LM-B50: one owner of that test) */
    _lmAimLined(): boolean;
    /* before a split or feed: the aim went out or is held on purpose (#146 LM-B50) */
    _lmAimForAct(): boolean;
    _lmKeepAim(rx: number, ry: number): void;
    _lmAimPtOk(): LmAimPoint | null;
    _lmCentreOk(): boolean;
    _lmEmitSplit(count: number): void;
    _lmAimTarget(): number[];
    sendSpectate(): boolean;
    sendFreeSpectate(want?: boolean): boolean;
    startStaticPositionController(): void;
    sendBotEject(): boolean;
    sendBotSplit(): boolean;
    sendEject(): boolean;
    sendSplit(): boolean;
    _usesMultiSplitOpcodes(): boolean;
    /* a double / triple / quad split (count 2 / 3 / 4, #253 MB-A03) */
    _lmMultiSplit(count: number): boolean;
    sendDoubleSplit(): boolean;
    sendTripleSplit(): boolean;
    sendQuadSplit(): boolean;
    sendPlayerFreeze(): boolean;
    sendNick(nick: string, profileSkin?: string): boolean;
    sendPosition(x: number, y: number, hold?: boolean): boolean;
}
interface Window {
    /* core/boot/lib-guard.js (changed only through lmSpects): the spect.js connections (multibox units, Full Map tiles, other spectators) */
    spects: Spect[];
}
/* the page globals engine/spect.js, engine/spect/ and engine/core/spectator write (TYPE-W1) */
interface Window {
    /* spect.js: the unit whose login runs (master-client.js and master-oauth.js end it; null: none) */
    MultiPending?: Spect | null;
    /* spect-controller.js lmSpecSetMode: the spectator mode ('off', 'ingame', 'full') and its in-game flag */
    lmSpecMode?: string;
    ingameSpectator: boolean;
    /* spect/factories.js: the last Full Map tile plan */
    lmFullMapLastPlan?: LmFullMapPlan | null;
    /* spect/fullmap-health.js: the Full Map health and its retry (the number of tiles asked again) */
    lmFullMapHealth?: () => LmFullMapHealth;
    lmFullMapRetry?: () => number;
    /* spect-controller.js lmSpecSetMode: the Full Map spectator mode is on (WF-3) */
    fullSpectator?: boolean;
    /* no writer in the program: the socket factory spect.js connect() calls with legendmod.ws when it is
     * set (the tests, probes and benches put a fake socket in; undefined: new WebSocket(url)) */
    createLegendWebSocket?: ((url: string | null) => WebSocket) | undefined;
}
