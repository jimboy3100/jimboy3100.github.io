// Skin asset resolver in the real page: ogario/skinresolver.js and its registry are loaded before the
// engine, VanillaSkinUrlMap comes from its one builder, and skins asked for under several spellings
// (other host names of this site, raw / encoded space, identical copies) load once: one request, one
// image under one key, one canvas (cacheSkin) and, with WebGL, one texture layer for all of them.
// The "8 ball" flag (a file name with a space) loads; it was asked as 8_ball.png (404) before.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const R = window.LMSkinResolver as unknown as { version: number; registryLoaded(): boolean; vanilla(name: string): string; key(url: string): string } | undefined;
  const A = window.application as unknown as typeof application & { _failedSkinURLs?: Record<string, unknown> };
  const D = window.drawRender as unknown as { gl?: unknown; uploadSkinTexture?: (k: string, c: HTMLCanvasElement) => void; glSkinMap?: Record<string, number | undefined>;
    _lmSkinGl?: (peek?: boolean) => unknown; glSkinArray?: unknown; _lmGlOff?: () => boolean } | undefined;
  if (!R || !(R.version >= 1)) return { fail: ['skin resolver not loaded'], info };
  if (!R.registryLoaded()) fail.push('skin registry not loaded');
  if (!A || typeof A.loadSkin !== 'function') return { fail: fail.concat(['application.loadSkin missing']), info };
  const map = window.VanillaSkinUrlMap;
  info.mapKeys = map ? Object.keys(map).length : 0;
  if (window.EquippableSkins && map) {
    if (map['%fungi_warlord'] !== R.vanilla('fungi_warlord.png')) fail.push('VanillaSkinUrlMap not built by the resolver: ' + map['%fungi_warlord']);
    if (Object.getPrototypeOf(map) !== null) fail.push('VanillaSkinUrlMap has a prototype');
  }
  const L = 'https://www.legendmod.ml/';
  const groups = [
    [L + 'agario/live/flags/8 ball.png', L + 'agario/live/flags/8%20ball.png', 'https://jimboy3100.github.io/agario/live/flags/8%20ball.png'],
    ['https://jimboy3100.github.io/lowresskins/1up-custom-skin.png', 'https://legendmod.ml/lowresskins/1up-custom-skin.png', L + 'lowresskins/1up-custom-skin.png']
  ];
  const keys = groups.map((g) => R.key(g[0]));
  groups.forEach((g, i) => { g.forEach((u) => { if (R.key(u) !== keys[i]) fail.push('different keys for one picture: ' + u); }); });
  const C = A.customSkinsCache as Record<string, (HTMLImageElement & HTMLCanvasElement) | undefined>;
  keys.forEach((k) => { delete C[k]; delete C[k + '_cached']; delete C[k + '_cached2']; if (A._failedSkinURLs) delete A._failedSkinURLs[k]; });
  const t0 = performance.now();
  groups.forEach((g) => { g.forEach((u) => { A.loadSkin(C as typeof A.customSkinsCache, u, false, true); }); });
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  for (let w = 0; w < 80 && !keys.every((k) => C[k] && C[k + '_cached']); w++) await sleep(100);
  info.loadMs = Math.round(performance.now() - t0);
  keys.forEach((k) => {
    const img = C[k], cv = C[k + '_cached'];
    if (!img || !(img.naturalWidth || img.width)) { fail.push('not loaded: ' + k); return; }
    if (!cv || !cv.width) { fail.push('no canvas (cacheSkin) for ' + k); return; }
    try {
      const d = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height).data;
      let lit = 0;
      for (let i = 3; i < d.length; i += 4 * 97) if (d[i] > 0) lit++;
      if (!lit) fail.push('canvas of ' + k + ' is empty');
    } catch (e) { fail.push('canvas of ' + k + ' unreadable (tainted?): ' + (e as Error).message); }
  });
  /* requests: each picture at most once (none when it came from the skin storage) */
  const ent = performance.getEntriesByType('resource').filter((e) => e.startTime >= t0 - 1 && /8%20ball|8_ball|1up-custom-skin/.test(e.name));
  const reqs = ent.map((e) => e.name.replace(/^https:\/\/[^/]+\//, ''));
  info.requests = reqs;
  if (ent.some((e) => /8_ball/.test(e.name))) fail.push('8 ball asked as 8_ball.png');
  const per: Record<string, number> = {};
  ent.forEach((e) => { const n = /8%20ball/.test(e.name) ? '8ball' : '1up'; per[n] = (per[n] || 0) + 1; });
  if ((per['8ball'] || 0) > 1 || (per['1up'] || 0) > 1) fail.push('a picture was requested more than once: ' + JSON.stringify(reqs));
  /* the aliases hold no copy of the image */
  groups.forEach((g, i) => { g.forEach((u) => { if (u !== keys[i] && Object.prototype.hasOwnProperty.call(C, u)) fail.push('second cache entry under ' + u); }); });
  /* WebGL: one texture layer for the picture, none for its other spellings. The skin array of the
   * GPU renderer that draws (PixiJS WebGL2's or the custom WebGL renderer's: _lmSkinGl); none while
   * WebGL acceleration is off (a Canvas2D page: the skin array is released, _lmGlSkinRelease) */
  const gpuSkins = !!(D && !(typeof D._lmGlOff === 'function' && D._lmGlOff()) && (typeof D._lmSkinGl === 'function' ? D._lmSkinGl(true) : D.gl) && D.glSkinArray);
  info.webgl = gpuSkins;
  if (D && gpuSkins && typeof D.uploadSkinTexture === 'function') {
    keys.forEach((k) => { const cv = C[k + '_cached']; if (cv) D.uploadSkinTexture!(k, cv); });
    for (let w2 = 0; w2 < 40 && !keys.every((k) => typeof (D.glSkinMap || {})[k] === 'number'); w2++) await sleep(100);
    info.layers = keys.map((k) => (D.glSkinMap || {})[k]);
    keys.forEach((k, i) => {
      if (typeof (D.glSkinMap || {})[k] !== 'number') fail.push('no WebGL layer for ' + k);
      groups[i].forEach((u) => { if (u !== k && D.glSkinMap && D.glSkinMap[u] !== undefined) fail.push('second WebGL layer for ' + u); });
    });
  }
  return { fail, info };
})()
