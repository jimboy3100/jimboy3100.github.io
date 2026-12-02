// @ts-check
/* config-economy.js — GameConfiguration party, challenge, potion, event, league evaluators & section init.
 * Extracted from LMexpress/engine/ogario.v4.js (L18762-L21965).
 */
window.getAgarPartySettings =
    function () {
        var index =
            window
                .getAgarConfigIndex();

        var output =
            Object.create(null);

        if (
            !index ||
            !index
                .partySettingByKey
        ) {
            return output;
        }

        Object
            .keys(
                index
                    .partySettingByKey
            )
            .forEach(
                function (
                    key
                ) {
                    var row =
                        index
                            .partySettingByKey[
                                key
                            ];

                    if (
                        row &&
                        row.value !==
                            undefined
                    ) {
                        output[key] =
                            row.value;
                    }
                }
            );

        return output;
    };


/*
 * ═══════════════════════════════════════════════════════════════════
 * PARTY TOKEN NORMALIZATION / VALIDATION
 * ═══════════════════════════════════════════════════════════════════
 *
 * Accept all representations:
 *
 *      ABCDEF
 *      #ABCDEF
 *      https://agar.io/#ABCDEF
 *      https://r.agar.io/?party=ABCDEF
 *
 * GameConfiguration is authoritative for partyCodeLength,
 * partyLinkUrlPrefix, and partyLinkQuery.
 */
/* Side-effect free: returns '' for invalid and for mobile ("M" + code) tokens and sets
 * window._lmLastPartyTokenMobile; only joinAgarPartyToken opens the mobile dialog. */
