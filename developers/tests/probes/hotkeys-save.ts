// Hotkeys window auto-save, with a real key press and a real click: there is no Save button, the new
// key is saved by itself and loads again (as after a reload). With the browser storage full the save
// says so (no page error) and the key still works; Close then saves it. Everything is put back.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  const hs = window.legendmod6 as unknown as typeof legendmod6 & { _lmSaveT?: number | null; _lmSaveFailed?: boolean };
  if (typeof window.__lmInput !== 'function') return { fail: ['the harness has no real input (window.__lmInput)'], info };
  const mobile = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const send = (q: Record<string, unknown>): Promise<boolean> => new Promise((res) => {
    const id = 'hksv' + Date.now() + Math.random();
    q.id = id;
    const t = setTimeout(() => { res(false); }, 5000);
    window.__lmInputDone = (i: string) => { if (i === id) { clearTimeout(t); res(true); } };
    window.__lmInput!(JSON.stringify(q));
  });
  const clickEl = async (el: HTMLElement): Promise<string> => {
    const r = el.getBoundingClientRect(), x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
    const hit = document.elementFromPoint(x, y);
    if (hit !== el && !(hit && el.contains(hit))) { $(el).trigger('click'); return 'trigger'; }
    await send({ type: mobile ? 'tap' : 'click', x, y });
    await sleep(150);
    return 'real';
  };
  const keep: Record<string, string | null> = {};
  ['ogarioHotkeys', 'ogarioHotkeysKnown', 'ogarioCommands'].forEach((k) => { keep[k] = localStorage.getItem(k); });
  const hkBefore = JSON.stringify(hotkeys);
  const wasOpen = Boolean($('#hotkeys').is(':visible'));
  const open = async (): Promise<void> => { if (!$('#hotkeys').is(':visible')) { $('.hotkeys-link').first().trigger('click'); await sleep(700); } };
  const F = 'hk-feed';
  const errs: string[] = [];
  const onErr = (e: ErrorEvent): void => { errs.push(String(e.message || e)); };
  window.addEventListener('error', onErr);
  const setItem = Storage.prototype.setItem;
  try {
    await open();
    const field = document.getElementById(F) as HTMLInputElement;
    field.focus();
    await send({ type: 'key', key: 'F9', code: 'F9', keyCode: 120 });
    for (let w = 0; w < 20 && field.value !== 'F9'; w++) await sleep(50);
    field.blur();
    if (hotkeys.F9 !== F) fail.push('F9 was not bound: ' + field.value);
    if (document.getElementById('save-hotkeys')) fail.push('the Hotkeys window still has a Save button');
    /* saved by itself */
    await sleep(800);
    let stored: Record<string, string> | null = null;
    try { stored = JSON.parse(localStorage.getItem('ogarioHotkeys') || 'null') as Record<string, string> | null; } catch (e) { }
    if (!stored || stored.F9 !== F || stored.W === F) fail.push('F9 for feed was not saved by itself: ' + JSON.stringify(stored && { F9: stored.F9, W: stored.W }));
    /* storage full: the save says so, the key works */
    Storage.prototype.setItem = function (this: Storage, k: string, v: string): void {
      if (k === 'ogarioHotkeys') { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; }
      return setItem.call(this, k, v);
    };
    $('#toast-container').empty();
    field.focus();
    await send({ type: 'key', key: 'F8', code: 'F8', keyCode: 119 });
    for (let w2 = 0; w2 < 20 && field.value !== 'F8'; w2++) await sleep(50);
    field.blur();
    await sleep(800);
    Storage.prototype.setItem = setItem;
    const toast = String($('#toast-container').text() || '').slice(0, 120);
    info.toast = toast;
    if (errs.length) fail.push('saving with full storage threw: ' + errs[0]);
    if (!/storage/i.test(toast)) fail.push('saving with full storage said nothing');
    if (hotkeys.F8 !== F) fail.push('the unsaved key was dropped');
    /* storage works again: Close saves it and it loads again */
    info.click = await clickEl(document.getElementById('close-hotkeys')!);
    await sleep(700);
    stored = null;
    try { stored = JSON.parse(localStorage.getItem('ogarioHotkeys') || 'null') as Record<string, string> | null; } catch (e) { }
    if (!stored || stored.F8 !== F) fail.push('Close did not save F8 for feed: ' + JSON.stringify(stored && { F8: stored.F8, F9: stored.F9 }));
    if ($('#hotkeys').is(':visible')) fail.push('Close did not close the window');
    const live = JSON.stringify(hotkeys);
    hs.loadHotkeys(); /* what a reload does */
    if (hotkeys.F8 !== F || hs.keysText(F) !== 'F8') fail.push('after loading again feed has ' + JSON.stringify(hs.keysText(F)));
    info.sameAfterLoad = JSON.stringify(hotkeys) === live;
  } finally {
    Storage.prototype.setItem = setItem;
    window.removeEventListener('error', onErr);
    Object.keys(keep).forEach((k) => { if (keep[k] === null) localStorage.removeItem(k); else localStorage.setItem(k, keep[k]!); });
    if ($('#hotkeys').is(':visible')) { $('#close-hotkeys').trigger('click'); await sleep(700); }
    if (hs._lmSaveT != null) clearTimeout(hs._lmSaveT);
    hs._lmSaveT = null; hs._lmSaveFailed = false;
    Object.keys(keep).forEach((k) => { if (keep[k] === null) localStorage.removeItem(k); else localStorage.setItem(k, keep[k]!); });
    hotkeys = JSON.parse(hkBefore) as Record<string, string>;
    hs.refreshHotkeysMenu();
    if (JSON.stringify(hotkeys) !== hkBefore) fail.push('the keys were not put back');
    if (wasOpen) { $('.hotkeys-link').first().trigger('click'); await sleep(600); }
  }
  return { fail, info };
})()
