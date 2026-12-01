/* Public information pages only. Same preference as the Legend Mod homepage. */
(function () {
    'use strict';
    var root = document.documentElement;
    function saved() { try { return localStorage.getItem('theme'); } catch (_) { return null; } }
    function set(dark) { root.classList.toggle('lm-web-dark', dark); }
    set(saved() === 'dark' || (!saved() && window.matchMedia('(prefers-color-scheme: dark)').matches));
    window.addEventListener('storage', function (event) {
        if (event.key === 'theme') set(event.newValue === 'dark' || (!event.newValue && window.matchMedia('(prefers-color-scheme: dark)').matches));
    });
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
            button.setAttribute('aria-label', dark ? 'Light theme' : 'Dark theme');
            button.title = button.getAttribute('aria-label');
            button.setAttribute('aria-pressed', String(dark));
        }
        button.addEventListener('click', function () {
            var dark = !root.classList.contains('lm-web-dark');
            set(dark);
            try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch (_) {}
            label();
        });
        label();
        window.addEventListener('storage', function (event) { if (event.key === 'theme') label(); });
        bar.appendChild(button);
        var nav = help && document.querySelector('body > .site-nav, body > .nav, body > nav:not(.lm-web-toolbar)');
        if (nav && !nav.classList.contains('site-nav') && !nav.classList.contains('nav')) nav.classList.add('site-nav');
        if (nav) {
            var brand = document.querySelector('.lm-el-site-brand');
            if (!brand) {
                brand = document.createElement('div');
                brand.className = 'lm-el-site-brand';
                brand.innerHTML = '<a class="lm-el-site-identity" href="https://help.expanding.land/"><img src="https://www.legendmod.ml/LMexpress/assets/icons/expanding_ico.ico" width="40" height="40" alt=""><span>Expanding Land</span></a><a class="lm-el-site-play" href="https://expanding.land/">Play Now</a>';
                document.body.insertBefore(brand, document.body.firstChild);
            }
            brand.after(nav);
            nav.appendChild(bar);
        } else document.body.insertBefore(bar, document.body.firstChild);
        if (window.LMi18n) {
            var picker = document.querySelector('[data-lm-lang-picker]');
            if (!picker) {
                picker = document.createElement('span');
                picker.setAttribute('data-lm-lang-picker','');
            }
            var previous = picker.parentElement;
            bar.insertBefore(picker,button);
            if (previous && previous !== bar && (previous.classList.contains('lm-lang-row') || previous.classList.contains('lm-lang-bar')) &&
                !previous.children.length && !previous.textContent.trim()) previous.remove();
            if (LMi18n.renderPickers) LMi18n.renderPickers(bar);
        }
        if (help && nav && !document.querySelector('.lm-el-site-footer')) {
            var footer = document.querySelector('body > footer') || document.createElement('footer');
            footer.classList.add('legal-bar','lm-el-site-footer');
            footer.setAttribute('aria-label','Legal and community links');
            var links = [
                ['https://expanding.land/privacy.html','Privacy Policy','site.help.privacyPolicy'],
                ['https://expanding.land/terms.html','Terms of Service','site.help.termsOfService'],
                ['https://discord.com/invite/JUfpR9k','Discord'],
                ['https://www.legendmod.ml/','Legend Mod'],
                ['https://join.lc/','Legend Clan'],
                ['https://expanding.land/','Expanding Land']
            ];
            links.forEach(function (item) {
                var already = Array.from(footer.querySelectorAll('a[href]')).some(function(a) {
                    return a.href.replace(/\/$/,'') === item[0].replace(/\/$/,'');
                });
                if (already) return;
                var a = document.createElement('a'); a.href=item[0]; a.textContent=item[1]; if(item[2]) a.setAttribute('data-i18n',item[2]); footer.appendChild(a);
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
                var themeLabel = t('site.help.toggleTheme');
                if (themeLabel && themeLabel !== 'site.help.toggleTheme') {
                    button.setAttribute('aria-label',themeLabel); button.title=themeLabel;
                }
            };
            LMi18n.ready(syncChrome);
            LMi18n.onChange(function(){queueMicrotask(syncChrome);});
            button.addEventListener('click',syncChrome);
        }
        // A text translation may contain legacy HTML entities; display only the intended separator.
        if (document.body.classList.contains('lm-web-help-home') && window.LMi18n) {
            var fixSeparator = function () {
                var sub = document.querySelector('.lm-web-help-home .sub');
                if (sub) sub.textContent = sub.textContent.replace(/&bull;/g,'·');
            };
            LMi18n.ready(fixSeparator);
            LMi18n.onChange(function(){ queueMicrotask(fixSeparator); });
        }
        // Keep the current help section visually identifiable without changing its links.
        document.querySelectorAll('.nav a[href],.site-nav a[href]').forEach(function (a) {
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
