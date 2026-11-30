/* The world update parsers: engine/core/world/world-cell-updates.js (checked). updateCells (agar.io,
 * Expanding Land, MultiOgar, protocol 6-10), garixUpdateCells, _handleSigmallyCellUpdate and
 * _lmCellIdentityScan read a world update (opcode 16) only after _lmWorldWalk walked it whole with the
 * record layout of its protocol family (_lmWuLay). Their methods sit on window.legendmod (LmConnection:
 * `this` is the connection, whose other fields stay `any`); spect.js walks its units' updates with
 * the same LM._lmWorldWalk. */

/* the packet updateCells and _lmCellIdentityScan get: a Buffer of window.buffer (vendor buffer.js,
 * made by packet-dispatcher.js / economy-handlers.js / spect.js), a Uint8Array with the Node Buffer
 * readers these parsers call */
interface LmWuBuffer extends Uint8Array {
    readUInt8(offset: number): number;
    readUInt16LE(offset: number): number;
    readUInt32LE(offset: number): number;
    readInt32LE(offset: number): number;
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
    acc?: number;
    accKnown?: boolean;
}
/* LM.Waves (sendWaves / changeWaves; drawn by render drawWaves): a team wave on the map */
interface LmWave {
    x: number; y: number; time: number; color: string;
    wavelength: number; sender: unknown; moreAnimation: unknown;
}
/* getLineSplitSettings: the Line split settings, clamped */
interface LmLineSplitSettings { splits: number; delay: number; hold: number; }
/* what a multibox unit (spect.js Spect, not checked) has besides multibox.d.ts LmMbUnit and these
 * parsers read: its own cells' smallest / biggest mass and their recalculation (recalculatePlayerMass,
 * compareCells, updateMultiboxUnitPositions). They belong in LmMbUnit (multibox.d.ts); until then the
 * reads cast the unit to LmMbUnit & LmWuUnitMass. */
interface LmWuUnitMass {
    playerMinMass: number;
    playerMaxMass: number;
    calculatePlayerMassAndPosition(): void;
}
