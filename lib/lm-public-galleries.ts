/* Public galleries only. Legacy gallery and game scripts retain their existing URLs. */
(function () {
    'use strict';
    const doc = document;
    function tr(key: string, fallback: string): string {
        return window.LMi18n && LMi18n.has(key) ? LMi18n.t(key) : fallback;
    }
    function fallbackCopy(text: string): boolean {
        const previous = doc.activeElement as HTMLElement | null;
        const field = doc.createElement('textarea');
        field.value = text;
        field.style.cssText = 'position:fixed;inset:0 auto auto -9999px;opacity:0';
        field.setAttribute('readonly', '');
        doc.body.appendChild(field);
        field.select();
        let ok = false;
        try { ok = doc.execCommand('copy'); } catch (_) {}
        field.remove();
        if (previous && previous.focus) previous.focus({preventScroll:true});
        return ok;
    }
    async function copy(text: string, stillCurrent?: () => boolean): Promise<boolean> {
        if (!text) return false;
        if (navigator.clipboard && navigator.clipboard.writeText) {
            try { await navigator.clipboard.writeText(text); return true; } catch (_) {}
        }
        if (stillCurrent && !stillCurrent()) return false;
        return fallbackCopy(text);
    }
    const themeButton = doc.getElementById('lm-gallery-theme') as HTMLElement | null;
    if (themeButton && window.LMPublicTheme) {
        function updateTheme() {
            const dark = LMPublicTheme.isDark();
            themeButton!.textContent = dark ? '\u2600' : '\u263e';
            themeButton!.setAttribute('aria-pressed', String(dark));
            themeButton!.setAttribute('aria-label', tr('site.toggleTheme','Toggle theme'));
            themeButton!.title = themeButton!.getAttribute('aria-label')!;
        }
        LMPublicTheme.subscribe(updateTheme);
        if (window.LMi18n) { LMi18n.ready(updateTheme); LMi18n.onChange(updateTheme); }
        themeButton.addEventListener('click', LMPublicTheme.toggle);
    }

    if (doc.body.classList.contains('lm-skin-catalogue')) {
        const root = doc.getElementById('customskins')!;
        const nav = doc.getElementById('nav')!;
        const field = doc.getElementById('skin-url') as HTMLInputElement;
        const button = doc.getElementById('PosttoNonIframe') as HTMLButtonElement;
        const status = doc.getElementById('lm-skin-status')!;
        const tabs = Array.from(nav.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'));
        const panels = Array.from(root.querySelectorAll<HTMLElement>('.skins-wrapper[id]'));
        const catalogue = JSON.parse(doc.getElementById('lm-skin-catalogue-data')!.textContent!) as Record<string, string[]>;
        let chosen: HTMLElement | null = null, selectedKey: string | null = null, active: HTMLElement | null = null, copyGeneration = 0;
        function mount(panel: HTMLElement) {
            if (!Object.prototype.hasOwnProperty.call(catalogue,panel.id)) return;
            const fragment = doc.createDocumentFragment();
            catalogue[panel.id].forEach((url,index) => {
                const tile = doc.createElement('div');
                tile.className = 'skin-box';
                tile.dataset['skinKey'] = panel.id + ':' + index;
                tile.tabIndex = 0;
                tile.setAttribute('role','button');
                const selected = tile.dataset['skinKey'] === selectedKey;
                tile.setAttribute('aria-pressed',String(selected));
                if (selected) { tile.classList.add('lm-selected'); chosen = tile; }
                let name = url.split('/').pop()!;
                try { name = decodeURIComponent(name); } catch (_) {}
                tile.setAttribute('aria-label',name);
                // Keep all keyboard targets and their original URLs available,
                // but allocate image elements only near the viewport.
                tile.dataset['original'] = url;
                fragment.appendChild(tile);
            });
            panel.replaceChildren(fragment);
        }
        function unmount(panel: HTMLElement | null) {
            if (!panel || !Object.prototype.hasOwnProperty.call(catalogue,panel.id)) return;
            if (chosen && panel.contains(chosen)) chosen = null;
            panel.replaceChildren();
        }
        let retryBtn = doc.getElementById('lm-skin-retry') as HTMLButtonElement | null;
        function syncRetryVisibility() {
            if (!active) return;
            const failed = active.querySelectorAll('.skin-box.lm-skin-unavailable[data-original]').length;
            if (failed > 0 && !retryBtn && status.parentElement) {
                retryBtn = doc.createElement('button');
                retryBtn.type = 'button';
                retryBtn.id = 'lm-skin-retry';
                retryBtn.dataset['i18n'] = 'site.skins.retryFailed';
                retryBtn.textContent = tr('site.skins.retryFailed', 'Retry failed');
                retryBtn.addEventListener('click', () => {
                    if (!active) return;
                    active.querySelectorAll<HTMLElement>('.skin-box.lm-skin-unavailable[data-original]').forEach(tile => {
                        if (tile.dataset['lmRetryDone'] === '1') return;
                        tile.dataset['lmRetryDone'] = '1';
                        retryTile(tile);
                    });
                    syncRetryVisibility();
                });
                status.parentElement.appendChild(retryBtn);
            }
            if (retryBtn) {
                const retryable = active.querySelectorAll('.skin-box.lm-skin-unavailable[data-original]:not([data-lm-retry-done="1"])').length;
                retryBtn.hidden = retryable === 0;
            }
        }
        function retryTile(tile: HTMLElement) {
            const img = tile.querySelector('img[data-original]') as HTMLImageElement | null;
            const orig = tile.dataset['original'];
            if (!orig) return;
            tile.classList.remove('lm-skin-unavailable');
            if (img) {
                img.removeAttribute('src');
                img.src = orig;
            } else {
                loadImage(tile);
            }
        }
        // Capture image events once at the catalogue root instead of attaching
        // thousands of listeners to individual images.
        root.addEventListener('error',e => {
            if (!e.target || typeof (e.target as Element).matches !== 'function') return;
            const target = e.target as Element;
            if (target.matches('img[data-original]')) {
                target.parentElement!.classList.add('lm-skin-unavailable');
                syncRetryVisibility();
            }
        },true);
        root.addEventListener('load',e => {
            if (!e.target || typeof (e.target as Element).matches !== 'function') return;
            const target = e.target as Element;
            if (target.matches('img[data-original]')) {
                target.parentElement!.classList.remove('lm-skin-unavailable');
                syncRetryVisibility();
            }
        },true);
        const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (!entry.isIntersecting || !active || !active.contains(entry.target)) return;
                loadImage(entry.target as HTMLElement);
                observer!.unobserve(entry.target);
            });
        }, {rootMargin:'180px'}) : null;
        function loadImage(tile: HTMLElement) {
            if (tile.firstElementChild) return;
            const img = doc.createElement('img');
            img.className = 'lazy';
            img.dataset['original'] = tile.dataset['original']!;
            img.alt = '';
            img.setAttribute('role','presentation');
            img.decoding = 'async';
            tile.appendChild(img);
            img.src = tile.dataset['original']!;
        }
        function loadVisibleFallback() {
            if (observer || !active) return;
            active.querySelectorAll<HTMLElement>('.skin-box[data-original]:empty').forEach(tile => {
                const r = tile.getBoundingClientRect();
                if (r.bottom >= -180 && r.top <= innerHeight+180) loadImage(tile);
            });
        }
        function pauseVideos() { root.querySelectorAll('video').forEach(v => v.pause()); }
        function show(id: string, scroll: boolean): boolean {
            const next = panels.find(p => p.id === id);
            if (!next) return false;
            if (next === active) {
                if (scroll) window.scrollTo(0,0);
                return true;
            }
            if (observer) observer.disconnect();
            pauseVideos();
            unmount(active);
            active = next;
            mount(next);
            panels.forEach(p => { p.hidden = p !== next; p.style.display = p === next ? 'grid' : 'none'; });
            tabs.forEach(a => {
                const selected = a.getAttribute('href') === '#' + id;
                a.classList.toggle('active', selected);
                if (selected) a.setAttribute('aria-current','page');
                else a.removeAttribute('aria-current');
            });
            if (scroll) window.scrollTo(0,0);
            if (observer) next.querySelectorAll('.skin-box[data-original]').forEach(tile => observer.observe(tile));
            loadVisibleFallback();
            return true;
        }
        function openHash() { return show(location.hash.slice(1), true) || show('imgur',false); }
        nav.addEventListener('click', e => {
            const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
            if (!a || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
            if (show(a.hash.slice(1), true)) {
                e.preventDefault();
                if (location.hash !== a.hash) history.pushState(null,'',a.hash);
            }
        });
        window.addEventListener('hashchange', openHash);
        window.addEventListener('popstate', openHash);
        if (!observer) { window.addEventListener('scroll',loadVisibleFallback,{passive:true}); window.addEventListener('resize',loadVisibleFallback); }
        function setStatus(key: string, fallback: string) {
            status.dataset['i18n'] = key;
            status.textContent = tr(key,fallback);
        }
        async function copySelection() {
            const value = field.value, generation = ++copyGeneration;
            if (!value) return;
            const isCurrent = () => generation === copyGeneration && field.value === value;
            const ok = await copy(value, isCurrent);
            if (!isCurrent()) return;
            setStatus(ok ? 'site.skins.copied' : 'site.skins.copyManually',ok ? 'Copied' : 'Select and copy the URL manually');
            if (!ok) { field.focus({preventScroll:true}); field.select(); }
        }
        function select(tile: HTMLElement, url: string) {
            if (tile.classList.contains('lm-skin-unavailable') && tile.dataset['lmRetryDone'] !== '1') {
                tile.dataset['lmRetryDone'] = '1';
                retryTile(tile);
                syncRetryVisibility();
            }
            if (chosen) { chosen.classList.remove('lm-selected'); chosen.setAttribute('aria-pressed','false'); }
            selectedKey = tile.dataset['skinKey'] || null;
            chosen = tile; chosen.classList.add('lm-selected'); chosen.setAttribute('aria-pressed','true');
            field.value = url; button.disabled = false;
            copySelection();
        }
        root.addEventListener('click', e => {
            if (!e.target || typeof (e.target as Element).closest !== 'function') return;
            const target = e.target as Element;
            const tile = target.closest<HTMLElement>('.skin-box');
            if (tile && tile.dataset['original']) select(tile,tile.dataset['original']);
            const videoCopy = target.closest<HTMLElement>('.lm-video-copy');
            if (videoCopy) {
                const src = videoCopy.closest('.lm-video-tile')?.querySelector('source, video')?.getAttribute('src');
                if (src) select(videoCopy, src);
            }
        });
        root.addEventListener('keydown', e => {
            if (!e.target || typeof (e.target as HTMLElement).matches !== 'function' || typeof (e.target as HTMLElement).click !== 'function') return;
            const target = e.target as HTMLElement;
            if (target.matches('.skin-box') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); target.click(); }
        });
        root.addEventListener('play', e => {
            if ((e.target as Element).tagName === 'VIDEO') root.querySelectorAll('video').forEach(v => { if(v!==e.target) v.pause(); });
        },true);
        doc.addEventListener('visibilitychange',() => { if(doc.hidden) pauseVideos(); });
        window.addEventListener('pagehide',pauseVideos);
        button.addEventListener('click',copySelection);
        field.addEventListener('click',() => { field.select(); copySelection(); });
        openHash();
    }

    if (doc.body.classList.contains('lm-theme-catalogue')) {
        const catalog = doc.getElementById('themes')!;
        const submission = doc.getElementById('themesubmission')!;
        const tabs = [doc.getElementById('ogario-theme')!,doc.getElementById('themesub')!];
        const tabHashes = ['#themes', '#themesubmission'];
        function resolveTabIndex(): number {
            const head = location.hash.slice(1).split('&')[0];
            return head === 'themesubmission' ? 1 : 0;
        }
        function show(index: number, pushUrl = false) {
            catalog.hidden = !!index;
            submission.hidden = !index;
            tabs.forEach((b,i) => {b.classList.toggle('lm-selected',i===index);b.setAttribute('aria-pressed',String(i===index));});
            if (pushUrl && typeof history !== 'undefined' && typeof history.pushState === 'function') {
                const rest = location.hash.slice(1).split('&').slice(1).filter(p => p.indexOf('lm=') === 0);
                const nextHash = tabHashes[index] + (rest.length ? '&' + rest.join('&') : '');
                if (location.hash !== nextHash) history.pushState(null, '', nextHash);
            }
        }
        tabs.forEach((b,i) => b.addEventListener('click',() => show(i, true)));
        window.addEventListener('hashchange', () => show(resolveTabIndex(), false));
        window.addEventListener('popstate', () => show(resolveTabIndex(), false));
        show(resolveTabIndex(), false);
        const timers = new WeakMap<Element, ReturnType<typeof setTimeout>>();
        catalog.addEventListener('click',async e => {
            if (!e.target || typeof (e.target as Element).closest !== 'function') return;
            const button = (e.target as Element).closest<HTMLButtonElement>('button[id^="copyButton"]');
            if (!button) return;
            const field = doc.getElementById(button.id.replace('copyButton','copyTarget')) as HTMLInputElement | null;
            if (!field) return;
            button.disabled = true;
            const ok = await copy(field.value);
            button.disabled = false;
            if (!ok) { window.prompt(tr('site.themes.copyToClipboardPrompt','Copy to clipboard'),field.value); return; }
            clearTimeout(timers.get(button));
            button.dataset['i18n'] = 'site.themes.copied';
            button.textContent = tr('site.themes.copied','Copied');
            button.classList.add('lm-copy-success');
            timers.set(button,setTimeout(() => {
                button.dataset['i18n'] = 'site.themes.copy';
                button.textContent = tr('site.themes.copy','Copy');
                button.classList.remove('lm-copy-success');
            },1600));
        });
        const dialog = doc.getElementById('myModal2') as HTMLDialogElement;
        const host = doc.getElementById('showImg')!;
        let opener: HTMLElement | null = null;
        function closePreview() { if (dialog.open) dialog.close(); }
        catalog.addEventListener('click', e => {
            if (!e.target || typeof (e.target as Element).closest !== 'function') return;
            const link = (e.target as Element).closest<HTMLElement>('a[data-lm-preview]');
            if (!link || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
            // Keep the real image link working on browsers without native dialogs.
            if (typeof dialog.showModal !== 'function') return;
            const thumbnail = link.querySelector('img');
            if (!thumbnail) return;
            e.preventDefault();
            if (dialog.open) return;
            const img = doc.createElement('img');
            img.src = thumbnail.getAttribute('src')!;
            img.alt = thumbnail.alt;
            host.replaceChildren(img);
            opener = link;
            dialog.showModal();
        });
        dialog.querySelector('.close')!.addEventListener('click',closePreview);
        dialog.addEventListener('click',e => {
            if (e.target !== dialog) return;
            const r = dialog.getBoundingClientRect();
            if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closePreview();
        });
        dialog.addEventListener('close',() => {
            host.replaceChildren();
            if (opener && opener.isConnected) opener.focus({preventScroll:true});
            opener = null;
        });
        window.addEventListener('pagehide',closePreview);
        const downloadButton = doc.getElementById('lm-theme-download');
        if (downloadButton) {
            downloadButton.addEventListener('click', () => {
                if (typeof SNEZOgarDownload === 'function') SNEZOgarDownload();
            });
        }
    }
})();
