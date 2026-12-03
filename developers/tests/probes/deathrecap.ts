// Death recap (ogario/modules/deathrecap.js): off by default with no listeners; the recap panel fits the
// screen (915x412 phone too) and stays off the card; the kill feed and the mass-loss alert are removed (no setting, switch or line); state restored.
// The Game Over card is one switch (gameOverStats): with it on, the card shows who ate you, the mass graph
// and the recap without a switch per part (massGraph / showKiller / deathRecap are gone).
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  function need(name: string, ok: boolean): void { if (!ok) fail.push(name); }
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  for (let i = 0; i < 40 && !window.LMDeathRecap; i++) await sleep(250);
  const D = window.LMDeathRecap as unknown as { sync(): void; _test: LmProbeDeathRecapTest } | undefined;
  const s = window.legendmod5;
  const lm = window.legendmod as unknown as Record<string, unknown> | undefined;
  need('module loaded', !!D);
  if (!D || !s || !lm) return { fail, info };
  /* on by default since the owner's shipped defaults; the probe turns it off to check the idle state */
  const keep0 = s.gameOverStats;
  need('option on by default (shipped defaults)', LM_SETTINGS_DEFAULTS.gameOverStats === true);
  s.gameOverStats = false; D.sync();
  need('no switch per card part', ['massGraph', 'showKiller', 'deathRecap'].every((k) => !document.getElementById(k) && !(k in LM_SETTINGS_DEFAULTS)));
  need('no mass-loss alert (removed): no setting, switch or slider', ['massLossAlert', 'massLossPct'].every((k) => !(k in s) && !(k in LM_SETTINGS_DEFAULTS) && !document.getElementById(k)) && !document.getElementById('massLossPct-slider'));
  /* (only its own flag: the gamepad vibration and Dying Light listen to death / spawn too) */
  need('nothing runs while off', window._lmDROn === false);
  need('menu switch', !!document.getElementById('gameOverStats'));
  need('no kill feed setting or switch', !('killFeed' in s) && !('killFeed' in LM_SETTINGS_DEFAULTS) && !document.getElementById('killFeed'));
  const keepK = lm._lmKiller;
  const keepH = window.application && application._lmMassHist;
  const inBox = (r: DOMRect): boolean => r.width > 0 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
  const overlap = (a: DOMRect, b: DOMRect): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const u = { finalMass: 9000, highestMass: 24500, topPosition: 2, finalPosition: 5, timeTotal: 95, timeInLeaderboard: 60, massConsumed: 30000, foodEaten: 100, playersEaten: 3, normalCellsEaten: 5, virusesEaten: 1 };
  try {
    s.gameOverStats = true; D.sync();
    need('on: listeners and flag', window._lmDROn === true && LMEvents._has('death'));
    const T = D._test, t0 = Date.now() - 25000;
    T.reset();
    for (let t = t0; t <= t0 + 25000; t += 250) T.sample(t, t < t0 + 18000 ? 24500 : 9000, t < t0 + 13000 ? 4 : 8, 'Probe<b>X</b>');
    T.event('split', t0 + 13000);
    T.event('eaten', t0 + 18000, 15500, 'Probe<b>X</b>');
    T.event('loss', t0 + 18000, 15500, null, 24500);
    T.event('eaten', t0 + 25000, 9000, 'Probe<b>X</b>');
    lm._lmKiller = { at: Date.now(), nick: 'Probe<b>X</b>', mass: 24500 };
    if (window.application) application._lmMassHist = [1000, 5000, 24500, 9000];
    (lm.showSessionStats as (stats: typeof u) => void)(u);
    await sleep(500);
    const modal = document.getElementById('lm-gameover-modal'), panel = document.getElementById('lm-go-recap');
    need('recap panel on the card', !!modal && !!panel);
    need('card shows who ate you', !!modal && (modal.textContent || '').indexOf(lmT('eatenBy')) !== -1 && (modal.textContent || '').indexOf('Probe<b>X</b>') !== -1);
    need('card shows the mass graph', !!document.getElementById('lm-go-graph'));
    if (panel && modal) {
      const rows = panel.querySelectorAll('div'), txt = panel.textContent || '';
      info.recap = txt.slice(0, 160);
      need('3-6 steps', rows.length >= 4 && rows.length <= 7);
      need('nick shown as text, not HTML', txt.indexOf('Probe<b>X</b>') !== -1 && !panel.querySelector('b'));
      const pr = panel.getBoundingClientRect(), mr = modal.getBoundingClientRect();
      info.recapRect = [Math.round(pr.left), Math.round(pr.top), Math.round(pr.right), Math.round(pr.bottom)];
      info.cardRect = [Math.round(mr.left), Math.round(mr.top), Math.round(mr.right), Math.round(mr.bottom)];
      need('recap on screen', inBox(pr));
      need('card on screen', inBox(mr));
      /* seen, not cut off by a scrolling box around it */
      const hit = document.elementFromPoint((pr.left + pr.right) / 2, pr.top + Math.min(20, pr.height / 2));
      need('recap visible (not clipped)', !!hit && panel.contains(hit));
      const card = modal.querySelector('.lm-go-card');
      if (card && panel.parentNode === modal) need('recap beside the card, not over it', !overlap(card.getBoundingClientRect(), panel.getBoundingClientRect()));
      info.wide = panel.parentNode === modal;
    }
    need('no kill feed line after the death', !document.getElementById('lm-killfeed') && typeof T.feed === 'undefined');
  } finally {
    const m = document.getElementById('lm-gameover-modal');
    if (m && m.parentNode) m.parentNode.removeChild(m);
    if (lm._gameOverDismissTimer) { clearTimeout(lm._gameOverDismissTimer as number); lm._gameOverDismissTimer = null; }
    s.gameOverStats = false;
    lm._lmKiller = keepK;
    if (window.application) { if (keepH === undefined) delete application._lmMassHist; else application._lmMassHist = keepH; }
    D._test.reset(); D.sync();
  }
  need('off again: nothing listens', window._lmDROn === false && !document.getElementById('lm-killfeed'));
  s.gameOverStats = keep0; D.sync();
  return { fail, info };
})()
