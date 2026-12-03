// Phone run: a ping button placed in the control editor stays in its place when the Ping button option
// is turned off and on again; up to 3.702 it came back in the left row until the next 5 s layout poll
// (the ping option was the only optional button that did not reapply the layout). Everything is put back.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  if (!window.LM_IS_MOBILE) return { skip: 'not the phone run' };
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  for (let w0 = 0; w0 < 60 && !window._lmMobileHost; w0++) await sleep(250);
  const H = window._lmMobileHost as unknown as { controls(): Record<string, HTMLElement | null>; reloadPrefs?: () => void } | undefined;
  const app = window.application;
  if (!H || !app) return { fail: ['phone controls missing'] };
  const KEY = 'lm-mobile-layouts';
  let stored: string | null = null, keepPrefs: string | null = null;
  try { stored = localStorage.getItem(KEY); keepPrefs = localStorage.getItem('lm-mobile-prefs'); } catch (e) { }
  const ov = document.getElementById('overlays'), menuWas = !!(ov && ov.getClientRects().length);
  const cb = document.getElementById('lm-pingbtn') as HTMLInputElement | null;
  const set = (on: boolean): void => { if (cb && cb.checked !== on) { cb.checked = on; cb.dispatchEvent(new Event('change', { bubbles: true })); } };
  const where = (): string => {
    const b = H.controls().ping;
    const p = b && b.parentNode as HTMLElement | null;
    return !b ? 'none' : p && p.classList && p.classList.contains('lm-ed-slot') ? 'slot' : p ? (p.id || p.className) : 'detached';
  };
  try {
    if (!cb) return { fail: ['no Ping button option'] };
    app.hideMenu!();
    localStorage.setItem(KEY, JSON.stringify({ v: 1, current: { landscape: { controls: { ping: { cx: 0.5, cy: 0.3, s: 1 } } }, portrait: { controls: { ping: { cx: 0.5, cy: 0.3, s: 1 } } } } }));
    const ed = window.LMMobileEditor as unknown as LmProbeMobileEditorApi | undefined;
    if (ed && ed.reload) ed.reload();
    set(true);
    /* the editor is loaded and applies the saved layout (open + cancel) */
    const ob = document.getElementById('lm-ed-open');
    if (!ob) return { fail: ['no Edit controls button'] };
    ob.click();
    for (let t0 = Date.now(); !document.getElementById('lm-ed') && Date.now() - t0 < 8000;) await sleep(100);
    let cancel: HTMLButtonElement | null = null;
    document.querySelectorAll('#lm-ed-bar button').forEach((b) => { if (b.getAttribute('data-i18n') === 'misc.editor.cancel') cancel = b as HTMLButtonElement; });
    if (!cancel) return { fail: ['editor or its Cancel button missing'] };
    (cancel as HTMLButtonElement).click();
    await sleep(300);
    info.before = where();
    if (info.before !== 'slot') return { fail: ['the placed ping button is not in its slot after the editor: ' + info.before], info };
    set(false);
    await sleep(50);
    set(true);
    await sleep(300);
    info.after = where();
    if (info.after !== 'slot') fail.push('after the Ping button option off and on the ping button is in ' + info.after + ', not in its placed slot');
  } finally {
    try {
      if (stored === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, stored);
      if (keepPrefs === null) localStorage.removeItem('lm-mobile-prefs'); else localStorage.setItem('lm-mobile-prefs', keepPrefs);
    } catch (e) { }
    if (H.reloadPrefs) H.reloadPrefs();
    const ed = window.LMMobileEditor as unknown as LmProbeMobileEditorApi | undefined;
    if (ed && ed.reload) { try { ed.reload(); } catch (e) { } }
    if (menuWas) app.showMenu!();
  }
  return { fail, info };
})()
