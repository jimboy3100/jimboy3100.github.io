/* Native migration hunk; not a separately loaded runtime script. */
/* agar-actions.js — Potions, challenges, skin purchase/upload actions, window.buffers, video skins.
 * Extracted from LMexpress/engine/ogario.v4.js (L9016-L11764).
 */
/** @returns {void} */
function autoRandomPotionDigger(): void {
    /* One run at a time; the counter used to be left at 7, so it only worked once per page. */
    if (window._lmPotionDiggerRunning) return;
    window._lmPotionDiggerRunning = true;
    window.autoRandomPotion = 0;
    _autoRandomPotionStep();
}

function _autoRandomPotionStep() {
    setTimeout(function () {
        if (!window.lmAccountReady()) {
            window._lmPotionDiggerRunning = false;
            return;
        }
        window.autoRandomPotion++;
        /* Act on the real slot state (legendmod.user.potionsStatus, statuses
         * 1 obtained / 2 brewing / 3 ready): blind brew/open requests on every
         * slot were answered "not available" / "already brewing" / "not ready". */
        var step = window.autoRandomPotion;
        if (step <= 3) {
            var ready = _lmPotionSlot(step);
            if (ready && (ready.status === 3 ||
                (ready.status === 2 && Number(ready.readyAt) > 0 && Number(ready.readyAt) <= Date.now()))) {
                openPotion(step, false);
            }
        } else if (step === 4) {
            var brewing = false, obtained = 0;
            for (var n = 1; n <= 3; n++) {
                var pot = _lmPotionSlot(n);
                if (!pot) continue;
                if (pot.status === 2 && Number(pot.readyAt) > Date.now()) brewing = true;
                if (pot.status === 1 && !obtained) obtained = n;
            }
            if (!brewing && obtained) brewPotion(obtained);
        }
        if (window.autoRandomPotion < 4) {
            _autoRandomPotionStep()
        } else {
            window._lmPotionDiggerRunning = false;
        }
    }, 5000);
}

/** @param {number} slot @returns {{ status: number, readyAt: unknown } | null} */
function _lmPotionSlot(slot: number): { status: number, readyAt: unknown } | null {
    var u = window.legendmod && window.legendmod.user;
    var p = u && u.potionsStatus && u.potionsStatus['potion' + slot];
    return p ? { status: Number(p.status) || 0, readyAt: p.readyAt } : null;
}

// PotionDrinker: removed (duplicate of window.openPotion, never called)

/*
 * The official Vue potion slots (store user/potions) are filled only by the official
 * PotionsController's "refresh_slots" / "update_potion" document events, which it sends
 * for its own 122/124 requests (addOnce listeners). After LM's own brew/open (strip,
 * potion drinker) those slots stayed stale until a re-login. Replay the same events from
 * LM's 123/125 reply, reusing the official detail (localized name, spine asset) last seen
 * for that productId. Without a known detail for every potion the slots are not cleared,
 * only the known ones are updated. Core.user.userPotions (not exported) is not touched.
 */
/** @type {Record<string, { id?: string, name?: unknown, asset?: unknown, skipPrice?: unknown, [key: string]: unknown }>} */
window._lmVuePotionDetail = {};
document.addEventListener('update_potion', function (e) {
    var d = ((e as CustomEvent<{ id?: string, name?: unknown, asset?: unknown, skipPrice?: unknown, [key: string]: unknown } | null>)).detail;
    if (d && d.id && d.name && d.asset) window._lmVuePotionDetail[d.id] = d;
}, true);
/** @param {ArrayLike<{ productId?: string, status?: number | string, secondsRemaining?: number | string, slot?: number | string } | null | undefined> | null | undefined} userPotions */
window._lmSyncOfficialPotionSlots = function (userPotions: ArrayLike<{ productId?: string, status?: number | string, secondsRemaining?: number | string, slot?: number | string } | null | undefined> | null | undefined) {
    try {
        var list = (Array.from(userPotions || []).filter(Boolean) as Array<{ productId?: string, status?: number | string, secondsRemaining?: number | string, slot?: number | string }>);
        /* official getPotionState: an obtained potion is UNAVAILABLE while another brews */
        var brewing = list.some(function (p) { return Number(p.status) === 2; });
        /** @type {Array<Record<string, unknown>>} */
        var details: Array<Record<string, unknown>> = [], complete = true;
        list.forEach(function (p) {
            var base = window._lmVuePotionDetail[(p.productId as string)];
            if (!base) { complete = false; return; }
            var st = Number(p.status), secs = Math.max(0, Number(p.secondsRemaining) || 0);
            var state = st === 2 ? ['BREWING', 1] : st === 3 ? ['READY', 2]
                : st === 1 ? (brewing ? ['UNAVAILABLE', 3] : ['AVAILABLE', 0]) : null;
            var price = base.skipPrice;
            try {
                if (window.agarApp && window.agarApp.API && typeof window.agarApp.API.getPriceForPotionSkip === 'function') {
                    price = window.agarApp.API.getPriceForPotionSkip(secs, (p.productId as string), Number(p.slot));
                }
            } catch (priceErr) { }
            details.push(Object.assign({}, base, { totalTime: secs, state: state, skipPrice: price, slot: Number(p.slot), id: p.productId }));
        });
        if (complete) document.dispatchEvent(new CustomEvent('refresh_slots'));
        details.forEach(function (d) { document.dispatchEvent(new CustomEvent('update_potion', { detail: d })); });
    } catch (err) {
        console.warn('[LM] Official potion slot sync failed:', err);
    }
};

/** @param {number} [slot] @returns {boolean | void} */
function userLeaguesInfoRequest(slot?: number): boolean | void {
    // Prefer sendProto-based method
    if (window.application && typeof window.application.requestLeaguesInfo === 'function') {
        return window.application.requestLeaguesInfo();
    }
    // Fallback: raw bytes
    var bytes = [8, 1, 18, 8, 8, 130, 1, 146, 8, 2, 8, 1];
    window.core.proxyMobileData(bytes); //response 131	
}

// genericVideoAdRewardTokenRequest: removed (superseded by application.requestAdRewardToken)

/** @param {number | string} slot @param {boolean} [isUserAction] @returns {boolean | void} */
window.openPotion = function (slot: number | string, isUserAction?: boolean): boolean | void {
    if (isUserAction === false) {
        window._userInitiatedPotionOpen = false;
    } else {
        window._userInitiatedPotionOpen = true;
    }
    if (window.application && typeof window.application.openPotion === 'function') {
        return window.application.openPotion(slot, isUserAction);
    }
    // Fallback: raw bytes if application not ready
    if (!window.core || !window.core.proxyMobileData) return;
    var bytes = [8, 1, 18, 7, 8, 124, 226, 7, 2, 8, slot];
    window.core.proxyMobileData(bytes);
}

/** @param {number | string} slot @returns {boolean | void} */
window.brewPotion = function (slot: number | string): boolean | void {
    if (window.application && typeof window.application.brewPotion === 'function') {
        return window.application.brewPotion(slot);
    }
    // Fallback: raw bytes if application not ready
    if (!window.core || !window.core.proxyMobileData) return;
    var bytes = [8, 1, 18, 7, 8, 122, 210, 7, 2, 8, slot]
    window.core.proxyMobileData(bytes);
}
/** @returns {boolean | void} */
window.questActivationReq = function (): boolean | void {
    if (window.application && typeof window.application.activateTimedEvent === 'function') {
        return window.application.activateTimedEvent("dailyQuest");
    }
    // Fallback: raw bytes
    if (!window.core || !window.core.proxyMobileData) return;
    var bytes = [8, 1, 18, 17, 8, 110, 242, 6, 12, 10, 10, 100, 97, 105, 108, 121, 81, 117, 101, 115, 116];
    window.core.proxyMobileData(bytes);
}
/*
 * Expanding Land daily challenges: 102 type 220 (lmDailyChallengesField) arrives only after our
 * opcode 240 caps bit 1, claims go out as type 221 only for a list the server sent. Other servers
 * never set _lmDailyChallenges, so nothing here shows or sends anything there.
 */
