# Legend Mod Multibox: final corrective handoff

**Date:** 2026-11-28  
**Repository:** jimboy3100/jimboy3100.github.io  
**Audience:** Claude Opus  
**Scope:** Close remaining demonstrated Multibox defects; preserve existing architecture and gameplay.

## 1. Baseline and verdict

Published source inspected:

- `ogario/ogario.v4.js`: Git blob `79d6d87c248eca7a7ac6d0a95787369686c9eedd`.
- `ogario/spect.js`: Git blob `213ea0472482b87fc1fc85b450701c3c1f8bff08`.

Multibox is substantially complete in feature terms. Do not rewrite it. Both original focus reproductions now pass. The latest source contains genuine improvements to manual selection, orientation verification, disconnect fallback, player profiles, maximum capacity, movement, camera geometry, input lifecycle and network handling. The remaining confirmed problems are concentrated in the newly introduced automatic respawn scheduling and spawn-request accounting.

Inspect the current working tree and commits before editing: line numbers below refer to the audited blobs, and newer changes may already address these findings. Implement any outstanding fixes end to end. Do not stop at analysis. Do not introduce redundant systems, settings or tests. Do not enable GitHub Actions.

## 2. P1: Rapid death consumes the only auto-respawn attempt during the spawn cooldown

**Confirmed by independent execution of the actual published methods with a synthetic clock.**

Relevant commit: `6b3a9624fa5b`.

Relevant production methods in `ogario/spect.js`:

- `_lmSpawn(kind)`, lines 1167–1181.
- `_lmArmAutoResp()`, lines 1190–1203.
- `_lmCancelAutoResp()`, lines 1204–1207.
- `_lm102Kind(type)`, lines 1212–1219.
- `_lm102(type)`, lines 1220–1228.
- Opcode 16 death handling, lines 2375–2387 and 3173–3183.

The fallback waits `LM_MB_AUTORESP_FALLBACK_MS = 1500`, but `_lmSpawn()` rejects non-hello requests when `now - _lmLastSpawnReq <= 2000`.

### Reproduction A: no game-over packet

- Previous spawn request at t=9,800 ms.
- Player dies at t=10,000 ms; auto-respawn enabled, current socket open and ready, current slot and life valid.
- `_lmArmAutoResp()` schedules the one-shot callback.
- Callback executes at t=11,500 ms, only 1,700 ms after the preceding spawn request.
- `_lmSpawn('auto')` returns false due to the cooldown.
- `_lmAutoRespTimer` is null, no spawn request is sent, and no retry remains scheduled.

Observed result: zero spawn requests; timer null. A control fixture outside the cooldown produced exactly one spawn request.

### Required correction

Schedule the single recovery attempt at the later of the intended fallback time and the first legally eligible spawn time. For the currently observed strict `<= 2000` guard, an illustrative calculation is:

```js
const delay = Math.max(
    LM_MB_AUTORESP_FALLBACK_MS,
    this._lmLastSpawnReq + 2001 - Date.now()
);
```

This is illustrative, not a mandatory patch. Reuse existing timing constants and request logic, and account for the actual cooldown comparison. Avoid duplicating timing policy in multiple branches. If eligibility can change while a callback is pending, revalidate it at execution and permit only a bounded deferral to the eligible time, never an indefinite retry loop.

Preserve socket identity, socket generation, life generation, slot occupancy/epoch checks, readiness and login-popup safeguards. An obsolete callback must do nothing. Turning auto-respawn off, closing/removing a unit, changing servers or starting a new life must not leave a recovery request capable of spawning a player later.

## 3. P1: Game-over cancels recovery before establishing successful spawn

**Confirmed by independent execution.** `ogario/spect.js:1220–1228` currently does:

```js
_lm102(type) {
    if (type === 62 && this.player && !this.active)
        this._lmDeadIdle = true;
    if (type === 62) this._lmCancelAutoResp();
    var kind = this._lm102Kind(type);
    return kind ? this._lmSpawn(kind) : false;
}
```

### Reproduction B: game-over during cooldown

Use the preceding spawn at t=9,800 and death at t=10,000. Arm the fallback. Deliver type 62 at t=10,100. The handler cancels the existing timer, then `_lmSpawn('auto')` rejects the request. Result: zero spawn requests, timer null.

### Required correction

Do not consume the only recovery opportunity just because game-over arrived. Cancel the fallback when the intended request actually succeeds, the death is superseded, or the request is intentionally invalidated (setting off, removal, new socket/life, etc.). If the request is temporarily ineligible because of the cooldown, retain or reschedule the existing single-shot recovery for the first eligible time. Preserve prompt game-over-triggered respawn outside cooldown. A late game-over for the same death must not duplicate a successful fallback. Do not turn unrelated opcode 102 traffic or pongs into spawn triggers.

Check both ordering possibilities: game-over before the final world update that removes the last own cell, and game-over after the unit is marked dead. Do not change protocol semantics without evidence.

