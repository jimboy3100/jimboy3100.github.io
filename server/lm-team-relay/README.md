# Legend Mod Agile Team Relay (`lm-team-relay`)

High-throughput, memory-safe Rust WebSocket relay (`tokio` + `tokio-tungstenite`) deployed behind `nginx` at `wss://api.legendmod.ml/team-ws` (`127.0.0.1:63053`).

## Protocol Coverage

- **Legacy `/ws` protocol (full failover & standalone transport):**
  - `0` (assigned PID greeting), `1` (live/ack), `2` (death, clears active position/quadrant), `3` (join), `4` (explicit room peer snapshot refresh on promotion), `5` (protocol version), `9` (Delta-format 5-string room registration), `10..18` (UTF-16 metadata & room fields: nick, clan tag, skin URL, colors, party token, server token, region, mode), `20` (metadata broadcast/cached snapshot), `30` (position + mass, including `0x4C` Multibox multi-unit suffix), `41`/`42` (sector orientation request/response), `45` (waves & commander pings with sender echo), `100` (team chat, team commands, and targeted DMs with sender echo), text `"1"` keepalive.
- **Additional v7-style extras (side-by-side over Rust while Delta `/ws` is primary, and preserved during failover):**
  - `opcode 43` -> rich `opcode 16` teammate rotation quadrant (`0..3`, `top & 8`): supports standalone PIDs and primary Delta PID aliases (`delta_pid`). Transitioning `delta_pid` back to `0` on promotion automatically emits `opcode 12` removing the obsolete Delta alias.
  - `opcode 44` -> rich `opcode 16` extended player metadata: carries ephemeral session `tab_id` (`down & 1`) and native Agar.io `pSkin` (`down & 16`, including explicit `len = 0` clearing on skin removal). Unauthenticated client-supplied account IDs are not stored or rebroadcast (`REL-10`).
  - `opcode 246` / `247`: binary WebSocket ping/pong (`[246][u32 seq]` -> `[247][u32 seq]`).
- **Diagnostics:**
  - `GET /health` / `GET /team-ws/health` JSON counters (`connections`, `rooms`, `rejected_per_ip`, `rejected_capacity`, `rejected_rate`, `dropped_outbound`, `uptime_sec`).

## Safety & Resource Bounds

- Zero `unsafe` Rust code (`#![forbid(unsafe_code)]`).
- Bounded per-connection outbound queue (`128` frames, non-blocking `try_send` so stalled clients never block peers).
- Global connection cap (`20,000`), per-IP connection cap (`16`, `x-real-ip` / `x-forwarded-for` behind nginx), token-bucket ingress rate limiting (`60` burst, `35/s` refill), maximum frame/message size (`4096` bytes; position cap `512`), room snapshot cap (`250`), and `75s` idle timeout.
- Rewrites sender PID on `20`, `30`, `42`, `45`, `100` from server-assigned state (`1..=65535`) to prevent ID spoofing across rooms.

## Build & Run (VPS)

```bash
cargo test --release
cargo build --release
HOST=127.0.0.1 PORT=63053 ./target/release/lm-team-relay
```
