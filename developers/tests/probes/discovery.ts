// Discover features: does not open by itself on a first visit, opens,
// fits the screen, shows the feature cards with NEW badges (no server tab: the What works on this
// server table is removed), a switch flips the real option and back, and the close button (touch
// size) closes it and marks the cards seen.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  for (let w = 0; w < 30 && !window.LMDiscovery; w++) await sleep(200);
  let L = window.LMDiscovery;
  if (!L || typeof L.open !== 'function') return { fail: ['LMDiscovery not loaded (ogario/modules/discovery.js)'] };
  if (document.getElementById('lm-dc')) fail.push('opened by itself on a first visit');
  let saved: string | null = null;
  try { saved = localStorage.getItem('lmDiscover'); } catch (e) { }
  const dms = (window.legendmod5 || window.defaultmapsettings || {}) as Record<string, unknown>;
  const before = dms.hudMoveDir;
  try {
    L.open();
    /* the file is loaded the first time the guide opens (feature-loaders.js) */
    for (let w = 0; w < 30 && !document.getElementById('lm-dc'); w++) await sleep(200);
    await sleep(150);
    L = window.LMDiscovery!;
    const root = document.getElementById('lm-dc');
    const panel = root && root.querySelector('.lm-dc-panel');
    if (!root || !panel) { fail.push('window did not open'); return { fail, info }; }
    const pr = panel.getBoundingClientRect();
    info.panel = [Math.round(pr.left), Math.round(pr.top), Math.round(pr.width), Math.round(pr.height)];
    info.viewport = [innerWidth, innerHeight];
    if (pr.left < 0 || pr.top < 0 || pr.right > innerWidth + 1 || pr.bottom > innerHeight + 1) fail.push('window does not fit the screen');
    const cards = root.querySelectorAll('.lm-dc-card');
    info.cards = cards.length;
    if (cards.length < 12) fail.push(cards.length + ' cards');
    if (!root.querySelector('.lm-dc-card .lm-new-badge')) fail.push('no NEW badges on a first open');
    info.open = root.querySelectorAll('.lm-dc-btn[data-act="open"]').length;
    if ((info.open as number) < 8) fail.push('only ' + info.open + ' Open buttons');
    const chip = root.querySelector('.lm-dc-chip[data-opt="hudMoveDir"]') as HTMLButtonElement | null;
    if (!chip) fail.push('no hudMoveDir switch');
    else if (chip.disabled) fail.push('hudMoveDir switch disabled (option checkbox not found)');
    else {
      chip.click();
      await sleep(100);
      const cb = document.getElementById('hudMoveDir') as HTMLInputElement | null;
      if (!cb || cb.checked === !!before) fail.push('switch did not flip the checkbox');
      if (dms.hudMoveDir === before) fail.push('switch did not change the setting');
      if (chip.classList.contains('on') !== !before) fail.push('switch does not show its state');
      chip.click();
      await sleep(100);
      if (dms.hudMoveDir !== before) fail.push('switch did not turn it back');
    }

    if (root.querySelector('.lm-dc-tab, .lm-dc-caps, #lm-dc-type')) fail.push('the removed server tab is back');

    const x = root.querySelector('.lm-dc-x') as HTMLElement;
    const xr = x.getBoundingClientRect();
    if (xr.width < 28 || xr.height < 28) fail.push('close button too small for touch');
    x.click();
    await sleep(80);
    if (document.getElementById('lm-dc')) fail.push('close button did not close');
    const st = L.core.parseStore(localStorage.getItem('lmDiscover'));
    if (!st.seen.length) fail.push('cards not marked seen on close');
    L.open();
    await sleep(80);
    if (document.querySelector('#lm-dc .lm-dc-card .lm-new-badge')) fail.push('NEW badges still shown after the cards were seen');
    L.close();
  } finally {
    try { if (L && L.isOpen()) L.close(); } catch (e) { }
    try { if (saved == null) localStorage.removeItem('lmDiscover'); else localStorage.setItem('lmDiscover', saved); } catch (e) { }
  }
  return { fail, info };
})()
