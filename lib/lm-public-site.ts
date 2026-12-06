/* Shared public website preference; the game theme bridge retains its own CSS state. */
(function (win: Window, _doc: Document) {
    'use strict';
    if (win.LMPublicTheme) return;
    var media = win.matchMedia('(prefers-color-scheme: dark)');
    var listeners = new Set<(dark: boolean, preference: LmPublicThemePreference) => void>();
    function read(): LmPublicThemePreference {
        try {
            var value = win.localStorage.getItem('theme');
            return value === 'dark' || value === 'light' ? value : null;
        } catch (_) { return null; }
    }
    var preference: LmPublicThemePreference = read();
    function isDark(): boolean { return preference === null ? media.matches : preference === 'dark'; }
    function call(listener: (dark: boolean, preference: LmPublicThemePreference) => void) {
        try { listener(isDark(), preference); }
        catch (error) { console.error('Public theme listener:', error); }
    }
    function notify() { Array.from(listeners).forEach(call); }
    function setPreference(value: LmPublicThemePreference): boolean {
        if (value !== null && value !== 'dark' && value !== 'light') return false;
        if (preference === value) return true;
        preference = value;
        try {
            if (value === null) win.localStorage.removeItem('theme');
            else win.localStorage.setItem('theme', value);
        } catch (_) { /* Continue with the in-memory preference. */ }
        notify();
        return true;
    }
    function systemChanged() { if (preference === null) notify(); }
    if (media.addEventListener) media.addEventListener('change', systemChanged);
    else if (media.addListener) media.addListener(systemChanged);
    win.addEventListener('storage', function (event: StorageEvent) {
        if (event.key !== 'theme' && event.key !== null) return;
        // Ignore sessionStorage and unrelated storage areas.
        try { if (event.storageArea && event.storageArea !== win.localStorage) return; }
        catch (_) { return; }
        var next = read();
        if (next === preference) return;
        preference = next;
        notify();
    });
    win.LMPublicTheme = Object.freeze({
        isDark: isDark,
        subscribe: function (listener: (dark: boolean, preference: LmPublicThemePreference) => void) {
            listeners.add(listener);
            call(listener);
            return function () { listeners.delete(listener); };
        },
        setPreference: setPreference,
        toggle: function () { return setPreference(isDark() ? 'light' : 'dark'); },
        reset: function () { return setPreference(null); }
    });
})(window, document);

