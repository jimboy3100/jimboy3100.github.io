// Phone run, gear panel: Joystick size and Joystick opacity change the drawn joystick (a thumb on the game:
// its ring, its knob and how far the knob travels) and at 100 % it is exactly as before (120 px ring,
// 55 px travel, fully opaque). Up to 3.698 the joystick had a fixed size and opacity. The phone
// preferences are put back.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  if (!(matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches)) return { skip: 'not the phone run' };
  for (let w0 = 0; w0 < 60 && !window._lmMobileHost; w0++) await sleep(250);
  const H = window._lmMobileHost as unknown as { reloadPrefs?: () => void } | undefined;
  const app = window.application, canvas = document.getElementById('canvas');
  const size = document.getElementById('lm-jss') as HTMLInputElement | null, opac = document.getElementById('lm-jso') as HTMLInputElement | null;
  const jo = document.querySelector('.lm-jo') as HTMLElement | null, ji = document.querySelector('.lm-ji') as HTMLElement | null;
  if (!H || !app || !canvas || !jo || !ji) return { fail: ['phone controls or joystick missing'] };
  if (!size || !opac) return { fail: ['no Joystick size / Joystick opacity sliders in the gear panel'] };
  if (document.getElementById('lm-dz')) fail.push('the removed Dead zone slider is back in the gear panel (the dead zone is always 8 px)');
  let keepPrefs: string | null = null;
  try { keepPrefs = localStorage.getItem('lm-mobile-prefs'); } catch (e) { }
  const ov = document.getElementById('overlays'), menuWas = !!(ov && ov.getClientRects().length);
  const touch = (type: string, id: number, x: number, y: number): void => {
    const t = new Touch({ identifier: id, target: canvas, clientX: x, clientY: y });
    const on = type === 'touchend' ? [] : [t];
    canvas.dispatchEvent(new TouchEvent(type, { touches: on, targetTouches: on, changedTouches: [t], bubbles: true, cancelable: true }));
  };
  const slide = (el: HTMLInputElement, v: number): void => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const c = (el: HTMLElement): { x: number; y: number; w: number } => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; };
  const measure = (id: number): { ring: number; knob: number; travel: number; opacity: string } => {
    const x = innerWidth * 0.25, y = innerHeight * 0.55;
    touch('touchstart', id, x, y);
    touch('touchmove', id, x + 200, y);
    const a = c(jo), b = c(ji), m = { ring: Math.round(a.w), knob: Math.round(b.w), travel: Math.round(Math.hypot(b.x - a.x, b.y - a.y)), opacity: getComputedStyle(jo).opacity };
    touch('touchend', id, x + 200, y);
    return m;
  };
  try {
    app.hideMenu!();
    await sleep(300);
    slide(size, 100); slide(opac, 100);
    const normal = measure(81);
    info.normal = normal;
    if (normal.ring !== 120 || normal.knob !== 50 || normal.travel !== 55 || normal.opacity !== '1') fail.push('at 100 % the joystick is not as before: ' + JSON.stringify(normal));
    slide(size, 150); slide(opac, 50);
    const big = measure(82);
    info.big = big;
    if (big.ring !== 180 || big.knob !== 75) fail.push('Joystick size 150 %: ring ' + big.ring + ' / knob ' + big.knob + ' px (want 180 / 75)');
    if (Math.abs(big.travel - 82.5) > 1) fail.push('Joystick size 150 %: the knob travels ' + big.travel + ' px (want 82.5)');
    if (big.opacity !== '0.5') fail.push('Joystick opacity 50 %: drawn at ' + big.opacity);
    const st = JSON.parse(localStorage.getItem('lm-mobile-prefs') || '{}') as { jsSize?: number; jsOpacity?: number };
    if (st.jsSize !== 1.5 || st.jsOpacity !== 0.5) fail.push('not saved: ' + JSON.stringify({ jsSize: st.jsSize, jsOpacity: st.jsOpacity }));
    /* stored preferences read again (a settings import): the panel shows them, the value labels and the curve select too */
    localStorage.setItem('lm-mobile-prefs', JSON.stringify(Object.assign(st, { jsSize: 0.8, jsResponseCurve: 'aggressive' })));
    if (H.reloadPrefs) H.reloadPrefs();
    const lbl = document.getElementById('lm-jss-v'), jrc = document.getElementById('lm-jrc');
    const shown = { slider: size.value, label: lbl && lbl.textContent, curve: jrc instanceof HTMLSelectElement ? jrc.value : null };
    if (shown.slider !== '80' || shown.label !== '80%' || shown.curve !== 'aggressive') fail.push('the gear panel does not show the stored preferences read again: ' + JSON.stringify(shown));
  } finally {
    try { if (keepPrefs === null) localStorage.removeItem('lm-mobile-prefs'); else localStorage.setItem('lm-mobile-prefs', keepPrefs); } catch (e) { }
    if (H.reloadPrefs) H.reloadPrefs();
    if (menuWas) app.showMenu!();
  }
  return { fail, info };
})()
