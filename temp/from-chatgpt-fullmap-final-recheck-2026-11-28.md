# Legend Mod Full Map — final recheck and implementation handoff

**Date:** 2026-11-28  
**Recipient:** Claude / Opus 5.5, Legend Mod development  
**Repository:** `jimboy3100/jimboy3100.github.io`  
**Scope:** Targeted Full Map correctness fixes and performance verification. Preserve existing functionality and avoid another architectural rewrite.

## 1. Baseline and evidence

This handoff consolidates the preceding Full Map audit supplied by the user. The audit inspected the following published source revisions:

| File | Git blob prefix |
|---|---|
| `ogario/ogario.v4.js` | `a253b0e64431` |
| `ogario/spect.js` | `213ea0472482` |

Relevant commit: `860236011304` (ghost reconciliation). Food reconciliation changes: `c66c46b45e26`.

The preceding audit independently executed the extracted production ghost matcher, a narrowly modified matcher, the contribution functions and the stale-food check. It did not modify the repository, run the complete test suite or independently verify the latest implementation in live agar.io gameplay. This handoff is a consolidation of that audit, not a fresh inspection of the current checkout. Line numbers below are relative to the audited revision. Verify the current checkout and locate functions by name before editing; do not redo any fix already correctly implemented.

**Verdict:** Full Map is substantially implemented, with important remaining correctness issues. Do not mark it completely fixed until the confirmed issues have been resolved and the outstanding verification has been performed. No broad rewrite is warranted.

## 2. Status of existing implementation

| Requirement | Audit assessment |
|---|---|
| Playing with Full Map enabled | Implemented |
| Multibox and Full Map coexistence | Implemented |
| Independent spectator lifecycle | Implemented |
| Coordinate calibration | Implemented |
| Rotate Map compatibility | Implemented |
| Duplicate player-cell reconciliation | Substantially improved |
| Skin and colour consistency | Substantially improved; remaining issues below |
| Viewport borders and labels | Corrected in source |
| Stalled spectator handling | Improved |
| Owned-cell ghost ambiguity | Corrected in normal cases |
| Main-socket freshness in ghost matching | Corrected |
| Old connection generations | Validated |
| Leaderboard association | Improved; protocol limitations remain |
| Same-name, same-colour players | Remaining defect reproduced |
| Stale food reconciliation | Improved; edge cases remain |
| Retained spatial-index validity | Corrected |
| Food-object pooling | Improved |
| Performance optimisation | Substantial improvements |
| Complete live gameplay verification | Outstanding |

## 3. FM-01 — P1: Mixed-direction ghost twins

**Evidence:** Independently reproduced using production `_lmGhostMatch()`; targeted proposed correction independently tested in isolation.

**Location:** `ogario/ogario.v4.js`, approximately lines 2627–2644, `_lmGhostTwoCols()`.

### Defect

The function distinguishes players sharing a nickname and colour on one connection when another connection sees them in different colours. The current implementation splits comparison-connection colour evidence based on which connection supplies the visible copy:

```js
if (one[d] === g) {
    at = cs[idx[h]] * 2;
    c = cc[idx[h]]._lmRawColor;
} else if (one[h] === g) {
    at = cs[idx[d]] * 2 + 1;
    c = cc[idx[d]]._lmRawColor;
}
```

The `* 2` and `* 2 + 1` expressions create separate buckets for the same comparison connection. Rendering ownership is not identity evidence and must not alter the ghost verdict.

### Reproduction

Two touching physical cells belong to two players sharing nickname `X`. Each cell has radius 60. Connection A sees both as red. Connection B sees one as blue and one as green. Four observations describe the same two physical cells. Hold positions, colours, masses and observations constant; change only which duplicate supplies the visible copy.

| Scenario | Current matcher |
|---|---:|
| Both visible copies supplied by A (same-direction twins) | 0 — retain ghost, correct |
| One visible copy supplied by A and the other by B (mixed-direction twins) | 1 — hide ghost, incorrect |

### Required change

Use one colour-evidence bucket per comparison connection, regardless of hidden/visible direction. For example, the minimal conceptual change is:

