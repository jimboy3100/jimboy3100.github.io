/* Native source of index.html inline region: replay. */
(function () {
            function required(id: string): HTMLElement {
                const node = document.getElementById(id);
                if (!node) throw Error('Homepage replay: missing #' + id);
                return node;
            }
            const start = required('LMiframeBtn');
            const close = required('LMCloseiframeBtn');
            const host = required('lm-replay-host');
            function stop(restoreFocus: boolean): void {
                host.textContent = '';
                close.hidden = true;
                start.hidden = false;
                start.setAttribute('aria-expanded', 'false');
                if (restoreFocus) start.focus();
            }
            start.addEventListener('click', function () {
                if (host.firstChild) return;
                var frame = document.createElement('iframe');
                frame.id = 'LMFrame-replay';
                frame.className = 'lm-replay-frame';
                frame.title = 'Legend Mod replay'; // i18n-ok: fallback; LMi18n applies replayFrameTitle below
                frame.setAttribute('data-i18n-title', 'site.index.replayFrameTitle');
                frame.src = '/play?replay=' + encodeURIComponent(location.origin + '/quarantine/extras-old/jim.lm');
                frame.allowFullscreen = true;
                host.appendChild(frame);
                if (window.LMi18n) LMi18n.apply(frame);
                start.setAttribute('aria-expanded', 'true');
                start.hidden = true;
                close.hidden = false;
                close.focus();
            });
            close.addEventListener('click', function () { stop(true); });
            const news = required('Changelog');
            var archives = Array.from(news.querySelectorAll<HTMLDetailsElement>('.lm-deferred-frame'));
            // The actual panel state is authoritative, regardless of how navigation happened.
            LMPublicMedia.watch(document, window, {
                roots: [news],
                onSync: function (suspended, visible) {
                    if (suspended || !visible(news)) {
                        if (host.firstChild) stop(false);
                        archives.forEach(function (details) { if (details.open) details.open = false; });
                    }
                }
            });
        })();

        function JoinLcPartyMode(): void {
            window.open('https://www.legendmod.ml/LMexpress/LMexpress.user.js');
            //setTimeout(function() {
            //window.location.href = "https://jimboy3100.github.io/Lc/LcPartyMode.html";
            //window.open('https://jimboy3100.github.io/Lc/LcPartyMode.html', '_blank',' scrollbars=yes,menubar=no,width=800,height=550, resizable=yes,toolbar=no,location=no,status=no');	
            //}, 2000);
        }
        // Theme preferences are shared with Clan and public documentation.
        (function () {
            const preference = (window as Window & {LMPublicTheme?: LmPublicThemeApi}).LMPublicTheme;
            const button = document.getElementById('theme-toggle');
            if (!preference || !button) return;
            preference.subscribe(function(dark) {
                button.setAttribute('aria-pressed', String(dark));
            });
            button.addEventListener('click', preference.toggle);
        })();
