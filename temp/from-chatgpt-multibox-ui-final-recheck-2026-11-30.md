# Legend Mod — Multibox UI and lifecycle recheck (2026-11-30)

**For Claude / Opus / Antigravity.** Latest published source inspected: [9273a0259](https://github.com/jimboy3100/jimboy3100.github.io/commit/9273a02595ff5d2ba65fd0873d6444458aaddffb). Principal UI implementation: [45f687663](https://github.com/jimboy3100/jimboy3100.github.io/commit/45f687663401a409ee312c946a207ff1d00842d2). Independent local tests and drag probes ran against 851a4d2e3, eight commits behind the inspected published source. The drag implementation is unchanged between those revisions.

## Verdict

Multibox is substantially implemented. The previously reproduced duplicate profile allocation and wrong P1 refresh are fixed. The draggable roster is genuinely implemented using the existing HUD editor. Two outstanding UI requirements remain: six always-visible configuration slots, including unassigned slots, and drag gesture ownership/cleanup. Do not reopen completed architectural work without a specific reproducible failure.

## MB-UI-01 — Always-visible P1–P6 configuration (confirmed incomplete)

User's screenshot showed the skin/profile panel with three labeled circles (P1, P2, P3), then empty generic skin-library circles with plus signs. The requirement is to visibly expose all six independently configurable player slots, regardless of configured playing capacity or current connections. Do not confuse these three quantities:

- Supported slots: P1–P6.
- Maximum simultaneous playing connections: configurable 2–6, default 2.
- Currently open connections: actual user-controlled lifecycle.

Source: `LMexpress/engine/core/app/app-menu.js:1089–1135`, `updateProfileSlotTags()`.

The latest fix removes the old exclusion for assigned slots above capacity and adds dimmed styling (lm-mb-slot-off). This correctly displays previously assigned P4–P6 even when maximum capacity is three. However:

```js
for (slot = 1; slot <= Math.min(max, Math.max(cap, s.length)); slot++) {
    idx = slot === 1 ? this.selectedProfile :
          slot === 2 ? (s[1] != null ? s[1] : this.selectedOldProfile) :
          s[slot - 1];
    if (idx == null || !profiles[idx]) continue;
    // ...
}
```

Unassigned slots are skipped entirely. The existing `ensureMbSlots()` intentionally allocates only within current capacity or for an open/reserved player. Keep that allocator authoritative; do not make six sockets open or force six profiles to exist.

The new test in `developers/tests/profiles.js` explicitly expects `t3 === '0:P1 1:P2 2:P3'` on a fresh maximum-three configuration, and expects all six only after manual assignment. Thus the original screenshot remains possible.

### Required design

Add a compact, always-visible P1–P6 assignment surface within the profile panel, bound to existing mbSlots/assignMbSlot. Show assigned profile thumbnail/name or an explicit unassigned state. Indicate above-capacity slots visually without hiding them or preventing editing. Preserve the skin library and its existing right-click six-slot assignment menu. Existing profile circles are library entries, not fixed player slots; do not arbitrarily repurpose empty circles as six physical player slots.

An unassigned control should allow choosing an existing profile or using the existing profile creation flow. Do not implicitly borrow another player's profile. Assignments beyond capacity persist and become available when capacity increases. Editing profiles must never open, close, spawn or focus a playing connection. Avoid adding another allocator or duplicate assignment state.

Use the authoritative lookup for assigned badges where appropriate; legacy selectedOldProfile may not represent a valid independent P2 assignment if no free profile exists. Verify this explicitly rather than restoring duplicate fallback logic.

### Acceptance checks

| Scenario | Expected |
|---|---|
| Fresh maximum 2, only two profiles assigned | Six controls visible, P3–P6 explicitly unassigned |
| Fresh maximum 3 | Six controls visible, P4–P6 unassigned or assigned as applicable |
| Assign P6 above capacity | Assignment saved, visibly dimmed, no socket opened |
| Raise capacity to 6 | Existing assignments kept, remaining allocation follows existing rules |
| Reduce capacity | Existing open players and saved assignments preserved according to existing policy |
| Fewer than six profiles | Unassigned slots remain visible, no accidental sharing |
| Profile swaps / delete / import / reload | UI reflects canonical assignment, no stale tags |
| Multibox off or Full Map on | Profile configuration still available; no passive tiles treated as players |

Extend existing profiles.js, preferably one concise parameterized block. Verify the actual rendered configuration surface, not just context-menu buttons or tags on assigned library entries.

## MB-UI-02 — Draggable roster gesture isolation (independently reproduced)

Source: `LMexpress/engine/core/app/app-core.js:1118–1165`, `_lmMbRosterDrag(e)`.

Already correct: persistent `#lm-mb-roster` container under overlays-hud, separate from the statistics HTML refresh; dedicated handle; player selection/add/remove; layout persistence via `LMHudEditor.place('mbRoster', ...)`; existing HUD editor registration in `LMexpress/modules/hudeditor.js`; viewport clamping during drag; lock support; double-click reset.

The current drag state stores x/y, offsets, dimensions and scale, but not pointerId. move() stops propagation before checking event type; up() stops propagation before checking whether the drag is still active. Every release listener remains registered for 400 ms after completion.

Independent production-function probes executed in Node VM (extracted actual _lmMbRosterDrag from local 851a4d2e3):

```text
unrelated pointer moves drag true
unrelated pointer ends drag true
new unrelated mouseup within 400ms swallowed true
blur handler registered false
```

The exact issue is gesture isolation. A stuck gameplay input was not reproduced in a live browser. Existing input-handlers.js:526–552 has a fallback mouseup release handler which may mitigate some effects; preserve that mechanism.

### Implementation contract

- Capture initiating pointerId and pointer type/button when the grip is pressed. Validate ownership before modifying drag state or suppressing events.
- Use pointer capture where appropriate (guard unsupported APIs and lostpointercapture); release only for the initiating pointer. Preserve mobile compatibility and existing input-release semantics.
- Do not let another finger move or terminate this drag. Do not blanket-suppress unrelated mouseup/touchend for 400 ms. If compatibility-event suppression remains necessary, scope it to the originating gesture and its relevant event sequence.
- Centralize finalization/cleanup of temporary move/up/cancel/blur/visibility listeners. A cancelled gesture must not count as a double tap or save an unintended placement. Restore valid position/style and release ownership reliably on loss of focus, pointer cancellation, lost capture, visibility changes or removal/hiding of the box.
- Preserve locked-box checks, HUD editor layout storage, reset behaviour, scaling, and normal player control buttons. Do not add a competing HUD editor.
- Verify clamping after roster width changes (adding/removing players, changing mass digits), viewport resize, phone orientation, and HUD scaling. Saved positions should remain accessible. Consider a compact/wrapping layout if the full six-player row exceeds the viewport.
- Preserve existing mouse/keyboard/touch release logic and avoid leaving macro feed, split or aim inputs active. Do not stop unrelated release events just because a drag recently ended.

### Minimal regression additions

Extend the existing MB3 block in mbdeath.js (and hudeditor.js only if needed). Test pointer A begins, pointer B moves/releases, A remains active; A release persists exactly once; unrelated subsequent release is not swallowed; cancellation/blur clears transient listeners and held state; second drag works; double-tap reset works only for genuine completed handle taps. Include a mobile/touch browser smoke test if available. Verify roster remains independently movable across stats refresh and retains position across reload, including a locked layout.

## Other audited changes — preserve

| Finding | Current source assessment |
|---|---|
| MB-R01 selection ring ownership | Corrected |
| MB-R02 P1 shared skin leakage | Further corrections for skinless P1 and delayed skin re-register/login callbacks |
| MB-R06 wrong player skin refresh | Corrected |
| MB-R08 profile navigation | Corrected |
| MB-R10 unique allocation | Corrected; ensureMbSlots authoritative, lmMbProfileIdx reads or returns -1 |
| MB-R23 stale main suppression | Additional ownership checks |
| MB-R27 suspended Full Map residual ordinary spectator | Corrected: economy-handlers.js closes all passive sources while suspended |
| MB-R29 failed Multibox activation closes spectator | Corrected: app-core.js:805–825 closes only after addBox success |
| MB-R31 spectator flags before successful send | Corrected |
| MB-R33 world reset vs death | Improved |
| MB-R35 camera vs controlled player | Further corrected via lmPlayerPoint |
| MB-R38 compressed transition | Corrected |
| MB-R40 exception-safe cleanup | Improved |

Recent commits also improve tile renewal (stalled after 10 s, failed retry after 3 min), preservation of Full Map preference on private servers, obsolete captcha handling, Multibox login/reconnect lifecycle, and live import of player profiles and capacity. These were inspected in published changes, not all independently executed.

Manual selection of a dead player intentionally authorizes respawn; keep that separate from background respawn and automatic focus changes. No change requested to this deliberate gameplay policy. Verify spontaneous respawns only if still reproduced. Full Map must continue to coexist with playing connections, and disabling one feature must not inadvertently disable the other.

## Independent tests completed

Local checkout `851a4d2e3` (clean at initial status check), containing 45f687663. Ten suites reported exit 0: profiles.js, mbdeath.js, hudeditor.js, mbswap.js, mbring.js, fullmapfood.js, fullmaplifecycle.js, fullmaptwin.js, ingamespect.js, videoskins.js. No confirmed result for spectcoords.js in this run; do not count it as passed. Latest published revision was eight commits ahead. The additional drag probes above are separate from these passing suites.

## Scope and completion

Use existing production functions and tests; no new framework, duplicate registry, duplicate profile manager or duplicate HUD settings system. Run focused local tests first (profiles, mbdeath, hudeditor, relevant input tests), with existing browser smoke tests as appropriate. Avoid unnecessary GitHub Actions executions or broad unrelated refactors. Do not change working Full Map geometry, calibration, ownership, Canvas2D/WebGL, rotation or authentication solely for these UI fixes.

Completion requires the user-visible six-slot configuration and correctly scoped, reliable drag interaction. Actual live gameplay and browser performance remain unverified. No production code was changed during this audit. This handoff is a report, not a patch.