window.normalizeAgarPartyToken =
    /** @param {unknown} partyToken */
    function (
        partyToken: unknown
    ) {
        window._lmLastPartyTokenMobile = false;
        var value =
            String(
                partyToken || ''
            ).trim();

        if (!value) {
            return '';
        }

        /* 1. Hash representation: #ABCDEF or https://agar.io/#ABCDEF */
        var hashIndex =
            value.lastIndexOf('#');

        if (hashIndex !== -1) {
            value = value.substring(hashIndex + 1);

        } else {
            /* 2. Configured short-link: https://r.agar.io/?party=ABCDEF */
            try {
                var parsedUrl =
                    new URL(value, window.location.href);

                var queryName =
                    String(
                        window.getAgarPartySetting(
                            'partyLinkQuery', 'party'
                        ) || 'party'
                    ).trim().replace(/^\?+/, '').replace(/=+$/, '');

                var queryToken =
                    parsedUrl.searchParams.get(queryName);

                if (queryToken) {
                    value = queryToken;
                }
            } catch (parseError) {
                /* Plain tokens will fail URL parsing; expected */
            }
        }

        value = String(value || '').trim().replace(/^#+/, '');


        var expectedLength =
            Number(
                window.getAgarPartySetting('partyCodeLength', 6)
            );

        if (!Number.isFinite(expectedLength) || expectedLength <= 0) {
            expectedLength = 6;
        }
        expectedLength = Math.floor(expectedLength);


        /* M-prefixed 7-char code = mobile Party code */
        if (
            value.length === expectedLength + 1 &&
            value.charAt(0).toUpperCase() === 'M'
        ) {
            window._lmLastPartyTokenMobile = true;
            return '';
        }


        if (value.length !== expectedLength) {
            return '';
        }

        return value;
    };


/*
 * ═══════════════════════════════════════════════════════════════════
 * CONFIGURED SHORT PARTY INVITE
 * ═══════════════════════════════════════════════════════════════════
 *
 * GameConfiguration:
 *      partyLinkUrlPrefix = https://r.agar.io
 *      partyLinkQuery     = party
 *
 * Result: https://r.agar.io/?party=ABCDEF
 */
window.buildAgarPartyInviteUrl =
    /** @param {unknown} partyToken */
    function (
        partyToken: unknown
    ) {
        var token =
            window.normalizeAgarPartyToken(partyToken);

        if (!token) {
            return '';
        }

        var prefix =
            String(
                window.getAgarPartySetting(
                    'partyLinkUrlPrefix', 'https://r.agar.io'
                ) || 'https://r.agar.io'
            ).trim().replace(/\/+$/, '');

        var query =
            String(
                window.getAgarPartySetting(
                    'partyLinkQuery', 'party'
                ) || 'party'
            ).trim().replace(/^\?+/, '').replace(/=+$/, '');

        if (!prefix || !query) {
            return 'https://agar.io/#' + encodeURIComponent(token);
        }

        return (
            prefix + '/?' +
            encodeURIComponent(query) + '=' +
            encodeURIComponent(token)
        );
    };


/*
 * Standard web-client representation.
 */
window.buildAgarPartyDirectUrl =
    /** @param {unknown} partyToken */
    function (
        partyToken: unknown
    ) {
        var token =
            window.normalizeAgarPartyToken(partyToken);

        if (!token) {
            return '';
        }

        return 'https://agar.io/#' + encodeURIComponent(token);
    };


/*
 * ═══════════════════════════════════════════════════════════════════
 * OFFICIAL PARTY JOIN
 * ═══════════════════════════════════════════════════════════════════
 *
 * Uses agarApp.API.joinParty(token, success, failure).
 */
window.joinAgarPartyToken =
    /** @param {unknown} partyToken @param {(token: string) => void} [onSuccess] @param {(reason: unknown) => void} [onError] */
    function (
        partyToken: unknown,
        onSuccess?: (token: string) => void,
        onError?: (reason: unknown) => void
    ) {
        var token =
            window.normalizeAgarPartyToken(partyToken);

        if (!token && window._lmLastPartyTokenMobile) {
            /* Mobile Party code: the official client shows its own dialog for it. */
            try {
                if (
                    window.agarApp &&
                    window.agarApp.API &&
                    typeof window.agarApp.API.showMobilePartyCodeDialog === 'function'
                ) {
                    window.agarApp.API.showMobilePartyCodeDialog();
                }
            } catch (mobileDialogError) {
                console.warn('[LM PARTY] Mobile dialog error:', mobileDialogError);
            }
            if (typeof onError === 'function') onError('mobile_code');
            return false;
        }

        if (!token) {
            if (window.toastr) {
                toastr.warning(_lmG1tag('game1.tag.party', 'game1.party.badCode'));
            }
            if (typeof onError === 'function') onError('invalid_code');
            return false;
        }


        /* Authoritative official client path */
        if (
            window.agarApp &&
            window.agarApp.API &&
            typeof window.agarApp.API.joinParty === 'function'
        ) {
            try {
                window.agarApp.API.joinParty(
                    token,

                    function () {
                        try {
                            if (
                                window.agarApp && window.agarApp.API &&
                                typeof window.agarApp.API.setPartyToken === 'function'
                            ) {
                                window.agarApp.API.setPartyToken(token);
                            }
                        } catch (setErr) {
                            console.warn('[LM PARTY] setPartyToken failed:', setErr);
                        }

                        try {
                            if (window.history && typeof window.history.replaceState === 'function') {
                                window.history.replaceState(null, '', '#' + token);
                            } else {
                                window.location.hash = token;
                            }
                        } catch (histErr) { }

                        if (typeof onSuccess === 'function') onSuccess(token);
                    },

                    /** @param {unknown} reason */
                    function (reason: unknown) {
                        console.warn('[LM PARTY] Join rejected:', reason);
                        if (window.toastr) {
                            toastr.warning(
                                (reason ? _lmG1tag('game1.tag.party', 'game1.party.joinFailedWhy', [_lmG1e(String(reason))]) : _lmG1tag('game1.tag.party', 'game1.party.joinFailed'))
                            );
                        }
                        if (typeof onError === 'function') onError(reason);
                    }
                );

                return true;
            } catch (joinErr) {
                console.warn('[LM PARTY] agarApp.API.joinParty failed:', joinErr);
            }
        }


        /* Legacy LM DOM fallback */
        try {
            $('#party-token, #joinPartyToken').val(token);
            var legacyBtn = document.getElementById('join-party-btn');
            if (legacyBtn) {
                legacyBtn.click();
                return true;
            }
        } catch (legacyErr) {
            console.warn('[LM PARTY] Legacy fallback failed:', legacyErr);
        }

        if (window.toastr) {
            toastr.warning(_lmG1tag('game1.tag.party', 'game1.party.noApi'));
        }
        if (typeof onError === 'function') onError('party_api_unavailable');
        return false;
    };


/*
 * ─────────────────────────────────────────────────────────────────────────────
 * ACHIEVEMENTS
 * ─────────────────────────────────────────────────────────────────────────────
 */


/*
 * Return all configured achievement thresholds for one type.
 *
 * Returns an array sorted by goal (ascending).
 */
window.getAgarAchievements =
    /** @param {unknown} type */
    function (
        type: unknown
    ) {
        var achievementType =
            String(
                type || ''
            ).trim();

        if (!achievementType) {
            return [];
        }

        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .achievementsByType
        ) {
            return [];
        }

        return (
            index
                .achievementsByType[
                    achievementType
                ] ||
            []
        );
    };


