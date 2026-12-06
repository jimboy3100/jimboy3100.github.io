// Translations: switching Choose Language to Greek updates the menus at once (lmT, textLanguage, the old
// language-pack globals, the language pack handler, agar.io's texts), few keys are missing; Arabic is rtl.
// Runs last: it switches back to English and forgets the choice afterwards.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  function need(name: string, ok: boolean): void { if (!ok) fail.push(name); }
  const wait = async (cond: () => boolean, ms: number): Promise<boolean> => { const t0 = Date.now(); while (!cond() && Date.now() - t0 < ms) await new Promise((r) => { setTimeout(r, 100); }); return cond(); };
  const L = window.LMi18n;
  need('LMi18n', !!L && typeof L.setLang === 'function');
  if (!L) return { fail, info };
  /* the one-time language window: the smoke test marks it as asked (developers/tests/i18n-firstrun.js
   * tests a real first visit), so it must not be there; opened here on purpose to check it */
  need('first-run chooser stays away once asked', !document.getElementById('lm-lang-first') && localStorage.getItem('lmLangAsked') === '1');
  need('chooser functions', typeof _lmShowLanguageChooser === 'function' && typeof _lmFirstLanguageChooser === 'function');
  if (typeof _lmShowLanguageChooser === 'function') _lmShowLanguageChooser();
  const first = document.getElementById('lm-lang-first');
  need('chooser opens', !!first);
  if (first) {
    const fsel = first.querySelector('select.lm-lang-select') as HTMLSelectElement | null;
    need('chooser: supported languages, current one picked', !!fsel && fsel.options.length === L.codes.length && fsel.value === L.num());
    const r = first.querySelector('.modal-content')!.getBoundingClientRect();
    info.chooser = Math.round(r.width) + 'x' + Math.round(r.height) + ' in ' + innerWidth + 'x' + innerHeight;
    need('chooser fits the screen', r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight);
    const hb = first.querySelector('.modal-header')!.getBoundingClientRect(), cb = first.querySelector('.lm-lang-first-close')!.getBoundingClientRect();
    need('chooser: close button on the right', cb.left > hb.left + hb.width / 2);
    need('chooser: coloured OK button', /btn-success/.test(first.querySelector('.lm-lang-first-ok')!.className));
    /* Esc: keeps the browser's language, not saved, never asked again */
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
    need('chooser: Esc closes it', !document.getElementById('lm-lang-first'));
    need('chooser: nothing saved, asked once', localStorage.getItem('languagemod') == null && localStorage.getItem('lmLangAsked') === '1');
    if (typeof _lmFirstLanguageChooser === 'function') _lmFirstLanguageChooser();
    await new Promise((r2) => { setTimeout(r2, 1500); });
    need('chooser: not again', !document.getElementById('lm-lang-first'));
  }
  let saved: string | null = null;
  try { saved = localStorage.getItem('languagemod'); } catch (e) { }
  const start = L.lang();
  info.start = start;
  /* the smoke test can start the mod in another browser language (SMOKE_LANG): English first, as the baseline */
  const selEn = document.getElementById('legendlanguages');
  if (start !== 'en') {
    if (selEn) { $(selEn).val('1'); changeModLanguage(false); } else L.setLang(1);
    need('English baseline', await wait(() => L.lang() === 'en', 10000));
    await new Promise((r) => { setTimeout(r, 500); });
  }
  const winRec = window as unknown as Record<string, unknown>;
  const english = { leagues: lmT('leagues'), showMass: textLanguage.showMass, cog: winRec.Languageletter2 };
  /* the player's way: the Choose Language list */
  const sel = document.getElementById('legendlanguages');
  need('#legendlanguages', !!sel);
  if (sel) { $(sel).val('2'); changeModLanguage(true); }
  else L.setLang(2);
  need('switched to Greek', await wait(() => L.lang() === 'el' && typeof window.lmApplyLanguagePack === 'function', 10000));
  await new Promise((r) => { setTimeout(r, 500); });
  need('lmT Greek', lmT('leagues') !== english.leagues && /[\u0370-\u03ff]/.test(lmT('leagues')));
  need('textLanguage Greek (in place)', textLanguage.showMass !== english.showMass && /[\u0370-\u03ff]/.test(textLanguage.showMass) && window.textLanguage === textLanguage);
  need('old global Languageletter2 Greek', /[\u0370-\u03ff]/.test(String(winRec.Languageletter2)));
  /* every Theme tab row and hotkey row has its own setting's name (the language pack handler named
   * them by row position: from the first added row on they had the names of other settings) */
  const norm = (s: unknown): string => String(s == null ? '' : s).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').replace(/:\s*$/, '').trim();
  const wrong: string[] = [];
  const tlRec = textLanguage as unknown as Record<string, unknown>;
  $('#theme .color-box, #theme .font-box, #theme .preset-box, #theme .input-box, #theme .slider-box, #theme .lm-theme-switch').each(function (this: HTMLElement) {
    const f = $(this).find('input[id], select[id]')[0] as HTMLElement | undefined, t = $(this).find('.title-box, .value-label, .lm-theme-switch-name')[0] as HTMLElement | undefined;
    if (!f || !t || t.hasAttribute('data-i18n')) return;
    const want = tlRec[f.id.replace(/-slider$/, '')];
    if (typeof want !== 'string' || !want) return;
    const got = norm(t.textContent);
    if (got.indexOf(norm(want)) !== 0) wrong.push(f.id + ': ' + got.slice(0, 30));
  });
  $('#hotkeys-cfg .custom-key-in').each(function (this: HTMLElement) {
    const c = hotkeysCommand[this.id];
    if (!c || c.type === 'command') return;
    const got = norm($(this).closest('.row').find('.key-label').text());
    if (got !== norm(c.label)) wrong.push(this.id + ': ' + got.slice(0, 30));
  });
  info.wrongNames = wrong.length;
  need('Theme and hotkey rows named by their own setting in Greek' + (wrong.length ? ': ' + wrong.slice(0, 4).join(', ') : ''), !wrong.length);
  /* Settings tab links, Export / import window and Settings > Sounds rows: each by its own id (by
   * position the Copy debug info link got the theme's restore text and the theme link stayed English) */
  const own = [['#lm-restore-settings', 'Languageletter117'], ['#lm-restore-theme', 'Languageletter170'], ['#lm-exp-title', 'Languageletter118'],
    ['#lm-imp-title', 'Languageletter119'], ['#lm-exp-info', 'Languageletter120'], ['#lm-imp-info', 'Languageletter121'],
    ['#messageSound', 'Languageletter287'], ['#commandSound', 'Languageletter288'], ['#virusSoundurl', 'Languageletter41d']];
  const badLinks: string[] = [];
  own.forEach((o) => {
    let e = $(o[0]); if (e.is('input')) e = e.closest('.input-box').find('.title-box');
    const want = norm(winRec[o[1]]);
    if (!e.length || !/[\u0370-\u03ff]/.test(want) || norm(e.text()).indexOf(want) !== 0) badLinks.push(o[0] + ': ' + norm(e.text()).slice(0, 30));
  });
  const dbg = $('#lm-copy-debug');
  if (!dbg.length || norm(dbg.text()) !== norm(lmT('game1.set.copyDebug')) || !/[\u0370-\u03ff]/.test(String(dbg.text()))) badLinks.push('#lm-copy-debug: ' + norm(dbg.text()).slice(0, 30));
  need('Settings links, Export / import titles and sound rows named by their own id in Greek' + (badLinks.length ? ': ' + badLinks.join(', ') : ''), !badLinks.length);
  /* the Settings tab rows take the new language at once, as after a reload (they kept the language the
   * menu was built in): switches, sliders, named fields, section headings, the presets row, the search
   * box and the "Needs: ..." notes */
  const greek = (s: unknown): boolean => /[\u0370-\u03ff]/.test(String(s || ''));
  const stale: string[] = [];
  $('#og-options .options-box > label').each(function (this: HTMLElement) {
    const f = this.querySelector('input[type="checkbox"][id]') as HTMLInputElement | null, want = f && tlRec[f.id];
    if (!f || !greek(want) || !this.firstChild || this.firstChild.nodeType !== 3) return;
    if (norm(this.firstChild.nodeValue) !== norm(want)) stale.push(f.id + ': ' + norm(this.firstChild.nodeValue).slice(0, 24));
  });
  $('#og-options .slider-box, #og-options .input-box').each(function (this: HTMLElement) {
    const f = this.querySelector('input[id], select[id]') as HTMLElement | null, t = this.querySelector('.value-label, .title-box');
    if (!f || !t || t.hasAttribute('data-i18n')) return;
    const want = tlRec[f.id.replace(/-(slider|select)$/, '')];
    if (greek(want) && norm(t.textContent).indexOf(norm(want)) !== 0 && !greek(t.textContent)) stale.push(f.id + ': ' + norm(t.textContent).slice(0, 24));
  });
  $('#og-options .options-box > h5').each(function (this: HTMLElement) { if (greek(tlRec[this.getAttribute('data-lm-head') || '']) && !greek(this.textContent)) stale.push('heading ' + norm(this.textContent).slice(0, 24)); });
  const pre: Array<[string | HTMLElement, string]> = [['.lm-presets-title', 'lmPresets'], ['.lm-preset-undo', 'lmPresetUndo']];
  $('.lm-preset-btn').each(function (this: HTMLElement) { const p = application.lmPresets && (application.lmPresets as unknown as Record<string, { key?: string }>)[this.getAttribute('data-preset') || '']; if (p && p.key) pre.push([this, p.key]); });
  pre.forEach((p) => { const e = $(p[0]).first(); if (e.length && norm(e.text()).replace(/:$/, '') !== norm(lmT(p[1]))) stale.push('presets: ' + norm(e.text()).slice(0, 24)); });
  if (!greek($('#lm-settings-search').attr('placeholder'))) stale.push('search box');
  $('#og-options .lm-dep-off[data-lm-why]').each(function (this: HTMLElement) { if (!greek(this.getAttribute('data-lm-why'))) stale.push('note ' + (this.getAttribute('data-lm-why') || '').slice(0, 24)); });
  info.settingsStale = stale.length;
  need('Settings rows in Greek at once' + (stale.length ? ': ' + stale.slice(0, 5).join(', ') : ''), !stale.length);
  /* Theme > HUD text size keeps the ": " before its value; the Teamboard logo text field follows too */
  const hts = $('#a11yHudTextScale-slider').closest('.slider-box').find('.value-label');
  need('Theme > HUD text size keeps the ": " before its value', !hts.length || /:\s*$/.test(String(hts.text())));
  need('Theme > Teamboard logo text field Greek', !$('#teambtext').length || greek($('#teambtext').attr('placeholder')));
  /* the Leaderboard logo text field is named as the leaderboard's, not as the teamboard's */
  need('Theme > Leaderboard logo text field named as the leaderboard one: ' + $('#leadbtext').attr('placeholder'), !$('#leadbtext').length || $('#leadbtext').attr('placeholder') === lmT('pack.leaderboardLogoText'));
  const cog = $('.ogicon-cog').first();
  need('settings tab tooltip Greek', !cog.length || cog.attr('data-original-title') === winRec.Languageletter2);
  const play = $('[data-itr="page_play"]').first();
  if (play.length) need('agar.io text Greek', /[\u0370-\u03ff]/.test(String(play.text())));
  /* the main-menu Home tab controls of play.html / LMexpress.html: texts from their data-i18n* attributes (the pack
   * keys of the old globals), no longer written one by one by the language pack handler (DUP-15) */
  const homeTab: Array<[string, string, string]> = [['#nick', 'placeholder', 'pack.name'], ['#nick', 'data-original-title', 'pack.insertYourInGame'],
    ['#region', 'data-original-title', 'pack.theRegionToPlay'], ['#gamemode', 'data-original-title', 'pack.theModeToPlay'],
    ['[data-itr="page_play"]', '', 'pack.play'], ['[data-itr="page_play_as_guest"]', '', 'pack.playAsGuest'], ['[data-itr="page_login_and_play"]', '', 'pack.loginAndPlay'],
    ['[data-itr="page_menu_login_facebook"]', '', 'pack.signInWithFacebook'], ['[data-itr="page_menu_login_google"]', '', 'pack.signInWithGoogle'],
    ['[data-itr="page_spectate"]', 'data-original-title', 'pack.spectate'], ['[data-itr="page_logout"]', 'data-original-title', 'pack.logout']];
  const homeBad: string[] = [];
  homeTab.forEach((h) => {
    const e = document.querySelector(h[0]);
    /* agar-auth.js replaces the Facebook button with the Discord one */
    if (!e) { if (h[2] !== 'pack.signInWithFacebook') homeBad.push(h[0] + ' missing'); return; }
    const got = h[1] ? e.getAttribute(h[1]) : e.textContent;
    if (e.getAttribute(h[1] ? 'data-i18n-' + h[1] : 'data-i18n') !== h[2]) homeBad.push(h[0] + ' not marked ' + h[2]);
    else if (got !== lmT(h[2])) homeBad.push(h[0] + ' ' + (h[1] || 'text') + ': ' + String(got).slice(0, 24));
  });
  /* agar.io's setUI writes the data-itr texts once at start; the language pack handler applies the pack texts again */
  const playEl = document.querySelector('[data-itr="page_play"]');
  if (playEl && typeof window.lmApplyLanguagePack === 'function') {
    playEl.textContent = 'x';
    /* the toasts' own .btn-play buttons (found server, chat commands) keep their texts */
    const toastBtn = document.createElement('button');
    toastBtn.className = 'btn btn-sm btn-primary btn-play btn-needs-server';
    toastBtn.textContent = 'keep';
    document.body.appendChild(toastBtn);
    window.lmApplyLanguagePack();
    if (playEl.textContent !== lmT('pack.play')) homeBad.push('Play not applied again by the handler: ' + playEl.textContent);
    if (toastBtn.textContent !== 'keep') homeBad.push('a toast Play button renamed by the handler: ' + toastBtn.textContent);
    toastBtn.remove();
  }
  info.homeTab = homeTab.length - homeBad.length;
  need('main-menu Home tab controls from data-i18n in Greek' + (homeBad.length ? ': ' + homeBad.slice(0, 4).join(', ') : ''), !homeBad.length);
  /* the main-menu tab tooltips, built by core/app/app-menu-build.ts and modules/boot/dom-setup.ts: Bootstrap's
   * data-original-title copy from their data-i18n-data-original-title pack keys, not written by the handler (DUP-15b) */
  const tabs: Array<[string, string]> = [['.menu-tabs .ogicon-home', 'pack.home'], ['.menu-tabs .ogicon-cog', 'pack.settings'],
    ['.menu-tabs .ogicon-droplet', 'pack.theme'], ['.menu-tabs .hotkeys-link.ogicon-keyboard', 'pack.hotkeys'],
    ['.menu-tabs .ogicon-user', 'pack.user'], ['.menu-tabs .legend-tab', 'pack.tools']];
  const tabBad: string[] = [];
  tabs.forEach((t) => {
    const e = document.querySelector(t[0]);
    if (!e) { tabBad.push(t[0] + ' missing'); return; }
    const got = e.getAttribute('data-original-title');
    if (e.getAttribute('data-i18n-data-original-title') !== t[1]) tabBad.push(t[0] + ' not marked ' + t[1]);
    else if (got !== lmT(t[1]) || !greek(got)) tabBad.push(t[0] + ': ' + String(got).slice(0, 24));
  });
  const homeIcon = document.querySelector('.menu-tabs .ogicon-home');
  if (homeIcon && typeof window.lmApplyLanguagePack === 'function') {
    homeIcon.setAttribute('data-original-title', 'x');
    window.lmApplyLanguagePack();
    if (homeIcon.getAttribute('data-original-title') !== 'x') tabBad.push('the handler still writes the Home tab tooltip');
    if (typeof L.apply === 'function') L.apply(homeIcon);
    if (homeIcon.getAttribute('data-original-title') !== lmT('pack.home')) tabBad.push('LMi18n.apply does not fill the Home tab tooltip');
  }
  info.menuTabs = tabs.length - tabBad.length;
  need('main-menu tab tooltips from data-i18n in Greek' + (tabBad.length ? ': ' + tabBad.slice(0, 4).join(', ') : ''), !tabBad.length);
  need('languagemod saved', localStorage.getItem('languagemod') === '2');
  const miss = L.missing();
  info.missing = Object.keys(miss).length;
  info.missingKeys = Object.keys(miss).slice(0, 8).join(',');
  /* keys the code asks for that no pack has yet (stage 2 moves their English into the packs) */
  need('few missing keys (' + info.missing + ')', (info.missing as number) <= 40);
  /* Arabic: right to left */
  L.setLang(6);
  need('Arabic', await wait(() => L.lang() === 'ar', 8000));
  need('Arabic dir rtl', L.dir() === 'rtl' && document.documentElement.getAttribute('lang') === 'ar');
  need('Arabic text', /[\u0600-\u06ff]/.test(lmT('leagues')));
  /* back to how the page started */
  if (sel) { $(sel).val('1'); changeModLanguage(false); } else L.setLang(1);
  await wait(() => L.lang() === 'en', 5000);
  need('back to English', lmT('leagues') === english.leagues && textLanguage.showMass === english.showMass);
  need('Leaderboard logo text field in English again', !$('#leadbtext').length || $('#leadbtext').attr('placeholder') === lmT('pack.leaderboardLogoText'));
  /* a run in another browser language goes back to it (not saved, as before the probe) */
  if (start !== 'en') { L.setLang(start); await wait(() => L.lang() === start, 5000); }
  try { if (saved == null) localStorage.removeItem('languagemod'); else localStorage.setItem('languagemod', saved); } catch (e) { }
  window.languagemod = saved;
  return { fail, info };
})()
