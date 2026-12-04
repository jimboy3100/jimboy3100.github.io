/* Native source of index.html inline region: theme-body. */
(window as Window & {LMPublicTheme?: LmPublicThemeApi}).LMPublicTheme?.subscribe(function(dark: boolean){document.body.classList.toggle('dark-theme',dark);});
