# Legend Mod: Multibox and Full Map gameplay-quality audit and implementation handoff

Date: 2026-11-30  
Audience: Claude / Opus / Antigravity  
Audited local revision: [e0c03e270](https://github.com/jimboy3100/jimboy3100.github.io/commit/e0c03e270839d8c386a37a3cb16ffcf1a44b6e21)  
Earlier UI handoff: [from-chatgpt-multibox-ui-final-recheck-2026-11-30.md](./from-chatgpt-multibox-ui-final-recheck-2026-11-30.md)

## 0. User report and non-negotiable requirements

The user reports that playing with Full Map and/or Multibox does not consistently feel as stable, responsive, or accurate as playing with one player. Full Map spectating also feels worse than ordinary Spectator N1. This is a gameplay-quality problem, not merely a request for higher average FPS.

Preserve default two-player Multibox, optional three through six players, independent profiles, manual selection of a dead player as intentional respawn, background auto-respawn setting, Full Map coexistence with playing, ordinary spectate, Rotate Map, all input commands, camera options, rendering backends, team/party modes, authentication, existing settings and feature compatibility. Do not remove supported modes, reduce the configured tile/player maximum, silently degrade coverage, introduce duplicate managers, or replace the renderer wholesale to conceal a CPU bottleneck.

Latest code already includes the canonical selection operation, written lifecycle state, recent profile/skin corrections, packed jelly points, cached multibox search index, ghost verdict holding, and reduced inactive-unit cursor traffic. Preserve these improvements. Inspect current HEAD before editing; concurrent development is active. Rebase source references to current modules as required. Do not undo prior fixes simply to make a legacy test pass.

## 1. Evidence classification and overall conclusion

All 13 focused existing regression suites passed on the actual local audited revision. Independent production-function probes nonetheless reproduced shortcomings in observation priority, freshness policy and ghost verdict invalidation. The render loop demonstrably interpolates and sorts the combined observation list before hiding duplicate copies. Spectator packets run synchronously on the browser main thread, and the existing packet profiler omits direct spectator timings.

These are credible causes of the user's experience. No live trace of the problematic session was collected, so the dominant bottleneck and exact contribution of each cause are not established. Distinguish confirmed code behavior from user-visible effects that still need reproduction. Do not claim that every identified risk has caused a live gameplay failure.

| ID | Priority | Finding | Evidence |
|---|---|---|---|
| GP-01 | P0 | Stale main observation can outrank fresh observation | Production predicate probes |
| GP-02 | P0 | Controlled secondary source has no special non-owned-cell visual priority | Production predicate probes and source |
| GP-03 | P0 | Source handoff does not preserve a shared visual interpolation trajectory | Source architecture; reproduce actual discontinuity |
| GP-04 | P0 | Spectator packet decode/application cost omitted from existing packet profiler | Source search |
| GP-05 | P0 | Actual input/send timing and event-loop delay not sufficiently measured | Source and missing measurements |
| GP-06 | P1 | Every combined observation is interpolated/sorted before deduplication | Source-confirmed |
| GP-07 | P1 | Freshness and input eligibility differ; absence evidence and visual eligibility insufficiently distinguished | Production predicate probes |
| GP-08 | P1 | Ghost verdict can remain cached after in-place cell removal/addition | Production cache-policy probes |
| GP-09 | P1 | Calibration, tile maintenance and food transitions may cluster | Source-confirmed work; timing unmeasured |
| GP-10 | P1 | Full Map lacks a coherent primary-view visual-source policy | Source architecture |
| GP-11 | P2 | Sparse source number range can grow through certain connection churn patterns | Source-derived risk; reproduce growth |
| GP-12 | P2 | Evaluate off-main-thread passive decoding once measurements justify it | Design proposal, not mandatory rewrite |
| GP-13 | P2 | Previous six-slot UI and drag-input defects incomplete | Prior reproduced probes, current code still present |

P0 means highest investigation/implementation priority, not a claim that the user's live failure has already been reproduced for every P0 item.

## 2. Mode comparison and workload

Single-player: one main connection supplies the local view, own position, input and world observations. Full Map and Multibox feed asynchronous observations into shared world structures; reconciling them introduces additional CPU work and possible visual inconsistencies.

At an illustrative 25 world updates/sec per connection (40 ms cadence), the expected callback workload scales as follows. Actual packet rates must be measured, including empty updates, compressed frames, control packets, and differences between passive and playing sources.

| Mode | Connections | Illustrative world updates/sec |
|---|---:|---:|
| Single | 1 | 25 |
| Two-player | 2 | 50 |
| Six-player | 6 | 150 |
| Single + Full Map | 16 | 400 |
| Two-player + Full Map | 17 | 425 |
| Six-player + Full Map | 21 | 525 |

The ordinary spectator connection is a separate role. Do not include an additional ordinary spectator in Full Map mode unless explicitly supported by the actual lifecycle contract. Full Map uses up to 15 passive tiles; inspect `spect.js:517–604` for current plan, seam geometry and maximum. Population suspension/reopen thresholds remain 180/170; preserve existing hysteresis and mode policy.

## 3. GP-01/02 — Separate identity matching from visual representative selection

### Exact source

`LMexpress/engine/core/multibox/mb-food-dedup.js:11–13`:

```js
function _lmMbFeeds(c) {
    return !(c.spectator > 0) || _lmMbFeed[c.spectator] === true;
}
```

`mb-food-dedup.js:326–331`:

```js
function _lmMbOutranks(a, ca, b, cb) {
    if (!ca !== !cb) return !ca;
    var sa = a._lmMbSticky === _lmMbFrame;
    var sb = b._lmMbSticky === _lmMbFrame;
    if (sa !== sb) return sa;
    return ca < cb;
}
```

The current ranking is main source, then previously shown copy, then lower connection number. It does not directly consider observation freshness or whether a source is the controlled player. Main-source eligibility in this helper is unconditional. The actual twin matcher has additional constraints; these predicate results alone do not prove a full rendered-cell failure.

Independent actual production-function outputs:

```text
main stale coverage false
main feed for twin test true
stale main outranks fresh copy true
passive source number 1 outranks controlled source 2 when both sticky true
```

Fixture: main world update and main observation 2,000 ms old, passive observation current; both compared copies sticky. Second comparison: passive source 1 versus secondary source 2 (both sticky). The comparator has no argument/state that differentiates the controlled secondary source.

Relevant additional code:
- `mb-food-dedup.js:346–402` twin test: same-source rejection, own-cell guards, verified/unverified rules, kind/name/size and distance matching; 120 ms size-lag allowance.
- `mb-food-dedup.js:1169–1212` processing order: main first, sticky sources first, then source number; hides copies and preserves appearance.
- `mb-food-dedup.js:1485–1529+` previous twin retention, mutual nearest/ambiguity, own-cell handling, eat hold.
- `mb-food-dedup.js:1203–1211` unmatched tile copy suppressed inside main viewport if main coverage authoritative; edge margin 100 units.
- `mb-food-dedup.js:19+` raw IDs explicitly not globally unique across connections.

### Required policy

Physical identity and presentation priority are different operations. Preserve conservative cross-connection identity matching. Never equate raw IDs, proximity alone, nickname alone, or source colour alone with global identity. Preserve original server colour/name evidence, current generation/life membership, ambiguity handling, split/merge/eat semantics, validated _lmOwnProxy and _lmMbTwin links. Never merge unrelated own cells.

For an already confidently matched physical cell, prefer:
1. Authoritative current-life own observation for that player, regardless of which player is selected. Never replace own authoritative gameplay position/mass with an inferred passive copy.
2. Reliable fresh observation from the currently controlled playing connection (or primary viewing connection when spectating).
3. Other suitably fresh observations, favouring local coverage and stable previous representative when quality is comparable.
4. Explicit bounded stale visual fallback only when no better source exists, never as negative evidence or authority to hide a fresher valid copy.

Do not simply change _lmMbOutranks in isolation. The rank/bucket processing order, search direction, own-cell exception, existing twin retention, look sharing, and removal handling also depend on its ordering. A comparator change alone can hide both copies, leave duplicates, or change matching semantics. Ensure a consistent deterministic order and one representative per confidently identified physical cell. Ambiguous identities should remain separate until evidence is sufficient.

Use age hysteresis so adjacent packets do not force oscillation; bypass hysteresis when the incumbent becomes invalid, removed, generation-mismatched or decisively stale. Derive thresholds from actual packet cadence/jitter, not an arbitrary globally applied timeout. Do not invent server timestamps: record observed receive/dispatch and application time separately, use server sequence/tick only where actually available. A stationary entity need not receive a record in every delta, so its record age alone is not proof of stale position; incorporate source continuity and last valid world update.

Conceptual decision only (adapt to existing functions):
```js
function chooseVisualObservation(group, previous, context) {
    // All candidates have already passed identity and generation/lifecycle checks.
    // Own authoritative cells retain their own source.
    // Prefer valid controlled/primary-view coverage if sufficiently fresh.
    // Retain a comparable-quality incumbent to prevent oscillation.
    // A stale/invalid incumbent must not defeat a fresh candidate.
}
```

Test actual final visibility as well as comparator outputs. Test stale P1 with fresh P2/tile, controlled P2 in a region also seen by lower-numbered tile, P1/P2 focus switch, seam handoff with asynchronous packets, same-nick crowds, disconnected generations, split and eat ordering, and ambiguous identity. Do not reintroduce duplicated cells or incorrect suppression.

## 4. GP-03 — Preserve visual trajectory across observation handoff

Sources:
- `spect.js:4063–4082`: every source maintains its own startX/Y/Size, target and updateTime.
- `world/cell-model.js:1433–1498+`: moveCell interpolation with configured animation delay (default fallback 120 ms).
- `mb-food-dedup.js:181–194`: matching position based on target + velocity * dt, dt clamped to +/-200 ms.
- `render/render-frame.js:359–382`: interpolates observations, sets camera, sorts, then deduplicates.

Two copies can match at predicted comparison positions yet have visibly different interpolated positions. When the displayed copy changes, its own visual interpolation state is displayed instead of the previous trajectory. A perceptible jump is plausible, especially with differing network latency or viewport seams. Measure it with a deterministic synthetic trace and live capture.

Recommended conceptual state for a confidently identified visual cell:
```js
{
    canonicalIdentity,
    representativeObservation,
    renderX, renderY, renderSize,
    targetX, targetY, targetSize,
    visualUpdateTime
}
```
Reuse existing _lmCanonId, _lmMbTwin and canonical look infrastructure rather than creating a parallel authoritative world. The visual state may be a small sidecar; raw observations, ownership and protocol state remain untouched. On representative handoff, preserve the current rendered position and interpolate toward the new legitimate target, with bounded correction. Do not introduce global buffering or extra delay to the controlled player's own cells or mask real teleport, split, merge, eat, death, orientation change or map rotation. Real authoritative events take precedence over presentation smoothing. Do not copy raw position/ID/mass fields across sources. Preserve own proxy and ring behavior.

A test should compare a continuous reference trajectory to a forced source switch; measure artificial position/size displacement (world units and screen pixels), time to converge, and actual authoritative event latency. Verify skin, colour, text, rings, jelly geometry and removal animation stay attached to the correct physical cell. Include Canvas2D and WebGL parity.

## 5. GP-04/05 — Measure packet cost and input latency before expensive changes

### Main-thread packet processing

`spect.js:908–909,952–966`: WebSocket generation guard, then synchronous DataView creation, protocol-key shift, handleMessage inside error boundary.
`spect.js:3689–3737`: decompression, opcode dispatch, updateCells, own-loss handling.
`spect.js:3742–3769`: validation via lmWorldUpdateEnd before applying relevant world packets; double traversal is a deliberate malformed-packet safety property.
`spect.js:4160–4168`: orientation/residual calibration, then successful world update timestamp.

Do not remove validation, skip arbitrary delta packets, reorder a socket's protocol messages, or apply partial malformed state to save time. Spectator sockets send incremental world state, including pellets sent once. A dropped delta can leave cells permanently missing until a new snapshot/reconnect. Preserve key/cipher order and generation guards.

Multiple synchronous callbacks compete for the same JS main thread as input, rendering and timers. A few milliseconds per passive callback can be material when arrivals cluster. The observed user experience may therefore reflect event-loop congestion even if network RTT is unchanged.

### Existing profiler omission

`world/economy-handlers.js:3521` calls clientProfiler.recordPacket(performance.now() - _tPkt).
`world/profiler.js:340–365` records frames, packets, physics, grid, text, minimap, leaderboard etc.
A search of the audited source found no corresponding direct recordPacket call in spect.js. Extend the existing profiler to measure secondary players and passive tiles. Do not build another profiler. Record render callback CPU duration and actual inter-frame presentation interval separately.

### Input timing

`spect.js:1672–1712` uses a 40 ms cursor interval per playing unit. `spect.js:1721+` _lmAimSend routes held/paused/line-locked input. Recent commit ce8072a9 reduces unchanged hold sends to one-second keepalives, but unchanged packets are not the only workload and timers may still execute late. Preserve immediate sends on changed targets and split/feed commands. The canonical selection/focus sequence and current life/connection generation must gate pending operations.

Measure:
- Input dispatch timestamp and input-to-send duration, per controlled player.
- Cursor deadline, actual callback time, actual send time, interval P50/P95/P99/max.
- Actual transmitted packet vs suppressed keepalive; send failure; bufferedAmount if meaningful.
- World update inter-arrival/dispatch interval, application cost, last successfully applied update age.
- Network RTT separately from local main-thread delay. Browser callback timestamps do not independently reveal wire arrival time; label accordingly.
- Whether latest cursor/view transform snapshot was used when the command was sent.
- Focus/slot/life generation at input and send; wrong-player sends must remain zero.

Instrument with performance.now() for durations/monotonic scheduling; keep existing wall-clock data where protocol/legacy code requires it. Never subtract mixed clock domains. Fixed-size numeric buffers, counters, sampling and role-based aggregation; no console spam or per-packet object/string creation in hot paths. Off-state cost minimal.

### Profiler breakdown

| Metric | Breakdown |
|---|---|
| Packet count/bytes/decode errors | P1, secondary players, ordinary spectator, Full Map tiles |
| Shift/decrypt, decompress, validate, apply | Per role and current controlled connection |
| Packet callback total and burst cost | Per frame/window |
| Update age and gaps | Per source; identify global event-loop pauses |
| Input-to-send and cursor lateness | Controlled player |
| Render CPU and inter-frame interval | P50/P95/P99/max |
| Raw observations vs unique/visible reps | Counts and ratio |
| Interpolation, sort, twin match | Duration and counts |
| Grid rebuild/reuse | Count and duration; invalidation reason |
| Source handoffs | Count, reason, visual displacement |
| Food reconciliation | Duration, entries, attach/detach |
| Ghost matching | Duration, cache hits, invalidation |
| Calibration | Duration, source role, reprojection count |
| Tile recovery | State, retries, replacement reason |
| JS heap/GC indicators | Sampled; not heavy per frame |
| GPU/render backend | Existing draw/upload/physics metrics |

Expose compact aggregates in existing debug tooling. Do not send sensitive authentication/session data to logs or analytics. This instrumentation should precede irreversible performance changes.

## 6. GP-06 — Eliminate repeated visual processing of all observations

`render/render-frame.js:359–382` currently:

```js
LM.time = _now;
for (i = 0; i < LM.cells.length; i++) {
    if (!LM.cells[i]) continue;
    LM.cells[i].moveCell();
}
this.setView();
LM.getCursorPosition();
LM.sortCells();
lmMbFrameHide();
lmDlSync();
LM.compareCells();
```

All bodies in LM.cells, including duplicates and off-screen observations, are interpolated and sorted before the hide step. An illustrative 4,000 observations for 1,000 physical cells at 144 FPS implies 576,000 moveCell calls/sec, excluding the many other passes. This is a workload illustration, not a measured scene.

`world/world-cell-updates.js:2523–2577` already bounds insertion-sort shifts and falls back to native stable sort. Do not regress index integrity (_cellsIdx), sparse-list handling, tie order, or removal behavior.
`mb-food-dedup.js:1021–1281` uses multiple full-list passes, role eligibility, proxy clearing, sticky ranking, grid validation, matching, special late/unplaced processing and gone-cell fade reconciliation.
`mb-food-dedup.js:1288–1329` recent retained-grid optimization with 100 ms max age and 64 units max drift; updates actual matching positions. Preserve it until improved measured results demonstrate equivalence.

Target architecture (incremental, not a new game engine):
```text
source observations and protocol indices (authoritative)
  -> identity and eligibility reconciliation (existing matcher)
  -> canonical visual representatives / own cells
  -> camera + conservative visible working set
  -> interpolation / render sort / physics / text / drawing
```
Do not blindly reorder lmMbFrameHide ahead of moveCell. Current matching depends partly on interpolated positions; own cells feed camera; hidden copies may later become visible; removal animations, calibration and food retain references. First separate analytical observation evaluation from visual interpolation. Keep own positions and authoritative calculations current. Preserve hidden observations' ability to be evaluated on demand without introducing stale start coordinates when later revealed. Off-screen visual work may be deferred only if its subsequent first visible frame is correct. Use a reusable representative/visible index list instead of mutating the authoritative LM.cells list into a draw-only list. Audit every consumer (compareCells, targeting, collision physics, minimap, ghost matching, skins, removedCells, debug, replay, Dying Light). World scope and screen scope are different.

Prioritize low-risk wins first: avoid redundant loops, reuse arrays, avoid sorting nonrenderable copies where order is not required, separate draw ordering from source matching, measure allocation/GC. Avoid adding allocations proportional to packets or frame count. Check exact visual and gameplay equivalence using seeded fixture traces.

## 7. GP-07 — Freshness must be appropriate to operation

`multibox/mb-ghosts.js:87–121`: LM_SRC_STALE_MS = 400, LM_MB_STALL_MS = 1000. Passive source stale relative to fresh main >400 ms; otherwise absolute >1 s. Playing sources only use dead-state test in lmSrcStale and absolute stall in lmSrcContributes.
`mb-food-dedup.js:267–299`: lmSrcContributes requires feed, no stall, not explicitly dead, successful update stamp. Current comments intentionally permit unspawned sources with valid world updates; do not casually prohibit this without checking actual handshake and calibration requirements.
`mb-players.js:210–214`: lmMbCanSteer checks alive, valid/current registry, transformReady; does not check packet age.
`mb-food-dedup.js:1081–1089`: draw-only/unplaced fallback branches have different eligibility.
`spect.js:1939–1955`: world stamp and tile freshness/coverage.
`render/render-2d-overlays.js:3153–3215`: ghost coverage uses separate geometry/time requirements and lmSrcContributes.

Production-function VM results with main fresh, valid/calibrated current secondary, active=true:
```text
age=40   tile contributes=true  unit contributes=true  steer=true
age=399  tile contributes=true  unit contributes=true  steer=true
age=401  tile contributes=false unit contributes=true  steer=true
age=750  tile contributes=false unit contributes=true  steer=true
age=1001 tile contributes=false unit contributes=false steer=true
```

The thresholds are partly intentional. Keeping input ownership through a short stall is sensible. Do not auto-switch to another player merely because a packet is late. Separate facts about:
- connection/life validity, authentication and current socket generation;
- input authorization and safe coordinate transform;
- own position quality;
- render candidate eligibility;
- duplicate suppression / observation quality;
- negative evidence (complete trustworthy coverage at relevant time);
- calibration anchor validity.

Use shared role-aware facts and explicit consumer predicates rather than one flag for every operation. Apply state transitions coherently. A stalled player's own last position may remain visible and controls may remain directed to it; its stale surroundings must not defeat fresh observations or imply absence. Do not use inferred cells as authoritative own mass, split/range or death evidence. Distinguish local congestion (all sources delayed) from one independently stalled connection. No automatic respawn or reconnect because a renderer merely ran slowly.

Review main-source suppression and recovery: lmSrcMainFresh already excludes a held dead P1 via lmMbMainHeld, and _lmMbFeeds still accepts main observations. Do not undo corrected main suppression. Preserve fallback presentation when no other fresh source exists.

## 8. GP-08 — Ghost cache: retain optimization, invalidate meaningful changes

`multibox/mb-ghosts.js:465–499` defines _lmGhostHold.ms=100, k=6, staggered verdicts. It checks array identity, connection count, main freshness, hiR, ghost geometry, source feed/generation, kind/me/name/alt and deadline. It does not detect every in-place observation change. Independent production policy probe with same cell array and unchanged ghost metadata/geometry/feed:
```text
first verdict due 1
after removal same array 0
after new cell same array 0
after hold deadline 1
```
This confirms that recalculation is deferred; it does not prove a particular actual ghost was wrongly visible/hidden in that interval.

Retain the latest performance benefit (commit df3fac420, ghost verdict hold and piece merge sort). Invalidate affected verdicts/regions on meaningful eat/remove/split/merge/identity/coverage/transform transitions or significant entry/exit of relevant regions. Do not invalidate all ghosts on every movement update; avoid an expensive global revision-triggered cache miss at 400+ packets/sec. Use existing source/world revisions and spatial indices where feasible; track dirty regions conservatively. Preserve generation invalidation, same-name/cross-colour ambiguity handling, validated links, per-source mass, own-cell nickname checks and conservative matching.

`render/render-2d-overlays.js:3153–3215` still treats fresh main coverage as authoritative for suppressing unmatched ghosts, including ambiguous matches. This is an explicit design policy, not a newly reproduced live defect. Keep it unless a reproducible false-suppression case establishes need for adjustment. Test overlapping names, touching different players, source generation changes, boundaries, local world update timing. Ghosts are approximate observations, never authoritative live-cell identities. Do not expose uncertain leaderboard targets as confirmed.

## 9. GP-09 — Periodic maintenance and tile recovery

`spect.js:3309–3345` calibration interval: unverified 1,000 ms, verified but not food-calibrated 3,000 ms, calibrated 15,000 ms. It scans live anchors, obtains shared food reference, may compare four orientations. `spect.js:4160–4164` calls orientation/residual checks after world packet application.
`spect.js:1930–1955,1998–2029` camera freshness/coverage and tile maintenance.
`spect.js:531–538` moving refresh 500 ms, settled refresh 1,000 ms, camera freshness 1 s, tile stale threshold 3 s.
`spect.js:1998–2009` renews an open tile after more than 10 s in stalled state; 3-minute failed-tile retry is already implemented in the broader reconciliation.
`mb-food-dedup.js:2498–2556` food frame checks sources and feed/stale transitions; iterates observation sets to attach/detach or reindex when needed.

Possible periodic spikes: calibration due simultaneously, shared food reference rebuilding, transform changes, bulk feed transitions, tile reconnection and initial world/food bursts. No current live profile proves their magnitude. Measure first. Stagger noncritical maintenance per source/tile, maintain explicit budgets/deadlines, coalesce redundant reference work where correctness permits. Preserve immediate handling of invalid transforms, true disconnections, ownership changes and critical controlled-player calibration. Never fabricate calibration votes or lower safety rules to speed it up.

Tile recovery should respect existing backoff, population hysteresis, supported modes, practice/replay/private-server behavior, generation and captcha/auth guards. If multiple tiles fail, avoid synchronized renewal storms; bounded stagger within existing recovery constraints, no extra connection beyond planned count. Do not destroy food/cell state while protocol still depends on it. Do not allow old pooled objects or stale references to reappear.

## 10. GP-10 — Full Map spectate should retain coherent primary-view experience

Ordinary Spectator N1 has a relatively coherent source, camera and timeline. Full Map combines up to 15 passive viewports plus main connection. IDs are per connection, arrivals asynchronous, visibility boundaries differ, and packet updates for split/merge/eat may arrive in different order. Exact equivalence is not guaranteed by the protocol; the goal is coherent viewing and local responsiveness.

Define an explicit primary visual source for the currently viewed local region or followed player, using existing camera and focus architecture. Supplement coverage from other fresh tiles. Prefer stable representative for confirmed identities and continuity when camera crosses a seam. Do not invent new playing connections or add an unnecessary N1 spectator just to provide a primary view. Preserve full overview mode; if no single tile covers the camera, select quality per physical cell/region without moving the camera arbitrarily. Never use stale camera bounds as negative evidence.

Camera sources:
- `render/render-frame.js:15–49` computes frame-time factor, own positions, camera target.
- `render/render-frame.js:130–177` multibox frame, camera smoothing, LM.viewX/Y, LM.playerX/Y assigned camera coordinates.
- `render/render-frame.js:248–315` active frame and group fit, middleMultiView and middleMultiViewWhenClose.
- `mb-camera-hud.js:328–377` collects player boxes, stall and last camera for focused unit, including pending placement.
- Existing lmPlayerPoint helper correctly separates controlled-player centre from camera in several controls.

Audit remaining readers of LM.playerX/Y and LM.viewX/Y. Do not change their semantics globally without migrating consumers. Ensure screen-to-world aim uses the actual rendered camera/scale and proper transforms, while directional controls and physical ranges use the controlled player's true centre. Preserve user-selected group-camera settings; wider framing naturally changes apparent speed/scale, so compare controlled-player-only camera separately from group view. No automatic focus change due to passive view maintenance. Camera fallback must not silently route input to another player.

## 11. GP-11 — Bound source-index processing through long sessions

`spect.js:691–693` allocates source number as max currently retained spects number + 1. A retained high-numbered playing unit while Full Map tiles are repeatedly closed/reopened can allow ID range growth across churn. It is not necessarily monotonic in every lifecycle pattern.
`mb-food-dedup.js:1169–1179` bucket count = 2*maxConn+2.
`render/render-2d-overlays.js:3103–3108` ghost source array sized by max _lmMbFeed length and current source numbers.

Reproduce with a long-session fixture maintaining players while toggling Full Map and adding/removing players. Measure active count, max source number, typed arrays, ghost accumulator sizes, memory, frame cost and reference cleanup. If growth confirmed, use bounded dense internal source indices or existing safe allocation infrastructure; keep external slot/source/socket/life identities distinct. Reusing an identifier must never allow an old callback, cell, skin, food or ghost to target the new connection. Do not blindly reset source numbers while observations exist. Also audit removed source feed/signature/index entries and cached references.

## 12. GP-12 — Worker-based passive packet decoding, only if measured bottleneck warrants

Main-thread scheduling can prioritize application of work already decoded, but cannot preempt a synchronous callback or force browser WebSocket event delivery order. Workers may reduce CPU competition if decode/validation dominates. This is a staged proposal, not permission for a wholesale rewrite.

Start by isolating pure decode/validation with existing protocol semantics. If measurements support it, move passive decode/validation into a worker, transfer ArrayBuffer or compact typed deltas, preserve per-source packet ordering and cipher/key state, carry source identity and generation, and reject obsolete results at application boundary. Keep authoritative ownership, input and lifecycle operations coherent on the main thread. Avoid transferring every cell as a heavy object or cloning entire world snapshots every frame. Bound queues with explicit recovery strategy; never silently discard arbitrary deltas. Preserve reliable control messages, map offsets, calibration, authentication and reconnect policy. If parsing remains cheap but state application expensive, worker decode alone may not improve responsiveness; measure both. Do not expose authentication tokens to unnecessary contexts.

A smaller first step is budgeted/staggered noncritical maintenance and prioritized reconciliation, with source-order-preserving packet handling. Do not defer the controlled player's gameplay or deliberately add input latency.

## 13. GPU/render backend decision

Do not replace Canvas2D/WebGL with PixiJS as the first response. The existing renderer already has WebGL paths, batching, packed jelly points, text/skin caching and performance optimizations. PixiJS cannot remove synchronous network decoding, source matching, calibration, input timer delay or unnecessary duplicate CPU processing. First obtain measured CPU/GPU breakdown and eliminate high-value duplicated work. If GPU dominates after these changes, evaluate targeted batching/instancing/upload and culling improvements using existing rendering paths before considering a larger migration. Preserve all features including custom/video skins, effects, rings, jelly, overlays, rotation, minimap and fallback paths.

## 14. Historical benchmark evidence (not a current live measurement)

`developers/tests/bench-baseline.json`, recorded 2026-11-28 at af7c465af, Chrome 158, ANGLE Intel UHD graphics D3D11, 1600x900 DPR 1.

| Scenario | Average FPS | P95 frame interval ms | P99 frame interval ms |
|---|---:|---:|---:|
| b100-f2000-s1 | 57.28 | 34.42 | 149.75 |
| b1000-f10000-s1 | 14.17 | 109.68 | 220.40 |
| b1000-f10000-s2 | 17.98 | 91.37 | 119.88 |
| b500-f2000-s1-crowd | 43.54 | 40.81 | 51.85 |
| b1000-f10000-s3 | 12.30 | 86.80 | 374.36 |
| b400-f10000-s16-fullmap-ids | 74.35 | 31.32 | 34.96 |

Different workloads, so do not compare these numbers as a causal Full Map performance penalty. Full Map synthetic scene illustrates that average 74 FPS can coexist with P95 31.32 ms and P99 34.96 ms frame intervals. 60 Hz frame budget 16.67 ms; 144 Hz 6.94 ms. The current revision may perform differently.

Use existing bench.js, bench-dense.js, ghostbench.js, soak.js and hotpaths.js where appropriate. A synthetic benchmark with source IDs alone is not a full live multi-socket workload. Include actual decode/application bursts in controlled replay/synthetic tests if existing infrastructure supports it. Do not introduce an expensive new test framework.

## 15. Reproduction matrix and acceptance criteria

Use same machine/browser, refresh rate, render backend, graphics settings, zoom, camera mode, server mode, approximate cell/food density and network conditions. Prefer a deterministic replay or seeded trace for matched workload comparisons; complement with live same-server tests. Capture 30–60 seconds initially per scenario; repeat suspicious ones rather than spending time on exhaustive matrices.

| Case | Mode |
|---|---|
| A | P1 only |
| B | P1 + ordinary spectate where supported |
| C | P1 + Full Map |
| D | Two-player Multibox |
| E | Two-player Multibox + Full Map |
| F | Six-player Multibox |
| G | Six-player Multibox + Full Map |
| H | Ordinary Spectator N1 |
| I | Full Map spectate |

Include stress events in relevant cases: close/far players, switching controlled player mid-fight, moving camera across tile seams, same-name split crowds, food eating, burst packets, stall/reconnect, map rotation, enabling/disabling features, death/respawn, profile swaps, resize, 60/144 Hz if supported. Use user-authorized gameplay traces and avoid logging secrets.

Proposed targets (hardware/workload dependent, not current measured results):
- Input-to-send P95 <10 ms from handler dispatch; separately measure event-loop/input dispatch delay where possible.
- Controlled cursor timer lateness P95 <10 ms, no unexplained large gaps.
- 60 Hz frame interval P95 near 16.7 ms and 144 Hz near 6.94 ms on capable hardware. Compare relative to matched single-player baseline, not unrealistic absolute guarantees.
- No artificial discontinuity on representative changes; quantify displacement and convergence.
- No incorrect player routing, stale-generation commands, unintended respawn or false death.
- No confirmed duplicate physical cells in unambiguous fixtures; ambiguous identities must not be incorrectly suppressed merely to reach zero duplicates.
- No unexpected connection recreation, dropped delta state or degraded Full Map coverage.
- No sustained memory growth for stable workload after warm-up; bounded data structures during churn.
- Maintain visual fidelity, gameplay semantics and all user controls. Do not silently downgrade settings to meet performance targets.

## 16. GP-13 — Previous UI defects remain

The prior handoff is authoritative for the detailed UI requirements. Current source still has the relevant implementation:
- `app/app-menu.js:1089–1135` updateProfileSlotTags: assigned P4–P6 now visible/dimmed above capacity, unassigned slots skipped. Six configuration controls must always be visible independently of max playing capacity. Do not force allocation or create sockets through UI editing.
- `app/app-core.js:1117–1165` _lmMbRosterDrag: independent persistent roster and existing HUD editor integration implemented; pointer ownership missing, unrelated release propagation can be stopped during 400 ms tail, no dedicated blur cleanup. Earlier independent probes reproduced second-pointer move/end and unrelated mouseup suppression. Complete pointerId matching, cancellation/blur/visibility cleanup and scope compatibility-event suppression to original gesture. Preserve existing input release fallback, persisted layout, scaling, reset and viewport clamping.

## 17. Tests actually executed at e0c03e270

All completed exit 0:
```text
profiles.js
mbdeath.js
mbswap.js
mbring.js
fullmapfood.js
fullmaplifecycle.js
fullmaptwin.js
ingamespect.js
spectcoords.js
mbtwin.js
weightcamera.js
sendbounds.js
hotpaths.js
```

These tests verify existing fixtures, not equivalence of live gameplay feel. The independent priority/freshness/ghost cache probes in sections 3, 7 and 8 used extracted production functions in a Node VM with controlled dependency stubs. They are not end-to-end rendering or live multiplayer reproductions.

Add a minimal number of targeted regression cases to existing suites: mbtwin for source ranking and continuous trajectories, fullmaplifecycle/fullmaptwin for stalled/coverage/seam transitions, ghostbench for affected cache invalidation, mbswap/sendbounds for input timing and routing invariants, hotpaths for representative work counts, profiles/mbdeath/hudeditor for remaining UI. Prefer a short deterministic multi-source trace and focused benchmarks over numerous redundant tests.

## 18. Implementation sequence and completion gate

1. **Instrument first:** add role-specific packet and input timing to existing profiler, capture matched baseline. This is diagnostic work, not an architecture rewrite.
2. **Correct source policy:** reproduce actual rendered stale-main/fresh-secondary and controlled-view priority failures, implement coherent representative ranking and operation-specific freshness. Preserve all identity safeguards and existing tests.
3. **Preserve continuity:** visual handoff state tied to confirmed identity, measure seam/source switches. Keep authoritative own gameplay state and real split/eat/death immediate.
4. **Reduce duplicate work:** separate observation evaluation from visual interpolation/sort/render lists, incrementally and with exact consumer/index compatibility.
5. **Budget maintenance:** measure calibration, food transitions, tile renewal, ghost verdict holding; stagger/dirty-region invalidate without dropping coverage or correctness.
6. **Validate long sessions:** connection churn, source indexing, cleanup and stable memory.
7. **Consider worker/GPU changes only from measurements:** do not undertake speculative complete rewrite.
8. **Finish UI requirements:** use existing profile and HUD managers.

For each phase, document exact changed functions, benchmark before/after on comparable workloads, tests, known limitations and rollback boundary. Avoid unnecessary GitHub Actions executions; respect existing release workflow and concurrent development. Do not modify production or live branch outside the user's requested implementation process merely because this report exists.

The goal is not only to have all features pass unit tests. The controlled player's input, current local world and camera should remain as close as practical to single-player responsiveness, while additional connections provide coverage and independent players without introducing visual discontinuities or excessive processing.

**Audit limitations:** No live browser performance trace or current GPU benchmark was captured during the reported issue. No production code was modified during this audit. No test claim is made beyond the 13 completed suites and specific isolated probes. This document contains the findings and proposed engineering decisions, not a completed patch. Review current HEAD and validate before making changes.
