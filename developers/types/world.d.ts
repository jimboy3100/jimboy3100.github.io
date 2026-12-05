/* The world update parsers: engine/core/world/world-cell-updates.js (checked). updateCells (agar.io,
 * Expanding Land, MultiOgar, protocol 6-10), garixUpdateCells, _handleSigmallyCellUpdate and
 * _lmCellIdentityScan read a world update (opcode 16) only after _lmWorldWalk walked it whole with the
 * record layout of its protocol family (_lmWuLay). Their methods sit on window.legendmod (LmConnection:
 * `this` is the connection, whose other fields stay `any`); spect.js walks its units' updates with
 * the same LM._lmWorldWalk. */

/* the packet updateCells and _lmCellIdentityScan get: a Buffer of window.buffer (vendor buffer.js,
 * made by packet-dispatcher.js / spect.js), a Uint8Array with the Node Buffer
 * readers these parsers call */
interface LmWuBuffer extends Uint8Array {
    readUInt8(offset: number): number;
    readUInt16LE(offset: number): number;
    readUInt32LE(offset: number): number;
    readInt32LE(offset: number): number;
    /* spect.js reads the border (opcode 64) */
    readDoubleLE(offset: number): number;
}
/* a record layout of _lmWorldWalk (LM._lmWuLay): head bytes after the id up to and with the flags,
 * fl the flags byte in them, z a string after them (Sigmally), leg protocol 6-10 extras (no extended
 * flags byte), pre account id and nick colour before rgb (Garix), sec record sections (each ended by
 * id 0), eat0 / rem0 an id 0 may end the eat / remove list early. 0 or 1 each, except the counts. */
interface LmWuLayout {
    head: number; fl: number; z: number; leg: number; pre: number; sec: number; eat0: number; rem0: number;
}
interface LmWuLayouts { agar: LmWuLayout; legacy: LmWuLayout; garix: LmWuLayout; sigmally: LmWuLayout; }
/* a whole record as _lmWorldWalk hands it to onRec (one object, filled again for each record): the
 * id exactly as the packet carries it (a raw u32: on a spect.js connection not yet its CellId), the
 * flags and extended flags, and the packet offsets of the colour, skin, name and account id (-1:
 * absent) */
interface LmWuRecord {
    id: number; flags: number; ext: number;
    rgb: number; skin: number; name: number; acc: number;
}
/* LM._lmCellIdentity (updateCells _lmIdMem, _lmCellIdentityScan): what the records of a cell said
 * last (its colour shown and the server's own, skin, name, account id), by its id on the main
 * connection */
interface LmCellIdentity {
    color: string | null;
    srv: string | null;
    skin: string | null;
    name: string;
    named: boolean;
    acc?: number | undefined;
    accKnown?: boolean;
}
/* the cell record updateCells is applying (LM._lmWuCur, _lmWuRecords: one object, filled again for
 * each record, nothing made per cell): its position (raw: before Rotate Map), size, flags and
 * extended flags, the protocol 6-10 owner id and cell type (-1: none), the colour it is shown with
 * and the server's own (rawServerColor: the colour its look is decided from), skin, name, account
 * id, its kind, its player's look, and the cell it updates (isNew: made by this record) */
interface LmWuCellRec {
    x: number; y: number; rawX: number; rawY: number; size: number;
    flags: number; ext: number; legacy: boolean; ownerID: number; cellType: number;
    color: string | null; serverColor: string | null; rawServerColor: string | null;
    skin: string | null; name: string; namePresent: boolean;
    accountID: number | undefined; accountPresent: boolean;
    isFood: number; isVirus: number; isEjected: boolean; isFriend: number;
    look: LmMbLook | null; cell: LmCell | undefined; isNew: boolean;
}
/* The phases of a world update's apply (agar-world-updates.js _lmUpdateCellsRun, after updateCells
 * walked the packet whole): the own ids and team colours of the packet, the eat records (true: an own
 * cell ate a virus), the cell records (the offset after their id 0), the remove list; and their steps */
