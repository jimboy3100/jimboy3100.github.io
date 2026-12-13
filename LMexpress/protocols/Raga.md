# Raga.pw

Raga.pw game servers speak the agar.io protocol (the agar.io keys and cipher, LZ4-compressed 255
packets, the world update with extended flags) with their own hello, key text and opcode 102 channel.
Legend Mod reads them with the agar.io family (`LMexpress/engine/core/protocols/agario.ts`, adapter
`raga`). Delta's client (`js/Providers/Protocols/ProtocolRaga.ts`, `Raga.Api.ts`) was the reference;
nothing of Delta is changed or copied.

## Finding a server

| Request | What |
| --- | --- |
| `GET https://minions.raga.pw/ragamode/config` | JSON: `gameModes` (`id`, `type`, `fullName`, `shortName`), `skins` (`ident`, `url`) |
| `POST https://minions.raga.pw/ragamode/findServer`, body `gameMode=<type>` | the game server's `wss://` address as text |

Legend Mod (`LMexpress/engine/core/boot/runtime-globals.ts`):

- Raga.pw is not in the Private list (owner 2026-12-13, #231): the list neither shows its modes nor asks
  for its config or `findServer`; a saved Raga pick starts on Expanding Land FFA (5001). A Raga address
  joined by a direct link (`?sip=`) or the Join box still plays with the protocol below;
- a Raga connection's world update asks for the config once per page (after a failed request at most
  every 30 s) for its skins (`lmRagaSkinUrl`; `lmRagaParseConfig` keeps modes with an id 0-999 and a type
  of letters, digits, `-` and `_`, and https skins); the request ends after 8 s at the latest and nothing
  on a gameplay path waits for it.

A game server is recognised by its host name (`raga.pw` or a subdomain: `_lmConnResolve` in
`ws-client.ts`, server type `raga`). The connection uses the agar.io keys (`connectionIntegrity`) but is
not an official server (`integrity` false: no agar.io login token and no account requests; the 102
packets those would send are not sent there, see Messages).

## Handshake

All values little-endian.

1. Client hello, before any other packet and not ciphered: `u8 102, u8 1, host name (ASCII), u8 0`.
   The host name is `live-arena-` + up to 6 random letters or digits + `WVdkaGNpNXBidz09` (base64 of the
   base64 of `agar.io`). A new one for each socket (`conn._lmRagaHost`).
2. `u8 254, u32 protocol version` and `u8 255, u32 client version`: the agar.io values (`agarHello`).
3. Server `241`: `u32 protocol key`, then the server version, zero-terminated. The client key is the
   agar.io hash of the host name of step 1 followed by the version (`lmGenerateClientKey` with its key
   text), not of the URL's host. Received packets are deciphered with `protocol key ^ client version`,
   sent ones ciphered with the client key from then on, as on agar.io.

## Messages

- Read as on agar.io: 16 (world update; layout `agar`), 17, 18, 20, 32, 49 / 53 / 54, 64 (the server's
  border, read as on the generic private servers and delt.io: every border taken, no 14142 map), 69,
  226 (answered with 227), 241, 242, 255.
- 102 is Raga's own channel (its account, minions and settings), not agar.io's protobuf envelope: it is not
  read (`_lmOp102`).
- Sent: as on delt.io only the opcodes 0, 1, 16, 17, 18, 19, 21, 22, 226, 227, 254, 255
  (`sendMessage`, `ws-actions.ts`), plus the hello of step 1 before the 255. No chat (99), no 102.
- Skins: `%rm_<name>` is `https://minions.raga.pw/ragamode/skins/normal/rm_<name>`; another `%<ident>` is
  the config's skin of that ident once the config is loaded; anything else as it is (`lmRagaSkinUrl`).

## Not supported

- Multibox units, the in-game spectator and Full Map: their sockets (`spect.js`) speak only the agar.io
  handshake, so they are refused on Raga.pw as on Sigmally and Senpa (`Spect._lmNoUnitServer`).
- Raga's own features over 102: minions, pause, its settings and coins.
- A captcha request (85 / 87): its answer is not among the opcodes sent there, so it goes unanswered.
  Nothing is bypassed or worked around.
- The server browser (`engine/core/ui/server-browser.ts`) scans and probes agar.io regions only; Raga's
  modes are listed in the Private list instead.
