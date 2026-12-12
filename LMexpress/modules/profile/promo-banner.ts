// @ts-check
/* Legend Mod — Promo Reward Token Banner (?awardToken=...).
 *
 * Exposes on LM.profile + window.* globals:
 *   parseRewardToken(href)
 *   renderPromoRewardBanner()
 *   claimPromoBannerReward()
 */
(function () {
    'use strict';
    if (window._lmPromoBannerLoaded) return;
    window._lmPromoBannerLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM = window.LM || {};
    LM.profile = LM.profile || {};

    var _ur = window._lmUR || String;
    var _lmUE = window._lmUE || String;

    /** @param {string} href */
    function parseRewardToken(href: string) {
        /** @param {unknown} u */
        function pick(u: unknown) {
            if (!u) return '';
            try { return new URL(String(u), location.href).searchParams.get('awardToken') || ''; }
            catch (e) { return ''; }
        }
        var token = pick(href);
        if (!token) {
            try { token = pick(localStorage.getItem('url')); } catch (e) { token = ''; }
        }
        return /^[A-Za-z0-9._~-]{3,256}$/.test(token) ? token : '';
    }

    function renderPromoRewardBanner() {
        var profileTab = $('#profile');
        if (!profileTab.length) return;

        var token = window.currentPromoToken || parseRewardToken(window.location.href);
        var bannerEl = document.getElementById('lm-promo-reward-banner');
        if (!token || token.length < 3 || token.indexOf('agar.io') !== -1 || token.indexOf('http') === 0) {
            if (bannerEl) bannerEl.remove();
            return;
        }

        window.currentPromoToken = token;
        if (bannerEl && bannerEl.dataset['token'] === token) return;

        var profilePanels = profileTab.find('.agario-profile-panel').not('#exp-bar');
        var targetContainer = profilePanels.length ? profilePanels.first() : profileTab;

        if (!bannerEl) {
            bannerEl = document.createElement('div');
            bannerEl.id = 'lm-promo-reward-banner';
            bannerEl.style.cssText =
                'margin:10px 0;border-radius:var(--lm-radius,6px);overflow:hidden;background:rgba(0,0,0,0.5);' +
                'border:1px solid rgba(255,255,255,0.2);box-shadow:0 4px 12px rgba(0,0,0,0.5);text-align:center;' +
                'padding:6px;clear:both;width:100%;box-sizing:border-box;transition:transform 0.2s ease-in-out;';

            if (targetContainer.find('#lm-extended-menu-btns').length) {
                targetContainer.find('#lm-extended-menu-btns').after(bannerEl);
            } else {
                targetContainer.prepend(bannerEl);
            }
        }

        bannerEl.dataset['token'] = token;
        var shortToken = token.length > 20 ? (token.substring(0, 18) + '...') : token;
        var anchor = document.createElement('a');
        anchor.id = 'legendAdAnchor3';
        anchor.href = '#';
        anchor.style.cssText = 'display:block;text-decoration:none;';
        anchor.onclick = function () { claimPromoBannerReward(); return false; };
        var titleDiv = document.createElement('div');
        titleDiv.id = 'lm-promo-banner-title';
        titleDiv.style.cssText = 'color:#00ff88;font-size:13px;font-weight:800;margin-top:6px;text-shadow:0 1px 3px #000;letter-spacing:0.5px;';
        titleDiv.textContent = '🎁 ' + _ur('lmx.ui.redeemPromo', [shortToken]);
        anchor.appendChild(titleDiv);
        bannerEl.replaceChildren(anchor);
    }

    function claimPromoBannerReward() {
        var token = window.currentPromoToken || parseRewardToken(window.location.href);
        if (!token) {
            if (window.toastr) toastr.warning('<b>[' + _lmUE('lmx.ui.tagPromo') + ']:</b> ' + _lmUE('lmx.ui.noPromoToken'));
            return;
        }
        if (typeof window.validateShopIntegrity === 'function' && !window.validateShopIntegrity('claim promo reward')) {
            return;
        }

        var titleEl = document.getElementById('lm-promo-banner-title');
        var idleText = titleEl ? titleEl.textContent : '';
        if (titleEl) titleEl.textContent = '🎁 ' + _ur('lmx.ui.claimingPromo');

        /* 'sent' only when the request left (true): a refused or missing send (no login, no
         * connection, no application) gives the banner back for another try (#146 B63) */
        var sent = false;
        try { sent = typeof window.activateRewardLink === 'function' && window.activateRewardLink(token) === true; }
        catch (e) { sent = false; }
        if (!sent) {
            if (titleEl) titleEl.textContent = idleText;
            return;
        }

        var bannerEl = document.getElementById('lm-promo-reward-banner');
        setTimeout(function () {
            /* the same banner, still on the page and still for this token */
            if (!titleEl || !titleEl.isConnected || !bannerEl || bannerEl.dataset['token'] !== token) return;
            titleEl.textContent = '✨ ' + _ur('lmx.ui.promoSent');
        }, 1500);
    }

    LM.profile.parseRewardToken        = parseRewardToken;
    LM.profile.renderPromoRewardBanner = renderPromoRewardBanner;
    LM.profile.claimPromoBannerReward  = claimPromoBannerReward;

    if (typeof window.parseRewardToken !== 'function') window.parseRewardToken = parseRewardToken;
    window.renderPromoRewardBanner = renderPromoRewardBanner;
    window.claimPromoBannerReward  = claimPromoBannerReward;
})();
