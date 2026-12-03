// Gamepad buttons are bound in the Hotkeys window: a key field shows its pad buttons ('PAD A') next
// to its key, a pad button pressed on a focused field goes to that command and is saved by itself
// (Close keeps it), and the instructions say how. The Gamepad window opens from the
// Hotkeys window, fits the screen, has only the sensitivity and test tabs and closes again.
// Everything is put back.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  const G = window.LMGamepad as unknown as { getMap(): Record<number, string>; restore(map: Record<number, string>): void } | undefined;
  const hs = window.legendmod6;
  if (!G) return { fail: ['window.LMGamepad missing (ogario/gamepad.js not loaded)'] };
  if (hotkeysCommand['hk-gamepadWindow']) fail.push('hotkey hk-gamepadWindow still there (removed)');
  const b = $('#hotkeys #lm-hk-controls #lm-gamepad-btn');
  if (!b.length) return { fail: fail.concat(['no Gamepad button in the Hotkeys window']) };
  let stored: string | null = null;
  try { stored = localStorage.getItem('lmGamepad'); } catch (e) { }
  const wasOpen = Boolean($('#hotkeys').is(':visible'));
  if (!wasOpen) { $('.hotkeys-link').first().trigger('click'); await sleep(700); }
  /* the buttons in the key fields */
  const m0 = G.getMap(), aCmd = m0[0];
  const fA = /^hk-/.test(aCmd) ? document.getElementById(aCmd) as HTMLInputElement | null : null;
  info.fieldA = fA ? fA.value : '';
  if (fA && fA.value.split(' / ').indexOf('PAD A') < 0) fail.push('the field of ' + aCmd + ' does not show PAD A: ' + fA.value);
  if (!$('#hotkeys-inst [data-i18n="pkg.rm3w.hkInstPad"]').text()) fail.push('no instruction line for the gamepad buttons');
  const F = document.getElementById('hk-feed') as HTMLInputElement | null;
  if (!F) fail.push('no hk-feed field');
  else {
    /* what a press of B does while the field has the focus (gamepad.js calls setHotkey) */
    F.focus();
    hs.setHotkey('PAD B', 'hk-feed');
    await sleep(30);
    if (G.getMap()[1] !== 'hk-feed') fail.push('PAD B not on hk-feed after binding');
    if (F.value.split(' / ').indexOf('PAD B') < 0) fail.push('the hk-feed field does not show PAD B: ' + F.value);
    const fOld = /^hk-/.test(m0[1]) ? document.getElementById(m0[1]) as HTMLInputElement | null : null;
    if (fOld && fOld.value.indexOf('PAD B') >= 0) fail.push('the old command of B still shows it');
    F.blur();
    await sleep(800);
    let gpSt: { map?: Record<number, string> } | null = null;
    try { gpSt = JSON.parse(localStorage.getItem('lmGamepad') || 'null') as { map?: Record<number, string> } | null; } catch (e) { }
    if (!gpSt || !gpSt.map || gpSt.map[1] !== 'hk-feed') fail.push('the bound button was not saved by itself');
    /* Close keeps the buttons */
    $('#close-hotkeys').trigger('click');
    await sleep(600);
    if (G.getMap()[1] !== 'hk-feed') fail.push('Close did not keep B on hk-feed: ' + G.getMap()[1]);
    G.restore(m0);
    hs.showAllKeys();
    $('.hotkeys-link').first().trigger('click');
    await sleep(700);
  }
  /* the Gamepad window: sensitivity and test only */
  $('#hotkeys #lm-hk-controls #lm-gamepad-btn').first().trigger('click');
  const t0 = Date.now();
  while (!document.getElementById('lm-gp-modal') && Date.now() - t0 < 8000) await sleep(100);
  const md = document.getElementById('lm-gp-modal');
  if (!md) return { fail: fail.concat(['window did not open (modules/gamepad-ui.js)']) };
  await sleep(100);
  const r = md.getBoundingClientRect();
  info.size = Math.round(r.width) + 'x' + Math.round(r.height) + ' in ' + innerWidth + 'x' + innerHeight;
  if (r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) fail.push('window outside the screen: ' + info.size);
  if (r.width > 720 || r.height > innerHeight - 15) fail.push('window too large: ' + info.size);
  const x = document.getElementById('lm-gp-close')!.getBoundingClientRect();
  if (x.width < 30 || x.height < 30) fail.push('close button too small for touch');
  if (md.querySelectorAll('select[id^="lm-gp-btn-"]').length || document.getElementById('lm-gp-tab-buttons') || document.getElementById('lm-gp-tab-profiles')) fail.push('the Gamepad window still has the button map or the profiles tab');
  info.tabs = Array.prototype.map.call(md.querySelectorAll('[data-tab]'), (e: Element) => e.getAttribute('data-tab')).join();
  if (!document.getElementById('lm-gp-gamepadMoveRange')) fail.push('sensitivity sliders missing (first tab)');
  const tt = document.getElementById('lm-gp-tab-test');
  if (!tt) fail.push('test tab missing');
  else { tt.click(); if (!document.getElementById('lm-gp-stick-l')) fail.push('stick view missing'); }
  try { if (stored === null) localStorage.removeItem('lmGamepad'); else localStorage.setItem('lmGamepad', stored); } catch (e) { }
  document.getElementById('lm-gp-close')!.click();
  await sleep(50);
  if (document.getElementById('lm-gp-modal') || document.getElementById('lm-gp-backdrop')) fail.push('close button did not close the window');
  if (!wasOpen) { $('#close-hotkeys').trigger('click'); await sleep(600); }
  return { fail, info };
})()
