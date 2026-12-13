// @ts-check
/* potions.js: potion slots from the server (newPotion, updatePotions), the brew-end timer and autobrew.
 * Moved unchanged from LMexpress/engine/core/world/economy-handlers.js (#80 A3).
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);

    window._lmMergeDescriptors(LM, {


        /** @param {{ productId?: string, slot?: number | string, status?: number | string, secondsRemaining?: number | string } | null | undefined} s */
        newPotion(s: { productId?: string, slot?: number | string, status?: number | string, secondsRemaining?: number | string } | null | undefined) {
            if (
                !s ||
                !this.user
            ) {
                return;
            }


            if (
                !this.user
                    .potionsStatus
            ) {
                this.user
                    .potionsStatus =
                    {};
            }


            var productId =
                s.productId ||
                '';


            var slot =
                parseInt(
                    /** @type {string} */ ((s.slot) as string),
                    10
                );


            if (
                !slot ||
                slot < 1 ||
                slot > 3
            ) {
                return;
            }


            var status =
                Number(
                    s.status
                ) || 0;


            var secondsRemaining =
                Math.max(
                    0,
                    Number(
                        s
                            .secondsRemaining
                    ) || 0
                );


            var receivedAt =
                Date.now();


            var readyAt =
                receivedAt +
                secondsRemaining *
                1000;


            var expires =
                new Date(
                    readyAt
                );


            var potionKey =
                'potion' +
                slot;


            this.user
                .potionsStatus[
                    potionKey
                ] = {
                    type:
                        productId,

                    productId:
                        productId,

                    status:
                        status,

                    slot:
                        slot,

                    secondsRemaining:
                        secondsRemaining,

                    receivedAt:
                        receivedAt,

                    readyAt:
                        readyAt,

                    expires:
                        expires,

                    raw:
                        s
                };


            $(
                '#' +
                potionKey +
                ' img'
            )
                .attr(
                    'src',
                    'https://www.legendmod.ml/LMexpress/assets/icons/' +
                    productId +
                    '.png'
                );


            if (
                status === 1
            ) {
                $(
                    '#' +
                    potionKey +
                    ' img'
                )
                    .css(
                        'border-color',
                        'red'
                    );


                $(
                    '#' +
                    potionKey +
                    ' div'
                )
                    .css(
                        'border-color',
                        'red'
                    )
                    .text(
                        'brew'
                    );


                /* the one autobrew path (the setting, the login gate, never while another slot
                 * brews); _lmArmPotionTimer below calls it again when a running brew ends */
                this.autobrew();
            }


            if (
                status === 2
            ) {
                /*
                 * Compatibility mirror only.
                 *
                 * Per-slot readyAt is authoritative from now on.
                 */
                this.user
                    .brewingEnd =
                    expires;


                $(
                    '#' +
                    potionKey +
                    ' img'
                )
                    .css(
                        'border-color',
                        'yellow'
                    );


                $(
                    '#' +
                    potionKey +
                    ' div'
                )
                    .css(
                        'border-color',
                        'yellow'
                    )
                    .text(
                        expires
                            .toTimeString()
                            .replace(
                                /^(\d{2}:\d{2}).*/,
                                '$1'
                            )
                    );
            }


            if (
                status === 3
            ) {
                this.user
                    .brewedSlots =
                    (
                        Number(
                            this.user
                                .brewedSlots
                        ) || 0
                    ) +
                    1;


                $(
                    '#' +
                    potionKey +
                    ' img'
                )
                    .css(
                        'border-color',
                        'green'
                    );


                $(
                    '#' +
                    potionKey +
                    ' div'
                )
                    .css(
                        'border-color',
                        'green'
                    )
                    .text(
                        'open'
                    );
            }


            /*
             * Recompute rather than blindly decrementing.
             */
            var occupiedCount =
                Object.keys(
                    this.user
                        .potionsStatus
                )
                    .length;


            this.user
                .emptySlots =
                Math.max(
                    0,
                    3 -
                    occupiedCount
                );


            this._lmArmPotionTimer();


            try {
                document.dispatchEvent(
                    new CustomEvent(
                        'lm-potions-updated',
                        {
                            detail:
                                this.user
                                    .potionsStatus
                        }
                    )
                );
            } catch (
                potionEventError
            ) {
            }
        },


        /*
         * The one autobrew timer of both potion packets. The server sends nothing when a brew
         * ends, so only this timer promotes the expired brewing slot to status 3 and calls
         * autobrew(). It is re-armed from every slot after each potion packet: a packet about
         * another slot (a new potion after a game) must not leave a brewing slot without it.
         */
        _lmArmPotionTimer() {
            if (
                window
                    .autobrewTimer
            ) {
                clearTimeout(
                    window
                        .autobrewTimer
                );

                window
                    .autobrewTimer =
                    null;
            }


            var earliestBrewingReadyAt = 0;
            var armStatuses = (this.user && this.user.potionsStatus) || {};
            var armKeys = Object.keys(armStatuses);
            for (var ai = 0; ai < armKeys.length; ai++) {
                var armPotion = armStatuses[armKeys[ai]];
                var armReadyAt = armPotion && armPotion.status === 2 ? Number(armPotion.readyAt) || 0 : 0;
                if (armReadyAt > 0 && (!earliestBrewingReadyAt || armReadyAt < earliestBrewingReadyAt)) {
                    earliestBrewingReadyAt = armReadyAt;
                }
            }


            if (
                earliestBrewingReadyAt
            ) {
                window
                    .autobrewTimer =
                    setTimeout(
                        function () {
                            /*
                             * Locally promote any expired brewing slots
                             * from status=2 to status=3 ("open").
                             *
                             * The server does not push a status-change
                             * packet when brewing finishes.
                             */
                            var promoted =
                                false;


                            /*
                             * A slot that still brews after this one (two brews at once: a manual
                             * brew or the server's list) gets its own timer below; autobrew()
                             * returns early while it brews, so no packet would re-arm it.
                             */
                            var stillBrewing =
                                false;


                            window
                                .autobrewTimer =
                                null;


                            var promoteNow =
                                Date.now();


                            var statuses =
                                (
                                    LM && /* local LM; window.LM is only a UI stub */
                                    LM.user &&
                                    LM.user
                                        .potionsStatus
                                ) ||
                                {};


                            var keys =
                                Object.keys(
                                    statuses
                                );


                            for (
                                var pi = 0;
                                pi <
                                    keys.length;
                                pi++
                            ) {
                                var pk =
                                    keys[pi];


                                var pv =
                                    statuses[pk];


                                if (
                                    !pv ||
                                    pv.status !==
                                        2
                                ) {
                                    continue;
                                }


                                var pReadyAt =
                                    Number(
                                        pv.readyAt
                                    ) || 0;


                                if (
                                    pReadyAt >
                                        promoteNow
                                ) {
                                    stillBrewing =
                                        true;
                                }


                                if (
                                    pReadyAt > 0 &&
                                    pReadyAt <=
                                        promoteNow
                                ) {
                                    pv.status = 3;

                                    promoted =
                                        true;


                                    /*
                                     * Update legacy DOM.
                                     */
                                    $(
                                        '#' +
                                        pk +
                                        ' img'
                                    )
                                        .css(
                                            'border-color',
                                            'green'
                                        );


                                    $(
                                        '#' +
                                        pk +
                                        ' div'
                                    )
                                        .css(
                                            'border-color',
                                            'green'
                                        )
                                        .text(
                                            'open'
                                        );
                                }
                            }


                            if (
                                promoted
                            ) {
                                try {
                                    document
                                        .dispatchEvent(
                                            new CustomEvent(
                                                'lm-potions-updated',
                                                {
                                                    detail:
                                                        statuses
                                                }
                                            )
                                        );
                                } catch (
                                    promoteEventErr
                                ) {
                                }
                            }


                            if (
                                LM && /* local LM; window.LM is only a UI stub */
                                typeof LM
                                    .autobrew ===
                                    'function'
                            ) {
                                LM
                                    .autobrew();
                            }


                            /*
                             * Only a slot whose end is still ahead is timed again (expired
                             * ones were promoted above, so this never re-fires at 0 ms);
                             * nothing left brewing keeps the old behaviour: no timer.
                             */
                            if (
                                stillBrewing &&
                                LM &&
                                typeof LM
                                    ._lmArmPotionTimer ===
                                    'function'
                            ) {
                                LM
                                    ._lmArmPotionTimer();
                            }
                        },
                        Math.max(
                            0,
                            earliestBrewingReadyAt -
                            Date.now()
                        )
                    );
            } else {
                /*
                 * No brew currently active.
                 * Check whether an obtained potion should now be started.
                 */
                window
                    .autobrewTimer =
                    setTimeout(
                        function () {
                            if (
                                LM && /* local LM; window.LM is only a UI stub */
                                typeof LM
                                    .autobrew ===
                                    'function'
                            ) {
                                LM
                                    .autobrew();
                            }
                        },
                        3000
                    );
            }
        },


        /** @param {Array<{ productId?: string, slot?: number | string, status?: number | string, secondsRemaining?: number | string } | null | undefined> | null | undefined} slots */
        updatePotions(slots: Array<{ productId?: string, slot?: number | string, status?: number | string, secondsRemaining?: number | string } | null | undefined> | null | undefined) {
            if (
                !Array.isArray(
                    slots
                ) ||
                !this.user
            ) {
                return;
            }


            if (
                !this.user
                    .potionsStatus
            ) {
                this.user
                    .potionsStatus =
                    {};
            }


            var empty = [
                'potion1',
                'potion2',
                'potion3'
            ];


            this.user
                .brewedSlots =
                0;


            var now =
                Date.now();


            var earliestBrewingReadyAt =
                0;


            for (
                var i = 0;
                i < slots.length;
                i++
            ) {
                var s =
                    slots[i];


                if (!s) {
                    continue;
                }


                var slot =
                    parseInt(
                        /** @type {string} */ ((s.slot) as string),
                        10
                    );


                if (
                    !slot ||
                    slot < 1 ||
                    slot > 3
                ) {
                    continue;
                }


                var potionKey =
                    'potion' +
                    slot;


                var emptyIndex =
                    empty.indexOf(
                        potionKey
                    );


                if (
                    emptyIndex !== -1
                ) {
                    empty.splice(
                        emptyIndex,
                        1
                    );
                }


                var productId =
                    s.productId ||
                    '';


                var status =
                    Number(
                        s.status
                    ) || 0;


                var secondsRemaining =
                    Math.max(
                        0,
                        Number(
                            s
                                .secondsRemaining
                        ) || 0
                    );


                var readyAt =
                    now +
                    secondsRemaining *
                    1000;


                var expires =
                    new Date(
                        readyAt
                    );


                this.user
                    .potionsStatus[
                        potionKey
                    ] = {
                        type:
                            productId,

                        productId:
                            productId,

                        status:
                            status,

                        slot:
                            slot,

                        secondsRemaining:
                            secondsRemaining,

                        receivedAt:
                            now,

                        readyAt:
                            readyAt,

                        expires:
                            expires,

                        raw:
                            s
                    };


                $(
                    '#' +
                    potionKey +
                    ' img'
                )
                    .attr(
                        'src',
                        'https://www.legendmod.ml/LMexpress/assets/icons/' +
                        productId +
                        '.png'
                    );


                if (
                    status === 1
                ) {
                    $(
                        '#' +
                        potionKey +
                        ' img'
                    )
                        .css(
                            'border-color',
                            'red'
                        );


                    $(
                        '#' +
                        potionKey +
                        ' div'
                    )
                        .css(
                            'border-color',
                            'red'
                        )
                        .text(
                            'brew'
                        );
                }


                if (
                    status === 2
                ) {
                    /*
                     * The server does not push a separate status-change
                     * when a brew finishes. If the timer has already expired,
                     * promote to status=3 locally so the UI, autobrew, and
                     * economy panel all see "open".
                     */
                    if (
                        readyAt > 0 &&
                        readyAt <=
                            now
                    ) {
                        status = 3;

                        var _lmPs = this.user
                            .potionsStatus[
                                potionKey
                            ];
                        if (_lmPs) _lmPs.status = 3;

                    } else {
                        if (
                            !earliestBrewingReadyAt ||
                            readyAt <
                                earliestBrewingReadyAt
                        ) {
                            earliestBrewingReadyAt =
                                readyAt;
                        }


                        $(
                            '#' +
                            potionKey +
                            ' img'
                        )
                            .css(
                                'border-color',
                                'yellow'
                            );


                        $(
                            '#' +
                            potionKey +
                            ' div'
                        )
                            .css(
                                'border-color',
                                'yellow'
                            )
                            .text(
                                expires
                                    .toTimeString()
                                    .replace(
                                        /^(\d{2}:\d{2}).*/,
                                        '$1'
                                    )
                            );
                    }
                }


                if (
                    status === 3
                ) {
                    this.user
                        .brewedSlots++;


                    $(
                        '#' +
                        potionKey +
                        ' img'
                    )
                        .css(
                            'border-color',
                            'green'
                        );


                    $(
                        '#' +
                        potionKey +
                        ' div'
                    )
                        .css(
                            'border-color',
                            'green'
                        )
                        .text(
                            'open'
                        );
                }
            }


            this.user
                .emptySlots =
                empty.length;


            /*
             * Remove slots no longer present in the authoritative server list.
             */
            for (
                var e = 0;
                e < empty.length;
                e++
            ) {
                var emptyPotion =
                    empty[e];


                delete this.user
                    .potionsStatus[
                        emptyPotion
                    ];


                $(
                    '#' +
                    emptyPotion +
                    ' img'
                )
                    .attr(
                        'src',
                        'https://www.legendmod.ml/LMexpress/assets/icons/potion_empty.png'
                    )
                    .css(
                        'border-color',
                        'grey'
                    );


                $(
                    '#' +
                    emptyPotion +
                    ' div'
                )
                    .css(
                        'border-color',
                        'grey'
                    )
                    .text(
                        'empty'
                    );
            }


            /*
             * Keep legacy property for old callers.
             * Never use this value for deciding a particular slot's readiness.
             */
            this.user
                .brewingEnd =
                earliestBrewingReadyAt
                    ? new Date(
                        earliestBrewingReadyAt
                    )
                    : new Date(
                        0
                    );


            this._lmArmPotionTimer();


            try {
                document.dispatchEvent(
                    new CustomEvent(
                        'lm-potions-updated',
                        {
                            detail:
                                this.user
                                    .potionsStatus
                        }
                    )
                );
            } catch (
                potionEventError
            ) {
            }
        },


        autobrew() {
            if (
                !defaultmapsettings
                    .autobrewing ||
                /* any login session: agar.io Facebook/Google, Expanding Land Discord/Google/Facebook
                 * (agar-auth.js; a guest has none) */
                typeof window
                    ._lmHasLoginSession !==
                    'function' ||
                !window
                    ._lmHasLoginSession()
            ) {
                return;
            }


            var statuses =
                (
                    LM.user &&
                    LM.user
                        .potionsStatus
                ) ||
                {};


            var values =
                Object.values<LmPotionSlot & { slot: number | string } | null | undefined>(
                    statuses
                );


            /*
             * Never begin another brew if one slot is still brewing.
             */
            for (
                var runningIndex = 0;
                runningIndex <
                    values.length;
                runningIndex++
            ) {
                var runningPotion =
                    values[
                        runningIndex
                    ];


                if (
                    runningPotion &&
                    runningPotion.status ===
                        2 &&
                    Number(
                        runningPotion
                            .readyAt
                    ) >
                        Date.now()
                ) {
                    return;
                }
            }


            /*
             * Start the first unbrewed potion.
             */
            for (
                var i = 0;
                i < values.length;
                i++
            ) {
                var potion =
                    values[i];


                if (
                    potion &&
                    potion.status ===
                        1
                ) {
                    /* #229 E3: the 5 s in-flight mark the potion panel and the strip use
                     * (_lmPotionBusy, cleared by lm-potions-updated): one opcode 122 per slot */
                    var brewSlot = Number(potion.slot);
                    var busy = window._lmPotionBusy = window._lmPotionBusy || {};
                    var busyAge = Date.now() - (busy[brewSlot] || 0);
                    if (
                        typeof window
                            .brewPotion ===
                            'function' &&
                        !(busyAge >= 0 && busyAge < 5000)
                    ) {
                        busy[brewSlot] = Date.now();
                        if (window.brewPotion(potion.slot) === false) delete busy[brewSlot];
                    }

                    break;
                }
            }
        },


        getPotionForOpen() {
            if (
                /* any login session: agar.io Facebook/Google, Expanding Land Discord/Google/Facebook
                 * (agar-auth.js; a guest has none) */
                typeof window
                    ._lmHasLoginSession !==
                    'function' ||
                !window
                    ._lmHasLoginSession()
            ) {
                return;
            }


            var now =
                Date.now();


            var statuses =
                (
                    LM.user &&
                    LM.user
                        .potionsStatus
                ) ||
                {};


            var values =
                Object.values<LmPotionSlot & { slot: number | string } | null | undefined>(
                    statuses
                );


            for (
                var i = 0;
                i < values.length;
                i++
            ) {
                var potion =
                    values[i];


                if (!potion) {
                    continue;
                }


                var readyAt =
                    Number(
                        potion
                            .readyAt
                    ) || 0;


                if (
                    !readyAt &&
                    potion.expires &&
                    typeof potion
                        .expires
                        .getTime ===
                        'function'
                ) {
                    readyAt =
                        potion
                            .expires
                            .getTime();
                }


                var slotReady =
                    potion.status ===
                        3 ||
                    (
                        potion.status ===
                            2 &&
                        readyAt > 0 &&
                        readyAt <=
                            now
                    );


                if (
                    slotReady
                ) {
                    if (
                        typeof window
                            .openPotion ===
                            'function'
                    ) {
                        window
                            .openPotion(
                                potion.slot,
                                false
                            );
                    }

                    break;
                }
            }
        }
    });
    window._lmCore_potions = true;
})();
