// @ts-check
/* config-catalog.js — GameConfiguration wallet / visual product catalog, balance records and live product balance,
 * bundle conditions. Moved unchanged from config-evaluators.js (#80 D3).
 */


/*
 * Exact Wallet - Products row.
 *
 * IMPORTANT:
 *
 * WalletProductVO uses:
 *
 *      id
 *
 * not:
 *
 *      productId
 */
window.getAgarWalletProductInfo =
    function (
        /** @type {unknown} */ productId: unknown
    ) {
        var id =
            String(
                productId ||
                ''
            ).trim();


        if (!id) {
            return null;
        }


        var index =
            window
                .getAgarConfigIndex();


        if (
            !index ||
            !index.walletProductById
        ) {
            return null;
        }


        return (
            index
                .walletProductById[
                    id
                ] ||
            null
        );
    };


/*
 * Exact Visual - Products row.
 */
window.getAgarVisualProductInfo =
    function (
        /** @type {unknown} */ productId: unknown
    ) {
        var id =
            String(
                productId ||
                ''
            ).trim();


        if (!id) {
            return null;
        }


        var index =
            window
                .getAgarConfigIndex();


        if (
            !index ||
            !index.visualProductById
        ) {
            return null;
        }


        return (
            index
                .visualProductById[
                    id
                ] ||
            null
        );
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * GENERIC PRODUCT
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * Resolve:
 *
 *      Wallet - Products
 *
 *                  +
 *
 *      Visual - Products
 *
 * into one non-lossy LM object.
 *
 * WalletProductVO.visual is respected first as a visual lookup key.
 * Direct productId lookup is retained as a config-derived fallback.
 *
 * We deliberately DO NOT use:
 *
 *      productId.indexOf("coin")
 *      productId.indexOf("dna")
 *      productId.startsWith("skin")
 *
 * to invent product semantics.
 */
window.getAgarProductInfo =
    function (
        /** @type {unknown} */ productId: unknown
    ) {
        var id =
            String(
                productId ||
                ''
            ).trim();


        if (!id) {
            return null;
        }


        var wallet: LmAgarConfigRow | null =
            window
                .getAgarWalletProductInfo(
                    id
                );


        var visualKey =
            (
                wallet &&
                wallet['visual']
            )
                ? String(
                    wallet['visual']
                )
                : '';


        var visual: LmAgarConfigRow | null =
            null;


        /*
         * Wallet metadata may explicitly reference another visual key.
         */
        if (visualKey) {
            visual =
                window
                    .getAgarVisualProductInfo(
                        visualKey
                    );
        }


        /*
         * Many products simply use their own product ID as the visual key.
         */
        if (!visual) {
            visual =
                window
                    .getAgarVisualProductInfo(
                        id
                    );
        }


        if (
            !wallet &&
            !visual
        ) {
            return null;
        }


        return {
            productId:
                id,

            type:
                (
                    wallet &&
                    wallet['type'] != null
                )
                    ? wallet['type']
                    : '',

            productFamily:
                (
                    wallet &&
                    wallet['productFamily'] !=
                        null
                )
                    ? wallet['productFamily']
                    : '',

            localizedName:
                (
                    wallet &&
                    wallet['localizedName'] !=
                        null
                )
                    ? wallet['localizedName']
                    : '',

            walletVisualKey:
                visualKey,

            imageType:
                (
                    visual &&
                    visual['imageType'] !=
                        null
                )
                    ? visual['imageType']
                    : '',

            visualSource:
                visual
                    ? visual['visualSource']
                    : null,

            visualUrl:
                window
                    .getAgarVisualSourceValue(
                        visual
                    ),

            rawWallet:
                wallet,

            rawVisual:
                visual
        };
    };


/*
 * Return every product known to either Wallet - Products
 * or Visual - Products, once.
 */
window.getAgarProductCatalog =
    function () {
        var index =
            window
                .getAgarConfigIndex();


        if (!index) {
            return [];
        }


        var seen: Record<string, boolean> =
            Object.create(
                null
            );

        /** @type {string[]} */
        var ids: string[] =
            [];


        function collect(
            /** @type {unknown} */ object: unknown
        ) {
            if (!object) {
                return;
            }

            var keys =
                Object.keys(
                    object
                );

            for (
                var i = 0;
                i < keys.length;
                i++
            ) {
                var id =
                    keys[i];

                if (
                    seen[id]
                ) {
                    continue;
                }

                seen[id] =
                    true;

                ids.push(
                    id
                );
            }
        }


        collect(
            index
                .walletProductById
        );

        collect(
            index
                .visualProductById
        );


        ids.sort();


        var result =
            [];

        for (
            var i = 0;
            i < ids.length;
            i++
        ) {
            var info =
                window
                    .getAgarProductInfo(
                        ids[i]
                    );

            if (info) {
                result.push(
                    info
                );
            }
        }

        return result;
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * GENERIC LIVE WALLET BALANCE READER
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * This NEVER derives a product from its name.
 *
 * Only exact product ID matches are accepted.
 *
 * Unknown state returns null rather than incorrectly returning zero.
 */


/*
 * Read one wallet/inventory record.
 */
window._readAgarBalanceRecord =
    function (
        /** @type {Record<string, unknown> | null | undefined} */ record: Record<string, unknown> | null | undefined,
        /** @type {string} */ productId: string
    ) {
        if (
            !record ||
            typeof record !==
                'object'
        ) {
            return null;
        }

        var recordId =
            record['productId'] !=
                null
                ? record['productId']
                : record['id'];

        if (
            recordId ==
                null ||
            String(
                recordId
            ) !==
                productId
        ) {
            return null;
        }

        var fields = [
            'balance',
            'amount',
            'quantity',
            'count'
        ];

        for (
            var i = 0;
            i < fields.length;
            i++
        ) {
            var field =
                fields[i];

            if (
                record[field] ===
                    undefined ||
                record[field] ===
                    null
            ) {
                continue;
            }

            var value =
                Number(
                    record[field]
                );

            if (
                Number.isFinite(
                    value
                )
            ) {
                return Math.max(
                    0,
                    value
                );
            }
        }

        return null;
    };


/*
 * Read an array/map style inventory container.
 */
window._readAgarBalanceContainer =
    function (
        /** @type {unknown[] | Record<string, Record<string, unknown> | number | string | null> | null | undefined} */ container: unknown[] | Record<string, Record<string, unknown> | number | string | null> | null | undefined,
        /** @type {string} */ productId: string
    ) {
        if (!container) {
            return null;
        }

        if (
            Array.isArray(
                container
            )
        ) {
            for (
                var i = 0;
                i < container.length;
                i++
            ) {
                var arrayValue =
                    window
                        ._readAgarBalanceRecord(
                            container[i],
                            productId
                        );

                if (
                    arrayValue !==
                    null
                ) {
                    return arrayValue;
                }
            }

            return null;
        }

        if (
            typeof container !==
                'object'
        ) {
            return null;
        }

        if (
            Object
                .prototype
                .hasOwnProperty
                .call(
                    container,
                    productId
                )
        ) {
            var exact =
                container[
                    productId
                ];

            if (
                typeof exact ===
                    'number' ||
                typeof exact ===
                    'string'
            ) {
                var numericExact =
                    Number(exact);

                if (
                    Number.isFinite(
                        numericExact
                    )
                ) {
                    return Math.max(
                        0,
                        numericExact
                    );
                }
            }

            var exactRecord =
                window
                    ._readAgarBalanceRecord(
                        exact,
                        productId
                    );

            if (
                exactRecord !==
                null
            ) {
                return exactRecord;
            }

            if (
                exact &&
                typeof exact ===
                    'object'
            ) {
                var valueFields = [
                    'balance',
                    'amount',
                    'quantity',
                    'count'
                ];

                for (
                    var valueIndex = 0;
                    valueIndex <
                        valueFields.length;
                    valueIndex++
                ) {
                    var valueField =
                        valueFields[
                            valueIndex
                        ];

                    if (
                        exact[
                            valueField
                        ] ==
                        null
                    ) {
                        continue;
                    }

                    var exactValue =
                        Number(
                            exact[
                                valueField
                            ]
                        );

                    if (
                        Number.isFinite(
                            exactValue
                        )
                    ) {
                        return Math.max(
                            0,
                            exactValue
                        );
                    }
                }
            }
        }

        return null;
    };


/*
 * Read exact live product balance from the currently available LM/Agar user.
 *
 * Returns:
 *
 *      number  → known
 *      null    → currently unknown
 *
 * Never substitute zero for unknown.
 */
window.getAgarLiveProductBalance =
    function (
        /** @type {unknown} */ productId: unknown
    ) {
        var id =
            String(
                productId ||
                ''
            ).trim();

        if (!id) {
            return null;
        }

        /** @type {Record<string, unknown>[]} */
        var users: Record<string, unknown>[] =
            [];

        if (
            window.application &&
            window.application.user
        ) {
            users.push(
                window
                    .application
                    .user
            );
        }

        if (
            window.LM &&
            window.LM.user &&
            users.indexOf(
                window.LM.user
            ) ===
                -1
        ) {
            users.push(
                window.LM.user
            );
        }

        if (
            window.legendmod &&
            window.legendmod.user &&
            users.indexOf(
                window
                    .legendmod
                    .user
            ) ===
                -1
        ) {
            users.push(
                window
                    .legendmod
                    .user
            );
        }

        for (
            var userIndex = 0;
            userIndex <
                users.length;
            userIndex++
        ) {
            var user =
                users[
                    userIndex
                ];

            var containers = [
                user['wallet'],
                user['products'],
                user['inventory'],
                user['items']
            ];

            for (
                var containerIndex = 0;
                containerIndex <
                    containers.length;
                containerIndex++
            ) {
                var balance =
                    window
                        ._readAgarBalanceContainer(
                            containers[
                                containerIndex
                            ],
                            id
                        );

                if (
                    balance !==
                    null
                ) {
                    return balance;
                }
            }
        }

        return null;
    };


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * WALLET - PRODUCT BUNDLE CONDITIONS
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * The official VO exposes only:
 *
 *      bundleId
 *      productId
 *      quantity
 *
 * Therefore the UI can inspect the configured product/quantity requirement,
 * but MUST NOT treat this as stronger authority than the server.
 */


/*
 * Raw configured requirements.
 */
window.getAgarBundleConditions =
    function (
        /** @type {unknown} */ bundleId: unknown
    ) {
        var id =
            String(
                bundleId ||
                ''
            ).trim();

        if (!id) {
            return [];
        }

        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index.bundleConditionsByBundleId
        ) {
            return [];
        }

        return (
            index
                .bundleConditionsByBundleId[
                    id
                ] ||
            []
        );
    };


/*
 * Evaluate the current UI projection of bundle requirements.
 *
 * quantity is treated as the minimum configured quantity requirement.
 *
 * If live wallet data cannot be resolved:
 *
 *      eligible = null
 *
 * NEVER:
 *
 *      eligible = false
 *
 * merely because LM does not currently know the balance.
 *
 * The actual server purchase response is always authoritative.
 */
window.evaluateAgarBundleConditions =
    function (
        /** @type {unknown} */ bundleId: unknown,
        /** @type {unknown} */ balanceResolver: unknown
    ) {
        var id =
            String(
                bundleId ||
                ''
            ).trim();

        if (!id) {
            return null;
        }

        var conditionRows: LmAgarConfigRows =
            window
                .getAgarBundleConditions(
                    id
                );

        var resolver =
            typeof balanceResolver ===
                'function'
                ? balanceResolver
                : window
                    .getAgarLiveProductBalance;

        var conditions =
            [];

        var allKnown =
            true;

        var allMet =
            true;

        for (
            var i = 0;
            i <
                conditionRows.length;
            i++
        ) {
            var row =
                conditionRows[i];

            var productId =
                String(
                    (
                        row &&
                        row['productId']
                    ) ||
                    ''
                ).trim();

            var required =
                Math.max(
                    0,
                    Number(
                        row &&
                        row['quantity']
                    ) ||
                    0
                );

            var liveBalance =
                productId
                    ? resolver(
                        productId
                    )
                    : null;

            /* Number(null) is 0: an unknown balance must not count as a known 0. */
            var known =
                liveBalance !== null &&
                liveBalance !== undefined &&
                liveBalance !== '' &&
                Number.isFinite(
                    Number(
                        liveBalance
                    )
                );

            var numericBalance =
                known
                    ? Math.max(
                        0,
                        Number(
                            liveBalance
                        )
                    )
                    : null;

            /* "=<" rows mean "must not own more than quantity" (e.g. not own the skin yet). */
            var compareOp =
                String(
                    (row && row['compareOp']) || '>='
                ).trim();

            /* known: numericBalance is a number (the casts only tell the checker) */
            var met =
                known
                    ? (
                        compareOp === '=<' || compareOp === '<='
                            ? /** @type {number} */ ((numericBalance) as number) <= required
                            : compareOp === '=' || compareOp === '=='
                                ? numericBalance === required
                                : /** @type {number} */ ((numericBalance) as number) >= required
                    )
                    : null;

            if (!known) {
                allKnown =
                    false;
            }

            if (
                known &&
                !met
            ) {
                allMet =
                    false;
            }

            conditions.push({
                productId:
                    productId,

                requiredQuantity:
                    required,

                balance:
                    numericBalance,

                known:
                    known,

                met:
                    met,

                product:
                    window
                        .getAgarProductInfo(
                            productId
                        ),

                raw:
                    row
            });
        }

        return {
            bundleId:
                id,

            hasConditions:
                conditionRows.length >
                0,

            known:
                conditionRows.length ===
                    0
                    ? true
                    : allKnown,

            /*
             * true:  requirements known and satisfied
             * false: requirements known and not satisfied
             * null:  LM lacks sufficient live wallet state
             */
            eligible:
                conditionRows.length ===
                    0
                    ? true
                    : (
                        allKnown
                            ? allMet
                            : null
                    ),

            conditions:
                conditions
        };
    };

window._lmCore_config_catalog = true;
