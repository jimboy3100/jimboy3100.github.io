# Legend Mod Agile Team Relay (`lm-team-relay`)

Rust WebSocket relay using Tokio and Tokio Tungstenite. The default local bind is
`127.0.0.1:63053`; the intended deployment is behind nginx. The published
service URL is `wss://api.legendmod.ml/team-ws`. A source build or passing local
tests does not establish which executable or configuration is running in production.

## Transport modes and protocol

The client wrapper in `LMexpress/standby-server.ts` supports two Agile modes:

- **Delta primary / Agile extras:** Delta handles the legacy team relay while
  Agile supplies rotation, extended teammate metadata, shop effects and Agile
  commands. The client maintains separate transport identities and associates
  Delta aliases with Agile records where supported.
- **Agile full mode:** Agile carries legacy team traffic as well as extras.
  When the existing auxiliary socket is promoted, the client replays its
  registration/state and requests a room snapshot using opcode 4. A reconnect
  uses the new connection's assigned identity; the client must not reuse
  obsolete transport PIDs.

- Zero `unsafe` Rust code (`#![forbid(unsafe_code)]`).
- Bounded per-connection FIFO (128 ordinary frames plus a separate bounded snapshot allowance). Queue admission is nonblocking; forced delivery recovery discards the obsolete queue and reconnects. Graceful service shutdown instead seals admission and drains existing frames within the shutdown budget.
- Global connection cap (`20,000`), per-IP connection cap (`16`, `x-real-ip` / `x-forwarded-for` behind nginx), token-bucket ingress rate limiting (`60` burst, `35/s` refill), maximum frame/message size (`4096` bytes; position cap `512`), room snapshot cap (`250`), and `75s` idle timeout.
- Rewrites sender PID on `20`, `30`, `42`, `45`, `100` from server-assigned state (`1..=65535`) to prevent ID spoofing across rooms.

### Legacy and Agile records

| Opcode | Function |
| --- | --- |
| 0, 1, 2, 3, 5 | Assigned PID greeting, live/ack, death, join and version |
| 4 | Explicit room snapshot refresh (including promotion) |
| 9 | Delta-format five-string room registration |
| 10–18 | UTF-16 metadata and room fields |
| 20 | Metadata broadcast / cached snapshot |
| 30 | Position and mass, including the `0x4C` Multibox suffix |
| 41, 42 | Sector orientation request / response |
| 43 | Quadrant synchronization, translated into rich server opcode 16 |
| 44 | Extended metadata (session tab identity and native skin; explicit skin clear supported), translated into rich server opcode 16 |
| 45 | Waves and commander pings, with sender echo |
| 46 | Server-scoped shop special effects; empty effect means clear |
| 47 | Clan-room Agile commands: tactical/UI commands, moderator notices and invitations |
| 100 | Team chat, team commands and targeted DMs, with sender echo |
| 246, 247 | Binary ping / pong |
| Text `1` | Keepalive |

Opcode 46 is scoped to the game server, not the clan tag. A server change or
departure invalidates the old server's effect; a same-server clan-tag change
does not by itself end that effect. An entering client receives active effect
records from the server snapshot. Opcode 47 is room-scoped. Moderator notices
require authorization and credentials are not forwarded. Unauthenticated
client-supplied account identifiers are not stored or rebroadcast.

## Lifecycle and delivery

Transport membership and in-game alive state are separate. A player dying does
not leave the chat room. The starting implementation caches position and
metadata, filters snapshot positions by alive state, and clears cached position
and quadrant on death. A game-server change clears world-specific position,
orientation and special effects; a same-server clan-tag switch preserves valid
world state. The room snapshot includes cached metadata before position where
available and can include extras-only peers. The explicit refresh path uses
opcode 4.

The starting delivery policy is bounded, nonblocking FIFO enqueue. A sender
echo is not a recipient delivery acknowledgment. The starting implementation
counts failed outbound enqueue attempts; it does not guarantee complete
snapshots or recovery on every queue overflow. Likewise, the starting process
shutdown stops accepting connections but does not yet guarantee a bounded
connection-task drain. Prompt remote death/clear synchronization, complete
snapshot-or-recover semantics, ordered dispatch and supervised shutdown are
tracked in issue #189. Update these descriptions when the corresponding
changes are integrated and verified; do not treat them as implemented merely
because they appear in the acceptance criteria.

## Safety and resource bounds

- Zero `unsafe` Rust code in this crate (`#![forbid(unsafe_code)]`).
- Starting outbound queue: 128 frames per connection; nonblocking `try_send`.
- Starting snapshot cap: 250 peer records, independently of queue capacity.
- Starting global/per-IP connection limits: 20,000 / 16; token-bucket ingress
  burst 60, refill 35/s; maximum frame/message 4096 bytes; position cap 512
  bytes; idle timeout 75 seconds.
