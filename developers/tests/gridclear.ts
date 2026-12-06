/* Jelly point grid lifecycle (ogario/wasm_quadtree.js, LM.clearJellyIndex in ogario/ogario.v4.js):
 * the grid is one global object holding the points it indexed (and through point.parent their
 * cells). Checks that after a dense scene it lets them go and resets its stats when
 * - the next jelly frame is empty (LM.updateQuadtree with no cells),
 * - the world is flushed (the real LM.flushCellsData, ClearAll packet and connection change),
 * - a build throws half way and the JS fallback takes over,
 * - the tab is hidden,
 * and that the renderFrame jelly branches go through LM.clearJellyIndex().
 * #74 W4/W5: the Canvas2D fallbacks of the grid, the map border glow and the Expanding Land debris
 * reach the PixiJS stand-in layer where Canvas2D draws them (_lmPxRasterIn), not the #canvas bridge
 * over the map, help and under layers; the debug viewports go over the cells (layer 4).
 * Release is checked with WeakRefs and a forced GC; a control shows the check sees retention.
 * Usage: node developers/tests/gridclear.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import v8 = require('v8');
import vm = require('vm');
import benchDense = require('./bench-dense');
import sourceAst = require('./lib/source-ast');
const { readSource: _lmReadSource } = sourcePaths;
const B = benchDense;

v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc') as () => void;

const src = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
const srcAst = sourceAst.symbols(src, 'ogario.v4.js');
let failed = 0;
function check(name: string, ok: boolean, extra?: string): void {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  (' + extra + ')' : ''));
    if (!ok) failed++;
}
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
/* WeakRef targets stay alive until the current job ends: wait a turn, then collect. */
async function aliveCount(weak: Array<WeakRef<object>>): Promise<number> {
    await tick();
    gc();
    await tick();
    gc();
    let n = 0;
    for (const w of weak) if (w.deref() !== undefined) n++;
    return n;
}

interface JellyCellObj {
    points: Array<object>;
    _lmJp?: unknown;
    _lmJellyQtBuild?: number;
}
interface JellyEnv {
    LM: {
        cells: JellyCellObj[];
        quadtree: (unknown[] & { clear?(): void }) | null;
        prepareJellyCells(cells: JellyCellObj[], scratch: JellyCellObj[]): JellyCellObj[];
        updateQuadtree(jc: JellyCellObj[]): void;
        clearJellyIndex(): void;
        flushCellsData?: (preserve?: boolean) => void;
        _lmWorldReset?: (scope: string, why: string) => void;
        flushSpecsData?: () => void;
    };
    drawRender: { _jellyFrameId: number; _jellyCellsScratch?: JellyCellObj[] };
    WasmQuadTree: {
        size: number;
        stats(): { points: number; cells: number; nodes: number };
        ordOf(c: JellyCellObj): number;
    };
    Cell: new () => JellyCellObj;
    initWasm(): Promise<void>;
}

/* A dense scene built into the grid. Only WeakRefs to its cells and points leave this
 * function; LM.cells and the frame list are emptied again. */
function denseFrame(J: JellyEnv, scratch: JellyCellObj[], seed: number) {
    const cells = B.makeScene(J as unknown as Parameters<typeof B.makeScene>[0], 500, 0, seed);
    J.drawRender._jellyFrameId++;
    const jc = J.LM.prepareJellyCells(J.LM.cells, scratch);
    J.LM.updateQuadtree(jc);
    const weak: Array<WeakRef<object>> = [];
    for (let i = 0; i < jc.length; i += 7) { weak.push(new WeakRef(jc[i])); weak.push(new WeakRef(jc[i].points[0])); }
    const probe = jc[0];
    const st = J.WasmQuadTree.stats();
    const info = { cells: jc.length, points: st.points, gridCells: st.cells, nodes: st.nodes, ordBefore: J.WasmQuadTree.ordOf(probe), probe: new WeakRef(probe) };
    cells.length = 0;
    J.LM.cells = [];
    return { weak, info };
}
function statsZero(J: JellyEnv): boolean {
    const st = J.WasmQuadTree.stats();
    return st.points === 0 && st.cells === 0 && st.nodes === 0 && J.WasmQuadTree.size === 0;
}

