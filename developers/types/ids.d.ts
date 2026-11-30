/* Identity numbers that are all plain numbers at run time (no wrapper object): the brand only keeps
 * one kind from being passed where another is meant in checked files. A literal or a counter
 * becomes one with a JSDoc cast at the place that makes it: (/** @type {CellId} *\/ (id)). */
type LmBrand<T, Name extends string> = T & { readonly __lmBrand: Name };

/* cell.id (cell-model.js): the id the server gave the cell, read as u32 by updateCells
 * (world-cell-updates.js for the main connection, spect.js for a unit); the id exactly as that
 * connection sent it is cell._lmRawId. */
type CellId = LmBrand<number, 'CellId'>;

/* A connection's number: 0 for the main client (window.legendmod), spect.number for a spect.js
 * connection (multibox unit, Full Map tile, in-game spectator). The same value is cell.spectator /
 * cell._lmSrc, the key of lmMbPlayers.bySource and window.multiboxPlayerEnabled (null: the main). */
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
