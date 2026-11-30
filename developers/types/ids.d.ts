/* Identity numbers that are all plain numbers at run time (no wrapper object): the brand only keeps
 * one kind from being passed where another is meant in checked files. A literal or a counter
 * becomes one with a JSDoc cast at the place that makes it: (/** @type {CellId} *\/ (id)). */
type LmBrand<T, Name extends string> = T & { readonly __lmBrand: Name };

/* cell.id (cell-model.js): on the main connection the u32 the server sent
 * (world-cell-updates.js updateCells); on a spect.js connection that id + number * 2^32
 * (Spect.newID = lmUnitCellId, mb-ghosts.js; lmRawCellId undoes it). The id exactly as the
 * connection sent it is cell._lmRawId. */
type CellId = LmBrand<number, 'CellId'>;

/* A connection's number: 0 for the main client (window.legendmod), spect.number for a spect.js
 * connection (multibox unit, Full Map tile, in-game spectator). The same value is cell._lmSrc
 * (cell.spectator on a unit's cells), the key of lmMbPlayers.bySource and window.multiboxPlayerEnabled
 * (null: the main). */
type ConnectionId = LmBrand<number, 'ConnectionId'>;

/* An index into the profiles list (map-settings.js `profiles`): application.selectedProfile,
 * selectedOldProfile, the entries of application.mbSlots, lmMbProfileIdx (-1: none assigned). */
type ProfileId = LmBrand<number, 'ProfileId'>;

/* Which socket of a connection a callback or an observation belongs to: window.legendmod._connectSeq
 * (one more at each connect(), ws-client.js), spect.connectionGeneration for a unit (lmSpectNextGen),
 * cell._lmGen on the cells each one made. Compare it, never order it across connections. */
type ConnectionGeneration = LmBrand<number, 'ConnectionGeneration'>;

/* A multibox player slot (mb-players.js, LM_MB_MAX_PLAYERS 6): 1 is the main client, 2..6 the
 * spect.js units (spect.slotId); lmMbPlayers.activeSlot, lmMbSlotOf. */
type PlayerSlotId = 1 | 2 | 3 | 4 | 5 | 6;
