/* Public compatibility redirects. Keep synchronous inline execution in the old pages. */
(function (): void {
    'use strict';
    const script = document.currentScript;
    if (!script) return;
    const route = script.getAttribute('data-lm-redirect');
    const rawParts = location.hash.slice(1).split('&');
    const lmHashParts = rawParts.filter(part => /^lm=[A-Za-z0-9_%.,:+=-]{1,512}$/.test(part));
    function safeSearch(allowedKeys: string[]): string {
        if (!location.search) return '';
        const src = new URL(location.search, 'https://www.legendmod.ml').searchParams;
        const dst = new URL('https://www.legendmod.ml').searchParams;
        src.forEach((value, key) => {
            if (allowedKeys.indexOf(key) >= 0 && value.length <= 256 && !/[\r\n\0<>]/.test(value)) {
                dst.append(key, value);
            }
        });
        const str = dst.toString();
        return str ? '?' + str : '';
    }
    function buildHash(anchor: string | null): string {
        const out = (anchor ? [anchor] : []).concat(lmHashParts);
        return out.length ? '#' + out.join('&') : '';
    }
    switch (route) {
        case 'home': {
            const first = rawParts[0] || '';
            const homeAnchor = /^(Scripts|About|Features|Changelog|FPS|Developers|LMmobile|lm-install|lm-faq-[A-Za-z0-9-]+|controls|macros|skins|troubleshooting|servers)$/.test(first) ? first : null;
            const target = new URL('https://www.legendmod.ml/' + safeSearch(['lm', 'nav', 'ref', 'v']) + buildHash(homeAnchor));
            location.replace(target.href);
            return;
        }
        case 'skins': {
            const first = rawParts[0] || '';
            const skinAnchor = /^[A-Za-z0-9_-]{1,64}$/.test(first) ? first : null;
            const target = new URL('https://www.legendmod.ml/skins/' + safeSearch(['lm', 'v']) + buildHash(skinAnchor));
            location.replace(target.href);
            return;
        }
        case 'clan': {
            const first = rawParts[0] || '';
            const clanAnchor = /^(Clan|Members|Policies|Videos|Gallery|Friendship|BasicStrategy|ServerStatus|[A-Za-z0-9_-]{1,64})$/.test(first) && !/^lm=/.test(first) ? first : null;
            const target = new URL('https://www.legendmod.ml/Lc/Lc.html' + safeSearch(['lm', 'nav', 'v']) + buildHash(clanAnchor));
            location.replace(target.href);
            return;
        }
        case 'game':
            /* LMexpress/LMexpress.html, the old game page (retired on 2026-12-08): the game page with the
             * address's query and hash as they are (play.html reads its own launch parameters) */
            location.replace('https://www.legendmod.ml/play.html' + location.search + location.hash);
            return;
        case 'extension-privacy':
            /* LMexpress/privacy.html: keeps what the address carried (#lm= language and theme from the game
             * or another Legend site, ?lm=) after #extension */
            location.replace('https://www.legendmod.ml/privacy.html' + safeSearch(['lm']) + '#' + ['extension'].concat(rawParts.filter(function (p) { return p && p !== 'extension' && /^lm=/.test(p); })).join('&'));
            return;
        case 'features':
        case 'developers':
        case 'faq':
            break;
        default:
            return;
    }
    const target = new URL('/', location.origin);
    target.search = location.search;
    target.searchParams.delete('nav');
    const parts = rawParts;
    let anchor: string;
    if (route === 'features') anchor = 'Features';
    else if (route === 'developers') anchor = 'Developers';
    else {
        switch (parts[0]) {
            case 'controls':
            case 'macros': anchor = 'lm-faq-gameplay'; break;
            case 'skins': anchor = 'lm-faq-howDoIAdd'; break;
            case 'troubleshooting': anchor = 'lm-faq-setup'; break;
            case 'servers': anchor = 'lm-faq-doesLegendModWork'; break;
            default: anchor = 'lm-faq-setup';
        }
    }
    target.hash = [anchor].concat(parts.filter(part => part.indexOf('lm=') === 0)).join('&');
    location.replace(target.href);
})();
