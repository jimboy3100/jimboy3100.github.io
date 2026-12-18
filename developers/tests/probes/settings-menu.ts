// The settings menu, tabs and option groups were built.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sRec = defaultmapsettings as unknown as Record<string, unknown>;
  /* a search box takes typing as the browser sends it (a native input event): the shared list search (_lmListSearch)
   * listens with addEventListener, which jQuery's trigger('input') does not reach */
  const typed = (j: { get(i: number): HTMLElement | undefined }): void => { const el = j.get(0); if (el) el.dispatchEvent(new Event('input', { bubbles: true })); };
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
    const cbOld = window.lmStore.getItem('canvasbimg');
    $('#canvasPicture').val('https://www.legendmod.ml/LMexpress/assets/icons/IconCustomServer1.png');
    window.setcanvasbgname!();
    const bgTarget = $('#legendmod-render-background');
    const bgCss = bgTarget.length ? String(bgTarget.css('background-image'))
      : String((document.getElementById('lm-screen-image-css') || { textContent: '' }).textContent);
    if (window.lmStore.getItem('canvasbimg') !== 'https://www.legendmod.ml/LMexpress/assets/icons/IconCustomServer1.png' || bgCss.indexOf('IconCustomServer1') < 0) fail.push('screen background image from Theme not applied');
    $('#canvasPicture').val(cbOld || '');
    window.setcanvasbgname!();
    if (cbOld === null) window.lmStore.removeItem('canvasbimg'); else window.lmStore.setItem('canvasbimg', cbOld);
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
  // #226: the rows moved into their category's section (settingsAutoSync to Configuration ... showDevConsole to Extras)
  const place: Record<string, string> = { showDevConsole: 'extrasGroup', hudMergeSound: 'mergeGroup', mergeRings: 'mergeGroup', mergeTimer: 'mergeGroup', virusSound: 'soundsGroup',
    reducedMotion: 'accessibilityGroup', showStatsWorldSize: 'expandingLandGroup', showStatsDecayInfo: 'expandingLandGroup',
    showStatsServerHz: 'expandingLandGroup', settingsAutoSync: 'profiles', mobileVibration: 'vibrationGroup', notificationCentre: 'notifyGroup',
    clanTrophyReports: 'clanGroup', autobrewing: 'macroGroup', potionsDrinker: 'macroGroup',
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
    /* #233 DLM-02: a text box or list dimmed under its parent (its row is the .input-box) */
    const boxDeps: Record<string, string> = { chatSounds: 'messageSound', showBgSectors: 'customBgSectorsSymbol', showTime: 'timeHudTemplate' };
    Object.keys(boxDeps).forEach((p) => {
      const it = $('#' + boxDeps[p]).closest('.input-box');
      if (!it.length) { fail.push('#' + boxDeps[p] + ' has no .input-box row'); return; }
      const needs = it.hasClass('lm-dep-off') && String(it.attr('data-lm-why') || '').indexOf(application._lmMenuText('lmDepNeeds')) === 0;
      if (needs !== !sRec[p]) fail.push(boxDeps[p] + ' mark does not match ' + p);
    });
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
  // #217: no Modified only (#206) beside the search, no per-setting reset; the search box takes the row's full width;
  // a search that finds nothing shows the empty note, a Theme-tab hit is a result (no note beside it); clearing shows every group
  try {
    const wait = (ms: number) => new Promise((r) => { setTimeout(r, ms); });
    const wrap = $('.lm-settings-search-wrap'), inp = $('#lm-settings-search');
    if ($('#lm-ss-modified, .lm-ss-mod, .lm-ss-row').length || $('#og-options .lm-ss-reset').length) fail.push('#217 Modified only or its reset is still there');
    if (!wrap.length || !inp.length) fail.push('#217 settings search missing');
    else {
      /* RM217-R02: measured with the Settings tab open and the box on screen (a hidden panel measures nothing) */
      const ssTabWas = $('.menu-tabs > li.active > a').attr('href') || '#main-panel';
      const toSettings = () => { $('.menu-tabs a[href="#og-settings"]').first().trigger('click'); };
      toSettings(); await wait(150);
      const w = wrap[0]!, cs = getComputedStyle(w);
      const inner = w.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      /* layout widths (offsetWidth, clientWidth): the menu may be drawn at a scale */
      const ir = inp[0]!.getBoundingClientRect(), iw = inp[0]!.offsetWidth;
      info['searchWidth'] = Math.round(iw) + '/' + Math.round(inner) + ' at ' + innerWidth + 'x' + innerHeight + (window.isMobile === true ? ' phone' : '');
      if (!inp.is(':visible') || !(inner > 0) || !(iw > 0) || !(ir.height > 0)) fail.push('#217 the search box is not on screen with Settings open: ' + info['searchWidth']);
      else if (Math.abs(iw - inner) > 2) fail.push('#217 the search box does not take the full width: ' + info['searchWidth']);
      const vis = (): number => $('#og-options > .options-box').not('.lm-ss-hide').length;
      const allGroups = vis();
      inp.val('zzzz-no-such-option'); typed(inp); await wait(300);
      if ($('#lm-ss-empty').css('display') === 'none' || !$('#lm-ss-empty').text() || vis() !== 0) fail.push('#217 a search that finds nothing has no empty note');
      const thLab = $('#theme .slider-box input[type="range"][id$="-slider"]').filter(function (this: HTMLInputElement) {
        return Object.prototype.hasOwnProperty.call(LM_SETTINGS_DEFAULTS, this.id.slice(0, -7));
      }).first().closest('.slider-box').find('.value-label').first().text().trim().replace(/:$/, '');
      if (thLab) {
        inp.val(thLab); typed(inp); await wait(300);
        if ($('#lm-ss-hk').css('display') === 'none' || (vis() === 0 && $('#lm-ss-empty').css('display') !== 'none')) fail.push('#217 a Theme-tab hit is not a result: ' + thLab);
      }
      /* the hint buttons open their tab at the option: a Hotkeys label opens the Hotkeys tab, a Theme label the Theme tab */
      const activeTab = () => $('.menu-tabs > li.active > a').attr('href') || '';
      const hkRow = $('#lm-hk-controls .lm-hk-ctl').first(), hkLab = $.trim(hkRow.children('.key-label').text() || hkRow.find('.btn').text());
      for (const [lab, tab] of [[hkLab, '#hotkeys'], [thLab, '#theme']] as Array<[string, string]>) {
        if (!lab) { fail.push('#217 no ' + tab + ' label to search for'); continue; }
        toSettings(); await wait(100);
        inp.val(lab); typed(inp); await wait(300);
        const go = $('#lm-ss-hk .lm-ss-hk-go').filter(function (this: HTMLElement) { return $.trim($(this).text()) === lab; }).first();
        if (!go.length) { fail.push('#217 no hint button for ' + tab + ' label ' + lab); continue; }
        go.trigger('click'); await wait(250);
        if (activeTab() !== tab) fail.push('#217 the ' + tab + ' hint opened ' + activeTab());
        /* #226: a Theme hint opens the Theme part that holds its slider, not only the Theme tab */
        if (tab === '#theme') {
          const sl = document.getElementById(String(go.attr('data-hk-id')) + '-slider'), part = sl ? $(sl).closest('#theme .submenu-panel').attr('id') : '';
          const subOn = $('#theme > .submenu-tabs li.active a').attr('href') || '';
          if (!part || subOn !== '#' + part || $('#' + part).css('display') === 'none') fail.push('#226 the Theme hint opened part ' + subOn + ', its slider is in #' + part);
          $('#theme > .submenu-tabs a[href="#theme-main"]').first().trigger('click');
        }
      }
      toSettings(); await wait(100);
      /* RM217-R01: a language change with a query typed: the results equal a fresh search in the new language
       * (Greek, Arabic right to left, and back), the box keeps the query and its full width */
      const L = window.LMi18n;
      if (L && typeof L.setLang === 'function') {
        const lang0 = L.lang();
        const sig = () => $('#og-options > .options-box').map(function (this: HTMLElement) { return $(this).hasClass('lm-ss-hide') ? 0 : $(this).children().not('h5').not('.lm-ss-hide').length; }).get().join() +
          '|' + $('#lm-ss-hk .lm-ss-hk-go').map(function (this: HTMLElement) { return $.trim($(this).text()); }).get().join('/') + '|' + ($('#lm-ss-empty').css('display') !== 'none');
        const setLang = (c: string) => new Promise<boolean>((res) => { const t = setTimeout(() => { res(false); }, 8000); L.setLang(c, { save: false }, (_c, ok) => { clearTimeout(t); res(ok !== false); }); });
        /* a row label of the Settings tab that the language renames (its English text as the query) */
        const row = $('#og-options [data-lm-key]').filter(function (this: HTMLElement) { return $.trim($(this).text()).length > 3; }).first();
        const q0 = $.trim(row.text()).replace(/:$/, '').split(/\s+/).slice(0, 2).join(' ');
        inp.val(q0); typed(inp); await wait(300);
        const langRes: Record<string, unknown> = { q0 };
        for (const c of ['el', 'ar', lang0]) {
          const before = sig();
          const ok = await setLang(c); await wait(400);
          const after = sig();
          typed(inp); await wait(300);
          const fresh = sig();
          const r = { width: inp[0]!.offsetWidth }, w2 = wrap[0]!.clientWidth - parseFloat(getComputedStyle(wrap[0]!).paddingLeft) - parseFloat(getComputedStyle(wrap[0]!).paddingRight);
          langRes[c] = { ok, staleWouldDiffer: before !== fresh, dir: document.documentElement.getAttribute('dir') || getComputedStyle(inp[0]!).direction, width: Math.round(r.width) + '/' + Math.round(w2) };
          if (!ok) fail.push('#217 language ' + c + ' did not load');
          else if (after !== fresh) fail.push('#217 a language change (' + c + ') left the search results of the old language: ' + after + ' / fresh ' + fresh);
          if (inp.val() !== q0) fail.push('#217 a language change lost the query');
          if (Math.abs(r.width - w2) > 2 || !(r.width > 0)) fail.push('#217 the search box is not full width in ' + c + ': ' + JSON.stringify(langRes[c]));
          if (c === 'ar' && L.dir() !== 'rtl') fail.push('#217 Arabic is not right to left');
        }
        info['searchLang'] = langRes;
        if (L.lang() !== lang0) fail.push('#217 the probe did not restore the language ' + lang0);
      } else fail.push('#217 no LMi18n.setLang for the language check');
      inp.val(''); typed(inp); await wait(300);
      if (vis() !== allGroups || $('#lm-ss-empty').css('display') !== 'none') fail.push('#217 clearing the search does not show every group');
      $('.menu-tabs a[href="' + ssTabWas + '"]').first().trigger('click');
    }
  } catch (e) { fail.push('#217 probe: ' + e); }
  // #226 six categories as the Theme tab's: one shown at a time (also clicked fast), each section in one, a search in all of
  // them (clearing it gives the category back, a category click clears it), a jump to a row of another category, the widgets
  // made once, Theme and Hotkeys unchanged; the desktop and phone screenshots of the run (<outDir>/settings226-*.png)
  try {
    const w8 = (ms: number) => new Promise((r) => { setTimeout(r, ms); });
    const shot = (name: string) => new Promise<void>((res) => {
      if (typeof window.__lmInput !== 'function') { res(); return; }
      const t = setTimeout(res, 8000);
      window.__lmInputDone = () => { clearTimeout(t); window.__lmInputDone = null; res(); };
      window.__lmInput(JSON.stringify({ id: 's226', type: 'shot', name: 'settings226-' + (window.isMobile === true ? 'phone' : 'desktop') + '-' + name }));
    });
    const app = application, catOf = app._lmSettingsCatOf, setCat = app._lmSettingsCategory;
    const links = $('#og-settings > .lm-set-cats a[data-lm-cat]'), inp = $('#lm-settings-search');
    const ids = links.map(function (this: HTMLElement) { return this.getAttribute('data-lm-cat'); }).get().join();
    const r226: Record<string, unknown> = { ids };
    if (ids !== 'gameplay,graphics,hud,chat,multibox,general' || !catOf || !setCat) fail.push('#226 categories: ' + ids);
    else {
      const tabWas = $('.menu-tabs > li.active > a').attr('href') || '#main-panel';
      $('.menu-tabs a[href="#og-settings"]').first().trigger('click'); await w8(200);
      links.each(function (this: HTMLElement) { if (!(this.getAttribute('aria-label') || '').trim() || !(this.getAttribute('title') || this.getAttribute('data-original-title') || '').trim()) fail.push('#226 category ' + this.getAttribute('data-lm-cat') + ' has no name'); });
      const secs = () => $('#og-options > .options-box').get() as HTMLElement[];
      const shownCats = () => secs().filter((s) => getComputedStyle(s).display !== 'none').map((s) => catOf(s));
      const activeCat = () => $('#og-settings > .lm-set-cats li.active a').map(function (this: HTMLElement) { return this.getAttribute('data-lm-cat'); }).get().join();
      inp.val(''); typed(inp); await w8(200);
      r226['default'] = activeCat();
      const seen: Record<string, number> = {};
      for (const c of ['gameplay', 'graphics', 'hud', 'chat', 'multibox', 'general']) {
        links.filter('[data-lm-cat="' + c + '"]').first().trigger('click'); await w8(120);
        const sc = shownCats();
        if (activeCat() !== c || !sc.length || sc.some((x) => x !== c)) fail.push('#226 category ' + c + ' shows ' + sc.join('/') + ' (active ' + activeCat() + ')');
        secs().forEach((s) => { if (getComputedStyle(s).display !== 'none') seen[s.className] = (seen[s.className] || 0) + 1; });
        /* the switches of the shown sections made (once), none of a hidden one */
        if ($('#og-options > .options-box').filter(function (this: HTMLElement) { return getComputedStyle(this).display !== 'none'; }).find('[data-lm-lazy]').length) fail.push('#226 ' + c + ': a shown switch or slider not made');
        if (c === 'gameplay' || c === 'general') await shot(c);
      }
      const unseen = secs().filter((s) => seen[s.className] !== 1).map((s) => s.className);
      if (unseen.length) fail.push('#226 sections not shown in exactly one category: ' + unseen.join(' / '));
      let doubled = 0;
      $('#og-options input.js-switch').each(function (this: HTMLElement) { if ($(this).siblings('.switchery').length > 1) doubled++; });
      if (doubled) fail.push('#226 ' + doubled + ' switch(es) made twice');
      /* #233 DLM-12/15: every Settings switch (all made now: each category was shown) is reached with Tab, is a
       * switch named by its row and says its state */
      {
        let made = 0;
        const bad: string[] = [];
        $('#og-options input.js-switch').each(function (this: HTMLInputElement) {
          const sw = this.nextElementSibling;
          if (!sw || !sw.classList.contains('switchery')) return;
          made++;
          const lab = sw.getAttribute('aria-labelledby'), le = lab ? document.getElementById(lab) : null;
          if (sw.getAttribute('tabindex') !== '0' || sw.getAttribute('role') !== 'switch' || sw.getAttribute('aria-checked') !== String(!!this.checked) ||
            !le || !le.contains(this) || !String(le.textContent || '').trim()) bad.push(this.id);
        });
        info['a11ySwitches'] = made;
        if (!made) fail.push('#233 no Settings switch made after every category was shown');
        if (bad.length) fail.push('switches without Tab, name or state: ' + bad.slice(0, 6).join(', '));
      }
      /* rapid switching: only the last category stays; the Theme tab keeps one part */
      ['hud', 'general', 'chat', 'graphics', 'multibox', 'gameplay'].forEach((c) => { links.filter('[data-lm-cat="' + c + '"]').first().trigger('click'); });
      await w8(150);
      if (shownCats().some((x) => x !== 'gameplay') || activeCat() !== 'gameplay') fail.push('#226 fast switching left ' + shownCats().join('/'));
      /* the search looks in every category: a Graphics row while Gameplay is chosen; clearing gives Gameplay back */
      const gridLab = $.trim($('#showGrid').closest('label').text());
      inp.val(gridLab); typed(inp); await w8(300);
      if (!$('#showGrid').closest('label').is(':visible')) fail.push('#226 the search does not find ' + gridLab + ' in another category');
      if (activeCat() !== 'gameplay') fail.push('#226 a search changed the category');
      await shot('search');
      inp.val(''); typed(inp); await w8(300);
      if (shownCats().some((x) => x !== 'gameplay') || !shownCats().length) fail.push('#226 clearing the search shows ' + shownCats().join('/'));
      /* a category clicked during a search: the search is cleared, the category opens */
      inp.val(gridLab); typed(inp); await w8(300);
      links.filter('[data-lm-cat="hud"]').first().trigger('click'); await w8(150);
      if (String(inp.val()) !== '' || shownCats().some((x) => x !== 'hud')) fail.push('#226 a category click during a search: query ' + inp.val() + ', shows ' + shownCats().join('/'));
      /* a jump to a row of another category (Gameplay > Team and clan from HUD) chooses its category and shows it */
      const jump = window.LMSmallTools && typeof window.LMSmallTools['jump'] === 'function' ? window.LMSmallTools['jump'] : null;
      if (jump) jump('clanTrophyReports'); else app._lmSettingsReveal!('clanTrophyReports');
      await w8(500);
      r226['jump'] = (jump ? 'jump ' : 'reveal ') + activeCat();
      if (activeCat() !== 'gameplay' || !$('#clanTrophyReports').closest('label').is(':visible')) fail.push('#226 the jump to clanTrophyReports: ' + r226['jump']);
      /* a jump while a search hides the row: the search is cleared */
      inp.val(gridLab); typed(inp); await w8(300);
      app._lmSettingsReveal!('showDevConsole'); await w8(150);
      if (String(inp.val()) !== '' || activeCat() !== 'general' || !$('#showDevConsole').closest('label').is(':visible')) fail.push('#226 a jump under a search: ' + activeCat() + ' ' + inp.val());
      /* a phone: Mobile / Touch only in Multibox & Touch; a row its device hides stays hidden under a search */
      const sp = document.getElementById('lm-sp');
      if (sp) {
        links.filter('[data-lm-cat="gameplay"]').first().trigger('click'); await w8(120);
        const onGameplay = getComputedStyle(sp).display !== 'none';
        links.filter('[data-lm-cat="multibox"]').first().trigger('click'); await w8(120);
        if (onGameplay || getComputedStyle(sp).display === 'none') fail.push('#226 Mobile / Touch: on Gameplay ' + onGameplay + ', on Multibox & Touch ' + (getComputedStyle(sp).display !== 'none'));
        await shot('multibox');
        const hid = $(sp).children('label').filter(function (this: HTMLElement) { return this.style.display === 'none'; }).first();
        if (hid.length) {
          inp.val($.trim(hid.text())); typed(inp); await w8(300);
          if (getComputedStyle(hid[0]!).display !== 'none') fail.push('#226 a row this device hides shows under a search');
          inp.val(''); typed(inp); await w8(200);
        }
        r226['mobileSection'] = 'checked';
      }
      /* Theme and Hotkeys tabs unchanged: one Theme part at a time */
      $('.menu-tabs a[href="#theme"]').first().trigger('click'); await w8(150);
      const thParts = $('#theme > .submenu-panel').filter(function (this: HTMLElement) { return getComputedStyle(this).display !== 'none'; }).length;
      if (thParts !== 1) fail.push('#226 Theme shows ' + thParts + ' parts');
      links.filter('[data-lm-cat="gameplay"]').first().trigger('click');
      $('.menu-tabs a[href="' + tabWas + '"]').first().trigger('click');
      r226['shown'] = Object.keys(seen).length;
    }
    info['settings226'] = r226;
  } catch (e) { fail.push('#226 probe: ' + e); }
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
      const r12Neighbours: Record<string, string> = {}, r12Label: Record<string, string> = {};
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
        /* #199 MM-R12 (review 7657300212): the applied boxes against each other and their neighbours, measured as drawn:
         * the sector label (app-minimap.js: its band --lm-mm-band, its room from the right --lm-mm-lbl, the label from that
         * room's left + 4 px, in the minimap's own px, scaled), the HUD boxes and the phone's controls outside the minimap
         * (fitToolbar's obstacles: not 4x / 16x, which their owner places above the toolbar after it) */
        {
          const mr = mm.getBoundingClientRect(), mw = mm.offsetWidth || mr.width, sc = mw > 0 ? mr.width / mw : 1;
          const cs = getComputedStyle(mm), bandSet = parseFloat(cs.getPropertyValue('--lm-mm-band')) || 0, lblSet = parseFloat(cs.getPropertyValue('--lm-mm-lbl')) || 0;
          /* written by the minimap's draw only once a sector label is drawn (a world; none offline): else the stylesheet's defaults, the room it keeps for the label */
          const band = bandSet || 22, lbl = lblSet || band * 2 + 4;
          const labelQ = band > 0 && lbl > 0 ? new DOMRect(mr.left + (mw - lbl + 4) * sc, mr.top, Math.max(1, (lbl - 10) * sc), band * sc) : null;
          const btns = kids(bar).concat(pq ? [pq] : []), rowBtns = kids(row);
          const hits: string[] = [];
          if (labelQ) { const onLabel = btns.concat(rowBtns).filter((q) => meets(q, labelQ)).length; if (onLabel) hits.push(onLabel + ' on the sector label'); }
          const crossed = rowBtns.filter((q) => btns.some((b) => meets(q, b))).length;
          if (crossed) hits.push(crossed + ' row button(s) over the bar');
          const host = window._lmMobileHost;
          const ctl = host && typeof host.controls === 'function' ? host.controls() as Record<string, Element | null | undefined> : {};
          const nb: Array<[string, Element]> = [];
          document.querySelectorAll('#leaderboard-hud, #top5-hud, #stats-hud, #time-hud, #target-panel-hud').forEach((el) => { nb.push(['#' + el.id, el]); });
          for (const k in ctl) { const el = ctl[k]; if (el && k !== 'x4' && k !== 'x16') nb.push([k, el]); }
          const nbHits: string[] = [];
          for (const [nm, el] of nb) {
            if (mm.contains(el)) continue;
            const q = shown(el);
            if (!q || meets(q, mr)) continue;
            const n = btns.concat(rowBtns).filter((b) => meets(b, q)).length;
            if (n) nbHits.push(nm + ':' + n);
          }
          const key = name;
          if (hits.length) fail.push('#199 R12 ' + key + ': ' + hits.join(', '));
          /* a neighbour hit is a failure only where the screen had the room (a free place of the bar's size is checked by
           * fitToolbar itself; here it is listed for the record) */
          if (nbHits.length) r12Neighbours[key] = nbHits.join(' ');
          r12Label[key] = (bandSet ? 'drawn ' : 'default ') + (labelQ ? [Math.round(labelQ.left), Math.round(labelQ.top), Math.round(labelQ.right), Math.round(labelQ.bottom)].join(',') : '-');
        }
        const box = (q: DOMRect | null) => q ? [Math.round(q.left), Math.round(q.top), Math.round(q.right), Math.round(q.bottom)].join(',') : '-';
        seen[name] = 'mm ' + box(mm.getBoundingClientRect()) + ' bar ' + box(bq) + ' pip ' + box(pq) + ' row ' + box(rq);
      }
      info['toolbar199'] = { viewport: vw + 'x' + vh, coarse, spots: seen, label: r12Label, neighbours: r12Neighbours };
      if (st0 === null) mm.removeAttribute('style'); else mm.setAttribute('style', st0);
      if (barEl) { if (barSt0 === null) barEl.removeAttribute('style'); else barEl.setAttribute('style', barSt0); }
      ui.hidePanel('icon'); ui.fitToolbar();
    } else info['toolbar199Skipped'] = 'no LM.ui toolbar';
  } catch (e) { fail.push('#199 R07 probe: ' + e); }
  // #195 Mini Scripts: the Connection Diagnostics and Leaderboard History panels open on the screen above the minimap's row,
  // Escape (a real keydown) closes them and gives the focus back to their row button; a minimap moved (as a HUD layout puts
  // it) and the panel opened again stays on the screen; a stopped recording with nothing measured says so (MS-R11)
  try {
    const ms = window.LM && window.LM.ui && window.LM.ui.miniScripts, mm = document.getElementById('minimap-hud');
    if (ms && mm && typeof ms.select === 'function') {
      const w8 = (ms2: number) => new Promise((r) => { setTimeout(r, ms2); });
      const vw = window.innerWidth, vh = window.innerHeight;
      const st0 = mm.getAttribute('style');
      if (mm.getBoundingClientRect().width < 1) mm.style.display = 'block';
      const res: Record<string, string> = {};
      for (const [spot, x, y] of [['drawn', NaN, NaN], ['top-left', 4, 4], ['mid', Math.round(vw / 2 - 60), Math.round(vh / 2 - 60)]] as Array<[string, number, number]>) {
        if (!isNaN(x)) { mm.style.setProperty('position', 'fixed'); mm.style.setProperty('right', 'auto'); mm.style.setProperty('bottom', 'auto'); mm.style.setProperty('left', x + 'px'); mm.style.setProperty('top', y + 'px'); }
        for (const v of ['diagnostics', 'history'] as const) {
          ms.select(v); await w8(80);
          const pn = document.getElementById('lm-mini-panel');
          const q = pn ? pn.getBoundingClientRect() : null;
          if (!q || q.width < 1) { fail.push('#195 ' + spot + ' ' + v + ': the panel is not shown'); continue; }
          if (q.left < -0.5 || q.top < -0.5 || q.right > vw + 0.5 || q.bottom > vh + 0.5) fail.push('#195 ' + spot + ' ' + v + ': the panel is off the ' + vw + 'x' + vh + ' screen (' + [q.left, q.top, q.right, q.bottom].map(Math.round).join(',') + ')');
          res[spot + ' ' + v] = [q.left, q.top, q.right, q.bottom].map(Math.round).join(',');
          const btn = document.getElementById(v === 'diagnostics' ? 'lm-mini-diagnostics' : 'lm-mini-history');
          const first = pn!.querySelector('button') as HTMLElement | null;
          if (first) first.focus();
          (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
          await w8(60);
          if (ms.current() !== null) fail.push('#195 ' + spot + ' ' + v + ': Escape did not close the panel');
          if (btn && btn.getClientRects().length && document.activeElement !== btn) fail.push('#195 ' + spot + ' ' + v + ': the focus did not go back to its row button');
        }
      }
      if (st0 === null) mm.removeAttribute('style'); else mm.setAttribute('style', st0);
      /* MS-R11 in the page: a recording stopped with nothing measured (the offline page) */
      const dg = window.LM && window.LM.ui && (window.LM.ui as unknown as { miniDiag?: { summary(): { why: string; unseen: string[] }; state(): string } }).miniDiag;
      if (dg && typeof dg.summary === 'function') {
        const sm = dg.summary();
        res['summaryIdle'] = sm.why + ' / ' + (sm.unseen || []).join(',');
        if (sm.why === 'none' && (sm.unseen || []).length === 3) fail.push('#195 MS-R11 nothing measured but the summary says no problem');
      }
      info['mini195'] = res;
    } else info['mini195Skipped'] = 'no Mini Scripts';
  } catch (e) { fail.push('#195 probe: ' + e); }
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
  // #233 (owner 2026-12-14) font selects: no lazily loaded font stylesheet at startup; the first use of a font select
  // styles every option of every font select in its own family and weight and loads the six added families; the
  // selects stay native (keyboard, accessible name); a choice stores its family
  try {
    const w8f = (ms: number) => new Promise((r) => { setTimeout(r, ms); });
    const css2 = () => document.querySelectorAll('link[href^="https://fonts.googleapis.com/css2?family="]').length;
    const fontSel = document.getElementById('namesFont') as HTMLSelectElement | null;
    info['fontCssAtStart'] = css2();
    if (!fontSel || fontSel.tagName !== 'SELECT') fail.push('#233 font select #namesFont missing');
    else {
      if (css2() !== 0) fail.push('#233 lazily loaded font stylesheets at startup: ' + css2());
      const optCount = fontSel.options.length;
      info['fontOptions'] = optCount;
      if (optCount !== 19) fail.push('#233 font choices ' + optCount + ' (19 expected)');
      $(fontSel).trigger('focusin');
      const exo = fontSel.querySelector('option[value="exo2-bold"]') as HTMLOptionElement | null;
      const mass = document.querySelector('#massFont option[value="pressstart2p"]') as HTMLOptionElement | null;
      info['fontPreview'] = exo ? [getComputedStyle(exo).fontFamily, getComputedStyle(exo).fontWeight] : null;
      if (!exo || !/Exo 2/.test(exo.style.fontFamily) || exo.style.fontWeight !== '700') fail.push('#233 Exo 2 Bold option not previewed: ' + (exo ? exo.style.cssText : 'none'));
      if (!mass || !/Press Start 2P/.test(mass.style.fontFamily)) fail.push('#233 preview not on every font select');
      if (css2() !== 6) fail.push('#233 font stylesheets after first use: ' + css2());
      if (fontSel.tabIndex < 0 || fontSel.disabled) fail.push('#233 font select not keyboard reachable');
      const t0 = Date.now();
      // the faces of the six families as the page has them (declared by the stylesheets, loaded when asked for):
      // information only, the Google Fonts hosts may be unreachable where the probe runs
      const fam = ['Titillium Web', 'Exo 2', 'Play', 'Press Start 2P', 'Pacifico', 'VT323'];
      const faces = () => {
        const n: Record<string, string[]> = {};
        document.fonts.forEach((f) => { const k = f.family.replace(/^["']|["']$/g, ''); if (fam.indexOf(k) >= 0 && f.status === 'loaded') (n[k] = n[k] || []).push(f.weight); });
        return n;
      };
      while (Date.now() - t0 < 8000 && Object.keys(faces()).length < fam.length) await w8f(200);
      info['fontsLoaded'] = JSON.stringify(faces());
      const st: Record<string, number> = {};
      document.fonts.forEach((f) => { const k = f.family.replace(/^["']|["']$/g, ''); if (fam.indexOf(k) >= 0) st[k + ' ' + f.weight + ' ' + f.status] = (st[k + ' ' + f.weight + ' ' + f.status] || 0) + 1; });
      info['fontFaceStates'] = JSON.stringify(st);
      info['fontsLoadMs'] = Date.now() - t0;
      const was = fontSel.value;
      $(fontSel).val('pacifico').trigger('change');
      if (defaultSettings.namesFontFamily !== 'Pacifico' || defaultSettings.namesFontWeight !== 400) fail.push('#233 choosing Pacifico stored ' + defaultSettings.namesFontFamily + ' ' + defaultSettings.namesFontWeight);
      $(fontSel).val(was).trigger('change');
    }
  } catch (e) { fail.push('#233 font probe: ' + e); }
  // #314: measure the real Home controls at both browser sizes. Presentation only: no login or connect.
  try {
    const hc = document.getElementById('helloContainer');
    const guest = hc?.querySelector<HTMLButtonElement>('.btn-play-guest');
    const login = hc?.querySelector<HTMLButtonElement>('.btn-login-play');
    const play = hc?.querySelector<HTMLButtonElement>('.btn-play');
    const sync = (window as Window & { lmMbPaccSyncUi?: (unavailable?: boolean, targetSocial?: boolean) => void }).lmMbPaccSyncUi;
    if (!hc || !guest || !login || !play || !sync || !guest.parentElement) fail.push('#314 missing play controls');
    else {
      const oldTab = $('.menu-tabs > li.active > a').attr('href') || '#main-panel';
      const oldLogin = hc.getAttribute('data-logged-in');
      const row = guest.parentElement;
      const measure = () => ({ guest: guest.getBoundingClientRect().width, login: login.getBoundingClientRect().width,
        row: row.getBoundingClientRect().width, disabled: login.disabled });
      try {
        $('.menu-tabs a[href="#main-panel"]').trigger('click');
        hc.setAttribute('data-logged-in', '0');
        sync(true, false); const delta = measure();
        sync(true, true); const pending = measure();
        sync(true, false); const back = measure();
        info['play314'] = { delta, pending, back };
        if (!(delta.row > 0 && delta.login === 0 && delta.disabled && Math.abs(delta.guest - delta.row) <= 3 &&
          pending.guest > 0 && pending.login > 0 && pending.disabled && pending.guest < delta.guest * .6 &&
          Math.abs(pending.guest - pending.login) <= 3 && back.login === 0 && back.disabled && Math.abs(back.guest - delta.guest) <= 3)) fail.push('#314 guest/login widths or pending state');
        hc.setAttribute('data-logged-in', '1'); sync(true, true);
        if (guest.getBoundingClientRect().width || login.getBoundingClientRect().width || !play.getBoundingClientRect().width) fail.push('#314 authenticated layout');
      } finally {
        if (oldLogin === null) hc.removeAttribute('data-logged-in'); else hc.setAttribute('data-logged-in', oldLogin);
        sync(); $('.menu-tabs a[href="' + oldTab + '"]').trigger('click');
      }
    }
  } catch (e) { fail.push('#314 browser probe: ' + e); }
  // #301: verify live production v2 sync owners and settings-sync.html bridge frame load cleanly in Chrome.
  try {
    const syncApis = window.LM && window.LM.settings;
    const reqSync = ['syncV2CommitHistory', 'syncV2SaveLanguage', 'syncV2ResetStored', 'syncV2SaveProfilePlan',
      'syncV2SaveScale', 'syncV2SaveBindings', 'syncV2ImportCommands', 'syncV2ImportBundle',
      'syncV2SaveCommands', 'syncV2SaveGameplay', 'syncV2SaveTheme', 'syncV2ExportRemote',
      'syncV2CommitRemote', 'syncV2CommitLegacyPull'] as const;
    const missingSync = reqSync.filter((k) => !syncApis || typeof syncApis[k] !== 'function');
    if (missingSync.length) fail.push('#301 missing live LM.settings APIs: ' + missingSync.join(', '));
    else if (window.lmStore) {
      const origDoc = localStorage.getItem('lmStore');
      const origFps = defaultmapsettings.fpsLimit;
      try {
        const nextFps = origFps === 120 ? 140 : 120;
        application.setSettings('fpsLimit', nextFps);
        application.saveSettings(defaultmapsettings, 'ogarioSettings');
        const pkg = syncApis!.syncV2ExportRemote!();
        const exSet = pkg ? JSON.parse(pkg.sections['ogarioSettings'] || '{}') as Record<string, unknown> : null;
        if (!pkg || pkg.meta.v !== 2 || !exSet || exSet['fpsLimit'] !== nextFps || exSet['settingsAutoSync'] !== undefined ||
            pkg.meta.state.rows['settings.fpsLimit']?.value !== String(nextFps)) {
          fail.push('#301 live browser syncV2ExportRemote check failed');
        }
        info['sync301'] = { replica: pkg ? pkg.meta.replica.slice(0, 8) : null, rows: pkg ? Object.keys(pkg.meta.state.rows).length : 0 };
      } finally {
        application.setSettings('fpsLimit', origFps);
        application.saveSettings(defaultmapsettings, 'ogarioSettings');
        if (origDoc === null) localStorage.removeItem('lmStore'); else localStorage.setItem('lmStore', origDoc);
      }
    }
    const syncFrameOk = await new Promise<boolean>((resolve) => {
      const f = document.createElement('iframe');
      const t = setTimeout(() => { try { f.remove(); } catch (e) { } resolve(false); }, 1500);
      f.style.cssText = 'position:fixed;left:-9999px;width:1px;height:1px;opacity:0;';
      f.onload = () => {
        clearTimeout(t);
        let ok = false;
        try {
          const fw = f.contentWindow as (Window & { lmStoreRules?: LmStoreRules }) | null;
          ok = !!(fw && fw.lmStoreRules && typeof fw.lmStoreRules.syncV2 === 'object');
        } catch (e) { ok = false; }
        try { f.remove(); } catch (e) { }
        resolve(ok);
      };
      f.onerror = () => { clearTimeout(t); try { f.remove(); } catch (e) { } resolve(false); };
      f.src = '/LMexpress/settings-sync.html';
      document.body.appendChild(f);
    });
    if (!syncFrameOk) fail.push('#301 settings-sync.html failed to initialize lmStoreRules.syncV2 in Chrome');
  } catch (e) { fail.push('#301 browser probe: ' + e); }
  return { fail, info };
})()
