// @ts-check
/* config-index.js — Official GameConfiguration index builder.
 * Extracted from LMexpress/engine/ogario.v4.js (L11765-L14879).
 *
 * One builder per GameConfiguration section (ARCH-A9): SECTION_BUILDERS runs them in the order of the single
 * function they were split from; rebuildAgarConfigIndex makes the empty index (INDEX_FIELDS, in its key order)
 * and runs the table. developers/tests/economypanel.js compares the index with the one that function gave
 * (developers/tests/fixtures/diff-configindex.json).
 *
 * The index only reads the configuration: nothing in it creates, claims or credits a reward, changes league
 * prizes (the official league API stays authoritative) or overrides server physics. Every map has a null
 * prototype and keeps the whole source row, so a later configuration may add metadata without a migration.
 */
(function () {
    /** @typedef {Record<string, unknown>} ConfigRow a GameConfiguration row as the server sent it (fields read defensively) */
    type ConfigRow = Record<string, unknown>;
    /* a section as getAgarConfigSection serves it (anything but an array is no rows) */
    type SectionRows = readonly (ConfigRow | null | undefined)[];
    /* what an index field holds */
    interface IndexKinds {
        rows: ConfigRow[];
        byKey: Record<string, ConfigRow>;
        groups: Record<string, ConfigRow[]>;
        byAction: Record<string, Record<string, ConfigRow>>;
        values: Record<string, unknown>;
    }
    type IndexKind = keyof IndexKinds;

    /*
     * The index fields in their key order: rows is an array, every other kind a null-prototype map.
     */
    var INDEX_FIELDS = {
        /* WALLET / ECONOMY */
        softPurchaseById: 'byKey',
        bonusRewardById: 'byKey',
        bundleProductsById: 'groups',
        /* Wallet - Products is keyed by `id`, NOT `productId`; Visual - Products by productId */
        walletProductById: 'byKey',
        visualProductById: 'byKey',
        /* SKIN SHOP / GAMEPLAY SKINS: Shop - Skins by productIdToQuantify, Gameplay - Equippable Skins by productId */
        shopSkinByProductId: 'byKey',
        gameplaySkinByProductId: 'byKey',
        /* SKIN GROUPS: the complete list (progressive membership may be an inclusive _level_N range) */
        shopSkinGroups: 'rows',
        shopSkinGroupsByGroupingId: 'groups',
        shopSkinGroupsByEndpointProductId: 'groups',
        /* SKIN SHOP TABS: one skinType may appear in more than one tab */
        skinTabs: 'rows',
        skinTabByDescription: 'byKey',
        skinTabAssociationsBySkinType: 'groups',
        /* BUNDLE CONDITIONS: multiple requirements can belong to one bundle */
        bundleConditionsByBundleId: 'groups',
        /* CUSTOM SKIN EDITOR SETTINGS: values may be experiment descriptors; do not collapse them */
        customSkinSettingByKey: 'byKey',
        /* SKIN EDITOR PALETTE */
        skinEditorColors: 'rows',
        skinEditorColorByPositionId: 'byKey',
        /* VISUAL - LEAGUES (icon / localeTag / outline colour / tiered flag; not Leagues - Tiers) */
        visualLeagueRows: 'rows',
        visualLeagueByName: 'byKey',
        visualMinimapSettingByKey: 'byKey',
        /* VISUAL - REWARD POP-UPS: presentation templates, not Wallet - Bonus Rewards */
        rewardPopupByKey: 'byKey',
        /* VISUAL - POPUP PRIORITIES: popupId alone is NOT unique (per stateId) */
        popupPriorityRows: 'rows',
        popupPriorityByCompositeKey: 'groups',
        popupPrioritiesByPopupId: 'groups',
        popupPrioritiesByStateId: 'groups',
        helpSettingByKey: 'byKey',
        /* VISUAL - PRODUCT SPINE ANIMATIONS: all of productId, action, spineAnimationName, spineFileName
         * (the old SpineSkinMap remains only a compatibility projection) */
        spineAnimationsByProductId: 'groups',
        spineAnimationByProductAndAction: 'byAction',
        spineFileByProductId: 'values',
        /* DEFAULT SETTINGS: client prediction defaults, NEVER an override of authoritative server physics */
        gameplaySettingByKey: 'byKey',
        userSettingByKey: 'byKey',
        controlSettingByKey: 'byKey',
        cellColorRows: 'rows',
        battleRoyaleSettingByKey: 'byKey',
        leagueSettingByKey: 'byKey',
        /* native UDP settings stay metadata: LM does NOT turn WebSocket transport into fake UDP */
        commSettingByKey: 'byKey',
        /* GAMEPLAY - FREE SKINS (FreskinsMap remains the legacy projection) */
        freeSkinRows: 'rows',
        freeSkinById: 'byKey',
        /* MYSTERY SKINS - TYPES: a type contains many grouping product ids */
        mysterySkinTypeRows: 'rows',
        mysterySkinTypeByGroupingProductId: 'byKey',
        mysterySkinRowsByType: 'groups',
        /* NORMAL GAMEPLAY BOOSTS */
        gameplayBoostByProductId: 'byKey',
        shopBoostByProductId: 'byKey',
        boostCategoryByShopId: 'groups',
        /* RUSH BOOSTS */
        rushGameplayByProductId: 'byKey',
        rushShopByProductId: 'byKey',
        /* POTIONS / TIMED PRICES / EVENTS */
        potionTimerByProductId: 'byKey',
        potionPurchaseByKey: 'byKey',
        potionTypeByProductId: 'byKey',
        shopPotionByProductId: 'byKey',
        visualPotionHelpByProductId: 'byKey',
        timeVariablePriceByPurchaseId: 'byKey',
        timeVariablePriceByEventId: 'groups',
        timedEventById: 'byKey',
        amountVariablePricesByRef: 'groups',
        /* QUESTS */
        visualQuestByType: 'byKey',
        /* SUBSCRIPTIONS / VIP: vip_weekly -> Subscriptions row, rewardPopupsColorTheme -> visual-rule row */
        subscriptionByType: 'byKey',
        subscriptionRuleById: 'byKey',
        /* PARTY MODE: key -> complete Default Settings - Party Mode row */
        partySettingByKey: 'byKey',
        /* ACHIEVEMENTS: one type has MULTIPLE thresholds (type -> ARRAY) */
        achievementsByType: 'groups',
        /* BATTLE ROYALE KILL REASONS: one reason, several localized message tags (reason -> ARRAY) */
        battleRoyaleKillReasonsByReason: 'groups',
        /* LEAGUES: tier ranges are ordered records, not a product-id dictionary */
        leagueTiers: 'rows',
        /* LOCALIZATION: origin -> override key */
        localizationOverrideByOrigin: 'values'
    } as const;
    type AgarConfigIndex = { [F in keyof typeof INDEX_FIELDS]: IndexKinds[(typeof INDEX_FIELDS)[F]] };
    type FieldOf<K extends IndexKind> = { [F in keyof typeof INDEX_FIELDS]: (typeof INDEX_FIELDS)[F] extends K ? F : never }[keyof typeof INDEX_FIELDS];
    type SectionBuilder = (list: SectionRows, index: AgarConfigIndex) => void;

    function emptyIndex(): AgarConfigIndex {
        var kinds: Readonly<Record<string, IndexKind>> = INDEX_FIELDS;
        var index: Record<string, unknown> = {};
        Object.keys(kinds).forEach(function (field) {
            index[field] = kinds[field] === 'rows' ? [] : Object.create(null);
        });
        return index as AgarConfigIndex;
    }

    /* push row onto destination[key], creating the list */
    function addTo(destination: Record<string, ConfigRow[]>, key: string, row: ConfigRow): void {
        if (!destination[key]) destination[key] = [];
        destination[key].push(row);
    }

    /**
     * Last-row-wins truthy field indexing (stringKey false: the field value itself is the key).
     * @param {string} field
     * @param {boolean} stringKey
     */
    function indexTruthyRows(target: FieldOf<'byKey'>, field: string, stringKey: boolean): SectionBuilder {
        return function (items, index) {
            var destination = index[target];
            for (var idx = 0; idx < items.length; idx++) {
                var item = items[idx];
                if (item && item[field]) {
                    var key = stringKey ? String(item[field]) : /** @type {string} */ ((item[field]) as string);
                    destination[key] = item;
                }
            }
        };
    }

    /* Group existing rows by a truthy field in original section order. */
    function groupTruthyRows(target: FieldOf<'groups'>, field: string): SectionBuilder {
        return function (items, index) {
            for (var idx = 0; idx < items.length; idx++) {
                var item = items[idx];
                if (!item || !item[field]) continue;
                addTo(index[target], String(item[field]), item);
            }
        };
    }

    /*
     * The many { key: "...", value: ... } sections: the whole row by its trimmed key, last wins; a missing or
     * blank key is skipped.
     */
    function indexKeyValueSection(target: FieldOf<'byKey'>): SectionBuilder {
        return function (sectionRows, index) {
            for (var sectionIndex = 0; sectionIndex < sectionRows.length; sectionIndex++) {
                var sectionRow = sectionRows[sectionIndex];
                if (!sectionRow || sectionRow['key'] === undefined || sectionRow['key'] === null) continue;
                var sectionKey = String(sectionRow['key']).trim();
                if (!sectionKey) continue;
                index[target][sectionKey] = sectionRow;
            }
        };
    }

    /* Shop - Boost Categories (shopId xp_boost / mass_boost, position 1 = 2x, 2 = 3x, title / description
     * localization keys, image + spritesheet): by shopId, each group in position order (official order). */
    var groupBoostCategories = groupTruthyRows('boostCategoryByShopId', 'shopId');
    function buildBoostCategories(list: SectionRows, index: AgarConfigIndex): void {
        groupBoostCategories(list, index);
        var shopKeys = Object.keys(index.boostCategoryByShopId);
        for (var i = 0; i < shopKeys.length; i++) {
            index.boostCategoryByShopId[shopKeys[i]].sort(function (a, b) {
                return (Number(a['position']) || 0) - (Number(b['position']) || 0);
            });
        }
    }

    /* Potions - Purchase For Slot: potionId + slot -> purchaseId row */
    function buildPotionPurchaseForSlot(list: SectionRows, index: AgarConfigIndex): void {
        for (var i = 0; i < list.length; i++) {
            var row = list[i];
            if (row && row['potionId'] && row['slot']) {
                index.potionPurchaseByKey[String(row['potionId']) + '|' + String(row['slot'])] = row;
            }
        }
    }

    /* Wallet - Time-Variable Prices (purchaseIdForTimedEvent, timedEventId, everyXMins, decreaseCurrencyAmountBy) */
    function buildTimeVariablePrices(list: SectionRows, index: AgarConfigIndex): void {
        for (var i = 0; i < list.length; i++) {
            var row = list[i];
            if (!row) continue;
            if (row['purchaseIdForTimedEvent']) {
                index.timeVariablePriceByPurchaseId[String(row['purchaseIdForTimedEvent'])] = row;
            }
            if (row['timedEventId']) {
                addTo(index.timeVariablePriceByEventId, String(row['timedEventId']), row);
            }
        }
    }

    /*
     * Achievements by type in progression order. Most types become harder as the number increases
     * (normal_cells_eaten 1 -> 10 -> 50, final_level 5 -> 20 -> 50 -> 100); ranking challenges are inverted,
     * lower is better (top_position 30 -> 10 -> 1, final_position 10 -> 1).
     */
    var groupAchievements = groupTruthyRows('achievementsByType', 'type');
    function buildAchievements(list: SectionRows, index: AgarConfigIndex): void {
        groupAchievements(list, index);
        Object.keys(index.achievementsByType).forEach(function (achievementType) {
            var lowerIsBetter = achievementType === 'top_position' || achievementType === 'final_position';
            index.achievementsByType[achievementType].sort(function (a, b) {
                var aGoal = Number(a && a['goal']) || 0;
                var bGoal = Number(b && b['goal']) || 0;
                return lowerIsBetter ? (bGoal - aGoal) : (aGoal - bGoal);
            });
        });
    }

    /* Visual - Leagues: by trimmed lower-case leagueName */
    function buildVisualLeagues(list: SectionRows, index: AgarConfigIndex): void {
        for (var i = 0; i < list.length; i++) {
            var row = list[i];
            if (!row || !row['leagueName']) continue;
            var visualLeagueKey = String(row['leagueName']).trim().toLowerCase();
            if (!visualLeagueKey) continue;
            index.visualLeagueRows.push(row);
            index.visualLeagueByName[visualLeagueKey] = row;
        }
    }

    /* Visual - Popup Priorities: popupId is not globally unique (the same popup can be in state 1 and state 13),
     * so keep the rows, "stateId:popupId" -> rows, popup -> rows and state -> rows */
    function buildPopupPriorities(list: SectionRows, index: AgarConfigIndex): void {
        for (var i = 0; i < list.length; i++) {
            var row = list[i];
            if (!row || row['popupId'] === undefined || row['popupId'] === null || row['stateId'] === undefined || row['stateId'] === null) continue;
            var popupId = String(row['popupId']);
            var popupStateId = String(row['stateId']);
            index.popupPriorityRows.push(row);
            addTo(index.popupPriorityByCompositeKey, popupStateId + ':' + popupId, row);
            addTo(index.popupPrioritiesByPopupId, popupId, row);
            addTo(index.popupPrioritiesByStateId, popupStateId, row);
        }
    }

    /* Visual - Prod. Spine Animations: the complete configuration (product + action + animation + file), not
     * only product -> file as before */
    function buildSpineAnimations(list: SectionRows, index: AgarConfigIndex): void {
        for (var i = 0; i < list.length; i++) {
            var row = list[i];
            if (!row || !row['productId']) continue;
            var spineProductId = String(row['productId']).trim();
            if (!spineProductId) continue;
            addTo(index.spineAnimationsByProductId, spineProductId, row);
            if (!index.spineAnimationByProductAndAction[spineProductId]) {
                index.spineAnimationByProductAndAction[spineProductId] = Object.create(null);
            }
            if (row['action'] !== undefined && row['action'] !== null) {
                var spineAction = String(row['action']).trim();
                if (spineAction) index.spineAnimationByProductAndAction[spineProductId][spineAction] = row;
            }
            /* every animation of one product normally points to the same Spine file: the first one is kept */
            if (row['spineFileName'] && !index.spineFileByProductId[spineProductId]) {
                index.spineFileByProductId[spineProductId] = row['spineFileName'];
            }
        }
    }

    /* Default Settings - Cell Color: packed numeric "origin" values kept raw (no RGBA endian guess) */
    function buildCellColors(list: SectionRows, index: AgarConfigIndex): void {
        for (var i = 0; i < list.length; i++) {
            var row = list[i];
            if (!row || row['origin'] === undefined || row['origin'] === null) continue;
            index.cellColorRows.push(row);
        }
    }

    /* Gameplay - Free Skins: every row, and by trimmed id and its lower case */
    function buildFreeSkins(list: SectionRows, index: AgarConfigIndex): void {
        for (var i = 0; i < list.length; i++) {
            var row = list[i];
            if (!row) continue;
            index.freeSkinRows.push(row);
            if (row['id'] !== undefined && row['id'] !== null) {
                var freeSkinId = String(row['id']).trim();
                if (freeSkinId) {
                    index.freeSkinById[freeSkinId] = row;
                    index.freeSkinById[freeSkinId.toLowerCase()] = row;
                }
            }
        }
    }

    /* Mystery Skins - Types (productIdForGrouping, type): productIdForGrouping is the grouping/piece product,
     * NOT the final skin id */
    function buildMysterySkinTypes(list: SectionRows, index: AgarConfigIndex): void {
        for (var i = 0; i < list.length; i++) {
            var row = list[i];
            if (!row || !row['productIdForGrouping']) continue;
            var mysteryGroupingId = String(row['productIdForGrouping']).trim();
            var mysteryType = String(row['type'] || '').trim().toLowerCase();
            if (!mysteryGroupingId) continue;
            index.mysterySkinTypeRows.push(row);
            index.mysterySkinTypeByGroupingProductId[mysteryGroupingId] = row;
            index.mysterySkinTypeByGroupingProductId[mysteryGroupingId.toLowerCase()] = row;
            if (mysteryType) addTo(index.mysterySkinRowsByType, mysteryType, row);
        }
    }

    /* Leagues - Tiers: the player-level tiers (Fly, Wasp, Bat, Fox, Hunter, Bear, Panther, Crocodile, Mammoth,
     * Kraken) and leaderboard scopes (country, world, friends); the level resolver filters non-level rows */
    function buildLeagueTiers(list: SectionRows, index: AgarConfigIndex): void {
        for (var i = 0; i < list.length; i++) {
            var row = list[i];
            if (!row || !row['leagueName']) continue;
            index.leagueTiers.push(row);
        }
    }

    /* Localization - Overrides: origin (product / UI localization key) -> override key, so the server can alias
     * keys (xp_boost_2x_1h_tag -> boost_1_hour) without changing the string table */
    function buildLocalizationOverrides(list: SectionRows, index: AgarConfigIndex): void {
        for (var i = 0; i < list.length; i++) {
            var row = list[i];
            if (row && row['origin'] && row['override']) {
                index.localizationOverrideByOrigin[String(row['origin'])] = String(row['override']);
            }
        }
    }

    /* Shop - Skin Groups (productIdForGrouping, productIdSkinFrom, productIdSkinTo): the ordered rows, by grouping
     * product and by each explicit range endpoint; progressive range membership is resolved later */
    function buildShopSkinGroups(list: SectionRows, index: AgarConfigIndex): void {
        for (var i = 0; i < list.length; i++) {
            var row = list[i];
            if (!row) continue;
            index.shopSkinGroups.push(row);
            if (row['productIdForGrouping']) {
                addTo(index.shopSkinGroupsByGroupingId, String(row['productIdForGrouping']), row);
            }
            var skinGroupEndpoints = [row['productIdSkinFrom'], row['productIdSkinTo']];
            for (var skinEndpointIndex = 0; skinEndpointIndex < skinGroupEndpoints.length; skinEndpointIndex++) {
                if (!skinGroupEndpoints[skinEndpointIndex]) continue;
                addTo(index.shopSkinGroupsByEndpointProductId, String(skinGroupEndpoints[skinEndpointIndex]), row);
            }
        }
    }

    /* Visual - Shop Skins Tabs (tabDescription "PREMIUM", tabName, tabOrder): in configured tab order, an invalid
     * or missing order after the configured rows, ties by description */
    function buildShopSkinsTabs(list: SectionRows, index: AgarConfigIndex): void {
        for (var i = 0; i < list.length; i++) {
            var row = list[i];
            if (!row || !row['tabDescription']) continue;
            index.skinTabs.push(row);
            index.skinTabByDescription[String(row['tabDescription'])] = row;
        }
        index.skinTabs.sort(function (a, b) {
            var aOrder = Number(a && a['tabOrder']);
            var bOrder = Number(b && b['tabOrder']);
            if (!Number.isFinite(aOrder)) aOrder = Number.MAX_SAFE_INTEGER;
            if (!Number.isFinite(bOrder)) bOrder = Number.MAX_SAFE_INTEGER;
            if (aOrder !== bOrder) return aOrder - bOrder;
            return String((a && a['tabDescription']) || '').localeCompare(String((b && b['tabDescription']) || ''));
        });
    }

    /* Visual - Skin Editor Colors (colorPositionId, rCell / gCell / bCell, rBorder / gBorder / bBorder): the
     * official editor palette (do NOT duplicate it with a hand-written CSS list), in position order */
    function buildSkinEditorColors(list: SectionRows, index: AgarConfigIndex): void {
        for (var i = 0; i < list.length; i++) {
            var row = list[i];
            if (!row || row['colorPositionId'] === undefined || row['colorPositionId'] === null) continue;
            index.skinEditorColors.push(row);
            index.skinEditorColorByPositionId[String(row['colorPositionId'])] = row;
        }
        index.skinEditorColors.sort(function (a, b) {
            return (Number(a && a['colorPositionId']) || 0) - (Number(b && b['colorPositionId']) || 0);
        });
    }

    function sectionTable(): readonly { section: string; build: SectionBuilder }[] {
        /*
         * The section table, in build order. Schemas of the sections indexed by one field:
         *   Wallet - Soft Purchases: id, currencyAmount, currencyProductId
         *   Wallet - Amount Variable Prices: actionCounter, from / to, purchaseId, referencePurchaseId (-> rules)
         *   Gameplay - Boosts: productId, type, multiplier, durationMins
         *   Shop - Boost Items: productIdToQuantify, purchaseId, bestDealSticker
         *   Potions - Types: potionId -> regular / premium / promotional
         *   Shop - Potions: productIdToQuantify -> exact purchaseId
         *   Visual - Potion Help: potionId -> configured reward-description metadata
         *   Wallet - Product Bundles: several rows share an id (50_coins_5_dna: coin x50, dna x5), so id -> rows
         *   Gameplay - Rush Boosts: productId -> addition; Shop - Rush Boosts: productIdToQuantify -> purchaseId / position
         *   Default Settings - Gameplay: one row per key with mode columns (free_for_all, party, battle_royale,
         *     rush_mode, teams, team_rush, experimental): do NOT flatten to one value
         *   Wallet - Products (WalletProductVO): id, type, visual, localizedName, productFamily; the key is `id`,
         *     do NOT change it to productId
         *   Visual - Products (VisualProductVO): productId, visualSource, imageType
         *   Gameplay - Equippable Skins: gameplay metadata apart from the shop's (a skin may be in the gameplay
         *     configuration while its shop presentation differs or is missing)
         *   Shop - Skins (ShopSkinItemVO): the wallet/gameplay product is productIdToQuantify, NOT the purchase id
         *   Visual - Tabs Associations: Shop - Skins.skinType -> skinType -> tabDescription -> Visual - Shop Skins Tabs;
         *     a skinType may belong to MORE THAN ONE tab (XMAS -> PREMIUM, XMAS -> XMAS)
         *   Wallet - Product Bundles Cond.: bundleId, productId, quantity (several rows per bundle)
         *   Default Settings - Custom Skins: brushSize*, skinBorderSize, operationStackSize, image / meta URL parts,
         *     maxSkinNameSize, outlineColorForEntryPoint, shouldAnimateSoftbody, isServiceActive*, autoSave*,
         *     createUserSkinsPurchaseID; `value` may be an experiment descriptor object
         */
        return [
            { section: 'Wallet - Soft Purchases', build: indexTruthyRows('softPurchaseById', 'id', false) },
            { section: 'Wallet - Amount Variable Prices', build: groupTruthyRows('amountVariablePricesByRef', 'referencePurchaseId') },
            { section: 'Gameplay - Boosts', build: indexTruthyRows('gameplayBoostByProductId', 'productId', false) },
            { section: 'Shop - Boost Items', build: indexTruthyRows('shopBoostByProductId', 'productIdToQuantify', false) },
            { section: 'Shop - Boost Categories', build: buildBoostCategories },
            { section: 'Potions - Timers', build: indexTruthyRows('potionTimerByProductId', 'potionId', false) },
            { section: 'Potions - Purchase For Slot', build: buildPotionPurchaseForSlot },
            { section: 'Potions - Types', build: indexTruthyRows('potionTypeByProductId', 'potionId', true) },
            { section: 'Shop - Potions', build: indexTruthyRows('shopPotionByProductId', 'productIdToQuantify', true) },
            { section: 'Visual - Potion Help', build: indexTruthyRows('visualPotionHelpByProductId', 'potionId', true) },
            { section: 'Wallet - Time-Variable Prices', build: buildTimeVariablePrices },
            { section: 'Timed Events', build: indexTruthyRows('timedEventById', 'id', false) },
            { section: 'Wallet - Bonuses and Rewards', build: indexTruthyRows('bonusRewardById', 'bonusId', false) },
            { section: 'Wallet - Product Bundles', build: groupTruthyRows('bundleProductsById', 'id') },
            { section: 'Visual - Quests', build: indexTruthyRows('visualQuestByType', 'questType', false) },
            { section: 'Gameplay - Rush Boosts', build: indexTruthyRows('rushGameplayByProductId', 'productId', true) },
            { section: 'Shop - Rush Boosts', build: indexTruthyRows('rushShopByProductId', 'productIdToQuantify', true) },
            { section: 'Subscriptions', build: indexTruthyRows('subscriptionByType', 'type', true) },
            { section: 'Subscriptions - Visual Rules', build: indexTruthyRows('subscriptionRuleById', 'ruleId', true) },
            { section: 'Default Settings - Party Mode', build: indexTruthyRows('partySettingByKey', 'key', true) },
            { section: 'Achievements', build: buildAchievements },
            { section: 'Battle Royale - Kill Reasons', build: groupTruthyRows('battleRoyaleKillReasonsByReason', 'reason') },
            { section: 'Visual - Leagues', build: buildVisualLeagues },
            { section: 'Visual - Minimap', build: indexKeyValueSection('visualMinimapSettingByKey') },
            { section: 'Visual - Reward Pop-Ups', build: indexKeyValueSection('rewardPopupByKey') },
            { section: 'Visual - Popup Priorities', build: buildPopupPriorities },
            { section: 'Visual - Help Settings', build: indexKeyValueSection('helpSettingByKey') },
            { section: 'Visual - Prod. Spine Animations', build: buildSpineAnimations },
            { section: 'Default Settings - Gameplay', build: indexKeyValueSection('gameplaySettingByKey') },
            { section: 'Default Settings - User', build: indexKeyValueSection('userSettingByKey') },
            { section: 'Default Settings - Controls', build: indexKeyValueSection('controlSettingByKey') },
            { section: 'Default Settings - Cell Color', build: buildCellColors },
            { section: 'Default Settings - Battle R.', build: indexKeyValueSection('battleRoyaleSettingByKey') },
            { section: 'Default Settings - Leagues', build: indexKeyValueSection('leagueSettingByKey') },
            { section: 'Default Settings - Comm.', build: indexKeyValueSection('commSettingByKey') },
            { section: 'Gameplay - Free Skins', build: buildFreeSkins },
            { section: 'Mystery Skins - Types', build: buildMysterySkinTypes },
            { section: 'Leagues - Tiers', build: buildLeagueTiers },
            { section: 'Localization - Overrides', build: buildLocalizationOverrides },
            { section: 'Wallet - Products', build: indexTruthyRows('walletProductById', 'id', true) },
            { section: 'Visual - Products', build: indexTruthyRows('visualProductById', 'productId', true) },
            { section: 'Gameplay - Equippable Skins', build: indexTruthyRows('gameplaySkinByProductId', 'productId', true) },
            { section: 'Shop - Skins', build: indexTruthyRows('shopSkinByProductId', 'productIdToQuantify', true) },
            { section: 'Shop - Skin Groups', build: buildShopSkinGroups },
            { section: 'Visual - Shop Skins Tabs', build: buildShopSkinsTabs },
            { section: 'Visual - Tabs Associations', build: groupTruthyRows('skinTabAssociationsBySkinType', 'skinType') },
            { section: 'Wallet - Product Bundles Cond.', build: groupTruthyRows('bundleConditionsByBundleId', 'bundleId') },
            { section: 'Default Settings - Custom Skins', build: indexTruthyRows('customSkinSettingByKey', 'key', true) },
            { section: 'Visual - Skin Editor Colors', build: buildSkinEditorColors }
        ];
    }
    var SECTION_BUILDERS = sectionTable();

    window.rebuildAgarConfigIndex = function () {
        if (typeof window.getAgarConfigSection !== 'function') {
            return null;
        }
        var index = emptyIndex();
        for (var s = 0; s < SECTION_BUILDERS.length; s++) {
            var value = window.getAgarConfigSection(SECTION_BUILDERS[s].section);
            SECTION_BUILDERS[s].build(Array.isArray(value) ? value : [], index);
        }
        window._agarConfigIndex = index;
        /* the envelope getAgarConfigSection reads first: a Shop catalog of another version is not live */
        var shown = window.GameConfiguration;
        window._agarConfigIndexSource =
            (shown && (typeof window._lmIsLiveGameConfiguration !== 'function' || window._lmIsLiveGameConfiguration(shown)) ? shown : null) ||
            window.LMAgarGameConfiguration || window.LMGameConfiguration || null;
        return index;
    };
})();


