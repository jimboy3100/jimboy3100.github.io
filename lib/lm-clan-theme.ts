/* Native source of Lc/Lc.html's early theme subscription. */
(function (): void {
    const site = window as Window & { LMPublicTheme?: LmPublicThemeApi };
    site.LMPublicTheme?.subscribe(function (dark: boolean): void {
        document.documentElement.classList.toggle('dark-theme', dark);
    });
})();
