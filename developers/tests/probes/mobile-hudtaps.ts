// Phone run: the minimap, the compact leaderboard and the left-row buttons that do nothing in the menu
// (wave, ping, zoom) take no taps while the main menu is open, and take them again once it is
// hidden. Up to 3.702 they kept inline pointer-events:auto!important and lay over skin slots and
// World Spectate on a 640x360 phone (SMOKE_VIEWPORT=640x360). The phone preferences are put back.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  if (!(matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches)) return { skip: 'not the phone run' };
  for (let w0 = 0; w0 < 60 && !window._lmMobileHost; w0++) await sleep(250);
  const H = window._lmMobileHost as unknown as { controls(): Record<string, HTMLElement | null>; reloadPrefs?: () => void } | undefined;
  const app = window.application;
  const mm = document.getElementById('minimap-hud'), lb = document.getElementById('leaderboard-hud') as (HTMLElement & { _lmExpanded?: boolean }) | null;
  if (!H || !app || !mm || !lb) return { fail: ['phone controls missing'] };
  let keepPrefs: string | null = null;
  try { keepPrefs = localStorage.getItem('lm-mobile-prefs'); } catch (e) { }
  const ov = document.getElementById('overlays')!, menuWas = !!(ov && ov.getClientRects().length);
  const set = (id: string, on: boolean): void => { const cb = document.getElementById(id) as HTMLInputElement | null; if (cb && cb.checked !== on) { cb.checked = on; cb.dispatchEvent(new Event('change', { bubbles: true })); } };
  const pe = (el: HTMLElement | null): string => el ? getComputedStyle(el).pointerEvents : 'missing';
  try {
    ['lm-lbc', 'lm-pingbtn', 'lm-zoombtn'].forEach((id) => { set(id, true); });
    await sleep(100);
    const c = H.controls();
    const act = ['wave', 'ping', 'zoomIn', 'zoomOut', 'chat', 'autoplay', 'pause'];
    app.showMenu!();
    for (let w1 = 0; w1 < 20 && !document.body.classList.contains('lm-menu'); w1++) await sleep(100);
    await sleep(100);
    info.menu = { minimap: pe(mm), leaderboard: pe(lb) };
    if (pe(mm) !== 'none') fail.push('menu open: the minimap takes taps (' + pe(mm) + ')');
    if (pe(lb) !== 'none') fail.push('menu open: the compact leaderboard takes taps (' + pe(lb) + ')');
    act.forEach((k) => { if (c[k] && pe(c[k]) !== 'none') fail.push('menu open: ' + k + ' takes taps'); });
    ['menu', 'gear'].forEach((k) => { if (c[k] && pe(c[k]) === 'none') fail.push('menu open: ' + k + ' takes no taps'); });
    /* nothing of the phone HUD is the topmost element over a skin slot */
    const hits: string[] = [];
    document.querySelectorAll('[id^="profile-"]').forEach((s) => {
      const r = s.getBoundingClientRect();
      if (r.width < 4 || r.height < 4 || r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) return;
      const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (t && (mm.contains(t) || lb.contains(t))) hits.push(s.id);
    });
    if (hits.length) fail.push('menu open: the minimap or leaderboard is over ' + hits.join(','));
    /* a two-finger pinch on the open menu changes the HUD scale of the game HUD too (--lm-hud-scale)
     * and saves it; up to 3.702 only the menu followed and nothing saved it */
    let keepTheme: string | null = null;
    try { keepTheme = localStorage.getItem('ogarioThemeSettings'); } catch (e) { }
    const hs0 = defaultSettings.hudScale as number;
    try {
      const tch = (id: number, x: number): Touch => new Touch({ identifier: id, target: ov, clientX: x, clientY: 200 });
      const fire = (type: string, a: number, b: number): void => { const l = [tch(1, a), tch(2, b)]; ov.dispatchEvent(new TouchEvent(type, { touches: l, targetTouches: l, changedTouches: l, bubbles: true, cancelable: true })); };
      fire('touchstart', 300, 400);
      for (let px = 1; px <= 10; px++) fire('touchmove', 300 + px * 5, 400 - px * 5);
      ov.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [tch(1, 350), tch(2, 350)], bubbles: true }));
      const cssHs = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--lm-hud-scale'));
      info.pinch = { from: hs0, to: defaultSettings.hudScale, shown: window.lmHudScale && window.lmHudScale(), css: cssHs };
      if (!((defaultSettings.hudScale as number) < hs0)) fail.push('menu pinch did not change hudScale');
      else if (!(Math.abs(cssHs - window.lmHudScale!()) < 0.005)) fail.push('menu pinch: the game HUD scale is ' + cssHs + ', the shown scale ' + window.lmHudScale!());
      await sleep(800);
      let saved: { hudScale?: number } | null = null;
      try { saved = JSON.parse(localStorage.getItem('ogarioThemeSettings') || 'null') as { hudScale?: number } | null; } catch (e) { }
      if (!saved || Math.abs((saved.hudScale || 0) - (defaultSettings.hudScale as number)) > 1e-9) fail.push('menu pinch: the HUD scale was not saved (' + (saved && saved.hudScale) + ')');
    } finally {
      defaultSettings.hudScale = hs0;
      if (typeof ogario === 'object' && ogario) ogario.hudScale = hs0;
      if (typeof Settings === 'object' && Settings && typeof (Settings as unknown as { setHudScale?: () => void }).setHudScale === 'function') {
        (Settings as unknown as { setHudScale: () => void }).setHudScale();
      }
      try { if (keepTheme === null) localStorage.removeItem('ogarioThemeSettings'); else localStorage.setItem('ogarioThemeSettings', keepTheme); } catch (e) { }
    }
    app.hideMenu!();
    for (let w2 = 0; w2 < 20 && document.body.classList.contains('lm-menu'); w2++) await sleep(100);
    await sleep(100);
    info.game = { minimap: pe(mm), leaderboard: pe(lb) };
    if (pe(mm) !== 'auto') fail.push('menu hidden: the minimap takes no taps (' + pe(mm) + ')');
    if (pe(lb) !== 'auto') fail.push('menu hidden: the compact leaderboard takes no taps (' + pe(lb) + ')');
    act.forEach((k) => { if (c[k] && pe(c[k]) === 'none') fail.push('menu hidden: ' + k + ' takes no taps'); });
    /* a tap enlarges the minimap: Split, Feed, 4x and 16x move off it within a moment (up to 3.702
     * only on the 5 s poll), and back once a second tap shrinks it */
    interface EdgeRect { l: number; t: number; r: number; b: number }
    const R = (el: HTMLElement): EdgeRect => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const hit = (a: EdgeRect, b: EdgeRect): boolean => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
    const btns = ['split', 'feed', 'x4', 'x16'].filter((k) => c[k] && c[k]!.getClientRects().length);
    const at0 = btns.map((k) => R(c[k]!));
    mm.dispatchEvent(new Event('touchstart'));
    await sleep(700);
    info.bigMinimap = [R(mm).l, R(mm).t, R(mm).r, R(mm).b].map(Math.round);
    btns.forEach((k) => { if (hit(R(c[k]!), R(mm))) fail.push('enlarged minimap covers ' + k); });
    mm.dispatchEvent(new Event('touchstart'));
    await sleep(700);
    btns.forEach((k, i) => { const r = R(c[k]!); if (Math.abs(r.l - at0[i].l) > 1 || Math.abs(r.t - at0[i].t) > 1) fail.push(k + ' not back in place after the minimap shrank: ' + [r.l, r.t].map(Math.round) + ' (was ' + [at0[i].l, at0[i].t].map(Math.round) + ')'); });
    /* compact leaderboard: a tap on a player's mass / sector entry only targets (its click); a tap
     * elsewhere on the leaderboard changes the rows. Up to 3.702 the entry did both. */
    let span = lb.querySelector('.lb-data'), own: HTMLElement | null = null;
    if (!span) { own = span = document.createElement('span'); span.className = 'lb-data'; lb.appendChild(span); }
    const ex0 = lb._lmExpanded;
    span.dispatchEvent(new Event('touchstart', { bubbles: true }));
    if (lb._lmExpanded !== ex0) fail.push('compact leaderboard: a tap on a mass entry changed the rows (' + ex0 + ' -> ' + lb._lmExpanded + ')');
    lb.dispatchEvent(new Event('touchstart', { bubbles: true }));
    if (lb._lmExpanded === ex0) fail.push('compact leaderboard: a tap on it no longer changes the rows');
    while (lb._lmExpanded !== ex0) lb.dispatchEvent(new Event('touchstart', { bubbles: true }));
    if (own) own.remove();
    /* #105: mobile Export/Import & Hotkeys modals stay within the viewport, idempotent across resize calls */
    const expImp = document.getElementById('exp-imp'), expBtn = document.getElementById('export-settings-btn');
    const expMenu = document.getElementById('exp-imp-menu'), expSet = document.getElementById('exp-imp-settings');
    const fitExp = (window as unknown as { ogarhusettingsImportExportMobile?: () => void }).ogarhusettingsImportExportMobile;
    if (expImp && expBtn && expMenu && expSet && fitExp) {
      const wasExp = expImp.style.display;
      expImp.style.display = 'block';
      fitExp();
      const w1 = R(expImp).r - R(expImp).l;
      fitExp();
      const eb = R(expImp), bm = R(expMenu), es = R(expSet), btnR = R(expBtn);
      expImp.style.display = wasExp;
      info.expImp = { w1: Math.round(w1), w2: Math.round(eb.r - eb.l), btnW: Math.round(btnR.r - btnR.l) };
      if (Math.abs((eb.r - eb.l) - w1) > 1) fail.push('#exp-imp shrank across repeated mobile fit calls: ' + Math.round(w1) + ' -> ' + Math.round(eb.r - eb.l));
      if (eb.l < -1 || eb.r > innerWidth + 1 || eb.t < -1 || eb.b > innerHeight + 1) fail.push('#exp-imp clipped by viewport');
      if (btnR.r > eb.r + 1) fail.push('#export-settings-btn overflows #exp-imp (' + Math.round(btnR.r) + ' > ' + Math.round(eb.r) + ')');
      if (bm.b > es.t + 1) fail.push('#exp-imp-menu overlaps #exp-imp-settings');
    }
    const hk = document.getElementById('hotkeys'), hkCfg = document.getElementById('hotkeys-cfg');
    if (hk && hkCfg) {
      const wasHk = hk.style.display;
      hk.style.display = 'block';
      const hb = R(hk), hc = R(hkCfg);
      hk.style.display = wasHk;
      if (hb.l < -1 || hb.r > innerWidth + 1 || hb.t < -1 || hb.b > innerHeight + 1) fail.push('#hotkeys clipped by viewport');
      if (hc.b - hc.t < 100) fail.push('#hotkeys-cfg crushed on mobile (' + Math.round(hc.b - hc.t) + 'px)');
    }
  } finally {
    try { if (keepPrefs === null) localStorage.removeItem('lm-mobile-prefs'); else localStorage.setItem('lm-mobile-prefs', keepPrefs); } catch (e) { }
    if (H.reloadPrefs) H.reloadPrefs();
    if (menuWas) app.showMenu!(); else app.hideMenu!();
  }
  return { fail, info };
})()
