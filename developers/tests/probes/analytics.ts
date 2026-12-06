// Recorded games in the Replays window (ogario/modules/replaystudio.js): every game is recorded, no
// switch (no Record replays, Analytics or Match history switch, window, button, footer link or hotkey any more); the
// Match history, Dashboard, Heatmaps, Coach and Objectives tabs draw with sample data in that same window, which fits the
// screen. Restores localStorage after.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  function need(name: string, ok: boolean): void { if (!ok) fail.push(name); }
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  for (let w = 0; w < 50 && !window.LMAnalytics; w++) await sleep(100);
  const A = window.LMAnalytics;
  need('LMAnalytics loaded, a painter for the Replays window (no window of its own)', !!A && typeof A.paint === 'function' && !A.open);
  if (!A) return { fail, info };
  const S = (window.legendmod5 || {}) as Record<string, unknown>;
  need('no switch: no Record replays, Analytics or Match history setting', !('recordReplays' in S) && !('analytics' in S) && !('matchHistory' in S));
  need('recording listeners (every game is recorded)', LMEvents._has('massUpdate') && LMEvents._has('death'));
  need('no Analytics hotkey, profile button or footer links', !(typeof hotkeysCommand === 'object' && hotkeysCommand['hk-analytics']) &&
    !document.getElementById('lm-analytics-btn') && !document.getElementById('lm-analytics-link') && !document.getElementById('lm-mh-btn'));
  const keys = ['lmAnalyticsGames', 'lmAnalyticsTracks', 'lmAnalyticsGoals', 'lmMatchHistory'];
  const saved: Record<string, string | null> = {};
  const origConfirm = window.confirm;
  keys.forEach((k) => { saved[k] = localStorage.getItem(k); });
  const $id = (x: string): HTMLElement | null => document.getElementById(x);
  const openStudio = async (): Promise<void> => {
    if (window.lmReplayStudio) window.lmReplayStudio('open');
    for (let i = 0; i < 50 && !($id('lm-rs') && $id('lm-rs')!.style.display !== 'none'); i++) await sleep(100);
  };
  try {
    const now = Date.now(), games: Record<string, unknown>[] = [], tracks: Record<string, unknown>[] = [], C = A.core;
    let p = '';
    for (let i = 0; i < 40; i++) p += C.encodeCell(0.5 + 0.3 * Math.cos(i / 6), 0.5 + 0.3 * Math.sin(i / 6));
    for (let j = 0; j < 12; j++) {
      games.push({ v: 1, src: 'lm', t: now - (12 - j) * 86400000, ms: 120000 + j * 30000, peak: 800 + j * 150, end: 400 + j * 50, srv: 'probe.example', mode: 'FFA',
        map: 14142, bestPos: j % 3 ? 4 : 0, lastPos: j % 3 ? 7 : 0, first: 0, spl: 3, splBad: 1, splLoss: 0.2, cov: 12, edge: 0.2, n: 40, loss20: 0.3 });
      tracks.push({ v: 1, t: now - (12 - j) * 86400000, map: 14142, shape: 's', p, s: p.slice(0, 2), d: p.slice(-2) });
    }
    localStorage.setItem('lmAnalyticsGames', JSON.stringify({ v: 1, games }));
    localStorage.setItem('lmAnalyticsTracks', JSON.stringify({ v: 1, tracks }));
    localStorage.setItem('lmMatchHistory', JSON.stringify([{ t: now - 60000, mass: 1234, ms: 65000, server: 'probe.example', mode: 'FFA', killer: { nick: 'Probe killer', mass: 2000 } },
      { t: now - 30000, mass: 4321, ms: 125000, server: 'probe.example', mode: 'FFA', killer: { virus: true } }]));
    await openStudio();
    const W = $id('lm-rs');
    need('Replays window opens', !!W && W.style.display !== 'none');
    const gamesTab = $id('lm-rs-tab-games'), dashTab = $id('lm-rs-tab-dash'), heatTab = $id('lm-rs-tab-heat');
    need('Match history, Dashboard and Heatmaps tabs', !!gamesTab && !!dashTab && !!heatTab &&
      gamesTab.textContent === lmT('matchHistory'));
    if (dashTab) dashTab.click();
    need('Dashboard tiles in the Replays window (with the longest time alive)', document.querySelectorAll('#lm-rs-games #lm-analytics-tiles > div').length === 8);
    need('weekly chart', !!document.querySelector('#lm-rs-games #lm-analytics-weeks path'));
    if (W) {
      const r = W.getBoundingClientRect();
      info.rect = Math.round(r.width) + 'x' + Math.round(r.height) + ' in ' + innerWidth + 'x' + innerHeight;
      need('window fits the screen', r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1);
    }
    if (gamesTab) gamesTab.click();
    const rows = document.querySelectorAll('#lm-rs-games #lm-mh-view .lm-mh-row');
    need('Match history lists the games, newest first', rows.length === 2 && rows[0].children[1].textContent === (4321).toLocaleString() && (rows[1].children[3].textContent || '').indexOf('Probe killer') === 0);
    /* Expanding Land, logged in: the chosen "Account (server)" list stays chosen when the list is
     * drawn again (opened again, a language change); after a logout the list of this device */
    const lm = window.legendmod as unknown as Record<string, unknown> | undefined;
    const lwSaved = window._lwAuth;
    const elSaved = lm && lm.isLegendWorld;
    const sockOwn = !!lm && Object.prototype.hasOwnProperty.call(lm, 'isSocketOpen');
    const sockSaved = lm && lm.isSocketOpen;
    const elOwn = !!lm && Object.prototype.hasOwnProperty.call(lm, 'isLegendWorld');
    const smhSaved = window._lmServerMatchHistory;
    if (lm) {
      try {
        lm.isLegendWorld = true;
        lm.isSocketOpen = () => true;
        window._lwAuth = { ...lwSaved, state: 'logged_in' };
        /* asked just now: no request is sent (at most one per 2 s) */
        window._lmServerMatchHistory = { state: 'done', askedAt: Date.now(), games: [{ time: Math.floor(now / 1000) - 50, aliveSecs: 70, highestMass: 777, finalMass: 700, topPosition: 3, playersEaten: 2, virusesEaten: 1, killerNick: '', killerMass: 0, killerVirus: false, killerBot: false, killerKnown: false }] };
        if (gamesTab) gamesTab.click();
        const st = $id('lm-mh-tab-server');
        need('account tab on Expanding Land while logged in', !!st);
        if (st) st.click();
        need('account list shown', document.querySelectorAll('#lm-mh-view .lm-mh-srow').length === 1);
        if (gamesTab) gamesTab.click();
        const mhClear = $id('lm-mh-clear');
        need('account list stays chosen when drawn again', document.querySelectorAll('#lm-mh-view .lm-mh-srow').length === 1 && !!mhClear && mhClear.style.display === 'none');
        if (window.lmReplayStudio) window.lmReplayStudio('close');
        await openStudio();
        need('account list stays chosen when opened again', document.querySelectorAll('#lm-mh-view .lm-mh-srow').length === 1);
        /* logout: the previous account's list goes */
        window._lwAuth = { ...lwSaved, state: 'logged_out' };
        window._lmServerMatchHistory = null;
        if (window._lmMatchHistoryRefreshOpen) window._lmMatchHistoryRefreshOpen();
        need('after a logout the open list shows this device, not the account list', !$id('lm-mh-tab-server') && document.querySelectorAll('#lm-mh-view .lm-mh-srow').length === 0 &&
          document.querySelectorAll('#lm-mh-view .lm-mh-row').length === 2);
      } finally {
        if (elOwn) lm.isLegendWorld = elSaved; else delete lm.isLegendWorld;
        if (sockOwn) lm.isSocketOpen = sockSaved; else delete lm.isSocketOpen;
        if (lwSaved === undefined) Reflect.deleteProperty(window, '_lwAuth'); else window._lwAuth = lwSaved;
        if (smhSaved !== undefined) window._lmServerMatchHistory = smhSaved; else Reflect.deleteProperty(window, '_lmServerMatchHistory');
      }
    }
    window.confirm = () => true;
    const clearBtn = $id('lm-mh-clear');
    if (clearBtn) clearBtn.click();
    window.confirm = origConfirm;
    need('Clear empties the list', document.querySelectorAll('#lm-mh-view .lm-mh-row').length === 0 && !localStorage.getItem('lmMatchHistory'));
    if (heatTab) heatTab.click();
    const cv = $id('lm-analytics-heat') as HTMLCanvasElement | null;
    need('heatmap canvas in the Replays window', !!cv && cv.width > 0 && !!cv.closest && !!cv.closest('#lm-rs'));
    const dl = document.querySelector('#lm-rs [data-layer="death"]') as HTMLElement | null;
    if (dl) dl.click();
    need('deaths layer', !!$id('lm-analytics-heat'));
    /* the Coach and the objectives are views of the same window */
    localStorage.removeItem('lmAnalyticsGoals');
    const coachTab = $id('lm-rs-tab-coach'), goalsTab = $id('lm-rs-tab-goals');
    if (coachTab) coachTab.click();
    need('coach report', !!document.querySelector('#lm-rs-games #lm-analytics-overall') && document.querySelectorAll('#lm-rs-games #lm-analytics-tips li').length >= 2 &&
      document.querySelectorAll('#lm-rs-games [data-part]').length === 5);
    if (goalsTab) goalsTab.click();
    need('daily objectives', document.querySelectorAll('#lm-rs-games #lm-analytics-daily .lm-analytics-goal').length === 3);
    const goalTarget = $id('lm-analytics-goal-target') as HTMLInputElement | null;
    const goalAdd = $id('lm-analytics-goal-add');
    if (goalTarget) goalTarget.value = '1500';
    if (goalAdd) goalAdd.click();
    need('custom objective added', document.querySelectorAll('#lm-rs-games #lm-analytics-custom .lm-analytics-goal').length === 1);
    need('no window of its own', !$id('lm-analytics'));
  } catch (e) {
    fail.push('threw: ' + e);
  } finally {
    try { if (window.lmReplayStudio) window.lmReplayStudio('close'); } catch (e) { }
    window.confirm = origConfirm;
    keys.forEach((k) => { if (saved[k] === null) localStorage.removeItem(k); else localStorage.setItem(k, saved[k]!); });
  }
  return { fail, info };
})()
