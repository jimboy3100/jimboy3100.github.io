/* Existing final page translation pass: the texts marked data-i18n above (profile, boosts, potions,
 * region list...) in the chosen language; a language change fills them again (LMi18n.setLang applies
 * the whole page) */
(function (): void {
    const w = window as Window & { LMi18n?: Pick<LmI18nApi, 'apply'> };
    if (w.LMi18n) w.LMi18n.apply(document.body);
})();
