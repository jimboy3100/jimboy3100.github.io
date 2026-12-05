// Skin canvases are made from animation frames (not in the load callback) and WebGL mass text uses
// one texture per cell; the text cache counts its bytes. Test entries are removed afterwards.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  function need(name: string, ok: boolean): void { if (!ok) fail.push(name); }
  interface MassEntry { w: number; h: number; txt: string; tex: WebGLTexture; bytes?: number }
  interface RenderTextExt {
    gl?: WebGL2RenderingContext | WebGLRenderingContext | null;
    glTextProgram?: unknown;
    _lmTextBytes?: number;
    _lmTextBudget?: number;
    _lmMassBytes: number;
    _lmMassSpent?: number;
    _lmMassBusy?: boolean;
    _lmMassForced?: number;
    _lmMassTex?: Map<object, MassEntry>;
    glTextCache: Map<string, { bytes?: number }>;
    _lmMassTexture(cell: object, txt: string, font: string, fill: string, stroke: string, pad: number): MassEntry | null;
    _lmTextRelease?(me: MassEntry): void;
  }
  interface AppTextExt {
    customSkinsCache: Record<string, HTMLImageElement | HTMLCanvasElement | undefined>;
    _pendingSkinLoads?: Set<string>;
    _lmSkinJobMap?: Map<string, unknown>;
    _lmSkinUse?: Set<string>;
    _lmSkinJobAdd(cache: unknown, url: string, im: HTMLImageElement, cb: unknown, bg: boolean): void;
  }
  const R = window.drawRender as unknown as RenderTextExt | undefined;
  const A = window.application as unknown as AppTextExt | undefined;
  need('application', !!A);
  if (!A) return { fail, info };
  const aRec = A as unknown as Record<string, unknown>;
  ['_lmSkinJobAdd', '_lmSkinJobDropOne', '_lmSkinDecodeNext', '_lmSkinJobsSchedule', '_lmSkinJobRun', '_lmSkinCanvases'].forEach((f) => { need(f, typeof aRec[f] === 'function'); });
  const url = 'https://probe.example/lm-textskin-probe.png';
  try {
    const src = document.createElement('canvas');
    src.width = src.height = 64;
    const sc = src.getContext('2d')!;
    sc.fillStyle = '#3a6';
    sc.fillRect(0, 0, 64, 64);
    const im = new Image();
    await new Promise<void>((r) => { const done = (): void => { r(); }; im.onload = done; im.onerror = done; im.src = src.toDataURL(); });
    if (!A._pendingSkinLoads) A._pendingSkinLoads = new Set();
    A._pendingSkinLoads.add(url);
    A._lmSkinJobAdd(A.customSkinsCache, url, im, undefined, true);
    need('nothing published inside the load step', !A.customSkinsCache[url] && !A.customSkinsCache[url + '_cached']);
    let w = 0;
    for (w = 0; w < 40 && !A.customSkinsCache[url + '_cached']; w++) await new Promise((r) => { requestAnimationFrame(r); });
    const cv = A.customSkinsCache[url + '_cached'] as HTMLCanvasElement | undefined;
    /* its cell canvas; the 64 px thumbnail only when asked for (#74 PX-SKIN-VARIANT-DEMAND 3) */
    need('published with its canvas from a frame, no thumbnail nobody asked for', A.customSkinsCache[url] === im && !!cv && cv.width > 0 && !A.customSkinsCache[url + '_cached2']);
    need('no longer pending', !A._pendingSkinLoads.has(url) && !(A._lmSkinJobMap && A._lmSkinJobMap.has(url)));
    info.skinFrames = w;
  } catch (e) {
    fail.push('skin job threw: ' + (e as Error).message);
  } finally {
    ['', '_cached', '_cached2', '_cached3', '_cached4'].forEach((s) => { delete A.customSkinsCache[url + s]; });
    if (A._lmSkinUse) A._lmSkinUse.delete(url);
    if (window._skinMemoryCache) window._skinMemoryCache.delete(url);
  }
  info.webgl = !!(R && R.gl);
  if (R && R.gl && R.glTextProgram) {
    const cell = {};
    try {
      const bytes0 = R._lmTextBytes || 0, mass0 = R._lmMassBytes || 0;
      /* a fresh frame's redraw allowance (a game frame may have used this one up) */
      R._lmMassSpent = 0; R._lmMassBusy = false; R._lmMassForced = 0;
      const e1 = R._lmMassTexture(cell, '1234', 'bold 100px Ubuntu', '#ffffff', '#000000', 10);
      need('mass: its bytes counted', !!e1 && (R._lmMassBytes || 0) === mass0 + e1.w * e1.h * 4);
      R._lmMassSpent = 0; R._lmMassBusy = false; R._lmMassForced = 0;
      const e2 = R._lmMassTexture(cell, '1235', 'bold 100px Ubuntu', '#ffffff', '#000000', 10);
      need('mass: one texture per cell, rewritten in place', !!e1 && e1 === e2 && e1.txt === '1235' && e1.w > 0 && e1.h === 140);
      need('mass: text cache bytes untouched', (R._lmTextBytes || 0) === bytes0);
      let sum = 0;
      R.glTextCache.forEach((v) => { sum += v.bytes || 0; });
      need('text cache: byte total matches its entries', sum === (R._lmTextBytes || 0));
      info.textBytes = R._lmTextBytes || 0;
      info.textCount = R.glTextCache.size;
      info.textBudget = R._lmTextBudget || 0;
      info.massBytes = R._lmMassBytes || 0;
      info.massCount = R._lmMassTex ? R._lmMassTex.size : 0;
    } catch (e) {
      fail.push('mass texture threw: ' + (e as Error).message);
    } finally {
      const me = R._lmMassTex && R._lmMassTex.get(cell);
      if (me) { try { if (R._lmTextRelease) R._lmTextRelease(me); else R.gl!.deleteTexture(me.tex); } catch (e) { } R._lmMassTex!.delete(cell); R._lmMassBytes -= me.bytes || 0; }
    }
  }
  return { fail, info };
})()