/** @type {LmDailyChallengesState | null} */
window._lmDailyChallenges = null;
/** @param {{ type?: string, goal?: number | string } | null | undefined} c @returns {string} */
window._lmDailyChallengeText = function (c: { type?: string, goal?: number | string } | null | undefined): string {
    var type = String((c && c.type) || '');
    var goal = Number(c && c.goal) || 0;
    /** @type {Record<string, string>} */
    var keys: Record<string, string> = { players_eaten: 'chPlayersEaten', time_alive: 'chTimeAlive', top_position: 'chTopPosition', viruses_eaten: 'chVirusesEaten' };
    /** @type {Record<string, string>} */
    var en: Record<string, string> = { players_eaten: 'Eat {0} player cells in one life', time_alive: 'Survive {0} minutes in one life', top_position: 'Reach the top {0} of the leaderboard', viruses_eaten: 'Eat {0} viruses in one life' };
    /* time_alive goal and progress are seconds */
    var shown = type === 'time_alive' ? Math.round(goal / 6) / 10 : goal;
    if (!keys[type]) return type.replace(/_/g, ' ') + ': ' + shown;
    var s = (window.lmT && window.lmT(keys[type])) || en[type];
    if (!s || s === keys[type]) s = en[type];
    return String(s).replace('{0}', String(shown));
};
/** @param {{ progress?: number | string, goal?: number | string, lowerIsBetter?: boolean, type?: string, completed?: boolean } | null | undefined} c @returns {{ ratio: number, text: string }} */
window._lmDailyChallengeProgress = function (c: { progress?: number | string, goal?: number | string, lowerIsBetter?: boolean, type?: string, completed?: boolean } | null | undefined): { ratio: number, text: string } {
    var p = Math.max(0, Number(c && c.progress) || 0), goal = Math.max(0, Number(c && c.goal) || 0);
    var ratio, text;
    if (c && c.lowerIsBetter) {
        ratio = p > 0 && goal > 0 ? Math.min(1, goal / p) : 0;
        text = (p > 0 ? '#' + p : '\u2014') + ' / #' + goal;
    } else if (c && c.type === 'time_alive') {
        /** @param {number} s @returns {string} */
        var mmss = function (s: number): string { s = Math.floor(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
        ratio = goal > 0 ? Math.min(1, p / goal) : 0;
        text = mmss(Math.min(p, goal)) + ' / ' + mmss(goal);
    } else {
        ratio = goal > 0 ? Math.min(1, p / goal) : 0;
        text = Math.min(p, goal) + ' / ' + goal;
    }
    if (c && c.completed) ratio = 1;
    return { ratio: ratio, text: text };
};
/** @param {{ rewardCoins?: number | string, rewardDna?: number | string } | null | undefined} c @returns {string} */
window._lmDailyChallengeRewardText = function (c: { rewardCoins?: number | string, rewardDna?: number | string } | null | undefined): string {
    var s = (window.lmT && window.lmT('chReward')) || '+{0} coins, +{1} DNA';
    if (s === 'chReward') s = '+{0} coins, +{1} DNA';
    return String(s).replace('{0}', String(Number(c && c.rewardCoins) || 0)).replace('{1}', String(Number(c && c.rewardDna) || 0));
};
/** @param {{ challenges?: Array<Record<string, unknown> | null | undefined>, secondsLeft?: number | string, day?: number | string, claimSlot?: number | string, claimResult?: number | string } | null | undefined} msg */
window._lmApplyDailyChallenges = function (msg: { challenges?: Array<Record<string, unknown> | null | undefined>, secondsLeft?: number | string, day?: number | string, claimSlot?: number | string, claimResult?: number | string } | null | undefined) {
    if (!msg) return;
    var prev = window._lmDailyChallenges;
    /** @type {LmDailyChallengeItem[]} */
    var list: LmDailyChallengeItem[] = [];
    (Array.isArray(msg.challenges) ? msg.challenges : []).forEach(function (c) {
        if (!c) return;
        list.push({
            slot: Number(c.slot) || 0, type: String(c.type || ''), goal: Number(c.goal) || 0,
            progress: Number(c.progress) || 0, lowerIsBetter: !!c.lowerIsBetter,
            rewardCoins: Number(c.rewardCoins) || 0, rewardDna: Number(c.rewardDna) || 0,
            completed: !!c.completed, claimed: !!c.claimed
        });
    });
    var now = Date.now(), left = Math.max(0, Number(msg.secondsLeft) || 0);
    /** @type {LmDailyChallengesState} */
    var state: LmDailyChallengesState = { day: Number(msg.day) || 0, secondsLeft: left, receivedAt: now, resetAt: now + left * 1000, challenges: list };
    window._lmDailyChallenges = state;
    /** @param {LmDailyChallengeItem[] | null | undefined} arr @param {number} slot @returns {LmDailyChallengeItem | null} */
    var findSlot = function (arr: LmDailyChallengeItem[] | null | undefined, slot: number): LmDailyChallengeItem | null { for (var i = 0; arr && i < arr.length; i++) if (arr[i].slot === slot) return arr[i]; return null; };
    try {
        if (window.toastr) {
            var claimSlot = Number(msg.claimSlot) || 0;
            if (claimSlot > 0) {
                var res = Number(msg.claimResult) || 0, cc = findSlot(list, claimSlot);
                if (res === 0 && cc) toastr.success('<b>[' + _lmG1e(lmT('game1.tag.server')) + ']:</b> ' + _lmTH('chClaimedToast', 'Challenge reward claimed: {0}').replace('{0}', _lmTH('chReward', '+{0} coins, +{1} DNA').replace('{0}', String(cc.rewardCoins)).replace('{1}', String(cc.rewardDna))));
                else toastr.warning('<b>[' + _lmG1e(lmT('game1.tag.server')) + ']:</b> ' + _lmTH('chClaimFailed', 'The challenge could not be claimed.'));
            } else if (prev && prev.day === state.day) {
                list.forEach(function (c) {
                    var was = findSlot(prev!.challenges, c.slot);
                    if (c.completed && !c.claimed && was && !was.completed) {
                        var text = String(window._lmDailyChallengeText(c)).replace(/[&<>"]/g, function (ch) { return (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>))[ch]; });
                        toastr.success(/* i18n-ok: a medal emoji */ '<b>\uD83C\uDFC5</b> ' + _lmTH('chCompleted', 'Daily challenge complete: {0}. Claim it in Challenges.').replace('{0}', text), '', {
                            onclick: function () { if (typeof window.showChallengesModal === 'function') window.showChallengesModal(); }
                        });
                    }
                });
            }
        }
    } catch (dchToastErr) { }
    try { document.dispatchEvent(new CustomEvent('lm-daily-challenges-updated', { detail: state })); } catch (dchEvtErr) { }
};
/* Claim one slot of the list the server sent; false when nothing was sent. */
/** @param {number | string} slot @returns {boolean} */
window.claimDailyChallenge = function (slot: number | string): boolean {
    var st = window._lmDailyChallenges;
    slot = Number(slot) || 0;
    if (!st || slot <= 0 || !window.application || typeof window.application.sendProto !== 'function') return false;
    if (!(window.legendmod && window.legendmod.isLegendWorld)) return false; /* Expanding Land only */
    return window.application.sendProto(221, { lmDailyChallengeRequestField: { slot: slot, day: st.day } });
};
/** @returns {boolean | void} */
window.activateQuest = function (): boolean | void {
    if (window.application && typeof window.application.activateQuest === 'function') {
        return window.application.activateQuest("quest_activation_24h");
    }
    // Fallback: raw bytes
    if (!window.core || !window.core.proxyMobileData) return;
    var bytes = [8, 1, 18, 27, 8, 114, 146, 7, 22, 10, 20, 113, 117, 101, 115, 116, 95, 97, 99, 116, 105, 118, 97, 116, 105, 111, 110, 95, 50, 52, 104];
    window.core.proxyMobileData(bytes);
}
// Timestamp of the last skin equip via our UI.
// Used to suppress opcode 81 from overwriting localStorage for a few seconds,
// because the server response reflects the BEFORE state, not our pending change.
window._lmSkinEquipTime = 0;
window._lmSkinEquipId = '';

/** @param {string | null | undefined} productID */
window.changeSkin = function (productID: string | null | undefined) {
    if (productID == null) return;

    /** @param {string} str */
    var encode = function (str: string) {
        bytes.push(str.length);
        for (var i = 0; i < str.length; i++) {
            bytes.push(str.charCodeAt(i));
        }
    };
    var bytes = [8, 1, 18, productID.length + 13, 8, 80, 130, 5, productID.length + 8, 10, productID.length + 6, 8, 1, 16, 1, 26];
    encode(productID);

    // Mark that WE just equipped — suppress opcode 81 overwrites for 5 seconds
    window._lmSkinEquipTime = Date.now();
    window._lmSkinEquipId = productID;

    window.core.proxyMobileData(bytes);

    try {
        var skinLink = legendmod.getLink(productID);
        var skinUrl = skinLink ? skinLink[0] : null;
        if (skinUrl) {
            var nick = (profiles && profiles[application.selectedProfile])
                ? profiles[application.selectedProfile].nick
                : '';
            if (nick) {
                /* the agar.io skin just equipped: a vanilla skin */
                application._lmSkinSet(nick, skinUrl, true);
            }
            application.loadSkin(application.customSkinsCache, skinUrl);
        }
    } catch (skinLinkErr) {
        // Non-critical: the skin is already equipped server-side
    }
}

// ─── Expose application protocol functions on window for UI use ───
/** @param {string[]} giftIds @returns {boolean | void} */
window.sendGifts = function (giftIds: string[]): boolean | void { if (window.application) return window.application.sendGifts(giftIds); };
/** @param {string[]} ids @returns {boolean | void} */
window.consumeGiftRequests = function (ids: string[]): boolean | void { if (window.application) return window.application.consumeGiftRequests(ids); };
/** @param {string[]} giftIds @returns {boolean | void} */
window.requestGifts = function (giftIds: string[]): boolean | void { if (window.application) return window.application.requestGifts(giftIds); };
/** @param {string} productId @returns {boolean | void} */
window.openPotionForProduct = function (productId: string): boolean | void { if (window.application) return window.application.openPotionForProduct(productId); };
/** @param {string} token @returns {boolean | void} */
window.activateRewardLink = function (token: string): boolean | void { if (window.application) return window.application.activateRewardLink(token); };
/** @returns {boolean | void} */
window.requestAdRewardToken = function (): boolean | void { if (window.application) return window.application.requestAdRewardToken(); };
/** @param {string} userId @returns {boolean | void} */
window.inspectUserStats = function (userId: string): boolean | void { if (window.application) return window.application.inspectUserStats(userId); };
/** @param {string[]} giftIds @returns {boolean | void} */
window.claimGifts = function (giftIds: string[]): boolean | void { if (window.application) return window.application.claimGifts(giftIds); };

/** @param {unknown} purchaseId @returns {string} */
function normalizeSoftPurchaseId(purchaseId: unknown): string {
    return String(purchaseId || '')
        .trim()
        .replace(
            /^com\.miniclip\.agar\.io\./i,
            ''
        )
        .toLowerCase();
}

window.normalizeSoftPurchaseId =
    normalizeSoftPurchaseId;

/** @type {Record<string, LmSoftPurchaseEntry | undefined>} */
window._lmPendingSoftPurchases =
    window._lmPendingSoftPurchases ||
    Object.create(null);

/*
 * A timed-out purchase may still be processed by the server. Keep blocking a
 * resend for 60 s (tombstone) so a retry cannot spend the currency twice.
 */
/** @param {string} key @returns {LmSoftPurchaseEntry | null} */
window._lmLiveSoftPurchaseEntry = function (key: string): LmSoftPurchaseEntry | null {
    var entry = window._lmPendingSoftPurchases[key];
    if (entry && entry.tombstoneUntil && entry.tombstoneUntil <= Date.now()) {
        delete window._lmPendingSoftPurchases[key];
        return null;
    }
    return entry || null;
};

/** @param {unknown} purchaseId @returns {boolean} */
window._lmHasPendingSoftPurchase =
    function (purchaseId: unknown): boolean {
        var key =
            normalizeSoftPurchaseId(
                purchaseId
            );

        return !!(
            key &&
            window._lmLiveSoftPurchaseEntry(key)
        );
    };

/** @param {unknown} purchaseId @param {LmSoftPurchaseContext | null} [context] @returns {boolean} */
window._lmRegisterSoftPurchase =
    function (purchaseId: unknown, context?: LmSoftPurchaseContext | null): boolean {
        var key =
            normalizeSoftPurchaseId(
                purchaseId
            );

        if (!key) {
            return false;
        }

        if (
            window._lmLiveSoftPurchaseEntry(key)
        ) {
            return false;
        }

        /** @type {LmSoftPurchaseEntry} */
        var entry: LmSoftPurchaseEntry = {
            purchaseId: String(
                purchaseId || ''
            ).trim(),
            context: context || null,
            createdAt: Date.now(),
            timeoutId: null
        };

        entry.timeoutId =
            setTimeout(function () {
                if (
                    window
                        ._lmPendingSoftPurchases[
                            key
                        ] !== entry
                ) {
                    return;
                }

                /* keep a tombstone instead of deleting (see _lmLiveSoftPurchaseEntry) */
                window._lmPendingSoftPurchases[key] = {
                    purchaseId: entry.purchaseId,
                    context: null,
                    createdAt: entry.createdAt,
                    timeoutId: null,
                    tombstoneUntil: Date.now() + 60000
                };

                var timeoutHandler =
                    entry.context &&
                    entry.context.onTimeout;

                if (
                    typeof timeoutHandler ===
                    'function'
                ) {
                    try {
                        timeoutHandler(entry);
                    } catch (error) {
                        console.error(
                            '[LM] Soft-purchase timeout handler failed:',
                            error
                        );
                    }
                }
            }, 20000);

        window._lmPendingSoftPurchases[
            key
        ] = entry;

        return true;
    };

/** @param {unknown} purchaseId @returns {LmSoftPurchaseEntry | null} */
window._lmTakeSoftPurchase =
    function (purchaseId: unknown): LmSoftPurchaseEntry | null {
        var key =
            normalizeSoftPurchaseId(
                purchaseId
            );

        if (!key) {
            return null;
        }

        var entry =
            window
                ._lmPendingSoftPurchases[
                    key
                ] ||
            null;

        if (!entry) {
            return null;
        }

        delete window
            ._lmPendingSoftPurchases[key];

        if (entry.timeoutId) {
            clearTimeout(
                entry.timeoutId
            );

            entry.timeoutId = null;
        }

        return entry;
    };

/** @param {unknown} purchaseId @param {string} [reason] @returns {LmSoftPurchaseEntry | null} */
window._lmCancelSoftPurchase =
    function (
        purchaseId: unknown,
        reason?: string
    ): LmSoftPurchaseEntry | null {
        var entry =
            window._lmTakeSoftPurchase(
                purchaseId
            );

        if (!entry) {
            return null;
        }

        var failureHandler =
            entry.context &&
            entry.context.onFailure;

        if (
            typeof failureHandler ===
            'function'
        ) {
            try {
                failureHandler(
                    reason || 'cancelled',
                    entry
                );
            } catch (error) {
                console.error(
                    '[LM] Soft-purchase failure handler failed:',
                    error
                );
            }
        }

        return entry;
    };

/** @param {string} purchaseId @param {LmSoftPurchaseContext | null} [context] @returns {boolean} */
window.softPurchase =
    function (
        purchaseId: string,
        context?: LmSoftPurchaseContext | null
    ): boolean {
        if (!purchaseId) {
            return false;
        }

        /* Never send an account request before this connection's login is confirmed. */
        if (typeof window.lmAccountReady === 'function' && !window.lmAccountReady()) {
            console.warn('[LM] Soft purchase skipped: login not confirmed on this connection yet.', purchaseId);
            /* Not sent: callers handle the false return (no onFailure, which showed a second toast). */
            return false;
        }

        /*
         * One request per purchase ID at a time. A second click (or a button
         * re-rendered as enabled) must not send a second opcode 70 and spend
         * currency twice while the first opcode 71 is still pending.
         */
        if (
            window._lmRegisterSoftPurchase &&
            !window._lmRegisterSoftPurchase(purchaseId, context)
        ) {
            console.warn('[LM] Soft purchase already pending, not sending again:', purchaseId);
            return false;
        }

        if (
            window.application &&
            typeof window.application.softPurchase === 'function'
        ) {
            var appSent = false;

            try {
                appSent =
                    window.application.softPurchase(
                        purchaseId
                    ) === true;
            } catch (appErr) {
                console.warn(
                    '[LM] application.softPurchase threw error:',
                    appErr
                );
                appSent = false;
            }

            if (appSent) {
                return true;
            }

            if (window._lmTakeSoftPurchase) {
                window._lmTakeSoftPurchase(
                    purchaseId
                );
            }

            return false;
        }

        if (
            window.mesega &&
            window.core &&
            typeof window.core.proxyMobileData === 'function'
        ) {
            try {
                var buffer = window.mesega.encode({
                    contentType: 1,
                    uncompressedData: {
                        type: 70,
                        softPurchaseRequestField: {
                            purchaseId: String(purchaseId).trim()
                        }
                    }
                }).finish();
                if (window.core.proxyMobileData(buffer) !== true) {
                    if (window._lmTakeSoftPurchase) {
                        window._lmTakeSoftPurchase(purchaseId);
                    }
                    return false;
                }
                try {
                    console.log('[LM] Sent softPurchase (opcode 70) via proxyMobileData:', purchaseId);
                } catch (_) {}
                return true;
            } catch (encErr) {
                console.error('[LM] Failed to encode/send softPurchase opcode 70:', encErr);
                /* Not sent: drop the pending entry without onFailure. Callers
                 * handle the false return; both ran their failure path twice. */
                if (window._lmTakeSoftPurchase) {
                    window._lmTakeSoftPurchase(purchaseId);
                }
                return false;
            }
        }

        /* Not sent: same as above, the false return is the only signal. */
        if (window._lmTakeSoftPurchase) {
            window._lmTakeSoftPurchase(purchaseId);
        }
        return false;
    };

/** @type {{ busy: boolean, originalButtonText: string | null }} */
window._lmSkinUploadState =
    window._lmSkinUploadState || {
        busy: false,
        originalButtonText: null
    };


/*
 * Build the skin-upload button label from config.
 *
 * Resolves the purchaseId through the full config chain,
 * looks up the price in Wallet - Soft Purchases, and
 * formats it as e.g. "Upload & Buy (90 DNA)".
 *
 * If the config is unavailable, returns a generic label.
 */
/** @returns {string} */
window.getSkinUploadButtonLabel =
    function (): string {
        var purchaseId =
            (
                typeof window
                    .getAgarCustomSkinPurchaseId ===
                    'function'
            )
            ? window
                .getAgarCustomSkinPurchaseId()
            : null;

        if ( !purchaseId ) { return lmT('game1.skinUp.button'); }

        var spInfo =
            (
                typeof window
                    .getAgarSoftPurchaseInfo ===
                    'function'
            )
            ? window
                .getAgarSoftPurchaseInfo(
                    purchaseId
                )
            : null;

        if ( !spInfo || !spInfo.currencyAmount ) { return lmT('game1.skinUp.button'); }

        var cost =
            Number(
                spInfo.currencyAmount
            ) || 0;

        var currency =
            String(
                spInfo.currencyProductId ||
                'dna'
            )
                .trim()
                .toUpperCase();

        if (
            cost <= 0
        ) {
            return lmT('game1.skinUp.buttonFree');
        }

        return lmT('game1.skinUp.buttonCost', [cost.toLocaleString(), currency]);
    };


/** @param {string} [message] */
window._lmSetSkinUploadBusy =
    function (message?: string) {
        var state =
            window._lmSkinUploadState;

        state.busy = true;

        if (!window.jQuery) {
            return;
        }

        var button =
            window.jQuery(
                '#legendSaveBtnModal'
            );

        if (!button.length) {
            return;
        }

        if (!state.originalButtonText) {
            state.originalButtonText =
                button.text() ||
                (
                    typeof window
                        .getSkinUploadButtonLabel ===
                        'function'
                    ? window
                        .getSkinUploadButtonLabel()
                    : lmT('game1.skinUp.button')
                );
        }

        button
            .prop('disabled', true)
            .attr(
                'aria-busy',
                'true'
            )
            .css({
                opacity: 0.5,
                cursor: 'not-allowed'
            })
            .text( message || lmT('game1.skinUp.working') );
    };

/** @param {boolean} [success] @param {string} [message] */
window._lmFinishSkinUploadUi =
    function (
        success?: boolean,
        message?: string
    ) {
        var state =
            window._lmSkinUploadState;

        state.busy = false;

        if (!window.jQuery) {
            return;
        }

        var button =
            window.jQuery(
                '#legendSaveBtnModal'
            );

        if (button.length) {
            button
                .removeAttr(
                    'aria-busy'
                )
                .text(
                    state.originalButtonText ||
                    (
                        typeof window
                            .getSkinUploadButtonLabel ===
                            'function'
                        ? window
                            .getSkinUploadButtonLabel()
                        : lmT('game1.skinUp.button')
                    )
                );
        }

        if (message) {
            window.jQuery(
                '#legendStatusModal'
            )
                .text(message)
                .css(
                    'color',
                    success
                        ? '#00e676'
                        : '#ff5252'
                );
        }

        if (
            typeof window
                .updateShopLoginState ===
                'function'
        ) {
            window
                .updateShopLoginState();
        }
    };

/** @returns {Record<string, unknown> | null} */
window._lmClearSkinCreatePending =
    function (): Record<string, unknown> | null {
        var pending =
            window._lmSkinCreatePending ||
            null;

        window._lmSkinCreatePending =
            null;

        if (
            pending &&
            pending.timeoutId
        ) {
            clearTimeout(
                pending.timeoutId
            );

            pending.timeoutId = null;
        }

        return pending;
    };

/** @param {string} eventId @returns {boolean | void} */
window.activateTimedEvent = function (eventId: string): boolean | void { if (window.application) return window.application.activateTimedEvent(eventId); };
/** @param {unknown} [rewardIds] @returns {boolean | void} */
window.activateUserRewards = function (rewardIds?: unknown): boolean | void { if (window.application) return window.application.activateUserRewards(rewardIds); };
/** @param {number} [type] @returns {boolean | void} */
window.requestLeaguesInfo = function (type?: number): boolean | void { if (window.application) return window.application.requestLeaguesInfo(type); };
/** @param {Record<string, unknown>} [data] @returns {boolean | void} */
window.updateLeaguesPass = function (data?: Record<string, unknown>): boolean | void { if (window.application) return window.application.updateLeaguesPass(data); };
/** @param {string[]} friendIds @returns {boolean | void} */
window.sendFacebookInvite = function (friendIds: string[]): boolean | void { if (window.application) return window.application.sendFacebookInvite(friendIds); };
/** @returns {boolean | void} */
window.requestFriendListUpdate = function (): boolean | void { if (window.application) return window.application.requestFriendListUpdate(); };
/** @param {string} [eventFinished] @returns {boolean | void} */
window.sendAutomationUpdate = function (eventFinished?: string): boolean | void { if (window.application) return window.application.sendAutomationUpdate(eventFinished); };
/** @param {Record<string, unknown>} [counters] @returns {boolean | void} */
window.sendActionCountersUpdate = function (counters?: Record<string, unknown>): boolean | void { if (window.application) return window.application.sendActionCountersUpdate(counters); };
/** @param {Record<string, unknown>} [groups] @returns {boolean | void} */
window.sendAbTestGroupsUpdate = function (groups?: Record<string, unknown>): boolean | void { if (window.application) return window.application.sendAbTestGroupsUpdate(groups); };

/* protobuf.min.js did not load: proto.decoder.js already logged it. The agar.io messages cannot be
 * read or sent then (mesega stays undefined), but everything after this line must still be defined. */
var root = typeof protobuf !== "undefined" ? protobuf.parse(proto, { keepCase: true }).root : undefined;
window.mesega = root ? root.lookupType("Data") : undefined;
var compressed = root ? root.lookupType("uncompressedData") : undefined;
/** @param {Uint8Array} data @returns {LmProtoEnvelope} */
function decodeMobileData(data: Uint8Array): LmProtoEnvelope {
    /*
     * Decode exactly what was received.
     * Never hide a malformed packet by
     * deleting bytes from its tail.
     */
    return ((window.mesega as LmProtobufType)).decode(data);
}

/*
 * Envelopes with contentType != 1 carry the Req zlib-compressed in compressedData
 * (official client: haxe_zip_Uncompress.run, i.e. RFC 1950). Inflate with the
 * browser's DecompressionStream and decode the inner message. Returns a Promise.
 */
/*
 * Pending opcode-130 league requests, oldest first. The official client does not
 * read leagueRequestType in the 131 reply (the server can leave it out, which
 * decodes as 0): the reply answers the request it registered for.
 *   _lmTakePendingLeagueRequest(0, type)  -> queue a sent request
 *   _lmTakePendingLeagueRequest(type)     -> remove that type, return it
 *   _lmTakePendingLeagueRequest()         -> remove and return the oldest (0 if none)
 * Entries older than 30 s were never answered and are dropped.
 */
/** @type {Array<{ type: number, at: number, current: () => boolean }>} */
window._lmPendingLeagueRequests = [];
/** @param {number} [type] @param {number} [queueType] @returns {number} */
window._lmTakePendingLeagueRequest = function (type?: number, queueType?: number): number {
    var list = window._lmPendingLeagueRequests;
    var now = Date.now();
    for (var i = list.length - 1; i >= 0; i--) {
        if (now - list[i].at > 30000 || !list[i].current()) list.splice(i, 1);
    }
    if (queueType) {
        var owner = window.legendmod;
        if (!owner || typeof owner._lmAccountResponseContext !== 'function') return 0;
        list.push({ type: queueType, at: now, current: owner._lmAccountResponseContext() });
        return queueType;
    }
    if (type === 1 || type === 2) {
        for (var i = 0; i < list.length; i++) {
            if (list[i].type === type) { list.splice(i, 1); break; }
        }
        return type;
    }
    return list.length ? ((list.shift() as { type: number, at: number, current: () => boolean })).type : 0;
};

/** @param {Uint8Array | ArrayBuffer} bytes @returns {Promise<LmProtoFields>} */
window.decodeCompressedMobileData = function (bytes: Uint8Array | ArrayBuffer): Promise<LmProtoFields> {
    if (typeof DecompressionStream !== 'function') {
        return Promise.reject(new Error('DecompressionStream not supported'));
    }
    /* zlib (RFC 1950) per the official client; fall back to raw deflate and gzip
     * so an unexpected format is not silently dropped. */
    /** @type {CompressionFormat[]} */
    var formats: CompressionFormat[] = ['deflate', 'deflate-raw', 'gzip'];
    /** @param {number} i @returns {Promise<LmProtoFields>} */
    var attempt = function (i: number): Promise<LmProtoFields> {
        var stream = new Blob([(bytes as BlobPart)]).stream().pipeThrough(new DecompressionStream(formats[i]));
        return new Response(stream).arrayBuffer().then(function (buf) {
            return ((compressed as LmProtobufType)).decode(new Uint8Array(buf));
        }).catch(function (err) {
            if (i + 1 < formats.length) return attempt(i + 1);
            throw err;
        });
    };
    return attempt(0);
};

/** @param {number} value @returns {number[]} */
function encodeProtoVarint(value: number): number[] {
    var number = Number(value);

    if (
        !Number.isSafeInteger(number) ||
        number < 0
    ) {
        throw new RangeError(
            'Invalid protobuf varint value: ' +
            value
        );
    }

    /** @type {number[]} */
    var bytes: number[] = [];

    do {
        var byte = number % 128;

        number =
            Math.floor(number / 128);

        if (number > 0) {
            byte |= 0x80;
        }

        bytes.push(byte);
    } while (number > 0);

    return bytes;
}

function ReqPing() {
    if (
        !legendmod.integrity ||
        !window.core ||
        typeof window.core
            .proxyMobileData !==
            'function'
    ) {
        return;
    }

    /* Not established yet (no 241 key): sendMessage() would drop it anyway. */
    if (legendmod.connectionIntegrity && !legendmod.clientKey) {
        return;
    }

    /*
     * Same values as Delta's working ping: a small pingId and
     * previousRoundtrip = 1. The old random 31-bit previousRoundtrip told
     * the server the last round trip took up to ~24 days.
     */
    /* The pong (type 31) answers with the same pingId: count up so each
     * pong is matched to its own ping (lmNativePingSent / lmNativePongRtt). */
    var pingId =
        (legendmod._lmPingId || 0) % 999 + 1; /* 1..999, never 0 (the proto3 default) */
    legendmod._lmPingId = pingId;

    var previousRoundtrip =
        1;

    /* agario_proto_Ping: field 1 = pingId, field 2 = previousRoundtrip
     * (agario/mc/agario.js writeTo); they were swapped. */
    var pingPayload = [8]
        .concat(
            encodeProtoVarint(
                pingId
            )
        )
        .concat([16])
        .concat(
            encodeProtoVarint(
                previousRoundtrip
            )
        );

    var uncompressedPayload =
        [8, 30, 242, 1]
            .concat(
                encodeProtoVarint(
                    pingPayload.length
                )
            )
            .concat(pingPayload);

    var packet = [8, 1, 18]
        .concat(
            encodeProtoVarint(
                uncompressedPayload
                    .length
            )
        )
        .concat(
            uncompressedPayload
        );

    /* AP-03: a ping is waited for only when it can go out (socket open) and did go out:
     * proxyMobileData returns true only when the socket took the message (LM.sendMessage),
     * with or without the integrity cipher; a refused or dropped send, or a throw, means
     * no pong will come. */
    if (!legendmod.socket || legendmod.socket.readyState !== 1) return;
    window.agarpingstarted =
        Date.now();
    lmNativePingSent(legendmod, pingId, performance.now());

    var pingSent = false;
    try {
        pingSent = window.core.proxyMobileData(
            new Uint8Array(packet)
        ) === true;
    } catch (e) {
        pingSent = false;
    }
    if (!pingSent) lmNativePingDrop(legendmod, pingId);
}

/* Pings still waiting for their pong, per connection (the reconnect counter and socket
 * of the connection that sent them). At most 8 are kept, so pongs that never come
 * cannot grow the table; a pong of an old connection or an unknown id changes nothing. */
/** @param {LmConnection} lm @param {number} id @param {number} now */
function lmNativePingSent(lm: LmConnection, id: number, now: number) {
    var t = (lm._lmPingWait as { seq: number, socket: WebSocket | null, sent: Record<string, number>, count: number } | undefined);
    if (!t || t.seq !== (lm._connectSeq || 0) || t.socket !== lm.socket) {
        t = lm._lmPingWait = { seq: lm._connectSeq || 0, socket: lm.socket, sent: {}, count: 0 };
    }
    if (!Object.prototype.hasOwnProperty.call(t.sent, id)) {
        if (t.count >= 8) { t.sent = {}; t.count = 0; }
        t.count++;
    }
    t.sent[id] = now;
}
/* a ping that did not go out: no pong will answer it */
/** @param {LmConnection} lm @param {number} id */
function lmNativePingDrop(lm: LmConnection, id: number) {
    var t = (lm._lmPingWait as { seq: number, socket: WebSocket | null, sent: Record<string, number>, count: number } | undefined);
    if (t && Object.prototype.hasOwnProperty.call(t.sent, id)) { delete t.sent[id]; t.count--; }
}
/* AP-03: the round trip of a pong, or null. A pong naming its ping is matched to it. A pong
 * without an id is taken only when exactly one ping of this connection waits (then it can only
 * answer that one) and is marked approximate: lm._lmPingApprox. lm._lmPingAt is the time
 * (performance.now) of the last value, for its age. */
/** @param {LmConnection} lm @param {{ pingId?: number } | null | undefined} pong @param {number} now @returns {number | null} */
function lmNativePongRtt(lm: LmConnection, pong: { pingId?: number } | null | undefined, now: number): number | null {
    var t = (lm._lmPingWait as { seq: number, socket: WebSocket | null, sent: Record<string, number>, count: number } | undefined);
    if (!pong || !t || t.seq !== (lm._connectSeq || 0) || t.socket !== lm.socket) return null;
    /** @type {string | number | undefined} */
    var id: string | number | undefined;
    var approx = false;
    if (!Object.prototype.hasOwnProperty.call(pong, 'pingId')) {
        if (t.count !== 1) return null;
        for (var k in t.sent) if (Object.prototype.hasOwnProperty.call(t.sent, k)) { id = k; break; }
        if (id === undefined) return null;
        approx = true;
    } else {
        id = pong.pingId;
        if (!Number.isInteger(id) || !Object.prototype.hasOwnProperty.call(t.sent, (id as number))) return null;
    }
    var rtt = now - t.sent[(id as string | number)];
    delete t.sent[(id as string | number)];
    t.count--;
    if (!Number.isFinite(rtt) || rtt < 0 || rtt > 30000) return null;
    lm._lmPingApprox = approx;
    lm._lmPingAt = now;
    return rtt;
}
window.lmNativePongRtt = lmNativePongRtt;


        /*const pingId = ~~(Math.random()*1000);const ping = Date.now();
        const buffer = mesega.encode({
            contentType: 1,
            uncompressedData: {
                type: 30,
                pingField: {
                    pingId:pingId,
                    previousRoundtrip: 1
                }
            }
        }).finish()

        window.core.proxyMobileData(buffer);
        this.once('pongField',(pongField)=>{
            const pong = Date.now()
            this.client.ping = pong - ping
            this.client.emit('ping')
        })*/

// openPotionForSlotRequest: removed (superseded by application.openPotion)

/*
 * ═════════════════════════════════════════════════════════════════════════════
 * BOOST BUY / USE
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * BUY:
 *
 *   productId
 *      ↓
 *   GameConfiguration
 *      ↓
 *   exact purchaseId
 *      ↓
 *   existing window.softPurchase()
 *
 *
 * USE:
 *
 *   productId
 *      ↓
 *   existing application.activateBoost()
 *
 *
 * No hardcoded prices.
 * No hardcoded purchase IDs.
 * No hardcoded protobuf byte arrays.
 */

/** @param {string} productId @returns {boolean} */
function buyBoost(
    productId: string
): boolean {
    var info =
        typeof window
            .getAgarBoostInfo ===
            'function'
            ? window
                .getAgarBoostInfo(
                    productId
                )
            : null;


    if (
        !info ||
        !info.purchaseId
    ) {
        console.error(
            '[BOOST] No configured purchase for:',
            productId
        );

        if (
            window.toastr
        ) {
            toastr.error(
                _lmG1tag('game1.tag.boost', 'game1.boost.noPurchaseId')
            );
        }

        return false;
    }


    if (
        typeof window
            .softPurchase !==
            'function'
    ) {
        if (
            window.toastr
        ) {
            toastr.error(
                _lmG1tag('game1.tag.boost', 'game1.boost.noTransport')
            );
        }

        return false;
    }


    return window
        .softPurchase(
            info.purchaseId,
            {
                kind:
                    'boost',

                productId:
                    info.productId,

                purchaseId:
                    info.purchaseId,

                onSuccess:
                    /** @param {unknown} response @param {unknown} pendingPurchase */
                    function (
                        response: unknown,
                        pendingPurchase: unknown
                    ) {
                        /*
                         * productUpdates were already applied by opcode 71
                         * before this callback runs.
                         */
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


                        if (
                            typeof window
                                .syncProfileTabUI ===
                                'function'
                        ) {
                            window
                                .syncProfileTabUI();
                        }


                        /*
                         * Dedicated Shop windows repaint from authoritative state.
                         */
                        try {
                            document.dispatchEvent(
                                new CustomEvent(
                                    'lm-configured-boost-purchased',
                                    {
                                        detail: {
                                            productId:
                                                info.productId,

                                            purchaseId:
                                                info.purchaseId,

                                            response:
                                                response,

                                            pendingPurchase:
                                                pendingPurchase
                                        }
                                    }
                                )
                            );
                        } catch (
                            boostPurchaseEventError
                        ) {
                        }
                    },

                onFailure:
                    /** @param {string} reason */
                    function (
                        reason: string
                    ) {
                        console.warn(
                            '[BOOST] Purchase failed:',
                            productId,
                            reason
                        );
                        if (window._lmPurchaseFailToast) window._lmPurchaseFailToast(_lmG1e(lmT('game1.tag.boost')), reason);
                    }
            }
        );
}


/* opts.unlisted: an owned boost id that the shown config (window.GameConfiguration) does not list
 * is activated by its own id (the shop's Deals tab: the wallet lists it, the shown config may be an
 * older version); opts.failMsg: shown when the activation request was not sent */
/** @param {string} productId @param {{ unlisted?: boolean, failMsg?: string }} [opts] @returns {boolean} */
function useBoost(
    productId: string,
    opts?: { unlisted?: boolean, failMsg?: string }
): boolean {
    var info =
        typeof window
            .getAgarBoostInfo ===
            'function'
            ? window
                .getAgarBoostInfo(
                    productId
                )
            : null;


    var boostId =
        info
            ? info.productId
            : (opts && opts.unlisted && typeof productId === 'string' ? productId : '');

    if (!boostId) {
        console.error(
            '[BOOST] Unknown configured boost:',
            productId
        );

        if (
            window.toastr
        ) {
            toastr.error(
                _lmG1tag('game1.tag.boost', 'game1.boost.unknown')
            );
        }

        return false;
    }


    if (
        window.application &&
        typeof window
            .application
            .activateBoost ===
            'function'
    ) {
        /* a second click before the server answered (opcode 113) sent a second activation
             * and could use up another boost item; the 113 reply clears this */
            var _lmBoostPend = window._lmBoostPending || (window._lmBoostPending = {});
            if (_lmBoostPend[boostId] && Date.now() - _lmBoostPend[boostId] < 10000) {
                if (window.toastr) toastr.info(_lmG1tag('game1.tag.boost', 'game1.boost.pending'));
                return false;
            }
            var _lmBoostSent = window.application.activateBoost(boostId);
            if (_lmBoostSent) _lmBoostPend[boostId] = Date.now();
            /* failMsg only for a refusal that showed no notice of its own: a private room
             * (_lmRoomShopOff) and a missing protocol or transport (sendProto) already gave one */
            else if (opts && opts.failMsg && window.toastr &&
                !(window._lmInPrivateRoom && window._lmInPrivateRoom()) &&
                !(typeof window.lmAccountReady === 'function' && window.lmAccountReady() &&
                    (!window.mesega || !window.core || !window.core.proxyMobileData))) toastr.error(opts.failMsg);
            return _lmBoostSent;
    }


    if (
        window.toastr
    ) {
        toastr.error(
            _lmG1tag('game1.tag.boost', 'game1.boost.noActivation')
        );
    }

    return false;
}


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * CONFIGURED BOOST ACTION BRIDGE
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * lm_extended_ui.js must never duplicate:
 *
 *      productId -> purchaseId
 *      softPurchase()
 *      activateBoost()
 *
 * Those jobs already belong to buyBoost()/useBoost().
 *
 * Expose only tiny bridges.
 */

/** @param {string} productId @returns {boolean} */
window.buyConfiguredBoost =
    function (
        productId: string
    ): boolean {
        return buyBoost(
            productId
        );
    };


/** @param {string} productId @param {{ unlisted?: boolean, failMsg?: string }} [opts] @returns {boolean} */
window.useConfiguredBoost =
    function (
        productId: string,
        opts?: { unlisted?: boolean, failMsg?: string }
    ): boolean {
        return useBoost(
            productId,
            opts
        );
    };


/*
function massx21hour(slot) {
    var bytes = [8, 1, 18, 23, 8, 112, 130, 7, 18, 10, 16, 109, 97, 115, 115, 95, 98, 111, 111, 115, 116, 95, 50, 120, 95, 49, 104] //WORKED				
    //var bytes = [8, 1, 18, 23, 8, 112, 130, 7, 18, 10, 16]
    //let massBoostName = "mass_boost_2x_1h"; 
    //for (let i = 0; i < massBoostName.length; i++) { 
    //bytes.push(massBoostName.charCodeAt(i));
    //}
    window.core.proxyMobileData(bytes);
    setTimeout(function() {
        var bytes = [8, 1, 18, 25, 8, 70, 178, 4, 20, 10, 18, 49, 95, 109, 97, 115, 115, 95, 98, 111, 111, 115, 116, 95, 50, 120, 95, 49, 104] 
        window.core.proxyMobileData(bytes);
    }, 100); 		
}
function QuestActivation24h(slot) {
    var bytes = [8, 1, 18, 27, 8, 114, 146, 7, 22, 10, 20, 113, 117, 101, 115, 116, 95, 97, 99, 116, 105, 118, 97, 116, 105, 111, 110, 95, 50, 52, 104]
    window.core.proxyMobileData(bytes);
}
function massx224hour(slot) {
    var bytes = [8, 1, 18, 24, 8, 112, 130, 7, 19, 10, 17, 109, 97, 115, 115, 95, 98, 111, 111, 115, 116, 95, 50, 120, 95, 50, 52, 104]

    window.core.proxyMobileData(bytes);	
    setTimeout(function() {
        var bytes = [8, 1, 18, 26, 8, 70, 178, 4, 21, 10, 19, 49, 95, 109, 97, 115, 115, 95, 98, 111, 111, 115, 116, 95, 50, 120, 95, 50, 52, 104]
        window.core.proxyMobileData(bytes);
    }, 100); 		
}
function massx31hour(slot) {
    var bytes = [8, 1, 18, 23, 8, 112, 130, 7, 18, 10, 16, 109, 97, 115, 115, 95, 98, 111, 111, 115, 116, 95, 51, 120, 95, 49, 104] //WORKED
    window.core.proxyMobileData(bytes);
    setTimeout(function() {
        var bytes = [8, 1, 18, 25, 8, 70, 178, 4, 20, 10, 18, 49, 95, 109, 97, 115, 115, 95, 98, 111, 111, 115, 116, 95, 51, 120, 95, 49, 104]
        window.core.proxyMobileData(bytes);
    }, 100); 	
}
function massx324hour(slot) {
    var bytes = [8, 1, 18, 24, 8, 112, 130, 7, 19, 10, 17, 109, 97, 115, 115, 95, 98, 111, 111, 115, 116, 95, 51, 120, 95, 50, 52, 104]
    window.core.proxyMobileData(bytes);	
    setTimeout(function() {
        var bytes = [8, 1, 18, 26, 8, 70, 178, 4, 21, 10, 19, 49, 95, 109, 97, 115, 115, 95, 98, 111, 111, 115, 116, 95, 51, 120, 95, 50, 52, 104]
        window.core.proxyMobileData(bytes);
    }, 100); 		
}
*/

function callEveryFullHourCoinDigger() {
    autocoins();
    var now = new Date();
    var nextHour = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1, 0, now.getSeconds() + 10, 0);
    var difference = ((nextHour as unknown) as number) - ((now as unknown) as number);
    window.setTimeout(function () {
        console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " Dig 20 coins")
        callEveryFullHourCoinDigger();
    }, difference);
}

/* Bound once under a namespace (re-enabling used to stack handlers) and throttled to
   one tween per animation frame; the canvas fills the window, so the window size is
   used instead of reading the canvas size (a forced layout) on every mousemove. */
var _lmTiltSel = '#leaderboard-hud, #top5-hud, #minimap-hud, #time-hud, #stats-hud';
var _lmTiltRaf = 0, _lmTiltX = 0, _lmTiltY = 0, _lmTiltOn = false;
function initTilt() {
    //TweenMax.set([$pContent], { transformStyle: "preserve-3d" });
    _lmTiltOn = true;
    $('body').off('mousemove.lmTilt').on('mousemove.lmTilt', /** @param {{ pageX: number, pageY: number }} e */ function (e: { pageX: number, pageY: number }) {
        _lmTiltX = e.pageX;
        _lmTiltY = e.pageY;
        if (_lmTiltRaf) return;
        _lmTiltRaf = requestAnimationFrame(function () {
            _lmTiltRaf = 0;
            var w = window.innerWidth || 1, h = window.innerHeight || 1;
            var sxPos = _lmTiltX / w * 100 - 100;
            var syPos = _lmTiltY / h * 100 - 100;
            TweenMaxLM($(_lmTiltSel), sxPos, syPos);
        });
    });
};

function stopTilt() {
    if (!_lmTiltOn) return; /* never touch the HUD transforms if tilt was not on */
    _lmTiltOn = false;
    $('body').off('mousemove.lmTilt');
    if (_lmTiltRaf) { cancelAnimationFrame(_lmTiltRaf); _lmTiltRaf = 0; }
    try {
        if (typeof TweenMax !== 'undefined') TweenMax.to($(_lmTiltSel), 0.5, { rotationY: 0, rotationX: 0 });
    } catch (e) { }
}

/** @param {unknown} Variable @param {number} sxPos @param {number} syPos */
function TweenMaxLM(Variable: unknown, sxPos: number, syPos: number) {
    if (typeof TweenMax === 'undefined') return; /* TweenMax.min.js did not load (as stopTilt) */
    TweenMax.to(Variable, 2, {
        rotationY: 0.03 * sxPos,
        rotationX: -0.03 * syPos,
        transformPerspective: 500,
        transformOrigin: "center center -400",
        ease: Expo.easeOut
    });
}


UIDInstructions = atob("VUlEY29udHJvbGxlcigpOw==");
/** @type {() => unknown} */
var UIDfunction = (new Function(UIDInstructions) as () => unknown);

/*
 * Install the official Agar.io promotion capture listener as early as possible.
 * ogario.v4.js runs synchronously before Agar.io's own bundles, so this
 * guarantees the listener is present when promo_badge_create fires.
 * This is the only copy of the listener; modules/store/promo-capture.js
 * adds just the Core.ui.mainUI.showPromoBadge recovery hook.
 */
(function installOfficialPromotionCaptureEarly() {
    if (window._lmOfficialPromotionListenerInstalled) {
        return;
    }
    window._lmOfficialPromotionListenerInstalled = true;

    if (window._lmOfficialPromotion === undefined) {
        window._lmOfficialPromotion = null;
    }

    document.addEventListener(
        'promo_badge_create',
        function (event) {
            var evDetail = ((event as CustomEvent<Record<string, unknown> | null>)).detail;
            var detail = event && evDetail ? evDetail : null;
            if (!detail) return;

            window._lmOfficialPromotion = {
                offerId: detail.offerId,
                config: detail.config || null,
                delegate: detail.delegate || null,
                system: detail.system || null,
                callback: typeof detail.callback === 'function' ? detail.callback : null,
                receivedAt: Date.now()
            };

            console.log('[OFFICIAL OFFER] Captured official promotion:', window._lmOfficialPromotion);
        },
        true  /* capture phase */
    );
})();

window.preSetanimateSkincheck = 6000;
window.anualTop = 0;

/** @param {number | string | null} [fallbackLevel] @param {number | string | null} [fallbackXp] @param {number | string | null} [fallbackLimit] @returns {{ level: number, currentXp: number, totalXp: number, percent: number }} */
window.getOfficialAgarXpState = function (
    fallbackLevel?: number | string | null,
    fallbackXp?: number | string | null,
    fallbackLimit?: number | string | null
): { level: number, currentXp: number, totalXp: number, percent: number } {
    /*
     * LEGACY FALLBACK — Hardcoded XP formula.
     *
     * Prefer getAgarXpEntry(level).xpToNextLevel from
     * GameConfiguration when available. This formula is
     * retained only for offline/config-unavailable scenarios.
     *
     * WARNING: This formula says level 1 → 50,
     * but GameConfiguration says level 1 → 35.
     */
    /** @param {number} q @returns {number} */
    function calculateAgarExp(q: number): number {
        var lvl = Math.max(1, Number(q) || 1);
        if (lvl === 1) return 50;
        if (lvl === 2) return 125;
        if (lvl === 3) return 250;
        if (lvl === 4) return 500;
        var exp = 0;
        for (var i = 1; i <= lvl; i++) {
            exp += i * 100;
        }
        return exp - 500;
    }

    var level =
        Number(fallbackLevel) ||
        Number(window.agarioLEVEL) ||
        1;

    var currentXp =
        Number(fallbackXp);

    if (!isFinite(currentXp) || currentXp < 0) {
        currentXp = Number(window.agarioXP) || 0;
    }

    var totalXp = 0;

    /*
     * Primary source: Agar.io's live user and XP model.
     * This is the same source used by the official client.
     */
    try {
        /* Expanding Land: Core.user is the official agar.io account (logged in on its
         * own), so its level/XP replaced the Expanding Land values passed in. */
        if (
            !_isExpandingLandClient(window.legendmod) &&
            window.Core &&
            Core.user &&
            Core.user.userInfo
        ) {
            var officialLevel =
                Number(
                    Core.user.userInfo.level
                );

            var officialXp =
                Number(
                    Core.user.userInfo.xp
                );

            if (
                isFinite(officialLevel) &&
                officialLevel > 0
            ) {
                level = officialLevel;
            }

            if (
                isFinite(officialXp) &&
                officialXp >= 0
            ) {
                currentXp = officialXp;
            }
        }

        if (
            window.Core &&
            Core.models &&
            Core.models.xpModel &&
            typeof Core.models.xpModel
                .getMaxXpForLevel ===
            'function'
        ) {
            var officialLimit =
                Number(
                    Core.models.xpModel
                        .getMaxXpForLevel(
                            level
                        )
                );

            if (
                isFinite(officialLimit) &&
                officialLimit > 0
            ) {
                totalXp = officialLimit;
            }
        }
    } catch (officialXpError) {
        console.warn(
            '[XP] Could not read the live Agar.io XP model:',
            officialXpError
        );
    }

    /*
     * GameConfiguration table source.
     *
     * Uses getAgarXpEntry(level) which reads the correct
     * field: xpToNextLevel (from "Gameplay - XP to Level").
     */
    if (!(totalXp > 0)) {
        try {
            var xpEntry = window.getAgarXpEntry
                ? window.getAgarXpEntry(level)
                : null;
            if (xpEntry) {
                var gcXp = Number(
                    xpEntry.xpToNextLevel
                );
                if (
                    isFinite(gcXp) &&
                    gcXp > 0
                ) {
                    totalXp = gcXp;
                }
            }
        } catch (gcError) { }
    }

    /*
     * Secondary source: Agar.io's cached official account data.
     */
    if (!(totalXp > 0)) {
        try {
            var storedUserInfo =
                window.agarApp &&
                    agarApp.storageInfo &&
                    agarApp.storageInfo.userInfo
                    ? agarApp.storageInfo.userInfo
                    : null;

            if (storedUserInfo) {
                var storedLimit =
                    Number(
                        storedUserInfo.xpNeeded
                    );

                if (
                    isFinite(storedLimit) &&
                    storedLimit > 0
                ) {
                    totalXp = storedLimit;
                }
            }
        } catch (storedXpError) {
            console.warn(
                '[XP] Could not read cached Agar.io XP data:',
                storedXpError
            );
        }
    }

    /*
     * Legend Mod application fallback
     */
    if (!(totalXp > 0)) {
        var lmApp = ((window.application ||
            window.legendmod ||
            window.agarApp ||
            null) as { agarExp?: (level: number) => number } | null);

        if (
            lmApp &&
            typeof lmApp.agarExp ===
            'function'
        ) {
            var calculatedLimit =
                Number(
                    lmApp.agarExp(
                        level
                    )
                );

            if (
                isFinite(calculatedLimit) &&
                calculatedLimit > 0
            ) {
                totalXp = calculatedLimit;
            }
        }
    }

    /*
     * Supplied limit fallback (only if valid and >= currentXp)
     */
    if (!(totalXp > 0)) {
        var suppliedLimit =
            Number(fallbackLimit);

        if (
            isFinite(suppliedLimit) &&
            suppliedLimit > 0 &&
            suppliedLimit >= currentXp
        ) {
            totalXp = suppliedLimit;
        }
    }

    /*
     * LAST-RESORT FALLBACK — Algorithmic XP limit.
     *
     * Only runs if GameConfiguration, Core.models.xpModel,
     * cached account data, application.agarExp(), AND the
     * supplied fallback limit ALL failed to produce a value.
     */
    if (!(totalXp > 0) || totalXp < currentXp || (level > 5 && totalXp === 1000)) {
        totalXp = calculateAgarExp(level);
    }

    var percent =
        totalXp > 0
            ? Math.max(
                0,
                Math.min(
                    100,
                    currentXp * 100 /
                    totalXp
                )
            )
            : 0;

    return {
        level: level,
        currentXp: currentXp,
        totalXp: totalXp,
        percent: percent
    };
};

/** @param {number | string | null} [level] @param {number | string | null} [expPercent] */
window.updateOfficialXpPanel = function (
    level?: number | string | null,
    expPercent?: number | string | null
) {
    var xpState =
        window.getOfficialAgarXpState(
            level,
            window.agarioXP,
            window.agarioNextXP
        );

    var lvlVal =
        xpState.level;

    var currentXp =
        Math.floor(
            xpState.currentXp
        );

    var totalXp =
        Math.floor(
            xpState.totalXp
        );

    var resolvedPercent =
        expPercent !== undefined &&
            expPercent !== null
            ? Number(expPercent)
            : xpState.percent;

    resolvedPercent =
        Math.max(
            0,
            Math.min(
                100,
                isFinite(resolvedPercent)
                    ? resolvedPercent
                    : 0
            )
        );

    window.agarioLEVEL =
        lvlVal;

    window.agarioXP =
        currentXp;

    window.agarioNextXP =
        totalXp;

    /*
     * Legend Mod's compact level panel.
     */
    var officialXpPanel =
        $('#exp-bar');

    var width = resolvedPercent + '%';
    officialXpPanel.find('.progress-bar-striped, .progress-bar').each(/** @this {HTMLElement} */ function (this: HTMLElement) {
        if (this.style.transition !== '5s') this.style.transition = '5s';
        if (this.style.width !== width) this.style.width = width;
    });

    var star3 = officialXpPanel.find('.progress-bar-star3');
    if (star3.length > 0) {
        star3.each(/** @this {HTMLElement} */ function (this: HTMLElement) {
            if (this.textContent !== String(lvlVal)) this.textContent = String(lvlVal);
        });
    } else {
        officialXpPanel.find('.progress-bar-text').html('★★ <strong class="progress-bar-star3">' + lvlVal + '</strong>');
    }

    /* Original Agar.io XP bar: retain the level and XP text separately. */
    var profilePanels = $('#profile .agario-profile-panel').not('#exp-bar');
    profilePanels.find('.progress-bar-star').each(/** @this {HTMLElement} */ function (this: HTMLElement) {
        if (this.textContent !== String(lvlVal)) this.textContent = String(lvlVal);
    });
    if (totalXp > 0) {
        var label = currentXp + '/' + totalXp + ' XP';
        profilePanels.find('.progress-bar-text').each(/** @this {HTMLElement} */ function (this: HTMLElement) {
            if (this.textContent !== label) this.textContent = label;
        });
    }
    profilePanels.find('.progress-bar, .progress-bar-striped').not('.progress-bar-striped2').each(/** @this {HTMLElement} */ function (this: HTMLElement) {
        if (this.style.width !== width) this.style.width = width;
    });
};

window.updateLegendXpPanel = function () {
    var lmScoreVal = window.LMscore || 0;
    var legendXpPanel = $('.progress-bar-striped2').closest('#exp-bar');

    /* Only target .progress-bar-striped2 — not the generic .progress-bar
     * class which also exists on the left panel's bar element. */
    var width = Math.max(0, Math.min(100, lmScoreVal)) + '%';
    var text = String(lmScoreVal);
    legendXpPanel.find('.progress-bar-striped2').each(/** @this {HTMLElement} */ function (this: HTMLElement) {
        if (this.style.transition !== '5s') this.style.transition = '5s';
        if (this.style.width !== width) this.style.width = width;
    });

    var star2 = legendXpPanel.find('.progress-bar-star2');
    if (star2.length > 0) {
        star2.each(/** @this {HTMLElement} */ function (this: HTMLElement) {
            if (this.textContent !== text) this.textContent = text;
        });
    } else {
        legendXpPanel.find('.progress-bar-text').each(/** @this {HTMLElement} */ function (this: HTMLElement) {
            this.textContent = '★★★ ';
            var star = document.createElement('strong');
            star.className = 'progress-bar-star2';
            star.textContent = text;
            this.appendChild(star);
        });
    }
};

function setLevelProgressBar() {
    window.updateOfficialXpPanel(window.agarioLEVEL);
    window.updateLegendXpPanel();
}

function resetLevelProgressBar() {
    var officialXpPanel = $('#exp-bar').eq(0);
    var legendXpPanel = $('.progress-bar-striped2').closest('#exp-bar');
    officialXpPanel.find('.progress-bar-striped').css({
        "transition": "5s",
        "width": "0%"
    });
    legendXpPanel.find('.progress-bar-striped2').css({
        "transition": "5s",
        "width": "0%"
    });
}
/*
const standardDeviation = (arr, usePopulation = false) => {
  const mean = arr.reduce((acc, val) => acc + val, 0) / arr.length;
  return Math.sqrt(
    arr.reduce((acc, val) => acc.concat((val - mean) ** 2), []).reduce((acc, val) => acc + val, 0) /
      (arr.length - (usePopulation ? 0 : 1))
  );
};

*/
//bots

/* The bots run in this browser, in a Web Worker (LMBotsWorkerSocket + LMexpress/bots/botcore.js).
   There is no bot server address any more (owner, 2026-11-28); the Node bot server in
   LMexpress/bots/agario-bots2 is for its own userscript. */
//window.SERVER_PORT = 1337 // Port number used on the server where the bots are running [Default = 1337]
class Writer {
    declare dataView: DataView;
    declare byteOffset: number;
    /** @param {number} size */
    constructor(size: number) {
        this.dataView = new DataView(new ArrayBuffer(size))
        this.byteOffset = 0
    }
    /** @param {number} value */
    writeUint8(value: number) {
        this.dataView.setUint8(this.byteOffset++, value)
    }
    /** @param {number} value */
    writeInt32(value: number) {
        this.dataView.setInt32(this.byteOffset, value, true)
        this.byteOffset += 4
    }
    /** @param {number} value */
    writeUint32(value: number) {
        this.dataView.setUint32(this.byteOffset, value, true)
        this.byteOffset += 4
    }
    /** @param {string} string */
    writeString(string: string) {
        for (let i = 0; i < string.length; i++) this.writeUint8(string.charCodeAt(i))
        this.writeUint8(0)
    }
}
window.buffers = {
    /** @param {string} url @param {number} protocolVersion @param {number} clientVersion @param {number | string | boolean} userStatus @param {string} botsName @param {number} botsAmount @returns {ArrayBuffer} */
    startBots(url: string, protocolVersion: number, clientVersion: number, userStatus: number | string | boolean, botsName: string, botsAmount: number): ArrayBuffer {
        const writer = new Writer(13 + url.length + botsName.length)
        writer.writeUint8(0)
        writer.writeString(url)
        writer.writeUint32(protocolVersion)
        writer.writeUint32(clientVersion)
        writer.writeUint8(Number(userStatus))
        writer.writeString(botsName)
        writer.writeUint8(botsAmount)
        return writer.dataView.buffer
    },
    /** @param {string} nick @returns {ArrayBuffer} */
    sendMode(nick: string): ArrayBuffer {
        const writer = new Writer(3 + nick.length)
        writer.writeUint8(7)
        writer.writeUint8(1)
        writer.writeString(nick)
        return writer.dataView.buffer
    },
    /** @param {string} x @returns {ArrayBuffer} */
    captchatoken(x: string): ArrayBuffer {
        const writer = new Writer(2 + x.length)
        //const writer = new Writer(x.length)
        writer.writeUint8(7)
        writer.writeString(x)
        return writer.dataView.buffer
    },
    /** @param {number} x @param {number} y @returns {ArrayBuffer} */
    mousePosition(x: number, y: number): ArrayBuffer {
        const writer = new Writer(9)
        writer.writeUint8(6)
        writer.writeInt32(x)
        writer.writeInt32(y)
        return writer.dataView.buffer
    },
    /* [10, u8 n, n x (i32 x, i32 y, u32 mass)]: the player's ghost cells, centred on the map and
       in canonical units like the mouse (scale: 1 when left out), so each bot can find its own map
       orientation on FFA/EXP. */
    /** @param {Array<{ rawX: number, rawY: number, mass: number }>} cells @param {number} offsetX @param {number} offsetY @param {number} [scaleX] @param {number} [scaleY] @returns {ArrayBuffer} */
    ghostRef(cells: Array<{ rawX: number, rawY: number, mass: number }>, offsetX: number, offsetY: number, scaleX?: number, scaleY?: number): ArrayBuffer {
        const n = Math.min(cells.length, 10)
        const writer = new Writer(2 + n * 12)
        writer.writeUint8(10)
        writer.writeUint8(n)
        for (let i = 0; i < n; i++) {
            writer.writeInt32(~~((cells[i].rawX - offsetX) * (scaleX || 1)))
            writer.writeInt32(~~((cells[i].rawY - offsetY) * (scaleY || 1)))
            writer.writeUint32(cells[i].mass >>> 0)
        }
        return writer.dataView.buffer
    },
    /** @param {number} x @returns {ArrayBuffer} */
    captchabots(x: number): ArrayBuffer {
        const writer = new Writer(5)
        writer.writeUint8(8)
        writer.writeInt32(x)
        return writer.dataView.buffer
    }
}
/* Browser bots: the bot server's own code (LMexpress/bots/botcore.js, the file server.js
   runs) in a Web Worker of this page, so no bot server is needed and the game's thread only posts the
   control messages. It looks like the bot server's WebSocket to connectionBots: readyState, send,
   close, onopen/onmessage/onclose, the same binary messages both ways. Start (or Fill lobby) loads
   the code; a worker runs from that Start until the session ends (message 2), Stop while connecting,
   or the page closing. Its bots join the game server with this page's origin, spawn with token '0'
   like the player, and only wait when the game server asks for a captcha (no tokens). */
class LMBotsWorkerSocket {
    declare readyState: number;
    declare binaryType: string;
    declare onopen: ((ev: Record<string, unknown>) => void) | null;
    declare onmessage: ((ev: { data: ArrayBuffer }) => void) | null;
    declare onclose: ((ev: { code?: number }) => void) | null;
    declare _worker: Worker | null;
    declare _url: string | null;
    declare _unload: () => void;
    /** @param {string} src */
    constructor(src: string) {
        this.readyState = 0
        this.binaryType = 'arraybuffer'
        /** @type {((ev: Record<string, unknown>) => void) | null} */
        this.onopen = null
        /** @type {((ev: { data: ArrayBuffer }) => void) | null} */
        this.onmessage = null
        /** @type {((ev: { code?: number }) => void) | null} */
        this.onclose = null
        /** @type {Worker | null} */
        this._worker = null
        /** @type {string | null} */
        this._url = null
        var self = this
        this._unload = function () { self._end(false) }
        window.addEventListener('pagehide', this._unload)
        fetch(src).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status)
            return r.text()
        }).then(function (code) {
            if (self.readyState !== 0) return
            self._url = URL.createObjectURL(new Blob([code + '\n;LMBotCore.runWorker(self);\n'], { type: 'text/javascript' }))
            self.readyState = 1
            if (self.onopen) self.onopen({})
            self._status()
        }).catch(function (e) {
            console.warn('[LM] Browser bots cannot load:', e)
            self._end(false)
        })
    }
    /** @param {ArrayBuffer | string} data */
    send(data: ArrayBuffer | string) {
        if (this.readyState !== 1) return
        var op = typeof data === 'string' ? -1 : new Uint8Array(data)[0]
        if (!this._worker) {
            /* idle: only Start runs a worker; Stop answers like a bot server without a session */
            if (op === 1) return this._deliver(new Uint8Array([2]).buffer)
            if (op !== 0) return
            var self = this, w = this._worker = new Worker((this._url as string))
            w.onmessage = function (e) {
                if (self._worker !== w || !(e.data instanceof ArrayBuffer)) return
                /* message 2: the session ended and the worker closed its bots: the worker goes */
                if (new Uint8Array(e.data)[0] === 2) self._stopWorker(false)
                self._deliver(e.data)
                if (!self._worker && self.readyState === 1) self._status()
            }
            w.onerror = function (e) {
                if (e && e.preventDefault) e.preventDefault()
                console.warn('[LM] Browser bots stopped:', e && e.message)
                if (self._worker === w) self._end(false)
            }
        }
        this._worker.postMessage(data)
    }
    close() { this._end(true) }
    /** @param {ArrayBuffer} buffer */
    _deliver(buffer: ArrayBuffer) {
        if (this.readyState === 1 && this.onmessage) this.onmessage({ data: buffer })
    }
    /* idle: no bot connected or spawned (a bot server sends this every second) */
    _status() { this._deliver(new Uint8Array([4, 0, 0]).buffer) }
    /* polite: the worker first closes its bots' game connections, then it is terminated */
    /** @param {boolean} [polite] */
    _stopWorker(polite?: boolean) {
        var w = this._worker
        this._worker = null
        if (!w) return
        w.onmessage = w.onerror = null
        if (!polite) return w.terminate()
        try { w.postMessage('close') } catch (e) { }
        setTimeout(function () { ((w as Worker)).terminate() }, 300)
    }
    /** @param {boolean} [polite] */
    _end(polite?: boolean) {
        if (this.readyState === 3) return
        this.readyState = 3
        window.removeEventListener('pagehide', this._unload)
        this._stopWorker(polite)
        if (this._url) { var url = this._url; this._url = null; setTimeout(function () { URL.revokeObjectURL(url) }, 1000) }
        var self = this
        setTimeout(function () { if (self.onclose) self.onclose({ code: 1000 }) }, 0)
    }
}
window.LMBotsWorkerSocket = LMBotsWorkerSocket
/* The connection to the bots: the browser worker or a bot server. There is no Connect button:
   Start and Fill lobby call ensure(), which connects when needed and runs their action again
   once the connection is open (pending). Stop while connecting cancels it (cancel()). */