interface LmConnection {
    /* the record layouts of _lmWorldWalk */
    _lmWuLay: LmWuLayouts;
    _lmWuCur?: LmWuCellRec;
    _lmWuOwnIds(): void;
    _lmWuTeamColours(): void;
    _lmWuEats(view: LmWuBuffer, offset: number, eatEventsLength: number, idMem: Map<number, LmCellIdentity> | null, elFx: boolean): boolean;
    _lmWuEat(eaterRawID: number, eaterID: LmCell | undefined, victimRawID: number, victimID: LmCell, elFx: boolean): void;
    _lmWuEatEvents(eaterRawID: number, eaterID: LmCell | undefined, victimRawID: number, victimID: LmCell, victimWasPlayer: boolean | undefined, victimStartSize: number): void;
    _lmWuEatFx(eaterRawID: number, eaterID: LmCell | undefined, victimRawID: number, victimID: LmCell, victimWasPlayer: boolean | undefined, startX: number, startY: number, startSize: number): void;
    _lmWuRecords(view: LmWuBuffer, offset: number, idMem: Map<number, LmCellIdentity> | null): number;
    _lmWuRecIdentity(rec: LmWuCellRec, id: CellId, idMem: Map<number, LmCellIdentity> | null): void;
    _lmWuRecLook(rec: LmWuCellRec, id: CellId): void;
    _lmWuRecCell(rec: LmWuCellRec, id: CellId): LmCell;
    _lmWuRecApply(rec: LmWuCellRec, id: CellId, cell: LmCell): void;
    _lmWuRemovals(view: LmWuBuffer, offset: number, idMem: Map<number, LmCellIdentity> | null): void;
    _lmWuRemoveFx(cell: LmCell, id: CellId): void;
    _lmWuNearestEater(cell: LmCell, x: number, y: number, size: number): LmCell | null;
}
/* LM.Waves (sendWaves / changeWaves; drawn by render drawWaves): a team wave on the map */
interface LmWave {
    x: number; y: number; time: number; color: string;
    wavelength: number; sender: unknown; moreAnimation: unknown;
    /* a team member's wave (app-ppv7.js): 1 received, 2 counted as drawn (render-2d-map.js) */
    _lmTeam?: number;
}
/* getLineSplitSettings: the Line split settings, clamped */
interface LmLineSplitSettings { splits: number; delay: number; hold: number; }
/* a multibox unit's own cells' smallest / biggest mass and their recalculation (recalculatePlayerMass,
 * compareCells, updateMultiboxUnitPositions): LmMbUnit's (Spect, engine/spect.js, checked) */
/* core/world/frame-step.js (checked): what the world frame step (lmWorldFrameStep) reads and writes
 * of the renderer (drawRender): the camera it moves (setView) and reads for the view box, and the
 * chat lookup it fills (lmWorldChatLookup) */
type LmFrameView = Pick<DrawRender, 'setView' | 'camX' | 'camY' | 'scale' | 'canvasWidth' | 'canvasHeight' | '_chatLookup'>;
/* core/world/frame-step.js: the fields of the connection the world frame step reads and writes */
interface LmConnection {
    /* Date.now() of the last frame (lmWorldFrameStep); 0 before the first one */
    time: number;
    /* the server's view centre (opcode 17, or the multibox frame's centre) */
    viewX: number;
    viewY: number;
    /* this frame's view box (world units), set right after the camera moved */
    camMinX: number;
    camMinY: number;
    camMaxX: number;
    camMaxY: number;
    /* the game mode with its leading ':' (e.g. ':ffa', ':party', ':expandingland'); '' while not
     * known. Its writer: lmSetGameMode (world-state.js). Writable for now: STATE-SESSION-A moves its
     * last writers, and the integration step after it makes it readonly */
    gameMode: string;
    getCursorPosition(): void;
    sortCells(): void;
    compareCells(): void;
}
interface Window {
    /* the loaded flag of engine/core/world/frame-step.js */
    _lmCore_world_frame_step?: boolean;
    /* the loaded flag of engine/core/world/el-teams.js */
    _lmCore_world_el_teams?: boolean;
}
