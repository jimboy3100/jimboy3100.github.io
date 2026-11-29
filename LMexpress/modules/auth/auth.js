/* Legend Mod — Canonical account, UID & provider validation.
 *
 * Consolidates the repeated login/UID/Facebook/connection checks from
 * lm_extended_ui.js, skinsAndDeals.js, and LMexpress.js into one source of truth.
 *
 * Exposes on LM.auth:
 *   getAppUser()
 *   isLoggedIn()
 *   getNormalizedUID()
 *   hasValidUID()
 *   isFacebookAccount()
 *   hasServerConnection()
 *   requireExtendedMenuAccess()
 *
 * Backward-compat globals:
 *   window.isFacebookAgarAccount
 *   window._lmExtendedMenuEnabled
 */
(function () {
    'use strict';
    if (window._lmAuthModuleLoaded) return;
    window._lmAuthModuleLoaded = true;

    var LM = window.LM = window.LM || {};
    LM.auth = LM.auth || {};

    function _t(key, vars) {
        if (typeof window._lmUR === 'function') return window._lmUR(key, vars);
        return typeof window.lmT === 'function' ? window.lmT(key, vars) : String(key);
    }

    function _e(key, vars) {
        if (typeof window._lmUE === 'function') return window._lmUE(key, vars);
        if (LM.utils && typeof LM.utils.escapeHtml === 'function') return LM.utils.escapeHtml(_t(key, vars));
        return String(_t(key, vars)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function getAppUser() {
        return (window.application && window.application.user) ||
               (window.legendmod && window.legendmod.user) ||
               {};
    }

    function getNormalizedUID() {
        var uid = typeof window.agarioUID === 'string' ? window.agarioUID.trim() : '';
        if (!uid) return '';
        var normalized = uid.toLowerCase();
        if (uid.length < 8 || uid.indexOf('$') !== -1 || uid === '0' ||
            normalized === 'null' || normalized === 'undefined') {
            return '';
        }
        return uid;
    }

    function isLoggedIn() {
        if (typeof window.checkUserLoggedIn === 'function') {
            return !!window.checkUserLoggedIn();
        }
        if (window.loggedIn === true) return true;

        var u = getAppUser();
        if (u.authenticated === true) return true;

        if (u.userId !== undefined && u.userId !== null) {
            var userId = String(u.userId).trim();
            var norm = userId.toLowerCase();
            if (userId && userId !== '0' && norm !== 'null' && norm !== 'undefined') {
                return true;
            }
        }
        return false;
    }

    function hasValidUID() {
        if (typeof window.checkUserUID === 'function') {
            return !!window.checkUserUID();
        }
        return isLoggedIn() && !!getNormalizedUID();
    }

    /*
     * Determine whether the current authenticated Agar.io account uses Facebook.
     *
     * Do not trust only agarApp.API.isLoggedWithFacebook(): the official bridge can
     * lag behind master.context / application.user during loading, while an affirmative
     * result from the API is accepted immediately.
     */
    function isFacebookAccount() {
        var appUser = (window.application && window.application.user) || {};
        var providerValues = [
            window.master && window.master.context,
            appUser.context,
            appUser.realm,
            appUser.loginProvider,
            appUser.authProvider,
            window.agarApp && window.agarApp.storageInfo && window.agarApp.storageInfo.context
        ];

        try {
            if (window.agarApp && window.agarApp.API &&
                typeof window.agarApp.API.isLoggedWithFacebook === 'function' &&
                window.agarApp.API.isLoggedWithFacebook() === true) {
                return true;
            }
        } catch (facebookApiError) {
            console.warn('[AUTH] Official Facebook provider check failed:', facebookApiError);
        }

        for (var i = 0; i < providerValues.length; i++) {
            var value = providerValues[i];
            if (value === undefined || value === null) continue;
            var normalized = String(value).trim().toLowerCase();
            if (normalized === 'facebook' || normalized.indexOf('facebook') !== -1) {
                return true;
            }
        }

        if (appUser.facebookId !== undefined && appUser.facebookId !== null &&
            String(appUser.facebookId).trim() !== '') {
            return true;
        }

        return !!(window.facebookUser || window.fbLoggedIn === true);
    }

    function hasServerConnection() {
        return !!(
            (window.core && window.core.proxyMobileData) ||
            (window.application && typeof window.application.sendProto === 'function') ||
            window.legendmod
        );
    }

    /**
     * Shared guard for extended account menu actions: logged in AND valid UID.
     * Shows a toastr error when access is blocked.
     */
    function requireExtendedMenuAccess() {
        if (!isLoggedIn() || !hasValidUID()) {
            if (window.toastr) {
                toastr.error(
                    '<b>[' + _e('lmx.ui.tagLoginRequired') + ']:</b> ' +
                    (window._lmLoginHint ? window._lmLoginHint() : _e('lmx.ui.loginPlayFirst'))
                );
            }
            return false;
        }
        return true;
    }

    LM.auth.getAppUser               = getAppUser;
    LM.auth.getNormalizedUID         = getNormalizedUID;
    LM.auth.isLoggedIn               = isLoggedIn;
    LM.auth.hasValidUID              = hasValidUID;
    LM.auth.isFacebookAccount        = isFacebookAccount;
    LM.auth.hasServerConnection      = hasServerConnection;
    LM.auth.requireExtendedMenuAccess = requireExtendedMenuAccess;

    window.isFacebookAgarAccount  = isFacebookAccount;
    window._lmExtendedMenuEnabled = requireExtendedMenuAccess;
})();
