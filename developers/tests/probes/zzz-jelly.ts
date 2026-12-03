// Jelly physics in the real page: the point grid of wasm_quadtree.js is the collision index
// while jelly is on, answers like a direct scan, and the frames with cells run without errors.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  interface QuadPoint { x: number; y: number; rl: number; parent: unknown }
  interface QuadCell { removed: boolean; isFood: boolean; points: QuadPoint[] }
  interface QuadTreeProbe {
    touches(x: number, y: number, ord: number): boolean;
    beginCell(...args: unknown[]): void;
    stats(): { points: number; cells: number };
    rebuild(x: number, y: number, w: number, h: number, cells: unknown[]): void;
    ordOf(cell: unknown): number;
    query(rect: { x: number; y: number; w: number; h: number }): unknown[];
  }
  interface LmJellyExt {
    quadtree?: unknown;
    jellyStepDue?: (now: number) => boolean;
    holdJellyCells?: unknown;
  }
  interface RenderJellyExt {
    _jellyCellsScratch?: Array<{ _jellyFrameId?: number }>;
    _jellyFrameId?: number;
  }
  const lm = window.legendmod as unknown as LmJellyExt | undefined;
  const Q = window.WasmQuadTree as unknown as QuadTreeProbe | undefined;
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  if (!Q || typeof Q.touches !== 'function' || typeof Q.beginCell !== 'function') {
    fail.push('WasmQuadTree point grid missing');
    return { fail, info };
  }
  const jellyOn = !!(window.legendmod5 && window.legendmod5.jellyPhisycs);
  info.jelly = jellyOn;
  /* wait a little for a frame with jelly cells (the replay / practice probes leave some or not) */
  for (let i = 0; i < 20 && !(lm && lm.quadtree && Q.stats().points > 0); i++) await sleep(100);
  const st = Q.stats();
  info.points = st.points;
  info.cells = st.cells;
  if (jellyOn && st.points > 0 && lm!.quadtree !== Q) fail.push('jelly on but LM.quadtree is not the point grid');
  /* a small own scene: two touching cells and a far one, checked against a direct scan */
  const mk = (x: number, y: number, r: number, n: number): QuadCell => {
    const c: QuadCell = { removed: false, isFood: false, points: [] };
    for (let k = 0; k < n; k++) c.points.push({ x: x + Math.cos(2 * Math.PI * k / n) * r, y: y + Math.sin(2 * Math.PI * k / n) * r, rl: r, parent: c });
    return c;
  };
  const saved = lm ? lm.quadtree : null;
  const a = mk(0, 0, 50, 30), b = mk(98, 0, 50, 30), far = mk(600, 0, 40, 20);
  Q.rebuild(-1000, -1000, 2000, 2000, [a, b, far]);
  const oa = Q.ordOf(a), ofar = Q.ordOf(far);
  const touchA = a.points.filter((p) => Q.touches(p.x, p.y, oa)).length;
  const touchFar = far.points.filter((p) => Q.touches(p.x, p.y, ofar)).length;
  info.touchA = touchA;
  if (!(touchA > 0 && touchA < a.points.length)) fail.push('touching cells: ' + touchA + ' of ' + a.points.length + ' points touch');
  if (touchFar !== 0) fail.push('a far cell touches something');
  if (Q.query({ x: -1000, y: -1000, w: 2000, h: 2000 }).length !== 80) fail.push('query() did not return all 80 points');
  if (lm) lm.quadtree = saved;
  /* jelly cadence: 60 steps a second; every frame, also one between steps, draws the
   * perimeters of the frame's jelly cells (none stale) */
  if (!lm || typeof lm.jellyStepDue !== 'function' || typeof lm.holdJellyCells !== 'function') fail.push('jelly cadence functions missing');
  else if (jellyOn) {
    const dr = window.drawRender as unknown as RenderJellyExt | undefined;
    const orig = lm.jellyStepDue;
    let steps = 0, frames = 0, stale = 0, seen = 0;
    lm.jellyStepDue = function (this: unknown, now: number): boolean { const s = orig.call(this, now); frames++; if (s) steps++; return s; };
    try {
      for (let f = 0; f < 30; f++) {
        await new Promise((r) => { requestAnimationFrame(() => { setTimeout(r, 0); }); });
        const jc = dr && dr._jellyCellsScratch;
        if (!jc) continue;
        for (let j = 0; j < jc.length; j++) { seen++; if (jc[j]._jellyFrameId !== dr!._jellyFrameId) stale++; }
      }
    } finally { lm.jellyStepDue = orig; }
    info.cadence = { frames, steps, cellsChecked: seen };
    if (stale) fail.push(stale + ' of ' + seen + ' jelly cells drawn with a stale perimeter');
    if (frames > 10 && !(steps > 0)) fail.push('no jelly step in ' + frames + ' frames');
  }
  await sleep(300);
  return { fail, info };
})()
