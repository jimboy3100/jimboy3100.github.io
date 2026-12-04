// @ts-check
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
    var LM: LmModules = window.LM || (window.LM = {});
    LM.utils = LM.utils || {};
    /* Shallow property equality check.
 * * * */
    function isEquivalent(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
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
    /* Check if a value is a plain object (not null, not an array).
 * * */
    function isObject(val: unknown): boolean {
        return val !== null && typeof val === 'object' && !Array.isArray(val);
    }
    interface JointConstructor {
        new (): object;
        apply(receiver: object): unknown;
    }
    interface JointResult extends JointConstructor {
        (): void;
    }
    /* The original helper consumes its input array and returns an ordinary
     * function which is also constructible. Preserve its legacy apply/new
     * ordering and its deferred errors for too-short arrays. */
    function joint(a: JointConstructor[]): JointResult {
        var b = a[a.length - 1];
        a.pop();
        var next = a.length > 1 ? joint(a) : a[0];
        // Ordinary function expressions have [[Construct]] in JavaScript.
        return function () {
            b.apply(new next());
        } as JointResult;
    }
    LM.utils.isEquivalent = isEquivalent;
    LM.utils.isObject     = isObject;
    LM.utils.joint        = joint;
    if (typeof window.isEquivalent !== 'function') window.isEquivalent = isEquivalent;
    if (typeof window.isObject !== 'function')     window.isObject     = isObject;
    if (typeof window.joint !== 'function')        window.joint        = joint;
})();
