// @ts-check
/* config-products.js — GameConfiguration soft purchase prices, rewards and bundles, boosts, potions and product / reward
 * formatting. Moved unchanged from config-economy.js (#80 G7).
 */


/*
 * Exact soft-purchase row.
 */
window.getAgarSoftPurchaseInfo =
    /** @param {string | number} purchaseId */
    function (
        purchaseId: string | number
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !purchaseId
        ) {
            return null;
        }

        return (
            index
                .softPurchaseById[
                    purchaseId
                ] ||
            null
        );
    };


/*
 * Resolve a referencePurchaseId through Wallet - Amount Variable Prices.
 *
 * Checks the user's action counters against the configured [from, to) range
 * for each rule. Returns the specific purchaseId that matches, or falls back
 * to the referencePurchaseId itself if no rule matches.
 *
 * Example:
 *   resolveAmountVariablePrice("1_create_skin_token_variable")
 *     → "1_create_skin_token_first_skin"   (when skinsCreated == 0)
 *     → "1_create_skin_token_variable"     (when skinsCreated >= 1)
 */
window.resolveAmountVariablePrice =
    /** @param {string | number} referencePurchaseId */
    function (
        referencePurchaseId: string | number
    ) {
        if (
            !referencePurchaseId
        ) {
            return referencePurchaseId;
        }

        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .amountVariablePricesByRef
        ) {
            return referencePurchaseId;
        }

        var rules =
            index
                .amountVariablePricesByRef[
                    referencePurchaseId
                ];

        if (
            !rules ||
            !rules.length
        ) {
            return referencePurchaseId;
        }

        /*
         * Read the user's action counters.
         */
        /** @type {{ [name: string]: unknown }} */ var counters: { [name: string]: unknown } =
            (
                window.legendmod &&
                window.legendmod.user &&
                window.legendmod.user
                    .actionCounters
            ) ||
            {};

        for (
            var ri = 0;
            ri < rules.length;
            ri++
        ) {
            var rule =
                rules[ri];

            if (
                !rule ||
                !rule.actionCounter ||
                !rule.purchaseId
            ) {
                continue;
            }

            /*
             * Map config counter names to protobuf fields.
             *
             * Config uses "skins_created";
             * protobuf uses "skinsCreated".
             */
            var counterName =
                String(
                    rule.actionCounter
                );

            var counterValue = 0;

            if (
                counterName ===
                    'skins_created'
            ) {
                counterValue =
                    Number(
                        counters
                            .skinsCreated
                    ) || 0;
            } else if (
                counterName ===
                    'potions_obtained'
            ) {
                counterValue =
                    Number(
                        counters
                            .potionsObtained
                    ) || 0;
            } else if (
                counterName ===
                    'quests_completed'
            ) {
                counterValue =
                    Number(
                        counters
                            .questsCompleted
                    ) || 0;
            } else {
                /*
                 * Generic fallback:
                 * try direct camelCase match.
                 */
                counterValue =
                    Number(
                        counters[
                            counterName
                        ]
                    ) || 0;
            }

            var from =
                Number(
                    rule.from
                ) || 0;

            var to =
                Number(
                    rule.to
                );

            /*
             * The range is [from, to).
             * If `to` is absent / NaN, treat the rule
             * as unbounded above.
             */
            if (
                counterValue >= from &&
                (
                    isNaN(to) ||
                    counterValue < to
                )
            ) {
                return String(
                    rule.purchaseId
                );
            }
        }

        /*
         * No rule matched → use the reference
         * (normal/variable) purchase itself.
         */
        return referencePurchaseId;
    };


/*
 * Resolve the final purchaseId for custom-skin creation.
 *
 * Chain:
 *   1.  Default Settings - Custom Skins → createUserSkinsPurchaseID
 *   2.  If the value is an experiment object, use configDefault
 *       (we do not pick experiment branches ourselves)
 *   3.  Pass through resolveAmountVariablePrice()
 *   4.  Return the specific purchaseId
 */
