// Phone run: with every optional left-row button on (quick chat 1-4, multibox, ping, zoom +/-, free
// spectate, quick respawn) every phone control is on the screen and the left row stays off Split / Feed, 4x / 16x and
// the minimap (it wraps upward). Up to 3.698 the row ran under Feed on a 915x412 phone and past the right
// edge of a 640x360 one (SMOKE_VIEWPORT=640x360). The usual row (options off) keeps one row.
// The phone preferences are put back.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  if (!(matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches)) return { skip: 'not the phone run' };
  for (let w0 = 0; w0 < 60 && !window._lmMobileHost; w0++) await sleep(250);
  const H = window._lmMobileHost as unknown as {
    root: { left: HTMLElement };
    controls(): Record<string, HTMLElement | null>;
    reposition(): void;
    reloadPrefs?: () => void;
  } | undefined;
  const app = window.application, drawer = document.getElementById('lm-drawer')!;
  if (!H || !app || !drawer) return { fail: ['phone controls missing'] };
  const IDS = ['lm-qcmd', 'lm-pingbtn', 'lm-zoombtn', 'lm-freespec', 'lm-respbtn'];
  let keepPrefs: string | null = null;
  try { keepPrefs = localStorage.getItem('lm-mobile-prefs'); } catch (e) { }
  const ov = document.getElementById('overlays'), menuWas = !!(ov && ov.getClientRects().length);
  const set = (on: boolean): void => {
    IDS.forEach((id) => { const cb = document.getElementById(id) as HTMLInputElement | null; if (cb && cb.checked !== on) { cb.checked = on; cb.dispatchEvent(new Event('change', { bubbles: true })); } });
  };
  interface Box { l: number; t: number; r: number; b: number; w: number; h: number }
  const R = (el: HTMLElement): Box => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const hit = (a: Box, b: Box): boolean => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
  async function checkGearLayout(tag: string): Promise<void> {
    const p = document.getElementById('lm-sp');
    const g = H!.controls().gear;
    if (!p || !g) { fail.push(tag + ': gear/panel missing'); return; }
    const tap = (el: Element): boolean => el.dispatchEvent(new Event('touchstart', {
      bubbles: true, cancelable: true
    }));
    if (p.classList.contains('on')) tap(g);
    H!.reposition();
    await sleep(100);
    const controls = Object.entries(H!.controls()).filter(
      (kv): kv is [string, HTMLElement] => !!kv[1] && !!kv[1].getClientRects().length && R(kv[1]).w >= 1
    );
    const before = controls.map(([key, el]): [string, HTMLElement, Box] => [key, el, R(el)]);
    const check = (phase: string): void => {
      for (const [key, el, old] of before) {
        const now = R(el);
        for (const k of ['l', 't', 'w', 'h'] as const) {
          if (Math.abs(now[k] - old[k]) > 1)
            fail.push(tag + ': ' + key + ' moved at ' + phase + '/' + k);
        }
      }
    };
    try {
      tap(g);
      await sleep(100);
      if (!p.classList.contains('on')) {
        fail.push(tag + ': settings did not open');
        return;
      }
      check('open');
      if (drawer.contains(p) || H!.root.left.contains(p))
        fail.push(tag + ': settings remains in control group');
      const rect = R(p);
      if (rect.l < -1 || rect.t < -1 ||
        rect.r > innerWidth + 1 || rect.b > innerHeight + 1)
        fail.push(tag + ': settings clipped by viewport');
      if (p.scrollWidth > p.clientWidth + 1)
        fail.push(tag + ': horizontal overflow');
      if (Math.round(rect.w) < 200 || Math.round(rect.w) > 240)
        fail.push(tag + ': panel scaled unexpectedly (' + Math.round(rect.w) + 'px)');

      const last = p.querySelector('#lm-ed-open') as HTMLElement | null;
      if (!last) fail.push(tag + ': final settings control missing');
      else {
        p.scrollTop = p.scrollHeight;
        await sleep(50);
        const end = R(last), box = R(p);
        if (end.b > box.b + 1 || end.t < box.t - 1)
          fail.push(tag + ': last settings control unreachable');
        tap(last); // touchstart only; do not invoke the editor click
        if (!p.classList.contains('on'))
          fail.push(tag + ': touch inside dismissed settings');
      }
      check('scroll');
      tap(document.body); // outside touch; does not drive canvas gameplay
      if (p.classList.contains('on'))
        fail.push(tag + ': outside tap did not dismiss settings');
      check('closed');
    } finally {
      if (p.classList.contains('on')) {
        const close = p.querySelector('#lm-sp-close') as HTMLElement | null;
        if (close && !close.hidden) close.click();
        else tap(g);
      }
      p.scrollTop = 0;
    }
  }
  info.screen = [innerWidth, innerHeight];
  try {
    app.hideMenu!();
    set(false);
    H.reposition();
    await sleep(100);
    const usualRow = Math.round(R(drawer).h);
    info.usualRow = usualRow;
    if (document.getElementById('lm-mbvis') || document.getElementById('lm-mbmode') || document.querySelector('#lm-sp #lm-mb-manage'))
      fail.push('obsolete multibox settings controls still present');
    const mbBtn = H.controls().multibox;
    if (!mbBtn || mbBtn.hidden || !mbBtn.getClientRects().length)
      fail.push('single-player multibox activation button hidden by default');
    /* (a portrait phone has no room for one row: it wraps there too, under the rotate overlay) */
    if (usualRow > 50 && innerWidth > innerHeight) fail.push('the usual left row (options off) is ' + usualRow + ' px high (more than one row)');
    await checkGearLayout('usual');
    set(true);
    H.reposition();
    await sleep(200);
    const c = H.controls(), mine: Array<[string, Box]> = [], others: Array<[string, Box]> = [];
    for (const k in c) {
      const el = c[k];
      if (!el || !el.getClientRects().length) continue;
      const r = R(el);
      if (r.w < 1) continue;
      if (r.l < -0.5 || r.t < -0.5 || r.r > innerWidth + 0.5 || r.b > innerHeight + 0.5) fail.push(k + ' off screen: ' + [r.l, r.t, r.r, r.b].map(Math.round).join(','));
      if (drawer.contains(el)) mine.push([k, r]); else if (k !== 'menu') others.push([k, r]);
    }
    const mm = document.getElementById('minimap-hud');
    if (mm && mm.getClientRects().length) others.push(['minimap', R(mm)]);
    mine.forEach((a) => { others.forEach((b) => { if (hit(a[1], b[1])) fail.push('left-row ' + a[0] + ' overlaps ' + b[0]); }); });
    info.rowWithOptions = [R(drawer).l, R(drawer).t, R(drawer).r, R(drawer).b].map(Math.round);
    await checkGearLayout('optional');
    /* Button size (gear panel) scales the left group too, and the row still ends before Feed and the
     * minimap at 50 % and 150 %. Up to 3.702 the left group stayed at 100 % (a stylesheet
     * transform:none!important beat it) while the row's room was divided by the size, so at 50 %
     * it ran under Feed and the minimap. */
    const bs = document.getElementById('lm-bs') as HTMLInputElement | null, rootL = document.getElementById('lm-mc-l');
    if (bs && rootL) {
      for (let si = 0; si < 2; si++) {
        const pct = si ? 150 : 50;
        bs.value = String(pct);
        bs.dispatchEvent(new Event('input', { bubbles: true }));
        bs.dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(200);
        const tf = getComputedStyle(rootL).transform, m = /^matrix\(([-\d.e]+)/.exec(tf || '');
        info['leftTransform' + pct] = tf;
        if (!m || Math.abs(parseFloat(m[1]) - pct / 100) > 0.01) fail.push('Button size ' + pct + ' %: the left group is drawn at ' + tf);
        const c2 = H.controls(), mm2 = document.getElementById('minimap-hud'), oth2: Array<[string, Box]> = [];
        for (const k2 in c2) {
          const el2 = c2[k2];
          if (el2 && el2.getClientRects().length && !drawer.contains(el2) && k2 !== 'menu' && R(el2).w >= 1) oth2.push([k2, R(el2)]);
        }
        if (mm2 && mm2.getClientRects().length) oth2.push(['minimap', R(mm2)]);
        for (const k3 in c2) {
          const el3 = c2[k3];
          if (!el3 || !drawer.contains(el3) || !el3.getClientRects().length) continue;
          const r3 = R(el3);
          if (r3.w < 1) continue;
          if (r3.r > innerWidth + 0.5 || r3.t < -0.5) fail.push('Button size ' + pct + ' %: ' + k3 + ' off screen');
          oth2.forEach((b) => { if (hit(r3, b[1])) fail.push('Button size ' + pct + ' %: left-row ' + k3 + ' overlaps ' + b[0]); });
        }
        await checkGearLayout('scale-' + pct);
      }
    }
  } finally {
    try { if (keepPrefs === null) localStorage.removeItem('lm-mobile-prefs'); else localStorage.setItem('lm-mobile-prefs', keepPrefs); } catch (e) { }
    if (H.reloadPrefs) H.reloadPrefs();
    if (menuWas) app.showMenu!();
  }
  return { fail, info };
})()
