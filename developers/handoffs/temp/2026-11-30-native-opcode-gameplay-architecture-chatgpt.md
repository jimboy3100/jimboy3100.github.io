# Legend Mod / Claude (Opus): native opcode gameplay architecture, complete implementation handoff
Date: 2026-11-30
Owner decision: ALL ten ideas approved for design, with meticulous integration into existing implementation. Do not interpret approval as permission to activate unverified wire semantics.
Published source examined: 04054efbadd36aa8a6a72b5855bcbc8c1ee83b7a
Earlier idea review: 14cc2a18bcbe3ba3017570b47c988999608b51ea
Local cross-check: 5831d52f0 (older than published source)
Preceding protocol handoff: developers/handoffs/temp/2026-11-30-native-protocol-final-recheck-chatgpt.md, including Claude response and AP-23 correction f3f8e9355.

## 0. Read this first: owner requirements and implementation policy

The owner selected all ten ideas, but explicitly wants clever improvements to actual gameplay, no bullshit, no duplicate features, and no needless work. Think about what existing implementation each idea replaces or extends; do not simply add another feature beside one that already exists. The intent is improved reliability, accuracy, responsiveness and performance, with Full Map, 1–6 player Multibox (default two), simultaneous playing + Full Map, Rotate Map, private-server protocols, Replay, Practice, Canvas2D and WebGL all preserved. No new sockets or speculative sends. No additional high-frequency intervals or full-world scans. No unnecessary UI/settings or separate duplicate statistics, minimaps, teamboards, kill feeds or physics systems. No automatic movement, splitting or changes to actual game physics from prediction.

The native protocol correctness phase is complete for previously mandatory issues. Five existing suites and two independent malformed-packet fixtures passed at local 5831d52f0; published 46bc751dd inspected separately. AP-23 now records compressed passive spectator protobuf metadata with diagnostics on only, at most four inflations per spectator, stale generation/socket/slot guards and no gameplay callback. Preserve that implementation. The present document is a NEW improvement design, not an assertion that the current project is broken or that these proposals are already implemented/tested.

Important evidence distinction:
- A: existing packet data actually consumed by LM today. Improvements may proceed after targeted testing.
- B: native client schema/source-supported but current web-server emission and semantics unverified. Collect evidence before enabling gameplay consumers.
- C: unknown fields. Research only; never guess meaning.
- Illustrative helper code and thresholds below are specifications, not verified drop-in patches. Rebase against latest source, follow AGENTS.md and actual module boundaries. No new TypeScript compilation pipeline; use JavaScript with JSDoc and the existing declarations in developers/types. The repository reverted the TypeScript build pilot.
- Do not use the former raw-packet sniffer or wrap sockets anew. Use the existing protocol inventory and existing parser outputs.
- Keep diagnostic observations aggregate-only, bounded and opt-in. No tokens, personal IDs, nicknames or raw packet dumps in reports.
- Avoid unnecessary GitHub Actions; existing changed-file verification and compact test additions. Preserve public APIs unless explicit versioned migration.

## 1. Approved ideas and the architectural mapping

| Idea | Goal | Actual disposition |
|---|---|---|
| 01 Native player identity | Accurate skin, ghost, cross-source identity, multiple split pieces | Extend existing canonical identities, conditional on live native ID evidence |
| 02 Temporal ghost attribution | Recover missing mass/sector without wrongly naming ghosts | Upgrade existing mb-ghosts observation resolver |
| 03 Cross-connection consumption | Prevent stale eaten-cell copies resurrecting | Extend existing eaten-twin logic, only after reproducing remaining case |
| 04 Confirmed split/merge | Unify inconsistent numeric timer, ring and sound state | Replace three independent inference mechanisms in existing controller |
| 05 Motion-aware indicators | Better threat urgency from relative movement | Reuse existing velocity and compareCells pass |
| 06 Group-aware Full Map recovery | Isolated recovery without reconnect storms | Extend existing lifecycle, never weaken stale coverage |
| 07 Native party tracking | Original-client party members in existing minimap | Evidence-gated adapter into teammate model |
| 08 True elimination evidence | Distinguish pieces consumed from whole player eliminated | Extend internal event meaning, preserve public kill event |
| 09 Physics calibration | Improve existing single/double/triple split and threat models | Centralize formulas with output parity, then passive research |
| 10 Unknown metadata research | Determine actual 69 extra byte / 54 header semantics | Extend lmProtocolAudit with correlations and role/mode breakdown |

Architecture: main socket / playing units / passive tiles -> existing validated packet parsers -> shared bounded observation and evidence functions -> existing identity, merge, threat, lifecycle, party and event consumers -> existing rendering/HUD/minimap/replay. This is not a second world model. Integrate small helpers into existing files. Canonical physical cell identity, spatial matching, ownership, food suppression, Full Map lifecycle, replay, existing protocol inventory and public event APIs all remain.

## 2. Idea 01: native player identity reconciliation (conditional)

Raw opcodes 16, 53/54, protobuf 60/61. Current physical-cell identity already exists in LMexpress/engine/core/multibox/mb-ghosts.js:
```js
function lmCellIdentity(cell) {
    if (!cell) return 0;
    return cell._lmCanonId || (cell._lmCanonId = ++_lmCanonNext);
}
```
_lmCanonCarry transfers a canonical key between validated twins. removeCell's _lmMbHandTo preserves identity when the drawing representative changes. Keep this system. It is not a proof of native identity if its originating geometric match is uncertain.

Separate:
1. Physical cell (piece), same validated native cellId in a verified namespace plus incarnation, not just numerical equality.
2. Player owner (one player can own several pieces): native ownerId potentially groups pieces but must NOT collapse them.
3. Per-connection observation: raw cell id, source, connection generation, arena/world epoch, local incarnation, coordinate transform.
Example: owner 81, distinct cell ids 712/713/714, two sources each = six observations of three pieces of ONE player. Never suppress the three pieces as one because ownerId matches.

Source-supported decoded protobuf 60 native arena leaderboard includes ownerId, 61 state contains cellId/ownerId. No current live proof these are emitted on official web servers, or share namespaces with raw 16/53 IDs. accID, wireId, cellId, ownerId must NOT be conflated. Same nickname is weak evidence; same original server colour within one connection can support a group; proximity is supporting evidence, never identity alone. Across connections colours may differ. Missing native identity is unknown, not different.

### 2.1 Preserve wire leaderboard IDs without changing public display contract
packet-dispatcher.js opcode 53/54 reads flags 2 nick, 4 id, 8 self, 16 friend; current self row replaces id with 'isPlayer'. Preserve original value with presence, including zero if transmitted:
```js
var wireId = 0, hasWireId = false;
if (flags & 4) {
    wireId = data.getUint32(s, true);
    hasWireId = true;
    id = wireId;
    s += 4;
}
if (flags & 8) {
    nick = this.playerNick;
    id = 'isPlayer';
    this.playerPosition = position;
}
// existing friend logic unchanged
this.leaderboard.push({
    nick: nick, id: id,
    wireId: wireId, hasWireId: hasWireId,
    isFriend: isFriend, isFBFriend: isFBFriend
});
```
Preserve existing bounds check before read, delta/deltio special self handling and rollback on malformed packet. Equivalent fields in secondary leaderboard parser, retaining current field names and compatibility. Do not assign new IDs to old/private protocol rows with no wire field.

### 2.2 Native evidence integration
Files:
- core/multibox/mb-ghosts.js: lmCellIdentity, _lmCanonCarry, _lmGhostGroups; extend evidence, not canonical-id implementation.
- core/multibox/mb-food-dedup.js: _lmMbTwinTest, _lmMbNearest, existing _lmMbGridFor; strong verified identity can narrow candidates before geometric matching.
- core/world/packet-dispatcher.js and spect.js: use existing decoded 60/61 messages only after validation; do not apply a parallel arena world state.
- core/world/cell-model.js: initialize/reset new optional metadata on constructor/reset/reuse, including pooled cells. No stale ID after reuse.
- lmObsIds(src), lmObsOfSource(src), lmObsTrack/Untrack: reuse per-source indexes.

