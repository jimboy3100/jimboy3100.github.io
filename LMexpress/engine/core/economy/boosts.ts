// @ts-check
/* boosts.js: the active boosts list and its countdown (displayActiveBoosts).
 * Moved unchanged from LMexpress/engine/core/world/economy-handlers.js (#80 A3).
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);

    window._lmMergeDescriptors(LM, {
        /*
         * ═══════════════════════════════════════════════════════════════
         * ACTIVE BOOSTS
         * ═══════════════════════════════════════════════════════════════
         *
         * LIVE SERVER:
         *
         *      productId
         *      expiresInSeconds
         *
         * GAMECONFIGURATION:
         *
         *      type
         *      multiplier
         *      configured duration
         *
         * Do not derive XP/Mass type from the first character anymore.
         */
        /** @param {Array<{ productId?: string | number, expiresInSeconds?: number | string, _lmExpiresAt?: number | string } | null | undefined> | null | undefined} items */
        displayActiveBoosts(items: Array<{ productId?: string | number, expiresInSeconds?: number | string, _lmExpiresAt?: number | string } | null | undefined> | null | undefined) {
            $('#xp-active')
                .empty();


            $('#mass-active')
                .empty();


            $('#coin-active')
                .empty();


            if (
                !Array.isArray(
                    items
                )
            ) {
                items = [];
            }


            window._lmActiveBoosts =
                Object.create(
                    null
                );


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
                    !item.productId
                ) {
                    continue;
                }


                var productId =
                    String(
                        item.productId
                    );


                var info =
                    typeof window
                        .getAgarBoostInfo ===
                        'function'
                        ? window
                            .getAgarBoostInfo(
                                productId
                            )
                        : null;


                var secondsRemaining =
                    Math.max(
                        0,
                        Number(
                            item
                                .expiresInSeconds
                        ) ||
                        0
                    );


                var expiresAt =
                    Number(item._lmExpiresAt) > 0
                        ? Number(item._lmExpiresAt)
                        : receivedAt +
                            secondsRemaining *
                            1000;


                var displayName =
                    typeof window
                        .formatAgarProduct ===
                        'function'
                        ? window
                            .formatAgarProduct(
                                productId,
                                1
                            )
                        : productId;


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


                var displayText =
                    displayName +
                    ' \u2014 ' +
                    remainingText +
                    ' remaining';


                var boostType =
                    info &&
                    info.type
                        ? String(
                            info.type
                        )
                            .toLowerCase()
                        : '';


                /*
                 * Save server state regardless of whether this client knows
                 * how to render a newly introduced product.
                 */
                window
                    ._lmActiveBoosts[
                        productId
                    ] = {
                        productId:
                            productId,

                        type:
                            boostType ||
                            null,

                        multiplier:
                            info
                                ? (
                                    Number(
                                        info.multiplier
                                    ) ||
                                    1
                                )
                                : 1,

                        configuredDurationMins:
                            info
                                ? (
                                    Number(
                                        info.durationMins
                                    ) ||
                                    0
                                )
                                : 0,

                        expiresInSeconds:
                            secondsRemaining,

                        receivedAt:
                            receivedAt,

                        expiresAt:
                            expiresAt,

                        displayName:
                            displayName,

                        config:
                            info,

                        raw:
                            item
                    };


                if (
                    boostType ===
                    'xp'
                ) {
                    $('#xp-active')
                        .text(
                            displayText
                        );


                    continue;
                }


                if (
                    boostType ===
                    'mass'
                ) {
                    $('#mass-active')
                        .text(
                            displayText
                        );


                    continue;
                }


                /*
                 * coin-active is retained for compatibility with older
                 * server products, but it is NOT classified as an XP/Mass
                 * gameplay boost.
                 */
                if (
                    boostType ===
                    'coin'
                ) {
                    $('#coin-active')
                        .text(
                            displayText
                        );


                    continue;
                }


                /*
                 * Unknown future product:
                 *
                 * retain state, but never invent gameplay semantics.
                 */
                console.warn(
                    '[LM BOOST] Active product has no configured boost type:',
                    productId,
                    item
                );
            }


            /*
             * The remaining time is written once per server message; repaint it
             * from expiresAt every 30 s and drop boosts that have run out.
             */
            if (window._lmBoostTicker) {
                clearInterval(window._lmBoostTicker);
                window._lmBoostTicker = null;
            }
            if (Object.keys(window._lmActiveBoosts).length) {
                var boostTickerApp = this;
                /* Repaint by the first expiry when it is sooner than 30 s: a boost that ran out
                 * between two repaints stayed listed as active for up to 30 s. Every repaint
                 * comes back here and sets the next delay. */
                var boostNextExpiry = Infinity;
                for (var nextId in window._lmActiveBoosts) {
                    boostNextExpiry = Math.min(boostNextExpiry, Number(window._lmActiveBoosts[nextId].expiresAt) || 0);
                }
                window._lmBoostTicker = setInterval(function () {
                    var tickList = [];
                    var tickNow = Date.now();
                    var tickActive = window._lmActiveBoosts || {};
                    for (var tickId in tickActive) {
                        var tickExpiresAt = Number(tickActive[tickId] && tickActive[tickId].expiresAt) || 0;
                        var tickLeft = Math.ceil((tickExpiresAt - tickNow) / 1000);
                        /* Carry the exact expiry: rebuilding it from the rounded-up seconds
                         * pushed it up to 1 s later on every 30 s tick. */
                        if (tickLeft > 0) tickList.push({ productId: tickId, expiresInSeconds: tickLeft, _lmExpiresAt: tickExpiresAt });
                    }
                    boostTickerApp.displayActiveBoosts(tickList);
                }, Math.min(30000, Math.max(1000, boostNextExpiry - Date.now() + 250)));
            }


            /*
             * Wallet/active state may have changed.
             *
             * initBoostDropdown() itself avoids unnecessary DOM rebuilding.
             */
            if (
                typeof window
                    .initBoostDropdown ===
                    'function'
            ) {
                try {
                    window
                        .initBoostDropdown(
                            false
                        );
                } catch (
                    boostSelectorError
                ) {
                    console.warn(
                        '[LM BOOST] Could not refresh configured boost selector:',
                        boostSelectorError
                    );
                }
            }


            try {
                document.dispatchEvent(
                    new CustomEvent(
                        'lm-active-boosts-updated',
                        {
                            detail:
                                window
                                    ._lmActiveBoosts
                        }
                    )
                );
            } catch (
                boostEventError
            ) {
            }
        }
    });
    window._lmCore_boosts = true;
})();
