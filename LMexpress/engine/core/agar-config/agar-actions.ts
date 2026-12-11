/* Native migration hunk; not a separately loaded runtime script. */
/* agar-actions.js — Potions, challenges, skin purchase/upload actions, boosts, window.buffers and the bots.
 * Extracted from LMexpress/engine/ogario.v4.js (L9016-L11764); the native protobuf / ping code, the XP
 * panel and the video skins moved to world/native-proto.js, app/xp-panel.js and app/video-skins.js (#80 G9).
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

/** @param {number} [_slot] @returns {boolean | void} */
function userLeaguesInfoRequest(_slot?: number): boolean | void {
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
    /* application.openPotion records the request (slot and intent) once it is sent (#146 LM-ECON-01 / RA-17-02) */
    if (window.application && typeof window.application.openPotion === 'function') {
        return window.application.openPotion(slot, isUserAction);
    }
    if (typeof window.lmAccountReady === 'function' && !window.lmAccountReady()) return false;
    if (!window.core || typeof window.core.proxyMobileData !== 'function') return false;
    var n = parseInt(String(slot), 10);
    if (!Number.isInteger(n) || n < 1 || n > 3) return false;
    var now = Date.now();
    var lm = window.legendmod;
    var curSock = lm ? lm.socket : null;
    if (!curSock) return false;
    var curSeq = lm ? (lm._connectSeq || 0) : 0;
    var curEpoch = lm ? (lm._lmAccountResponseEpoch || 0) : 0;
    var curOwner = lm && typeof lm._lmAccountResponseContext === 'function' ? lm._lmAccountResponseContext() : null;
    var q = ((window._lmPotionOpens || []) as LmPotionOpenEntry[]).filter(function (o) {
        return o && (o.sock === undefined || (o.sock === curSock && (o.seq || 0) === curSeq));
    });
    if (q.some(function (o) {
        return (o.ownerCurrent && !o.ownerCurrent()) || (o.epoch !== undefined && o.epoch !== curEpoch) || (now - o.at < 0) || (now - o.at >= 15000);
    })) return false;
    if (q.length >= 3 || q.some(function (o) { return o.slot === n; })) return false;
    var entry: LmPotionOpenEntry = { slot: n, at: now, user: isUserAction !== false, sock: curSock, seq: curSeq, epoch: curEpoch, ownerCurrent: curOwner };
    q.push(entry);
    window._lmPotionOpens = q;
    var bytes = [8, 1, 18, 7, 8, 124, 226, 7, 2, 8, n];
    var sent = window.core.proxyMobileData(bytes) === true;
    if (!sent) {
        var curQ = window._lmPotionOpens;
        if (Array.isArray(curQ)) {
            var idx = curQ.indexOf(entry);
            if (idx >= 0) curQ.splice(idx, 1);
        }
    }
    return sent;
}

