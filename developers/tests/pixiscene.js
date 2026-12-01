/* Branch pixi-renderer: the PixiJS renderer switch, its lazy load and the default path (quick, no
 * Chrome, no PixiJS run). Checks
 * - the vendored bundle (LMexpress/vendor/pixi-8.23.0.min.js: pinned bytes, no source map line,
 *   its MIT notice) is loaded by no <script> tag, only by L.load('pixi') when the PixiJS renderer
 *   is chosen (feature-loaders.js and _lmPixiStart), and the render-pixi-*.js files are in every
 *   load list in the same place (between render-webgl-cells.js and render-frame.js);
 * - the choice: ?renderer=pixi (remembered in localStorage.lmRenderer), ?renderer=<other> forgets
 *   it, the default is the current renderer;
 * - the default path is untouched: setCanvas without PixiJS calls initWebGL and initGridWebGL and
 *   makes no PixiJS canvas; with PixiJS it makes neither context and puts its canvas (taps pass:
 *   pointer-events none) in the place of glCanvas;
 * - the gate reasons (_lmPixiCan, GLW ids), the frame start (layers hidden, the lazy start), the
 *   present (#canvas seen through the bridge only while PixiJS draws) and the fallback to the
 *   default renderer when PixiJS cannot run;
 * - one instance writer and one shader for both backends (_lmCellPack, _lmGlslCell / Grid / Food).
 * node developers/tests/pixiscene.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const root = path.join(__dirname, '..', '..');
const R = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
let failed = 0;
const check = (name, ok, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  (' + extra + ')' : '')); if (!ok) failed++; };

/* ---- the vendored bundle ---- */
const VENDOR = 'LMexpress/vendor/pixi-8.23.0.min.js';
/* (as committed and served: LF line ends; a checkout with core.autocrlf has CRLF in the working tree) */
const bundle = Buffer.from(fs.readFileSync(path.join(root, VENDOR)).toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
/* dist/pixi.min.js of pixi.js@8.23.0 (npm integrity sha512-RkWSwo+mAR0d...) without its last line
 * "//# sourceMappingURL=pixi.min.js.map" */
check('vendored PixiJS 8.23.0: the pinned bytes', crypto.createHash('sha256').update(bundle).digest('hex') === '53b3b4e1f362ab1d4a3ba3cc0c09c225ca7169e7e570d6ce82937a94fab8477e');
/* its top level: the esbuild helpers mL, L2, gL, _L, $2, k2 (also page globals of a classic script)
 * and var PIXI = (function (d) { ... })({}) */
const head = bundle.toString('latin1').slice(0, bundle.toString('latin1').indexOf('var PIXI=(function(d){'));
/* (the head only defines those helpers: run alone, it leaves them in an empty context) */
const headCtx = vm.createContext({ Object: Object });
vm.runInContext(head, headCtx);
const tops = Object.keys(headCtx).filter((k) => k !== 'Object');
check('vendored PixiJS: no source map line; its globals PIXI and the 6 bundler helpers', !/sourceMappingURL/.test(bundle.toString('latin1')) && head.length > 0 && head.length < 700 &&
    JSON.stringify(tops) === JSON.stringify(['mL', 'L2', 'gL', '_L', '$2', 'k2']), tops.join(' '));
/* no Legend Mod script uses those names (a page global of LM would be overwritten when PixiJS loads) */
const lmJs = [];
(function walk(d) {
    for (const f of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
        const p = d + '/' + f.name;
        if (f.isDirectory()) { if (!/^(vendor|bots|node_modules)$/.test(f.name)) walk(p); } else if (/\.js$/.test(f.name) && !/\.min\.js$/.test(f.name)) lmJs.push(p);
    }
})('LMexpress');
const clash = lmJs.filter((p) => /(^|[^\w$.'"])(mL|L2|gL|_L|\$2|k2)\s*(=[^=]|\()/.test(R(p)));
check('no Legend Mod script defines or calls those helper names', clash.length === 0, clash.join(' '));

const lic = R('LMexpress/vendor/pixi-8.23.0.LICENSE.txt');
check('its MIT notice is shipped', /The MIT License/.test(lic) && /Copyright \(c\) 2013-2023 Mathew Groves, Chad Engler/.test(lic));
check('lib/README lists it', /pixi-8\.23\.0\.min\.js/.test(R('lib/README.md')));

/* ---- load lists ---- */
const FILES = ['render-webgl-cells.js', 'render-pixi-init.js', 'render-pixi-cells.js', 'render-pixi-text.js', 'render-pixi-world.js', 'render-pixi-fx.js', 'render-frame.js'];
for (const page of ['play.html', 'LMexpress/LMexpress.html', 'LMexpress/engine/ogario.v4.js']) {
    const s = R(page);
    const at = FILES.map((f) => s.indexOf('render/' + f));
    check(page + ': render-pixi-init, -cells, -text, -world, -fx between render-webgl-cells.js and render-frame.js', at.every((v, i) => v > 0 && (i === 0 || v > at[i - 1])));
    check(page + ': no <script> tag for the PixiJS bundle (lazy only)', s.indexOf('pixi-8.23.0') < 0);
}

/* ---- the lazy load in feature-loaders.js ---- */
const fl = R('LMexpress/engine/core/loader/feature-loaders.js');
const flA = fl.indexOf('var _lmPxDr = window.drawRender;'), flB = fl.indexOf('L.load(\'pixi\', _lmPxDr._lmPixiUrl);\n    }', flA);
check('feature-loaders.js: one L.load(\'pixi\'), outside the shared lm-loader bootstrap block',
    flA > 0 && flB > flA && fl.split("L.load('pixi'").length === 2 && fl.indexOf('/* lm-loader bootstrap (end) */') < flA);
const lazySrc = fl.slice(flA, flB + 'L.load(\'pixi\', _lmPxDr._lmPixiUrl);\n    }'.length);
function lazyRun(want, accel, havePixi) {
    const calls = [];
    const win = { drawRender: { _lmPixiWanted: () => want, _lmPixiUrl: 'U' }, defaultmapsettings: { webgl2Acceleration: accel } };
    if (havePixi) win.PIXI = {};
    vm.runInNewContext(lazySrc, { window: win, L: { load: (id, url) => calls.push(id + ' ' + url) } });
    return calls;
}
check('lazy load: not chosen -> PixiJS not loaded', lazyRun(false, true).length === 0);
check('lazy load: chosen -> L.load(\'pixi\', drawRender._lmPixiUrl) once', JSON.stringify(lazyRun(true, true)) === '["pixi U"]');
check('lazy load: chosen but WebGL acceleration off -> not loaded', lazyRun(true, false).length === 0);
check('lazy load: already there -> not loaded again', lazyRun(true, true, true).length === 0);

/* ---- the render-pixi-*.js methods in a stand-in drawRender ---- */
function makeStorage(init) {
    const m = new Map(Object.entries(init || {}));
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
}
function el(tag) {
    const e = { tagName: tag.toUpperCase(), style: { cssText: '', filter: '' }, children: [], parentNode: null, listeners: {},
        appendChild(c) { c.parentNode = e; e.children.push(c); return c; },
        removeChild(c) { e.children.splice(e.children.indexOf(c), 1); c.parentNode = null; },
        addEventListener(k, f) { (e.listeners[k] = e.listeners[k] || []).push(f); },
        getContext() { return { canvas: e }; }, width: 0, height: 0 };
    return e;
}
/* a fresh page: window, document with #canvas in a parent, and the render-pixi files merged */
function page(query, storage) {
    const parent = el('div'), main = el('canvas');
    main.id = 'canvas';
    parent.appendChild(main);
    const ls = storage || makeStorage();
    const win = { localStorage: ls, getParameterByName2: (n) => { const m = new RegExp('[?&]' + n + '=([^&#]*)').exec(query || ''); return m ? m[1] : ''; } };
    win.drawRender = {};
    win._lmMergeDescriptors = (t, s) => Object.defineProperties(t, Object.getOwnPropertyDescriptors(s));
    const ctx = vm.createContext({ window: win, document: { createElement: el, getElementById: (id) => (id === 'canvas' ? main : null) }, localStorage: ls,
        defaultmapsettings: { webgl2Acceleration: true, glAntialias: true }, console: { warn() { }, error() { }, log() { } }, Promise, performance: { now: () => 0 }, LM: {} });
    for (const f of ['render-pixi-init.js', 'render-pixi-cells.js', 'render-pixi-text.js', 'render-pixi-world.js', 'render-pixi-fx.js']) vm.runInContext(R('LMexpress/engine/core/render/' + f), ctx, { filename: f });
    return { win, ctx, dr: win.drawRender, main, parent, ls };
}

/* the choice */
let p = page('');
check('no query, nothing remembered: the default renderer', p.dr._lmPixiWanted() === false);
const ls = makeStorage();
p = page('?renderer=pixi', ls);
check('?renderer=pixi: PixiJS, remembered', p.dr._lmPixiWanted() === true && ls.getItem('lmRenderer') === 'pixi');
p = page('', ls);
check('next page without a query: PixiJS again (localStorage.lmRenderer)', p.dr._lmPixiWanted() === true);
p = page('?renderer=webgl', ls);
check('?renderer=webgl: the default renderer, the choice forgotten', p.dr._lmPixiWanted() === false && ls.getItem('lmRenderer') === null);
p = page('', ls);
check('and stays forgotten', p.dr._lmPixiWanted() === false);
const badLs = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
check('storage blocked: the query alone decides', page('?renderer=pixi', badLs).dr._lmPixiWanted() === true && page('', badLs).dr._lmPixiWanted() === false);

/* setCanvas: the real method of render-webgl-init.js with stand-ins for what it calls */
const init = R('LMexpress/engine/core/render/render-webgl-init.js');
const scA = init.indexOf('        setCanvas() {'), scB = init.indexOf('\n        },\n', scA);
const setCanvasSrc = init.slice(scA + 8, scB + 10);
function runSetCanvas(query) {
    const pg = page(query, makeStorage());
    const calls = [];
    ['initWebGL', 'initGridWebGL', 'initOverlayCanvas', 'resetDeathScreen'].forEach((k) => { pg.dr[k] = () => calls.push(k); });
    vm.runInContext('window.__sc = ({' + setCanvasSrc + '}).setCanvas;', pg.ctx);
    pg.win.__sc.call(pg.dr);
    return { pg, calls };
}
let r = runSetCanvas('');
check('default: setCanvas makes the gl and gridGl contexts as before, no PixiJS canvas',
    r.calls.join() === 'initWebGL,initGridWebGL,initOverlayCanvas,resetDeathScreen' && !r.pg.dr._lmPixi && !r.pg.dr.pixiCanvas && r.pg.parent.children.length === 1);
r = runSetCanvas('?renderer=pixi');
const pc = r.pg.dr.pixiCanvas;
check('PixiJS: no gl / gridGl context, its canvas in the place of glCanvas',
    r.calls.join() === 'initOverlayCanvas,resetDeathScreen' && pc && r.pg.dr.glCanvas === pc && r.pg.parent.children[1] === pc && r.pg.dr._lmPixi.state === 'idle');
check('PixiJS canvas: taps pass to #canvas (pointer-events none), nothing hidden', /pointer-events:none/.test(pc.style.cssText) && !/display:none|visibility:hidden/.test(pc.style.cssText));

/* the gate reasons and the GLW ids */
const glw = vm.runInNewContext('({' + init.slice(init.indexOf('        GLW: {'), init.indexOf('        _lmNoGL(why) {')) + '})');
check('GLW: PIXI_LOADING, PIXI, PIXI_TODO named (pixiLoading, pixi, pixiTodo), every id one name',
    glw.GLW_IDS[glw.GLW.PIXI_LOADING] === 'pixiLoading' && glw.GLW_IDS[glw.GLW.PIXI] === 'pixi' && glw.GLW_IDS[glw.GLW.PIXI_TODO] === 'pixiTodo' &&
    Object.keys(glw.GLW).every((k) => typeof glw.GLW_IDS[glw.GLW[k]] === 'string') && new Set(glw.GLW_IDS).size === glw.GLW_IDS.length && glw.GLW_IDS.length <= 31);
const D = r.pg.dr, P = D._lmPixi;
D.GLW = glw.GLW;
check('gate: PixiJS chosen, not started -> pixiLoading', D._lmPixiCan() === glw.GLW.PIXI_LOADING);
P.state = 'loading';
check('gate: loading -> pixiLoading', D._lmPixiCan() === glw.GLW.PIXI_LOADING);
P.state = 'ready';
check('gate: ready without the body mesh -> notReady', D._lmPixiCan() === glw.GLW.NOT_READY);
P.cells = {};
check('gate: ready -> 0 (the rules of canUseWebGLScene decide)', D._lmPixiCan() === 0);
P.lost = true;
check('gate: context lost -> contextLost', D._lmPixiCan() === glw.GLW.LOST);
P.lost = false;

/* frame start: the lazy start and the layers hidden */
const starts = [];
D._lmPixiStart = () => starts.push(1);
P.state = 'idle';
r.pg.ctx.defaultmapsettings.webgl2Acceleration = false;
D._lmPixiFrameStart();
check('frame start with WebGL acceleration off: PixiJS not started', starts.length === 0);
r.pg.ctx.defaultmapsettings.webgl2Acceleration = true;
P.parts = [{ visible: true }, { visible: true }];
D._lmPixiFrameStart();
check('frame start with WebGL acceleration on: started once, every layer hidden until drawn', starts.length === 1 && P.parts.every((m) => !m.visible));

/* present: #canvas through the bridge only while PixiJS draws */
const renders = [];
P.renderer = { render: (o) => renders.push(o), resize() { } };
P.bridge = { sprite: { visible: true } };
D._lmPixiBridgeSync = () => renders.push('sync');
D.canvas = r.pg.main;
P.state = 'loading';
D._lmPixiPresent();
check('present while loading: nothing drawn, #canvas shown as it is', renders.length === 0 && D.canvas.style.filter === '');
P.state = 'ready';
/* (a frame that drew on #canvas) */
P.ink = 3;
D._lmPixiPresent();
check('present when ready: bridge then one stage render; #canvas seen through the bridge (filter opacity(0), taps kept)',
    renders.length === 2 && renders[0] === 'sync' && renders[1].container === P.stage && renders[1].clear === true && D.canvas.style.filter === 'opacity(0)');
r.pg.ctx.defaultmapsettings.webgl2Acceleration = false;
D._lmPixiPresent();
check('present with WebGL acceleration off: #canvas shown again', renders.length === 2 && D.canvas.style.filter === '');
r.pg.ctx.defaultmapsettings.webgl2Acceleration = true;
P.ink = 0;
D._lmPixiPresent();
check('present of a frame that drew nothing on #canvas (it is cleared at the frame start): no upload, the bridge hidden, one stage render',
    renders.length === 3 && renders[2].container === P.stage && P.bridge.sprite.visible === false && D.canvas.style.filter === 'opacity(0)');

/* the #canvas counter: a drawImage of an off-screen cell (P.inkClip) that covers no canvas pixel is
 * not ink; anything that may reach the canvas still is (part inside, shadow, rotation, other calls) */
{
    const IP = {}, M = { a: 2, b: 0, c: 0, d: 2, e: 0, f: 0 }, cv = { width: 200, height: 100 };
    const ic = { canvas: cv, shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, globalCompositeOperation: 'source-over', filter: 'none',
        getTransform: () => M, drawImage() { }, fill() { } };
    cv.getContext = () => ic;
    D._lmPixiInk.call(Object.assign(Object.create(D), { canvas: cv }), IP);
    const img = { width: 10, height: 10 };
    const ink = (fn) => { IP.ink = 0; IP.inkOff = 0; fn(); return IP.ink + '/' + IP.inkOff; };
    const res = [
        ink(() => { IP.inkClip = true; ic.drawImage(img, -20, 5, 10, 10); }),
        ink(() => { IP.inkClip = false; ic.drawImage(img, -20, 5, 10, 10); }),
        ink(() => { IP.inkClip = true; ic.drawImage(img, -8, 5, 10, 10); }),
        ink(() => { IP.inkClip = true; ic.drawImage(img, 101, 5); }),
        ink(() => { IP.inkClip = true; ic.drawImage(img, 0, 0, 10, 10, 50, 51, 10, 10); }),
        ink(() => { IP.inkClip = true; ic.drawImage(img, -12, 5, 10, 10); }),
        ink(() => { IP.inkClip = true; ic.shadowBlur = 4; ic.drawImage(img, -12, 5, 10, 10); ic.shadowBlur = 0; }),
        ink(() => { IP.inkClip = true; ic.shadowBlur = 4; ic.drawImage(img, -20, 5, 10, 10); ic.shadowBlur = 0; }),
        ink(() => { IP.inkClip = true; ic.shadowOffsetX = 30; ic.drawImage(img, -20, 5, 10, 10); ic.shadowOffsetX = 0; }),
        ink(() => { IP.inkClip = true; ic.globalCompositeOperation = 'copy'; ic.drawImage(img, -20, 5, 10, 10); ic.globalCompositeOperation = 'source-over'; }),
        ink(() => { IP.inkClip = true; M.c = 4; ic.drawImage(img, -20, 5, 10, 10); M.c = 0; }),
        ink(() => { IP.inkClip = true; ic.fill(); })
    ].join(' ');
    check('#canvas ink: a drawImage off the canvas while P.inkClip is not counted; partly inside, without the flag, a shadow or composite reaching it, a rotation onto it, a fill are',
        res === '0/1 1/0 1/0 0/1 0/1 0/1 1/0 0/1 1/0 1/0 1/0 1/0', res);
}

/* PixiJS cannot run: the default renderer is set up */
r = runSetCanvas('?renderer=pixi');
const fcalls = [];
['initWebGL', 'initGridWebGL', 'initOverlayCanvas', 'resizeCanvas'].forEach((k) => { r.pg.dr[k] = () => fcalls.push(k); });
r.pg.dr._lmPixiFail(new Error('PixiJS gave no WebGL2 renderer'));
check('PixiJS fails: its canvas removed, glCanvas free, the default WebGL renderer set up',
    !r.pg.dr._lmPixi && !r.pg.dr.glCanvas && r.pg.parent.children.length === 1 && fcalls.join() === 'initWebGL,initGridWebGL,initOverlayCanvas,resizeCanvas');

/* ---- one implementation: shaders and instance writers shared ---- */
const cells = R('LMexpress/engine/core/render/render-webgl-cells.js'), pcells = R('LMexpress/engine/core/render/render-pixi-cells.js');
const pworld = R('LMexpress/engine/core/render/render-pixi-world.js'), shaders = R('LMexpress/engine/core/render/render-webgl-shaders.js');
const land = R('LMexpress/engine/core/render/render-webgl-land.js');
check('the WebGL batch and the PixiJS scene use the one instance writer (_lmCellPack)',
    /this\._lmCellPack\(cellsArray, data, this\.glCellMaxInstances, false\)/.test(cells) && /this\._lmCellPack\(cellsArray, P\.cellData, P\.cellMax, /.test(pcells));
check('the same GLSL: initWebGL and the body mesh (_lmGlslCell), initGridWebGL and the grid quad (_lmGlslGrid), the food program and the food mesh (_lmGlslFood)',
    /this\._lmGlslCell\(\)\.vs/.test(shaders) && /this\._lmGlslCell\(\)/.test(pcells) && /this\._lmGlslGrid\(\)\.vs/.test(init) && /this\._lmGlslGrid\(\)/.test(pworld) &&
    /self\._lmGlslFood\(\)\.vs/.test(land) && /this\._lmGlslFood\(\)/.test(pworld) && !/#version 300 es/.test(pcells + pworld));
check('the same grid uniforms (_lmGridUniforms) and food instances (_lmFoodPrep / _lmFoodFill)',
    /var U = this\._lmGridUniforms\(\);/.test(shaders) && /this\._lmGridUniforms\(\)/.test(pworld) &&
    /this\._lmFoodPrep\(list\)/.test(land) && /this\._lmFoodFill\(T, S\)/.test(land) && /this\._lmFoodPrep\(list\)/.test(pworld) && /this\._lmFoodFill\(T, S\)/.test(pworld));
check('the render-pixi files touch PIXI only inside methods (nothing at load time)',
    [R('LMexpress/engine/core/render/render-pixi-init.js'), pcells, pworld, R('LMexpress/engine/core/render/render-pixi-text.js')].every((s) => !/^\s{0,4}(var|const|let)?\s*\w*\s*=?\s*(window\.)?PIXI\b/m.test(s)));

/* ---- P3: the labels and marks ---- */
const text = R('LMexpress/engine/core/render/render-webgl-text.js'), ptext = R('LMexpress/engine/core/render/render-pixi-text.js');
check('labels: one atlas GLSL (_lmGlslTextAtlas) and one cell pass (_lmTextPassCells) for both backends',
    /var glsl = this\._lmGlslTextAtlas\(banks\)/.test(text) && /this\._lmGlslTextAtlas\(banks\)/.test(ptext) &&
    (text.match(/this\._lmTextPassCells\(cells\)/g) || []).length === 1 && /this\._lmTextPassCells\(cellsArray\)/.test(ptext) && !/#version 300 es/.test(ptext));
/* _lmTextGl / _lmTextOk / _lmTextFlush of render-webgl-text.js on stand-ins */
const method = (src, name) => { const a = src.indexOf('        ' + name + '('), b = src.indexOf('\n        },\n', a); return src.slice(a + 8, b + 10); };
const T = vm.runInNewContext('({' + [method(text, '_lmTextGl'), method(text, '_lmTextOk'), method(text, '_lmTextFlush')].join(',') + '})', { defaultSettings: {}, lmTextAtlasUnit: (b) => b });
const fakeGl = { id: 'gl' };
T.gl = fakeGl; T.glTextProgram = {};
check('labels, default renderer: the atlas lives on gl, the text program decides (unchanged)', T._lmTextGl() === fakeGl && T._lmTextOk() === true && (T.glTextProgram = null, T._lmTextOk() === false));
T.gl = null; T.glTextProgram = null;
check('labels, no renderer: no context, no labels', T._lmTextGl() === null && T._lmTextOk() === false);
const segs = [];
T._lmPixi = { text: true, lost: false, gl: { id: 'pixi' } };
T._lmPixiTextSeg = (n, al) => segs.push([n, al]);
check('labels, PixiJS: the atlas on its context (marked for a state reset before PixiJS draws)', T._lmTextGl() === T._lmPixi.gl && T._lmPixi.rawGl === true && T._lmTextOk() === true);
T._lmTextBatchN = 3;
T._lmTextFlush(0.5);
check('labels, PixiJS: a flushed batch becomes a label mesh of the frame (nothing drawn on a raw program)', JSON.stringify(segs) === '[[3,0.5]]' && T._lmTextBatchN === 0);
T._lmPixi.lost = true;
check('labels, PixiJS with its context lost: none', T._lmTextGl() === null && T._lmTextOk() === false);
check('labels, PixiJS: a label without an atlas slot keeps the frame on Canvas2D; the pass resets PixiJS state after its raw uploads',
    /if \(!this\.gl\) \{\n\s+if \(this\._lmPixi\) this\._lmPixiTextMiss = true;/.test(text) && /P\.renderer\.resetState\(\)/.test(ptext) && /if \(this\._lmPixiTextReady\(\) && !this\.drawPixiTextPass\(cellsArray(, ordJ)?\)\)/.test(pcells));

/* ---- P5: the helper rings ---- */
const shapes = R('LMexpress/engine/core/render/render-webgl-shapes.js');
check('helper rings: one GLSL (_lmGlslHelperRings) and one instance writer (_lmRingsPack) for gridGl and PixiJS',
    /var ringGlsl = this\._lmGlslHelperRings\(\)/.test(shapes) && /this\._lmGlslHelperRings\(\)/.test(pworld) &&
    /var count = this\._lmRingsPack\(data, 5000,/.test(shapes) && /this\._lmRingsPack\(P\.ringData, 5000,/.test(pworld));
check('helper rings: drawn by PixiJS under the food while it draws (food can stay on it), else gridGl / Canvas2D as before',
    /if \(this\._lmPixi && this\._lmPixi\.rings && this\._lmPixiActive\(\)\) \{\n\s+return this\.drawPixiRings\(/.test(shapes.replace(/\r\n/g, '\n')) &&
    /\['bg', 'grid', 'map', 'rings', 'help', 'food', 'debris', 'under', 'bridge', 'bands', 'cells', 'text', 'over'\]/.test(R('LMexpress/engine/core/render/render-pixi-init.js')));
check('gridGl layers (grid, rings, food, debris): each mesh with its blend (premultiplied gridGl, _lmGlBlend 1: normal-npm) into one render texture shown premultiplied (normal)',
    /'grid', 'rings', 'food', 'debris'\]\.forEach/.test(pworld) && (pworld.match(/blendMode = 'normal-npm'/g) || []).length === 5 &&
    /sp\.blendMode = 'normal';/.test(pworld) && /RenderTexture\.create/.test(pworld) && !/blendMode = 'lm-|blendModesMap/.test(pworld));
/* ---- P2: the skins ---- */
const S2 = vm.runInNewContext('({' + [method(shaders, '_lmSkinGl'), method(shaders, '_lmGlSkinArrayMake'), method(shaders, '_lmGlSkinRelease')].join(',') + '})', { lmSkinLayersNew: (n) => ({ max: n }), WeakMap });
const glCalls = [];
const fakeGl2 = new Proxy({ TEXTURE_2D_ARRAY: 1, RGBA8: 2, TEXTURE_MIN_FILTER: 3, TEXTURE_MAG_FILTER: 4, TEXTURE_WRAP_S: 5, TEXTURE_WRAP_T: 6, LINEAR: 7, CLAMP_TO_EDGE: 8 },
    { get: (t, k) => (k in t ? t[k] : (...a) => { glCalls.push(k); return k === 'createTexture' ? { raw: true } : undefined; }) });
S2.gl = fakeGl2;
check('skins, default renderer: the arrays on gl, made with texStorage3D (unchanged)', S2._lmSkinGl() === fakeGl2 &&
    (S2._lmGlSkinArrayMake(fakeGl2), glCalls.includes('texStorage3D') && S2.glSkinArray.raw === true && S2.glSkinMaxLayers === 128));
S2.gl = null;
glCalls.length = 0;
const destroyed = [];
S2._lmPixi = { skins: true, lost: false, gl: fakeGl2 };
S2._lmPixiTexArray = (w, h, n) => ({ src: { w, h, n, destroy() { destroyed.push(n); } }, tex: { pixi: true } });
S2._lmGlSkinArrayMake(S2._lmSkinGl());
check('skins, PixiJS: the first array a PixiJS texture array source (its GL texture, no texStorage3D), marked for a state reset',
    S2.glSkinArray.pixi === true && !glCalls.includes('texStorage3D') && S2._lmSkinSrc[0].n === 128 && S2._lmPixi.rawGl === true);
S2._lmGlSkinRelease();
check('skins, PixiJS: released by PixiJS (the source destroyed), the maps emptied', destroyed.join() === '128' && S2.glSkinArray === null && S2._lmSkinSrc === null);
check('skins, PixiJS: the body mesh takes skins once the arrays exist (same _lmCellPack, both samplers bound to the sources)',
    /this\._lmCellPack\(cellsArray, P\.cellData, P\.cellMax, !this\.glSkinArray\)/.test(pcells) && /res\.u_skinArray = s0/.test(pcells) && /res\.u_skinArray2 = s1/.test(pcells));
/* ---- P4: jelly ---- */
check('jelly: one GLSL (_lmGlslJelly) and one vertex/index writer (_lmJellyPack) for the WebGL submit and the PixiJS meshes',
    /var jellyVS = this\._lmGlslJelly\(\)\.fillVs;/.test(cells) && /var jellyN = this\._lmJellyPack\(cellsArray\);/.test(cells) &&
    /this\._lmGlslJelly\(\)/.test(pcells) && /var jn = this\._lmJellyPack\(cellsArray\);/.test(pcells) && !/#version 300 es/.test(pcells));
check('jelly: without gl only the arrays grow (no GL buffer calls), with gl as before',
    /var gl =\s+this\.gl;\s+if \(\s+!gl && !this\._lmPixi\s+\)/.test(cells.replace(/\r\n/g, '\n')) && /if \(gl\) gl\.bufferData\(/.test(cells));
check('jelly: PixiJS draws it with LEQUAL around its meshes and the bands without depth writes',
    /depthFunc\(r\.gl\.LEQUAL\)[\s\S]*P\.jellyFill = make\(false\)[\s\S]*depthFunc\(r\.gl\.LESS\)/.test(pcells) && /st\.depthMask = !stroke;/.test(pcells));
/* ---- the opponent-colour bands off #canvas ---- */
const cm = R('LMexpress/engine/core/world/cell-model.js');
check('opponent bands: one rule (_lmOppBand) for Cell.draw and the PixiJS band mesh; Cell.draw leaves them out in a frame PixiJS drew them',
    /var _lmBand = drawRender\._lmOppBand\(this\);\s+if \(_lmBand && drawRender\._lmOppBandsAt !== drawRender\._glSkinFrame\)/.test(cm) &&
    /var col = this\._lmOppBand\(c\);/.test(pcells) && /this\._lmOppBandsAt = frame;/.test(pcells) && !/oppColors && !defaultmapsettings\.oppRings && !this\.isFood && !defaultmapsettings\.cellContours && LM\.gameMode != ":teams" && this\.oppColor\) \{\s+style\.save\(\);\s+style\.beginPath\(\);\s+style\.arc\(this\.x, this\.y, y \+ 5/.test(cm));
/* ---- P5 / P6 / P8: what Canvas2D drew around the cells, the background and the land ---- */
const pfx = R('LMexpress/engine/core/render/render-pixi-fx.js'), frameSrc = R('LMexpress/engine/core/render/render-frame.js');
check('one GLSL for both backends: the line (_lmGlslLine), bubble (_lmGlslBubble), multibox ring (_lmGlslMbRing) and land material (_lmGlslElMap) programs',
    /var lineGlsl = this\._lmGlslLine\(\)/.test(shaders) && /var bubbleGlsl = this\._lmGlslBubble\(\)/.test(shaders) && /var glsl = this\._lmGlslMbRing\(\)/.test(shapes) &&
    /var materialGlsl = self\._lmGlslElMap\(\)/.test(land) && ['_lmGlslLine', '_lmGlslMbRing', '_lmGlslFood', '_lmGlslElMap', '_lmGlslBubble'].every((g) => pfx.indexOf('this.' + g + '()') > 0) &&
    (pfx.match(/#version 300 es/g) || []).length === 2 && /_lmGlslSoftDisc\(\)/.test(pfx));
check('one instance writer for both backends: cursor bubbles (_lmBubblePack), lines (_lmLinePack), multibox rings (buildWebGLMultiboxRingData / _lmMbRingPut)',
    /var count = this\._lmBubblePack\(players, cursorX, cursorY, colorHex, alphaVal, data, 2000\);/.test(shapes) && /this\._lmBubblePack\(players, /.test(pfx) &&
    /var count = this\._lmLinePack\(players, cursorX, cursorY, colorHex, alphaVal, data, 200\);/.test(shapes) && /this\._lmLinePack\(players, /.test(pfx) &&
    /this\.buildWebGLMultiboxRingData\(lists, B\.data, max\)/.test(pfx) && /this\._lmMbRingPut\(cell, (B\.data|one), 0\)/.test(pfx));
check('the WebGL batches route to PixiJS only when it is chosen (bubbles, lines, the label pass ring)',
    /if \(this\._lmPixi\) return !!\(players && players\.length\) && this\.drawPixiBubbles\(/.test(shapes) && /if \(this\._lmPixi\) return !!\(players && players\.length\) && this\.drawPixiLines\(/.test(shapes) &&
    /if \(!gl && this\._lmPixi\) \{\n\s+this\._lmPixiRingOne\(cell\);/.test(text));
check('renderFrame: the callers of #canvas under the cells and of the overlay (P8: the spawn burst, the team pie, the death cinematic) draw on the stand-in contexts when PixiJS draws (else as before)',
    /this\.drawSectors\(\n\s+_pxU \|\| this\.ctx,/.test(frameSrc) && /\(!defaultmapsettings\.borderGlow && this\._lmPixi && this\._lmPixiCtxFor\(1\)\) \|\| this\.ctx,/.test(frameSrc) && /this\.drawVirusesRange\(_pxU \|\| this\.ctx, LM\.viruses\)/.test(frameSrc) &&
    /if \(!\(_pxU && this\._lmPixiWith\(2, 'drawHelpers'\)\)\) this\.drawHelpers\(\);/.test(frameSrc) && /if \(!\(_pxU && this\._lmPixiGhosts\(\)\)\) this\.drawGhostCells\(\);/.test(frameSrc) &&
    /if \(_pxO\) _lmFxCtx = _pxO;/.test(frameSrc) && /this\.drawSpawnEffect\(_pxO \|\| _lmFxReal\);/.test(frameSrc) && /this\._lmPixiBackground\(\)/.test(frameSrc) &&
    /var _pxS = this\._lmPixi \? this\._lmPixiScreen\(\) : null;/.test(frameSrc) && /var dCtx = _pxS \|\| oCtx;/.test(frameSrc) && /this\._lmPixiPie\(_pxS, this\.pieChart, /.test(frameSrc));
/* the stand-in 2D context on stand-ins of its batches (no PixiJS) */
const fxPage = page('?renderer=pixi', makeStorage());
const FD = fxPage.dr, batches = [], groups = [], quads = [];
Object.assign(FD, { scale: 1, dpr: 1, camX: 0, camY: 0, canvasWidth: 800, canvasHeight: 600, _lmPixi: { fxMiss: 0 } });
FD._lmPixiFxBatch = (L, kind) => { const b = { kind, data: new Float32Array(64), n: 0, mesh: { kind } }; batches.push(b); return b; };
FD._lmPixiFxSubmit = () => { };
FD._lmPixiFxGroup = (L, a) => { const g = { a, children: [], addChild(m) { this.children.push(m); } }; groups.push(g); return g; };
FD._textCtx = { font: '', textAlign: 'center', textBaseline: 'middle', measureText(t) {
    /* 10 px per letter, ascent 8 / descent 2 around the alphabetic baseline */
    const w = t.length * 10, al = this.textAlign, bl = this.textBaseline;
    return { width: w, actualBoundingBoxLeft: al === 'center' ? w / 2 : al === 'end' || al === 'right' ? w : 0, actualBoundingBoxAscent: bl === 'middle' ? 5 : bl === 'top' ? 0 : 8 };
} };
FD.getOrCreateTextTexture = (t, font, fill, stroke, sw) => ({ w: t.length * 10 + 2, h: 14, slot: { x: 0, y: 0, page: 0 }, font, fill, stroke, sw });
/* the stand-in's own text entries (premultiplied texels); h as _lmRasterText makes it (1.4 x the font size) */
FD._lmTextOk = () => true;
FD._lmTextCached = (key, src, t, font, fill, stroke, sw, premul) => ({ w: t.length * 10 + 2, h: Math.ceil(1.4 * +/(\d+)px/.exec(font)[1]), slot: { x: 0, y: 0, page: 0 }, font, fill, stroke, sw, premul });
FD._lmTextQuadAt = (e, x, y, hw, hh) => quads.push([x, y, hw, hh, e.fill, e]);
/* where the label rasterizer puts the alphabetic baseline: its own method (render-webgl-text.js) */
const lbSrc = /\n {8}_lmLabelBase\(px\) \{[\s\S]*?\n {8}\},/.exec(R('LMexpress/engine/core/render/render-webgl-text.js'));
FD._lmLabelBase = lbSrc ? vm.runInNewContext('({' + lbSrc[0].slice(0, -1) + '})')._lmLabelBase : null;
check('render-webgl-text.js: _lmLabelBase found', !!FD._lmLabelBase);
FD._lmTextFlush = () => { FD._lmTextBatchN = 0; };
const Ctx = FD._lmPixiCtxClass(), fxL = { c: { kids: [], addChild(m) { this.kids.push(m); } }, tgt: { segs: [], n: 0 } };
const cx = new Ctx(FD, 1);
cx.L = fxL;
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-3);
/* a full circle stroke: one ring instance, edges half a device pixel out as buildWebGLSelectedRingData */
cx.lineWidth = 20; cx.strokeStyle = '#ffffff'; cx.globalAlpha = 0.75;
cx.beginPath(); cx.arc(100, 50, 90, 0, Math.PI * 2, false); cx.closePath(); cx.stroke(); cx._close();
let rb = batches[batches.length - 1];
check('stand-in: a full circle stroke (drawRing) is one ring instance: centre, outer r + w/2 + 0.5 px, inner ratio, colour x alpha',
    rb.kind === 'ring' && rb.n === 1 && rb.data[0] === 100 && rb.data[1] === 50 && near(rb.data[2], 100.5) && near(rb.data[3], 80.5 / 100.5) && near(rb.data[7], 0.75));
/* a closed rectangle: four segments, each lengthened by w/2 at both miter joints */
cx.globalAlpha = 1; cx.lineWidth = 10; cx.strokeStyle = '#ff0000';
cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(100, 0); cx.lineTo(100, 50); cx.lineTo(0, 50); cx.closePath(); cx.stroke(); cx._close();
rb = batches[batches.length - 1];
check('stand-in: a closed rectangle stroke is 4 line instances, miter joints closed (each end lengthened by w/2)',
    rb.kind === 'line' && rb.n === 4 && near(rb.data[0], -5) && near(rb.data[2], 105) && near(rb.data[4], 1) && near(rb.data[5], 0));
/* dashes along the whole path, as Canvas2D: [8, 6] over 30 units */
cx.setLineDash([8, 6]); cx.lineWidth = 2;
cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(30, 0); cx.stroke(); cx._close();
rb = batches[batches.length - 1];
check('stand-in: a dashed line [8, 6] of 30 units: dashes 0-8, 14-22, 28-30', rb.n === 3 && near(rb.data[0], 0) && near(rb.data[2], 8) && near(rb.data[8], 14) && near(rb.data[10], 22) && near(rb.data[16], 28) && near(rb.data[18], 30));
cx.setLineDash([]);
/* virus ranges: several circles in one path at alpha 0.1, filled once (their union) */
cx.fillStyle = '#33ff33'; cx.globalAlpha = 0.1;
cx.beginPath(); cx.moveTo(110, 0); cx.arc(0, 0, 110, 0, Math.PI * 2); cx.moveTo(150, 0); cx.arc(50, 0, 100, 0, Math.PI * 2); cx.fill(); cx._close();
rb = batches[batches.length - 1];
check('stand-in: a fill of several circles at alpha 0.1 is drawn once into a group at that alpha (Canvas2D fills the union), the discs at full alpha',
    groups.length === 1 && near(groups[0].a, 0.1) && rb.kind === 'disc' && rb.n === 2 && rb.data[2] === 110 && near(rb.data[6], 1) && groups[0].children[0] === rb.mesh);
/* ghosts: moveTo(centre) + arc, with a shadow of the same colour */
cx.globalAlpha = 0.3; cx.fillStyle = '#ffffff'; cx.shadowColor = '#ffffff'; cx.shadowBlur = 40;
cx.beginPath(); cx.moveTo(0, 0); cx.arc(0, 0, 200, 0, Math.PI * 2); cx.fill(); cx._close(); cx.shadowBlur = 0;
rb = batches[batches.length - 1];
check('stand-in: a ghost (moveTo its centre, arc, shadow) is one soft disc with that blur, alpha 0.3, no gradient',
    rb.kind === 'sdisc' && rb.n === 1 && rb.data[2] === 200 && near(rb.data[6], 0.3) && rb.data[7] === 40 && rb.data[11] === 1 && rb.data[12] === 1);
/* a gradient bubble as _lmDrawGradBubble draws it: alpha 1 at the top of the disc, 0 at the bottom */
cx.globalAlpha = 0.75;
cx.save(); cx.translate(500, 300); cx.rotate(0);
const grad = cx.createLinearGradient(0, -90, 0, 60 - 90); grad.addColorStop(0, '#00e6ff'); grad.addColorStop(1, '#00e6ff00');
cx.fillStyle = grad; cx.beginPath(); cx.arc(0, -60, 30, 0, Math.PI * 2, false); cx.fill(); cx.restore(); cx._close();
rb = batches[batches.length - 1];
const gAt = (dy) => rb.data[11] + (rb.data[12] - rb.data[11]) * Math.min(1, Math.max(0, dy * rb.data[9] + rb.data[10]));
check('stand-in: a two-stop linear gradient fill of a disc (opponent / cursor bubble, FB arrow): soft disc, alpha 1 at its top, 0.5 at its centre, 0 at its bottom',
    rb.kind === 'sdisc' && rb.data[0] === 500 && rb.data[1] === 240 && near(gAt(-30), 1) && near(gAt(0), 0.5) && near(gAt(30), 0) && cx.m[4] === 0);
/* text: the label raster centred, its alphabetic baseline (_lmLabelBase below its middle) moved to where
 * Canvas2D puts the alphabetic baseline for this align and baseline */
cx.globalAlpha = 1; cx.fillStyle = '#ffffff'; cx.font = '64px sans-serif'; cx.textAlign = 'end'; cx.textBaseline = 'top';
cx.fillText('Viewport', 1000, 500); cx._close();
const q = quads[quads.length - 1];
check('stand-in: fillText (align end, baseline top) is one atlas quad left of x, its baseline below y (text metrics of its font)', q && near(q[0], 1000 - 40) && near(q[1], 500 + 8 - FD._lmLabelBase(64)) && q[4] === '#ffffff');
check('stand-in: its text rasters are kept with premultiplied texels (filtered as Canvas2D filters them)', q && q[5].premul === true);
/* zoom standing still: the raster at the whole pixel size of the text on screen, its baseline on a pixel row */
FD._lmPixi.zoomStill = true; FD.scale = 0.984; cx.font = '100px sans-serif'; cx.textBaseline = 'top';
cx.fillText('Abc', 0, 500); cx._close();
const qs = quads[quads.length - 1], qk = 98.4 / 98, qrb = Math.round(qs[5].h / 2 + FD._lmLabelBase(98)), dev = qs[1] * 0.984 + 300 - (qs[5].h / 2 - qrb) * qk;
check('stand-in: while the zoom stands still, text is rastered at its whole pixel size (98 px for 98.4) with its baseline on a pixel row',
    qs[5].font === '98px sans-serif' && Math.abs(dev - Math.round(dev)) < 1e-6 && Math.round(dev) === Math.round(500 * 0.984 + 300 + 8 * 0.984));
FD._lmPixi.zoomStill = false; FD.scale = 1; cx.font = '64px sans-serif'; cx.textBaseline = 'top';
const miss0 = FD._lmPixi.fxMiss, nq0 = quads.length;
cx.save(); cx.rotate(0.5); cx.fillText('x', 0, 0); cx.restore();
check('stand-in: what it cannot draw (rotated text) is counted, not drawn', FD._lmPixi.fxMiss === miss0 + 1 && quads.length === nq0);
check('stand-in: save / restore keep the transform and the styles', (cx.save(), cx.translate(5, 6), cx.fillStyle = '#123456', cx.restore(), cx.m[4] === 0 && cx.fillStyle === '#ffffff'));
check('stand-in: colours with their alpha (#rrggbbaa, rgba())', JSON.stringify(FD._lmPixiRgba('#ff000080').map((v) => Math.round(v * 100))) === '[100,0,0,50]' &&
    JSON.stringify(FD._lmPixiRgba('rgba(0, 230, 255, 0.4)').map((v) => Math.round(v * 100))) === '[0,90,100,40]');
/* the land (P6): the triangles of the material / debris flushed into a mesh of its layer */
const LD = page('?renderer=pixi', makeStorage()).dr;
const upd = [];
const fakeSeg = () => ({ buf: { data: new Float32Array(64), update(b) { upd.push(b); } }, ib: { data: new Uint32Array(64) }, geom: { indexCount: 0 }, mesh: { visible: false } });
Object.assign(LD, { scale: 1, camX: 0, camY: 0, canvasWidth: 800, canvasHeight: 600 });
LD._lmPixi = { land: true, landSegs: [[fakeSeg()], [fakeSeg()]], landN: [0, 0], landTo: 1, landU: { uniforms: { u_viewCenter: [0, 0], u_viewScale: [0, 0] }, update() { } } };
LD._elMapTriangleData = new Float32Array([1, 2, 1, 0, 0, 1, 3, 4, 0, 1, 0, 1, 5, 6, 0, 0, 1, 1]);
LD._elMapTriangleWrite = 18;
LD._lmPixiLandFlush();
const ls2 = LD._lmPixi.landSegs[1][0];
check('land: a flush of the material / debris triangles copies them into the next mesh of its layer (debris), indexCount = vertices',
    LD._lmPixi.landN[1] === 1 && ls2.buf.data[12] === 5 && ls2.geom.indexCount === 3 && ls2.mesh.visible === true && upd[0] === 72 && LD._lmPixi.landN[0] === 0);
check('land: ensureLegendWorldMapMaterialWebGL / _flushLegendWorldMapTriangleBatch / _drawLegendWorldMapFoodInstances go to PixiJS when it is chosen',
    /ensureLegendWorldMapMaterialWebGL\(\) \{\n\s+\/\*[^*]*\*\/\n\s+if \(this\._lmPixi\) return this\._lmPixiLandReady\(\);/.test(land) && /if \(this\._lmPixi\) return this\._lmPixiLandFlush\(\);/.test(land) &&
    /if \(this\._lmPixi\) return this\._lmPixiElFood\(instanceCount\);/.test(land));
/* the ordered mode (P7, render-pixi-cells.js): tried only for the reasons of the cell order */
const OD = page('?renderer=pixi', makeStorage()).dr;
OD.GLW = { ALPHA: 8, CONTOURS: 6, REPLAY: 9, SHADOWS: 27, COVERED: 14, COVER_TEAM: 22, COVER_LABELS: 26, MB_SHADOW: 11, MERGE: 13, CHAT_NEW: 15, OWN_LABEL: 16, CINEMATIC: 18 };
const tries = [];
const gate = (first) => { OD.canUseWebGLScene = function () { tries.push(!!this._lmPxOrd); if (this._lmPxOrd) return true; this._lmGlWhy = first; return false; }; tries.length = 0; return OD._lmPixiCanScene([]); };
OD._lmPixiOrdOk = () => true;
check('ordered mode: a frame kept on Canvas2D for transparency is checked again as an ordered one, and drawn so',
    gate(8) === true && JSON.stringify(tries) === '[false,true]' && OD._lmPxOrd === true);
check('ordered mode: also for shadows, the replay filter and the overlay marks (COVER_*, MB_SHADOW, MERGE, CHAT_NEW, OWN_LABEL, CINEMATIC)',
    [27, 9, 14, 22, 26, 11, 13, 15, 16, 18].every((w) => gate(w) === true));
check('ordered mode: not for another reason (cell contours)', gate(6) === false && JSON.stringify(tries) === '[false]' && OD._lmPxOrd === false);
OD._lmPixiOrdOk = () => false;
check('ordered mode: not where it cannot draw (jelly, labels not ready)', gate(8) === false && JSON.stringify(tries) === '[false]');
const bl = new Float64Array(8), un = [0, 0, 0, 0];
OD._lmPxBoxPut(bl, 0, un, 0, 0, 10, 10);
OD._lmPxBoxPut(bl, 1, un, 100, 100, 110, 110);
check('ordered mode: a body reaching a box of the run starts a new run, one between the boxes does not',
    OD._lmPxBoxHit(bl, 2, un, 5, 5, 20, 20) && !OD._lmPxBoxHit(bl, 2, un, 50, 50, 60, 60) && !OD._lmPxBoxHit(bl, 0, un, 5, 5, 20, 20));
const wlm = OD;
check('ordered mode: the replay colour filter only in a replay, the CSS grayscale / sepia / hue-rotate(90deg) matrices',
    (function () {
        const g = vm.createContext({ window: { legendmod: { _isReplay: false }, replayGreyScale: true } });
        const f = vm.runInContext('(' + wlm._lmPixiReplayMatrix.toString().replace(/^_lmPixiReplayMatrix/, 'function') + ')', g);
        if (f.call({}) !== null) return false;
        g.window.legendmod._isReplay = true;
        const m = f.call({});
        g.window.replayGreyScale = false; g.window.replaySepia = true;
        const sp = f.call({});
        return m && Math.abs(m[0] + m[1] + m[2] - 1) < 1e-9 && sp && sp[0] === 0.393 && sp[8] === 0.131;
    })());
check('Cell.draw: its state (tick: redrawed, moveCell) and its Canvas2D paint split, draw calls both',
    /this\.tick\(cellMoved\);\n\s+this\.paint\(style, cellMoved\);/.test(cm) &&
    /this\.tick = [^\n]*function \(cellMoved\) \{\n\s+this\.redrawed\+\+;\n\s+if \(cellMoved\) \{\n\s+this\.moveCell\(\);/.test(cm));
console.log(failed ? failed + ' check(s) failed' : 'pixiscene ok');
process.exit(failed ? 1 : 0);
