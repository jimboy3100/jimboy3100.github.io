// @ts-check
// writer.js for Legend Express Agar.io Extension
/*MIT License*/

/*
 * Runs in agar.io's own page world (manifest "world": "MAIN"), before content.js. content.js runs in the
 * extension's isolated world, where Firefox refuses document.open() on agar.io's page ("The operation
 * is insecure"), so content.js hands every page it writes over agar.io's to this script. Cancelling the
 * event claims the request; a result attribute acknowledges a completed write. document.open() drops every listener of the
 * window, so this one is added again after each page.
 */
(function () {
    var EVENT = 'lmx-write-page';
    var RESULT = 'data-lmx-write-result';
    /** @param {Event} e */
    function onWrite(e: Event) {
        var html = /** @type {CustomEvent} content.js dispatches lmx-write-page as one; the detail is checked next */ ((e) as CustomEvent).detail;
        if (typeof html !== 'string') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        try {
            document.open();
            document.write(html);
            document.close();
            // Cancellation alone is not success. Acknowledge only after all three calls return.
            document.documentElement.setAttribute(RESULT, 'ok');
        } catch (e) {
            console.error('[LMexpress] Page writer failed', e);
        } finally {
            listen();
        }
    }
    function listen() {
        window.addEventListener(EVENT, onWrite, true);
    }
    listen();
})();