## 4. P1: Spawn helper reports successful transmission without transmission

**Confirmed helper-level inconsistency.**

`_lmSpawn()` updates `_lmLastSpawnReq`, clears `_lmDeadIdle`, cancels the timer, sets `_lmAutoRespFor`, calls `handleSendNick()` and returns true. However `sendNick()` at lines 1705–1726 only sends when `!this.active`. The transmission path can also reject a request because of socket/key readiness. `handleSendNick()` is at lines 2435–2443; `sendMessage()` at 1084–1094; `sendBuffer()` at 1077–1082.

Independent fixture: invoke `_lmSpawn('auto')` while a player is active and outside cooldown. The helper returns true, updates its timestamp and records the auto-respawn life. The actual `sendNick()` active-player guard prevents a spawn packet. The fixture reproduced the helper's state mutation; no live socket was used.

### Required correction

- Do not claim a request was transmitted when it was not.
- Reject or defer active-player, unready-socket, stale-generation and pending-login requests appropriately according to their existing semantics.
- Propagate the minimal reliable send outcome through the existing spawn methods, checking call sites before changing return contracts. Preserve legacy/private-server hello flows and login handling; do not indiscriminately impose an agar.io-specific readiness requirement on all servers.
- Update `_lmLastSpawnReq`, `_lmAutoRespFor` and recovery state only for an accepted actual send, not a discarded request. A successful local WebSocket enqueue is not proof of server acceptance; keep that distinction.
- Preserve guest fallback, manual respawn with auto-respawn disabled, existing anti-spam cooldown, token and encryption behaviour. Never advance encryption state on a send that was not actually queued if that would desynchronise the protocol; inspect existing cipher contracts before modifying the shared send path.
- Ensure a delayed game-over received while the unit is alive cannot incorrectly consume recovery for its current life.

Do not add a competing spawn state machine or periodic retry timer. Reuse the existing helper and bounded per-death fallback.

## 5. P2: Defensive low-level focus API verification

The previous major focus failures are corrected. Commit `8429ebb3fc88` introduced `lmMbCanSteer`, `lmMbUnitValid`, pending selection, calibration-aware manual selection and central focus validation.

`lmMbUnitValid()` at main lines 388–393 checks registry membership and removal, not socket availability. `lmSetMbUnit()` at 347–359 validates this predicate. Normal disconnect and manual selection paths now handle availability correctly. However a direct API call can potentially select an unavailable registered connection without starting recovery.

This is a defensive concern, not a reproduced normal-gameplay failure. Check actual callers and the public API contract. Distinguish a registered dead/connecting player intentionally selected for respawn from an offline unit with no recovery. Do not globally require living cells or an open socket for every focus operation: the existing deliberate dead-player selection and respawn grace must remain supported. Avoid another focus controller.

## 6. Corrections verified and to be preserved

Six isolated checks passed in the latest production methods:

1. Manual selection of an unverified living unit retains P1 focus and sets `_lmFocusWait = 1`.
2. A selected dead unit disconnecting with retry budget exhausted invokes fallback and transfers focus (controlled fallback dependency returning a surviving unit).
3. P2 profile nickname Beta remains Beta when P1 is Alpha and Multibox glow is disabled.
4. Direct `addBox()` at configured capacity returns null without reserving another slot.
5. `_lmKeepAim()` retains the effective transmitted target (fixture centre 10,20; aim 100,200; offsets 90,180).
6. `core.act()` refuses an aimed split of an unverified unit; split method not invoked.

These are isolated production-method checks with controlled dependencies, not full-game integration tests.

Preserve the following implementation changes:

- `8429ebb3fc88`: calibration-aware selection, pending focus, disconnect fallback, slot/object identity validation, safe action refusal.
- `2cdc0327267e`: life-specific input cleanup on disconnect/removal/disable/server change; explicit `lifeGen` in macro identity; aim lock ownership and mobile feed safeguards.
- `2cde2407cbe1`: per-slot server nickname independent of visual glow; local display identity consistency; configured maximum enforced at `addBox()`.
- `6e38633a1a0a`: actual transmitted aim retained in world coordinates; current-life centre validation; mirrored reconnect and Rotate Map movement; existing 40 ms movement cadence.
- `e3e67d4ed4e7`: order-independent multi-player camera, stale background unit exclusion, camera smoothing and existing combat zoom limit.
- `97921faf6596`: typed opcode 102 spawn handling, handshake/login deferral, socket/slot-bound login, correct DataView subrange sending.

**Camera decision:** retain the existing 80% combat zoom limit. History and tests establish that always-middle mode centres between players rather than promising to fit every distant player on screen. The previous suggestion to change that limit is withdrawn. Do not add a new camera option.

