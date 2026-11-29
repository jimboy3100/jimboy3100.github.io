/* Legend Mod — object comparison utilities.
 *
 * Extracts:
 *   isEquivalent(a, b)  (LMexpress.js L7213) — shallow property comparison
 *   isObject(val)       (LMexpress.js L7332) — plain-object check
 *
 * Both are dead code in the current frozen file (zero callers) but are
 * provided here for any future module that needs them.
 *
 * Exposes:
 *   LM.utils.isEquivalent(a, b)
 *   LM.utils.isObject(val)
 */
(function () {
    'use strict';
    if (window._lmObjectUtilsLoaded) return;
    window._lmObjectUtilsLoaded = true;

    var LM = window.LM || (window.LM = {});
    LM.utils = LM.utils || {};

    /**
     * Shallow property equality check.
     * @param {Object} a
     * @param {Object} b
     * @returns {boolean}
     */
    function isEquivalent(a, b) {
        if (a === b) return true;
        if (!a || !b) return false;
        var aProps = Object.getOwnPropertyNames(a);
        var bProps = Object.getOwnPropertyNames(b);
        if (aProps.length !== bProps.length) return false;
        for (var i = 0; i < aProps.length; i++) {
            if (a[aProps[i]] !== b[aProps[i]]) return false;
        }
        return true;
    }

    /**
     * Check if a value is a plain object (not null, not an array).
     * @param {*} val
     * @returns {boolean}
     */
    function isObject(val) {
        return val !== null && typeof val === 'object' && !Array.isArray(val);
    }

    LM.utils.isEquivalent = isEquivalent;
    LM.utils.isObject     = isObject;
})();
