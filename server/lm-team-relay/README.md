# Legend Mod Agile Team Relay (`lm-team-relay`)

High-throughput, memory-safe Rust WebSocket relay (`tokio` + `tokio-tungstenite`) deployed behind `nginx` at `wss://api.legendmod.ml/team-ws` (`127.0.0.1:63053`).

## Purpose

- Implements Legend Mod's legacy `/ws` binary protocol (`0`, `1`, `2`, `3`, `5`, `9`, `10..18`, `20`, `30` with `0x4C` Multibox suffix, `41`, `42`, `45`, `100`, `"1"` keepalive) so team chat, minimap positions, waves, and sector queries work natively.
- Implements v7-style extras needed by Legend Mod:
  - `opcode 43` -> `opcode 16` teammate `quadrant`/`lbgpi` (`0..3`) map-rotation synchronization (supports both standalone fallback PIDs and primary Delta PID aliases when running side-by-side in agile extras mode).
- Serves `GET /health` JSON diagnostics on the same listener (`https://api.legendmod.ml/team-ws/health`).

## Safety & Resource Bounds

- Zero `unsafe` Rust code (`#![forbid(unsafe_code)]`).
- Bounded per-connection outbound queue (`128` frames, non-blocking `try_send` so stalled clients never block peers).
- Global connection cap (`20,000`), per-IP connection cap (`16`), token-bucket ingress rate limiting (`60` burst, `35/s` refill), maximum frame/message size (`4096` bytes), and `75s` idle timeout.
- Rewrites sender PID on `20`, `30`, `42`, `45`, `100` from server-assigned state (`1..=65535`) to prevent ID spoofing across rooms.

## Build & Run (VPS)

```bash
cargo test --release
cargo build --release
HOST=127.0.0.1 PORT=63053 ./target/release/lm-team-relay
```
