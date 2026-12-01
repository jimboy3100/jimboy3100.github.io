/* Public information pages only. Same preference as the Legend Mod homepage. */
(function () {
    'use strict';
    var root = document.documentElement;
    function saved() { try { return localStorage.getItem('theme'); } catch (_) { return null; } }
    function set(dark) { root.classList.toggle('lm-web-dark', dark); }
    set(saved() === 'dark');
    window.addEventListener('storage', function (event) {
        if (event.key === 'theme') set(event.newValue === 'dark');
    });
    function ready() {
        if (!document.body.classList.contains('lm-web-doc') || document.body.classList.contains('lm-web-dialog') || document.querySelector('.lm-web-toolbar')) return;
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
        document.body.insertBefore(bar, document.body.firstChild);
        if (window.LMi18n) {
            var picker = document.querySelector('[data-lm-lang-picker]');
            if (!picker) {
                picker = document.createElement('span');
                picker.setAttribute('data-lm-lang-picker','');
            }
            var previous = picker.parentElement;
            bar.insertBefore(picker,button);
            if (previous && previous !== bar && previous.classList.contains('lm-lang-row') &&
                !previous.children.length && !previous.textContent.trim()) previous.remove();
            if (LMi18n.renderPickers) LMi18n.renderPickers(bar);
        }
        // Keep the current help section visually identifiable without changing its links.
        document.querySelectorAll('.nav a[href],.site-nav a[href]').forEach(function (a) {
            try {
                var u = new URL(a.href, location.href);
                if (u.origin === location.origin && u.pathname === location.pathname && !u.hash)
                    a.setAttribute('aria-current','page');
            } catch (_) {}
        });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',ready);
    else ready();
})();
