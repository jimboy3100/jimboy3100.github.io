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
         * #236 item 5: with an opt-in potion setting on, one more check 1.5 s after the packet
         * (_lmPotionAuto: a brew that just started can use its free skip token), one timer.
         */
        _lmArmPotionTimer() {
            if (window._lmPotionAutoTimer) {
                clearTimeout(window._lmPotionAutoTimer);
                window._lmPotionAutoTimer = 0;
            }
            if (defaultmapsettings.autoOpenFullPotions || defaultmapsettings.autoSkipBrewTokens) {
                window._lmPotionAutoTimer = setTimeout(function () {
                    window._lmPotionAutoTimer = 0;
                    if (LM && typeof LM._lmPotionAuto === 'function') LM._lmPotionAuto();
                }, 1500);
            }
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


        /* #236: the slot autobrew starts, for P1 (autobrew) and each Multibox account (lmUnitEcoStep):
         * none while a slot still brews, else the first obtained potion (status 1); 0 none */
        lmPotionBrewPick(slots: Array<LmPotionPick | null | undefined>, now: number): number {
            var pick = 0;
            for (var i = 0; i < slots.length; i++) {
                var p = slots[i];
                if (!p) continue;
                if (Number(p.status) === 2 && Number(p.readyAt) > now) return 0;
                if (!pick && Number(p.status) === 1) pick = Number(p.slot) || 0;
            }
            return pick;
        },


        /* #236 item 5 (opt-in, both off by default): the potion slot to open on its own, for P1
         * (_lmPotionAuto) and each Multibox account (lmUnitEcoStep).
         *   open: with all three slots taken, a ready potion (status 3, or a brew whose time is over) is
         *         opened, which uses up that potion (its rewards) and frees the slot; a new potion still
         *         only drops at the end of a game the server gives one for (it is not guaranteed);
         *   tokenFor: (null: off) a brewing slot whose free skip-brew token the server listed in the
         *         wallet (tokenFor(slot) its id) is opened, which uses up that token; never a coin-priced
         *         skip: no purchase is made. One try per brew (tried: slot -> the brew end it was tried on).
         * null: nothing to open. */
        lmPotionAutoPick(slots: Array<LmPotionPick | null | undefined>, now: number, open: boolean, tokenFor: ((slot: number) => string) | null, tried: Record<string, number>): { slot: number; kind: 'open' | 'skip'; until: number } | null {
            var taken = 0, ready = 0, i: number, p: LmPotionPick | null | undefined, slot: number, at: number;
            for (i = 0; i < slots.length; i++) {
                p = slots[i];
                slot = p ? Number(p.slot) || 0 : 0;
                if (!p || slot < 1 || slot > 3 || !(Number(p.status) > 0)) continue;
                taken++;
                at = Number(p.readyAt) || 0;
                if (!ready && (Number(p.status) === 3 || (Number(p.status) === 2 && at > 0 && at <= now))) ready = slot;
            }
            if (open && taken >= 3 && ready) return { slot: ready, kind: 'open', until: 0 };
            if (!tokenFor) return null;
            for (i = 0; i < slots.length; i++) {
                p = slots[i];
                slot = p ? Number(p.slot) || 0 : 0;
                at = p ? Number(p.readyAt) || 0 : 0;
                /* the same brew: its end within a minute of the one tried (each slot list gives it again
                 * from the time it arrived) */
                if (!p || slot < 1 || slot > 3 || Number(p.status) !== 2 || !(at > now) || (tried[slot] || 0) + 60000 >= at) continue;
                if (tokenFor(slot)) return { slot: slot, kind: 'skip', until: at };
            }
            return null;
        },


        /* #236 item 5: P1's opt-in potion opening and free skip token (lmPotionAutoPick), through the one
         * open request (window.openPotion: its queue sends one per slot); any login session, as autobrew */
        _lmPotionAuto() {
            var open = !!defaultmapsettings.autoOpenFullPotions, skip = !!defaultmapsettings.autoSkipBrewTokens;
            if ((!open && !skip) || typeof window._lmHasLoginSession !== 'function' || !window._lmHasLoginSession() || typeof window.openPotion !== 'function') return;
            var statuses = (LM.user && LM.user.potionsStatus) || {};
            /* #236 review ECO-R10: the brews a skip token was tried on belong to the confirmed P1 account
             * (agar-identity.js: agarioUID, or expandingLandUID, from the server): another account starts with
             * none; the same account keeps them over a reconnect or a moment with no confirmed account (a
             * logout and the same login again). No skip token is used while no account is confirmed.
             * #236 review 7707536142 ECO-R12: each account keeps its own tries (A -> B -> A does not try A's
             * unchanged brew again), bounded: the last 8 accounts, and a try is dropped once its brew is over
             * (a brew that ended a minute ago can no longer match a listed brewing slot).
             * #236 review 7711084186 ECO-R13: a record that still holds a try of an unfinished brew is never
             * dropped to make room: only records with no try left go (above). With 8 accounts that all hold
             * one, a ninth account uses no skip token until one of those brews is over (opening a full potion
             * row and the manual controls stay as they are). */
            var who = window.agarioUID ? 'a:' + window.agarioUID : window.expandingLandUID ? 'e:' + window.expandingLandUID : '';
            if (!who) skip = false;
            var now = Date.now();
            var marks = Array.isArray(window._lmPotionSkipTried) ? window._lmPotionSkipTried : (window._lmPotionSkipTried = []);
            var tried: Record<string, number> = {}, mi: number, s: string;
            for (mi = marks.length - 1; mi >= 0; mi--) {
                for (s in marks[mi]!.tried) if ((marks[mi]!.tried[s] || 0) + 60000 < now) delete marks[mi]!.tried[s];
                if (marks[mi]!.who === who) tried = marks.splice(mi, 1)[0]!.tried;
                else if (!Object.keys(marks[mi]!.tried).length) marks.splice(mi, 1);
            }
            if (who) {
                if (marks.length < 8 || Object.keys(tried).length) marks.unshift({ who: who, tried: tried });
                else skip = false;
            }
            if (!open && !skip) return;
            /* the one skip-token rule (economy-helpers.js getSkipBrewTokenForSlot), P1's wallet */
            var tokenOf = window._lmSkipBrewTokenForSlot;
            var pick = this.lmPotionAutoPick(Object.values<LmPotionPick | null | undefined>(statuses as Record<string, LmPotionPick | null | undefined>), now, open,
                skip && typeof tokenOf === 'function' ? function (slot: number): string { return tokenOf!(slot); } : null, tried);
            if (!pick) return;
            if (window.openPotion(pick.slot, false) !== false && pick.kind === 'skip') tried[pick.slot] = pick.until;
        },


        autobrew() {
            /* #236 item 5 first (its own settings; a full slot row opened before a brew) */
            if (typeof this._lmPotionAuto === 'function') this._lmPotionAuto();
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


            var statuses = (LM.user && LM.user.potionsStatus) || {};
            /* #236: the one brew choice of P1 and the Multibox accounts (lmPotionBrewPick): never while a
             * slot still brews, else the first obtained potion */
            var brewSlot = this.lmPotionBrewPick(Object.values<LmPotionPick | null | undefined>(statuses as Record<string, LmPotionPick | null | undefined>), Date.now());
            if (brewSlot) {
                /* #229 E3: the 5 s in-flight mark the potion panel and the strip use
                 * (_lmPotionBusy, cleared by lm-potions-updated): one opcode 122 per slot */
                var busy = window._lmPotionBusy = window._lmPotionBusy || {};
                var busyAge = Date.now() - (busy[brewSlot] || 0);
                if (typeof window.brewPotion === 'function' && !(busyAge >= 0 && busyAge < 5000)) {
                    busy[brewSlot] = Date.now();
                    if (window.brewPotion(brewSlot) === false) delete busy[brewSlot];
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
