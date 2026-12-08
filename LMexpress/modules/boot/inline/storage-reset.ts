/* Historical game startup compatibility: the game page's guarded removal of the old s/s storage key
 * (the old LMexpress.html ran an unguarded legacy mode; it is a redirect to play.html since 2026-12-08). */
(function (): void {
    const mode = document.currentScript?.getAttribute('data-lm-startup');
    if (mode !== 'current') return;
    try {
        delete localStorage['s/s'];
    } catch (e) {
        console.log('[Legend] localStorage is not available', e);
    }
})();
