// Settings > Helpers: Bubble indicators and Split prediction do something only
// while Opponents rings and Cursor tracking are on, and Settings > Stats: the frame
// time only while FPS is on (it is written after the FPS); while those are off they
// are dimmed and say what they need, as the other dependent options. With Stats off the frame time says
// it needs Stats (the outermost switch that is off). The bubble tracker is the bubble look of Cursor
// tracking: it needs Cursor tracking, choosing it turns Cursor tracking on, and while it is on only
// Split prediction (it dims the line) says it has no effect. The parent switch is turned off
// and on again with a real click (a tap on phones); every setting is put back.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  if (typeof window.__lmInput !== 'function') return { fail: ['the harness has no real input (window.__lmInput)'], info };
  let seq = 0;
  const press = (x: number, y: number): Promise<boolean> => new Promise((res) => {
    const id = 'sdh' + (++seq) + '_' + Date.now();
    const t = setTimeout(() => { res(false); }, 8000);
    window.__lmInputDone = (i: string) => { if (i === id) { clearTimeout(t); setTimeout(() => { res(true); }, 250); } };
    window.__lmInput!(JSON.stringify({ id, type: window.LM_IS_MOBILE ? 'tap' : 'click', x, y }));
  });
  const pairs: Array<[string, string]> = [['oppRings', 'bubbleInd'], ['cursorTracking', 'bubbleCursorTracker'], ['showStatsFPS', 'showStatsFrameTime']];
  const keep: Record<string, unknown> = { showStats: defaultmapsettings.showStats, bubbleCursorTracker: defaultmapsettings.bubbleCursorTracker };
  const sRec = defaultmapsettings as unknown as Record<string, unknown>;
  pairs.forEach((p) => { keep[p[0]] = sRec[p[0]]; keep[p[1]] = sRec[p[1]]; });
  const needs = application._lmMenuText!('lmDepNeeds');
  const plain = (k: string): string => String($('<div>').html(application._lmMenuText!(k)).text() || '').trim();
  const menuShown = Boolean($('#og-options').is(':visible'));
  /* the menu tab shown before, given back at the end (later probes click the start tab's buttons) */
  const activeTab = $('.menu-tabs li.active a').first();
  try {
    if (!menuShown) {
      $('#overlays').show(); $('#helloContainer').show();
      $('.settings-tab a').trigger('click');
      await sleep(500);
    }
    $('[id^="LMPromo"]').remove();
    /* clicks the switch of a setting where the player sees it */
    const flip = async (k: string): Promise<void> => {
      const cb = document.getElementById(k) as HTMLInputElement | null;
      const sw = (cb && cb.nextElementSibling && /switchery/.test(cb.nextElementSibling.className) ? cb.nextElementSibling : cb && cb.closest('label')) as HTMLElement | null;
      if (!sw || !cb) { fail.push('no switch for ' + k); return; }
      sw.scrollIntoView({ block: 'center' });
      await sleep(150);
      const r = sw.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      if (!hit || !(hit === sw || sw.contains(hit) || (hit.closest && hit.closest('label') === cb.closest('label')))) { fail.push(k + ' switch is covered by ' + (hit ? hit.tagName + '#' + hit.id + '.' + hit.className : 'nothing')); return; }
      const was = cb.checked;
      await press(x, y);
      await sleep(150);
      if (cb.checked === was) fail.push('the click did not change ' + k);
    };
    const why = (k: string): string => { const it = $('#' + k).closest('label'); return it.hasClass('lm-dep-off') ? String(it.attr('data-lm-why') || '') : ''; };
    if (!defaultmapsettings.showStats) { defaultmapsettings.showStats = true; application._lmDepRefresh!(); }
    for (let i = 0; i < pairs.length; i++) {
      const parent = pairs[i][0], child = pairs[i][1];
      if (!document.getElementById(parent) || !document.getElementById(child)) { fail.push('missing #' + parent + ' or #' + child); continue; }
      if (!sRec[parent]) await flip(parent);
      const on = why(child);
      await flip(parent);
      const off = why(child);
      await flip(parent);
      const back = why(child);
      info[child] = { on, off };
      if (sRec[parent] !== true) fail.push(parent + ' not on again after two clicks');
      if (off.indexOf(needs) !== 0 || off.indexOf(plain(parent)) < 0) fail.push(child + ' does not say it needs ' + parent + ' while it is off (' + (off || 'not dimmed') + ')');
      if (on.indexOf(needs) === 0 || back.indexOf(needs) === 0) fail.push(child + ' says it needs ' + parent + ' while it is on');
    }
    /* Stats off, FPS on: the FPS and the frame time option say they need Stats */
    defaultmapsettings.showStats = false;
    application._lmDepRefresh!();
    const statsOff = { showStatsFPS: why('showStatsFPS'), showStatsFrameTime: why('showStatsFrameTime') };
    info.statsOff = statsOff;
    (['showStatsFPS', 'showStatsFrameTime'] as const).forEach((k) => {
      if (statsOff[k] !== needs + ': ' + plain('showStats')) fail.push(k + ' with Stats off says ' + (statsOff[k] || 'nothing'));
    });
    /* the bubble look of Cursor tracking: Cursor tracking is never dimmed for it (split prediction
     * has no switch: it is part of the line) */
    if (!defaultmapsettings.cursorTracking) await flip('cursorTracking');
    if (defaultmapsettings.bubbleCursorTracker) await flip('bubbleCursorTracker');
    const bt0 = { cursorTracking: why('cursorTracking') };
    await flip('bubbleCursorTracker');
    const bt1 = { cursorTracking: why('cursorTracking') };
    await flip('bubbleCursorTracker');
    const bt2 = { cursorTracking: why('cursorTracking') };
    info.bubbleTracker = { off: bt0, on: bt1 };
    if (document.getElementById('splitPrediction')) fail.push('the Split prediction switch is still there');
    if (bt0.cursorTracking || bt1.cursorTracking || bt2.cursorTracking) fail.push('Cursor tracking is dimmed (' + [bt0.cursorTracking, bt1.cursorTracking, bt2.cursorTracking].join(' / ') + ')');
    /* Cursor tracking off takes the bubble look off; choosing the look turns Cursor tracking on */
    await flip('bubbleCursorTracker');
    await flip('cursorTracking');
    const offBoth = { cursorTracking: defaultmapsettings.cursorTracking, bubbleCursorTracker: defaultmapsettings.bubbleCursorTracker, box: (document.getElementById('bubbleCursorTracker') as HTMLInputElement).checked };
    await flip('bubbleCursorTracker');
    const onBoth = { cursorTracking: defaultmapsettings.cursorTracking, bubbleCursorTracker: defaultmapsettings.bubbleCursorTracker, box: (document.getElementById('cursorTracking') as HTMLInputElement).checked };
    info.bubbleLook = { ctOff: offBoth, lookOn: onBoth };
    if (offBoth.cursorTracking || offBoth.bubbleCursorTracker || offBoth.box) fail.push('Cursor tracking off left the bubble look on ' + JSON.stringify(offBoth));
    if (!onBoth.cursorTracking || !onBoth.bubbleCursorTracker || !onBoth.box) fail.push('choosing the bubble look did not turn Cursor tracking on ' + JSON.stringify(onBoth));
  } catch (e) {
    fail.push('threw ' + e);
  } finally {
    Object.keys(keep).forEach((k) => {
      if (sRec[k] === keep[k]) return;
      sRec[k] = keep[k];
      application.syncHotkeyOption(k as keyof LmSettingsValues);
    });
    try { application.saveSettings(defaultmapsettings, 'ogarioSettings'); } catch (e) { }
    if (application._lmDepRefresh) application._lmDepRefresh();
    if (!menuShown && activeTab.length) activeTab.trigger('click');
  }
  return { fail, info };
})()
