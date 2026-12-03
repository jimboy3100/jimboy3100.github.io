// The quick HUD buttons of the main menu work as tabs: the quick menu (ogicon-menu) and the
// Battle Royale HUD (its button shows on agar.io Battle Royale only); the bots button (trophy)
// is hidden on every server and its panel stays closed. Real clicks on the real buttons
// (A = quick menu, B = Battle Royale) in the order A, A, B, A, B, B: after each click at most one
// HUD is shown, the saved flags equal what is shown, and only the open HUD's button has the ring.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  function need(name: string, ok: boolean): void { if (!ok) fail.push(name); }
  const app = window.application;
  need('application', !!app && typeof app.toggleQuickPanel === 'function');
  if (fail.length) return { fail, info };
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  const shown = (id: string): boolean => { const el = document.getElementById(id); return !!el && el.style.display !== 'none' && getComputedStyle(el).display !== 'none'; };
  const ring = (sel: string): boolean => { const el = document.querySelector(sel); return !!el && el.classList.contains('lm-quick-on'); };
  const trophy = document.querySelector('.quick.quick-bots.ogicon-trophy');
  const brBtn = document.querySelector('.quick.quick-br');
  need('bots button hidden on every server', !!trophy && getComputedStyle(trophy).display === 'none');
  info.server = window.legendmod && window.legendmod.ws ? (window.legendmod.integrity ? 'agar.io' : 'other') : 'none';
  info.mode = window.legendmod && window.legendmod.gameMode;
  const inBR = !!(window.legendmod && window.legendmod.integrity && window.legendmod.ws && window.legendmod.gameMode === ':battleroyale');
  need('Battle Royale button only on agar.io Battle Royale', !!brBtn && (getComputedStyle(brBtn).display !== 'none') === inBR);
  const saved = { menu: defaultmapsettings.showQuickMenu, bots: defaultmapsettings.showQuickBots, br: app._lmQuickBR };
  /* a server or mode switch during the clicks would close the Battle Royale HUD off Battle Royale: paused for the click test */
  const realSync = app.syncQuickPanels;
  app.syncQuickPanels = () => { };
  app.setQuickPanel(null);
  const state = () => ({
    menu: shown('quick-menu'), bots: shown('quick-bots'), br: shown('quick-br'),
    fMenu: !!defaultmapsettings.showQuickMenu, fBots: !!defaultmapsettings.showQuickBots, fBR: !!app._lmQuickBR,
    rMenu: ring('.quick.quick-menu'), rBots: ring('.quick.quick-bots'), rBR: ring('.quick.quick-br')
  });
  const expect: { A: Array<string | null> } = { A: ['menu', null, 'br', 'menu', 'br', null] };
  const seq = ['A', 'A', 'B', 'A', 'B', 'B'], got: string[] = [];
  for (let i = 0; i < seq.length; i++) {
    $(seq[i] === 'A' ? '.quick.quick-menu' : '.quick.quick-br').trigger('click');
    await sleep(30);
    const s = state(), want = expect.A[i];
    got.push(seq[i] + ':' + (s.menu ? 'menu' : s.br ? 'br' : s.bots ? 'bots' : '-'));
    need(seq[i] + ' #' + (i + 1) + ' shows ' + (want || 'none'), s.menu === (want === 'menu') && s.br === (want === 'br') && !s.bots);
    need(seq[i] + ' #' + (i + 1) + ' flags equal visibility', s.fMenu === s.menu && s.fBots === s.bots && s.fBR === s.br);
    need(seq[i] + ' #' + (i + 1) + ' ring only on the open HUD', s.rMenu === s.menu && s.rBR === s.br && !s.rBots);
  }
  info.seq = got.join(' ');
  // a fast double click: no animation left, the state is the toggled-twice one at once
  $('.quick.quick-menu').trigger('click'); $('.quick.quick-menu').trigger('click');
  const q = document.getElementById('quick-menu');
  need('double click: closed again at once, no fade queued', !shown('quick-menu') && !$(q).is(':animated') && !defaultmapsettings.showQuickMenu);
  // the bots panel cannot open while its button is hidden: a script or import sets the flag, then setShowQuickBots (no sync follows)
  app.syncQuickPanels = realSync;
  defaultmapsettings.showQuickBots = true; app.setShowQuickBots();
  need('bots panel closed and its flag off while its button is hidden', !shown('quick-bots') && !defaultmapsettings.showQuickBots);
  // back to the state before the probe
  app.setQuickPanel(saved.br ? 'br' : saved.menu ? 'menu' : null);
  return { fail, info };
})()
