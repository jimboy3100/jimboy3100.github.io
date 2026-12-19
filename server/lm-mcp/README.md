# lm-mcp: the Legend Mod MCP server

A public, read-only [Model Context Protocol](https://modelcontextprotocol.io) server (#324). Anyone can connect
their own assistant (any MCP client) and ask about Legend Mod:

- **Players:** how to install it, what a setting does, which hotkey does what, how double split or Full Map works.
- **Developers:** where something is defined, who calls it, what changed recently, which issues are open.

Answers come from the **current code**, not from a written knowledge base. The server keeps its own clone of this
repository, pulls `master` every 5 minutes and hands the assistant the real definitions and code sections; the
assistant's own model reads and explains them. The server never calls a model, uses no paid API and stores
nothing about its users.

## Connect

URL: **`https://api.legendmod.ml/mcp`** (Streamable HTTP, no login).

Add it wherever your assistant accepts a custom connector or remote MCP server, with no authentication:

- **Assistant apps with custom connectors:** Settings > Connectors (or Apps & Connectors) > add a custom
  connector and paste the URL. ChatGPT needs developer mode (Settings > Apps & Connectors > Advanced).
- **Editors and command-line clients (Cursor, VS Code and others):** add an HTTP MCP server with the URL, for
  example `{ "mcpServers": { "legend-mod": { "url": "https://api.legendmod.ml/mcp" } } }`.

Then ask normally, or pick one of the two prompts the server offers:

| Prompt | Use |
| --- | --- |
| `legend-mod-guide` | Answer as a game guide in player terms: work it out from the code, cite setting and hotkey names, never invent features. |
| `legend-mod-developer` | Work on the code: includes the current `AGENTS.md` from the clone and asks for code and graph lookups before guessing. |

## Tools

All tools are read-only.

| Tool | What it returns |
| --- | --- |
| `features` | Settings from `defaultmapsettings` and `LM_SETTINGS_SCHEMA` (found by content, now `LMexpress/engine/core/settings/map-settings.ts`): key, English label, default, section, range or choices, code comment. |
| `hotkeys` | Every entry of `hotkeysCommand` (now `LMexpress/engine/hotkeysCommand.ts`): id, English label, default key, type. |
| `install` | The install guide section of `index.html` as text with its links, and the main userscript header. |
| `explain_feature` | For a feature named in player terms: its UI texts, matching settings and hotkeys, and the code sections behind it. |
| `search` | Literal or regex search, generated files skipped unless asked, at most 200 lines. |
| `read` | A file or line range (400 lines or 48 KB per call). |
| `outline` | The symbols of a file. |
| `def`, `callers`, `callees` | Lookups in the server's symbol index (below). |
| `recent_changes` | `git log` of the clone, optionally by path or message text. |
| `issues` | Public GitHub issues, unauthenticated and cached 10 minutes. |
| `health` | Aggregate health figures per version and day (sessions, hours, freezes, stalls, incidents by category, rates per 100 sessions), from the diagnostics service on 127.0.0.1:63064 (not exposed by nginx); cached 60 s. |

English labels come from `developers/i18n/src/*.json`. Every answer is capped at 64 KB.

`health` reads the diagnostics service's aggregate-only port (`LM_DIAG_SUMMARY_PORT`, default 63064, 127.0.0.1 only and
not proxied by nginx; `LM_MCP_HEALTH_URL` here). The database itself stays private to `lm-diagnostics.service`.

## Design

- **Clone:** `/opt/lm-mcp/repo`, a shallow clone (`--depth 1`, deepened by 300 commits for `recent_changes`)
  owned by the service user. A thread runs `git pull --ff-only` every `LM_MCP_REFRESH_SECS` seconds and
  rebuilds the index when `HEAD` changes.
- **Symbol index:** `graphify-out/` is not committed, so the server builds its own compact index at each new
  `HEAD`: it scans the TypeScript, JavaScript (a `.js` next to its `.ts` is skipped as generated) and Rust
  sources, masks strings, comments and regex literals, and records definitions (functions, methods, classes,
  top-level variables, types) with line ranges and call edges by name. Generated bundles, vendored code,
  `agario/` and `quarantine/` stay searchable but are not indexed. About 1,800 files, 39,000 symbols and
  108,000 edges build in 2 to 5 seconds; the process uses about 25 MB of RAM.
- **Confinement:** every path is relative, without `..` or `.git`, and after canonicalisation (symlinks
  resolved) must still lie inside the clone. Files over 4 MB and binary files are refused.
- **Transport:** stateless Streamable HTTP with JSON responses (`rmcp`), no sessions kept in memory, request
  bodies up to 64 KB, `Host` checked against `LM_MCP_HOSTS`. nginx limits each address to 120 requests a
  minute (burst 60).

## Build

Rust 1.88 or newer. Dependency versions are pinned in `Cargo.toml` and `Cargo.lock`.

```sh
cargo test             # path confinement, size caps, parsers, index
cargo build --release  # target/release/lm-mcp, about 6 MB
```

Run it against any checkout: `LM_MCP_REPO=/path/to/jimboy3100.github.io LM_MCP_REFRESH_SECS=0 ./lm-mcp`, then
point a client at `http://127.0.0.1:63070/mcp`.

| Variable | Default |
| --- | --- |
| `LM_MCP_REPO` | `/opt/lm-mcp/repo` |
| `LM_MCP_BIND` | `127.0.0.1:63070` |
| `LM_MCP_HOSTS` | `api.legendmod.ml,localhost,127.0.0.1` |
| `LM_MCP_REFRESH_SECS` | `300` (`0` never pulls) |
| `LM_MCP_GITHUB_REPO` | `jimboy3100/jimboy3100.github.io` |

## Deploy (the VPS behind api.legendmod.ml)

```sh
# once: user, clone, unit, nginx
useradd --system --home-dir /opt/lm-mcp --no-create-home --shell /usr/sbin/nologin lm-mcp
git clone --depth 1 --branch master https://github.com/jimboy3100/jimboy3100.github.io /opt/lm-mcp/repo
git -C /opt/lm-mcp/repo fetch --deepen=299
git -C /opt/lm-mcp/repo config pack.threads 1; git -C /opt/lm-mcp/repo config pack.windowMemory 32m
chown -R lm-mcp:lm-mcp /opt/lm-mcp/repo
cp deploy/lm-mcp.service /etc/systemd/system/ && systemctl daemon-reload && systemctl enable lm-mcp
cp deploy/lm-mcp-zone.conf /etc/nginx/conf.d/
# add deploy/nginx-location.conf to the api.legendmod.ml server block before `location /`, then
nginx -t && systemctl reload nginx

# each update: build from this folder (copied to /opt/lm-mcp/src), install the binary, restart
nice cargo build --release
install -m 755 target/release/lm-mcp /opt/lm-mcp/bin/lm-mcp && systemctl restart lm-mcp
```

The unit runs as `lm-mcp` with `MemoryMax=200M`, `Restart=on-failure`, a read-only file system except the
clone, and listens on `127.0.0.1:63070` only. Logs: `journalctl -u lm-mcp` (one line per index build).
