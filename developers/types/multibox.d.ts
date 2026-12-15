/* Multibox players (core/multibox/mb-players.js, mb-camera-hud.js; application in core/app/).
 * A unit is a spect.js connection (player true; window.spects also holds the Full Map tiles and the
 * spectator, the same class Spect, LmMbUnit below), no index signature.
 * Selection (no other writer):
 *  - lmMbPlayers.selectPlayer(target, why) is the one selection operation: the user's kinds
 *    ('roster', 'switch', 'switch-respawn', 'api', 'user') go to application._lmMbFocus (a dead unit chosen respawns
 *    first and takes the focus at its spawn, lmMbPendingUnit); every other why is automatic and
 *    never spawns (lmSetMbUnit). mbSelectPlayer / mbSelectAdjacent are its thin wrappers. Every
 *    focus change goes through it but lmSetMbUnit's own check, lmMbFocusCheck.
 *  - lmSetMbUnit is the only writer of window.multiboxPlayerEnabled (unit number, null: the main);
 *    it sets lmMbPlayers.activeSlot (read-only, a getter over _activeSlot), bumps focusSeq on a
 *    real change and emits 'multiboxSwap'.
 *    It spawns nothing.
 *  - lmMbProfileIdx(p) only reads the profile a player plays (-1: unassigned);
 *    application.ensureMbSlots() is the allocator of application.mbSlots. */
/* A unit is the class Spect of engine/spect.js (checked): one type, LmMbUnit is its name in the
 * contracts. The `interface Spect` blocks of the .d.ts files merge into that class: they hold the
 * data members other files read or write (one definition each; spect.js's own assignments are
 * checked against them). Its methods and the members only spect.js uses are typed by spect.js's
 * JSDoc (a method or accessor is never declared here too: a merged method would only add an overload).
 * types/lm-globals.d.ts is the first entry of tsconfig.check.json so that these declarations are
 * bound before spect.js's assignments to the same members (TypeScript 5.4 otherwise takes such an
 * assignment as the member's declaration and stops on an internal assertion). */
type LmMbUnit = Spect;
/* #253 ROOT-A02-06: P1's life identity (mb-players.js p1Mark): its socket, connection generation and life */
interface LmP1LifeMark { socket: WebSocket | null; gen: number; life: number; }
/* #253 ROOT-A02-09: the events of a unit's lifecycle (lmMbPlayers.unitTable rows, unitTo / unitSync /
 * unitCan, Spect#_lmUnitSync), typed as P1's LmConnWhy so a misspelt event fails the type check
 * instead of being refused at run time. The last three have no row: they change nothing. */
type LmMbUnitWhy = 'add' | 'connect' | 'socket open' | 'hello' | 'login answer' | 'login end' | 'respawn' | 'game over' |
    'auto-respawn' | 'spawn sent' | 'own cell' | 'world reset' | 'cells back' | 'world update' | 'death' | 'request refused' |
    'stale' | 'fresh' | 'socket close' | 'retry timer' | 'retries over' | 'stopped' | 'remove' |
    'world rejected' | 'game over (old life)' | 'game over (old socket)';
/* "Move to last target" (lmMbInactiveMode): the point an inactive player goes to, in its owner's
 * space (a unit: world units; the main player: its socket's raw server space), valid only for the
 * life (_lmLife) and connection (a unit's connectionGeneration, the main player's _connectSeq) it
 * was taken in */
