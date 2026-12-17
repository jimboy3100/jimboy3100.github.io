// @ts-check
/* Legend Mod — Profile Tab Button Injection, Auto-Sync & Config Refresh Wiring.
 *
 * Injects #lm-extended-menu-btns (Official Offer, Leagues, Friends, Claim All, Remind Bell),
 * synchronizes balances/UID/XP/potions/friends/economy panel, listens to
 * 'lm-agar-config-index-ready', and binds delegated click handlers.
 *
 * Uses LM.auth (no duplicated UID/login/Facebook checks) and LM.theme.getWalletBalances().
 * Note: keep the `<button id="lm-claim-remind"` markup in initMenuButtons so
 * `developers/tests/claimremind.js` verifies its placement cleanly.
 */
(function () {
    'use strict';
    if (window._lmProfileSyncLoaded) return;
    window._lmProfileSyncLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM = window.LM || {};
    LM.profile = LM.profile || {};

    var _ur = window._lmUR || String;
    var _lmUE = window._lmUE || String;
    /** @param {unknown} s */
    var esc = function (s: unknown): string { var e = LM.utils && LM.utils.escapeHtml; return typeof e === "function" ? e(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); }; /* owner: utils/html-escape.js */

    function buildRibbonBadgeHtml() {
        return '<div class="lm-ribbon-badge" style="position:absolute;top:0;right:0;background:linear-gradient(135deg,#ff0044 0%,#ff6600 100%);color:#ffffff;font-size:7px;font-weight:800;padding:2px 4px;border-bottom-left-radius:4px;letter-spacing:0.3px;text-transform:uppercase;line-height:1;box-shadow:0 1px 3px rgba(0,0,0,0.5);text-shadow:0 1px 1px rgba(0,0,0,0.8);pointer-events:none;z-index:10;opacity:1 !important;filter:none !important;" data-i18n="needLogin">' + _lmUE('needLogin') + '</div>';
    }

    function initMenuButtons() {
        var profileTab = $('#profile');
        if (!profileTab.length) return;

        var profilePanels = profileTab.find('.agario-profile-panel').not('#exp-bar');
        var targetContainer = profilePanels.length ? profilePanels.first() : profileTab;

        if (document.getElementById('lm-daily-deal-btn')) {
            if (!$.contains(profileTab[0], document.getElementById('lm-daily-deal-btn')) ||
                $('#lm-extended-menu-btns').closest('#exp-bar').length) {
                $('#lm-extended-menu-btns').appendTo(targetContainer);
            }
            return;
        }

        var bellOn = window.lmUtil.lsGet('lmClaimRemind') === '1';

        var btnGroup = document.createElement('div');
        btnGroup.id = 'lm-extended-menu-btns';
        btnGroup.style.cssText = 'display:flex;gap:6px;margin:10px 0;justify-content:space-between;width:100%;box-sizing:border-box;clear:both;';
        var loginHintTitle = window._lmLoginHint ? esc(String(window._lmLoginHint())) : _lmUE('lmx.ui.loginPlayFirst');
        // i18n-ok: emoji icons only; every label in this template comes from the packs (data-i18n keeps it current)
        btnGroup.innerHTML =
            '<button id="lm-daily-deal-btn" class="btn btn-danger btn-shop" disabled="disabled" style="display:none;flex:1;font-weight:700;padding:6px 2px;font-size:11px;position:relative;overflow:hidden;opacity:0.5;filter:grayscale(35%);cursor:not-allowed;pointer-events:none;" title="' + loginHintTitle + '">' +
                '🔥 <span data-i18n="offer">' + _lmUE('offer') + '</span>' +
            '</button>' +
            '<button id="lm-leagues-btn" class="btn btn-warning btn-shop" disabled="disabled" style="flex:1;font-weight:700;padding:6px 2px;font-size:11px;position:relative;overflow:hidden;opacity:0.5;filter:grayscale(35%);cursor:not-allowed;pointer-events:none;" title="' + loginHintTitle + '">' +
                '<i class="fa fa-trophy"></i> <span data-i18n="leagues">' + _lmUE('leagues') + '</span>' +
            '</button>' +
            '<button id="lm-friends-btn" class="btn btn-info btn-shop" disabled="disabled" style="display:none;flex:1;font-weight:700;padding:6px 2px;font-size:11px;position:relative;overflow:hidden;opacity:0.5;filter:grayscale(35%);cursor:not-allowed;pointer-events:none;" title="' + _lmUE('lmx.ui.friendsBtnHint') + '">' +
                '<i class="fa fa-users"></i> <span data-i18n="friends">' + _lmUE('friends') + '</span>' +
            '</button>' +
            '<button id="lm-claim-all-btn" class="btn btn-primary btn-shop" style="flex:1;font-weight:700;padding:6px 2px;font-size:11px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;" title="' + _lmUE('lmx.ui.claimAllTitle') + '" data-i18n-title="lmx.ui.claimAllTitle">' +
                '\uD83C\uDF81 <span data-i18n="claimAll">' + _lmUE('claimAll') + '</span>' + // i18n-ok: emoji icon prefix; text comes from _lmUE("claimAll")
            '</button>' +
            '<button id="lm-claim-remind" class="btn btn-default" style="flex:0 0 auto;padding:6px 7px;font-size:11px;cursor:pointer;" title="' + _lmUE('lmx.ui.remindTitle') + '" data-i18n-title="lmx.ui.remindTitle">' + (bellOn ? '\uD83D\uDD14' : '\uD83D\uDD15') + '</button>';
        var ribbonBadge = buildRibbonBadgeHtml();
        $(btnGroup).find('#lm-daily-deal-btn, #lm-leagues-btn, #lm-friends-btn').append(ribbonBadge);

        if (targetContainer.find('#potions, .potions-container').length) {
            targetContainer.find('#potions, .potions-container').first().before(btnGroup);
        } else {
            targetContainer.prepend(btnGroup);
        }

        if (typeof window.syncProfileTabUI === 'function') {
            window.syncProfileTabUI();
            return window.syncProfileTabUI === syncProfileTabUI;
        }
        return false;
    }

    // Compare each current element, not a global value cache: rebuilt panels
    // and external updates must still be repaired by the next refresh.
    function syncText(selector: string, value: string) {
        $(selector).each(function (this: HTMLElement) {
            if (this.textContent !== value) this.textContent = value;
        });
    }

    function syncValue(selector: string, value: string) {
        $(selector).each(function (this: HTMLInputElement) {
            if (this.value !== value) this.value = value;
        });
    }

    function syncProfileTabUI(skipEconomy = false) {
        /* the Premium line at the top of the tab (boot/premium.js owns it) */
        if (LM.boot && typeof LM.boot.premiumMark === 'function') LM.boot.premiumMark();
        var appUser = /** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).getAppUser();
        var bal = /** @type {() => { coins: number, dna: number, trophies: number }} */ ((/** @type {Record<string, unknown>} */ ((LM.theme) as Record<string, unknown>)['getWalletBalances']) as () => { coins: number, dna: number, trophies: number })();

        // 1. Balances
        var coins = bal.coins.toLocaleString(), dna = bal.dna.toLocaleString();
        syncText('#coins', '💰 ' + coins);
        syncText('#dna', '🧬 ' + dna);
        syncText('#trophy, #trophies', '🏆 ' + bal.trophies.toLocaleString());
        syncText('#coinsCountModal', coins);
        syncText('#dnaCountModal', dna);

        // 2. Profile Name & UID
        var name = appUser['displayName'] || appUser['name'] || _ur('lmx.ui.guest');
        syncText('#UserProfileName1', String(name));

        var uid = /** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).getNormalizedUID();
        syncValue('#UserProfileUID1, #UserProfileUUID1', uid || '');
        syncText('#UserProfileUID1', uid || '');

        var isUserLoggedIn = /** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).isLoggedIn();
        var hasUserUID = /** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).hasValidUID();
        var buttonsEnabled = isUserLoggedIn && hasUserUID;

        var menuBtns = $('#SpecialDealsBtn, #lm-extended-menu-btns button:not(#lm-claim-remind)');
        menuBtns.prop('disabled', !buttonsEnabled).attr('aria-disabled', buttonsEnabled ? 'false' : 'true');

        if (buttonsEnabled) {
            menuBtns.css({ opacity: 1, filter: 'none', cursor: 'pointer', pointerEvents: 'auto' }).removeAttr('title');
            menuBtns.find('.lm-ribbon-badge').remove();
        } else {
            var ribbonBadgeHtml = buildRibbonBadgeHtml();
            menuBtns.css({
                opacity: 0.5, filter: 'grayscale(35%)', cursor: 'not-allowed',
                pointerEvents: 'none', position: 'relative', overflow: 'hidden'
            }).attr('title', _ur('lmx.ui.uidHint'));

            menuBtns.each(/** @this {HTMLElement} */ function (this: HTMLElement) {
                var $btn = $(this);
                if (!$btn.find('.lm-ribbon-badge').length) $btn.append(ribbonBadgeHtml);
            });
        }

        // 3. Official Agar.io XP Progress Bar & Level
        var xpState = window.getOfficialAgarXpState(
            appUser.level, appUser.xp, appUser.nextLevelXp || appUser['nextXp']
        );
        var xp = Math.floor(xpState.currentXp);
        var nextXp = Math.floor(xpState.totalXp);
        var level = xpState.level;
        var percent = xpState.percent;

        appUser.level = level;
        appUser.xp = xp;
        appUser.nextLevelXp = nextXp;
        window.lmIdentitySet({ agarioLEVEL: level, agarioXP: xp, agarioNextXP: nextXp }, 'profile-sync');

        if (typeof window.updateOfficialXpPanel === 'function') {
            window.updateOfficialXpPanel(level, percent);
        } else {
            var profileExpBars = $('#profile .agario-profile-panel').not('#exp-bar');
            profileExpBars.find('.progress-bar-text').text(_ur('lmx.ui.xpProgress', [xp, nextXp]));
            profileExpBars.find('.progress-bar-star').text(level);
            profileExpBars.find('.progress-bar-active, .progress-bar, .progress-bar-striped')
                .not('.progress-bar-striped2').css('width', percent + '%');
        }

        if (typeof window.updateLegendXpPanel === 'function') {
            window.updateLegendXpPanel();
        } else {
            var lmScoreVal = window.LMscore || 0;
            var legendXpPanel = $('#exp-bar').eq(1);
            legendXpPanel.find('.progress-bar-striped2').css({
                transition: '5s',
                width: Math.max(0, Math.min(100, lmScoreVal)) + '%'
            });
            legendXpPanel.find('.progress-bar-star2').text(lmScoreVal);
        }

        // 4. Potions Status & Help Button
        /* window.LM: set at the top of this file */
        /** @type {LmModules} */ ((window.LM) as LmModules).user = /** @type {LmModules} */ ((window.LM) as LmModules).user || {};
        /** @type {LmModules} */ ((window.LM) as (LmModules & { user: NonNullable<LmModules["user"]> })).user.potionsStatus = /** @type {LmModules} */ ((window.LM) as (LmModules & { user: NonNullable<LmModules["user"]> })).user.potionsStatus || {};

        var potionsContainer = $('.potions-container');
        if (potionsContainer.length) {
            potionsContainer.css({ position: 'relative', overflow: 'visible' });
            if (!document.getElementById('lm-potions-help-btn')) {
                potionsContainer.append($(
                    '<button id="lm-potions-help-btn" style="position:absolute;right:-28px;top:4px;width:22px;height:22px;border-radius:50%;background:#00d3ff;color:#fff;border:2px solid #fff;font-weight:900;font-size:12px;cursor:pointer;box-shadow:0 2px 5px rgba(0,0,0,0.4);z-index:5;line-height:1;text-align:center;padding:0;pointer-events:auto;" title="' + _lmUE('lmx.ui.potionsHelp') + '" data-i18n-title="lmx.ui.potionsHelp">?</button>'
                ));
            }
        }


        // 5. Friends button availability
        var isFacebook = /** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).isFacebookAccount();
        var friendsBtnEnabled = isUserLoggedIn && hasUserUID && isFacebook && /** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).hasServerConnection();
        var friendsBtn = $('#lm-friends-btn, .lm-friends-btn');
        if (friendsBtn.length) {
            if (!friendsBtnEnabled) {
                var friendsTitle = !isUserLoggedIn
                    ? _ur('lmx.ui.friendsJoinHint')
                    : (!hasUserUID
                        ? _ur('lmx.ui.uidPlayHint')
                        : (!isFacebook ? _ur('lmx.ui.friendsFbRequired') : _ur('lmx.ui.joinServerFirst')));
                friendsBtn.css({ opacity: 0.4, cursor: 'not-allowed', pointerEvents: 'none' })
                    .prop('disabled', true).attr('title', friendsTitle);
            } else {
                friendsBtn.css({ opacity: 1, cursor: 'pointer', pointerEvents: 'auto' })
                    .prop('disabled', false).removeAttr('title');
                friendsBtn.find('.lm-ribbon-badge').remove();
            }
        }

        // 6. Sync Boost Dropdown, Economy Panel, Promo Banner
        if (typeof window.initBoostDropdown === 'function') window.initBoostDropdown(false);
        if (skipEconomy !== true && typeof window.renderAgarEconomyPanel === 'function') window.renderAgarEconomyPanel(level);
        if (typeof window.renderPromoRewardBanner === 'function') window.renderPromoRewardBanner();
        viewApply();
    }

    /* #240: the account the Profiles tab shows. P1's, as always, unless a profile's account badge chose "Show
     * in Profiles tab" (LM.profile.inspect) for another profile: then an account line at the top of the tab
     * shows that profile's account as spect/mb-login.js lmMbPaccView reads it (the player that plays it,
     * provider, name, login state; coins and DNA only from the economy that player's own socket confirmed,
     * else "?"), and the panels below stay P1's: dimmed, inert (no click, no key) and labelled as P1's,
     * because every action in them (shop, boosts, potions, Claim All, Leagues, Friends, offers) is P1's
     * account, and so are the official XP, Legend XP and the Premium line (#240 J05: inspection calls no score,
     * premium, skin lookup or identity refresh, J01/J02/J06). Nothing of the other account is written into P1's fields (#coins is read by the shop as
     * P1's balance), the identity (lmIdentitySet) or a modal; no request is sent, no login opened. The
     * view goes back to P1 by its button, when P1's profile changes (a profile selected) or the profile
     * shown is P1's or gone. */
    var P1_PANELS = '#profile > *:not(#lm-pview):not(style):not(script)';
    /* ref: the profile shown (#240 review PACC-R06: a list replaced since, an import or a pull, ends the view) */
    var view: { idx: number; p1: number; ref: LmPlayerProfile | undefined } | null = null;
    /** @param {number | null} idx a profile place; null: P1's account */
    function inspect(idx: number | null) {
        var app = window.application;
        view = idx === null || !app || !(idx >= 0) || typeof profiles === 'undefined' || !profiles ? null : { idx: idx, p1: app.selectedProfile, ref: profiles[idx] };
        viewApply();
    }
    /** @returns {number | null} the profile whose account the tab shows instead of P1's (null: P1's) */
    function viewIdx(): number | null {
        var app = window.application;
        if (!view || !app || typeof window.lmMbPaccView !== 'function') return null;
        if (app.selectedProfile !== view.p1 || view.idx === app.selectedProfile || typeof profiles === 'undefined' || !profiles || !profiles[view.idx] || profiles[view.idx] !== view.ref) { view = null; return null; }
        return view.idx;
    }
    function secPlayers(): Array<{ slot: number; idx: number }> {
        var out: Array<{ slot: number; idx: number }> = [];
        if (typeof lmMbPlayers === 'undefined' || !lmMbPlayers || typeof lmMbPlayers.get !== 'function' || typeof lmMbProfileIdx !== 'function') return out;
        var max = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
        for (var sl = 2; sl <= max; sl++) {
            var u = lmMbPlayers.get(sl);
            if (!u) continue;
            var pi = lmMbProfileIdx(u);
            if (pi >= 0 && typeof profiles !== 'undefined' && profiles && profiles[pi]) out.push({ slot: sl, idx: pi });
        }
        return out;
    }
    function restorePanels(panels: LmJQuery) {
        panels.each(function (this: HTMLElement) {
            if (!this.classList.contains('lm-pview-p1')) return;
            this.classList.remove('lm-pview-p1');
            /* #240 review PACC-R10: back to what the panel had before the view (its own inert / aria-disabled) */
            var prior: unknown = null;
            try { prior = JSON.parse(this.getAttribute('data-lm-pview-prior') || 'null'); } catch (e) { prior = null; }
            var had = Array.isArray(prior) ? prior : [false, null];
            if (had[0] !== true) this.removeAttribute('inert');
            if (typeof had[1] === 'string') this.setAttribute('aria-disabled', had[1]); else this.removeAttribute('aria-disabled');
            this.removeAttribute('data-lm-pview-prior');
            if (this.getAttribute('data-lm-pview-title') !== null) {
                var t = this.getAttribute('data-lm-pview-title') || '';
                if (t) this.setAttribute('title', t); else this.removeAttribute('title');
                this.removeAttribute('data-lm-pview-title');
            }
        });
    }
    function viewApply() {
        if (typeof document === 'undefined' || !document.getElementById('profile')) return;
        var idx = viewIdx(), head = document.getElementById('lm-pview'), sec = secPlayers();
        var panels = $(P1_PANELS);
        if (idx === null && !sec.length) {
            if (head && head.parentNode) head.parentNode.removeChild(head);
            restorePanels(panels);
            return;
        }
        if (!document.getElementById('lm-pview-css')) {
            var css = document.createElement('style');
            css.id = 'lm-pview-css';
            css.textContent = '#lm-pview{margin:4px 0 8px;padding:6px 8px;border:1px solid var(--lm-pc2,rgba(255,255,255,.25));border-radius:var(--lm-radius,6px);background:rgba(12,16,24,.6);font-size:12px;line-height:1.4}' +
                '#lm-pview b{font-weight:700}#lm-pview button{margin-top:4px;padding:1px 8px;color:inherit;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.4);border-radius:var(--lm-radius-s,4px)}' +
                '#lm-pview .lm-pview-nav{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:4px}#lm-pview .lm-pview-nav button{margin-top:0;font-weight:700}#lm-pview .lm-pview-nav button.active{background:rgba(255,255,255,.26);border-color:currentColor}' +
                '.lm-pview-p1{opacity:.45;filter:grayscale(40%)}';
            (document.head || document.documentElement).appendChild(css);
        }
        var navBtns: string[] = [];
        if (sec.length || idx !== null) {
            navBtns.push('<button type="button"' + (idx === null ? ' class="active"' : '') + ' aria-pressed="' + (idx === null ? 'true' : 'false') + '" data-lm-pview-slot="1">P1</button>');
            for (var si = 0; si < sec.length; si++) {
                var sc = sec[si]!, isCur = idx === sc.idx;
                navBtns.push('<button type="button"' + (isCur ? ' class="active"' : '') + ' aria-pressed="' + (isCur ? 'true' : 'false') + '" data-lm-pview-slot="' + sc.slot + '" data-lm-pview-idx="' + sc.idx + '">P' + sc.slot + '</button>');
            }
        }
        var navHtml = navBtns.length ? '<div class="lm-pview-nav">' + navBtns.join('') + '</div>' : '';
        var L = function (k: string, a?: unknown[]): string { return String(lmT(k, a)); };
        var detailHtml = '';
        if (idx !== null) {
            var v = (window.lmMbPaccView as (i: number) => LmMbProfAccView)(idx);
            var nameOf = window.lmMbPaccName as (a: LmMbAccount | null, p: string) => string;
            var p = profiles[idx], pName = ((p.clanTag ? '[' + p.clanTag + '] ' : '') + (p.nick || '')).trim() || '#' + (idx + 1);
            /* #240 review PACC-R01: the account named is the one the player really signed in with (v.acc), else
             * the profile's choice; coins and DNA only beside the account they belong to (a confirmed login of
             * that very account on this player's socket); a choice that waits is named apart */
            var wantWho = v.policy === 'guest' ? L('game2.pacc.guest') : v.policy === 'auto' ? L('game2.pacc.auto') : v.want ? nameOf(v.want, v.wantProvider || 'google') : L('game2.pacc.st.missing');
            var who = v.acc ? nameOf(v.acc, v.provider || 'google') : wantWho;
            var pk = v.acc ? v.provider : v.policy === 'acc' ? v.wantProvider : v.provider;
            var prov = pk === 'google' ? 'Google' : pk === 'facebook' ? 'Facebook' : '';
            var first = [v.slot ? 'P' + v.slot : '', pName, (prov ? prov + ' ' : '') + who, (window.lmMbPaccStateText as (s: LmMbProfAccView['state']) => string)(v.state)].filter(Boolean).join(' · ');
            var eco = v.state === 'signedIn' && v.unit && v.acc ? v.unit._lmEconomy : null;
            var known = function (n: number | null | undefined): boolean { return typeof n === 'number' && isFinite(n); };
            /* coins and DNA only while known (owner order 2026-12-15: nothing shown for an unknown value; #254 BGI-R21: each
             * on its own, an economy message before the wallet showed "?" for both) */
            var wallet = eco ? [known(eco.coins) ? '💰 ' + Number(eco.coins).toLocaleString() : '', known(eco.dna) ? '🧬 ' + Number(eco.dna).toLocaleString() : ''].filter(Boolean).join(' · ') : '';
            var parts = !v.acc && (v.policy === 'guest' || v.state === 'guest') ? [L('game2.pacc.viewGuest')] :
                wallet ? [wallet] : [];
            if (v.pending) parts.push(L('game2.pacc.st.pending') + ' (' + wantWho + ')');
            /* PACC-R09: a confirmed connection whose account this device does not list: said, no wallet */
            if (v.anon) parts.push(L('game2.pacc.st.anon'));
            var second = parts.join(' · ');
            detailHtml = '<div><b>' + esc(first) + '</b></div>' + (second ? '<div>' + esc(second) + '</div>' : '') +
                '<button type="button" data-lm-pview-back="1">' + esc(L('game2.pacc.viewBack')) + '</button>';
        }
        if (!head) {
            head = document.createElement('div');
            head.id = 'lm-pview';
            head.setAttribute('role', 'status');
            head.setAttribute('aria-live', 'polite');
            var prof = document.getElementById('profile');
            if (prof) prof.insertBefore(head, prof.firstChild);
            head.addEventListener('click', function (ev: MouseEvent) {
                var back = ev.target instanceof Element ? ev.target.closest('[data-lm-pview-back]') : null;
                if (back) { ev.preventDefault(); inspect(null); return; }
                var slotBtn = ev.target instanceof Element ? ev.target.closest('[data-lm-pview-slot]') : null;
                if (slotBtn) {
                    ev.preventDefault();
                    var sl = parseInt(slotBtn.getAttribute('data-lm-pview-slot') || '', 10);
                    if (sl === 1) { inspect(null); return; }
                    var pIdx = parseInt(slotBtn.getAttribute('data-lm-pview-idx') || '', 10);
                    if (pIdx >= 0) inspect(pIdx);
                }
            });
        }
        var html = navHtml + detailHtml;
        if (head.innerHTML !== html) head.innerHTML = html;
        if (idx === null) {
            restorePanels(panels);
            return;
        }
        var note = L('game2.pacc.viewP1Below');
        panels.each(function (this: HTMLElement) {
            if (!this.classList.contains('lm-pview-p1')) {
                this.classList.add('lm-pview-p1');
                this.setAttribute('data-lm-pview-title', this.getAttribute('title') || '');
                this.setAttribute('data-lm-pview-prior', JSON.stringify([this.hasAttribute('inert'), this.getAttribute('aria-disabled')]));
            }
            this.setAttribute('inert', '');
            this.setAttribute('aria-disabled', 'true');
            if (this.getAttribute('title') !== note) this.setAttribute('title', note);
        });
    }
    if (window.LMEvents && typeof window.LMEvents.on === 'function') {
        window.LMEvents.on('playerAdded', viewApply);
        window.LMEvents.on('playerRemoved', viewApply);
        window.LMEvents.on('multiboxSwap', viewApply);
    }
    LM.profile.inspect = inspect;
    LM.profile.viewApply = viewApply;

    /* Rebuild storefront/profile when GameConfiguration arrives after initial load */
    document.addEventListener('lm-agar-config-index-ready', function () {
        if (typeof window.initBoostDropdown === 'function') window.initBoostDropdown(true);
        if (typeof window.syncProfileTabUI === 'function') {
            try { window.syncProfileTabUI(); }
            catch (syncError) { console.warn('[LM BOOST] Profile refresh after configuration failed:', syncError); }
        }
        if (typeof window._lmRefreshOpenBoostShop === 'function') {
            try { window._lmRefreshOpenBoostShop(); }
            catch (e) { console.warn('[LM BOOST SHOP] Config refresh failed:', e); }
        }
        if (typeof window._lmRefreshOpenRushShop === 'function') {
            try { window._lmRefreshOpenRushShop(); }
            catch (e) { console.warn('[LM RUSH SHOP] Config refresh failed:', e); }
        }
        if (document.getElementById('lm-premium-potions-modal') && typeof window.showPremiumPotionsModal === 'function') {
            try { window.showPremiumPotionsModal(); }
            catch (e) { console.warn('[LM POTION SHOP] Config refresh failed:', e); }
        }
        if (typeof window.applyAgarVisualConfiguration === 'function') {
            window.applyAgarVisualConfiguration();
        }
    });

    /* DOM ready initialization & click handlers */
    $(document).ready(function () {
        $(document).off('click.lmProfilePotions', '#lm-potions-help-btn').on('click.lmProfilePotions', '#lm-potions-help-btn', /** @param {{ preventDefault(): void, stopPropagation(): void }} e */ function (e: { preventDefault(): void, stopPropagation(): void }) {
            e.preventDefault();
            e.stopPropagation();
            if (typeof window.showPotionsHelpModal === 'function') window.showPotionsHelpModal('rewards');
            else if (typeof window.showPremiumPotionsModal === 'function') window.showPremiumPotionsModal();
            return false;
        });

        var revealFriendsBtnFromData = function () {
            var fl = window._friendListData;
            var hasFriends = /** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).isLoggedIn() && fl && Array.isArray(fl.friends) && fl.friends.length;
            $('#lm-friends-btn').css('display', hasFriends ? '' : 'none');
        };
        var hideFriendsOnReset = function () { $('#lm-friends-btn').css('display', 'none'); };
        document.addEventListener('logout', hideFriendsOnReset);
        document.addEventListener('accountDomainRuntimeReset', hideFriendsOnReset);

        setTimeout(function () {
            if (!initMenuButtons()) syncProfileTabUI();
            revealFriendsBtnFromData();

            /* EVT-5: the 5 s sync runs only while the menu is shown, on the menu's one 5 s clock (#253 A6-06:
             * window.lmMenuClock of app-menu-visibility.js, view 'profile'; #253 A2-04: a menu hidden at the start
             * waits for its show) */
            var tick = function () {
                if (document.hidden) return;
                /* a page without the core detector: the menu check stays as a cheap guard */
                var menu = document.getElementById('overlays');
                if (menu && menu.style.display === 'none') return;
                // The economy panel owns its own countdown. Explicit refreshes
                // and initial construction still synchronize account data immediately.
                if (!initMenuButtons()) syncProfileTabUI(!!(window.lmMenuClock && window.lmMenuClock.has('economy')));
                revealFriendsBtnFromData();
            };
            if (window.lmMenuClock) window.lmMenuClock.every('profile', tick);
        }, 1000);

        $(document).off('click', '#lm-claim-all-btn').on('click', '#lm-claim-all-btn', /** @param {{ preventDefault(): void, stopPropagation(): void }} e @returns {boolean | void} */ function (e: { preventDefault(): void, stopPropagation(): void }): boolean | void {
            e.preventDefault();
            if (!/** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).requireExtendedMenuAccess()) return false;
            if (typeof window.claimAllRewardsAndGifts === 'function') window.claimAllRewardsAndGifts();
        });

        $(document).off('click', '#lm-challenges-btn').on('click', '#lm-challenges-btn', /** @param {{ preventDefault(): void, stopPropagation(): void }} e */ function (e: { preventDefault(): void, stopPropagation(): void }) {
            e.preventDefault();
            if (typeof window.showChallengesModal === 'function') window.showChallengesModal();
        });

        $(document).off('click', '#lm-leagues-btn').on('click', '#lm-leagues-btn', /** @param {{ preventDefault(): void, stopPropagation(): void }} e @returns {boolean | void} */ function (e: { preventDefault(): void, stopPropagation(): void }): boolean | void {
            e.preventDefault();
            if (!/** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).requireExtendedMenuAccess()) return false;
            if (typeof window.showLeaguesModal === 'function') window.showLeaguesModal();
        });

        if (!window._lmFriendsBtnRevealBound) {
            window._lmFriendsBtnRevealBound = true;
            document.addEventListener('friendListUpdate', revealFriendsBtnFromData);
        }

        $(document)
            .off('click.lmFriendsLeague', '#lm-friends-btn')
            .on('click.lmFriendsLeague', '#lm-friends-btn', /** @param {{ preventDefault(): void, stopPropagation(): void }} event */ function (event: { preventDefault(): void, stopPropagation(): void }) {
                event.preventDefault();
                event.stopPropagation();

                if (!/** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).isLoggedIn()) {
                    if (window.toastr) {
                        toastr.error('<b>[' + _lmUE('lmx.ui.tagFriendsLeague') + ']:</b> ' + _lmUE('lmx.ui.friendsLeagueLogin'));
                    }
                    return false;
                }

                if (window._friendListData && window._friendListData.friends &&
                    window._friendListData.friends.length && typeof window.showFriendsModal === 'function') {
                    window.showFriendsModal();
                    return false;
                }

                if (typeof window.showLeaguesModal !== 'function') {
                    console.error('[LM] showLeaguesModal is unavailable.');
                    return false;
                }
                /* showLeaguesModal selects currentLeagueTab synchronously. */
                window.currentLeagueTab = 4;
                window._requestedLeagueTab = 4;
                window.showLeaguesModal();

                return false;
            });

        $(document).off('click', '#lm-daily-deal-btn').on('click', '#lm-daily-deal-btn', /** @param {{ preventDefault(): void, stopPropagation(): void }} e */ function (e: { preventDefault(): void, stopPropagation(): void }) {
            e.preventDefault();
            if (!/** @type {LmAuthApi} */ ((LM.auth) as LmAuthApi).requireExtendedMenuAccess()) return false;
            if (typeof window.openDailyDealsModal !== 'function') {
                if (window.toastr) {
                    toastr.error('<b>[' + _lmUE('lmx.ui.tagOffer') + ']:</b> ' + _lmUE('lmx.ui.offerOpenerNotReady'));
                }
                return false;
            }
            return window.openDailyDealsModal();
        });

        $(document).off('click.lmVanillaSkinShop', '.vanilla-skin-preview').on('click.lmVanillaSkinShop', '.vanilla-skin-preview', /** @param {{ preventDefault(): void, stopPropagation(): void }} e */ function (e: { preventDefault(): void, stopPropagation(): void }) {
            e.preventDefault();
            e.stopPropagation();
            if (typeof window.BeforeSpecialDeals === 'function') window.BeforeSpecialDeals('skins');
            else if (typeof window.SpecialDeals === 'function') window.SpecialDeals('skins');
            else if (window.toastr) toastr.error('<b>[' + _lmUE('lmx.ui.tagShop') + ']:</b> ' + _lmUE('lmx.ui.skinShopNotReady'));
            return false;
        });

        $(document).off('click', '#openShopBtn, .quick-shop').on('click', '#openShopBtn, .quick-shop', /** @param {{ preventDefault(): void, stopPropagation(): void }} e */ function (e: { preventDefault(): void, stopPropagation(): void }) {
            e.preventDefault();
            e.stopPropagation();
            if (typeof window.showShopModal === 'function') window.showShopModal();
        });
    });

    LM.profile.initMenuButtons  = initMenuButtons;
    LM.profile.syncProfileTabUI = syncProfileTabUI;
    window.syncProfileTabUI     = syncProfileTabUI;

    /* The engine announces changed profile data (world/packet-dispatcher.js: the raw 102 login, claim
     * gifts 101, activate rewards 118; proto-account.js: login 11 without the identity refresh) and
     * the profile tab syncs (DEP-D3b); window.syncProfileTabUI stays for the public API. _lmHooks:
     * engine/core/boot/lib-guard.js, loaded before every module */
    if (window._lmHooks) window._lmHooks.on('profileDataChanged', function () { syncProfileTabUI(); });
    /* #240: the account badges follow P1's confirmed login and are current when the menu shows (spect/mb-login.js) */
    if (window._lmHooks) {
        var paccRefresh = function () { if (typeof window.lmMbPaccRefresh === 'function') window.lmMbPaccRefresh(); };
        window._lmHooks.on('profileDataChanged', paccRefresh);
        window._lmHooks.on('menuVisibility', function (d) { if (d.visible) paccRefresh(); });
    }
})();
