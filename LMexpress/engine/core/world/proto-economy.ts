// @ts-check
/* proto-economy.js: the protobuf (102) responses of the economy: in-app purchases, wallet and
 * offer bundle updates (updateProducts, the purchase UI refresh _lmRefreshPurchaseUi), gifts and
 * invitation rewards, timed events, boosts, quests, user rewards, potions, action counters, reward
 * links and video ad reward tokens. Moved unchanged from world/packet-dispatcher.js (ARCH-A5); loaded
 * just after it, unpackageMessage (proto-account.js) calls them.
 */
(function () {
    var LM = window.legendmod;

    window._lmMergeDescriptors(LM, {
        updateProducts(prod) {
            /* a message without product updates (game over, 62) stopped the rest of its handling here */
            if (!prod || !prod.length) return;
            for (var i = 0; i < prod.length; i++) {
                var _lmWi = prod[i] && prod[i].userWalletItem;
                if (_lmWi) this.updateWalletInfo([_lmWi])
            }
        },
        /* #80 C2: purchase / wallet UI refresh, with account ownership. The shop refreshes itself on
         * the hooks (DEP-D3b): shopSkinsChanged (modules/shop/skin-equip.js, the skin grid), then
         * shopDealsChanged (modules/shop/shop-deals-grid.js, the deals tab); a failing listener does
         * not stop the other (_lmHooks). No timer while nothing listens. */
        _lmRefreshPurchaseUi(withSkins, withDeals) {
            var hooks = window._lmHooks;
            var skins = !!(withSkins && hooks && hooks.has('shopSkinsChanged'));
            var deals = !!(withDeals !== false && hooks && hooks.has('shopDealsChanged'));
            if (!skins && !deals) return;
            var current = this._lmAccountResponseContext();
            setTimeout(function () {
                if (!current()) return;
                if (skins) hooks.emit('shopSkinsChanged', undefined);
                if (deals && current()) hooks.emit('shopDealsChanged', undefined);
            }, 500);
        },
        /* a shop hook (shopSkinsChanged / shopDealsChanged) after delay ms, as the soft purchase (71) and
         * the skin create (151) responses refresh the shop (DEP-D3b); no timer while nothing listens */
        _lmShopHookLater(name, delay) {
            var hooks = window._lmHooks;
            if (hooks && hooks.has(name)) {
                var current = typeof this._lmAccountResponseContext === 'function' ? this._lmAccountResponseContext() : null;
                setTimeout(function () {
                    if (current && !current()) return;
                    hooks.emit(name, undefined);
                }, delay);
            }
        },
        /* The page follows these responses through hooks (event-driven EV-8, ARCH-A7): a toast is the
         * uiNotice hook, a DOM event of the page's contract the uiDocEvent hook; core/ui/match-results.js
         * shows the toast (toastr) and dispatches the event on document, synchronously, in emit order. */
        _lmUiNotice(kind, message, title, options) {
            var hooks = window._lmHooks;
            if (!hooks) return;
            /** @type {LmUiNotice} */
            var notice: LmUiNotice = { kind: kind, message: message };
            if (title !== undefined) notice.title = title;
            if (options) notice.options = options;
            hooks.emit('uiNotice', notice);
        },
        _lmUiDocEvent(name, detail) {
            var hooks = window._lmHooks;
            if (hooks) hooks.emit('uiDocEvent', { name: name, detail: detail });
        },
        _lmProtoIapResponse(iap) {
            try {
                if (iap) {
                    console.log("[LM] IAP Response — result: " + iap.result + ", txn: " + iap.transactionId);
                    if (iap.result === 1) {
                        this._lmUiNotice('success', _lmG2Tag('server') + lmT('game2.iapOk') + ' &#x2714;');
                        if (iap.productUpdates && iap.productUpdates.length) this.updateProducts(iap.productUpdates);
                        this._lmRefreshPurchaseUi(true);
                    } else {
                        this._lmUiNotice('error', _lmG2Tag('server') + lmT('game2.iapFailed', [iap.result]));
                    }
                }
            } catch (iapErr) {
                console.warn("[LM] Error parsing IAP response:", iapErr);
            }
        },
        _lmProtoWalletUpdate(wu) {
            try {
                if (wu && wu.productUpdates && wu.productUpdates.length) {
                    console.log("[LM] Wallet update — " + wu.productUpdates.length + " items changed");
                    this.updateProducts(wu.productUpdates);
                    try { this.createSkinsHTML(); } catch (e) { }
                    this._lmRefreshPurchaseUi(true);
                }
            } catch (wuErr) {
                console.warn("[LM] Error parsing wallet updates:", wuErr);
            }
        },
        _lmProtoPurchaseWallet(pwu) {
            try {
                if (pwu) {
                    console.log("[LM] Purchase wallet update — id: " + (pwu.purchaseId || 'unknown'));
                    if (pwu.walletUpdates && pwu.walletUpdates.productUpdates) this.updateProducts(pwu.walletUpdates.productUpdates);
                    this._lmRefreshPurchaseUi(false);
                }
            } catch (pwuErr) {
                console.warn("[LM] Error parsing purchase wallet updates:", pwuErr);
            }
        },
        _lmProtoOfferBundle(ob) {
            try {
                if (ob) {
                    var obResult = ob.result || 0;
                    console.log("[LM] Offer Bundle Response — result: " + obResult);
                    if (obResult === 1) {
                        this._lmUiNotice('success', _lmG2Tag('server') + lmT('game2.bundleOk') + ' &#x2714;');
                        if (ob.productUpdates && ob.productUpdates.length) this.updateProducts(ob.productUpdates);
                        try { this.createSkinsHTML(); } catch (e) { }
                        this._lmRefreshPurchaseUi(true);
                    } else if (obResult === 2) {
                        this._lmUiNotice('error', _lmG2Tag('server') + lmT('game2.bundleInactive'));
                    } else if (obResult === 3) {
                        this._lmUiNotice('error', _lmG2Tag('server') + lmT('game2.bundlePreconditions'));
                    } else {
                        this._lmUiNotice('warning', _lmG2Tag('server') + lmT('game2.bundleCode', [obResult]));
                    }
                } else {
                    console.log("returnMessage = r.get_offerBundleResponseField(); (no data)");
                }
            } catch (obErr) {
                console.warn("[LM] Error parsing offer bundle response:", obErr);
            }
        },
        /* #80 C4: claim gifts response (unpackageMessage case 101) */
        _lmProtoClaimGifts(cg) {
            // Claim gifts response
            try {
                /* the answer to Claim All's gift claim (modules/economy/rewards.js): only now is the sender's
                 * gift taken off the claimable list (#146 LM-ECON-02 / RA-17-03) */
                var rawPu = cg && cg.productUpdates;
                var hasPu = !!(rawPu && (Array.isArray(rawPu) ? rawPu.length > 0 : (typeof rawPu === 'object' && Object.keys(rawPu as object).length > 0)));
                if (!hasPu) return;

                var receiptCurrent = typeof this._lmAccountResponseContext === 'function' ? this._lmAccountResponseContext() : null;
                var lm = window.legendmod;
                var curSock = lm ? lm.socket : null;
                var curSeq = lm ? (lm._connectSeq || 0) : 0;
                var curEpoch = lm ? (lm._lmAccountResponseEpoch || 0) : 0;
                var giftPend = (window._lmGiftClaimPending || null) as (NonNullable<Window['_lmGiftClaimPending']> & {
                    list?: unknown;
                    items?: Array<LmUserGift | null>;
                    sock?: WebSocket | null;
                    seq?: number;
                    epoch?: number;
                    ownerCurrent?: (() => boolean) | null;
                }) | null;
                var pendSameSock = !!(
                    giftPend &&
                    (giftPend.sock === undefined || (giftPend.sock === curSock && (giftPend.seq || 0) === curSeq))
                );
                if (giftPend && giftPend.sock !== undefined && !pendSameSock) {
                    if (window._lmGiftClaimPending === giftPend) window._lmGiftClaimPending = null;
                    giftPend = null;
                }
                if (giftPend && pendSameSock && (
                    (giftPend.ownerCurrent && !giftPend.ownerCurrent()) ||
                    (giftPend.epoch !== undefined && giftPend.epoch !== curEpoch)
                )) {
                    if (window._lmGiftClaimPending === giftPend) window._lmGiftClaimPending = null;
                    return;
                }
                if (receiptCurrent && !receiptCurrent()) return;

                // productUpdates is singular in this response (not repeated)
                var puArr: LmProtoFields[] = Array.isArray(rawPu)
                    ? rawPu.filter(function (x): x is LmProtoFields { return !!x; })
                    : [rawPu as LmProtoFields];
                this.updateProducts(puArr);
                if (receiptCurrent && !receiptCurrent()) return;

                var lmAfter = window.legendmod;
                var afterSock = lmAfter ? lmAfter.socket : null;
                var afterSeq = lmAfter ? (lmAfter._connectSeq || 0) : 0;
                var afterEpoch = lmAfter ? (lmAfter._lmAccountResponseEpoch || 0) : 0;
                var pendMatch = !!(
                    giftPend &&
                    pendSameSock &&
                    window._lmGiftClaimPending === giftPend &&
                    (!giftPend.ownerCurrent || giftPend.ownerCurrent()) &&
                    (giftPend.sock === undefined || (giftPend.sock === afterSock && (giftPend.seq || 0) === afterSeq)) &&
                    (giftPend.epoch === undefined || giftPend.epoch === afterEpoch)
                );
                if (!pendMatch || !giftPend) return;

                window._lmGiftClaimPending = null;
                var giftsNow = window._lmUserGifts;
                if (giftsNow && Array.isArray(giftsNow.claimable)) {
                    if (Array.isArray(giftPend.items) && (!giftPend.list || giftPend.list === giftsNow)) {
                        var claimedSet = new Set<LmUserGift | null>(giftPend.items);
                        giftsNow.claimable = giftsNow.claimable.filter(function (g: LmUserGift | null) { return !g || !claimedSet.has(g); });
                    } else if (giftPend.from !== undefined) {
                        var pendFrom = giftPend.from;
                        giftsNow.claimable = giftsNow.claimable.filter(function (g: LmUserGift | null) { return !g || g.facebookIdFrom !== pendFrom; });
                    }
                }
                var pendAge = Date.now() - giftPend.at;
                if (pendAge >= 0 && pendAge < 30000) {
                    try {
                        this._lmUiNotice('success', _lmG2Tag('server') + lmT('game2.giftClaimed') + ' &#x2714;');
                    } catch (noticeErr) {
                        console.warn("[LM] Claim gifts notice failed:", noticeErr);
                    }
                }
            } catch (cgErr) { console.warn("[LM] Error parsing claim gifts response:", cgErr); }
        },
        /* #80 C4: consume gift requests confirmation (unpackageMessage case 103) */
        _lmProtoConsumeGifts(cgr) {
            // Consume gift requests response (echo-back confirmation)
            try {
                console.log("[LM] Consume Gift Requests confirmed", cgr);
                this._lmUiNotice('info', _lmG2Tag('server') + lmT('game2.giftConsumed'));
            } catch (cgrErr) { console.warn("[LM] Error parsing consume requests:", cgrErr); }
        },
        /* #80 C4: request gifts confirmation (unpackageMessage case 104) */
        _lmProtoRequestGifts(rgr) {
            // Request gifts response (echo-back confirmation)
            try {
                console.log("[LM] Request Gifts confirmed", rgr);
                this._lmUiNotice('info', _lmG2Tag('server') + lmT('game2.giftSent'));
            } catch (rgrErr) { console.warn("[LM] Error parsing request gifts:", rgrErr); }
        },
        /* #80 C4: invitation reward updates (unpackageMessage case 105) */
        _lmProtoInviteReward(fbr) {
            // Facebook invitation reward updates
            try {
                if (fbr) {
                    console.log("[LM] Facebook Invitation Reward Update received");
                    if (fbr.productUpdates) {
                        var puArr = Array.isArray(fbr.productUpdates) ? fbr.productUpdates : [fbr.productUpdates];
                        this.updateProducts(puArr);
                        this._lmUiNotice('success', _lmG2Tag('server') + lmT('game2.inviteReward') + ' &#x1F381;');
                    }
                }
            } catch (fbrErr) {
                console.warn("[LM] Error parsing FB invitation reward:", fbrErr);
            }
        },
        /* #80 C4: timed event response (unpackageMessage case 111) */
        _lmProtoTimedEvent(te) {
            // Timed event response (free coins, daily rewards)
            try {
                if (te) {
                    if (te.productUpdates && te.productUpdates.length) {
                        this.updateProducts(te.productUpdates);
                    }
                    if (te.userTimedEvent) {
                        this.updateEvents([te.userTimedEvent]);
                        var nextIn = te.userTimedEvent.nextAvailableInSeconds || 0;
                        var mins = Math.floor(nextIn / 60);
                        console.log('[LM] Reward claimed! Next available in ' + mins + ' min');
                    } else {
                        console.log('[LM] Timed event reward claimed!');
                    }
                    /* the claim was silent for the player (console only) */
                    if (te.productUpdates && te.productUpdates.length) {
                        var _lmNext = te.userTimedEvent ? Math.floor((te.userTimedEvent.nextAvailableInSeconds || 0) / 60) : 0;
                        this._lmUiNotice('success', _lmG2Tag('reward') + _lmTH('rewardCollected', '') + (_lmNext > 0 ? ' ' + _lmTH('nextInMin', '').replace('{0}', _lmNext) : ''));
                    }
                    this._lmRefreshPurchaseUi(true);
                }
            } catch (teErr) {
                console.warn("[LM] Error parsing timed event response:", teErr);
            }
        },
        /* #80 C4: boost activation response (unpackageMessage case 113) */
        _lmProtoBoost(ba) {
            // Boost activation response
            try {
                window._lmBoostPending = {}; /* reply arrived: USE may be pressed again */
                if (ba) {
                    if (ba.productUpdates && ba.productUpdates.length) {
                        this.updateProducts(ba.productUpdates);
                    }
                    var newBoost = ba.userBoostItem;
                    var newBoostSecs = newBoost ? (Number(newBoost.expiresInSeconds) || 0) : 0;
                    if (!newBoost || !newBoost.productId || newBoostSecs <= 0) {
                        /* Official handleUserBoostUpdate: no product or no time left = useProductFailed. */
                        this._lmUiNotice('error', _lmG2Tag('server') + lmT('game2.boostFailed'));
                    } else {
                        /* Official client keeps the other active boosts and only replaces the one
                         * of the same category; this used to clear every other active boost. */
                        var newBoostId = String(newBoost.productId);
                        var newBoostInfo = typeof window.getAgarBoostInfo === 'function' ? window.getAgarBoostInfo(newBoostId) : null;
                        var newBoostType = newBoostInfo && newBoostInfo.type ? String(newBoostInfo.type).toLowerCase() : '';
                        var prevBoosts = window._lmActiveBoosts || {};
                        var mergedBoosts = [];
                        var boostNow = Date.now();
                        for (var prevBoostId in prevBoosts) {
                            var prevBoost = prevBoosts[prevBoostId];
                            if (!prevBoost || prevBoostId === newBoostId) continue;
                            if (newBoostType && prevBoost.type === newBoostType) continue;
                            var prevBoostLeft = Math.ceil(((Number(prevBoost.expiresAt) || 0) - boostNow) / 1000);
                            if (prevBoostLeft > 0) mergedBoosts.push({ productId: prevBoostId, expiresInSeconds: prevBoostLeft, _lmExpiresAt: Number(prevBoost.expiresAt) });
                        }
                        mergedBoosts.push(newBoost);
                        this.displayActiveBoosts(mergedBoosts);
                        var expMins = Math.floor(newBoostSecs / 60);
                        this._lmUiNotice('success', _lmG2Tag('server') + _lmTH('boostActivated', '') + ' &#x1F680; ' + _lmTH('expiresInMin', '').replace('{0}', expMins));
                    }
                    this._lmRefreshPurchaseUi(false);
                }
            } catch (baErr) {
                console.warn("[LM] Error parsing boost response:", baErr);
            }
        },
        /* #80 C4: quest activation response (unpackageMessage case 115) */
        _lmProtoQuest(qa) {
            // Quest activation response
            try {
                if (qa) {
                    if (qa.productUpdates && qa.productUpdates.length) {
                        this.updateProducts(qa.productUpdates);
                    }
                    /* The activation item is used up; allow the next one. A refused activation
                     * (Expanding Land: goal 0) keeps the guard, or every re-sent login profile
                     * (after 204 / a potion) triggered the same refused request again. */
                    var _qaRefused = qa.userQuest && !(Number(qa.userQuest.goal) > 0);
                    if (!_qaRefused) this._questActivationSent = {};
                    /* No toasts: the activation runs on its own (also after a server change);
                     * the quest shows in the quests panel. */
                    if (_qaRefused) {
                        /* Expanding Land answers a refused activation (no activation item) with goal 0. */
                        console.warn('[LM] Quest activation refused');
                    } else if (qa.userQuest) {
                        this.displayActiveQuests([qa.userQuest]);
                    }
                    this._lmRefreshPurchaseUi(false);
                }
            } catch (qaErr) {
                console.warn("[LM] Error parsing quest response:", qaErr);
            }
        },
        /* #80 C4: timed event updates (unpackageMessage case 116) */
        _lmProtoTimedEventUpdates(teu) {
            // Timed event updates (passive timer sync from server)
            try {
                if (teu && teu.userTimedEvents && teu.userTimedEvents.length) {
                    this.updateEvents(teu.userTimedEvents);
                    console.log("[LM] Timed Event Updates — " + teu.userTimedEvents.length + " events synced");
                    // Update free coins timer display if visible
                    for (var tei = 0; tei < teu.userTimedEvents.length; tei++) {
                        var evt = teu.userTimedEvents[tei];
                        if (evt.eventId === 'hourlyBonus' && typeof evt.nextAvailableInSeconds === 'number' && evt.nextAvailableInSeconds > 0) {
                            var mins = Math.floor(evt.nextAvailableInSeconds / 60);
                            var secs = evt.nextAvailableInSeconds % 60;
                            console.log('[LM] Hourly bonus next in: ' + mins + 'm ' + secs + 's');
                        }
                    }
                } else {
                    console.log("[LM] Timed Event Updates — no events in payload");
                }
            } catch (teuErr) {
                console.warn("[LM] Error parsing timed event updates:", teuErr);
            }
        },
        /* #80 C4: bulk user rewards response (unpackageMessage case 118) */
        _lmProtoUserRewards(urr) {
            // Bulk user rewards activation response
            try {
                if (urr) {
                    if (urr.productUpdates && urr.productUpdates.length) {
                        this.updateProducts(urr.productUpdates);
                    }
                    if (urr.userTimedEvents && urr.userTimedEvents.length) {
                        this.updateEvents(urr.userTimedEvents);
                    }
                    this._lmUiDocEvent('userRewardsActivated', urr);
                }
            } catch (urrErr) {
                console.warn("[LM] Error parsing bulk user rewards response:", urrErr);
            }
        },
        /* #80 C4: open potion for product response (unpackageMessage case 121) */
        _lmProtoOpenPotionForProduct(oppr) {
            // Open potion for product response
            try {
                if (oppr) {
                    console.log("[LM] Open Potion (Product) Response");
                    if (oppr.productUpdates && oppr.productUpdates.length) {
                        this.updateProducts(oppr.productUpdates);
                    }
                    /* The schema (and the official proto) is result/productId/productUpdates:
                     * there is no userPotions/newUserPotion here, so report by result. */
                    var opprResult = Number(oppr.result) || 0;
                    if (opprResult === 1) {
                        /* Official getPotionRewards shows the rewards dialog with the
                         * response's product updates: reuse the slot-open reveal. */
                        var opprRewards = [], opprList = oppr.productUpdates || [];
                        for (var opri = 0; opri < opprList.length; opri++) {
                            var opu = opprList[opri];
                            if (opu && opu.userWalletItem && Number(opu.deltaAmount) > 0) {
                                opprRewards.push({
                                    productId: opu.userWalletItem.productId || '',
                                    amount: Number(opu.deltaAmount) || 0,
                                    type: Number(opu.userWalletItem.type) || 0,
                                    origin: Number(opu.origin) || 0
                                });
                            }
                        }
                        if (opprRewards.length) {
                            this._lmUiDocEvent('lm-potion-reward', { rewards: opprRewards });
                        } else {
                            this._lmUiNotice('success', _lmG2Tag('server') + _lmTH('potionOpened', '') + ' &#x1F9EA;');
                        }
                    } else if (opprResult === 2) {
                        this._lmUiNotice('error', _lmG2Tag('server') + lmT('game2.potionNoFunds'));
                    } else {
                        this._lmUiNotice('warning', _lmG2Tag('server') + lmT('game2.potionCode', [opprResult]));
                    }
                }
            } catch (opprErr) {
                console.warn("[LM] Error parsing open potion (product) response:", opprErr);
            }
        },
        /* #80 C4: brew potion response (unpackageMessage case 123) */
        _lmProtoBrewPotion(u) {
            // Brew potion response
            try {
                if (u) {
                    var brewResult = Number(u.result) || 0;
                    if (brewResult === 1 && u.userPotions && u.userPotions.length) {
                        /* Success */
                        this.updatePotions(u.userPotions);
                        if (typeof window._lmSyncOfficialPotionSlots === 'function') window._lmSyncOfficialPotionSlots(u.userPotions);
                        this._lmUiNotice('success', _lmG2Tag('potion') + _lmTH('brewingStarted', '') + ' \u2615');
                        /* Official onStartBrewing: activate the potionSkipBrew timed event
                         * once the brew is running (skip-brew price timer). */
                        if (window.application && typeof window.application.activateTimedEvent === 'function') {
                            window.application.activateTimedEvent('potionSkipBrew');
                        }
                    } else if (brewResult === 3) {
                        /* Already brewing another slot */
                        this._lmUiNotice('warning', _lmG2Tag('potion') + lmT('game2.potionBusy'));
                    } else if (brewResult === 2) {
                        /* Not collected / unavailable */
                        this._lmUiNotice('warning', _lmG2Tag('potion') + lmT('game2.potionNotBrewable'));
                    } else if (u.userPotions && u.userPotions.length) {
                        /* Unknown result but has potions — update anyway */
                        this.updatePotions(u.userPotions);
                    }
                }
            } catch (brewErr) {
                console.warn("[LM] Error parsing brew potion response:", brewErr);
            }
        },
        /* #80 C4: open potion response (unpackageMessage case 125) */
        _lmProtoOpenPotion(u) {
            // Open potion response
            try {
                if (u) {
                    var receiptCurrent = typeof this._lmAccountResponseContext === 'function' ? this._lmAccountResponseContext() : null;
                    var nowOpen = Date.now();
                    var lm = window.legendmod;
                    var curSock = lm ? lm.socket : null;
                    var curSeq = lm ? (lm._connectSeq || 0) : 0;
                    var curEpoch = lm ? (lm._lmAccountResponseEpoch || 0) : 0;
                    /* #146 RA-17-02: retain expired/stale same-socket entries through shift() so an obsolete
                     * head drains without shifting a younger slot onto its response; drop cross-socket items. */
                    var openQ = ((window._lmPotionOpens || []) as LmPotionOpenEntry[]).filter(function (o) {
                        return o && (o.sock === undefined || (o.sock === curSock && (o.seq || 0) === curSeq));
                    });
                    var openReq = openQ.shift() || null;
                    window._lmPotionOpens = openQ;
                    window._userInitiatedPotionOpen = false;
                    var headStaleOwner = !!(openReq && ((openReq.ownerCurrent && !openReq.ownerCurrent()) || (openReq.epoch !== undefined && openReq.epoch !== curEpoch)));
                    if (headStaleOwner) return;
                    if (receiptCurrent && !receiptCurrent()) return;
                    if (u.productUpdates && u.productUpdates.length) {
                        this.updateProducts(u.productUpdates);
                        if (receiptCurrent && !receiptCurrent()) return;
                    }
                    var lmAfter = window.legendmod;
                    var afterEpoch = lmAfter ? (lmAfter._lmAccountResponseEpoch || 0) : 0;
                    if (lmAfter && (lmAfter.socket !== curSock || (lmAfter._connectSeq || 0) !== curSeq || afterEpoch !== curEpoch)) return;
                    /* Official Result_enum: 1 success, 2 potion_not_ready. Only a
                     * successful open carries the slot list; a failed one must not
                     * be read as "every slot is empty". */
                    var openResult = Number(u.result) || 0;
                    var openAge = openReq ? (nowOpen - openReq.at) : Infinity;
                    var intentValid = !!(
                        openReq &&
                        (!openReq.ownerCurrent || openReq.ownerCurrent()) &&
                        (openReq.epoch === undefined || openReq.epoch === curEpoch) &&
                        openAge >= 0 && openAge < 15000
                    );
                    var userOpen = !!(intentValid && openReq && openReq.user);
                    if (openResult !== 1) {
                        this._lmUiNotice('warning', openResult === 2
                            ? _lmG2Tag('potion') + lmT('game2.potionNotReady')
                            : _lmG2Tag('potion') + lmT('game2.potionCode', [openResult]));
                        /* An expired brew is promoted to 3 locally (the server sends no
                         * status change); receive delay or rounding can leave it brewing on
                         * the server. Put that slot back to brewing for a short, growing
                         * delay so the brew timer offers/opens it again instead of keeping
                         * a dead OPEN. */
                        try {
                            var lastOpen = intentValid ? openReq : null;
                            var potStates = this.user && this.user.potionsStatus;
                            var failedPot = lastOpen && potStates && potStates['potion' + lastOpen.slot];
                            if (openResult === 2 && lastOpen && failedPot && Number(failedPot.status) === 3) {
                                window._lmPotionNotReady = window._lmPotionNotReady || {};
                                var notReadyCount = (window._lmPotionNotReady[lastOpen.slot] || 0) + 1;
                                window._lmPotionNotReady[lastOpen.slot] = notReadyCount;
                                var retrySecs = Math.min(60, 5 * Math.pow(2, notReadyCount - 1));
                                var revertList = [];
                                for (var rpn = 1; rpn <= 3; rpn++) {
                                    var rpv = potStates['potion' + rpn];
                                    if (!rpv) continue;
                                    var rpStatus = Number(rpv.status) || 0;
                                    var rpSecs = rpStatus === 2
                                        ? Math.max(0, Math.ceil((Number(rpv.readyAt) - Date.now()) / 1000)) : 0;
                                    if (rpn === lastOpen.slot) { rpStatus = 2; rpSecs = retrySecs; }
                                    revertList.push({ slot: rpn, status: rpStatus, secondsRemaining: rpSecs, productId: rpv.productId || rpv.type || '' });
                                }
                                this.updatePotions(revertList);
                            }
                        } catch (notReadyErr) {
                            console.warn('[LM] Potion not-ready revert failed:', notReadyErr);
                        }
                        this._lmUiDocEvent('lm-potions-updated', (this.user && this.user.potionsStatus) || {});
                        return;
                    }
                    /* The response carries the full slot list: an empty list means
                     * every slot is now empty (opening the last potion). */
                    window._lmPotionNotReady = {};
                    this.updatePotions(Array.from(u.userPotions || []));
                    if (typeof window._lmSyncOfficialPotionSlots === 'function') window._lmSyncOfficialPotionSlots(u.userPotions);
                    if (userOpen) {
                        /* Dispatch reward event for the UI modal */
                        try {
                            var rewardItems = [];
                            if (u.productUpdates && u.productUpdates.length) {
                                /* Official getProductUpdatesForProductOrigin(updates, 14):
                                 * the rewards are the potion_opened (origin 14) updates with
                                 * a positive deltaAmount; userWalletItem.amount is the new
                                 * wallet balance, not what the potion gave. */
                                for (var ri = 0; ri < u.productUpdates.length; ri++) {
                                    var pu = u.productUpdates[ri];
                                    if (pu && pu.userWalletItem &&
                                        Number(pu.origin) === 14 && Number(pu.deltaAmount) > 0) {
                                        rewardItems.push({
                                            productId: pu.userWalletItem.productId || '',
                                            amount: Number(pu.deltaAmount) || 0,
                                            type: Number(pu.userWalletItem.type) || 0,
                                            origin: Number(pu.origin) || 0
                                        });
                                    }
                                }
                            }
                            this._lmUiDocEvent('lm-potion-reward', { rewards: rewardItems });
                        } catch (rewardEvtErr) {
                            console.warn('[LM] Potion reward event error:', rewardEvtErr);
                        }
                    }
                    this._lmRefreshPurchaseUi(false);
                }
            } catch (openPErr) {
                console.warn("[LM] Error parsing open potion response:", openPErr);
            }
        },
        /* #80 C4: action counters update (unpackageMessage case 170) */
        _lmProtoActionCounters(u) {
            // Action counters update (server push — potions, quests, skins)
            try {
                /** @type {{ potionsObtained?: number, questsCompleted?: number, skinsCreated?: number }} */
                var prev: { potionsObtained?: number, questsCompleted?: number, skinsCreated?: number } = (this.user && this.user.actionCounters) || {};
                /* #311: proto3 supplies inherited zeroes for absent uint32 fields. A notification
                 * requires an observed counter in both snapshots; a login/partial update is not a completion. */
                function increased(key: 'potionsObtained' | 'questsCompleted' | 'skinsCreated'): boolean {
                    if (!u || !Object.prototype.hasOwnProperty.call(prev, key) || !Object.prototype.hasOwnProperty.call(u, key)) return false;
                    var before = prev[key], after = u[key];
                    return typeof before === 'number' && Number.isInteger(before) && before >= 0 && before <= 0xffffffff &&
                        typeof after === 'number' && Number.isInteger(after) && after > before && after <= 0xffffffff;
                }
                if (u) {
                    var potionIncreased = increased('potionsObtained'), questIncreased = increased('questsCompleted'), skinIncreased = increased('skinsCreated');
                    if (!this.user) this.user = { coins: 0, dna: 0, trophy: 0, level: 1, xp: 0, nextLevelXp: 0, boosts: {}, rushBoosts: {}, skins: {}, skinPieces: {}, potions: {}, potionsStatus: {}, skipBrew: {}, sessionId: '', tokens: {}, info: null, hasVIPSubscription: false };
                    this.user.actionCounters = u;
                    if (this.user.info) this.user.info.actionCounters = u;
                    /* Commit the snapshot before optional UI/audio effects, including reentrant listeners. */
                    if (potionIncreased) this._lmUiNotice('info', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.newPotion'));
                    if (questIncreased) {
                        this._lmUiNotice('info', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.questCompleted'));
                        try {
                            if (window.application && window.application._lmPlayQuestCompletionCue) window.application._lmPlayQuestCompletionCue(this);
                        } catch (e) { /* optional audio must not block account refresh */ }
                    }
                    if (skinIncreased) this._lmUiNotice('info', '<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.skinCreatedShort'));
                    this.renderUserInfoPanel(this.user.info || { actionCounters: u });
                }
            } catch (acErr) { console.warn("[LM] Error parsing action counters:", acErr); }
        },
        /* #80 C4: reward link activation response (unpackageMessage case 184) */
        _lmProtoRewardLink(rlr) {
            // Reward link activation response
            try {
                if (rlr) {
                    /* result: 1 = success, 2 = already claimed, 3 = expired. */
                    var rlrResult = Number(rlr.result) || 0;
                    console.log("[LM] Reward Link Response received, result: " + rlrResult);
                    if (rlrResult === 2) {
                        this._lmUiNotice('error', _lmG2Tag('server') + lmT('game2.rewardLinkClaimed'));
                    } else if (rlrResult === 3) {
                        this._lmUiNotice('error', _lmG2Tag('server') + lmT('game2.rewardLinkExpired'));
                    } else if (rlrResult !== 1) {
                        this._lmUiNotice('warning', _lmG2Tag('server') + lmT('game2.rewardLinkCode', [rlrResult]));
                    } else if (rlr.productUpdates && rlr.productUpdates.length) {
                        this.updateProducts(rlr.productUpdates);
                        this._lmUiNotice('success', _lmG2Tag('server') + lmT('game2.rewardLinkOk', [rlr.productUpdates.length]));
                        try { this.createSkinsHTML(); } catch (e) { }
                        this._lmRefreshPurchaseUi(true);
                    } else {
                        this._lmUiNotice('info', _lmG2Tag('server') + lmT('game2.rewardLinkEmpty'));
                    }
                }
            } catch (rlrErr) {
                console.warn("[LM] Error parsing reward link response:", rlrErr);
            }
        },
        /* #80 C4: video ad reward token response (unpackageMessage case 186) */
        _lmProtoAdRewardToken(vatr) {
            // Video ad reward token response — store token for ad reward claims
            try {
                if (vatr && vatr.token) {
                    window.videoAdRewardToken = vatr.token;
                    console.log("[LM] Video Ad Reward Token received: " + vatr.token.substring(0, 20) + "...");
                    this._lmUiNotice('success', _lmG2Tag('server') + lmT('game2.adTokenOk') + ' &#x1F4FA;');
                } else {
                    console.log("[LM] Video Ad Token Response — no token in payload");
                    this._lmUiNotice('info', _lmG2Tag('server') + lmT('game2.adTokenEmpty'));
                }
                // Reset ad reward button UI
                var arBtn = /** @type {HTMLButtonElement | null} */ ((document.getElementById('adRewardBtn')) as HTMLButtonElement | null);
                if (arBtn) { arBtn.disabled = false; arBtn.textContent = '📺 ' + lmT('game2.adReward'); arBtn.style.opacity = '1'; arBtn.style.pointerEvents = 'auto'; }
                if (window._adRewardTimeout) { clearTimeout(window._adRewardTimeout); window._adRewardTimeout = null; }
            } catch (vatrErr) {
                console.warn("[LM] Error parsing video ad token response:", vatrErr);
            }
        }
    });
    window._lmCore_proto_economy = true;
})();