/* Public information pages only. Same preference as the Legend Mod homepage. */
(function () {
    'use strict';
    // Homepage and Clan opt into the preference controller without the documentation chrome.
    if (document.currentScript && document.currentScript.hasAttribute('data-lm-theme-only')) return;
    var root = document.documentElement;
    var preference = window.LMPublicTheme!;
    preference.subscribe(function (dark) { root.classList.toggle('lm-web-dark', dark); });
    function ready() {
        if (!document.body.classList.contains('lm-web-doc') || document.body.classList.contains('lm-web-dialog') || document.querySelector('.lm-web-toolbar')) return;
        var help = document.body.classList.contains('lm-web-help-home') ||
            (location.hostname === 'help.expanding.land' && !document.body.classList.contains('lm-web-legal'));
        if (help && !document.body.classList.contains('lm-web-help-home')) document.body.classList.add('lm-web-help-section');
        var bar = document.createElement('div');
        bar.className = 'lm-web-toolbar';
        var button = document.createElement('button');
        button.type = 'button';
        function label() {
            var dark = root.classList.contains('lm-web-dark');
            button.textContent = dark ? '\u2600' : '\u263e';
            var text = window.lmT && window.lmT('site.toggleTheme');
            if (!text || text === 'site.toggleTheme') text = 'Toggle theme';
            button.setAttribute('aria-label', text);
            button.title = text;
            button.setAttribute('aria-pressed', String(dark));
        }
        button.addEventListener('click', preference.toggle);
        preference.subscribe(label);
        bar.appendChild(button);
        var polished = document.body.classList.contains('lm-web-polished');
        var nav = (help || polished) && document.querySelector('body > .site-nav, body > .nav, body > nav:not(.lm-web-toolbar)');
        var toolbarHost = document.querySelector('[data-lm-toolbar-host]');
        if (nav && !nav.classList.contains('site-nav') && !nav.classList.contains('nav')) nav.classList.add('site-nav');
        if (help && nav) {
            var brand = document.querySelector('.lm-el-site-brand');
            if (!brand) {
                brand = document.createElement('div');
                brand.className = 'lm-el-site-brand';
                brand.innerHTML = '<a class="lm-el-site-identity" href="https://help.expanding.land/"><img src="https://www.legendmod.ml/LMexpress/assets/icons/expanding_ico.ico" width="40" height="40" alt=""><span>Expanding Land</span></a><a class="lm-el-site-play" href="https://expanding.land/">Play Now</a>';
                document.body.insertBefore(brand, document.body.firstChild);
            }
            brand.after(nav);
            nav.appendChild(bar);
        } else if (nav) nav.appendChild(bar);
        else if (toolbarHost) toolbarHost.insertBefore(bar, toolbarHost.firstChild);
        else document.body.insertBefore(bar, document.body.firstChild);
        if (window.LMi18n) {
            var picker = document.querySelector('[data-lm-lang-picker]');
            if (!picker) {
                picker = document.createElement('span');
                picker.setAttribute('data-lm-lang-picker','');
            }
            var previous = picker.parentElement;
            bar.insertBefore(picker,button);
            if (previous && previous !== bar && (previous.classList.contains('lm-lang-row') || previous.classList.contains('lm-lang-bar')) &&
                !previous.children.length && !previous.textContent!.trim()) previous.remove();
            if (LMi18n.renderPickers) LMi18n.renderPickers(bar);
        }
        // Keyboard users can bypass the navigation on long public documents.
        var main = document.querySelector<HTMLElement>('main, [role="main"], .lm-release-list, .lm-web-help-home .panel');
        var skip!: HTMLAnchorElement;
        if (main && !document.querySelector('.lm-skip-link')) {
            if (!main.id) {
                var id = 'lm-main-content';
                while (document.getElementById(id)) id += '-main';
                main.id = id;
            }
            if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
            skip = document.createElement('a');
            skip.className = 'lm-skip-link';
            skip.href = '#' + main.id;
            skip.textContent = 'Skip to content';
            skip.setAttribute('data-i18n', 'site.skipToContent');
            skip.addEventListener('click', function () { main!.focus({preventScroll:true}); });
            document.body.insertBefore(skip, document.body.firstChild);
        }
        if (window.LMi18n) {
            LMi18n.ready(function () { label(); if (skip) LMi18n.apply(skip); });
            LMi18n.onChange(function () { queueMicrotask(label); });
        }
        if (help && nav && !document.querySelector('.lm-el-site-footer')) {
            var footer = document.querySelector('body > footer') || document.createElement('footer');
            footer.classList.add('legal-bar','lm-el-site-footer');
            footer.setAttribute('aria-label','Legal and community links');
            var links: Array<[string, string, string?]> = [
                ['https://expanding.land/privacy.html','Privacy Policy','site.help.privacyPolicy'],
                ['https://expanding.land/terms.html','Terms of Service','site.help.termsOfService'],
                ['https://discord.com/invite/JUfpR9k','Discord'],
                ['https://www.legendmod.ml/','Legend Mod'],
                ['https://join.lc/','Legend Clan'],
                ['https://expanding.land/','Expanding Land']
            ];
            function canonical(href: string): string {
                try {
                    var url = new URL(href, location.href);
                    if (url.pathname === '/index.html') url.pathname = '/';
                    return url.href;
                } catch (_) { return href; }
            }
            var existing = new Set(Array.from(footer.querySelectorAll<HTMLAnchorElement>('a[href]'), function(a) {
                return canonical(a.href);
            }));
            links.forEach(function (item) {
                var href = canonical(item[0]);
                if (existing.has(href)) return;
                var a = document.createElement('a'); a.href=item[0]; a.textContent=item[1]; if(item[2]) a.setAttribute('data-i18n',item[2]); footer.appendChild(a);
                existing.add(href);
            });
            if (!footer.isConnected) document.body.appendChild(footer);
            if (window.LMi18n) LMi18n.ready(function(){LMi18n.apply(footer);});
        }
        if (help && window.LMi18n) {
            var syncChrome = function () {
                var t = window.lmT;
                if (!t) return;
                var play = document.querySelector('.lm-el-site-play');
                var translated = t('site.help.playNow');
                if (play && translated && translated !== 'site.help.playNow') play.textContent = translated;
                var themeLabel = t('site.toggleTheme');
                if (!themeLabel || themeLabel === 'site.toggleTheme') themeLabel = t('site.help.toggleTheme');
                if (themeLabel && themeLabel !== 'site.help.toggleTheme') {
                    button.setAttribute('aria-label',themeLabel); button.title=themeLabel;
                }
            };
            LMi18n.ready(syncChrome);
            LMi18n.onChange(function(){queueMicrotask(syncChrome);});
            preference.subscribe(syncChrome);
        }
        // Keep the current help section visually identifiable without changing its links.
        document.querySelectorAll<HTMLAnchorElement>('.nav a[href],.site-nav a[href]').forEach(function (a) {
            try {
                var u = new URL(a.href, location.href);
                if (u.origin === location.origin && u.pathname.replace(/index\.html$/,'') === location.pathname.replace(/index\.html$/,'') && !u.hash)
                    a.setAttribute('aria-current','page');
            } catch (_) {}
        });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',ready);
    else ready();
})();
