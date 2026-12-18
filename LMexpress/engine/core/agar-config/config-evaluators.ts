// @ts-check
/* config-evaluators.js — GameConfiguration rush boost, subscription and VIP evaluators (with the VIP runtime listeners).
 * Extracted from LMexpress/engine/ogario.v4.js (L14880-L18761); the index accessor, value parsing,
 * catalog and party pieces moved to config-index.js, config-values.js, config-catalog.js and
 * config-party.js (#80 D3).
 */


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * EXTENDED GAMECONFIGURATION RESOLVERS
 * ═════════════════════════════════════════════════════════════════════════════
 */


/*
 * ─────────────────────────────────────────────────────────────────────────────
 * RUSH BOOST
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Resolve:
 *
 *      Gameplay - Rush Boosts
 *              +
 *      Shop - Rush Boosts
 *              +
 *      Wallet - Soft Purchases
 *
 * into one useful object.
 */
window.getAgarRushBoostInfo =
    function (
        /** @type {unknown} */ productId: unknown
    ) {
        var id =
            String(
                productId || ''
            ).trim();

        if (!id) {
            return null;
        }

        var index =
            window
                .getAgarConfigIndex();

        if (!index) {
            return null;
        }

        var gameplay =
            index
                .rushGameplayByProductId
                ? (
                    index
                        .rushGameplayByProductId[
                            id
                        ] ||
                    null
                )
                : null;

        var shop =
            index
                .rushShopByProductId
                ? (
                    index
                        .rushShopByProductId[
                            id
                        ] ||
                    null
                )
                : null;

        if (
            !gameplay &&
            !shop
        ) {
            return null;
        }

        var purchaseId =
            shop &&
            shop['purchaseId']
                ? String(
                    shop['purchaseId']
                )
                : '';

        var purchase =
            (
                purchaseId &&
                index.softPurchaseById
            )
                ? (
                    index
                        .softPurchaseById[
                            purchaseId
                        ] ||
                    null
                )
                : null;

        var addition =
            gameplay &&
            gameplay['addition'] !==
                undefined &&
            gameplay['addition'] !==
                null
                ? Number(
                    gameplay['addition']
                )
                : 0;

        if (
            !Number.isFinite(
                addition
            )
        ) {
            addition =
                0;
        }

        var price =
            purchase &&
            purchase['currencyAmount'] !==
                undefined &&
            purchase['currencyAmount'] !==
                null
                ? Number(
                    purchase['currencyAmount']
                )
                : null;

        if (
            price !== null &&
            !Number.isFinite(
                price
            )
        ) {
            price =
                null;
        }

        return {
            productId:
                id,

            addition:
                addition,

            purchaseId:
                purchaseId,

            price:
                price,

            currency:
                purchase &&
                purchase['currencyProductId']
                    ? String(
                        purchase['currencyProductId']
                    )
                    : '',

            family:
                purchase &&
                purchase['family']
                    ? String(
                        purchase['family']
                    )
                    : '',

            position:
                shop &&
                shop['position']
                    ? String(
                        shop['position']
                    )
                    : '',

            visibility:
                shop &&
                shop['visibility']
                    ? String(
                        shop['visibility']
                    )
                    : '',

            rawGameplay:
                gameplay,

            rawShop:
                shop,

            rawPurchase:
                purchase
        };
    };


/*
 * Return every configured Rush boost.
 */