interface LmAimPoint { x: number; y: number; life: number; gen: number; }
interface Spect {
    /* true: a multibox player (false: a Full Map tile or the in-game spectator) */
    player: boolean;
    number: ConnectionId;
    /* its player slot (lmMbPlayers), 0: a spectator */
    slotId: PlayerSlotId | 0;
    /* one per occupancy of the slot (lmMbPlayers.reserve) */
    slotEpoch: number;
    connectionGeneration: ConnectionGeneration;
    socket: WebSocket | null;
    /* alive (its first own cell; null: a new socket, before one) */
    active: boolean | null;
    /* its lifecycle state, written only by lmMbPlayers.unitTo (Spect._lmUnitSync where its flags change) */
    _lmUnitState?: LmMbUnitState;
    _lmUnitWhy?: LmMbUnitWhy;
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
    /* a follow view (addFollowSpectator, #137 gap 2): the player it follows; undefined otherwise */
    _lmFollow?: LmFollowView;
    /* its own cells' centre (updatePlayerPosition): undefined until its first own cell */
    playerX: number;
    playerY: number;
    playerSize: number;
    playerMass: number;
    /* the highest playerMass of this socket's life */
    playerScore: number;
    /* its own cells' smallest and biggest mass (recalculatePlayerMass; world-cell-updates.js reads them) */
    playerMinMass: number;
    playerMaxMass: number;
    /* playerCellIDs: the cell ids the server gave it on this socket (spect.js: a getter / setter of _lmOwnIdList) */
    /* its lives (spawns), never reset; _lmLifeEnded: the life lmMbUnitLifeEnd recorded */
    _lmLife: number;
    _lmLifeEnded?: number;
    /* "Move to last target" (lmMbInactiveMode): the map point of its last aim while controlled, in
     * world units (spect.js _lmKeepAim); null or undefined: none. lmSetMbUnit drops it when the
     * focus comes to the unit, so a turn in control takes it again from its own aims */
    _lmAimPt?: LmAimPoint | null;
    /* lmTimeAlive (history-badges.js): the life's start and end (Date.now(), 0: none) */
    _lmAliveAt?: number;
    _lmAliveEnd?: number;
    /* the split prediction's own ids in spawn order (render-2d-guides.js markSplitPrediction) */
    _lmSplitOrd?: number[];
    /* the last Limit position direction (0 up, then clockwise in eighths) */
    _lmLineDir?: number;
    /* the opcode 242 anchor of the server clock (lmNativeServerNow), undefined before the first */
    _lmServerClock?: { generation: number; serverMs: number; receivedMono: number; replayMs?: number | null } | null;
    /* the main connection's counter only: undefined on a unit (lmNativeServerNow tells the two apart by it) */
    _connectSeq?: undefined;
    /* the main connection's measured ping: no unit writes one (readers fall back to drawRender.ping) */
    ping?: number | null;
    /* performance.now() of the pong a unit's own ping was measured from: without it (or older than its socket's
     * _openedAt, or 9000 ms) the stats line does not show ping as the unit's (#210 SET-R03) */
    pingAt?: number;
    /* its last leaderboard (opcode 53 / 49: the row of its own player has id 'isPlayer') */
    leaderboard?: LmLbRow[];
    /* one more at each new transform (spect.js: its cells placed again) */
    _lmXfRev?: number;
    /* mb-camera-hud.js: its camera box of its last placed frame (lmMbCameraCollect) and its own-cell
     * count at the last lmPieceSound */
    _lmCamLast?: LmMbCameraHold | undefined;
    _lmPrevCells?: number;
    _lmEvMergeN?: number | undefined;
    _lmSndPrevCount?: number | undefined;
    _lmSndSpawnAt?: number | undefined;
    _lmSndVirusPopAt?: number | undefined;
    _lmSndLife?: number | undefined;
    _lmMassMilestoneTop?: number | undefined;
    /* app-cell-style.ts lmPieceCount: the most own cells shown on the connection generation _lmPieceGen */
    _lmPieceMax?: number;
    _lmPieceGen?: number;
    /* ---- what mb-players.js reads and writes (focus, lifecycle state, invariants) ---- */
    /* closed for good (lmMbRemoveUnit); closedByUser: its socket closed on purpose */
    _lmRemoved?: boolean;
    closedByUser: boolean;
    /* the pending reconnect (setTimeout id), null: none */
    reconnectTimer: number | null;
    /* the server's hello came on this socket; integrity / clientKey: the cipher (null: none) */
    connectionOpened: boolean;
    integrity: boolean | null;
    clientKey: number | null;
    /* performance.now() of the socket's open (0: not open; #125 NET-10) */
    _openedAt?: number;
    /* a life began once (a dead unit, not one still connecting) */
    _lmSpawnedOnce?: boolean;
    /* the player chose it: take the focus at its spawn / when its place is known (1) or because the
     * player in focus is not alive (2); _lmWantFocusAt: Date.now() of that choice (0: none) */
    _lmFocusOnSpawn?: boolean;
    _lmFocusWait?: number;
    _lmReadyFocusToken?: object | null;
    _lmWantFocusAt?: number;
    /* lmSetMbUnit: lmMbPlayers.focusSeq when the control last left this unit (undefined: never
     * controlled); the highest is the unit controlled most recently (application.quickResp) */
    _lmCtlSeq?: number;
    /* engine/spect/factories.js: Quick Respawn's refresh, the unit's connection made again and a
     * spawn asked for on the new one (alive or dead); false: nothing done */
    rejoin(): boolean;
    /* a life on this socket that may take the focus at its spawn */
    openSecond: boolean;
    /* lmMbPlayerEvent: the value its last event of each kind reported */
    _lmEvSeen?: { [type: string]: unknown };
    /* lifecycle flags (core/multibox/README.md "Lifecycle"; spect.js writes them): the generation of a
     * world reset waiting for its decision (0: none) and its performance.now(); dead and idle; the generation
     * a respawn was asked for (-1: before its socket, 0: none); the generations of its first spawn, its
     * automatic respawn and its login popup (-1: none); the automatic respawn timer */
    _lmResetGen?: number;
    _lmResetAt?: number;
    _lmDeadIdle?: boolean;
    /* never lived, its login wait ran out with nobody asking for it: waits for the player's choice
     * (spect/unit-spawn.js _lmLoginEnd; the switch key or its roster chip spawns it) */
    _lmHoldGuest?: boolean;
    _lmIdleReq?: number;
    _lmSpawnGen?: ConnectionGeneration;
    _lmAutoRespGen?: ConnectionGeneration;
    _lmPendGen?: number;
    _lmAutoRespTimer?: number | null;
    /* performance.now() when the socket delivered its last accepted world update (its observation
     * time; a Full Map tile's may then wait in the tile queue: _lmWorldApplyAt is when it was
     * applied); 0: none on this socket. #125 NET-10: on the Date.now() clock through _lmWorldStamp() */
    _lmWorldAt: number;
    /* its own cells (getOwnPlayerCells gives the same list) */
    _lmOwn?: LmCell[];
    /* a Full Map tile's state (Spect#_lmTileTo, Spect._lmTileTable) */
    _lmTileState?: LmTileState;
    /* engine/autoplay.js (#137): its autoplay state (lmApUnitTick; undefined until autoplay first drove it) */
    _lmAp?: LmApState;
}
/* LM_MB_RESET_MS, LM_TILE_STALE_MS ...: engine/spect.js (checked), typed by its JSDoc */
/* the registry as mb-players.js fills it: its read-only members are set there once */
type LmMbPlayersOwn = { -readonly [K in keyof LmMbPlayers]: LmMbPlayers[K] };
/* lmMbPlayers.selectPlayer why: the user's choice (may respawn a dead unit; 'switch' and 'select' never spawn, 'switch-respawn'
 * only a player lmMbPlayers.switchRecoverable accepts) or an automatic change (never spawns) */