Proposed tri-state evidence:
```js
var LM_ID_UNKNOWN = 0, LM_ID_SAME = 1, LM_ID_DIFFERENT = -1;
// proposed helper, not present today
var evidence = lmNativeCellEvidence(cell, other);
if (evidence === LM_ID_DIFFERENT) return false;
```
A validated SAME may fast-track candidate matching only after preserving freshness, generation/arena, identity-incarnation, kind, coordinate calibration, ownership rules, current representative and no two different own players. UNKNOWN falls back to original matching. Do not short-circuit _lmMbTwinTest before its existing safety checks. Same native ownerId is a grouping constraint in _lmGhostGroups, not a physical-cell match. If native observations contradict geometric evidence, fail closed, do not overwrite or force merge.

Native capability gates: same verified server family/build/mode, role, connection/arena epoch, namespace, observed stable cross-source mapping, no reuse ambiguity. Separate capability availability from per-record confidence. Native adapter should be inactive unless evidence supports it. If capability disappears, existing matching remains fully functional.

Performance: no second permanent registry of every food/virus/ejected mass; only relevant player-cell metadata. Reuse lmObsIds and spatial index. No per-frame string keys. Do not expose wire personal identifiers in diagnostics. Benefits conditional: skin and colour consistency, distinguish same-name opponents, correct split-piece owner groups, more accurate ghost suppression/leaderboard, potentially less geometric search.

## 3. Idea 02: bounded intelligent ghost tracking (available now)

Read mb-ghosts.js functions lmGhostRowLevel, lmGhostRowOf, lmGhostName, lmGhostAtRow, lmGhostOfRow, lmGhostOfName, lmGhostObsAtRow, _lmGhostNearRow, lmGhostRowsBoard, lmGhostRowsBoardCut, lmGhostRowsList. Existing protocol 69 provides x/y/mass and unknown byte without explicit ID; 53/54 has separate ranking snapshots. No snapshot correlation established. Existing bracketing before/after list is intentionally conservative: row level 1 weak, 2 bracketing agreement (not proof; A->B->A possible), 3 changed (ambiguous), 0 unknown. Preserve it. Current _lmGhostNearRow approximate values displayed with existing ~ and nonclickable styling. Existing expiration LM_GHOST_LIST_MAX_AGE = 3000 ms, ghost coverage slack 200 ms, coverage max age 500 ms. Do not override these by making predictions count as fresh observations.

### 3.1 New state, integrated into mb-ghosts.js
Use bounded track/observation history of two to four samples per tracked ghost; reuse arrays/records sized to actual ghost list, capped to prevent unbounded memory. Example record:
```js
{
    trackId: 0,
    x: 0, y: 0, mass: 0,
    previousX: 0, previousY: 0,
    vx: 0, vy: 0,
    observedAt: 0, previousAt: 0,
    evidence: 0, generation: 0
}
```
Separate observed measurement, association confidence, prediction. Track key is not a verified owner. Keep genuine identity anchors from existing evidence, known own units or validated visible player cells. A hypothesis propagated repeatedly is not new independent evidence. Do not label bracketed association as server-confirmed identity.

Update once on accepted 69/53/54 snapshots and optionally relevant existing 16 observation commits; no new render-loop history scans. Preserve valid established links; solve only ambiguous components. Example:
Previous A=12400 B2, B=12100 E4, C=8000 C3.
Next list rank1=12800 E4, rank2=12500 B2, rank3=8100 C3.
Physical movement continuity suggests A->2, B->1, C->3.
Illustrative cost matrix (lower better):
A: [91,4,48]; B: [3,88,57]; C: [62,51,2].
Cost Cij=wp*Ep + wm*Em + wr*Er, normalized position-prediction error, mass-change discrepancy, rank transition discrepancy. Rank lower weight than strong continuity/identity. These example weights and scores are not measured.

Candidate gating:
- Same arena/generation and valid time ordering.
- Use plausible movement envelopes, not invented hard universal speed. Splits, biggest-piece changes and camera transformations can cause centroid jumps; ghost location semantics need verification.
- Mass change may be large during consumption/ejection/virus/splits; reject only genuinely impossible transitions, not every abrupt change.
- Candidate competing ownership and duplicate-name ambiguity matter.
- First resolve independent unique candidates; only solve small remaining connected ambiguous components (bounded exhaustive/Hungarian with unmatched dummy options if necessary); reject tied or low-margin solutions, leave large/crowded groups unresolved.
- One-to-one global assignment, no one ghost used by multiple rows. Do not force every track to match: new/left players and absent ghosts are normal.
- Use second-best assignment margin and independent anchor quality; low confidence never becomes authoritative. Clear stale state.

### 3.2 Extend existing resolver and presentation
```js
function lmGhostObsAtRow(lm, k, out, near) {
    // keep existing verified observation path
    // keep existing approximate path
    if (near && out.status === LM_OBS_UNAVAILABLE) {
        lmGhostTemporalObservation(lm, k, out); // proposed
    }
    return out;
}
```
Actual implementation must avoid early returns preventing fallback, preserve AMBIGUOUS semantics and one-to-one assignment, and keep at/gi/mass/x/y contract. Use existing LM_OBS_NEAR for qualified estimated row attribution, never LM_OBS_RESOLVED based solely on a prediction. Do not automatically override an existing unresolved/ambiguous conflict. _lmBuildLbGhostData/_lmRefreshLbGhostData in economy-handlers.js already implement one data row per visible leaderboard row, approximate dimmed ~ mass/sector nonclickable, existing hidden rows and expiry. Reuse. Do not construct another leaderboard.

Consumers:
- leaderboard: can show qualified estimate using existing ~ with position/mass from genuine recent snapshot (not made-up numeric mass).
- minimap: only appropriately qualified observations; do not claim exact player position.
- director (modules/director.js): use established tracking identity, don't jump to ambiguous target; current calls near=false, preserve that for strict targeting.
- targetingLead / lmGhostAtRow: retain established identity requirements; estimated row stays nonclickable.
- ghost suppression _lmGhostMatch/_lmGhostGroups: never temporal-only attribution as positive identity proof.
- skins and colours: no speculative identity.
- _lmRefreshPredictedGhosts/teamboard: preserve existing confidence rules.

Reset on connection/arena/world/replay epoch changes, replay backward seek, invalid snapshots, expiry. Rotate Map: store canonical coordinate history or reproject correctly; no fake displacement caused by rotation, invalidate velocity on transform discontinuity. Prediction retains last actual timestamp, never renews observation expiry. Use existing ghost matcher spatial grid (32, threshold 256), typed arrays, pool bounds; no expensive temporal assignment per frame. Test rank swaps, same nickname, missing row, shorter board, A->B->A, invalid packets, unknown/near/clickability, stale list, own P1/P6, full map and rotation. Extend ghostbench and existing leaderboard probes, benchmark dense scene.

## 4. Idea 03: cross-connection consumption reconciliation (targeted extension)

Critical correction to earlier brainstorming: this is ALREADY partly implemented. Do not duplicate.

cell-model.js removeCell(eaten) sets:
```js
this._lmEaten = !!eaten;
if (eaten) this._lmEatenT = LM.time;
```
mb-food-dedup.js lmMultiboxPositionTwin already holds older matched copies behind an eaten twin while removal animation runs or within LM_MB_EAT_HOLD_MS (comments mention observed ~120 ms delay). _lmMbHides, _lmMbHandTo, _lmMbPosDup and canonical carry handle representative handoff. Full Map food lmFoodRemove(cell,eaten) already suppresses other copies using _lmFoodEaten and removes from the reconciled list; do not replace this. Confirmed explicit eat records differ from ordinary out-of-viewport removal. Both main and Spect.updateCells parse raw eater/victim IDs. Spect removes victim even if eater unknown, correctly.

First reproduce a deficiency beyond existing hold path:
- hidden duplicate survives hold interval,
- representative changes during eat animation,
- >2 sources see same physical cell,
- old observation arrives after verified consumption,
- raw ID reused,
- transform/connection changes.
If existing mechanism handles these, stop; no duplicate implementation.