window.getAgarRushBoostCatalog =
    function () {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .rushGameplayByProductId
        ) {
            return [];
        }

        /** @type {LmRushBoostInfo[]} */
        var result: LmRushBoostInfo[] =
            [];

        Object
            .keys(
                index
                    .rushGameplayByProductId
            )
            .forEach(
                function (
                    productId
                ) {
                    var info =
                        window
                            .getAgarRushBoostInfo(
                                productId
                            );

                    if (info) {
                        result.push(
                            info
                        );
                    }
                }
            );

        result.sort(
            function (
                a,
                b
            ) {
                /** @type {Record<string, number>} */
                var order: Record<string, number> = {
                    left:
                        0,

                    right:
                        1
                };

                var aOrder =
                    order[
                        a.position
                    ];

                var bOrder =
                    order[
                        b.position
                    ];

                if (
                    aOrder ===
                    undefined
                ) {
                    aOrder =
                        99;
                }

                if (
                    bOrder ===
                    undefined
                ) {
                    bOrder =
                        99;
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

                return (
                    (
                        Number(
                            a.addition
                        ) ||
                        0
                    ) -
                    (
                        Number(
                            b.addition
                        ) ||
                        0
                    )
                );
            }
        );

        return result;
    };


/*
 * Buy one configured Rush boost.
 *
 * IMPORTANT:
 *
 * There is deliberately NO raw protobuf table here.
 *
 * window.softPurchase() already owns:
 *
 *      application.softPurchase()
 *      opcode 70 fallback
 *      pending-purchase tracking
 *      success/failure callbacks
 *      timeout callbacks
 */
window.buyAgarRushBoost =
    function (
        /** @type {unknown} */ productId: unknown
    ) {
        if (
            typeof window
                .validateShopIntegrity ===
                'function' &&
            !window
                .validateShopIntegrity(
                    'buy rush boost'
                )
        ) {
            return false;
        }

        const info =
            window
                .getAgarRushBoostInfo(
                    productId
                );

        if (
            !info ||
            !info.purchaseId
        ) {
            console.error(
                '[LM RUSH] Configured purchase was not found:',
                productId
            );

            if (
                window.toastr
            ) {
                toastr.error(
                    _lmG1tag('game1.tag.rushBoost', 'game1.shop.noConfig')
                );
            }

            return false;
        }

        if (
            typeof window
                .softPurchase !==
                'function'
        ) {
            console.error(
                '[LM RUSH] softPurchase() is unavailable.'
            );

            if (
                window.toastr
            ) {
                toastr.error(
                    _lmG1tag('game1.tag.rushBoost', 'game1.shop.noTransport')
                );
            }

            return false;
        }

        if (
            typeof window
                ._lmHasPendingSoftPurchase ===
                'function' &&
            window
                ._lmHasPendingSoftPurchase(
                    info.purchaseId
                )
        ) {
            if (
                window.toastr
            ) {
                toastr.info(
                    _lmG1tag('game1.tag.rushBoost', 'game1.shop.pending')
                );
            }

            return false;
        }

        return window
            .softPurchase(
                info.purchaseId,
                {
                    kind:
                        'rush-boost',

                    productId:
                        info.productId,

                    purchaseId:
                        info.purchaseId,

                    config:
                        info,

                    onSuccess:
                        function (
                            /** @type {unknown} */ response: unknown,
                            /** @type {unknown} */ pendingPurchase: unknown
                        ) {
                            console.log(
                                '[LM RUSH] Purchase successful:',
                                info.productId,
                                response
                            );

                            if (
                                window.toastr
                            ) {
                                toastr.success(
                                    _lmG1tag('game1.tag.rushBoost', 'game1.shop.rushBought', [info.addition])
                                );
                            }

                            try {
                                document
                                    .dispatchEvent(
                                        new CustomEvent(
                                            'lm-rush-boost-purchased',
                                            {
                                                detail: {
                                                    info:
                                                        info,

                                                    response:
                                                        response,

                                                    pendingPurchase:
                                                        pendingPurchase
                                                }
                                            }
                                        )
                                    );
                            } catch (
                                eventError
                            ) {
                            }
                        },

                    onFailure:
                        function (
                            /** @type {unknown} */ result: unknown,
                            /** @type {unknown} */ response: unknown,
                            /** @type {unknown} */ pendingPurchase: unknown
                        ) {
                            console.warn(
                                '[LM RUSH] Purchase failed:',
                                {
                                    productId:
                                        info.productId,

                                    purchaseId:
                                        info.purchaseId,

                                    result:
                                        result,

                                    response:
                                        response,

                                    pendingPurchase:
                                        pendingPurchase
                                }
                            );

                            if (
                                window.toastr
                            ) {
                                if (
                                    Number(
                                        result
                                    ) ===
                                    2
                                ) {
                                    toastr.error(
                                        _lmG1tag('game1.tag.rushBoost', 'game1.shop.notEnoughOf', [_lmG1e(info.currency || lmT('game1.shop.currency'))])
                                    );

                                } else if (
                                    Number(
                                        result
                                    ) ===
                                    3
                                ) {
                                    toastr.error(
                                        _lmG1tag('game1.tag.rushBoost', 'game1.shop.boostUnavailable')
                                    );

                                } else {
                                    toastr.warning(
                                        _lmG1tag('game1.tag.rushBoost', 'game1.purchase.failed')
                                    );
                                }
                            }
                        },

                    onTimeout:
                        function (
                            /** @type {unknown} */ pendingPurchase: unknown
                        ) {
                            console.warn(
                                '[LM RUSH] Purchase timeout:',
                                info.productId,
                                pendingPurchase
                            );

                            if (
                                window.toastr
                            ) {
                                toastr.warning(
                                    _lmG1tag('game1.tag.rushBoost', 'game1.shop.noResponse')
                                );
                            }
                        }
                }
            );
    };