window.getAgarCustomSkinPurchaseId =
    function () {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index
        ) {
            return null;
        }

        /*
         * Step 1: Read the base purchaseId
         * from Default Settings - Custom Skins.
         */
        var setting =
            index
                .customSkinSettingByKey[
                    'createUserSkinsPurchaseID'
                ];

        var basePurchaseId =
            null;

        if (setting) {
            var val: LmAgarConfigValue =
                setting.value;

            if (
                typeof val ===
                    'string'
            ) {
                /*
                 * Plain string value.
                 */
                basePurchaseId =
                    val;
            } else if (
                val &&
                typeof val ===
                    'object'
            ) {
                /*
                 * Experiment descriptor.
                 *
                 * Use configDefault (Control)
                 * as the safe fallback.
                 *
                 * We do NOT pick A/B ourselves.
                 */
                basePurchaseId =
                    String(
                        /* the live descriptor names it 'default' */
                        val.default ||
                        val.configDefault ||
                        val.Control ||
                        val.A ||
                        ''
                    ) ||
                    null;
            }
        }

        if (
            !basePurchaseId
        ) {
            return null;
        }

        /*
         * Step 2: Resolve through Amount
         *         Variable Prices.
         */
        return window
            .resolveAmountVariablePrice(
                basePurchaseId
            );
    };


/*
 * All products contained in one configured bundle.
 */
window.getAgarBundleProducts =
    /** @param {string | number} bundleId */
    function (
        bundleId: string | number
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !bundleId
        ) {
            return [];
        }

        return (
            index
                .bundleProductsById[
                    bundleId
                ] ||
            []
        );
    };


/*
 * Resolve bonusId → reward bundle → products.
 */
window.getAgarRewardInfo =
    /** @param {string | number} bonusId */
    function (
        bonusId: string | number
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !bonusId
        ) {
            return null;
        }

        var bonus =
            index
                .bonusRewardById[
                    bonusId
                ] ||
            null;

        if (!bonus) {
            return null;
        }

        return {
            bonusId:
                bonus.bonusId,

            bundleId:
                bonus.bundleId,

            productUpdateOrigin:
                bonus
                    .productUpdateOrigin ||
                '',

            products:
                window
                    .getAgarBundleProducts(
                        bonus.bundleId
                    ),

            raw:
                bonus
        };
    };


window.formatAgarDurationSeconds =
    /** @param {unknown} seconds @param {unknown} compact */
    function (
        seconds: unknown,
        compact: unknown
    ) {
        var total =
            Math.max(
                0,
                Math.floor(
                    Number(
                        seconds
                    ) || 0
                )
            );

        var days =
            Math.floor(
                total /
                86400
            );

        total %=
            86400;

        var hours =
            Math.floor(
                total /
                3600
            );

        total %=
            3600;

        var minutes =
            Math.floor(
                total /
                60
            );

        var secs =
            total %
            60;


        if (compact) {
            if (days > 0) {
                return ( lmT('game1.unit.d', days) + ' ' + lmT('game1.unit.h', hours) );
            }

            if (hours > 0) {
                return ( lmT('game1.unit.h', hours) + ' ' + lmT('game1.unit.m', minutes) );
            }

            if ( minutes > 0 ) { return ( lmT('game1.unit.m', minutes) ); } return ( lmT('game1.unit.s', secs) );
        }


        var parts = [];

        if (days) {
            parts.push( lmT('game1.unit.d', days) );
        }

        if (
            hours ||
            days
        ) {
            parts.push( lmT('game1.unit.h', String(hours).padStart(2, '0')) );
        }

        parts.push( lmT('game1.unit.m', String(minutes).padStart(2, '0')) );

        parts.push( lmT('game1.unit.s', String(secs).padStart(2, '0')) );

        return parts.join(
            ' '
        );
    };


window.formatAgarCurrency =
    /** @param {unknown} amount @param {unknown} currency */
    function (
        amount: unknown,
        currency: unknown
    ) {
        if (
            amount ===
                undefined ||
            amount === null
        ) {
            return '';
        }

        if (
            currency ===
            'coin'
        ) {
            return (
                '💰 ' +
                amount
            );
        }

        if (
            currency ===
            'dna'
        ) {
            return (
                '🧬 ' +
                amount
            );
        }

        return (
            String(
                amount
            ) +
            (
                currency
                    ? (
                        ' ' +
                        currency
                    )
                    : ''
            )
        );
    };


/*
 * Resolve ONE boost from all three relevant config sections.
 */