type LmMbSelectWhy = 'roster' | 'switch' | 'switch-respawn' | 'select' | 'api' | 'user' | 'death' | 'lost' | 'disconnect' | 'removed' | 'later' | 'stop' | 'session' | 'play' | 'practice' | 'chosen' | string;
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
    _lmFocusCtx?: { origin: LmRespawnOrigin | 'select-only'; selectionSeq: number } | null;
    /* #118, #120: the Play pressed for the dead P1 (a user's choice, application._lmMbFocus; the menu's Play, application.onPlay;
     * its auto-respawn, application.autoResp; written by noteP1Play): its socket, connection generation (_connectSeq), life
     * and time; switchRecoverable sends no second one for it within 15 s */
    _lmP1Play?: (LmP1LifeMark & { at: number }) | null;
    /* #186 MB-R01 / R10: pending Tab/roster choice of dead P1 while a living unit keeps control until P1 spawns */
    _lmP1Focus?: (LmP1LifeMark & { nextLife: number; selSeq: number; at: number }) | null;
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
    readonly unitTable: ReadonlyArray<[LmMbUnitState | -1, LmMbUnitWhy, LmMbUnitState]>;
    unitStepOk(from: LmMbUnitState, why: LmMbUnitWhy, to: LmMbUnitState): boolean;
    /* the one writer of a unit's _lmUnitState: a step not in unitTable is refused (the state stays),
     * counted (illegalSteps, lmCounters 'mbIllegalUnitStep', illegalLast) and warned once per pair in
     * developer mode; window._lmMbLenient = true applies it as before enforcement; true when it changed */
    unitTo(u: LmMbUnit, next: LmMbUnitState, why: LmMbUnitWhy): boolean;
    /* side-effect free: whether the action of event why that takes u to next may be taken now (false:
     * a unit REMOVED or FAILED, written or by its flags, without a row from there; a unit no longer in
     * its slot); asked before any flag changes (spect.js _lmSpawn, respawn, _lmAdoptOwn) */
    unitCan(u: LmMbUnit | null | undefined, why: LmMbUnitWhy, next: LmMbUnitState): boolean;
    /* unitTo with the state the unit's flags give now (spect.js Spect._lmUnitSync) */
    unitSync(u: LmMbUnit, why: LmMbUnitWhy): boolean;
    /* units in spects whose written state is not the derived one (0: none) */
    stateDrift(): number;
    illegalSteps: number;
    illegalLast?: string;
    /* the one selection operation: target a slot id (1 = P1), a player or null (P1) */
    selectPlayer(target: number | LmConnection | LmMbUnit | null, why?: LmMbSelectWhy): boolean;
    /* #118: may the switch keys respawn this dead player ('switch-respawn'): a unit confirmed dead on its
     * open socket after a life, or P1 in its lobby on an open socket ready for a spawn with no Play on the way */
    switchRecoverable(p: LmConnection | LmMbUnit | null | undefined): boolean;
    /* the switch keys' choice of a player in slot order: 'switch' (living, or a unit still connecting, logging in or
     * spawning: no spawn of the key's own), 'switch-respawn' (dead and switchRecoverable, or P1 with a Play on the way),
     * '' (passed: removed, failed, offline, a spectator; P1 without an open socket ready for a spawn, or spectating) */
    switchKind(p: LmConnection | LmMbUnit | null | undefined): '' | 'switch' | 'switch-respawn';
    /* the one writer of _lmP1Play: a Play of the dead P1 was pressed now (a user's choice, the menu's Play, its auto-respawn) */
    noteP1Play(): void;
    p1PlayInFlight(now?: number): boolean;
    /* #186 MB-R01 / R10: pending focus for P1 while a living multibox survivor keeps control until P1 spawns */
    noteP1Focus(): void;
    clearP1Focus(): void;
    p1Pending(now?: number): boolean;
    settleP1Focus(force?: boolean): boolean;
    /* the why of the last selection and how many there were */
    selectWhy: string;
    selectCount: number;
    /* STATE-13: the one writer of window.mainPlayerDeadMbActive; why: the last change's reason (mainHeldWhy) */
    setMainHeld(on: boolean, why: string): void;
    mainHeldWhy: string;
    /* STATE-13: the one writer of window._lmMbDeathMenuAt (the death menu's latch; 0: none) */
    setDeathMenuAt(at: number): void;
    /* the latch's release listener (one per page: kept on the registry, which a second run of mb-players.js keeps) */
    _menuUse?: ((e: Event) => void) | null;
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
type LmActiveUnitLite =
    | {
        target: LmConnection;
        transport: 'lm';
        slotId: PlayerSlotId | 0;
        sourceId: number;
        sock: WebSocket | null;
        gen: number;
        life: unknown;
        lifeGen: number;
        alive: boolean;
        focus?: number;
    }
    | {
        target: LmMbUnit;
        transport: 'spect';
        slotId: PlayerSlotId | 0;
        sourceId: number;
        sock: WebSocket | null;
        gen: number;
        life: unknown;
        lifeGen: number;
        alive: boolean;
        focus?: number;
    }
    | {
        target: null;
        transport: 'none';
        slotId: 0;
        sourceId: 0;
        sock: null;
        gen: 0;
        life: 0;
        lifeGen: 0;
        alive: false;
        focus?: number;
    };