/*
 * Return every configured achievement type.
 */
window.getAgarAchievementTypes =
    function () {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .achievementsByType
        ) {
            return [];
        }

        return Object
            .keys(
                index
                    .achievementsByType
            );
    };


/*
 * ═══════════════════════════════════════════════════════════════════════════
 * SERVER-AUTHORITATIVE CHALLENGES / ACHIEVEMENTS
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Definitions come from GameConfiguration Achievements.
 * Actual per-game values come from the server's game-over response
 * (gameOverField.gameSessionStats + xpLevelUpdates).
 *
 * Mapping:
 *   normal_cells_eaten -> gameSessionStats.normalCellsEaten
 *   time_total         -> gameSessionStats.timeTotal
 *   final_level        -> xpLevelUpdates.finalLevel
 *   top_position       -> gameSessionStats.topPosition
 *   game_ended         -> receipt of gameOverField itself
 *   final_position     -> gameSessionStats.finalPosition
 */


window._lmLastChallengeEvaluation =
    window._lmLastChallengeEvaluation || null;


window.getAgarChallengeDirection =
    /** @param {unknown} type */
    function (type: unknown) {
        type = String(type || '').trim().toLowerCase();
        if (type === 'top_position' || type === 'final_position') {
            return 'lower';
        }
        return 'higher';
    };


/*
 * Read a numeric field without converting missing into zero.
 */
window._lmReadChallengeNumber =
    /** @param {unknown} object the game-over stats (server data, checked below) @param {string | string[]} fieldNames @param {boolean} [positiveOnly] */
    function (object: unknown, fieldNames: string | string[], positiveOnly?: boolean) {
        if (!object || typeof object !== 'object') {
            return { known: false, value: null, field: '' };
        }
        if (!Array.isArray(fieldNames)) {
            fieldNames = [fieldNames];
        }
        for (var i = 0; i < fieldNames.length; i++) {
            var field = fieldNames[i];
            if (!field || (object as Record<string, unknown>)[field] === undefined || (object as Record<string, unknown>)[field] === null) {
                continue;
            }
            var raw = (object as Record<string, unknown>)[field];
            var value;
            if (raw && typeof raw === 'object' && typeof (raw as { toNumber?: unknown }).toNumber === 'function') {
                value = (raw as { toNumber(): number }).toNumber();
            } else {
                value = Number(raw);
            }
            if (!Number.isFinite(value)) continue;
            if (positiveOnly && value <= 0) continue;
            return { known: true, value: value, field: field };
        }
        return { known: false, value: null, field: '' };
    };


/*
 * Resolve the ONE authoritative raw value for one challenge type.
 */
