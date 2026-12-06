// Spectator director: off until used; the panel opens, fits the screen, every tab renders,
// a bookmark is added, the auto camera and the broadcast HUD toggle on and off without errors,
// and the close button closes it.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  for (let w = 0; w < 30 && !window.LMDirector; w++) await sleep(200);
  const D = window.LMDirector;
  if (!D || typeof D.open !== 'function') return { fail: ['LMDirector not loaded (ogario/modules/director.js)'] };
  if (D.enabled !== false) fail.push('director enabled before it was used');
  if (document.getElementById('lm-dir-panel') || document.getElementById('lm-dir-bc')) fail.push('director UI built before it was used');
  let savedMarks: string | null = null, savedCfg: string | null = null, savedWatch: string | null = null;
  try { savedMarks = localStorage.getItem('lm-director-bookmarks'); savedCfg = localStorage.getItem('lm-director'); savedWatch = localStorage.getItem('lm-director-watch'); } catch (e) { }
  try {
    D.open();
    await sleep(200);
    const panel = document.getElementById('lm-dir-panel');
    if (!panel || panel.style.display === 'none') fail.push('panel did not open');
    else {
      const pr = panel.getBoundingClientRect();
      info.panel = [Math.round(pr.left), Math.round(pr.top), Math.round(pr.width), Math.round(pr.height)];
      info.viewport = [innerWidth, innerHeight];
      if (pr.left < 0 || pr.top < 0 || pr.right > innerWidth + 1 || pr.bottom > innerHeight + 1) fail.push('panel does not fit the screen');
      ['#lm-notif-bell'].forEach((sel) => {
        const el = document.querySelector(sel);
        if (!el || !el.getBoundingClientRect().width) return;
        const r = el.getBoundingClientRect();
        if (r.left < pr.right && r.right > pr.left && r.top < pr.bottom && r.bottom > pr.top) fail.push('panel covers ' + sel);
      });
      if (!D.enabled) fail.push('opening the panel did not enable the director');
      const tabs = panel.querySelectorAll('.lmd-tabs button') as NodeListOf<HTMLButtonElement>;
      if (tabs.length !== 5) fail.push(tabs.length + ' tabs');
      for (let i = 0; i < tabs.length; i++) { tabs[i].click(); await sleep(60); }

      /* bookmarks tab: save the current view (falls back to a fixed point when there is no camera yet) */
      (panel.querySelector('.lmd-tabs button[data-tab="marks"]') as HTMLButtonElement).click();
      await sleep(60);
      const before = D.bookmarks().length;
      const name = panel.querySelector('[data-sec="marks"] input[type="text"]') as HTMLInputElement | null;
      if (name) name.value = 'probe';
      const saveBtn = document.getElementById('lm-dir-mark-save');
      if (saveBtn) saveBtn.click();
      await sleep(100);
      if (D.bookmarks().length === before) {
        info.markFallback = true;
        if (D.addBookmark({ name: 'probe', x: 100, y: -200, zoom: 1 }) < 0) fail.push('bookmark not added');
      }
      if (D.addBookmark({ name: 'bad', x: 'x', y: 0 }) !== -1) fail.push('invalid bookmark accepted');
      await sleep(600);
      const rows = panel.querySelectorAll('[data-sec="marks"] li:not(.lmd-note)').length;
      if (rows !== D.bookmarks().length) fail.push('bookmark list shows ' + rows + ' of ' + D.bookmarks().length);

      /* auto camera on / off (not spectating here: it only reports why it waits) */
      (panel.querySelector('.lmd-tabs button[data-tab="camera"]') as HTMLButtonElement).click();
      await sleep(60);
      const auto = document.getElementById('lm-dir-auto') as HTMLElement;
      auto.click();
      await sleep(300);
      if (!D.isAuto()) fail.push('auto camera did not turn on');
      info.status = D.status();
      auto.click();
      await sleep(100);
      if (D.isAuto()) fail.push('auto camera did not turn off');

      /* broadcast HUD on / off: nothing of the player UI is hidden unless ticked */
      D.setBroadcast(true);
      await sleep(400);
      if (/lm-dir-hide-/.test(document.body.className)) fail.push('broadcast HUD hid something nobody ticked');
      D.setBroadcast(false);

      /* settings: a slider, a checkbox, a "hide" box and the easing select write the config through the
       * panel's input / change events, and setting them back gives the config the probe found */
      const fire = (el: HTMLElement, type: string): void => { el.dispatchEvent(new Event(type, { bubbles: true })); };
      const slider = panel.querySelector<HTMLInputElement>('input[data-cfg="followMs"]');
      const box = panel.querySelector<HTMLInputElement>('input[data-cfg="bcName"]');
      const hideBox = panel.querySelector<HTMLInputElement>('input[data-hide="bell"]');
      const easing = panel.querySelector<HTMLSelectElement>('select[data-cfg="easing"]');
      if (!slider || !box || !hideBox || !easing) fail.push('settings controls missing');
      else {
        const c0 = D.config();
        const set = (ms: number, name: boolean, bell: boolean, ease: string): void => {
          slider.value = String(ms); fire(slider, 'input'); fire(slider, 'change');
          box.checked = name; fire(box, 'change');
          hideBox.checked = bell; fire(hideBox, 'change');
          easing.value = ease; fire(easing, 'change');
        };
        const ms = c0.followMs === 500 ? 750 : 500, ease = c0.easing === 'cubic' ? 'sine' : 'cubic';
        set(ms, !c0.bcName, !c0.hide.bell, ease);
        const c1 = D.config();
        if (c1.followMs !== ms || c1.bcName !== !c0.bcName || c1.hide.bell !== !c0.hide.bell || c1.easing !== ease) fail.push('settings controls did not write the config: ' + JSON.stringify(c1));
        set(c0.followMs, c0.bcName, c0.hide.bell, c0.easing);
        if (JSON.stringify(D.config()) !== JSON.stringify(c0)) fail.push('settings controls did not set the config back');
      }

      /* Enter in the watchlist's nick field adds the nick */
      const nickIn = panel.querySelector<HTMLInputElement>('[data-sec="watch"] input[type="text"]');
      if (!nickIn) fail.push('watchlist nick field missing');
      else if (D.watchlist().indexOf('lmprobe') < 0) {
        nickIn.value = 'lmprobe';
        nickIn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        if (D.watchlist().indexOf('lmprobe') < 0) fail.push('Enter in the nick field did not add the nick');
        D.removeWatch('lmprobe');
      }

      /* touch close */
      const x = panel.querySelector('.lmd-close') as HTMLElement;
      const xr = x.getBoundingClientRect();
      if (xr.width < 28 || xr.height < 28) fail.push('close button too small for touch');
      x.click();
      await sleep(100);
      if (panel.style.display !== 'none') fail.push('close button did not close the panel');
    }
  } finally {
    try { D.disable(); D.close(); } catch (e) { fail.push('disable threw ' + e); }
    const restore = (k: string, v: string | null): void => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } };
    restore('lm-director-bookmarks', savedMarks); restore('lm-director', savedCfg); restore('lm-director-watch', savedWatch);
  }
  if (D.enabled) fail.push('turn off left the director on');
  return { fail, info };
})()