type LmConnectionBots = {
  ws: LMBotsWorkerSocket | null,
  pending: 'start' | 'fill' | null,
  opened: boolean,
  live?: boolean,
  stopping(): boolean,
  runAction(action: 'start' | 'fill' | null): void,
  connect(): void,
  ensure(action: 'start' | 'fill'): boolean,
  cancel(): boolean,
  send(buffer: ArrayBuffer | string): void,
  setStatus(key: string, color: string): void,
  sessionStatus(waiting: number, refused: number): void,
  buttons(busy: boolean): void,
  onopen(ev?: Record<string, unknown>): void,
  onmessage(message: { data: ArrayBuffer }): void,
  onclose(event: { code?: number }): void
};
interface Window {
    LMBotsWorkerSocket: typeof LMBotsWorkerSocket;
    connectionBots: LmConnectionBots;
    _lmBotsResume: { timer: number | null } | null;
    videoSkinPlayer: Record<string, HTMLVideoElement | undefined>;
    videoSkinSweeper: number | null;
}

/** @type {LmConnectionBots} */
window.connectionBots = {
    ws: null,
    /* the action waiting for the connection: 'start' (Start bots), 'fill' (Fill lobby) or null */
    pending: null,
    /* the current socket has opened (a close before that is a failed connection) */
    opened: false,
    /* Stop was sent and its end (message 2) has not come yet: the bot core keeps the old session
       for about 2 s and drops a start sent meanwhile. 5 s at most, so a bot server that never
       answers cannot hold Start / Fill lobby back. */
    stopping() {
        var t = window.userBots.stopSentAt
        return !!t && Date.now() - t < 5000
    },
    /* run a Start / Fill lobby that waited for the connection or for the previous bots to stop */
    runAction(action: 'start' | 'fill' | null): void {
        var run = action === 'start' ? window._lmBotsStart : action === 'fill' ? window._lmBrFill : null
        if (typeof run === 'function') setTimeout(function () { run() }, 0)
    },
    connect() {
        /* A second click while the socket is still connecting opened a second socket,
           so onopen/onclose ran twice (false "Disconnected"). */
        var old = this.ws
        if (old && (old.readyState === WebSocket.CONNECTING || old.readyState === WebSocket.OPEN)) return
        if (old) {
            old.onopen = old.onmessage = old.onclose = null
            try { old.close() } catch (e) { }
        }
        this.opened = false
        /** @type {LMBotsWorkerSocket} */
        var ws: LMBotsWorkerSocket
        try {
            ws = new window.LMBotsWorkerSocket('https://www.legendmod.ml/LMexpress/bots/botcore.js?v=' + (window.OgVer || ''))
        } catch (e) {
            /* the browser cannot make the worker: a failed connection */
            this.ws = null
            this.onclose({})
            return
        }
        this.ws = ws
        var self = this
        /**
         * @template T
         * @param {(this: LmConnectionBots, e: T) => void} fn
         * @returns {(e: T) => void}
         */
        var current = function <T>(fn: (this: LmConnectionBots, e: T) => void): (e: T) => void {
            return function (e) { if (self.ws === ws) return fn.call(self, e) }
        }
        ws.binaryType = 'arraybuffer'
        ws.onopen = current(this.onopen)
        ws.onmessage = current(this.onmessage)
        ws.onclose = current(this.onclose)
        this.setStatus('game1.bots.connecting', '#FF9800')
    },
    /* true: the connection is open, do the action now. false: it is connecting (started here when
       needed) and onopen runs the action ('start' or 'fill') again; the last action asked wins. */
    ensure(action: 'start' | 'fill'): boolean {
        var open = this.ws
        if (open && open.readyState === WebSocket.OPEN) return true
        this.pending = action
        this.connect()
        return false
    },
    /* Stop while connecting: forget the waiting action and close the socket that is still
       connecting (quietly: no "closed" notice). An open connection stays open. */
    cancel() {
        this.pending = null
        var ws = this.ws
        if (!ws || ws.readyState !== WebSocket.CONNECTING) return false
        this.ws = null
        ws.onopen = ws.onmessage = ws.onclose = null
        try { ws.close() } catch (e) { }
        this.setStatus('game1.bots.disconnected', '#DA0A00')
        this.buttons(false)
        return true
    },
    send(buffer: ArrayBuffer | string): void {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(buffer)
    },
    setStatus(key: string, color: string): void {
        var el = document.getElementById('userStatus')
        if (!el) return
        this.live = false
        el.style.color = color
        _lmG1set(el, key)
    },
    /* Message 4 also carries the bots waiting for a captcha and the bots the game server refused
       (bot servers before that send only 3 bytes): then the status line says so instead of Connected. */
    sessionStatus(waiting: number, refused: number): void {
        var el = document.getElementById('userStatus')
        if (!el) return
        /** @param {string} key @param {string} en @param {number} n @returns {string} */
        var text = function (key: string, en: string, n: number): string { var s = lmT(key, [n]); return !s || s === key ? en.replace('{0}', String(n)) : s }
        var line = waiting ? text('pkg.bots.captchaWaiting', 'Waiting for a captcha: {0}', waiting)
            : refused ? text('pkg.bots.refusedCount', 'Refused by the game server: {0}', refused) : null
        if (!line) {
            if (this.live) this.setStatus('game1.bots.connected', '#00C02E')
            return
        }
        this.live = true
        if (el.removeAttribute) el.removeAttribute('data-i18n')
        el.style.color = '#FF9800'
        if (el.textContent !== line) el.textContent = line
    },
    /* Start or Stop: busy = Stop (connecting for a Start, bots starting or running), else Start */
    buttons(busy: boolean): void {
        var start = (document.getElementById('startBots') as HTMLButtonElement | null), stop = (document.getElementById('stopBots') as HTMLButtonElement | null)
        if (!start || !stop) return
        start.disabled = !!busy
        start.style.display = busy ? 'none' : 'inline'
        stop.disabled = !busy
        stop.style.display = busy ? 'inline' : 'none'
        _lmG1set(stop, 'game1.bots.stop')
    },
    onopen() {
        this.opened = true
        this.setStatus('game1.bots.connected', '#00C02E')
        /* Start / Fill lobby pressed while not connected: continue it now (one click). */
        var action = this.pending
        this.pending = null
        this.runAction(action)
    },
    onmessage(message: { data: ArrayBuffer }): void {
        const dataView = new DataView(message.data)
        switch (dataView.getUint8(0)) {
            case 0:
                this.buttons(true)
                window.userBots.startedBots = true
                if (typeof window._lmBotsAiShow === 'function') window._lmBotsAiShow()
                /* The player may have spawned or died since Start; the server only knew the state at Start. */
                this.send(new Uint8Array([5, window.userBots.isAlive ? 1 : 0]).buffer)
                break
            case 1:
                (document.getElementById('stopBots') as HTMLButtonElement).disabled = true;
                _lmG1set(document.getElementById('stopBots'), 'game1.bots.stopping')
                break
            case 2: {
                /* the previous bots have stopped: a Start / Fill lobby pressed meanwhile runs now */
                var next = window.userBots.stopSentAt ? this.pending : null
                window.userBots.stopSentAt = 0
                if (next) this.pending = null;
                (document.getElementById('botsAI') as HTMLElement).style.color = '#DA0A00';
                (document.getElementById('botsAI') as HTMLElement).innerText = lmT('game1.bots.disabled');
                this.buttons(false)
                window.userBots.startedBots = false
                window.userBots.startSent = false
                window.userBots.spawned = 0
                window.bots.ai = false
                if (typeof window._lmBotsAiShow === 'function') window._lmBotsAiShow()
                if (typeof window._brResetFill === 'function') window._brResetFill()
                if (typeof window._brUpdateSection === 'function') window._brUpdateSection()
                if (next) this.runAction(next)
                /* the session stopped by a server change has ended: the bots may follow now (not when
                   a Start / Fill lobby pressed meanwhile just ran: that one replaces the follow) */
                else if (typeof window._lmBotsTryResume === 'function') window._lmBotsTryResume()
                break
            }
            case 3:
                toastr.info(lmT('game1.bots.captchaIp'))
                break
            case 4:
                window.userBots.spawned = dataView.getUint8(2)
                $('#botCount').html(`${dataView.getUint8(1)}/${dataView.getUint8(2)}/${window.userBots.sessionAmount || window.bots.amount}`)
                this.sessionStatus(dataView.byteLength > 3 ? dataView.getUint8(3) : 0, dataView.byteLength > 4 ? dataView.getUint8(4) : 0)
                /* our bots in the Battle Royale lobby count */
                if (typeof window._brUpdateSection === 'function') window._brUpdateSection()
                break
            case 9:
                // Bot positions from server (absolute world coords) — receive gracefully
                break
            case 10:
                toastr.info('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game1.bots.closing'));
                break
            case 12:
                /* The game server asks the bots for a captcha: they take no tokens, they wait and
                   try again with '0' (after 5 minutes without a new captcha request). */
                toastr.warning('<b>[' + Premadeletter123 + ']:</b> ' + _lmTH('game1.bots.captchaNeeded', 'The game server asks the bots for a captcha.') + ' ' + _lmTH('game1.bots.captchaWait', 'The bots wait and try again in a few minutes.'))
                break
            case 13:
                /* The bot server cannot join this game server (not an agar.io arena). */
                toastr.info('<b>[' + Premadeletter123 + ']:</b> ' + _lmTH('game1.bots.agarOnly', 'The bots work on agar.io servers only.'))
                break
            case 14: {
                /* The game server refused every bot (each lost 6 connections in a row before it could
                   spawn): the session ends (1 and 2 follow). u16: the last close code. */
                var code = message.data.byteLength >= 3 ? dataView.getUint16(1, true) : 0
                toastr.warning('<b>[' + Premadeletter123 + ']:</b> ' + _lmTH('pkg.bots.refused', 'The game server refused the bots’ connections. The bots stopped.') + (code ? ' (' + code + ')' : ''))
                break
            }
        }
    },
    onclose(event: { code?: number }): void {
        var failed = !this.opened
        var action = this.pending
        this.pending = null
        window.userBots.stopSentAt = 0
        this.setStatus('game1.bots.disconnected', '#DA0A00');
        (document.getElementById('botsAI') as HTMLElement).style.color = '#DA0A00';
        (document.getElementById('botsAI') as HTMLElement).innerText = lmT('game1.bots.disabled');
        this.buttons(false)
        window.userBots.startedBots = false
        window.userBots.startSent = false
        window.userBots.spawned = 0
        window.bots.ai = false
        if (typeof window._lmBotsAiShow === 'function') window._lmBotsAiShow()
        // Clean up Battle Royale fill state on bot server disconnect
        if (typeof window._brStopFilling === 'function') window._brStopFilling()
        if (typeof window._brUpdateSection === 'function') window._brUpdateSection()
        /* never opened: the browser bots' code did not load */
        if (failed) toastr.warning('<b>[' + Premadeletter123 + ']:</b> ' + _lmTH('pkg.bots.workerFailed', 'The bots could not start in this browser. Reload the page and try again.'))
        else toastr.warning("<b>[" + Premadeletter123 + "]:</b> " + lmT('game1.bots.wsClosed'))
    }
}
/* Stop the bot session, also while it is still starting (Start sent, no bot spawned yet)
   or still connecting for a Start / Fill lobby (cancelled).
   serverChange (LM.connect, a new game server: mode or region switch, reconnect after a drop, a
   version change, a party): bots started with Start (also still starting or connecting; not a
   Battle Royale fill) are remembered and start again on the new server once it is ready
   (_lmBotsTryResume). Any other stop (the Stop button) forgets them. */