Only if needed, add bounded consumption evidence for a specific physical-cell incarnation with canonical key, source/generation/rawId, consumedAt and verified duplicate evidence. A canonical key inferred from a weak geometric match is NOT proof. Prefer validated native cell ID if available or independently strong matching, otherwise preserve existing conservative behaviour. Do not use same ownerId or nickname alone. A stale record must not suppress a genuinely new cell incarnation. Local receive order on two independent sockets is not global server order; newer arrival alone is not proof of newer server observation. Without verified sequence, use conservative bounded hold and local lifetime proof.

Hooks:
- main updateCells and Spect.updateCells: explicit validated eat event evidence, after packet validation; distinguish ordinary remove entries.
- removeCell(true): preserve evidence before links destroyed; do not generate a second event.
- lmMultiboxPositionTwin/lmMbFrameHide: reuse existing hold/suppression, keep stale proven copy visually hidden without modifying its authoritative source state.
- connection/world/reset paths: release bounded state; avoid holding removed cells alive.

Never recursively call removeCell(true) on other source copies. It would trigger ownership, animations, death, counters, replay/kill effects. Never remove an owned P1–P6 cell because another connection says it was eaten. Each source's authoritative parser controls own lifecycle. Preserve actual death animation once, own merge effects, pellet logic and statistics. Test >2 copies, delayed copy, new incarnation, ordinary viewport removal, no cross-player suppression, own cells, source closure, replay. Extend mbtwin/fullmaptwin only if reproduced.

## 5. Idea 04: one server-observation-driven MergeTimerController (highest priority)

Actual finding: THREE separate timing-state implementations share only duration formula.
- LMexpress/engine/mergetimer.js CellTimer(): 100 ms polling, prevMass/prevCount and nextMass allocations. Detects count increase/new pieces and priorMass > currentMass*1.4.
- core/render/render-2d-overlays.js drawMergeProgressRings(): sets cell.splitTime=Date.now() when first drawn; clears when one piece; recalculates duration from current mass. Rendering initiates timer, may disagree with numeric deadline.
- LMexpress/modules/hudhelpers.js trackMerge(owner,cells,count,now): independently infers splits/pops with _lmHHEnd, _lmHHDur, _lmHHPm, tracks beep/beepAfter and per-owner readiness. mergeFrame uses known server check, ready>=2, 1500 ms cooldown.
Do not add a fourth system. Keep MergeTimerController as sole owner of timing state; numeric text, rings, sound consume the same deadline. Preserve public compatibility of current API and legacy window.playerCellsId fields until consumers migrated.

### 5.1 Observe successful outgoing splits
ws-client.js sendMessage returns Boolean. Main sendAction standard branch currently calls sendMessage(view) without returning; sendSplit currently emits LMEvents split before send. Spect.sendAction returns Boolean; Spect.sendSplit currently _lmAimSend(), _lmEmitSplit(1), sendAction(17). Add internal observation of a genuinely successful official-protocol split request, not just action attempt:
```js
const view = this.createView(1);
view.setUint8(0, action);
const sent = this.sendMessage(view);
if (sent && action === 17) {
    lmOwnSplitRequest(this, performance.now()); // proposed
}
return sent;
```
Adapt to actual sendAction paths; preserve existing encryption/key advancement, private atomic opcodes 28/26/27, Senpa opcode 22, Garix tabID, Sigmally shuffle, macro order and cursor behaviour. No new packets. Keep existing LMEvents 'split' and Replay Studio bookmarks contract unless deliberately migrating documented semantics; internal confirmed request distinct. Do not pretend successful WebSocket send proves server acceptance. Bound pending request queue, scope owner generation/life, expire rejected/unused intentions; multi-split may have multiple pending requests before one observed update.

### 5.2 Confirm from accepted world packets
Raw 16/255->16, 32 own IDs, 18/20 clear/reset and own lifecycle. P1 uses LM.playerCells, _playerCellIDSet; P2–P6 Spect.getOwnPlayerCells(), _lmOwnsId(), connectionGeneration, _lmLife. Each owner independent (not combined playerCellsMulti). Capture small prior own snapshot only when needed, after structural validation and before mutation. After fully accepted update compare raw IDs/incarnations, authoritative radius targetSize, new IDs, own-cell counts, consumption (merge or virus evidence), pending intentions. 32 can arrive before/after 16; ownership can be pending without actual world cell. Don't arm on first spawn, viewport reappearance, clear/reset, identity transfer, unrelated unit spawn, stale packet, failed update, count growth with no confirmed split evidence. New child and parent that lost mass should arm on confirmed split; simultaneous merges/splits may hide count growth, use validated evidence and otherwise unknown. Virus-induced pop is a different causal classification, not a manual split. If uncertain parent-child linkage, do not pretend precise parent assignment. Use local observation time as measured time, not exact server execution time. Actual confirmed own-cell consumption can end timer but does not prove eligibility time. Reset only owner on death/life reset; focus switches do not reset any timer.

Suggested interface (proposed additions):
```js
MergeTimerController.onSplitRequest(owner, sentAt);
MergeTimerController.onWorldCommit(owner, cells, observedAt);
MergeTimerController.remaining(cell, now);
MergeTimerController.progress(cell, now);
MergeTimerController.resetOwner(owner);
```
Use one time domain for all three consumers; live monotonic time, replay recorded timeline, practice clock if supported. Unknown state, counting and eligible-estimate distinct; sound not replayed for historical events/seek, no bogus countdown when user enables settings midlife. One fixed duration/deadline policy per confirmed split; ring reads same deadline as numeric timer and sound rather than recomputing using current mass. Verify duration mass-at-arm assumption per server; don't change formula during refactor.

### 5.3 Remove duplicate writers after migration
Renderer currently:
```js
if (!cell.splitTime) cell.splitTime = now;
```
Replace timing responsibility with read-only MT.remaining/progress using shared clock; unknown returns null, ring omitted. Preserve drawing style, radius +6, getLegendWorldAttachedRenderPoint, thresholds colours, existing visibility/settings interactions. Rings already called separately for P1 and each unit.
```js
var remaining = MT.remaining(cell, now);
if (remaining === null) continue;
var progress = MT.progress(cell, now);
```
hudhelpers trackMerge: remove independent _lmHHEnd/_lmHHDur/_lmHHPm inference once all readers verified; read shared per-owner readiness, preserve cooldown and beep-once behaviour for newly armed split, not old eligible pieces; supported server gate. Numeric timer: remove polling inference/nextMass allocations, keep only necessary presentation cadence or derive at render/read. Keep legacy fields as projection if needed; no second state writer. Audit all external/script consumers before removing any fields or timer interval. Shared state activates for any existing merge feature (rings, timer, sound), not only mergeTimer checkbox. No per-cell timers.

### 5.4 Preserve formula
Current duration = 29 + (8/300)*mass seconds, from LegendWorld/Expanding Land server.c merge_seconds, Agar.io estimate. cellMass uses targetSize not interpolated size, mass=size²/100. Examples mass600 =>45 s; 50=>30.33 s; 3000=>109 s. Not verified official eligibility. Keep exact formula initially, server-family guards, independent per-slot lifetimes. Replay seek should reconstruct or mark unknown, not advance wall time.

Tests: existing mergetimer/hudhelper/overlay tests (verify actual names), mbdeath, ingamespect. P1 and P2–P6 simultaneous independent splits, focus swap, one cell each not split, failed send, refused world packet, new ownership order both ways, manual vs virus pop, merge then resplit, simultaneous eat, owner death/reconnect, ID reuse, midlife setting toggle, replay pause/seek, private/practice parity. Compare all three consumers at same time; no renderer writing state; zero regressions when disabled.

## 6. Idea 05: motion-aware opponent indicators, reuse existing velocity (high priority)

