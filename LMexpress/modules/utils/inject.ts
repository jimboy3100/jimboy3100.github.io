// @ts-check
/* Inject Helper — shared inject(type, code) function from LMexpress.js (L3198-3212).
 * Used by StartEditGameNames and other places to inject JS/CSS into the page.
 *
 * Also includes CutNameConflictwithMessageFunction (L3194-3196).
 *
 * Load order: after _namespace.js, before LMexpress.js.
 */
(function () {
    'use strict';
    if (window._lmInjectLoaded) return;
    window._lmInjectLoaded = true;

    var LM: LmModules = window.LM = window.LM || {};
    LM.utils = LM.utils || {};

    /**
     * Inject JavaScript or CSS into the page.
     * @param {string} type  'javascript' or 'stylesheet'
     * @param {string} code  The code/CSS to inject
     */
    function inject(type: string, code: string): void {
        var el: HTMLScriptElement | HTMLStyleElement;
        switch (type) {
            case 'javascript':
                el = document.createElement('script');
                el.type = 'text/javascript';
                el.appendChild(document.createTextNode(code));
                break;
            case 'stylesheet':
                el = document.createElement('style');
                el.type = 'text/css';
                el.appendChild(document.createTextNode(code));
                break;
            default:
                return;
        }
        (document.head || document.documentElement).appendChild(el);
    }

    /* ---- Backward compat globals ---- */
    if (typeof window.inject === 'undefined') window.inject = inject;
    if (typeof window.CutNameConflictwithMessageFunction === 'undefined') {
        window.CutNameConflictwithMessageFunction = function () {
            return window.CutNameConflictwithMessage = true;
        };
    }

    /* ---- Public API ---- */
    LM.utils.inject = inject;
})();