/*
 * ─────────────────────────────────────────────────────────────────────────────
 * SUBSCRIPTIONS
 * ─────────────────────────────────────────────────────────────────────────────
 */


/*
 * Get one static subscription definition.
 */
window.getAgarSubscription =
    function (
        /** @type {unknown} */ type: unknown
    ) {
        var subscriptionType =
            String(
                type ||
                'vip_weekly'
            ).trim();

        if (!subscriptionType) {
            return null;
        }

        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .subscriptionByType
        ) {
            return null;
        }

        return (
            index
                .subscriptionByType[
                    subscriptionType
                ] ||
            null
        );
    };


/*
 * Return all configured subscription types.
 */
window.getAgarSubscriptions =
    function () {
        const index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .subscriptionByType
        ) {
            return [];
        }

        return Object
            .keys(
                index
                    .subscriptionByType
            )
            .map(
                function (
                    type
                ) {
                    return index
                        .subscriptionByType[
                            type
                        ];
                }
            );
    };


/*
 * Resolve one Subscriptions - Visual Rules entry.
 *
 * If Agar.io config returns an experiment object, preserve it.
 *
 * configDefault is useful as a safe display fallback but must NOT
 * be described as the user's assigned experiment branch.
 */
window.getAgarSubscriptionRule =
    function (
        /** @type {unknown} */ ruleId: unknown,
        /** @type {unknown} */ type: unknown
    ) {
        var id =
            String(
                ruleId || ''
            ).trim();

        var subscriptionType =
            String(
                type ||
                'vip_weekly'
            ).trim();

        if (
            !id ||
            !subscriptionType
        ) {
            return null;
        }

        var index =
            window
                .getAgarConfigIndex();

        var row =
            index &&
            index
                .subscriptionRuleById
                ? (
                    index
                        .subscriptionRuleById[
                            id
                        ] ||
                    null
                )
                : null;

        if (!row) {
            return null;
        }

        var rawValue: unknown =
            row[
                subscriptionType
            ];

        var isExperiment =
            !!(
                rawValue &&
                typeof rawValue ===
                    'object' &&
                !Array.isArray(
                    rawValue
                )
            );

        var configDefault =
            rawValue;

        /* isExperiment: rawValue is an experiment descriptor (a plain object) */
        if (
            isExperiment
        ) {
            if (
                (rawValue as LmAgarExperimentValue).default !==
                    undefined
            ) {
                configDefault =
                    (rawValue as LmAgarExperimentValue).default;

            } else if (
                (rawValue as LmAgarExperimentValue).Control !==
                    undefined
            ) {
                configDefault =
                    (rawValue as LmAgarExperimentValue).Control;

            } else {
                configDefault =
                    null;
            }
        }

        return {
            ruleId:
                id,

            subscriptionType:
                subscriptionType,

            value:
                configDefault,

            configDefault:
                configDefault,

            isExperiment:
                isExperiment,

            experimentName:
                isExperiment &&
                (rawValue as LmAgarExperimentValue).name
                    ? String(
                        (rawValue as LmAgarExperimentValue).name
                    )
                    : '',

            rawValue:
                rawValue,

            raw:
                row
        };
    };


