// @ts-check
/* config-events.js — GameConfiguration timed events, visual quests and the config-driven league tier.
 * Moved unchanged from config-economy.js (#80 G7).
 */


/*
 * Resolve timed events such as dailyQuest.
 *
 * Uses the same official elapsed-time pricing algorithm.
 */
window.getAgarTimedEventInfo =
    /** @param {string | number} eventId @param {unknown} secondsRemaining */
    function (
        eventId: string | number,
        secondsRemaining: unknown
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !eventId
        ) {
            return null;
        }


        var timed =
            index
                .timedEventById[
                    eventId
                ] ||
            null;


        if (!timed) {
            return null;
        }


        var reward =
            timed.bonusId
                ? window
                    .getAgarRewardInfo(
                        timed.bonusId
                    )
                : null;


        var variables =
            index
                .timeVariablePriceByEventId[
                    eventId
                ] ||
            [];


        /*
         * dailyQuest has one row.
         *
         * potionSkipBrew has many rows, one for each potion + slot,
         * and should be resolved through getAgarPotionInfo instead.
         */
        var variable =
            variables.length === 1
                ? variables[0]
                : null;


        var purchaseId =
            variable
                ? variable
                    .purchaseIdForTimedEvent
                : null;


        var purchase: LmGcSoftPurchaseRow | null =
            purchaseId
                ? window
                    .getAgarSoftPurchaseInfo(
                        purchaseId
                    )
                : null;


        var currentPrice =
            purchase
                ? (
                    Number(
                        purchase
                            .currencyAmount
                    ) || 0
                )
                : null;


        var intervalMins =
            Number(
                timed
                    .intervalMins
            );


        var totalSeconds =
            Number.isFinite(
                intervalMins
            )
                ? (
                    intervalMins *
                    60
                )
                : 0;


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


            var everySeconds =
                (
                    Number(
                        variable
                            .everyXMins
                    ) || 0
                ) *
                60;


            if (
                everySeconds >
                0
            ) {
                var steps =
                    Math.floor(
                        elapsed /
                        everySeconds
                    );


                currentPrice -=
                    steps *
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
            eventId:
                eventId,

            type:
                timed.type,

            action:
                timed.action,

            intervalMins:
                timed.intervalMins,

            resetStrategy:
                timed.resetStrategy,

            bonusId:
                timed.bonusId,

            reward:
                reward,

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

            raw:
                timed,

            rawVariablePrice:
                variable,

            rawPurchase:
                purchase
        };
    };


window.getAgarVisualQuest =
    /** @param {string} type */
    function (
        type: string
    ) {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !type
        ) {
            return null;
        }

        return (
            index
                .visualQuestByType[
                    type
                ] ||
            null
        );
    };


/*
 * ═════════════════════════════════════════════════════════════════════════
 * CONFIG-DRIVEN PLAYER LEAGUE TIER
 * ═════════════════════════════════════════════════════════════════════════
 *
 * Static level ranges come from:
 *
 *      Leagues - Tiers
 *
 * This is NOT used as a replacement for the live weekly league returned by
 * opcode 131 / Agar.io's official League API.
 *
 * It is only the authoritative static:
 *
 *      account level → configured tier range
 *
 * resolver.
 */

window.getAgarLeagueTierFromLevel =
    /** @param {unknown} level */
    function (
        level: unknown
    ) {
        var index =
            window
                .getAgarConfigIndex();


        if (
            !index ||
            !Array.isArray(
                index.leagueTiers
            )
        ) {
            return null;
        }


        var numericLevel =
            Number(
                level
            );


        if (
            !Number.isFinite(
                numericLevel
            )
        ) {
            numericLevel =
                1;
        }


        numericLevel =
            Math.max(
                1,
                Math.floor(
                    numericLevel
                )
            );


        for (
            var i = 0;
            i < index
                .leagueTiers
                .length;
            i++
        ) {
            var row =
                index
                    .leagueTiers[
                        i
                    ];


            if (
                !row ||
                !row.leagueName
            ) {
                continue;
            }


            var name =
                String(
                    row.leagueName
                )
                    .trim();


            var id =
                name
                    .toLowerCase();


            /*
             * These are leaderboard categories/scopes, not player
             * account-level tiers.
             */
            if (
                id === 'country' ||
                id === 'world' ||
                id === 'friends'
            ) {
                continue;
            }


            var levelFrom =
                Number(
                    row.levelFrom
                );


            var levelTo =
                Number(
                    row.levelTo
                );


            if (
                !Number.isFinite(
                    levelFrom
                ) ||
                !Number.isFinite(
                    levelTo
                )
            ) {
                continue;
            }


            if (
                numericLevel >=
                    levelFrom &&
                numericLevel <=
                    levelTo
            ) {
                return {
                    id:
                        id,

                    configName:
                        name,

                    name:
                        /\bleague$/i.test(
                            name
                        )
                            ? name
                            : (
                                name +
                                ' League' /* i18n-ok: league tier suffix strip */
                            ),

                    levelFrom:
                        levelFrom,

                    levelTo:
                        levelTo,

                    spread:
                        Number(
                            row.spread
                        ) ||
                        0,

                    topSize:
                        Number(
                            row.topSize
                        ) ||
                        0,

                    raw:
                        row
                };
            }
        }


        return null;
    };

window._lmCore_config_events = true;