/* lmActiveUnit(): one object per client, filled again on each call; null: nothing of the main plays */
interface LmActiveUnit {
    index: 0 | 1;
    number: number;
    slotId: PlayerSlotId;
    sourceId: number;
    playing: boolean;
    /* own cells */
    cells: LmCell[];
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
    ensureMbSlots(stageOnly?: boolean): void;
    _lmPublishMbAllocation(was: LmMbProfilesWas | null): void;
    /* false: sp is no unit of ours (removed, a spectator) */
    _lmMbFocus(sp: LmMbUnit | null): boolean;
}
/* lmMbPlayers, lmSetMbUnit, lmMbFocusCheck, lmMbAlive, lmMbUnitValid, lmMbSlotOf, lmMbProfileIdx,
 * getActiveSpect, lmMbMainHeld, spects ...: mb-players.js (checked), typed by its JSDoc */
/* lmActiveUnit: mb-camera-hud.js (checked), typed by its JSDoc */
/* _lmMbStalled, _lmMbFeeds: mb-food-dedup.js (checked), typed by its JSDoc (its structures: food.d.ts) */
/* a leaderboard row (opcode 53 / 49): the nick shown and its id ('isPlayer': this connection's player) */
/* (opcode 49: false or 'isPlayer') */
type LmLbRow = {
    nick: string; id: number | string | boolean; isFriend?: boolean;
    /* opcode 53: the record's wire id (and whether it had one), and a Facebook friend's id (else false) */
    wireId?: number; hasWireId?: boolean; isFBFriend?: unknown;
};
/* mb-ghosts.js lmGhostObsAtRow: what is known of a board row's ghost (the leaderboard reuses one) */
type LmGhostObs = { at: number, gi: number, mass: number | null, x: number | null, y: number | null, status: number };
/* mb-ghosts.js: an entry of lm.ghostCells (rawX / rawY its place as the packet carries it, coords.d.ts
 * RawServerPosition, main connection; x / y the drawn one, WorldPosition), one buffer of ghost tracks
 * (raw server places) and the tracker state of a connection (lm._lmGhostTrk) */
