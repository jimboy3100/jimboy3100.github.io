// @ts-check
/* config-index.js — Official GameConfiguration index builder.
 * Extracted from LMexpress/engine/ogario.v4.js (L11765-L14879).
 */
/** @typedef {Record<string, unknown>} ConfigRow a GameConfiguration row as the server sent it (fields read defensively) */
window.rebuildAgarConfigIndex = function () {
    if (
        typeof window.getAgarConfigSection !==
        'function'
    ) {
        return null;
    }

    var index = {
        /*
         * ═══════════════════════════════════════════════════════════════
         * WALLET / ECONOMY
         * ═══════════════════════════════════════════════════════════════
         */
        softPurchaseById:
            Object.create(null),

        bonusRewardById:
            Object.create(null),

        bundleProductsById:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * GENERIC WALLET / VISUAL PRODUCTS
         * ═══════════════════════════════════════════════════════════════
         *
         * Wallet - Products
         *
         *      id
         *      type
         *      visual
         *      localizedName
         *      productFamily
         *
         * Visual - Products
         *
         *      productId
         *      visualSource
         *      imageType
         *
         * IMPORTANT:
         *
         * Wallet - Products is keyed by `id`, NOT `productId`.
         */
        walletProductById:
            Object.create(null),

        visualProductById:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * SKIN SHOP / GAMEPLAY SKINS
         * ═══════════════════════════════════════════════════════════════
         *
         * Shop - Skins
         *
         *      productIdToQuantify
         *
         * Gameplay - Equippable Skins
         *
         *      productId
         */
        shopSkinByProductId:
            Object.create(null),

        gameplaySkinByProductId:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * SKIN GROUPS
         * ═══════════════════════════════════════════════════════════════
         *
         * Shop - Skin Groups:
         *
         *      productIdForGrouping
         *      productIdSkinFrom
         *      productIdSkinTo
         *
         * Keep the complete list because progressive skin membership
         * may be represented by an inclusive _level_N range.
         */
        shopSkinGroups:
            /** @type {ConfigRow[]} */ ([]),

        shopSkinGroupsByGroupingId:
            Object.create(null),

        shopSkinGroupsByEndpointProductId:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * SKIN SHOP TABS
         * ═══════════════════════════════════════════════════════════════
         *
         * Visual - Shop Skins Tabs:
         *
         *      tabDescription
         *      tabName
         *      tabOrder
         *
         * Visual - Tabs Associations:
         *
         *      skinType
         *      tabDescription
         *
         * One skinType may appear in more than one tab.
         */
        skinTabs:
            /** @type {ConfigRow[]} */ ([]),

        skinTabByDescription:
            Object.create(null),

        skinTabAssociationsBySkinType:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * BUNDLE CONDITIONS
         * ═══════════════════════════════════════════════════════════════
         *
         * Wallet - Product Bundles Cond.:
         *
         *      bundleId
         *      productId
         *      quantity
         *
         * Multiple requirements can belong to one bundle.
         */
        bundleConditionsByBundleId:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * CUSTOM SKIN EDITOR SETTINGS
         * ═══════════════════════════════════════════════════════════════
         *
         * Default Settings - Custom Skins:
         *
         *      key
         *      value
         *
         * Values may be primitive OR experiment descriptors.
         * Do not collapse experiment objects into arbitrary branches.
         */
        customSkinSettingByKey:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * SKIN EDITOR PALETTE
         * ═══════════════════════════════════════════════════════════════
         *
         * Visual - Skin Editor Colors:
         *
         *      colorPositionId
         *
         *      rCell
         *      gCell
         *      bCell
         *
         *      rBorder
         *      gBorder
         *      bBorder
         */
        skinEditorColors:
            /** @type {ConfigRow[]} */ ([]),

        skinEditorColorByPositionId:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * VISUAL - LEAGUES
         * ═══════════════════════════════════════════════════════════════
         *
         * Do NOT confuse this with:
         *
         *      Leagues - Tiers
         *
         * Leagues - Tiers:
         *      player-level range / spread / top-size rules.
         *
         * Visual - Leagues:
         *      icon / localeTag / configured outline color / tiered flag.
         *
         * Weekly prize state remains authoritative from the official
         * league API. Nothing in this index modifies league prizes.
         */
        visualLeagueRows:
            /** @type {ConfigRow[]} */ ([]),

        visualLeagueByName:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * VISUAL - MINIMAP
         * ═══════════════════════════════════════════════════════════════
         */
        visualMinimapSettingByKey:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * VISUAL - REWARD POP-UPS
         * ═══════════════════════════════════════════════════════════════
         *
         * These are presentation templates.
         *
         * They are NOT Wallet - Bonus Rewards and they do not create,
         * claim or credit any reward.
         */
        rewardPopupByKey:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * VISUAL - POPUP PRIORITIES
         * ═══════════════════════════════════════════════════════════════
         *
         * popupId alone is NOT unique.
         *
         * The same popup may have a different priority in a different
         * stateId, therefore keep:
         *
         *      state + popup composite index
         *      popup -> rows
         *      state -> rows
         */
        popupPriorityRows:
            /** @type {ConfigRow[]} */ ([]),

        popupPriorityByCompositeKey:
            Object.create(null),

        popupPrioritiesByPopupId:
            Object.create(null),

        popupPrioritiesByStateId:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * VISUAL - HELP SETTINGS
         * ═══════════════════════════════════════════════════════════════
         */
        helpSettingByKey:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * VISUAL - PRODUCT SPINE ANIMATIONS
         * ═══════════════════════════════════════════════════════════════
         *
         * Preserve ALL of:
         *
         *      productId
         *      action
         *      spineAnimationName
         *      spineFileName
         *
         * The old SpineSkinMap remains only a compatibility projection.
         */
        spineAnimationsByProductId:
            Object.create(null),

        spineAnimationByProductAndAction:
            Object.create(null),

        spineFileByProductId:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * DEFAULT SETTINGS - GAMEPLAY
         * ═══════════════════════════════════════════════════════════════
         *
         * One row per key, with mode-specific columns:
         *
         *      free_for_all
         *      party
         *      battle_royale
         *      rush_mode
         *      teams
         *      team_rush
         *      experimental
         *
         * These are configuration metadata / client prediction defaults.
         *
         * NEVER use these to override authoritative server physics.
         */
        gameplaySettingByKey:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * DEFAULT SETTINGS - USER
         * ═══════════════════════════════════════════════════════════════
         */
        userSettingByKey:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * DEFAULT SETTINGS - CONTROLS
         * ═══════════════════════════════════════════════════════════════
         */
        controlSettingByKey:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * DEFAULT SETTINGS - CELL COLOR
         * ═══════════════════════════════════════════════════════════════
         *
         * The JSON exposes packed numeric "origin" values.
         *
         * Keep their raw numeric representation. Do NOT invent an
         * RGBA endian interpretation here.
         */
        cellColorRows:
            /** @type {ConfigRow[]} */ ([]),


        /*
         * ═══════════════════════════════════════════════════════════════
         * DEFAULT SETTINGS - BATTLE R.
         * ═══════════════════════════════════════════════════════════════
         */
        battleRoyaleSettingByKey:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * DEFAULT SETTINGS - LEAGUES
         * ═══════════════════════════════════════════════════════════════
         */
        leagueSettingByKey:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * DEFAULT SETTINGS - COMM.
         * ═══════════════════════════════════════════════════════════════
         *
         * Native UDP settings stay metadata only in the browser client.
         * LM does NOT turn WebSocket transport into fake UDP.
         */
        commSettingByKey:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * GAMEPLAY - FREE SKINS
         * ═══════════════════════════════════════════════════════════════
         *
         * FreskinsMap remains the legacy projection.
         */
        freeSkinRows:
            /** @type {ConfigRow[]} */ ([]),

        freeSkinById:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * MYSTERY SKINS - TYPES
         * ═══════════════════════════════════════════════════════════════
         *
         * Actual schema:
         *
         *      productIdForGrouping
         *      type
         *
         * A type contains many grouping product ids.
         */
        mysterySkinTypeRows:
            /** @type {ConfigRow[]} */ ([]),

        mysterySkinTypeByGroupingProductId:
            Object.create(null),

        mysterySkinRowsByType:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * NORMAL GAMEPLAY BOOSTS
         * ═══════════════════════════════════════════════════════════════
         */
        gameplayBoostByProductId:
            Object.create(null),

        shopBoostByProductId:
            Object.create(null),

        /*
         * Shop - Boost Categories:
         *
         *      shopId
         *      position
         *      title
         *      description
         *      image
         *      spritesheet
         *
         * Keyed by shopId → array of rows sorted by position.
         */
        boostCategoryByShopId:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * RUSH BOOSTS
         * ═══════════════════════════════════════════════════════════════
         *
         * Gameplay - Rush Boosts
         *      productId -> addition
         *
         * Shop - Rush Boosts
         *      productIdToQuantify -> purchaseId / position
         */
        rushGameplayByProductId:
            Object.create(null),

        rushShopByProductId:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * POTIONS / TIMED PRICES / EVENTS
         * ═══════════════════════════════════════════════════════════════
         */
        potionTimerByProductId:
            Object.create(null),

        potionPurchaseByKey:
            Object.create(null),


        /*
         * Premium Potion Shop:
         *
         * Potions - Types
         * Shop - Potions
         * Visual - Potion Help
         */
        potionTypeByProductId:
            Object.create(null),

        shopPotionByProductId:
            Object.create(null),

        visualPotionHelpByProductId:
            Object.create(null),


        timeVariablePriceByPurchaseId:
            Object.create(null),

        timeVariablePriceByEventId:
            Object.create(null),

        timedEventById:
            Object.create(null),


        /*
         * Wallet - Amount Variable Prices:
         *
         *      actionCounter
         *      from / to
         *      purchaseId
         *      referencePurchaseId
         *
         * Keyed by referencePurchaseId → array of rules.
         */
        amountVariablePricesByRef:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * QUESTS
         * ═══════════════════════════════════════════════════════════════
         */
        visualQuestByType:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * SUBSCRIPTIONS / VIP
         * ═══════════════════════════════════════════════════════════════
         *
         * subscriptionByType:
         *
         *      vip_weekly -> Subscriptions row
         *
         * subscriptionRuleById:
         *
         *      rewardPopupsColorTheme -> visual-rule row
         */
        subscriptionByType:
            Object.create(null),

        subscriptionRuleById:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * PARTY MODE
         * ═══════════════════════════════════════════════════════════════
         *
         * key -> complete Default Settings - Party Mode row
         */
        partySettingByKey:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * ACHIEVEMENTS
         * ═══════════════════════════════════════════════════════════════
         *
         * IMPORTANT:
         *
         * One achievement type has MULTIPLE thresholds.
         *
         * Example:
         *
         * normal_cells_eaten
         *      goal 1
         *      goal 10
         *      goal 50
         *
         * Therefore:
         *
         *      type -> ARRAY
         */
        achievementsByType:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * BATTLE ROYALE KILL REASONS
         * ═══════════════════════════════════════════════════════════════
         *
         * One reason maps to multiple possible localized message tags.
         *
         * Therefore:
         *
         *      reason -> ARRAY
         */
        battleRoyaleKillReasonsByReason:
            Object.create(null),


        /*
         * ═══════════════════════════════════════════════════════════════
         * LEAGUES
         * ═══════════════════════════════════════════════════════════════
         *
         * Array because tier ranges are naturally ordered records rather
         * than a product-id dictionary.
         */
        leagueTiers:
            /** @type {ConfigRow[]} */ ([]),


        /*
         * ═══════════════════════════════════════════════════════════════
         * LOCALIZATION
         * ═══════════════════════════════════════════════════════════════
         *
         * Localization - Overrides:
         *
         *      origin   → original localization key
         *      override → replacement localization key
         *
         * Keyed by origin → override string.
         */
        localizationOverrideByOrigin:
            Object.create(null)
    };


    /** @param {string} name */
    function rows(name) {
        var value =
            window.getAgarConfigSection(
                name
            );

        return Array.isArray(value)
            ? value
            : [];
    }


    var list;
    var i;
    var row;


    /*
     * ─────────────────────────────────────────────────────────────
     * Wallet - Soft Purchases
     * ─────────────────────────────────────────────────────────────
     *
     * id
     * currencyAmount
     * currencyProductId
     */
    list =
        rows(
            'Wallet - Soft Purchases'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row = list[i];

        if (
            row &&
            row.id
        ) {
            index
                .softPurchaseById[
                    row.id
                ] = row;
        }
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Wallet - Amount Variable Prices
     * ─────────────────────────────────────────────────────────────
     *
     * actionCounter
     * from / to
     * purchaseId
     * referencePurchaseId
     */
    list =
        rows(
            'Wallet - Amount Variable Prices'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row = list[i];

        if (
            row &&
            row.referencePurchaseId
        ) {
            var refKey =
                String(
                    row.referencePurchaseId
                );

            if (
                !index
                    .amountVariablePricesByRef[
                        refKey
                    ]
            ) {
                index
                    .amountVariablePricesByRef[
                        refKey
                    ] = [];
            }

            index
                .amountVariablePricesByRef[
                    refKey
                ]
                .push(row);
        }
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Gameplay - Boosts
     * ─────────────────────────────────────────────────────────────
     *
     * productId
     * type
     * multiplier
     * durationMins
     */
    list =
        rows(
            'Gameplay - Boosts'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row = list[i];

        if (
            row &&
            row.productId
        ) {
            index
                .gameplayBoostByProductId[
                    row.productId
                ] = row;
        }
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Shop - Boost Items
     * ─────────────────────────────────────────────────────────────
     *
     * productIdToQuantify
     * purchaseId
     * bestDealSticker
     */
    list =
        rows(
            'Shop - Boost Items'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row = list[i];

        if (
            row &&
            row.productIdToQuantify
        ) {
            index
                .shopBoostByProductId[
                    row
                        .productIdToQuantify
                ] = row;
        }
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Shop - Boost Categories
     * ─────────────────────────────────────────────────────────────
     *
     * shopId       xp_boost / mass_boost
     * position     1 = 2x, 2 = 3x
     * title        localization key
     * description  localization key
     * image        spritesheet asset name
     * spritesheet  e.g. "menusShopUI"
     */
    list =
        rows(
            'Shop - Boost Categories'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row = list[i];

        if (
            row &&
            row.shopId
        ) {
            var shopKey =
                String(
                    row.shopId
                );

            if (
                !index
                    .boostCategoryByShopId[
                        shopKey
                    ]
            ) {
                index
                    .boostCategoryByShopId[
                        shopKey
                    ] = [];
            }

            index
                .boostCategoryByShopId[
                    shopKey
                ]
                .push(row);
        }
    }

    /*
     * Sort each shopId group by position
     * so categories render in official order.
     */
    var shopKeys =
        Object.keys(
            index
                .boostCategoryByShopId
        );

    for (
        i = 0;
        i < shopKeys.length;
        i++
    ) {
        index
            .boostCategoryByShopId[
                shopKeys[i]
            ]
            .sort(
                function (/** @type {ConfigRow} */ a, /** @type {ConfigRow} */ b) {
                    return (
                        (Number(a.position) || 0) -
                        (Number(b.position) || 0)
                    );
                }
            );
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Potions - Timers
     * ─────────────────────────────────────────────────────────────
     */
    list =
        rows(
            'Potions - Timers'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row = list[i];

        if (
            row &&
            row.potionId
        ) {
            index
                .potionTimerByProductId[
                    row.potionId
                ] = row;
        }
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Potions - Purchase For Slot
     * ─────────────────────────────────────────────────────────────
     *
     * potionId + slot → purchaseId
     */
    list =
        rows(
            'Potions - Purchase For Slot'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row = list[i];

        if (
            row &&
            row.potionId &&
            row.slot
        ) {
            index
                .potionPurchaseByKey[
                    row.potionId +
                    '|' +
                    row.slot
                ] = row;
        }
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Potions - Types
     * ─────────────────────────────────────────────────────────────
     *
     * potionId -> regular / premium / promotional
     */
    list =
        rows(
            'Potions - Types'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            row &&
            row.potionId
        ) {
            index
                .potionTypeByProductId[
                    String(
                        row.potionId
                    )
                ] =
                row;
        }
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Shop - Potions
     * ─────────────────────────────────────────────────────────────
     *
     * productIdToQuantify -> exact purchaseId
     */
    list =
        rows(
            'Shop - Potions'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            row &&
            row.productIdToQuantify
        ) {
            index
                .shopPotionByProductId[
                    String(
                        row.productIdToQuantify
                    )
                ] =
                row;
        }
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Visual - Potion Help
     * ─────────────────────────────────────────────────────────────
     *
     * potionId -> exact configured reward-description metadata
     */
    list =
        rows(
            'Visual - Potion Help'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            row &&
            row.potionId
        ) {
            index
                .visualPotionHelpByProductId[
                    String(
                        row.potionId
                    )
                ] =
                row;
        }
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Wallet - Time-Variable Prices
     * ─────────────────────────────────────────────────────────────
     *
     * purchaseIdForTimedEvent
     * timedEventId
     * everyXMins
     * decreaseCurrencyAmountBy
     */
    list =
        rows(
            'Wallet - Time-Variable Prices'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row = list[i];

        if (!row) {
            continue;
        }

        if (
            row
                .purchaseIdForTimedEvent
        ) {
            index
                .timeVariablePriceByPurchaseId[
                    row
                        .purchaseIdForTimedEvent
                ] = row;
        }

        if (
            row.timedEventId
        ) {
            if (
                !index
                    .timeVariablePriceByEventId[
                        row.timedEventId
                    ]
            ) {
                index
                    .timeVariablePriceByEventId[
                        row.timedEventId
                    ] = [];
            }

            index
                .timeVariablePriceByEventId[
                    row.timedEventId
                ]
                .push(
                    row
                );
        }
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Timed Events
     * ─────────────────────────────────────────────────────────────
     */
    list =
        rows(
            'Timed Events'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row = list[i];

        if (
            row &&
            row.id
        ) {
            index
                .timedEventById[
                    row.id
                ] = row;
        }
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Wallet - Bonuses and Rewards
     * ─────────────────────────────────────────────────────────────
     */
    list =
        rows(
            'Wallet - Bonuses and Rewards'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row = list[i];

        if (
            row &&
            row.bonusId
        ) {
            index
                .bonusRewardById[
                    row.bonusId
                ] = row;
        }
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Wallet - Product Bundles
     * ─────────────────────────────────────────────────────────────
     *
     * Multiple rows can have the SAME id.
     *
     * Example:
     *
     *   50_coins_5_dna
     *       coin ×50
     *       dna  ×5
     *
     * Therefore id → ARRAY.
     */
    list =
        rows(
            'Wallet - Product Bundles'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row = list[i];

        if (
            !row ||
            !row.id
        ) {
            continue;
        }

        if (
            !index
                .bundleProductsById[
                    row.id
                ]
        ) {
            index
                .bundleProductsById[
                    row.id
                ] = [];
        }

        index
            .bundleProductsById[
                row.id
            ]
            .push(
                row
            );
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Visual - Quests
     * ─────────────────────────────────────────────────────────────
     */
    list =
        rows(
            'Visual - Quests'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row = list[i];

        if (
            row &&
            row.questType
        ) {
            index
                .visualQuestByType[
                    row.questType
                ] = row;
        }
    }


    /*
     * ═════════════════════════════════════════════════════════════════════
     * GAMEPLAY - RUSH BOOSTS
     * ═════════════════════════════════════════════════════════════════════
     */
    list =
        rows(
            'Gameplay - Rush Boosts'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.productId
        ) {
            continue;
        }

        index
            .rushGameplayByProductId[
                String(
                    row.productId
                )
            ] =
            row;
    }


    /*
     * ═════════════════════════════════════════════════════════════════════
     * SHOP - RUSH BOOSTS
     * ═════════════════════════════════════════════════════════════════════
     */
    list =
        rows(
            'Shop - Rush Boosts'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.productIdToQuantify
        ) {
            continue;
        }

        index
            .rushShopByProductId[
                String(
                    row.productIdToQuantify
                )
            ] =
            row;
    }


    /*
     * ═════════════════════════════════════════════════════════════════════
     * SUBSCRIPTIONS
     * ═════════════════════════════════════════════════════════════════════
     */
    list =
        rows(
            'Subscriptions'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.type
        ) {
            continue;
        }

        index
            .subscriptionByType[
                String(
                    row.type
                )
            ] =
            row;
    }


    /*
     * ═════════════════════════════════════════════════════════════════════
     * SUBSCRIPTIONS - VISUAL RULES
     * ═════════════════════════════════════════════════════════════════════
     */
    list =
        rows(
            'Subscriptions - Visual Rules'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.ruleId
        ) {
            continue;
        }

        index
            .subscriptionRuleById[
                String(
                    row.ruleId
                )
            ] =
            row;
    }


    /*
     * ═════════════════════════════════════════════════════════════════════
     * DEFAULT SETTINGS - PARTY MODE
     * ═════════════════════════════════════════════════════════════════════
     */
    list =
        rows(
            'Default Settings - Party Mode'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.key
        ) {
            continue;
        }

        index
            .partySettingByKey[
                String(
                    row.key
                )
            ] =
            row;
    }


    /*
     * ═════════════════════════════════════════════════════════════════════
     * ACHIEVEMENTS
     * ═════════════════════════════════════════════════════════════════════
     */
    list =
        rows(
            'Achievements'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.type
        ) {
            continue;
        }

        var achievementType =
            String(
                row.type
            );

        if (
            !index
                .achievementsByType[
                    achievementType
                ]
        ) {
            index
                .achievementsByType[
                    achievementType
                ] =
                [];
        }

        index
            .achievementsByType[
                achievementType
            ]
            .push(
                row
            );
    }


    /*
     * ACHIEVEMENT PROGRESSION ORDER
     *
     * Most types become harder as the number increases:
     *     normal_cells_eaten: 1 -> 10 -> 50
     *     time_total:         1 -> 10 -> 30
     *     final_level:        5 -> 20 -> 50 -> 100
     *
     * Ranking challenges are inverted (lower is better):
     *     top_position:    30 -> 10 -> 1
     *     final_position:  10 -> 1
     */
    Object
        .keys(
            index
                .achievementsByType
        )
        .forEach(
            function (
                achievementType
            ) {
                var lowerIsBetter =
                    achievementType === 'top_position' ||
                    achievementType === 'final_position';

                index
                    .achievementsByType[
                        achievementType
                    ]
                    .sort(
                        function (
                            /** @type {ConfigRow} */ a,
                            /** @type {ConfigRow} */ b
                        ) {
                            var aGoal = Number(a && a.goal) || 0;
                            var bGoal = Number(b && b.goal) || 0;

                            return lowerIsBetter
                                ? (bGoal - aGoal)
                                : (aGoal - bGoal);
                        }
                    );
            }
        );


    /*
     * ═════════════════════════════════════════════════════════════════════
     * BATTLE ROYALE - KILL REASONS
     * ═════════════════════════════════════════════════════════════════════
     */
    list =
        rows(
            'Battle Royale - Kill Reasons'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.reason
        ) {
            continue;
        }

        var killReason =
            String(
                row.reason
            );

        if (
            !index
                .battleRoyaleKillReasonsByReason[
                    killReason
                ]
        ) {
            index
                .battleRoyaleKillReasonsByReason[
                    killReason
                ] =
                [];
        }

        index
            .battleRoyaleKillReasonsByReason[
                killReason
            ]
            .push(
                row
            );
    }


    /*
     * ═════════════════════════════════════════════════════════════════════
     * GAMECONFIGURATION VISUAL / CLIENT-DEFAULT INDEXES
     * ═════════════════════════════════════════════════════════════════════
     */


    /*
     * Small local helper for the many:
     *
     *      { key: "...", value: ... }
     *
     * sections.
     *
     * Store the entire source row rather than only row.value so future
     * GameConfiguration versions may add useful metadata without requiring
     * another structural migration.
     */
    function indexKeyValueSection(
        /** @type {string} */ sectionName,
        /** @type {Record<string, ConfigRow>} */ destination
    ) {
        var sectionRows =
            rows(
                sectionName
            );

        for (
            var sectionIndex = 0;
            sectionIndex <
                sectionRows.length;
            sectionIndex++
        ) {
            var sectionRow =
                sectionRows[
                    sectionIndex
                ];

            if (
                !sectionRow ||
                sectionRow.key ===
                    undefined ||
                sectionRow.key ===
                    null
            ) {
                continue;
            }

            var sectionKey =
                String(
                    sectionRow.key
                ).trim();

            if (!sectionKey) {
                continue;
            }

            destination[
                sectionKey
            ] =
                sectionRow;
        }
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Visual - Leagues
     * ─────────────────────────────────────────────────────────────
     */
    list =
        rows(
            'Visual - Leagues'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.leagueName
        ) {
            continue;
        }

        var visualLeagueKey =
            String(
                row.leagueName
            )
                .trim()
                .toLowerCase();

        if (!visualLeagueKey) {
            continue;
        }

        index
            .visualLeagueRows
            .push(
                row
            );

        index
            .visualLeagueByName[
                visualLeagueKey
            ] =
            row;
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Visual - Minimap
     * ─────────────────────────────────────────────────────────────
     */
    indexKeyValueSection(
        'Visual - Minimap',
        index
            .visualMinimapSettingByKey
    );


    /*
     * ─────────────────────────────────────────────────────────────
     * Visual - Reward Pop-Ups
     * ─────────────────────────────────────────────────────────────
     */
    list =
        rows(
            'Visual - Reward Pop-Ups'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            row.key ===
                undefined ||
            row.key ===
                null
        ) {
            continue;
        }

        var rewardPopupKey =
            String(
                row.key
            ).trim();

        if (!rewardPopupKey) {
            continue;
        }

        index
            .rewardPopupByKey[
                rewardPopupKey
            ] =
            row;
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Visual - Popup Priorities
     * ─────────────────────────────────────────────────────────────
     *
     * IMPORTANT:
     *
     * popupId is not globally unique.
     *
     * Example:
     *      the same popup can appear in state 1 and state 13.
     */
    list =
        rows(
            'Visual - Popup Priorities'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            row.popupId ===
                undefined ||
            row.popupId ===
                null ||
            row.stateId ===
                undefined ||
            row.stateId ===
                null
        ) {
            continue;
        }

        var popupId =
            String(
                row.popupId
            );

        var popupStateId =
            String(
                row.stateId
            );

        var popupCompositeKey =
            popupStateId +
            ':' +
            popupId;


        index
            .popupPriorityRows
            .push(
                row
            );


        if (
            !index
                .popupPriorityByCompositeKey[
                    popupCompositeKey
                ]
        ) {
            index
                .popupPriorityByCompositeKey[
                    popupCompositeKey
                ] =
                [];
        }

        index
            .popupPriorityByCompositeKey[
                popupCompositeKey
            ]
            .push(
                row
            );


        if (
            !index
                .popupPrioritiesByPopupId[
                    popupId
                ]
        ) {
            index
                .popupPrioritiesByPopupId[
                    popupId
                ] =
                [];
        }

        index
            .popupPrioritiesByPopupId[
                popupId
            ]
            .push(
                row
            );


        if (
            !index
                .popupPrioritiesByStateId[
                    popupStateId
                ]
        ) {
            index
                .popupPrioritiesByStateId[
                    popupStateId
                ] =
                [];
        }

        index
            .popupPrioritiesByStateId[
                popupStateId
            ]
            .push(
                row
            );
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Visual - Help Settings
     * ─────────────────────────────────────────────────────────────
     */
    indexKeyValueSection(
        'Visual - Help Settings',
        index
            .helpSettingByKey
    );


    /*
     * ─────────────────────────────────────────────────────────────
     * Visual - Prod. Spine Animations
     * ─────────────────────────────────────────────────────────────
     *
     * The previous implementation reduced:
     *
     *      product + action + animation + file
     *
     * to only:
     *
     *      product -> file
     *
     * Keep the complete configuration now.
     */
    list =
        rows(
            'Visual - Prod. Spine Animations'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.productId
        ) {
            continue;
        }

        var spineProductId =
            String(
                row.productId
            ).trim();

        if (!spineProductId) {
            continue;
        }


        if (
            !index
                .spineAnimationsByProductId[
                    spineProductId
                ]
        ) {
            index
                .spineAnimationsByProductId[
                    spineProductId
                ] =
                [];
        }

        index
            .spineAnimationsByProductId[
                spineProductId
            ]
            .push(
                row
            );


        if (
            !index
                .spineAnimationByProductAndAction[
                    spineProductId
                ]
        ) {
            index
                .spineAnimationByProductAndAction[
                    spineProductId
                ] =
                Object.create(
                    null
                );
        }


        if (
            row.action !==
                undefined &&
            row.action !==
                null
        ) {
            var spineAction =
                String(
                    row.action
                ).trim();

            if (spineAction) {
                index
                    .spineAnimationByProductAndAction[
                        spineProductId
                    ][
                        spineAction
                    ] =
                    row;
            }
        }


        /*
         * Every animation of one product normally points to the same
         * Spine file. Retain a cheap compatibility/file lookup.
         */
        if (
            row.spineFileName &&
            !index
                .spineFileByProductId[
                    spineProductId
                ]
        ) {
            index
                .spineFileByProductId[
                    spineProductId
                ] =
                row
                    .spineFileName;
        }
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Default Settings - Gameplay
     * ─────────────────────────────────────────────────────────────
     *
     * Do NOT flatten to one value:
     *
     * the values are mode-specific.
     */
    list =
        rows(
            'Default Settings - Gameplay'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            row.key ===
                undefined ||
            row.key ===
                null
        ) {
            continue;
        }

        var gameplayKey =
            String(
                row.key
            ).trim();

        if (!gameplayKey) {
            continue;
        }

        index
            .gameplaySettingByKey[
                gameplayKey
            ] =
            row;
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Default Settings - User
     * ─────────────────────────────────────────────────────────────
     */
    indexKeyValueSection(
        'Default Settings - User',
        index
            .userSettingByKey
    );


    /*
     * ─────────────────────────────────────────────────────────────
     * Default Settings - Controls
     * ─────────────────────────────────────────────────────────────
     */
    indexKeyValueSection(
        'Default Settings - Controls',
        index
            .controlSettingByKey
    );


    /*
     * ─────────────────────────────────────────────────────────────
     * Default Settings - Cell Color
     * ─────────────────────────────────────────────────────────────
     *
     * Preserve raw origin numbers.
     */
    list =
        rows(
            'Default Settings - Cell Color'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            row.origin ===
                undefined ||
            row.origin ===
                null
        ) {
            continue;
        }

        index
            .cellColorRows
            .push(
                row
            );
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Default Settings - Battle R.
     * ─────────────────────────────────────────────────────────────
     */
    indexKeyValueSection(
        'Default Settings - Battle R.',
        index
            .battleRoyaleSettingByKey
    );


    /*
     * ─────────────────────────────────────────────────────────────
     * Default Settings - Leagues
     * ─────────────────────────────────────────────────────────────
     */
    indexKeyValueSection(
        'Default Settings - Leagues',
        index
            .leagueSettingByKey
    );


    /*
     * ─────────────────────────────────────────────────────────────
     * Default Settings - Comm.
     * ─────────────────────────────────────────────────────────────
     */
    indexKeyValueSection(
        'Default Settings - Comm.',
        index
            .commSettingByKey
    );


    /*
     * ─────────────────────────────────────────────────────────────
     * Gameplay - Free Skins
     * ─────────────────────────────────────────────────────────────
     */
    list =
        rows(
            'Gameplay - Free Skins'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (!row) {
            continue;
        }

        index
            .freeSkinRows
            .push(
                row
            );

        if (
            row.id !==
                undefined &&
            row.id !==
                null
        ) {
            var freeSkinId =
                String(
                    row.id
                ).trim();

            if (freeSkinId) {
                index
                    .freeSkinById[
                        freeSkinId
                    ] =
                    row;

                index
                    .freeSkinById[
                        freeSkinId
                            .toLowerCase()
                    ] =
                    row;
            }
        }
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Mystery Skins - Types
     * ─────────────────────────────────────────────────────────────
     *
     * Do NOT pretend productIdForGrouping is the final skin id.
     * It identifies the grouping/piece product.
     */
    list =
        rows(
            'Mystery Skins - Types'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.productIdForGrouping
        ) {
            continue;
        }

        var mysteryGroupingId =
            String(
                row.productIdForGrouping
            ).trim();

        var mysteryType =
            String(
                row.type ||
                ''
            )
                .trim()
                .toLowerCase();

        if (!mysteryGroupingId) {
            continue;
        }


        index
            .mysterySkinTypeRows
            .push(
                row
            );


        index
            .mysterySkinTypeByGroupingProductId[
                mysteryGroupingId
            ] =
            row;

        index
            .mysterySkinTypeByGroupingProductId[
                mysteryGroupingId
                    .toLowerCase()
            ] =
            row;


        if (mysteryType) {
            if (
                !index
                    .mysterySkinRowsByType[
                        mysteryType
                    ]
            ) {
                index
                    .mysterySkinRowsByType[
                        mysteryType
                    ] =
                    [];
            }

            index
                .mysterySkinRowsByType[
                    mysteryType
                ]
                .push(
                    row
                );
        }
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Leagues - Tiers
     * ─────────────────────────────────────────────────────────────
     *
     * Typical player-level tiers:
     *
     *     Fly
     *     Wasp
     *     Bat
     *     Fox
     *     Hunter
     *     Bear
     *     Panther
     *     Crocodile
     *     Mammoth
     *     Kraken
     *
     * The same section can also contain leaderboard scopes such as:
     *
     *     country
     *     world
     *     friends
     *
     * Store everything here; the level resolver filters non-level rows.
     */
    list =
        rows(
            'Leagues - Tiers'
        );


    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];


        if (
            !row ||
            !row.leagueName
        ) {
            continue;
        }


        index
            .leagueTiers
            .push(
                row
            );
    }


    /*
     * ─────────────────────────────────────────────────────────────
     * Localization - Overrides
     * ─────────────────────────────────────────────────────────────
     *
     * origin   → the product / UI localization key
     * override → replacement key to use instead
     *
     * Allows the server to alias localization keys
     * (e.g. xp_boost_2x_1h_tag → boost_1_hour)
     * without changing the underlying string table.
     */
    list =
        rows(
            'Localization - Overrides'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row = list[i];

        if (
            row &&
            row.origin &&
            row.override
        ) {
            index
                .localizationOverrideByOrigin[
                    String(
                        row.origin
                    )
                ] =
                String(
                    row.override
                );
        }
    }


    /*
     * ═════════════════════════════════════════════════════════════════════
     * WALLET - PRODUCTS
     * ═════════════════════════════════════════════════════════════════════
     *
     * Official WalletProductVO:
     *
     *      id
     *      type
     *      visual
     *      localizedName
     *      productFamily
     *
     * IMPORTANT:
     *
     * The primary key is `id`.
     * Do NOT change this to productId.
     */
    list =
        rows(
            'Wallet - Products'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.id
        ) {
            continue;
        }

        index
            .walletProductById[
                String(
                    row.id
                )
            ] =
            row;
    }


    /*
     * ═════════════════════════════════════════════════════════════════════
     * VISUAL - PRODUCTS
     * ═════════════════════════════════════════════════════════════════════
     *
     * Official VisualProductVO:
     *
     *      productId
     *      visualSource
     *      imageType
     */
    list =
        rows(
            'Visual - Products'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.productId
        ) {
            continue;
        }

        index
            .visualProductById[
                String(
                    row.productId
                )
            ] =
            row;
    }


    /*
     * ═════════════════════════════════════════════════════════════════════
     * GAMEPLAY - EQUIPPABLE SKINS
     * ═════════════════════════════════════════════════════════════════════
     *
     * Keep gameplay metadata separate from shop metadata.
     *
     * A skin may exist in gameplay configuration even when its current
     * shop presentation is different or unavailable.
     */
    list =
        rows(
            'Gameplay - Equippable Skins'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.productId
        ) {
            continue;
        }

        index
            .gameplaySkinByProductId[
                String(
                    row.productId
                )
            ] =
            row;
    }


    /*
     * ═════════════════════════════════════════════════════════════════════
     * SHOP - SKINS
     * ═════════════════════════════════════════════════════════════════════
     *
     * ShopSkinItemVO identifies the wallet/gameplay product through:
     *
     *      productIdToQuantify
     *
     * NOT through the shop purchase id/referenceValue.
     */
    list =
        rows(
            'Shop - Skins'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.productIdToQuantify
        ) {
            continue;
        }

        index
            .shopSkinByProductId[
                String(
                    row.productIdToQuantify
                )
            ] =
            row;
    }


    /*
     * ═════════════════════════════════════════════════════════════════════
     * SHOP - SKIN GROUPS
     * ═════════════════════════════════════════════════════════════════════
     *
     * Exact official fields:
     *
     *      productIdForGrouping
     *      productIdSkinFrom
     *      productIdSkinTo
     *
     * We preserve:
     *
     *      1. complete ordered rows
     *      2. grouping-product lookup
     *      3. direct endpoint lookup
     *
     * Progressive range membership is resolved later.
     */
    list =
        rows(
            'Shop - Skin Groups'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (!row) {
            continue;
        }

        index
            .shopSkinGroups
            .push(
                row
            );


        if (
            row.productIdForGrouping
        ) {
            var groupingId =
                String(
                    row
                        .productIdForGrouping
                );

            if (
                !index
                    .shopSkinGroupsByGroupingId[
                        groupingId
                    ]
            ) {
                index
                    .shopSkinGroupsByGroupingId[
                        groupingId
                    ] =
                    [];
            }

            index
                .shopSkinGroupsByGroupingId[
                    groupingId
                ]
                .push(
                    row
                );
        }


        /*
         * Direct indexing of explicit range endpoints.
         */
        var skinGroupEndpoints = [
            row.productIdSkinFrom,
            row.productIdSkinTo
        ];

        for (
            var skinEndpointIndex = 0;
            skinEndpointIndex <
                skinGroupEndpoints.length;
            skinEndpointIndex++
        ) {
            if (
                !skinGroupEndpoints[
                    skinEndpointIndex
                ]
            ) {
                continue;
            }

            var endpointProductId =
                String(
                    skinGroupEndpoints[
                        skinEndpointIndex
                    ]
                );

            if (
                !index
                    .shopSkinGroupsByEndpointProductId[
                        endpointProductId
                    ]
            ) {
                index
                    .shopSkinGroupsByEndpointProductId[
                        endpointProductId
                    ] =
                    [];
            }

            index
                .shopSkinGroupsByEndpointProductId[
                    endpointProductId
                ]
                .push(
                    row
                );
        }
    }


    /*
     * ═════════════════════════════════════════════════════════════════════
     * VISUAL - SHOP SKINS TABS
     * ═════════════════════════════════════════════════════════════════════
     *
     * Example:
     *
     *      {
     *          tabDescription: "PREMIUM",
     *          tabName: "...",
     *          tabOrder: ...
     *      }
     */
    list =
        rows(
            'Visual - Shop Skins Tabs'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.tabDescription
        ) {
            continue;
        }

        index
            .skinTabs
            .push(
                row
            );

        index
            .skinTabByDescription[
                String(
                    row.tabDescription
                )
            ] =
            row;
    }


    /*
     * Preserve configured tab order.
     *
     * Invalid/missing order goes after configured rows.
     */
    index
        .skinTabs
        .sort(
            function (
                a,
                b
            ) {
                var aOrder =
                    Number(
                        a &&
                        a.tabOrder
                    );

                var bOrder =
                    Number(
                        b &&
                        b.tabOrder
                    );


                if (
                    !Number.isFinite(
                        aOrder
                    )
                ) {
                    aOrder =
                        Number.MAX_SAFE_INTEGER;
                }


                if (
                    !Number.isFinite(
                        bOrder
                    )
                ) {
                    bOrder =
                        Number.MAX_SAFE_INTEGER;
                }


                if (
                    aOrder !==
                    bOrder
                ) {
                    return (
                        aOrder -
                        bOrder
                    );
                }


                return String(
                    (
                        a &&
                        a.tabDescription
                    ) ||
                    ''
                )
                    .localeCompare(
                        String(
                            (
                                b &&
                                b.tabDescription
                            ) ||
                            ''
                        )
                    );
            }
        );


    /*
     * ═════════════════════════════════════════════════════════════════════
     * VISUAL - TABS ASSOCIATIONS
     * ═════════════════════════════════════════════════════════════════════
     *
     * Correct relation:
     *
     *      Shop - Skins.skinType
     *
     *              ↓
     *
     *      Visual - Tabs Associations.skinType
     *
     *              ↓
     *
     *      tabDescription
     *
     *              ↓
     *
     *      Visual - Shop Skins Tabs.tabDescription
     *
     * A skinType may deliberately belong to MORE THAN ONE tab.
     *
     * Example in current configuration:
     *
     *      XMAS → PREMIUM
     *      XMAS → XMAS
     */
    list =
        rows(
            'Visual - Tabs Associations'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.skinType
        ) {
            continue;
        }

        var associatedSkinType =
            String(
                row.skinType
            );

        if (
            !index
                .skinTabAssociationsBySkinType[
                    associatedSkinType
                ]
        ) {
            index
                .skinTabAssociationsBySkinType[
                    associatedSkinType
                ] =
                [];
        }

        index
            .skinTabAssociationsBySkinType[
                associatedSkinType
            ]
            .push(
                row
            );
    }


    /*
     * ═════════════════════════════════════════════════════════════════════
     * WALLET - PRODUCT BUNDLES COND.
     * ═════════════════════════════════════════════════════════════════════
     *
     * Official schema:
     *
     *      bundleId
     *      productId
     *      quantity
     *
     * There can be multiple condition rows for the same bundle.
     */
    list =
        rows(
            'Wallet - Product Bundles Cond.'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.bundleId
        ) {
            continue;
        }

        var conditionBundleId =
            String(
                row.bundleId
            );

        if (
            !index
                .bundleConditionsByBundleId[
                    conditionBundleId
                ]
        ) {
            index
                .bundleConditionsByBundleId[
                    conditionBundleId
                ] =
                [];
        }

        index
            .bundleConditionsByBundleId[
                conditionBundleId
            ]
            .push(
                row
            );
    }


    /*
     * ═════════════════════════════════════════════════════════════════════
     * DEFAULT SETTINGS - CUSTOM SKINS
     * ═════════════════════════════════════════════════════════════════════
     *
     * Current configuration includes:
     *
     *      brushSizeLarge
     *      brushSizeMedium
     *      brushSizeSmall
     *      skinBorderSize
     *      operationStackSize
     *      imageUrlPrefix
     *      imageUrlSuffix
     *      metaUrlSuffix
     *      maxSkinNameSize
     *      outlineColorForEntryPoint
     *      shouldAnimateSoftbody
     *      isServiceActiveIOS
     *      isServiceActiveAndroid
     *      autoSaveSkinInterval
     *      shouldAutoSave
     *      createUserSkinsPurchaseID
     *
     * `value` may be an experiment descriptor object.
     */
    list =
        rows(
            'Default Settings - Custom Skins'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            !row.key
        ) {
            continue;
        }

        index
            .customSkinSettingByKey[
                String(
                    row.key
                )
            ] =
            row;
    }


    /*
     * ═════════════════════════════════════════════════════════════════════
     * VISUAL - SKIN EDITOR COLORS
     * ═════════════════════════════════════════════════════════════════════
     *
     * This is the official configured editor palette.
     *
     * Do NOT duplicate it with another hand-written list of CSS colors.
     */
    list =
        rows(
            'Visual - Skin Editor Colors'
        );

    for (
        i = 0;
        i < list.length;
        i++
    ) {
        row =
            list[i];

        if (
            !row ||
            row.colorPositionId ===
                undefined ||
            row.colorPositionId ===
                null
        ) {
            continue;
        }

        var skinEditorPositionKey =
            String(
                row.colorPositionId
            );

        index
            .skinEditorColors
            .push(
                row
            );

        index
            .skinEditorColorByPositionId[
                skinEditorPositionKey
            ] =
            row;
    }


    /*
     * Always return palette in official position order.
     */
    index
        .skinEditorColors
        .sort(
            function (
                a,
                b
            ) {
                return (
                    (
                        Number(
                            a &&
                            a.colorPositionId
                        ) ||
                        0
                    ) -
                    (
                        Number(
                            b &&
                            b.colorPositionId
                        ) ||
                        0
                    )
                );
            }
        );


    window._agarConfigIndex =
        index;
    window._agarConfigIndexSource =
        window.GameConfiguration ||
        window.LMAgarGameConfiguration ||
        window.LMGameConfiguration ||
        null;

    return index;
};
window._lmCore_config_index = true;