/** @param {boolean} [serverChange] */
window._lmBotsStop = function (serverChange?: boolean) {
    var ub = window.userBots, cb = window.connectionBots
    if (serverChange) {
        if ((ub.startedBots || ub.startSent || cb.pending === 'start') && !window._brFilling) {
            window._lmBotsForget()
            /** @type {{ timer: number | null }} */
            var p: { timer: number | null } = window._lmBotsResume = { timer: null }
            /* the new server is not ready in 30 s (no server found, no map border): say why they stopped */
            p.timer = setTimeout(function () { if (window._lmBotsResume === p) window._lmBotsCannotFollow() }, 30000)
        }
        /* the new server is not an agar.io arena: the bots cannot join it */
        if (window._lmBotsResume && window.legendmod && !window.legendmod.integrity) window._lmBotsCannotFollow()
    } else window._lmBotsForget()
    window.connectionBots.cancel()
    if ((window.userBots.startedBots || window.userBots.startSent) && window.connectionBots.ws && window.connectionBots.ws.readyState === WebSocket.OPEN) {
        window.connectionBots.send(new Uint8Array([1]).buffer)
        /* the bots stop about 2 s later (message 2): a Start / Fill lobby meanwhile waits for it */
        window.userBots.stopSentAt = Date.now()
    }
    window.userBots.startSent = false
    /* the bots leave: they are not counted in this server's lobby any more */
    window.userBots.spawned = 0
    if (typeof window._brUpdateSection === 'function') window._brUpdateSection()
}
/* Bots waiting to follow the player to the new game server ({ timer }), else null */
/** @type {{ timer: number | null } | null} */
window._lmBotsResume = null
/* Bots AI (the "Bots AI" line of the bots panel, a click or Enter / Space on it, and its hotkey):
   on, the bots play by themselves (eat food, flee bigger cells and viruses, split on smaller ones)
   instead of following the mouse; the bot core takes message 4 [4, on]. Only while bots run: a new
   session starts with it off. */