Already implemented in core/multibox/mb-food-dedup.js:
```js
function lmObsVelocity(cell, x, y, now) {
    var t = cell.updateTime;
    if (!t || !Number.isFinite(cell.targetX) ||
        !Number.isFinite(cell.targetY)) {
        cell._lmVX = cell._lmVY = undefined;
        return;
    }
    var dt = now - t;
    if (dt < 8) return;
    if (dt > 1000) {
        cell._lmVX = cell._lmVY = undefined;
        return;
    }
    cell._lmVX = (x - cell.targetX) / dt;
    cell._lmVY = (y - cell.targetY) / dt;
}
```
Main and secondary world parsers call it before writing next target position. Used in cross-connection matching; do not introduce new velocity tracking. Extend confidence/discontinuity handling only if needed; must preserve existing twin tolerance behaviour. Use targetX/Y/Size, updateTime, _lmVX/Y for observed motion, x/y/size for rendered geometry. Transform velocities correctly on Rotate Map/reprojection or invalidate until next valid samples. Guard stale source/generation/arena, zero time, short/long intervals, split/virus/large discontinuity and nonfinite fields. Do not mix wall and monotonic clocks. Keep the existing matching speed's semantics if introducing a differently filtered value specifically for threat assessment.

Relative movement: opponent position minus owned piece position r=(rx,ry), relative velocity v=(vx,vy). Closest approach during short horizon H: t=clamp(-dot(r,v)/dot(v,v),0,H), d²=norm(r+t*v)². Proposed helper (caller checks finite and nonnegative horizon):
```js
function lmClosestApproach(rx, ry, vx, vy, horizon) {
    var vv = vx * vx + vy * vy;
    var t = 0;
    if (vv > 0.000001) {
        t = -(rx * vx + ry * vy) / vv;
        t = Math.max(0, Math.min(horizon, t));
    }
    var dx = rx + vx * t, dy = ry + vy * t;
    return dx * dx + dy * dy;
}
```
Illustration: distance850 world units, relative closing0.5 units/ms, horizon150 ms =>775 units. Negative closing speed means retreat; this is only an illustration, not server collision prediction. Horizon 0–250 ms candidate research range, not measured default. Use common-time projection of stale-but-valid observations, account for observed update cadence and measured recent RTT, not naive RTT-as-exact-one-way. Cap uncertainty/age, reject untrusted velocity, no long extrapolation. Velocity is average of last accepted observations, not guaranteed future movement; opponent can change direction or split suddenly.

### 6.1 Integrate in existing traversal
core/world/world-cell-updates.js compareCells already selects controlled player's own cells, calculates mass thresholds, culls offscreen cells with margin, uses pooled cache records and integrates Dying Light threat classification. Reuse traversal; do not scan LM.cells again. Use relevant own piece(s) for threat, not camera centre; use lmPlayerPoint only where player-centre purpose appropriate, not replacing individual piece geometry. Existing _lmMbOwnLive and _lmOwnProxy ownership rules must exclude every own unit from enemy threat, including drawn proxy. Only calculate for plausible threatening/nearby player cells, excluding pellets/viruses/ejected mass, hidden twins, invalid observations. Preserve size/mass categorization and selection biggest/smallest semantics. Where using multiple own pieces, bound work (existing max cell counts), cheap distance reject first.
Pooled records example additions:
```js
_obj.threatLevel = level;
_obj.motionConfidence = confidence;
```
Initialize same shape for existing _cachePool/_pool growth paths and triple split cache if relevant. No temporary vector/object per cell/frame. Existing static classification when unknown/stale or unsupported family. Do not change global base enemy mass colors/skin semantics just to show motion.

Consumers: lmDlThreatLevel (runtime-globals.js), compareCells, drawSplitRange, drawDoubleSplitRange, drawOppRings/drawBOppRings, existing modules/hudhelpers.js edge-threat HUD. Keep real geometric split ranges centred on actual drawn cell, initially only adjust urgency/priority of already existing indication; moving rings onto predicted location could be misleading. Do not mark retreating enemy safe simply because velocity points away. Preserve WebGL/Canvas2D ordering below cells, ring batches and overlays. Respect settings, no extra geometry/particles. Do not affect inputs, sendPosition, split actions, game state. Test stationary parity, approach/retreat, invalid velocities, new split, Rotate Map, source change, focus swap, own proxies and stale tiles; extend overlayfx/frametime. Measure actual overhead.

## 7. Idea 06: adaptive Full Map feed recovery (available now)

Already has spect.js _lmCamFresh, _lmFresh, _lmCoverageOk, _lmTileStateNow, _lmTileTick; core/multibox/mb-ghosts.js lmSrcFeeds/lmSrcStale; mb-food-dedup.js lmSrcContributes. Current thresholds serve DIFFERENT purposes:
- LM_SRC_STALE_MS 400 ms relative to fresh main feed
- LM_MB_STALL_MS 1000 ms absolute spectator rendering staleness when main not fresh
- LM_CAM_FRESH_MS 1000 ms camera freshness, exception for settled unchanged camera with world packets
- LM_TILE_STALE_MS 3000 ms tile world freshness
- _lmTileTick renews after 10000 ms continuously stalled via existing close/backoff.
Do not collapse thresholds into one. Main-relative logic already handles busy page delaying all sockets together, so add only missing group-aware renewal protection, not another stale classifier.

Observe existing valid packet times: main _lmLastWorldUpdate; Spect _lmWorldAt/_lmWorldStamp, _lmCamAt, _lmGhostTime, last network arrival (reuse existing where present; if absent only add cheap stamp at normal message ingress), malformed consecutive counts, current generation, socket open/eligible. Raw 16/255 accepted update vs 17 camera vs 69 ghost vs existing 226/242 signal. Do not add ping traffic. Empty accepted world updates are valid, camera unchanged can be legitimate. Healthy camera/ghost without accepted world = partial degradation, not authoritative coverage. Simultaneous delays could be page scheduling/network/server congestion, cannot assert cause without evidence.

Compute group health once in existing Full Map reconciliation/health/lifecycle tick; each _lmTileTick reads cached result. Eligible comparable active feeds of same arena only; avoid counting failed/refused/captcha, uninitialized or intentionally closed sources. Distinguish isolated stall (other feeds fresh) vs correlated delays. If many delayed together, temporarily defer mass renewal within a bounded maximum and use existing staggered/backoff budget to recover. Never indefinitely postpone recovery, never relax stale/contribution predicate. Maintain coverage UI truthful: stale is stale even during group delay. No additional sockets or change to tile geometry/camera refresh. Existing retry budgets and explicit incompatible-client/CAPTCHA/refusal handling take precedence; do not reconnect prohibited connections. Preserve playing units (do not close active player because passive tile health degrades). On background tab resumes, avoid burst reconnection without concealing unavailable coverage. Choose thresholds from observed cadence, not arbitrary certainty. Test one stall vs global delay, camera only, empty valid world, hidden tab, sustained outage bounded recovery, explicit refusal, playing+Full Map, Rotate Map, private-server transition; extend fullmaplifecycle/spectcoords.

## 8. Idea 07: native party tracking inside existing teammate model (conditional)

Protobuf 63 PartyCellUpdates (ownerId, GameArenaPoint x/y, optional nickname, optional member details; totalPartyMembersInArena), 64 native party leaderboard. Verify that live official web connection emits them, modes/roles, arena/party scope, coordinate reference frame, owner namespace, snapshot/delta semantics, cadence and removal. Do not assume mass or skin available. Schema support alone is not live capability.

After verified, add a small native observation adapter, e.g.
```js
{
    nativeOwnerId: 0,
    nick: '',
    x: 0, y: 0,
    observedAt: 0,
    generation: 0,
    source: 'native-party'
}
```
Include party/arena epoch and field presence as needed. Native owner ID not automatically same as LM teammate ID or account ID. Do not directly overwrite application.top5; existing teamboard, teammate colors/skins, minimap, friend tracking, LM comms depend on it. Reconcile sources with verified identity, per-field freshness and provenance, no nick-only merge. Example: native newer verified position, LM verified skin and mass, one projected row. Native-only members may have position but no mass, don't fabricate zero; retain existing UI semantics for missing data. Don't duplicate teammate dots, teamboard rows, or suppress unrelated same-name player. Keep native membership distinct from clan tag and friend flag. No automatic invitation, join, follow, move or party-token operations. If native source absent or stale, existing LM communication unaffected.

