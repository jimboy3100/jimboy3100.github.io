# Architecture report (#80)

The final report of #80 (A12) and the per-appendix mapping the integration audit 5d470190ac0e asked for
before closing (comment 7321384892): file sizes, load-time dependency graph and cycles, the
implementations removed, the wrappers kept, test results, performance and remaining debt, then every
implementation appendix A-I with its files, contract, commits and targeted tests. The owner inventory
(A0) is [ARCHITECTURE-INVENTORY.md](ARCHITECTURE-INVENTORY.md); the owners themselves are in
[ARCHITECTURE.md](../ARCHITECTURE.md#state-ownership).

The regions between `architecture-inventory` markers are generated from the code by
`node developers/tools/architecture-inventory.js --write` (do not edit them by hand; they name no
commit, and `--check`, the architecture-docs generator of `node developers/tests/generated.js`, fails
while they differ from what the code gives); the rest was checked against the source and `git log`
when it was written. Measurements are of the same scope as #80 section 1 (Legend Mod's own engine
at `99bc69d72`), not a comparison with another client.

## 1. File sizes

<!-- architecture-inventory:sizes -->
Same scope as #80 section 1: every script under `LMexpress/engine/`, counted once (its `.ts` source,
or the `.js` file where there is no source: `senpa_module.js` (vendor) and `skinregistry.js` (generated)),
physical lines with comments and blank lines. Baseline `99bc69d72` (`git grep -c` of its `.js` files), now the sources it was generated from.

| | Files | Lines | Above 2,000 | Above 1,000 | Largest |
| --- | ---: | ---: | ---: | ---: | ---: |
| 99bc69d72 | 72 | 119,689 | 24 | 35 | 5,211 |
| now | 187 | 124,308 | 9 | 32 | 4,798 |

The 24 baseline files above 2,000 lines and the same path today (`.js` then, `.ts` now; a renamed file
under its current path, from the rename records of `developers/audit/manifest.json`):

| File (under `LMexpress/engine/`) | 99bc69d72 | now |
| --- | ---: | ---: |
| `spect.js` | 5,211 | 4,798 |
| `core/world/economy-handlers.js` | 4,911 | 567 |
| `core/world/packet-dispatcher.js` | 4,644 | 2,474 |
| `core/render/render-pixi-cell-pack.js` (renamed) | 4,328 | 2,552 |
| `core/app/app-menu.js` | 4,269 | 1,042 |
| `core/world/ws-client.js` | 3,996 | 1,143 |
| `core/world/cell-model.js` | 3,906 | 2,183 |
| `core/world/world-cell-updates.js` | 3,857 | 242 |
| `core/render/render-pixi-land-pack.js` (renamed) | 3,796 | 2,685 |
| `core/render/render-2d-overlays.js` | 3,780 | 762 |
| `core/agar-config/config-evaluators.js` | 3,688 | 1,135 |
| `core/multibox/mb-food-dedup.js` | 3,587 | 132 |
| `core/agar-config/config-economy.js` | 3,245 | 398 |
| `core/agar-config/agar-actions.js` | 3,203 | 2,031 |
| `core/agar-config/config-index.js` | 3,122 | 555 |
| `core/render/render-el-map.js` | 2,983 | 2,992 |
| `core/render/render-pixi-glsl.js` (renamed) | 2,980 | 1,484 |
| `core/render/render-scene-gate.js` (renamed) | 2,908 | 1,917 |
| `core/app/app-ppv7.js` | 2,881 | 2,905 |
| `core/render/render-frame.js` | 2,757 | 1,566 |
| `core/app/app-skins.js` | 2,536 | 1,029 |
| `core/settings/theme-presets.js` | 2,425 | 1,206 |
| `core/app/app-core.js` | 2,422 | 150 |
| `core/app/app-chat-upload.js` | 2,351 | 522 |

Files above 2,000 lines today:

| File (under `LMexpress/engine/`) | now | 99bc69d72 |
| --- | ---: | ---: |
| `spect.ts` | 4,798 | 5,211 |
| `core/render/render-pixi-cells.ts` | 3,550 | 816 |
| `core/render/render-el-map.ts` | 2,992 | 2,983 |
| `core/app/app-ppv7.ts` | 2,905 | 2,881 |
| `core/render/render-pixi-land-pack.ts` (renamed) | 2,685 | 3,796 |
| `core/render/render-pixi-cell-pack.ts` (renamed) | 2,552 | 4,328 |
| `core/world/packet-dispatcher.ts` | 2,474 | 4,644 |
| `core/world/cell-model.ts` | 2,183 | 3,906 |
| `core/agar-config/agar-actions.ts` | 2,031 | 3,203 |
<!-- /architecture-inventory:sizes -->

