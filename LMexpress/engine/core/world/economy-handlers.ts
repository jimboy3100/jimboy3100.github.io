// @ts-check
/* economy-handlers.js: the wallet (updateWalletInfo), the timed events and the free coin countdown
 * (updateEvents, freeCoinTimeLeft). Extracted from LMexpress/engine/ogario.v4.js legendmod; the
 * session stats, potions, account settings and skin links, boosts, quests and profile moved to their
 * owners (#80 A3): ui/match-results.js, economy/potions.js, account/user-settings.js, economy/boosts.js,
 * economy/quests.js, account/user-info.js; handleSubmessage to world/proto-arena.js.
 */
(function () {
    var LM = window.legendmod;

    window._lmMergeDescriptors(LM, {
        /** @param {Array<{ type?: number, productId: string, amount: number }>} items */
        updateWalletInfo(items: Array<{ type?: number, productId: string, amount: number }>) {
            if (!this.user) this.user = { coins: 0, dna: 0, trophy: 0, level: 1, xp: 0, nextLevelXp: 0, boosts: {}, rushBoosts: {}, skins: {}, skinPieces: {}, potions: {}, potionsStatus: {}, skipBrew: {}, sessionId: '', tokens: {}, info: null, hasVIPSubscription: false };
            if (!this.user.boosts) this.user.boosts = {};
            for (var i = 0; i < items.length; i++) {
                var type = items[i].type;
                switch (type) {
                    case 1:
                        var name = items[i].productId;
                        switch (name) {
                            case "coin":
                                this.user.coins = items[i].amount;
                                $("#coins").html(`💰` + this.user.coins);
                                if (window._lmHooks) window._lmHooks.emit('shopAccountChanged', undefined); /* modules/shop follows (DEP-D3a) */
                                break;
                            case "dna":
                                this.user.dna = items[i].amount;
                                $("#dna").html(`🧬` + this.user.dna);
                                if (window._lmHooks) window._lmHooks.emit('shopAccountChanged', undefined); /* modules/shop follows (DEP-D3a) */
                                break;
                            case "create_skin_token":
                                this.user.skinCreateTokens = items[i].amount;
                                console.log("[LM] Skin creation tokens: " + items[i].amount);
                                break;
                            case "create_skin_token_for_vip_weekly":
                                this.user.skinCreateVIPTokens = items[i].amount;
                                console.log("[LM] VIP skin creation tokens: " + items[i].amount);
                                break;
                            default:
                                console.log("unknown item", items[i])
                        }
                        break;
                    case 2:
                        /*
                         * ═══════════════════════════════════════════════════════════
                         * NORMAL BOOST INVENTORY
                         * ═══════════════════════════════════════════════════════════
                         */

                        var boostWalletProductId =
                            String(
                                items[i]
                                    .productId ||
                                ''
                            );


                        var boostWalletAmount =
                            Math.max(
                                0,
                                Number(
                                    items[i]
                                        .amount
                                ) || 0
                            );


                        this.user
                            .boosts[
                                boostWalletProductId
                            ] =
                            boostWalletAmount;


                        if (
                            typeof window
                                .initBoostDropdown ===
                                'function'
                        ) {
                            window
                                .initBoostDropdown(
                                    true
                                );
                        }


                        /*
                         * Any open dedicated Boost Shop can now repaint immediately.
                         */
                        try {
                            document.dispatchEvent(
                                new CustomEvent(
                                    'lm-boost-inventory-updated',
                                    {
                                        detail: {
                                            productId:
                                                boostWalletProductId,

                                            amount:
                                                boostWalletAmount
                                        }
                                    }
                                )
                            );
                        } catch (
                            boostInventoryEventError
                        ) {
                        }


                        break;


                    case 3:
                        /*var name = items[i].productId;
                        if (name.includes && name.includes("_level_")) {
                          var level = name[name.length-1],
                              s = name.slice(0,name.length-1);
                          console.log(s, level)
                          if(level == "1") {
                            if(this.user.skins.hasOwnProperty(s+"2")) {break;}
                            if(this.user.skins.hasOwnProperty(s+"3")) {break;}
                          } else if(level == "2") {
                            if(this.user.skins.hasOwnProperty(s+"1")) {
                              //this.user.skins[name+"1"].disabled = true;
                              delete this.user.skins[s+"1"];}
                            if(this.user.skins.hasOwnProperty(s+"3")) {break;}
                          } else if(level == "3") {
                            if(this.user.skins.hasOwnProperty(s+"1")) {
                              //this.user.skins[name+"2"].disabled = true;
                              delete this.user.skins[s+"1"];}
                            if(this.user.skins.hasOwnProperty(s+"2")) {
                              //this.user.skins[name+"2"].disabled = true;
                              delete this.user.skins[s+"2"];}
                          }
                        }*/
                        var skin = this.getLink(items[i].productId);
                        if (skin) {
                            var url = this.urlReplaces.hasOwnProperty(skin[0]) ? this.urlReplaces[skin[0]] : skin[0],
                                pID = items[i].productId;
                            if (pID.includes("_level_") && this.user.skins.hasOwnProperty(skin[0])) {
                                var _lmOwnItem = this.user.skins[skin[0]], _lmOwnPid = _lmOwnItem && typeof _lmOwnItem.productId === 'string' ? _lmOwnItem.productId : null;
                                if (_lmOwnPid !== null && Number(pID[pID.length - 1]) < Number(_lmOwnPid[pID.length - 1])) pID = _lmOwnPid;
                            }
                            this.user.skins[skin[0]] = {
                                amount: items[i].amount,
                                type: skin[1],
                                url: url,
                                productId: pID
                            };
                            /* Also store by productId for fast ownership lookup */
                            this.user.skins[pID] = this.user.skins[skin[0]];
                        } else {
                            /* Fallback: getLink failed (skin not in VanillaSkinUrlMap)
                             * Store by productId anyway so ownership detection works */
                            var fbPID = items[i].productId;
                            this.user.skins[fbPID] = {
                                amount: items[i].amount,
                                type: 'premium',
                                url: '',
                                productId: fbPID
                            };

                        };
                        break;
                    case 4:
                        /*
                         * Activate each quest item once per connection. Every wallet
                         * update used to re-send activateQuest, and its own reply
                         * contains a wallet update (loop -> "too many operations").
                         */
                        if (!this._questActivationSent) this._questActivationSent = {};
                        var _questKey = items[i].productId || 'quest';
                        if (items[i].amount > 0) {
                            if (!this._questActivationSent[_questKey] && !this._lmLoginQuestActive) {
                                /* Only remember it if the request was actually sent. */
                                if (window.activateQuest() !== false) {
                                    this._questActivationSent[_questKey] = true;
                                }
                            }
                        } else {
                            /* Consumed: a later item (next day, New Quest purchase) activates again. */
                            delete this._questActivationSent[_questKey];
                        }
                        break;
                    case 5:
                        /*
                         * ═══════════════════════════════════════════════════════════
                         * RUSH BOOST INVENTORY
                         * ═══════════════════════════════════════════════════════════
                         */

                        var rushWalletProductId =
                            String(
                                items[i]
                                    .productId ||
                                ''
                            );


                        var rushWalletAmount =
                            Math.max(
                                0,
                                Number(
                                    items[i]
                                        .amount
                                ) || 0
                            );


                        this.user
                            .rushBoosts[
                                rushWalletProductId
                            ] =
                            rushWalletAmount;


                        try {
                            document.dispatchEvent(
                                new CustomEvent(
                                    'lm-rush-inventory-updated',
                                    {
                                        detail: {
                                            productId:
                                                rushWalletProductId,

                                            amount:
                                                rushWalletAmount
                                        }
                                    }
                                )
                            );
                        } catch (
                            rushInventoryEventError
                        ) {
                        }


                        break;
                    case 6:
                        this.user.potions[items[i].productId] = items[i].amount;
                        break;
                    case 7:
                        this.user.trophy = items[i].amount;
                        $("#trophy").html(`🏅` + this.user.trophy);
                        break;
                    case 8:
                        this.user.skinPieces[items[i].productId] = items[i].amount;
                        break;
                    case 9:
                        this.user.skipBrew[items[i].productId] = items[i].amount;
                        break;
                    case 10:
                        /* skin_create_token wallet type: create_skin_token */
                        if (items[i].productId === "create_skin_token") {
                            this.user.skinCreateTokens = items[i].amount;
                            console.log("[LM] Skin creation tokens: " + items[i].amount);
                        }
                        break;
                    case 11:
                        var skin = this.getLink(items[i].productId);
                        if (skin) {
                            var url = this.urlReplaces.hasOwnProperty(skin[0]) ? this.urlReplaces[skin[0]] : skin[0];
                            this.user.skins[skin[0]] = {
                                amount: items[i].amount,
                                type: skin[1],
                                url: url,
                                productId: items[i].productId
                            };
                            this.user.skins[items[i].productId] = this.user.skins[skin[0]];
                        } else {
                            var fbPID = items[i].productId;
                            this.user.skins[fbPID] = {
                                amount: items[i].amount,
                                type: 'premium',
                                url: '',
                                productId: fbPID
                            };
                        }
                        break;
                    case 12:
                        //this.user.gameContinueToken = items[i].amount;
                        break;
                    case 13:
                        var name = items[i].productId;
                        switch (name) {
                            case "arena_event_token":
                                //this.user.arenaEventToken = items[i].amount;
                                break;
                            case "season_token":
                                //this.user.seasonToken = items[i].amount;
                                break;
                            default:
                                console.log("unknown item", items[i])
                        }
                        break;
                    case 14:
                        //this.user.videoRewards = items[i].amount;
                        break;
                    default:
                        console.log("unknown item", items[i])
                }
            }
        },
        /* #141 item 14: a multibox unit's own account economy, read only. msg: one decoded 102 of the
         * unit's socket (spect.js _lmOnProto102); gen: that socket's generation. The login answer (11)
         * starts it (its wallet, running boosts and active quests); later answers of the same socket
         * change it through the wallet items of their product updates (coins, DNA and the boost
         * inventory, the wallet types updateWalletInfo reads as 1 and 2), the boost (userBoostItem) and
         * the quest (userQuest) they carry. Nothing is sent, no page or account state of the main
         * player changes; a socket that never logged in (a guest) has none. The lists are bounded. */
        lmEconomyRead(snap: LmUnitEconomy | null, msg: LmProtoMessage | null | undefined, gen: number, now: number): LmUnitEconomy | null {
            if (!msg || typeof msg.type !== 'number') return snap;
            var LIMIT = 8;
            var walletItem = function (s: LmUnitEconomy, w: LmProtoFields | null | undefined) {
                if (!w || typeof w.productId !== 'string') return;
                var amount = Math.max(0, Number(w.amount) || 0);
                if (w.type === 1 && w.productId === 'coin') s.coins = amount;
                else if (w.type === 1 && w.productId === 'dna') s.dna = amount;
                else if (w.type === 2 && (Object.prototype.hasOwnProperty.call(s.boosts, w.productId) || Object.keys(s.boosts).length < LIMIT)) s.boosts[w.productId] = amount;
            };
            var boost = function (s: LmUnitEconomy, b: LmProtoFields | null | undefined) {
                var secs = b ? Number(b.expiresInSeconds) || 0 : 0;
                if (!b || !b.productId || secs <= 0) return;
                var pid = String(b.productId);
                for (var i = 0; i < s.active.length; i++) if (s.active[i]!.productId === pid) { s.active[i]!.until = now + secs * 1000; return; }
                if (s.active.length < LIMIT) s.active.push({ productId: pid, until: now + secs * 1000 });
            };
            var quest = function (s: LmUnitEconomy, q: LmProtoFields | null | undefined) {
                var secs = q ? Number(q.expiresInSeconds) || 0 : 0;
                if (!q || !q.type || !(Number(q.goal) > 0) || secs <= 0 || s.quests.length >= LIMIT) return;
                s.quests.push({ type: String(q.type), goal: Number(q.goal), until: now + secs * 1000 });
            };
            var i: number, s: LmUnitEconomy;
            if (msg.type === 11) {
                var login = msg.loginResponseField;
                if (!login) return snap;
                s = { gen: gen, coins: null, dna: null, boosts: {}, active: [], quests: [] };
                var wallet = Array.isArray(login.userWallet) ? login.userWallet : [];
                for (i = 0; i < wallet.length; i++) walletItem(s, wallet[i]);
                var boosts = Array.isArray(login.userBoosts) ? login.userBoosts : [];
                for (i = 0; i < boosts.length; i++) boost(s, boosts[i]);
                var quests = Array.isArray(login.userActiveQuests) ? login.userActiveQuests : [];
                for (i = 0; i < quests.length; i++) quest(s, quests[i]);
                return s;
            }
            if (!snap || snap.gen !== gen) return snap;
            s = snap;
            /* the message's own answer field (activateBoostResponseField, walletUpdatesField, ...) */
            for (var key in msg) {
                if (!/Field$/.test(key) || !Object.prototype.hasOwnProperty.call(msg, key)) continue;
                var f = (msg as Record<string, unknown>)[key] as LmProtoFields | null | undefined;
                if (!f || typeof f !== 'object') continue;
                var lists = [f.productUpdates, f.walletUpdates ? f.walletUpdates.productUpdates : null];
                for (var l = 0; l < lists.length; l++) {
                    var pu = lists[l];
                    if (!Array.isArray(pu)) continue;
                    for (i = 0; i < pu.length; i++) if (pu[i]) walletItem(s, pu[i]!.userWalletItem || pu[i]!.walletItem);
                }
                if (f.userBoostItem) boost(s, f.userBoostItem);
                /* an activated quest replaces the list, as the main player's (a refused one, goal 0: kept) */
                if (f.userQuest && Number(f.userQuest.goal) > 0) { s.quests = []; quest(s, f.userQuest); }
            }
            return s;
        },
        /* One line of a unit's economy for its roster chip (plain text): coins, DNA, the running boosts
         * and the active quests with the time they have left (whole minutes, so the chip changes at most
         * once a minute), then the boost inventory; '' when there is none. The product and quest texts
         * are the main player's (formatAgarProduct, lmQuestDescribe, formatAgarDurationSeconds). */
        lmEconomySummary(snap: LmUnitEconomy | null, now: number): string {
            if (!snap) return '';
            var product = function (pid: string, n: number): string {
                return typeof window.formatAgarProduct === 'function' ? String(window.formatAgarProduct(pid, n)) : pid + ' x' + n;
            };
            var left = function (until: number): string {
                var secs = Math.max(60, Math.ceil((until - now) / 60000) * 60);
                return typeof window.formatAgarDurationSeconds === 'function' ? String(window.formatAgarDurationSeconds(secs, true)) : Math.round(secs / 60) + 'm';
            };
            var parts: string[] = [], i: number;
            if (snap.coins !== null) parts.push(product('coin', snap.coins));
            if (snap.dna !== null) parts.push(product('dna', snap.dna));
            for (i = 0; i < snap.active.length; i++) {
                if (snap.active[i]!.until > now) parts.push(product(snap.active[i]!.productId, 1) + ' — ' + left(snap.active[i]!.until));
            }
            for (i = 0; i < snap.quests.length; i++) {
                var q = snap.quests[i]!;
                if (q.until > now) parts.push(this.lmQuestDescribe(q.type, q.goal).description + ' — ' + left(q.until));
            }
            for (var pid in snap.boosts) {
                if (Object.prototype.hasOwnProperty.call(snap.boosts, pid) && snap.boosts[pid]! > 0) parts.push(product(pid, snap.boosts[pid]!));
            }
            return parts.join(' · ');
        },
        /** @param {Array<{ eventId?: string, nextAvailableInSeconds?: number | string } | null | undefined> | null | undefined} event */
        updateEvents(event: Array<{ eventId?: string, nextAvailableInSeconds?: number | string } | null | undefined> | null | undefined) {
            /*
             * Preserve server-authoritative timed-event state.
             *
             * GameConfiguration tells us:
             *     WHAT the event means
             *
             * Server protobuf tells us:
             *     WHEN it becomes available
             */

            if (
                !Array.isArray(
                    event
                )
            ) {
                event = [];
            }


            if (
                !window
                    ._lmTimedEventState
            ) {
                window
                    ._lmTimedEventState =
                    Object.create(
                        null
                    );
            }


            var receivedAt =
                Date.now();


            for (
                var i = 0;
                i < event.length;
                i++
            ) {
                var e =
                    event[i];


                if (
                    !e ||
                    !e.eventId
                ) {
                    continue;
                }


                var eventId =
                    e.eventId;


                var seconds =
                    Math.max(
                        0,
                        Number(
                            e
                                .nextAvailableInSeconds
                        ) || 0
                    );


                var milliseconds =
                    seconds *
                    1000;


                window
                    ._lmTimedEventState[
                        eventId
                    ] = {
                        eventId:
                            eventId,

                        nextAvailableInSeconds:
                            seconds,

                        receivedAt:
                            receivedAt,

                        readyAt:
                            receivedAt +
                            milliseconds,

                        raw:
                            e
                    };


                switch (
                    eventId
                ) {
                    case 'dailyQuest':

                        if (
                            window
                                .dailyQuestTimer
                        ) {
                            clearTimeout(
                                window
                                    .dailyQuestTimer
                            );
                        }


                        window
                            .dailyQuestTimer =
                            setTimeout(
                                function () {
                                    if (
                                        typeof window
                                            .questActivationReq ===
                                            'function'
                                    ) {
                                        window
                                            .questActivationReq();
                                    }
                                },
                                milliseconds
                            );

                        break;


                    case 'hourlyBonus':

                        window
                            .hourlyBonusFinalTimer =
                            receivedAt +
                            milliseconds;


                        if (
                            window
                                .coinsTimer
                        ) {
                            clearTimeout(
                                window
                                    .coinsTimer
                            );
                        }


                        window
                            .coinsTimer =
                            setTimeout(
                                function () {
                                    if (
                                        typeof window
                                            .autocoins ===
                                            'function'
                                    ) {
                                        window
                                            .autocoins();
                                    }
                                },
                                milliseconds
                            );

                        break;


                    case 'potionSkipBrew':

                        /*
                         * Generic event state only.
                         *
                         * Exact potion pricing comes from:
                         *
                         *     potionId
                         *     +
                         *     slot
                         *     +
                         *     secondsRemaining
                         *
                         * through getAgarPotionInfo().
                         */
                        break;


                    default:

                        /*
                         * Keep unknown future events in _lmTimedEventState.
                         * Do not throw them away just because LM has no
                         * dedicated UI yet.
                         */
                        break;
                }
            }


            try {
                document.dispatchEvent(
                    new CustomEvent(
                        'lm-timed-events-updated',
                        {
                            detail:
                                window
                                    ._lmTimedEventState
                        }
                    )
                );
            } catch (
                eventDispatchError
            ) {
            }
        },


        freeCoinTimeLeft() {
            /*
             * Existing compatibility API returns milliseconds.
             */

            if (
                window
                    .hourlyBonusFinalTimer
            ) {
                var delta =
                    window
                        .hourlyBonusFinalTimer -
                    Date.now();


                return (
                    delta > 0
                        ? delta
                        : 0
                );
            }


            var state =
                window
                    ._lmTimedEventState &&
                window
                    ._lmTimedEventState
                    .hourlyBonus;


            if (
                state &&
                state.readyAt
            ) {
                return Math.max(
                    0,
                    state.readyAt -
                    Date.now()
                );
            }


            return 0;
        }
    });
    window._lmCore_economy_handlers = true;
})();
