// Phone run, gear panel options (off by default): a Quick respawn button runs the Quick respawn
// hotkey's command (application.quickResp) when Settings > Quick respawn is on and says how to turn it
// on otherwise. It is a phone control the control editor can move. The custom macro buttons M1-M3
// are removed (no option, no buttons, no editor entries).
// The commands are counted, not run; the phone preferences and the setting are put back.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  if (!(matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches)) return { skip: 'not the phone run' };
  for (let w0 = 0; w0 < 60 && !window._lmMobileHost; w0++) await sleep(250);
  const H = window._lmMobileHost as unknown as { controls(): Record<string, HTMLElement | null>; reloadPrefs?: () => void } | undefined;
  const app = window.application, s = window.legendmod5;
  const cbR = document.getElementById('lm-respbtn') as HTMLInputElement | null;
  if (!H || !app || !s) return { fail: ['phone controls, application or settings missing'] };
  if (!cbR) return { fail: ['no Quick respawn button option in the gear panel'] };
  if (document.getElementById('lm-macrobtn') || 'm1' in H.controls()) fail.push('the removed custom macro buttons are still there');
  if (H.controls().respawn) fail.push('the Quick respawn button is shown with its option off');
  let keepPrefs: string | null = null;
  try { keepPrefs = localStorage.getItem('lm-mobile-prefs'); } catch (e) { }
  const appRec = app as unknown as { quickResp?: () => void };
  const sRec = s as unknown as { quickResp?: boolean };
  const keep = { quickResp: appRec.quickResp, info: toastr.info as (...args: unknown[]) => unknown, setting: sRec.quickResp };
  const ov = document.getElementById('overlays'), menuWas = !!(ov && ov.getClientRects().length);
  let calls: string[] = [];
  const set = (cb: HTMLInputElement, on: boolean): void => { cb.checked = on; cb.dispatchEvent(new Event('change', { bubbles: true })); };
  const tap = (el: HTMLElement): void => {
    const r = el.getBoundingClientRect(), t = new Touch({ identifier: 91, target: el, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
    el.dispatchEvent(new TouchEvent('touchstart', { touches: [t], targetTouches: [t], changedTouches: [t], bubbles: true, cancelable: true }));
    el.dispatchEvent(new TouchEvent('touchend', { touches: [], targetTouches: [], changedTouches: [t], bubbles: true, cancelable: true }));
  };
  try {
    appRec.quickResp = () => { calls.push('respawn'); };
    toastr.info = function (this: unknown, ...args: unknown[]): unknown { calls.push('hint'); return keep.info.apply(this, args); };
    set(cbR, true);
    const c = H.controls();
    if (!c.respawn) return { fail: fail.concat(['Quick respawn button missing with its option on']), info };
    app.hideMenu!();
    await sleep(300);
    sRec.quickResp = false;
    tap(c.respawn);
    info.off = calls.join(',');
    if (calls.indexOf('respawn') >= 0 || calls.indexOf('hint') < 0) fail.push('Quick respawn off: the button gave ' + info.off + ' (want only the hint)');
    calls = [];
    sRec.quickResp = true;
    await sleep(1050); /* the button's 1 s guard against a double respawn */
    tap(c.respawn);
    info.on = calls.join(',');
    if (calls.join(',') !== 'respawn') fail.push('Quick respawn on: the button gave ' + info.on);
    const E = window.LMMobileEditor as unknown as LmProbeMobileEditorApi | undefined;
    if (E && E.CONTROLS) {
      if (!E.CONTROLS.some((x) => x.id === 'respawn')) fail.push('control editor cannot move respawn');
      if (E.CONTROLS.some((x) => /^m[1-3]$/.test(x.id))) fail.push('control editor still lists the removed macro buttons');
    }
  } finally {
    if (keep.quickResp === undefined) delete appRec.quickResp; else appRec.quickResp = keep.quickResp;
    toastr.info = keep.info;
    if (keep.setting === undefined) delete sRec.quickResp; else sRec.quickResp = keep.setting;
    try { if (keepPrefs === null) localStorage.removeItem('lm-mobile-prefs'); else localStorage.setItem('lm-mobile-prefs', keepPrefs); } catch (e) { }
    if (H.reloadPrefs) H.reloadPrefs();
    if (menuWas) app.showMenu!(); else app.hideMenu!();
  }
  return { fail, info };
})()
