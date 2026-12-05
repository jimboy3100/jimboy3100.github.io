# lm-server

The Legend Mod player relay (WebSocket, port 63051) and the Player Monitor backend (`/stats`,
`/history/*`, port 63052). It runs with Node on its own host, not on GitHub Pages: `npm install`, then
`npm start` (`node server.js`); `MONITOR_KEY`, `LM_RELAY_MAX_CONNECTIONS` and
`LM_RELAY_GLOBAL_SEARCH_RATE` come from the environment.

`server.ts` is the source; `server.js` is generated from it and is the file the host runs. Edit
`server.ts`, then run `node developers/tools/build-node-typescript.js --write` (its own strict project
`developers/tsconfig.lm-server.json`; the npm modules it uses are declared in
`developers/types/node-lm-server.d.ts`). `node developers/tests/lmserver.js` runs the generated script
with stand-ins for its modules, process, timers and clock (no database, network or listening port).
