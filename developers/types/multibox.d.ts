/* Multibox players (core/multibox/mb-players.js, mb-camera-hud.js; application in core/app/).
 * A unit is a spect.js connection (player true); its other fields stay `any` (index signature).
 * Today's selection routes, as the code has them (no other writer):
 *  - lmSetMbUnit is the only writer of window.multiboxPlayerEnabled (unit number, null: the main);
 *    it sets lmMbPlayers.activeSlot, bumps focusSeq on a real change and emits 'multiboxSwap'.
 *    Any focus change goes through it; it spawns nothing.
 *  - application._lmMbFocus(sp) is the user's selection (hotkeys, roster, manual respawn): a dead
 *    unit chosen respawns first and takes the focus at its spawn (lmMbPendingUnit).
 *  - lmMbProfileIdx(p) only reads the profile a player plays (-1: unassigned);
 *    application.ensureMbSlots() is the allocator of application.mbSlots. */
interface LmMbUnit {
    [key: string]: any;
    /* true: a multibox player (false: a Full Map tile or the in-game spectator) */
    player: boolean;
    number: ConnectionId;
    slotId: PlayerSlotId;
    /* one per occupancy of the slot (lmMbPlayers.reserve) */
    slotEpoch: number;
    connectionGeneration: ConnectionGeneration;
    socket: WebSocket | null;
    active: boolean;
}
interface LmMbPlayers {
    readonly _lm: 1;
    /* index = slot (0 and 1 unused: P1 is window.legendmod) */
    readonly slots: (LmMbUnit | null)[];
    /* the epoch a slot is held with while its unit is made (addBox), else 0 */
    readonly reserved: number[];
    readonly bySource: Map<number, LmMbUnit>;
    /* the units in slot order; changes only in attach / release / releaseAll */
    readonly ordered: LmMbUnit[];
    /* the slot of the player you control (written by lmSetMbUnit only) */
    activeSlot: PlayerSlotId;
    /* one more at each change of the player you control (lmSetMbUnit) */
    focusSeq: number;
    /* the slot whose unit logs in with the other provider's account, 0: none */
    tokenSlot: number;
    revision: number;
    get(slot: number): LmConnection | LmMbUnit | null;
    getBySource(n: number): LmMbUnit | null;
    isCurrent(sp: LmMbUnit | null | undefined): boolean;
    /* P1 and every slot taken or held */
    count(): number;
    reserve(): { slotId: PlayerSlotId; slotEpoch: number } | null;
    attach(sp: LmMbUnit): boolean;
    release(slot: number, epoch: number): boolean;
    releaseAll(): LmMbUnit[];
    /* LC, observe-only player lifecycle (core/multibox/README.md "Lifecycle"): the derived state
     * of P1 / a unit / a spectator, read from the existing flags (writes nothing) */
    readonly ST: Readonly<Record<LmMbUnitStateName, LmMbUnitState>>;
    readonly stateNames: LmMbUnitStateName[];
    unitState(p: LmConnection | LmMbUnit | null | undefined, now?: number): LmMbUnitState;
    stateName(p: LmConnection | LmMbUnit | null | undefined): LmMbUnitStateName;
    /* the planned transition table [from, why, to] (-1: any state) of a later _lmUnitTo */
    readonly unitTable: ReadonlyArray<[LmMbUnitState | -1, string, LmMbUnitState]>;
    unitStepOk(from: LmMbUnitState, why: string, to: LmMbUnitState): boolean;
    /* the forbidden combinations now (0: none); per kind in invCounts (index: invNames), the first in invFirst / invUnit */
    checkInvariants(now?: number): number;
    readonly invNames: string[];
    readonly invCounts: number[];
    invFirst: number;
    invUnit: number;
    /* developer use, off by default: checkInvariants every ms (0 stops), lmCounters 'mbInvariantViolations' */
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
declare var lmMbPlayers: LmMbPlayers;
declare function lmSetMbUnit(unit: number | null, sp?: LmMbUnit): void;
declare function lmActiveUnit(lite: true): LmActiveUnitLite | null;
declare function lmActiveUnit(lite?: boolean): LmActiveUnit | null;
declare function lmMbSlotOf(p: LmConnection | LmMbUnit | null | undefined): PlayerSlotId;
/* -1: the slot has no profile of its own (the default look) */
declare function lmMbProfileIdx(p: LmConnection | LmMbUnit | null | undefined): ProfileId | -1;