/* The real LM.flushCellsData method and the world reset it calls (_lmWorldReset), run on the harness LM. */
function attachFlush(J: JellyEnv): void {
    const a = src.indexOf('        flushCellsData(preserveMapGeometry) {');
    const b = src.indexOf('        /* Spectator toggles', a);
    if (a < 0 || b < 0) throw new Error('flushCellsData not found in ogario.v4.js');
    const win: { multiboxPlayerEnabled?: number | null } = {};
    /* the page-level setter of the controlled multibox unit (ogario.v4.js lmSetMbUnit) */
    const holder = (new Function('LM', 'drawRender', 'spects', 'window', 'lmSetMbUnit', 'return {\n' + src.slice(a, b) + '};') as
        (lm: unknown, dr: unknown, sp: unknown[], w: unknown, fn: (u: number) => void) => { flushCellsData(preserve?: boolean): void; _lmWorldReset(scope: string, why: string): void })(
        J.LM, J.drawRender, [], win, (u: number) => { win.multiboxPlayerEnabled = +u || null; });
    J.LM.flushCellsData = holder.flushCellsData;
    J.LM._lmWorldReset = holder._lmWorldReset;
    J.LM.flushSpecsData = function () { };
}

(async function main() {
    /* ---- 1. dense -> empty frame ---- */
    {
        const J = B.loadJelly() as unknown as JellyEnv;
        await J.initWasm();
        const scratch: JellyCellObj[] = [];
        const s = denseFrame(J, scratch, 101);
        check('dense scene is indexed', s.info.points > 10000 && s.info.gridCells > 300 && s.info.ordBefore === 0, s.info.cells + ' cells, ' + s.info.points + ' points');
        scratch.length = 0;
        /* control: nothing but the grid holds the scene now, and the GC check sees that */
        const held = await aliveCount(s.weak);
        check('control: the built grid alone keeps the scene alive', held === s.weak.length, held + '/' + s.weak.length + ' alive');
        const abBefore = process.memoryUsage().arrayBuffers;
        J.LM.updateQuadtree([]);
        check('empty frame: LM.quadtree is null', J.LM.quadtree === null);
        check('empty frame: grid stats reset (points, cells, buckets)', statsZero(J), JSON.stringify(J.WasmQuadTree.stats()));
        const left = await aliveCount(s.weak);
        check('empty frame: every point and cell of the dense scene is released', left === 0 && s.info.probe.deref() === undefined, left + '/' + s.weak.length + ' alive');
        const abAfter = process.memoryUsage().arrayBuffers;
        check('empty frame: the typed buffers are kept for the next build', abAfter >= abBefore * 0.9, (abBefore / 1e6).toFixed(2) + ' MB -> ' + (abAfter / 1e6).toFixed(2) + ' MB');
        /* the next scene builds and answers again */
        const s2 = denseFrame(J, scratch, 102);
        check('a new scene after the clear is indexed', s2.info.points > 10000 && s2.info.ordBefore === 0);
        const abNext = process.memoryUsage().arrayBuffers;
        check('rebuild after the clear allocates no new point buffers', abNext <= abAfter * 1.1, (abNext / 1e6).toFixed(2) + ' MB');
        /* jelly switched off / renderFrame empty branch */
        J.LM.clearJellyIndex();
        scratch.length = 0;
        check('clearJellyIndex: stats reset', statsZero(J) && J.LM.quadtree === null);
        check('clearJellyIndex: scene released', (await aliveCount(s2.weak)) === 0);
        /* a cell from before the clear has no ordinal any more */
        const c = new J.Cell();
        c._lmJellyQtBuild = -1;
        check('ordOf of a cell not in the grid is -1', J.WasmQuadTree.ordOf(c) === -1);
    }

    /* ---- 2. dense -> flush (ClearAll packet and connection change) ---- */
    {
        const J = B.loadJelly() as unknown as JellyEnv;
        await J.initWasm();
        attachFlush(J);
        for (const mode of ['ClearAll packet flushCellsData(false)', 'connection flushCellsData()']) {
            const scratch: JellyCellObj[] = [];
            J.drawRender._jellyCellsScratch = scratch;
            const s = denseFrame(J, scratch, 201);
            /* the world arrays still hold the scene until the flush */
            J.LM.cells = scratch.slice();
            check(mode + ': dense scene indexed', s.info.points > 10000 && scratch.length > 300);
            if (mode.indexOf('(false)') >= 0) J.LM.flushCellsData!(false); else J.LM.flushCellsData!();
            check(mode + ': grid stats reset at once', statsZero(J), JSON.stringify(J.WasmQuadTree.stats()));
            check(mode + ': LM.quadtree null, LM.cells and the frame jelly list empty', J.LM.quadtree === null && J.LM.cells.length === 0 && scratch.length === 0);
            const left = await aliveCount(s.weak);
            check(mode + ': every point and cell of the old world is released', left === 0, left + '/' + s.weak.length + ' alive');
        }
    }

    /* ---- 3. build throws half way -> JS fallback ---- */
    {
        const J = B.loadJelly() as unknown as JellyEnv;
        await J.initWasm();
        const scratch: JellyCellObj[] = [];
        const s = denseFrame(J, scratch, 301);
        scratch.length = 0;
        /* a small scene whose 2nd cell's packed perimeter (the grid reads the points from it,
         * not from the point records) throws on its first read: the grid has then written the
         * first cell's points over the dense scene's and still counts the dense scene */
        const cells = B.makeScene(J as unknown as Parameters<typeof B.makeScene>[0], 40, 0, 302);
        J.drawRender._jellyFrameId++;
        const jc = J.LM.prepareJellyCells(J.LM.cells, scratch);
        const pc = jc[1], pj = pc._lmJp;
        let thrown = 0;
        Object.defineProperty(pc, '_lmJp', { configurable: true, enumerable: true, get() { if (!thrown) { thrown = 1; throw new Error('test: bad point'); } return pj; }, set(_v) { } });
        J.LM.updateQuadtree(jc);
        check('failed build: the rebuild threw and the JS fallback is the index', thrown === 1 && !!J.LM.quadtree && J.LM.quadtree !== (J.WasmQuadTree as unknown) && typeof J.LM.quadtree.some === 'function');
        check('failed build: grid stats reset', statsZero(J), JSON.stringify(J.WasmQuadTree.stats()));
        const left = await aliveCount(s.weak);
        check('failed build: the dense scene is no longer held by the grid', left === 0, left + '/' + s.weak.length + ' alive');
        /* the next normal build uses the grid again */
        delete pc._lmJp; pc._lmJp = pj;
        J.LM.updateQuadtree(jc);
        check('after a failed build the grid is used again', J.LM.quadtree === (J.WasmQuadTree as unknown) && J.WasmQuadTree.stats().points > 0);
        cells.length = 0;
    }

    /* ---- 4. tab hidden ---- */
    {
        const listeners: Array<() => void> = [];
        const doc = { hidden: false, addEventListener(type: string, fn: () => void) { if (type === 'visibilitychange') listeners.push(fn); } };
        (global as unknown as { document?: typeof doc }).document = doc;
        try {
            const J = B.loadJelly() as unknown as JellyEnv;
            await J.initWasm();
            const scratch: JellyCellObj[] = [];
            J.drawRender._jellyCellsScratch = scratch;
            const s = denseFrame(J, scratch, 401);
            const s2 = denseFrame(J, scratch, 402);
            check('hidden: one visibilitychange listener after several builds', listeners.length === 1, listeners.length + ' listener(s)');
            doc.hidden = false; listeners.forEach((f) => f());
            check('hidden: becoming visible keeps the grid', J.WasmQuadTree.stats().points > 10000 && scratch.length > 0);
            doc.hidden = true; listeners.forEach((f) => f());
            check('hidden: grid stats reset, frame jelly list emptied', statsZero(J) && J.LM.quadtree === null && scratch.length === 0);
            const left = (await aliveCount(s.weak)) + (await aliveCount(s2.weak));
            check('hidden: the last scene is released', left === 0, left + ' alive');
        } finally {
            delete (global as unknown as { document?: unknown }).document;
        }
    }

    /* ---- 5. renderFrame jelly branches clear the global grid ---- */
    {
        const a = src.search(/if\s*\(\s*defaultmapsettings\s*\.jellyPhisycs\s*\)\s*\{\s*\/\*\s*\n\s*\* Timed as one part/);
        const b = src.indexOf('PASS 3', a);
        const c = src.indexOf('Jelly was switched off.', b);
        const pass2 = a >= 0 && b > a ? src.slice(a, b) : '';
        const off = c > 0 ? src.slice(c, c + 400) : '';
        check('renderFrame: empty and failed collision build call LM.clearJellyIndex()', (pass2.match(/LM\.clearJellyIndex\(\);/g) || []).length === 2 && pass2.indexOf('LM.quadtree.clear()') < 0);
        check('renderFrame: jelly off calls LM.clearJellyIndex()', off.indexOf('LM.clearJellyIndex();') >= 0);
    }

    /* ---- 6. #74 W4/W5: renderFrame's fallbacks in the PixiJS layer of their Canvas2D place ---- */
    {
        const a = src.indexOf('\n        _lmPxRasterIn(');
        const b = src.indexOf('\n        },\n', a);
        const raster = a >= 0 && b > a ? src.slice(a + 1, b + 11) : '';
        interface RasterR { _lmPxRasterIn(k: number, paint: (ctx: unknown) => void): boolean; [k: string]: unknown }
        const log: string[] = [];
        const made: { cv: { width: number; height: number; _lmDrawn?: number } | null } = { cv: null };
        const M = { a: 2, b: 0, c: 0, d: 2, e: 900, f: 700 };
        const auxCtx = {
            setTransform(m: unknown) { log.push('setTransform:' + (m === M ? 'main' : JSON.stringify(m))); },
            clearRect(x: number, y: number, w: number, h: number) { log.push('clear:' + [x, y, w, h].join(' ')); },
            save() { log.push('save'); },
            restore() { log.push('restore'); }
        };
        const doc = { createElement: (t: string) => { log.push('create:' + t); made.cv = { width: 0, height: 0, getContext: () => auxCtx } as unknown as typeof made.cv; return made.cv; } };
        const R = vm.runInNewContext('({' + raster + '})', { document: doc }) as RasterR;
        const P: { inkCtx: unknown; ink: number; layerRaster?: unknown } = { inkCtx: null, ink: 0 };
        const main = { _lmPxInk: true, _lmPxInkOwner: P as unknown, getTransform: () => M };
        P.inkCtx = main;
        let standOk = true, spriteOk = true;
        const placed: number[][] = [];
        const stand = { L: {}, _close() { log.push('close'); }, _placeSprite(_sp: unknown, x: number, y: number, w: number, h: number, al: number) { placed.push([x, y, w, h, al]); log.push('place'); } };
        Object.assign(R, { _lmPixi: P, ctx: main, canvas: { width: 1600, height: 1200 }, canvasWidth: 800, canvasHeight: 600, scale: 0.5, camX: 100, camY: -50,
            _lmPixiCtxFor: (k: number) => { log.push('layer:' + k); return standOk ? stand : null; },
            _lmPixiFxSprite: (L: unknown, pic: unknown) => (spriteOk && L === stand.L && pic === made.cv ? {} : null) });
        let painted: unknown[] = [];
        const paint = (ctx: unknown) => { painted.push(ctx); log.push('paint'); };
        const drawn = R._lmPxRasterIn(1, paint);
        const aux = made.cv;
        const at = placed[0] || [];
        const scr = at.length ? [800 / 2 + (at[0] - 100) * 0.5, 600 / 2 + (at[1] + 50) * 0.5, at[2] * 0.5, at[3] * 0.5] : [];
        check('W4: a fallback is painted on a canvas of #canvas\'s size with #canvas\'s transform, not on #canvas',
            drawn && painted.length === 1 && painted[0] === auxCtx && !!aux && aux.width === 1600 && aux.height === 1200 && aux._lmDrawn === 1 &&
            log.indexOf('setTransform:main') > log.indexOf('save') && log.indexOf('paint') > log.indexOf('setTransform:main') && log.indexOf('restore') > log.indexOf('paint'),
            log.join(','));
        check('W4: ... and shown as one picture of the whole screen in the stand-in layer asked for, after the layer\'s earlier batches',
            log.indexOf('layer:1') >= 0 && log.indexOf('close') < log.indexOf('place') && log.indexOf('close') > log.indexOf('paint') &&
            scr.length === 4 && scr.every((v, i) => Math.abs(v - [0, 0, 800, 600][i]) < 1e-9) && at[4] === 1, JSON.stringify(at) + ' -> ' + JSON.stringify(scr));
        const tryNo = (what: () => void, undo: () => void): boolean => { painted = []; log.length = 0; what(); const r = R._lmPxRasterIn(0, paint); undo(); return r === false && painted.length === 0; };
        const noInk = tryNo(() => { P.ink = 2; }, () => { P.ink = 0; });
        const noOwner = tryNo(() => { main._lmPxInkOwner = {}; }, () => { main._lmPxInkOwner = P; });
        const noLayer = tryNo(() => { standOk = false; }, () => { standOk = true; });
        const noPixi = tryNo(() => { R._lmPixi = null; }, () => { R._lmPixi = P; });
        painted = [];
        spriteOk = false;
        const noSprite = R._lmPxRasterIn(0, paint) === false;
        spriteOk = true;
        check('W4: not drawn there (the caller paints on #canvas as before) with ink already on #canvas, a context not proved ours, no stand-in layer or no PixiJS',
            noInk && noOwner && noLayer && noPixi && noSprite, [noInk, noOwner, noLayer, noPixi, noSprite].join());
        const names = /const layerNames: readonly LmFxLayerName\[\] = \['bg', 'map', 'help', 'under', 'over'\];|layerNames = \['bg', 'map', 'help', 'under', 'over'\];/.test(src);
        const rf = srcAst.through('renderFrame', '_lmFrameDebug');
        const food = rf.search(/this\.drawFood\s*\(/), debris = rf.search(/!\(this\._lmPixi\s*&&\s*this\._lmPxRasterIn\s*\(3,\s*\(dc\)\s*=>\s*this\.drawLegendWorldMapDebris\s*\(dc\)\)\)/), ghosts = rf.search(/this\.drawGhostCells\s*\(/);
        check('W4: the grid fallbacks go to layer 0 (bg), the border glow fallback to layer 1 (map), the debris fallback to layer 3 (under, after the food, before the ghosts)',
            names && (rf.match(/this\._lmPixi\s*&&\s*this\._lmPxRasterIn\s*\(0,\s*\(gc\)\s*=>\s*this\.drawGrid\s*\(gc\)\)/g) || []).length === 2 &&
            /if\s*\(_bBorderCtx\)\s+_bDraw\s*\(_bBorderCtx\);\s+else if\s*\(!\(this\._lmPixi\s*&&\s*this\._lmPxRasterIn\s*\(1,\s*_bDraw\)\)\)\s+_bDraw\s*\(this\.ctx\);/.test(rf) &&
            food > 0 && debris > food && ghosts > debris, [names, food, debris, ghosts].join());
        const vp = rf.search(/this\._lmPixiWith\s*\(4,\s*'drawViewPorts',\s*null\)/), pings = rf.search(/this\.drawLmPings\s*\(_lmFxCtx\);/);
        check('W5 (D4): the debug viewports go over the cells, last in PixiJS\'s layer over them (4), as Canvas2D draws them after the pings',
            vp > 0 && pings > 0 && vp > pings && rf.indexOf("_lmPixiWith(3, 'drawViewPorts'") < 0, [vp, pings].join());
    }

    if (failed) { console.log(failed + ' check(s) failed'); process.exit(1); }
    console.log('gridclear: all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