window._lmBotsAiShow = function () {
    var on = !!(window.bots && window.bots.ai), running = !!(window.userBots && window.userBots.startedBots)
    var el = document.getElementById('botsAI'), line = document.getElementById('aiTextBots')
    if (el) {
        el.style.color = on ? '#00C02E' : '#DA0A00'
        el.innerText = on ? _lmTH('pkg.bots.aiOn', 'Enabled') : lmT('game1.bots.disabled')
    }
    if (line) {
        line.style.opacity = running ? '' : '0.6'
        line.setAttribute('aria-pressed', on ? 'true' : 'false')
        line.setAttribute('aria-disabled', running ? 'false' : 'true')
        line.title = running ? _lmTH('pkg.bots.aiTip', 'Click to switch: on, the bots play by themselves; off, they follow your mouse')
            : _lmTH('pkg.bots.aiStartFirst', 'Start the bots to switch their AI')
    }
}
window._lmBotsAiToggle = function () {
    if (!window.userBots || !window.userBots.startedBots || !window.bots) return false
    window.bots.ai = !window.bots.ai
    window.connectionBots.send(new Uint8Array([4, window.bots.ai ? 1 : 0]).buffer)
    window._lmBotsAiShow()
    return true
}
/* Bots started with Start: 1 to 20; players + bots + 1 (the player himself) stay at most 180
   (200 - 20, so the game server is not overloaded: owner, 2026-11-28). Fill lobby has its own
   count, under the same server total. */
