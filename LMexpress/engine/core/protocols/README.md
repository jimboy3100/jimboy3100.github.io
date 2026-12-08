# Protocols

The protocol families of the main game connection: one adapter per family for the handshake, the reading
of a socket message and the keepalives, the byte readers that the main connection and the Spect units
(`../../spect.js`) share, and the codec of the team relay (`ppv7.js`). The socket, the packet handlers and the world state stay in
[core/world](../world/README.md). Overview: [ARCHITECTURE.md](../../../../ARCHITECTURE.md).

The sources are the `.ts` files of this folder; a `.js` name here means its `.ts` source (AGENTS.md). Load
order, the same in `play.html` and the `lm-core-modules` list of
`LMexpress/engine/ogario.v4.ts`: after the cell scripts (`../world/cell-model.js`) and before
`../world/world-state.js` and `../world/ws-client.js`:
`LMexpress/engine/core/protocols/world-reader.js`, `LMexpress/engine/core/protocols/opcode-readers.js`,
`LMexpress/engine/core/protocols/ppv7.js`, `LMexpress/engine/core/protocols/registry.js`, `LMexpress/engine/core/protocols/agario.js`,
`LMexpress/engine/core/protocols/garix.js`, `LMexpress/engine/core/protocols/sigmally.js`,
`LMexpress/engine/core/protocols/senpa.js`.

## Owner

- `world-reader.js`: `lmWalkWorldLayout(view, offset, onRec, lay)`, the one walk over the records of a
  world update (opcode 16) in a record layout. The layouts (`LM._lmWuLay`: `agar`, `legacy` for protocol
  6-10, `garix`, `sigmally`) and the wrapper that picks the default one (`LM._lmWorldWalk`) are in
  `../world/agar-world-updates.js`.
- `opcode-readers.js`: `lmOpcodeReaders`, the byte readers of the opcodes that both
  `../world/packet-dispatcher.js` and `../../spect.js` decode: 17 camera, 32 own cell, 49 private board,
  53 / 54 board, 64 border, 69 ghost cells, 241 cipher key, 242 server time.
- `ppv7.js`: `lmPpv7Codec`, the codec of the team relay (`application.socket`): `read16` (PPv7 opcode 16,
  the teammates' records), `read20` and `write20` (opcode 20, a player's nick, skin and colours) and `write9`
  (opcode 9, the Delta room registration). What a record means (the teammate list and its cap, the skin
  cache, the target, the map orientation) and the warnings stay in `../app/app-ppv7.js`. It runs only when
  a relay message arrives or is sent, so its place among the protocol files does not matter for loading.
  Its `v7*` part is Delta's own `/delta7` protocol (handshake, tab registration 1/2, room 9 as Delta's
  `clientTokenTag`, one 16 record, chat 25, wave 45, pong 247, `v7ReadChat`, `v7Without16`), used only by the
  opt-in setting "Team relay: Delta v7 (experimental)" (`relayDeltaV7`, off by default): the relay wrapper
  `../../../standby-server.js` (`v7Transport`) then opens `wss://chat.delt.io/delta7?protocol=v1` instead of `/ws`
  and turns LM's packets into Delta's and back; the application keeps speaking `/ws` packets. The two formats
  never meet on one socket. It never runs server-sent code (248/252), never obeys the freeze (253), never
  sends 133 (local IP) or 134 (mod detector) and sends no subprotocol; a captcha (15), a disconnect (254), no
  registration within 8 s or a close before it puts the page back on `/ws` (one toast, `[Relay] /delta7
  fallback to /ws: <reason>` in the console). No /delta7 form: LM's multibox block, team commands (102, shown
  locally), targeted chat, the 32-bit ids, LM's quadrant answers (41/42; quadrant -1 is sent).
- `registry.js`: `window.lmProtocolAdapters` (one object per family), the adapter choice
  `lmProtocolAdapterFor(conn)` and the shared stream step `lmProtocolStreamMessage(conn, message)`.
