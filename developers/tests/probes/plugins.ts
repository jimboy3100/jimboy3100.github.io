// Plugins in the User Scripts panel: the Plugins view with the 5 slots and no catalogue; the version gate; a 'settingsChange' event; the Lab
// experiments in this window (LMLab loaded; no Lab section in the Settings tab, no Lab hotkey of its own).
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  for (let i = 0; i < 40 && !(window.LMPlugins && window.LMLab && document.getElementById('lm-us-bar')); i++) await wait(250);
  if (!window.LMPlugins) return { fail: ['LMPlugins missing (ogario/modules/plugins.js not loaded)'] };
  if (!window.LMLab) fail.push('LMLab missing (ogario/modules/lab.js not loaded)');
  if (!document.getElementById('lm-us-bar')) fail.push('no Plugins switch in the User Scripts panel');
  if (typeof window._lmUsGate !== 'function') fail.push('slot gate missing');
  // the Lab is part of the User Scripts window: no hotkey or Settings section of its own; User Scripts opens from the menu
  if (hotkeysCommand['hk-lmLab'] || hotkeysCommand['hk-lmPlugins']) fail.push('a Lab or User Scripts hotkey still exists');
  if (document.querySelector('#og-options .lmLabGroup')) fail.push('the Settings tab still has a Lab section');
  if (document.getElementById('lm-pl-overlay') || document.getElementById('lm-plugins-btn')) fail.push('a separate plugin manager window still exists');
  if (!$('#legend #OpenuserScripts').length) fail.push('User Scripts button missing in the Tools tab');
  const keys = ['lmLab', 'UserscriptEnabledInit'];
  for (let k = 1; k <= 5; k++) keys.push('Userscript' + k, 'Userscripttexture' + k, 'Userscripttext1' + k, 'UserscriptEnabled' + k);
  const saved: Record<string, string | null> = {};
  keys.forEach((key) => { saved[key] = localStorage.getItem(key); });
  const origConfirm = window.confirm, asked: string[] = [], n = 0;
  window.confirm = (m?: string): boolean => { asked.push(String(m)); return true; };
  try {
    const free = LMPlugins.list().filter((s) => s.empty)[0];
    if (!free) fail.push('no empty slot to test with');
    LMPlugins.open('plugins');
    const hud = document.getElementById('Userscriptshud2'), ext = document.getElementById('lm-us-ext');
    if (!hud || !hud.classList.contains('lm-us-alt')) fail.push('plugins view not shown');
    info.slots = document.querySelectorAll('#lm-us-ext [data-slot]').length;
    if (info.slots !== 5) fail.push('plugins view lists ' + info.slots + ' slots, not 5');
    if (ext) {
      const r = ext.getBoundingClientRect();
      info.view = Math.round(r.width) + 'x' + Math.round(r.height) + ' in ' + innerWidth + 'x' + innerHeight;
      if (r.width > 0 && (r.left < 0 || r.right > innerWidth + 1)) fail.push('plugin view wider than the screen: ' + info.view);
      if ((ext.textContent || '').indexOf(lmT('modules.plugins.warn')) < 0) fail.push('no full access warning');
    }
    /* the catalogue of example plugins is removed */
    if (document.querySelector('#lm-us-bar button[data-view=catalogue]') || 'install' in LMPlugins || 'catalogue' in LMPlugins) fail.push('the removed plugin catalogue is back');
    if (document.querySelector('#lm-us-bar button[data-view=editor]')) fail.push('a separate Editor tab is back');
    /* the version gate: a plugin for a newer Legend Mod does not run, plain scripts do */
    const ow = toastr.warning; toastr.warning = () => { };
    if (_lmUsGate(5, '// ==LMPlugin==\n// @name Future\n// @minVersion 99\n// ==/LMPlugin==\n', false) !== false) fail.push('incompatible plugin was allowed');
    toastr.warning = ow;
    if (_lmUsGate(5, 'void 0;', false) !== true) fail.push('plain user script blocked');
    LMPlugins.close();
    /* settingsChange */
    const got: Array<{ key: string; value: unknown }> = [];
    const onSet = (e: { key: string; value: unknown }): void => { got.push(e); };
    LMEvents.on('settingsChange', onSet);
    const before = defaultmapsettings.showGrid;
    application.setSettings('showGrid', !before);
    application.setSettings('showGrid', before);
    LMEvents.off('settingsChange', onSet);
    info.settingsChange = got.length;
    if (got.length !== 2 || got[0].key !== 'showGrid' || got[0].value !== !before || got[1].value !== before) fail.push('settingsChange events: ' + JSON.stringify(got));
    if (got[0] && !Object.isFrozen(got[0])) fail.push('settingsChange data not frozen');
    /* the frame time switch (it was a Lab experiment) is the stats option showStatsFrameTime: off,
     * so the stats line shows FPS by default */
    const ft = document.getElementById('showStatsFrameTime') as HTMLInputElement | null;
    if (!ft || !$(ft).closest('#og-options').length) fail.push('Settings > Stats: no frame time switch');
    else if (ft.checked || defaultmapsettings.showStatsFrameTime) fail.push('frame time switch on by default');
    /* a registered experiment shows its switch in the Experiments group */
    let probeOn = 0;
    LMLab.register({ id: 'probeDemo', name: 'Probe demo', onEnable: () => { probeOn++; }, onDisable: () => { probeOn--; } });
    LMPlugins.open('plugins');
    await wait(50);
    let cb = document.getElementById('lmLab-probeDemo') as HTMLInputElement | null;
    if (!cb || !$(cb).closest('#lm-us-ext #lm-us-exps').length) fail.push('Lab switch of a registered experiment missing in the Experiments group of User Scripts');
    else {
      if (cb.checked || LMLab.isEnabled('probeDemo')) fail.push('Lab experiment on by default');
      cb.checked = true;
      cb.dispatchEvent(new Event('change', { bubbles: true }));
      if (probeOn !== 1) fail.push('Lab switch did not turn the experiment on');
      if (!((JSON.parse(localStorage.getItem('lmLab') || '{}') as { on?: Record<string, unknown> }).on || {}).probeDemo) fail.push('Lab state not stored in lmLab');
      const rb = document.getElementById('lm-lab-reset');
      if (!rb || !$(rb).closest('#lm-us-exps').length) fail.push('"Turn all experiments off" missing in User Scripts');
      else {
        rb.click();
        await wait(50);
        cb = document.getElementById('lmLab-probeDemo') as HTMLInputElement | null;
        if (probeOn !== 0 || !cb || cb.checked) fail.push('"Turn all experiments off" did not turn the experiment off');
      }
    }
    LMPlugins.close();
  } finally {
    window.confirm = origConfirm;
    if (n) {
      try { $('#Userscriptpages3').val(String(n)); (window as unknown as { erasescripter?: () => void }).erasescripter?.(); } catch (e) { }
    }
    keys.forEach((key) => { if (saved[key] === null) localStorage.removeItem(key); else localStorage.setItem(key, saved[key]!); });
    try { LMPlugins.close(); } catch (e) { }
  }
  return { fail, info };
})()