```diff
 if (one[d] === g) {
-    at = cs[idx[h]] * 2;
+    at = cs[idx[h]];
     c = cc[idx[h]]._lmRawColor;
 } else if (one[h] === g) {
-    at = cs[idx[d]] * 2 + 1;
+    at = cs[idx[d]];
     c = cc[idx[d]]._lmRawColor;
 }
```

This is an illustrative local patch; inspect the surrounding bucket allocation, stamp/reset logic and all consumers before applying. Preserve existing same-connection grouping, spatial optimisation, connection isolation and raw-colour semantics. Do not introduce a second matcher or spatial grid.

### Regression acceptance

The preceding isolated correction passed these four cases:

| Comparison colours | Visible direction | Current | Proposed |
|---|---|---|---|
| Different | Same | Correct | Correct |
| Different | Mixed | Incorrect | Correct |
| Same | Same | Correct | Correct |
| Same | Mixed | Correct | Correct |

Extend the existing ghost regression section in `fullmaplifecycle.js` to cover these cases, including permutations of input order and visible-copy selection. For a fixed observation set, ghost identity must not change solely because the representative drawn cell changes. Existing legitimate duplicate suppression must continue to work.

## 4. FM-02 — P1: Ghost nickname, skin and leaderboard association

**Evidence:** Source-confirmed inconsistency.

**Location:** `ogario/ogario.v4.js`, approximately lines 88027–88038 (renderer); also approximately lines 55596–55611 (`targetingLead()`).

### Defect

The matcher has improved leaderboard/ghost association logic, including prior and subsequent snapshots, changed rank order, missing/truncated boards and connection generations. The renderer still associates ghosts with the latest leaderboard by index:

```js
var ghostNick = ghost.nick ||
    (LM.leaderboard && LM.leaderboard[length]
        ? LM.leaderboard[length].nick
        : lmT('game2.ghostCell'));
```

It then retrieves a skin using that nickname:

```js
application.getCustomSkin(ghostNick, "#000000", undefined, true);
```

If the original leaderboard is `[Alpha, Beta]`, a ghost list contains their corresponding positions, and the next leaderboard is `[Beta, Alpha]`, the renderer can display Beta's skin at Alpha's previous ghost position even when the matcher recognises that identity is uncertain. This is relevant to the previously reported incorrect and duplicated skins.

### Required change

- Use the existing `lmGhostRowLevel()` association mechanism in the actual ghost nickname/skin resolution path. Inspect its contract and related snapshot helpers rather than inventing a parallel association system.
- When identity is unresolved, use the existing generic ghost representation. Do not resolve a player skin using an unsupported rank-index fallback, including via the generic translated label.
- Inspect the provenance of `ghost.nick`; do not assume that a populated nickname is authoritative if it originated from an invalidated rank association.
- Avoid repeatedly changing the displayed skin solely because leaderboard positions change. Do not carry a previously resolved identity across a connection generation or other invalidating condition.
- Inspect all direct ghost-to-leaderboard-index associations, particularly leaderboard mass, sector information and `targetingLead()`. Use the same evidence policy. Do not present uncertain mass/sector data as definitely belonging to a named player or target the wrong position. Preserve existing neutral and unavailable states where possible.
- Keep normal live-cell skin resolution and user skin settings unchanged.

### Acceptance

Extend existing leaderboard/ghost tests: stable supported association retains the intended label/skin; reordered or incomplete leaderboard evidence does not assign another player's identity; old-generation associations are not reused; targeting and leaderboard annotations do not silently attribute another player's ghost to the selected rank. Confirm that generic ghosts remain renderable.

## 5. FM-03 — P2: Contribution diagnostics before first world update

**Evidence:** Independently reproduced with extracted production functions.

**Locations:** `ogario/ogario.v4.js`, approximately lines 3013–3028; `ogario/spect.js`, approximately lines 606–639.

### Defect

```js
function _lmMbStalled(sp, now) {
    var w = typeof sp._lmWorldStamp === 'function'
        ? sp._lmWorldStamp()
        : 0;
    return w > 0 && now - w > LM_MB_STALL_MS;
}
```

A source that has never received a successful world update is correctly not necessarily classified as stalled. However, the subsequent contribution predicate is insufficient:

```js
return lmSrcFeeds(sp, now) && !_lmMbStalled(sp, now);
```

