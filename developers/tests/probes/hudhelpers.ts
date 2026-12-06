// HUD helpers: module loaded, options off by default and in the menu; the
// removed cell panel has no switch and makes nothing even when an old value sets it; with the options
// on, one simulated game runs the movement arrow, the merge timing (merge sound), the relative mass and
// the edge arrows (their canvas) without throwing; the removed merge countdown in seconds has no switch.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  for (let w = 0; w < 30 && !window.LMHudHelpers; w++) await sleep(200);
  const H = window.LMHudHelpers as unknown as {
    frame(r: unknown, ctx?: CanvasRenderingContext2D | null, lm?: unknown): void;
    massText(mass: number, cell: { isPlayerCell: boolean }): string;
  } | undefined;
  if (!H) return { fail: ['LMHudHelpers not loaded'] };
  const S = window.legendmod5 as unknown as Record<string, unknown>;
  const D = LM_SETTINGS_DEFAULTS as unknown as Record<string, unknown>;
  const keys = ['hudMoveDir', 'hudMergeSound', 'hudRelativeMass', 'hudEdgeTeammates', 'hudEdgeThreats'];
  const gone = ['hudMergeCountdown', 'hudCellPanel'];
  keys.forEach((k) => {
    if (D[k] !== false) fail.push(k + ' default is not false');
    if (!document.getElementById(k)) fail.push(k + ' has no switch in the menu');
  });
  gone.forEach((k) => {
    if (k in D || document.getElementById(k)) fail.push('removed ' + k + ' is still a setting or in the menu');
  });
  /* Mass format is one choice (exact / 12.3k / auto); "Short mass" is its 12.3k, no second switch */
  if (LM_SETTINGS_DEFAULTS.massFormat !== 2 || LM_SETTINGS_DEFAULTS.shortMass !== true) fail.push('massFormat default is not 12.3k (2, Short mass)');
  const mfSel = document.getElementById('massFormat') as HTMLSelectElement | null;
  if (!mfSel || mfSel.tagName !== 'SELECT' || Array.prototype.map.call(mfSel.options, (o: HTMLOptionElement) => o.value).join() !== '1,2,3') fail.push('massFormat is not one dropdown 1/2/3');
  if (document.getElementById('shortMass') || document.getElementById('massFormat-slider')) fail.push('Short mass switch or Mass format slider still in the menu');
  const saved: Record<string, unknown> = {};
  keys.concat(gone, ['massFormat']).forEach((k) => { saved[k] = S[k]; });
  const R = window.drawRender;
  const cv = document.createElement('canvas');
  cv.width = 300; cv.height = 200;
  const ctx = cv.getContext('2d');
  /* the game's own frames (not playing here) must not run in between the simulated ones */
  const realFrame = H.frame;
  let rnd: Record<string, unknown> | null = null;
  H.frame = function (r: unknown): void { if (r === rnd) return realFrame.apply(H, arguments as unknown as [unknown, CanvasRenderingContext2D | null | undefined, unknown]); };
  try {
    /* the removed ones set too, as an old script or save might */
    keys.concat(gone).forEach((k) => { S[k] = true; });
    S.massFormat = 3;
    interface FakeCell { id: number; x: number; y: number; targetX: number; targetY: number; size: number; targetSize: number; nick: string; isPlayerCell: boolean; isInView(): boolean }
    const mk = (id: number, x: number, y: number, size: number, own: boolean): FakeCell => ({
      id, x, y, targetX: x, targetY: y, size, targetSize: size, nick: own ? 'me' : 'enemy', isPlayerCell: own, isInView: () => true
    });
    const own = [mk(1, 0, 0, 120, true)];
    const big = mk(9, 300, 0, 400, false);
    const fake = { play: true, integrity: true, isLegendWorld: false, playerCells: own, playerCellsMulti: [], cells: [own[0], big], mapOffsetX: 0, mapOffsetY: 0 };
    rnd = { scale: 1, camX: 0, camY: 0, canvasWidth: window.innerWidth, canvasHeight: window.innerHeight, dpr: 1, canvas: R && R.canvas, _renderLayerZ: R && R._renderLayerZ,
      getLegendWorldAttachedRenderPoint: (x: number, y: number, o: { x: number; y: number }) => { o.x = x; o.y = y; return o; } };
    const t0 = performance.now();
    for (let f = 0; f < 40; f++) {
      own[0].x += 8;
      if (f === 10) { own[0].size = own[0].targetSize = 85; own.push(mk(2, own[0].x + 100, 0, 85, true)); }
      /* the accepted world update of the fake player: the merge timing state (mergetimer.js) */
      if (window.MergeTimerController) window.MergeTimerController.onWorldCommit(fake as unknown as LmConnection, own as unknown as LmCell[]);
      if (f === 25) { big.x = 1e5; fake.cells.length = 1; } /* the big cell leaves */
      H.frame(rnd, ctx, fake);
      await sleep(20);
    }
    info.frameMs = Math.round(performance.now() - t0);
    if (!(window.MergeTimerController && (window.MergeTimerController.remaining(own[0] as unknown as LmCell) || 0) > 0)) fail.push('merge timing not armed after a split');
    if (H.massText(700, { isPlayerCell: false }) === '700') fail.push('relative mass not applied');
    if (!document.getElementById('lm-hh-edge')) fail.push('edge arrows canvas not made');
    if (document.getElementById('lm-hh-cells')) fail.push('cell panel still made');
  } catch (e) {
    const err = e as Error | null;
    fail.push('run: ' + String((err && err.stack) || e).split('\n').slice(0, 3).join(' | '));
  } finally {
    Object.keys(saved).forEach((k) => { if (saved[k] === undefined) delete S[k]; else S[k] = saved[k]; });
    H.frame = realFrame;
  }
  return { fail, info };
})()