window._lmBotsMax = 20
window._lmBotsServerMax = 180
/** @param {number} n @returns {number} */
window._lmBotsClampAmount = function (n: number): number {
    n = Math.floor(Number(n))
    return Number.isFinite(n) ? Math.max(0, Math.min(window._lmBotsMax, n)) : window._lmBotsMax
}
window._lmBotsForget = function () {
    var p = window._lmBotsResume
    window._lmBotsResume = null
    if (p && p.timer) clearTimeout(p.timer)
}
window._lmBotsCannotFollow = function () {
    window._lmBotsForget()
    toastr.warning('<b>[' + Premadeletter123 + ']:</b> ' + _lmTH('pkg.bots.serverChanged', 'The bots stopped because the game server changed.'))
}
/* Run by the new server's map border (its handshake is done, the game is ready) and by the end of
   the old session (message 2): Start again once both happened. true when it started. */
window._lmBotsTryResume = function () {
    var lm = window.legendmod, ub = window.userBots, cb = window.connectionBots
    if (!window._lmBotsResume || !lm) return false
    /* the old session is still ending, or a Start / Fill lobby is already on its way */
    if (ub.startedBots || ub.startSent || cb.pending) return false
    if (!lm.ws || !lm.integrity || !(ub.offsetFixed && ub.offsetSeq === (lm._connectSeq || 0))) return false
    window._lmBotsForget()
    if (typeof window._lmBotsStart === 'function') window._lmBotsStart()
    return true
}
window.gameBots = {
    url: '',
    protocolVersion: 0,
    clientVersion: 0
}
window.userBots = {
    startedBots: false,
    isAlive: false,
    mouseX: 0,
    mouseY: 0,
    offsetX: 0,
    offsetY: 0,
    scaleX: 1,
    scaleY: 1,
    macroFeedInterval: null
}
window.bots = {
    nameLM: 'Legendmod|ml',
    amount: 0,
    ai: false,
    remoteIP: 'ws://localhost:1337'
}

/* nick -> effect; no prototype, so nicks such as "map", "length" or "__proto__" are plain keys */
SpecialEffectPlayers = Object.create(null);

var Socket3;
window.socket3Opened = false;
window.socket3NumberTries = 0;
var customLMID = Math.floor(Math.random() * 100000);


/* Video skins (.mp4 .webm .ogv as a custom skin): one <video> element per URL, shared by every
 * nick that uses that URL. The renderer calls checkVideos(url, nick) for each video cell it draws;
 * everything else runs on one 500 ms tick that exists only while a video element does:
 *  - sound: one volume per element, decided once per tick from all the nicks sharing it (each
 *    URL + nick had its own timer and they fought over element.volume; a nick that left the
 *    top 5 muted the video of the one still playing it),
 *  - a video not drawn for 3 s is paused (the next draw resumes it) and after 60 s it is freed
 *    together with all its state (the timers of a freed video used to run on for the session).
 * play() is called only for a paused element that has data to play (readyState >= 3), with at
 * most one call in flight per URL; a rejected play() (no click yet, interrupted by a pause) is
 * retried after a backoff, sooner when the media becomes ready or on a click, key or touch.
 * It used to be called for every video cell in every frame until currentTime moved. */
type LmVideoFrameClock = {
  source: string,
  video: HTMLVideoElement,
  id: number | null,
  epoch: number,
  serial: number,
  presented: boolean,
  failed: boolean,
  reset: () => void,
  resume: () => void
};

type LmVideoSkinState = {
  video: HTMLVideoElement | null,
  nicks: Map<string, number>,
  ext: Map<string, number>,
  lastDraw: number,
  pending: boolean,
  fails: number,
  retryAt: number,
  frameClock?: LmVideoFrameClock | null
};

type LmVideoSkinOwn = {
  nick: string,
  skinURL: string,
  unit: Spect | null,
  slot: number,
  others: string[],
  otherUrls: string[]
};

type LmVideoSkinCtx = {
  settings: { music2: boolean, proportional: boolean, level: number },
  own: LmVideoSkinOwn,
  mix: (v: number) => number,
  top5: Map<string, number>,
  visible: (nick: string) => boolean
};

