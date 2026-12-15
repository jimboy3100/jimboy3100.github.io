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
        /** @param {Array<{ type?: number, productId: string, amount: number }>} items @param {boolean} [questRuns] a login's wallet while a quest runs: its quest item is not activated again */
        updateWalletInfo(items: Array<{ type?: number, productId: string, amount: number }>, questRuns?: boolean) {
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
                            if (!this._questActivationSent[_questKey] && !questRuns) {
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
            /* a bounded map of product id -> amount (the boost inventory, the quest items, the skip tokens) */
            var keep = function (m: Record<string, number>, pid: string, amount: number) {
                if (Object.prototype.hasOwnProperty.call(m, pid) || Object.keys(m).length < LIMIT) m[pid] = amount;
            };
            var walletItem = function (s: LmUnitEconomy, w: LmProtoFields | null | undefined) {
                if (!w || typeof w.productId !== 'string') return;
                var amount = Math.max(0, Number(w.amount) || 0);
                if (w.type === 1 && w.productId === 'coin') s.coins = amount;
                else if (w.type === 1 && w.productId === 'dna') s.dna = amount;
                else if (w.type === 2) keep(s.boosts, w.productId, amount);
                /* #236: the quest activation items (4) and the skip-brew tokens (9), as updateWalletInfo reads them */
                else if (w.type === 4) keep(s.questItems, w.productId, amount);
                else if (w.type === 9) keep(s.skipTokens, w.productId, amount);
            };
            /* #236: a timed event's next time (hourlyBonus, dailyQuest, potionSkipBrew), as updateEvents reads it */
            var timed = function (s: LmUnitEconomy, e: LmProtoFields | null | undefined) {
                if (!e || typeof e.eventId !== 'string' || !e.eventId) return;
                if (Object.prototype.hasOwnProperty.call(s.events, e.eventId) || Object.keys(s.events).length < LIMIT) {
                    s.events[e.eventId] = now + Math.max(0, Number(e.nextAvailableInSeconds) || 0) * 1000;
                }
            };
            /* #236: one potion slot (1-3) as newPotion / updatePotions read it */
            var potion = function (s: LmUnitEconomy, p: LmProtoFields | null | undefined) {
                var slot = p ? parseInt(String(p.slot), 10) : 0;
                if (!p || !(slot >= 1 && slot <= 3)) return;
                if (!s.potions) s.potions = {};
                s.potions[slot] = { slot: slot, productId: String(p.productId || ''), status: Number(p.status) || 0, readyAt: now + Math.max(0, Number(p.secondsRemaining) || 0) * 1000 };
            };
            /* #236: the whole slot list (an empty list: every slot empty) */
            var potionList = function (s: LmUnitEconomy, list: unknown) {
                if (!Array.isArray(list)) return;
                s.potions = {};
                for (var pi = 0; pi < list.length && pi < LIMIT; pi++) potion(s, list[pi] as LmProtoFields | null | undefined);
            };
            /* #236: the answer to this account's request of a kind (lmUnitEcoSend): its result. The socket
             * answers in order and only one request of a kind (of the three timed events: one of them) is
             * ever out, so an answer belongs to the one that is out: an unanswered one (timed out, ECO-R01)
             * first, with its own slot and product, marked late; with none out it settles nothing (the
             * account's state above still takes what it says).
             * #236 review 7711084186 ECO-R14: an answer that names its product (pid: a boost's userBoostItem)
             * settles only the request of that very product (one of a kind is out at a time); an
             * answer naming another product (a duplicate of an earlier answer) settles and confirms nothing,
             * while the account's state above still takes it. A product is not a transaction id: an answer
             * with no product, or of the same product, keeps the order rule above. */
            var settle = function (s: LmUnitEconomy, op: LmUnitEcoOp, ok: boolean, code: number, pid?: string) {
                var p = s.unanswered[op] || null, late = !!p;
                if (!p) p = s.pending[op] || null;
                if (!p) return;
                if (pid && p.productId !== pid) return;
                if (late) delete s.unanswered[op];
                else delete s.pending[op];
                s.results[op] = { ok: ok, code: code, at: now, productId: p.productId || '', slot: p.slot || 0, late: late };
                if (!ok) s.holdUntil[op] = now + (op === 'hourly' ? 600000 : 120000);
                /* a brew that started: the skip-brew timed event next (official onStartBrewing) */
                if (op === 'brew' && ok) s.skipEventDue = true;
            };
            /* the result an answer has of its own (protobufjs puts the default 0 on the prototype) */
            var resultOf = function (f: LmProtoFields): number {
                return Object.prototype.hasOwnProperty.call(f, 'result') ? Number(f.result) || 0 : 0;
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
                s = { gen: gen, coins: null, dna: null, boosts: {}, active: [], quests: [], events: {}, questItems: {}, skipTokens: {}, potions: null,
                    potionMissedAt: 0, newUser: !!(login.userInfo && login.userInfo.isNewUser), pending: {}, unanswered: {}, results: {}, holdUntil: {}, skipTried: {} };
                var wallet = Array.isArray(login.userWallet) ? login.userWallet : [];
                for (i = 0; i < wallet.length; i++) walletItem(s, wallet[i]);
                var boosts = Array.isArray(login.userBoosts) ? login.userBoosts : [];
                for (i = 0; i < boosts.length; i++) boost(s, boosts[i]);
                var quests = Array.isArray(login.userActiveQuests) ? login.userActiveQuests : [];
                for (i = 0; i < quests.length; i++) quest(s, quests[i]);
                /* #236: the login list is the whole timed-event state; a hourlyBonus missing from it is
                 * available now (official createFirstTimeEvent, as the main player's login) */
                var events = Array.isArray(login.userTimedEvents) ? login.userTimedEvents : [];
                for (i = 0; i < events.length; i++) timed(s, events[i]);
                if (!Object.prototype.hasOwnProperty.call(s.events, 'hourlyBonus')) s.events['hourlyBonus'] = now;
                potionList(s, Array.isArray(login.userPotions) ? login.userPotions : []);
                return s;
            }
            if (!snap || snap.gen !== gen) return snap;
            s = snap;
            /* #236 review ECO-R04: what a timed event's answer is judged against (before its items are applied) */
            var before = msg.type === 111 ? { coins: s.coins, questItems: Object.assign({}, s.questItems), skipTokens: Object.assign({}, s.skipTokens) } : null;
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
                /* #236: timed events (111 one, 116 / 118 the list) */
                if (f.userTimedEvent) timed(s, f.userTimedEvent);
                if (Array.isArray(f.userTimedEvents)) for (i = 0; i < f.userTimedEvents.length && i < LIMIT; i++) timed(s, f.userTimedEvents[i]);
                /* #236: potions: a game over's new potion (or the one it would have given with every slot
                 * full); a brew's or an open's slot list only when it succeeded (a refused open carries no
                 * list that means "all empty") */
                if (f.potionInfo) {
                    if (f.potionInfo.newUserPotion) potion(s, f.potionInfo.newUserPotion);
                    if (f.potionInfo.wouldHaveWonPotion) s.potionMissedAt = now;
                }
                if ((key === 'brewPotionForSlotResponseField' || key === 'openPotionForSlotResponseField') && resultOf(f) === 1) potionList(s, f.userPotions || []);
            }
            /* #236: the answer to this account's own pending request, by the message type */
            var ans = (msg as Record<string, unknown>), fld: LmProtoFields | null | undefined;
            switch (msg.type) {
                case 111: {
                    /* ECO-R02: the three timed events go out one at a time (lmUnitEcoBlock), so an answer is the
                     * one that is out; an answer naming another event settles nothing. The answer has no
                     * result: a reward is confirmed only by the wallet items it carries (the hourly bonus:
                     * coins), code 1; a next time without one is "not available yet", code 3; anything else
                     * is answered without a confirmed outcome, code 0. Only code 1 is a success. */
                    fld = ans['activateTimedEventResponseField'] as LmProtoFields | null | undefined;
                    var evId = fld && fld.userTimedEvent ? String(fld.userTimedEvent.eventId || '') : '';
                    var evOp: LmUnitEcoOp | '' = evId === 'hourlyBonus' ? 'hourly' : evId === 'dailyQuest' ? 'dailyQuest' : evId === 'potionSkipBrew' ? 'skipEvent' : '';
                    var outOp: LmUnitEcoOp | '' = '', timedOps: LmUnitEcoOp[] = ['hourly', 'dailyQuest', 'skipEvent'];
                    for (i = 0; i < timedOps.length && !outOp; i++) if (s.unanswered[timedOps[i]!] || s.pending[timedOps[i]!]) outOp = timedOps[i]!;
                    if (!outOp || (evId && evOp !== outOp)) break;
                    /* ECO-R04: a reward is confirmed only by the item of that very event growing: the hourly bonus
                     * the coins above a known balance, the daily quest a quest item (or the quest it starts), the
                     * skip-brew event a skip token; an unrelated or unchanged wallet item confirms nothing */
                    var gained = false, pus = fld && Array.isArray(fld.productUpdates) ? fld.productUpdates : [];
                    for (i = 0; i < pus.length && before; i++) {
                        var wi = pus[i] ? (pus[i]!.userWalletItem || pus[i]!.walletItem) : null;
                        if (!wi || typeof wi.productId !== 'string') continue;
                        var amt = Math.max(0, Number(wi.amount) || 0);
                        if (outOp === 'hourly' ? wi.type === 1 && wi.productId === 'coin' && before.coins !== null && amt > before.coins :
                            outOp === 'dailyQuest' ? wi.type === 4 && amt > (before.questItems[wi.productId] || 0) :
                            wi.type === 9 && amt > (before.skipTokens[wi.productId] || 0)) gained = true;
                    }
                    if (outOp === 'dailyQuest' && fld && fld.userQuest && Number(fld.userQuest.goal) > 0) gained = true;
                    var cooldown = !!(fld && fld.userTimedEvent && Number(fld.userTimedEvent.nextAvailableInSeconds) > 0);
                    var evCode = gained ? 1 : cooldown ? 3 : 0;
                    settle(s, outOp, evCode === 1, evCode);
                    /* ECO-R04: an answer without the event's next time leaves the old due time: the kind waits (the
                     * refusal hold) instead of asking again at the next step; the next login or answer says more */
                    if (!cooldown) s.holdUntil[outOp] = Math.max(s.holdUntil[outOp] || 0, now + (outOp === 'hourly' ? 600000 : 120000));
                    break;
                }
                case 113:
                    fld = ans['activateBoostResponseField'] as LmProtoFields | null | undefined;
                    settle(s, 'boost', !!(fld && fld.userBoostItem && fld.userBoostItem.productId && Number(fld.userBoostItem.expiresInSeconds) > 0), 0,
                        fld && fld.userBoostItem && fld.userBoostItem.productId ? String(fld.userBoostItem.productId) : '');
                    break;
                case 115:
                    fld = ans['activateQuestResponseField'] as LmProtoFields | null | undefined;
                    settle(s, 'quest', !!(fld && fld.userQuest && Number(fld.userQuest.goal) > 0), 0);
                    break;
                case 71: {
                    /* only the answer to this account's purchase (its purchase id); official result: 1 success,
                     * 2 insufficient funds, 3 preconditions failed */
                    fld = ans['softPurchaseResponseField'] as LmProtoFields | null | undefined;
                    var buy = s.unanswered['buy'] || s.pending['buy'];
                    if (fld && buy && String(fld.purchaseId || '').trim() === buy.purchaseId) settle(s, 'buy', resultOf(fld) === 1, resultOf(fld));
                    break;
                }
                case 123:
                    fld = ans['brewPotionForSlotResponseField'] as LmProtoFields | null | undefined;
                    if (fld) settle(s, 'brew', resultOf(fld) === 1, resultOf(fld));
                    break;
                case 125:
                    fld = ans['openPotionForSlotResponseField'] as LmProtoFields | null | undefined;
                    if (fld) settle(s, 'open', resultOf(fld) === 1, resultOf(fld));
                    break;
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
        /* #236: a request of a Multibox account (P2-P6) that has not been answered in 30 s (or a clock that
         * went back) shows as not answered (code -1, never as a success) and moves to `unanswered` (ECO-R01):
         * its answers carry no request id, so its kind is not asked again while it is out (a younger request
         * would take its late answer). Its late answer settles it, with its own slot and product; this
         * account's next login (a new economy, lmEconomyRead type 11) ends it. */
        lmUnitEcoExpire(s: LmUnitEconomy, now: number) {
            for (var op in s.pending) {
                if (!Object.prototype.hasOwnProperty.call(s.pending, op)) continue;
                var p = s.pending[op as LmUnitEcoOp]!, age = now - p.at;
                if (age >= 0 && age < 30000) continue;
                delete s.pending[op as LmUnitEcoOp];
                s.unanswered[op as LmUnitEcoOp] = p;
                s.results[op as LmUnitEcoOp] = { ok: false, code: -1, at: now, productId: p.productId || '', slot: p.slot || 0, late: false };
            }
        },
        /* #236 ECO-R03: the one rule whether a Multibox account may send a request of a kind now, for its
         * timer and for the roster's buttons alike: '' yes, else why not: 'pending' (one of this kind is
         * waiting for its answer), 'unanswered' (one timed out and is still out: until its answer or this
         * account's next login), 'busy' (another of the three timed events is out: their answers do not
         * say which request they answer, so they go one at a time), 'hold' (refused: asked again after
         * holdUntil). Readiness of the account is lmUnitEcoSend's (_lmAccountReady). */
        lmUnitEcoBlock(s: LmUnitEconomy, op: LmUnitEcoOp, now: number): LmUnitEcoBlock {
            this.lmUnitEcoExpire(s, now);
            if (s.pending[op]) return 'pending';
            if (s.unanswered[op]) return 'unanswered';
            if (op === 'hourly' || op === 'dailyQuest' || op === 'skipEvent') {
                var timed: LmUnitEcoOp[] = ['hourly', 'dailyQuest', 'skipEvent'];
                for (var i = 0; i < timed.length; i++) if (s.pending[timed[i]!] || s.unanswered[timed[i]!]) return 'busy';
            }
            return (s.holdUntil[op] || 0) > now ? 'hold' : '';
        },
        /* #236: one account request of a Multibox account on its own socket and login (the application's
         * request builders with the unit as their target: application.sendProto), only when
         * lmUnitEcoBlock allows it; a request that did not go out leaves nothing pending. Its answer
         * deadline is armed on the account's own timer (lmUnitEcoSchedule), so a request from the roster
         * times out also with the roster closed. Another account, P1 and the controlled player are never
         * touched. true: sent. */
        lmUnitEcoSend(unit: LmMbUnit, op: LmUnitEcoOp, arg: LmUnitEcoArg, now: number): boolean {
            var s = unit ? unit._lmEconomy : null, app = window.application;
            if (!s || !app || typeof unit._lmAccountReady !== 'function' || !unit._lmAccountReady()) return false;
            if (this.lmUnitEcoBlock(s, op, now)) return false;
            var sent = false, slot = Number(arg.slot) || 0, pid = String(arg.productId || ''), buyId = String(arg.purchaseId || '');
            /* #236 review ECO-R05: each kind's own conditions, read again from this account's state right before it
             * goes out (whoever asks: the roster or the timer): a daily quest only with no quest running, not a new
             * user and its time come; a quest item or a boost only while this account owns one */
            var questOn = false;
            for (var qi = 0; qi < s.quests.length; qi++) if (s.quests[qi]!.until > now) questOn = true;
            var dq = s.events['dailyQuest'];
            if (op === 'dailyQuest' && (questOn || s.newUser || (typeof dq === 'number' && dq > now))) return false;
            if (op === 'quest' && (questOn || !((s.questItems[pid] || 0) > 0))) return false;
            if (op === 'boost' && !((s.boosts[pid] || 0) > 0)) return false;
            switch (op) {
                case 'hourly': sent = app.activateTimedEvent('hourlyBonus', unit); break;
                case 'dailyQuest': sent = app.activateTimedEvent('dailyQuest', unit); break;
                case 'skipEvent': sent = app.activateTimedEvent('potionSkipBrew', unit); break;
                case 'quest': sent = !!pid && app.activateQuest(pid, unit); break;
                case 'boost': sent = !!pid && app.activateBoost(pid, unit); break;
                case 'buy': sent = !!buyId && app.softPurchase(buyId, unit); break;
                case 'brew': sent = slot >= 1 && slot <= 3 && app.brewPotion(slot, unit); break;
                case 'open': sent = slot >= 1 && slot <= 3 && app.openPotion(slot, false, unit); break;
            }
            if (sent !== true) return false;
            s.pending[op] = { op: op, at: now, slot: slot, productId: pid, purchaseId: buyId, price: Number(arg.price) || 0, currency: String(arg.currency || '') };
            if (typeof this.lmUnitEcoSchedule === 'function') this.lmUnitEcoSchedule(unit, now + 30000);
            return true;
        },
        /* #236 items 1 and 5: the automatic requests of one logged-in Multibox account, from its own state
         * only (lmEconomyRead): the hourly free coins when its own timer says they are available (always, as
         * P1's autocoins), the brew of an obtained potion while none brews (Settings "Auto-brew potions",
         * as P1's autobrew, then the skip-brew timed event as the official onStartBrewing), and the opt-in
         * potion opening and free skip token (lmPotionAutoPick). Nothing is bought: no request here costs
         * coins. Each kind is sent only when lmUnitEcoBlock allows it (a refused kind waits, a kind still
         * out waits for its answer or the next login); a guest, a stale or not-ready socket sends nothing.
         * Returns the time (Date.now() ms) its next step is due, 0 none (its next answer arms it). */
        lmUnitEcoStep(unit: LmMbUnit, now: number): number {
            var s = unit ? unit._lmEconomy : null;
            if (!s || typeof unit._lmAccountReady !== 'function' || !unit._lmAccountReady()) return 0;
            var snap = s, owner = this;
            var next = 0, i: number;
            var due = function (t: number) { if (t > now && (!next || t < next)) next = t; };
            var free = function (op: LmUnitEcoOp): boolean {
                var b = owner.lmUnitEcoBlock(snap, op, now);
                if (b === 'hold') due(snap.holdUntil[op] || 0);
                return !b;
            };
            var hb = s.events['hourlyBonus'];
            if (typeof hb === 'number' && free('hourly')) {
                /* 2 s of slack for a timer firing on the deadline (as autocoins) */
                if (hb <= now + 2000) this.lmUnitEcoSend(unit, 'hourly', {}, now);
                else due(hb);
            }
            if (s.skipEventDue && free('skipEvent') && this.lmUnitEcoSend(unit, 'skipEvent', {}, now)) s.skipEventDue = false;
            var slots: LmPotionPick[] = [];
            if (s.potions) for (var k in s.potions) if (Object.prototype.hasOwnProperty.call(s.potions, k)) slots.push(s.potions[k]!);
            if (s.potions) {
                if (defaultmapsettings.autobrewing && free('brew')) {
                    var brewSlot = this.lmPotionBrewPick(slots, now);
                    if (brewSlot) this.lmUnitEcoSend(unit, 'brew', { slot: brewSlot }, now);
                }
                var openOn = !!defaultmapsettings.autoOpenFullPotions, skipOn = !!defaultmapsettings.autoSkipBrewTokens;
                if ((openOn || skipOn) && free('open')) {
                    /* the one skip-token rule (economy-helpers.js getSkipBrewTokenForSlot), this account's own wallet */
                    var tokenOf = window._lmSkipBrewTokenForSlot;
                    var tokenFor = skipOn && typeof tokenOf === 'function'
                        ? function (slot: number): string { return tokenOf!(slot, snap.skipTokens); } : null;
                    var pick = this.lmPotionAutoPick(slots, now, openOn, tokenFor, s.skipTried);
                    if (pick && this.lmUnitEcoSend(unit, 'open', { slot: pick.slot }, now) && pick.kind === 'skip') s.skipTried[pick.slot] = pick.until;
                }
                for (i = 0; i < slots.length; i++) if (slots[i]!.status === 2) due(Number(slots[i]!.readyAt) || 0);
            }
            for (var op in s.pending) if (Object.prototype.hasOwnProperty.call(s.pending, op)) due(s.pending[op as LmUnitEcoOp]!.at + 30000);
            return next;
        },
        /* #236: one timer per Multibox account for its next step (lmUnitEcoStep), armed by its own answers
         * (lmUnitEcoNote), its step and a setting switched on; bound to the socket it was armed for (a
         * reconnect, a removal or a logout ends it at its next fire, which then sends nothing). At least
         * 250 ms apart; an earlier time replaces a later one, never two timers. */
        lmUnitEcoSchedule(unit: LmMbUnit, at: number) {
            if (!unit || unit.player !== true) return;
            var gen = unit.connectionGeneration, sock = unit.socket, owner = this;
            if (unit._lmEcoTimer && unit._lmEcoGen === gen && (unit._lmEcoAt || 0) <= at) return;
            if (unit._lmEcoTimer) clearTimeout(unit._lmEcoTimer);
            unit._lmEcoAt = at;
            unit._lmEcoGen = gen;
            unit._lmEcoTimer = setTimeout(function () {
                unit._lmEcoTimer = 0;
                if (unit.connectionGeneration !== gen || unit.socket !== sock) return;
                var next = 0;
                try { next = owner.lmUnitEcoStep(unit, Date.now()); } catch (eStep) { next = 0; }
                if (next > 0) owner.lmUnitEcoSchedule(unit, next);
            }, Math.max(250, at - Date.now()));
        },
        /* #236: a 102 of a Multibox account's socket that can change its economy (spect.js _lmEconomyFrom):
         * its step 3 s after its login (as P1's first autocoins), 0.5 s after another answer. Pongs and
         * the other messages arm nothing. */
        lmUnitEcoNote(unit: LmMbUnit, type: number) {
            if (!unit || !unit._lmEconomy || [11, 62, 71, 75, 111, 113, 115, 116, 118, 123, 125].indexOf(type) < 0) return;
            this.lmUnitEcoSchedule(unit, Date.now() + (type === 11 ? 3000 : 500));
        },
        /* #236 item 2: a boost's price for one Multibox account, from the shop configuration as it is now
         * (getAgarBoostInfo, P1's buy uses the same) and that account's own balance. null: no purchase id,
         * no price, or a currency other than coins or DNA: not bought from the roster. */
        lmUnitEcoOffer(unit: LmMbUnit | null, productId: string): LmUnitEcoOffer | null {
            var info = typeof window.getAgarBoostInfo === 'function' ? window.getAgarBoostInfo(productId) : null;
            if (!info || !info.purchaseId || info.price === null || info.price === undefined || !(Number(info.price) >= 0)) return null;
            var cur = String(info.currency || '');
            if (cur !== 'coin' && cur !== 'dna') return null;
            var s = unit ? unit._lmEconomy : null, price = Number(info.price);
            var bal = !s ? null : cur === 'coin' ? s.coins : s.dna;
            return { productId: String(info.productId), purchaseId: String(info.purchaseId), price: price, currency: cur, balance: bal, enough: bal !== null && bal >= price };
        },
        /* #236: every logged-in Multibox account's step soon (a potion setting switched on) */
        lmUnitEcoAll() {
            var units = typeof lmMbUnits === 'function' ? lmMbUnits() : [];
            for (var i = 0; i < units.length; i++) if (units[i] && units[i]!._lmEconomy) this.lmUnitEcoSchedule(units[i]!, Date.now() + 250);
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
                    ._lmTimedEventState['hourlyBonus'];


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