window.getAgarChallengeMetric =
    /** @param {string} type @param {unknown} gameSessionStats the game-over stats (server data, checked below) @param {LmChallengeContext | null} [context] */
    function (type: string, gameSessionStats: unknown, context?: LmChallengeContext | null) {
        type = String(type || '').trim().toLowerCase();
        gameSessionStats = (gameSessionStats && typeof gameSessionStats === 'object') ? gameSessionStats : {};
        context = (context && typeof context === 'object') ? context : {};

        var result;

        switch (type) {
            case 'normal_cells_eaten':
                result = window._lmReadChallengeNumber(gameSessionStats, ['normalCellsEaten'], false);
                break;

            case 'time_total':
                result = window._lmReadChallengeNumber(gameSessionStats, ['timeTotal', 'longestTimeAlive'], false);
                break;

            case 'final_level':
                result = window._lmReadChallengeNumber(context, ['finalLevel'], false);
                if (!result.known) {
                    result = window._lmReadChallengeNumber(gameSessionStats, ['finalLevel'], false);
                }
                break;

            case 'top_position':
                result = window._lmReadChallengeNumber(gameSessionStats, ['topPosition'], true);
                break;

            case 'game_ended':
                if (context.gameEnded === true) {
                    result = { known: true, value: 1, field: 'gameOverField' };
                } else {
                    result = { known: false, value: null, field: '' };
                }
                break;

            case 'final_position':
                result = window._lmReadChallengeNumber(gameSessionStats, ['finalPosition'], true);
                break;

            default:
                result = { known: false, value: null, field: '' };
                break;
        }

        return {
            type: type,
            known: !!result.known,
            rawValue: result.known ? result.value : null,
            sourceField: result.field || '',
            direction: window.getAgarChallengeDirection(type)
        };
    };


/*
 * Evaluate every configured Challenge against one game-over snapshot.
 */