| Condition | Current `lmSrcContributes()` |
|---|---|
| Calibrated source with recent successful world update | `true` |
| Calibrated source with no successful world update ever received | `true` — misleading |

### Required change

Distinguish readiness from actual contribution. For current `spect.js` sources, actual contribution requires an available connection and a successful, appropriately fresh world update. Do not substitute socket-open time, packet arrival, calibration completion or ping for successful world processing. Preserve compatibility with older cached source implementations where necessary; explicitly distinguish unsupported timestamp APIs from supported APIs returning an initial zero stamp.

**Important:** `lmSrcContributes()` is also used by reconciliation. Inspect all callers before tightening the predicate. If a caller needs readiness or calibration eligibility rather than actual fresh contribution, preserve that semantic with the existing appropriate predicate or a narrowly scoped helper. Do not break initial calibration or create an initialization deadlock to fix a diagnostic counter.

### Acceptance

Extend `ingamespect.js` to verify the pre-first-update state, fresh contribution after a successful update, loss of fresh contribution on stall, and recovery. Confirm calibration can still complete and disconnected/old-generation sources cannot contribute.

## 6. FM-04 — P2: Stale main-source food versus fresh spectator evidence

**Evidence:** Independently reproduced current policy; safe corrective implementation still needs evaluation. This is a policy limitation, not an instruction to delete authoritative food indiscriminately.

**Location:** `ogario/ogario.v4.js`, approximately lines 4634–4649, `_lmFoodStaleCheck()`.

```js
for (k = 0; k < obs.length; k++) {
    var s = obs[k]._lmFoodSrcN;
    if (!(s > 0) || _lmFoodFreshAt[s] === _lmFoodFreshQ)
        return;
}
```

The `!(s > 0)` branch treats the main source as sufficient evidence regardless of freshness.

| Extracted fixture: stale pellet inside a contradictory fresh viewport | Removed by current stale check |
|---|---|
| Stale spectator observation only | Yes |
| Stale spectator observation plus main-client copy | No |

This protects the existing main-client pellet lifecycle, but may keep obsolete food visible during a main-connection stall.

### Required evaluation and conditional fix

- Separate authoritative protocol state from the merged rendering decision. If the existing freshness/coverage model supplies sufficiently reliable contradictory evidence, suppress the obsolete main observation in the merged drawing list only.
- Do not delete the main client's authoritative food object, fabricate a removal packet, release an object still referenced by an index/entity or disturb the normal main-source lifecycle.
- An incremental update omitting a pellet is **not** proof of removal. Agar.io does not continuously resend all existing pellets. Reuse the existing established contradiction semantics; if they do not justify safe suppression, retain conservative behaviour and document the limitation.
- Preserve pellets outside reliable fresh coverage and when the main source is fresh. Ensure rendering can recover when valid main/spectator observations resume.

### Acceptance

Extend `fullmapfood.js` with the reproduced stale-main-copy case, fresh-main protection, absent-only incremental updates, stale/uncalibrated covering sources and recovery. Verify that merged rendering suppression, if implemented, does not mutate authoritative state or corrupt pooled objects. If safe evidence cannot be established, report FM-04 as a remaining protocol/policy limitation rather than claiming a fix.

## 7. FM-05 — P2: Do not overstate leaderboard bracketing guarantees

**Evidence:** Protocol limitation; existing approach is valuable and should remain.

Relevant helpers:

- `lmGhostRowLevel()`
- `lmGhostRowsBoard()`
- `lmGhostRowsBoardCut()`
- `lmGhostRowsList()`

A leaderboard before and after the ghost list with identical ordering does not prove that the order was unchanged between those snapshots. An undetectable sequence can be Alpha first, then a ghost list produced when Beta was first, then Alpha first again. The server may not expose a shared snapshot identifier.

Retain bracketing as stronger evidence, not absolute identity proof. Correct comments such as “The order did not change across the list” to describe observed snapshot agreement. Do not claim definitive protocol guarantees without supporting packet captures or shared identifiers. The audit noted that no original agar.io packet capture pairing the two lists had been recorded. Avoid another heuristic identity system to address an inherently unobservable case. FM-02 must use the existing evidence levels consistently and conservatively.

## 8. Architecture and performance safeguards — preserve existing work