Files: packet-dispatcher.js typed 63/64 handlers, spect.js existing decoded envelope only where playing secondary receives relevant data; existing teammate-management model (locate precise writers/readers first), app-skins.js drawMiniMap, economy-handlers.js team rows, party/server/reset lifecycle. Do not let passive diagnostic-only compressed 102 callback enter gameplay; preserve AP-23 separation. Reset on leave/switch party, server, connection, replay seek. Use normal coordinate transforms for Rotate Map and map bounds. Verify native position only for actual own party membership and same arena. Native data need not be rebroadcast via LM. Tests nativeproto, teamscale, teamskins and existing minimap fixtures: duplicate nick, no native messages, malformed/incomplete update, partial-vs-snapshot, membership removal, stale data, P1/P6 separate party scopes, LM service unavailable, no extra dots.

## 9. Idea 08: real elimination intelligence (conditional for full-player events)

Current main world-cell-updates.js emits LMEvents 'kill' for consumption of an opposing piece:
```js
window.LMEvents.emit('kill', {
    time: Date.now(),
    nick: String(victimID.targetNick || '').slice(0, 60),
    mass: ~~(victimID.size * victimID.size / 100)
});
```
Existing eat processing also feeds _lmKiller, _lmKillerMultiAt, LMDeathRecap.eat, replay _lmRecEv('k', mass), merge events and virus sound. Preserve actual existing consumers, distinguish own-unit feeding from opponent consumption. Do not mistake every piece consumed for a whole player eliminated. Protobuf 62 is already authoritative own game-over processing; do not change that life handling. Native 65 arena events and 61 died/ownerId may establish whole-player elimination only if event semantics and scope proven. 61 disappeared may mean out of view, not eliminated. Raw opcode 179 BR event remains uncertain; do not invent its format.

Introduce normalized internal evidence concepts CELL_CONSUMED and PLAYER_ELIMINATED, without renaming or breaking the existing public 'kill' event contract. Actual eat event from raw16 establishes piece consumed. Whole-player elimination requires verified native elimination evidence or other genuinely authoritative proof, not no more visible pieces or disappearance from leaderboard. No native consumer until live evidence. Apply existing death recap, kill stats, match history, replay bookmarks and spectator director, no new kill-feed panel.

Consumer meaning:
- eat animation/mass consumed: individual cell consumed.
- death recap: own confirmed victim pieces and own game-over, maintain existing exclusions for own Multibox units.
- real elimination counter: confirmed whole-player elimination, never automatically increment on every cell eaten.
- replay bookmarks: distinguish piece vs elimination without breaking old recordings.
- director: prioritize confirmed major eliminations only; no false identity.
- statistics: distinguish authoritative game-over totals from local inferred events, don't double-add.

Deduplicate shared high-level events from P1, secondary players and passive tiles using validated physical victim identity/arena/incarnation and event scope. Do not deduplicate by nickname/time or ownerId alone (one owner may lose several pieces in same packet). No global server ordering claim from local arrival timestamps. Every connection independently updates its authoritative local cell and ownership state; only shared presentation/stats event is deduplicated. Own death must remain slot/life-specific. Reuse existing event handling, not parallel stats model. Add minimal fixtures to packets.js/ingamespect.js (two pieces same owner eaten, same event on multiple sources, ordinary removal, own-unit feeding, old life gameover, malformed event, missing native capability). Do not apply native message values to stats until semantics validated.

## 10. Idea 09: adaptive physics calibration (research, then validated changes)

Existing formulas in render-2d-overlays.js:
```js
// drawSplitRange: enemy/own radius + 760
this.drawWebGLRingsBatch(
    biggestCell, 760, defaultSettings.enemyBSTEColor,
    0.8, 1.0, 8
);
// drawDoubleSplitRange:
// quick double split: 2 * size + 760
// slow double split: 1.5 * size + 1520
```
Other consumers include triple split, split cursor/path indicators (Math.min(700, hypot(...)) in overlay), mass dominance, existing Dying Light threat, Canvas2D/WebGL ring writers, merge formula. They are indicator models, not proven exact collision boundaries. Read all call sites and preserve their offsets, distinctions, settings, server families, render style and coordinate systems. Do not blindly replace every occurrence of 700/760/1520 or assume these numbers are interchangeable.

### 10.1 Centralize rules without changing output
Example proposed API (adapt to actual shared physics helper location and existing signatures):
```js
var lmPhysicsRules = {
    singleSplitReach: function (radius) {
        return radius + 760;
    },
    quickDoubleSplitReach: function (radius) {
        return radius * 2 + 760;
    },
    slowDoubleSplitReach: function (radius) {
        return radius * 1.5 + 1520;
    }
};
```
Keep existing batch interface parameters where necessary, no per-cell object creation. First refactor must produce identical output, including WebGL vertex/ring and Canvas2D coordinates. Do not add duplicate range engine. After parity verified, use one validated server-family-specific physics policy for applicable helpers. Preserve current public settings and user-configurable dominance rates. Do not modify real server physics or Practice simulation as part of this indicator refactor.

### 10.2 Passive measurement of normal manual splits
Outgoing 17 (successful send only), incoming raw16/32, compressed 255->16, 242 server clock where valid, protobuf 33 config-change notification as invalidation clue. Use confirmed split observations from Idea04. Capture only existing normal gameplay actions, no scripted split/packet experiments on production servers and no extra traffic.
Example bounded record:
```js
{
    requestedAt: 0,
    confirmedAt: 0,
    initialRadius: 0,
    parentRawId: 0,
    childRawId: 0,
    originX: 0,
    originY: 0,
    samples: []
}
```
Actual implementation should use a bounded reusable buffer, scope by source/generation/life/arena and server family/mode/build; no permanent raw trajectory logs or personal IDs. Parent/child mapping only where independently strong; raw IDs alone across connections not proof. Track accepted target coordinates and timestamps, not rendered animation. Distinguish initial displacement, velocity decay, radius dependence, cursor direction/distance, single/consecutive split timing, distance travelled vs actual consumption reach. Measure relative displacement with known origin and account for parent/child continuing motion; do not equate total path length with split attack radius. Reject overlapping commands, ambiguous lineage, collisions, viruses, major mass changes, transform changes, reconnects, irregular timestamps/gaps and unstable observations. No automatic input changes.

Collect sufficient independent valid samples over relevant mass ranges and conditions; keep robust aggregate statistics/quantiles, compare against holdout observations; don't automatically replace constants from a few samples or current session. Establish acceptable accuracy and uncertainty before adoption; use stable reviewed profile per server family/version with fallback. Config change (33) may invalidate calibration, does not establish a specific physics change.

Server family:
- Official Agar.io: passive evidence needed.
- Expanding Land/LegendWorld: prefer actual server rules (server.c where verified).
- MultiOgar, Agar2, Imsolo, Garix: existing behaviour, separate profiles only if verified.
- Senpa: separate protocol/physics.
- Practice: deterministic simulator, preserve.
- Replay: recorded timeline, never mix samples into live calibration.
Merge eligibility caution: actual merge may happen long after eligibility because pieces are separate. Observed merge gives constraints/bounds, not exact eligibility timestamp. Keep 29+8/300*mass model until independent verification. Focus initial calibration on measurable split displacement/velocity, not automatic merge rule learning. Validate measured attack reach separately from travel distance.

Tests: existing world-update, rendering, merge/range fixtures; baseline pixel/geometry parity, sample rejection, multiple modes, private/practice/replay, stale/config invalidation. Do not claim measured improvements before real capture/calibration.

## 11. Idea 10: reverse-engineer unknown metadata and improve existing diagnostic report

profiler.js lmProtocolAudit already has ghostByte(), lb54(), protoFields(). No new sniffer. Raw69 record 13 bytes: int32 X (4), int32 Y (4), uint32 mass (4), unknown byte (1). Main packet-dispatcher counts byte before skipping. Secondary spect.js validates list length, reads x/y/mass, skips final byte; add equivalent aggregate correlation after full validation and appropriate official-server gate. Note existing ghostByte/lb54 helpers use official(lm) and may only accept main; use actual source role and verified official connection context, not blindly pass Spect instance or trust current main across stale arena. No gameplay meaning yet.

Raw54 aliases into 53 with two-byte prefix. Preserve original raw opcode and header before aliasing; secondary 54 currently separate branch, inspect actual format and supported parser before adding any consumption. Investigate how original client consumes both fields before speculative correlation. Do not assume byte = piece count, visibility, owner or stable ID, or header = snapshot sequence.

