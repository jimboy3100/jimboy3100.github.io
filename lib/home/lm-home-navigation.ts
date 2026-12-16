/* Native source of index.html inline region: navigation. */
// Homepage-only navigation. The separate skin gallery keeps its own scripts.
        (function () {
            const nav = document.getElementById('nav');
            if (!nav) throw Error('Homepage navigation: missing #nav');
            const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>('a[name]'));
            const panels = Array.from(document.querySelectorAll<HTMLElement>('.skins-wrapper[id]'));
            const tabs = new Map(links.map(a => [a.name, a]));
            let lastRouteKey = '';
            function routeKey(): string { return location.pathname + location.search + location.hash; }
            function show(id: string | null, scroll: boolean): boolean {
                if (id === null || !tabs.has(id) || !panels.some(p => p.id === id)) return false;
                panels.forEach(p => {
                    const display = p.id === id ? 'block' : 'none';
                    if (p.style.display !== display) p.style.display = display;
                });
                links.forEach(a => {
                    const active = a.name === id;
                    a.classList.toggle('active', active);
                    if (active) a.setAttribute('aria-current', 'page');
                    else a.removeAttribute('aria-current');
                });
                if (scroll) window.scrollTo(0, 0);
                return true;
            }
            function lmSuffix(): string[] {
                return location.hash.slice(1).split('&').filter(part => part.indexOf('lm=') === 0);
            }
            function pushTabUrl(tabId: string): void {
                if (typeof history === 'undefined' || typeof history.pushState !== 'function') return;
                const url = new URL(location.href);
                url.searchParams.delete('nav');
                const nextHash = '#' + [tabId].concat(lmSuffix()).join('&');
                if (url.hash === nextHash && url.href === location.href) return;
                url.hash = nextHash;
                if (url.href !== location.href) {
                    history.pushState(null, '', url.pathname + url.search + url.hash);
                    lastRouteKey = routeKey();
                }
            }
            nav.addEventListener('click', function (event) {
                const a = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[name]') : null;
                if (!a || !tabs.has(a.name) || event.defaultPrevented || event.button !== 0 ||
                    event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                if (show(a.name, true)) {
                    event.preventDefault();
                    pushTabUrl(a.name);
                }
            });
            function openHash(): boolean {
                let id = location.hash.slice(1).split('&')[0];
                if (id === 'lm-faq-whyIsLegendMod') id = 'lm-faq-setup';
                if (id === 'lm-faq-howDoIFix') id = 'lm-faq-performance';
                if (!/^(Scripts|About|Features|Changelog|FPS|Developers|LMmobile|lm-install|lm-faq-[A-Za-z0-9-]+)$/.test(id)) return false;
                const target = document.getElementById(id);
                const tab = target && target.closest('.skins-wrapper');
                if (!target || !tab || !show(tab.id, true)) return false;
                if (target !== tab) {
                    if (target instanceof HTMLDetailsElement) target.open = true;
                    requestAnimationFrame(function () { target.scrollIntoView({block:'start'}); });
                }
                return true;
            }
            (window as Window & {lmOpenHashTab?: () => boolean}).lmOpenHashTab = openHash;
            function syncRoute(defaultScroll: boolean): void {
                const key = routeKey();
                if (key === lastRouteKey) return;
                lastRouteKey = key;
                if (!openHash()) {
                    const requested = new URLSearchParams(location.search).get('nav');
                    if (!show(requested, Boolean(requested))) show('Scripts', defaultScroll);
                }
            }
            function initialize(): void {
                syncRoute(false);
                const copy = document.getElementById('lm-tm-copy-address');
                const address = document.getElementById('lm-tm-chrome-address');
                const ok = document.getElementById('lm-tm-copy-ok');
                const manual = document.getElementById('lm-tm-copy-manual');
                if (!copy || !(address instanceof HTMLInputElement) || !ok || !manual) return;
                copy.addEventListener('click', async function () {
                    let copied = false;
                    try {
                        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                            await navigator.clipboard.writeText(address.value);
                            copied = true;
                        }
                    } catch (_) { /* The visible address is still available for manual copying. */ }
                    if (!copied) {
                        address.focus();
                        address.select();
                        try { copied = document.execCommand('copy'); } catch (_) { }
                    }
                    ok.hidden = !copied;
                    manual.hidden = copied;
                });
            }
            function onHistoryChange(): void { syncRoute(true); }
            if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, {once:true});
            else initialize();
            window.addEventListener('hashchange', onHistoryChange);
            window.addEventListener('popstate', onHistoryChange);
            document.addEventListener('click', function (event) {
                const a = event.target && typeof (event.target as Element).closest === 'function' ? (event.target as Element).closest<HTMLAnchorElement>('a[href]') : null;
                if (!a || a.closest('#nav') || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0 || a.target === '_blank') return;
                let url: URL;
                try { url = new URL(a.href, location.href); } catch (_) { return; }
                if (url.origin === location.origin && url.pathname === location.pathname &&
                    url.search === location.search && url.hash === location.hash) openHash();
            });
        })();
