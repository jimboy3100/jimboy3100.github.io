/* Preserve the old Clan Party title/icon timer and its original public icon URL. */
(function (): void {
    setTimeout(function (): void {
        document.title = 'Legend ℄ Clan'; // i18n-ok: brand name in the tab title
        const link = document.querySelector<HTMLLinkElement>("link[rel*='icon']") || document.createElement('link');
        link.type = 'image/x-icon';
        link.rel = 'shortcut icon';
        link.href = 'https://jimboy3100.github.io/LMexpress/assets/icons/iconLc32.png';
        document.getElementsByTagName('head')[0].appendChild(link);
    }, 2000);
})();
