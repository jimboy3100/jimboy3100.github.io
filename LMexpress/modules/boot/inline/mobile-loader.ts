/* A touch-only device, not any device with a touchscreen (touch laptops have a mouse). */
(function (): void {
    interface MobileRuntime {
        matchMedia?: typeof matchMedia;
        toastr?: {error(message: string): unknown};
    }
    const w: MobileRuntime = window;
    if (w.matchMedia && matchMedia('(pointer: coarse)').matches &&
        !matchMedia('(any-pointer: fine)').matches) {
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
    }
})();