window.getAgarBoostInfo =
    /** @param {string | number} productId */
    function (
        productId: string | number
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !productId
        ) {
            return null;
        }

        var gameplay =
            index
                .gameplayBoostByProductId[
                    productId
                ] ||
            null;

        var shop =
            index
                .shopBoostByProductId[
                    productId
                ] ||
            null;

        if (
            !gameplay &&
            !shop
        ) {
            return null;
        }

        var purchaseId =
            shop &&
            shop.purchaseId
                ? shop
                    .purchaseId
                : null;

        var purchase =
            purchaseId
                ? (
                    index
                        .softPurchaseById[
                            purchaseId
                        ] ||
                    null
                )
                : null;


        /*
         * Match this boost to its Shop - Boost Category.
         *
         * shopId is type + '_boost' (xp_boost, mass_boost).
         * Category position maps to multiplier:
         *   position 1 = 2x, position 2 = 3x.
         */
        var boostMultiplier =
            gameplay
                ? (
                    Number(
                        gameplay
                            .multiplier
                    ) || 1
                )
                : 1;

        var boostType =
            gameplay
                ? gameplay.type
                : (
                    String(
                        productId
                    )
                        .indexOf(
                            'mass_'
                        ) === 0
                        ? 'mass'
                        : 'xp'
                );

        var category = null;

        if (
            index
                .boostCategoryByShopId
        ) {
            var catShopId =
                boostType + '_boost';

            var catList =
                index
                    .boostCategoryByShopId[
                        catShopId
                    ];

            if (
                catList
            ) {
                /*
                 * Match multiplier to position:
                 * position 1 = 2x, position 2 = 3x.
                 */
                var catPosition =
                    boostMultiplier - 1;

                for (
                    var ci = 0;
                    ci < catList.length;
                    ci++
                ) {
                    if (
                        Number(
                            catList[ci]
                                .position
                        ) ===
                        catPosition
                    ) {
                        category =
                            catList[ci];
                        break;
                    }
                }
            }
        }


        return {
            productId:
                productId,

            purchaseId:
                purchaseId,

            type:
                boostType,

            multiplier:
                boostMultiplier,

            durationMins:
                gameplay
                    ? (
                        Number(
                            gameplay
                                .durationMins
                        ) || 0
                    )
                    : 0,

            price:
                purchase
                    ? (
                        Number(
                            purchase
                                .currencyAmount
                        ) || 0
                    )
                    : null,

            currency:
                purchase
                    ? purchase
                        .currencyProductId
                    : null,

            bestDeal:
                !!(
                    shop &&
                    String(
                        shop
                            .bestDealSticker
                    )
                        .toUpperCase() ===
                        'YES'
                ),

            /*
             * Official Shop - Boost Category presentation.
             */
            categoryTitle:
                category
                    ? category.title
                    : null,

            categoryDescription:
                category
                    ? category.description
                    : null,

            categoryImage:
                category
                    ? category.image
                    : null,

            categoryPosition:
                category
                    ? (
                        Number(
                            category
                                .position
                        ) || 0
                    )
                    : null,

            rawGameplay:
                gameplay,

            rawShop:
                shop,

            rawPurchase:
                purchase,

            rawCategory:
                category
        };
    };


/*
 * Full configured boost catalogue.
 */
window.getAgarBoostCatalog =
    function () {
        /* server JSON: anything but an array is rejected below */
        var gameplay =
            window
                .getAgarConfigSection(
                    'Gameplay - Boosts'
                ) as LmAgarConfigRows | null;

        if (
            !Array.isArray(
                gameplay
            )
        ) {
            return [];
        }

        var result = [];

        for (
            var i = 0;
            i < gameplay.length;
            i++
        ) {
            if (
                !gameplay[i] ||
                !gameplay[i]
                    .productId
            ) {
                continue;
            }

            var info =
                window
                    .getAgarBoostInfo(
                        gameplay[i]
                            .productId
                    );

            if (
                info &&
                info.purchaseId &&
                info.currency != null &&
                info.price != null
            ) {
                result.push(
                    info
                );
            }
        }


        /*
         * Mass first, then XP.
         * Within each type:
         * multiplier then duration.
         */
        result.sort(
            function (
                a,
                b
            ) {
                if (
                    a.type !==
                    b.type
                ) {
                    return (
                        a.type ===
                            'mass'
                            ? -1
                            : 1
                    );
                }

                if (
                    a.multiplier !==
                    b.multiplier
                ) {
                    return (
                        a.multiplier -
                        b.multiplier
                    );
                }

                return (
                    a.durationMins -
                    b.durationMins
                );
            }
        );

        return result;
    };


