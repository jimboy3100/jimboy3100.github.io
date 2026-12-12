// The settings menu, tabs and option groups were built.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sRec = defaultmapsettings as unknown as Record<string, unknown>;
  info['groups'] = $('#og-options').children().length;
  info['inputs'] = $('#og-options input').length;
  if ((info['groups'] as number) < 10) fail.push('#og-options has only ' + info['groups'] + ' groups');
  if ((info['inputs'] as number) < 50) fail.push('#og-options has only ' + info['inputs'] + ' inputs');
  ['.settings-tab a', '.legend-tab a', '.theme-tab a', '.hotkeys-link', '.profile-tab a', '#main-panel', '#og-settings', '#legend', '#theme', '#hotkeys', '#profile']
    .forEach((s) => { if (!$(s).length) fail.push('missing ' + s); });
  // #197: six native tabs in this order, one panel each in the menu, one shown at a time also when switching fast
  const tabHrefs = $('#main-menu > .menu-tabs > li > a').map(function (this: HTMLElement) { return this.getAttribute('href'); }).get().join();
  if (tabHrefs !== '#main-panel,#og-settings,#legend,#theme,#hotkeys,#profile') fail.push('menu tabs ' + tabHrefs);
  ['legend', 'hotkeys'].forEach((id) => { if ($('[id="' + id + '"]').length !== 1 || !$('#main-menu > #' + id + '.menu-panel').length) fail.push('#' + id + ' not one native menu panel'); });
  if ($('#hotkeys-inst, #close-hotkeys, #lm-hk-title, #hotkeys-menu').length) fail.push('Hotkeys window parts left');
  if ($('.menu-tabs > li[style]').length) fail.push('inline tab widths');
  const tabWas = $('.menu-tabs > li.active > a').attr('href') || '#main-panel';
  ['#hotkeys', '#legend', '#hotkeys', '#theme', '#legend', '#profile', '#hotkeys'].forEach((h) => { $('.menu-tabs a[href="' + h + '"]').trigger('click'); });
  const shown = $('#main-menu > .menu-panel').filter(function (this: HTMLElement) { return this.style.display !== 'none' && $(this).css('display') !== 'none'; }).map(function (this: HTMLElement) { return this.id; }).get();
  if (shown.join() !== 'hotkeys') fail.push('panels shown after fast switching: ' + shown.join());
  if (!document.getElementById('hotkeys-help') || !($('#hotkeys-help').attr('title') || $('#hotkeys-help').attr('data-original-title'))) fail.push('Hotkeys help tooltip missing'); // the bootstrap tip keeps the text in data-original-title (#197 review)
  $('.menu-tabs a[href="' + tabWas + '"]').trigger('click');
  // keyboard hotkeys live in the Hotkeys tab only: no Hotkeys button in Settings (the settings search stays)
  if ($('#og-settings #lm-open-hotkeys-btn').length) fail.push('hotkeys button in the Settings tab');
  // the Command Centre is deleted: no module, button, hotkey or quick bar, and Ctrl+K opens nothing
  if (window.LMCommandCentre || document.getElementById('lm-cc-open') || document.getElementById('lm-cc-bar') || ('hk-commandCentre' in hotkeysCommand) || ('commandCentreBar' in defaultmapsettings)) fail.push('Command Centre parts left');
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', keyCode: 75, ctrlKey: true, bubbles: true }));
  if (document.getElementById('lm-cc')) fail.push('Ctrl+K opened a Command Centre');
  if (!$('#lm-settings-search').closest('#og-settings').length) fail.push('settings search missing');
  // no control bindings in Settings: mouse buttons are keys of the Hotkeys window, the gamepad is there
  // too; Sticky cells (a behaviour of the buttons, not a binding) is in Settings > Helpers, once
  if ($('[id="stickyCell"]').length !== 1 || !$('#stickyCell').closest('#og-options .options-box.helpersGroup').length) fail.push('Sticky cells not once in Settings > Helpers');
  if ($('#og-settings').find('#mouseSplit, #mouseFeed, #mouseWheelClick, #mouseCommand4, #mouseCommand5, #gamepadEnabled, #gamepadDeadzone-slider, #lm-gamepad-btn, select[id$="2"][id^="mouse"], .mouseGroup, .controlsGroup').length) fail.push('control bindings in the Settings tab');
  // the Lab experiments are in the User Scripts window: no Lab section, note or Reset Lab in Settings
  if ($('#og-settings').find('.lmLabGroup, .lm-lab-note, #lm-lab-reset, [id^="lmLab-"]').length) fail.push('Lab section in the Settings tab');
  // "Spawn special effects" had no effect left (its spawn effect was taken out): no switch for it
  if (document.getElementById('spawnSpecialEffects')) fail.push('Spawn special effects switch in Settings (it does nothing)');
  // "Rotate Map" only started the removed map orientation server: no switch for it
  if (document.getElementById('rotateMap')) fail.push('Rotate Map switch in Settings (it does nothing)');
  // one link to the skins page: the skins panel's Add skins button (the left column had a second one)
  if ($('#quick-menu .quick-more-skins').length) fail.push('second Skins link in the left column');
  if ($('#skins-panel #more-skins').attr('href') !== 'https://www.legendmod.ml/skins/') fail.push('Add skins button missing or not the skins page');
  if (!$('#quick-menu #ModInfoQuick').length) fail.push('left column lost Mod Info');
  // the sound files are in Settings > Sounds (no second Sounds panel in the Youtube & Sounds tab)
  if ($('#music .sounds-panel').length) fail.push('second Sounds panel in the Youtube & Sounds tab');
  ['messageSound', 'commandSound', 'virusSoundurl'].forEach((k) => {
    const el = document.getElementById(k) as HTMLInputElement | null;
    if (!el || !$(el).closest('.options-box.soundsGroup').length) fail.push('#' + k + ' not in Settings > Sounds');
    else if (el.value !== String(sRec[k] == null ? '' : sRec[k])) fail.push('#' + k + ' does not show its setting');
  });
  if ($('#virusSoundurl').closest('.input-box').prev().find('#virusSound').length !== 1) fail.push('virus sound file not next to its switch');
  // the HUD box images / titles and the screen background image are in the Theme tab (no chooser in Tools)
  if ($('#backgroundPic').length) fail.push('Manual background chooser still in the Tools tab');
  ([['minimapPicture', 'theme-minimap'], ['leadbPicture', 'theme-hud'], ['leadbtext', 'theme-hud'],
    ['teambPicture', 'theme-hud'], ['teambtext', 'theme-hud'], ['canvasPicture', 'theme-images']] as const).forEach((p) => {
    const el = document.getElementById(p[0]);
    if (!el || !$(el).closest('#' + p[1] + ' .input-box').length) fail.push('#' + p[0] + ' not in Theme #' + p[1]);
    else if (!$(el).closest('.input-box').find('.title-box').text().trim()) fail.push('#' + p[0] + ' has no label');
    else if (el.style.display === 'none') fail.push('#' + p[0] + ' hidden');
  });
  if (!$('#canvasPicture').closest('.input-box').prev().find('#backgroundAlpha-slider').length) fail.push('screen image not under the map background');
  if (!$('#legend #imgUrl').is(':visible') && $('#legend').is(':visible')) fail.push('main banner fields hidden');
  // the moved field still works: stored and shown on the game view, then put back
  try {
    const cbOld = localStorage.getItem('canvasbimg'), cbBg = $('#canvas').css('background-image');
    $('#canvasPicture').val('https://www.legendmod.ml/LMexpress/assets/icons/IconCustomServer1.png');
    window.setcanvasbgname!();
    if (localStorage.getItem('canvasbimg') !== 'https://www.legendmod.ml/LMexpress/assets/icons/IconCustomServer1.png' || String($('#canvas').css('background-image')).indexOf('IconCustomServer1') < 0) fail.push('screen background image from Theme not applied');
    if (cbOld === null) localStorage.removeItem('canvasbimg'); else localStorage.setItem('canvasbimg', cbOld);
    $('#canvasPicture').val(cbOld || '');
    $('#canvas').css('background-image', cbBg);
  } catch (e) { fail.push('screen image check: ' + e); }
  // cell animations in Animation, once each (the developer console is switched in the diagnostics window: probe perf-devconsole)
  ([['suckAnimation', 'animationGroup']] as const).forEach((p) => {
    if ($('#og-options [id="' + p[0] + '"]').length !== 1 || !$('#' + p[0]).closest('.options-box.' + p[1]).length) fail.push('#' + p[0] + ' not once in .' + p[1]);
    else if ($('#' + p[0]).prop('checked') !== !!sRec[p[0]]) fail.push('#' + p[0] + ' does not show its setting');
  });
  // the cell physics: one dropdown of three choices in Animation (#126; it was the Jelly physics switch), showing the choice
  if ($('#og-options [id="cellPhysicsMode"]').length !== 1 || !$('#cellPhysicsMode').closest('.options-box.animationGroup').length ||
    !$('#cellPhysicsMode').is('select') || $('#cellPhysicsMode option').length !== 3 || $('#og-options #jellyPhisycs').length) fail.push('#cellPhysicsMode not one dropdown of three choices in .animationGroup');
  else if ($('#cellPhysicsMode').val() !== String(sRec['cellPhysicsMode'])) fail.push('#cellPhysicsMode does not show its setting');
  // every checkbox option maps to a known setting
  const unknown: string[] = [];
  $('#og-options input[type=checkbox]').each(function (this: HTMLInputElement) {
    if (this.id && !(this.id in defaultmapsettings) && !(this.id in defaultSettings)) unknown.push(this.id);
  });
  info['checkboxes'] = $('#og-options input[type=checkbox]').length;
  info['unmappedCheckboxes'] = unknown.length;
  // no option twice (moved options must not be duplicated)
  const seen: Record<string, number> = {}, dup: string[] = [];
  $('#og-options input[type=checkbox][id], #og-options input[type=range][id]').each(function (this: HTMLInputElement) { if (seen[this.id]) dup.push(this.id); seen[this.id] = 1; });
  if (dup.length) fail.push('options built twice: ' + dup.slice(0, 5).join(', '));
  // options in their section, and every heading has a text
  const place: Record<string, string> = { showDevConsole: 'statsGroup', hudMergeSound: 'mergeGroup', mergeRings: 'mergeGroup', virusSound: 'soundsGroup',
    reducedMotion: 'expandingLandGroup', showStatsWorldSize: 'expandingLandGroup', showStatsDecayInfo: 'expandingLandGroup',
    showStatsServerHz: 'expandingLandGroup',
    'profileNumber-slider': 'profiles', showCellShadows: 'transparencyGroup' };
  Object.keys(place).forEach((id) => {
    const el = document.getElementById(id);
    if (!el) fail.push('missing #' + id);
    else if (!$(el).closest('.options-box.' + place[id]).length) fail.push('#' + id + ' not in .' + place[id]);
  });
  /* no spectate options (the follows are always on), no Spectating and streaming section; the spectator director is gone */
  /* the instant replay is removed: no length slider */
  if ($('#og-options .spectateGroup').length) fail.push('Spectating and streaming section still in the menu');
  /* Performance and network is removed with its options (Performance mode, its automatic choice, the diagnostics window) */
  if ($('#og-options .perfGroup').length) fail.push('Performance and network section still in the menu');
  if (window.LMPerf || document.querySelector('script[src*="modules/perf.js"]')) fail.push('performance diagnostics still loaded');
  ['clickSpectate', 'lbClickSpectate', 'minimapClickSpectate', 'instantReplaySecs-slider', 'hudMergeCountdown', 'lm-rec-clear', 'performanceMode', 'adaptivePerf', 'lm-perf-diag-btn'].forEach((id) => { if (document.getElementById(id)) fail.push('#' + id + ' still in the menu'); });
  /* the NEW badges with Show new options, the info notes and the Accessibility section are removed */
  if ($('.lm-new-toggle, .lm-new-badge, #og-options .lm-group-note').length) fail.push('NEW badges, Show new options or an info note still in the menu');
  /* the spectator director is back: its module is loaded (its panel opens from its hotkey) */
  if (!document.querySelector('script[src*="modules/director.js"]')) fail.push('spectator director not loaded');
  $('#og-options > .options-box > h5').each(function (this: HTMLElement) {
    const t = String($(this).text() || '').trim();
    if (!t || t === 'undefined') fail.push('empty heading in .' + $(this).parent().attr('class'));
  });
  // dependency marks match the parent switches (nothing is changed here)
  const deps: Record<string, string> = { showStats: 'showStatsMass', showMiniMap: 'showMiniMapGuides', showMass: 'hudRelativeMass' };
  if (typeof application._lmDepRefresh !== 'function') fail.push('no dependency refresh');
  else {
    application._lmDepRefresh();
    Object.keys(deps).forEach((p) => {
      const it = $('#' + deps[p]).closest('.slider-box, label');
      if (!it.length) return;
      const needs = it.hasClass('lm-dep-off') && String(it.attr('data-lm-why') || '').indexOf(application._lmMenuText('lmDepNeeds')) === 0;
      if (needs !== !sRec[p]) fail.push(deps[p] + ' mark does not match ' + p);
    });
    info['dimmed'] = $('#og-options .lm-dep-off').length;
    /* a server without a feature: its note names the server (it said "(undefined)") */
    const LMc = window.legendmod as unknown as { serverType?: LmServerType | undefined; isLegendWorld?: boolean | undefined } | undefined;
    if (!LMc) fail.push('no window.legendmod');
    else {
      const st0 = LMc.serverType, lw0 = LMc.isLegendWorld, spWhy = (): string => String($('#hudMergeSound').closest('label').attr('data-lm-why') || '');
      try {
        /* the merge sound works on agar.io and Expanding Land only */
        LMc.isLegendWorld = false;
        LMc.serverType = 'senpa';
        application._lmDepRefresh!();
        info['serverNote'] = spWhy();
        if (info['serverNote'] !== application._lmMenuText!('lmDepServer') + ' (Senpa)') fail.push('server note: ' + info['serverNote']);
        LMc.serverType = 'private';
        application._lmDepRefresh!();
        if (spWhy() !== application._lmMenuText!('lmDepServer') + ' (' + lmT('pkg.n56.protoPriv') + ')') fail.push('private server note: ' + spWhy());
        /* every game is recorded: no Record replays switch any more */
        if ($('#recordReplays').length) fail.push('the Record replays switch is still there');
        LMc.serverType = 'agario';
        application._lmDepRefresh!();
        if (spWhy()) fail.push('merge sound dimmed on agar.io: ' + spWhy());
        LMc.isLegendWorld = true;
        application._lmDepRefresh!();
        if (spWhy()) fail.push('merge sound dimmed on Expanding Land: ' + spWhy());
        LMc.isLegendWorld = false;
        if ($('#splitPrediction').length) fail.push('the Split prediction switch is still there (it is part of the cursor line)');
      } finally { LMc.serverType = st0; LMc.isLegendWorld = lw0; application._lmDepRefresh!(); }
    }
    // the Game Over card is one switch: no switch per part of it
    ['massGraph', 'showKiller', 'deathRecap'].forEach((k) => {
      if ($('#' + k).length) fail.push('Game Over card part #' + k + ' has its own switch');
    });
  }
  // the Streamer preset and the Streamer Mode button say what they do (language packs)
  const stTip = $('.lm-preset-btn[data-preset="streamer"]').attr('title') || '';
  if (!stTip || stTip !== lmT('pkg.pt.streamerTip')) fail.push('Streamer preset has no tip from the language pack');
  // one list of starter setups: the row's buttons are the published presets
  const ids = $('.lm-presets-row .lm-preset-btn').map(function (this: HTMLElement) { return $(this).attr('data-preset'); }).get() as string[];
  info['presets'] = ids.join(',');
  if (ids.join(',') !== 'competitive,battery,streamer,reducedMotion,cleanHud,ffa,teams,multibox') fail.push('presets row: ' + info['presets']);
  if (!application.lmPresets || Object.keys(application.lmPresets).join(',') !== ids.join(',')) fail.push('the presets are not published (application.lmPresets)');
  $('.lm-presets-row .lm-preset-btn').each(function (this: HTMLElement) {
    const b = this.getBoundingClientRect(), row = (this.parentNode as HTMLElement).getBoundingClientRect();
    if (b.width && (b.right > row.right + 1 || b.left < row.left - 1)) fail.push('preset button outside its row: ' + $(this).attr('data-preset'));
  });
  // the eye is the one Streamer Mode's button (#195): the Mini Scripts button's label for its state
  const smTip = lmT($('#stream-mode').attr('aria-pressed') === 'true' ? 'lmx.mini.streamer.onTip' : 'lmx.mini.streamer.offTip');
  if (($('#stream-mode').attr('title') || '') !== smTip) fail.push('Streamer Mode button (the eye) has no tip from the language pack');
  // #206 Modified only: beside the search and off; the defaults list nothing; a changed switch and slider are listed
  // with a reset; text search combines (empty state); the reset puts back and saves the default; off shows every group
  try {
    const wait = (ms: number) => new Promise((r) => { setTimeout(r, ms); });
    const DEF = LM_SETTINGS_DEFAULTS as unknown as Record<string, unknown>;
    const mod = $('#lm-ss-modified');
    if (!mod.length || !mod.closest('.lm-settings-search-wrap').length || mod.attr('aria-pressed') !== 'false') fail.push('#206 Modified only toggle missing or on');
    else {
      const vis = (): number => $('#og-options > .options-box').not('.lm-ss-hide').length;
      const allGroups = vis(), g0 = sRec['showGrid'], b0 = sRec['hudBlur'];
      mod.trigger('click'); await wait(80);
      info['modifiedAtStart'] = $('#og-options > .options-box > *').not('h5').not('.lm-ss-hide').map(function (this: HTMLElement) { return application._lmOptionKey(this); }).get().join(',');
      if (g0 === DEF['showGrid'] && b0 === DEF['hudBlur']) {
        application.setSettings('showGrid', !DEF['showGrid']);
        application.setSettings('hudBlur', 3);
        await wait(200);
        const gRow = $('#showGrid').closest('label'), bRow = $('#hudBlur-slider').closest('.slider-box');
        if (gRow.hasClass('lm-ss-hide') || gRow.find('.lm-ss-reset').length !== 1) fail.push('#206 changed switch not listed with one reset');
        if (bRow.hasClass('lm-ss-hide') || bRow.find('.lm-ss-reset').length !== 1) fail.push('#206 changed slider not listed with one reset');
        if (!$('#og-options .lm-presets-row').length && $('.lm-stats-estimate-note').length && !$('.lm-stats-estimate-note').hasClass('lm-ss-hide')) fail.push('#206 a row without a setting stays listed');
        $('#lm-settings-search').val('zzzz-no-such-option').trigger('input'); await wait(300);
        if ($('#lm-ss-empty').css('display') === 'none' || !$('#lm-ss-empty').text() || vis() !== 0) fail.push('#206 search + Modified only: no empty state');
        $('#lm-settings-search').val('').trigger('input'); await wait(300);
        bRow.find('.lm-ss-reset').trigger('click'); await wait(120);
        gRow.find('.lm-ss-reset').trigger('click'); await wait(200);
        const st = JSON.parse(localStorage.getItem('ogarioSettings') || '{}') as Record<string, unknown>;
        if (sRec['hudBlur'] !== DEF['hudBlur'] || sRec['showGrid'] !== DEF['showGrid'] || st['hudBlur'] !== DEF['hudBlur'] || st['showGrid'] !== DEF['showGrid']) fail.push('#206 reset not applied or not saved');
        if (!gRow.hasClass('lm-ss-hide') || !bRow.hasClass('lm-ss-hide')) fail.push('#206 a reset setting is still listed');
        if ($('#showGrid').prop('checked') !== DEF['showGrid']) fail.push('#206 switch does not show the reset value');
      } else info['modifiedSkipped'] = 'showGrid/hudBlur not at default';
      // review 7644314661 MOD-R02: a changed setting whose slider is in the Theme tab is a result (its hint is
      // listed, no "No changed settings" beside it); MOD-R03: the reset's words follow a language change
      const thSl = $('#theme .slider-box input[type="range"][id$="-slider"]').filter(function (this: HTMLInputElement) {
        const k = this.id.slice(0, -7);
        return Object.prototype.hasOwnProperty.call(DEF, k) && sRec[k] === DEF[k] && typeof DEF[k] === 'number';
      }).first();
      if (thSl.length) {
        const tk = String(thSl.attr('id')).slice(0, -7), tMax = Number(thSl.attr('max')), tMin = Number(thSl.attr('min'));
        application.setSettings(tk, (DEF[tk] as number) < tMax ? tMax : tMin);
        mod.trigger('click'); mod.trigger('click'); await wait(150);
        if ($('#lm-ss-hk').css('display') === 'none' || !$('#lm-ss-hk .lm-ss-hk-go[data-hk-id="' + tk + '"]').length) fail.push('#206 MOD-R02 a changed Theme-tab setting is not listed as a hint');
        if ($('#lm-ss-empty').css('display') !== 'none') fail.push('#206 MOD-R02 empty state beside a Theme-tab hint');
        application.setSettings(tk, DEF[tk]); await wait(150);
      } else info['mod206ThemeSkipped'] = 'no Theme-tab gameplay slider at its default';
      application.setSettings('showGrid', !DEF['showGrid']); await wait(150);
      const rb = $('#showGrid').closest('label').find('.lm-ss-reset');
      const i18n = window.LMi18n;
      if (rb.length !== 1) fail.push('#206 MOD-R03 no reset on a changed switch');
      else if (i18n && typeof i18n.setLang === 'function') {
        const lang0 = i18n.lang(), other = lang0 === 'el' ? 'de' : 'el';
        const tip0 = String(rb.attr('aria-label'));
        await new Promise<void>((r) => { i18n.setLang(other, () => r()); setTimeout(r, 3000); }); await wait(200);
        const tip1 = String($('#showGrid').closest('label').find('.lm-ss-reset').attr('aria-label'));
        const want = lmT('settings.ssResetOne');
        if (tip1 === tip0 || tip1.indexOf(want) !== 0) fail.push('#206 MOD-R03 reset label not in the new language: ' + tip0 + ' / ' + tip1);
        if ($('#showGrid').closest('label').find('.lm-ss-reset').length !== 1) fail.push('#206 MOD-R03 language change duplicated the reset');
        await new Promise<void>((r) => { i18n.setLang(lang0, () => r()); setTimeout(r, 3000); }); await wait(200);
      }
      application.setSettings('showGrid', DEF['showGrid']); await wait(150);
      // MOD-R04 / #198 UI198-R12: a phone preference changed in Settings > Mobile / Touch is listed with a reset by its owner
      const mHost = window._lmMobileHost, js = $('#lm-js');
      if (mHost && typeof mHost.prefRow === 'function' && js.length) {
        const jsRow = js.closest('.lm-sp-sl'), j0 = String(js.val()), jNew = j0 === '600' ? '500' : '600';
        if ($('#lm-sp').children().not('h5').not('.lm-ss-hide').length) fail.push('#206 MOD-R04 unchanged phone preferences listed');
        js.val(jNew); js[0]!.dispatchEvent(new Event('input', { bubbles: true })); js[0]!.dispatchEvent(new Event('change', { bubbles: true }));
        mod.trigger('click'); mod.trigger('click'); await wait(150);
        if (jsRow.hasClass('lm-ss-hide') || jsRow.find('.lm-ss-reset').length !== 1) fail.push('#206 MOD-R04 a changed phone preference is not listed with a reset');
        jsRow.find('.lm-ss-reset').trigger('click'); await wait(150);
        if (String($('#lm-js').val()) !== j0 || !jsRow.hasClass('lm-ss-hide')) fail.push('#206 MOD-R04 the phone preference reset did not apply: ' + $('#lm-js').val());
      } else info['mod206MobileSkipped'] = 'no Settings > Mobile / Touch section';
      mod.trigger('click'); await wait(80);
      if (vis() !== allGroups || $('#og-options .lm-ss-reset').length || $('#lm-ss-empty').css('display') !== 'none' || mod.attr('aria-pressed') !== 'false') fail.push('#206 off does not restore every group');
    }
  } catch (e) { fail.push('#206 probe: ' + e); }
  // #203 Show Shortcuts and Show Everything: Settings > HUD switches, on at defaults, the Tools buttons gone; off hides
  // the HUD boxes by one page class, the menu stays; on again gives each box back as its own setting left it
  try {
    const hud = $('.hudGroup');
    /* phones have no shortcut row and no Show Shortcuts switch (owner decision 2026-12-12) */
    const phone = window.isMobile === true;
    if (phone && hud.find('#showShortcuts').length) fail.push('#203 a phone has a Show Shortcuts switch');
    if (phone && $('#shortcuts-hud').css('display') !== 'none') fail.push('#203 a phone shows the shortcut row');
    for (const k of phone ? ['showEverything'] : ['showShortcuts', 'showEverything']) {
      if (!hud.find('#' + k).length) fail.push('#203 ' + k + ' not in Settings > HUD');
      else if ($('#' + k).prop('checked') !== (sRec[k] !== false)) fail.push('#203 ' + k + ' switch does not show its value');
    }
    if ($('#SHOSHOBtn, #HideAllBthn').length) fail.push('#203 a Tools tab button is still there');
    if (sRec['showEverything'] !== false) {
      const lbShown = $('#leaderboard-hud').css('display');
      application.setSettings('showEverything', false);
      const hidden = document.documentElement.classList.contains('lm-hide-everything') && $('#leaderboard-hud').css('display') === 'none' && $('#og-options').length > 0;
      application.setSettings('showEverything', true);
      if (!hidden || document.documentElement.classList.contains('lm-hide-everything') || $('#leaderboard-hud').css('display') !== lbShown) fail.push('#203 Show Everything off/on does not hide and give back the HUD');
    }
  } catch (e) { fail.push('#203 probe: ' + e); }
  // #199 review MM-R07: the minimap toolbar and an open row (Icons) as the browser lays them out, where a HUD layout can put
  // the minimap (as drawn, its four corners, mid-screen): every button on the screen, the row off the bar and the
  // picture-in-picture button, a touch button >= 44 px high in the bar and the row. The minimap's place and the row are
  // restored after
  try {
    const ui = window.LM && window.LM.ui;
    const mm = document.getElementById('minimap-hud');
    if (ui && mm && typeof ui.fitToolbar === 'function' && typeof ui.showPanel === 'function' && typeof ui.hidePanel === 'function') {
      const w8 = (ms: number) => new Promise((r) => { setTimeout(r, ms); });
      const st0 = mm.getAttribute('style');
      const vw = window.innerWidth, vh = window.innerHeight;
      const coarse = window.matchMedia('(pointer:coarse)').matches;
      if (mm.getBoundingClientRect().width < 1) mm.style.display = 'block';
      /* the bar as with Show Shortcuts on (the menu's state may hide it); its style restored after */
      const barEl = document.getElementById('shortcuts-hud'), barSt0 = barEl ? barEl.getAttribute('style') : null;
      if (barEl && barEl.getBoundingClientRect().width < 1) $(barEl).show();
      ui.showPanel('icon'); await w8(100);
      const shown = (el: Element | null) => { if (!el) return null; const q = el.getBoundingClientRect(); return q.width >= 1 && q.height >= 1 ? q : null; };
      const kids = (el: Element | null) => el ? Array.prototype.slice.call(el.children).map((k: Element) => shown(k)).filter((q: DOMRect | null): q is DOMRect => !!q) : [];
      const meets = (p: DOMRect, q: DOMRect | null) => !!q && p.left < q.right - 0.5 && p.right > q.left + 0.5 && p.top < q.bottom - 0.5 && p.bottom > q.top + 0.5;
      const r0 = mm.getBoundingClientRect();
      const spots: Array<[string, number, number]> = [['drawn', NaN, NaN], ['bottom-right', vw - 4 - r0.width, vh - 4 - r0.height], ['bottom-left', 4, vh - 4 - r0.height],
        ['top-left', 4, 4], ['top-right', vw - 4 - r0.width, 4], ['mid', Math.round((vw - r0.width) / 2), Math.round((vh - r0.height) / 2)]];
      const seen: Record<string, string> = {};
      for (const [name, x, y] of spots) {
        if (!isNaN(x)) {
          mm.style.setProperty('position', 'fixed'); mm.style.setProperty('right', 'auto'); mm.style.setProperty('bottom', 'auto');
          mm.style.setProperty('left', x + 'px'); mm.style.setProperty('top', y + 'px');
          /* (a scaled minimap is drawn off its box: moved by the difference) */
          const q = mm.getBoundingClientRect();
          mm.style.setProperty('left', (x + x - q.left) + 'px'); mm.style.setProperty('top', (y + y - q.top) + 'px');
        }
        /* (opened again where the page closed it meanwhile: the offline page's failed connections are a disconnect, which
         * closes an open row) */
        const bar = document.getElementById('shortcuts-hud'), pip = document.getElementById('lm-pip-btn'), row = document.getElementById('images-hud');
        let rq: DOMRect | null = null;
        for (let k = 0; k < 3 && !rq; k++) {
          if (window.seticon !== 'NO' || !shown(row)) ui.showPanel('icon');
          ui.fitToolbar(); await w8(60);
          rq = shown(row);
        }
        const bq = shown(bar), pq = pip && pip.parentNode === mm ? shown(pip) : null;
        const all = kids(bar).concat(kids(row), pq ? [pq] : []);
        if (!rq) { fail.push('#199 R07 ' + name + ': the Icons row is not shown'); continue; }
        const off = all.filter((q) => q.left < -0.5 || q.top < -0.5 || q.right > vw + 0.5 || q.bottom > vh + 0.5);
        if (off.length) fail.push('#199 R07 ' + name + ': ' + off.length + ' button(s) off the ' + vw + 'x' + vh + ' screen');
        if (coarse) { const low = all.filter((q) => q.height < 44 - 0.5); if (low.length) fail.push('#199 R07 ' + name + ': ' + low.length + ' touch button(s) under 44 px high (' + Math.round(low[0]!.height * 10) / 10 + ')'); }
        if (meets(rq, bq) || meets(rq, pq)) fail.push('#199 R07 ' + name + ': the Icons row covers the bar or the picture-in-picture button');
        const box = (q: DOMRect | null) => q ? [Math.round(q.left), Math.round(q.top), Math.round(q.right), Math.round(q.bottom)].join(',') : '-';
        seen[name] = 'mm ' + box(mm.getBoundingClientRect()) + ' bar ' + box(bq) + ' pip ' + box(pq) + ' row ' + box(rq);
      }
      info['toolbar199'] = { viewport: vw + 'x' + vh, coarse, spots: seen };
      if (st0 === null) mm.removeAttribute('style'); else mm.setAttribute('style', st0);
      if (barEl) { if (barSt0 === null) barEl.removeAttribute('style'); else barEl.setAttribute('style', barSt0); }
      ui.hidePanel('icon'); ui.fitToolbar();
    } else info['toolbar199Skipped'] = 'no LM.ui toolbar';
  } catch (e) { fail.push('#199 R07 probe: ' + e); }
  // #200 review UI200-R04: Settings History is a dialog with the focus in it; a language change rewrites its title; Esc
  // (pressed in it, a real keydown) closes it before the game's handler, the menu stays and the focus goes back
  try {
    const w8 = (ms: number) => new Promise((r) => { setTimeout(r, ms); });
    /* the Export / Import panel adds its buttons when it is first opened (last in this probe: it stays open) */
    if (!document.getElementById('lm-settings-history-btn')) { $('.btn.btn-block.btn-success.btn-export').first().trigger('click'); await w8(400); }
    const hb = document.getElementById('lm-settings-history-btn');
    if (hb) {
      hb.focus(); hb.click(); await w8(100);
      const box = document.getElementById('lm-history-box');
      if (!box || box.getAttribute('role') !== 'dialog' || !box.contains(document.activeElement)) fail.push('#200 R04 Settings History not a dialog with the focus in it');
      const i18n = window.LMi18n;
      if (box && i18n && typeof i18n.setLang === 'function') {
        const lang0 = i18n.lang(), other = lang0 === 'el' ? 'de' : 'el';
        await new Promise<void>((r) => { i18n.setLang(other, () => r()); setTimeout(r, 3000); }); await w8(200);
        const t1 = String($('#lm-history-title').text());
        if (t1 !== lmT('lmx.ex.historyTitle')) fail.push('#200 R04 history title not in the new language: ' + t1);
        await new Promise<void>((r) => { i18n.setLang(lang0, () => r()); setTimeout(r, 3000); }); await w8(200);
      }
      const menuShown = $('#overlays').css('display') !== 'none';
      const ae = document.activeElement || document.body;
      ae.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true } as KeyboardEventInit));
      await w8(150);
      if (document.getElementById('lm-history-backdrop')) fail.push('#200 R04 Esc did not close Settings History');
      if (menuShown && $('#overlays').css('display') === 'none') fail.push('#200 R04 Esc reached the game handler (menu hidden)');
      if (document.activeElement !== hb) fail.push('#200 R04 focus not back on the History button');
    } else info['hist200Skipped'] = 'no History button';
  } catch (e) { fail.push('#200 R04 probe: ' + e); }
  return { fail, info };
})()
