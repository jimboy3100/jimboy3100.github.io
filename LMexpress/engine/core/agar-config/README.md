# Agar.io configuration, identity and account actions

The official agar.io GameConfiguration (wallet, products, boosts, potions, rewards, achievements,
challenges, events, party, subscriptions, VIP, leagues, visual and gameplay values) read into lookups, the
account identity and the login state machine, and the account actions sent to the server. The economy,
shop, leagues and profile windows (`LMexpress/modules/`) show what these files read; the GameConfiguration
itself is downloaded by `../../master/master-config.js`. Overview: [ARCHITECTURE.md](../../../../ARCHITECTURE.md).

The sources are the `.ts` files of this folder; a `.js` name here means its `.ts` source (AGENTS.md). They
load as classic core scripts, in this order in `play.html`, `LMexpress/LMexpress.html` and the
`lm-core-modules` list of `LMexpress/engine/ogario.v4.ts` (other core scripts sit between some of them):
`LMexpress/engine/core/agar-config/agar-identity.js`, `LMexpress/engine/core/agar-config/agar-auth.js`,
`LMexpress/engine/core/agar-config/agar-actions.js`, `LMexpress/engine/core/agar-config/config-index.js`,
`LMexpress/engine/core/agar-config/config-values.js`, `LMexpress/engine/core/agar-config/config-catalog.js`,
`LMexpress/engine/core/agar-config/config-evaluators.js`, `LMexpress/engine/core/agar-config/config-party.js`,
`LMexpress/engine/core/agar-config/config-challenges.js`,
`LMexpress/engine/core/agar-config/config-products.js`, `LMexpress/engine/core/agar-config/config-events.js`,
`LMexpress/engine/core/agar-config/config-economy.js`.

## Owner

- `agar-identity.js`: the official account identity. `window.loggedIn` and `window.agarioUID` (with
  `agarioEncodedUID`) are written here, captured from the official client's login events and user
  object; `checkUserLoggedIn`, `checkUserUID`, `_lmNormalizeOfficialUID` (the one id normalizer) and
  `_lmRefreshIdentityUI` read and show them; the skin storage
  `window.LMSkinStorage`; the one JSON reader of `localStorage` (`readLocalStorageJSON`).
- `agar-auth.js`: website login (Google Identity Services, Facebook, Discord) for Expanding Land and the
  site: the login attempt state `window._lwAuth` (`_lwBeginLogin`, `_lwTryConsume`, `_lwCancelAuthAsync`,
  `_lwResetAuthState`), the opcode-102 login token (`_lw_sendLogin102`, gated by `_lw_authServerGate`),
  `gplusRelogin`, the account reset on logout or a change of account domain
  (`_clearAccountDomainRuntime`), the stored leagues responses and request tokens.
- `agar-actions.js`: the account actions: potions (`openPotion`, `brewPotion`, `autoRandomPotionDigger`),
  quests and daily challenges (`activateQuest`, `claimDailyChallenge`), gifts (`sendGifts`, `claimGifts`),
  soft purchases (`softPurchase` and the pending list `_lmPendingSoftPurchases`), skin change and upload
  (`changeSkin`, `_lmSkinUploadState`), boosts (`buyConfiguredBoost`, `useConfiguredBoost`); the in-page
  bots' state and packets (`window.gameBots`, `window.userBots`, `window.connectionBots`,
  `window.buffers`); the section accessor `getAgarConfigSection(name)` and `getAgarXpEntry(level)`.
- `config-index.js`: the GameConfiguration index. `rebuildAgarConfigIndex()` makes the empty index
  (`INDEX_FIELDS`) and runs one builder per section (`SECTION_BUILDERS`, from `sectionTable()`);
  `getAgarConfigIndex()` returns it, rebuilt once per GameConfiguration object.
- `config-values.js`: value parsing (`isAgarUnavailableConfigValue`, `parseAgarConfigBoolean`, league and
  RGBA colours) and the visual, minimap, gameplay, user, control, Battle Royale, league and comm settings
  (`getAgarGameplaySetting`, `getAgarGameplayCapabilities`, `canAgarConfigShootMass`, ...).
- `config-catalog.js`: the wallet and visual product catalog, balance records, the live product balance
  and bundle conditions (`getAgarProductInfo`, `getAgarProductCatalog`, `getAgarLiveProductBalance`,
  `evaluateAgarBundleConditions`).
- `config-evaluators.js`: rush boosts, subscriptions and VIP (`getAgarRushBoostInfo`, `buyAgarRushBoost`,
  `getAgarSubscription`, `buyAgarSubscription`, `getAgarVipStatus`, `refreshAgarVipStatus`) and the VIP
  runtime listeners.
- `config-party.js`: Party mode settings, token normalization, invite and direct links and the join
  (`getAgarPartySetting`, `normalizeAgarPartyToken`, `buildAgarPartyInviteUrl`, `joinAgarPartyToken`).
- `config-challenges.js`: achievements, challenge evaluation (`evaluateAgarChallenges`) and the Battle
  Royale kill reasons.
- `config-products.js`: soft purchase prices, rewards and bundles, boosts, potions and the product and
  reward formatting (`getAgarSoftPurchaseInfo`, `getAgarBoostInfo`, `getAgarPotionInfo`,
  `buyAgarPremiumPotion`, `formatAgarProduct`, `formatAgarReward`).
- `config-events.js`: timed events, visual quests and the config-driven league tier
  (`getAgarTimedEventInfo`, `getAgarVisualQuest`, `getAgarLeagueTierFromLevel`).