/*
 * Return the official boost category rows for a given boost type.
 *
 * boostType is 'xp' or 'mass'.
 * Returns an array of category objects sorted by position,
 * or an empty array if the section is unavailable.
 */
window.getAgarBoostCategories =
    /** @param {unknown} boostType */
    function (
        boostType: unknown
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .boostCategoryByShopId
        ) {
            return [];
        }

        var shopId =
            String(
                boostType || ''
            )
                .toLowerCase() +
            '_boost';

        return (
            index
                .boostCategoryByShopId[
                    shopId
                ] ||
            []
        );
    };


/*
 * Resolve a localization key through
 * Localization - Overrides.
 *
 * If the key has an official override, the override
 * key is returned.  Otherwise the original key is
 * returned unchanged.
 *
 * This is a key-to-key alias resolver, not a
 * string-localization function.  It tells callers
 * which canonical localization key to look up in
 * their string table.
 *
 * Example:
 *   resolveLocalizationKey('xp_boost_2x_1h_tag')
 *     → 'boost_1_hour'
 */
window.resolveLocalizationKey =
    /** @param {string} key */
    function (
        key: string
    ) {
        if (
            !key
        ) {
            return key;
        }

        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .localizationOverrideByOrigin
        ) {
            return key;
        }

        var override =
            index
                .localizationOverrideByOrigin[
                    key
                ];

        return (
            override != null
                ? override
                : key
        );
    };


window.normalizeAgarPotionSlot =
    /** @param {string | number} slot */
    function (
        slot: string | number
    ) {
        if (
            typeof slot ===
                'string' &&
            slot.indexOf(
                'slot_'
            ) === 0
        ) {
            return slot;
        }

        /* parseInt reads a number as its text */
        var number =
            parseInt(
                /** @type {string} */ ((slot) as string),
                10
            );

        if (!number) {
            return '';
        }

        return (
            'slot_' +
            number
        );
    };


/*
 * Resolve potion slot purchase AND calculate CURRENT brew-skip price.
 *
 * This is the official formula:
 *
 *   elapsed =
 *       totalBrewSeconds -
 *       secondsRemaining
 *
 *   parts =
 *       floor(
 *           elapsed /
 *           (everyXMins * 60)
 *       )
 *
 *   currentPrice =
 *       basePrice -
 *       parts *
 *       decreaseCurrencyAmountBy
 *
 * Do NOT linearly interpolate the price.
 */
