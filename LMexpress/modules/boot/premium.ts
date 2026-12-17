// @ts-check
/* Legacy Premium grants, giveaway checks, and website Social ID helper.
 * Extracted from LMexpress.js (L60-83, L504-597, L4420-4432).
 *
 * IMPORTANT: Must load BEFORE boot-state.js increments localStorage "timesopened",
 * so _lmLegacyPremiumCheck(localStorage) accurately detects pre-2026-11-28 browsers.
 */
(function () {
    'use strict';
    if (window._lmBootPremiumLoaded) return;
    window._lmBootPremiumLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.boot = LM.boot || {};

    var xT = window._lmxT || String;
    var esc = function (s: unknown): string { var e = LM.utils && LM.utils.escapeHtml; return typeof e === "function" ? e(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); }; /* owner: utils/html-escape.js */

    /* Thanks to the players of the builds before 2026-11-28: once per browser (lmLegacyCheck = date of
     * the check), a browser with Legend Mod data of an earlier build gets a permanent Premium licence. */
    /** @param {Storage} ls */
    function _lmLegacyPremiumCheck(ls: Pick<Storage, 'getItem' | 'setItem'>) {
        try {
            if (ls.getItem('lmLegacyCheck') !== null) return false;
            var lic = ls.getItem('proLicenceUID');
            var premium = !!lic && lic !== 'null' && lic.indexOf('Give') === -1 && lic.indexOf('MegaFFA') === -1;
            var usedBefore = ls.getItem('timesopened') !== null;
            ls.setItem('lmLegacyCheck', new Date().toISOString().slice(0, 10));
            if (!usedBefore || premium) return false;
            ls.setItem('proLicenceUID', 'permanent');
            return true;
        } catch (e) { return false; }
    }

    /** @param {number} tries */
    function _lmLegacyPremiumToast(tries: number) {
        /* lmT: languages/lm-i18n.js may not have loaded yet (optional here: the check is real) */
        if (window.toastr && /** @type {{ lmT?: unknown }} */ ((window) as { lmT?: unknown }).lmT) {
            try {
                toastr.warning(_lmxT('pkg.legpremw.thanks'), '', { timeOut: 20000, extendedTimeOut: 20000 }).css('width', '350px');
            } catch (e) { }
        } else if (tries < 20) {
            setTimeout(function () { _lmLegacyPremiumToast(tries + 1); }, 500);
        }
    }

    /* blocked storage (a third-party frame, a strict privacy mode) throws already on reading
     * window.localStorage: no check then, and no licence, as with nothing stored */
    /* #269: through the one stored document (timesopened is a section of it; any other key is the storage itself) */
    var _lmLs: Pick<Storage, 'getItem' | 'setItem'> | null = null;
    try { _lmLs = window.lmStore || localStorage; } catch (e) { }
    if (_lmLs && _lmLegacyPremiumCheck(_lmLs)) _lmLegacyPremiumToast(0);

    window.proLicenceUID = window.lmUtil.lsGet('proLicenceUID');
    if (window.proLicenceUID == 'null') window.proLicenceUID = null;
    /* #266 FX-BOOT-12: a stored MegaFFA licence is no licence (the legacy check ignores it too): dropped here, at
     * load, and stored as 'null' (as setItem stored it); boot/init.js no longer corrects it later */
    if (window.proLicenceUID && String(window.proLicenceUID).includes('MegaFFA')) {
        window.proLicenceUID = null;
        window.lmUtil.lsSet('proLicenceUID', 'null');
    }

    /* The discreet "Premium Legend Mod Account" line at the top of the Profiles tab (#profile) while a
     * licence of any kind is held; removed without one. Built with textContent only (data-i18n keeps
     * the chosen language). Run on every licence change (here and boot/init.js) and by the Profiles
     * tab sync (profile/profile-sync.js), which runs once the tab exists.
     * A Delta supporter (LM.delta.supporter, protocols/deltio.ts) gets the same line with a "Delta supporter"
     * badge, cosmetic only: no licence is stored or granted. */
    function _lmPremiumMark() {
        if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
        var mark = document.getElementById('lm-premium-mark');
        var dl = window.LM && window.LM.delta, supporter = !!(dl && dl.supporter);
        if (!window.proLicenceUID && !supporter) {
            if (mark && mark.parentNode) mark.parentNode.removeChild(mark);
            return;
        }
        if (mark) _lmDeltaBadge(mark, supporter);
        var tab = document.getElementById('profile');
        if (!tab || (mark && mark.parentNode === tab)) return;
        if (!mark) {
            mark = document.createElement('div');
            mark.id = 'lm-premium-mark';
            mark.style.cssText = 'font-size:10px;line-height:1.4;text-align:center;opacity:.6;margin:2px 0 4px;letter-spacing:.3px;pointer-events:none;';
            var star = document.createElement('i');
            star.className = 'fa fa-star menu-main-color';
            star.setAttribute('aria-hidden', 'true');
            var text = document.createElement('span');
            text.setAttribute('data-i18n', 'lmx.ui.premiumAccount');
            text.textContent = xT('lmx.ui.premiumAccount');
            mark.appendChild(star);
            mark.appendChild(document.createTextNode(' '));
            mark.appendChild(text);
            _lmDeltaBadge(mark, supporter);
        }
        tab.insertBefore(mark, tab.firstChild);
    }
    /* the "Delta supporter" badge at the end of the Premium line, while LM.delta.supporter */
    function _lmDeltaBadge(mark: HTMLElement, on: boolean) {
        var badge = document.getElementById('lm-premium-delta');
        if (!on) { if (badge && badge.parentNode) badge.parentNode.removeChild(badge); return; }
        if (badge) return;
        badge = document.createElement('span');
        badge.id = 'lm-premium-delta';
        badge.style.cssText = 'display:inline-block;margin-left:6px;padding:0 5px;border:1px solid currentColor;border-radius:8px;';
        badge.setAttribute('data-i18n', 'lmx.ui.deltaSupporter');
        badge.textContent = xT('lmx.ui.deltaSupporter');
        mark.appendChild(badge);
    }

    function PremiumUsers() {
        if (typeof ProLicenceUsersTable === 'undefined' || !ProLicenceUsersTable || !ProLicenceUsersTable.ProLicenceUsers) {
            // The optional table may arrive after the initial UID check. Retry
            // the existing entitlement check, not the moderation/account flow.
            var table = document.querySelector('script[data-lmx-independent="licence-table"][src]');
            if (table) table.addEventListener('load', PremiumUsers, { once: true });
            return;
        }
        var before = window.proLicenceUID;
        try {
            if (!window.proLicenceUID || window.proLicenceUID.includes('Give')) {
                if (window.agarioUID && ProLicenceUsersTable.ProLicenceUsers[window.agarioUID]) {
                    if (ProLicenceUsersTable.ProLicenceUsers[window.agarioUID].reason.includes('Give')) {
                        var todayYYYYMMDD = parseInt(new Date().toISOString().slice(0, 10).replace(/-/g, ''), 10);
                        var giveawayReason = String(ProLicenceUsersTable.ProLicenceUsers[window.agarioUID].reason || '');
                        var expDateText = String(giveawayReason.split('@')[1] || '').replace(/\D/g, '');
                        var expDate = parseInt(expDateText, 10);

                        if (expDateText.length !== 8 || !isFinite(expDate)) {
                            console.warn('[Premium] Invalid giveaway expiration date:', giveawayReason);
                        } else if (expDate < todayYYYYMMDD && window.proLicenceUID) {
                            window.proLicenceUID = null;
                            localStorage.removeItem('proLicenceUID');
                            toastr.warning(_lmxT('lmx.ex.giveawayEnded')).css('width', '350px');
                        } else if (expDate >= todayYYYYMMDD) {
                            if (!window.proLicenceUID) {
                                window.proLicenceUID = 'Give';
                                localStorage.setItem('proLicenceUID', window.proLicenceUID);
                                toastr.warning(
                                    _lmxT('lmx.ex.giveawayUntil', [
                                        expDateText.slice(0, 4) + '/' + expDateText.slice(4, 6) + '/' + expDateText.slice(6, 8)
                                    ])
                                ).css('width', '350px');
                            }
                        }
                    } else {
                        window.proLicenceUID = ProLicenceUsersTable.ProLicenceUsers[window.agarioUID].reason;
                        localStorage.setItem('proLicenceUID', window.proLicenceUID);
                        toastr.warning(_lmxT('lmx.ex.premiumStored')).css('width', '350px');
                    }
                } else if (window.agarioUID && window.proLicenceUID && window.proLicenceUID.includes('Give') &&
                    ProLicenceUsersTable && ProLicenceUsersTable.ProLicenceUsers) {
                    window.proLicenceUID = null;
                    localStorage.removeItem('proLicenceUID');
                    toastr.warning(_lmxT('lmx.ex.giveawayEnded')).css('width', '350px');
                }
                localStorage.setItem('proLicenceUID', String(window.proLicenceUID));   /* null: 'null', as setItem stored it */
            }
        } finally {
            if (before !== window.proLicenceUID) _lmPremiumMark();
        }
    }

    function PremiumUsersLMscore() {
        var before = window.proLicenceUID;
        try {
            if (!window.proLicenceUID) {
                window.proLicenceUID = 'permanent';
                localStorage.setItem('proLicenceUID', 'permanent');
                toastr.warning(xT('lmx.ex.premiumByLevel', [esc(window.LMscore)])).css('width', '350px');
            }
        } finally {
            if (before !== window.proLicenceUID) _lmPremiumMark();
        }
    }

    LM.boot.checkLegacyPremium = _lmLegacyPremiumCheck;
    LM.boot.toastLegacyPremium = _lmLegacyPremiumToast;
    LM.boot.premiumUsers       = PremiumUsers;
    LM.boot.premiumUsersScore  = PremiumUsersLMscore;
    LM.boot.premiumMark        = _lmPremiumMark;

    if (typeof window._lmLegacyPremiumCheck !== 'function') window._lmLegacyPremiumCheck = _lmLegacyPremiumCheck;
    if (typeof window._lmLegacyPremiumToast !== 'function') window._lmLegacyPremiumToast = _lmLegacyPremiumToast;
    if (typeof window.PremiumUsers !== 'function')          window.PremiumUsers          = PremiumUsers;
    if (typeof window.PremiumUsersLMscore !== 'function')   window.PremiumUsersLMscore   = PremiumUsersLMscore;
})();
