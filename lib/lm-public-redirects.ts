/* Public compatibility redirects. Keep synchronous inline execution in the old pages. */
(function (): void {
    'use strict';
    const script = document.currentScript;
    if (!script) return;
    const route = script.getAttribute('data-lm-redirect');
    switch (route) {
        case 'home':
            location.replace('https://www.legendmod.ml/' + (location.hash || ''));
            return;
        case 'skins':
            location.replace('https://www.legendmod.ml/skins/' + (location.hash || ''));
            return;
        case 'clan':
            location.replace('https://www.legendmod.ml/Lc/Lc.html');
            return;
        case 'extension-privacy':
            /* LMexpress/privacy.html: keeps what the address carried (#lm= language and theme from the game
             * or another Legend site, ?lm=) after #extension */
            location.replace('https://www.legendmod.ml/privacy.html' + location.search + '#' + ['extension'].concat(location.hash.replace(/^#/, '').split('&').filter(function (p) { return p && p !== 'extension'; })).join('&'));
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
    const parts = location.hash.slice(1).split('&');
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