window.evaluateAgarChallenges =
    /** @param {unknown} gameSessionStats the game-over stats (server data, checked below) @param {LmChallengeContext | null} [context] */
    function (gameSessionStats: unknown, context?: LmChallengeContext | null) {
        gameSessionStats = (gameSessionStats && typeof gameSessionStats === 'object') ? gameSessionStats : {};
        context = (context && typeof context === 'object') ? context : {};

        var challengeTypes = typeof window.getAgarAchievementTypes === 'function'
            ? window.getAgarAchievementTypes() : [];

        var evaluation = {
            evaluatedAt: Date.now(),
            source: 'gameOverField',
            persistentUnlockKnown: false,
            gameSessionStats: gameSessionStats,
            context: {
                gameEnded: context.gameEnded === true,
                finalLevel: Number.isFinite(Number(context.finalLevel))
                    ? Number(context.finalLevel) : null
            },
            types: /** @type {object[]} */ (([]) as object[]),
            byType: Object.create(null),
            metThresholds: /** @type {object[]} */ (([]) as object[]),
            knownThresholdCount: 0,
            metThresholdCount: 0
        };

        for (var typeIndex = 0; typeIndex < challengeTypes.length; typeIndex++) {
            var type = String(challengeTypes[typeIndex] || '').trim();
            if (!type) continue;

            var definitions = typeof window.getAgarAchievements === 'function'
                ? window.getAgarAchievements(type).slice() : [];
            if (definitions.length === 0) continue;

            var metric = window.getAgarChallengeMetric(type, gameSessionStats, context);
            var direction = metric.direction;
            var thresholds = [];
            var metCount = 0;
            var firstDivisor = 1;

            for (var thresholdIndex = 0; thresholdIndex < definitions.length; thresholdIndex++) {
                var definition = definitions[thresholdIndex];
                if (!definition) continue;

                var goal = Number(definition.goal);
                if (!Number.isFinite(goal)) continue;

                var divisor = Number(definition.serverConversionDivisor);
                if (!Number.isFinite(divisor) || divisor <= 0) divisor = 1;
                if (thresholdIndex === 0) firstDivisor = divisor;

                var displayValue = metric.known ? (metric.rawValue / divisor) : null;
                var met = false;
                /* metric.known: displayValue is a number below */

                if (metric.known) {
                    if (direction === 'lower') {
                        met = /** @type {number} */ ((displayValue) as number) > 0 && /** @type {number} */ ((displayValue) as number) <= goal;
                    } else {
                        met = /** @type {number} */ ((displayValue) as number) >= goal;
                    }
                }

                var progressRatio = 0;
                if (metric.known) {
                    if (direction === 'lower') {
                        if (/** @type {number} */ ((displayValue) as number) > 0) {
                            progressRatio = met ? 1 : Math.max(0, Math.min(1, goal / /** @type {number} */ ((displayValue) as number)));
                        }
                    } else if (goal > 0) {
                        progressRatio = Math.max(0, Math.min(1, /** @type {number} */ ((displayValue) as number) / goal));
                    }
                }

                var threshold = {
                    type: type,
                    goal: goal,
                    playGamesId: definition.playGamesId ? String(definition.playGamesId) : '',
                    serverConversionDivisor: divisor,
                    rawValue: metric.known ? metric.rawValue : null,
                    displayValue: displayValue,
                    known: metric.known,
                    metThisGame: met,
                    progressRatio: progressRatio,
                    raw: definition
                };

                thresholds.push(threshold);
                if (metric.known) evaluation.knownThresholdCount++;
                if (met) {
                    metCount++;
                    evaluation.metThresholdCount++;
                    evaluation.metThresholds.push(threshold);
                }
            }

            var convertedMetricValue = metric.known ? (metric.rawValue / firstDivisor) : null;

            var nextThreshold = null;
            for (var nextIndex = 0; nextIndex < thresholds.length; nextIndex++) {
                if (!thresholds[nextIndex].metThisGame) {
                    nextThreshold = thresholds[nextIndex];
                    break;
                }
            }

            var group = {
                type: type,
                known: metric.known,
                rawValue: metric.known ? metric.rawValue : null,
                displayValue: convertedMetricValue,
                sourceField: metric.sourceField,
                direction: direction,
                serverConversionDivisor: firstDivisor,
                thresholds: thresholds,
                metCount: metCount,
                thresholdCount: thresholds.length,
                nextThreshold: nextThreshold,
                allMetThisGame: (metric.known && thresholds.length > 0 && metCount === thresholds.length)
            };

            evaluation.types.push(group);
            evaluation.byType[type] = group;
        }

        window._lmLastChallengeEvaluation = evaluation;

        try {
            document.dispatchEvent(
                new CustomEvent('lm-challenges-evaluated', { detail: evaluation })
            );
        } catch (challengeEventError) { }

        return evaluation;
    };


window.getAgarLastChallengeEvaluation =
    function () {
        return window._lmLastChallengeEvaluation || null;
    };


/*
 * ─────────────────────────────────────────────────────────────────────────────
 * BATTLE ROYALE - KILL REASONS
 * ─────────────────────────────────────────────────────────────────────────────
 */


/*
 * Return all configured message-tag entries for one kill reason.
 */
window.getAgarBRKillReasonMessages =
    /** @param {unknown} reason */
    function (
        reason: unknown
    ) {
        var killReason =
            String(
                reason || ''
            ).trim();

        if (!killReason) {
            return [];
        }

        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .battleRoyaleKillReasonsByReason
        ) {
            return [];
        }

        return (
            index
                .battleRoyaleKillReasonsByReason[
                    killReason
                ] ||
            []
        );
    };


/*
 * Return every configured BR kill reason type.
 */
window.getAgarBRKillReasonTypes =
    function () {
        var index =
            window
                .getAgarConfigIndex();

        if (
            !index ||
            !index
                .battleRoyaleKillReasonsByReason
        ) {
            return [];
        }

        return Object
            .keys(
                index
                    .battleRoyaleKillReasonsByReason
            );
    };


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
        var counters =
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
            var val =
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
        var gameplay =
            window
                .getAgarConfigSection(
                    'Gameplay - Boosts'
                );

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

        var info = window.getAgarPremiumPotionInfo(productId);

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


        var purchase =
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
        var reward =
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
 * one-shot flag, so a config replaced later (shop version picker) is applied too,
 * and a failed init (e.g. a missing section) can be retried. */
