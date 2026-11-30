# Multibox

Several players of one person (P1-P6), each on its own connection, plus the Full Map and in-game
spectator connections they share code with. Layer and state overview: [ARCHITECTURE.md](../../../../ARCHITECTURE.md).

## Owner

- `mb-players.js`: the player registry `lmMbPlayers`, the focus (`lmSetMbUnit`), death scope, status,
  the profile index of a player (`lmMbProfileIdx`).
- `../app/app-core.js` `application._lmMbFocus` (user selection) and `../app/app-menu.js`
  `application.ensureMbSlots` (profile allocator).
- `mb-ghosts.js` (cell identity, source staleness, ghost cells), `mb-food-dedup.js` (frame hide step,
  food deduplication across connections, `lmSrcContributes`), `mb-camera-hud.js` (rings, play gate,
  camera boxes, `lmActiveUnit`).
- Units and tiles themselves: `Spect` in `../../spect.js` (`addBox` adds a player).

## Responsibilities

- Slots: P1 is the main client (`window.legendmod`); P2-P6 are `Spect` units with `player === true`.
- The selected player and the routing of input to it.
- One profile (skin, nickname) per player.
- Full Map / in-game spectators (`Spect` with `player` false) as world sources, never as players.

## Invariants

- `lmSetMbUnit` is the ONLY writer of `window.multiboxPlayerEnabled`. It also sets
  `lmMbPlayers.activeSlot`, bumps `lmMbPlayers.focusSeq` (an action bound at a key press ends at any
  switch) and emits LMEvents `multiboxSwap` once per real change.
- Two selection routes: `application._lmMbFocus` = user selection and manual respawn (a dead unit
  chosen to spawn again); `lmSetMbUnit` = any focus change, no spawn.
- The focus goes only to a valid unit of ours that is not offline (`lmMbUnitValid`, `lmMbStatus`);
  otherwise it falls back (`lmMbFallbackUnit`).
- `lmMbProfileIdx` only reads and returns -1 for an unassigned slot (the player keeps the default look);
  `application.ensureMbSlots` is the one place that gives a slot a profile; no slot plays another
  slot's profile.
- At most `LM_MB_MAX_PLAYERS` (6) players; the setting `multiboxAmount` (default 2, range 2-6, read by
  `lmMbCapacity`) limits Add Player. A unit keeps its slot for its whole life, reconnects included;
  no slot is renumbered. `lmMbPlayers.attach` refuses a unit that is not `player === true`.
- Each connection has its own coordinate transform (`spect.js` "Coordinates" comment); a Full Map source
  contributes only from its first world update and not while stalled or dead (`lmSrcContributes`).
- Not decided (the owner's call): a player lifecycle state machine and one canonical
  `selectPlayer` operation. Today's routes are the two above; do not add another.

## Entry points

- `lmSetMbUnit(unit, sp)`, `application._lmMbFocus(sp)`, `lmActiveUnit(lite)`, `getActiveSpect(n)`.
- `lmMbPlayers.get(slot)`, `getBySource(n)`, `isCurrent(sp)`, `count()`, `reserve()`, `attach(sp)`,
  `release(slot, epoch)`.
- `lmMbAlive(p)`, `lmMbStatus(p)` ('alive', 'dead', 'connecting', 'offline'), `lmDeathScope(unit)`.
- `lmMbProfileIdx(p)`, `application.ensureMbSlots()`, `application.mbSlots`.
- Events for scripts: `multiboxSwap`, `death` ([developers/LMEvents.md](../../../../developers/LMEvents.md)).

## Verification

`node developers/tests/<name>.js`: `mbswap.js`, `mbring.js`, `mbdeath.js`, `mbtwin.js`, `linesplit.js`,
`mainflush.js`, `profiles.js`; Full Map and spectators: `fullmaplifecycle.js`, `fullmapfood.js`,
`fullmaptwin.js`, `ingamespect.js`, `spectcoords.js`, `debugviewports.js`.
