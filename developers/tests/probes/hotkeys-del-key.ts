// Hotkeys window: no clear (x) button next to the key fields; DEL in a field clears its key, as the
// window's own instructions say, and is saved by itself; Close keeps it (the probe puts it back). The key list sits between the buttons and
// the instructions.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  const keyOf = (cmd: string): string => { for (const k in hotkeys) if (k !== 'spec-messageKey' && hotkeys[k] === cmd) return k; return ''; };
  const key = (el: HTMLElement, type: string, code: number): void => {
    const e = new KeyboardEvent(type, { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'keyCode', { get: () => code });
    Object.defineProperty(e, 'which', { get: () => code });
    el.dispatchEvent(e);
  };
  const wasOpen = Boolean($('#hotkeys').is(':visible'));
  if (!wasOpen) { $('.hotkeys-link').first().trigger('click'); await sleep(700); }
  const cfg = document.getElementById('hotkeys-cfg');
  if (!cfg || !$('#hotkeys').is(':visible')) return { fail: ['hotkeys window did not open'] };
  const cmd = 'hk-feed', bound = keyOf(cmd), keepHk = localStorage.getItem('ogarioHotkeys'), hkBefore = JSON.stringify(hotkeys);
  try {
    info.rows = $('#hotkeys-cfg .custom-key-in').length;
    if (!info.rows) fail.push('no key fields');
    if ($('#hotkeys .lm-hk-clear').length) fail.push($('#hotkeys .lm-hk-clear').length + ' clear buttons still in the Hotkeys window');
    const box = cfg.getBoundingClientRect();
    const inst = document.getElementById('hotkeys-inst'), menu = document.getElementById('hotkeys-menu');
    if (inst && box.bottom > inst.getBoundingClientRect().top + 1) fail.push('the key list runs ' + Math.round(box.bottom - inst.getBoundingClientRect().top) + 'px under the instructions');
    if (menu && box.top < menu.getBoundingClientRect().bottom - 1) fail.push('the key list starts ' + Math.round(menu.getBoundingClientRect().bottom - box.top) + 'px under the buttons');
    const field = document.getElementById(cmd) as HTMLInputElement | null;
    if (!field) fail.push('no field ' + cmd);
    else if (bound) {
      field.focus();
      key(field, 'keydown', 46); key(field, 'keyup', 46);
      info.after = keyOf(cmd) + '/' + field.value;
      if (keyOf(cmd) !== '' || field.value !== '') fail.push('DEL did not clear ' + bound + ': ' + info.after);
      await sleep(800);
      let st: Record<string, string> | null = null;
      try { st = JSON.parse(localStorage.getItem('ogarioHotkeys') || 'null') as Record<string, string> | null; } catch (e) { }
      if (!st || st[bound] === cmd) fail.push('the cleared key was not saved by itself');
    } else info.skipped = cmd + ' has no key';
  } finally {
    $('#close-hotkeys').trigger('click');
    await sleep(700);
    if (bound && keyOf(cmd) !== '') fail.push('Close put the cleared key back: ' + keyOf(cmd));
    if (keepHk === null) localStorage.removeItem('ogarioHotkeys'); else localStorage.setItem('ogarioHotkeys', keepHk);
    hotkeys = JSON.parse(hkBefore) as Record<string, string>;
    window.legendmod6.refreshHotkeysMenu();
    if (wasOpen) { $('.hotkeys-link').first().trigger('click'); await sleep(600); }
  }
  return { fail, info };
})()