Reading: the acceptance asked for a meaningful reduction of the 24 engine files above 2,000 lines,
not a line quota. The splits of #80 were mechanical, by owner, with every method moved whole in its
old order (economy-handlers, ws-client, world-cell-updates, cell-model, mb-food-dedup, app-core,
app-menu, app-skins, app-chat-upload, config-evaluators, config-economy, agar-actions, spect).
Not reduced: the renderer files. `render-2d-overlays.ts` and the shader file of the retired WebGL renderer files grew with the
PixiJS work (#74) and the D1 split of the WebGL renderers was not made, because package R of the
PixiJS plan deletes the custom Canvas2D / WebGL renderers once Pixi is the only renderer; splitting
code that is to be deleted would be churn. `packet-dispatcher.ts` grew although C2 / C4 moved its
protobuf cases into one method each: the methods stay in the same file (one owner of the message
switch), so the file is now navigable by method but not smaller.

## 2. Load-time dependency graph and cycles

<!-- architecture-inventory:graph -->
From `node developers/tests/loadorder.js --report` (214 play.html scripts, 47 LMexpress.js modules, 19 features, 25 lm_extended_ui.js modules, 28 skinsAndDeals.js modules; 309 files scanned, 2043 globals defined, 859 load-time needs): 1082 load-time edges
(from a file that needs a global while it loads to every file that assigns that global). Collapsed by folder, edges inside one folder left out:

| From (under `LMexpress/`) | Needs globals defined in (file edges) |
| --- | --- |
| `LMexpress.js` | `modules/boot` 8, `modules/utils` 1 |
| `engine/core/account` | `engine/core/render` 18, `engine/core/boot` 2, `engine/core/settings` 2 |
| `engine/core/agar-config` | `engine/master` 1 |
| `engine/core/app` | `engine/core/render` 165, `engine/core/boot` 34, `engine/core/settings` 14 |
| `engine/core/boot` | `engine/core/render` 14, `engine/core/settings` 1 |
| `engine/core/economy` | `engine/core/render` 27, `engine/core/boot` 3, `engine/core/settings` 3 |
| `engine/core/input` | `engine/core/render` 14, `engine/core/boot` 2, `engine/core/settings` 1 |
| `engine/core/protocols` | `engine/core/boot` 2 |
| `engine/core/render` | `engine/core/boot` 27, `engine/core/settings` 6 |
| `engine/core/settings` | `engine/core/render` 14, `engine/core/boot` 1 |
| `engine/core/spectator` | `engine/core/render` 18, `engine/core/boot` 2, `engine/core/settings` 2 |
| `engine/core/ui` | `engine/core/render` 9, `engine/core/boot` 1, `engine/core/settings` 1 |
| `engine/core/world` | `engine/core/render` 346, `engine/core/boot` 34, `engine/core/settings` 34 |
| `modules/admin` | `modules/utils` 1 |
| `modules/chat` | `modules/utils` 2 |
| `modules/economy` | `modules/utils` 7, `modules/theme` 5, `modules/i18n` 2 |
| `modules/leagues` | `modules/ui` 24, `modules/theme` 15, `modules/utils` 8, `modules/i18n` 3 |
| `modules/settings` | `modules/utils` 1 |
| `modules/shop` | `modules/utils` 19 |
| `modules/ui` | `modules/utils` 1 |
| `modules/userscripts` | `modules/utils` 1 |

Load-time cycles: none.
<!-- /architecture-inventory:graph -->

Reading: the edge counts are high because the check counts every file that assigns a global as its
definer, and the render files still create `window.drawRender` again (each needing file gets an edge
to all of them); a count is not a number of calls.

The cycle #80 started with (17 files: app-chat-upload, app-core, app-menu, app-ppv7, app-skins,
core-init, hotkeys-setup, settings-theme and nine render files) was the engine core's shared objects,
not a call cycle. `core/boot/lib-guard.js`, the first engine script, creates `window.application`,
`Settings`, `drawRender`, `hotkeysSetup` and `core`; those files created them again
(`window.application = window.application || {}`) and took aliases of each other's objects while they
loaded, so each counted as a definer of the object it repeated and needed the others. At run time
lib-guard has always run first (`play.html`, `LMexpress/LMexpress.html` and the `ogario.v4.js`
bootloader load it before them), so the repeated creations did nothing. A10 removed the repeated
creation of `application` (the five app files), `Settings` (settings-theme), `hotkeysSetup`
(hotkeys-setup) and `core` (core-init): each now takes the object lib-guard made, as the files split out
during #80 already did. With that the group has no cycle (`loadorder-cycles.json` lowered to none); the
test harnesses that ran one of those files alone now give it the object lib-guard would
(`hotkeysrestore.js`, `shopentry.js`, `agarloader.js` case D).

## 3. Implementations removed

Each operation below had two or more copies; one remains and every caller routes to it.

