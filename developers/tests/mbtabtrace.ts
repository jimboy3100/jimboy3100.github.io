/* Developer-only #95 trace contract: no gameplay or network simulation. */
'use strict';
import assert = require('node:assert/strict');

interface TestCell {
    id: number;
    spectator: number;
    _lmGen: number;
    _lmRawId: number;
    isPlayerCell: boolean;
    x: number;
    y: number;
    size: number;
    targetX: number;
    targetY: number;
    targetSize: number;
    _lmSrvName: string;
    targetNick: string;
    skin: string;
    _lmProfileSkin: boolean;
    color: string;
    redrawed: number;
    _lmMbTwin?: TestCell | null;
    invisible?: boolean;
    removed?: boolean;
    alpha?: number;
    _lmFadeLook?: { skin: string; targetNick: string; color: string };
    _webglRendered?: boolean;
    _webglCellIdx?: number;
    _lmJellyI?: number;
}
interface TraceReportCell {
    ref: [number, number | null, number | null, number];
    hidden: boolean;
    removed: boolean;
    name: number;
    skin: number;
    keys: Array<{ resolved?: number; layer?: number }>;
    gpu: Array<{ kind: string; index: number; instance?: number[] }>;
    canvas: Array<{ gpuBefore: boolean; nativeRemoved: boolean }>;
}
interface TraceReportFrame {
    trigger?: boolean;
    renderError?: boolean;
    focus: { source: number };
    packs: Array<{ kind: string; result: number; draws?: number | null }>;
    backend?: { kind: string };
    cells: TraceReportCell[];
    truncated: { cells: number };
}
interface TraceReport {
    reason: string;
    triggered: boolean;
    restoreFailures: number;
    hookSkips: number;
    frames: TraceReportFrame[];
}
interface TraceHandle {
    active(): boolean;
    stop(reason?: string): TraceReport | null;
    report(): TraceReport | null;
    status(): { frames: number };
}

const install = require('../tools/mb-tab-trace') as (w: object) => TraceHandle;

