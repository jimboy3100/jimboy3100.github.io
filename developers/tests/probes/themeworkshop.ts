// Theme workshop: the window opens from its button at the top of the Theme tab (no hotkey) and
// fits the screen; the Theme tab has no My themes row and no Theme preset / Menu theme lists any
// more; the gallery lists every shipped game and menu preset, and Apply sets the values the old
// lists set; a gallery theme is installed and previewed; Revert (and the automatic
// revert) put the theme back exactly; a theme with a URL shows it first; compare, export and
// import work; the x closes it. Everything is put back.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  let i = 0;
  for (i = 0; i < 40 && !(window.LMThemeWorkshop && typeof LMThemeWorkshop.open === 'function' && $('#theme .lm-tw-open').length); i++) await wait(250);
  let TW = window.LMThemeWorkshop;
  if (!TW || typeof TW.open !== 'function') return { fail: ['LMThemeWorkshop not loaded'] };
  if (window.hotkeysCommand && hotkeysCommand['hk-lmThemeWorkshop']) fail.push('the removed hotkey hk-lmThemeWorkshop is back');
  const openBtn = $('#theme .lm-tw-open');
  if (openBtn.length !== 1 || !openBtn.is($('#theme-main').children().first())) fail.push('workshop button not at the top of the Theme tab');
  if ($('#themePreset, #menuPreset').length) fail.push('the removed Theme preset / Menu theme list is still there');
  if ($('#lm-mythemes-box, #lm-mythemes').length || window.LMMyThemes) fail.push('the removed My themes row is still there');
  const keys = ['lmThemeWorkshop', 'ogarioThemeSettings', 'ogarioSettings'];
  const saved: Record<string, string | null> = {};
  keys.forEach((k) => { saved[k] = localStorage.getItem(k); });
  localStorage.removeItem('lmThemeWorkshop');
  const themeBefore = JSON.stringify(defaultSettings), storedBefore = localStorage.getItem('ogarioThemeSettings');
  const soundsBefore = JSON.stringify([defaultmapsettings.messageSound, defaultmapsettings.commandSound, defaultmapsettings.virusSoundurl]);
  const origConfirm = window.confirm;
  window.confirm = () => true;
  const within = (el: HTMLElement): boolean => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
  };
  try {
    $('#theme .lm-tw-open').first().trigger('click');
    /* the file is loaded the first time the window opens (feature-loaders.js) */
    for (i = 0; i < 40 && !document.getElementById('lm-tw'); i++) await wait(250);
    TW = window.LMThemeWorkshop!;
    const f = document.getElementById('lm-tw');
    if (!f) return { fail: fail.concat(['window did not open from the Theme tab button']) };
    const win = f.querySelector('.lm-tw-win') as HTMLElement;
    const wr = win.getBoundingClientRect();
    info.win = Math.round(wr.width) + 'x' + Math.round(wr.height) + ' in ' + innerWidth + 'x' + innerHeight;
    if (!within(win)) fail.push('window does not fit the screen: ' + info.win);
    const x = f.querySelector('.lm-tw-x')!.getBoundingClientRect();
    if (x.width < 36 || x.height < 30) fail.push('close button too small to tap: ' + Math.round(x.width) + 'x' + Math.round(x.height));

    // gallery: loaded from the repo, a theme installed
    $('#lm-tw .lm-tw-tabs button[data-tab=gallery]').trigger('click');
    for (i = 0; i < 40 && !$('#lm-tw .lm-tw-gitem').length; i++) await wait(200);
    const gallery = $('#lm-tw .lm-tw-gitem').length;
    info.gallery = gallery;
    if (gallery < 4) fail.push('gallery shows ' + gallery + ' themes');
    if (String($('#lm-tw .lm-tw-body').text() || '').indexOf(lmT('modules.themeworkshop.publishNote')) < 0) fail.push('gallery does not say how to share a theme');
    /* the window's own import / export tab and buttons were removed (Settings > Export / Import is the one place) */
    if ($('#lm-tw [data-act=export], #lm-tw [data-act=import], #lm-tw #lm-tw-text, #lm-tw [data-tab=io]').length) fail.push('theme workshop still has its own import / export');
    $('#lm-tw [data-act=ginstall][data-id=neon]').trigger('click');
    const mine = TW.list().filter((t) => t.src === 'g:neon')[0];
    if (!mine) fail.push('Neon not installed');
    if (!$('#lm-tw [data-act=ginstall][data-id=neon]').prop('disabled')) fail.push('install button not marked as installed');

    // URLs are shown before a theme that uses them is previewed
    $('#lm-tw [data-act=gpv][data-id=retro]').trigger('click');
    if (TW.previewing()) fail.push('Retro previewed without showing its cursor URL');
    if (!/cursor_15\.cur/.test(String($('#lm-tw .lm-tw-urls code').text() || ''))) fail.push('cursor URL not listed before the preview');
    $('#lm-tw [data-act=pv-cancel]').trigger('click');
    if ($('#lm-tw .lm-tw-urls').length || TW.previewing()) fail.push('Cancel did not drop the URL check');

    // preview from My themes, then Revert
    if (mine) {
      $('#lm-tw .lm-tw-tabs button[data-tab=mine]').trigger('click');
      $('#lm-tw [data-act=pv][data-id=' + mine.id + ']').trigger('click');
      if (!TW.previewing()) fail.push('preview did not start');
      if (defaultSettings.bgColor !== '#05010f' || defaultSettings.menuMainColor !== '#ff00d4') fail.push('preview not applied (bgColor ' + defaultSettings.bgColor + ')');
      if (localStorage.getItem('ogarioThemeSettings') !== storedBefore) fail.push('preview was saved');
      const bar = document.getElementById('lm-tw-pv');
      if (!bar) fail.push('no Keep / Revert bar');
      else {
        if (!within(bar)) fail.push('preview bar off screen');
        if (f.style.display !== 'none') fail.push('window not out of the way during the preview');
      }
      await wait(700); // the Theme tab saves 600 ms after a control change
      if (localStorage.getItem('ogarioThemeSettings') !== storedBefore) fail.push('preview saved by the Theme tab auto-save');
      $('#lm-tw-pv [data-pv=revert]').trigger('click');
      if (TW.previewing()) fail.push('Revert did not end the preview');
      if (JSON.stringify(defaultSettings) !== themeBefore) {
        const a = JSON.parse(themeBefore) as Record<string, unknown>, d: string[] = [];
        for (const k in a) if (a[k] !== (defaultSettings as Record<string, unknown>)[k]) d.push(k + ': ' + a[k] + ' -> ' + (defaultSettings as Record<string, unknown>)[k]);
        fail.push('theme not restored exactly: ' + d.slice(0, 6).join('; '));
      }
      if (localStorage.getItem('ogarioThemeSettings') !== storedBefore) fail.push('stored theme changed after Revert');
      if (document.getElementById('lm-tw-pv')) fail.push('preview bar left after Revert');
      if (!document.getElementById('lm-tw') || document.getElementById('lm-tw')!.style.display === 'none') fail.push('window not back after Revert');
      await wait(700);
      if (localStorage.getItem('ogarioThemeSettings') !== storedBefore) fail.push('stored theme changed after Revert (auto-save)');

      // compare current vs Neon
      $('#lm-tw [data-act=cmp][data-id="m:' + mine.id + '"]').first().trigger('click');
      const compareRows = $('#lm-tw table tr').length - 1;
      info.compareRows = compareRows;
      if (!(compareRows > 10)) fail.push('comparison lists ' + compareRows + ' differences');

      // export and import again
      const pkg = TW.exportPackage(mine.id);
      if (!pkg || pkg.format !== 'lm-theme' || pkg.theme.bgColor !== '#05010f') fail.push('export: ' + JSON.stringify(pkg).slice(0, 80));
      const n = TW.list().length;
      TW.importText(JSON.stringify(pkg));
      if (TW.list().length !== n + 1) fail.push('import of the export did not add a theme');
    }

    // the automatic revert, with a short time
    TW.preview({ theme: { bgColor: '#010203' } }, 'probe', 400);
    if (defaultSettings.bgColor !== '#010203') fail.push('scripted preview not applied');
    if (!TW.previewing()) fail.push('scripted preview ended before it was shown');
    await wait(1000);
    /* its timer checks 4 times a second; a slow machine runs it later (bounded) */
    for (i = 0; i < 40 && TW.previewing(); i++) await wait(200);
    if (TW.previewing()) fail.push('preview did not revert by itself');
    if (JSON.stringify(defaultSettings) !== themeBefore) fail.push('automatic revert did not restore the theme exactly');
    if (JSON.stringify([defaultmapsettings.messageSound, defaultmapsettings.commandSound, defaultmapsettings.virusSoundurl]) !== soundsBefore) fail.push('sounds changed');

    // the shipped presets: every one listed; Apply sets what the old Theme preset / Menu theme
    // lists set (each preset value through the theme schema, as the removed Settings.changePreset did)
    $('#lm-tw .lm-tw-tabs button[data-tab=gallery]').trigger('click');
    const nPresets = Object.keys(themePresets).length + Object.keys(themeMenus).length;
    info.presets = $('#lm-tw [data-act=bapply]').length + '/' + nPresets;
    if ($('#lm-tw [data-act=bapply]').length !== nPresets) fail.push('gallery lists ' + info.presets + ' shipped presets');
    const before = JSON.parse(JSON.stringify(defaultSettings)) as Record<string, unknown>;
    const dsRec = defaultSettings as Record<string, unknown>;
    ([['game-legendv1', themePresets.legendv1], ['game-colorblind', themePresets.colorblind], ['menu-agario', themeMenus.agario]] as Array<[string, Record<string, unknown>]>).forEach((pr) => {
      const start = JSON.parse(JSON.stringify(defaultSettings)) as Record<string, unknown>, p = pr[1], bad: string[] = [];
      if (!$('#lm-tw [data-act=bapply][data-id=' + pr[0] + ']').length) { fail.push('no Apply for ' + pr[0]); return; }
      $('#lm-tw [data-act=bapply][data-id=' + pr[0] + ']').trigger('click');
      for (const k in defaultSettings) {
        let want = start[k];
        if (Object.prototype.hasOwnProperty.call(p, k)) { const v = lmThemeValue(k, p[k]); if (v !== undefined) want = v; }
        /* a font's family / weight follow the font (setFont), and miniMapTop follows miniMapWidth (setMiniMapWidth), as with the old lists */
        if (/Font(Family|Weight)$/.test(k) && dsRec[k] !== start[k]) continue;
        if (k === 'miniMapTop' && !Object.prototype.hasOwnProperty.call(p, k) && dsRec[k] === Math.round(20 * (Number(dsRec.miniMapWidth) / 200))) continue;
        if (JSON.stringify(dsRec[k]) !== JSON.stringify(want)) bad.push(k + ': ' + dsRec[k] + ' (want ' + want + ')');
      }
      if (bad.length) fail.push(pr[0] + ' applied other values than the old list: ' + bad.slice(0, 5).join('; '));
      if (localStorage.getItem('ogarioThemeSettings') !== JSON.stringify(defaultSettings)) fail.push(pr[0] + ' not saved');
    });
    if ('preset' in defaultSettings || 'menuPreset' in defaultSettings) fail.push('the removed preset names are still settings');
    /* the theme from before the presets */
    TW.preview({ theme: before }, 'probe');
    TW.keep();
    defaultSettings.lbTeammateColor = before.lbTeammateColor;
    if (JSON.stringify(defaultSettings) !== themeBefore) fail.push('theme not put back after the preset checks');

    // the x closes it
    $('#lm-tw .lm-tw-x').trigger('click');
    if (document.getElementById('lm-tw')) fail.push('close button did not close the window');
  } finally {
    if (TW && TW.previewing()) TW.revert();
    window.confirm = origConfirm;
    keys.forEach((k) => { if (saved[k] === null) localStorage.removeItem(k); else localStorage.setItem(k, saved[k]!); });
    $('#lm-tw, #lm-tw-pv, #toast-container .toast').remove();
  }
  return { fail, info };
})()
