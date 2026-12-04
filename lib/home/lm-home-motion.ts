/* Native source of index.html inline region: motion. */
(function () {
            function syncMotion() {
                document.body.classList.toggle('lm-ambient-paused', document.hidden);
            }
            document.addEventListener('visibilitychange', syncMotion);
            syncMotion();
            // Pause each decorative animation group independently while offscreen.
            // Older browsers retain the existing document-visibility behavior.
            function observeMotion() {
                if (!window.IntersectionObserver) return;
                const targets = [
                    document.querySelector('.lm-brand-motion'),
                    document.getElementById('expanding-land-promo')
                ].filter((target): target is Element => target !== null);
                const observer = new IntersectionObserver(function (entries) {
                    entries.forEach(function (entry) {
                        entry.target.classList.toggle('lm-motion-offscreen', !entry.isIntersecting);
                    });
                });
                targets.forEach(function (target) {
                    target.classList.add('lm-motion-offscreen');
                    observer.observe(target);
                });
            }
            if (document.readyState === 'loading') {
                document.addEventListener('DOMContentLoaded', observeMotion, {once:true});
            } else observeMotion();
        })();