function fixture() {
    let t = 0, timer: (() => void) | undefined, cleared = 0, mode = 'circle', calls = 0;
    const own: TestCell = {
        id: 1, spectator: 0, _lmGen: 1, _lmRawId: 1, isPlayerCell: true,
        x: 1000, y: 1000, size: 30, targetX: 1000, targetY: 1000, targetSize: 30,
        _lmSrvName: 'private-nickname', targetNick: 'private-nickname', skin: '', _lmProfileSkin: true, color: '#123456', redrawed: 0
    };
    const copy: TestCell = {
        ...own, id: 4294967297, spectator: 1, _lmRawId: 8, isPlayerCell: false,
        skin: 'https://example.test/secret?token=private', color: '#abcdef', x: 1018, _lmMbTwin: own, invisible: true
    };
    const fade: TestCell = {
        ...copy, id: 4294967298, _lmGen: 0, removed: true, invisible: false, alpha: 0.4, _lmMbTwin: null,
        _lmFadeLook: { skin: '', targetNick: 'private-nickname', color: '#123456' }
    };
    const LM = { time: 1000, playerCells: [own], playerCellsMulti: [] as TestCell[], cells: [own, copy], removedCells: [fade], _connectSeq: 1, vnr: 0, integrity: true, mapOffsetFixed: true };
    const R = {
        GLW: { PIXI: 1, WEBGL: 2, BATCH: 3 },
        _lmJellyU: { draws: 0 },
        _lmGlCount(_why: number) { },
        _lmCellPack(cells: TestCell[], d: Float32Array): number {
            let n = 0;
            for (const c of cells) {
                c._webglRendered = !c.invisible && !c.removed;
                if (!c._webglRendered) continue;
                c._webglCellIdx = n;
                d.set([c.x, c.y, c.size, 1, 0, 0, 1, c.skin ? 4 : -1, c.skin ? 1 : 0, 0.5], n++ * 10);
                w.lmWorldSkinKey(c, c.skin);
            }
            if (mode === 'abort') { for (const c of cells) c._webglRendered = false; return -1; }
            return n;
        },
        _resolveWebGLJellySkin(c: TestCell) {
            w.lmWorldSkinKey(c, c.skin);
            return { requested: !!c.skin, layer: c.skin ? 4 : -1, alpha: 1, video: false, canvasOnly: false };
        },
        _lmJellyPack(cells: TestCell[]): number {
            let n = 0;
            for (const c of cells) {
                c._webglRendered = !c.invisible;
                if (!c._webglRendered) continue;
                c._lmJellyI = n++;
                this._resolveWebGLJellySkin(c);
            }
            this._lmJellyU = { draws: n };
            return n ? 1 : 0;
        },
        drawLegendWorldDeformedCanvasCell(c: TestCell, _ctx: { _lmRemovedBody?: () => void }) {
            if (!c.invisible) {
                c.redrawed++;
                if (!c._webglRendered) w.lmWorldSkinKey(c, c.skin);
            }
            c._webglRendered = false;
            return 'canvas';
        },
        renderFrame(arg?: string): string | undefined {
            assert.equal(this, R);
            calls++;
            LM.time = 1000 + t;
            assert.equal(w.lmMbFrameHide(), 17);
            const d = new Float32Array(LM.cells.length * 10);
            const n = mode === 'jelly' ? this._lmJellyPack(LM.cells) : this._lmCellPack(LM.cells, d);
            this._lmGlCount(n < 0 ? 3 : 1);
            for (const c of LM.cells) this.drawLegendWorldDeformedCanvasCell(c, {});
            this.drawLegendWorldDeformedCanvasCell(fade, { _lmRemovedBody() { } });
            return arg;
        }
    };
    const w = {
        legendmod: LM,
        drawRender: R,
        spects: [{ number: 1, connectionGeneration: 1, _lmOri: 'VERIFIED', player: true, active: true }],
        lmMbPlayers: { focusSeq: 0 },
        multiboxPlayerEnabled: 0,
        performance: { now: () => t },
        setTimeout: (f: () => void) => { timer = f; return 123; },
        clearTimeout: (id: unknown) => { assert.equal(id, 123); cleared++; },
        _lmMbBuildT: 1000,
        _lmMbPosAt(c: TestCell, _at: number, o: { x: number; y: number }) { o.x = c.targetX; o.y = c.targetY; return o; },
        lmMbFrameHide() { copy.invisible = !w.lmMbPlayers.focusSeq; return 17; },
        lmWorldSkinKey(_c: TestCell, k: string) { return k || null; }
    };
    const originals: unknown[] = [
        w.lmMbFrameHide, w.lmWorldSkinKey, R.renderFrame, R._lmCellPack, R._lmJellyPack,
        R._resolveWebGLJellySkin, R.drawLegendWorldDeformedCanvasCell, R._lmGlCount
    ];
    const restored = () => assert.deepEqual([
        w.lmMbFrameHide, w.lmWorldSkinKey, R.renderFrame, R._lmCellPack, R._lmJellyPack,
        R._resolveWebGLJellySkin, R.drawLegendWorldDeformedCanvasCell, R._lmGlCount
    ], originals);
    return {
        w, R, LM, own, copy, fade, restored,
        step() { t += 16; assert.equal(R.renderFrame('frame-return'), 'frame-return'); },
        mode: (m: string) => { mode = m; },
        timeout: () => { if (timer) timer(); },
        cleared: () => cleared,
        calls: () => calls
    };
}
{
    const f = fixture(), trace = install(f.w);
    for (let i = 0; i < 35; i++) f.step();
    assert.equal(trace.status().frames, 30);
    assert.equal(trace.report(), null);
    f.w.lmMbPlayers.focusSeq = 1;
    f.w.multiboxPlayerEnabled = 1;
    f.step();
    f.mode('jelly');
    f.step();
    f.mode('abort');
    f.step();
    f.mode('circle');
    for (let i = 3; i < 90; i++) f.step();
    assert(!trace.active());
    const r = trace.report()!;
    assert.equal(r.frames.length, 120);
    assert.equal(r.reason, 'post-limit');
    assert.equal(r.restoreFailures, 0);
    assert.equal(r.hookSkips, 0);
    assert.equal(f.cleared(), 1);
    f.restored();
    const before = r.frames[29], a = r.frames[30], j = r.frames[31], ab = r.frames[32];
    assert(a.trigger);
    assert.equal(a.focus.source, 1);
    assert.equal(before.cells[1].hidden, true);
    assert.equal(a.cells[1].hidden, false);
    assert.equal(a.cells[0].gpu[0].instance![7], -1);
    assert.equal(a.cells[1].gpu[0].instance![7], 4);
    assert.equal(a.cells[1].gpu[0].instance![0], 1018);
    assert.equal(a.cells[0].canvas[0].gpuBefore, true);
    assert.equal(a.cells[2].canvas[0].nativeRemoved, true);
    assert(a.cells[2].removed);
    assert.equal(j.cells[1].gpu[0].kind, 'jelly');
    assert.equal(j.packs[0].draws, 2);
    assert.equal(j.cells[1].keys[1].layer, 4);
    assert.equal(ab.packs[0].result, -1);
    assert.equal(ab.cells[1].gpu.length, 0);
    assert.equal(ab.cells[1].canvas[0].gpuBefore, false);
    assert.equal(ab.backend!.kind, 'canvas-or-fallback');
    assert.equal(a.cells[0].name, a.cells[1].name);
    assert.equal(a.cells[1].skin, a.cells[1].keys[0].resolved);
    assert.notEqual(a.cells[0].ref[3], a.cells[1].ref[3]);
    const json = JSON.stringify(r);
    assert(!json.includes('private-nickname') && !json.includes('example.test') && !json.includes('token='));
    assert.equal(f.calls(), 125);
    f.step();
    assert.equal(f.calls(), 126);
    assert.equal(trace.report(), r);
}
{
    const f = fixture(), t = install(f.w);
    f.step();
    f.timeout();
    assert.equal(t.report()!.reason, 'timeout');
    assert(!t.report()!.triggered);
    f.restored();
}
{
    const f = fixture(), t = install(f.w);
    for (let i = 0; i < 110; i++) f.LM.cells.push({ ...f.copy, id: 100 + i, x: 1000 });
    f.step();
    const r = t.stop()!;
    assert.equal(r.frames[0].cells.length, 96);
    assert(r.frames[0].truncated.cells > 0);
    f.restored();
}
{
    const f = fixture(), old = f.w.lmMbFrameHide;
    Object.defineProperty(f.R, '_lmJellyPack', { writable: false, configurable: true, value: f.R._lmJellyPack });
    assert.throws(() => install(f.w));
    assert.equal(f.w.lmMbFrameHide, old);
    f.restored();
}
{
    const f = fixture(), t = install(f.w), replacement = () => 99;
    f.R._lmCellPack = replacement as unknown as typeof f.R._lmCellPack;
    const r = t.stop()!;
    assert.equal(r.restoreFailures, 0);
    assert.equal(f.R._lmCellPack, replacement);
}
{
    const f = fixture();
    f.R.renderFrame = () => { throw Error('original-error'); };
    const t = install(f.w);
    assert.throws(() => f.R.renderFrame(), /original-error/);
    assert(t.stop()!.frames[0].renderError);
}
console.log('mbtabtrace: bounds, frame/pack/canvas correlation, privacy, error propagation and restoration passed');
