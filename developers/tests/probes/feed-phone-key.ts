// Phone run: macro feed held on the Feed button and on the keyboard (E) at once, with real E key
// presses: letting E go keeps feeding while the Feed button is still held, and letting the button go
// then stops it; the other way round too. Up to 3.702 letting E go stopped the feed the Feed button
// still held (the button was not one of the holders the game asks). app.feed is counted, not run.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  const frames = (n: number): Promise<void> => new Promise((res) => { (function f() { if (n-- <= 0) res(); else requestAnimationFrame(f); })(); });
  if (!(matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches)) return { skip: 'not the phone run' };
  if (typeof window.__lmInput !== 'function') return { fail: ['the harness has no real input (window.__lmInput)'] };
  for (let w0 = 0; w0 < 60 && !window._lmMobileHost; w0++) await sleep(250);
  const H = window._lmMobileHost as unknown as { controls(): Record<string, HTMLElement | null> } | undefined;
  const app = window.application;
  if (!H || !app || typeof app.macroFeed !== 'function' || typeof hotkeys !== 'object') return { fail: ['phone controls, application.macroFeed or hotkeys missing'] };
  if (hotkeys.E !== 'hk-macroFeed') return { skip: 'E is not macro feed: ' + hotkeys.E };
  const bFeed = H.controls().feed!;
  const send = (q: Record<string, unknown>): Promise<boolean> => new Promise((res) => {
    const id = 'fk' + Date.now() + Math.random();
    q.id = id;
    const t = setTimeout(() => { res(false); }, 15000);
    window.__lmInputDone = (i: string) => { if (i === id) { clearTimeout(t); res(true); } };
    window.__lmInput!(JSON.stringify(q));
  });
  const key = (type: string): Promise<boolean> => send({ type, key: 'e', code: 'KeyE', keyCode: 69 });
  const touch = (type: string): void => {
    const r = bFeed.getBoundingClientRect();
    const t = new Touch({ identifier: 91, target: bFeed, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
    const on = type === 'touchend' ? [] : [t];
    bFeed.dispatchEvent(new TouchEvent(type, { touches: on, targetTouches: on, changedTouches: [t], bubbles: true, cancelable: true }));
  };
  const origFeed = app.feed;
  let feeds = 0;
  const ov = document.getElementById('overlays'), menuWas = !!(ov && ov.getClientRects().length);
  const appRec = app as unknown as Record<string, unknown>;
  try {
    /* true: the feed was sent (a held feed ends when the feed is refused: its player is gone) */
    app.feed = (): boolean => { feeds++; return true; };
    app.hideMenu!();
    await sleep(400);
    if (document.activeElement && (document.activeElement as HTMLElement).blur) (document.activeElement as HTMLElement).blur();
    /* the Feed button first, then E pressed and let go while the button holds */
    touch('touchstart');
    await frames(2);
    info.buttonOn = !!appRec.macroFeedActive;
    if (!appRec.macroFeedActive) fail.push('the Feed button did not start macro feed');
    await key('keydown');
    await sleep(60);
    await key('keyup');
    await sleep(60);
    await frames(2);
    info.afterKeyUp = !!appRec.macroFeedActive;
    if (!appRec.macroFeedActive) fail.push('letting E go stopped the feed the Feed button still holds');
    touch('touchend');
    await frames(2);
    info.buttonOff = !!appRec.macroFeedActive;
    if (appRec.macroFeedActive) fail.push('letting the Feed button go did not stop macro feed');
    /* E first, then the Feed button pressed and let go while E holds */
    await key('keydown');
    await sleep(60);
    touch('touchstart');
    await frames(2);
    touch('touchend');
    await frames(2);
    info.keyStillHeld = !!appRec.macroFeedActive;
    if (!appRec.macroFeedActive) fail.push('letting the Feed button go stopped the feed E still holds');
    await key('keyup');
    await sleep(60);
    info.keyOff = !!appRec.macroFeedActive;
    if (appRec.macroFeedActive) fail.push('letting E go at the end did not stop macro feed');
    info.feeds = feeds;
  } catch (e) { fail.push('feed: ' + e); }
  try { touch('touchend'); } catch (e) { }
  try { app.macroFeed!(false); } catch (e) { }
  app.feed = origFeed;
  if (typeof keyBlind === 'object') keyBlind.E = false;
  if (menuWas && app.showMenu) app.showMenu();
  return { fail, info };
})()
