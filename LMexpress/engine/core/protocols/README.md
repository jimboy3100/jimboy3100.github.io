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
  the teammates' records), `walk16`, `read20` and `write20` (opcode 20, a player's nick, skin and colours), `write9`
  (opcode 9, the Delta room registration) and `modeLabel`. Supported team transports are Delta `/ws` (`chat.delt.io/ws`)
  and the Agile auxiliary/failover relay (`api.legendmod.ml/team-ws` via `../../../standby-server.js`); the experimental
  `/delta7` transport has been retired and removed. What a record means (the teammate list and its cap, the skin
  cache, the target, the map orientation) and the warnings stay in `../app/app-ppv7.js`. It runs only when
  a relay message arrives or is sent, so its place among the protocol files does not matter for loading.
- `registry.js`: `window.lmProtocolAdapters` (one object per family), the adapter choice
  `lmProtocolAdapterFor(conn)` and the shared stream step `lmProtocolStreamMessage(conn, message)`.
- `agario.js`: the agar.io family. `agario` (with the agar.io keys: official servers, an Expanding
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
- `deltio.js`: delt.io, Delta's own protocol (its server's ProtocolDelta), ported from Delta's source with its
  author's permission (owner order 2026-12-15). The socket's subprotocol is a fingerprint of Delta's form
  (`lmDeltio.fingerprint`, kept in the stored document's section `lmDeltioFp`); the hello is [126][u32 123456] then [255][u32 47]
  (plain), every later packet xored with murmur2(host + "47", 255), the key stepped per packet; the 241
  Handshake challenge is answered with Delta's `algorithmHandshake`, a Tamper with the timer class, remote code
  (241 Repl, 251) is never run; Delta's 226 / 227 ping goes with the traffic. One codec (`window.lmDeltio`)
  for the main connection (`adapters.deltio`, `sendMessage` of `../world/ws-actions.js`) and a multibox unit
  (`../../spect/unit-socket.js`): Delta's messages become the agar.io packets `handleMessage` reads (world update
  16 with counted eat / remove lists, colours and names from the player table 7, own cells of the player ids of
  62 announced as 32, leaderboard 53 as agar.io rows; 17, 64, 69 as they are), and the player's spawn, cursor,
  split and feed become Delta's. Owner rules there: no bots and no autoplay (the bot opcodes are never sent,
  `lmSetAutoPlay` and the autoplay getter stay off: `lmDeltio.noAuto`), at most 2 players (P1 and one unit:
  `lmMbCapacity`, `lmDeltio.unitAllowed`), no spectators. A close 1007 (the server refused this client) does not
  retry; before the server's border it hides that Private list entry for the session (`_lmDeltioListHide`).
  Every refusal or failure is logged with `[delt.io]`.
  `LM.delta` (same file, one owner) is the player's Delta account and P1's Delta items, for the Delta HUD panel:
  `account.signIn(email, password)`, `signUp(email, password, name)`, `signInGoogle()`, `signOut()`, `refresh()`,
  `signedIn`, `name`, `pending` call Delta's better-auth at `api.delt.io/api/auth` as Delta's client does
  (credentials included, bearer token, `set-auth-token`); the token is kept only in `lmDeltaAuth` (sensitive, never
  exported or synced) and sent as Delta's [100][token\0] after the hello of every delt.io player socket.
  `inventory` (items with counts and cooldowns, buffs, last use result; from 71-73, 76), `useItem(id)`,
  `unuseItem(id)`, `toggleBuff(family)` (Delta's 70 / 74 / 75), `openShop()`, `supporter`, `useCodes`, and
  `on('account' | 'items' | 'supporter', fn)` (returns its remover).
- `senpa.js`: no client hello (the server's Init comes first), the 5 s ping (opcode 30) and Senpa's own
  little-endian reader of its opcodes; its world update (opcode 20) is walked by `_lmSenpaWorldWalk`
  (`../world/ws-receive.js`).
- Types: `LmProtocolAdapter`, `LmProtocolAdapters`, `LmProtocolFamily` and `LmUnrecordedServerType` in
  `developers/types/connection.d.ts`; `LmWuLayout` and `LmWuLayouts` in `developers/types/world.d.ts`.

## Responsibilities

- Garix, Sigmally, Senpa and delt.io: the socket itself, `connect(conn, url, seq)` (called by `LM.connect` after its
  resets, seq its `_connectSeq`): it binds the socket through `conn._lmConnBind` / `_lmConnAdopt` and ends
  with `conn._lmConnAfterSocket(true)`; Senpa loads its WASM module once through `window._lmLoader.load`
  by its plain URL (ARCH-A8). The other families have no connect step (`LM._finishConnect`).
- For each family, the three socket steps of the main connection: `onOpen(conn)` (the handshake and the
  keepalive, called by `LM.onOpen` in `../world/ws-client.js`), `onMessage(conn, message)` (one socket
  message, called by `LM.onMessage` in `../world/ws-receive.js`) and `onClose(conn)` (stop its keepalives,
  called by `LM._clearKeepalives` in `../world/ws-close.js`).
- The stream families (agar.io, legacy, Garix): the agar.io cipher when the connection has a key
  (`conn.protocolKey`), then `handleMessage`
  (`../world/ws-packet-guard.js`), which records the packet for replays and dispatches it.
- Read the bytes of the world update and the shared opcodes once, for every caller; what a packet means
  (checks, state, warnings) stays with each caller and its connection.

## Invariants

- Family separation. One adapter per family; a family's handshake and message step are in its own file,
  and its `onClose` stops every keepalive the family has, also those started elsewhere on the connection
  (the Garix ping `LM._startGarixPing` in `../world/ws-close.js`, also restarted from DualInfo 161; the
  Imsolo / Agar2 0xFE heartbeat of `LM._finishConnect`). `lmProtocolAdapterFor(conn)` decides from the connection's own
  `serverType` and `connectionIntegrity` at every call: Sigmally, Senpa, Garix, delt.io and Raga.pw by `serverType`,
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

- Delta's repository is read-only (never changed, committed or fetched from here); its author gave Legend Mod
  his code to use (owner 2026-12-15): `deltio.js` ports Delta's protocol with a header naming the source files.
  The `ReqPing` timer uses Delta's 3 s cadence, and the Garix keepalive and the Senpa reader follow Delta's Garix
  and Senpa protocol classes. On Raga.pw, `sendMessage` (`../world/ws-actions.js`) sends only the opcodes its
  server reads, and its hello before the 255.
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