window.getAgarPotionInfo =
    /** @param {string | number} potionId @param {unknown} slot @param {unknown} secondsRemaining */
    function (
        potionId: string | number,
        slot: unknown,
        secondsRemaining: unknown
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !potionId
        ) {
            return null;
        }


        var slotName =
            window
                .normalizeAgarPotionSlot(
                    slot
                );


        var timer =
            index
                .potionTimerByProductId[
                    potionId
                ] ||
            null;


        var slotPurchase =
            slotName
                ? (
                    index
                        .potionPurchaseByKey[
                            potionId +
                            '|' +
                            slotName
                        ] ||
                    null
                )
                : null;


        var purchaseId =
            slotPurchase &&
            slotPurchase
                .purchaseId
                ? slotPurchase
                    .purchaseId
                : null;


        var purchase =
            purchaseId
                ? (
                    index
                        .softPurchaseById[
                            purchaseId
                        ] ||
                    null
                )
                : null;


        var variable =
            purchaseId
                ? (
                    index
                        .timeVariablePriceByPurchaseId[
                            purchaseId
                        ] ||
                    null
                )
                : null;

        /* Official getPriceForSkip uses the first time-variable row whose
         * timedEventId is "potionSkipBrew" for every potion and slot. */
        if (
            !variable &&
            index.timeVariablePriceByEventId &&
            index.timeVariablePriceByEventId.potionSkipBrew &&
            index.timeVariablePriceByEventId.potionSkipBrew.length
        ) {
            variable =
                index.timeVariablePriceByEventId.potionSkipBrew[0];
        }


        var totalSeconds =
            timer
                ? (
                    (
                        Number(
                            timer
                                .timeToBrewMins
                        ) || 0
                    ) *
                    60
                )
                : 0;


        var currentPrice =
            purchase
                ? (
                    Number(
                        purchase
                            .currencyAmount
                    ) || 0
                )
                : null;


        if (
            currentPrice != null &&
            variable &&
            totalSeconds > 0 &&
            Number.isFinite(
                Number(
                    secondsRemaining
                )
            )
        ) {
            var remaining =
                Math.max(
                    0,
                    Number(
                        secondsRemaining
                    )
                );


            var elapsed =
                Math.max(
                    0,
                    totalSeconds -
                    remaining
                );


            var intervalSeconds =
                (
                    Number(
                        variable
                            .everyXMins
                    ) || 0
                ) *
                60;


            if (
                intervalSeconds >
                0
            ) {
                var parts =
                    Math.floor(
                        elapsed /
                        intervalSeconds
                    );


                currentPrice -=
                    parts *
                    (
                        Number(
                            variable
                                .decreaseCurrencyAmountBy
                        ) || 0
                    );
            }
        }


        if (
            currentPrice !==
                null &&
            currentPrice !==
                undefined
        ) {
            currentPrice =
                Math.max(
                    0,
                    Number(
                        currentPrice
                    ) ||
                    0
                );
        }


        return {
            potionId:
                potionId,

            slot:
                slotName,

            totalBrewSeconds:
                totalSeconds,

            purchaseId:
                purchaseId,

            basePrice:
                purchase
                    ? (
                        Number(
                            purchase
                                .currencyAmount
                        ) || 0
                    )
                    : null,

            currentPrice:
                currentPrice,

            currency:
                purchase
                    ? purchase
                        .currencyProductId
                    : null,

            priceDecreaseEveryMins:
                variable
                    ? (
                        Number(
                            variable
                                .everyXMins
                        ) || 0
                    )
                    : 0,

            priceDecreaseAmount:
                variable
                    ? (
                        Number(
                            variable
                                .decreaseCurrencyAmountBy
                        ) || 0
                    )
                    : 0,

            rawTimer:
                timer,

            rawSlotPurchase:
                slotPurchase,

            rawPurchase:
                purchase,

            rawVariablePrice:
                variable
        };
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * PREMIUM POTION SHOP
 * ═════════════════════════════════════════════════════════════════════════════
 */


window.getAgarPremiumPotionInfo =
    /** @param {unknown} potionId @returns {LmPremiumPotionInfo | null} */
    function (potionId: unknown): LmPremiumPotionInfo | null {
        var id = String(potionId || '').trim();
        if (!id) return null;

        var index = window.getAgarConfigIndex();
        if (!index) return null;

        var typeRow = (index.potionTypeByProductId && index.potionTypeByProductId[id])
            ? index.potionTypeByProductId[id] : null;

        var shopRow = (index.shopPotionByProductId && index.shopPotionByProductId[id])
            ? index.shopPotionByProductId[id] : null;

        var visualRow = (index.visualPotionHelpByProductId && index.visualPotionHelpByProductId[id])
            ? index.visualPotionHelpByProductId[id] : null;

        if (!typeRow && !shopRow && !visualRow) return null;

        var purchaseId = (shopRow && shopRow.purchaseId)
            ? String(shopRow.purchaseId).trim() : '';

        var purchase = (purchaseId && index.softPurchaseById)
            ? (index.softPurchaseById[purchaseId] || null) : null;

        var price = (purchase && purchase.currencyAmount !== undefined && purchase.currencyAmount !== null)
            ? Number(purchase.currencyAmount) : null;
        if (price !== null && !Number.isFinite(price)) price = null;

        var orderInShop = (shopRow && shopRow.orderInShop !== undefined && shopRow.orderInShop !== null)
            ? Number(shopRow.orderInShop) : 999;
        if (!Number.isFinite(orderInShop)) orderInShop = 999;

        var skinPieces = (visualRow && visualRow.skinPieces !== undefined && visualRow.skinPieces !== null)
            ? Number(visualRow.skinPieces) : 0;
        if (!Number.isFinite(skinPieces)) skinPieces = 0;

        var minSpecialPieces = (visualRow && visualRow.minSpecialPieces !== undefined && visualRow.minSpecialPieces !== null)
            ? Number(visualRow.minSpecialPieces) : 0;
        if (!Number.isFinite(minSpecialPieces)) minSpecialPieces = 0;

        var coinText = (visualRow && visualRow.coinText)
            ? String(visualRow.coinText).trim() : '';
        if (coinText.toLowerCase() === 'na') coinText = '';

        return {
            productId: id,
            type: (typeRow && typeRow.type) ? String(typeRow.type) : '',
            purchaseId: purchaseId,
            price: price,
            currency: (purchase && purchase.currencyProductId) ? String(purchase.currencyProductId) : '',
            family: (purchase && purchase.family) ? String(purchase.family) : '',
            orderInShop: orderInShop,
            visibility: (shopRow && shopRow.visibility) ? String(shopRow.visibility) : '',
            coinText: coinText,
            skinPieces: Math.max(0, skinPieces),
            minSpecialPieces: Math.max(0, minSpecialPieces),
            rawType: typeRow,
            rawShop: shopRow,
            rawPurchase: purchase,
            rawVisualHelp: visualRow
        };
    };


