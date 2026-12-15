// @ts-check
/* Legend Mod — Claim All Rewards, Reminder Bell & Potion Reward Reveal.
 *
 * Handles hourlyBonus / dailyQuest / daily challenges / fake-user gift claiming,
 * Claim All status indicator + reminder toast, and opcode 125 potion reward modal.
 *
 * Note: keep the exact `window._lmUpdateClaimLabel = function (force) {` ... 30s
 * setInterval structure inside this module so `developers/tests/shopentry.js`
 * can verify the real claim reminder state machine cleanly in vm.
 */
(function () {
    'use strict';
    if (window._lmRewardsModuleLoaded) return;
    window._lmRewardsModuleLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.economy present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { economy: window.LM.economy || {} });

    type LmGiftPendingOwned = {
        from: unknown;
        at: number;
        list?: unknown;
        items?: Array<LmUserGift | null>;
        sock?: WebSocket | null;
        seq?: number;
        epoch?: number;
        ownerCurrent?: (() => boolean) | null;
    };
    var _claimGen = 0;

    function _giftOwnerSnapshot() {
        var lm = window.legendmod;
        return {
            sock: lm ? lm.socket : null,
            seq: lm ? (lm._connectSeq || 0) : 0,
            epoch: lm ? (lm._lmAccountResponseEpoch || 0) : 0,
            ctx: lm && typeof lm._lmAccountResponseContext === 'function' ? lm._lmAccountResponseContext() : null
        };
    }

    /* The fake-user gift Claim All can claim now, one rule for the button and its label (#146 LM-ECON-03):
     * the configured gift request id and sender ('Gifting - Fake User'), when a claimable gift of the
     * login (world/proto-account.js) is from that sender and no claim of it waits for the server's answer
     * (world/proto-economy.js _lmProtoClaimGifts takes the gift off then; #146 RA-17-03 retains an unresolved
     * same-socket claim until the answer, a new transport or, #229 E1, 30 s without an answer). */
    function claimableFakeGift(): { from: unknown; id: string; list: unknown; items: Array<LmUserGift | null> } | null {
        /** @type {Record<string, unknown>} the 'Gifting - Fake User' key/value rows */
        var fake: Record<string, unknown> = {};
        var cfg = typeof window.getAgarConfigSection === 'function' ? window.getAgarConfigSection('Gifting - Fake User') : null;
        (Array.isArray(cfg) ? cfg : []).forEach(/** @param {{ key?: string, value?: unknown } | null} s */ function (s: { key?: string, value?: unknown } | null) { if (s && s.key) fake[s.key] = s.value; });
        if (!fake['fictionalPlayerFbId'] || !fake['fictionalGiftRequestId']) return null;
        var gifts = window._lmUserGifts;
        var claimable = (gifts && gifts.claimable) || [];
        var matched = claimable.filter(/** @param {LmUserGift | null} g */ function (g: LmUserGift | null) { return !!(g && g.facebookIdFrom === fake['fictionalPlayerFbId']); });
        if (!matched.length) return null;
        var pend = (window._lmGiftClaimPending || null) as LmGiftPendingOwned | null;
        if (pend) {
            var own = _giftOwnerSnapshot();
            /* #229 E1: the same 30 s bound as application.claimGifts: an unanswered claim no longer blocks */
            var pendAge = Date.now() - (pend.at || 0);
            if ((pend.sock !== undefined && (pend.sock !== own.sock || (pend.seq || 0) !== own.seq)) || pendAge < 0 || pendAge >= 30000) {
                window._lmGiftClaimPending = null;
            } else {
                /* Same-socket unresolved or obsolete-epoch gift claim quarantines duplicate admission. */
                return null;
            }
        }
        return { from: fake['fictionalPlayerFbId'], id: String(fake['fictionalGiftRequestId']), list: gifts, items: matched };
    }

    /* ─── Component 4: "Claim All Rewards" Menu Button ─── */
    window.claimAllRewardsAndGifts = function () {
        /* a private room keeps no economy: its notice instead of claims nobody answers */
        if (window._lmRoomShopOff && window._lmRoomShopOff()) return;
        var btn = /** @type {HTMLButtonElement | null} */ ((document.getElementById('lm-claim-all-btn')) as HTMLButtonElement | null);
        var myGen = ++_claimGen;
        var myOwner = _giftOwnerSnapshot();
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '⏳ ' + _lmUE('lmx.ui.claiming');
        }

        /* #229 E4: the hourly bonus and the daily quest are only sent here; as for gifts (#146 RA-17-03),
         * dispatch is not confirmation: the server's answer (opcode 111 / 115) shows the result */
        var _sent = [], _waiting = [], _giftSent = false;
        /** @param {number} s seconds */
        var _fmtLeft = function (s: number) {
            var mins = Math.ceil(Math.max(0, s) / 60);
            var h = Math.floor(mins / 60), m = mins % 60;
            return h ? _lmUE('lmx.ui.durHM', [h, m]) : _lmUE('lmx.ui.durM', [m]);
        };

        if (window.application && typeof window.application.activateTimedEvent === 'function') {
            var _secs = typeof window.getLiveTimedEventSecondsRemaining === 'function'
                ? window.getLiveTimedEventSecondsRemaining : function () { return null; };
            var _hourlySecs = _secs('hourlyBonus');
            if (_hourlySecs === 0) {
                if (window.application.activateTimedEvent('hourlyBonus')) _sent.push(_lmUE('itemHourly'));
            } else if (_hourlySecs !== null && _hourlySecs > 0) {
                _waiting.push(_lmUE('itemIn').replace('{0}', _lmUE('itemHourly')).replace('{1}', _fmtLeft(_hourlySecs)));
            }
            var _dailySecs = _secs('dailyQuest');
            var _noQuest = !(LM.economy.isQuestRunning && LM.economy.isQuestRunning());
            if (_noQuest && (_dailySecs === 0 || _dailySecs === null) && typeof window.questActivationReq === 'function') {
                if (window.questActivationReq() !== false) _sent.push(_lmUE('itemDaily'));
            } else if (!_noQuest) {
                _waiting.push(_lmUE('dailyRunning'));
            } else if (_dailySecs !== null && _dailySecs > 0) {
                _waiting.push(_lmUE('itemIn').replace('{0}', _lmUE('nextDaily')).replace('{1}', _fmtLeft(_dailySecs)));
            }
        }

        var _dchSent = 0;
        try {
            var _dch = window._lmDailyChallenges;
            if (_dch && Array.isArray(_dch.challenges) && typeof window.claimDailyChallenge === 'function') {
                _dch.challenges.forEach(/** @param {LmDailyChallenge | null} c */ function (c: LmDailyChallenge | null) {
                    if (c && c.completed && !c.claimed && window.claimDailyChallenge(c.slot) !== false) _dchSent++;
                });
            }
        } catch (dchErr) { console.warn('[LM] Claim daily challenge error:', dchErr); }

        try {
            /* only a request that was sent (true; no application gives undefined) counts, and the gift
             * stays claimable until the server's answer (opcode 101) takes it off (#146 LM-ECON-02) */
            var _gift = (!myOwner.ctx || myOwner.ctx()) ? claimableFakeGift() : null;
            if (_gift && typeof window.claimGifts === 'function') {
                var hadAppClaim = !!(window.application && typeof window.application.claimGifts === 'function');
                if (window.claimGifts([_gift.id], { from: _gift.from, list: _gift.list, items: _gift.items }) === true) {
                    /* #146 RA-17-03: dispatch is not confirmation; opcode 101 owns gift success. */
                    _giftSent = true;
                    if (!hadAppClaim && !window._lmGiftClaimPending) {
                        var giftPend: LmGiftPendingOwned = {
                            from: _gift.from,
                            at: Date.now(),
                            list: _gift.list,
                            items: _gift.items,
                            sock: myOwner.sock,
                            seq: myOwner.seq,
                            epoch: myOwner.epoch,
                            ownerCurrent: myOwner.ctx
                        };
                        window._lmGiftClaimPending = giftPend;
                    }
                }
            }
        } catch (giftErr) { console.warn('[LM] Claim gift error:', giftErr); }

        try {
            if (window.toastr) {
                if (_sent.length) {
                    toastr.info('<b>[' + _lmUE('lmx.ui.tagClaim') + ']:</b> ' + _lmUE('lmx.ui.claimSent').replace('{0}', _sent.join(', ')) + (_waiting.length ? '. ' + _lmUE('claimWaiting').replace('{0}', _waiting.join(', ')) : '') + '.');
                } else if (!_dchSent && !_giftSent) {
                    toastr.info('<b>[' + _lmUE('lmx.ui.tagClaim') + ']:</b> ' + _lmUE('nothingToClaim') + (_waiting.length ? ': ' + _waiting.join(', ') : '') + '. ' + _lmUE('levelRewardsNote'));
                }
            }
        } catch (toastErr) { }

        setTimeout(function () {
            if (myGen !== _claimGen) return;
            /* the claims went out on a connection or login that was replaced meanwhile (a reconnect, a
             * token refresh): no ✓ of theirs, but the button is given back (it kept ⏳ and stayed disabled) */
            if (myOwner.ctx && !myOwner.ctx()) {
                if (btn && document.getElementById('lm-claim-all-btn') === btn && typeof window._lmUpdateClaimLabel === 'function') window._lmUpdateClaimLabel(true);
                return;
            }
            var curBtn = btn;
            if (curBtn && document.getElementById('lm-claim-all-btn') === curBtn && curBtn.isConnected !== false) {
                curBtn.disabled = false;
                curBtn.innerHTML = '🎁 <span data-i18n="claimAll">' + _lmUE('claimAll') + '</span>';
                setTimeout(function () {
                    if (myGen !== _claimGen) return;
                    if (myOwner.ctx && !myOwner.ctx()) return;
                    if (!curBtn || document.getElementById('lm-claim-all-btn') !== curBtn || curBtn.isConnected === false) return;
                    if (typeof window._lmUpdateClaimLabel === 'function') window._lmUpdateClaimLabel(true);
                }, 3000);
            }
        }, 1200);
    };

    document.addEventListener('accountDomainRuntimeReset', function () {
        _claimGen++;
        try { if (typeof window._lmUpdateClaimLabel === 'function') window._lmUpdateClaimLabel(true); } catch (e) { }
    });

    /* Claim All label shows whether something can be claimed now (●) or when the hourly
     * bonus is next (· 23m). Display only, same rules as claimAllRewardsAndGifts. */
    /** @param {boolean} force also re-enable the button and rebuild its label */
    window._lmUpdateClaimLabel = function (force: boolean) {
        var btn = /** @type {HTMLButtonElement | null} */ ((document.getElementById('lm-claim-all-btn')) as HTMLButtonElement | null);
        /* a forced call gives the button back (after a claim, an account reset): the ⏳ of a claim
         * waiting stopped it too, so the reset left the button disabled with ⏳ for good */
        if (!btn || (!force && (btn.disabled || /\u23F3/.test(/** @type {string} */ ((btn.textContent) as string))))) return; /* an element's textContent is a string */
        var base = '\uD83C\uDF81 <span data-i18n="claimAll">' + _lmUE('claimAll') + '</span>'; // i18n-ok: emoji icon and CSS; the texts come from the packs
        var extra = '';
        try {
            var secs = typeof window.getLiveTimedEventSecondsRemaining === 'function' ? window.getLiveTimedEventSecondsRemaining : null;
            if (secs) {
                var h = secs('hourlyBonus'), d = secs('dailyQuest');
                var noQuest = !(LM.economy.isQuestRunning && LM.economy.isQuestRunning());
                var dchReady = !!(window.legendmod && window.legendmod.isLegendWorld && window._lmDailyChallenges && Array.isArray(window._lmDailyChallenges.challenges) &&
                    window._lmDailyChallenges.challenges.some(/** @param {LmDailyChallenge | null} c */ function (c: LmDailyChallenge | null) { return c && c.completed && !c.claimed; }));
                if (h === 0 || (noQuest && d === 0) || dchReady) extra = ' \u25CF';
                else if (h !== null && h > 0) { var mins = Math.ceil(h / 60); extra = ' \u00B7 ' + (mins >= 60 ? _lmUR('lmx.ui.durHM', [Math.floor(mins / 60), mins % 60]) : _lmUR('lmx.ui.durM', [mins])); }
            }
            /* a gift Claim All would claim is ready too (#146 LM-ECON-03) */
            if (extra !== ' \u25CF' && claimableFakeGift()) extra = ' \u25CF';
        } catch (e) { }
        if (force) { btn.innerHTML = base; btn.disabled = false; }
        var st = btn.querySelector('.lm-claim-st');
        if (!st) { st = document.createElement('span'); st.className = 'lm-claim-st'; btn.appendChild(st); }
        if (st.textContent !== extra) st.textContent = extra;
        var nowReady = extra === ' \u25CF';
        var remind = window.lmUtil.lsGet('lmClaimRemind') === '1';
        /* in a game while any player of ours lives (lmMbLiving, mb-players.js): the main player dead or
         * spectating, a multibox unit plays on; the reminder waits until the game is left */
        var playing = !!(window.legendmod && window.legendmod.play) || (typeof lmMbLiving === 'function' && lmMbLiving() > 0);
        if (window._lmClaimWasReady === undefined) { window._lmClaimWasReady = nowReady; return; }
        if (playing && nowReady && !window._lmClaimWasReady) return;
        if (nowReady && !window._lmClaimWasReady && remind && window.toastr && !force) {
            toastr.info('<b>[' + _lmUE('claimAll') + ']:</b> ' + _lmUE('rewardReady'));
        }
        window._lmClaimWasReady = nowReady;
    };
    $(document).off('click.lmClaimRemind').on('click.lmClaimRemind', '#lm-claim-remind', /** @this {HTMLElement} @param {Event} e */ function (this: HTMLElement, e: Event) {
        e.preventDefault();
        /* #264 DCE-09a: the bell and the notice follow what is stored (the reminder reads lmUtil.lsGet): a write the
         * storage refused shows the stored state and the storage notice, never a success it did not have */
        var on = window.lmUtil.lsGet('lmClaimRemind') !== '1', saved = false;
        try { (window.lmStore || window.localStorage).setItem('lmClaimRemind', on ? '1' : '0'); saved = (window.lmStore || window.localStorage).getItem('lmClaimRemind') === (on ? '1' : '0'); } catch (er) { saved = false; }
        var eff = saved ? on : window.lmUtil.lsGet('lmClaimRemind') === '1';
        this.textContent = eff ? '\uD83D\uDD14' : '\uD83D\uDD15';
        if (window.toastr) {
            if (saved) toastr.info(on ? _lmUE('remindOn') : _lmUE('remindOff'));
            else toastr.warning(lmT('modules.smalltools.storageFull'));
        }
    });
    setInterval(function () { if (!document.hidden) window._lmUpdateClaimLabel(false); }, 30000);
    setTimeout(function () { window._lmUpdateClaimLabel(false); }, 4000);

    if (window.LMi18n && typeof window.LMi18n.onChange === 'function') {
        window.LMi18n.onChange(function () {
            try { if (typeof window.syncProfileTabUI === 'function') window.syncProfileTabUI(); } catch (e) { }
            try { if (typeof window.initBoostDropdown === 'function') window.initBoostDropdown(true); } catch (e) { }
            try { window._lmUpdateClaimLabel(false); } catch (e) { }
        });
    }

    /* ─── Potion Reward Reveal (opcode 125) ─── */
    window._lmRewardPresentation = {
        coin:              { icon: '\uD83D\uDCB0', labelKey: 'lmx.ui.coins',     color: '#ffd700' },
        dna:               { icon: '\uD83E\uDDEC', labelKey: 'lmx.ui.dna',       color: '#7c4dff' },
        create_skin_token: { icon: '\uD83C\uDFA8', labelKey: 'lmx.ui.skinToken', color: '#ff4081' }
    };

    /** @param {string} productId @returns {{ icon: string, label: string, color: string }} */
    window._lmGetRewardPresentation = function (productId: string): { icon: string, label: string, color: string } {
        var known = window._lmRewardPresentation[productId];
        if (known) return { icon: known.icon, label: _lmUR(known.labelKey), color: known.color };
        if (productId.indexOf('piece') !== -1) {
            var skinName = productId.replace(/_piece.*/, '').replace(/_/g, ' ');
            return { icon: '\uD83E\uDDE9', label: _lmUR('lmx.ui.skinPiece', [skinName]), color: '#42a5f5' };
        }
        if (productId.indexOf('skin_') === 0 || productId.indexOf('premium_') === 0) {
            return { icon: '\u2728', label: productId.replace(/_/g, ' '), color: '#ff6d00' };
        }
        return { icon: '\uD83C\uDF81', label: productId.replace(/_/g, ' '), color: '#78909c' };
    };

    document.addEventListener('lm-potion-reward', function (e) {
        /* a CustomEvent: detail.rewards (the opcode 125 handler) */
        /** @type {LmPotionReward[] | undefined} */
        var rewards: LmPotionReward[] | undefined = e && /** @type {CustomEvent} */ ((e) as DocumentEventMap['lm-potion-reward']).detail && /** @type {CustomEvent} */ ((e) as DocumentEventMap['lm-potion-reward']).detail.rewards;
        if (!rewards || !rewards.length) {
            if (window.toastr) toastr.success('<b>[' + _lmUE('lmx.ui.tagPotion') + ']:</b> ' + _lmUE('lmx.ui.openedNoRewards'));
            return;
        }

        if (!LM.theme || !LM.theme.getModalTheme || !LM.ui || !LM.ui.createModalOverlay) throw new Error('rewards.js: theme/modal-chrome.js loads first');
        var t = LM.theme.getModalTheme();
        var modal = LM.ui.createModalOverlay('lm-potion-reward-modal', 1000001);

        var shell = document.createElement('div');
        shell.className = 'lm-modal-container';
        shell.style.cssText = 'background:' + t.pc + ';width:380px;max-width:90vw;text-align:center;';

        var header = document.createElement('div');
        header.style.cssText = 'padding:18px 20px 8px;font-size:24px;font-weight:900;color:' + t.tc + ';';
        header.innerHTML = '\uD83E\uDDEA ' + _lmUE('lmx.ui.potionReward');
        shell.appendChild(header);

        var subtitle = document.createElement('div');
        subtitle.style.cssText = 'font-size:11px;color:' + t.tc2 + ';margin-bottom:14px;';
        subtitle.textContent = rewards.length > 1 ? _lmUR('lmx.ui.receivedMany', [rewards.length]) : _lmUR('lmx.ui.receivedOne');
        shell.appendChild(subtitle);

        var body = document.createElement('div');
        body.style.cssText = 'padding:0 20px 16px;display:flex;flex-direction:column;gap:8px;';

        for (var i = 0; i < rewards.length; i++) {
            var rw = rewards[i];
            var pres = window._lmGetRewardPresentation(rw.productId);

            var card = document.createElement('div');
            card.style.cssText =
                'display:flex;align-items:center;gap:12px;padding:10px 14px;' +
                'border-radius:var(--lm-radius,6px);border:1px solid ' + pres.color + '33;' +
                'background:' + pres.color + '12;animation:lm-reward-pop .4s ease ' + (i * 0.15) + 's both;';

            var iconEl = document.createElement('div');
            iconEl.style.cssText = 'font-size:28px;flex-shrink:0;';
            iconEl.textContent = pres.icon;

            var infoEl = document.createElement('div');
            infoEl.style.cssText = 'flex:1;text-align:left;';
            infoEl.innerHTML =
                '<div style="font-weight:800;font-size:14px;color:' + pres.color + ';">' + window._lmEconomyEscape(pres.label) + '</div>' +
                (rw.amount > 1 ? '<div style="font-size:11px;color:' + t.tc2 + ';">x' + window._lmEconomyEscape(rw.amount) + '</div>' : '');

            card.appendChild(iconEl);
            card.appendChild(infoEl);
            body.appendChild(card);
        }

        shell.appendChild(body);

        var closeBtn = document.createElement('button');
        closeBtn.className = 'btn';
        closeBtn.style.cssText =
            'margin:0 20px 16px;padding:8px 24px;border-radius:var(--lm-radius,6px);font-weight:700;' +
            'background:linear-gradient(135deg,' + t.b1 + ',' + t.b2 + ');color:#fff;border:none;cursor:pointer;';
        closeBtn.textContent = _lmUR('lmx.ui.nice');
        closeBtn.onclick = function () { modal.remove(); };
        shell.appendChild(closeBtn);

        modal.appendChild(shell);
        document.body.appendChild(modal);

        if (!document.getElementById('lm-reward-pop-style')) {
            var style = document.createElement('style');
            style.id = 'lm-reward-pop-style';
            style.textContent =
                '@keyframes lm-reward-pop {' + // i18n-ok: CSS, not text
                    '0% { opacity:0; transform:translateY(12px) scale(.9); }' +
                    '100% { opacity:1; transform:translateY(0) scale(1); }' +
                '}';
            document.head.appendChild(style);
        }

        setTimeout(function () {
            if (modal.parentNode) modal.remove();
        }, 8000);
    });

    LM.economy.claimAllRewardsAndGifts = window.claimAllRewardsAndGifts;
    LM.economy.updateClaimLabel        = window._lmUpdateClaimLabel;
    LM.economy.getRewardPresentation   = window._lmGetRewardPresentation;
})();
