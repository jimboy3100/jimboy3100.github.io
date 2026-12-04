/* Historical game startup compatibility. Distinguish the old page's
 * throwing behavior from the current page's guarded storage operation. */
(function (): void {
    const mode = document.currentScript?.getAttribute('data-lm-startup');
    if (mode === 'legacy') {
        delete localStorage['s/s'];
    } else if (mode === 'current') {
        try {
            delete localStorage['s/s'];
        } catch (e) {
            console.log('[Legend] localStorage is not available', e);
        }
    }
})();