| Operation | Removed copies | Canonical implementation | Commit |
| --- | --- | --- | --- |
| Send the bytes of a view on a socket | `LM.sendBuffer` and `Spect.sendBuffer` bodies | `lmSendViewBytes` (`core/boot/runtime-globals.ts`); both senders keep their own open check | `4de09db04` (#78 JS-C04) |
| Encrypt, send, audit, step the key | the sequence in `LM.sendMessage` and `Spect.sendMessage` | `lmSendCipherSequence` (`runtime-globals.ts`) | `d92f8d755` (A2) |
| Split and eat mass thresholds | six formulas in `LM.recalculatePlayerMass` and `Spect.recalculatePlayerMass` | `lmApplyMassThresholds` (`runtime-globals.ts`) | `d92f8d755` (E1) |
| Practice / Replay Studio overlay canvas | the setup in `modules/practice.ts` and `modules/replaystudio.ts` | `ensureOverlayCanvas`, `prepareOverlayCanvas` (`modules/theme/ui-kit.ts`) | `d92f8d755` (F1) |
| Sound volume normalization | the notification mixer's copy | `_lmVol01` (`core/app/video-skins.ts`) | `6788690a6` (F3) |
| Theme value equality | the copies in the menu and Theme workshop | `lmThemeValueEqual` (`core/settings/theme-presets.ts`) | `be8926ed7` (F4.2) |
| Config section indexing loops of `rebuildAgarConfigIndex` | 28 per-section loops | `indexTruthyRows`, `groupTruthyRows`, `indexKeyValueSection` (`core/agar-config/config-index.ts`) | `d92f8d755` (G1-G3) |
| Gameplay / theme scalar coercion | the boolean and number branches of `lmSettingValue` and `lmThemeValue` | `lmSchemaBoolean`, `lmSchemaNumber` (`core/settings/map-settings.ts`) | `d92f8d755` (H1) |
| HEX and RGBA colour pickers | four handler bodies of `addColorBox` / `addRgbaColorBox` | `Settings._lmAddThemeColorBox(id, name, callback, format)` (`core/settings/settings-theme.ts`) | `d92f8d755` (H2) |
| Full-size game skin canvas preparation | the `cacheQueue` and `cacheQueue3` bodies | `application._lmCacheGameSkin` (`core/app/app-skin-jobs.ts`) | `d92f8d755` (I1-I3) |
| Sent party data reset | six assignments repeated in `flushPartyData` | `application._lmResetSentPartyData` (`core/app/app-party-state.ts`) | `d92f8d755` (I4) |
| Connection reset groups | two Sigmally handshake, three pending World Spectate and two count reset blocks | `_lmResetSigHandshake`, `_lmClearWorldSpectatePending`, `_lmClearServerCounts` (`core/world/ws-client.ts` and its slices) | `85cc872a7` (L) |
| Protobuf varint encoding | the loop of `application.writeVarint` (skin upload) | `encodeProtoVarint` (`core/world/native-proto.ts`); `writeVarint` (`core/app/app-skin-upload.ts`) delegates | `85cc872a7` (M) |
| Overlay alpha and positive parameters | the copies in the ring, line and Canvas2D fallback paths | `drawRender._lmOverlayAlpha`, `_lmOverlayPositive` (`core/render/render-pixi-shape-pack.ts`) | `313d6aea7` (J) |
| Binary walk of a world update | the walk inside `_lmWorldWalk` | `lmWalkWorldLayout` (`core/protocols/world-reader.ts`) | `0ca1ec1fb` (C3) |
| Protocol handshakes and readers | the family branches inside `LM.onOpen`, `LM.onMessage`, `_clearKeepalives` | one adapter per family (`core/protocols/registry.ts`, `agario.ts`, `garix.ts`, `sigmally.ts`, `senpa.ts`) | `fdb7e7aac`, `99e961456`, `8dd27f4ca` (A6) |

## 4. Wrappers kept

Delegating wrappers kept for the public and internal callers; none of them keeps its own state.

| Wrapper | Delegates to | Why it stays |
| --- | --- | --- |
| `LM.sendBuffer`, `Spect.sendBuffer` | `lmSendViewBytes` | each keeps its own open check (`readyState === 1` / `isSocketOpen()`), as #80 section 4 required |
| `LM._lmWorldWalk` | `lmWalkWorldLayout` | picks the connection's default layout; `Spect.updateCells` and the tests call it |
| `Settings.addColorBox`, `addRgbaColorBox` | `_lmAddThemeColorBox` | public Settings methods used by the theme menu builders |
| `window.quickSwapDelete`, `indexedPush`, `lmIdx*`, `ogarCellPool`, `getPooledCell`, `irenderfromagario` (end of `core/world/cell-model.ts`) | the functions of `cell-index.ts`, `cell-pool.ts`, `cell-labels.ts` | window names older scripts and addons use |
| `engine/ogario.v4.js`, `engine/ogario.v4.master.js` | `engine/core/`, `engine/master/` | compatibility bootloaders of the old public URLs |
| three `isObj` copies (`modules/smalltools.ts`, `modules/themeworkshop.ts`, `LMmobile/LMmobile-editor.ts`) | equal to `LM.utils.isObject` (`modules/utils/object.ts`) | kept with the reason recorded beside each; `helperowners.js` checks they stay equal (`b47bb4b69`, F2) |
| `application.writeVarint` | `encodeProtoVarint` | the skin upload's own name for it |

## 5. Test results

Runs at `7911215b2` (the A10 commit), all automated and offline (no live server, device or hand test):

| Check | Result |
| --- | --- |
| `node developers/tools/typecheck.js` | ok: 437 files strict, 0 errors; contracts ok |
| `node developers/tests/unsafetypes.js` | ok: 0 checker directives, 92 `any` (baseline 92) |
| `node developers/tools/architecture-inventory.js` | ok: 30 domains, 59 owner segments, 132 symbols, 378 classic scripts |
| `loadorder.js`, `globals.js`, `publicapi.js`, `duplication.js`, `helperowners.js`, `boundaries.js`, `repo-integrity.js`, `test-entrypoints.js` | ok; `loadorder.js` finds no load-time cycle; `duplication.js` 139/139 names, 2/2 bodies |
| Focused tests of the files A10 changed and their callers (`themesettings`, `importlive`, `settings`, `profiles`, `clickfollow`, `debugreport`, `dlthreat`, `hudeditor`, `ingamespect`, `loader-contract`, `mbdeath`, `mergetimer`, `nativeproto`, `notifications`, `practice`, `replaystudio`, `teamskins`, `themeworkshop`, `weightcamera`, `mbswap`, `mbring`, `hotkeysrestore`, `shopentry`) | all ok |
| `node developers/tests/run.js --node --node-only` | 140 of 147 ok; the 7 failures are listed below |
| `smoke.js` (headless Chrome, `play.html`, 12 s) | ok: 0 page errors; 340 requests served from the repo, the rest refused by the offline guard |
| `agarloader.js` (headless Chrome) | ok: all agar.io loader checks, Chrome cases A-D included |
| `pixiscene.js` (headless Chrome) | ok |
| `glbatch.js` (headless Chrome) | 13 checks fail, all of them the "after WebGL context loss and restore" cases; the same 13 fail with the A10 engine change taken out (`git stash` of `LMexpress/engine/core`), so they do not come from it |
| `bench.js --quick` (headless Chrome) | gate PASS (section 6) |

The node suite's failures, none from this change:

- `i18n.js`, `reconnect.js` (L7, the Google sign-in block of `play.html`), `frametime.js`: known
  failures of master.
- `scantrick.js`, `viewbounds.js`: a source slice they run raises a SyntaxError; the same happens with
  the A10 engine change taken out.
- `public-url-contract.js`: it expects `nicks/nick-generator.js` to start with an LF line; this
  checkout has `core.autocrlf=true`, and the file is not changed here.
- `generated.js`: 26 stale TypeScript outputs, `skins/skinrotator-year.js` and `monitor/index.html`,
  none of them changed here; `build-node-typescript.js --check` finds this change's own outputs
  (`architecture-inventory.js` and the test harnesses) current.

## 6. Performance

A10 changed only the first statement of eight engine files (taking an object instead of creating it
again), which runs once while the page loads; no per-frame code changed. The splits of #80 moved
methods whole without changing them. `node developers/tests/bench.js --quick` at `7911215b2`: gate
PASS. The baseline (`bench-baseline.json`) was recorded on another GPU and Chrome, so the bench prints
these timings without gating them:

| Scene | FPS | frame p50/p95/p99 ms | render p50/p95 ms |
| --- | --- | --- | --- |
| b100-f2000-s1 | 137.5 | 7.1 / 10.3 / 11.95 | 4.5 / 6.9 |
| b1000-f10000-s1 | 23.93 | 42.7 / 51.72 / 55.58 | 36.35 / 40.94 |
| b1000-f10000-s2 | 20.67 | 47.8 / 62.88 / 69.44 | 40.5 / 46.28 |
| b500-f2000-s1-crowd | 37.71 | 25.7 / 32.74 / 43.75 | 21.8 / 27.6 |
| b1000-f10000-s3 | 17.67 | 59.5 / 69.5 / 70.2 | 44.2 / 49.76 |
| b400-f10000-s16-fullmap-ids | 73.11 | 13.3 / 18.08 / 32.18 | 9.3 / 11.61 |

The machine-speed check (fixed workloads) was CPU 62.3 / 57.1 ms and GPU 18.2 / 15.2 ms before / after
the run. The other benchmarks (`ghostbench.js`, `developers/bench/netbench.js`, `mbframe.js`) were not
run, because no code they measure changed.

## 7. Remaining debt

- **Repeated creation of `window.drawRender`.** 14 render files (the PixiJS renderer, its mesh packers
  and GLSL, `render-el-map`, `render-scene-gate`, `render-frame` and `render-2d-overlays`) still create it again. No cycle comes of it (section 2) and it does
  nothing at run time; it only inflates the load-time edge counts. Left for the renderer work of #74,
  which edits those files.
- **Implicit globals.** Modules still read and write each other's state on `window` (`legendmod`,
  `application`, `drawRender`, `spects`, `defaultmapsettings`); the owners are a convention checked
  by the inventory (owners defined where the table says), `loadorder.js`, `duplication.js`,
  `helperowners.js`, `globals.js`, `boundaries.js` and `settings.js` S9.