Aggregate correlation plan for 69:
- byte vs independently verified viewport visibility (use same source, calibrated coords and actual view, distinguish server meaning from local inference).
- byte vs independently established own player.
- byte vs piece count only when independently known complete owner-cell group.
- rank association vs independent identity, not rank-only inference.
- corresponding observations across existing calibrated sockets, only sufficiently validated identity/time match.
- per-bit frequencies and transitions, stable player attribute vs position/rank changes.
- playing vs spectator, game mode.
For 54 header: compare against entry count, own position, friend count, message variant, monotonic/wrapping sequence hypothesis. Repeated correlation is evidence, not proof; a matching header does not establish synchronization with 69 without paired evidence. Never derive identity using the unknown field and then use that inferred identity to validate same field.

### 11.1 Extend role/mode field-presence reports
Existing profiler protoFields principally uses:
```js
var t = ptypes.get(type);
```
Keep current report compatibility (rows/roles/proto/protoShape/ghostLastByte/lb54Header, overflow), add bounded breakdown by type, role, mode and validated source scope. Example (illustrative, not measured):
```json
{"type":61,"role":"spect","mode":":ffa","count":42}
```
Also field presence and nested record shape counts per role/mode, with actual hasOwnProperty (protobuf defaults are not observed fields). Verify sample count vs omitted fields, not just type frequency. Current cap512 rows,64 proto types,31 field names,64 masks each, bounded ghost/header histograms; do not multiply all caps unbounded by mode and role. Use finite enum/bounded key spaces, overflow counter, no raw bodies. Add research correlations only while audit explicitly enabled, reuse existing decoded objects, no duplicate parse/inflate, no allocations or extra passive inflation when off. Clear research state on audit reset and scope pending async work so obsolete results cannot contaminate a new research session. Keep AP-23 generation/socket/slot and closedByUser guards; passive diagnostic-only callbacks never play. Record diagnostic cap drops separately if distinction needed, preserve old counters/report.

Live procedure using existing inventory:
```js
window._lmProtocolAuditEnabled = true;
lmProtocolAudit.reset();
// normal gameplay in FFA, Experimental, Party, Teams, BR;
// use existing P1, unit and Full Map connections where supported.
lmProtocolAudit.report();
window._lmProtocolAuditEnabled = false;
```
Research proto60/61/63/64/65/69, raw69 extra byte, raw54 prefix. Need evidence of role, mode, cadence, field presence, namespace, coordinate frame, snapshot vs delta, lifecycle, semantics, live server build. No logging of authentication tokens, account IDs, raw payloads, friend positions or nicknames. Do not upload sensitive captures to public GitHub. Aggregate counts only. No extra sockets, speculative requests or opcode actions. New gameplay consumers gated until verified. Schema definitions alone do not count as completion of research.

## 12. Shared infrastructure and integration boundaries

Add only four small integrated capabilities: observation-derived merge state in mergetimer.js; bounded temporal ghost attribution in mb-ghosts.js; shared physics/threat calculation in existing helper area; evidence-gated native identity/party adapters in existing parser/reconciliation modules. Reuse current cell canonical IDs, per-source observation index, velocity, eaten-twin logic, food list, health state and event consumers. No monolithic native-protocol-engine.js, no separate full world state.

Main accepted update boundary in core/world/world-cell-updates.js around this._lmLastWorldUpdate = Date.now(); existing _lmOwnDeathCheck() follows. Spect.updateCells near end sets this._lmWorldAt = Date.now(), _lmBadRun = 0, returns true. HP0 recently enforces Boolean accepted-update semantics for Spect 16/64; preserve. Main parser and wrappers must use actual successful commit contract (check latest revision, do not invent true from undefined). Capture required pre-update owned state only after validation; publish after accepted commit. If parser fails or world is suppressed during spawn/reset gate, observations cannot advance life or timing state. No duplicate parser pass merely for new features.

Illustrative structure:
```js
if (lmMergeObservationNeeded(owner)) {
    lmCaptureOwnBeforeUpdate(owner);
}
// existing validated parser and world mutation
if (lmMergeObservationNeeded(owner)) {
    lmCommitOwnObservation(owner);
}
```
Direct calls/reusable storage, not general JS event object per cell. Existing LMEvents public contracts remain for higher-level notifications. Keep time domains explicit: monotonic live interval measurement vs Date.now legacy stamps vs replay timeline; never subtract across domains. All state scoped to arena/connection generation, life and incarnation as required. Reset on server/mode/party changes, disconnect, life reset, replay seek, cell pooling. Rotate Map transforms must be applied consistently; no artificial motion/identity changes. Follow JSDoc architecture, extend developers/types declarations and existing strict checks. No new TS build or global API expansion without existing conventions.

## 13. Performance contract and replacement matrix

| Operation | Execution point |
|---|---|
| Velocity observation | Existing accepted cell update path |
| Successful split request | Existing send path |
| Own split/merge confirmation | Accepted world commit |
| Ghost temporal association | Accepted ghost/leaderboard observation |
| Consumption evidence | Explicit eat event only |
| Group-health computation | Existing lifecycle/health tick |
| Relative motion/threat | Existing compareCells traversal and pools |
| Merge-ring projection | Existing render pass, read only |
| Physics sample | Relevant confirmed manual split only |
| Protocol semantic research | Opt-in audit only |

No new per-frame full-world passes, per-cell timers, extra sockets, unbounded histories, repeat decoding, extra per-frame vector allocations, per-packet DOM writes or high-frequency intervals. Preserve recently optimized packed jelly perimeter, existing WebGL renderer, Canvas2D path, indices, pools and food reconciliation. Proposed acceptance budget: additional steady-state rendering cost under ~0.5 ms on a dense comparable scene, no meaningful regression with optional capabilities inactive. This is a proposed target, not a measured result; benchmark on same hardware/scene, warm-up, compare distribution and packet cost, not one FPS reading. Track memory/GC and per-packet CPU, not just frame time. Do not claim speedup without measurements.

Replace:
- CellTimer independent split inference -> accepted-observation state.
- Renderer assigning cell.splitTime -> read shared deadline.
- hudhelpers trackMerge independent inference -> shared controller reads.
- Duplicated hardcoded physics formulas -> shared equivalent rules only after output parity.
- Existing rank-only approximate fallback -> constrained temporal evidence, preserving confidence rules.
Preserve: lmCellIdentity/canonical carry, spatial matching, existing food suppression, Full Map lifecycle, velocity calculation, minimap/teamboard, public kill/event API, audit inventory, all settings/translations and established modes. No redundant system in any of these areas. If a proposed improvement is already handled by newer code, verify and skip rather than duplicate.

## 14. Order of implementation and dependencies

Phase 1: unify merge state (Idea04 plus dependency for09), using actual accepted packet evidence and per-owner independent state. Replace all three writers only after compatibility verified.
Phase 2: temporal ghost attribution (02), bounded and non-authoritative; existing ~ display.
Phase 3: reproduce remaining consumed-copy problem (03). Implement targeted extension only if needed.
Phase 4: motion-aware threat (05), reuse velocity and compareCells. Preserve actual geometric ranges.
Phase 5: group-aware Full Map recovery (06), no change to authoritative contribution/coverage.
Phase 6: centralize physics with exact prior output, passive calibration (09); no speculative rule replacement.
Phase 7: diagnostic research (10, dependency for01/07/08), can proceed early in parallel, aggregate only.
Phase 8: integrate verified native capability adapters (01/07/08); keep inactive otherwise. Do not mark unavailable live evidence as implemented gameplay support.

Owner selected ALL ideas, no need to ask for further prioritization. Original qualitative priority order: unified merge state, temporal ghost attribution, motion-aware assessment, native owner identity (conditional), adaptive calibration (research), native party tracking (conditional), targeted consumption reconciliation, Full Map recovery, unknown metadata research, elimination intelligence (conditional). Previous ratings/percentages were qualitative, not benchmarks. Implementation order reflects dependencies rather than ratings. First three immediately useful priorities: merge consolidation, ghost attribution, motion-aware assessment. No monolithic rewrite.

## 15. Compact verification matrix