window.getAgarPremiumPotionCatalog =
    function () {
        var index = window.getAgarConfigIndex();
        if (!index || !index.shopPotionByProductId) return [];

        /** @type {LmPremiumPotionInfo[]} the potion infos (built from the server config) */
        var result: LmPremiumPotionInfo[] = [];

        Object.keys(index.shopPotionByProductId).forEach(function (productId) {
            var info = window.getAgarPremiumPotionInfo(productId);
            if (!info || info.type !== 'premium') return;

            var visibility = String(info.visibility || '').trim().toLowerCase();
            if (visibility && visibility !== 'default' && visibility !== 'visible') return;

            result.push(info);
        });

        result.sort(function (a, b) {
            return (Number(a.orderInShop) || 999) - (Number(b.orderInShop) || 999);
        });

        return result;
    };


window.buyAgarPremiumPotion =
    /** @param {unknown} productId */
    function (productId: unknown) {
        if (typeof window.validateShopIntegrity === 'function' &&
            !window.validateShopIntegrity('buy premium potion')) {
            return false;
        }

        const info = window.getAgarPremiumPotionInfo(productId);

        if (!info || info.type !== 'premium' || !info.purchaseId) {
            console.error('[LM POTION] Premium potion purchase configuration unavailable:', productId);
            if (window.toastr) toastr.error(_lmG1tag('game1.tag.potion', 'game1.shop.noConfig'));
            return false;
        }

        if (typeof window.softPurchase !== 'function') {
            if (window.toastr) toastr.error(_lmG1tag('game1.tag.potion', 'game1.shop.noTransport'));
            return false;
        }

        if (typeof window._lmHasPendingSoftPurchase === 'function' &&
            window._lmHasPendingSoftPurchase(info.purchaseId)) {
            if (window.toastr) toastr.info(_lmG1tag('game1.tag.potion', 'game1.shop.pendingThis'));
            return false;
        }

        /** @param {unknown} state @param {unknown} extra */
        function dispatchState(state: unknown, extra: unknown) {
            try {
                document.dispatchEvent(new CustomEvent('lm-premium-potion-purchase-finished', {
                    detail: { state: state, info: info, extra: extra || null }
                }));
            } catch (eventError) {}
        }

        return window.softPurchase(info.purchaseId, {
            kind: 'premium-potion',
            productId: info.productId,
            purchaseId: info.purchaseId,
            config: info,

            onSuccess: /** @param {unknown} response @param {unknown} pendingPurchase */ function (response: unknown, pendingPurchase: unknown) {
                var openSent = false;

                try {
                    if (window.application &&
                        typeof window.application.openPotionForProduct === 'function') {
                        openSent = window.application.openPotionForProduct(info.productId) !== false;
                    } else if (typeof window.openPotionForProduct === 'function') {
                        openSent = window.openPotionForProduct(info.productId) !== false;
                    }
                } catch (openError) {
                    console.error('[LM POTION] Automatic open failed:', openError);
                    openSent = false;
                }

                if (window.toastr) {
                    if (openSent) {
                        toastr.success(_lmG1tag('game1.tag.potion', 'game1.potion.bought'));
                    } else {
                        toastr.warning(_lmG1tag('game1.tag.potion', 'game1.potion.boughtNoOpen'));
                    }
                }

                dispatchState('success', {
                    response: response,
                    pendingPurchase: pendingPurchase,
                    openSent: openSent
                });
            },

            onFailure: /** @param {unknown} result @param {unknown} response @param {unknown} pendingPurchase */ function (result: unknown, response: unknown, pendingPurchase: unknown) {
                console.warn('[LM POTION] Purchase failed:', {
                    productId: info.productId,
                    purchaseId: info.purchaseId,
                    result: result,
                    response: response
                });

                if (window.toastr) {
                    if (Number(result) === 2) {
                        toastr.error(_lmG1tag('game1.tag.potion', 'game1.shop.notEnoughOf', [_lmG1e(info.currency || lmT('game1.shop.currency'))]));
                    } else if (Number(result) === 3) {
                        toastr.error(_lmG1tag('game1.tag.potion', 'game1.potion.unavailable'));
                    } else {
                        toastr.warning(_lmG1tag('game1.tag.potion', 'game1.purchase.failed'));
                    }
                }

                dispatchState('failure', {
                    result: result, response: response, pendingPurchase: pendingPurchase
                });
            },

            onTimeout: /** @param {unknown} pendingPurchase */ function (pendingPurchase: unknown) {
                console.warn('[LM POTION] Purchase timeout:', info.productId);
                if (window.toastr) toastr.warning(_lmG1tag('game1.tag.potion', 'game1.shop.noResponse'));
                dispatchState('timeout', { pendingPurchase: pendingPurchase });
            }
        });
    };



