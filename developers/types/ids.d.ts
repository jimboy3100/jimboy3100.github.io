/* Identity numbers that are all plain numbers at run time (no wrapper object): the brand only keeps
 * one kind from being passed where another is meant in checked files. A literal or a counter
 * becomes one with a JSDoc cast at the place that makes it: (/** @type {CellId} *\/ (id)). */
type LmBrand<T, Name extends string> = T & { readonly __lmBrand: Name };

/* cell.id (cell-model.js): on the main connection the u32 the server sent
 * (agar-world-updates.js updateCells); on a spect.js connection that id + number * 2^32
 * (Spect.newID = lmUnitCellId, mb-ghosts.js; lmRawCellId undoes it). The id exactly as the
 * connection sent it is cell._lmRawId. */
type CellId = LmBrand<number, 'CellId'>;

/* A connection's number: 0 for the main client (window.legendmod), spect.number for a spect.js
 * connection (multibox unit, Full Map tile, in-game spectator). The same value is cell._lmSrc
 * (cell.spectator on a unit's cells), the key of lmMbPlayers.bySource and window.multiboxPlayerEnabled
 * (null: the main). */
type ConnectionId = LmBrand<number, 'ConnectionId'>;

/* cell.spectator: the main parser writes false; spect.js connections write their ConnectionId
 * (spect.js gives a pellet it returns to its pool 0); the constructor and renew write undefined
 * until the next observation. Not a number: a positive check needs typeof, a key needs the raw value. */
type LmCellSpectator = ConnectionId | false | undefined;
/* cell._lmSrc: the connection the last observation came from (0: the main), undefined before one.
 * (A skin canvas names its picture in _lmVariant.src.) */
type LmCellSource = ConnectionId | undefined;

/* An index into the profiles list (map-settings.js `profiles`): application.selectedProfile,
 * selectedOldProfile, the entries of application.mbSlots, lmMbProfileIdx (-1: none assigned). */
type ProfileId = LmBrand<number, 'ProfileId'>;

/* Which socket of a connection a callback or an observation belongs to: window.legendmod._connectSeq
 * (one more at each connect(), ws-client.js), spect.connectionGeneration for a unit (lmSpectNextGen),
 * cell._lmGen on the cells each one made. Compare it, never order it across connections. */
type ConnectionGeneration = LmBrand<number, 'ConnectionGeneration'>;

/* A multibox player slot (mb-players.js, LM_MB_MAX_PLAYERS 54; #240: as many as there are profiles,
 * lmMbSlotCount): 1 is the main client, 2..54 the spect.js units (spect.slotId); lmMbPlayers.activeSlot,
 * lmMbSlotOf. */
type PlayerSlotId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 |
    19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30 | 31 | 32 | 33 | 34 | 35 | 36 |
    37 | 38 | 39 | 40 | 41 | 42 | 43 | 44 | 45 | 46 | 47 | 48 | 49 | 50 | 51 | 52 | 53 | 54;