- **Large files.** The renderer files (section 1), `spect.ts` (the `Spect` class body), the protobuf
  switch file `packet-dispatcher.ts`, `config-index.ts` and `theme-presets.ts` are still above
  2,000 lines.
- **Appendix items not made** (section 8): B4 shared label eligibility, D1 WebGL renderer split, H3
  optional font callback; F7's scanner was a one-time review method, not a tool to add.
- **Player lifecycle** has no single owner yet (owner's decision, ARCHITECTURE.md).

## 8. Appendix A-I mapping

Status words: **done** (in the code, commit and test given), **kept as is** (the appendix itself said
not to change it, or a negative audit), **not made** (with the reason). The contract column is the
invariant the change had to keep.

| Item | Status | Files | Contract kept | Commits | Targeted tests |
| --- | --- | --- | --- | --- | --- |
| A.0 reconcile with #78 | kept as is | `core/boot/runtime-globals.ts` (`lmShiftKey`, `lmShiftMessage`, `lmGenerateClientKey`, `lmSendViewBytes`) | #78's socket, cipher and key helpers are reused, not redone | `4de09db04` (#78) | `sendbounds.js`, `nativeproto.js` |
| A.1 send primitive (A1) | done | `runtime-globals.ts` `lmSendViewBytes`; `core/world/ws-actions.ts` `LM.sendBuffer`; `spect.ts` `Spect.sendBuffer` | only the view's own bytes, socket errors caught, boolean result; each sender keeps its open check | `4de09db04` | `sendbounds.js`, `reconnect.js`, `ingamespect.js`, `soak.js` |
| A.1 send sequence (A2) | done | `runtime-globals.ts` `lmSendCipherSequence`; `ws-actions.ts` `LM.sendMessage`; `spect.ts` `Spect.sendMessage` | encrypt, send, audit, then step the key only after the send took the message; role-specific plain mode | `d92f8d755` | `sendbounds.js`, `nativeproto.js`, `mbdeath.js` |
| A.2 profile allocation (A4) | done | `core/app/app-profiles.ts` (`ensureMbSlots`, `loadProfiles` .. `setProfileCount`) | stable slot, default 2, at most 6, unique profile, `lmMbProfileIdx` -1 for an unassigned slot | `0e0c0d127`, `f66d886c0`, `81f647920`, `a87010b2e` | `profiles.js`, `importlive.js`, `mbswap.js`, `mbring.js` |
| A.3 loader contract | done for every extraction | `play.html`, `LMexpress/LMexpress.html`, `engine/ogario.v4.ts` and `core/loader/feature-loaders.ts` (the `_lmCore_*` readiness flags), `developers/tsconfig.check.json`, `developers/tests/lib/source-paths.ts` | the same mandatory order in both pages, no new script injector, old URLs keep working | `0e0c0d127`, `a704df965`, `0ce5cf9b6`, `8f9c0d6ed` and each split below | `loader-contract.js`, `loadorder.js`, `public-url-contract.js` |
| B.1 economy-handlers by domain (A3) | done | `core/world/leaderboard.ts`, `world-session.ts`, `map-bounds.ts`, `core/spectator/follow-target.ts`, `spect-controller.ts`, `core/ui/match-results.ts`, `core/economy/*`, `core/account/*`; `economy-handlers.ts` keeps the wallet and timed events (4,911 -> 568 lines) | methods merged into `LM` unchanged and in their old order; public API kept | `0e0c0d127`, `a704df965`, `5cb1d4f49` | `lbbots.js`, `mainflush.js`, `fullmaplifecycle.js`, `mapborder.js`, `potionquest.js`, `gameovershare.js` |
| B.2 cell indexes | done | `core/world/cell-index.ts` (`quickSwapDelete`, `indexedPush`, `lmIdx*`) | the existing retained indexes moved unchanged; no new class | `41d3920af` | `cellindex.js`, `fullmapfood.js` |
| B.3 Full Map viewport planner | done | `engine/spect/viewport-plan.ts` (`lmFullMapPlan`, `lmFullMapTilePlan`, `lmServerViewSize`) | pure planner moved unchanged | `8b0864fda` | `spectcoords.js`, `debugviewports.js` |
| B.4 shared label eligibility | not made | (proposed `lmLabelBaseMask` in the renderers) | the equivalence of the WebGL text pass and the label conditions of the retired WebGL renderer files (their init file) was not proven, and the label passes move to PixiJS (#74, renderer retirement package R); the shared label baseline `_lmLabelBase` exists | - | - |
| B.5 explicit dependencies | kept as is | `developers/tests/fixtures/boundaries.json`, `loadorder-cycles.json` | no runtime registry or service locator; new files take globals when used (`_lmHooks` is not one: [below](#_lmhooks-and-c5--b5)) | fixtures in `d92f8d755`, `0e0c0d127` | `boundaries.js`, `loadorder.js`, `globals.js` |
| B.6 integration order | followed | - | one owner per series of commits, mechanical moves before consolidations | - | - |
| C1 ws-client and world-cell-updates slices | done | `core/world/ws-client.ts` + `ws-receive`, `ws-lifecycle`, `ws-replay`, `ws-close`, `ws-actions`, `ws-spawn`, `ws-aim-auth`, `ws-codec`, `map-event`, `ws-packet-guard`; `world-cell-updates.ts` + `private-world-updates`, `cell-identity-scan`, `agar-world-updates`, `own-cell-lifecycle`, `player-metrics`, `aim-controller`, `world-init` | consecutive classic scripts, each merging its methods into `LM` in the original order | `0ce5cf9b6`, `4b9cf84ac` | `packets.js`, `reconnect.js`, `sendbounds.js`, `cellparsers.js`, `malformed.js` |
| C2 four economy responses | done | `core/world/packet-dispatcher.ts` `_lmProtoIapResponse`, `_lmProtoWalletUpdate`, `_lmProtoPurchaseWallet`, `_lmProtoOfferBundle`, `_lmProtoStillCurrent`, `_lmRefreshPurchaseUi` | a late response of an older socket is ignored; the purchase UI refresh is one method | `d92f8d755` | `leagues.js`, `nativeproto.js`, `packets.js` |
| C3 canonical binary world reader | done | `core/protocols/world-reader.ts` `lmWalkWorldLayout`; `agar-world-updates.ts` `_lmWorldWalk` its wrapper | bytes only (no connection, world or page state); all-or-nothing world updates | `0ca1ec1fb`, `6709ed442` | `cellparsers.js`, `elidentity.js`, `mainflush.js`, `malformed.js` |
| C4 further dispatcher extraction | done | `packet-dispatcher.ts`: one `_lmProto*` method per protobuf message; protocol adapters `core/protocols/registry.ts`, `agario.ts`, `garix.ts`, `sigmally.ts`, `senpa.ts` (A6) | one switch hands each message to its method, moved whole in order; families stay separate, adapters keep no state | `0e8200c33`, `f6b43d4d8`, `186e5b401`, `8f3c2bbdb`, `513b9fc85`, `349433177`; A6 `fdb7e7aac`, `99e961456`, `8dd27f4ca`, `4bda15227` | `nativeproto.js`, `packets.js`, `leagues.js`, `privatepackets.js`, `sendbounds.js` |
| C5 no architecture inflation | kept as is | `core/boot/lib-guard.ts` (`LMEvents`, `_lmHooks`) | no mega-dispatcher, no generic event bus (`_lmHooks` is an extension of `LMEvents` with one owner: [below](#_lmhooks-and-c5--b5)) | - | `lmhooks.js`, `statehooks.js` |
| D1 WebGL renderer split | not made | the WebGL cell and land renderers (the retired WebGL renderer files, deleted by package R) | the appendix asked to coordinate with #74; the owner's decision of 2026-12-04 makes PixiJS the only game renderer and package R deletes these renderers, so splitting them now is churn | - | - |
| D2 reconciliation owners | done | `core/multibox/mb-feed-match.ts`, `mb-looks.ts`, `mb-twins.ts`, `mb-observations.ts`, `mb-motion-conf.ts`, `mb-food-store.ts`, `mb-food-frame.ts`, `mb-food-dedup.ts` | split unchanged at its top-level owners; one food store, one world reset `lmObsResetAll` (index, food, looks) | `2b8a05a57`, `9bc0091a5`, `a653aef5a` | `fullmapfood.js`, `fullmaptwin.js`, `mbtwin.js`, `profiles.js` |
| D3 config evaluators | done | `core/agar-config/config-catalog.ts`, `config-challenges.ts`, `config-events.ts`, `config-party.ts`, `config-products.ts`, `config-values.ts`, `core/app/video-skins.ts`, `xp-panel.ts`, `core/world/native-proto.ts` | moved unchanged out of `config-evaluators`, `config-economy`, `agar-actions`; the readiness flags in `feature-loaders.ts` and `ogario.v4.ts` list the new files | `8f9c0d6ed`, `2028bbdc7` | `economypanel.js`, `shopentry.js`, `nativeproto.js`, `notifications.js` |
| D4 source location tooling | done | `developers/tests/lib/source-paths.ts` (updated with each split) | no runtime source resolver; tests read the owner the browser loads | `41d3920af`, `2b8a05a57`, `90bd49bd5`, `8b0864fda`, `fdb7e7aac` | the tests that use `source-paths.js` |
| E1 mass thresholds | done | `runtime-globals.ts` `lmApplyMassThresholds`; `core/world/player-metrics.ts`, `spect.ts` `recalculatePlayerMass` | role-specific mass selection kept in each caller | `d92f8d755` | `ingamespect.js`, `mbdeath.js`, `spectcoords.js`, `soak.js` |
| E2 application files | done | `core/app/app-core.ts` and 11 new files, `app-menu.ts` and 8, `app-skins.ts` and 6, `app-chat-upload.ts` and 3, `app-profiles.ts` | split at member boundaries, moved unchanged in order | `30acca8c0`, `a39b94322`, `dee59648e`, `8db1c52fe`, `7f9fb0fbc`, `f66d886c0`, `6b0cf7a8f` | `teamskins.js`, `profiles.js`, `importlive.js`, `mbdeath.js` |
| E3 closure-aware split | done (as E2's rule) | `app-server-session.ts`, `app-skin-upload.ts` | a private closure stays whole: one replay join state beside `getWS` / `recreateWS`, one `_lmEscapeSkinXml` and `application.user` accessor | `fe5c38adf` | `teamskins.js` |
| E4 Spect helpers | done | `engine/spect/unit-profile.ts`, `coords.ts`, `orientation.ts`, `anchors.ts`, `viewport-plan.ts`, `mb-login.ts`, `factories.ts`, `fullmap-health.ts` (`spect.ts` 5,211 -> 4,867) | top-level helpers moved unchanged, no prototype patching | `5fb73e7e9`, `596ab0677`, `c1ed660c8`, `8b0864fda`, `e3ecff7cd`, `28b1d89b4` | `spectcoords.js`, `debugviewports.js`, `ingamespect.js` |
| F1 overlay setup clone | done | `modules/theme/ui-kit.ts` `ensureOverlayCanvas`, `prepareOverlayCanvas`; `modules/practice.ts`, `modules/replaystudio.ts` | one overlay canvas setup | `d92f8d755` | `helperowners.js`, `practice.js`, `replaystudio.js` |
| F2 object predicate | kept as is | `modules/utils/object.ts` `LM.utils.isObject`; three recorded `isObj` copies | no new function; the copies stay equal to the owner | `b47bb4b69` | `helperowners.js` |
| F3 audio normalization | done | `core/app/video-skins.ts` `_lmVol01`; `modules/notifications.ts` | one sound-setting normalization | `6788690a6` | `notifications.js` |
| F4 clock, equality, search fold | done | `core/settings/theme-presets.ts` `lmThemeValueEqual`; the two search-fold copies documented; `lmClockMs` reused | one theme value equality | `be8926ed7` | `importlive.js`, `themeworkshop.js` |
| F5 finite numbers | kept as is | - | `Number.isFinite`, no helper added | - | - |
| F6 UI owner | done | Practice and Replay toasts through `LM.ui.toast`, text direction from `LMi18n.dir`; HUD editor takes `LMHudEditor.core.clone` | intentional wrappers recorded | `97183c912`, `2dc103762`, `2ca0a7803` | `practice.js`, `replaystudio.js`, `hudeditor.js` |
| F7 short-clone analysis | kept as is | - | a one-time review method; `duplication.js` stays the gate | - | `duplication.js` |
| F8 misleading name matches | kept as is | - | not consolidated | - | - |
| G1-G3 config index loops | done | `core/agar-config/config-index.ts` `indexTruthyRows`, `groupTruthyRows`, `indexKeyValueSection` in `rebuildAgarConfigIndex` (3,122 -> 2,410 lines) | first or last row wins as before, null-prototype indexes, key coercion | `d92f8d755` | `economypanel.js` (#80 G6 block), `shopentry.js` |
| G4 key semantics | kept as is | `indexTruthyRows(items, destination, field, stringKey)` | string and raw keys stay distinct; the specialized indexes stay | `d92f8d755` | `economypanel.js` |
| G5-G6, G8 differential and source-init checks | done | `developers/tests/economypanel.ts` | source identity, row order, null prototype, key coercion | `d92f8d755` | `economypanel.js`, `shopentry.js` |
| G7, G9 config-economy and agar-actions owners | done | see D3 | see D3 | `8f9c0d6ed`, `2028bbdc7` | `economypanel.js`, `shopentry.js` |
| H1 scalar coercion | done | `core/settings/map-settings.ts` `lmSchemaBoolean`, `lmSchemaNumber`; `lmSettingValue`, `theme-presets.ts` `lmThemeValue` | the same coercion for gameplay and theme values; test slicers load the shared helpers (H1.4) | `d92f8d755` | `importlive.js`, `toolstab.js`, `weightcamera.js`, `settings.js` |
| H2 colour pickers | done | `core/settings/settings-theme.ts` `_lmAddThemeColorBox`; `addColorBox`, `addRgbaColorBox` delegate | value set with `.val()`, event `changeColor.colorpicker`, `rgba(r,g,b,a)` without spaces, callback after the update | `d92f8d755` | `themesettings.js` (the menu's calls); the colour picker event itself runs only in the browser (vendor plugin) |
| H3 optional font callback | not made | - | a candidate the appendix did not execute | - | - |
| H4 colour parsers | kept as is | - | rendering colour parsers stay separate | - | - |
| H5 settings commit semantics | kept as is | `map-settings.ts` `lmSettingsCommit` | settings state and re-entrant commit unchanged | - | `settings.js`, `importlive.js` |
| I1-I3 game skin canvas | done | `core/app/app-skin-jobs.ts` `_lmCacheGameSkin` (from `app-skins.ts` after `8db1c52fe`) | one preparation of `cacheQueue` / `cacheQueue3` skins | `d92f8d755` | `skincache.js` |
| I4 party reset reuse | done | `core/app/app-party-state.ts` `flushPartyData` calls `_lmResetSentPartyData` | the six sent values reset in one place | `d92f8d755` | `teamscale.js` |
| I5 skin resource architecture | kept as is | `skinresolver.ts`, `app-skins.ts`, `render-pixi-skin-gpu.ts` | no second skin cache or resolver | - | `teamskins.js`, `skincache.js` |

### `_lmHooks` and C5 / B.5

`window._lmHooks` (`LMexpress/engine/core/boot/lib-guard.ts`, event-driven EV-2) is the engine's internal
hook channel: `on`, `off`, `emit` and `has`, its hook names and payloads typed by `LmHookMap`
(`developers/types/modules.d.ts`). It keeps C5 (no generic event bus) and B.5 (explicit dependencies, no
service locator):

- **An extension of `LMEvents`, not a second bus.** It is set up right after `LMEvents` in the same file
  and keeps its rules: synchronous dispatch in registration order, a throwing listener warned once and
  never stopping the next one, nothing done while nobody listens. It differs only where the mod's own
  owners need it: a payload is passed as it is (not frozen, no context), and it is delivered during the
  quiet replay rebuild (`_lmReplayQuiet`), when core resets must still run. It is internal: frozen and
  not enumerable on `window`, not in `developers/LMEvents.md` or `public-api.json`, with a reasoned entry
  in `developers/tests/fixtures/globals-allowlist.json`; `lmhooks.js` proves these rules.
- **One owner per hook.** A hook is sent by the one owner of the step it names (`freeSpectateChange` by
  `lmSetFreeSpectate`, `elTeamsBoard` by `core/world/el-teams.ts`, `settingApplied` by the menu's
  `setSettings`, `uiNotice`, `uiDocEvent`, `accountChanged` and the shop and profile hooks by the protobuf
  responses of `core/world/`), and `LmHookMap` lists each hook with its sender, payload type and
  listeners; a change that adds an emit adds its hook there. A payload is the hook's own type, never a
  generic message.
- **Not a service locator.** It hands out no object, function or module, and no code looks a dependency
  up through it: a listener receives what happened in a step that is already done, and the sender does
  not know or call its listeners. The files still take the globals they use (B.5), and the boundaries
  rules `core-ui` and `core-features` name a hook (or an `LMEvents` event) as the way for the domain
  core to let the UI or a feature react without calling it.

The final items of #80 that are not appendix items:

| Item | Status | Files | Contract kept | Commits | Targeted tests |
| --- | --- | --- | --- | --- | --- |
| A0 inventory and baseline per owner | done | `developers/tools/architecture-inventory.ts`, `developers/ARCHITECTURE-INVENTORY.md`, the State ownership table of `ARCHITECTURE.md` | every owner the table names is a file that defines the symbols named with it; symbols, callers, state, timers, script order and tests recorded per owner | `55185a59f` | `architecture-inventory.js` |
| A10 implicit globals and load-order cycles | done | the eight files of section 2, `loadorder-cycles.json`, `ARCHITECTURE.md`, `developers/types/*.d.ts` | lib-guard creates the shared objects once; every public `window` name stays | `7911215b2`, `a91ffaf23` | `loadorder.js`, `globals.js`, `publicapi.js`, `hotkeysrestore.js`, `shopentry.js`, `agarloader.js`, `smoke.js` |
| A12 final report | done | this file | - | the commit that adds this file | section 5 |
