// @ts-check
/* shop-i18n.js — Shop-specific i18n helper functions.
 *
 * Extracts: _lmsdT, _lmsdEsc, _lmsdE, lmShopT, lmShopTH, lmShopSpan,
 * lmShopAttr, lmShopMsg.
 *
 * These tiny wrappers delegate to window.lmT (the main i18n engine)
 * and are used by every shop function in skinsAndDeals.js.
 */
(function () {
    'use strict';
    if (window._lmShopI18nLoaded) return;
    window._lmShopI18nLoaded = true;

    /* window.LM as this area sees it (types/shop.d.ts LmShopModules): the namespace below is made here, the
     * theme/ui/auth/utils owners load before this file in every loader list that has it */
    var LM = /** @type {LmShopModules} */ (window.LM || (window.LM = {}));
    LM.shop = LM.shop || {};

    /** @param {string} key @param {LmShopI18nVars} [vars] @returns {string} */
    function _lmsdT(key, vars) {
        return window.lmT ? window.lmT(key, vars) : String(key);
    }

    /** @param {unknown} s @returns {string} */
    function _lmsdEsc(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    /** @param {string} key @param {LmShopI18nVars} [vars] @returns {string} */
    function _lmsdE(key, vars) {
        return _lmsdEsc(_lmsdT(key, vars));
    }

    /** @param {string} name a key below lmx.sd. @param {LmShopI18nVars} [vars] @returns {string} */
    function lmShopT(name, vars) {
        return _lmsdT('lmx.sd.' + name, vars); // i18n-ok: short-name form for other scripts
    }

    /** @param {string} name a key below lmx.sd. @param {LmShopI18nVars} [vars] @returns {string} */
    function lmShopTH(name, vars) {
        return _lmsdE('lmx.sd.' + name, vars); // i18n-ok: short-name form for other scripts
    }

    /** @param {string} key @param {LmShopI18nVars} [vars] @returns {string} */
    function lmShopSpan(key, vars) {
        return '<span data-i18n="' + key + '"' +
            (vars != null ? ' data-i18n-vars="' + _lmsdEsc(JSON.stringify(typeof vars === 'object' ? vars : [vars])) + '"' : '') +
            '>' + _lmsdE(key, vars) + '</span>';
    }

    /** @param {string} attr @param {string} key @returns {string} */
    function lmShopAttr(attr, key) {
        return ' ' + attr + '="' + _lmsdE(key) + '" data-i18n-' + attr + '="' + key + '"';
    }

    /** @type {Record<string, string>} */
    var _SD_TAGS = {
        shop: 'lmx.sd.tagShop', upload: 'lmx.sd.tagUpload',
        skin: 'lmx.sd.tagSkin', server: 'lmx.sd.tagServer',
        error: 'lmx.sd.tagError'
    };

    /** @param {string} tag a _SD_TAGS key (others: shop) @param {string} key @param {LmShopI18nVars} [vars]
     *  @param {boolean} [html] the text is HTML already @returns {string} */
    function lmShopMsg(tag, key, vars, html) {
        return '<b>' + _lmsdE(_SD_TAGS[tag] || _SD_TAGS.shop) + ':</b> ' +
            (html ? _lmsdT(key, vars) : _lmsdE(key, vars));
    }

    /* ---- Register on namespace ---- */
    LM.shop.t         = _lmsdT;
    LM.shop.esc       = _lmsdEsc;
    LM.shop.te        = _lmsdE;
    LM.shop._lmsdT    = _lmsdT;
    LM.shop._lmsdEsc  = _lmsdEsc;
    LM.shop._lmsdE    = _lmsdE;
    LM.shop.shopT     = lmShopT;
    LM.shop.shopTH    = lmShopTH;
    LM.shop.span      = lmShopSpan;
    LM.shop.attr      = lmShopAttr;
    LM.shop.msg       = lmShopMsg;
    LM.shop.lmShopMsg = lmShopMsg;

    /* Backward-compat window globals */
    /** @type {Record<string, Function>} */
    var globals = {
        _lmsdT: _lmsdT, _lmsdEsc: _lmsdEsc, _lmsdE: _lmsdE,
        lmShopT: lmShopT, lmShopTH: lmShopTH, lmShopSpan: lmShopSpan,
        lmShopAttr: lmShopAttr, lmShopMsg: lmShopMsg
    };
    for (var name in globals) {
        if (Object.prototype.hasOwnProperty.call(globals, name)) {
            if (typeof window[name] === 'undefined') {
                window[name] = globals[name];
            }
        }
    }
})();
