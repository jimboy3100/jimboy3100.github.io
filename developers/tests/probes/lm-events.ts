// window.LMEvents (user script hooks): on/off/once, listener isolation, frozen data.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  function need(name: string, ok: boolean): void { if (!ok) fail.push(name); }
  const E = window.LMEvents as unknown as LmEvents | undefined;
  need('LMEvents', !!E && typeof E.on === 'function' && typeof E.off === 'function' && typeof E.once === 'function' && !!E.api);
  if (!E) return { fail, info };
  const apiRec = E.api as unknown as Record<string, unknown>;
  (['getMass', 'getPosition', 'isPlaying', 'getServerType', 'sendChat', 'toast'] as const).forEach((f) => { need('api.' + f, typeof apiRec[f] === 'function'); });
  /* at start only the features on by default listen: Record replays (analytics.js, the game stats)
   * and Game over stats (deathrecap.js); nothing else */
  const S = (window.legendmod5 || {}) as Record<string, unknown>;
  const may: Record<string, number> = {};
  if (S.recordReplays !== false) ['spawn', 'massUpdate', 'split', 'leaderboard', 'death', 'serverChange'].forEach((n) => { may[n] = 1; });
  if (S.gameOverStats) ['spawn', 'death', 'serverChange'].forEach((n) => { may[n] = 1; });
  const extra = ['spawn', 'death', 'chat', 'serverChange', 'massUpdate', 'leaderboard', 'split'].filter((n) => E._has(n) && !may[n]);
  need('nobody else listens at start' + (extra.length ? ': ' + extra.join(', ') : ''), !extra.length);
  const name = '_probe' as const;
  const got: unknown[] = [];
  const ow = console.warn;
  let warns = 0;
  console.warn = () => { warns++; };
  const bad = (d: { v?: number }): void => { d.v = 99; throw new Error('probe'); };
  const good = (d: { v?: number }): void => { got.push(d.v); };
  E.on(name, bad); E.on(name, good);
  E.emit(name, { v: 1 }); E.emit(name, { v: 2 });
  console.warn = ow;
  need('a throwing listener does not stop the next one', got.join() === '1,2');
  need('a failing listener is logged once', warns === 1);
  E.off(name, bad); E.off(name, good);
  need('off', !E._has(name));
  let n = 0;
  E.once(name, () => { n++; }); E.emit(name, {}); E.emit(name, {});
  need('once', n === 1 && !E._has(name));
  need('getPosition shape', typeof E.api.getPosition().x === 'number');
  info.serverType = E.api.getServerType();
  /* the internal hooks (window._lmHooks) the feature owners follow instead of engine calls (DEP-D3b):
   * the profile tab (lm_extended_ui.js, at boot) and, once the shop loaded (skinsAndDeals.js, lazily),
   * its skin grid and deals tab */
  const H = window._lmHooks;
  need('_lmHooks: modules/profile follows profileDataChanged', !!H && H.has('profileDataChanged'));
  if (H && window._lmSkinEquipLoaded) need('_lmHooks: modules/shop follows shopSkinsChanged', H.has('shopSkinsChanged'));
  if (H && window._lmShopDealsGridLoaded) need('_lmHooks: modules/shop follows shopDealsChanged', H.has('shopDealsChanged'));
  info.shopLoaded = !!window._lmSkinEquipLoaded;
  /* the Expanding Land Teams board (ARCH-A14b): world/el-teams.js sends the teams on elTeamsBoard and
   * touches no page; app/app-hud.js lists them in the Leaderboard box (put back here) and places the
   * team pie (_lmPieX: the corner off Expanding Land Teams) */
  need('_lmHooks: app/app-hud follows elTeamsBoard', !!H && H.has('elTeamsBoard'));
  need('_lmPieX (app/app-hud.js) keeps the corner off Teams', typeof window._lmPieX === 'function' && window._lmPieX(500, 100) === 500);
  const app = window.application, lbPos = app && app.leaderboardPositionsHUD, lbData = app && app.leaderboardDataHUD;
  if (H && lbPos && lbData) {
    const keepPos = lbPos.innerHTML, keepData = lbData.innerHTML;
    H.emit('elTeamsBoard', [{ team: 1, share: 0.6, mine: true }, { team: 0, share: 0.4, mine: false }]);
    const shown = lbPos.innerHTML;
    app.displayLeaderboard(keepPos, keepData);
    need('elTeamsBoard: the Leaderboard box lists the teams, own team marked',
      /^<span class="me">1\. <i [^>]*color:#00df00[^>]*>●<\/i> 60%<\/span><span>2\. <i [^>]*color:#df0000[^>]*>●<\/i> 40%<\/span>$/.test(shown));
    info.elTeamsBoard = shown;
  }
  /* the page's side of the protobuf responses (EV-8): core/ui/match-results.js shows their toasts, dispatches
   * their DOM events and fills the profile tab's UID field; a uiDocEvent reaches document with its detail (null
   * phase: the Battle Royale banner hides, as on LM.connect) */
  need('_lmHooks: core/ui follows uiNotice, uiDocEvent and accountChanged', !!H && H.has('uiNotice') && H.has('uiDocEvent') && H.has('accountChanged'));
  if (H) {
    const seen: unknown[] = [];
    const onPhase = (e: Event): void => { seen.push(e instanceof CustomEvent ? e.detail : 'not a CustomEvent'); };
    document.addEventListener('battleRoyalePhaseUpdate', onPhase);
    H.emit('uiDocEvent', { name: 'battleRoyalePhaseUpdate', detail: null });
    document.removeEventListener('battleRoyalePhaseUpdate', onPhase);
    need('uiDocEvent: one CustomEvent on document with its detail', seen.length === 1 && seen[0] === null);
  }
  return { fail, info };
})()
