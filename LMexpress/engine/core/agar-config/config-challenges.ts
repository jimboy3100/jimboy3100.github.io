// @ts-check
/* config-challenges.js — GameConfiguration achievements, challenge evaluation and Battle Royale kill reasons.
 * Moved unchanged from config-economy.js (#80 G7).
 */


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
            byType: Object.create(null) as Record<string, object>,
            metThresholds: /** @type {object[]} */ (([]) as object[]),
            knownThresholdCount: 0,
            metThresholdCount: 0
        };

        for (var typeIndex = 0; typeIndex < challengeTypes.length; typeIndex++) {
            var type = String(challengeTypes[typeIndex] || '').trim();
            if (!type) continue;

            var definitions = typeof window.getAgarAchievements === 'function'
                ? (window.getAgarAchievements(type) as LmAgarConfigRows).slice() : [];
            if (definitions.length === 0) continue;

            var metric = window.getAgarChallengeMetric(type, gameSessionStats, context);
            var direction = metric.direction;
            var thresholds = [];
            var metCount = 0;
            var firstDivisor = 1;

            for (var thresholdIndex = 0; thresholdIndex < definitions.length; thresholdIndex++) {
                var definition = definitions[thresholdIndex];
                if (!definition) continue;

                var goal = Number(definition['goal']);
                if (!Number.isFinite(goal)) continue;

                var divisor = Number(definition['serverConversionDivisor']);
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
                    playGamesId: definition['playGamesId'] ? String(definition['playGamesId']) : '',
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

window._lmCore_config_challenges = true;
