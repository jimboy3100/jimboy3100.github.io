// WebGL skin layers are reused one at a time (no full texture-array rebuild), the reused layer's
// old keys are forgotten, and the skin cache trim / download queue helpers run in the page.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  function need(name: string, ok: boolean): void { if (!ok) fail.push(name); }
  interface RenderSkinExt {
    gl?: unknown;
    _resetWebGLSkinTextureArray?: unknown;
    _skinArrayResetAllowed?: unknown;
    _glSkinFrame?: number;
    _glSkinLayers: unknown;
    glSkinMap: Record<string, number | undefined>;
    glSkinNodeMap: WeakMap<object, number>;
    glSkinMaxLayers: number;
    _lmSkinLayers(): unknown;
    _lmSkinLayerFree(): number;
    _lmSkinLayerUsed(layer: number): void;
    _lmSkinLayerStore(layer: number, node: object, keys: string[]): void;
    _lmSkinLayerKey(layer: number, key: string): void;
  }
  interface AppSkinExt {
    _lmTrimSkinCache(): void;
    _lmSkinUse?: { size: number };
  }
  const R = window.drawRender as unknown as RenderSkinExt | undefined;
  const A = window.application as unknown as AppSkinExt;
  need('drawRender', !!R);
  if (!R) return { fail, info };
  need('no full skin array rebuild left', typeof R._resetWebGLSkinTextureArray === 'undefined' && typeof R._skinArrayResetAllowed === 'undefined');
  const rRec = R as unknown as Record<string, unknown>;
  ['_lmSkinLayers', '_lmSkinLayerFree', '_lmSkinLayerUsed', '_lmSkinLayerStore', '_lmSkinLayerKey'].forEach((f) => { need(f, typeof rRec[f] === 'function'); });
  info.webgl = !!R.gl;
  info.frame = R._glSkinFrame || 0;
  /* layer bookkeeping on a 2-layer stand-in (live state put back right after, synchronously) */
  const saved: [unknown, Record<string, number | undefined>, WeakMap<object, number>, number | undefined, number] = [
    R._glSkinLayers, R.glSkinMap, R.glSkinNodeMap, R._glSkinFrame, R.glSkinMaxLayers
  ];
  try {
    R.glSkinMaxLayers = 2; R._glSkinLayers = null; R.glSkinMap = {}; R.glSkinNodeMap = new WeakMap(); R._glSkinFrame = 10;
    const a = {}, b = {}, c = {};
    const la = R._lmSkinLayerFree(); R._lmSkinLayerStore(la, a, ['a']); R.glSkinNodeMap.set(a, la); R.glSkinMap.a = la;
    const lb = R._lmSkinLayerFree(); R._lmSkinLayerStore(lb, b, ['b']); R.glSkinNodeMap.set(b, lb); R.glSkinMap.b = lb;
    R._lmSkinLayerKey(la, 'a2'); R.glSkinMap.a2 = la;
    need('layers 0 and 1 handed out in order', la === 0 && lb === 1);
    need('full and both drawn recently: nothing reused', R._lmSkinLayerFree() === -1);
    R._glSkinFrame = 12; R._lmSkinLayerUsed(lb);
    const lc = R._lmSkinLayerFree();
    need('the layer not drawn for two frames is reused', lc === 0);
    R._lmSkinLayerStore(lc, c, ['c']);
    need('reused layer: its old keys and node are forgotten', R.glSkinMap.a === undefined && R.glSkinMap.a2 === undefined && R.glSkinNodeMap.get(a) === undefined);
    need('other skins keep their layer', R.glSkinMap.b === 1 && R.glSkinNodeMap.get(b) === 1);
  } catch (e) {
    fail.push('layer bookkeeping threw: ' + (e as Error).message);
  } finally {
    R._glSkinLayers = saved[0]; R.glSkinMap = saved[1]; R.glSkinNodeMap = saved[2];
    if (saved[3] === undefined) delete R._glSkinFrame; else R._glSkinFrame = saved[3];
    R.glSkinMaxLayers = saved[4];
  }
  try { A._lmTrimSkinCache(); } catch (e) { fail.push('_lmTrimSkinCache threw: ' + (e as Error).message); }
  info.skinUrls = A._lmSkinUse ? A._lmSkinUse.size : 0;
  const Q = (window as unknown as { _skinLoadQueue?: { maxQueued: number; dropQueued?: unknown; queue: unknown[] } })._skinLoadQueue;
  if (Q) {
    need('download queue has a cap', Q.maxQueued > 0 && typeof Q.dropQueued === 'function');
    info.queued = Q.queue.length;
  }
  return { fail, info };
})()
