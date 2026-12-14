// @ts-check
/* config-economy.js — GameConfiguration source initialization (_initGameConfigSections and its readiness hooks),
 * the leagues response bridge and predictedGhostCells.
 * Extracted from LMexpress/engine/ogario.v4.js (L18762-L21965); the party, challenge, product, boost,
 * potion, event and league evaluators moved to config-party.js, config-challenges.js,
 * config-products.js and config-events.js (#80 G7).
 */


/*
 * ─── EVENT-DRIVEN GAMECONFIGURATION INIT ───
 *
 * Replaces the old setTimeout(..., 5000) approach.
 *
 * LMGameConfigurationReady (Promise) and
 * lm-game-configuration-ready (CustomEvent) are both
 * emitted by ogario.v4.master.js when the JSON arrives.
 *
 * _initGameConfigSections() runs exactly once, regardless
 * of which signal fires first.
 */
var _gameConfigInitDone = false;
/* Config object the derived globals were last built from. Per object instead of a
 * one-shot flag, so a live config replaced later (a newer live version the Shop
 * follows) is applied too, and a failed init (e.g. a missing section) can be retried. */
window._lmGameConfigInitSource = window._lmGameConfigInitSource || null;

/** @param {LmGameConfiguration | null | undefined} gc */
function _initGameConfigSections(gc: LmGameConfiguration | null | undefined) {
    if (!gc || !gc.gameConfig) return;
    if (window._lmGameConfigInitSource === gc) return;
    /* a Shop catalog of another version or URL is the Shop's view: it never replaces the canonical live
     * LMAgarGameConfiguration or the globals derived from it (#253 A1-01, agar-actions.js) */
    if (typeof window._lmIsLiveGameConfiguration === 'function' && !window._lmIsLiveGameConfiguration(gc)) return;
    window._lmGameConfigInitSource = gc;
    try {
        _initGameConfigSectionsBody(gc);
        _gameConfigInitDone = true;
        window._lmGameConfigInitFailed = null;
    } catch (initErr) {
        window._lmGameConfigInitSource = null;
        window._lmGameConfigInitFailed = gc;
        console.warn('[LM] GameConfiguration init failed:', initErr);
    }
}

