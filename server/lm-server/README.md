# lm-server

The Legend Mod player relay (WebSocket, port 63051) and the Player Monitor backend (`/stats`,
`/history/*`, port 63052). It runs with Node on its own host, not on GitHub Pages: `npm install`, then
`npm start` (`node server.js`); `MONITOR_KEY`, `LM_RELAY_MAX_CONNECTIONS`,
`LM_RELAY_GLOBAL_SEARCH_RATE`, `LM_TRUSTED_PROXIES`, `LM_CLOUDFLARE` and `LM_MODERATION_KEY` come from the
environment.

Client addresses (stored, geolocated, rate limited): `X-Forwarded-For` and `X-Real-IP` are believed only
when the connection comes from a trusted proxy, `LM_TRUSTED_PROXIES` (comma-separated addresses or CIDR
ranges; default `127.0.0.1,::1`, a local nginx). The address kept is the right-most `X-Forwarded-For`
entry that is not a trusted proxy. `CF-Connecting-IP` is read only with `LM_CLOUDFLARE=1`, and also only
from a trusted proxy: with Cloudflare connecting straight to Node, list Cloudflare's ranges in
`LM_TRUSTED_PROXIES`. Any other connection is stored by its own socket address.

`/stats` and `/history/*` need the `x-monitor-key` header. Wrong keys count per address: after 60 in
10 minutes every monitor request from that address answers 429 (the right key included) until the
window ends. The relay's `players_list` answer carries no clan tag (nickname, server, agario_level,
country, isPlaying, updated, hidecountry, extra.ip_info.country); the tag and its hash stay in `/stats`
and `/history`, behind the key.

`server.ts` is the source; `server.js` is generated from it and is the file the host runs. Edit
`server.ts`, then run `node developers/tools/build-node-typescript.js --write` (its own strict project
`developers/tsconfig.lm-server.json`; the npm modules it uses are declared in
`developers/types/node-lm-server.d.ts`).

Moderation (#130, `moderation.ts`): the one store of the ban list, in the same `lm.db` (tables
`moderation_restrictions`, `moderation_events`, `moderation_idempotency`, `moderation_meta`).
`GET /moderation/me?provider=agar&subject=<UID>` answers that UID's public state only (no key; 600 reads
per address in 10 minutes). `GET /moderation/bans` (`status=active|all`, `limit` up to 200, `cursor`,
`subject`), `POST /moderation/bans` (`{ subjectId, provider?, scope?, reason?, note?, durationMs? |
expiresAt? }`, none = permanent) and `POST /moderation/bans/<id>/revoke` (`{ expectedRevision?, reason? }`)
need the `x-lm-admin` header equal to `LM_MODERATION_KEY` (unset: 503; no header 401, wrong key 403,
the 21st wrong key from an address in 10 minutes 429) and the writes an `Idempotency-Key` header (the
same key replays the committed answer, with another request it is a 409). One active restriction per
subject (a second one 409); expiry is checked on every read with the server clock. An admin record carries
`reason`, `note`, `source`, `createdAt`, `updatedAt`, `expiresAt` (null = permanent), `revokedAt`, `revokeReason`,
`revision` and `active`. The relay sends
`{ type: "restriction", ... }` with the own public state only to a socket whose `update_details`
carried a restricted `agarioUID`, once per change. `node import-bans.js <legacy-list.json> [--write]`
imports the old lm-settings list once (dry run without `--write`; run it with the server stopped).

Bug Intelligence (#254, `diagnostics.ts`, `diagnostics-service.ts`): a separate process with its own
`diagnostics.db`, listening on 127.0.0.1 only (`LM_DIAG_PORT`, default 63060; nginx gives HTTPS), so a slow
or stopped diagnostics service never touches the relay or gameplay. `POST /diag/v1/report` takes one opt-in
batch (at most 16 KiB, strict versioned schema, anything else is a 400 and nothing is kept); the admin API
`/diag/v1/admin/*` needs the `x-lm-diag-admin` header equal to `LM_DIAG_ADMIN_KEY` (unset: 503). No address,
nick, token or URL is stored; reports are grouped into one row per incident; batch ids expire after 7 days,
reporting sessions after 48 h, unlinked incidents 90 days after their last report. Publishing to GitHub runs
only on an injected client: none is wired on the host, and nothing is deployed until the owner approves the
endpoint, the credential and the publishing policy. Tests: `node developers/tests/bugintel.js`.
