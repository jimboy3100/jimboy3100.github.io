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
`/diag/v1/admin/*` needs the `x-lm-diag-admin` header equal to `LM_DIAG_ADMIN_KEY`, or the Player Monitor's
`x-monitor-key` (compared with `LM_DIAG_MONITOR_KEY_SHA256`, its hash; the Monitor's Bugs page
`monitor/bugs.html` signs in with it; both unset: 503). No address, nick, token or URL is stored; reports are
grouped into one row per incident; batch ids expire after 7 days, reporting sessions after 48 h, unlinked
incidents 90 days after their last report. Publishing to GitHub runs only on an injected client: none is wired
on the host (no token exists), so the queue stays in review. Tests: `node developers/tests/bugintel.js`.

Deployed 2026-12-14 (owner order "do everything"): `lm-diagnostics.service` (user `lm-diag`, `/opt/lm-diagnostics`
with `diagnostics.js`, `diagnostics-service.js` and a copy of better-sqlite3, database
`/var/lib/lm-diagnostics/diagnostics.db`, 192 MB / 25 % CPU caps), secrets in `/etc/lm-secrets/diagnostics.env`
(root, 600: `LM_DIAG_ADMIN_KEY` from `openssl rand -hex 32`, `LM_DIAG_MONITOR_KEY_SHA256` from the monitor key),
nginx `location /diag/` on api.legendmod.ml (no access log, `limit_req zone=diag` 30/min burst 20 from
`/etc/nginx/conf.d/lm-diag-zone.conf`, 20 KB bodies). Kill switch: `systemctl disable --now lm-diagnostics`
(clients drop their batches after 3 retries; gameplay, the relay and the monitor do not depend on it).
Rollback: remove the `location /diag/` block (backup `/root/api.legendmod.ml.diag-bak-*`) and reload nginx.