/** @param {LmGameConfiguration} gc */
function _initGameConfigSectionsBody(gc: LmGameConfiguration) {
    const sections: Record<string, unknown> = Object(gc.gameConfig);

    /* Set canonical references (never overwrite shop-owned GameConfiguration while shop load/view differs) */
    window.LMAgarGameConfiguration = gc;
    var _lmSh = window.LM && window.LM.shop;
    if (!_lmSh || typeof _lmSh._lmCanAdoptExternalGameConfig !== 'function' || _lmSh._lmCanAdoptExternalGameConfig(gc)) {
        window.GameConfiguration = gc;
    }

    /*
     * A newly loaded GameConfiguration invalidates every derived lookup.
     */
    window._agarConfigIndex = null;


    /* ── Equippable Skins ── */
    window.EquippableSkins =
        sections["Gameplay - Equippable Skins"];

    /* ── Spine Animations Map ── */
    window.SpineSkinMap = {};
    try {
        const spineAnims = sections["Visual - Prod. Spine Animations"];
        if (spineAnims) {
            const spineRows: Record<string, unknown> = Object(spineAnims);
            for (var s = 0; s < Number(spineRows['length']); s++) {
                const rawRow = spineRows[s];
                if (rawRow == null) throw new TypeError('Invalid spine animation row');
                const row: Record<string, unknown> = Object(rawRow);
                if (row['productId'] && row['spineFileName']) {
                    window.SpineSkinMap[String(row['productId'])] = row['spineFileName'];
                }
            }
        }
    } catch (e) {}


    /* ── Free Skins ── */
    window.FreskinsMap = [];
    const freeSkins = sections["Gameplay - Free Skins"];
    window.FreeSkins = freeSkins;
    if (freeSkins == null) throw new TypeError('GameConfiguration Free Skins section is missing');
    const freeRows: Record<string, unknown> = Object(freeSkins);
    for (var player = 0; player < Number(freeRows['length']); player++) {
        const rawRow = freeRows[player];
        if (rawRow == null) throw new TypeError('Invalid Free Skins row');
        const row: Record<string, unknown> = Object(rawRow);
        window.FreskinsMap[player] = row['id'];
    }

    /* ── Vanilla Skin URL Map (must run after FreeSkins + SpineSkinMap are ready) ── */
    _lmBuildVanillaSkinUrlMap();

    /*
     * ── Section globals (thin wrappers) ──
     *
     * PotionHelpConfig is read by modules/economy/potions-help;
     * the others are documented globals (agar-config README)
     * kept for backward compatibility.
     *
     * New code should use getAgarConfigSection() instead.
     */
    try {
        window.LeaguesTiersConfig =
            getAgarConfigSection(
                "Leagues - Tiers"
            );
        /* server JSON: potions-help uses it only when it has a length */
        window.PotionHelpConfig =
            getAgarConfigSection(
                "Visual - Potion Help"
            ) as LmAgarConfigRows | null;
        window.MysterySkinTypesConfig =
            getAgarConfigSection(
                "Mystery Skins - Types"
            );
        window.WalletSoftPurchasesConfig =
            getAgarConfigSection(
                "Wallet - Soft Purchases"
            );
    } catch (e) {
        console.warn(
            "[LM] Could not set config globals:",
            e
        );
    }

    /*
     * Build the canonical index once.
     *
     * Existing globals below/elsewhere are compatibility projections,
     * not independent configuration models.
     */
    var rebuiltAgarIndex =
        null;

    if (
        typeof window
            .rebuildAgarConfigIndex ===
            'function'
    ) {
        rebuiltAgarIndex =
            window
                .rebuildAgarConfigIndex();
    }


    if (
        rebuiltAgarIndex
    ) {
        /*
         * ─────────────────────────────────────────────────────────────
         * LEGACY SpineSkinMap
         * ─────────────────────────────────────────────────────────────
         *
         * Preserve its old productId -> filename contract for render/
         * skin URL consumers, but source it from the complete canonical
         * product/action index.
         */
        window.SpineSkinMap =
            Object.create(
                null
            );

        var indexedSpineFiles =
            rebuiltAgarIndex
                .spineFileByProductId ||
            {};

        for (
            var indexedSpineProductId
                in indexedSpineFiles
        ) {
            if (
                !Object.prototype
                    .hasOwnProperty
                    .call(
                        indexedSpineFiles,
                        indexedSpineProductId
                    )
            ) {
                continue;
            }

            window
                .SpineSkinMap[
                    indexedSpineProductId
                ] =
                indexedSpineFiles[
                    indexedSpineProductId
                ];
        }


        /*
         * ─────────────────────────────────────────────────────────────
         * LEGACY FreeSkins / FreskinsMap
         * ─────────────────────────────────────────────────────────────
         */
        window.FreeSkins =
            rebuiltAgarIndex
                .freeSkinRows
                .slice();

        window.FreskinsMap =
            [];

        /* window.FreeSkins: the rows just copied (read as such below; the global stays loosely typed
         * for its other readers) */
        for (
            var freeSkinProjectionIndex = 0;
            freeSkinProjectionIndex <
                (window
                    .FreeSkins as LmAgarConfigRows)
                    .length;
            freeSkinProjectionIndex++
        ) {
            var freeSkinProjectionRow =
                (window
                    .FreeSkins as LmAgarConfigRows)[
                        freeSkinProjectionIndex
                    ];

            if (
                freeSkinProjectionRow &&
                freeSkinProjectionRow['id'] !==
                    undefined &&
                freeSkinProjectionRow['id'] !==
                    null
            ) {
                window
                    .FreskinsMap[
                        freeSkinProjectionIndex
                    ] =
                    freeSkinProjectionRow['id'];
            }
        }
        _lmBuildVanillaSkinUrlMap();


        /*
         * Keep the old MysterySkinTypesConfig global, but make it another
         * compatibility view of the canonical index.
         */
        window.MysterySkinTypesConfig =
            rebuiltAgarIndex
                .mysterySkinTypeRows
                .slice();
    }


    /*
     * Consumers such as lm_extended_ui.js may have loaded before the JSON.
     * Wake them immediately rather than waiting for the 2.5s profile timer.
     */
    try {
        document.dispatchEvent(
            new CustomEvent(
                'lm-agar-config-index-ready',
                {
                    detail:
                        gc
                }
            )
        );
    } catch (
        configEventError
    ) {
    }

    var boostCount = 0;
    try {
        boostCount =
            window.getAgarBoostCatalog()
                .length;
    } catch (ignore) {}


    console.log(
        "[LM] GameConfiguration initialized (" +
        Object.keys(sections).length +
        " sections, " +
        boostCount +
        " boosts)"
    );
}

