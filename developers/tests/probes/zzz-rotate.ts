// Rotate Map rendered geometry, in the real page: a stand-in world (as lib/bench-scene.js builds it:
// packets through stand-in sockets, nothing sent to any server) with the main player, a multibox
// unit (real spect.js, its own offset frame) and two Full Map tiles (real spect.js spectators, their
// own offset frames), cells, a virus, pellets of every connection, an opcode 69 ghost list, a moving
// cell, the viewports and the cursor. For each Rotate Map orientation (the 4 flips, reached from
// each other) a frame is drawn in Canvas2D and in WebGL and read back: every cell, pellet and the
// virus is found by its colour exactly once at the display place of its world position, the ghost
// outside every view is drawn (Canvas2D arc) at its flipped place and the one inside a tile's view
// is not, the camera is on the main player's flipped place (no jump in the first frame after a
// flip), the viewport boxes are the flipped server views of the tiles and hold the tiles' cells,
// the moving cell keeps its server direction (drawn the other way on a flipped axis), and the
// cursor on a drawn point sends that point's raw target on the main socket and on the unit's;
// the paused main player keeps its raw hold point across a flip. Runs late: it leaves the server.
(async () => {
  const fail: string[] = [];
  const info: Record<string, unknown> = {};
  const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
  interface RotateFakeSocket {
    readyState: number; OPEN: number; CONNECTING: number; CLOSING: number; CLOSED: number;
    binaryType: string; bufferedAmount: number; url: string; _lwIntegrity: boolean;
    onopen: (() => void) | null;
    onmessage: ((ev: { data: ArrayBuffer }) => void) | null;
    onclose: (() => void) | null;
    onerror: (() => void) | null;
    send(m: ArrayBufferView | ArrayBuffer): void;
    close(): void;
  }
  interface RotateSpect {
    number: number;
    player?: boolean;
    socket: RotateFakeSocket | null;
    sendPosition?: (x: number, y: number) => boolean;
    closeConnection(): void;
    _lmAimSend(): void;
  }
  interface RotateConn {
    name: string;
    off: [number, number];
    tile?: number;
    at?: [number, number];
    border?: [number, number, number, number];
    sent?: Record<number, boolean>;
    sp?: RotateSpect;
  }
  interface RotateEntity {
    k: string; id: number; x: number; y: number; r: number; c: [number, number, number]; see: number[];
    virus?: boolean; vx?: number; vy?: number; moving?: boolean; turns?: [number, number];
  }
  interface RotateArc { x: number; y: number; r: number; sx: number; sy: number }
  interface RotateBox { t: string; r: [number, number, number, number] }
  interface RotateFrame {
    gl: boolean; why: unknown; cam: [number, number]; scale: number; dpr: number; cw: number; ch: number;
    img?: ImageData; W?: number; H?: number;
    arcs: RotateArc[]; boxes: RotateBox[];
    px(p: [number, number]): [number, number];
  }
  interface RotateBlob { n: number; x: number; y: number }
  interface RotateColorGroup { c?: number[]; cols: number[][]; es: RotateEntity[]; at?: [number, number][] }
  type RenderRotExt = typeof drawRender & {
    _lmFrameGL?: boolean; _lmGlWhy?: unknown;
    preDrawPellet?: () => void;
    setView: (...args: unknown[]) => unknown;
    drawGhostCells: (...args: unknown[]) => unknown;
    drawViewport: (c: unknown, text: string, a: number, b: number, cc: number, d: number) => unknown;
  };
  const lm = window.legendmod as unknown as typeof legendmod & {
    _reconnTimer?: number | null; _reconnAttempts?: number; _reconnStartTime?: number; _lmReconnWs?: unknown;
    _connectSeq?: number; _spawnTransitGate?: boolean; connectionIntegrity?: boolean; connectionOpened?: boolean;
    protocolKey?: number; clientKey?: unknown; _lmLastCursorAt?: number;
    flushCellsData(): void; closeConnection(): void; handleMessage(v: DataView): void;
    getCursorPosition(): void; sendPosition(): void; resetTargetPosition(): void;
  };
  const dr = window.drawRender as unknown as RenderRotExt;
  const app = window.application as unknown as typeof application & { _resetRotationVectorTable?: () => void };
  if (!lm || !dr || !app || typeof lm.handleMessage !== 'function' || typeof (window as unknown as { Spect?: unknown }).Spect !== 'function' || !window.spects ||
      typeof app.settechvnr !== 'function' || typeof window.addBox !== 'function') return { skip: 'game not ready' };
  if (!dr.canvas || !(dr.canvasWidth > 0)) return { skip: 'no game canvas' };

  /* ---------- packets (the layouts of lib/bench-scene.js) ---------- */
  class Wr {
    b: number[] = [];
    dv = new DataView(new ArrayBuffer(8));
    u8(v: number): Wr { this.b.push(v & 255); return this; }
    n(k: number, set: 'setUint16' | 'setUint32' | 'setInt32' | 'setFloat32' | 'setFloat64', v: number): Wr {
      this.dv[set](0, v, true);
      for (let i = 0; i < k; i++) this.b.push(this.dv.getUint8(i));
      return this;
    }
    u16(v: number): Wr { return this.n(2, 'setUint16', v); }
    u32(v: number): Wr { return this.n(4, 'setUint32', v >>> 0); }
    i32(v: number): Wr { return this.n(4, 'setInt32', v | 0); }
    f32(v: number): Wr { return this.n(4, 'setFloat32', v); }
    f64(v: number): Wr { return this.n(8, 'setFloat64', v); }
    done(): ArrayBuffer { return new Uint8Array(this.b).buffer; }
  }
  const pBorder = (b: number[]): ArrayBuffer => new Wr().u8(64).f64(b[0]).f64(b[1]).f64(b[2]).f64(b[3]).done();
  const pOwn = (id: number): ArrayBuffer => new Wr().u8(32).u32(id).done();
  const pCam = (x: number, y: number, s: number): ArrayBuffer => new Wr().u8(17).f32(x).f32(y).f32(s).done();
  const pGhosts = (list: Array<[number, number, number]>): ArrayBuffer => {
    const w = new Wr().u8(69).u16(list.length);
    list.forEach((g) => { w.i32(g[0]).i32(g[1]).u32(g[2]).u8(0); });
    return w.done();
  };

  /* ---------- the scene (main raw coordinates; every other connection sees raw = main raw + its offset) ---------- */
  const B = [-5000, -6000, 9142, 8142];                 /* the main border, not centred on 0: a flip maps x to 4142 - x, y to 2142 - y */
  const MID: [number, number] = [(B[0] + B[2]) / 2, (B[1] + B[3]) / 2];  /* the main centre (world 0, 0) */
  const VS: [number, number] = typeof lmServerViewSize === 'function' ? lmServerViewSize(0.4) : [5071.75, 2972];
  const conns: RotateConn[] = [
    { name: 'main', off: [0, 0] },
    { name: 'unit', off: [3000, -2000] },
    { name: 'tile1', off: [-1000, 3000], tile: 0, at: [Math.round(-166 - VS[0] / 2), 300] },
    { name: 'tile2', off: [500, 500], tile: 1, at: [1000, Math.round(1815 + VS[1] / 2)] }
  ];
  /* entities: id, main-raw x, y, size, colour, the connections that see it (the first two: the own cells of the main socket and the unit) */
  const E: RotateEntity[] = [
    { k: 'main player', id: 1, x: 1000, y: 500, r: 150, c: [40, 90, 200], see: [0, 1] },
    { k: 'unit player', id: 2, x: 1900, y: 300, r: 130, c: [230, 120, 30], see: [0, 1] },
    { k: 'player P1', id: 10, x: 300, y: 600, r: 110, c: [200, 40, 160], see: [0, 1] },
    { k: 'player P2 (unit only)', id: 11, x: 2500, y: -300, r: 95, c: [120, 200, 40], see: [1] },
    { k: 'virus', id: 12, x: 1000, y: 1250, r: 100, c: [51, 255, 51], see: [0], virus: true },
    { k: 'moving cell', id: 13, x: -300, y: -500, r: 85, c: [250, 230, 60], see: [0], vx: 6, vy: 3, moving: true },
    { k: 'tile 1 cell', id: 20, x: -900, y: 200, r: 100, c: [60, 220, 220], see: [2] },
    { k: 'tile 2 cell', id: 21, x: 2000, y: 1950, r: 70, c: [250, 90, 90], see: [3] }
  ];
  const FOOD = [[500, 150, [0]], [1500, 150, [0]], [500, 850, [0]], [1500, 850, [0, 1]], [2300, 700, [1]], [-1100, 900, [2]], [300, 1900, [3]]]
    .map((f, i) => ({ id: 50 + i, x: f[0] as number, y: f[1] as number, r: 12, see: f[2] as number[] }));
  /* ghosts (opcode 69 on the main socket): G outside every view (drawn), G2 inside tile 1's view with no cell (stale: not drawn) */
  const GH: Array<{ k: string; x: number; y: number; mass: number; drawn: boolean }> = [
    { k: 'G', x: 3000, y: 1300, mass: 400, drawn: true },
    { k: 'G2', x: -1300, y: 1200, mass: 225, drawn: false }
  ];
  const cellId = (ci: number, id: number): number => ci ? id + 1000 * ci : id;
  function update(ci: number, fresh: boolean): ArrayBuffer {
    const c = conns[ci], main = ci === 0, w = new Wr().u8(16).u16(0);
    const sent = c.sent!;
    const put = (id: number, x: number, y: number, r: number, col: number[], type: number): void => {
      const isNew = fresh || !sent[id];
      sent[id] = true;
      const flags = (main ? 0x80 : 0) | (type === 2 ? 1 : 0) | (isNew ? 2 : 0);
      w.u32(cellId(ci, id)).i32(Math.round(x + c.off[0])).i32(Math.round(y + c.off[1])).u16(r).u8(flags);
      if (isNew) w.u8(col[0]).u8(col[1]).u8(col[2]);
      if (main) w.u16(type).u8(0);
    };
    E.forEach((e) => { if (e.see.indexOf(ci) >= 0) put(e.id, e.x, e.y, e.r, e.c, e.virus ? 2 : 0); });
    FOOD.forEach((f) => { if (f.see.indexOf(ci) >= 0) put(f.id, f.x, f.y, f.r, [255, 255, 255], 1); });
    w.u32(0).u16(0);
    return w.done();
  }
  const feed = (c: RotateConn, buf: ArrayBuffer): void => { if (c.sp) { if (c.sp.socket && c.sp.socket.onmessage) c.sp.socket.onmessage({ data: buf }); } else lm.handleMessage(new DataView(buf)); };
  const rawCam = (c: RotateConn): [number, number] => [Math.round(c.at![0] - MID[0] + (c.border![0] + c.border![2]) / 2), Math.round(c.at![1] - MID[1] + (c.border![1] + c.border![3]) / 2)];
  const mv = E.filter((e) => e.moving)[0];
  mv.turns = [0, 0];
  function tick(): void {
    mv.x += mv.vx!; mv.y += mv.vy!;
    if (mv.x > 600 || mv.x < -700) { mv.vx = -mv.vx!; mv.turns![0]++; }
    if (mv.y > -380 || mv.y < -640) { mv.vy = -mv.vy!; mv.turns![1]++; }
    for (let i = 0; i < conns.length; i++) {
      const c = conns[i];
      try {
        feed(c, update(i, false));
        if (c.tile != null) { const cam = rawCam(c); feed(c, pCam(cam[0], cam[1], 0.4)); }
      } catch (e) { errs.push(c.name + ' packet: ' + e); }
    }
    try { lm.handleMessage(new DataView(pGhosts(GH.map((g) => [g.x, g.y, g.mass])))); } catch (e) { errs.push('ghost list: ' + e); }
  }

  /* ---------- set up (as LMBenchDense setup: leave the server, stand-in sockets) ---------- */
  const errs: string[] = [];
  const sends: Array<ArrayBufferView | ArrayBuffer> = [];
  const fakeSocket = (url: string, log: Array<ArrayBufferView | ArrayBuffer> | null): WebSocket => ({
    readyState: 1, OPEN: 1, CONNECTING: 0, CLOSING: 2, CLOSED: 3, binaryType: 'arraybuffer', bufferedAmount: 0, url, _lwIntegrity: false,
    onopen: null, onmessage: null, onclose: null, onerror: null,
    send(m: ArrayBufferView | ArrayBuffer): void { if (log) log.push(m); },
    close(): void { this.readyState = 3; }
  } satisfies RotateFakeSocket) as unknown as WebSocket;
  const D = window.defaultmapsettings as unknown as Record<string, boolean | number | string>;
  const DS = window.defaultSettings as { foodColor?: string; foodSize?: number };
  const set: Record<string, boolean | number | string> = {
    jellyPhisycs: false, noNames: true, showMass: false, rainbowFood: false, showGrid: false, showMapBorders: false, showBgSectors: false, oppRings: false,
    oppColors: false, splitRange: false, virusesRange: false, cursorTracking: false, transparentCells: false, transparentSkins: false, fpsLimit: 0, showGhostCells: true,
    debug: false, renderBackend: 'auto', middleMultiView: false, middleMultiViewWhenClose: false, centerWeightCamera: false, autoHideFood: false, autoHideFoodOnZoom: false,
    mbFreeze: false, multiKeepMoving: false
  };
  const prev: Record<string, boolean | number | string> = {}, prevDS = { foodColor: DS.foodColor };
  const prevLm = {
    showCustomSkins: lm.showCustomSkins, showFood: lm.showFood, serverType: lm.serverType, integrity: lm.integrity,
    connectionIntegrity: lm.connectionIntegrity, gameMode: lm.gameMode, pause: lm.pause
  };
  Object.keys(set).forEach((k) => { prev[k] = D[k]; D[k] = set[k]; });
  DS.foodColor = '#ff00ff';
  if (dr.preDrawPellet) try { dr.preDrawPellet(); } catch (e) { }
  lm.showCustomSkins = false; lm.showFood = true;
  const tok = document.getElementById('server-token') as HTMLInputElement | null;
  const prevTok = tok ? tok.value : '', prevFull = window.fullSpectator, prevRec = window.temporaryRecordedProtocol;
  const origSetView = dr.setView, ownSetView = Object.prototype.hasOwnProperty.call(dr, 'setView');
  const S = Math.min(dr.canvasWidth / 5400, dr.canvasHeight / 3400);
  let timer: ReturnType<typeof setInterval> | null = null;
  const created: RotateSpect[] = [], prevCreate = window.createLegendWebSocket;
  info.view = { css: [dr.canvasWidth, dr.canvasHeight], dpr: dr.dpr || 1, scale: Math.round(S * 1000) / 1000 };
  try {
    if (window.LMPractice && window.LMPractice.on && window.LMPractice.stop) window.LMPractice.stop(false);
    if (lm._reconnTimer) { clearTimeout(lm._reconnTimer); lm._reconnTimer = null; }
    lm._reconnAttempts = 0; lm._reconnStartTime = 0; lm._lmReconnWs = null;
    (lm as unknown as Record<string, unknown>)._connectSeq = (lm._connectSeq || 0) + 1;
    try { lm.closeConnection(); } catch (e) { }
    if (tok) tok.value = '';
    window.temporaryRecordedProtocol = null;
    try { lm.flushCellsData(); } catch (e) { }
    if (typeof app._resetRotationVectorTable === 'function') app._resetRotationVectorTable();
    lm.vnr = 0;
    window.multiboxPlayerEnabled = null; window.mainPlayerDeadMbActive = false;
    lm.play = false; lm._spawnTransitGate = false; lm.pause = false;
    lm.socket = fakeSocket('lm-bench://local', sends); lm.ws = 'lm-bench://local';
    lm.serverType = 'private'; lm.integrity = false; lm.connectionIntegrity = false; lm.connectionOpened = true;
    lm.protocolKey = 0; lm.clientKey = null; window.lmSetLegendWorld(false, 'rotate probe'); /* readonly: its writer */
    if (lm.gameMode === ':teams' || lm.gameMode === ':party' || lm.gameMode === ':battleroyale') window.lmSetGameMode(':ffa', 'rotate probe');
    /* a fixed zoom; the camera position is the game's own */
    dr.setView = function (this: RenderRotExt, ...args: unknown[]): unknown {
      const r = origSetView.apply(this, args);
      this.scale = S; lm.viewScale = S;
      return r;
    };
    conns.forEach((c) => { c.sent = {}; c.border = [B[0] + c.off[0], B[1] + c.off[1], B[2] + c.off[0], B[3] + c.off[1]]; });
    lm.handleMessage(new DataView(new Uint8Array([18]).buffer));
    feed(conns[0], pBorder(B));
    feed(conns[0], pOwn(1));
    feed(conns[0], update(0, true));
    lm.play = true;
    window.fullSpectator = true;
    window.createLegendWebSocket = (url: string | null) => fakeSocket(String(url), null);
    try {
      const u = window.addBox!() as RotateSpect | null;
      if (!u) throw new Error('no free multibox slot');
      conns[1].sp = u; created.push(u);
      u.socket!.onopen!();
      feed(conns[1], pBorder(conns[1].border!));
      feed(conns[1], pOwn(cellId(1, 2)));
      feed(conns[1], update(1, true));
      [2, 3].forEach((i) => {
        const c = conns[i];
        const SpectCtor = (window as unknown as { Spect: new (o: { staticX: number; staticY: number; tile: number | undefined }) => RotateSpect }).Spect;
        const sp = new SpectCtor({ staticX: c.at![0] - MID[0], staticY: c.at![1] - MID[1], tile: c.tile });
        window.spects.push(sp as unknown as Spect); created.push(sp); c.sp = sp;
        sp.socket!.onopen!();
        feed(c, pBorder(c.border!));
        const cam = rawCam(c);
        feed(c, pCam(cam[0], cam[1], 0.4));
        feed(c, update(i, true));
      });
    } finally {
      if (prevCreate === undefined) { try { delete window.createLegendWebSocket; } catch (e) { window.createLegendWebSocket = undefined; } } else window.createLegendWebSocket = prevCreate;
    }
    tick();
    timer = setInterval(tick, 40);
    await sleep(1500);
    /* the main player is the one controlled (a unit's first spawn may take the focus) */
    info.focusAfterSpawn = window.multiboxPlayerEnabled || 0;
    const setFocus = (n: number): void => { if (typeof lmSetMbUnit === 'function') lmSetMbUnit(n); else window.multiboxPlayerEnabled = n || null; };
    setFocus(0);
    await sleep(300);

    /* ---------- reading a frame ---------- */
    const flipOf = (v: number): [boolean, boolean] => { const m = [[0, 0], [1, 0], [1, 1], [0, 1]][v]; return [!!m[0], !!m[1]]; };
    const T = (v: number, x: number, y: number): [number, number] => { const f = flipOf(v); return [f[0] ? B[0] + B[2] - x : x, f[1] ? B[1] + B[3] - y : y]; };
    const units = (e: RotateEntity): [number, number] => [e.x, e.y];
    function frame(opt?: { boxes?: boolean; pixels?: boolean }): RotateFrame {
      const o = opt || {};
      const arcs: RotateArc[] = [], boxes: RotateBox[] = [];
      const ctx = dr.ctx!, oArc = ctx.arc, oGhost = dr.drawGhostCells, oBox = dr.drawViewport;
      let inGhost = false;
      const ownGhost = Object.prototype.hasOwnProperty.call(dr, 'drawGhostCells'), ownBox = Object.prototype.hasOwnProperty.call(dr, 'drawViewport');
      ctx.arc = function (this: CanvasRenderingContext2D, x: number, y: number, r: number, sa: number, ea: number, ac?: boolean): void {
        if (inGhost) { const m = ctx.getTransform(); arcs.push({ x, y, r, sx: m.a * x + m.c * y + m.e, sy: m.b * x + m.d * y + m.f }); }
        return oArc.call(this, x, y, r, sa, ea, ac);
      } as typeof ctx.arc;
      dr.drawGhostCells = function (this: RenderRotExt, ...args: unknown[]): unknown { inGhost = true; try { return oGhost.apply(this, args); } finally { inGhost = false; } };
      dr.drawViewport = function (this: RenderRotExt, c: unknown, text: string, a: number, b: number, cc: number, d: number): unknown {
        boxes.push({ t: String(text), r: [a, b, cc, d] });
        return oBox.call(this, c, text, a, b, cc, d);
      };
      D.debug = !!o.boxes;
      let outGl = false, outWhy: unknown, outCam: [number, number] = [0, 0], outScale = 1, outDpr = 1, outCw = 0, outCh = 0;
      let outImg: ImageData | undefined, outW: number | undefined, outH: number | undefined;
      try {
        dr.renderFrame();
        outGl = !!dr._lmFrameGL; outWhy = dr._lmGlWhy; outCam = [dr.camX, dr.camY]; outScale = dr.scale; outDpr = dr.dpr || 1; outCw = dr.canvasWidth; outCh = dr.canvasHeight;
        if (o.pixels) {
          const base = dr.canvas!, W = base.width, H = base.height, cv = document.createElement('canvas');
          cv.width = W; cv.height = H;
          const x = cv.getContext('2d')!;
          x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
          /* (the overlay is off the page: drawn in the PixiJS canvas, or on #canvas without PixiJS) */
          const layers = [dr.backgroundCanvas, dr.gridCanvas, dr.canvas, dr.glCanvas].filter((e): e is HTMLCanvasElement => !!(e && e.width && e.style.display !== 'none'));
          layers.sort((p, q) => (Number(getComputedStyle(p).zIndex) || 0) - (Number(getComputedStyle(q).zIndex) || 0));
          layers.forEach((e) => { try { x.drawImage(e, 0, 0, W, H); } catch (err) { } });
          outImg = x.getImageData(0, 0, W, H); outW = W; outH = H;
        }
      } finally {
        ctx.arc = oArc;
        if (ownGhost) dr.drawGhostCells = oGhost; else delete (dr as unknown as Record<string, unknown>).drawGhostCells;
        if (ownBox) dr.drawViewport = oBox; else delete (dr as unknown as Record<string, unknown>).drawViewport;
        D.debug = false;
      }
      const res: RotateFrame = {
        gl: outGl, why: outWhy, cam: outCam, scale: outScale, dpr: outDpr, cw: outCw, ch: outCh,
        arcs, boxes,
        px: (p: [number, number]): [number, number] => [outDpr * ((p[0] - outCam[0]) * outScale + outCw / 2), outDpr * ((p[1] - outCam[1]) * outScale + outCh / 2)]
      };
      if (outImg) { res.img = outImg; res.W = outW!; res.H = outH!; }
      return res;
    }
    const pix = (f: RotateFrame, p: [number, number]): [number, number, number] => {
      const q = f.px(p), i = (Math.round(q[1]) * f.W! + Math.round(q[0])) * 4, d = f.img!.data;
      return [d[i], d[i + 1], d[i + 2]];
    };
    const hex = (h: string): [number, number, number] | null => {
      const s = String(h || '').replace('#', '');
      return s.length === 6 ? [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)] : null;
    };
    /* connected areas of the frame in one of the colours (each channel within tol) */
    function blobs(f: RotateFrame, cols: number[][], tol: number, skip: Uint8Array): RotateBlob[] {
      const W = f.W!, H = f.H!, d = f.img!.data, n = W * H, mask = new Uint8Array(n), out: RotateBlob[] = [], st = new Int32Array(n);
      for (let i = 0; i < n; i++) {
        const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
        if (skip && skip[i]) continue;
        for (let k = 0; k < cols.length; k++) { const c = cols[k]; if (Math.abs(r - c[0]) <= tol && Math.abs(g - c[1]) <= tol && Math.abs(b - c[2]) <= tol) { mask[i] = 1; break; } }
      }
      for (let i = 0; i < n; i++) {
        if (mask[i] !== 1) continue;
        let sp = 0, cnt = 0, sx = 0, sy = 0;
        st[sp++] = i; mask[i] = 2;
        while (sp) {
          const j = st[--sp], jx = j % W, jy = (j - jx) / W;
          cnt++; sx += jx; sy += jy;
          if (jx > 0 && mask[j - 1] === 1) { mask[j - 1] = 2; st[sp++] = j - 1; }
          if (jx < W - 1 && mask[j + 1] === 1) { mask[j + 1] = 2; st[sp++] = j + 1; }
          if (jy > 0 && mask[j - W] === 1) { mask[j - W] = 2; st[sp++] = j - W; }
          if (jy < H - 1 && mask[j + W] === 1) { mask[j + W] = 2; st[sp++] = j + W; }
        }
        out.push({ n: cnt, x: sx / cnt + 0.5, y: sy / cnt + 0.5 });
      }
      return out;
    }
    const cellOf = (ci: number, id: number): LmCell | undefined => lm.indexedCells[ci ? (typeof lmUnitCellId === 'function' ? lmUnitCellId(cellId(ci, id), conns[ci].sp!.number) : cellId(ci, id)) : id];

    /* the colours, from the unflipped frame of each renderer: what is drawn at each entity's place */
    const palette: Record<string, { bg: number[]; groups: RotateColorGroup[]; food: number[][] }> = {};
    const near = (a: number[], b: number[], t: number): boolean => Math.abs(a[0] - b[0]) <= t && Math.abs(a[1] - b[1]) <= t && Math.abs(a[2] - b[2]) <= t;
    function learn(f: RotateFrame, rk: string): void {
      const groups: RotateColorGroup[] = [];
      const p: { bg: number[]; groups: RotateColorGroup[]; food: number[][] } = palette[rk] = { bg: pix(f, [B[0] + 300, B[1] + 300]), groups, food: [] };
      const bad: string[] = [];
      E.forEach((e) => {
        if (e.moving) return;
        const c = pix(f, units(e)), cols: number[][] = [c];
        e.see.forEach((ci) => { const cell = cellOf(ci, e.id), h = cell && cell.color && hex(cell.color); if (h) cols.push(h); });
        if (near(c, p.bg, 12)) bad.push(e.k);
        /* entities drawn in one colour (the own cells of every player of ours) are one group */
        let g = groups.filter((q) => near(q.c!, c, 10))[0];
        if (!g) { g = { c, cols: [], es: [] }; groups.push(g); }
        g.cols = g.cols.concat(cols); g.es.push(e);
      });
      const fc = pix(f, [FOOD[0].x, FOOD[0].y]);
      p.food = [fc, [255, 0, 255]];
      if (bad.length) fail.push(rk + ' vnr 0: nothing drawn at the place of ' + bad.join(', '));
      info.groups = groups.map((g) => g.es.map((e) => e.k).join('+'));
    }
    /* every entity found exactly once where its world position is drawn under orientation v (in
     * its colour group: as many areas of the colour as entities, one at each place); the drawn
     * ghosts (soft glow) are left out of the search */
    function checkPixels(f: RotateFrame, v: number, label: string, rk: string): boolean {
      const p = palette[rk], rpx = f.scale * f.dpr, bad: string[] = [];
      const skip = new Uint8Array(f.W! * f.H!);
      f.arcs.forEach((a) => {
        const R = (a.r * f.scale + 48) * f.dpr;
        for (let yy = Math.max(0, Math.floor(a.sy - R)); yy < Math.min(f.H!, Math.ceil(a.sy + R)); yy++)
          for (let xx = Math.max(0, Math.floor(a.sx - R)); xx < Math.min(f.W!, Math.ceil(a.sx + R)); xx++) if (Math.hypot(xx - a.sx, yy - a.sy) < R) skip[yy * f.W! + xx] = 1;
      });
      const mc = cellOf(0, mv.id), mvAt: [number, number] | null = mc ? [mc.x, mc.y] : null;
      const groups: RotateColorGroup[] = p.groups.slice();
      if (mvAt) { const mh = mc!.color ? hex(mc!.color) : null; groups.push({ cols: ([pix(f, mvAt)] as number[][]).concat(mh ? [mh] : []), es: [mv], at: [mvAt] }); }
      else bad.push('moving cell: no cell');
      groups.forEach((g) => {
        let min = Infinity;
        g.es.forEach((e) => { min = Math.min(min, Math.max(6, 0.08 * Math.PI * e.r * e.r * rpx * rpx)); });
        const bl = blobs(f, g.cols, 10, skip).filter((b) => b.n >= min), used: Record<number, boolean> = {};
        g.es.forEach((e, i) => {
          const at = f.px(g.at ? g.at[i] : T(v, e.x, e.y)), tol = Math.max(2.5, 0.12 * e.r * rpx);
          let k = -1;
          for (let j = 0; j < bl.length; j++) if (!used[j] && Math.hypot(bl[j].x - at[0], bl[j].y - at[1]) <= tol) { k = j; break; }
          if (k < 0) bad.push(e.k + ' not drawn at ' + Math.round(at[0]) + ',' + Math.round(at[1])); else used[k] = true;
        });
        if (bl.length !== g.es.length) bad.push(g.es.map((e) => e.k).join(' + ') + ': ' + bl.length + ' drawn (' +
          bl.slice(0, 4).map((b) => Math.round(b.x) + ',' + Math.round(b.y) + '/' + b.n).join(' ') + ')');
      });
      /* pellets: one colour for all; every pellet once, nothing else */
      const fr = (FOOD[0].r + (DS.foodSize || 0)) * rpx, fbl = blobs(f, p.food, 16, skip).filter((b) => b.n >= Math.max(3, 0.25 * Math.PI * fr * fr));
      const miss: string[] = [], usedFood: Record<number, boolean> = {};
      FOOD.forEach((fd) => {
        const at = f.px(T(v, fd.x, fd.y));
        let k = -1;
        for (let i = 0; i < fbl.length; i++) if (!usedFood[i] && Math.hypot(fbl[i].x - at[0], fbl[i].y - at[1]) <= Math.max(2.5, 0.3 * fr)) { k = i; break; }
        if (k < 0) miss.push(fd.x + ',' + fd.y); else usedFood[k] = true;
      });
      if (miss.length || fbl.length !== FOOD.length) bad.push('pellets (' + fbl.length + ' drawn of ' + FOOD.length + ', missing ' + miss.join(' ') + ')');
      if (bad.length) fail.push(label + ': ' + bad.join('; '));
      return !bad.length;
    }
    /* the ghosts: drawn by drawGhostCells (Canvas2D arcs) */
    function checkGhosts(f: RotateFrame, v: number, label: string): void {
      const bad: string[] = [];
      GH.forEach((g) => {
        const w = T(v, g.x, g.y), sz = Math.floor(Math.sqrt(100 * g.mass));
        const at = f.arcs.filter((a) => Math.abs(a.r - sz) < 1 && Math.hypot(a.x - w[0], a.y - w[1]) < 1);
        const px = f.px(w), scr = f.arcs.filter((a) => Math.abs(a.r - sz) < 1 && Math.hypot(a.sx - px[0], a.sy - px[1]) < 1.5);
        const mirror = f.arcs.filter((a) => Math.abs(a.r - sz) < 1 && !(Math.hypot(a.x - w[0], a.y - w[1]) < 1));
        if (g.drawn ? !(at.length === 1 && scr.length === 1 && !mirror.length) : (at.length || mirror.length))
          bad.push(g.k + (g.drawn ? ' not drawn once at its flipped place' : ' drawn (inside tile 1\'s view)') + ' [' + f.arcs.map((a) => Math.round(a.x) + ',' + Math.round(a.y) + '/' + Math.round(a.r)).join(' ') + ']');
      });
      if (bad.length) fail.push(label + ': ' + bad.join('; '));
    }
    /* the viewport boxes: the tiles' server views, flipped; the main box and the unit's food box
     * the flips of the unflipped ones; the map box the border */
    let boxes0: Record<string, number[][]> | null = null;
    const norm = (r: number[]): [number, number, number, number] => [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])];
    const flipBox = (v: number, r: number[]): [number, number, number, number] => { const a = T(v, r[0], r[1]), b = T(v, r[2], r[3]); return norm([a[0], a[1], b[0], b[1]]); };
    const sameBox = (a: number[] | undefined, b: number[] | undefined, t: number): boolean => !!(a && b && Math.abs(a[0] - b[0]) <= t && Math.abs(a[1] - b[1]) <= t && Math.abs(a[2] - b[2]) <= t && Math.abs(a[3] - b[3]) <= t);
    function checkBoxes(f: RotateFrame, v: number, label: string): void {
      const bad: string[] = [], by: Record<string, number[][]> = {};
      f.boxes.forEach((b) => { (by[b.t] = by[b.t] || []).push(norm(b.r)); });
      if (!sameBox(by.map && by.map[0], B, 0.01)) bad.push('map box ' + JSON.stringify(by.map));
      [2, 3].forEach((ci) => {
        const c = conns[ci], name = 'Viewport# ' + c.sp!.number, got = by[name];
        const want = flipBox(v, [c.at![0] - VS[0] / 2, c.at![1] - VS[1] / 2, c.at![0] + VS[0] / 2, c.at![1] + VS[1] / 2]);
        if (!got || got.length !== 1) { bad.push(name + ' drawn ' + (got ? got.length : 0) + ' times (boxes: ' + Object.keys(by).join(', ') + ')'); return; }
        if (!sameBox(got[0], want, 1)) bad.push(name + ' at ' + got[0].map(Math.round) + ', its view ' + want.map(Math.round));
        E.forEach((e) => {
          if (e.see.indexOf(ci) < 0) return;
          const p = T(v, e.x, e.y);
          if (!(p[0] > got[0][0] && p[0] < got[0][2] && p[1] > got[0][1] && p[1] < got[0][3])) bad.push(name + ' does not hold ' + e.k);
        });
      });
      if (v === 0) boxes0 = by;
      else if (boxes0) ['P1', 'P' + lmMbSlotOf(conns[1].sp!)].forEach((k) => { /* boxes are labelled by slot since e93030a05 */
        if (!(by[k] && boxes0![k] && sameBox(by[k][0], flipBox(v, boxes0![k][0]), 1))) bad.push('box ' + k + ' ' + JSON.stringify(by[k]) + ' is not the flip of ' + JSON.stringify(boxes0![k]));
      });
      else bad.push('no unflipped boxes');
      if (bad.length) fail.push(label + ': ' + bad.join('; '));
    }
    /* the camera: on the main player's drawn place */
    function checkCam(f: RotateFrame, v: number, label: string, tol: number): void {
      const w = T(v, E[0].x, E[0].y);
      if (!(Math.abs(f.cam[0] - w[0]) <= tol && Math.abs(f.cam[1] - w[1]) <= tol)) fail.push(label + ': camera at ' + f.cam.map(Math.round) + ', the main player at ' + w);
    }
    /* the cursor on the drawn place of main-raw point P: the main socket sends P, the unit (controlled) P + its offset */
    const lastPos = (log: Array<ArrayBufferView | ArrayBuffer>): [number, number] | null => {
      for (let i = log.length - 1; i >= 0; i--) {
        const m = log[i];
        const dv = m instanceof DataView ? m : ArrayBuffer.isView(m) ? new DataView(m.buffer, m.byteOffset, m.byteLength) : new DataView(m);
        if (dv.byteLength >= 9 && dv.getUint8(0) === 16) return [dv.getInt32(1, true), dv.getInt32(5, true)];
      }
      return null;
    };
    function checkCursor(v: number, label: string): void {
      const P: [number, number] = [1700, 950], w = T(v, P[0], P[1]), bad: string[] = [];
      const aim = (): void => {
        lm.clientX = (w[0] - dr.camX) * lm.viewScale + lm.canvasWidth / 2;
        lm.clientY = (w[1] - dr.camY) * lm.viewScale + lm.canvasHeight / 2;
        lm.getCursorPosition();
      };
      aim();
      sends.length = 0;
      lm._lmLastCursorAt = 0;
      lm.sendPosition();
      const m = lastPos(sends);
      if (!(m && Math.abs(m[0] - P[0]) <= 1 && Math.abs(m[1] - P[1]) <= 1)) bad.push('main sent ' + m + ' for raw ' + P + ' (cursor ' + [lm.cursorX, lm.cursorY].map(Math.round) + ')');
      const u = conns[1].sp!, got: Array<[number, number]> = [], orig = u.sendPosition, own = Object.prototype.hasOwnProperty.call(u, 'sendPosition');
      u.sendPosition = (x: number, y: number): boolean => { got.push([x, y]); return true; };
      const prevMb = window.multiboxPlayerEnabled;
      try { setFocus(u.number); aim(); u._lmAimSend(); } finally { setFocus(prevMb || 0); if (own && orig) u.sendPosition = orig; else delete u.sendPosition; }
      const uw = [P[0] + conns[1].off[0], P[1] + conns[1].off[1]], g = got[got.length - 1];
      if (!(g && g[0] === uw[0] && g[1] === uw[1])) bad.push('unit sent ' + g + ' for its raw ' + uw);
      if (bad.length) fail.push(label + ': ' + bad.join('; '));
    }
    /* the moving cell keeps its server direction: drawn the other way on a flipped axis */
    const mvRaw = (): [number, number] => [mv.x, mv.y];

    /* ---------- the orientations ---------- */
    /* every orientation reached from every other one; then again with jelly physics (its perimeter is flipped too) */
    const passes = [{ jelly: false, order: [0, 1, 2, 3, 0, 2, 1, 3, 0] }, { jelly: true, order: [0, 3, 1, 2, 0] }];
    const seen: Record<number, boolean> = {}, glOk = !!dr.gl;
    let glFrames = 0;
    const renderers = glOk ? ['Canvas2D', 'WebGL'] : ['Canvas2D'];
    info.renderers = renderers;
    for (let pi = 0; pi < passes.length && fail.length <= 40; pi++) {
      const order = passes[pi].order, jl = passes[pi].jelly ? ' jelly' : '';
      D.jellyPhisycs = passes[pi].jelly;
      for (let oi = 0; oi < order.length; oi++) {
        const v = order[oi], pv = oi ? order[oi - 1] : 0;
        if (oi) {
          D.renderBackend = 'canvas';
          /* fresh packets of every connection first (the checks above took a while: nothing came meanwhile) */
          await sleep(150);
          const before = frame({}), mc = cellOf(0, mv.id), mx: [number, number] | null = mc ? [mc.x, mc.y] : null, r0 = mvRaw(), t0 = mv.turns!.slice();
          app.settechvnr(v);
          if (lm.vnr !== v) { fail.push('settechvnr(' + v + ') left vnr ' + lm.vnr); break; }
          const first = frame({ pixels: true }), rel = flipOf(v).map((a, i) => a !== flipOf(pv)[i]);
          const lab = 'vnr ' + pv + ' -> ' + v + jl + ' first frame';
          /* the camera and every cell go with the map in the first frame (no jump, no second copy) */
          const bc = [rel[0] ? B[0] + B[2] - before.cam[0] : before.cam[0], rel[1] ? B[1] + B[3] - before.cam[1] : before.cam[1]];
          if (!(Math.abs(first.cam[0] - bc[0]) <= 2 && Math.abs(first.cam[1] - bc[1]) <= 2)) fail.push(lab + ': camera jumped from ' + before.cam.map(Math.round) + ' to ' + first.cam.map(Math.round));
          checkPixels(first, v, lab, 'Canvas2D');
          checkGhosts(first, v, lab);
          if (mx) {
            const m1c = cellOf(0, mv.id), m1 = m1c ? { x: m1c.x, y: m1c.y } : null, want1 = [rel[0] ? B[0] + B[2] - mx[0] : mx[0], rel[1] ? B[1] + B[3] - mx[1] : mx[1]];
            if (!m1 || Math.hypot(m1.x - want1[0], m1.y - want1[1]) > 20) fail.push(lab + ': the moving cell at ' + (m1 && [m1.x, m1.y].map(Math.round)) + ', flipped from ' + want1.map(Math.round));
            await sleep(200);
            frame({});
            const m2 = cellOf(0, mv.id), r1 = mvRaw(), dRaw = [r1[0] - r0[0], r1[1] - r0[1]], fl = flipOf(v);
            const dWant = [fl[0] ? -dRaw[0] : dRaw[0], fl[1] ? -dRaw[1] : dRaw[1]], dGot = m2 && m1 ? [m2.x - m1.x, m2.y - m1.y] : [0, 0];
            for (let ax = 0; ax < 2; ax++) {
              /* (an axis on which it turned meanwhile is not judged: the drawn cell lags the server) */
              if (mv.turns![ax] === t0[ax] && Math.abs(dWant[ax]) > 8 && !(Math.sign(dGot[ax]) === Math.sign(dWant[ax]) && Math.abs(dGot[ax]) > 2))
                fail.push(lab + ': the moving cell went ' + dGot.map(Math.round) + ' after the flip, its server move ' + dRaw.map(Math.round) + ' is drawn as ' + dWant.map(Math.round));
            }
            const tx = T(v, mv.x, mv.y), m2t = m2 ? [m2.targetX, m2.targetY] : null;
            if (!m2t || Math.hypot(m2t[0] - tx[0], m2t[1] - tx[1]) > Math.hypot(mv.vx!, mv.vy!) * 3 + 1) fail.push(lab + ': the moving cell\'s target ' + m2t + ', its flipped server place ' + tx);
          }
        }
        for (let ri = 0; ri < renderers.length; ri++) {
          const rk = renderers[ri];
          D.renderBackend = rk === 'WebGL' ? 'auto' : 'canvas';
          for (let w8 = 0; w8 < 3; w8++) { await sleep(60); frame({}); }
          const f = frame({ pixels: true }), label = rk + jl + ' vnr ' + v + (oi ? ' (from ' + pv + ')' : '');
          if (rk === 'WebGL') { if (f.gl) glFrames++; else { fail.push(label + ': the frame fell back to Canvas2D (' + f.why + ')'); continue; } }
          if (!palette[rk]) learn(f, rk);
          checkPixels(f, v, label, rk);
          checkCam(f, v, label, 2);
          checkGhosts(f, v, label);
          seen[v] = true;
        }
        D.renderBackend = 'canvas';
        const fb = frame({ boxes: true });
        if (!pi) { checkBoxes(fb, v, 'viewports vnr ' + v); checkCursor(v, 'cursor vnr ' + v); }
        if (fail.length > 40) break;
      }
    }
    const orientations = Object.keys(seen).length;
    info.orientations = orientations;
    info.glFrames = glFrames;
    if (orientations !== 4) fail.push('only ' + orientations + ' orientations checked');

    /* ---------- paused: the hold point keeps its server place across a flip ---------- */
    app.settechvnr(0);
    frame({});
    lm.pause = true;
    lm.resetTargetPosition();
    const hold = (): [number, number] | null => { sends.length = 0; lm._lmLastCursorAt = 0; lm.sendPosition(); return lastPos(sends); };
    const h0 = hold();
    [1, 2, 3, 0].forEach((v) => {
      app.settechvnr(v);
      const h = hold();
      if (!(h && h0 && Math.abs(h[0] - h0[0]) <= 1 && Math.abs(h[1] - h0[1]) <= 1)) fail.push('paused, Rotate Map to vnr ' + v + ': the main player is sent to ' + h + ', it held at ' + h0);
    });
    lm.pause = false;
    if (errs.length) fail.push('packet errors: ' + errs.slice(0, 3).join(' | '));
  } catch (e) {
    const err = e as Error | null;
    fail.push('probe error: ' + ((err && err.stack) || e));
  } finally {
    /* ---------- tear down ---------- */
    if (timer) clearInterval(timer);
    try { app.settechvnr(0); } catch (e) { }
    lm.pause = prevLm.pause;
    created.forEach((s) => { try { s.closeConnection(); } catch (e) { } const i = window.spects.indexOf(s as unknown as Spect); if (i >= 0) window.spects.splice(i, 1); });
    if (!window.spects.some((x: Spect) => x && (x as unknown as { player?: boolean }).player)) (lm as unknown as { multiBoxPlayerExists: boolean }).multiBoxPlayerExists = false;
    if (prevFull === undefined) delete window.fullSpectator; else window.fullSpectator = prevFull;
    window.multiboxPlayerEnabled = null;
    if (lm.socket && lm.socket.url === 'lm-bench://local') { (lm.socket as unknown as RotateFakeSocket).readyState = 3; lm.socket = null; lm.ws = null; lm.connectionOpened = false; }
    try { lm.flushCellsData(); } catch (e) { }
    lm.play = false;
    const lmRec = lm as unknown as Record<string, unknown>;
    (['serverType', 'integrity', 'connectionIntegrity', 'gameMode', 'showCustomSkins', 'showFood'] as const).forEach((k) => { lmRec[k] = prevLm[k]; });
    if (ownSetView) dr.setView = origSetView; else delete (dr as unknown as Record<string, unknown>).setView;
    Object.keys(prev).forEach((k) => { D[k] = prev[k]; });
    if (prevDS.foodColor === undefined) delete DS.foodColor; else DS.foodColor = prevDS.foodColor;
    if (dr.preDrawPellet) try { dr.preDrawPellet(); } catch (e) { }
    if (tok && tok.value === '') tok.value = prevTok;
    if (window.temporaryRecordedProtocol == null) { if (prevRec === undefined) delete window.temporaryRecordedProtocol; else window.temporaryRecordedProtocol = prevRec; }
    try { if (app.showMenu) app.showMenu(); } catch (e) { }
  }
  return { fail, info };
})()