type LmVideoSkinEnv = {
  now: () => number,
  createVideo: (url: string, onReady: () => void) => HTMLVideoElement,
  onFree?: (url: string, v: HTMLVideoElement | null) => void,
  keep?: (url: string) => boolean,
  startTimer: (fn: () => void, ms: number) => number,
  clearTimer: (id: number) => void,
  top5: () => LmTop5Row[],
  cells: () => LmCell[],
  own: () => LmVideoSkinOwn,
  settings: () => { music2: boolean, proportional: boolean, level: number },
  mixVol: (v: number) => number
};
/** @param {LmVideoSkinEnv} env */
function lmVideoSkinRegistry(env: LmVideoSkinEnv) {
    var PAUSE_IDLE = 3000, FREE_IDLE = 60000, TICK = 500, FADE = -1;
    /* url -> { video, nicks: Map(nick -> last draw), ext: Map(nick -> last draw), lastDraw, pending,
     * fails, retryAt } (a Map keyed by URL with the nicks inside: "url|nick" strings could collide).
     * MB-R05 / 7.2: who drew it. nicks: draws by an unknown caller (the old two-argument
     * checkVideos), told apart by nick as before. ext: draws of a cell that is no player of ours
     * (slot 0): another player's, also one with our nick (never guessed to be us by its name). Our
     * players' draws (slot 1..MAX_SLOT, lmMultiboxRingPlayer) go to slotUrl / slotAt: the URL each
     * of our players drew last and when (fixed slots, nothing per cell). Only the player you
     * control gets sound from them; another player of ours drawing a URL adds nothing (silent). */
    /** @type {Map<string, LmVideoSkinState>} */
    var urls = new Map<string, LmVideoSkinState>();
    /** @type {number | null} */
    var timer: number | null = null;
    var MAX_SLOT = 6; /* LM_MB_MAX_PLAYERS */
    /** @type {string[]} */
    var slotUrl: string[] = [];
    /** @type {number[]} */
    var slotAt: number[] = [];

    /** @param {unknown} n @returns {string} */
    function normNick(n: unknown): string {
        return String(n == null ? '' : n).replace(/\s{2,}/g, ' ');
    }
    /* playing = not paused and able to play on; currentTime > 0 is false at the start */
    /** @param {HTMLVideoElement | null | undefined} v @returns {boolean} */
    function isPlaying(v: HTMLVideoElement | null | undefined): boolean {
        return !!v && !v.paused && !v.ended && v.readyState >= 3;
    }
    /** @param {number} fails @returns {number} */
    function backoff(fails: number): number {
        return Math.min(8000, 250 * Math.pow(2, Math.max(0, fails - 1)));
    }
    /** @param {LmVideoSkinState} st @param {number} now @returns {boolean} */
    function shouldTryPlay(st: LmVideoSkinState, now: number): boolean {
        var v = st && st.video;
        return !!v && v.paused && v.readyState >= 3 && !st.pending && now >= st.retryAt;
    }
    /** @param {number} x @returns {number} */
    function clamp01(x: number): number {
        x = +x;
        return x > 0 ? (x < 1 ? x : 1) : 0;
    }
    /* the fade-out step of a player who is in the top 5 but out of view */
    /** @param {number} vol @returns {number} */
    function fadeStep(vol: number): number {
        if (vol >= 0.2) vol -= 0.1;
        if (vol >= 0.02) vol -= 0.02;
        else vol = 0;
        return vol;
    }
    /* what one nick wants for the video of this URL: a volume, FADE, or null (no say) */
    /** @param {string} nick @param {string} url @param {LmVideoSkinCtx} ctx @returns {number | null} */
    function nickVolume(nick: string, url: string, ctx: LmVideoSkinCtx): number | null {
        if (!nick) return null;
        var s = ctx.settings;
        if (nick == ctx.own.nick) {
            return ctx.own.skinURL == url ? clamp01(ctx.mix(s.level)) : 0;
        }
        /* MB-R05: another player of ours (P1 or a unit not controlled now): silent at once, so
         * two own videos never play together (as an "other" it played or faded for seconds) */
        if (ctx.own.others && ctx.own.others.indexOf(nick) >= 0) return 0;
        return otherVolume(nick, ctx);
    }
    /* what another player (a slot 0 draw, never ours) wants: the top 5 / in view rule, except for a
     * URL one of our players not controlled now is assigned (own.otherUrls: muted, also when
     * someone else draws it; the controlled player's own draw of it still decides, see tick) */
    /** @param {string} nick @param {string} url @param {LmVideoSkinCtx} ctx @returns {number | null} */
    function extVolume(nick: string, url: string, ctx: LmVideoSkinCtx): number | null {
        if (!nick) return null;
        if (ctx.own.otherUrls && ctx.own.otherUrls.indexOf(url) >= 0) return 0;
        return otherVolume(nick, ctx);
    }
    /** @param {string} nick @param {LmVideoSkinCtx} ctx @returns {number} */
    function otherVolume(nick: string, ctx: LmVideoSkinCtx): number {
        var s = ctx.settings;
        var mass = ctx.top5.get(normNick(nick));
        if (mass === undefined || !s.music2) return 0;
        if (!ctx.visible(nick)) return FADE;
        if (s.proportional && mass) {
            return clamp01(ctx.mix(mass >= 24000 ? s.level : s.level * Math.pow(mass / 2.4, 1 / 2) * 0.01));
        }
        return clamp01(ctx.mix(s.level));
    }
    /* one owner per element: the loudest nick decides; a fading one only while nobody is louder */
    /** @param {number} current @param {Array<number | null>} targets @returns {number} */
    function decideVolume(current: number, targets: Array<number | null>): number {
        var best = 0, fade = false;
        for (var i = 0; i < targets.length; i++) {
            var t = targets[i];
            if (t === FADE) fade = true;
            else if (t != null && t > best) best = t;
        }
        if (fade) {
            var f = fadeStep(current);
            if (f > best) best = f;
        }
        return clamp01(best);
    }
    /** @returns {LmVideoSkinCtx} */
    function context(): LmVideoSkinCtx {
        /** @type {Map<string, number>} */
        var top5 = new Map<string, number>(), list = env.top5() || [];
        for (var i = 0; i < list.length; i++) {
            var p = list[i];
            if (!p || !p.nick) continue;
            var k = normNick(p.nick), m = p.mass || 0, had = top5.get(k);
            if (had === undefined || m > had) top5.set(k, m);
        }
        /** @type {Set<string> | null} */
        var seen: Set<string> | null = null;
        var own = env.own() || ({} as LmVideoSkinOwn);
        return {
            settings: env.settings(),
            own: own,
            mix: env.mixVol,
            top5: top5,
            /* the nicks in view, collected once per tick and only when a sound needs it
             * (it scanned every cell for every call, per frame while a video was not playing) */
            visible: function (nick) {
                if (!seen) {
                    seen = new Set();
                    var cells = env.cells() || [];
                    /* own cells are not "in view" for another nick of that name, except the
                     * controlled unit's (MB-R05: spect.js marks every unit cell isPlayerCell). targetNick: the name
                     * packets set; nick is only filled where a name is laid out (empty with Hide names) */
                    var unit = own.unit || null;
                    for (var j = 0; j < cells.length; j++) {
                        var c = cells[j];
                        if (c && c.targetNick && (!c.isPlayerCell || (unit && c._lmOwner === unit))) seen.add(c.targetNick);
                    }
                }
                return seen.has(nick);
            }
        };
    }
    /** @param {HTMLVideoElement | null | undefined} v @param {number} vol */
    function setVolume(v: HTMLVideoElement | null | undefined, vol: number) {
        if (!v) return;
        if (v.volume !== vol) {
            try { v.volume = vol; } catch (e) { }
        }
    }
    /** @param {LmVideoSkinState} st */
    function stopFrameClock(st: LmVideoSkinState) {
        var c = st.frameClock;
        if (!c) return;
        st.frameClock = null;
        c.epoch++;
        if (c.id !== null) {
            try { c.video.cancelVideoFrameCallback(c.id); } catch (e) { }
            c.id = null;
        }
        c.video.removeEventListener('seeking', c.reset);
        c.video.removeEventListener('emptied', c.reset);
        c.video.removeEventListener('seeked', c.resume);
        c.video.removeEventListener('loadeddata', c.resume);
    }
    /** Lazily observe decoded frames for the native renderer; not a new playback owner.
     * @param {string} url @param {HTMLVideoElement} v @returns {LmVideoFrameClock | null} */
    function frameClock(url: string, v: HTMLVideoElement): LmVideoFrameClock | null {
        var st = urls.get(url);
        if (!st || st.video !== v || typeof v.requestVideoFrameCallback !== 'function') return null;
        var source = v.currentSrc || v.src || '';
        var c = st.frameClock;
        if (c && (c.video !== v || c.source !== source)) {
            stopFrameClock(st);
            c = null;
        }
        if (c) return c.failed ? null : c;
        var owner = st;
        /** @type {LmVideoFrameClock} */
        var clock: LmVideoFrameClock = {
            source: source, video: v, id: null, epoch: 0, serial: 0,
            presented: false, failed: false, reset: reset, resume: schedule
        };
        owner.frameClock = clock;
        function current() {
            return urls.get(url) === owner && owner.video === v &&
                owner.frameClock === clock && clock.source === (v.currentSrc || v.src || '');
        }
        function schedule() {
            if (!current() || clock.failed || clock.id !== null || v.seeking) return;
            var epoch = clock.epoch;
            try {
                clock.id = v.requestVideoFrameCallback(function () {
                    if (!current() || clock.epoch !== epoch) return;
                    clock.id = null;
                    if (!v.seeking) {
                        clock.serial++;
                        clock.presented = true;
                    }
                    schedule();
                });
            } catch (e) { clock.failed = true; clock.id = null; }
        }
        function reset() {
            if (!current()) return;
            clock.epoch++;
            clock.serial++;
            clock.presented = false;
            if (clock.id !== null) {
                try { v.cancelVideoFrameCallback(clock.id); } catch (e) { }
                clock.id = null;
            }
        }
        v.addEventListener('seeking', reset);
        v.addEventListener('emptied', reset);
        v.addEventListener('seeked', schedule);
        v.addEventListener('loadeddata', schedule);
        schedule();
        return clock.failed ? null : clock;
    }
    /** @param {string} url @param {LmVideoSkinState} st */
    function free(url: string, st: LmVideoSkinState) {
        stopFrameClock(st);
        var v = st.video;
        if (v) {
            try { v.pause(); } catch (e) { }
            try { v.removeAttribute('src'); v.load(); } catch (e) { }
        }
        urls.delete(url);
        if (env.onFree) env.onFree(url, v);
    }
    function stop() {
        if (timer != null) env.clearTimer(timer);
        timer = null;
    }
    function tick() {
        var now = env.now();
        /** @type {LmVideoSkinCtx | null} */
        var ctx: LmVideoSkinCtx | null = null;
        urls.forEach(function (st, url) {
            var idle = now - st.lastDraw;
            /* env.keep: the video skin of one of our players stays (only paused while not drawn) */
            if (idle > FREE_IDLE && !(env.keep && env.keep(url))) { free(url, st); return; }
            /* !paused, not "playing": a video stalled while buffering was never paused */
            if (idle > PAUSE_IDLE && st.video && !st.video.paused) {
                try { st.video.pause(); } catch (e) { }
            }
            if (!ctx) {
                try { ctx = context(); } catch (e) { return; }
            }
            var curCtx = (ctx as LmVideoSkinCtx);
            /** @type {Array<number | null>} */
            var targets: Array<number | null> = [];
            st.nicks.forEach(function (drawn, nick) {
                var t = nickVolume(nick, url, curCtx);
                /* a player who left the top 5 has no say any more (own nick stays) */
                if (t === 0 && nick != curCtx.own.nick && !curCtx.top5.has(normNick(nick))) st.nicks.delete(nick);
                targets.push(t);
            });
            st.ext.forEach(function (drawn, nick) {
                var t = extVolume(nick, url, curCtx);
                if (t === 0 && !curCtx.top5.has(normNick(nick))) st.ext.delete(nick);
                targets.push(t);
            });
            /* the controlled player (own.slot) drew this URL last, lately (a URL it no longer draws,
             * the spawn skin after a profile change, is silent at the next tick) and it is its skin
             * now (own.skinURL: a slot reopened for another unit does not inherit the old one's) */
            var cs = curCtx.own.slot;
            if (cs > 0 && slotUrl[cs] === url && now - slotAt[cs] <= PAUSE_IDLE && curCtx.own.skinURL === url) {
                targets.push(clamp01(curCtx.mix(curCtx.settings.level)));
            }
            setVolume(st.video, decideVolume(st.video ? +st.video.volume || 0 : 0, targets));
        });
        if (!urls.size) stop();
    }
    /** @param {LmVideoSkinState} st */
    function play(st: LmVideoSkinState) {
        var p: Promise<void> | null = null;
        st.pending = true;
        function ok() {
            st.pending = false;
            st.fails = 0;
            st.retryAt = 0;
        }
        function fail() {
            st.pending = false;
            st.fails++;
            st.retryAt = env.now() + backoff(st.fails);
        }
        try { p = ((st.video as HTMLVideoElement)).play(); } catch (e) { fail(); return; }
        if (p && typeof p.then === 'function') p.then(ok, fail);
        else ok();
    }
    /* per drawn video cell, per frame: cheap unless the element must be created or resumed.
     * slot: whose cell (lmMultiboxRingPlayer: 1..MAX_SLOT one of our players, 0 nobody's of ours);
     * undefined (an old caller): unknown, the nick decides as before */
    /** @param {string | null | undefined} url @param {string | null | undefined} [nick] @param {number} [slot] @returns {HTMLVideoElement | null} */
    function draw(url: string | null | undefined, nick?: string | null | undefined, slot?: number): HTMLVideoElement | null {
        if (!url) return null;
        var now = env.now(), st = urls.get(url);
        if (!st) {
            st = { video: null, nicks: new Map(), ext: new Map(), lastDraw: now, pending: false, fails: 0, retryAt: 0 };
            urls.set(url, st);
            st.video = env.createVideo(url, function () { ((st as LmVideoSkinState)).retryAt = 0; });
            if (timer == null) timer = env.startTimer(tick, TICK);
        }
        st.lastDraw = now;
        if (((slot as number)) >= 1 && ((slot as number)) <= MAX_SLOT) { slotUrl[(slot as number)] = url; slotAt[(slot as number)] = now; }
        else if (nick) (slot === 0 ? st.ext : st.nicks).set(nick, now);
        if (shouldTryPlay(st, now)) play(st);
        return st.video;
    }
    /* a click, key or touch may allow a play() the browser refused before */
    function kick() {
        urls.forEach(function (st) {
            if (st.fails) st.retryAt = 0;
        });
    }
    return {
        draw: draw,
        tick: tick,
        kick: kick,
        frameClock: frameClock,
        /** @param {string} url @returns {LmVideoSkinState | undefined} */
        state: function (url: string): LmVideoSkinState | undefined { return urls.get(url); },
        size: function () { return urls.size; },
        running: function () { return timer != null; },
        isPlaying: isPlaying,
        backoff: backoff,
        fadeStep: fadeStep,
        decideVolume: decideVolume,
        FADE: FADE
    };
}

/* MB-R05: whose video skin sound is "own" (once per tick): the player you control
 * (window.multiboxPlayerEnabled: that unit's sent nick, as its cells show it, and its profile's
 * skin; P1's nick and skin otherwise, or when that unit or its profile is gone), and the nicks of
 * our other players (P1 while a unit is controlled, the other units), which stay silent. P1 used
 * to own it always: the controlled unit's video was silent or played as an "other". */
/* MB-R05: whose video skin sound is "own" (once per tick): the player you control
 * (window.multiboxPlayerEnabled: a valid unit of ours, lmMbUnitValid; slot as
 * lmMultiboxRingPlayer numbers it), its sent nick and the skin it draws (ownKey); P1
 * otherwise, or when that unit is gone. A controlled unit without a profile owns it too (no skin):
 * P1 is not controlled, its video no fallback. others / otherUrls: the nicks and skins of our
 * other players (P1 while a unit is controlled, the other open units; not a removed one), which
 * stay silent. P1 used to own it always: the controlled unit's video was silent or played as an
 * "other". */
