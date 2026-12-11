// @ts-check
/* quests.js: the active quests list and its repaint ticker (displayActiveQuests).
 * Moved unchanged from LMexpress/engine/core/world/economy-handlers.js (#80 A3).
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);

    window._lmMergeDescriptors(LM, {

        /* A quest's configured text: its 'Visual - Quests' row, the goal converted by its
         * serverConversionDivisor and the description with that goal (the generic text without a row).
         * Pure: displayActiveQuests and the multibox roster's per-unit quests (lmEconomySummary) use it. */
        lmQuestDescribe(type: string, goal: unknown): LmQuestDescription {
            var item = { goal: goal as number | string | undefined };
            /* a 'Visual - Quests' row (config-events.js; LmGcField on Window, config.d.ts) */
            var visual: LmAgarConfigRow | null =
                typeof window
                    .getAgarVisualQuest ===
                    'function'
                    ? window
                        .getAgarVisualQuest(
                            type
                        )
                    : null;


            /*
             * GameConfiguration owns conversion.
             */
            var divisor =
                visual
                    ? Number(
                        visual
                            .serverConversionDivisor
                    )
                    : 1;


            if (
                !Number.isFinite(
                    divisor
                ) ||
                divisor <= 0
            ) {
                divisor =
                    1;
            }


            var rawGoal =
                Number(
                    item.goal
                );


            if (
                !Number.isFinite(
                    rawGoal
                )
            ) {
                rawGoal =
                    0;
            }


            var displayGoal =
                rawGoal /
                divisor;


            /*
             * Keep valid fractional conversions while removing
             * floating-point garbage.
             */
            var nearestInteger =
                Math.round(
                    displayGoal
                );


            if (
                Math.abs(
                    displayGoal -
                    nearestInteger
                ) <
                0.000001
            ) {
                displayGoal =
                    nearestInteger;
            } else {
                displayGoal =
                    Math.round(
                        displayGoal *
                        100
                    ) /
                    100;
            }


            var description =
                '';


            /*
             * Prefer the exact configured user-facing description.
             */
            if (
                visual &&
                visual.description
            ) {
                description =
                    String(
                        visual.description
                    );


                if (
                    description.indexOf(
                        '{0}'
                    ) !== -1
                ) {
                    description =
                        description.replace(
                            /\{0\}/g,
                            String(
                                displayGoal
                            )
                        );
                } else {
                    description +=
                        ' ' +
                        displayGoal;
                }

            } else {
                /*
                 * Generic fallback only.
                 *
                 * Do not duplicate a second hardcoded quest catalogue.
                 */
                var readableType =
                    type
                        .replace(
                            /_/g,
                            ' '
                        )
                        .replace(
                            /\b\w/g,
                            function (
                                character
                            ) {
                                return character
                                    .toUpperCase();
                            }
                        );


                description =
                    readableType +
                    ': ' +
                    displayGoal;
            }
            return { visual: visual, divisor: divisor, rawGoal: rawGoal, displayGoal: displayGoal, description: description };
        },


        /*
         * ═══════════════════════════════════════════════════════════════
         * ACTIVE QUESTS
         * ═══════════════════════════════════════════════════════════════
         *
         * LIVE SERVER:
         *
         *      type
         *      goal
         *      expiresInSeconds
         *
         * GAMECONFIGURATION / Visual - Quests:
         *
         *      questType
         *      description
         *      serverConversionDivisor
         *
         * No manual /60 conversion.
         * No quest-specific numeric conversion in LM.
         */
        /** @param {Array<{ type?: string, goal?: number | string, progress?: number | string, expiresInSeconds?: number | string, _lmExpiresAt?: number | string } | null | undefined> | null | undefined} items */
        displayActiveQuests(items: Array<{ type?: string, goal?: number | string, progress?: number | string, expiresInSeconds?: number | string, _lmExpiresAt?: number | string } | null | undefined> | null | undefined) {
            var questContainer =
                $('#quest-active');


            questContainer
                .empty();


            if (
                !Array.isArray(
                    items
                )
            ) {
                items = [];
            }


            window._lmActiveQuests =
                [];


            /* Stop the previous repaint ticker before the empty-list return: once every
             * quest has run out it must not keep firing empty updates every 30 s. */
            if (window._lmQuestTicker) {
                clearInterval(window._lmQuestTicker);
                window._lmQuestTicker = null;
            }


            if (
                items.length ===
                0
            ) {
                try {
                    document.dispatchEvent(
                        new CustomEvent(
                            'lm-active-quests-updated',
                            {
                                detail:
                                    window
                                        ._lmActiveQuests
                            }
                        )
                    );
                } catch (
                    emptyQuestEventError
                ) {
                }


                return;
            }


            var receivedAt =
                Date.now();


            for (
                var i = 0;
                i < items.length;
                i++
            ) {
                var item =
                    items[i];


                if (
                    !item ||
                    !item.type
                ) {
                    continue;
                }


                var type =
                    String(
                        item.type
                    );


                /* the configured text and the converted goal (lmQuestDescribe) */
                var described = this.lmQuestDescribe(type, item.goal);
                var visual: LmAgarConfigRow | null = described.visual, divisor = described.divisor,
                    rawGoal = described.rawGoal, displayGoal = described.displayGoal;

                var secondsRemaining =
                    Math.max(
                        0,
                        Number(
                            item
                                .expiresInSeconds
                        ) ||
                        0
                    );


                /* The ticker below carries the exact expiry (_lmExpiresAt): rebuilding it from
                 * whole seconds lost up to 1 s on every 30 s repaint. */
                var expiresAt =
                    Number(item._lmExpiresAt) > 0
                        ? Number(item._lmExpiresAt)
                        : receivedAt +
                            secondsRemaining *
                            1000;


                var remainingText =
                    typeof window
                        .formatAgarDurationSeconds ===
                        'function'
                        ? window
                            .formatAgarDurationSeconds(
                                secondsRemaining,
                                true
                            )
                        : (
                            secondsRemaining +
                            's'
                        );


                var description = described.description;


                var fullText =
                    description +
                    ' \u2014 ' +
                    remainingText +
                    ' remaining';


                /*
                 * Use text(), not html(), because quest/config strings
                 * should never be interpreted as markup.
                 *
                 * A separate <div> also means multiple active quests do
                 * not overwrite each other.
                 */
                $('<div>')
                    .text(
                        fullText
                    )
                    .appendTo(
                        questContainer
                    );


                window
                    ._lmActiveQuests
                    .push({
                        type:
                            type,

                        rawGoal:
                            rawGoal,

                        displayGoal:
                            displayGoal,

                        serverConversionDivisor:
                            divisor,

                        expiresInSeconds:
                            secondsRemaining,

                        receivedAt:
                            receivedAt,

                        expiresAt:
                            expiresAt,

                        description:
                            description,

                        visual:
                            visual,

                        raw:
                            item
                    });
            }


            /* The "... remaining" text was built once and never counted down (boosts redraw every
             * 30 s). Redraw the quests the same way from expiresAt; expired ones drop out.
             * (The previous ticker was stopped at the top.) */
            if (window._lmActiveQuests.length) {
                var _lmQuestApp = this;
                /* Repaint by the first expiry when it is sooner than 30 s (as the boosts): a quest
                 * that ran out stayed listed for up to 30 s. Each repaint sets the next delay. */
                var questNextExpiry = Infinity;
                for (var nqi = 0; nqi < window._lmActiveQuests.length; nqi++) {
                    questNextExpiry = Math.min(questNextExpiry, Number(window._lmActiveQuests[nqi].expiresAt) || 0);
                }
                window._lmQuestTicker = setInterval(function () {
                    if (document.hidden) return;
                    var list = window._lmActiveQuests || [];
                    var now = Date.now(), raws = [];
                    for (var qi = 0; qi < list.length; qi++) {
                        var q = list[qi];
                        if (!q || !q.raw) continue;
                        var qExpiresAt = Number(q.expiresAt) || 0;
                        var left = Math.ceil((qExpiresAt - now) / 1000);
                        if (left <= 0) continue;
                        raws.push(Object.assign({}, q.raw, { expiresInSeconds: left, _lmExpiresAt: qExpiresAt }));
                    }
                    _lmQuestApp.displayActiveQuests(raws);
                }, Math.min(30000, Math.max(1000, questNextExpiry - Date.now() + 250)));
            }

            /* the in-game quest box was removed; menu quests still dispatch lm-active-quests-updated */

            try {
                document.dispatchEvent(
                    new CustomEvent(
                        'lm-active-quests-updated',
                        {
                            detail:
                                window
                                    ._lmActiveQuests
                        }
                    )
                );
            } catch (
                questEventError
            ) {
            }
        }
    });

    window._lmCore_quests = true;
})();
