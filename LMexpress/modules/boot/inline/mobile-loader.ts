/* The touch controls (LMmobile) on a touch-only device, not on any device with a touchscreen (touch
 * laptops have a mouse). With the Touch controls setting on (touchControls 'on', Hotkeys window) also on a
 * device with a mouse and a touchscreen: LMmobile then shows them at the first touch (_lmTouchHybrid). */
(function (): void {
    interface MobileRuntime {
        matchMedia?: typeof matchMedia;
        toastr?: {error(message: string): unknown};
    }
    const w: MobileRuntime = window;
    var touchOnly = function (): boolean {
        return !!w.matchMedia && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
    };
    var touchScreen = function (): boolean {
        return typeof navigator !== 'undefined' && (navigator.maxTouchPoints || 0) > 0;
    };
    /* the saved Touch controls choice: this runs before the settings load, so it is read from their
     * store (only on a touchscreen with a mouse: nothing is parsed anywhere else) */
    var savedOn = function (): boolean {
        try {
            var s: unknown = JSON.parse(localStorage.getItem('ogarioSettings') || 'null');
            return !!s && typeof s === 'object' && (s as { touchControls?: unknown }).touchControls === 'on';
        } catch (e) { return false; }
    };
    var load = function (): void {
        /* the page's own ?v= (as ogario.v4.js above), so a release never pairs new files with an old LMmobile.js from the cache */
        var _lmv = document.querySelector<HTMLScriptElement>('script[src*="/LMexpress/engine/ogario.v4.js"]');
        var _lmmSrc = 'https://www.legendmod.ml/LMmobile/LMmobile.js' +
            (_lmv ? (/\?v=[^&#]+/.exec(_lmv.src) || [''])[0] : '');
        /* a failed download is tried once more, then the player is told (touch players had no controls
         * and no message); through the one feature loader (feature-loaders.js, loaded above) */
        var _lmmFailed = function (): void {
            if (w.toastr) w.toastr.error(lmT('misc.mobile.loadFailed'));
        };
        const _lmmL: LmLoader | undefined = window._lmLoader;
        if (_lmmL && _lmmL.load) {
            _lmmL.load('mobile', _lmmSrc)
                .catch(function () {
                    /* as before: no retry is a rejection, so the player is told */
                    if (!_lmmL.retry) throw Error('Feature loader without retry');
                    return _lmmL.retry('mobile');
                })
                .catch(_lmmFailed);
        } else {
            var _lmm = document.createElement('script');
            _lmm.charset = 'utf-8';
            _lmm.onerror = _lmmFailed;
            _lmm.src = _lmmSrc;
            document.body.appendChild(_lmm);
        }
    };
    if (touchOnly()) load();
    else if (touchScreen() && savedOn()) { window._lmTouchHybrid = true; load(); }
    /* switched on in the Hotkeys window on a touch laptop: at once, without a reload (once; 'auto' again
     * keeps them until the next start) */
    if (window._lmHooks && !touchOnly()) window._lmHooks.on('settingApplied', function (d) {
        if (d.key !== 'touchControls' || d.value !== 'on' || window._lmTouchHybrid || !touchScreen()) return;
        window._lmTouchHybrid = true;
        load();
    });
})();