window.formatAgarProduct =
    /** @param {unknown} productId @param {unknown} quantity */
    function (
        productId: unknown,
        quantity: unknown
    ) {
        var qty =
            Number(
                quantity
            );

        if (
            !Number.isFinite(
                qty
            )
        ) {
            qty = 1;
        }


        if (
            productId ===
            'coin'
        ) {
            return ( '💰 ' + lmT('game1.product.coins', qty) );
        }


        if (
            productId ===
            'dna'
        ) {
            return ( '🧬 ' + lmT('game1.product.dna', qty) );
        }


        var boost =
            window
                .getAgarBoostInfo(
                    productId
                );


        if (boost) {
            return (
                (
                    boost.type ===
                        'mass'
                        ? '⚡ '
                        : '⭐ '
                ) +
                boost.multiplier +
                'x ' +
                (
                    lmT(boost.type === 'mass' ? 'game1.product.mass' : 'game1.product.xp')
                ) +
                ' (' +
                window
                    .formatAgarDurationSeconds(
                        boost
                            .durationMins *
                            60,
                        true
                    ) +
                ')' +
                (
                    qty > 1
                        ? (
                            ' ×' +
                            qty
                        )
                        : ''
                )
            );
        }


        if (
            typeof productId ===
                'string' &&
            productId.indexOf(
                'skin_'
            ) === 0
        ) {
            var skinName =
                productId
                    .replace(
                        /^skin_/,
                        ''
                    )
                    .replace(
                        /_/g,
                        ' '
                    )
                    .replace(
                        /\b\w/g,
                        function (c) {
                            return c
                                .toUpperCase();
                        }
                    );

            return (
                '🎨 ' +
                skinName +
                (
                    qty > 1
                        ? (
                            ' ×' +
                            qty
                        )
                        : ''
                )
            );
        }


        return (
            String(
                productId ||
                'product'
            )
                .replace(
                    /_/g,
                    ' '
                ) +
            (
                qty > 1
                    ? (
                        ' ×' +
                        qty
                    )
                    : ''
            )
        );
    };


window.formatAgarReward =
    /** @param {unknown} bonusId */
    function (
        bonusId: unknown
    ) {
        var reward: { products: LmAgarConfigRows } | null =
            window
                .getAgarRewardInfo(
                    bonusId
                );

        if (
            !reward ||
            !reward
                .products
                .length
        ) {
            return '';
        }


        var parts = [];

        for (
            var i = 0;
            i < reward
                .products
                .length;
            i++
        ) {
            var product =
                reward
                    .products[
                        i
                    ];

            parts.push(
                window
                    .formatAgarProduct(
                        product
                            .productId,
                        product
                            .quantity
                    )
            );
        }


        return parts.join(
            ' + '
        );
    };

window._lmCore_config_products = true;
