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
  Delta aliases with Agile records where supported. Since #228 Option 2
  (2026-12-13) such a client also sends its metadata (20) and plain position
  (30) to Agile, but only after its Delta alias went out on that Agile
  connection, so Agile-only teammates see it. A client on both relays shows an
  Agile teammate whose record has no Delta alias (its opcode 16 carries none,
  or a second position arrives without one) by its Agile ID, and keeps one with
  an alias hidden because Delta already delivers it. The relay itself is
  unchanged: it forwards these records like any other. Since #237
  (2026-12-14) the same client also sends its own room chat line (opcode 100,
  target 0) to Agile under the same alias gate; a line to one player is not
  copied. It shows an Agile line only from a sender heard over Agile alone (an
  Agile-only teammate, or a record 16 without an alias), so a teammate on both
  relays sees each line once. Room membership, the sender ID stamp, same-room
  targeting and the rate limit stay the relay's.
- **Agile full mode:** Agile carries legacy team traffic as well as extras.
  When the existing auxiliary socket is promoted, the client replays its
  registration/state and requests a room snapshot using opcode 4. A reconnect
  uses the new connection's assigned identity; the client must not reuse
  obsolete transport PIDs. Delta recovery preserves an open auxiliary socket
  when voice or extras are active so active WebRTC voice does not drop.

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
| 47 | Clan-room Agile commands: tactical/UI commands, moderator notices, invitations, and media shortcuts (`13` image URL, `14` YouTube ID) `15` team minimap drawings (ASCII, up to 255 bytes) and `16` Clan Warfare trophy reports (#221: 1-64 bytes, only in a room with a server token and a clan tag, at most one per 400 ms per connection; content validated by the receiving clients) and `17` Music FX visual levels (#243: 1-64 printable ASCII bytes, only in a joined room; at most one sample per 200 ms per connection and at most 8 senders of a room active at once (a sender counts for 2 s after its last sample, until its stop `100`); the stop only after an accepted sample; content validated by the receiving clients; no audio passes) |
| 48 | Legend Voice room coordination and bounded WebRTC signaling (`1` membership, `2` roster, `3` availability, `4` ICE/SDP signal, `5` rejection, `6` ephemeral TURN config, `7` media capabilities: `[48, 7, flags]`, bit 0 camera, #246; a camera member's roster entry carries `"video":true`, an audio-only one is unchanged) |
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

Transport membership and in-game alive state are separate. Death, spectator
transition and a new life invalidate cached position and orientation and use
existing opcode 16 fields to clear remote world state without leaving chat.
A game-server change also clears server-specific effects; a same-server clan
change retains valid world state. Partial Multibox death preserves other living
units; a secondary-only team life restores owner metadata and fresh position
on reconnect. An explicit empty unit list replaces the cached list; later base
positions preserve the most recent complete Multibox suffix until it changes.
The complete metadata record is updated when individual fields change.

The client distinguishes the canonical Agile PID from an associated Delta
identity. Retirement of an association is not a room departure. Use the
existing opcode 16 records and transport generation handling, not a second
identity registry. Room registration and native-skin length-prefixed fields
support up to 255 UTF-16 code units; the current client avoids splitting a
surrogate pair at that boundary. Complete metadata retains the four
zero-terminated UTF-16 fields within the existing message budget.

Room snapshots use deterministic PID order. The room membership limit is 251
connections, including the receiving client, matching the current client's
250-remote-teammate ceiling. A full destination room refuses admission and
requests connection recovery rather than silently dropping roster entries.
The rejected connection retains its previous membership until cleanup. This
limit applies to intermediate rooms during legacy registration as well;
capacity is not guaranteed for an older client replaying individual fields.
Current Agile clients back off after repeated short-lived connections,
up to 60 seconds, even if a WebSocket handshake succeeded.

Metadata precedes position where available; extras-only peers and alive-only
positions are included. Server-wide effects are independent of clan membership
and are not truncated at 250; an over-budget batch requests recovery rather
than admitting a partial snapshot. A persistently oversized effect snapshot
cannot converge until the number of records falls within the budget.
Refresh uses opcode 4. Room changes queue old canonical departures and
old-server effect clears before the new snapshot. This preserves server-side
FIFO causality, not a cross-direction room-generation marker: old ephemeral
messages already in flight cannot be retracted.

The connection has one ordered FIFO with separate live and snapshot budgets.
Snapshot admission is all-or-nothing within those budgets; an unadmittable
batch requests connection recovery. Normal live updates are queued without
coalescing. Only ordinary base positions may replace an older position in a
contiguous replaceable tail under pressure. Extended Multibox records, clears,
snapshots and other ordered events are barriers. An unadmittable ordered
record causes connection recovery rather than silent continuation.
A sender echo is not a recipient delivery acknowledgment. Reconnect restores
authoritative state; ephemeral events are not guaranteed replay.

## Safety and resource bounds

- Zero `unsafe` Rust code in this crate (`#![forbid(unsafe_code)]`).
- Bounded FIFO: 128 live records and 3,000 snapshot frames per connection,
  allocated on demand. The separate snapshot budget accommodates the legacy
  registration/replay sequence; it is not a larger live queue. No socket I/O
  or async wait under the relay-state lock.
- Registered connection cap 20,000, per-IP cap 16, room cap 251; supervised accepted-task
  allowance includes negotiating and closing connections.
- Aggregate ingress burst 60, refill 35/s; reserve 12 tokens for control
  traffic. Maximum frame/message 4096 bytes; position cap 512 bytes.
- Shared immutable binary buffers and existing room/server indexes are
  intentional. Preserve bounded memory and normal gameplay cadence.
- The relay assigns sender identity for applicable records. Do not rely on
  client-supplied identifiers as authorization.

## Health and operational diagnostics

`GET /health` and `GET /team-ws/health` return aggregate JSON counters:

| Field | Meaning |
| --- | --- |
| `connections`, `rooms` | Current registered connections and indexed rooms |
| `rejected_per_ip`, `rejected_capacity`, `rejected_rate`, `rejected_room_capacity` | Cumulative rejection counts since process start |
| `dropped_outbound` | Failed outbound enqueue attempts, not a confirmed count of user-visible missing messages |
| `voice_rooms`, `voice_active_rooms`, `voice_suspended_rooms` | Current active and listener-only suspended voice room counts (zero room names or secrets) |
| `voice_speakers`, `voice_listeners` | Current connected voice speakers and listen-only participants |
| `voice_signal_failures`, `voice_cleanups`, `voice_cleanup_ns_max` | Cumulative voice rejection/signal failure count, exit/disconnect cleanup count, and max cleanup ns |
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

The `termination` object records fixed categories of connection outcomes,
including health requests, negotiation failures/timeouts, peer close/EOF,
read/write failures and deadlines, idle, queue closure, shutdown and cancellation.
It is not a count of lost user messages.

The `queue` object reports process-lifetime aggregates at the actual FIFO
decision sites:

| Field(s) | Meaning |
| --- | --- |
| `live_pressure`, `position_coalesced` | Live-cap admissions attempted; old replaceable positions removed |
| `live_overflow_position`, `live_overflow_ordered` | Capacity failures causing recovery, classified by incoming record |
| `live_closed_rejections` | Attempts refused after seal or close |
| `snapshot_batches_admitted`, `snapshot_frames_admitted` | Complete batches/frames atomically accepted |
| `snapshot_batches_rejected`, `snapshot_frames_rejected` | Refused batch and frame counts, including sealed/closed queues |
| `snapshot_overflow_recovery` | Snapshot-cap failures that trigger recovery |
| `snapshot_batches_dequeued`, `snapshot_frames_dequeued` | Batch ends/frames removed for the writer; empty accepted batches count as immediately dequeued |
| `snapshot_batches_abandoned` | Incomplete queued batches discarded when a queue closes |
| `discarded_live_frames`, `discarded_snapshot_frames` | Previously admitted records removed without dequeue at close |
| `peak_live_frames`, `peak_snapshot_frames`, `peak_total_frames` | Lifetime highest occupancy observed in any individual connection, not aggregate current occupancy |

Dequeue is not successful socket write or client receipt. A write failure may
occur after dequeue. Counters are independently sampled/read and can differ
briefly during concurrent activity. Peak counters update shared atomics only
when a queue reaches a new local high; routine live dequeue does not increment
a global per-frame counter. No user payloads or identifiers are logged.

Moderation configuration is operator-managed and read at process start.
Rotate it using the authorized secret-management and restart procedure.
Keep credentials, private authorization review details and operational audit
records out of the public issue and logs containing user payloads.

## Legend Voice (`opcode 48`)

Legend Voice provides optional, strictly on-demand WebRTC peer-to-peer audio mesh
coordination inside the client module `LMexpress/modules/voice/voice-room.ts`:

- **On-demand & session scoped:** Entering a game or chat room allocates no voice
  metadata (`voice_rooms`), captures no microphone, and creates no `RTCPeerConnection`.
  A voice room starts only when a joined member explicitly activates their microphone
  (`[48, 1]`, mode `2`). If all speakers leave while listeners remain, phase drops
  to `suspended` and media peer connections close until a speaker re-activates
  (rotating the `epoch`). Leaving or disconnecting removes the empty `voice_rooms` entry.
- **Canonical isolation & privacy:** Voice membership is scoped by
  `(server_token, clan_tag, party_token, sha256(passphrase))`, hashed on arrival and
  never exposed in epochs, opaque peer IDs (`p<pid>_<seq>`), rosters, availability
  frames (`[48, 3]`), or logs. Passphrase rooms do not emit availability notifications
  to non-passphrase members. Public/untrusted rooms (`clan_tag == ""` and no
  passphrase) require `relay_only = true` with an external TURN server and reject
  direct P2P (`[48, 5, 6]`). Direct P2P triggers a clear IP-disclosure consent prompt.
- **Bounds & rate safety:** Non-voice packets retain `MAX_MESSAGE_BYTES` (4096 bytes);
  `opcode 48` allows up to 16 KiB per signal (`24 KiB` incoming WS cap), up to `20`
  participants per voice room, and uses a dedicated signal token bucket (`48` burst,
  `24/s` refill) so WebRTC ICE/SDP traffic never starves gameplay updates and
  continuous audio never enters the WebSocket.
- **Verified limits:** Local Rust simulation (`voice_fifty_rooms_lifecycle_and_burst_isolation`)
  verified `50` concurrent 20-peer voice rooms (`1,000` participants) activating,
  isolating, suspending, and tearing down cleanly. Browser CPU, microphone hardware,
  and external TURN bandwidth depend on participant hardware and configured TURN host.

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
