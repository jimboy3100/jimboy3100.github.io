# Legend Mod Multibox: final spawn-lifecycle corrective handoff

**Date:** 2026-11-28  
**Repository:** `jimboy3100/jimboy3100.github.io`  
**Recipient:** Claude Opus 5.5  
**Assignment:** Implement the outstanding corrections end to end, verify them using the existing tests, and preserve the current Multibox architecture and gameplay.

## 1. Baseline, evidence and scope

Latest published revision inspected by ChatGPT:

| Source | Identifier |
|---|---|
| `ogario/ogario.v4.js` | `b00538108a70bb27086da49f085cf86d0c4d3338` |
| `ogario/spect.js` | `9e95fed092170d61be7db625c7aa51215ed04265` |
| Repository commit | `01512946a176` |
| Latest Multibox-specific commit | [`3b61a6580f00`](https://github.com/jimboy3100/jimboy3100.github.io/commit/3b61a6580f00) |

Previous handoffs: `temp/from-chatgpt-multibox-final-audit-handoff-2026-11-28.md` and `temp/from-chatgpt-multibox-final-recheck-2026-11-28.md`.

**Verdict:** Multibox is substantially implemented, but not ready for unconditional final sign-off. Three spawn-lifecycle failures were independently reproduced, two further conditional eligibility failures were reproduced, and an asynchronous life-binding safeguard requires review. The previous major architecture, focus, camera, profile and movement changes should be preserved.

Before editing, inspect current HEAD and the working tree; line references below correspond to the audited revision. If newer changes already resolve a finding, verify rather than reimplement. Do not overwrite unrelated work. Do not create a replacement Multibox architecture, additional settings, duplicate rendering pipelines, permanent retry loops, new test framework or GitHub Actions. Respect server-imposed limits and restrictions.

### Previous corrections confirmed in source or commit patches

- Rapid death with automatic respawn falling inside the two-second cooldown: now deferred to the first eligible millisecond.
- Game-over during cooldown: recovery retained/deferred instead of prematurely cancelled.
- Active-player or failed send no longer counted as successful `_lmSpawn()` in the inspected normal paths.
- DataView subrange transmission corrected.
- Timer checks for socket, connection generation, slot epoch, life and current registry membership; new life cancels recovery.
- Permanently offline focus target rejected by `lmSetMbUnit()` in commit `3b61a6580f00`.

## 2. MB-01 (P1): successful manual respawn followed by a late game-over triggers a duplicate spawn

**Evidence:** independently reproduced by executing extracted production methods, including the actual `sendNick()`, `sendMessage()` and `sendBuffer()` path, with a controlled clock and simulated WebSocket. Both outbound packets had opcode 0.

**File:** `ogario/spect.js:1181–1267`, especially `_lmSpawn()`, `_lm102Kind()`, `_lm102()`, `_lmArmAutoResp()`.

Current `_lmSpawn()` records:

```js
this._lmLastSpawnReq = now;
this._lmDeadIdle = false;
this._lmCancelAutoResp();
this._lmAutoRespFor = kind === 'auto' ? this._lmLife || 0 : undefined;
```

A successful manual request clears `_lmAutoRespFor`. A delayed game-over packet (type 62) can then be interpreted as a fresh automatic request for the same death, even though a manual spawn request has already been accepted locally.

### Exact reproduction

Preconditions: dead registered player, current open socket, handshake ready, current slot/epoch, life 2, Background auto-respawn enabled, no pending authentication, eligible manual spawn.

| Time relative to first manual send | Event |
|---|---|
| 0 ms | `_lmSpawn('manual')` sends opcode 0 successfully. |
| 100 ms | `_lm102(62)` receives a late game-over for the same death. The cooldown blocks immediate automatic sending, but `_lmArmAutoResp(0)` schedules a timer 1901 ms later. |
| 2001 ms | Execute the timer, without introducing a new life. A second opcode 0 is sent. |

Expected: one accepted outbound spawn request. Actual: two. This is relevant to slow server spawn confirmation, network delays and pending captcha processing; the actual frequency in live gameplay has not been measured.

### Why the current test misses it

`developers/tests/ingamespect.js`, section 26e/6, currently expects the late game-over to rearm the recovery (`re6 === 1901`), then introduces a new life before running that recovery. Cancellation at the new life makes the test pass. It never tests the second timer reaching eligibility while the first request remains unconfirmed.

### Required correction

- Treat a successfully queued manual spawn as satisfying the **automatic** recovery obligation for that death. The obligation should be distinct from whether the server has accepted or completed the spawn.
- Preserve the ability to explicitly retry a failed or unanswered spawn manually, subject to the existing anti-spam interval. A manual retry is not equivalent to a second automatic request.
- Bind the accepted-request accounting to the correct life and connection. A new life or legitimate new socket must not inherit obsolete state in a way that blocks its first spawn.
- Consider the hello/login paths that satisfy the same outstanding request, without blindly marking all first-connection handshakes as death recovery.
- Do not cancel or clear state simply because a request was attempted or a game-over arrived. Use actual local send success.
- Do not introduce a periodic automatic retry. A queued WebSocket packet is not proof of server acceptance. If the server does not spawn the unit, preserve explicit user retry and report the limitation.

Implementation choice: reuse `_lmAutoRespFor` if its semantics can be safely extended to mean recovery already satisfied; otherwise use one explicit scoped accepted-request marker. Inspect all reads, writes and generation resets before changing semantics. The exact variable name is not mandated.

## 3. MB-02 (P1): ignored game-over corrupts `_lmDeadIdle`

**Evidence:** independently reproduced using production methods and simulated WebSocket.

**File:** `ogario/spect.js:1254–1265`.

Current sequence:

```js
_lm102(type) {
    if (type === 62 && this.player && !this.active)
        this._lmDeadIdle = true;
    var kind = this._lm102Kind(type);
    if (!kind) return false;
    // ...
}
```

The mutation precedes validation of whether the game-over is actionable. A duplicate game-over after successful automatic recovery is correctly rejected by `_lm102Kind()`, but `_lmDeadIdle` is still set back to true.

### Exact reproduction

1. Start with a dead player, life 2, auto-respawn enabled.
2. `_lmSpawn('auto')` successfully sends; `_lmDeadIdle === false` and `_lmAutoRespFor === 2`.
3. Deliver type 62 again while still waiting for the new own cell.
4. Observe `_lmDeadIdle === true`, despite no second send.
5. Disable Background auto-respawn. Exercise the hello-spawn decision with `_lmHasSpawned === true`; `_lmSpawn('hello')` returns false because the corrupted flag says the unit is intentionally dead-idle.

The last step is an isolated hello-policy reproduction, not a full live reconnect. Verify the complete reconnect path too.

### Required correction

- Determine whether the packet belongs to an actionable death before modifying lifecycle flags. Duplicate or stale game-over notifications must not corrupt pending spawn or dead-idle state.
- Preserve the legitimate setting-off behaviour: a genuinely dead unit should remain dead through reconnect when automatic respawn is disabled, unless the user has asked to respawn. Merely moving the assignment after a successful send would be wrong because a genuine death with auto-respawn disabled still needs correct dead-idle semantics.
- Use the existing death transition (last own cell gone) and accepted-request marker as appropriate. Reconcile this with game-over before the final world update; do not treat a currently living unit as dead prematurely.
- Check the manual, auto, login, hello and reconnect paths together. Explicit manual intent should not be revoked by an obsolete packet.
- Extend the regression assertions beyond packet count: assert `_lmDeadIdle`, request timestamp, recovery marker and timer state are unchanged by ignored packets, and verify expected reconnect behaviour with the setting toggled.

## 4. MB-03 (P1): manual respawn during cooldown is silently discarded

**Evidence:** independently reproduced with production `respawn()` and `_lmSpawn()`.

**File:** `ogario/spect.js:3168–3194`. Related focus logic: `application._lmMbFocus()`, `lmMbPendingUnit()`, `lmMbAutoFocusOk()`, `lmSetMbUnit()`, `Spect.beforecalculation()`.

Current `respawn()` performs:

```js
this._lmWantFocusAt = Date.now();
this._lmFocusOnSpawn = true;
this._lmDeadIdle = false;
// ... open, ready socket with no pending login ...
this._lmSpawn('manual');
```

It ignores the return value. The earlier cooldown correction only schedules automatic recovery, not an explicit manual request.

### Exact reproduction

At clock 60000 ms, `_lmLastSpawnReq = 59800` (200 ms ago). The unit is dead, registered and connected with the handshake complete. Background auto-respawn is disabled. Call `respawn()` once.

Observed:

```text
outbound spawn packets: 0
recovery timer: null
_lmFocusOnSpawn: true
_lmDeadIdle: false
```

Expected: one accepted manual spawn at the first legal time (61801 ms, or 1801 ms after the request), provided the request remains valid. Alternatively, if the request becomes invalid, explicitly resolve its pending status and focus. A silent rejection with indefinitely pending intent is not acceptable.

### Focus implications

The inspected focus commit (`8429ebb3fc88`) implements `lmMbPendingUnit()` using `_lmWantFocusAt` and `_lmFocusOnSpawn || _lmFocusWait`, without a time comparison in that predicate. `lmMbAutoFocusOk()` rejects an automatic focus change while a different pending selection exists. A manual spawn lost to cooldown may therefore interfere with future focus changes. This is a source-derived risk, not an independently executed full-focus reproduction on the latest main blob. Verify current code before editing.

### Required correction

- Preserve one explicit manual spawn intent through the remaining cooldown, using the existing bounded spawn scheduling machinery or a minimal extension. Manual requests must work with Background auto-respawn disabled.
- Repeated manual presses should coalesce or obey the existing cooldown, not multiply timers. An accepted manual send must satisfy automatic recovery for that death (MB-01).
- Revalidate socket identity/generation, slot/epoch, registry membership, life, readiness and authentication at execution. Cancel stale requests on new life, removal, disable, server change or obsolete connection. If an explicit manual intent legitimately carries over to the next handshake, preserve that existing contract rather than invoking an old socket callback.
- Turning Background auto-respawn off cancels or blocks **automatic** recovery, not valid explicit manual requests. Distinguish the two intents.
- A later focus selection must supersede earlier focus claims. Decide separately whether the earlier explicit spawn still proceeds as a background spawn; preserve existing legitimate background behaviour and never let it steal focus.
- Avoid abandoning pending selection on a request that cannot complete. Tie focus cleanup to definitive failure/cancellation; bound unresolved manual intent as appropriate. Do not use a blanket time expiration that would break legitimate orientation verification or asynchronous login. Preserve existing 25-second focused-dead-player grace semantics unless a targeted correction is demonstrated.
- Keep explicit retry available after a queued request that fails to produce a life. Do not introduce indefinite automatic retries.

## 5. MB-04 (P2): direct opcode 102 path bypasses readiness and pending-authentication safeguards

**Evidence:** conditional failures independently reproduced in isolated production methods. The real server packet ordering needed to trigger them was not established.

**Files:** `ogario/spect.js:1133–1267`, `2280–2302`, `2373–2402`, `3168–3194`.

`_lmSpawnReady()` checks an open socket, completed handshake and, for integrity servers, client key plus `_lmHello === true`. `_lmArmAutoResp()` and manual `respawn()` also check the socket-bound login popup:

```js
if (!this._lmSpawnReady() ||
    (window.MultiPending === this && this._lmPendBound()))
    return;
```

Direct `_lm102()` calls `_lmSpawn(kind)` without equivalent validation. `_lmSpawn()` itself only rejects nonplayers, active units, certain setting-off cases, cooldown and send failure; `sendMessage()` checks open socket and cipher key, not completed hello or login popup.

### Controlled reproductions

| Fixture | Result |
|---|---|
| Integrity socket open, handshake sent, client key 7, `_lmHello = false`, dead unit, eligible clock, `_lm102(62)` | Accepted; one spawn packet queued. |
| Current bound `window.MultiPending` login popup, dead eligible unit, `_lm102(62)` | Accepted; one spawn packet queued while popup remains bound. |
| Automatic fallback under the same disqualifying conditions | Refuses send (from inspected callback guards). |

### Required correction

Centralise or consistently reuse eligibility checks for automatic, manual, hello and login spawn kinds. Do not apply a blanket rule that prevents a legitimate hello/login completion or private-server border-triggered initial spawn. For auto recovery, ensure the appropriate socket is ready and the authentication flow is not in progress; defer or resolve pending intent safely if the flow will complete later. Review login completion/cancellation paths (`_lmPendLogin`, `_lmPendBound`, `_lmLoginEnd`, `MultiTokenReady`, opcode 242 and private-server `setMapOffset`). Preserve guest fallback and the existing per-slot account policy. Never alter cipher state on a refused send. Do not change protocol semantics or server authentication based solely on a synthetic fixture.

Also review the existing test for the claimed send-success contract: `sendMessage()` checks socket before cipher advance, and `sendBuffer()` checks socket again. Treat a thrown WebSocket send or a closed socket as an error/failure according to the existing transport contract. Do not claim server acknowledgement from a local enqueue. This is a defensive review item, not an additional reproduced defect.

## 6. MB-05 (P2): asynchronous compressed opcode 102 processing is socket-bound but not life-bound

**Evidence:** source-confirmed missing safeguard, no live-game reproduction.

**File:** `ogario/spect.js:2293–2302`.

```js
var _lm102Sock = this.socket, _lm102Gen = this.connectionGeneration;
window.decodeCompressedMobileData(_lm102.compressedData).then((u) => {
    if (this.socket !== _lm102Sock ||
        this.connectionGeneration !== _lm102Gen || this.closedByUser) return;
    this._lm102(u ? u.type : -1);
}, () => { });
```

A decode may finish after a new life has begun on the same connection. The socket/generation guards do not distinguish those lives. If that later life has also died before the callback runs, an obsolete game-over could be treated as its notification.

### Required correction

- Capture the life context when receiving a compressed packet and validate the relevance of type 62 at decode completion. Consider the received-before-death case, where the life counter stays the same until the next own-cell adoption.
- Keep current socket/connection checks and evaluate slot/current-object protection where applicable. Do not indiscriminately drop legitimate login answers merely because a life changed; handle by decoded packet kind.
- Preserve existing ordering and asynchronous decoding behaviour. No separate packet queue or rewrite unless actual evidence warrants it.
- Do not claim that a client-side life marker proves the server's death identity for all late packets. The protocol may lack a shared death/request identifier; document that limitation.

## 7. Independent execution record

The following checks used extracted current production methods with controlled clocks and simulated WebSockets. The outbound packets in the principal reproduction were observed through the production send path. These are isolated fixtures, not a browser integration suite.

| Check | Result | Observed |
|---|---|---|
| Rapid death, prior request 200 ms earlier, no game-over | PASS | 1801 ms timer; one send; timer null |
| Game-over 100 ms into same recovery | PASS | 1701 ms timer; one send |
| Spawn while active | PASS | false; zero sends; no timestamp recorded |
| Manual spawn, game-over after 100 ms, no new life | FAIL | 1901 ms timer; two opcode 0 packets total |
| Duplicate game-over after auto send | FAIL | dead-idle true; hello policy then refuses with auto off |
| Manual respawn during cooldown, auto off | FAIL | zero sends; no timer; pending focus true |
| Direct game-over before hello | CONDITIONAL FAIL | one send |
| Direct game-over with bound login popup | CONDITIONAL FAIL | one send; popup remains pending |

Do not present these eight checks as a percentage of overall Multibox completion. The previous audit's other isolated checks (manual selection calibration, disconnected focus fallback, profile nickname, capacity, retained effective aim and unverified action refusal) passed at that earlier revision; they were not all rerun on this revision.

## 8. Functionality and architecture to preserve

Do not change any of these merely to solve the spawn bugs:

| Area | Required retained behaviour |
|---|---|
| Player registry | P1–P6, default max 2, configurable capacity enforced at creation, separate connection and slot identity, per-slot removal and reuse |
| Profiles | Independent persisted nicknames, skins and colours, correct server nickname even with glow off, teams server colour |
| Focus | Manual roster selection, next/previous switching, pending focus for unverified placement, first-spawn focus without overriding subsequent explicit choice, death switch setting, disconnect fallback, dead-player manual spawn |
| Input | Correct controlled unit for aim, split, eject, feed, permanent feed, pause, macros, aim lock and mobile; life-specific cleanup |
| Inactive movement | One `mbInactive` move/stay setting with migration; retain effective last transmitted aim in world coordinates, not raw cursor; no movement from stale or missing centre |
| Camera | Focused view and both middle-player modes; order-independent camera for 3–6 players, existing smoothing and 80% combat zoom limit, exclude stalled background units |
| Visuals | Correct rings, minimap markers, roster and pending indicators, viewport labels P1–P6, skin identity, existing Canvas2D/WebGL parity |
| Full Map | Independent tile lifecycle, coexistence with playing units, no spectator mistaken for a playable unit, shared reconciliation, Rotate Map |
| Network | Independent socket/cipher state, generation-bound async work, exact DataView bounds, server-specific handshake, bounded reconnects and guest/account policy |

Relevant earlier commits to preserve and review if touched:

- `8429ebb3fc88`: calibration-aware selection, pending focus, disconnect fallback and action validation.
- `2cdc0327267e`: life-specific input cleanup, macro identity and aim-lock safeguards.
- `2cde2407cbe1`: per-slot nickname, maximum capacity.
- `6e38633a1a0a`: actual transmitted aim retention and rotation.
- `e3e67d4ed4e7`: order-independent camera and stalled-unit exclusion.
- `97921faf6596`: typed opcode 102 handling, login binding, DataView subranges.
- `6b3a9624fa5b`: bounded death fallback when no game-over arrives.
- `3b61a6580f00`: shared cooldown rule, accepted-send accounting, offline focus rejection.

**Camera decision remains unchanged:** retain the existing 80% combat zoom limit. Always-middle mode centres between players within that limit; it does not promise to fit every arbitrarily distant player on screen. Do not add a camera option to solve this handoff.

## 9. MB-06: performance and Full Map coexistence

Preserve shared retained spatial index, deterministic matching, source generation/freshness checks, 64-unit maximum predicted index drift, raw-ID lookup indexes, owned-cell indexes, bounded food pool, reusable ghost arrays and reduced unchanged spectator movement transmissions. Keep existing gameplay physics and the 40 ms player movement cadence unless profiling demonstrates a safe change.

Latest shared changes observed in commits:

- `48eedb42529b`: mixed-direction ghost colour-evidence buckets corrected; preserve grouping and spatial optimisations.
- `78dd83664248`: stale main-source food removed only from merged drawing list where newer fresh views contradict it, preserving authoritative `LM.food` and indexes; reattach on main freshness recovery.
- `01512946a176`: contribution requires a successful world update on the current socket, preserving calibration and cached implementation compatibility.

These shared changes do not constitute a separate Multibox architecture. The latest food correction scans `LM.food` under certain main-stall conditions; profile the cost under heavy combined gameplay, without treating this as an already demonstrated regression. The Full Map-specific handoff remains separate; do not imply that fixing this Multibox handoff signs off all Full Map issues.

### Targeted profiling, not speculative rewrites

1. Inspect packet-triggered versus frame-triggered mass/position calculations. Interpolation may justify both; remove only work shown to be redundant without affecting physics, camera, HUD or split indicators.
2. Measure scheduling delays of independent 40 ms movement controllers under heavy rendering. Do not arbitrarily lower their cadence.
3. Measure reconciliation under dense overlapping player populations and spectator seams, not only evenly distributed synthetic scenes.
4. Inspect memory, retained references, timers and socket counts after repeated add/remove/reconnect cycles.
5. Compare P95/P99 frame durations, packet callback costs, reconciliation, rendering/jelly costs, GC and input latency under equivalent configurations: P1 only, two players, six players, combined Full Map where the server permits it. Separate network latency from main-thread delays.

Use existing profiling/benchmark facilities; do not build a parallel benchmark framework or invent measurements. Earlier developer-reported benchmarks are not new independent results. Preserve established optimisations unless a measured correctness or performance problem demands a targeted change.

## 10. Minimal regression plan (extend existing tests)

Primary file: `developers/tests/ingamespect.js`, existing section 26e, using its fake clock and real send path. `developers/tests/mbswap.js` only for focus consequences. No new test suite or CI configuration.

| Case | Expected assertion |
|---|---|
| Manual send at t0, type 62 at t0+100, no new life at t0+2001 | Exactly one opcode 0; no second automatic recovery; appropriate lifecycle state |
| Explicit manual retry after cooldown, still no life | User-requested retry remains possible; no unsolicited automatic duplicate |
| Automatic send followed by duplicate type 62 before first own cell | No additional packet, no timer, dead-idle/request/accounting unchanged |
| Above duplicate, then auto-respawn disabled and legitimate reconnect/hello | Accepted spawn intent is not wrongly converted to dead-idle |
| Genuine death with auto disabled, no manual request | Remains dead, including reconnect policy |
| Manual request at t0+200, auto off | No early packet; one manual send at t0+2001; no remaining timer |
| Manual request at t0+2000 / t0+2001 | Preserve strict cooldown boundary, no false success |
| Repeated manual input while deferred | One pending intent, no excess sends or timers |
| Manual and auto request for the same death | Coalesced automatic obligation; explicit user request honoured |
| Deferred manual intent, auto setting toggled | Manual intent remains valid independently of auto setting |
| New life, removed/reused slot, disabled Multibox, server change, socket replacement | No obsolete callback sends; valid intentional reconnect behaviour preserved |
| Later explicit focus selection while manual request is pending | Later focus wins; earlier request cannot steal control |
| Manual request definitively fails or is abandoned | No abandoned pending focus blocks valid future focus changes |
| Direct type 62 before hello or with bound authentication pending | No premature automatic spawn; valid handshake/login completion preserved |
| Compressed game-over result resolves after life transition | No stale death action on another life; legitimate login answers still work |
| Existing rapid auto-death, early/late game-over, missing game-over, closed socket, missing key, active player fixtures | Continue passing; no regression |

Use controlled dependencies only where necessary. Assert actual outbound packet count (or reliable local send result), opcode, timestamps, dead-idle flag, recovery marker, timer identity and focus state as relevant. Correct the existing 26e/6 assumption that a duplicate timer should be rearmed after a successful manual send; do not merely add a new test that contradicts the old expected behaviour.

Run syntax checks and the affected existing local tests. If touching shared helpers, consider `mbdeath.js`, `mbswap.js`, `spectcoords.js`, `splitmacros.js`, `weightcamera.js`, `profiles.js`, `phoneextras.js`, `mbtwin.js`, `fullmapfood.js`, `fullmaplifecycle.js` and `hotpaths.js` according to actual code changes. Run the existing full Node suite if practical; report exactly what ran. Do not expand tests redundantly or enable GitHub Actions.

## 11. Final acceptance and report back

The implementation is ready for source-level sign-off only when MB-01 through MB-05 are resolved or a documented protocol limitation justifies a specific remaining conditional behaviour. Complete gameplay sign-off also requires MB-06 verification.

Report:

- Changed files, functions, exact commits and reasoning for each change.
- How the existing spawn lifecycle now distinguishes pending intent, accepted local send, automatic obligation, explicit retry, genuine death and new life without adding competing state machines.
- Test commands, actual pass/fail counts, and the reproduction results before/after. Do not claim tests pass unless run.
- Any performance measurements with configuration and workload, or clearly state no benchmark was run.
- Any remaining limitations, protocol assumptions, browser/live-game checks outstanding.

Where permitted, verify P1/P2 and six-player gameplay, desktop/mobile controls, manual and automatic respawn, reconnect, Full Map coexistence, Rotate Map, skin/profile identity, split/feed macros and sustained gameplay. Do not bypass server restrictions. Distinguish source-level correctness, isolated tests, browser integration, and real server behaviour.

## 12. Verification limitations of ChatGPT's audit

The current `spect.js` was retrieved in full. Previous handoffs, recent commit history, production patches and regression-test changes were inspected. Relevant production methods were independently executed with simulated WebSockets and a controlled clock. The Windows machine was offline through Desktop Commander. GitHub's file interface returned empty content for the approximately 4 MB `ogario.v4.js`; latest main-file inspection was therefore limited to commit patches, not a complete reread of the current blob. The complete repository suite and live gameplay were not independently run. No repository code was changed. The conditional handshake/authentication and asynchronous ordering concerns require protocol-aware verification, not assumptions of observed live failures.

**Final instruction:** targeted corrections only. Preserve existing gameplay, settings, rendering and performance. Do not declare Multibox defect-free simply because features exist or previous tests passed.