- Shared immutable binary buffers and existing room/server indexes are
  intentional. Preserve bounded memory and normal gameplay cadence.
- The relay assigns the sender identity for applicable records. Do not rely on
  client-supplied identifiers as authorization.
- Configure trusted reverse-proxy boundaries, timeouts, admission limits and
  restart behavior in the authorized deployment environment. Do not assume
  these settings have been verified by the local source tests.

## Health and operational diagnostics

`GET /health` and `GET /team-ws/health` return aggregate JSON counters:

| Field | Meaning |
| --- | --- |
| `connections`, `rooms` | Current registered connections and indexed rooms |
| `rejected_per_ip`, `rejected_capacity`, `rejected_rate` | Cumulative rejection counts since process start |
| `dropped_outbound` | Failed outbound enqueue attempts, not a confirmed count of user-visible missing messages |
| `uptime_sec` | Seconds since relay state initialization |
| `timing_sample_every` | Nominal per-worker sampling interval for binary processing (64) |
| `processing_samples`, `processing_ns_total`, `processing_ns_max` | Sample count, cumulative handler duration, and highest sampled duration, including synchronous dispatch |
| `lock_wait_samples`, `lock_wait_ns_total`, `lock_wait_ns_max` | Sampled main state-mutex acquisition wait |
| `lock_hold_samples`, `lock_hold_ns_total`, `lock_hold_ns_max` | Sampled main state-mutex hold duration, recorded after release |

Timing samples are best-effort process-lifetime aggregates. Divide interval
deltas of total nanoseconds by interval deltas of sample count for an
approximate mean; the maximum is a lifetime sampled maximum, not a percentile.
The counters are read independently, so a concurrent health request is not an
atomic timing snapshot. Sampling excludes the initial empty/oversize and
legacy keepalive filters; eligible handler attempts, including early
returns, are included. Lock timing covers the main binary-handler acquisition,
not every relay lock, socket send or browser frame. No player names, room
tokens, message bodies or credentials are recorded by these timing counters.

Queue-pressure classifications, snapshot recovery and termination/write
outcomes should be added at the existing dispatch and connection lifecycle
boundaries by the corresponding #189 changes, with their meanings documented
after integration. Avoid a second monitoring endpoint. Restrict additional
operational data at the deployment boundary where appropriate.

Moderation configuration is operator-managed and read at process start.
Rotate it using the authorized secret-management and restart procedure.
Keep credentials, private authorization review details and operational audit
records out of the public issue and logs containing user payloads.

## Build, test and measure locally

From this directory:

```bash
cargo test --release --locked
cargo build --release --locked
HOST=127.0.0.1 PORT=63053 ./target/release/lm-team-relay
```

The existing tests start loopback listeners and cover greeting, health, room
isolation, promotion refresh, alias and native-skin records, effects, commands,
connection limits and lifecycle. Extend these tests selectively.

For performance comparisons, pin the Git revision, toolchain, build profile,
room sizes, packet cadence and warmup/measurement intervals. Exercise ordinary
room traffic and concurrent independent rooms with valid position records,
check expected deliveries and queue occupancy, and compare processing and lock
P50/P95/P99/max together with CPU and working-set measurements. Use repeated
runs on the same host; a synchronized in-process probe excludes network and
browser latency. Follow with authorized loopback/staging integration tests
after merging dispatch and lifecycle changes. Do not load-test the public
service.

Verify the deployed executable revision, nginx/systemd configuration and
shutdown/restart behavior separately with the authorized maintainer.

## Connection lifecycle and deployment checks

The relay supervises accepted TCP tasks, including negotiation and closing sockets, with a bounded task allowance above the registered connection limit. Negotiation (including health handling) has a 10 s deadline, individual WebSocket writes have a 5 s deadline, idle detection remains 75 s, and close handling has a 2 s deadline. SIGINT/SIGTERM stop accepts, notify connections, allow up to 2 s for queued outbound records and up to 2 s for close handling, and abort remaining tasks after an 8 s supervisor drain budget. The registered connection owns its cleanup guard throughout. The health JSON retains existing fields and adds aggregate `termination` counters; these contain no message content or per-user data.

The documented topology uses a loopback nginx upstream. A single explicitly trusted non-loopback proxy can be configured through `LM_TRUSTED_PROXY_IP` (an IP address). Configure the trusted proxy to replace forwarded client-address headers with the validated client address; do not pass arbitrary incoming client-address headers through. Confirm the nginx upgrade path, health paths, proxy timeout longer than the 75 s relay idle window, systemd stop timeout longer than the 8 s drain budget, and adequate descriptor limits before rolling out. These are configuration requirements, not a claim that the live VPS has been inspected. Keep deployed binary revision and configuration verification in an authorized environment.
