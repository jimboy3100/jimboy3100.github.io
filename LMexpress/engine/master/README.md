# Master API and login

The agar.io master client (`window.master`: client and protocol versions, regions, game modes,
`findServer`, parties, the server token) and the social login (Facebook, Google, Discord) of the main
player. Layers and load order: [ARCHITECTURE.md](../../../ARCHITECTURE.md).

## Owner

Each file is a TypeScript source (`.ts`, registered in `developers/typescript.sources.json`) built to
the committed classic `.js` that the pages load.

| File | Owns |
| --- | --- |
| `master-config.js` | the configuration endpoints (`window.LM_CONFIG_CDN`, `LM_CUSTOM_SKINS_CDN`, `LM_STORED_AGARVERSION`, `LM_CDN_BASE`, `LM_CONFIG_URL`), `window.EnvConfig` (read from `localStorage`, refreshed from the agar.io index), the agar.io request headers `window.LMagarioheaders`, the game configuration loader (`window.LMGameConfiguration`, the promise `window.LMGameConfigurationReady`: the GameConfiguration file of the configuration CDN, with `LM_CONFIG_URL()` as its fallback), the `[Master]` toast helpers and the profile name; sets `window._lmMaster_config` |
| `master-client.js` | `window.master`: versions (`setClientVersion`, `setProtocolVersion`), regions (`setRegion`, `setRegionCopies`, `getRegionCode`, `checkRegion`), the server token (`setServerToken`), game modes (`setGameMode`, `applyGameMode`), `findServer` and `connect` / `reconnect` with their generations (`connectionGeneration`, `authGeneration`), parties (`createParty`, `joinParty`, `checkPartyHash`), reCAPTCHA (`recaptchaRequested`, `sendRecaptchaResponse`), the login calls (`doLoginWithFB`, `doLoginWithGPlus`, `refreshSocialToken`, `login`, `logout`) and `init`; sets `window._lmMaster_client` |
| `master-oauth.js` | the Facebook SDK (`window.fbAsyncInit`, `facebookLogin`, `facebookRelogin`) and Google Identity Services / GAPI (`window.gapiAsyncInit`, `_lmGisRefresh`, `_lmGisReset`), the saved-login restore of a returning player (`earlyRestore`), `window.logout`; sets `window._lmMaster_oauth` and `window._lmMasterBootReady` |

Outside this folder, in `LMexpress/engine/`:

- `../ogario.v4.master.regionobj.js`: `regionobj`, the country code to region table that
  `master-client.js` reads (a `var`, so a second load assigns the same table again);
- `../ogario.v4.master.js`: the compatibility bootloader of the old single-file URL. Its `MODULES` list
  names the three files above in order.

## Load order

`play.html` and `LMexpress/LMexpress.html` load `../ogario.v4.master.regionobj.js`,
`master-config.js`, `master-client.js`, `master-oauth.js`, then `../ogario.v4.master.js`, after the
translations and before the engine core. `thelegendmodproject()` (`core/boot/core-init.js`) calls
`master.init()` as its own boot step.

## Invariants

- Each file runs only after the one before it registered: `master-client.js` needs
  `window._lmMaster_config === true` and no failed required module (`LM.boot.requiredFailed`);
  `master-oauth.js` needs the config and client flags and no page boot failure (`LM.boot`, or
  `window._lmBootStatus` failed or stalled).
- `ogario.v4.master.js` is a no-op when the three flags are set (the static pages). A page that loads
  only the bootloader gets the missing end of the list from the bootloader's own folder (its `?v=`
  kept), in order (`async = false`). It loads nothing and marks the page boot failed when a later
  file registered before an earlier one or a page tag already requested a missing file; a file that
  fails to load or register marks it failed too (`LM.boot.requiredFailed` = `master/<file>`). When the
  modules are ready, or the page failed, it starts `thelegendmodproject()` if
  `../ogario.v4.static.js` ran first (`window._lmStaticInitPending`).
- The region and the server token have one owner (STATE-8, the "Region and server token" row of the
  State ownership table in ARCHITECTURE.md): only `master.setRegion` (saves and reconnects) and
  `master.setRegionCopies` write the region copies (`window.region`, `master.region`, `#region`,
  `application.region`); `master.setServerToken` fills `#server-token`.
- A reply of an older connection or login is dropped: `findServer` and the region refresh compare
  `master.connectionGeneration`, the social token refresh and the reconnect after a drop
  `master.authGeneration`.
- A login token the realm refused (server disconnect reason 11) is never sent again: `onDisconnect`
  drops it and refreshes it silently once (`_lmRealmRefresh`), one reconnect with the fresh token;
  refused again, or no fresh token, the full logout quietly (`window.logout({ lmIntended, lmQuiet })`)
  and one guest reconnect with one toast (`_lmRealmGuest`). A guest refusal gets one recovery arena, then
  a stop with one toast (`_lmRealmStop`). Every Join the player makes (Play, Spectate, region / mode,
  server list, token or address, the Reconnect button) starts a new episode (`_lmResetRealmRecovery`).
  A multibox unit's refusal stays the unit's (`spect.js` `_lm102`).
- The social profile used for the optional Player Monitor name report is never restored from
  `localStorage`; its token is checked in memory only.
- A multibox unit's login popup belongs to the unit that asked for it (`spect/mb-login.js`,
  [Spect README](../spect/README.md)); the main player's login is this folder's.
- The URLs of these files and of the bootloader are public (play.html, LMexpress.html, older installed
  copies): moving one is a dependency migration ([developers/REPOSITORY.md](../../../developers/REPOSITORY.md)).

## Entry points

`window.master` (`init`, `findServer`, `connect`, `reconnect`, `setRegion`, `setRegionCopies`,
`setServerToken`, `setGameMode`, `createParty`, `joinParty`, `login`, `logout`, `refreshSocialToken`),
`window.LMGameConfigurationReady`, `window.EnvConfig`, `window.LM_CONFIG_URL()`, `window.facebookLogin`,
`window.logout`, `window._lmMasterBootReady`.

## Verification

Edit the `.ts`, then `node developers/tools/build-typescript.js --write` and `--check`. Tests read
the three files as one text, `readSource('ogario/ogario.v4.master.js')`
(`developers/tests/lib/source-paths.js` `readMasterBundle`, from the bootloader's `MODULES` list).
`node developers/tests/<name>.js`: `reconnect.js` (connection drops, `findServer`, regions and the
server token, the saved login), `loader-contract.js` (the page order, the bootloader's suffix loading
and failure handling), `chatunnamed.js`. `node developers/tools/verify.js world` plans the world
feature, which covers `LMexpress/engine/master/**`.