type LmGhostCell = { rawX?: number, rawY?: number, x: number, y: number, mass: number,
  /* opcode 69: its size and whether it is in view; Senpa (protocols/senpa.js): its place again (rx, ry),
   * the player's name and client id (cid); the label cache of render-2d-overlays.js */
  size?: number, inView?: boolean, rx?: number, ry?: number, name?: string, cid?: number | null,
  _cleanedText?: string, _cleanedNick?: string,
  /* window.predictedGhostCells (leaderboard.js): the copy names its board row (or the Senpa player) */
  id?: number | string | boolean | null | undefined, nick?: string, isFriend?: boolean | undefined };
type LmGhostTrackBuf = { x: Float64Array, y: Float64Array, m: Float64Array, t: Float64Array, s: Uint8Array, an: Uint8Array,
  nick: string[], id: (number | string | boolean | null)[], hop: Uint8Array };
type LmGhostTrackState = { n: number, len: number, t: number, seq: number, ep: number, gc: LmGhostCell[] | null,
  cur: LmGhostTrackBuf, prev: LmGhostTrackBuf };
/* the loaded flags of engine/core/multibox (TYPE-W1) */
interface Window {
    _lmCore_mb_camera_hud?: boolean;
    _lmCore_mb_food_dedup?: boolean;
    _lmCore_mb_ghosts?: boolean;
    _lmCore_mb_players?: boolean;
    lmDeathScope?: (unit: number) => 'unit' | 'all';
    lmEffectiveAutoRespawn?: () => boolean;
}