/** @param {number | string} slot @returns {boolean | void} */
window.brewPotion = function (slot: number | string): boolean | void {
    if (window.application && typeof window.application.brewPotion === 'function') {
        return window.application.brewPotion(slot);
    }
    // Fallback: raw bytes if application not ready
    if (!window.core || !window.core.proxyMobileData) return;
    var bytes = [8, 1, 18, 7, 8, 122, 210, 7, 2, 8, Number(slot)]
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
                if (res === 0 && cc) toastr.success('<b>[' + _lmG1e(lmT('game1.tag.server')) + ']:</b> ' + _lmG1e(_lmMhT('chClaimedToast', 'Challenge reward claimed: {0}').replace('{0}', _lmMhT('chReward', '+{0} coins, +{1} DNA').replace('{0}', String(cc.rewardCoins)).replace('{1}', String(cc.rewardDna)))));
                else toastr.warning('<b>[' + _lmG1e(lmT('game1.tag.server')) + ']:</b> ' + _lmTH('chClaimFailed', 'The challenge could not be claimed.'));
            } else if (prev && prev.day === state.day) {
                list.forEach(function (c) {
                    var was = findSlot(prev!.challenges, c.slot);
                    if (c.completed && !c.claimed && was && !was.completed) {
                        toastr.success(/* i18n-ok: a medal emoji */ '<b>\uD83C\uDFC5</b> ' + _lmG1e(_lmMhT('chCompleted', 'Daily challenge complete: {0}. Claim it in Challenges.').replace('{0}', String(window._lmDailyChallengeText(c)))), '', {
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

/** @param {string | null | undefined} productID @returns {boolean} the equip request went out (#146 LM-CONCEPT-SKIN-01) */
window.changeSkin = function (productID: string | null | undefined): boolean {
    if (productID == null) return false;
    if (!window.core || typeof window.core.proxyMobileData !== 'function') return false;

    /** @param {string} str */
    var encode = function (str: string) {
        bytes.push(str.length);
        for (var i = 0; i < str.length; i++) {
            bytes.push(str.charCodeAt(i));
        }
    };
    var bytes = [8, 1, 18, productID.length + 13, 8, 80, 130, 5, productID.length + 8, 10, productID.length + 6, 8, 1, 16, 1, 26];
    encode(productID);

    /* a refused send (login not confirmed, socket closed) leaves no pending equip: its marker made
     * updateUserSettings ignore the server's real skin for 10 s (#146 LM-CONCEPT-SKIN-01) */
    if (window.core.proxyMobileData(bytes) !== true) return false;
    // Mark that WE just equipped — suppress opcode 81 overwrites for 10 seconds
    window._lmSkinEquipTime = Date.now();
    window._lmSkinEquipId = productID;
    (window as { _lmSkinEquipEpoch?: number | undefined })._lmSkinEquipEpoch = (window.legendmod && window.legendmod._lmAccountResponseEpoch) || 0;

    try {
        var configuredTag = typeof window.getAgarUserSetting === 'function'
            ? String(window.getAgarUserSetting('skinUnequippedTag', 'skin_empty') || 'skin_empty')
            : 'skin_empty';
        if (productID && productID !== 'skin_empty' && productID !== configuredTag) {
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
        }
    } catch (skinLinkErr) {
        // Non-critical: the skin is already equipped server-side
    }
    try { if (typeof window._lmVanillaPreviewSync === 'function') window._lmVanillaPreviewSync(); } catch (e) { }
    return true;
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
/** @param {string[]} giftIds @param {LmGiftClaimMeta} [meta] @returns {boolean | void} */
window.claimGifts = function (giftIds: string[], meta?: LmGiftClaimMeta): boolean | void { if (window.application) return window.application.claimGifts(giftIds, meta); };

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

        var ownerCurrent = window.legendmod && typeof window.legendmod._lmAccountResponseContext === 'function'
            ? window.legendmod._lmAccountResponseContext()
            : null;

        /** @type {LmSoftPurchaseEntry & { ownerCurrent?: (() => boolean) | null }} */
        var entry: LmSoftPurchaseEntry & { ownerCurrent?: (() => boolean) | null } = {
            purchaseId: String(
                purchaseId || ''
            ).trim(),
            context: context || null,
            createdAt: Date.now(),
            timeoutId: null,
            ownerCurrent: ownerCurrent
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

                if (entry.ownerCurrent && !entry.ownerCurrent()) {
                    return;
                }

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
            ) as (LmSoftPurchaseEntry & { ownerCurrent?: (() => boolean) | null }) | null;

        if (!entry) {
            return null;
        }

        if (entry.ownerCurrent && !entry.ownerCurrent()) {
            return entry;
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

        var spInfo: LmGcSoftPurchaseRow | null =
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

        var button: LmJQuery =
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

        var button: LmJQuery =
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
            /* window.jQuery was tested above */
            (window.jQuery as LmJQueryStatic)(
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

        if (window._lmHooks) window._lmHooks.emit('shopAccountChanged', undefined); /* modules/shop follows (DEP-D3a) */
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

if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('accountDomainRuntimeReset', function () {
        if (window._lmSkinUploadState) {
            window._lmSkinUploadState.busy = false;
            window._lmSkinUploadState.originalButtonText = null;
        }
        (window as { _lmSkinEquipEpoch?: number | undefined })._lmSkinEquipEpoch = undefined;
        var pending = (window._lmSkinCreatePending || null) as (LmSkinCreatePending & { sock?: WebSocket | null; seq?: number; ownerCurrent?: (() => boolean) | null }) | null;
        if (pending) {
            var lm = window.legendmod;
            var curSock = lm ? lm.socket : null;
            var curSeq = lm ? (lm._connectSeq || 0) : 0;
            if (pending.sock === undefined || pending.sock !== curSock || (pending.seq || 0) !== curSeq || (pending.ownerCurrent && !pending.ownerCurrent())) {
                if (typeof window._lmClearSkinCreatePending === 'function') window._lmClearSkinCreatePending();
                else {
                    if (pending.timeoutId) clearTimeout(pending.timeoutId);
                    window._lmSkinCreatePending = null;
                }
            }
        }
    });
}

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
    const info =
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


                        if (window._lmHooks) window._lmHooks.emit('profileDataChanged', undefined); /* modules/profile syncs (DEP-D3a) */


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
            ? String(info.productId)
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

/* the account UID check of modules/admin/ban-system.js (window.UIDcontroller), called once by
 * packet-dispatcher.js at the first account UID: a direct call, guarded while that module is not loaded */
var UIDfunction = function (): void {
    if (typeof UIDcontroller === 'function') UIDcontroller();
};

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
            var evDetail = ((event as CustomEvent<LmPromoBadgeDetail | null>)).detail;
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
        /* the bot core within 8 s (runtime-globals.js): one that stalled kept the bots "connecting" for good
           (Start and Fill lobby only waited for it); now it ends as a failed connection */
        _lmFetchWithin(src, {}, function (r): Promise<string> {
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
            var self = this, w: Worker;
            try {
                w = this._worker = new Worker((this._url as string))
            } catch (e) {
                console.warn('[LM] Browser bots worker failed:', e)
                this._end(false)
                return
            }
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
        const run = action === 'start' ? window._lmBotsStart : action === 'fill' ? window._lmBrFill : null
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
            case 1: {
                var stopBtn = document.getElementById('stopBots') as HTMLButtonElement | null;
                if (stopBtn) stopBtn.disabled = true;
                _lmG1set(stopBtn, 'game1.bots.stopping')
                break
            }
            case 2: {
                /* the previous bots have stopped: a Start / Fill lobby pressed meanwhile runs now */
                var next = window.userBots.stopSentAt ? this.pending : null
                window.userBots.stopSentAt = 0
                if (next) this.pending = null;
                var aiEl = document.getElementById('botsAI');
                if (aiEl) {
                    aiEl.style.color = '#DA0A00';
                    aiEl.innerText = lmT('game1.bots.disabled');
                }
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
                $('#botCount').text(`${dataView.getUint8(1)}/${dataView.getUint8(2)}/${window.userBots.sessionAmount || window.bots.amount}`)
                this.sessionStatus(dataView.byteLength > 3 ? dataView.getUint8(3) : 0, dataView.byteLength > 4 ? dataView.getUint8(4) : 0)
                /* our bots in the Battle Royale lobby count */
                if (typeof window._brUpdateSection === 'function') window._brUpdateSection()
                break
            case 9:
                // Bot positions from server (absolute world coords) — receive gracefully
                break
            case 10:
                toastr.info('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + lmT('game1.bots.closing'));
                break
            case 12:
                /* The game server asks the bots for a captcha: they take no tokens, they wait and
                   try again with '0' (after 5 minutes without a new captcha request). */
                toastr.warning('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmTH('game1.bots.captchaNeeded', 'The game server asks the bots for a captcha.') + ' ' + _lmTH('game1.bots.captchaWait', 'The bots wait and try again in a few minutes.'))
                break
            case 13:
                /* The bot server cannot join this game server (not an agar.io arena). */
                toastr.info('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmTH('game1.bots.agarOnly', 'The bots work on agar.io servers only.'))
                break
            case 14: {
                /* The game server refused every bot (each lost 6 connections in a row before it could
                   spawn): the session ends (1 and 2 follow). u16: the last close code. */
                var code = message.data.byteLength >= 3 ? dataView.getUint16(1, true) : 0
                toastr.warning('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmTH('pkg.bots.refused', 'The game server refused the bots’ connections. The bots stopped.') + (code ? ' (' + Number(code) + ')' : ''))
                break
            }
        }
    },
    onclose(_event: { code?: number }): void {
        var failed = !this.opened
        this.pending = null
        window.userBots.stopSentAt = 0
        this.setStatus('game1.bots.disconnected', '#DA0A00');
        var aiCloseEl = document.getElementById('botsAI');
        if (aiCloseEl) {
            aiCloseEl.style.color = '#DA0A00';
            aiCloseEl.innerText = lmT('game1.bots.disabled');
        }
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
        if (failed) toastr.warning('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmTH('pkg.bots.workerFailed', 'The bots could not start in this browser. Reload the page and try again.'))
        else toastr.warning("<b>[" + _lmG1e(Premadeletter123) + "]:</b> " + lmT('game1.bots.wsClosed'))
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
        el.innerText = on ? _lmMhT('pkg.bots.aiOn', 'Enabled') : lmT('game1.bots.disabled')
    }
    if (line) {
        line.style.opacity = running ? '' : '0.6'
        line.setAttribute('aria-pressed', on ? 'true' : 'false')
        line.setAttribute('aria-disabled', running ? 'false' : 'true')
        line.title = running ? _lmMhT('pkg.bots.aiTip', 'Click to switch: on, the bots play by themselves; off, they follow your mouse')
            : _lmMhT('pkg.bots.aiStartFirst', 'Start the bots to switch their AI')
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
    toastr.warning('<b>[' + _lmG1e(Premadeletter123) + ']:</b> ' + _lmTH('pkg.bots.serverChanged', 'The bots stopped because the game server changed.'))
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


window.agarversion = "v15/10935/";
window.getLatestID = "10935";

/* a blocked storage throws: null, as nothing stored (a throw stopped this file). Inline: ogario.v4.js can
 * load this file before utils/_namespace.js (window.lmUtil) */
try {
    window.getLatestconfigVersion = window.localStorage.getItem('EnvConfig.configVersion');
    window.getLatestID = window.localStorage.getItem("getLatestID");
} catch (e) {
    window.getLatestconfigVersion = null;
    window.getLatestID = null;
}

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
                try {
                    window.localStorage.setItem('getLatestID', configId);
                    window.localStorage.setItem('EnvConfig.configVersion', '15');
                } catch (e) { }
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

//functions for mods

/* Compatibility hook: called on every spawn (app-menu.js); mods/userscripts may replace it. */
function LegendModSpawn() { };

function LegendModDeath() {
    /* called by the game-over packet before the death screen: a full or blocked storage must not stop it */
    try { localStorage.setItem("totalPlayerMass", String(legendmod.totalPlayerMass)); } catch (e) { }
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
    /* the GameConfiguration envelopes: only a truthy gameConfig is indexed, by section name (a section
     * is server JSON); sources[i] is not narrowed, so the TypeScript source repeats its tests with ! */
    var sources = [
        window.GameConfiguration,
        window.LMAgarGameConfiguration,
        window.LMGameConfiguration
    ] as ({ gameConfig?: { readonly [section: string]: unknown } | null } | null | undefined)[];
    for (var i = 0; i < sources.length; i++) {
        if (
            sources[i] &&
            sources[i]!.gameConfig &&
            sources[i]!.gameConfig![name] != null
        ) {
            return sources[i]!.gameConfig![name];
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
    /* server JSON: anything but an array is rejected below */
    var xpList = window.getAgarConfigSection(
        'Gameplay - XP to Level'
    ) as LmAgarConfigRows | null;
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
