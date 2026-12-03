// Gameplay settings schema in the real menu: every slider is built from LM_SETTINGS_SCHEMA and
// shows the value the game uses; 'settingsChange' from a switch, a slider (once), a text box and
// setSettings, none for an unchanged value; the profile count slider resizes the profile list live.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const SCH = window.LM_SETTINGS_SCHEMA, S = defaultmapsettings;
  if (!SCH || typeof lmSettingValue !== 'function') return { fail: ['LM_SETTINGS_SCHEMA missing'], info };
  const wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  const sRec = S as unknown as Record<string, unknown>;
  const schRec = SCH as unknown as Record<string, { range?: readonly number[] }>;
  // every slider: range and step of the schema, shows the runtime value
  let sliders = 0;
  const off: string[] = [];
  Object.keys(SCH).forEach((k) => {
    const el = document.getElementById(k + '-slider') as HTMLInputElement | null;
    if (!el || !$(el).closest('#og-options').length || !Array.isArray(schRec[k].range)) return;
    sliders++;
    const r = schRec[k].range!;
    if (Number(el.min) !== r[0] || Number(el.max) !== r[1] || (r[2] > 0 && Number(el.step) !== r[2])) off.push(k + ' range ' + el.min + '-' + el.max + '/' + el.step);
    if (Number(el.value) !== sRec[k]) off.push(k + ' shows ' + el.value + ', game ' + sRec[k]);
    const label = document.getElementById(k + '-value');
    if (label && Number(label.textContent) !== sRec[k]) off.push(k + ' label ' + label.textContent);
  });
  info.sliders = sliders;
  if (sliders < 15) fail.push('only ' + sliders + ' schema sliders in the menu');
  off.slice(0, 6).forEach((m) => { fail.push(m); });
  const got: string[] = [];
  const onSet = (e: { key: string; value: unknown }): void => { got.push(e.key + '=' + e.value); };
  LMEvents.on('settingsChange', onSet);
  try {
    // a slider dragged over several steps and released: one event, the final value
    const sl = $('#lineSplitCount-slider'), was = S.lineSplitCount;
    const other = was === 3 ? 4 : 3;
    sl.val(1).trigger('input'); sl.val(2).trigger('input'); sl.val(other).trigger('input'); sl.trigger('change');
    if (got.join() !== 'lineSplitCount=' + other) fail.push('slider events: ' + got.join());
    // a value between the steps set from a script: the slider and the game agree
    got.length = 0;
    const mf = $('#macroSplitDelay-slider'), mfWas = S.macroSplitDelay;
    mf.val(41.7).trigger('input').trigger('change');
    if (Number(mf.val()) !== S.macroSplitDelay || S.macroSplitDelay % 1 !== 0) fail.push('macroSplitDelay slider ' + mf.val() + ' game ' + S.macroSplitDelay);
    mf.val(mfWas).trigger('input').trigger('change');
    sl.val(was).trigger('input').trigger('change');
    got.length = 0;
    // a switch
    const cb = document.getElementById('showGrid') as HTMLInputElement | null;
    if (cb) {
      const g0 = S.showGrid;
      cb.checked = !g0; cb.dispatchEvent(new Event('change', { bubbles: true }));
      cb.checked = g0; cb.dispatchEvent(new Event('change', { bubbles: true }));
      if (got.join() !== 'showGrid=' + !g0 + ',showGrid=' + g0) fail.push('switch events: ' + got.join());
    }
    got.length = 0;
    // unchanged values: no event
    application.setSettings('showGrid', S.showGrid);
    $('#lineSplitCount-slider').trigger('change');
    if (got.length) fail.push('events without a change: ' + got.join());
    // a text box (applied on change)
    const tb = document.getElementById('messageSound') as HTMLInputElement | null;
    if (tb) {
      const t0 = tb.value;
      tb.value = t0 + '?zzprobe'; $(tb).trigger('change');
      tb.value = t0; $(tb).trigger('change');
      if (got.join() !== 'messageSound=' + t0 + '?zzprobe,messageSound=' + t0) fail.push('text box events: ' + got.join());
    } else fail.push('no #messageSound text box');
    got.length = 0;
    // setSettings from a script: put on the schema
    const mfa = S.macroFeeding;
    application.setSettings('macroFeeding', -100);
    if (S.macroFeeding !== 1) fail.push('setSettings macroFeeding -100 -> ' + S.macroFeeding);
    if ($('#macroFeeding-slider').val() !== '1' || $('#macroFeeding-value').text() !== '1') fail.push('setSettings macroFeeding: slider ' + $('#macroFeeding-slider').val() + ', label ' + $('#macroFeeding-value').text());
    application.setSettings('macroFeeding', mfa);
    if ($('#macroFeeding-slider').val() !== String(mfa) || $('#macroFeeding-value').text() !== String(mfa)) fail.push('setSettings macroFeeding back: slider ' + $('#macroFeeding-slider').val());
    got.length = 0;
    // profile count: 15 -> 30 -> 10 -> 30, live, the profiles kept
    const pn = $('#profileNumber-slider'), pn0 = S.profileNumber;
    const boxes = (): number => $('#skins .skin-box').length;
    const nicks0 = profiles.map((p: LmPlayerProfile) => p.nick);
    const sel0 = application.selectedProfile;
    const extra0 = localStorage.getItem('ogarioPlayerProfilesExtra');
    pn.val(30).trigger('input').trigger('change');
    const at30 = boxes() + '/' + profiles.length;
    profiles[25].nick = 'zzProbe25';
    application.selectProfile(25);
    pn.val(10).trigger('input').trigger('change');
    const at10 = boxes() + '/' + profiles.length + ' sel ' + application.selectedProfile;
    pn.val(30).trigger('input').trigger('change');
    const back = boxes() + '/' + profiles.length + ' sel ' + application.selectedProfile + ' ' + (profiles[25] && profiles[25].nick);
    info.profileCount = [at30, at10, back].join(' | ');
    if (at30 !== '30/30') fail.push('count 30: ' + at30);
    if (at10 !== '10/10 sel 0') fail.push('count 10: ' + at10);
    if (back !== '30/30 sel 25 zzProbe25') fail.push('count 30 again: ' + back);
    if (got.filter((g) => g.indexOf('profileNumber=') === 0).length !== 3) fail.push('profile count events: ' + got.join());
    // back as it was
    application.selectProfile(sel0 < pn0 ? sel0 : 0);
    profiles[25].nick = 'Profile #26';
    pn.val(pn0).trigger('input').trigger('change');
    try { if (extra0 === null) localStorage.removeItem('ogarioPlayerProfilesExtra'); else localStorage.setItem('ogarioPlayerProfilesExtra', extra0); } catch (e) { }
    const nicks1 = profiles.map((p: LmPlayerProfile) => p.nick);
    if (nicks1.join() !== nicks0.join() || boxes() !== pn0) fail.push('profiles not restored: ' + boxes() + ' ' + nicks1.length);
    await wait(0);
  } finally {
    LMEvents.off('settingsChange', onSet);
  }
  return { fail, info };
})()
