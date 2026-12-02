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

    var _ue = window._lmUE || String;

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
        if (bannerEl && bannerEl.dataset.token === token) return;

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

        bannerEl.dataset.token = token;
        var displayToken = LM.utils && LM.utils.escapeHtml
            ? /** @type {(v: unknown) => string} */ ((LM.utils.escapeHtml) as (v: unknown) => string)(token.length > 20 ? (token.substring(0, 18) + '...') : token)
            : $('<div>').text(token.length > 20 ? (token.substring(0, 18) + '...') : token).html();

        bannerEl.innerHTML =
            '<a id="legendAdAnchor3" href="#" onclick="window.claimPromoBannerReward(); return false;" style="display:block;text-decoration:none;">' +
                '<div id="lm-promo-banner-title" style="color:#00ff88;font-size:13px;font-weight:800;margin-top:6px;text-shadow:0 1px 3px #000;letter-spacing:0.5px;">' +
                    '🎁 ' + _ue('lmx.ui.redeemPromo', ['\u0001']).replace('\u0001', displayToken) +
                '</div>' +
            '</a>';
    }

    function claimPromoBannerReward() {
        var token = window.currentPromoToken || parseRewardToken(window.location.href);
        if (!token) {
            if (window.toastr) toastr.warning('<b>[' + _ue('lmx.ui.tagPromo') + ']:</b> ' + _ue('lmx.ui.noPromoToken'));
            return;
        }
        if (typeof window.validateShopIntegrity === 'function' && !window.validateShopIntegrity('claim promo reward')) {
            return;
        }

        var titleEl = document.getElementById('lm-promo-banner-title');
        if (titleEl) titleEl.innerHTML = '🎁 ' + _ue('lmx.ui.claimingPromo');

        if (typeof window.activateRewardLink === 'function') {
            window.activateRewardLink(token);
        }

        setTimeout(function () {
            if (titleEl) titleEl.innerHTML = '✨ ' + _ue('lmx.ui.promoSent');
        }, 1500);
    }

    LM.profile.parseRewardToken        = parseRewardToken;
    LM.profile.renderPromoRewardBanner = renderPromoRewardBanner;
    LM.profile.claimPromoBannerReward  = claimPromoBannerReward;

    if (typeof window.parseRewardToken !== 'function') window.parseRewardToken = parseRewardToken;
    window.renderPromoRewardBanner = renderPromoRewardBanner;
    window.claimPromoBannerReward  = claimPromoBannerReward;
})();