Use existing tests where available; confirm exact filenames in current repository, do not create duplicate suites. Extend existing targeted fixtures:
- 01: nativeproto.js, elidentity.js, mbtwin.js
- 02: ghostbench.js, existing leaderboard probes
- 03: mbtwin.js, fullmaptwin.js if present
- 04: existing merge timer/hudhelpers tests, mbdeath.js, ingamespect.js
- 05: overlayfx.js, frametime.js
- 06: fullmaplifecycle.js, spectcoords.js
- 07: nativeproto.js, teamscale.js, teamskins.js
- 08: packets.js, ingamespect.js
- 09: existing world-update and rendering fixtures
- 10: nativeproto.js, ingamespect.js
Keep previous AP-16/AP-17 fixtures and AP-23 guard tests green. Run changed-file verifier and relevant strict typechecks. Consolidate substantial verified batches, no manual GitHub Actions triggers.

Cross-cutting acceptance: same-name unrelated players; one owner multiple pieces; ID reuse and same numeric ID across unrelated namespaces; stale/unverified sources; delayed async after reconnect; failed sends and refused packet updates; controlled P1/P6 swap; dead P1 with surviving unit; default2 and 3–6 players; Full Map simultaneous play; Rotate Map during active observations; Replay seek/backward/pause; Practice; Teams/BR mode gates; private servers; WebGL/Canvas2D output parity; no setting duplication; no feature regressions. Confirm actual live availability before claiming any conditional capability complete. If a requirement cannot be implemented without live capture, document precisely what evidence is missing. Do not invent test results or claim the proposed code was executed. 

## 16. Source reference summary

Published inspected commit 04054efbadd36aa8a6a72b5855bcbc8c1ee83b7a. Earlier review 14cc2a18bcbe3ba3017570b47c988999608b51ea. Main relative paths below LMexpress/engine/ unless specified:
- core/multibox/mb-ghosts.js: lmCellIdentity/_lmCanonCarry ~65–77; source freshness ~87–125; ghost row/observations ~153–342; matching/groups ~512 onward.
- core/multibox/mb-food-dedup.js: lmSrcContributes ~293; _lmMbTwinTest ~350; lmMbFrameHide ~1013; lmMultiboxPositionTwin ~1452 (eaten hold ~1463); lmObsTrack/Ids/Velocity ~1547–1594; lmFoodRemove ~2180.
- core/world/packet-dispatcher.js: raw53/54 ~282; raw69 ~494; preserve original wire fields without changing existing row semantics.
- core/world/world-cell-updates.js: accepted update ~878; existing eat/kill/death recap ~1039–1210; velocity/coords ~1720–1735; commit ~2157; compareCells ~2696.
- core/world/cell-model.js: pooled cell reset identity, _lmEaten/removeCell ~1290 onward (lines moved after packed jelly changes).
- core/world/ws-client.js: sendMessage Boolean ~2340; sendAction ~2368; sendSplit ~2491.
- spect.js: sendAction ~1204; _lmEmitSplit ~1718; freshness/recovery ~1855–1970; sendSplit ~1986; raw53/54 ~2478–2520; 69 ~2522; accepted update ~3664–4083 (lines move); native diagnostic 102 already implemented.
- mergetimer.js: duration ~56; CellTimer ~143; controller ~258.
- core/render/render-2d-overlays.js: drawMergeProgressRings ~272; drawSplitRange ~2121; drawDoubleSplitRange ~2186; drawOppRings ~2373.
- LMexpress/modules/hudhelpers.js: trackMerge ~67; mergeFrame ~271; existing edge-threat HUD.
- core/world/economy-handlers.js: _lmBuildLbGhostData, _lmRefreshLbGhostData, _lmRefreshPredictedGhosts ~3762 onward.
- core/app/app-skins.js: drawMiniMap ~1695; native party adapter should integrate model before presentation.
- core/world/profiler.js: protoFields ~90; ghostByte/lb54 ~124–131; report/reset ~132–164.
All line numbers indicative of inspected revisions; verify before editing. Local older revision 5831d52f0 cross-check only. No production files were changed, no live captures, no proposed implementation tested. This is the complete technical handoff of the ten selected ideas, including the follow-up meticulous architecture review. Preserve all requirements; do not implement guesses as facts.

END OF HANDOFF

---

## Response (2026-11-30, implementation session)

Each idea was built in its own worktree, rebased onto the current master, tested, and pushed separately. Every listed commit is on origin/master. Checks after each landing: node --check, the area tests, typecheck.js (0 errors, 170 strict files at the end) and the globals/duplication/publicapi gates. Each agent also ran verify.js --changed (all ok). No live captures and no Chrome suites, except one glbatch run for Idea 05.

### Status per idea
| Idea | Status | Commits |
|---|---|---|
| 01 native identity | §2.1 done (wire ids kept). The rest is inactive until live evidence. | cab28da95 |
| 02 temporal ghost attribution | Done | 7721912e1 |
| 03 consumption reconciliation | Reproduced first. One real gap and three edge cases, fixed by the owner of mb-food-dedup.js. | b8c7acdfe (FX-eathold) |
| 04 one merge-state owner | Done | 99b0b5bd9, 314e8a625, a1d4fa5b1 |
| 05 motion-aware threat | Done | da8fefa11, 0158749a8, fa9877e72, 9df836575 |
| 06 group-aware Full Map renewal | Done | 00ba5dbde |
| 07 native party tracking | Inactive: needs live evidence | – |
| 08 piece vs elimination | Audited. One real misuse fixed. Native events inactive. | b54b69c9c |
| 09 physics calibration | §10.1 done with identical output. §10.2 not started (needs a measurement session). | 3ac178594 |
| 10 unknown metadata research | Done | cab28da95 |

### 04: MergeTimerController is the only merge-state writer
- **Evidence:** `onWorldCommit(owner, ownCells, pop)` is called only after an accepted update: the main standard, Garix and Sigmally parsers at _lmLastWorldUpdate, and Spect.updateCells just before its only `return true`. `onSplitRequest` is called only when a send succeeded: main sendAction now returns a Boolean on every path (17, 28/26/27, Garix, Sigmally shuffle, Senpa 22 behind _senpaCanSend), and Spect.sendAction covers 17 and 26-28.
- **Split rule:** a new own cell plus an own cell that lost more than 1/1.4 of its mass. Opcode 32 arriving after 16 is tolerated for 2 updates. Requests and in-update virus eats only label the cause (split / pop / unknown).
- **What arms nothing:** spawn, reset, takeover, reappearance, a refused update, and the first baseline update.
- **State and time:** state is per owner (main or each Spect), scoped to connection generation and _lmLife, in WeakMaps, with no interval. Live time is performance.now(); replay time is lmReplayClockMs, so pause freezes, a backward seek drops the state, and a missing time means unknown.
- **Readers:** the rings (read-only, null means no ring), the seconds timer (cell-model drawMerge and the GL text) and the sound (beep once per newly armed split; 1500 ms cooldown, ready ≥ 2 and the server gate kept) all read one deadline per split.
- **Removed:** the CellTimer 100 ms polling, the renderer writing splitTime, and _lmHHEnd/_lmHHDur/_lmHHPm.
- **Kept:** window.playerCellsId as a projection while mergeTimer is on (outside userscripts may read it). The formula 29 + 8/300 × mass (from targetSize) is unchanged.
- **Behaviour changes:** a feature switched on mid-life shows no countdown for existing pieces. Multibox units now also get the seconds timer.
- **Tests:** mergetimer.js was rewritten (90+ checks: P1 and P2-P6 at the same time, focus swap, failed send, refused update, 32 before/after 16, split vs pop, merge then re-split, death/life/reconnect, id reuse, mid-life toggle, replay pause/seek/no time, private vs Practice, three readers agreeing). About 30 mutants, all caught.