### 8.1 Viewport geometry

The audited implementation uses previously measured viewport dimensions:

| Parameter | Value |
|---|---:|
| Canonical map width | 14,142.14 units |
| Spectator view width | 5,071.75 units |
| Spectator view height | 2,972 units |
| Columns | 3 |
| Rows | 5 |
| Spectators | 15 |
| Horizontal overlap | Approx. 529 units |
| Vertical overlap | Approx. 175 units |
| Minimum edge margin | 8 units |

Preserve coordinate scaling, orientation, map offsets, Rotate Map compatibility, planned viewport overlap, borders and labels. Do not add spectators or alter the measured geometry without new evidence. Planned coverage is not actual live coverage: sources may still be calibrating, moving, stalled, refused or recovering. Keep those states distinguishable.

### 8.2 Spectator lifecycle

Preserve the audited implementation of opening Full Map during gameplay, closing it without disconnecting playing units, independent Multibox ownership, reconnecting failed spectators, slot reuse, avoiding simultaneous replacement sockets, cancelling obsolete timers, refusal detection, spectator captcha handling, reconnect-loop prevention and population-based gating.

Population hysteresis: suspend above 180 players; allow reopening at 170 or fewer. Keep this behaviour. Server refusal can prevent complete live coverage; do not report complete coverage merely because sockets exist. Do not change server restrictions or captcha handling as part of these fixes.

### 8.3 Movement traffic

Preserve the existing throttled unchanged-target transmissions: previously approximately every 50 ms; now every 500 ms while travelling and every 1,000 ms when settled.

| 15 spectator connections | Nominal unchanged-target transmissions/s | Reduction |
|---|---:|---:|
| Previous | 300 | — |
| Moving | 30 | 90% |
| Settled | 15 | 95% |

These are theoretical rates from configured intervals; changed targets, ping and other protocol traffic are additional. Do not reintroduce per-frame or 50 ms redundant target traffic.

### 8.4 Retained spatial index

Preserve invalidation/rebuild behaviour on new world packets, new or removed cells, connection identity changes, target position changes, velocity changes, ownership changes, excessive index age and excessive predicted movement. Preserve the fixes for equal timestamps across separate frames and deterministic matching order. The audited maximum predicted movement before rebuilding is 64 units. Do not discard the persistent index merely to fix ghost matching.

### 8.5 Ghost matching performance

Preserve the spatial grid of ghost reach areas, primary single traversal over observations, connection-major sorting, early nickname filtering, reusable typed arrays, bounded candidate grouping and early rejection of impossible mass combinations.

Earlier reported synthetic benchmark: 5.60 ms before optimisation, 1.53 ms afterwards (72.7% lower execution time). This was not an independent benchmark of the newest colour-evidence changes. Do not present these figures as current live frame-time measurements.

Current audited limits:

```js
LM_GHOST_GROUP_MAX = 128;
LM_GHOST_POOL_MAX = 256;
```

These distinguish physical cells from duplicate observations. Dense candidate groups still incur sorting, comparisons and seam reconciliation costs. Extend the existing benchmark with concentrated cell populations and overlapping spectator views; include mixed-direction twins. Compare the same workload before and after the targeted fixes. Report median and, where available from the existing benchmark, tail latency and maximum. No evidence currently establishes a new performance regression.

Avoid extra full-world scans, per-frame allocations, unbounded collections, duplicate matchers and repeated skin lookups. Keep any added identity association work bounded and reuse existing snapshots/helpers. Do not trade correctness for unmeasured speed or introduce a new rendering engine in this handoff.

### 8.6 Food pooling and memory

Preserve `_lmFoodRelease()` safeguards against pooling objects that still belong to a food entity or observation index, have an owner, are in removal animation, have duplicate-matching references or contain incompatible account/friend information. Preserve invalidation of the old calibration anchor before pooling. The audited cap is 256 pellets per spectator connection. Retain the array-reuse correction for pellet renewal. Verify through existing reconnect/soak checks rather than creating a redundant suite.

## 9. FM-06 — Live gameplay and performance acceptance

Live verification remains outstanding. The preceding source audit is not proof of correct sustained gameplay. Use existing local/manual verification facilities and available game sessions; do not add GitHub Actions or a new test framework.

