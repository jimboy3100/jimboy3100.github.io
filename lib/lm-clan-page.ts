/* Native source of Lc/Lc.html's main inline script. Preserve existing shared owners. */
(function (): void {
    'use strict';
    interface ClanFrame extends HTMLIFrameElement {
        _lcDoc?: Document;
        _lcObserver?: ResizeObserver;
        _lcResizeRaf?: number;
        _lcResize?: () => void;
    }
    interface HoverPreview {
        img: HTMLImageElement;
        stillSrc: string;
    }
    interface ClanLanguageApi {
        lang(): string;
        onChange(listener: (code: string) => void): unknown;
        setLang(code: string, options: { save: false }): unknown;
        has?(key: string): boolean;
        t?(key: string): string;
    }
    type ClanWindow = Window & {
        LMi18n?: ClanLanguageApi;
        LMPublicTheme?: LmPublicThemeApi;
    };
    const site = window as ClanWindow;
    const doc = document, html = doc.documentElement;
    const nav = doc.getElementById('nav');
    const theme = doc.getElementById('theme-toggle');
    const root = doc.getElementById('animatedpromosIframe4b');
    const video = doc.querySelector<HTMLDialogElement>('dialog#video-lightbox');
    const gallery = doc.querySelector<HTMLDialogElement>('dialog#gallery-lightbox');
    if (!nav || !theme || !root || !video || !gallery) return;
    const videoFrame = video.querySelector('iframe');
    const galleryImage = gallery.querySelector('img');
    const pause = root.querySelector<HTMLButtonElement>('[data-lc-pause]');
    const pauseIcon = pause?.querySelector('use');
    if (!videoFrame || !galleryImage || !pause || !pauseIcon) return;
    const navRoot = nav, themeButton = theme, slideRoot = root;
    const videoDialog = video, galleryDialog = gallery;
    const frameElement = videoFrame, imageElement = galleryImage;
    const pauseButton = pause, pauseUse = pauseIcon;
    const panels = Array.from(doc.querySelectorAll<HTMLElement>('.skins-wrapper[id]'));
    const tabs = Array.from(navRoot.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'));
    const frames = Array.from(doc.querySelectorAll<ClanFrame>('iframe[data-src]'));
    const stored = (key: string): string | null => {
        try { return localStorage.getItem(key); } catch (_) { return null; }
    };
    const themeFrameCSS = `
 html,body{height:auto;min-height:0;margin:0;background:var(--lc-bg,transparent)}
 `;
    function syncFrame(frame: ClanFrame): void {
        try {
            const child = frame.contentDocument;
            if (!child || !child.body || child.URL === 'about:blank') return;
            const cs = getComputedStyle(doc.body), childRoot = child.documentElement;
            for (const [a, b] of Object.entries({
                '--lc-bg': '--bg-subtle', '--lc-panel': '--bg-card', '--lc-ink': '--text',
                '--lc-line': '--border', '--lc-link': '--accent', '--lc-button': '--lmweb-button'
            })) childRoot.style.setProperty(a, cs.getPropertyValue(b));
            if (!child.getElementById('lc-embed-style')) {
                const st = child.createElement('style');
                st.id = 'lc-embed-style'; st.textContent = themeFrameCSS;
                child.head.appendChild(st);
            }
            if (frame._lcDoc !== child) {
                frame._lcObserver?.disconnect();
                if (frame._lcResizeRaf) cancelAnimationFrame(frame._lcResizeRaf);
                frame._lcResizeRaf = 0;
                frame._lcDoc = child;
                frame._lcResize = (): void => {
                    if (frame._lcResizeRaf) return;
                    frame._lcResizeRaf = requestAnimationFrame(() => {
                        frame._lcResizeRaf = 0;
                        if (frame._lcDoc !== child || !frame.isConnected || !frame.getClientRects().length) return;
                        const h = Math.ceil(child.body.getBoundingClientRect().height);
                        if (h > 0 && frame.style.height !== (h + 2) + 'px') frame.style.height = (h + 2) + 'px';
                    });
                };
                if (typeof ResizeObserver === 'function') {
                    frame._lcObserver = new ResizeObserver(frame._lcResize);
                    frame._lcObserver.observe(child.body);
                }
            }
            frame._lcResize?.();
        } catch (_) { /* Cross-origin or blocked frame: standalone link and internal scrolling remain available. */ }
    }
    // The general i18n bridge intentionally skips same-origin frames.
    function syncFrameLanguage(frame: ClanFrame, code: string | undefined): void {
        try {
            const child = (frame.contentWindow as ClanWindow | null)?.LMi18n;
            // Register desired language even if it matches the applied one.
            if (code && child) child.setLang(code, { save: false });
        } catch (_) { /* Only trusted same-origin Rules document is synchronized. */ }
    }
    frames.forEach(frame => frame.addEventListener('load', () => {
        syncFrame(frame);
        syncFrameLanguage(frame, site.LMi18n?.lang());
    }));
    site.LMi18n?.onChange(code => {
        frames.forEach(frame => syncFrameLanguage(frame, code));
        syncPause();
    });
    const preference = site.LMPublicTheme;
    function syncTheme(): void {
        themeButton.setAttribute('aria-pressed', String(html.classList.contains('dark-theme')));
        frames.forEach(syncFrame);
    }
    if (preference) {
        preference.subscribe(syncTheme);
        themeButton.addEventListener('click', preference.toggle);
    } else syncTheme();
    function validPanel(id: string | null): id is string { return panels.some(p => p.id === id); }
    function currentHash(): string {
        try { return decodeURIComponent(location.hash.slice(1)); } catch (_) { return ''; }
    }
    const hoverPreviews: HoverPreview[] = [];
    function resetHoverPreviews(): void {
        hoverPreviews.forEach(({ img, stillSrc }) => {
            if (img.getAttribute('src') !== stillSrc) img.src = stillSrc;
        });
    }
    function bindHoverPreviews(): void {
        doc.querySelectorAll<HTMLImageElement>('img[data-hover-src]').forEach(img => {
            const stillSrc = img.getAttribute('src');
            const hoverSrc = img.getAttribute('data-hover-src');
            if (!stillSrc || !hoverSrc) return;
            hoverPreviews.push({ img, stillSrc });
            const showHover = (e: PointerEvent): void => { if (e.pointerType !== 'touch') img.src = hoverSrc; };
            const showStill = (): void => { if (img.getAttribute('src') !== stillSrc) img.src = stillSrc; };
            img.addEventListener('pointerenter', showHover);
            img.addEventListener('pointerleave', showStill);
            img.addEventListener('pointercancel', showStill);
        });
    }
    bindHoverPreviews();
    function loadPortraits(panel: HTMLElement): void {
        panel.querySelectorAll<HTMLImageElement>('img[data-portrait]').forEach(img => {
            const st = img.dataset['portraitState'];
            if (st === 'loaded' || st === 'loading' || st === 'permanent-fail') return;
            const tries = Number(img.dataset['portraitRetries'] || '0');
            if (img.hasAttribute('src') && st !== 'failed') return;
            img.dataset['portraitState'] = 'loading';
            img.addEventListener('load', () => {
                if (img.naturalWidth) {
                    img.dataset['portraitState'] = 'loaded';
                    img.classList.add('is-loaded');
                } else {
                    img.dataset['portraitState'] = tries >= 1 ? 'permanent-fail' : 'failed';
                    img.dataset['portraitRetries'] = String(tries + 1);
                    img.classList.remove('is-loaded');
                }
            }, { once: true });
            img.addEventListener('error', () => {
                img.classList.remove('is-loaded');
                img.dataset['portraitState'] = tries >= 1 ? 'permanent-fail' : 'failed';
                img.dataset['portraitRetries'] = String(tries + 1);
            }, { once: true });
            // Retry cleanly once after a transient error by stripping and resetting src.
            const targetSrc = img.dataset['portrait']!;
            if (img.hasAttribute('src')) img.removeAttribute('src');
            img.src = targetSrc;
        });
    }
    function showPanel(id: string, scroll: boolean): void {
        if (!validPanel(id)) id = 'Clan';
        if (id !== 'Clan') resetHoverPreviews();
        for (const p of panels) {
            p.style.display = p.id === id ? 'block' : 'none';
            if (p.id === id) {
                loadPortraits(p);
                p.querySelectorAll<ClanFrame>('iframe[data-src]').forEach(f => {
                    const loaded = typeof LMPublicMedia !== 'undefined' && LMPublicMedia && typeof LMPublicMedia.load === 'function' ? LMPublicMedia.load(f) : false;
                    if (!loaded) syncFrame(f);
                });
            }
        }
        const parentTab = id;
        tabs.forEach(a => {
            const active = a.hash === '#' + parentTab || (a.name === 'Clan' &&
                !['Clan', 'Members', 'Policies', 'Videos', 'Gallery'].includes(parentTab));
            a.classList.toggle('active', active);
            if (active && !a.closest('li')!.hidden) a.setAttribute('aria-current', 'page');
            else a.removeAttribute('aria-current');
        });
        if (scroll) window.scrollTo(0, 0);
    }
    function resolveRoute(allowStored: boolean): string {
        const h = currentHash();
        if (validPanel(h)) return h;
        try {
            const navParam = new URL(location.href).searchParams.get('nav');
            if (validPanel(navParam)) return navParam;
        } catch (_) {}
        if (allowStored) {
            try {
                const raw = stored('url');
                if (raw) {
                    const u = new URL(raw, location.href);
                    const p = u.searchParams.get('nav') || (u.hash ? decodeURIComponent(u.hash.slice(1)) : null);
                    if (validPanel(p)) return p;
                }
            } catch (_) {}
        }
        return 'Clan';
    }
    let lastHref = location.href;
    function syncRoute(allowStored: boolean, scroll: boolean): void {
        const cur = location.href;
        if (!allowStored && cur === lastHref) return;
        lastHref = cur;
        showPanel(resolveRoute(allowStored), scroll);
    }
    doc.addEventListener('click', e => {
        const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
        if (!a || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        const id = a.hash.slice(1);
        if (!validPanel(id)) return;
        e.preventDefault();
        if (currentHash() !== id) {
            history.pushState(null, '', '#' + id);
            lastHref = location.href;
        }
        showPanel(id, true);
    });
    window.addEventListener('hashchange', () => syncRoute(false, true));
    window.addEventListener('popstate', () => syncRoute(false, true));
    syncRoute(true, false);
    const slides = Array.from(slideRoot.querySelectorAll<HTMLElement>('.lc-slide'));
    const dots = Array.from(slideRoot.querySelectorAll<HTMLElement>('[data-lc-slide]'));
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let active = 0, paused = reduced.matches;
    function show(index: number): void {
        active = (index + slides.length) % slides.length;
        slides.forEach((s, i) => {
            s.classList.toggle('is-current', i === active); s.inert = i !== active;
            if (i === active) s.removeAttribute('aria-hidden'); else s.setAttribute('aria-hidden', 'true');
        });
        dots.forEach((d, i) => d.setAttribute('aria-pressed', String(i === active)));
    }
    function syncPause(): void {
        const key = paused ? 'site.lc.playSlideshow' : 'site.lc.pauseSlideshow';
        const fallback = paused ? 'Play slideshow' : 'Pause slideshow';
        const langApi = site.LMi18n;
        const translated = langApi && typeof langApi.has === 'function' && typeof langApi.t === 'function' && langApi.has(key)
            ? langApi.t(key) : fallback;
        const label = translated || fallback;
        pauseButton.setAttribute('data-i18n-aria-label', key);
        pauseButton.setAttribute('data-i18n-title', key);
        pauseButton.setAttribute('aria-label', label); pauseButton.title = label;
        pauseUse.setAttribute('href', paused ? '#lc-icon-play' : '#lc-icon-pause');
    }
    function stop(): void { paused = true; syncPause(); }
    slideRoot.addEventListener('click', e => {
        const b = e.target instanceof Element ? e.target.closest('button') : null;
        if (!b || !slideRoot.contains(b)) return;
        if (b === pauseButton) { paused = !paused; syncPause(); return; }
        if (b.hasAttribute('data-lc-step')) { show(active + Number(b.dataset['lcStep'])); stop(); }
        else if (b.hasAttribute('data-lc-slide')) { show(Number(b.dataset['lcSlide'])); stop(); }
    });
    slideRoot.addEventListener('keydown', e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault(); show(active + (e.key === 'ArrowLeft' ? -1 : 1)); stop();
        }
    });
    slideRoot.addEventListener('focusin', e => { if (e.target !== pauseButton) stop(); });
    slideRoot.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') stop(); });
    reduced.addEventListener?.('change', e => { if (e.matches) stop(); });
    syncPause();
    let visible = true;
    if ('IntersectionObserver' in window) new IntersectionObserver(entries => {
        visible = entries[0].isIntersecting;
    }).observe(slideRoot);
    const canRotate = (): boolean => !paused && !reduced.matches && !doc.hidden && visible && slideRoot.getClientRects().length > 0;
    setInterval(() => { if (canRotate()) show(active + 1); }, 6500);
    let previousOverflow = '', trigger: HTMLAnchorElement | null = null, closingOnPagehide = false;
    function openModal(dialog: HTMLDialogElement, from: HTMLAnchorElement): void {
        trigger = from; previousOverflow = doc.body.style.overflow;
        dialog.showModal(); doc.body.style.overflow = 'hidden';
    }
    function bindDialog(dialog: HTMLDialogElement, cleanup: () => void): void {
        dialog.querySelector('.close-btn')!.addEventListener('click', () => dialog.close());
        dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
        dialog.addEventListener('close', () => {
            cleanup();
            doc.body.style.overflow = previousOverflow;
            if (!closingOnPagehide && trigger && trigger.isConnected && trigger.getClientRects().length > 0) {
                trigger.focus();
            }
            trigger = null;
        });
    }
    function unloadMediaFrame(f: HTMLIFrameElement): void {
        if (typeof LMPublicMedia !== 'undefined' && LMPublicMedia && typeof LMPublicMedia.unload === 'function') LMPublicMedia.unload(f);
        else f.removeAttribute('src');
    }
    bindDialog(videoDialog, () => { unloadMediaFrame(frameElement); });
    window.addEventListener('pagehide', () => {
        resetHoverPreviews();
        closingOnPagehide = true;
        try {
            if (videoDialog.open) { unloadMediaFrame(frameElement); videoDialog.close(); }
            if (galleryDialog.open) { imageElement.removeAttribute('src'); galleryDialog.close(); }
        } finally {
            closingOnPagehide = false;
        }
    });
    bindDialog(galleryDialog, () => imageElement.removeAttribute('src'));
    doc.addEventListener('click', e => {
        const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[data-video-id],a.lc-gallery-link') : null;
        if (!a || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !videoDialog.showModal) return;
        if (videoDialog.open || galleryDialog.open) return;
        if (a.dataset['videoId'] && !/^[A-Za-z0-9_-]{11}$/.test(a.dataset['videoId'])) return;
        e.preventDefault();
        if (a.dataset['videoId']) {
            openModal(videoDialog, a);
            const embedUrl = 'https://www.youtube-nocookie.com/embed/' + a.dataset['videoId'] + '?autoplay=1';
            if (!(typeof LMPublicMedia !== 'undefined' && LMPublicMedia && typeof LMPublicMedia.load === 'function' && LMPublicMedia.load(frameElement, embedUrl))) {
                frameElement.src = embedUrl;
            }
        } else {
            openModal(galleryDialog, a); imageElement.src = a.href;
        }
    });
})();