- `config-economy.js`: the GameConfiguration init (`_initGameConfigSections`): `window.LMAgarGameConfiguration`,
  `window.GameConfiguration` and the derived globals (`EquippableSkins`, `FreeSkins`, `LeaguesTiersConfig`,
  `WalletSoftPurchasesConfig` and the others); the leagues response bridge (`userLeaguesInfoResponse`) and
  `predictedGhostCells`.

## Responsibilities

- Read the official GameConfiguration once per configuration object and answer every lookup from it:
  prices, products, rewards, boosts, potions, challenges, events, party, subscriptions, VIP, leagues,
  visual and gameplay values.
- Keep the account identity and the login attempt of this tab, and reset the account state on logout or a
  change of account domain.
- Send the account actions of the menus and windows to the server, one owner per action.

## Invariants

- The configuration is read, never written: nothing here creates, claims or credits a reward, changes
  league prizes (the official league API decides) or overrides server physics. Every index map has a null
  prototype and keeps the whole source row, so a later configuration may add fields without a migration.
  The index equals the one the single function before the split built (`economypanel.js`,
  `developers/tests/fixtures/diff-configindex.json`).
- One init per configuration object. `../../master/master-config.js` resolves
  `window.LMGameConfigurationReady` and sends `lm-game-configuration-ready`; `_initGameConfigSections`
  listens to both and also runs when the
  configuration is already there, and does the work once per object (`_lmGameConfigInitSource`). A new
  object drops the index (`_agarConfigIndex`); a failed init is retried only by those signals or a new
  object (`_lmGameConfigInitFailed`), not by every lookup. `window.GameConfiguration` is not replaced
  while the shop shows another version (`LM.shop._lmCanAdoptExternalGameConfig`,
  `LMexpress/modules/shop/shop-config-validation.ts`).
- Sections are looked up in `window.GameConfiguration`, then `LMAgarGameConfiguration`, then
  `LMGameConfiguration` (`getAgarConfigSection`). Only the literal value `"undefined"` means missing;
  `"na"` is a real configured value in several sections.
- `window.loggedIn` and `window.agarioUID` are written by `agar-identity.js` only (boundaries rules
  `state-loggedIn` and `state-agarioUID`; the writes left in `agar-auth.js` and other files are counted
  debts that only go down). The account ids (`agarioUID`, `agarioEncodedUID`) are never stored in
  `localStorage`: they come from the live login and the server's answers. A `localStorage` read that the
  browser refuses is not taken as missing data, so it deletes nothing.
- One login attempt at a time per tab: every login click starts a fresh `_lwAuth` attempt, and each
  asynchronous callback checks the attempt id, provider, state, the done flag, the tab id and its age. Only
  the server's confirmation (its protobuf login message, `LM._lmProtoLogin` in `../world/proto-account.js`)
  shows the login as done. The login token goes only to an Expanding Land host (`_lw_authServerGate`,
  `legendmod._lmElTokenHost`); the Discord result must carry the state's nonce (`origins.js`).
- One owner per action: a boost is used through `useConfiguredBoost` (it refuses a second activation while
  the first waits for the server; `helperowners.js`), a soft purchase is registered before it is sent and
  taken off the pending list when the server answers (`../world/proto-skins.js`) or the send fails, and
  the potion digger runs once at a time.
- No new DOM or toast use and no new read of feature-module globals here: the existing ones are counted
  debts in `developers/tests/fixtures/boundaries.json` that only go down. Their call edges to
  other folders are in `developers/tests/fixtures/coupling-baseline.json` (`coupling.js`); a new edge
  fails.
- A core script is added or moved in `play.html`, `LMexpress/LMexpress.html` and the `lm-core-modules`
  list together; `node developers/loader/build.js --core` writes the required-core list of
  `../loader/feature-loaders.js` from it.

## Entry points

`getAgarConfigIndex()`, `rebuildAgarConfigIndex()`, `getAgarConfigSection(name)`,
`getAgarProductInfo(id)`, `getAgarSoftPurchaseInfo(purchaseId)`, `getAgarBoostInfo(productId)`,
`getAgarPotionInfo(potionId, slot, secondsRemaining)`, `getAgarTimedEventInfo(eventId, secondsRemaining)`,
`evaluateAgarChallenges(stats, context)`, `getAgarGameplaySetting(key, mode)`, `getAgarVipStatus()`,
`getAgarSubscription(type)`, `joinAgarPartyToken(token, onSuccess, onError)`,
`softPurchase(purchaseId, context)`, `useConfiguredBoost(productId, opts)`, `checkUserLoggedIn()`,
`_lwBeginLogin(provider, relogin)`, `_clearAccountDomainRuntime(previousDomain)`, `LMSkinStorage`. Each
file sets a `window._lmCore_*` flag that the compatibility loader waits for.

## Verification

`node developers/tests/<name>.js`: `economypanel.js` (the index against its fixture), `shopentry.js` (a late
GameConfiguration init or `getAgarConfigIndex()` call), `leagues.js` (`_clearAccountDomainRuntime`),
`reconnect.js` (`_lwBeginLogin`, `_lw_authServerGate`), `origins.js` (the Discord nonce), `nativeproto.js`
(`_lmNormalizeOfficialUID` and the login paths), `importlive.js` and `settings.js` (`readLocalStorageJSON`),
`helperowners.js` (the boost owner, the escaping of the party and product toasts), `libguard.js` (the
account actions script runs to its end without protobuf or TweenMax), `boundaries.js`, `coupling.js`, `loadorder.js`, `loader-contract.js`; `node developers/tools/verify.js world` runs the
world set, which `developers/tests/fixtures/features.json` gives this folder.
