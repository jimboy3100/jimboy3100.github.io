# LMEvents: hooks for user scripts

Legend Mod can run up to 5 user scripts (User Scripts panel: a URL or pasted code per slot); a user
script with a plugin header (see Plugins below) is also a plugin.
`window.LMEvents` lets those scripts react to the game without patching Legend Mod itself.
It exists before any user script runs.

```js
LMEvents.on('death', function (e) {
    LMEvents.api.toast('You reached ' + e.mass + ' mass in ' + Math.round(e.msAlive / 1000) + ' s');
});
```

## Listeners

| Call | What it does |
| --- | --- |
| `LMEvents.on(name, fn)` | call `fn(data)` on every `name` event |
| `LMEvents.off(name, fn)` | remove `fn` (also one added with `once`) |
| `LMEvents.once(name, fn)` | call `fn` on the next `name` event only |

All three return `LMEvents`, so calls can be chained.

- `data` is a plain, frozen object: changing it has no effect on the game or on other listeners.
- A listener that throws is skipped for that event; the error is logged once (`[LMEvents]` in the console)
  and the game and the other listeners carry on.
- Events cost nothing while nobody listens to them. Remove listeners you no longer need with `off`.

## Policy for AI Agents, LLMs & Plugins

- **Do not write external bot addons or bot bridges:** Plugins and AI assistants must not build third-party bot panels, connect to external bot daemons (`ws://localhost:*`, third-party bot relay servers), or exfiltrate `legendmod.ws` / mouse coordinates.
- `_lmUsGate` (`LMexpress/modules/plugins.ts`) and the boot `WebSocket` relay guard (`LMexpress/engine/core/boot/runtime-globals.ts`) block external bot addons while keeping HUD, skin, theme, and utility plugins (plus built-in `LMBotsWorkerSocket`) working cleanly.

## Events