/*
 * Lazy accessor.
 */
window.getAgarConfigIndex =
    function () {
        /*
         * The index belongs to one live GameConfiguration object, and an index built
         * before any config loaded is empty: rebuild (and re-derive the config
         * globals) when the object changes, and never cache an empty index. The
         * shop's version picker replaces window.GameConfiguration directly: a
         * browsed library version or custom URL is the Shop's view only and never
         * becomes the index source (#253 A1-01, _lmIsLiveGameConfiguration).
         */
        var shownGc = window.GameConfiguration;
        var gc: LmGameConfiguration | null =
            (shownGc && (typeof window._lmIsLiveGameConfiguration !== 'function' || window._lmIsLiveGameConfiguration(shownGc)) ? shownGc : null) ||
            window.LMAgarGameConfiguration ||
            window.LMGameConfiguration ||
            null;

        if (
            window._agarConfigIndex &&
            gc &&
            window._agarConfigIndexSource === gc &&
            (!gc.gameConfig || window._lmGameConfigInitSource === gc || window._lmGameConfigInitFailed === gc)
        ) {
            return window._agarConfigIndex;
        }

        var _sectionsPending = !!(
            gc &&
            gc.gameConfig &&
            window._lmGameConfigInitSource !== gc &&
            /* An init that threw for this object would throw again on every
             * lookup: only the ready hooks or a new config object retry it. */
            window._lmGameConfigInitFailed !== gc
        );
        if (_sectionsPending && typeof _initGameConfigSections === 'function') {
            _initGameConfigSections(gc);
            _sectionsPending = false;
        }

        var index =
            window._agarConfigIndexSource === gc &&
            window._agarConfigIndex &&
            !_sectionsPending
                ? window._agarConfigIndex
                : window.rebuildAgarConfigIndex();

        window._agarConfigIndexSource = _sectionsPending ? null : gc;
        if (!gc || _sectionsPending) {
            window._agarConfigIndex = null;
        }
        return index;
    };
window._lmCore_config_index = true;