window._lmGameConfigInitSource = window._lmGameConfigInitSource || null;

/** @param {LmGameConfiguration | null | undefined} gc */
function _initGameConfigSections(gc: LmGameConfiguration | null | undefined) {
    if (!gc || !gc.gameConfig) return;
    if (window._lmGameConfigInitSource === gc) return;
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
        gc.gameConfig["Gameplay - Equippable Skins"];

    /* ── Spine Animations Map ── */
    window.SpineSkinMap = {};
    try {
        var spineAnims =
            gc.gameConfig[
                "Visual - Prod. Spine Animations"
            ];
        if (spineAnims) {
            for (
                var s = 0;
                s < spineAnims.length;
                s++
            ) {
                if (
                    spineAnims[s].productId &&
                    spineAnims[s].spineFileName
                ) {
                    window.SpineSkinMap[
                        spineAnims[s].productId
                    ] = spineAnims[s].spineFileName;
                }
            }
        }
    } catch (e) {}


    /* ── Vanilla Skin URL Map (one builder, see _lmBuildVanillaSkinUrlMap) ── */
    _lmBuildVanillaSkinUrlMap();

    /* ── Free Skins ── */
    window.FreskinsMap = [];
    window.FreeSkins =
        gc.gameConfig["Gameplay - Free Skins"];
    for (
        var player = 0;
        player < window.FreeSkins.length;
        player++
    ) {
        window.FreskinsMap[player] =
            window.FreeSkins[player].id;
    }

    /*
     * ── Section globals (thin wrappers) ──
     *
     * These remain for backward compatibility with
     * consumers in skinsAndDeals.js, lm_extended_ui.js,
     * and ogario.v4.js (e.g. WalletSoftPurchasesConfig).
     *
     * New code should use getAgarConfigSection() instead.
     */
    try {
        window.LeaguesPrizesConfig =
            getAgarConfigSection(
                "Leagues - Prizes"
            );
        window.LeaguesTiersConfig =
            getAgarConfigSection(
                "Leagues - Tiers"
            );
        window.OfferableBundlesConfig =
            getAgarConfigSection(
                "Wallet - Offerable Bundles"
            );
        window.VisualBundlesConfig =
            getAgarConfigSection(
                "Visual - Bundles"
            );
        window.WalletProductBundlesConfig =
            getAgarConfigSection(
                "Wallet - Product Bundles"
            );
        window.PricesMatrixConfig =
            getAgarConfigSection(
                "Prices - Matrix"
            );
        window.PotionHelpConfig =
            getAgarConfigSection(
                "Visual - Potion Help"
            );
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

        for (
            var freeSkinProjectionIndex = 0;
            freeSkinProjectionIndex <
                window
                    .FreeSkins
                    .length;
            freeSkinProjectionIndex++
        ) {
            var freeSkinProjectionRow =
                window
                    .FreeSkins[
                        freeSkinProjectionIndex
                    ];

            if (
                freeSkinProjectionRow &&
                freeSkinProjectionRow.id !==
                    undefined &&
                freeSkinProjectionRow.id !==
                    null
            ) {
                window
                    .FreskinsMap[
                        freeSkinProjectionIndex
                    ] =
                    freeSkinProjectionRow
                        .id;
            }
        }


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
        Object.keys(gc.gameConfig).length +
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
                    displayName: players[i].id || players[i].uid || ('Player ' + (entries.length + 1)),
                    uid: players[i].uid || '',
                    level: players[i].level ? parseInt(players[i].level, 10) || 1 : 1,
                    country: (players[i].country || 'us').toLowerCase().replace(/[^a-z]/g, ''),
                    icon: players[i].icon || 'https://www.legendmod.ml/LMexpress/assets/icons/profilepic_guest.png',
                    socialid: players[i].socialid || '',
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
            window.lastLeaguesResponse = detail;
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