- `agario.js`: the agar.io family. `agario` (with the agar.io keys: official servers, delt.io, an Expanding
  Land socket that says so) sends 254 + `master.protocolVersion` and 255 + the client version and starts the
  `ReqPing` timer; `legacy` (no keys: protocol 5-10, Imsolo, Agar2, MultiOgar, private servers) sends 254 +
  `window.customProtol` and 255 + `window.customClient` (cellz.io: also as 80); `raga` (Raga.pw, the agar.io
  protocol with the agar.io keys and its own hello, [LMexpress/protocols/Raga.md](../../../protocols/Raga.md))
  sends 102, 1 + a new host name (`conn._lmRagaHost`), then the 254 / 255 of `agario`, no `ReqPing`; the
  241 key is made from that host name (`../world/packet-dispatcher.js`, `lmGenerateClientKey`'s key text).
- `garix.js`: the opcode-171 handshake and the keepalive started from it (`LM._startGarixPing`,
  `../world/ws-close.js`).
- `sigmally.js`: the `SIG 0.0.1` hello, the opcode map the server answers with, the 5 s ping and the
  Sigmally messages, read through the inverse map (opcode 16 to `_handleSigmallyCellUpdate` and 49 to
  `_handleSigmallyLeaderboard`, both in `../world/private-world-updates.js`).
- `senpa.js`: no client hello (the server's Init comes first), the 5 s ping (opcode 30) and Senpa's own
  little-endian reader of its opcodes; its world update (opcode 20) is walked by `_lmSenpaWorldWalk`
  (`../world/ws-receive.js`).
- Types: `LmProtocolAdapter`, `LmProtocolAdapters`, `LmProtocolFamily` and `LmUnrecordedServerType` in
  `developers/types/connection.d.ts`; `LmWuLayout` and `LmWuLayouts` in `developers/types/world.d.ts`.

## Responsibilities

- Garix, Sigmally and Senpa: the socket itself, `connect(conn, url, seq)` (called by `LM.connect` after its
  resets, seq its `_connectSeq`): it binds the socket through `conn._lmConnBind` / `_lmConnAdopt` and ends
  with `conn._lmConnAfterSocket(true)`; Senpa loads its WASM module once through `window._lmLoader.load`
  with `?v=OgVer` (ARCH-A8). The other families have no connect step (`LM._finishConnect`).
- For each family, the three socket steps of the main connection: `onOpen(conn)` (the handshake and the
  keepalive, called by `LM.onOpen` in `../world/ws-client.js`), `onMessage(conn, message)` (one socket
  message, called by `LM.onMessage` in `../world/ws-receive.js`) and `onClose(conn)` (stop its keepalives,
  called by `LM._clearKeepalives` in `../world/ws-close.js`).
- The stream families (agar.io, legacy, Garix): the agar.io cipher when the connection has a key
  (`conn.protocolKey`; delt.io with its own client version), then `handleMessage`
  (`../world/ws-packet-guard.js`), which records the packet for replays and dispatches it.
- Read the bytes of the world update and the shared opcodes once, for every caller; what a packet means
  (checks, state, warnings) stays with each caller and its connection.

## Invariants

- Family separation. One adapter per family; a family's handshake and message step are in its own file,
  and its `onClose` stops every keepalive the family has, also those started elsewhere on the connection
  (the Garix ping `LM._startGarixPing` in `../world/ws-close.js`, also restarted from DualInfo 161; the
  delt.io and Imsolo / Agar2 0xFE heartbeats of `LM._finishConnect`). `lmProtocolAdapterFor(conn)` decides from the connection's own
  `serverType` and `connectionIntegrity` at every call: Sigmally, Senpa, Garix and Raga.pw by `serverType`,
  else `agario` with integrity and `legacy` without. Both are set in `../world/ws-client.js` (`serverType` by
  `connect()` from the host name, `connectionIntegrity` by `_finishConnect`), not here. Families share
  only code that is the same: `lmProtocolStreamMessage`, `lmWalkWorldLayout` and `lmOpcodeReaders`. A new family adds an adapter and,
  for opcode 16, a layout in `LM._lmWuLay`, never a second walker (Senpa's counted records, with
  `_lmSenpaWorldWalk`, are the one older exception) or a branch in another family's file. No
  Senpa- or Garix-specific features (AGENTS.md); their adapters are kept working as they are.
- Adapters are stable objects made once at load. They keep no connection, cipher, timer or user state
  (that stays on the connection). Each family file adds itself to `window.lmProtocolAdapters`, so only
  `registry.js` has to come before them (`agario.js` and `garix.js` take `lmProtocolStreamMessage` at
  load).
- `_clearKeepalives` calls every family's `onClose` (at each `connect()`, `closeConnection()` and
  `onClose`), whatever the server type is now: `connect()` may already have set the next server's.
- The readers read bytes only: no connection, world or page state, no translation and no counter.
  `lmOpcodeReaders` returns what the packet holds or null when it is too short (`board53` returns the rows
  read and where the board was cut, `ghosts69` the count with `ghosts` null); `lmWalkWorldLayout`
  returns -1 when any section, record, string or end marker does not fit, and changes nothing. Callers
  that change state walk first without `onRec` and apply only after the walk passed (world updates are all
  or nothing: [core/world](../world/README.md)).
- Sigmally and Senpa messages never reach `handleMessage`, so their games are not recorded
  (`LmUnrecordedServerType`, which `node developers/tools/typecheck.js` compares with
  `LM_REPLAY_PROTOCOLS` in `../replay/replay-runtime.js`). Their parsers use the same guard: a message cut
  short is counted by `LM._lmBadPacket` (`invalidPackets`) and dropped.
- The domain boundaries hold here: no DOM, toast or UI
  calls, no calls into `engine/core/app` or `engine/core/ui`, no application quick-respawn internals
  (`._lmQuick*`). The Senpa and Sigmally adapters still break some of these; none is added.

### Delta and LegendWorld compatibility

- Delta is read-only. Its protocol code is a reference, never changed from here: the delt.io handshake
  always sends a real client version (version 0 turns off Delta's cipher, and `sendMessage` waits for its
  241 key), the `ReqPing` timer uses Delta's 3 s cadence, and the Garix keepalive and the Senpa reader
  follow Delta's Garix and Senpa protocol classes. On delt.io, `sendMessage` (`../world/ws-actions.js`)
  sends only the opcodes Delta's server reads; on Raga.pw the same opcodes, and its hello before the 255.
- The LegendWorld (Expanding Land) protocol changes only backward compatibly: Delta and Agar2 clients use
  it too. An Expanding Land connection uses the `agario` adapter only when its socket reports the agar.io
  keys (`socket._lwIntegrity`, read by `LM._finishConnect`), else `legacy`; its world records are read in
  the agar.io layout either way (`_lmWuLegacy` leaves `expandingland` out). New data is added without
  changing what an older client or server reads; an existing opcode or record layout is never changed.
- Relay packets of Legend Mod and Delta keep their own formats. Relay sockets are not game connections and
  have no adapter here, only their byte codec `lmPpv7Codec`, whose wire formats never change (Delta's side: `LMexpress/addons/LmAddonForDelta.user.js`).
- Multibox players on the team relay (#141 item 12, `../app/app-ppv7.js` `_lmTeamUnitsOut` / `_lmTeamUnitsIn`):
  the relay gives each connection one player ID, and its opcode 30 carries one position, that of the player
  you control. Our other living players (P1 while a unit is controlled, P2-P6) follow in a second opcode 30
  sent right after it, once per position send: its first 17 bytes are the same position again (an older
  client, the compatibility userscript and the relay wrapper `standby-server.js` read only those, or set the
  ID at byte 1), then Legend Mod's block: `0x4C`, version 1, a count (at most 5), and per player its slot
  (u8, 1-6), x and y (i32, world units as `lmTeamWorldOut`), mass (u32) and nick (u8 length, at most 15, then
  UTF-16 units). One empty block follows the last player. Receivers show them as `"<owner id>:<slot>"`
  entries (minimap, team list) and drop one missing from its owner's block, after 3 s without a block, or
  when the owner leaves. `reconnect.js` "#141 item 12" checks the sender, the receiver and the old readers.

## Entry points

`window.lmProtocolAdapterFor(conn)`, `window.lmProtocolAdapters.<family>.connect(conn, url, seq)` (Garix,
Sigmally, Senpa) / `onOpen(conn)` /
`onMessage(conn, message)` / `onClose(conn)`, `window.lmProtocolStreamMessage(conn, message)`,
`lmWalkWorldLayout(view, offset, onRec, lay)` (through `LM._lmWorldWalk`), `lmOpcodeReaders.camera17`,
`ownCell32`, `board49`, `board53`, `border64`, `ghosts69`, `cipher241`, `clock242` (and the helpers
`zEnd`, `bytes`, `latin1`), `lmPpv7Codec.read16`, `read20`, `write20`, `write9` (called by
`../app/app-ppv7.js` `readPpv7`, `updateTeamPlayer`, `sendPlayerUpdate` and `sendDeltaRoom`). Each file sets a `window._lmCore_*` flag that the compatibility loader
waits for.

## Verification

`node developers/tests/<name>.js`: `reconnect.js` (the server type of each address, every family's
keepalives cleared on close), `malformed.js`, `loader-contract.js`; `node developers/tools/typecheck.js` and
`node developers/loader/build.js --core --check` after a file is added or moved. No feature in
`developers/tests/fixtures/features.json` lists this folder yet; `node developers/tools/verify.js world`
runs `reconnect.js` and `malformed.js`.