Preserve independent P1–P6 connections, Full Map coexistence, individual slot removal, profile persistence, stable rings/minimap/roster/viewport indicators, Rotate Map, existing gameplay physics, rendering, mobile controls and protocol behaviour. Preserve `mbInactive` move/stay migration and do not restore redundant old switches.

## 7. Performance corrections and remaining profiling

`a512be2f12a9` improves retained spatial-index correctness: validity per hide step rather than timestamp alone, correct tie ordering, connection stamps, and `LM_MB_GRID_MAX_DRIFT = 64` with rebuild beyond that limit. Preserve it and existing freshness/invalidation checks.

`c66c46b45e26` improves stale food handling and eliminates unnecessary jelly-array allocation in pooled pellets. Preserve the incremental food model, reference safety and shared reconciliation.

Previous developer-reported median reconciliation results (not rerun on this revision): Multibox + Full Map 0.847 to 0.687 ms; Full Map 0.685 to 0.577 ms; mb5 0.586 to 0.517 ms. Latest retained-index simulations reportedly produced identical frame hashes to rebuild-every-frame variants (60 s Full Map, 90 s Multibox). These are not measurements of whole-game FPS or proof of absence of freezes.

If profiling is feasible, use existing profiler and browser tooling. Measure P95/P99 frame duration, packet callback time, reconciliation, jelly/rendering, GC, input latency, socket count and memory after reconnects. Compare equivalent workloads (P1, two players, six players, Full Map coexistence where permitted). Distinguish network latency from main-thread delays. Report configurations and reproducible measurements. Do not invent benchmark results.

The mass/position calculation still has packet and frame invocation paths; interpolation may justify both. Only remove genuinely redundant work if measured, preserving camera, HUD and split indicators. Do not arbitrarily lower the 40 ms control cadence, drop incremental packets, introduce another renderer/spatial index or create a separate scheduler without evidence.

## 8. Minimal targeted regression requirements

Extend **existing** `developers/tests/ingamespect.js` section 26e; do not create a new test suite. Add the smallest fixtures that reproduce these timing and transmission defects:

| Fixture | Required result |
|---|---|
| Rapid death; no type 62; fallback initially falls inside cooldown | Exactly one spawn at/after legal time, no leftover timer |
| Type 62 arrives during cooldown | Pending recovery retained/deferred; exactly one legal spawn |
| Type 62 arrives outside cooldown | Immediate legal spawn, no duplicate fallback |
| Type 62 before last-cell removal | No false success while active; later death still eligible |
| Spawn helper called while active/unready | No false success or cooldown/accounting mutation |
| Manual spawn before scheduled recovery | One accepted request; obsolete recovery cancelled |
| Late type 62 after successful fallback | No duplicate for same death |
| Setting disabled, generation changed, slot removed/reused, or new life before deferred callback | No obsolete transmission |

Use a deterministic fake clock. Test exact cooldown boundary (2,000 ms and first accepted millisecond, according to chosen comparator). Verify actual outbound packet count or reliable send result, not only helper invocation count or timestamp. Existing tests already cover normal 26e, disable, generation change, removal and manual paths; extend/reuse rather than duplicate all of them. If a change touches focus or movement, run the relevant existing `mbdeath.js`, `mbswap.js`, `spectcoords.js`, `splitmacros.js`, `weightcamera.js` or `phoneextras.js` tests. For shared-index changes, use `mbtwin.js` and existing benchmark tools. Run syntax checks and the relevant local tests, and the existing full Node suite if practical; no CI workflow activation.

Several earlier commits reported 131/131 Node suites passing. That is developer-reported and does not invalidate the new timing reproductions. Do not claim all tests pass unless actually run on the final revision.

## 9. Final acceptance and reporting

- All previous Multibox fixes preserved, with no feature removal or duplicate implementations.
- One bounded automatic recovery per eligible death, including rapid death, missing/early/late game-over, and manual intervention.
- No false successful spawn accounting, no cooldown consumption without accepted transmission, no obsolete timer callbacks affecting another connection/life.
- Manual selection, automatic fallback, explicit death-switch setting and reconnect behaviour remain coherent.
- Where permitted, verify P1/P2 and six-player gameplay, Full Map coexistence, Rotate Map, desktop/mobile controls, profile/skin identity, split/feed macros and sustained performance.
- Respect server-imposed limits and restrictions; no attempts to bypass them.

Return the final changed files, commits, actual test commands and results, any measured performance changes, and remaining limitations. Distinguish source-level correctness, isolated tests, complete integration tests and live gameplay verification. Do not declare the system defect-free solely because features exist or a test suite passes.

## 10. Verification limitations of this review

The review inspected the two published production files, 25 recent commits and the auto-respawn regression-test section. The previous focus defects and four other behaviour checks passed in isolated execution. The two cooldown failures and the spawn helper accounting inconsistency were independently reproduced with controlled fixtures. The local Windows machine was offline through Desktop Commander. Unpublished changes, full repository tests and live browser performance were not independently verified. No production code was modified by this review.