### 02: bounded temporal ghost tracking (mb-ghosts.js)
- **When it updates:** once per accepted 69 list, inside lmGhostRowsList, never per frame. Per connection: 32 tracks × 4 samples in two swapped buffers, raw server coordinates (so a Rotate Map flip adds no motion).
- **Gates:** same _connectSeq and replay epoch, time order, a gap no longer than 3 s, a movement envelope of 1000 + 0.6 u/ms × dt + radius, and mass growth up to ×4 + 250.
- **Cost:** position error / envelope + 0.5 × |log mass change| + 0.1 × rank change.
- **Solving:** independent groups up to 5×5 are searched exhaustively, with "unmatched" as an option. A link is kept only with a margin of at least 0.15 over every alternative; larger groups stay unresolved. Anchors come only from existing level-1/2 row evidence with a unique nick, are dropped on any conflict, and carry for at most 3 lists.
- **Integration:** only inside lmGhostObsAtRow with near = true, after every existing path found nothing. It returns LM_OBS_NEAR with at = -1 (never RESOLVED, never clickable) and the current list's real mass and place. AMBIGUOUS, resolved rows and LB-R17 "~" rows win over it. Every near = false consumer is unchanged.
- **Tests:** lbbots.js has 55 checks (swap, A→B→A, same nick, shorter board, tie, one-to-one, evidence wins, crossing players, stale, gap, replay reset, new connection, invalid list, Rotate Map, 32 cap). 20 mutants, all caught.
- **Cost:** ghostbench, dense worst case: update p50 0.12-0.2 ms and p95 0.3-0.76 ms per list; about 2 µs per row read.

### 05: motion-aware opponent threat
- **Reuse:** the existing lmObsVelocity speeds and the compareCells loop; no second scan.
- **New in mb-food-dedup.js** (lmObsVelocity unchanged): lmClosestApproach (returns d²), lmObsMotionConf and lmThrOwnConf.
- **Horizon:** 120 ms, which is 3 server ticks; the existing capture has 99 % of packet ages within 119 ms.
- **Trust:** 0, meaning the static verdict, for a non-finite speed, a sample 250 ms old or more (or in the future), a 10 % startSize/targetSize jump (split, virus or eat), or a speed above 3 × 2.2·r^-0.44 (split launch). Own pieces are held to the same rules. A new cell object (source or generation change) has no speed until its second packet. Rotate Map flips already transform velocities.
- **lmDlThreatLevel:** uses the closest approach, which is never farther than the current distance, so a retreating enemy is never marked safer. It uses lmPhysicsRules constants and returns early with no trusted speed, so the static output is identical.
- **Display:** intensity only. _lmThreatAlpha raises the alpha of drawOppRings and bubble rings for threatLevel ≥ 2. Position, radius and width are unchanged. Split ranges, merge rings, inputs, sendPosition, settings and UI are untouched.
- **Bounds:** an L1 distance reject first, at most 192 ring judgments per frame, and the pooled records share one 7-field shape across all 4 growth paths.
- **Cost, compareCells median ms/frame:** realistic 160 players 0.008 → 0.055; stress 2,016 cells 0.06-0.10 → 0.21; no speeds known: unchanged.
- **Tests:** dlthreat (fuzz parity of 4,800 calls equal to the old function, approach/retreat, invalid cases, Rotate Map, own units/proxies, focus swap, bounded work, pool shape), renderbatch (WebGL instance alpha equals the Canvas2D stroke alpha) and overlayfx. 32 of 33 mutants caught; the survivor only affects speed.

### 06: group-aware Full Map renewal (spect.js)
- **Where it runs:** there is no shared Full Map tick, so the first _lmTileTick of each 100 ms round computes Spect._lmTileGroup once and every tile reads it. No new interval and no new stamps: it uses _lmWorldAt/_lmCamAt/_lmGhostTime.
- **Silence:** a tile is silent when it has received packets before, nothing for LM_TILE_STALE_MS, and has no rejected-update run.
- **Eligible tiles:** same arena, not players, not refused/captcha/failed/closed, socket open for more than 3 s.
- **Correlated delay:** at least 2 tiles and at least half of them silent, plus 3 or more silent, or the main feed silent, or a page gap over 3 s. The renewal at the existing 10 s point is then held 10 s more and released one tile per second through the existing close/backoff/budget path; worst case about 34 s, never indefinite. An isolated stall renews as before.
- **Unchanged:** _lmFresh, _lmCoverageOk, _lmTileStateNow, lmSrcContributes and every threshold. Coverage stays truthful (a held tile reads stalled).
- **Kept from the multibox session:** FX-F1, MB-R27 and HP0. lmFullMapHealth().group reports the group state.
- **Tests:** ingamespect (33) and spectcoords section 14. 10 mutations, 8 caught. The 2 that weren't are already covered by other guards.

### 09: §10.1 physics rules in one place
- **The rules:** lmPhysicsRules in runtime-globals.js (760 / 1520; single, quick-double, slow-double and triple reach).
- **Readers:** drawSplitRange, drawDoubleSplitRange, triple split, the draw2Circles multipliers, lmDlThreatLevel (same expression order) and the cell-model special-skin waves.
- **Deliberately left:** the split-guide cap of 700 (a different rule), the dominance ratios (user settings), autoplay and botcore, practice-sim and wave animation.
- **Parity:** base vs branch byte-identical over 1024 render frames of both renderers × all switches × theme × Rotate Map, 9000 threat cases and 400 wave cases. overlayfx.js keeps a 256-frame, 1952-ring parity section.
- **§10.2 not started.** It would hook MergeTimerController's confirmed split, read raw (pre-flip) target positions at the accepted commit, key samples by server family, invalidate on 33/reconnect/life/replay, and never sample Practice or Replay. It needs a measurement session before any constant changes.

### 10 and §2.1: research inventory and wire ids
- **Wire ids:** 53/54 rows in the main and Spect parsers carry wireId/hasWireId (a sent 0 counts). The own row keeps id 'isPlayer'. Rows without a wire id get none, and cut-board rollback is unchanged.
- **Bug fixed in passing:** Spect turned raw 54 into 53 without skipping its 2-byte header, so unit and spectator boards were misread.
- **lmProtocolAudit:** report() keeps every existing field and adds breakdown (type × role × mode, at most 192 rows plus overflow; hasOwnProperty field presence and nested record shapes) and research.
  - 69 last byte, per role × playing × mode, per bit.
  - Own player vs other ghosts, geometric, main only.
  - Per rank-slot transitions between consecutive lists.
  - 54 header vs entry count, own position and friend count, with a delta histogram including wrap.
  - Counts only; no names, ids, positions or payloads.
  - reset() raises an epoch, and async 102 results from before it are dropped (staleAsync). AP-23 guards are unchanged.

### 03: reproduction (reported to the owner of mb-food-dedup.js)
- **Handled already:** eats within 200 ms, 3/4/6 sources, Rotate Map flips, the eater's connection closing, own P1-P6 cells, and no recursive removeCell(true).
- **Reproduced:** 2d (a same-tick hand-over plus eat let a third copy show and animate twice), S5 (reused id near a held copy), S6a (a feed gap cleared the hold) and S6d (draw-only mid-hold). Fixed by the multibox owner in b8c7acdfe (FX-eathold). S4/F4 (a first copy appearing after the eat) is weak position-only evidence and left to that owner.
- **By design:** S1 (eats more than 200 ms apart) is the intended hold limit.

### 08: audit result
- **Real misuse fixed (b54b69c9c):** feeding your own multibox unit showed in the death recap as "ate".
- **Fine as it is:** no consumer presents an eaten piece as a whole-player elimination; game-over stats, badges and match history use server totals. No eat is counted twice across sources, because only P1's parser emits presentation events.
- **Not needed:** the CELL_CONSUMED / PLAYER_ELIMINATED split, since nothing would consume it.
- **Resolved (owner's decision):** the Replay Studio label for grouped eaten pieces now reads "Eaten ×n +mass" in all 16 languages (02b9b8e99). Only the key's text changed; the 'k' event format and old recordings are unchanged.

### Still pending on live evidence (unchanged policy)
01 beyond §2.1, 07, the native side of 08 (protobuf 65, 61 died/ownerId, raw 179) and 09 §10.2 all wait for live captures. Collect them with the inventory while playing normally: `window._lmProtocolAuditEnabled = true; lmProtocolAudit.reset();`, play FFA, Experimental, Party, Teams and Battle Royale, then `lmProtocolAudit.report()`. report().breakdown and report().research now hold the evidence those ideas need.