Legend Legacy career (#259, `career.ts`, `career-service.ts`): a separate process with its own `career.db`, listening on
127.0.0.1 only (`LM_CAREER_PORT`, default 63061), so a slow or stopped career service never touches the relays, the monitor,
gameplay or the official league views. The one owner of the account career records: compact completed lives (the newest 500
per account and namespace, a life older than 30 days or than the pruned boundary is refused), committed Daily Challenges
awards (trophies are the slot weights; one permanent day row per date keeps the collections and stops a second count when
the detailed awards, the newest 2000, are pruned), month/year/all-time aggregates updated in the same transaction, idempotent
batch ids (7 days). `agario` and `el` are separate namespaces. It never sees a login token: only requests that carry
`x-lm-career-gate` equal to `LM_CAREER_GATE_KEY` and the verified account in `x-lm-career-account` (set by the proxy after the
existing account check) are served; accounts are stored as salted hashes (`LM_CAREER_SALT`); either variable unset: 503.
Routes: `POST /career/v1/sync` (16 KiB, 50 lives, 60 awards), `GET /career/v1/me`, `POST /career/v1/profile` (opt-in to the
rankings, private by default), `GET /career/v1/rankings` (published profiles only, cached 60 s and dropped for a namespace when a ranked player's batch adds records there (LL-R24), pages of 50, the first 1000
places, the own rank beyond them; every value is labelled reported), `GET /career/v1/export`, `POST /career/v1/delete`.
Passport, championships and friends (LL-04..LL-06, schema 2, migrated in place): `POST /career/v1/profile` also takes
`ranked`, `friends` and `hide` (challenges, records, titles, history); `GET /career/v1/passport?id=` (a published passport
by its opaque id, or a mutual friend's, self=1 the asker's own; anything else 404; a hidden or missing value is null), `GET /career/v1/compare?id=`
(own and other values, same namespace, mode and period), `GET /career/v1/search?q=` (published nicknames, 20, login
needed), `GET|POST /career/v1/friends` (mutual add, remove, block; both owners' consent; read on open, never polled),
`GET /career/v1/seasons[?season=&category=]` (archived months and years). `archive()` runs hourly in the service: every
ended month and year, a day after its UTC end, once (ranked published profiles, competition ranks, every entrant's place kept (LL-R25; the public season pages show the first 100),
cosmetic titles of `TITLE_RULES`: Golden Legend, Silver, Bronze per month, Hall of Fame and Grandmaster per year).
`premiumOf` (a verified entitlement) only marks `/me`; none exists, so it is unset.
Tests: `node developers/tests/legend-legacy.js`.

Deployed 2026-12-14 (owner order "do everything") at `https://api.legendmod.ml/career/v1/`, phases 1-3 only (schema 1, the
`career.ts` / `career-service.ts` of 9152a93e2; the LL-04..LL-06 routes above are not deployed yet):
- `lm-career.service`: `/opt/lm-career/career-service.js` + `career.js` (and their own copy of `better-sqlite3`), user
  `lm-career`, database `/var/lib/lm-career/career.db` (mode 700), `EnvironmentFile=/etc/lm-secrets/career.env`
  (`LM_CAREER_GATE_KEY`, `LM_CAREER_SALT`, generated on the host, mode 600 root), `MemoryMax=192M`, `CPUQuota=50%`.
- The account gate `career-gate.php` (`/opt/lm-career/gate/`) in its own PHP-FPM, `lm-career-gate.service`
  (127.0.0.1:63062, at most 3 workers, 20 s per request), so a slow login check never takes a worker of lm-settings. It
  requires the one login verifier of the account records, `/opt/lm-auth/verified-account.php` (`lm_verified_account`,
  moved unchanged out of `/opt/lm-settings/index.php`, which now requires it), and answers the verified
  `X-Career-Account` only when the account is the `username`, as lm-settings does.
- nginx (`api.legendmod.ml`, `location /career/v1/`): `auth_request /_career_auth`, then `proxy_pass` to 63061 with
  `x-lm-career-account` (the gate's answer, empty: not passed) and `x-lm-career-gate` (from
  `/etc/lm-secrets/career-gate.nginx`, mode 600 root); `lm-auth`, `username`, `password` and `Cookie` are not passed, a
  client copy of either gate header is replaced. 30 requests a minute per address (burst 20, zone `career`,
  `/etc/nginx/conf.d/lm-career-zone.conf`), 16 KiB bodies.
- Backups: `lm-career-backup.timer` daily at 04:20 UTC, SQLite `.backup` to `/var/backups/lm-career/career-<weekday>.db`
  (7 files, each overwritten after a week, so a deleted career leaves the backups within 7 days). Restore: stop
  `lm-career`, copy a backup over `career.db`, remove `career.db-wal` and `-shm`, start it.
- Rollback: set `SERVICE` in `LMexpress/modules/leagues/legend-legacy.ts` to `''` (the client sends nothing), or remove the
  two nginx locations (backup `/root/nginx-api.legendmod.ml.bak-2026-12-14-career`) and `systemctl disable --now
  lm-career lm-career-gate lm-career-backup.timer`. `/opt/lm-settings.index.php.bak-2026-12-14-career` is
  `index.php` before the verifier moved.


Website analytics (#260, `web-analytics.ts`): `GET /history/website` (behind the same `x-monitor-key` check
as `/history/*`) answers the Monitor's Website tab with Cloudflare Web Analytics aggregates of
www.legendmod.ml and legendmod.ml: visits, page views, referring hosts classified by `classifySource` (AI
assistants, search, social and community, other sites, direct/unknown, own pages), pages, countries,
devices, days, page-load and Core Web Vitals percentiles. Parameters: `range` (`today`, `yesterday`, `7d`,
`30d`, `90d`, `custom` with `from`/`to` as `YYYY-MM-DD`, at most 92 days, not older than about 180 days),
`country` (two letters), `device`, `host`, `path`, `compare=1` (the prior period of the same length),
`refresh=1`. It runs two fixed GraphQL queries (no directives; filters are variables) against
`https://api.cloudflare.com/client/v4/graphql` over IPv4 (the token is limited to the host's IPv4 address),
with a 10 s timeout and a 2 MiB answer cap, caches each filter set 15 minutes (32 sets), shares one call
between concurrent requests, makes at most 30 calls in 10 minutes and serves the last answer marked stale
when Cloudflare fails. Credentials: `CF_ANALYTICS_TOKEN` (an API token with only Account > Account Analytics
> Read) and `CF_ACCOUNT_ID`, from the environment or else from the root-only file `LM_CF_ANALYTICS_ENV`
(default `/etc/lm-secrets/cloudflare-analytics.env`, `KEY=value` lines); never logged and never in an answer.
Missing credentials: the tab says "not configured"; any failure answers only this route. Disable: remove
the file (or the token) and restart `lm-server`. Tests: `node developers/tests/webanalytics.js`.

Website measurement (#260 Stage B, `web-events.ts`, `web-events-service.ts`): the opt-in gaps Cloudflare cannot
measure, in a separate process (`LM_WE_PORT`, default 63063, 127.0.0.1 only; `LM_WE_DATA`, the JSON file of daily
aggregates; `LM_WE_MONITOR_KEY_SHA256`, the SHA-256 of the Player Monitor's key, unset: the admin routes answer 503),
so a slow or stopped intake never touches the relay, gameplay or the Monitor's other pages. `POST /wa/v1/collect`
takes one batch from `lib/lm-web-analytics.js` after the visitor allowed measurement (at most 1 KiB, strict schema,
the site's origins only, 60 batches per address and 6000 in all per 10 minutes, the address only as a salted hash in
memory): entry, visible-time marks (10 s to 30 min), game connection ready, first real play, 5 and 15 minutes of
real play, each sent once per tab session by the browser. A tab the browser duplicates (or opens from this one)
starts with a copy of that tab session and counts its own later marks without a second entry: the counts are
sessions, not unique visitors, and the time cards are not deduplicated across tabs. Stored: daily counters only, by event and campaign code
(registered codes; others "(unregistered)"), landing page group, channel (`classifySource`, AI by provider) and
utm source/medium from fixed lists; at most 4000 keys a day (the rest counted as overflow), kept 366 days. No
session id, address, user agent, account, path or referring host is stored, so there is no per-person data to
export or delete. `GET /wa/v1/admin/report?from=&to=` (UTC days, at most 366), `POST /wa/v1/admin/campaigns`
(`{ code, label }`, at most 200 codes) and `POST /wa/v1/admin/campaigns/delete` (`{ code }`) need `x-monitor-key`
(no key 401, wrong key 403, 20 wrong keys in 10 minutes 429). The counters are written at most once a minute and on
stop, to a temporary file that replaces the old one. Disable: set `COLLECT` in `lib/lm-web-analytics.ts` to `''`
or `systemctl disable --now lm-web-events` and remove the nginx location `/wa/` (the client then fails silently).