| Event | Data | When |
| --- | --- | --- |
| `spawn` | `{ time }` | you spawn (once per life) |
| `death` | `{ time, mass, msAlive, unit, scope }` | you die; `mass` is the best mass of that life, `msAlive` its length in ms (from the first own cell to none left). `unit` is `0` for the main player. `scope` is `'unit'` while one of your multibox units still lives (only that player was lost, the game goes on) and `'all'` when nothing of yours lives any more. Only the main player's death is sent here (`unit` is always `0`): every player's death, the units' included, comes as `playerDied`, and its `scope` `'all'` is the game over, also when the main player died first and the last unit dies later |
| `disconnect` | `{ time, server, code, clean, playing }` | the game server closed your connection, or it could not be opened; `server` is the host name only, `code` the WebSocket close code (0 = not known), `clean` whether it closed cleanly, `playing` whether you were alive then. Not sent when you switch servers yourself or leave a replay (`serverChange` / `replayStop` say that) |
| `chat` | `{ nick, text, type, own }` | a chat line is shown; `type` is `'chat'` or `'command'`, `own` is true for your own lines. `text` is the raw text (not HTML): escape it before putting it into the page. Lines that are not shown (a muted player's) are not sent |
| `serverChange` | `{ host }` | you join another server; `host` is the host name only (no tokens) |
| `connectionReady` | `{ server, mode, session }` | the game connection is ready: once per connection, when its first map border has been read (it comes right after the handshake on every server type). `server` is the host name only, the mode is the game mode without the leading `:` as in `gameModeChange` (empty when not known yet), `session` is what the page shows then: `'live'` (the player you control is alive), `'spectate'`, `'worldSpectate'` (Expanding Land World Spectate), `'practice'`, `'replay'` or `'menu'` (anything else: not in a game, dead, connecting). Not sent when that connection was already replaced by a newer one |
| `massUpdate` | `{ mass, cells }` | while playing, at most 4 times per second |
| `leaderboard` | `{ position, entries: [{ nick, pos }] }` | the leaderboard updates; `position` is your place (0 = not listed) |
| `split` | `{ time, count, before, unit }` | you split while alive (keys, mouse, phone button, macros). `count` is the number of splits sent at once; macros that send single splits give one event per split, a few ms apart. `before` is your cell count when the split was sent (the server adds the new cells a moment later; a split at 16 cells adds none). `unit` is only there when the multibox unit you control split (its unit number, `before` is its cell count); the main player's splits have none |
| `kill` | `{ time, nick, mass }` | one of your cells ate a cell of another player (not food, ejected mass, viruses or your multibox units); `nick` and `mass` are the eaten cell's. A player with several cells can count more than once |
| `personalBest` | `{ time, mass, msAlive, massRecord, timeRecord, slot }` | a life ended with a new all-time best mass and / or time alive (always kept, there is no option for it); sent just before `death`. A multibox unit's life counts too (with the session line and, while it was the player you control, the match history): then `slot` is its slot (`2` to `6`) and it comes just before its `playerDied`; the main player's has no `slot` |
| `gameStats` | `{ time, playersEaten, topPosition, highestMass, finalMass, secondsAlive }` | the server's Game Over numbers arrived (servers that send them) |
| `merge` | `{ merged, cells }` | your own cells merged: `merged` is how many of your cells were eaten by another of yours since the last report (usually 1), `cells` your cell count after it. Servers that use the agar.io cell update (agar.io, Expanding Land, most private servers) |
| `gameModeChange` | `{ mode, previous }` | the game mode changes, e.g. `'ffa'`, `'teams'`, `'party'`, `'experimental'`, `'battleroyale'` (no leading `:`). Not sent for the mode that is set when you start listening |
| `multiboxSwap` | `{ unit, previous, slot, previousSlot }` | the multibox unit you control changes, whatever changed it: the swap hotkey (and its gamepad and phone buttons), the roster, adding a unit, a unit taking the focus when it spawns, the unit you control dying (the focus goes back to the main player or to the next living unit), the switch after your main player died, a unit's connection closing, a reconnect or a server change. One event per change, none when the unit stays the same; `0` is the main player, other numbers are the unit numbers (connection numbers: a Full Map or in-game spectator connection takes one too, so a single unit is not always `1`). `slot` / `previousSlot` are the player slots (`1` the main player, `2` to `6` the units; a slot keeps its number while its unit is open) |
| `playerAdded` | `{ slot, source, slotEpoch, socketGeneration, life, role, active, living, reason }` | a multibox unit is opened in a slot (multibox on, Add Player). `source` is its connection number, `slotEpoch` changes each time a slot is taken again, `role` is `'unit'` (`'main'` for the main player in `playerSpawned` / `playerDied`), `active` whether it is the player you control, `living` how many of your players live. Each of these player events comes once per change |
| `playerRemoved` | same | a unit is closed for good. `reason` is `'removed'` (Remove Player: the roster's x or `application.mbRemovePlayer`; also a captcha the server asked of that unit's connection, which closes it the same way), `'disabled'` (multibox off: the Multibox off hotkey or `application.mbDisable`, one event per unit closed) or `'closed'` (a server change or a lost main connection, every unit at once). The other units keep their slots |
| `playerSpawned` | same | one of your players starts a life: a multibox unit (its first own cell) or the main player (`role` `'main'`, `slot` `1`, with `spawn`); `life` counts its lives |
| `playerDied` | same, and `mass`, `msAlive`, `scope` | one of your players dies: a multibox unit (its last own cell is gone) or the main player (with `death`). `mass` is the best mass of that life, `msAlive` its time alive in ms (first own cell to none left), `active` whether it was the player you controlled (sent before the focus moves on), `scope` `'unit'` while another of your players lives and `'all'` for the last one (the game over, once). A unit's lost connection is no death: it sends `playerDisconnected` instead and no game-over menu |
| `playerDisconnected` | same | a unit's connection closed by the server or the network; `reason` `'reconnect'` while it reconnects in its slot |
| `replayStart` | `{ packets, start }` | a recorded replay starts playing: its packet count and the start packet. Seeking, stepping, pausing, playing backwards and reaching the end send no new event |
| `replayStop` | `{ reason }` | the replay is left: `'left'` (you joined a live server, also with Back to game, or started Practice) or `'stopped'` (another recording is played, or the replay connection ended some other way). Closing Replay Studio keeps the stopped replay on screen, so it ends only when you join a server. Between `replayStart` and `replayStop` every event has `context` `'replay'` |
| `settingsChange` | `{ key, value }` | a gameplay setting changed and is in effect (also when the browser storage is full and it could not be saved: Legend Mod tells the player), whatever changed it: a switch, a slider, a text box or list in the settings menu, `application.setSettings`, a hotkey that toggles an option, a preset or the gamepad window; `key` is the setting name (e.g. `'showGrid'`), `value` the new boolean, number or text (text longer than 500 characters comes as its first 500). One event per changed setting; when a listener changes a setting again, the last event of that setting carries its current value. None when the value stays the same; a slider is reported once it rests or is released, not for every step. Theme settings are not reported |
| `dyingLightChange` | `{ state, enabled, generation }` | the Dying Light theme (extras/dyinglight.js, `window.LMDyingLight`) changes state, or its intensity changes (`LMDyingLight.intensity()`): `state` is `'loading'`, `'on'`, `'disabling'` or `'off'`, `enabled` is true only while it is `'on'`, `generation` a new number on every turn-on and turn-off. Only sent once the theme's script was loaded (it is loaded the first time the theme is turned on) |

`time` values are `Date.now()` milliseconds.

Every event's data also has `context`: `'live'` (a real game), `'practice'` (the practice arena) or
`'replay'` (a recorded replay playing). Scripts that keep stats of your games should skip the
events whose `context` is not `'live'`.

## Helpers: `LMEvents.api`

| Call | Returns |
| --- | --- |
| `getMass()` | your current mass (number): with multibox the mass of the player `getPosition` reports (the unit while you control it and it lives, else the main player) |
| `getPosition()` | `{ x, y }` of your cells' centre: with multibox, the player you control (the unit while you control it and it lives, else the main player); the camera centre while none of them plays |
| `isPlaying()` | true while you are alive in a game |
| `getContext()` | `'live'`, `'practice'` or `'replay'`, as the events' `context` |
| `getServerType()` | e.g. `'agario'`, `'expandingland'`, `'private'` (empty before the first connection) |
| `sendChat(text)` | sends a chat line through the chat box's own sender: the same routes (invites, team chat, AgarTool, "/fr" translation) and rate limits, without its warnings; one line (at most 200 characters), at most one per second from scripts. Returns false when it was not sent (not connected, too soon, empty text) |
| `toast(text)` | shows a small notification; `text` is shown as plain text |

## Multibox players

`window.lmMbPlayers` is the slot registry: read it, do not change it (the calls below change it).

| Field / call | What it is |
| --- | --- |
| `get(slot)` | the player in that slot: `1` is the main player (`window.legendmod`), `2` to `6` the units; `null` for an empty slot |
| `getBySource(n)` | the unit with that connection number (`source` in the player events), or `null` |
| `count()` | how many players are open, the main one included (a slot being opened counts) |
| `ordered` | the open units in slot order (the main player is not in it) |
| `activeSlot` | the slot of the player you control (`1` for the main player) |
| `revision` | a number that grows each time a slot is taken or freed |

The same calls as the keys and the roster, on `application`:

| Call | Returns |
| --- | --- |
| `mbEnable()` | multibox on with P2 only, as the switch key starts it: the new unit, the first unit when multibox is already on (nothing more is opened), `null` when it could not be opened |
| `mbDisable()` | the units (P2 to P6) close and the main player is controlled again; Full Map and the in-game spectator stay. Returns how many units it closed |
| `mbAddPlayer()` | one more unit in the lowest free slot, up to Settings "Maximum Multibox players" (2 to 6, 2 as shipped; a lower value closes no open player, it only refuses until they are within it); with multibox off it is `mbEnable()`. The new unit, or `null` (all slots in use, or it could not be opened) |
| `mbRemovePlayer(slot)` | closes the unit in that slot (`playerRemoved`, `reason` `'removed'`); the others keep their slots. `true`, or `false` for slot `1`, an empty slot or a unit already closed |
| `mbSelectPlayer(slot)` | controls that player (a dead one spawns again). `true`, or `false` for an empty slot |
| `mbSelectAdjacent(dir)` | controls the next (`1`) or previous (`-1`) living player in slot order, as the switch keys; only when no other player lives (with two players: the other one is dead) the first dead one in that direction respawns, if it is confirmed dead on a socket that takes a spawn (connecting, logging in, already spawning, reconnecting or offline players are passed). `true`, or `false` when there is nothing to switch to or multibox is off |

Only `mbEnable()` and `mbAddPlayer()` open connections. The lower-level `window.addBox()` they use keeps the same "Maximum Multibox players" limit: it returns `null` and opens no connection once the open players (the main one and any being opened included, Full Map tiles never) reach it.

Each unit spawns with the nick of its slot's profile (the main nick only when that profile has none), and its own cells show the nick it spawned with; "Players glow (profile colors)" changes only the glow.

## Dying Light

The Dying Light expansion (`LMexpress/utils/dyinglight.js`) is an optional look that changes nothing of the
player's theme, settings, profiles, hotkeys or chat commands. Its script is loaded the first time
the player turns it on, so `window.LMDyingLight` (and `dyingLightChange`) only exist from then on;
while it is off every hook in the game is a single flag check.

| Call | What it does |
| --- | --- |
| `opendyinglight()` | loads the script once (a cached promise) and turns it on after the player's confirmation; resolves `true` when on. `opendyinglight(true)` is the start with the switch saved on (no question) |
| `stopdyinglight()` | turns it off (also while it loads, and also when the script never came) |

`window.LMDyingLight`, once loaded (a frozen object; `LMDyingLight._lm === 1`):

| Field / call | What it is |
| --- | --- |
| `state` | `'off'`, `'loading'`, `'on'` or `'disabling'` |
| `generation` | a new number on every turn-on and turn-off; a callback that kept an older number is stale |
| `isEnabled()` | `true` only while `state` is `'on'` |
| `enable({ confirm })` | turns it on; with `confirm: true` it asks the player first (Legend's dialog, with the intensity). Resolves `true` when on, `false` when refused, cancelled or failed (then everything is as before). One activation at a time; safe to call again |
| `disable()` | turns it off, safe at any time (also while loading or after a failed start); everything it put on the page goes (scene, styles, toasts, sounds, timers, listeners) and the switch is saved off. Resolves `true` |
| `saved()` | whether a reload keeps the switch as it is now: `true`, `'flag'` (a turn-off kept only in the old `dyinglight1load` flag because the settings could not be saved), `false`, or `null` before the first save |
| `intensity()` / `setIntensity(name)` | `'competitive'`, `'immersive'` (default) or `'nightmare'`. The player's choice is the setting `dyingLightIntensity`; `setIntensity` from a script holds until that setting changes again |
| `effect(name)` / `setEffect(name, on)` | whether one effect is on now, and suppress (`false`) or allow (`true`) it for this visit: `'variants'` (zombie skins), `'particles'` (themed death particles), `'spawn'` (spawn burst), `'gameOver'` (themed Game Over card), `'threat'` (dark red screen edge), `'virus'` (infected virus picture). The theme stays on |
| `getFallbackSkinKey(cell)` | the zombie skin key for another player's cell that has no skin of its own (named, mass above 12, not food, virus, ejected mass, your own or multibox cells; not in Teams or with skins hidden), else `null`. The renderers ask it only when the cell has no skin key of its own |
| `variants` | the six zombie designs `{ id, key, small }` (`biter`, `viral`, `volatile`, `demolisher`, `screamer`, `nightHunter`) |
| `getBackground()` | `{ url, img, alpha }` of the map scene while on, else `null` |
| `virusTexture()` / `particlePalette()` | the infected virus picture URL and the death particle colours while on (and not suppressed), else `null` |
| `hasForegroundFx()` / `needsThreatData()` | whether a running part draws over the world or asks for the threat level (the core does that work only then) |
| `replayLook(look)` / `replay()` / `replayScoped()` | used by Replay Studio: `replayLook({ i, cy, ck })` shows a recording's look (intensity, Day and night, scene clock), turning the theme on for that replay only when it is off (never saved, no question); `replayLook(null)` ends it. `replay()` is the look shown, `replayScoped()` whether it is on only for a replay |
| `addPart({ name, start(gen, api), stop(), essential, ... })` | adds a part that starts with each activation and stops with each turn-off; an essential part that cannot start undoes the whole activation, another one fails alone |

`window.LMDyingLightDirector.info()` is a read-only snapshot for diagnostics: the scene clock
(`clock`, ms of visible time) and `phase` (`'day'`, `'dusk'`, `'night'`, `'deepNight'`, `'dawn'`
of the 10 minute cycle), the scene shown, the sounds playing, the threat level and the audio state.

The player's settings for it (gameplay settings, saved, exported and reset by Restore defaults; a
change sends `settingsChange`): `dyingLight` (the switch, off by default), `dyingLightIntensity`,
`dyingLightVolume` (0-1, its sounds inside the Gameplay channel), `dyingLightCycle` (the day and
night scenes) and `dyingLightScares` (figures and startling sounds).

```js
LMEvents.on('dyingLightChange', function (e) {
    if (e.enabled) LMEvents.api.toast('Night falls: ' + LMDyingLight.intensity());
});
```

## Page events

Besides LMEvents, Legend Mod sends custom events on `document` for its own panels. Scripts may
listen to the ones below with document.addEventListener; the data is the event's `detail`, it is not
frozen and has no `context`. These are kept for scripts even though Legend Mod itself does not listen
to them (their types are `developers/types/dom-events.d.ts`):

- `lm-vip-status-updated`: the VIP status changed; `detail` has `current` and `previous` (null the
  first time), each with `known`, `active`, `source` and `subscription`.
- `lm-active-boosts-updated`: the active boosts changed; `detail` is the active boosts by product id.
- `lm-active-quests-updated`: the active quests changed or their time left was refreshed (every 30 s
  while one runs); `detail` is the list of running quests, each with `expiresAt` (ms) and, for a kind the
  end-of-game stats measure, `estimate` (best value of one finished game and games counted; an estimate, not
  the server's progress, which it does not send).
- `leaguesPassUpdate`, `partyMembershipUpdate`, `userRewardsActivated`: the decoded agar.io account
  messages (someone passed you on a leaderboard, a party change or invite, rewards activated);
  `detail` is the message as the server sent it.
- `lm-config-popup-enqueued`, `lm-config-popup-opened`, `lm-config-popup-closed`: the steps of a
  popup queued with enqueueAgarConfigPopup; `detail` has the queue entry's `id`.

## Examples

Show a notice when you reach the top of the leaderboard:

```js
var wasFirst = false;
LMEvents.on('leaderboard', function (e) {
    if (e.position === 1 && !wasFirst) LMEvents.api.toast('You are number 1!');
    wasFirst = e.position === 1;
});
```

Log the chat to the console:

```js
LMEvents.on('chat', function (e) {
    console.log((e.type === 'command' ? '[cmd] ' : '') + e.nick + ': ' + e.text);
});
```

Warn once when your mass passes 10000:

```js
function bigMass(e) {
    if (e.mass < 10000) return;
    LMEvents.api.toast('10k mass!');
    LMEvents.off('massUpdate', bigMass);
}
LMEvents.on('massUpdate', bigMass);
LMEvents.on('spawn', function () { LMEvents.off('massUpdate', bigMass); LMEvents.on('massUpdate', bigMass); });
```

Count your splits in each life:

```js
var splits = 0;
LMEvents.on('split', function (e) { if (!e.unit && e.before < 16) splits += e.count; });
LMEvents.on('death', function () { LMEvents.api.toast(splits + ' splits'); splits = 0; });
```

## Plugins

Plugins live in the User Scripts panel (its "User Scripts" button). Its "Plugins" view lists the 5 slots with their header, whether each runs at start,
compatibility and settings.
A plugin is an ordinary user script that starts with a header:

```js
// ==LMPlugin==
// @id          my-plugin
// @name        My plugin
// @version     1.0.0
// @description What it does, in one sentence
// @author      Your name
// @minVersion  3.568
// @maxVersion  4
// @permissions reads chat, shows messages
// ==/LMPlugin==
```

- `@name` is required; `@id` (a-z, 0-9, `.`, `_`, `-`) defaults to the name in lower case; it names the
  plugin's saved settings.
- `@minVersion` / `@maxVersion` are Legend Mod versions (`window.OgVer`, e.g. `3.568`); outside them
  the plugin does not start and the panel says why.
- `@permissions` (comma separated) is shown to the player before the plugin runs for the first time
  (Load button, a URL typed in, the switch in the Plugins view, Install):
  `reads game state` (`game.read`), `reads chat` (`chat.read`), `sends chat` (`chat.send`),
  `changes settings` (`settings`), `network` (`network`), `shows messages` (`ui`),
  `stores data` (`storage`), `presses keys` (`controls`). Other words are shown as unknown permissions.
- Fields can also be written `name: value`. Unknown fields are ignored; every value is shown as plain text.
- A script without a header runs as before. A URL from another site than Legend Mod is confirmed
  before it runs the first time, with or without a header.

Permissions are a declaration for the player, not a sandbox: a plugin runs with full access to the page,
like a user script. Declare what your plugin really does.

At its top level a plugin can call `LMPlugins.ready(options)`:

| Option | What it does |
| --- | --- |
| `settings: [{ key, type, label, default, min, max }]` | settings the panel shows for it (`type`: `'text'`, `'number'` or `'checkbox'`, at most 20) |
| `onSettingsChange(values)` | called after the player saved them |
| `onDisable()` / `onEnable()` | called when the player turns it off / on again without a reload: remove / add your listeners there |

`ready()` returns `{ id, get(key), values() }` to read the saved settings (the defaults when it runs
outside a slot). Without `onDisable` a plugin that is turned off keeps running until the page
is reloaded.

## Lab

Experimental features get a switch in the User Scripts window, off until the player turns it on
(kept in its own storage `lmLab`, not exported; "Turn all experiments off" there resets them). An
experiment a plugin registers at its top level is shown under that plugin; the others are in the
window's "Experiments" group. Modules and plugins can add one:

```js
LMLab.register({
    id: 'myExperiment', name: 'My experiment', description: 'What it changes',
    onEnable: function () { /* turn it on */ },
    onDisable: function () { /* undo it */ }
});
```

`onEnable` also runs at start when the player left the switch on. A plugin's experiments follow the
plugin: when it is turned off, erased or loaded again, the ones that are on get their `onDisable` and
go (their switches are kept); turned on again without a reload they come back as their switches are,
and a new run of the plugin registers its own. `LMLab.set(id, on)`,
`LMLab.isEnabled(id)`, `LMLab.list()` and `LMLab.reset()` switch and read them from a script;
`LMLab.open()` opens the User Scripts window at the experiments.

User scripts and plugins run inside Legend Mod with full access to the page. Only load scripts from people you trust.

## Public window API

The `window` names that code outside Legend Mod uses (addons, the examples, this document, the mobile app, the
extension, the loaders), with their type as the type check declares it (`developers/types/public-api.d.ts` and the
domain files of `developers/types/`). Renaming or removing one of these names
breaks the scripts that use it.

<!-- public-window-api:begin -->
| Global | Type | Declared in (developers/types/) | Used by |
| --- | --- | --- | --- |
| `window.LM` | `LmModules` | config.d.ts, lm-globals.d.ts | extension, loaders |
| `window.LMDyingLight` | `LmDyingLight` | public-api.d.ts | docs, tests |
| `window.LMDyingLightDirector` | `LmDyingLightDirector` | public-api.d.ts | docs |
| `window.LMEvents` | `LmEvents` | modules.d.ts | docs, mobile, tests |
| `window.LMLab` | `LmLab` | public-api.d.ts | docs, tests |
| `window.LMPlugins` | `LmPlugins` | public-api.d.ts | docs, tests |
| `window.LMPractice` | `LmPractice` | public-api.d.ts | mobile, tests |
| `window.LM_IS_MOBILE` | `boolean` | public-api.d.ts | mobile, tests |
| `window.OgVer` | `number` | public-api.d.ts | docs, loaders, mobile |
| `window.Settings` | `LmSettingsTheme` | settings.d.ts | addons, mobile, tests |
| `window.WebSocket` | `{ new (url: string \| URL, protocols?: string \| string[] \| undefined): WebSocket; prototype: WebSocket; readonly CONNECTING: 0; readonly OPEN: 1; readonly CLOSING: 2; readonly CLOSED: 3; }` | lib.dom.d.ts (TypeScript), ws-client.d.ts | addons, examples |
| `window.__WS_send` | `(data: string \| ArrayBufferLike \| Blob \| ArrayBufferView) => void` | public-api.d.ts | addons |
| `window._lmBootStatus` | `LmBootStatus` | runtime-globals.d.ts | extension, loaders, tests |
| `window._lmEvReplayOn` | `boolean` | public-api.d.ts | mobile |
| `window._lmExtendedUiInitDone` | `boolean` | public-api.d.ts | loaders |
| `window._lmHudScaleLimit` | `(screenH?: number \| undefined) => number` | config.d.ts | mobile |
| `window._lmLaunchParamsLoaded` | `boolean` | public-api.d.ts | loaders |
| `window._lmLoader` | `LmLoader` | lm-globals.d.ts | loaders |
| `window._lmMobileFeedHeld` | `() => boolean` | public-api.d.ts | mobile |
| `window._lmMobileFeedStop` | `() => void` | public-api.d.ts | mobile |
| `window._lmMobileHost` | `LmMobileHost` | public-api.d.ts | mobile, tests |
| `window._lmPhoneVis` | `(on: boolean) => void` | public-api.d.ts | mobile |
| `window._lmReplayPaused` | `boolean` | public-api.d.ts | mobile |
| `window._lmStaticInitPending` | `boolean` | public-api.d.ts | extension, loaders |
| `window._lmWakeLock` | `WakeLockSentinel \| null` | public-api.d.ts | mobile |
| `window._lm_fitHC` | `() => void` | public-api.d.ts | mobile |
| `window.addBox` | `() => Spect \| null` | public-api.d.ts | docs, tests |
| `window.application` | `LmApplication` | config.d.ts, lm-globals.d.ts, render.d.ts | docs, mobile, tests |
| `window.autoPlay` | `boolean` | engine.d.ts | mobile |
| `window.decryptPacket` | `(data: Uint8Array) => Uint8Array` | public-api.d.ts | addons, examples; made by addons/packet-sniffer/AgarPacketSniffer/AgarPacketSniffer.user.js |
| `window.decryptionKey` | `number` | public-api.d.ts | addons, examples; made by addons/packet-sniffer/AgarPacketSniffer/AgarPacketSniffer.user.js |
| `window.drawRender` | `DrawRender` | render.d.ts | mobile, tests |
| `window.dyinglight1load` | `string \| null` | public-api.d.ts | docs |
| `window.encryptionKey` | `number` | public-api.d.ts | addons, examples; made by addons/packet-sniffer/AgarPacketSniffer/AgarPacketSniffer.user.js |
| `window.holdOffSpawn` | `boolean` | addons.d.ts | addons; made by addons/LMTiny.user.js |
| `window.iAgar` | `LmIAgarState` | addons.d.ts | addons; made by addons/LMTiny.user.js |
| `window.init` | `LmInit` | public-api.d.ts | extension, loaders |
| `window.isLegendExpress` | `() => string` | addons.d.ts | examples |
| `window.isMobile` | `boolean` | public-api.d.ts | addons |
| `window.key254` | `Uint8Array \| null` | public-api.d.ts | addons, examples; made by addons/packet-sniffer/AgarPacketSniffer/AgarPacketSniffer.user.js |
| `window.key255` | `Uint8Array \| null` | public-api.d.ts | addons, examples; made by addons/packet-sniffer/AgarPacketSniffer/AgarPacketSniffer.user.js |
| `window.keyDown` | `(this: string \| number \| null, code?: unknown) => void` | addons.d.ts | addons; made by addons/gamepad.user.js |
| `window.keyUp` | `(this: string \| number \| null, code?: unknown) => void` | addons.d.ts | addons; made by addons/gamepad.user.js |
| `window.legendmod` | `LmConnection` | config.d.ts, lm-globals.d.ts | addons, docs, mobile, tests |
| `window.lmActiveUnit` | `LmActiveUnitFn` | public-api.d.ts | mobile |
| `window.lmHudScale` | `() => number` | public-api.d.ts | mobile, tests |
| `window.lmIsEmulatedMouse` | `(e: MouseEvent) => boolean` | public-api.d.ts | mobile |
| `window.lmMbCanSteer` | `(p: LmConnection \| Spect \| null \| undefined) => boolean` | public-api.d.ts | mobile |
| `window.lmMbPendingUnit` | `() => Spect \| null` | public-api.d.ts | mobile |
| `window.lmMbPlayers` | `LmMbPlayers` | lm-globals.d.ts | docs, mobile |
| `window.lmMbSlotColor` | `(slot: number) => string` | public-api.d.ts | mobile |
| `window.lmMbStatus` | `(p: LmConnection \| Spect \| null \| undefined, written?: boolean \| undefined) => LmMbStatusName` | public-api.d.ts | mobile |
| `window.lmMbUnitValid` | `(sp: LmConnection \| Spect \| null \| undefined) => boolean` | public-api.d.ts | mobile |
| `window.lmMenuFit` | `LmMenuFit` | public-api.d.ts | mobile |
| `window.lmPlayerPoint` | `<T extends { x?: number; y?: number; mass?: number; }>(mainOnly: boolean, screen: boolean, out: T) => (T & LmPlayerPoint) \| null` | public-api.d.ts | mobile |
| `window.lmReplaySeek` | `(delta: number) => void` | public-api.d.ts | mobile |
| `window.lmReplayTogglePause` | `() => void` | public-api.d.ts | mobile |
| `window.lmT` | `(key: string, vars?: unknown) => string` | lm-globals.d.ts | mobile, tests |
| `window.messageone` | `string \| number` | public-api.d.ts | addons |
| `window.multiboxPlayerEnabled` | `number \| null` | lm-globals.d.ts | mobile, tests |
| `window.ogario` | `LmConnection` | public-api.d.ts | addons, examples, tests |
| `window.ogarioWS` | `LmOgarioWs \| null` | public-api.d.ts | addons, examples |
| `window.opendyinglight` | `(startup?: boolean \| undefined) => void` | public-api.d.ts | docs |
| `window.prevBg` | `string` | addons.d.ts | addons, examples; made by addons/LmAddonForDelta.user.js |
| `window.replayStart` | `string \| null` | lm-globals.d.ts | docs |
| `window.rotateKey` | `(key: number) => number` | public-api.d.ts | addons, examples; made by addons/packet-sniffer/AgarPacketSniffer/AgarPacketSniffer.user.js |
| `window.scver` | `string \| undefined` | public-api.d.ts | addons, examples; made by addons/compatibility/Neoprivate.js |
| `window.showstatsphp` | `() => void` | public-api.d.ts | loaders |
| `window.showstatsphp2` | `() => void` | public-api.d.ts | loaders |
| `window.spects` | `Spect[]` | spect.d.ts | mobile, tests |
| `window.stat` | `LibLmApi` | addons.d.ts | addons, examples; made by addons/compatibility/libLM.user.js |
| `window.stopdyinglight` | `() => void` | public-api.d.ts | docs |
| `window.toastr` | `LmToastr` | lm-globals.d.ts | mobile |
| `window.xorBuf` | `(data: Uint8Array, key: number) => Uint8Array` | public-api.d.ts | addons, examples; made by addons/packet-sniffer/AgarPacketSniffer/AgarPacketSniffer.user.js |
<!-- public-window-api:end -->
