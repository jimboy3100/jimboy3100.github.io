# lm-server

The Legend Mod player relay (WebSocket, port 63051) and the Player Monitor backend (`/stats`,
`/history/*`, port 63052). It runs with Node on its own host, not on GitHub Pages: `npm install`, then
`npm start` (`node server.js`); `MONITOR_KEY`, `LM_RELAY_MAX_CONNECTIONS`,
`LM_RELAY_GLOBAL_SEARCH_RATE`, `LM_TRUSTED_PROXIES` and `LM_CLOUDFLARE` come from the environment.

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
`developers/types/node-lm-server.d.ts`). `node developers/tests/lmserver.js` runs the generated script
with stand-ins for its modules, process, timers and clock (no database, network or listening port).