/* Hook 1: Promise-based (master.js) */
if (
    window.LMGameConfigurationReady &&
    typeof window.LMGameConfigurationReady
        .then === 'function'
) {
    window.LMGameConfigurationReady.then(
        _initGameConfigSections
    );
}

/* Hook 2: CustomEvent fallback */
window.addEventListener(
    'lm-game-configuration-ready',
    /* master-config.js dispatches it as a CustomEvent */
    function (e) {
        _initGameConfigSections(
            /** @type {CustomEvent} */ ((e) as CustomEvent).detail
        );
    }
);

/* Hook 3: If already loaded by the time this runs */
if (
    !_gameConfigInitDone &&
    window.LMGameConfiguration &&
    window.LMGameConfiguration.gameConfig
) {
    _initGameConfigSections(
        window.LMGameConfiguration
    );
}

function userLeaguesInfoResponse() {
    // Bridge between the raw-byte RecordPlayers parser (case 131 in onMobileData)
    // and the UI event listener in lm_extended_ui.js
    try {
        var players = window.RecordPlayers || [];
        // Clean up: RecordPlayers is 1-indexed from the parser, filter out empty/null slots
        var entries = [];
        for (var i = 0; i < players.length; i++) {
            if (players[i] && (players[i].id || players[i].uid)) {
                entries.push({
                    displayName: String(players[i].id || players[i].uid || ('Player ' + (entries.length + 1))),
                    uid: players[i].uid || '',
                    level: players[i].level ? parseInt(String(players[i].level), 10) || 1 : 1,
                    country: String(players[i].country || 'us').toLowerCase().replace(/[^a-z]/g, ''),
                    icon: players[i].icon || 'https://www.legendmod.ml/LMexpress/assets/icons/profilepic_guest.png',
                    socialid: players[i]['socialid'] || '',
                    rank: entries.length + 1,
                    score: players[i].score || players[i].winnings || 0
                });
            }
        }

        var isLastWeek = (window._leaguesRequestType === 2);
        var detail = {
            leagueEntries: entries,
            isLastWeek: isLastWeek
        };

        // Do not let a late legacy bridge update overwrite or rerender over official data.
        var expectedOfficialRequestType = isLastWeek ? 2 : 1;
        var existingStoredResponse = isLastWeek
            ? window.lastWeekLeaguesResponse
            : window.lastLeaguesResponse;
        if (
            existingStoredResponse &&
            Number(existingStoredResponse.leagueRequestType) === expectedOfficialRequestType
        ) {
            return;
        }
        // Store for later use
        if (isLastWeek) {
            window.lastWeekLeaguesResponse = detail;
        } else {
            window.lmIdentitySet({ lastLeaguesResponse: detail }, 'legacy-leagues');
            window.currentLeaguesResponse = detail;
        }

        console.log('[LM] Leagues data dispatched (' + entries.length + ' entries, isLastWeek=' + isLastWeek + ')');
        document.dispatchEvent(new CustomEvent('leaguesInfoUpdate', { detail: detail }));
    } catch (e) {
        console.warn('[LM] userLeaguesInfoResponse error:', e);
    }
}
window.predictedGhostCells = [];
//set values outside ogario
window._lmCore_config_economy = true;
