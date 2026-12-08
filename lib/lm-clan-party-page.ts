/* Keep the descriptive Party Mode page title and set the Clan PNG favicon with its actual PNG MIME type. */
(function (): void {
    const link = document.querySelector<HTMLLinkElement>("link[rel*='icon']") || document.createElement('link');
    link.type = 'image/png';
    link.rel = 'icon';
    link.href = 'https://jimboy3100.github.io/LMexpress/assets/icons/iconLc32.png';
    const head = document.getElementsByTagName('head')[0];
    if (head && !link.parentNode) head.appendChild(link);
})();