| Scenario | Expected behaviour |
|---|---|
| Play normally, then open and close Full Map | Playing connection, ownership, controls and normal game state survive; Full Map detaches independently |
| Full Map with Multibox active | Existing active-unit switching and ownership remain correct; no interference between playing units and spectators |
| Rotate Map with Full Map | Calibrated coordinates, overlap, borders, ghost/food positions and applicable targeting remain consistent |
| Dense fights and overlapping viewports | No duplicate physical cells/skins attributable to reconciliation; no unexpected colour flicker; monitor frame-time spikes |
| Identical nicknames and colours | Different physical identities are not conflated solely because representative observations change |
| Leaderboard changes around ghost updates | No unsupported nickname/skin attribution or incorrect leaderboard targeting |
| Spectator stall/refusal/reconnection | Accurate ready/contributing/coverage states; no reconnect storm or orphan timers/sockets; stale rendering follows existing conservative rules |
| Main connection stall and recovery | Correct freshness handling without deleting authoritative state; rendering recovers |
| Population gating | Preserve >180 suspend / <=170 reopen hysteresis |
| Both supported rendering modes | Consistent ghost, food, skin and coverage semantics; no renderer-specific regression |
| Sustained session and repeated Full Map toggles | Check frame-time distribution, responsiveness, memory trend, active sockets/timers and recovery; preserve existing optimisations |

Record the actual environment, renderer, Full Map/Multibox settings and observed results. Distinguish application frame-time stalls from network/server latency. If live verification cannot be performed, record it as unverified, not passed. Avoid fixed FPS claims without comparable measurements.

## 10. Minimal test strategy

The user requires targeted testing without materially slowing development. Extend existing tests only, using the current local test commands and existing benchmark harness. The names below are from the preceding audit; locate their actual paths in the current repository.

| Existing test | Required addition |
|---|---|
| `fullmaplifecycle.js` | Mixed-direction ghost twins; input-order and representative-copy permutations |
| `fullmapfood.js` | Stale main-source food, genuinely contradictory fresh evidence, authoritative-state preservation |
| `ingamespect.js` | Contribution state before the first successful world update; stall/recovery |
| Existing leaderboard tests | Reordered/incomplete leaderboard versus ghost labels, skins and targeting |
| Existing performance benchmark | Concentrated ghost candidates, overlapping views and before/after comparison |
| Existing reconnect/soak checks | Pooling, lifecycle and resource stability |

Run the directly affected checks and a lightweight existing integration/smoke check where available. Do not add another test framework, large redundant suite, duplicate production implementations or GitHub Actions workflow. Do not report tests as passed unless they were executed successfully. Do not change unrelated functionality to satisfy a fixture.

## 11. Implementation order and final report

1. Verify current HEAD, inspect the named functions and callers and determine whether any items are already fixed correctly.
2. Implement FM-01 first, with its targeted regression, because the failure is reproduced and the correction is narrow.
3. Implement FM-02 using the existing leaderboard association mechanism; address FM-05 documentation/evidence semantics in the same pass.
4. Implement FM-03 after reviewing contribution predicate callers and preserving calibration semantics.
5. Evaluate FM-04 and implement only a demonstrably safe rendering-only correction; otherwise document the unresolved policy limitation.
6. Run targeted local tests, the existing dense-scene benchmark and the available live verification for FM-06.
7. Deliver an evidence-based final report using the following structure for each FM item:

| Field | Required information |
|---|---|
| Status | Fixed / already fixed / partially fixed / unresolved / unverified |
| Changes | Exact files, functions and relevant line references |
| Root cause | What was wrong and why the change addresses it |
| Verification | Tests/commands actually executed, observed outcomes and relevant measurements |
| Regression considerations | Existing functionality preserved, limitations and any outstanding risk |

Include the final commit or working-tree revision, any unexecuted tests, live verification limitations and any implementation decisions that depart from this handoff. Do not claim Full Map is fully fixed on the basis of source changes alone.

**Final instruction:** Preserve the existing architecture, 15-spectator geometry, independent gameplay/Multibox lifecycle, rendering pipeline and performance optimisations. Resolve the specific remaining defects with minimal, coherent changes. No duplicate implementation, feature creep, broad refactor or CI workflow changes.