/*
 * Live VIP state.
 *
 * GameConfiguration tells us what VIP IS.
 * The account object tells us whether THIS USER currently has it.
 */
window.getAgarVipStatus =
    function () {
        var officialUser =
            null;

        try {
            if (
                window.agarApp &&
                window.agarApp.API &&
                typeof window
                    .agarApp
                    .API
                    .getUserInfo ===
                    'function'
            ) {
                officialUser =
                    window
                        .agarApp
                        .API
                        .getUserInfo();
            }
        } catch (
            officialUserError
        ) {
            officialUser =
                null;
        }

        if (
            officialUser &&
            typeof officialUser
                .hasVIPSubscription ===
                'boolean'
        ) {
            return {
                known:
                    true,

                active:
                    officialUser
                        .hasVIPSubscription,

                source:
                    'agarApp.API.getUserInfo',

                subscription:
                    window
                        .getAgarSubscription(
                            'vip_weekly'
                        ),

                raw:
                    officialUser
            };
        }

        try {
            if (
                window.Core &&
                window.Core.user &&
                typeof window.Core
                    .user
                    .hasVIPSubscription ===
                    'boolean'
            ) {
                return {
                    known:
                        true,

                    active:
                        window.Core
                            .user
                            .hasVIPSubscription,

                    source:
                        'Core.user',

                    subscription:
                        window
                            .getAgarSubscription(
                                'vip_weekly'
                            ),

                    raw:
                        window.Core.user
                };
            }
        } catch (
            coreUserError
        ) {
        }

        /*
         * LegendMod fallback: official agarApp.API / Core.user are not
         * available because LM doesn't load bundle_end.js or the Haxe
         * runtime. Read the VIP flag extracted from the protobuf
         * loginResponseField.userSubscriptions during login.
         */
        if (typeof window._lmHasVIPSubscription === 'boolean') {
            return {
                known: true,
                active: window._lmHasVIPSubscription,
                source: 'legendmod-protobuf',
                subscription:
                    window.getAgarSubscription('vip_weekly'),
                raw: null
            };
        }

        return {
            known:
                false,

            active:
                false,

            source:
                '',

            subscription:
                window
                    .getAgarSubscription(
                        'vip_weekly'
                    ),

            raw:
                null
        };
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * VIP / SUBSCRIPTION AGGREGATE
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * STATIC:   GameConfiguration (subscription type, IAP product, rules)
 * LIVE:     Agar.io account object (hasVIPSubscription)
 * PURCHASE: openOfficialAgarIAP() — NOT softPurchase / opcode 70
 *
 * Never persist VIP-active state to localStorage.
 * Never infer VIP-active from GameConfiguration.
 * Never send subscription IAP through softPurchase().
 */


window.getAgarVipInfo =
    function (/** @type {unknown} */ type: unknown) {
        var subscriptionType = String(type || 'vip_weekly').trim() || 'vip_weekly';

        var subscription: LmAgarConfigRow | null =
            typeof window.getAgarSubscription === 'function'
                ? window.getAgarSubscription(subscriptionType)
                : null;

        var status =
            typeof window.getAgarVipStatus === 'function'
                ? window.getAgarVipStatus()
                : { known: false, active: false, source: '', subscription: subscription, raw: null };

        function resolveTimedEvent(/** @type {unknown} */ eventId: unknown) {
            if (typeof window.getAgarTimedEventInfo !== 'function') return null;
            try { return window.getAgarTimedEventInfo(eventId); }
            catch (e) { return null; }
        }

        var ruleIds = [
            'buttonCycleWhenSubscribed',
            'buttonCycleShowForSeconds',
            'buttonCycleHideForSeconds',
            'popupQueueWhenSubscribed',
            'popupQueueRequiredLevel',
            'popupQueueSessionRecurrence',
            'popupQueueAfterMatch',
            'popupQueueAfterMatchForNewUser',
            'popupQueueAfterLoginPriority',
            'popupQueueAfterMatchPriority',
            'activationInFullScreen',
            'rewardPopupsSuppressed',
            'rewardPopupsColorTheme',
            'popupShowSaveCustomSkinIOS',
            'popupShowSaveCustomSkinAndroid'
        ];

        var rules: Record<string, unknown> = Object.create(null);
        for (var ri = 0; ri < ruleIds.length; ri++) {
            rules[ruleIds[ri]] =
                typeof window.getAgarSubscriptionRule === 'function'
                    ? window.getAgarSubscriptionRule(ruleIds[ri], subscriptionType)
                    : null;
        }

        return {
            type: subscriptionType,
            configured: !!subscription,
            purchaseId: subscription && subscription['purchaseId'] ? String(subscription['purchaseId']) : '',
            customSkinPurchaseId: subscription && subscription['purchaseForCustomSkinToken']
                ? String(subscription['purchaseForCustomSkinToken']) : '',
            availability: {
                android: subscription && subscription['availabilityAndroid'] !== undefined
                    ? String(subscription['availabilityAndroid']) : '',
                ios: subscription && subscription['availabilityIOS'] !== undefined
                    ? String(subscription['availabilityIOS']) : ''
            },
            status: status,
            dailyEvent: resolveTimedEvent('weeklySubscriptionDaily'),
            weeklyEvent: resolveTimedEvent('weeklySubscriptionWeekly'),
            rules: rules,
            raw: subscription
        };
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * LIVE VIP STATUS EVENT CACHE
 * ═════════════════════════════════════════════════════════════════════════════
 */

window._lmVipStatusCache = window._lmVipStatusCache || null;
/* Single owner of the VIP status cache write and the lm-vip-status-updated dispatch.
 * `cache` is what is stored (the reset path stores null); `current` is the event payload. */
function _lmSetVipStatus(cache: LmAgarVipStatus | null, current: LmAgarVipStatus, previous: LmAgarVipStatus | null | undefined, notify: boolean, clearFlag?: boolean) {
    /* a logout or runtime reset also drops the login flag: getAgarVipStatus falls back to it */
    if (clearFlag) delete window._lmHasVIPSubscription;
    window._lmVipStatusCache = cache;
    if (!notify) return;
    try {
        document.dispatchEvent(
            new CustomEvent('lm-vip-status-updated', {
                detail: { current: current, previous: previous || null }
            })
        );
    } catch (e) {}
}

window.refreshAgarVipStatus =
    function (/** @type {unknown} */ force: unknown) {
        var next =
            typeof window.getAgarVipStatus === 'function'
                ? window.getAgarVipStatus()
                : { known: false, active: false, source: '', subscription: null, raw: null };

        if (!next || typeof next !== 'object') {
            next = { known: false, active: false, source: '', subscription: null, raw: null };
        }

        var previous = window._lmVipStatusCache;

        function getPurchaseId(/** @type {{ subscription?: { purchaseId?: unknown } | null } | null | undefined} */ s: { subscription?: { purchaseId?: unknown } | null } | null | undefined) {
            return (s && s.subscription && s.subscription.purchaseId)
                ? String(s.subscription.purchaseId) : '';
        }

        var changed = !!force || !previous ||
            !!previous.known !== !!next.known ||
            !!previous.active !== !!next.active ||
            String((previous && previous.source) || '') !== String(next.source || '') ||
            getPurchaseId(previous) !== getPurchaseId(next);

        _lmSetVipStatus(next, next, previous, changed);


        return next;
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * VIP REAL-MONEY PURCHASE BRIDGE
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * CORRECT: openOfficialAgarIAP(purchaseId)
 * WRONG:   softPurchase() / opcode 70
 */

window.buyAgarSubscription =
    function (/** @type {unknown} */ type: unknown) {
        var subscriptionType = String(type || 'vip_weekly').trim() || 'vip_weekly';

        var info =
            typeof window.getAgarVipInfo === 'function'
                ? window.getAgarVipInfo(subscriptionType)
                : null;

        if (!info || !info.configured || !info.purchaseId) {
            if (window.toastr) toastr.error(_lmG1tag('game1.tag.vip', 'game1.vip.noProduct'));
            return false;
        }

        if (typeof window.validateShopIntegrity === 'function' &&
            !window.validateShopIntegrity('buy VIP subscription')) {
            return false;
        }

        if (typeof window.checkUserLoggedIn === 'function' && !window.checkUserLoggedIn()) {
            if (window.toastr) toastr.warning(_lmG1tag('game1.tag.vip', 'game1.vip.login'));
            return false;
        }

        var status: Pick<LmAgarVipStatus, 'known' | 'active'> = info.status || { known: false, active: false };

        if (status.known && status.active) {
            if (window.toastr) toastr.info(_lmG1tag('game1.tag.vip', 'game1.vip.active'));
            return false;
        }

        if (!status.known) {
            if (typeof window.refreshAgarVipStatus === 'function') window.refreshAgarVipStatus(true);
            if (window.toastr) toastr.warning(_lmG1tag('game1.tag.vip', 'game1.vip.notReady'));
            return false;
        }

        if (typeof window.openOfficialAgarIAP !== 'function') {
            if (window.toastr) toastr.error(_lmG1tag('game1.tag.vip', 'game1.vip.noBridge'));
            return false;
        }

        return window.openOfficialAgarIAP(info.purchaseId, { description: lmT('game1.vip.weekly') });
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * VIP RUNTIME LISTENERS
 * ═════════════════════════════════════════════════════════════════════════════
 */

if (!window._lmVipRuntimeListenersInstalled) {
    window._lmVipRuntimeListenersInstalled = true;

    document.addEventListener('lm-agar-config-index-ready', function () {
        if (typeof window.refreshAgarVipStatus === 'function') window.refreshAgarVipStatus(false);
    }, false);

    window.addEventListener('focus', function () {
        if (typeof window.refreshAgarVipStatus === 'function') window.refreshAgarVipStatus(false);
    }, false);

    document.addEventListener('visibilitychange', function () {
        if (!document.hidden && typeof window.refreshAgarVipStatus === 'function')
            window.refreshAgarVipStatus(false);
    }, false);

    document.addEventListener('logout', function () {
        var prev = window._lmVipStatusCache;
        var next = { known: false, active: false, source: 'logout',
            subscription: typeof window.getAgarSubscription === 'function'
                ? window.getAgarSubscription('vip_weekly') : null, raw: null };
        _lmSetVipStatus(next, next, prev, true, true);

    }, false);

    document.addEventListener('accountDomainRuntimeReset', function () {
        _lmSetVipStatus(null, { known: false, active: false, source: 'runtime-reset',
            subscription: typeof window.getAgarSubscription === 'function'
                ? window.getAgarSubscription('vip_weekly') : null, raw: null }, null, true, true);
    }, false);

    setTimeout(function () {
        if (typeof window.refreshAgarVipStatus === 'function') window.refreshAgarVipStatus(true);
    }, 0);
}

window._lmCore_config_evaluators = true;
