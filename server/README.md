# server/

Source of the services behind Legend Mod that run on their own hosts, not on GitHub Pages. The site never
loads these files; `robots.txt` keeps the folder out of search.

| Folder | What it holds |
| --- | --- |
| [`lm-server/`](lm-server/README.md) | The player relay (WebSocket, port 63051) and the Player Monitor backend (`/stats`, `/history/*`, port 63052); separate processes: Bug Intelligence (`diagnostics-service.ts`) and the Legend Legacy career store (`career-service.ts` and its account gate `career-gate.php`, #259, deployed behind `https://api.legendmod.ml/career/v1/`). `server.ts` is the source; `server.js` is generated from it by `node developers/tools/build-node-typescript.js --write` and is the file the host runs (`npm start`). |
| [`lm-team-relay/`](lm-team-relay/README.md) | The agile Rust team chat and minimap relay (`127.0.0.1:63053` behind `wss://api.legendmod.ml/team-ws`, `lm-team-relay.service`). Supports the legacy `/ws` binary protocol plus v7-style extras (`opcode 43 -> 16` quadrant rotation sync). |
| [`lm-mcp/`](lm-mcp/README.md) | The read-only Legend Mod MCP server (Rust, #324): any assistant connects to `https://api.legendmod.ml/mcp` and answers player and developer questions from the live code (`127.0.0.1:63070`, `lm-mcp.service`, own clone of this repository pulled every 5 minutes). |
| [`lmsettings-master/`](lmsettings-master/README.md) | The older PHP settings store (`index.php`). The deployed store is `/opt/lm-settings/index.php` on the host, which is not tracked here. Since 2026-12-13 a logged-in request (`lm-auth`) may add `lm-record: daily-challenges` to use that account's separate Daily Challenges award record (256 KiB; other names are refused, requests without the header are unchanged). A write of that record is merged on the server (#223 DC-R01): under an exclusive lock of the record (waited for at most 2 s, else 503) the stored record is read, the posted awards whose id it lacks are added (a stored award is never replaced), the newest 2000 are kept, the result is written through a temporary file and a rename and answered as JSON; a posted record that is not v1 is 400, a stored record of another scope or format is never overwritten (409). Since 2026-12-14 the login check (`lm_verified_account`) lives unchanged in `/opt/lm-auth/verified-account.php`, which `index.php` and the Legend Legacy career gate both require; the previous file is kept as `/opt/lm-settings.index.php.bak-2026-12-14-career` (the newest backup only; rollback: copy it back over `/opt/lm-settings/index.php`). |
| [`private-servers/`](private-servers/README.md) | Where the source of the private game servers lives. |

These folders sat in `server-side/server-side/` until 2026-11-29 and under `quarantine/` until 2026-12-06;
`developers/audit/manifest.json` records the move. The host deploys from its own copy, so no copy stays at
the old address.
