/* Preserve exact legacy registration and cache retirement scope. */
(function (w: Window): void {
    const OLD_CACHES = ['legendmod-v1', 'lm-static-v1'];
    function retire(nav: Navigator, store: CacheStorage | undefined, origin: string): Promise<number> {
        if (!nav || !nav.serviceWorker || !nav.serviceWorker.getRegistrations)
            return Promise.resolve(0);
        return nav.serviceWorker.getRegistrations().then(function (regs) {
            var old = regs.filter(function (r) {
                var sw = r.active || r.waiting || r.installing;
                var url = (sw && sw.scriptURL) || '';
                return url.indexOf(origin + '/') === 0 &&
                    /^\/(lib\/)?sw\.js(\?|#|$)/.test(url.slice(origin.length));
            });
            var jobs: Promise<boolean>[] = old.map(function (r) { return r.unregister(); });
            if (store && store.delete) OLD_CACHES.forEach(function (n) {
                jobs.push(store.delete(n));
            });
            return Promise.all(jobs).then(function () { return old.length; });
        });
    }
    w.addEventListener('load', function () {
        setTimeout(function () {
            try { retire(w.navigator, w.caches, w.location.origin).catch(function () {}); }
            catch (_) {}
        }, 3000);
    });
})(window);
