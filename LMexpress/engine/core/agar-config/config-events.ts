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
            timed['bonusId']
                ? window
                    .getAgarRewardInfo(
                        timed['bonusId']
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
                ? variable['purchaseIdForTimedEvent']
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
                timed['intervalMins']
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
                        variable['everyXMins']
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
                            variable['decreaseCurrencyAmountBy']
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
                timed['type'],

            action:
                timed['action'],

            intervalMins:
                timed['intervalMins'],

            resetStrategy:
                timed['resetStrategy'],

            bonusId:
                timed['bonusId'],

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
                            variable['everyXMins']
                        ) || 0
                    )
                    : 0,

            priceDecreaseAmount:
                variable
                    ? (
                        Number(
                            variable['decreaseCurrencyAmountBy']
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

/*
 * #227 L1-01/02/03: one validated reader of the "Leagues - Tiers" rows for both lookups. A row counts
 * only with a tier name (not one of the country / world / friends scopes, not a sentinel) and whole
 * positive level bounds in order; spread / topSize stay null when the row has no valid value (they were
 * read as 0). A level is a whole positive number (a digit string from the config too); anything else
 * (missing, 0, -1, 39.9, true, NaN) is no tier, it is not level 1. A level or a name that two valid rows
 * claim (overlapping ranges, a repeated name) is no tier either: no precedence is guessed. No level range
 * is written here: they all come from the config, without a highest level.
 */
(function () {
    type LeagueTierRow = {
        id: string;
        configName: string;
        name: string;
        levelFrom: number;
        levelTo: number;
        spread: number | null;
        topSize: number | null;
        raw: LmGcField;
    };
    function tierInt(value: unknown, min: number): number | null {
        var n = typeof value === 'number' ? value
            : (typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : NaN);
        return Number.isSafeInteger(n) && n >= min ? n : null;
    }
    /* Fox, fox_league, "Fox League" and "  FOX league " are one tier key: fox */
    function tierKey(value: unknown): string {
        if (typeof value !== 'string') return '';
        return value.replace(/_/g, ' ').trim().replace(/\s+/g, ' ')
            .replace(/\s*\bleague$/i, '').trim().toLowerCase();
    }
    function isScopeKey(key: string): boolean {
        return key === 'country' || key === 'world' || key === 'friends';
    }
    function readTier(row: LmAgarConfigRow | null | undefined): LeagueTierRow | null {
        if (!row || typeof row !== 'object') return null;
        var leagueName = row['leagueName'];
        if (typeof leagueName !== 'string') return null;
        var configName = leagueName.trim();
        var id = tierKey(configName);
        var levelFrom = tierInt(row['levelFrom'], 1);
        var levelTo = tierInt(row['levelTo'], 1);
        if (!id || isScopeKey(id) || id === 'undefined' || id === 'null' || id === 'na' ||
            levelFrom === null || levelTo === null || levelFrom > levelTo) return null;
        var spaced = configName.replace(/_/g, ' ');
        return {
            id: id,
            configName: configName,
            name: /\bleague$/i.test(spaced) ? spaced : spaced + ' League', /* i18n-ok: config tier name, the league word of the config */
            levelFrom: levelFrom,
            levelTo: levelTo,
            spread: tierInt(row['spread'], 0),
            topSize: tierInt(row['topSize'], 1),
            raw: row
        };
    }
    function validTiers(): LeagueTierRow[] {
        var index = typeof window.getAgarConfigIndex === 'function' ? window.getAgarConfigIndex() : null;
        var rows = index && Array.isArray(index.leagueTiers) ? index.leagueTiers : [];
        var tiers: LeagueTierRow[] = [];
        for (var i = 0; i < rows.length; i++) {
            var tier = readTier(rows[i]);
            if (tier) tiers.push(tier);
        }
        return tiers;
    }
    function only(tiers: LeagueTierRow[], match: (tier: LeagueTierRow) => boolean): LeagueTierRow | null {
        var found: LeagueTierRow | null = null;
        for (var i = 0; i < tiers.length; i++) {
            var tier = tiers[i] as LeagueTierRow;
            if (!match(tier)) continue;
            if (found) return null;
            found = tier;
        }
        return found;
    }
    function uniqueName(tiers: LeagueTierRow[], tier: LeagueTierRow | null): LeagueTierRow | null {
        return tier && only(tiers, function (t) { return t.id === tier.id; }) === tier ? tier : null;
    }
    /* the account level's tier (an estimate of the weekly league, which the server assigns) */
    window.getAgarLeagueTierFromLevel = function (level: unknown) {
        var lv = tierInt(level, 1);
        if (lv === null) return null;
        var tiers = validTiers();
        var at = lv;
        return uniqueName(tiers, only(tiers, function (t) { return at >= t.levelFrom && at <= t.levelTo; }));
    };
    /* the tier of a weekly league name from the server (its own row, not the row of its first level) */
    window.getAgarLeagueTierFromName = function (leagueName: unknown) {
        var key = tierKey(leagueName);
        if (!key || isScopeKey(key)) return null;
        return only(validTiers(), function (t) { return t.id === key; });
    };
})();

window._lmCore_config_events = true;
