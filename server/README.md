# server/

Source of the services behind Legend Mod that run on their own hosts, not on GitHub Pages. The site never
loads these files; `robots.txt` keeps the folder out of search.

| Folder | What it holds |
| --- | --- |
| [`lm-server/`](lm-server/README.md) | The player relay (WebSocket, port 63051) and the Player Monitor backend (`/stats`, `/history/*`, port 63052). `server.ts` is the source; `server.js` is generated from it by `node developers/tools/build-node-typescript.js --write` and is the file the host runs (`npm start`). `node developers/tests/lmserver.js` tests it. |
| [`lmsettings-master/`](lmsettings-master/README.md) | The older PHP settings store (`index.php`). The deployed store is `/opt/lm-settings/index.php` on the host, which is not tracked here. |
| [`private-servers/`](private-servers/README.md) | Where the source of the private game servers lives. |

These folders sat in `server-side/server-side/` until 2026-11-29 and under `quarantine/` until 2026-12-06;
`developers/audit/manifest.json` records the move. The host deploys from its own copy, so no copy stays at
the old address.