/** @returns {LmVideoSkinOwn} */
function lmVideoSkinOwn(): LmVideoSkinOwn {
    /* MB-R05 (7.1): the key a player's video skin is drawn under now, as the renderer gets it
     * (cell-model.js: customSkinKey of its live own cell, a profile skin guard without a skin draws
     * none). Without a live cell: its profile's skin under the cache key (checkSkinURL, then
     * _lmSkinCacheKey, as _lmActiveSkinKeys), else fallback (no profiles yet: P1's skinURL). P1's
     * ogarcopythelb.skinURL is its spawn skin until it dies: a profile change mid-life (MB-R06) or a
     * profile without a skin left the old video sounding. A special skin set by its nick (the
     * dancer) is what the cell draws, so it still counts. Once per sound tick, nothing kept. */
    /** @param {LmCell[] | null | undefined} cells @param {LmPlayerProfile | null | undefined} prof @param {string | undefined} fallback @returns {string} */
    function ownKey(cells: LmCell[] | null | undefined, prof: LmPlayerProfile | null | undefined, fallback: string | undefined): string {
        var app = window.application, i, c, k;
        try {
            if (app && typeof app.customSkinKey === 'function') {
                for (i = 0; cells && i < cells.length; i++) {
                    c = cells[i];
                    if (!c || c.removed) continue;
                    if (c._lmProfileSkin && !c.skin) return '';
                    return app.customSkinKey(c.targetNick, c.color, c.skin, false, true) || '';
                }
            }
            k = prof ? (prof.skinURL || '') : (fallback || '');
            if (k && app && typeof app.checkSkinURL === 'function') k = app.checkSkinURL(k) || '';
            if (k && app && typeof app._lmSkinCacheKey === 'function') k = app._lmSkinCacheKey(k);
            return k;
        } catch (e) { return ''; }
    }
    var lm = window.legendmod, pr = typeof profiles !== 'undefined' && profiles ? profiles : null;
    var idx = typeof lmMbProfileIdx === 'function' ? lmMbProfileIdx : null;
    var p1Key = ownKey(lm && lm.playerCells, pr && idx && lm ? pr[idx(lm)] : null, ogarcopythelb.skinURL);
    /** @type {LmVideoSkinOwn} */
    var me: LmVideoSkinOwn = { nick: ogarcopythelb.nick, skinURL: p1Key, unit: null, slot: 1, others: [], otherUrls: [] };
    var u = +((window.multiboxPlayerEnabled as number)) || 0;
    var sp = u && typeof getActiveSpect === 'function' ? getActiveSpect(u) : null;
    if (sp && (sp.player !== true || sp._lmRemoved || (typeof lmMbUnitValid === 'function' && !lmMbUnitValid(sp)))) sp = null;
    if (sp) {
        var prof = pr && idx ? pr[idx(sp)] : null;
        if (me.nick) me.others.push(me.nick);
        if (p1Key) me.otherUrls.push(p1Key);
        me.nick = sp.nick != null ? sp.nick : (prof ? prof.nick : '');
        me.skinURL = ownKey(typeof sp.getOwnPlayerCells === 'function' ? sp.getOwnPlayerCells() : null, prof, '');
        me.unit = sp;
        me.slot = sp.slotId >= 2 ? sp.slotId : 2;
    }
    var list = window.spects;
    if (list) {
        for (var i = 0; i < list.length; i++) {
            var s = list[i];
            /* units only (Full Map tiles and the in-game spectator are player false) */
            /* a unit no longer valid (a closed or replaced player) is not one of ours, as for the
             * controlled unit above (MB-R05 7.1) */
            if (!s || s === me.unit || s.player !== true || s._lmRemoved || (typeof lmMbUnitValid === 'function' && !lmMbUnitValid(s))) continue;
            if (s.nick) me.others.push(s.nick);
            var k = ownKey(typeof s.getOwnPlayerCells === 'function' ? s.getOwnPlayerCells() : null, pr && idx ? pr[idx(s)] : null, '');
            if (k) me.otherUrls.push(k);
        }
    }
    return me;
}

/** @type {Record<string, HTMLVideoElement | undefined>} */
window.videoSkinPlayer = {};
/* the video skins tick (sound, pause, free); null while there is no video element */
/** @type {number | null} */
window.videoSkinSweeper = null;
var _lmVideoSkins = lmVideoSkinRegistry({
    now: function () { return Date.now(); },
    createVideo: function (url: string, onReady: () => void) {
        var v = window.videoSkinPlayer[url];
        if (!(v && v.tagName === 'VIDEO')) {
            console.log("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " Video skins activated");
            v = document.createElement("video");
            v.crossOrigin = 'anonymous';
            v.src = url;
            v.volume = 0;
            v.loop = true;
            window.videoSkinPlayer[url] = v;
        }
        try { v.addEventListener('canplay', onReady); } catch (e) { }
        return v;
    },
    onFree: function (url: string) { delete window.videoSkinPlayer[url]; },
    keep: function (url: string) {
        var app = window.application;
        return !!(app && app._lmActiveSkinKeys && app._lmActiveSkinKeys().indexOf(url) >= 0);
    },
    startTimer: function (fn: () => void, ms: number) {
        return (window.videoSkinSweeper = setInterval(fn, ms));
    },
    clearTimer: function (id: number) { clearInterval(id); window.videoSkinSweeper = null; },
    top5: function () { return application.top5; },
    cells: function () { return legendmod.cells; },
    own: lmVideoSkinOwn,
    settings: function () {
        return {
            music2: defaultmapsettings.videoSkinsMusic2 == true,
            proportional: !!defaultmapsettings.videoOthersSkinSoundLevelproportion,
            level: defaultmapsettings.videoSkinSoundLevel
        };
    },
    mixVol: function (v: number) { return _lmVideoVol(v); }
});
['pointerdown', 'keydown', 'touchstart'].forEach(function (type) {
    try { window.addEventListener(type, function () { _lmVideoSkins.kick(); }, { capture: true, passive: true }); } catch (e) { }
});

/* a: the video URL, b: the cell's nick, slot (optional): whose cell, lmMultiboxRingPlayer (1..6 one
 * of our players, 0 another player's); without it (an old caller) the nick decides */
/** @param {string} a @param {string} b @param {number} [slot] @returns {boolean} */
function checkVideos(a: string, b: string, slot?: number): boolean {
    _lmVideoSkins.draw(a, b, slot);
    return true;
}

/* Settings > Sounds: a volume setting is a number 0..1; anything else counts as 1 (unchanged). The one
 * owner of this normalization: the notification mixer's vol (modules/notifications.js) is this function */
/** @param {unknown} v @returns {number} */
function _lmVol01(v: unknown): number {
    var n = typeof v === 'number' ? v : (typeof v === 'string' && v !== '' ? Number(v) : NaN);
    if (!Number.isFinite(n)) return 1;
    return n < 0 ? 0 : n > 1 ? 1 : n;
}
/* the volume of one of the mod's sounds: its own volume (volChat, volCommands, volGameplay; none for
 * other sounds, e.g. scripts' application.playSound) times the master volume; all 1 = unchanged */
/** @param {string} key @returns {number} */
function lmSoundVolume(key: string): number {
    var s = ((window.defaultmapsettings || {}) as unknown as Record<string, unknown>);
    return _lmVol01(key ? s[key] : 1) * _lmVol01(s.volMaster);
}
/* video skin volume: their own "Video skin sound level" (Settings > Skins) times the master volume,
 * through the sound mixer (ogario/modules/notifications.js) when it is loaded: lowered for a moment
 * by a chat sound when "audioDucking" is on (off by default) */
/** @param {unknown} v @returns {number} */
function _lmVideoVol(v: unknown): number {
    var m = window.LMNotifications;
    if (m && typeof m.videoVolume === 'function') return m.videoVolume(v);
    var b = Number(v);
    if (!Number.isFinite(b)) b = 0;
    var r = b * _lmVol01((window.defaultmapsettings || {}).volMaster);
    return r < 0 ? 0 : r > 1 ? 1 : r;
}

/** @param {string} b @param {unknown} [a] @returns {boolean} */
function checkIfPlayerIsInView(b: string, a?: unknown): boolean {
    for (var i = 0; i < legendmod.cells.length; i++) {
        if (b != "" && legendmod.cells[i].targetNick == b && !legendmod.cells[i].isPlayerCell && (!a || (a && legendmod.cells[i].spectator))) {
            return true
        }
    }
    return false
}

/** @param {Video} o */
function checkVideos3(o: Video) {
    /* compare with the address the skin is saved and played with: a link typed without https://
     * never equalled the video's src, so the warning was skipped */
    var own = String($("#skin").val() || '');
    try { own = new URL(application.checkSkinURL(own)).href; } catch (e) { }
    /* the skin preview and the profile box both check the same video: warn once per skin link */
    var state = (checkVideos3 as typeof checkVideos3 & { _warned?: string | null });
    if (state._warned !== own) state._warned = null;
    var vo = (o as unknown as HTMLVideoElement);
    if (vo.readyState > 0 && vo.src === own && state._warned !== own) {

        const minutes = parseInt(((vo.duration / 60) as unknown as string), 10);
        const seconds = vo.duration % 60;
        if (vo.videoWidth > 1080 || minutes > 4) {
            state._warned = own;
            toastr.error("<b>[" + Premadeletter123 + "]:</b> " + lmT('game1.video.tooLong'));

            //toastr.warning("<b>[" + Premadeletter123 + "]:</b> " + Premadeletter124);
        }

    }
}

window.agarversion = "v15/10935/";
window.getLatestID = "10935";

window.getLatestconfigVersion = window.localStorage.getItem('EnvConfig.configVersion');
window.getLatestID = window.localStorage.getItem("getLatestID");

if (window.getLatestID != null && window.getLatestconfigVersion != null && window.getLatestID != undefined && window.getLatestconfigVersion != undefined) {
    window.agarversion = "v" + window.getLatestconfigVersion + "/" + window.getLatestID + "/";
}

/* Auto-detect latest config version from agar.io bouncer on startup.
 * This replicates the official client's getLatestConfigurationId() so the mod
 * always uses the newest config even before login. */
(function _lmFetchLatestConfigId() {
    try {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', 'https://webbouncer-live-v8-0.agario.miniclippt.com/getLatestID');
        xhr.setRequestHeader('x-config-group', '15');
        xhr.setRequestHeader('x-support-proto-version', '15.0.3');
        xhr.timeout = 5000;
        xhr.addEventListener('load', function () {
            var configId = (xhr.responseText || '').split('\n')[0].trim();
            if (configId && /^\d+$/.test(configId) && configId !== window.getLatestID) {
                console.log('%c[CONFIG]%c Updated config: ' + window.getLatestID + ' -> ' + configId,
                    'color:#4CAF50;font-weight:bold', 'color:inherit');
                window.getLatestID = configId;
                window.agarversion = 'v15/' + configId + '/';
                window.localStorage.setItem('getLatestID', configId);
                window.localStorage.setItem('EnvConfig.configVersion', '15');
            }
        });
        xhr.addEventListener('error', function () {
            console.log('[CONFIG] Bouncer unreachable, using cached/default config: ' + window.getLatestID);
        });
        xhr.send();
    } catch (e) {
        console.log('[CONFIG] Auto-detect failed:', ((e as Error)).message);
    }
})();

function pauseVideos() {
    setTimeout(function () {
        Object.getOwnPropertyNames(window.videoSkinPlayer).forEach(function (element) {
            /* !paused: "playing" was false for a video still buffering, which then went on */
            var v = window.videoSkinPlayer[element];
            if (v && !v.paused) {
                v.pause();
            }
            //console.log(element);
        });
    }, 1000);
}

//functions for mods

/* Compatibility hook: called on every spawn (app-menu.js); mods/userscripts may replace it. */
function LegendModSpawn() { };

function LegendModDeath() {
    localStorage.setItem("totalPlayerMass", legendmod.totalPlayerMass);
}
//window.Bufferdata;
//window.generatedClientKey;
//window.generatedProtocolKey

//window.disableIntegrity=false;
window.lastejected = false;

/* Compatibility hook: fallback when engine/autoplay.js (which defines the real calcTarget) is not loaded. */
if (typeof window.calcTarget !== 'function') window.calcTarget = function calcTarget() { };

/* CellTimerTrigger is defined in anti.js — removed empty stub */

//function historystate(){};

/*
 * ─── CENTRAL GAMECONFIGURATION ACCESSOR ───
 *
 * getAgarConfigSection(name) returns the named section
 * from whichever GameConfiguration source is available,
 * or null if not loaded yet.
 *
 * Sources (checked in order):
 *   1. window.GameConfiguration.gameConfig[name]
 *   2. window.LMAgarGameConfiguration.gameConfig[name]
 *   3. window.LMGameConfiguration.gameConfig[name]
 */
/** @param {string} name @returns {unknown} */
window.getAgarConfigSection = function (name: string): unknown {
    var sources = [
        window.GameConfiguration,
        window.LMAgarGameConfiguration,
        window.LMGameConfiguration
    ];
    for (var i = 0; i < sources.length; i++) {
        if (
            sources[i] &&
            sources[i].gameConfig &&
            sources[i].gameConfig[name] != null
        ) {
            return sources[i].gameConfig[name];
        }
    }
    return null;
};

/*
 * getAgarXpEntry(level) → { level, xpToNextLevel, levelUpBonusId }
 *
 * Uses "Gameplay - XP to Level" from GameConfiguration.
 * Returns null if config not loaded or level not found.
 *
 * Matches the official agario.js XPModel.getMaxXpForLevel()
 * semantics: if level >= list length, returns the last entry.
 */
/** @param {number | string} level @returns {Record<string, unknown> | null} */
window.getAgarXpEntry = function (level: number | string): Record<string, unknown> | null {
    var xpList = window.getAgarConfigSection(
        'Gameplay - XP to Level'
    );
    if (!Array.isArray(xpList) || !xpList.length) {
        return null;
    }

    var lvl = Number(level) || 1;

    /* If level exceeds the table, cap to the last entry
     * (same behaviour as official XPModel.getMaxXpForLevel). */
    if (lvl >= xpList.length) {
        return xpList[xpList.length - 1] || null;
    }

    for (var k = 0; k < xpList.length; k++) {
        if (
            xpList[k] &&
            Number(xpList[k].level) === lvl
        ) {
            return xpList[k];
        }
    }

    return null;
};


/*
 * ═════════════════════════════════════════════════════════════════════════════
 * AGAR.IO GAMECONFIGURATION ECONOMY INDEX
 * ═════════════════════════════════════════════════════════════════════════════
 *
 * One authoritative lookup layer for:
 *
 *   - boosts
 *   - soft purchases
 *   - potions
 *   - timed-event prices
 *   - XP rewards
 *   - bundles
 *   - quest visuals
 *
 * IMPORTANT:
 *
 * This DOES NOT purchase anything.
 *
 * All actual soft purchases still go through:
 *
 *      window.softPurchase(purchaseId, context)
 *
 * This block only answers:
 *
 *      "what is the exact configured purchaseId?"
 *      "what currency does it use?"
 *      "what is the current configured price?"
 *      "what reward bundle belongs to this bonus?"
 *      "what boost multiplier/duration belongs to this product?"
 *
 * This prevents duplicate hardcoded catalogues throughout LM.
 */

window._agarConfigIndex = null;


/*
 * Rebuild all economy indexes from the currently loaded
 * authoritative GameConfiguration.
 */
window._lmCore_agar_actions = true;
