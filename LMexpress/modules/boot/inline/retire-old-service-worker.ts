/* Preserve exact legacy registration and cache retirement scope. */
(function (w: Window): void {
    const OLD_CACHES = ['legendmod-v1', 'lm-static-v1'];
    const RELOAD_FLAG = 'lmx-legacy-sw-reloaded';
    function isLegacySwUrl(url: string, origin: string): boolean {
        return url.indexOf(origin + '/') === 0 &&
            /^\/(lib\/)?sw\.js(\?|#|$)/.test(url.slice(origin.length));
    }
    function retire(nav: Navigator, store: CacheStorage | undefined, origin: string): Promise<number> {
        if (!nav || !nav.serviceWorker || !nav.serviceWorker.getRegistrations)
            return Promise.resolve(0);
        var ctrl = nav.serviceWorker.controller;
        var legacyControlled = !!(ctrl && typeof ctrl.scriptURL === 'string' && isLegacySwUrl(ctrl.scriptURL, origin));
        return nav.serviceWorker.getRegistrations().then(function (regs) {
            var old = regs.filter(function (r) {
                var sw = r.active || r.waiting || r.installing;
                var url = (sw && sw.scriptURL) || '';
                return isLegacySwUrl(url, origin);
            });
            var jobs: Promise<boolean>[] = old.map(function (r) { return r.unregister(); });
            if (store && store.delete) OLD_CACHES.forEach(function (n) {
                jobs.push(store.delete(n));
            });
            return Promise.all(jobs).then(function () {
                if (legacyControlled && old.length > 0 && w.location && typeof w.location.reload === 'function') {
                    var status = (w as Window & { _lmBootStatus?: { stage?: string; menuPresent?: boolean } })._lmBootStatus;
                    var healthy = !!(status && status.stage === 'ready' && status.menuPresent);
                    if (!healthy) {
                        var already = false;
                        try { already = w.sessionStorage && w.sessionStorage.getItem(RELOAD_FLAG) === '1'; } catch (_) { already = true; }
                        if (!already) {
                            try { if (w.sessionStorage) w.sessionStorage.setItem(RELOAD_FLAG, '1'); } catch (_) {}
                            w.location.reload();
                        }
                    }
                }
                return old.length;
            });
        });
    }
    w.addEventListener('load', function () {
        setTimeout(function () {
            try { retire(w.navigator, w.caches, w.location.origin).catch(function () {}); }
            catch (_) {}
        }, 3000);
    });
})(window);
