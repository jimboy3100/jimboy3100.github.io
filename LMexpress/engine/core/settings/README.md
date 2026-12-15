# Settings

Gameplay settings (`defaultmapsettings`) and theme settings (`defaultSettings`, the `Settings` object).
Overview: [ARCHITECTURE.md](../../../../ARCHITECTURE.md).

## Owner

- `map-settings.js`: `defaultmapsettings`, `LM_SETTINGS_DEFAULTS` (frozen shipped defaults),
  `LM_SETTINGS_SCHEMA`, `lmSettingValue`, the folds of old keys (`lmFoldLegacySettings` and the other
  `lmFold*` functions), `lmSettingsCommit`, export keys (`LM_EXPORT_KEYS`).
- `setting-writer.js` (loaded just after `map-settings.js`): `lmSettingSet(key, value, why, save)`, the one
  writer of a gameplay setting: it validates with `lmSettingValue`, writes and saves through
  `application.saveSettings` unless `save` is false (STATE-11). The session override layer (STATE-10):
  `lmSettingsOverride(owner, map)` forces values that readers see while `lmSettingsUserView()` (save,
  load commit, export) keeps the player's, `lmSettingsClearOverrides(owner)` gives them back; autoplay
  (`lmSetAutoPlay`, `auto-join.js`) is one owner (the `?autoplayplayer=` launch settings; autoplay forces no
  display, #129); the others are the Replay cinema, Dying Light and the Theme Workshop's sound preview (Keep
  makes the previewed sounds the player's, Revert ends the override; #253 Workstream D). `lmSettingWrite(key, value, mode)` (#232 ARCH-01) is the one validated write under every
  writer (`lmSettingSet`, `application.setSettings`, `loadSettings`, a slider fitted to its range,
  `syncHotkeyOption`, the gamepad tuning, the Dying Light options, the old mouse switch migration, the Theme
  Workshop's sound Keep): it maps the old keys and values (`jellyPhisycs`, Mass format 0), fits the value
  (`lmSettingValue`), writes it with its copies (the old Jelly switch, `window.ogario`) and runs nothing else.
  `mode` is what the write is: `load` (a stored value: a held key keeps its forced value unless the player's
  stored one changed), `repair` (the owner fits or puts back a value), `user` (the player's choice, kept under an override). Effects and `settingApplied` stay in
  `setSettings` (once per call), the save and the one `settingsChange` per changed key in `saveSettings`, a
  batch (preset, Undo, import, hotkey toggles) saves once at its end.
- `render-backend-pref.js` (loaded just after `setting-writer.js`): the renderer setting `renderBackend`:
  `lmRenderBackendPref`, its fold `lmFoldRenderBackend` (called by `lmFoldLegacySettings`) and notice
  `lmRenderBackendNote`, the Renderer select (`lmRenderBackendMenu`) and its change (a `settingApplied` listener of
  `renderBackend` and its copies `pixiRenderer` / `webgl2Acceleration`; `setSettings` has no case for them),
  the anti-aliasing state and notice (`lmGlAAState`, `lmGlAASet`).
- `theme-presets.js`: theme presets, `LM_THEME_SCHEMA`, `lmThemeValue`, the special effect icons
  (`loadIconSpecialSkins`, `lmSpecialStaticReady`). The Expanding Land Teams state, chat helpers and board
  rows: `../world/el-teams.js`; the board in the Leaderboard box and the team pie position `_lmPieX`:
  `../app/app-hud.js`; the death FX: `../render/render-pixi-deathfx.js`.
- `settings-theme.js`: `window.Settings` theme data (load, save, restore, font names). The Theme tab
  builders and `setThemeMenu` are `core/app/app-theme-controls.js`, the page appliers (`addCustomCSS`,
  `setTheme`'s setters) `core/app/app-theme-apply.js`; both load right after it and merge into the
  same `Settings` object (ARCH-A16), so this folder stays data-only (boundaries rule `settings-dom`).
- Saving: `application.saveSettings(option, name)` in `../app/app-settings-storage.js`.
- Export / import and cloud copies: `LMexpress/modules/settings/` (`settings-io.js`, `settings-ui.js`,
  `cloud-settings.js`). Every cloud request ends by a deadline (30 s for the settings buttons, the Daily
  Challenges award copy gives its own) with one outcome; a download answered during an import waits for that
  import's end (`LM.settings.afterImport`, settings-ui.js) and checks the account again before it asks for
  consent or imports; a newer download ends the older one's request and wait (#232 ARCH-04).

## Responsibilities

- One definition per setting: its default next to its schema entry.
- Validate every stored, imported, profile, cloud or Theme Workshop value before it reaches the game.
- Announce changes to scripts: one LMEvents `settingsChange` per changed key.

## Invariants

- Every key of `defaultmapsettings` has one `LM_SETTINGS_SCHEMA` entry: `owner` (the feature),
  `consumers` (each runtime file that uses it), `range` [min, max, step] or `choices`, optional `from`
  (old keys folded in once) and `alias` (a copy kept for scripts and older versions).
- S9 (`developers/tests/settings.js`): fails for a setting nothing uses, a listed consumer that no longer
  uses it, and a file that reads a setting without being listed. Adding a use means adding the file to
  `consumers`.
- `lmSetting(key)` (`map-settings.ts`, class `LmSetting`, #253 Workstream D) is the one model of a setting: `def`,
  `range`, `menuEntries()`, `fit(value)` (the validation; `lmSettingValue` is its wrapper), `saved()` (the player's
  value, `lmSettingsUserView`), `effective()` (the live value an override may force) and `orDefault(value)` (a value
  fitted, else the default). Its users: the menu controls (`addChoiceBox`, `_lmChoiceSync`, `addSliderBox(id, key[,
  callback])`, `addInputBox`), the gamepad (`engine/gamepad.ts` `OPTS`, the gamepad window's sliders), the HUD blur, the
  OBS output's look, Music FX and the Dying Light options. A test harness gets the real model from
  `realSettingModel()` (`developers/tests/lib/test-helpers.ts`).
- A dropdown setting declares its options in the schema: `menu` (each offered value as text, in menu order, to the
  text key of its name; the title is `settings.<key>`). `addChoiceBox(id, key)` builds it from there.
- `range` and `choices` are the one rule for loading, importing, profiles, the Theme Workshop, the cloud
  download and the sliders (`application.addSliderBox` builds its range from the schema).
  `lmSettingValue` fits a value onto it or returns undefined (the default stays).
- Migrations: old keys are folded once on load and import, before the values are checked
  (`lmFoldLegacySettings`, `from`; old mouse switches: `hotkeysSetup.migrateMouseControls` in
  `../input/hotkeys-setup.js`). A new migration is another fold of this kind (and a `from` entry),
  never a second loader; an old key read by scripts stays as an `alias`.
- Every change path (switch, slider, text box, select, hotkey toggle, preset, gamepad, import) writes
  through `lmSettingWrite` (no file writes `defaultmapsettings` itself: `settings.js` checks it) and saves
  through `application.saveSettings(defaultmapsettings, 'ogarioSettings')`; `lmSettingsCommit` compares
  with the last save and emits `settingsChange` only for changed keys.
  A slider being dragged and the setting toggles of hotkeys, the gamepad and HUD buttons
  (`application._lmSetSoon`) take effect at once and save through the one pending save,
  `application._lmSettingsSaveSoon` (400 ms after they rest, at once on `pagehide`; any save of the
  settings before then takes its place), so their `settingsChange` follows then.
- The renderer is one choice, `renderBackend` (`auto`, `webgl`, `webgpu`, `canvas`; the menu offers
  no `webgpu` while WebGPU stays opt-in). Every value is a PixiJS backend, the only game renderer
  (#74 R): `auto` and `webgl` PixiJS WebGL2, `webgpu` PixiJS WebGPU first, `canvas` the PixiJS canvas
  backend; each chain ends with the canvas backend ([render README](../render/README.md#pixijs-the-game-renderer)).
  The old `pixiRenderer` and `webgl2Acceleration` are read-only
  aliases written from it; the renderer reads the choice only through `lmRenderBackendPref()`, which
  puts `?renderer=` (this page only) and an older `localStorage.lmRenderer` (once) over it.
- Control bindings are not settings: they live in the Hotkeys tab only.
- Theme values follow the same pattern with `LM_THEME_SCHEMA` and `lmThemeValue`. Old picture and sound
  addresses go through one map, `lmAssetAddress` (`theme-presets.ts`), which `lmThemeValue` (theme
  pictures), `lmSettingValue` (the sounds) and `application.checkSkinURL` (skins) use: `cursors/`, `banners/`,
  `banners/dyinglight/` and `sounds/` (moved under `LMexpress/assets/` on 2026-11-29), the dead
  `cdn.ogario.ovh` cursors and menu pattern (to the local copies), the duplicate pictures removed
  from `assets/icons/` (`iconJustWatchPro.png`, `iconexpanding-land.png`, `expanding-land-50bots.png`,
  `Lcclan33.jpg`: to the byte-identical copy that stays) and the 32 Dying Light originals deleted on
  2026-12-08 (`LM_DL_ORIGINALS`: to their optimised copy under `LMexpress/assets/dyinglight/` and
  `LMexpress/assets/sounds/dyinglight/`).

## Persistence (#212)

Every stored key, key family and IndexedDB database of the first-party code is listed once in
[developers/audit/storage.json](../../../../developers/audit/storage.json) with its one owner (the `.ts` source that
writes it), its domain and its policy: `export` (`main`: the export box sections; `extras`: `LM_EXPORT_KEYS`;
`legend`: the legendSettings registry of `settings-io.ts`; `legend-import`: taken from older files only, the
Discord webhooks; `no`), `sync` (cross-site settings sync), `sensitive` (account, credential or session data:
never exported or synced) and `status` (`legacy`: read once by a fold; `cleanup`: only removed). A structured
store (gameplay, theme, controls, profiles, layouts, collections, features, content, histories, recovery,
sync metadata, caches and migration state) also names its owner `contract` (the identifiers that define its
shape, defaults, validation and bounds; the catalogue does not copy them) and its `recovery` (`lmBroken`, `guard`,
`validate`, `transaction`, `alias`, `meta`, `cache`, `idb`, `legacy` or `scalar`, explained in the file). Its
`fixtures` list is the fixture matrix: each persistence scenario of #212 with the stores and the `settings.js`
checks that run it. The storage keys keep their established names; the catalogue records them, it moves nothing.

- Reads: an owner that writes back what it read tells a key that is not there from a storage that could not
  be read (`lmUtil.lsRead(k)`: `{ ok, value }`). After a failed read the owner runs on its defaults for the
  session and writes the key again only when `lmUtil.lsWritable(k)` (the key now reads as not there): a failed
  read never lets a save replace data it did not read (Practice, gamepad, Theme Workshop, touch preferences
  and layouts, Director, analytics, small tools, notifications, history-badges). A field written on blur
  (HUD pictures and titles, chat media slots, notes) is marked `data-lm-unread` when its read was refused and
  is written only under the same rule.
- Malformed values: before an owner replaces a stored value it could not parse, or one that failed its check
  (it reads as its defaults or as empty), it keeps one raw copy with `lmUtil.lsKeepBroken(k, raw)`
  (`utils/_namespace.ts`): `<k>.lmBroken` = `{ t, n, raw }`, `raw` cut at 65536 characters of the `n` there were.
  Only the latest copy per key (the same text writes nothing again); never exported or synced (the
  `\.lmBroken$` family of the catalogue); putting it back is manual. The copy is best effort: a full storage
  does not stop the owner's own save. `readLocalStorageJSON` (gameplay settings, theme, hotkeys, commands)
  copies before it removes invalid JSON; the other owners call it where they fall back (gamepad, Practice,
  Theme Workshop, Director, analytics, small tools, touch preferences and layouts, HUD layouts, notifications,
  personal bests, match history, badges).
- HUD pictures and titles (#212, owner decision 2026-12-12): theme values `hudMinimapImage`, `hudLeaderboardImage`,
  `hudTeamboardImage`, `hudScreenImage`, `hudLeaderboardTitle` and `hudTeamboardTitle` (`theme-presets.ts`), so
  presets, the theme export and the Theme Workshop carry them. Each keeps its own older key (`LM_THEME_HUD_KEYS`:
  `minimapbckimg`, `leadbimg`, `teambimg`, `canvasbimg`, `leadbtext`, `teambtext`), which older versions, the
  legendSettings export and the HUD start read. `settings-theme.ts` owns both: at the load an own key that is
  there wins and is folded into the theme (saved once; nothing else written); a theme save writes the own key
  of a value this tab changed (a preset, an import, the Workshop, a field: `_lmHudKeep`); `setHudPictures`
  (from `setTheme`) shows a changed theme value through `LM.theme.hudApply` (`hud-bg.ts`) without storing it, so
  a Workshop preview writes nothing. A picture over 8192 characters or a title over 200 is not taken into the
  theme: it stays in its own key, shown from there as before, and no theme save writes over it. A Workshop
  theme without these values leaves the player's.
- Theme fonts (#253 ROOT-A11-09): each font is stored as three keys, the choice (`namesFont`, `massFont`,
  `sectorsFont`, `hudFont`, `miniMapFont`, `miniMapNickFont`) and its derived `<key>Family` and `<key>Weight`, which
  older versions and scripts read. `Settings.setFont` (`settings-theme.ts`) is their one writer: it derives both from
  the choice (`LM_THEME_FONTS`) with their ogario copies, and `setTheme` runs it again. A stored family or weight that
  does not match its choice is kept until the next `setTheme`; the Theme Workshop puts a theme's exact values back
  after it (`setValues` with exact). Both stored forms stay, like the two forms of the HUD pictures above.
- Applying theme values (#253 ROOT-A11-01 / -05): an import, a pulled sync or a restored history entry and the
  Theme Workshop apply a set of theme values through `Settings.lmThemeApply` (`app-theme-controls.ts`): each value
  through the one theme write (`lmThemeWrite`) or, already checked, as it is; its controls shown by
  `Settings.showThemeControl` (the one refresh of a theme control, not counted as the player's input by the Theme
  tab's auto-save); then `setTheme` once. A Settings slider is shown by `application._lmSliderShow` (`app-menu.ts`).
- Import: an `LM_EXPORT_KEYS` entry's `need` names the fields without which its owner reads the value as empty;
  an import that lacks one is refused for that key alone, before anything is written.
  `check` is the owner's rule for the whole value (refused alone the same way), `lax` leaves a damaged stored
  value out of the export instead of failing it. Portable since #212 (owner decision 2026-12-12): the Director
  watch list (`lm-director-watch`), the chosen special effect (`isActualUsingSpecialEffectsSkin`; whether the
  account may use it is checked again when it is read) and the Practice bests (`lmPracticeStore`, only `v` and
  `best`: the run history stays on the device). An older export without them leaves the device's own.
  `entries` is the owner's rule for each entry of a collection, checked at the import only (#212 review): the
  Theme Workshop themes, the touch and HUD layouts, the radial menu, the gamepad map, the Director bookmarks and
  the Multibox slots are refused alone when an entry is one their owner would drop; the export is unchanged.
- Resets, several writers, other APIs: the catalogue's `resets` (each reset and clear action with the keys it
  removes or rewrites), `writers` (the keys more than one file writes, and why none loses another's change) and
  `backends` (`chrome.storage.local`, userscript manager storage, cookies, with schema, version and size) are
  kept true by S10.
- Two tabs: the gameplay settings, the theme and the hotkeys are each stored as one object. Their save owners
  (`saveSettings`, `saveThemeSettings`, `_lmCommitBindings`) note the stored text and the tab's values when they
  read or write it (`lmBagNote`, `map-settings.ts`) and write `lmBagText`: the whole object as before while the
  store still holds the noted text (one tab: the same bytes), else the stored object read again with only the
  keys (for the hotkeys: the commands) this tab changed since then put over it. The tab that changes a key last
  wins that key; a refused read or write notes nothing, so the next save still writes the tab's changes; a
  Restore in another tab (the stored object removed) stays, the tab writes only what it changes after it. Other
  tabs' changes take effect in a tab when it loads again (there is no live sync between tabs).
  The chat commands (`saveCommands`, `ogarioCommands`), the gamepad buttons (`gamepad.js` `save`, `lmGamepad`,
  per button with its own `mergeMap`; a gone or damaged map gets the tab's whole map) and the touch preferences
  (`LMmobile.js` `savePrefs`, `lm-mobile-prefs`) and the Practice configuration (`practice.js` `saveCfg`,
  `lmPracticeCfg`) save the same way, with the same helper. The screenshot options (`smalltools.js`
  `setShotOpt`, `lmSmallTools`) put each changed option over the options stored now (read again).
  The HUD layouts (`hudeditor.js` `save`, `lmHudLayouts`) and the touch control layouts (`LMmobile-editor.js`
  `save`, `lm-mobile-layouts`) merge per layout (`mergeStore` / `mergeLayouts` with `lmBagMergeRows`): a layout
  the tab changed, added or deleted since it last read or wrote the store is its own, every other layout is the
  stored one (one deleted in another tab stays deleted), the active name and each other field by the same rule; a
  layout saved or chosen by an explicit action is the tab's even with the content it had (`touch` of `save`);
  an active name whose layout is gone after the merge falls back to none, as a read does. A layout the tab
  deleted stays deleted when an older version's whole save brings it back unchanged (a tombstone kept in
  memory for the session, never stored). A gone or damaged store gets the tab's whole store, as before.
  Keys a version does not know (a newer version's or an older one's) stay in a flat store, also when one tab
  writes the whole object, unless that tab's load retired them (`lmBagLoad`: the theme's `LM_THEME_RETIRED`, the
  keys a load folds away). The baseline is the exact text the load read (no second read). An explicit replacement
  (hotkeys Reset, gamepad Restore, a preset, Undo, a theme import, a Theme Workshop apply) marks its rows as the
  tab's even when they equal what it had (`lmBagTouch`). A merged save's Settings History step counts from the
  stored copy it went over (`lmBagHistory`). The Theme Workshop themes merge per theme, the Director bookmarks and
  watch list per entry, and a finished Practice run reads the stored records again before it adds itself (a
  refused save warns). Kept whole on purpose: the Multibox slots (`lmMbProfileSlots`, one allocation written with
  the legacy pair keys; a per-slot merge could give one profile to two players). Not atomic across tabs:
  `localStorage` has no compare-and-swap and the async Web Locks would make a save (and the pagehide flush) wait,
  so two saves in the same instant can still race; the merge keeps that window to one read and one write.
  Not merged per key: the notifications' preferences have their own per-field merge (`saveNow`); the analytics
  objectives read the store again on every save; the radial menu (`lmRadialMenu`) stays one whole save on
  purpose: its explicit Save writes the whole ring the editor shows, read when the editor opens, and its slots
  are not positions (`cleanRadial` drops empty slots and repeats, so a per-slot merge could place a command
  twice or move the others).
- Sync: the hub page (`settings-sync-frame.js`) gives and takes settings only while its own site's
  Cross-domain settings sync is on (`settingsAutoSync`; unreadable or damaged stored settings count as off).
- A new stored key: give it one owner, add its entry to `developers/audit/storage.json` (with `contract` and
  `recovery` when it is a structured store; and to
  `LM_EXPORT_KEYS` or the sync allowlists only when its policy says so), keep it out of the export when it is
  sensitive or device-only. A gameplay or theme choice belongs in `LM_SETTINGS_SCHEMA` / `LM_THEME_SCHEMA`
  instead of a key of its own. S10 of `node developers/tests/settings.js` fails for a literal key that is not
  listed, a file that reaches storage through a computed key without a reviewed `dynamicAccess` entry, a
  stale entry, a policy that disagrees with `LM_EXPORT_KEYS`, the legendSettings registry or the sync
  allowlists, a structured store without its contract or recovery, a contract name its file no longer has,
  and a fixture matrix check that does not exist.

## Entry points

`lmSettingValue(key, value)`, `lmFoldLegacySettings(s)`, `lmRenderBackendPref()`, `lmSettingsCommit(view)`,
`application.saveSettings(option, name)`, `lmThemeValue(key, value)`, `Settings.init()`.

## Verification

`node developers/tests/settings.js` (schema, S9, S10 storage catalogue, change path, profile count;
`node developers/tools/verify.js settings` runs it).
