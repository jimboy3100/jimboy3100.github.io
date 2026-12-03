/* WebGL cell renderer check and benchmark in headless Chrome (real GPU when Chrome has one).
 *
 * Loads the real renderer (the window.drawRender object of ogario/ogario.v4.js and the helper
 * functions it calls) twice into one page: the working copy and a reference version (by default
 * the last version before the jelly bodies and labels were batched). Both draw the same seeded
 * scene (cells with real jelly points from developers/tests/bench-dense.js, skins, transparent
 * skins, viruses, own and multibox cells, nick and mass labels with Unicode) on their own
 * WebGL2 canvas with the same steps as renderFrame: clear, drawWebGLCellBatch, the multibox
 * rings, the nick/mass text pass. Then:
 *   - the pixels of the two are compared (jelly on/off x labels on/off, transparency, zoom);
 *   - with --bench: draw calls, GL calls and bytes uploaded per frame (counted by wrapping the
 *     context), and the CPU time of the cell batch + text pass per frame (without the wrapper;
 *     "sync" adds a 1-pixel readPixels, so it also contains the GPU process / driver work),
 *     for 100/500/1000/2000 bodies with labels on.
 *
 * Usage:
 *   node developers/tests/glbatch.js              visual comparison (quick)
 *   node developers/tests/glbatch.js --bench      + benchmark table
 *   node developers/tests/glbatch.js --bench --simplified   + the working copy with Simplified cell colors off -> on
 *   node developers/tests/glbatch.js --fx         only the GL marks, FB badge / effects, merge timer, selected ring and cell contours
 *                                                 against Canvas2D (quick)
 *   node developers/tests/glbatch.js --labels     only the nick and mass of the GPU text pass against Cell.draw's Canvas2D ones
 *                                                 (where their ink is; a few seconds)
 *   node developers/tests/glbatch.js --dlvirus    only the Dying Light virus picture, WebGL against Canvas2D (a few seconds)
 *   node developers/tests/glbatch.js --pixi [FILE] PixiJS: only the PixiJS cell bodies against the WebGL batch
 *                                                 (no skins, labels or rings; FILE: the PixiJS bundle, default the vendored one)
 *   node developers/tests/glbatch.js --pixi --labels  only the nick and mass of the PixiJS scene against Cell.draw's Canvas2D ones
 *     --ref REF      git revision of the reference version (default c677d1ba = 3.608)
 *     --old FILE     reference ogario.v4.js from a file instead of git
 *     --bodies a,b   body counts for --bench (default 100,500,1000,2000)
 *     --frames N     timed frames per scene (default 30, after 5 warm-up frames)
 *     --out DIR      also write the diff stats as JSON there
 *     --dump DIR     write both pictures of every case as PNG there
 * Needs Node 22+ and Chrome (CHROME_PATH or the usual install places); without Chrome it only
 * prints that it was skipped. */
'use strict';
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const bench = require('./bench-dense.js');
/* no live server, relay or other internet host from the test page (lib/offline.js; LM_TEST_ONLINE=1: off) */
const offline = require('./lib/offline.js');

const root = path.join(__dirname, '..', '..');
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 && i + 1 < args.length ? args[i + 1] : def; };
const BENCH = args.indexOf('--bench') >= 0;
const FX = args.indexOf('--fx') >= 0;
const DLVIRUS = args.indexOf('--dlvirus') >= 0;
const LABELS = args.indexOf('--labels') >= 0;
const PIXI = args.indexOf('--pixi') >= 0;
/* --only TEXT: only the --pixi cases whose name has TEXT */
const ONLY = args.indexOf('--only') >= 0 ? args[args.indexOf('--only') + 1] : null;

function findChrome() {
    if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
    const cands = [];
    if (process.platform === 'win32') {
        for (const base of [process.env['ProgramFiles'], process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA, 'C:/Program Files', 'C:/Program Files (x86)']) {
            if (base) cands.push(path.join(base, 'Google/Chrome/Application/chrome.exe'), path.join(base, 'Chromium/Application/chrome.exe'));
        }
    } else if (process.platform === 'darwin') {
        cands.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium');
    } else {
        const dirs = (process.env.PATH || '').split(path.delimiter).concat(['/usr/bin', '/usr/local/bin', '/snap/bin']);
        for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) for (const d of dirs) if (d) cands.push(path.join(d, n));
    }
    return cands.find((f) => { try { return fs.statSync(f).isFile(); } catch (e) { return false; } });
}

/* ---- the renderer source, cut out of ogario.v4.js ---- */
function block(src, i) {
    let d = 0;
    const j = src.indexOf('{', i);
    for (let k = j; k < src.length; k++) {
        if (src[k] === '{') d++;
        else if (src[k] === '}' && !--d) return src.slice(i, k + 1);
    }
    throw new Error('unbalanced block at ' + i);
}
function grabFn(src, name) {
    const m = new RegExp('\\n {0,4}function ' + name + '\\(').exec(src);
    return m ? block(src, m.index + 1) : null;
}
function grabVar(src, name) {
    const m = new RegExp('\\nvar ' + name + ' = [^\\n]*').exec(src);
    if (!m) return null;
    /* an object literal over several lines (var x = {): the whole literal */
    return /\{\s*$/.test(m[0]) ? block(src, m.index + 1) + ';' : m[0].slice(1);
}
/* Helper functions the renderer calls (missing ones are simply left out: an older version may
 * not have them). lmMassTexDue is replaced below so every mass label is drawn in the first frame
 * (the real rule spreads new mass textures over frames, which would make the comparison depend
 * on timing). */
const HELPERS = ['lmTextTexBudget', 'lmTextCacheEvict', 'lmMassDue', 'lmMassLag', 'lmMassPoolTrim',
    'lmSkinLayersNew', 'lmSkinLayerPick', 'lmSkinLayerTake', 'lmSkinLayerTouch', 'lmSkinUnpremulLut', 'lmSkinJobPick', 'lmSkinJobsRun', 'lmSkinSlack', 'lmClockMs', 'lmSkinLayersGrow',
    'lmMultiboxRingPlayer', '_lmMbOwnLive', 'lmMbUnitValid', 'lmMultiboxRingColor', 'lmMbSlotColor', 'lmMultiboxRing', 'lmUnitCellsInto',
    'lmJellyFanIndices', 'lmJellyBandIndices', 'lmTextAtlasNew', 'lmTextAtlasAlloc', 'lmTextAtlasFree', 'lmTextAtlasLayers', 'lmTextAtlasStep', 'lmTextAtlasMaxPages', 'lmTextAtlasBankCap', 'lmTextAtlasUnit',
    'lmSkinsShown', 'lmOwnColorPlaying', 'lmOwnBodyColor', 'lmBodyColorOverride', 'lmMbShadowOn', 'lmMbShadowColor', 'lmColorInt', 'lmDlSync', 'lmDlSkinCell', 'lmDlSkinKey', 'lmDlVirusKey', 'lmDlVirusDraw', 'lmWorldSkinKey', 'lmDlBackground', 'lmBgReady', 'lmBgKeepTheme', 'lmBgAlpha',
    'pickPlayerCellBySize', 'lmLabelFamily', '_lmBorderColorNow'];
const VARS = ['LM_MB_RING_DEFAULT_COLORS', '_lmMbSlotCol', 'LM_MB_RING_MIN_SCREEN_PX', 'LM_MB_RING_SIZE', '_lmMbRingOut', '_lmColorIntCache', '_lmDl', '_lmDlVirus', '_lmDlThr', 'LM_BG_FADE_MS', 'LM_BG_BACK_FADE_MS',
    'lmPhysicsRules'];

function rendererFactory(src) {
    src = src.replace(/\r\n/g, '\n');
    const start = src.indexOf('    window.drawRender = {');
    if (start < 0) throw new Error('window.drawRender not found');
    /* the literal ends at the first line that is only "    }" (brace counting would trip over
     * braces in its strings and regular expressions) */
    const endM = /\n    \};?[ \t]*\n/.exec(src.slice(start));
    if (!endM) throw new Error('end of window.drawRender not found');
    const lit = src.slice(start + '    window.drawRender = '.length, start + endM.index + endM[0].indexOf('}') + 1);
    const parts = [];
    for (const n of HELPERS) { const f = grabFn(src, n); if (f) parts.push(f); }
    for (const n of VARS) { const v = grabVar(src, n); if (v) parts.push(v); }
    const settings = (name) => block(src, src.indexOf('var ' + name + ' = {') + ('var ' + name + ' = ').length);
    return {
        defaults: '{ defaultSettings: ' + settings('defaultSettings') + ',\n defaultmapsettings: ' + settings('defaultmapsettings') + ' }',
        factory: 'function (env) {\n' +
            'var window = env.window, LM = env.LM, application = env.application, defaultSettings = env.defaultSettings,\n' +
            '  defaultmapsettings = env.defaultmapsettings, ogarcopythelb = env.ogarcopythelb, ogario = env.ogario;\n' +
            'function lmMultiboxIdMaster() { return null; }\n' +
            'function lmMultiboxControlledPlayer() { return 1; }\n' +
            parts.join('\n') + '\n' +
            'function lmMassTexDue(entry, text, style) { return entry && entry.txt === text && entry.style === style ? 0 : 1; }\n' +
            'var R = ' + lit + ';\n' +
            'return R;\n}'
    };
}

/* Cell.draw's Canvas2D nick and mass, cut out of the same source: irenderfromagario and the
 * cell methods that lay out and draw them (labelAlign in the page); null when one is missing */
function cellLabels(src) {
    src = src.replace(/\r\n/g, '\n');
    const tr = grabFn(src, 'irenderfromagario');
    if (!tr) return null;
    /* the label font family with its fallbacks (absent in older versions) */
    const parts = [tr + '\n' + (grabFn(src, 'lmLabelFamily') || '')];
    for (const n of ['setScale', 'setFontSize', 'setStrokeSize', 'setDrawing', 'setDrawingScale', 'layoutNick', 'drawNick', 'setNick', 'setMass', 'drawMass']) {
        const m = new RegExp('\\n\\s*this\\.' + n + ' = function').exec(src);
        if (!m) return null;
        parts.push('cell.' + block(src, src.indexOf('this.' + n, m.index)).slice(5) + ';');
    }
    return 'function (env) {\n' +
        'var window = env.window, defaultSettings = env.defaultSettings, defaultmapsettings = env.defaultmapsettings, application = env.application,\n' +
        '  ogario = env.ogario, drawRender = { _drawSettings: null };\n' +
        parts[0] + '\nreturn function (cell) {\n' + parts.slice(1).join('\n') + '\nreturn cell;\n};\n}';
}

function labelFontsAsNow(ref, now) {
    const at = now.factory.indexOf('\nfunction lmLabelFamily(');
    if (ref.factory.indexOf('lmLabelFamily(') >= 0 || at < 0) return ref;
    const nick = "var fontFamily = defaultSettings.namesFontFamily || 'Ubuntu';";
    if (ref.factory.indexOf(nick) < 0) {
        console.log('     reference label fonts left as they were (anchor not found: ' + nick + ')');
        return ref;
    }
    const s = ref.factory.replace(nick, () => 'var fontFamily = lmLabelFamily(defaultSettings.namesFontFamily);')
        .replace(/var massFontFamily =\s*defaultSettings\.massFontFamily \|\|\s*fontFamily;/, () => 'var massFontFamily = lmLabelFamily(defaultSettings.massFontFamily);')
        .replace('\nvar R = ', () => '\n' + block(now.factory, at + 1) + '\nvar R = ');
    return { defaults: ref.defaults, factory: s };
}

/* A reference version's nick and mass placed as the working copy places them (its baseline where
 * Cell.draw's Canvas2D has it, _lmLabelBase): the statements are cut out of the working copy and put
 * in place of the reference's ('middle' baseline, the nick at the cell centre, the mass box right
 * below 1.4 font sizes), so the pixel comparisons with the reference still check everything else to
 * the bit. The --labels checks compare the placement itself with Canvas2D. Unchanged when a
 * version has none of it (already placed so) or an anchor is missing (noted). Its nick and mass
 * font families get the working copy's fallbacks too (lmLabelFamily), so a label has the same
 * texture key in both (the atlas bank check finds each nick under its key). */
function labelsAsNow(ref, now) {
    ref = labelFontsAsNow(ref, now);
    if (ref.factory.indexOf('_lmLabelBase(') >= 0) return ref;
    const f = now.factory;
    const stmt = (start) => { const i = f.indexOf(start); if (i < 0) throw new Error(start); return f.slice(i, f.indexOf(';', i) + 1); };
    const i = f.indexOf('_lmLabelBase(px) {');
    if (i < 0) return ref;
    const base = block(f, i);
    const nickPx = stmt('var nickPx = '), nickDy = stmt('var nickDy = '), massPx = stmt('var massPx = '), massOff = stmt('var massOffsetY =');
    /* the working copy's alphabetic baseline, written with the reference's context name (tctx) */
    if (f.indexOf(".textBaseline = 'alphabetic';") < 0) throw new Error("textBaseline = 'alphabetic'");
    const baseY = "tctx.textBaseline = 'alphabetic'; " + stmt('var baseY = ');
    let s = ref.factory;
    const swap = (from, to, all) => {
        if (s.indexOf(from) < 0) throw new Error(from);
        s = all ? s.split(from).join(to) : s.replace(from, () => to);
    };
    try {
        swap('\n        _lmRasterText(text, font,', '\n        ' + base + ',\n        _lmRasterText(text, font,');
        swap("tctx.textBaseline = 'middle';", baseY);
        swap('fullW / 2, fullH / 2)', 'fullW / 2, baseY)', true);
        swap('this.drawWebGLTextQuad(nickEntry, cell.x, cell.y, 0, nickWorldH, z);', nickPx + ' ' + nickDy + ' this.drawWebGLTextQuad(nickEntry, cell.x, cell.y, nickDy, nickWorldH, z);');
        const m = /var massOffsetY =[^;]*;/.exec(s);
        if (!m) throw new Error('var massOffsetY');
        s = s.slice(0, m.index) + nickPx + ' ' + massPx + ' ' + massOff + s.slice(m.index + m[0].length);
    } catch (e) {
        console.log('     reference labels left as they were (anchor not found: ' + e.message + ')');
        return ref;
    }
    return { defaults: ref.defaults, factory: s };
}

function readOld() {
    const file = opt('--old', null);
    if (file) return fs.readFileSync(file, 'utf8');
    const ref = opt('--ref', 'c677d1ba');
    return execFileSync('git', ['-C', root, 'show', ref + ':ogario/ogario.v4.js'], { encoding: 'utf8', maxBuffer: 64 * 1048576 });
}

/* ---- seeded scene: real jelly points from the physics harness ---- */
const NICKS = ['Legend', 'Ωmega', 'ΛΕΓΕΝΤ', '[TAG] Hero', '玩家一号', 'ñandú', '🔥fire🔥', 'Zed', 'agar.io', 'sk1n', 'Ματθαίος', 'x', '★Star★', 'Ünïcødé', ''];
const SKINNED = { 'Legend': 0, 'Ωmega': 1, '[TAG] Hero': 2, 'sk1n': 3, 'Zed': 1 };
const COLORS = ['#ff3b3b', '#33ff66', '#3388ff', '#ffcc00', '#cc33ff', '#00e5ff', '#ff8800', '#888888', '#ffffff', '#1a1a1a'];

async function buildScene(J, nBodies, seed) {
    J.setRandomSeed(seed);
    const cells = bench.makeScene(J, nBodies, 0, seed);
    const scratch = [];
    for (let f = 0; f < 6; f++) { bench.stepWorld(J, cells); bench.runFrame(J, scratch, false); }
    const rng = bench.makeRng(seed + 1);
    const out = [];
    for (const c of cells) {
        if (!c.points || c.points.length < 3) continue;
        const pts = new Array(c.points.length * 2);
        for (let i = 0; i < c.points.length; i++) { pts[2 * i] = c.points[i].x; pts[2 * i + 1] = c.points[i].y; }
        const o = { id: c.id, x: c.x, y: c.y, size: c.size, isVirus: !!c.isVirus, maxPointRad: c.maxPointRad || c.size, pts: pts };
        if (!c.isVirus) {
            o.color = COLORS[(rng() * COLORS.length) | 0];
            o.nick = NICKS[(rng() * NICKS.length) | 0];
            const r = rng();
            if (r < 0.06) o.own = 1; else if (r < 0.1) o.own = 2;
        }
        out.push(o);
    }
    /* small -> large, the order LM.cells is sorted in */
    out.sort((a, b) => a.size - b.size || a.id - b.id);
    return out;
}

/* ---- the page side (serialised into the page) ---- */
function pageLib() {
    var W = 1920, H = 1080;
    function skinCanvas(k) {
        var c = document.createElement('canvas');
        c.width = c.height = 512;
        var x = c.getContext('2d');
        x.clearRect(0, 0, 512, 512);
        var cols = [['#d33', '#fd3'], ['#36f', '#fff'], ['#2a5', '#000'], ['#a3f', '#3fa']][k];
        for (var i = 0; i < 8; i++) {
            x.fillStyle = cols[i & 1];
            x.beginPath();
            x.moveTo(256, 256);
            x.arc(256, 256, 256, i * Math.PI / 4, (i + 1) * Math.PI / 4);
            x.fill();
        }
        if (k === 1) x.clearRect(160, 160, 192, 192);
        if (k === 3) { x.globalCompositeOperation = 'destination-out'; x.fillStyle = 'rgba(0,0,0,0.6)'; x.fillRect(0, 0, 512, 256); }
        return c;
    }
    function makeEnv(defaults, cfg) {
        var ds = Object.assign({}, defaults.defaultSettings, cfg.settings || {});
        var dm = Object.assign({}, defaults.defaultmapsettings, { jellyPhisycs: !!cfg.jelly, customSkins: true, virusGlow: true,
            /* older versions: their ring settings set as the one fixed ring now (on the player you control) */
            mbRingsP1: true, mbRingsP2: true, mbRingsActiveOnly: true }, cfg.map || {});
        var LM = { cells: [], playerCells: [], playerCellsMulti: [], play: true, showCustomSkins: true, gameMode: ':ffa', hideSmallBots: false,
            multiBoxPlayerExists: true, removedCells: [], sortCells: false, indexedCells: {} };
        var application = { gameMode: ':ffa', customSkinsMap: {}, customSkinsCache: {}, loadSkin: function () { }, _lmTouchSkin: function () { },
            setAutoHideCellInfo: function (t) { return t <= 40 || window.__glbScale < 0.5 && t < 550 && t < 25 / window.__glbScale; },
            getCustomSkin: function (nick) { return this.customSkinsMap[nick] || null; },
            /* stand-in for the shared lookup (application.customSkinKey): the name map only */
            customSkinKey: function (nick) { return (nick && this.customSkinsMap[nick]) || null; },
            setVirusColor: function () { return ds.virusColor; }, setVirusStrokeColor: function () { return ds.virusStrokeColor; },
            playSound: function () { } };
        var win = { navigator: { deviceMemory: 8 }, devicePixelRatio: 1 };
        win.legendmod = LM;
        win.application = application;
        win.multiboxPlayerEnabled = 0;
        win.fullSpectator = false;
        win.clientProfiler = null;
        return { window: win, LM: LM, application: application, defaultSettings: ds, defaultmapsettings: dm,
            ogarcopythelb: { color: '#01d9cc' }, ogario: { viewScale: cfg.scale } };
    }
    function makeCells(env, scene) {
        var LM = env.LM, cells = [];
        for (var i = 0; i < scene.length; i++) {
            var s = scene[i], pts = [];
            for (var k = 0; k < s.pts.length; k += 2) pts.push({ x: s.pts[k], y: s.pts[k + 1] });
            var c = { id: s.id, x: s.x, y: s.y, size: s.size, isVirus: s.isVirus, isFood: false, isEjected: false, invisible: false, removed: false,
                points: pts, maxPointRad: s.maxPointRad, color: s.color || '#33ff33', targetNick: s.nick || '', skin: '', alpha: 1,
                isPlayerCell: s.own === 1, isPlayerCellMulti: s.own === 2, spectator: s.own === 2 ? 1 : 0, mass: 0,
                isInView: function () { return true; } };
            cells.push(c);
            if (s.own === 1) LM.playerCells.push(c);
            if (s.own === 2) LM.playerCellsMulti.push(c);
        }
        LM.cells = cells;
        return cells;
    }
    function setup(factorySrc, defaults, cfg, scene) {
        var env = makeEnv(defaults, cfg);
        window.__glbScale = cfg.scale;
        var R = (0, eval)('(' + factorySrc + ')')(env);
        var canvas = document.createElement('canvas');
        canvas.width = W; canvas.height = H;
        R.glCanvas = canvas;
        R.canvasWidth = W; R.canvasHeight = H;
        R.initWebGL();
        if (!R.gl) throw new Error('initWebGL failed');
        R.gl.viewport(0, 0, W, H);
        R.scale = cfg.scale; R.camX = cfg.camX || 0; R.camY = cfg.camY || 0;
        R._skinHalf = false;
        uploadSkins(R, env);
        makeCells(env, scene);
        return { R: R, env: env };
    }
    /* skins: put four test skins into texture-array layers and map nicks to them */
    function uploadSkins(R, env) {
        var gl = R.gl, urls = [];
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, R.glSkinArray);
        for (var k = 0; k < 4; k++) {
            var url = 'https://skins.test/' + k + '.png';
            gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, k, 512, 512, 1, gl.RGBA, gl.UNSIGNED_BYTE, skinCanvas(k));
            R.glSkinMap[url] = k;
            env.application.customSkinsCache[url] = skinCanvas(k);
            urls.push(url);
        }
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
        var skinned = window.__glbSkinned;
        Object.keys(skinned).forEach(function (n) { env.application.customSkinsMap[n] = urls[skinned[n]]; });
    }
    /* WebGL context lost and given back: what the webglcontextrestored handler of initWebGL does,
     * then the skins again (the game uploads them again as they are drawn) */
    function loseAndRestore(o) {
        var R = o.R, gl = R.gl, ext = gl.getExtension('WEBGL_lose_context');
        return new Promise(function (done) {
            R.glCanvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); R.gl = null; setTimeout(function () { ext.restoreContext(); }, 0); }, { once: true });
            R.glCanvas.addEventListener('webglcontextrestored', function () {
                R.gl = null;
                R.glSkinMap = {};
                R._glSkinLayers = null;
                R.glTextCache = new Map();
                R._lmTextBytes = 0;
                R._lmMassTex = null;
                R._lmMassBytes = 0;
                R._lmTextAtlas = null;
                R.initWebGL();
                R.gl.viewport(0, 0, W, H);
                uploadSkins(R, o.env);
                done();
            }, { once: true });
            ext.loseContext();
        });
    }
    /* the nick/mass pass as it is inline in renderFrame before drawWebGLTextPass existed */
    function textPassInline(R, env) {
        var worldGl = R.gl, LM = env.LM, defaultSettings = env.defaultSettings;
        if (!(R.glTextProgram && R.glTextVAO)) return;
        R._lmTextFrameBegin();
        worldGl.enable(worldGl.DEPTH_TEST);
        worldGl.depthFunc(worldGl.LEQUAL);
        worldGl.depthMask(false);
        var s = R.scale || 1;
        worldGl.useProgram(R.glTextProgram);
        worldGl.uniform2f(R.u_text_viewCenter, R.camX, R.camY);
        worldGl.uniform2f(R.u_text_viewScale, 2.0 * s / R.canvasWidth, 2.0 * s / R.canvasHeight);
        worldGl.uniform1i(R.u_text_tex, 0);
        worldGl.uniform1f(R.u_text_alpha, defaultSettings.textAlpha != null ? defaultSettings.textAlpha : 1.0);
        worldGl.bindVertexArray(R.glTextVAO);
        for (var i = 0; i < LM.cells.length; i++) {
            var c = LM.cells[i];
            if (!c || !c._webglRendered) continue;
            try { R.drawWebGLCellText(c); } catch (e) { }
        }
        worldGl.bindVertexArray(null);
        worldGl.depthMask(true);
        worldGl.depthFunc(worldGl.LESS);
    }
    function frame(o) {
        var R = o.R, gl = R.gl, env = o.env;
        R._jellyFrameId = (R._jellyFrameId || 0) + 1;
        gl.clearColor(0, 0, 0, 0);
        /* as _lmGlFrameStart: depth writes on for the clear (a pass may leave them off) */
        gl.depthMask(true);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        /* older references: the frame state renderFrame set; the working copy's passes set their
         * own through its state cache (_lmGlPass), which state set here would bypass */
        if (!R._lmGlPass) {
            gl.enable(gl.BLEND);
            gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        }
        var t0 = performance.now();
        var ok = R.drawWebGLCellBatch(env.LM.cells);
        if (!ok) return false;
        var t1 = performance.now();
        /* older references set blendFunc(SRC_ALPHA, ONE_MINUS_SRC_ALPHA) for the rings, a wrong
         * alpha on this premultiplied canvas that also leaked into the labels: they are compared
         * with that fixed (the working copy no longer calls blendFunc there; gltextstate.js) */
        var bf = gl.blendFunc;
        gl.blendFunc = function (s, d) { gl.blendFuncSeparate(s, d, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); };
        try { R.drawWebGLMultiboxRings(); } finally { gl.blendFunc = bf; }
        if (typeof R.drawWebGLTextPass === 'function') R.drawWebGLTextPass(gl, env.LM.cells);
        else textPassInline(R, env);
        if (!R._lmGlPass) gl.disable(gl.DEPTH_TEST);
        o.tCells = t1 - t0;
        o.tText = performance.now() - t1;
        return true;
    }
    function pixels(R) {
        var gl = R.gl, buf = new Uint8Array(W * H * 4);
        gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        return buf;
    }
    /* the frame as a PNG data URL (rows flipped: readPixels starts at the bottom) */
    function png(px) {
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        var x = c.getContext('2d'), img = x.createImageData(W, H);
        for (var y = 0; y < H; y++) img.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
        x.putImageData(img, 0, 0);
        return c.toDataURL('image/png');
    }
    /* mask (one byte per pixel, readPixels rows): pixels left out of the comparison */
    function diff(a, b, mask) {
        var max = 0, sum = 0, n = 0, big = 0, lit = 0, hash = 0;
        for (var i = 0; i < a.length; i++) {
            hash = (Math.imul(hash, 31) + b[i]) | 0;
            if (mask && mask[i >> 2]) continue;
            var d = Math.abs(a[i] - b[i]);
            if (d) { n++; sum += d; if (d > max) max = d; if (d > 8) big++; }
            if ((i & 3) === 3 && a[i]) lit++;
        }
        return { max: max, mean: sum / a.length, differing: n, over8: big, litPixels: lit, hashNew: hash };
    }
    /* The jelly skin border outside the body: the reference versions drew it on both sides of
     * the edge, the working copy draws only its inner half as Cell.draw clips it to the body
     * (contoursGpu with cfg.fill compares that with Canvas2D). The band from 1.5 px inside the
     * edge to half the border width plus 1.5 px outside it, of every skinned jelly cell, is left
     * out of a comparison with them (readPixels rows); null without jelly. */
    function outerBorderMask(o, cfg) {
        if (!cfg.jelly) return null;
        var R = o.R, cells = o.env.LM.cells, skins = window.__glbSkinned, sc = cfg.scale * (cfg.dpr || 1);
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        var x = c.getContext('2d');
        x.setTransform(sc, 0, 0, sc, W / 2 - R.camX * sc, H / 2 - R.camY * sc);
        for (var i = 0; i < cells.length; i++) {
            var cl = cells[i];
            if (cl.isVirus || skins[cl.targetNick] === undefined || cl.points.length < 3) continue;
            var lw = Math.max(~~(cl.size / 50), 10);
            x.beginPath();
            x.moveTo(cl.points[0].x, cl.points[0].y);
            for (var k = 1; k < cl.points.length; k++) x.lineTo(cl.points[k].x, cl.points[k].y);
            x.closePath();
            x.globalCompositeOperation = 'source-over';
            x.lineWidth = lw + 3 / sc;
            x.stroke();
            x.globalCompositeOperation = 'destination-out';
            x.fill();
            x.globalCompositeOperation = 'source-over';
            x.lineWidth = 3 / sc;
            x.stroke();
        }
        var px = x.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H);
        for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) if (px[(yy * W + xx) * 4 + 3]) m[(H - 1 - yy) * W + xx] = 1;
        return m;
    }
    /* The edge of a circle cell (jelly off): the reference versions faded it over the outer 2.5 %
     * of the radius (smoothstep 0.95-1.0 of distSq, up to 9 px at this scale), the working copy over
     * one screen pixel inside it (contoursGpu with cfg.fill and jelly off compares that with
     * Canvas2D). The band from 2 px inside the old fade to 2 px outside the radius, of every cell
     * but viruses, is left out of a comparison with them (readPixels rows); null with jelly. */
    function circleEdgeMask(o, cfg) {
        if (cfg.jelly) return null;
        var R = o.R, cells = o.env.LM.cells, sc = cfg.scale * (cfg.dpr || 1), m = new Uint8Array(W * H);
        for (var i = 0; i < cells.length; i++) {
            var cl = cells[i];
            if (cl.isVirus) continue;
            var r = cl.size * sc, ex = W / 2 + (cl.x - R.camX) * sc, ey = H / 2 + (cl.y - R.camY) * sc;
            var r0 = Math.max(0, Math.min(r * Math.sqrt(0.95), r - 1) - 2), r1 = r + 2;
            var x0 = Math.max(0, Math.floor(ex - r1)), x1 = Math.min(W - 1, Math.ceil(ex + r1));
            var y0 = Math.max(0, Math.floor(ey - r1)), y1 = Math.min(H - 1, Math.ceil(ey + r1));
            for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) {
                var d = Math.sqrt((xx + 0.5 - ex) * (xx + 0.5 - ex) + (yy + 0.5 - ey) * (yy + 0.5 - ey));
                if (d >= r0 && d <= r1) m[(H - 1 - yy) * W + xx] = 1;
            }
        }
        return m;
    }
    function maskCount(m) { var n = 0; if (m) for (var i = 0; i < m.length; i++) n += m[i]; return n; }
    /* counts draw calls, GL calls and uploaded bytes by wrapping the context's methods */
    function instrument(gl) {
        var st = { draws: 0, calls: 0, bytes: 0 };
        var draw = { drawArrays: 1, drawElements: 1, drawArraysInstanced: 1, drawElementsInstanced: 1, drawRangeElements: 1 };
        var names = [];
        for (var k in gl) if (typeof gl[k] === 'function' && k !== 'getError') names.push(k);
        names.forEach(function (k) {
            var f = gl[k];
            gl[k] = function () {
                st.calls++;
                if (draw[k]) st.draws++;
                if (k === 'bufferSubData' || k === 'bufferData') {
                    var d = arguments[2];
                    if (d && d.byteLength !== undefined) {
                        // Five-argument WebGL2 uploads describe a range of
                        // the original view, not its entire backing array.
                        var stride = d.BYTES_PER_ELEMENT || 1;
                        var from = k === 'bufferSubData' ? (arguments[3] || 0) : 0;
                        var count = k === 'bufferSubData' ? (arguments[4] || 0) : 0;
                        st.bytes += count ? count * stride : d.byteLength - from * stride;
                    }
                } else if (k === 'texSubImage2D' || k === 'texImage2D' || k === 'texSubImage3D' || k === 'texImage3D') {
                    var src = arguments[arguments.length - 1];
                    if (src && src.width) st.bytes += src.width * src.height * 4;
                }
                return f.apply(gl, arguments);
            };
        });
        return { st: st, remove: function () { names.forEach(function (k) { delete gl[k]; }); } };
    }
    function median(a) { var s = a.slice().sort(function (x, y) { return x - y; }); return s.length ? s[(s.length - 1) >> 1] : 0; }
    /* Label atlas uploads of the working copy: each label made through getOrCreateTextTexture must
     * hold, in its atlas slot, exactly the texels its own texture gets from the same raster
     * (texImage2D, the per-label path before the atlas), and no texSubImage3D may read a canvas
     * (that read waits for the GPU: tens of ms per label on integrated GPUs). */
    /* texture array and layer of atlas page p: in its bank (a.banks), or the one texture array of
     * versions before the banks */
    function atlasLayer(a, p) {
        if (!a.banks) return [a.tex, p];
        var b = a.banks[a.code[p] >> 12];
        return [b.tex, p - b.start];
    }
    function atlasUploads(src, defaults) {
        var o = setup(src, defaults, { scale: 0.35, jelly: true }, []), R = o.R, gl = R.gl;
        var labels = [['Legend', '700 34px Ubuntu', '#ffffff', '#000000', 3], ['1.5k', '700 26px Ubuntu', '#ffffff', '#000000', 3], ['7', '700 12px Ubuntu', '#ffffff', '#000000', 2],
            ['ΛΕΓΕΝΤ ★', '700 40px Ubuntu', '#ffcc00', '#202020', 4], ['P123', '400 18px Arial', 'rgba(255,255,255,0.7)', '', 0],
            ['玩家🔥', '700 64px Ubuntu', '#33ff33', '#000', 5], ['half', '700 30px Ubuntu', 'rgba(200,100,50,0.5)', 'rgba(0,0,0,0.3)', 3]];
        var canvasReads = 0, t3 = gl.texSubImage3D;
        gl.texSubImage3D = function () { var s = arguments[arguments.length - 1]; if (s && s.getContext) canvasReads++; return t3.apply(gl, arguments); };
        var res = { canvasReads: 0, inAtlas: 0, max: 0, differing: 0, labels: labels.length };
        var fb = gl.createFramebuffer(), own = gl.createTexture();
        function read(attach, w, h) {
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
            attach();
            var b = new Uint8Array(w * h * 4);
            gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b);
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
            return b;
        }
        /* the texels of the label l as its own texture gets them from _textCanvas */
        function ownTexels(l, w, h) {
            R._lmRasterText(l[0], l[1], l[2], l[3], l[4]);
            gl.bindTexture(gl.TEXTURE_2D, own);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, R._textCanvas);
            gl.bindTexture(gl.TEXTURE_2D, null);
            return read(function () { gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, own, 0); }, w, h);
        }
        function compare(got, gw, x0, y0, want, w, h) {
            for (var y = 0; y < h; y++) for (var x = 0; x < w * 4; x++) {
                var d = Math.abs(got[((y0 + y) * gw + x0) * 4 + x] - want[y * w * 4 + x]);
                if (d) { res.differing++; if (d > res.max) res.max = d; }
            }
        }
        function inAtlas(e, l) {
            res.inAtlas++;
            var a = R._lmTextAtlas, sl = e.slot;
            var got = read(function () { var at = atlasLayer(a, sl.page); gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, at[0], 0, at[1]); }, 2048, 1024);
            compare(got, 2048, sl.x, sl.y, ownTexels(l, e.w, e.h), e.w, e.h);
        }
        try {
            for (var i = 0; i < labels.length; i++) {
                var l = labels[i], e = R.getOrCreateTextTexture(l[0], l[1], l[2], l[3], l[4]);
                if (!e || !e.slot) continue;
                inAtlas(e, l);
            }
            /* the same labels made in the text pass: drawn on the staging canvas, uploaded together
             * (_lmTextStageFlush); one without a slot copied from there into its own texture */
            if (typeof R._lmTextStageFlush === 'function') {
                res.labels += labels.length;
                R.glTextCache.forEach(function (c) { R._lmTextRelease(c); });
                R.glTextCache.clear();
                R._lmTextBytes = 0;
                R._lmTextBatchOn = true;
                var staged = labels.map(function (sl) { return R.getOrCreateTextTexture(sl[0], sl[1], sl[2], sl[3], sl[4]); });
                var slotFn = R._lmTextAtlasSlot;
                R._lmTextAtlasSlot = function () { return null; };
                var lo = labels[0], ownE = R.getOrCreateTextTexture(lo[0], '700 35px Ubuntu', lo[2], lo[3], lo[4]);
                R._lmTextAtlasSlot = slotFn;
                R._lmTextFlush();
                R._lmTextBatchOn = false;
                for (i = 0; i < labels.length; i++) if (staged[i] && staged[i].slot) inAtlas(staged[i], labels[i]);
                res.stagedOwn = !!(ownE && ownE.tex && !ownE.slot);
                if (res.stagedOwn) {
                    var gotOwn = read(function () { gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ownE.tex, 0); }, ownE.w, ownE.h);
                    compare(gotOwn, ownE.w, 0, 0, ownTexels([lo[0], '700 35px Ubuntu', lo[2], lo[3], lo[4]], ownE.w, ownE.h), ownE.w, ownE.h);
                } else res.differing++;
            }
            /* the atlas full (no more pages): a new label keeps its own texture; once slots are
             * freed it is copied into the atlas (_lmTextAdopt) and must hold the same texels */
            if (typeof R._lmTextAdopt === 'function') {
                var at = R._lmTextAtlas, fillers = [], late = null, lf = ['L000000', '700 150px Ubuntu', '#ff8040', '#000000', 6];
                at.alloc.maxPages = at.alloc.pages.length;
                for (var k = 0; k < 400 && !late; k++) {
                    var fe = R.getOrCreateTextTexture('L' + (100000 + k), lf[1], lf[2], lf[3], lf[4]);
                    if (fe && fe.tex) late = { e: fe, text: 'L' + (100000 + k) };
                    else if (fe) fillers.push('L' + (100000 + k) + '|' + lf[1] + '|' + lf[2] + '|' + lf[3] + '|' + lf[4]);
                }
                res.adoptFallback = !!late;
                if (late) {
                    /* the first labels of that size give their slots back */
                    for (var q = 0; q < 6 && q < fillers.length; q++) {
                        var old = R.glTextCache.get(fillers[q]);
                        R._lmTextRelease(old);
                        R._lmTextBytes -= old.bytes;
                        R.glTextCache.delete(fillers[q]);
                    }
                    var e2 = R.getOrCreateTextTexture(late.text, lf[1], lf[2], lf[3], lf[4]);
                    res.adopted = e2 === late.e && !!e2.slot && !e2.tex;
                    if (res.adopted) {
                        var sl2 = e2.slot;
                        var got2 = read(function () { var al = atlasLayer(at, sl2.page); gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, al[0], 0, al[1]); }, 2048, 1024);
                        R._lmRasterText(late.text, lf[1], lf[2], lf[3], lf[4]);
                        gl.bindTexture(gl.TEXTURE_2D, own);
                        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, R._textCanvas);
                        gl.bindTexture(gl.TEXTURE_2D, null);
                        var want2 = read(function () { gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, own, 0); }, e2.w, e2.h);
                        res.adoptDiffering = 0;
                        for (var y2 = 0; y2 < e2.h; y2++) for (var x2 = 0; x2 < e2.w * 4; x2++) {
                            if (got2[((sl2.y + y2) * 2048 + sl2.x) * 4 + x2] !== want2[y2 * e2.w * 4 + x2]) res.adoptDiffering++;
                        }
                    }
                }
            }
        } finally { gl.texSubImage3D = t3; }
        res.canvasReads = canvasReads;
        res.glError = gl.getError();
        gl.deleteFramebuffer(fb); gl.deleteTexture(own);
        gl.getExtension('WEBGL_lose_context').loseContext();
        return res;
    }
    /* The labels of a scene spread over several atlas banks, drawn by the working copy and by the
     * version before the banks (one texture array, copied into a bigger one to grow): the same
     * pages hold the same labels (same allocator), and the frames must be the same to the bit.
     * Before the scene, pages 0..10 are opened one by one (the atlas grows step by step) and
     * blocked; then pages 1, 3, 6 and 9 get 48 free rows at their bottom, so the labels go to
     * pages in banks 1 to 4 (and page 11 on), in both versions. */
    function atlasOracle(oldSrc, newSrc, defaults, cfg, scene) {
        function prefill(R) {
            R._lmTextFrame = 1;
            var a = R._lmTextAtlasGet(), pages = [];
            for (var p = 0; p < 11; p++) {
                var sl = R._lmTextAtlasSlot(a, 8, 8, false);
                if (!sl) return false;
                sl.shelf.free = [];
                a.alloc.pages[sl.page].top = a.h;
                pages.push(sl.page);
            }
            [1, 3, 6, 9].forEach(function (q) { a.alloc.pages[q].top = a.h - 48; });
            return pages.join() === '0,1,2,3,4,5,6,7,8,9,10';
        }
        var A = setup(oldSrc, defaults, cfg, scene), B = setup(newSrc, defaults, cfg, scene);
        var res = { prefilled: prefill(A.R) && prefill(B.R) };
        frame(A); frame(B);
        var okA = frame(A), okB = frame(B);
        var mask = outerBorderMask(B, cfg);
        var r = diff(pixels(A.R), pixels(B.R), mask);
        res.maskPx = maskCount(mask);
        res.okOld = okA; res.okNew = okB; res.max = r.max; res.differing = r.differing; res.lit = r.litPixels;
        /* where the labels are: the same page in both versions, and which banks they use */
        var banks = {}, pagesSame = 0, labels = 0, pageList = {};
        B.R.glTextCache.forEach(function (e, k) {
            if (!e.slot) return;
            labels++;
            var o = A.R.glTextCache.get(k);
            if (o && o.slot && o.slot.page === e.slot.page && o.slot.x === e.slot.x && o.slot.y === e.slot.y) pagesSame++;
            banks[e.atlas.code[e.slot.page] >> 12] = 1;
            pageList[e.slot.page] = 1;
        });
        var massSame = 0, mass = 0;
        B.R._lmMassTex && B.R._lmMassTex.forEach(function (e, cell) {
            if (!e.slot) return;
            mass++;
            banks[e.atlas.code[e.slot.page] >> 12] = 1;
            pageList[e.slot.page] = 1;
            var id = cell.id, o = null;
            A.R._lmMassTex.forEach(function (x, c) { if (c.id === id) o = x; });
            if (o && o.slot && o.slot.page === e.slot.page && o.slot.x === e.slot.x && o.slot.y === e.slot.y) massSame++;
        });
        res.labels = labels; res.pagesSame = pagesSame; res.mass = mass; res.massSame = massSame;
        res.banks = Object.keys(banks).length; res.pages = Object.keys(pageList).join(',');
        res.bankCount = B.R._lmTextAtlas.banks.length; res.layers = B.R._lmTextAtlas.layers;
        res.glError = B.R.gl.getError();
        A.R.gl.getExtension('WEBGL_lose_context').loseContext();
        B.R.gl.getExtension('WEBGL_lose_context').loseContext();
        return res;
    }
    /* A dense world's labels (the bench's 1500 big cells: about a thousand mass texts at the
     * fixed 100 px raster and hundreds of nicks in many sizes, 17 pages of texels) need more than the 16 pages the
     * atlas was held to: every label must still get a slot (no texture and draw call of its own),
     * within the page limit of the memory budget. capPages: the old limit, for comparison. */
    function atlasCapacity(src, defaults, capPages) {
        var o = setup(src, defaults, { scale: 0.35, jelly: true }, []), R = o.R, gl = R.gl;
        var res = { labels: 0, own: 0, pages: 0, layers: 0, maxPages: 0, texels: 0 };
        if (typeof R._lmTextAtlasGet !== 'function') { gl.getExtension('WEBGL_lose_context').loseContext(); return null; }
        R._lmTextFrame = 5;
        var a = R._lmTextAtlasGet();
        if (capPages) a.alloc.maxPages = Math.min(a.alloc.maxPages, capPages);
        var sizes = [16, 18, 20, 23, 26, 29, 33, 37, 41, 47, 53, 59, 67, 75, 84];
        for (var i = 0; i < 450; i++) {
            var e = R.getOrCreateTextTexture('Player ' + i, '700 ' + sizes[i % sizes.length] + 'px Ubuntu', '#ffffff', '#000000', Math.round(sizes[i % sizes.length] * 0.1));
            res.labels++;
            if (!e || !e.slot) res.own++;
            if (e) res.texels += e.w * e.h;
        }
        /* mass texts until the labels hold 17 pages of texels: more than 16 pages can take */
        for (var m = 0; m < 3000 && res.texels < 17 * a.w * a.h; m++) {
            var me = R._lmMassTexture({ id: m }, String(1000 + (m * 7) % 9000), '700 100px Ubuntu', '#ffffff', '#000000', 10);
            res.labels++;
            if (!me || !me.slot) res.own++;
            if (me) res.texels += me.w * me.h;
        }
        res.pages = R._lmTextAtlas.alloc.pages.length;
        res.layers = R._lmTextAtlas.layers;
        res.maxPages = R._lmTextAtlas.alloc.maxPages;
        res.glError = gl.getError();
        gl.getExtension('WEBGL_lose_context').loseContext();
        return res;
    }
    /* one virus in the middle of the screen with the theme's virus colours of cfg.settings: the
     * colour of its body */
    function virusPixel(src, defaults, cfg) {
        var pts = [], n = 64, r = 120;
        for (var i = 0; i < n; i++) pts.push(Math.cos(i / n * 2 * Math.PI) * r, Math.sin(i / n * 2 * Math.PI) * r);
        var o = setup(src, defaults, cfg, [{ id: 1, x: 0, y: 0, size: r, isVirus: true, maxPointRad: r, pts: pts }]);
        frame(o);
        var ok = frame(o), gl = o.R.gl, px = new Uint8Array(4);
        /* inside the body, away from the mass label in the middle */
        gl.readPixels(W / 2 + 60, H / 2 + 40, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        var err = gl.getError();
        gl.getExtension('WEBGL_lose_context').loseContext();
        return { ok: ok, px: Array.prototype.slice.call(px), glError: err };
    }
    /* One cell's body colour on WebGL: cfg.cell is laid over a plain cell (spectator, own,
     * virus, nick), cfg.mode is the game mode. The middle of the body, labels off. */
    function cellPixel(src, defaults, cfg) {
        var pts = [], n = 64, r = 120;
        for (var i = 0; i < n; i++) pts.push(Math.cos(i / n * 2 * Math.PI) * r, Math.sin(i / n * 2 * Math.PI) * r);
        var o = setup(src, defaults, cfg, [{ id: 1, x: 0, y: 0, size: r, isVirus: false, maxPointRad: r, pts: pts, color: '#ff3b3b', nick: '' }]);
        var c = o.env.LM.cells[0];
        Object.assign(c, cfg.cell || {});
        if (c.isPlayerCellMulti) o.env.LM.playerCellsMulti.push(c);
        if (cfg.mode) o.env.LM.gameMode = o.env.application.gameMode = cfg.mode;
        if (cfg.mates) o.env.window._lmTeammateNickSet = new Set(cfg.mates);
        frame(o);
        var ok = frame(o), gl = o.R.gl, px = new Uint8Array(4);
        gl.readPixels(W / 2 + 40, H / 2 + 30, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        var err = gl.getError();
        gl.getExtension('WEBGL_lose_context').loseContext();
        return { ok: ok, px: Array.prototype.slice.call(px), glError: err, color: c.color };
    }
    /* The Dying Light virus picture: one virus (cfg.jelly: on its spiky jelly perimeter) drawn by
     * the real WebGL batch with the picture in a skin layer (found by the real _lmDlVirusLayer
     * through lmDlSync), and on a 2D canvas the way Cell.draw does it (the body path filled in
     * the virus colour at the body alpha, then the real lmDlVirusDraw). The inside of the body,
     * away from the stroke, is compared (premultiplied, as the GL canvas holds it). The factory
     * must expose R.__dl = { sync: lmDlSync, draw: lmDlVirusDraw }. cfg.off: Dying Light off. */
    function dlVirus(src, defaults, cfg) {
        var r = 120, n = 96, pts = [];
        /* alternating points a little further out, like movePoints for a virus */
        for (var i = 0; i < n; i++) {
            var pr = r + (i & 1 ? 0 : 5), an = i / n * 2 * Math.PI;
            pts.push(Math.cos(an) * pr, Math.sin(an) * pr);
        }
        var o = setup(src, defaults, cfg, [{ id: 1, x: 0, y: 0, size: r, isVirus: true, maxPointRad: r + 5, pts: pts }]);
        var R = o.R, env = o.env, gl = R.gl, VT = 'https://dl.test/virus.webp';
        /* the picture as cacheSkin leaves it: 512 px cut to a circle; big colour fields, a hole
         * and a half-transparent band */
        var tex = document.createElement('canvas');
        tex.width = tex.height = 512;
        var t = tex.getContext('2d');
        t.beginPath(); t.arc(256, 256, 256, 0, 2 * Math.PI); t.clip();
        var cols = ['#e03030', '#30c040', '#3060f0', '#f0d030'];
        for (var q = 0; q < 4; q++) { t.fillStyle = cols[q]; t.fillRect((q & 1) * 256, (q >> 1) * 256, 256, 256); }
        t.clearRect(200, 200, 112, 112);
        t.globalCompositeOperation = 'destination-out';
        t.fillStyle = 'rgba(0,0,0,0.5)';
        t.fillRect(0, 380, 512, 60);
        tex._lmCircle = true;
        var app = env.application;
        app.customSkinsCache[VT] = tex;
        app._lmSkinCacheKey = function (u) { return u; };
        app.getCachedSkin = function (c, k) { return k ? c[k] || null : null; };
        env.window.application = app;
        env.window.LMDyingLight = { isEnabled: function () { return !cfg.off; }, virusTexture: function () { return VT; } };
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, R.glSkinArray);
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 4, 512, 512, 1, gl.RGBA, gl.UNSIGNED_BYTE, tex);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
        R.glSkinMap[VT] = 4;
        R.__dl.sync();
        frame(o);
        var ok = frame(o), px = pixels(R), err = gl.getError();
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        var x = c.getContext('2d'), sc = cfg.scale, cell = env.LM.cells[0], ds = env.defaultSettings, dm = env.defaultmapsettings;
        x.setTransform(sc, 0, 0, sc, W / 2 - R.camX * sc, H / 2 - R.camY * sc);
        x.beginPath();
        if (cfg.jelly) {
            x.moveTo(cell.points[0].x, cell.points[0].y);
            for (var k = 1; k < cell.points.length; k++) x.lineTo(cell.points[k].x, cell.points[k].y);
        } else x.arc(cell.x, cell.y, r, 0, 2 * Math.PI, false);
        x.closePath();
        x.globalAlpha = dm.transparentViruses && ds.virusAlpha < 0.99 ? ds.virusAlpha : 1;
        x.fillStyle = ds.virusColor;
        x.fill();
        R.__dl.draw(x, cell, r, !!cfg.jelly);
        var ref = x.getImageData(0, 0, W, H).data;
        /* the plain body colour (premultiplied), to tell that the picture is there */
        var b = document.createElement('canvas').getContext('2d');
        b.fillStyle = ds.virusColor; b.fillRect(0, 0, 1, 1);
        var bc = b.getImageData(0, 0, 1, 1).data, ba = Math.round(x.globalAlpha * 255);
        var res = { ok: ok, glError: err, n: 0, over8: 0, max: 0, sum: 0, pictured: 0, glPictured: 0 };
        var cx = W / 2 - R.camX * sc, cy = H / 2 - R.camY * sc, lim = (r - 20) * sc;
        for (var yy = Math.floor(cy - lim); yy <= cy + lim; yy++) {
            for (var xx = Math.floor(cx - lim); xx <= cx + lim; xx++) {
                var dx = xx + 0.5 - cx, dy = yy + 0.5 - cy;
                if (dx * dx + dy * dy > lim * lim) continue;
                var ci = (yy * W + xx) * 4, gi = ((H - 1 - yy) * W + xx) * 4, a = ref[ci + 3], d = Math.abs(a - px[gi + 3]), pd = 0, gd = 0;
                for (var ch = 0; ch < 3; ch++) {
                    var pre = ref[ci + ch] * a / 255;
                    d = Math.max(d, Math.abs(pre - px[gi + ch]));
                    pd = Math.max(pd, Math.abs(pre - bc[ch] * ba / 255));
                    gd = Math.max(gd, Math.abs(px[gi + ch] - bc[ch] * ba / 255));
                }
                res.n++; res.sum += d;
                if (d > res.max) res.max = d;
                if (d > 8) res.over8++;
                if (pd > 24) res.pictured++;
                if (gd > 24) res.glPictured++;
            }
        }
        res.mean = res.sum / Math.max(1, res.n);
        if (cfg.dump) { res.pngGl = png(px); res.pngRef = c.toDataURL("image/png"); }
        gl.getExtension('WEBGL_lose_context').loseContext();
        return res;
    }
    /* Skin layer uploads: the same skins go through uploadSkinTexture of the reference and of the
     * working copy (decoded off the main thread, cut to the circle, put into a layer from a
     * requestAnimationFrame job; the canvas path for nodes without an image behind them) and
     * every layer must hold the same texels in both. Skins: opaque, with soft transparency, an
     * odd-sized one (resized), a 2-frame sheet (_lmSrcRect), one decoded from its Blob, a 256 px
     * cacheSkin canvas (graphics medium), an image without a canvas (no circle cut) and a canvas
     * without an image behind it. Also counts texSubImage3D / texImage2D calls that read a canvas
     * the browser keeps in CPU memory (that upload waits for the GPU: 20-70 ms per skin). */
    async function skinUploads(oldSrc, newSrc, defaults) {
        function paint(w, h, kind) {
            var c = document.createElement('canvas');
            c.width = w; c.height = h;
            var x = c.getContext('2d');
            for (var i = 0; i < 12; i++) {
                x.fillStyle = 'hsl(' + (i * 37 + kind * 50) + ',80%,' + (35 + (i % 3) * 15) + '%)';
                x.fillRect((i % 4) * w / 4, ((i / 4) | 0) * h / 3, w / 4 + 1, h / 3 + 1);
            }
            x.strokeStyle = '#fff'; x.lineWidth = 7;
            x.beginPath(); x.moveTo(0, 0); x.lineTo(w, h); x.moveTo(w, 0); x.lineTo(0, h); x.stroke();
            x.font = '700 ' + Math.round(h / 4) + 'px Arial'; x.fillStyle = '#000'; x.fillText('LM' + kind, w / 5, h / 2);
            if (kind === 1 || kind === 4) {
                /* soft transparency: an alpha ramp and a hole */
                x.globalCompositeOperation = 'destination-out';
                var g = x.createLinearGradient(0, 0, w, 0);
                g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.9)');
                x.fillStyle = g; x.fillRect(0, 0, w, h);
                x.fillStyle = 'rgba(0,0,0,0.5)'; x.beginPath(); x.arc(w / 2, h / 2, h / 6, 0, 7); x.fill();
            }
            return c;
        }
        function load(c) {
            return new Promise(function (done) { c.toBlob(done, 'image/png'); }).then(function (blob) {
                var img = new Image();
                img.src = URL.createObjectURL(blob);
                return img.decode().then(function () { return { img: img, blob: blob }; });
            });
        }
        function cutCanvas(img, depth, rect) {
            var c = document.createElement('canvas');
            c.width = c.height = depth;
            var x = c.getContext('2d');
            x.beginPath(); x.arc(depth / 2, depth / 2, depth / 2, 0, 2 * Math.PI, false); x.clip();
            if (rect) x.drawImage(img, rect[0], rect[1], rect[2], rect[3], 0, 0, depth, depth);
            else x.drawImage(img, 0, 0, depth, depth);
            c._lmSrc = img; c._lmCircle = true;
            if (rect) c._lmSrcRect = rect;
            return c;
        }
        var specs = [[512, 512, 0, 'canvas'], [512, 512, 1, 'canvas'], [300, 220, 2, 'canvas'], [1024, 512, 3, 'sheet'], [512, 512, 4, 'blob'],
            [512, 512, 5, 'canvas256'], [400, 400, 6, 'image'], [512, 512, 7, 'plain']];
        var imgs = [];
        for (var s = 0; s < specs.length; s++) imgs.push(await load(paint(specs[s][0], specs[s][1], specs[s][2])));
        function nodes() {
            return specs.map(function (sp, i) {
                var im = imgs[i].img;
                if (sp[3] === 'image') return im;
                if (sp[3] === 'plain') { var p = cutCanvas(im, 512); p._lmSrc = null; p._lmCircle = true; return p; }
                if (sp[3] === 'sheet') return cutCanvas(im, 512, [0, 0, sp[0] / 2, sp[1]]);
                if (sp[3] === 'blob') { var b = new Image(); b.src = im.src; b._lmBlob = imgs[i].blob; return b.decode().then(function () { return cutCanvas(b, 512); }); }
                return cutCanvas(im, sp[3] === 'canvas256' ? 256 : 512);
            });
        }
        async function run(src) {
            var o = setup(src, defaults, { scale: 0.35, jelly: true }, []), R = o.R, gl = R.gl;
            var st = { cpuReads: 0, canvasReads3D: 0 };
            var t3 = gl.texSubImage3D, t2 = gl.texImage2D;
            /* a canvas made with willReadFrequently (or one Chrome moved to the CPU) */
            var cpu = function (c) { try { return !!(c && c.getContext && c._lmCtx && c._lmCtx.getContextAttributes && c._lmCtx.getContextAttributes().willReadFrequently); } catch (e) { return false; } };
            gl.texSubImage3D = function () { var c = arguments[arguments.length - 1]; if (c && c.getContext) st.canvasReads3D++; if (cpu(c)) st.cpuReads++; return t3.apply(gl, arguments); };
            gl.texImage2D = function () { var c = arguments[arguments.length - 1]; if (cpu(c)) st.cpuReads++; return t2.apply(gl, arguments); };
            var ns = await Promise.all(nodes()), layers = [];
            for (var i = 0; i < ns.length; i++) {
                var url = 'https://skins.test/up' + i + '.png';
                R._glSkinFrame = (R._glSkinFrame || 0) + 3;
                R.uploadSkinTexture(url, ns[i]);
                for (var f = 0; f < 200 && !(R.glSkinMap[url] >= 0) && R.glSkinMap[url] !== -1; f++) await new Promise(function (d) { requestAnimationFrame(d); });
                layers.push(R.glSkinMap[url]);
            }
            gl.texSubImage3D = t3; gl.texImage2D = t2;
            var fb = gl.createFramebuffer(), texels = [];
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
            for (var l = 0; l < layers.length; l++) {
                var b = new Uint8Array(512 * 512 * 4);
                if (layers[l] >= 0) {
                    gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, R.glSkinArray, 0, layers[l]);
                    gl.readPixels(0, 0, 512, 512, gl.RGBA, gl.UNSIGNED_BYTE, b);
                }
                texels.push(b);
            }
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
            gl.deleteFramebuffer(fb);
            st.layers = layers;
            st.glError = gl.getError();
            st.texels = texels;
            gl.getExtension('WEBGL_lose_context').loseContext();
            return st;
        }
        var a = await run(oldSrc), b = await run(newSrc);
        var res = { skins: specs.length, uploadedOld: 0, uploadedNew: 0, differing: 0, max: 0, partial: 0, perSkin: [], cpuReadsOld: a.cpuReads, cpuReadsNew: b.cpuReads,
            canvasReads3DNew: b.canvasReads3D, glError: b.glError };
        for (var k = 0; k < specs.length; k++) {
            if (a.layers[k] >= 0) res.uploadedOld++;
            if (b.layers[k] >= 0) res.uploadedNew++;
            var ta = a.texels[k], tb = b.texels[k], dn = 0, partial = 0;
            for (var q = 0; q < ta.length; q++) {
                var d = Math.abs(ta[q] - tb[q]);
                if (d) { dn++; if (d > res.max) res.max = d; }
                if ((q & 3) === 3 && ta[q] > 0 && ta[q] < 255) partial++;
            }
            res.differing += dn;
            res.partial += partial;
            res.perSkin.push(specs[k][3] + specs[k][2] + ':' + dn);
        }
        res.sweep = gpuPutSweep(newSrc, defaults);
        return res;
    }
    /* Every premultiplied colour value at every alpha (a CPU canvas filled with putImageData)
     * through _lmSkinGpuPut must give the texels texSubImage3D from that canvas gives (the
     * browser's CPU conversion), and the GL state the frame relies on must be as before. */
    function gpuPutSweep(src, defaults0) {
        var o = setup(src, defaults0, { scale: 0.35, jelly: true }, []), R = o.R, gl = R.gl;
        var res = { available: typeof R._lmSkinGpuPut === 'function' && !!R._lmSkinPut, differing: 0, max: 0, state: [] };
        if (!res.available) { gl.getExtension('WEBGL_lose_context').loseContext(); return res; }
        var cv = document.createElement('canvas');
        cv.width = cv.height = 512;
        var cx = cv.getContext('2d', { willReadFrequently: true }), id = cx.createImageData(512, 512);
        for (var y = 0; y < 512; y++) for (var x = 0; x < 512; x++) {
            /* quadrants: colour value x & 255 at alpha y & 255, with different channel orders */
            var u = x & 255, al = y & 255, q = (x >> 8) + 2 * (y >> 8), i = (y * 512 + x) * 4;
            id.data[i] = q & 1 ? 255 - u : u; id.data[i + 1] = q & 2 ? u : 255 - u; id.data[i + 2] = (u * 7 + q * 50) & 255; id.data[i + 3] = al;
        }
        cx.putImageData(id, 0, 0);
        /* the frame's state before the upload job */
        var vao = gl.createVertexArray();
        gl.useProgram(R.glCellProgram);
        gl.bindVertexArray(vao);
        gl.enable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
        gl.viewport(0, 0, W, H);
        gl.activeTexture(gl.TEXTURE0);
        var snap = function () {
            return [gl.getParameter(gl.CURRENT_PROGRAM) === R.glCellProgram, gl.getParameter(gl.VERTEX_ARRAY_BINDING) === vao, gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) === null,
                Array.from(gl.getParameter(gl.VIEWPORT)).join(), gl.isEnabled(gl.BLEND), gl.isEnabled(gl.DEPTH_TEST), gl.isEnabled(gl.DITHER), gl.getParameter(gl.ACTIVE_TEXTURE),
                gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL)].join('|');
        };
        var before = snap();
        R._lmSkinGpuPut(cv, 5, true);
        var after = snap();
        res.stateKept = before === after;
        res.state = [before, after];
        gl.bindVertexArray(null);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, R.glSkinArray);
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 6, 512, 512, 1, gl.RGBA, gl.UNSIGNED_BYTE, cv);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
        var fb = gl.createFramebuffer(), got = new Uint8Array(512 * 512 * 4), want = new Uint8Array(512 * 512 * 4);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
        gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, R.glSkinArray, 0, 5);
        gl.readPixels(0, 0, 512, 512, gl.RGBA, gl.UNSIGNED_BYTE, got);
        gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, R.glSkinArray, 0, 6);
        gl.readPixels(0, 0, 512, 512, gl.RGBA, gl.UNSIGNED_BYTE, want);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        for (var k = 0; k < got.length; k++) {
            var d = Math.abs(got[k] - want[k]);
            if (d) { res.differing++; if (d > res.max) res.max = d; }
        }
        res.glError = gl.getError();
        /* a texture array that cannot be drawn into (no storage: incomplete attachment): false,
         * so the caller uploads from the canvas, and the frame's state as before */
        var realArr = R.glSkinArray, bad = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, bad);
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
        gl.useProgram(R.glCellProgram);
        gl.bindVertexArray(vao);
        gl.enable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
        gl.viewport(0, 0, W, H);
        gl.activeTexture(gl.TEXTURE0);
        var before2 = snap();
        R.glSkinArray = bad;
        var put2;
        try { put2 = R._lmSkinGpuPut(cv, 0, true); } catch (e) { put2 = 'threw ' + e; }
        R.glSkinArray = realArr;
        res.incomplete = { result: put2, stateKept: snap() === before2, glError: gl.getError() };
        /* the real array again: drawn on the GPU (asked once per array) */
        var put3 = R._lmSkinGpuPut(cv, 5, true);
        res.incomplete.realAgain = put3;
        gl.bindVertexArray(null);
        gl.getExtension('WEBGL_lose_context').loseContext();
        return res;
    }
    /* The teammate indicator and chat bubble of a WebGL cell drawn by the GL text pass
     * (_lmGlMarks): an earlier small cell under the indicator, a later big cell over part of it,
     * the bubble (alpha 0.5 of textAlpha) over the cell's own body. Compared pixel by pixel with
     * Canvas2D drawing the same images (drawImage, same world transform) over the frame without
     * marks, where no later cell covers them; where the later cell covers them the frame must be
     * the frame without marks. Pixels 3 px around the cover's edge are left out (antialiasing).
     * cfg: scale, dpr, jelly, textAlpha, restore (after a WebGL context loss), noAtlas. */
    async function marksGpu(src, defaults, cfg) {
        function disc(id, x, y, r, nick) {
            var pts = [], n = 96;
            for (var i = 0; i < n; i++) pts.push(x + Math.cos(i / n * 2 * Math.PI) * r, y + Math.sin(i / n * 2 * Math.PI) * r);
            return { id: id, x: x, y: y, size: r, isVirus: false, maxPointRad: r, pts: pts, color: ['#3388ff', '#33ff66', '#cc33ff'][id % 3], nick: nick };
        }
        var scene = [disc(1, 30, -60, 45, 'under'), disc(2, 60, 80, 80, 'mate'), disc(3, 205, -55, 140, 'big')];
        var o = setup(src, defaults, { scale: cfg.scale, jelly: cfg.jelly, map: { noNames: true, showMass: false, teammatesInd: true, showChat: true } }, scene);
        var R = o.R, env = o.env, dpr = cfg.dpr || 1;
        R.canvasWidth = W / dpr; R.canvasHeight = H / dpr;
        /* without the label atlas: the marks get textures of their own */
        if (cfg.noAtlas) R._lmTextAtlasOff = true;
        /* the indicator: opaque stripes, an alpha ramp and a hole (filtering and alpha of its edges) */
        var ind = document.createElement('canvas');
        ind.width = 90; ind.height = 50;
        var ix = ind.getContext('2d');
        for (var k = 0; k < 9; k++) { ix.fillStyle = k & 1 ? '#ffffff' : '#e03030'; ix.fillRect(k * 5, 0, 5, 50); }
        var g = ix.createLinearGradient(45, 0, 90, 0);
        g.addColorStop(0, 'rgba(20,40,220,1)'); g.addColorStop(1, 'rgba(20,40,220,0.1)');
        ix.fillStyle = g; ix.fillRect(45, 0, 45, 50);
        ix.clearRect(60, 15, 12, 12);
        R.indicator = ind;
        env.defaultSettings.indicators = 'normal';
        env.window.teammatenicks = ['mate'];
        env.window._lmTeammateNickSet = new Set(['mate']);
        /* the bubble raster and the cell side of drawChat (lmChatBubble draws it at 0.5 alpha) */
        var bub = document.createElement('canvas');
        bub.width = 120; bub.height = 36;
        var bx = bub.getContext('2d');
        bx.fillStyle = 'rgba(255,255,255,0.9)'; bx.fillRect(0, 0, 120, 36);
        bx.fillStyle = '#202020'; bx.fillRect(10, 10, 100, 6); bx.fillRect(10, 22, 70, 6);
        var mate = env.LM.cells[1], BR = [0, 110, 120, 36];
        var ce = { message: 'hi', time: 1 };
        mate.lmChatLine = function () { return ce; };
        mate.setDrawing = mate.setDrawingScale = function () { };
        mate.lmChatBubble = function (ctx) { var a = ctx.globalAlpha; ctx.globalAlpha = a * 0.5; ctx.drawImage(bub, BR[0], BR[1], BR[2], BR[3]); ctx.globalAlpha = a; };
        /* the seconds merge timer (cfg.merge, _lmGlMerge): a text raster with stripes and an alpha
         * ramp over the earlier cell and the mate's own body, partly under the later big cell;
         * the cell side of drawMerge (its place comes from the Canvas2D nick layout) */
        var mg = null, MB = [20, -30, 100, 50];
        if (cfg.merge) {
            mg = document.createElement('canvas');
            mg.width = 100; mg.height = 50;
            var mx = mg.getContext('2d');
            for (var q = 0; q < 10; q++) { mx.fillStyle = q & 1 ? '#000000' : '#ffffff'; mx.fillRect(q * 10, 0, 10, 50); }
            var mgr = mx.createLinearGradient(0, 0, 0, 50);
            mgr.addColorStop(0, 'rgba(255,200,0,1)'); mgr.addColorStop(1, 'rgba(255,200,0,0.15)');
            mx.fillStyle = mgr; mx.fillRect(0, 25, 100, 25);
            mate.lmLabels = function () { return 1; };
            mate.setNick = function () { return false; };
            mate.setMass = function () { return true; };
            mate.drawMerge = function (ctx) { ctx.drawImage(mg, MB[0], MB[1], MB[2], MB[3]); };
        }
        if (cfg.textAlpha != null) env.defaultSettings.textAlpha = cfg.textAlpha;
        function shot(marks) {
            R._glSkinFrame = (R._glSkinFrame || 0) + 1;
            mate._lmMkOk = marks ? R._glSkinFrame : 0;
            mate._lmMgOk = marks && mg ? R._glSkinFrame : 0;
            frame(o);
            var ok = frame(o);
            return { ok: ok, px: pixels(R), marked: R._lmGlMarked(mate) && (!mg || R._lmGlMerged(mate)) };
        }
        var before = shot(false);
        if (cfg.restore) { await loseAndRestore(o); env.window.teammatenicks = ['mate']; before = shot(false); }
        var after = shot(true);
        /* Canvas2D: the marks drawn over the frame without them (rows flipped from readPixels) */
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        var x = c.getContext('2d'), im = x.createImageData(W, H), a0 = before.px;
        for (var y = 0; y < H; y++) for (var i = 0; i < W; i++) {
            var s = ((H - 1 - y) * W + i) * 4, d = (y * W + i) * 4, al = a0[s + 3];
            im.data[d] = al ? Math.min(255, Math.round(a0[s] * 255 / al)) : 0;
            im.data[d + 1] = al ? Math.min(255, Math.round(a0[s + 1] * 255 / al)) : 0;
            im.data[d + 2] = al ? Math.min(255, Math.round(a0[s + 2] * 255 / al)) : 0;
            im.data[d + 3] = al;
        }
        x.putImageData(im, 0, 0);
        var sc = cfg.scale * dpr;
        x.setTransform(sc, 0, 0, sc, W / 2 - R.camX * sc, H / 2 - R.camY * sc);
        var ta = env.defaultSettings.textAlpha != null ? env.defaultSettings.textAlpha : 1;
        x.drawImage(ind, mate.x - 45, mate.y - mate.size - 90);
        /* the timer after the (hidden) labels, with the label alpha, before the bubble */
        x.globalAlpha = ta;
        if (mg) x.drawImage(mg, MB[0], MB[1], MB[2], MB[3]);
        x.globalAlpha = ta * 0.5;
        x.drawImage(bub, BR[0], BR[1], BR[2], BR[3]);
        x.setTransform(1, 0, 0, 1, 0, 0);
        var ref = x.getImageData(0, 0, W, H).data;
        /* screen boxes of the marks and the cover */
        var big = env.LM.cells[2];
        var bcx = W / 2 + (big.x - R.camX) * sc, bcy = H / 2 + (big.y - R.camY) * sc, br = big.size * sc;
        function box(wx, wy, ww, wh) { return [W / 2 + (wx - R.camX) * sc, H / 2 + (wy - R.camY) * sc, W / 2 + (wx + ww - R.camX) * sc, H / 2 + (wy + wh - R.camY) * sc]; }
        var boxes = [box(mate.x - 45, mate.y - mate.size - 90, 90, 50), box(BR[0], BR[1], BR[2], BR[3])];
        if (mg) boxes.push(box(MB[0], MB[1], MB[2], MB[3]));
        var res = { ok: before.ok && after.ok, marked: after.marked, shown: 0, covered: 0, coveredDiff: 0, shownMax: 0, shownSum: 0, over4: 0, outside: 0, glError: 0 };
        var p1 = after.px;
        for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) {
            var inBox = false;
            for (var b = 0; b < boxes.length; b++) { var q = boxes[b]; if (xx + 0.5 > q[0] && xx + 0.5 < q[2] && yy + 0.5 > q[1] && yy + 0.5 < q[3]) inBox = true; }
            var gs = ((H - 1 - yy) * W + xx) * 4, rs = (yy * W + xx) * 4;
            if (!inBox) {
                /* nothing else changes */
                if (p1[gs] !== a0[gs] || p1[gs + 1] !== a0[gs + 1] || p1[gs + 2] !== a0[gs + 2] || p1[gs + 3] !== a0[gs + 3]) res.outside++;
                continue;
            }
            var dd = Math.sqrt((xx + 0.5 - bcx) * (xx + 0.5 - bcx) + (yy + 0.5 - bcy) * (yy + 0.5 - bcy));
            if (Math.abs(dd - br) < 3) continue;
            if (dd < br) {
                res.covered++;
                if (p1[gs] !== a0[gs] || p1[gs + 1] !== a0[gs + 1] || p1[gs + 2] !== a0[gs + 2] || p1[gs + 3] !== a0[gs + 3]) res.coveredDiff++;
                continue;
            }
            res.shown++;
            /* premultiplied, as the GL frame */
            var ra = ref[rs + 3], m = 0;
            for (var ch = 0; ch < 3; ch++) m = Math.max(m, Math.abs(p1[gs + ch] - Math.round(ref[rs + ch] * ra / 255)));
            m = Math.max(m, Math.abs(p1[gs + 3] - ra));
            res.shownSum += m;
            if (m > res.shownMax) res.shownMax = m;
            if (m > 4) res.over4++;
        }
        res.shownMean = res.shown ? res.shownSum / res.shown : 0;
        res.glError = R.gl.getError();
        R.gl.getExtension('WEBGL_lose_context').loseContext();
        return res;
    }
    /* The selected-cell ring of the GL scene (drawWebGLSelectedRing, frames whose overlay the join
     * entrance or the death cinematic keeps) against Canvas2D drawRing over the same frame: last,
     * over the selected cell and a later bigger cell that covers part of it. Pixels within 1.5 px
     * of the ring's edges (antialiasing) are compared apart; nothing else may change. */
    async function ringGpu(src, defaults, cfg) {
        function disc(id, x, y, r) {
            var pts = [], n = 128;
            for (var i = 0; i < n; i++) pts.push(x + Math.cos(i / n * 2 * Math.PI) * r, y + Math.sin(i / n * 2 * Math.PI) * r);
            return { id: id, x: x, y: y, size: r, isVirus: false, maxPointRad: r, pts: pts, color: ['#3388ff', '#33ff66'][id % 2], nick: '' };
        }
        var r0 = cfg.size || 120;
        var o = setup(src, defaults, { scale: cfg.scale, jelly: cfg.jelly, map: { noNames: true, showMass: false } }, [disc(1, -40, 10, r0), disc(2, r0 + 20, 40, r0 * 1.25 + 10)]);
        var R = o.R, env = o.env, dpr = cfg.dpr || 1;
        R.canvasWidth = W / dpr; R.canvasHeight = H / dpr;
        var sel = env.LM.cells.filter(function (c) { return c.id === 1; })[0];
        frame(o);
        frame(o);
        var a0 = pixels(R);
        if (cfg.restore) { await loseAndRestore(o); frame(o); frame(o); a0 = pixels(R); }
        env.LM.indexedCells = { 1: sel };
        env.LM.selected = 1;
        var ok = frame(o);
        var drawn = R.drawWebGLSelectedRing();
        var p1 = pixels(R);
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        var x = c.getContext('2d'), im = x.createImageData(W, H);
        for (var y = 0; y < H; y++) for (var i = 0; i < W; i++) {
            var s = ((H - 1 - y) * W + i) * 4, d = (y * W + i) * 4, al = a0[s + 3];
            im.data[d] = al ? Math.min(255, Math.round(a0[s] * 255 / al)) : 0;
            im.data[d + 1] = al ? Math.min(255, Math.round(a0[s + 1] * 255 / al)) : 0;
            im.data[d + 2] = al ? Math.min(255, Math.round(a0[s + 2] * 255 / al)) : 0;
            im.data[d + 3] = al;
        }
        x.putImageData(im, 0, 0);
        var sc = cfg.scale * dpr;
        x.setTransform(sc, 0, 0, sc, W / 2 - R.camX * sc, H / 2 - R.camY * sc);
        R.drawRing(x, sel.x, sel.y, sel.size, 0.75, '#ffffff');
        x.setTransform(1, 0, 0, 1, 0, 0);
        var ref = x.getImageData(0, 0, W, H).data;
        var cx = W / 2 + (sel.x - R.camX) * sc, cy = H / 2 + (sel.y - R.camY) * sc, ro = sel.size * sc, ri = Math.max(0, sel.size - 20) * sc;
        var res = { ok: ok, drawn: drawn, band: 0, bandOver2: 0, bandMax: 0, edge: 0, edgeMax: 0, edgeSum: 0, outside: 0, glError: 0 };
        for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) {
            var dd = Math.sqrt((xx + 0.5 - cx) * (xx + 0.5 - cx) + (yy + 0.5 - cy) * (yy + 0.5 - cy));
            var gs = ((H - 1 - yy) * W + xx) * 4, rs = (yy * W + xx) * 4;
            var ra = ref[rs + 3], m = 0;
            for (var ch = 0; ch < 3; ch++) m = Math.max(m, Math.abs(p1[gs + ch] - Math.round(ref[rs + ch] * ra / 255)));
            m = Math.max(m, Math.abs(p1[gs + 3] - ra));
            var edge = Math.abs(dd - ro) < 1.5 || (ri > 0 && Math.abs(dd - ri) < 1.5);
            if (edge) { res.edge++; res.edgeSum += m; if (m > res.edgeMax) res.edgeMax = m; continue; }
            if (dd < ro && dd > ri) { res.band++; if (m > res.bandMax) res.bandMax = m; if (m > 2) res.bandOver2++; continue; }
            /* away from the ring: the frame as before */
            if (p1[gs] !== a0[gs] || p1[gs + 1] !== a0[gs + 1] || p1[gs + 2] !== a0[gs + 2] || p1[gs + 3] !== a0[gs + 3]) res.outside++;
        }
        res.edgeMean = res.edge ? res.edgeSum / res.edge : 0;
        res.glError = R.gl.getError();
        R.gl.getExtension('WEBGL_lose_context').loseContext();
        return res;
    }
    /* The FB friend badge and a special effect of an own WebGL cell drawn by the GL text pass
     * (_lmGlMarks 0), then its multibox ring over them (_lmGlRingOne; the ring pass leaves the
     * cell out): an earlier small cell under them, a later big cell over part of the effect.
     * Pixels compared with Canvas2D drawing the same two images (drawImage, same world transform)
     * over the frame without them; where the later cell covers them, and in the ring band (drawn
     * over them as in Canvas2D), the frame must be the frame without them. 3 px around the
     * cover's edge and 2 px around the ring band's edges are left out (antialiasing).
     * cfg: scale, dpr, jelly, restore (after a WebGL context loss), skinAlpha (transparent skins). */
    async function fgGpu(src, defaults, cfg) {
        function disc(id, x, y, r, nick, own) {
            var pts = [], n = 96;
            for (var i = 0; i < n; i++) pts.push(x + Math.cos(i / n * 2 * Math.PI) * r, y + Math.sin(i / n * 2 * Math.PI) * r);
            return { id: id, x: x, y: y, size: r, isVirus: false, maxPointRad: r, pts: pts, color: ['#3388ff', '#33ff66', '#cc33ff'][id % 3], nick: nick, own: own };
        }
        var scene = [disc(1, 40, -150, 45, 'under'), disc(2, 0, 0, 151, 'mate', 1), disc(3, -200, -230, 150, 'big')];
        var map = { noNames: true, showMass: false, FBTracking: true };
        if (cfg.skinAlpha) { map.transparentSkins = true; map.myTransparentSkin = true; }
        var o = setup(src, defaults, { scale: cfg.scale, jelly: cfg.jelly, map: map, settings: cfg.skinAlpha ? { skinsAlpha: cfg.skinAlpha } : {} }, scene);
        var R = o.R, env = o.env, dpr = cfg.dpr || 1;
        R.canvasWidth = W / dpr; R.canvasHeight = H / dpr;
        /* the badge: stripes, an alpha ramp and a hole; the effect: a checker with a soft edge */
        var badge = document.createElement('canvas');
        badge.width = 64; badge.height = 64;
        var bx = badge.getContext('2d');
        for (var k = 0; k < 8; k++) { bx.fillStyle = k & 1 ? '#ffffff' : '#2060e0'; bx.fillRect(k * 8, 0, 8, 64); }
        var g = bx.createLinearGradient(0, 32, 0, 64);
        g.addColorStop(0, 'rgba(240,200,20,1)'); g.addColorStop(1, 'rgba(240,200,20,0.15)');
        bx.fillStyle = g; bx.fillRect(0, 32, 64, 32);
        bx.clearRect(24, 8, 14, 14);
        var hat = document.createElement('canvas');
        hat.width = 80; hat.height = 80;
        var hx = hat.getContext('2d');
        for (var a = 0; a < 8; a++) for (var b = 0; b < 8; b++) { hx.fillStyle = (a + b) & 1 ? 'rgba(200,30,30,0.9)' : 'rgba(30,30,30,1)'; hx.fillRect(a * 10, b * 10, 10, 10); }
        hx.clearRect(0, 0, 80, 6);
        var mate = env.LM.cells[1];
        /* the cell's badge and effect as cell.draw has them (lmFbBadge, drawSpecialSkin: a hat at
         * the place the real "Hat" uses) */
        mate.lmFbBadge = function () { return badge; };
        mate.drawSpecialSkin = function (ctx, y) { ctx.drawImage(hat, this.x - 1 / 2 * y, this.y - 3 / 2 * y, y, y); };
        window.SpecialEffectPlayers = { mate: 'Hat' };
        function shot(on) {
            R._glSkinFrame = (R._glSkinFrame || 0) + 1;
            mate._lmFgOk = on ? R._glSkinFrame : 0;
            frame(o);
            var ok = frame(o);
            return { ok: ok, px: pixels(R), done: R._lmGlFgDone(mate) };
        }
        var before = shot(false);
        if (cfg.restore) { await loseAndRestore(o); before = shot(false); }
        var after = shot(true);
        var ring = new Float32Array(9), hasRing = R._lmMbRingPut(mate, ring, 0, R.scale);
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        var x = c.getContext('2d'), im = x.createImageData(W, H), a0 = before.px;
        for (var y = 0; y < H; y++) for (var i = 0; i < W; i++) {
            var s = ((H - 1 - y) * W + i) * 4, d = (y * W + i) * 4, al = a0[s + 3];
            im.data[d] = al ? Math.min(255, Math.round(a0[s] * 255 / al)) : 0;
            im.data[d + 1] = al ? Math.min(255, Math.round(a0[s + 1] * 255 / al)) : 0;
            im.data[d + 2] = al ? Math.min(255, Math.round(a0[s + 2] * 255 / al)) : 0;
            im.data[d + 3] = al;
        }
        x.putImageData(im, 0, 0);
        var sc = cfg.scale * dpr, y0 = mate.size;
        x.setTransform(sc, 0, 0, sc, W / 2 - R.camX * sc, H / 2 - R.camY * sc);
        x.globalAlpha = cfg.skinAlpha || 1;
        x.drawImage(badge, mate.x - 1 / 2 * y0, mate.y - y0, y0, y0);
        x.globalAlpha = 1;
        x.drawImage(hat, mate.x - 1 / 2 * y0, mate.y - 3 / 2 * y0, y0, y0);
        x.setTransform(1, 0, 0, 1, 0, 0);
        var ref = x.getImageData(0, 0, W, H).data;
        var big = env.LM.cells[2];
        var bcx = W / 2 + (big.x - R.camX) * sc, bcy = H / 2 + (big.y - R.camY) * sc, br = big.size * sc;
        var mcx = W / 2 + (mate.x - R.camX) * sc, mcy = H / 2 + (mate.y - R.camY) * sc, ro = ring[2] * sc, ri = ring[2] * ring[3] * sc;
        function box(wx, wy, ww, wh) { return [W / 2 + (wx - R.camX) * sc, H / 2 + (wy - R.camY) * sc, W / 2 + (wx + ww - R.camX) * sc, H / 2 + (wy + wh - R.camY) * sc]; }
        var boxes = [box(mate.x - y0 / 2, mate.y - y0, y0, y0), box(mate.x - y0 / 2, mate.y - 1.5 * y0, y0, y0)];
        var res = { ok: before.ok && after.ok, done: after.done, ring: hasRing, shown: 0, covered: 0, coveredDiff: 0, ringPx: 0, ringDiff: 0, shownMax: 0, shownSum: 0, over4: 0, outside: 0, glError: 0 };
        var p1 = after.px;
        for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) {
            var inBox = false;
            for (var q = 0; q < boxes.length; q++) { var bq = boxes[q]; if (xx + 0.5 > bq[0] && xx + 0.5 < bq[2] && yy + 0.5 > bq[1] && yy + 0.5 < bq[3]) inBox = true; }
            var gs = ((H - 1 - yy) * W + xx) * 4, rs = (yy * W + xx) * 4;
            var same = p1[gs] === a0[gs] && p1[gs + 1] === a0[gs + 1] && p1[gs + 2] === a0[gs + 2] && p1[gs + 3] === a0[gs + 3];
            if (!inBox) {
                if (!same) res.outside++;
                continue;
            }
            var dd = Math.sqrt((xx + 0.5 - bcx) * (xx + 0.5 - bcx) + (yy + 0.5 - bcy) * (yy + 0.5 - bcy));
            if (Math.abs(dd - br) < 3) continue;
            if (dd < br) {
                res.covered++;
                if (!same) res.coveredDiff++;
                continue;
            }
            var dm = Math.sqrt((xx + 0.5 - mcx) * (xx + 0.5 - mcx) + (yy + 0.5 - mcy) * (yy + 0.5 - mcy));
            if (hasRing && dm > ri - 2 && dm < ro + 2) {
                if (dm > ri + 2 && dm < ro - 2) {
                    res.ringPx++;
                    if (!same) res.ringDiff++;
                }
                continue;
            }
            res.shown++;
            var ra = ref[rs + 3], m = 0;
            for (var ch = 0; ch < 3; ch++) m = Math.max(m, Math.abs(p1[gs + ch] - Math.round(ref[rs + ch] * ra / 255)));
            m = Math.max(m, Math.abs(p1[gs + 3] - ra));
            res.shownSum += m;
            if (m > res.shownMax) res.shownMax = m;
            if (m > 4) res.over4++;
        }
        res.shownMean = res.shown ? res.shownSum / res.shown : 0;
        res.glError = R.gl.getError();
        R.gl.getExtension('WEBGL_lose_context').loseContext();
        window.SpecialEffectPlayers = undefined;
        return res;
    }
    /* Cell contours drawn by the GL batch (u_contour / the ring in the jelly fill stream) against
     * Canvas2D doing what Cell.draw does: per cell in order, the body stroked 20 wide in its colour
     * (at cellsAlpha), then the skin clipped to the body (jelly: with its border stroke). Cells:
     * one without skin seen through the empty inside of a later big one, an opaque skin, a skin
     * with see-through parts. Pixels within 1.5 px of an edge are compared apart, skin texels
     * apart (texture filtering); cfg.labels: the earlier cell's nick must show through.
     * cfg.fill: contours off, the bodies filled (the jelly skin border clipped to the body, as
     * Cell.draw: nothing of it outside). */
    function contoursGpu(src, defaults, cfg) {
        function disc(id, x, y, r, color, nick) {
            var pts = [], n = 128;
            for (var i = 0; i < n; i++) pts.push(x + Math.cos(i / n * 2 * Math.PI) * r, y + Math.sin(i / n * 2 * Math.PI) * r);
            return { id: id, x: x, y: y, size: r, isVirus: false, maxPointRad: r, pts: pts, color: color, nick: nick };
        }
        var scene = [disc(1, -260, -40, 70, '#3388ff', 'under'), disc(2, 230, 60, 110, '#ff8800', 'Legend'),
            disc(3, -40, 190, 130, '#cc33ff', 'sk1n'), disc(4, -200, 40, 260, '#33ff66', '')];
        var map = { noNames: !cfg.labels, showMass: false, cellContours: !cfg.fill };
        var settings = {};
        if (cfg.alpha) { map.transparentCells = true; settings.cellsAlpha = cfg.alpha; }
        var o = setup(src, defaults, { scale: cfg.scale, jelly: cfg.jelly, map: map, settings: settings }, scene);
        var R = o.R, env = o.env, dpr = cfg.dpr || 1;
        R.canvasWidth = W / dpr; R.canvasHeight = H / dpr;
        frame(o);
        var ok = frame(o);
        var p1 = pixels(R);
        var res = { ok: ok, strict: 0, strictMax: 0, over2: 0, skin: 0, skinSum: 0, skinOver24: 0, edge: 0, edgeSum: 0, edgeMax: 0,
            rim: 0, hollow: '', labelPx: 0, glError: 0 };
        var sc = cfg.scale * dpr, cells = env.LM.cells, skins = window.__glbSkinned;
        if (cfg.labels) {
            /* the same frame without the nick: pixels inside the earlier cell must differ */
            env.defaultmapsettings.noNames = true;
            frame(o); frame(o);
            var p0 = pixels(R), c1 = cells[0];
            for (var ly = 0; ly < H; ly++) for (var lx = 0; lx < W; lx++) {
                var wx = (lx + 0.5 - W / 2) / sc + R.camX, wy = (ly + 0.5 - H / 2) / sc + R.camY;
                if ((wx - c1.x) * (wx - c1.x) + (wy - c1.y) * (wy - c1.y) > 50 * 50) continue;
                var li = ((H - 1 - ly) * W + lx) * 4;
                if (p0[li] !== p1[li] || p0[li + 1] !== p1[li + 1] || p0[li + 2] !== p1[li + 2]) res.labelPx++;
            }
            res.glError = R.gl.getError();
            R.gl.getExtension('WEBGL_lose_context').loseContext();
            return res;
        }
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        var x = c.getContext('2d');
        x.setTransform(sc, 0, 0, sc, W / 2 - R.camX * sc, H / 2 - R.camY * sc);
        /* [cell, radius]: edges; [cell, r0, r1]: left out (the jelly skin border with cellsAlpha,
         * see below) */
        var edges = [], rims = [];
        function path(cl) {
            x.beginPath();
            if (cfg.jelly) {
                x.moveTo(cl.points[0].x, cl.points[0].y);
                for (var k = 1; k < cl.points.length; k++) x.lineTo(cl.points[k].x, cl.points[k].y);
            } else x.arc(cl.x, cl.y, cl.size, 0, 2 * Math.PI, false);
            x.closePath();
        }
        for (var i = 0; i < cells.length; i++) {
            var cl = cells[i], sk = skins[cl.targetNick];
            x.globalAlpha = cfg.alpha || 1;
            path(cl);
            if (cfg.fill) {
                x.fillStyle = cl.color;
                x.fill();
                edges.push([cl, cl.size]);
            } else {
                x.lineWidth = 20;
                x.strokeStyle = cl.color;
                x.stroke();
                edges.push([cl, cl.size - 10], [cl, cl.size + 10], [cl, cl.size]);
            }
            x.globalAlpha = 1;
            if (sk === undefined) continue;
            var img = skinCanvas(sk);
            x.save();
            path(cl);
            x.clip();
            if (cfg.jelly) {
                var lw = Math.max(~~(cl.size / 50), 10), rr = cl.maxPointRad;
                x.drawImage(img, cl.x - rr - lw, cl.y - rr - lw, 2 * rr + 2 * lw, 2 * rr + 2 * lw);
                x.lineWidth = lw;
                x.strokeStyle = cl.color;
                x.stroke();
                /* the border clipped to the body: GL draws only its inner half */
                edges.push([cl, cl.size - lw / 2]);
                /* with cellsAlpha: the GL bands pass draws the border after every body, so a
                 * later transparent ring hides it (also without contours) */
                if (cfg.alpha) rims.push([cl, cl.size - lw / 2, cl.size]);
            } else x.drawImage(img, cl.x - cl.size, cl.y - cl.size, 2 * cl.size, 2 * cl.size);
            x.restore();
        }
        x.setTransform(1, 0, 0, 1, 0, 0);
        var ref = x.getImageData(0, 0, W, H).data;
        function dist(cl, px, py) {
            var ex = W / 2 + (cl.x - R.camX) * sc, ey = H / 2 + (cl.y - R.camY) * sc;
            return Math.sqrt((px - ex) * (px - ex) + (py - ey) * (py - ey));
        }
        for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) {
            var gs = ((H - 1 - yy) * W + xx) * 4, rs = (yy * W + xx) * 4;
            var ra = ref[rs + 3], m = 0;
            for (var ch = 0; ch < 3; ch++) m = Math.max(m, Math.abs(p1[gs + ch] - Math.round(ref[rs + ch] * ra / 255)));
            m = Math.max(m, Math.abs(p1[gs + 3] - ra));
            var px = xx + 0.5, py = yy + 0.5, edge = false, inSkin = false, rim = false, e;
            for (e = 0; e < edges.length; e++) if (Math.abs(dist(edges[e][0], px, py) - edges[e][1] * sc) < 1.5) { edge = true; break; }
            if (edge) { res.edge++; res.edgeSum += m; if (m > res.edgeMax) res.edgeMax = m; continue; }
            for (e = 0; e < rims.length; e++) { var rd = dist(rims[e][0], px, py); if (rd > rims[e][1] * sc && rd < rims[e][2] * sc) rim = true; }
            if (rim) { res.rim++; continue; }
            /* inside the skin of the topmost cell that paints here */
            for (e = cells.length - 1; e >= 0; e--) {
                var dc = dist(cells[e], px, py), sz = cells[e].size * sc;
                if (cfg.fill ? dc < sz : dc < sz + 10 * sc && (dc > sz - 10 * sc || skins[cells[e].targetNick] !== undefined)) { inSkin = skins[cells[e].targetNick] !== undefined && dc < sz; break; }
            }
            if (inSkin) { res.skin++; res.skinSum += m; if (m > 24) res.skinOver24++; continue; }
            res.strict++;
            if (m > res.strictMax) res.strictMax = m;
            if (m > 2) res.over2++;
        }
        /* on the earlier cell's ring, inside the later big one: its own colour (seen through) */
        var h = cells[0], hx = Math.round(W / 2 + (h.x + h.size - R.camX) * sc), hy = Math.round(H / 2 + (h.y - R.camY) * sc), hs = ((H - 1 - hy) * W + hx) * 4;
        res.hollow = [p1[hs], p1[hs + 1], p1[hs + 2], p1[hs + 3]].join(',');
        res.edgeMean = res.edge ? res.edgeSum / res.edge : 0;
        res.skinMean = res.skin ? res.skinSum / res.skin : 0;
        res.glError = R.gl.getError();
        R.gl.getExtension('WEBGL_lose_context').loseContext();
        return res;
    }
    /* The nick and mass of the GPU text pass against Cell.draw's Canvas2D nick and mass (c2d: the
     * working copy's irenderfromagario and cell methods, cellLabels() of the node part), one cell per frame:
     * nick red and mass blue (strokes darker), the ink centre (weighted by that channel) of each
     * in both pictures. A frame that falls back to Canvas2D must not move the labels.
     * cfg: scale, dpr, sizes (cell radii), map, settings, nick, virus; pixi (--pixi, the
     * PixiJS renderer): the labels of the PixiJS scene (drawPixiCellScene, window.PIXI injected) over
     * black bodies (no red or blue ink of their own) instead of the WebGL text pass. */
    async function labelAlign(src, defaults, cfg, c2d) {
        var dpr = cfg.dpr || 1, sc = cfg.scale * dpr;
        var lcfg = { scale: cfg.scale, jelly: false,
            map: Object.assign({ noNames: false, showMass: true, namesStroke: true, massStroke: true, shortMass: false }, cfg.pixi ? { virusGlow: false } : {}, cfg.map || {}),
            settings: Object.assign({ namesColor: '#ff0000', namesStrokeColor: '#800000', massColor: '#0000ff', massStrokeColor: '#000080', textAlpha: 1 },
                cfg.pixi ? { virusColor: '#000000', virusStrokeColor: '#000000', mVirusColor: '#000000', mVirusStrokeColor: '#000000' } : {}, cfg.settings || {}) };
        var o, R, env, gl, P = null, host = null;
        if (cfg.pixi) {
            env = makeEnv(defaults, lcfg);
            env.window.PIXI = window.PIXI;
            window.__glbScale = cfg.scale;
            R = (0, eval)('(' + src + ')')(env);
            host = document.createElement('div');
            document.body.appendChild(host);
            var mc = document.createElement('canvas');
            mc.width = W; mc.height = H;
            host.appendChild(mc);
            R.canvas = mc;
            /* the PixiJS screen W x H device pixels at this pixel ratio */
            R.canvasWidth = W / dpr; R.canvasHeight = H / dpr; R.dpr = dpr;
            R.scale = cfg.scale; R.camX = 0; R.camY = 0;
            R._skinHalf = false;
            if (!R._lmPixiSetCanvas || !R._lmPixiSetCanvas()) { host.remove(); return { rows: [], glError: -1, why: 'no _lmPixiSetCanvas' }; }
            await R._lmPixiStart();
            P = R._lmPixi;
            if (!P || P.state !== 'ready') { host.remove(); return { rows: [], glError: -1, why: 'PixiJS not ready' }; }
            R._lmPixiResize();
            gl = P.renderer.gl;
        } else {
            o = setup(src, defaults, lcfg, []);
            R = o.R; env = o.env; gl = R.gl;
        }
        R.canvasWidth = W / dpr; R.canvasHeight = H / dpr; R.dpr = dpr;
        env.application.setAutoHideCellInfo = function () { return false; };
        env.window.LM_DPR = dpr;
        env.window.legendmod5 = { mergeTimer: false };
        var make = (0, eval)('(' + c2d + ')')(env);
        var cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        var x = cv.getContext('2d');
        /* ink centre row and ink rows (weight over 64) of channel ch; gl: readPixels rows, premultiplied */
        function ink(px, isGl, ch) {
            var sw = 0, sy = 0, top = H, bot = -1;
            for (var yy = 0; yy < H; yy++) {
                var row = isGl ? (H - 1 - yy) * W * 4 : yy * W * 4;
                for (var xx = 0; xx < W; xx++) {
                    var i = row + xx * 4, wgt = isGl ? px[i + ch] : px[i + ch] * px[i + 3] / 255;
                    if (!wgt) continue;
                    sw += wgt; sy += wgt * (yy + 0.5);
                    if (wgt > 64) { if (yy < top) top = yy; if (yy > bot) bot = yy; }
                }
            }
            return sw ? { y: sy / sw, h: bot - top + 1, w: sw } : null;
        }
        var nick = cfg.virus ? '' : cfg.nick || 'Legend', out = [];
        for (var k = 0; k < cfg.sizes.length; k++) {
            var r = cfg.sizes[k];
            var cell = { id: k + 1, x: 13, y: -7, size: r, isVirus: !!cfg.virus, isFood: false, isEjected: false, invisible: false, removed: false, points: [], maxPointRad: r,
                color: '#000000', targetNick: nick, skin: '', alpha: 1, isPlayerCell: false, isPlayerCellMulti: false, spectator: 0, mass: 0,
                _webglRendered: true, _webglZ: 0.5, isInView: function () { return true; } };
            env.LM.cells = [cell];
            R._glSkinFrame = (R._glSkinFrame || 0) + 1;
            var g;
            if (P) {
                R._lmPixiFrameStart();
                R.drawPixiCellScene([cell]);
                R._lmPixiPresent();
                g = new Uint8Array(W * H * 4);
                gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, g);
            } else {
                gl.clearColor(0, 0, 0, 0);
                gl.depthMask(true);
                gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
                R.drawWebGLTextPass(gl, [cell]);
                g = pixels(R);
            }
            /* the constructor's virMassSize (cell-model.js) */
            var c = make({ x: cell.x, y: cell.y, size: r, isVirus: cell.isVirus, targetNick: nick, nick: nick, isPlayerCell: false, isPlayerCellMulti: false, margin: 0, virMassSize: 26 });
            x.setTransform(1, 0, 0, 1, 0, 0);
            x.clearRect(0, 0, W, H);
            x.setTransform(sc, 0, 0, sc, W / 2 - R.camX * sc, H / 2 - R.camY * sc);
            c.setDrawing();
            c.setDrawingScale();
            if (!env.defaultmapsettings.noNames && c.setNick(c.targetNick)) c.drawNick(x);
            if (env.defaultmapsettings.showMass && c.setMass(c.size)) c.drawMass(x);
            x.setTransform(1, 0, 0, 1, 0, 0);
            var p = x.getImageData(0, 0, W, H).data;
            var gn = ink(g, true, 0), cn = ink(p, false, 0), gm = ink(g, true, 2), cm = ink(p, false, 2);
            out.push({ size: r, font: Math.round(Math.max(r * 0.3, 26) * sc),
                nickGl: gn && +gn.y.toFixed(2), nick2d: cn && +cn.y.toFixed(2), nickDy: gn && cn ? +(gn.y - cn.y).toFixed(2) : null, nickH: [gn && gn.h, cn && cn.h],
                massGl: gm && +gm.y.toFixed(2), mass2d: cm && +cm.y.toFixed(2), massDy: gm && cm ? +(gm.y - cm.y).toFixed(2) : null, massH: [gm && gm.h, cm && cm.h] });
        }
        var res = { rows: out, glError: gl.getError() };
        if (P) {
            try { P.renderer.destroy(); } catch (e) { }
            host.remove();
        } else gl.getExtension('WEBGL_lose_context').loseContext();
        return res;
    }
    return {
        labelAlign: labelAlign,
        contoursGpu: contoursGpu,
        ringGpu: ringGpu,
        marksGpu: marksGpu,
        fgGpu: fgGpu,
        atlasUploads: atlasUploads,
        atlasCapacity: atlasCapacity,
        atlasOracle: atlasOracle,
        virusPixel: virusPixel,
        cellPixel: cellPixel,
        dlVirus: dlVirus,
        skinUploads: skinUploads,
        /* --pixi (PixiJS): the cell bodies of the working copy drawn by its WebGL batch
         * and by its PixiJS scene (render-pixi-*.js, window.PIXI injected), no skins, no labels,
         * no rings: the same _lmCellPack instances and the same shader, so the pictures must match */
        pixiCompare: async function (newSrc, defaults, cfg, scene) {
            var keep = window.__glbSkinned;
            /* skins: the four test skins in both (WebGL: uploadSkins; PixiJS: the same layers below) */
            if (!cfg.skins) window.__glbSkinned = {};
            var a;
            try { a = setup(newSrc, defaults, cfg, scene); } finally { window.__glbSkinned = keep; }
            var drawGl = function () {
                var gl = a.R.gl;
                a.R._jellyFrameId = (a.R._jellyFrameId || 0) + 1;
                gl.clearColor(0, 0, 0, 0);
                gl.depthMask(true);
                gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
                var ok = a.R.drawWebGLCellBatch(a.env.LM.cells);
                /* the multibox rings over the GPU bodies (renderFrame's order), then with labels on the
                 * nick / mass pass */
                if (ok) a.R.drawWebGLMultiboxRings();
                if (ok && cfg.labels) a.R.drawWebGLTextPass(gl, a.env.LM.cells);
                return ok;
            };
            drawGl();
            var okGl = drawGl(), pxGl = pixels(a.R), glErr = a.R.gl.getError();
            a.R.gl.getExtension('WEBGL_lose_context').loseContext();
            /* the PixiJS side: its own renderer object, env and cells from the same scene */
            var env = makeEnv(defaults, cfg);
            env.window.PIXI = window.PIXI;
            var R = (0, eval)('(' + newSrc + ')')(env);
            var host = document.createElement('div');
            document.body.appendChild(host);
            var main = document.createElement('canvas');
            main.width = W; main.height = H;
            host.appendChild(main);
            R.canvas = main;
            R.canvasWidth = W; R.canvasHeight = H; R.dpr = 1;
            R.scale = cfg.scale; R.camX = cfg.camX || 0; R.camY = cfg.camY || 0;
            R._skinHalf = false;
            if (!R._lmPixiSetCanvas || !R._lmPixiSetCanvas()) return { ok: false, why: 'no _lmPixiSetCanvas' };
            await R._lmPixiStart();
            var P = R._lmPixi;
            if (!P || P.state !== 'ready') return { ok: false, why: 'PixiJS not ready: ' + (P ? P.state + ' ' + P.err : 'failed (default renderer set up)') };
            if (cfg.skins) {
                if (!R.glSkinArray) return { ok: false, why: 'no PixiJS skin array' };
                var sg = R._lmSkinGl(), surls = [];
                sg.bindTexture(sg.TEXTURE_2D_ARRAY, R.glSkinArray);
                for (var sk = 0; sk < 4; sk++) {
                    var surl = 'https://skins.test/' + sk + '.png';
                    sg.texSubImage3D(sg.TEXTURE_2D_ARRAY, 0, 0, 0, sk, 512, 512, 1, sg.RGBA, sg.UNSIGNED_BYTE, skinCanvas(sk));
                    R.glSkinMap[surl] = sk;
                    env.application.customSkinsCache[surl] = skinCanvas(sk);
                    surls.push(surl);
                }
                sg.bindTexture(sg.TEXTURE_2D_ARRAY, null);
                P.renderer.resetState();
                Object.keys(window.__glbSkinned).forEach(function (nk) { env.application.customSkinsMap[nk] = surls[window.__glbSkinned[nk]]; });
            }
            makeCells(env, scene);
            var drawPx = function () {
                R._glSkinFrame = (R._glSkinFrame || 0) + 1;
                R._lmPixiFrameStart();
                var ok = R.drawPixiCellScene(env.LM.cells);
                R._lmPixiPresent();
                return ok;
            };
            drawPx();
            var okPx = drawPx(), gl2 = P.renderer.gl, pxPx = new Uint8Array(W * H * 4);
            gl2.readPixels(0, 0, W, H, gl2.RGBA, gl2.UNSIGNED_BYTE, pxPx);
            var res = diff(pxGl, pxPx, null);
            /* the pixels of a magenta multibox ring (a P2 colour set in the theme: lmMbSlotColor) */
            if (cfg.magenta) {
                var mag = function (p) { var n = 0; for (var q = 0; q < p.length; q += 4) if (p[q] > 180 && p[q + 1] < 80 && p[q + 2] > 180 && p[q + 3] > 128) n++; return n; };
                res.magGl = mag(pxGl);
                res.magPixi = mag(pxPx);
            }
            res.okGl = okGl; res.okPixi = okPx; res.glError = glErr; res.pixiGlError = gl2.getError();
            res.bodies = 0;
            env.LM.cells.forEach(function (c) { if (c._webglZ !== undefined) res.bodies++; });
            if (cfg.dump) { res.pngGl = png(pxGl); res.pngPixi = png(pxPx); }
            try { P.renderer.destroy(); } catch (e) { }
            host.remove();
            return res;
        },
        /* --pixi (P7): the ordered mode of the PixiJS scene (render-pixi-cells.js) against its normal
         * frame (kind depth: opaque cells, the same picture), against itself with one run per cell
         * (strict: the runs keep the cell order), and (shadow) its cell shadows against Canvas2D
         * shadows of the same discs */
        pixiOrdCompare: async function (newSrc, defaults, cfg, scene) {
            var keep = window.__glbSkinned;
            window.__glbSkinned = {};
            var env = makeEnv(defaults, cfg);
            env.window.PIXI = window.PIXI;
            window.__glbScale = cfg.scale;
            var R = (0, eval)('(' + newSrc + ')')(env);
            var host = document.createElement('div');
            document.body.appendChild(host);
            var main = document.createElement('canvas');
            main.width = W; main.height = H;
            host.appendChild(main);
            R.canvas = main;
            R.canvasWidth = W; R.canvasHeight = H; R.dpr = 1;
            R.scale = cfg.scale; R.camX = cfg.camX || 0; R.camY = cfg.camY || 0;
            R._skinHalf = false;
            try {
                if (!R._lmPixiSetCanvas || !R._lmPixiSetCanvas()) return { why: 'no _lmPixiSetCanvas' };
                await R._lmPixiStart();
                var P = R._lmPixi;
                if (!P || P.state !== 'ready') return { why: 'PixiJS not ready' };
                if (cfg.kind === 'shadow') scene = scene.filter(function (s) { return !s.isVirus; });
                makeCells(env, scene);
                var gl2 = P.renderer.gl;
                var draw = function (ord, strict) {
                    var px = new Uint8Array(W * H * 4), ok = false;
                    for (var k = 0; k < 2; k++) {
                        R._glSkinFrame = (R._glSkinFrame || 0) + 1;
                        R._lmPixiFrameStart();
                        R._lmPxOrd = ord;
                        R._lmPxStrict = strict;
                        /* (slot: two cells whose marks Cell.draw would draw over the cells: a canvas in their place) */
                        if (slotC) slotC.forEach(function (c) { c._lmFgLab = R._glSkinFrame; });
                        try { ok = R.drawPixiCellScene(env.LM.cells); } finally { R._lmPxOrd = false; R._lmPxStrict = false; }
                        if (slotC && ok) slotC.forEach(function (c) {
                            var x = R._lmPixiSlotOf(c);
                            if (!x) return;
                            x.fillStyle = '#ff0000';
                            x.beginPath();
                            x.arc(c.x, c.y, c.size * 0.5, 0, Math.PI * 2);
                            x.fill();
                        });
                        R._lmPixiPresent();
                    }
                    gl2.readPixels(0, 0, W, H, gl2.RGBA, gl2.UNSIGNED_BYTE, px);
                    return { ok: ok, px: px, runs: R._lmPxO ? R._lmPxO.segN : 0 };
                };
                /* slot: the largest cell (nothing after it) and a cell whose centre a later cell covers */
                var slotC = null, sx = function (c) { return Math.round(W / 2 + (c.x - R.camX) * cfg.scale); }, sy = function (c) { return Math.round(H / 2 - (c.y - R.camY) * cfg.scale); };
                if (cfg.kind === 'slot') {
                    var cl = env.LM.cells, last = cl[cl.length - 1], hid = null, cov = null;
                    R.ctx = main.getContext('2d');
                    R.ctx.setTransform(cfg.scale, 0, 0, cfg.scale, W / 2 - R.camX * cfg.scale, H / 2 - R.camY * cfg.scale);
                    for (var hi = 0; hi < cl.length - 1 && !hid; hi++) {
                        var hc = cl[hi];
                        if (hc.isVirus || hc.size < 60 || sx(hc) < 0 || sx(hc) >= W || sy(hc) < 0 || sy(hc) >= H) continue;
                        for (var hj = cl.length - 2; hj > hi; hj--) {
                            var cc = cl[hj];
                            if (!cc.isVirus && cc.size > hc.size && Math.hypot(cc.x - hc.x, cc.y - hc.y) < cc.size - hc.size * 0.6) { hid = hc; cov = cc; break; }
                        }
                    }
                    if (!hid) return { why: 'no covered cell in the scene' };
                    slotC = [hid, last];
                }
                /* replay: Cell.draw's grayscale(100%) of a replay */
                if (cfg.kind === 'replay') { env.LM._isReplay = true; env.window.replayGreyScale = true; }
                var a, b = draw(true, false), mask = null;
                if (slotC) {
                    var pxAt = function (px, c) { var i = (sy(c) * W + sx(c)) * 4; return [px[i], px[i + 1], px[i + 2], px[i + 3]]; };
                    var red = function (p) { return p[0] > 200 && p[1] < 40 && p[2] < 40; };
                    var pl = pxAt(b.px, last), ph = pxAt(b.px, slotC[0]), ge = gl2.getError();
                    try { P.renderer.destroy(); } catch (e) { }
                    return { slot: true, okB: b.ok, lastRed: red(pl), hidRed: red(ph), pl: pl, ph: ph, slots: R._lmPxO ? R._lmPxO.slotN : 0, ordFrames: P.ordFrames || 0, pixiGlError: ge };
                }
                if (cfg.kind === 'depth') a = draw(false, false);
                else if (cfg.kind === 'strict') a = draw(true, true);
                else if (cfg.kind === 'replay') {
                    env.LM._isReplay = false;
                    a = draw(true, false);
                    /* (premultiplied: the luminance of the premultiplied colour is the premultiplied grey) */
                    for (var gi = 0; gi < a.px.length; gi += 4) {
                        var gy = Math.round(0.2126 * a.px[gi] + 0.7152 * a.px[gi + 1] + 0.0722 * a.px[gi + 2]);
                        a.px[gi] = a.px[gi + 1] = a.px[gi + 2] = Math.min(gy, a.px[gi + 3]);
                    }
                    /* jelly: the polygons' edges are antialiased by the canvas's samples, and the filter's
                     * texture is drawn y up (its sample pattern mirrored): the pixels within 1 px of a
                     * perimeter are left out */
                    if (cfg.jelly) {
                        var jm = document.createElement('canvas');
                        jm.width = W; jm.height = H;
                        var jx = jm.getContext('2d'), js = cfg.scale;
                        jx.setTransform(js, 0, 0, js, W / 2 - R.camX * js, H / 2 - R.camY * js);
                        jx.lineWidth = 2 / js;
                        env.LM.cells.forEach(function (c) {
                            if (!c.points || c.points.length < 3) return;
                            jx.beginPath();
                            c.points.forEach(function (p, pi) { if (pi) jx.lineTo(p.x, p.y); else jx.moveTo(p.x, p.y); });
                            jx.closePath();
                            jx.stroke();
                        });
                        var jd = jx.getImageData(0, 0, W, H).data;
                        mask = new Uint8Array(W * H);
                        for (var jy = 0; jy < H; jy++) for (var jxx = 0; jxx < W; jxx++) mask[(H - 1 - jy) * W + jxx] = jd[(jy * W + jxx) * 4 + 3] ? 1 : 0;
                    }
                }
                else {
                    /* Canvas2D: each disc in the cell order with Cell.draw's shadow, premultiplied, rows as readPixels
                     * (cell contours: Cell.draw's stroke of lineWidth 20 instead of the fill, and its shadow) */
                    var c2 = document.createElement('canvas');
                    c2.width = W; c2.height = H;
                    var x = c2.getContext('2d'), ds = env.defaultSettings, s = cfg.scale, cont = !!env.defaultmapsettings.cellContours;
                    var jellyPath = function (g, c) {
                        var k = c._lmJellyI, jv = R.glJellyVertexData, st = R.glJellyStride;
                        if (!cfg.jelly || !(k >= 0) || !c._webglRendered) return false;
                        var o = R.glJellyDrawStarts[k] * st, n = R.glJellyDrawCounts[k];
                        for (var q = 1; q <= n; q++) { if (q > 1) g.lineTo(jv[o + q * st], jv[o + q * st + 1]); else g.moveTo(jv[o + q * st], jv[o + q * st + 1]); }
                        g.closePath();
                        return true;
                    };
                    x.setTransform(s, 0, 0, s, W / 2 - R.camX * s, H / 2 - R.camY * s);
                    env.LM.cells.forEach(function (c) {
                        x.save();
                        x.shadowColor = ds.cellShadowColor;
                        x.shadowBlur = ds.cellShadowBlur;
                        x.shadowOffsetX = ds.cellShadowOffsetX;
                        x.shadowOffsetY = ds.cellShadowOffsetY;
                        x.fillStyle = c.color;
                        x.beginPath();
                        /* jelly: the perimeter the jelly batch drew (_lmJellyPack; its outline itself is compared
                         * with WebGL's by the body cases), the shadow of that polygon */
                        if (!jellyPath(x, c)) x.arc(c.x, c.y, c.size, 0, Math.PI * 2);
                        if (cont) {
                            x.lineWidth = 20;
                            x.strokeStyle = c.color;
                            x.stroke();
                        } else x.fill();
                        x.restore();
                    });
                    var id = x.getImageData(0, 0, W, H).data, ref = new Uint8Array(W * H * 4);
                    for (var yy = 0; yy < H; yy++) {
                        for (var xx = 0; xx < W; xx++) {
                            var si = (yy * W + xx) * 4, di = ((H - 1 - yy) * W + xx) * 4, al = id[si + 3];
                            ref[di] = Math.round(id[si] * al / 255); ref[di + 1] = Math.round(id[si + 1] * al / 255);
                            ref[di + 2] = Math.round(id[si + 2] * al / 255); ref[di + 3] = al;
                        }
                    }
                    a = { ok: true, px: ref, runs: 0 };
                    /* only the shadows: the bodies themselves (and 3 px around their edge) left out (the GPU
                     * disc and the Canvas2D arc have their own edges; glbatch's body cases compare those) */
                    var mk = document.createElement('canvas');
                    mk.width = W; mk.height = H;
                    var mx = mk.getContext('2d');
                    mx.setTransform(s, 0, 0, s, W / 2 - R.camX * s, H / 2 - R.camY * s);
                    env.LM.cells.forEach(function (c) {
                        mx.beginPath();
                        /* contours: the ring widened by 3 px (its hollow inside compared); an own cell
                         * whole (its own colour and ring inside are the body cases' to compare) */
                        if (cont && (c.isPlayerCell || c.isPlayerCellMulti)) { mx.arc(c.x, c.y, c.size + 10 + 3 / s, 0, Math.PI * 2); mx.fill(); }
                        else if (cont) {
                            if (!jellyPath(mx, c)) mx.arc(c.x, c.y, c.size, 0, Math.PI * 2);
                            mx.lineWidth = 20 + 6 / s;
                            mx.stroke();
                        }
                        /* the jelly perimeter widened by 3 px */
                        else if (jellyPath(mx, c)) { mx.fill(); mx.lineWidth = 6 / s; mx.stroke(); }
                        else { mx.arc(c.x, c.y, c.size + 3 / s, 0, Math.PI * 2); mx.fill(); }
                    });
                    var md = mx.getImageData(0, 0, W, H).data;
                    mask = new Uint8Array(W * H);
                    for (var my = 0; my < H; my++) for (var mxx = 0; mxx < W; mxx++) mask[(H - 1 - my) * W + mxx] = md[(my * W + mxx) * 4 + 3] ? 1 : 0;
                }
                var res = diff(a.px, b.px, mask), MAGENTA = [255, 0, 255, 255];
                res.okA = a.ok; res.okB = b.ok; res.runsA = a.runs; res.runsB = b.runs; res.ordFrames = P.ordFrames || 0;
                res.pixiGlError = gl2.getError();
                /* (--dump: the pixels left out magenta in both pictures) */
                if (cfg.dump && mask) for (var mi = 0; mi < mask.length; mi++) if (mask[mi]) { a.px.set(MAGENTA, mi * 4); b.px.set(MAGENTA, mi * 4); }
                if (cfg.dump) { res.pngGl = png(a.px); res.pngPixi = png(b.px); }
                try { P.renderer.destroy(); } catch (e) { }
                return res;
            } finally {
                window.__glbSkinned = keep;
                host.remove();
            }
        },
        /* --pixi (B26-B31): ordered live-cell suffix composition vs Canvas2D, wrapped between
         * an earlier ordered cell (bg1) and a later overlapping ordered cell (bg2) */
        pixiLiveSuffixCompare: async function (newSrc, defaults, cfg) {
            var dp = cfg.dpr || 1, pw = W * dp, ph = H * dp, s = cfg.scale || 1;
            var keep = window.__glbSkinned;
            window.__glbSkinned = {};
            try {
                var mkSkinCvs = function (circle) {
                    var c = document.createElement('canvas');
                    c.width = 128; c.height = 128;
                    if (circle) c._lmCircle = true;
                    c._lmDrawn = 1;
                    var gx = c.getContext('2d');
                    if (circle) {
                        gx.beginPath(); gx.arc(64, 64, 64, 0, Math.PI * 2); gx.closePath(); gx.clip();
                    }
                    gx.fillStyle = '#e06018'; gx.fillRect(0, 0, 128, 128);
                    gx.fillStyle = '#1850d8'; gx.fillRect(10, 12, 52, 48);
                    gx.fillStyle = '#28c878'; gx.beginPath(); gx.arc(88, 84, 30, 0, Math.PI * 2); gx.fill();
                    return c;
                };
                var mkLabelCvs = function (txt, w, h, color) {
                    var c = document.createElement('canvas');
                    c.width = w; c.height = h;
                    c._lmDrawn = 1;
                    var gx = c.getContext('2d');
                    gx.fillStyle = color;
                    gx.font = '700 18px Ubuntu, sans-serif';
                    gx.textAlign = 'center';
                    gx.textBaseline = 'middle';
                    gx.fillText(txt, w / 2, h / 2);
                    return c;
                };
                var circSkin = mkSkinCvs(true);
                var rawSkin = mkSkinCvs(false);
                var nickPic = mkLabelCvs('LiveNick', 96, 26, '#ffffff');
                var massPic = mkLabelCvs('1234', 72, 22, '#ffe066');
                var chatPic = mkLabelCvs('hello!', 84, 24, '#66e0ff');
                var mkPts = function (cx, cy, r, wave) {
                    var arr = [];
                    for (var k = 0; k < 24; k++) {
                        var ang = (k / 24) * Math.PI * 2;
                        var rad = wave ? (82 + 12 * Math.cos(3 * ang)) : r;
                        arr.push({ x: cx + Math.cos(ang) * rad, y: cy + Math.sin(ang) * rad });
                    }
                    return arr;
                };
                var mkSceneCells = function (env) {
                    env.LM.cells = [
                        { id: 1, x: -70, y: -25, size: 115, isVirus: false, isFood: false, isEjected: false, invisible: false, removed: false, points: cfg.jelly ? mkPts(-70, -25, 115, false) : [], color: '#2266cc', targetNick: '', skin: '', alpha: 1, isPlayerCell: false, isPlayerCellMulti: false, spectator: 0, mass: 0, isInView: function () { return true; } },
                        { id: 2, x: 0, y: 0, size: 95, isVirus: false, isFood: false, isEjected: false, invisible: false, removed: false, points: cfg.jelly ? mkPts(0, 0, 82, true) : [], color: '#ff5522', targetNick: '', skin: '', alpha: 1, isPlayerCell: false, isPlayerCellMulti: false, spectator: 0, mass: 0, isInView: function () { return true; } },
                        { id: 3, x: 80, y: 12, size: 75, isVirus: false, isFood: false, isEjected: false, invisible: false, removed: false, points: cfg.jelly ? mkPts(80, 12, 75, false) : [], color: '#33aa55', targetNick: '', skin: '', alpha: 1, isPlayerCell: false, isPlayerCellMulti: false, spectator: 0, mass: 0, isInView: function () { return true; } }
                    ];
                    return env.LM.cells;
                };
                var drawLive2d = function (ctx, R, live) {
                    var r = live.size;
                    ctx.save();
                    if (cfg.cellAlpha != null && cfg.cellAlpha !== 1) ctx.globalAlpha *= cfg.cellAlpha;
                    if (cfg.band) {
                        ctx.save();
                        ctx.globalAlpha *= 0.45;
                        ctx.beginPath(); ctx.arc(live.x, live.y, r + 10, 0, Math.PI * 2); ctx.fillStyle = '#cc2288'; ctx.fill();
                        ctx.restore();
                    }
                    if (cfg.shadow) {
                        ctx.shadowColor = 'rgba(0,0,0,0.5)';
                        ctx.shadowBlur = 20;
                        ctx.shadowOffsetX = 6;
                        ctx.shadowOffsetY = 8;
                    }
                    if (cfg.jelly) {
                        ctx.beginPath();
                        for (var ji = 0; ji < live.points.length; ji++) {
                            var pt = live.points[ji];
                            if (ji) ctx.lineTo(pt.x, pt.y); else ctx.moveTo(pt.x, pt.y);
                        }
                        ctx.closePath();
                        if (cfg.contour) {
                            ctx.lineWidth = 20; ctx.strokeStyle = live.color; ctx.stroke();
                        } else {
                            ctx.fillStyle = live.color; ctx.fill();
                        }
                    } else if (cfg.contour) {
                        ctx.beginPath(); ctx.arc(live.x, live.y, r, 0, Math.PI * 2);
                        ctx.lineWidth = 20; ctx.strokeStyle = live.color; ctx.stroke();
                    } else {
                        if (!R.cellsColored[live.color]) R.preDrawCellsColors(live.color);
                        ctx.drawImage(R.cellsColored[live.color], live.x - r, live.y - r, 2 * r, 2 * r);
                    }
                    ctx.shadowBlur = 0; ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
                    if (cfg.skin === 'circle') {
                        ctx.drawImage(circSkin, live.x - r, live.y - r, 2 * r, 2 * r);
                    } else if (cfg.skin === 'clipped') {
                        ctx.save();
                        ctx.beginPath(); ctx.arc(live.x, live.y, r, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
                        ctx.drawImage(rawSkin, live.x - r, live.y - r, 2 * r, 2 * r);
                        ctx.restore();
                    }
                    if (cfg.ring) {
                        var mr = cfg.jelly ? 82 : r;
                        ctx.beginPath(); ctx.arc(live.x, live.y, mr - 3, 0, Math.PI * 2);
                        ctx.lineWidth = 6; ctx.strokeStyle = '#00ffaa'; ctx.stroke();
                    }
                    if (cfg.labels) {
                        ctx.drawImage(nickPic, -48, -14, 96, 26);
                        ctx.drawImage(massPic, -36, 18, 72, 22);
                        ctx.drawImage(chatPic, -42, -46, 84, 24);
                    }
                    ctx.restore();
                };
                // 1) Canvas2D reference
                var envC = makeEnv(defaults, Object.assign({}, cfg, { map: Object.assign({ showGrid: false, noNames: true, showMass: false, showCellShadows: false, cellContours: !!cfg.contour, jellyPhisycs: !!cfg.jelly, transparentViruses: false }, cfg.map || {}) }));
                var Rc = (0, eval)('(' + newSrc + ')')(envC);
                Rc.cellsColored = {};
                var cc = document.createElement('canvas'); cc.width = pw; cc.height = ph;
                var xc = cc.getContext('2d');
                xc.setTransform(s * dp, 0, 0, s * dp, pw / 2, ph / 2);
                var cCells = mkSceneCells(envC);
                var drawBg2d = function (bg) {
                    xc.beginPath();
                    if (cfg.jelly && bg.points.length) {
                        for (var bi = 0; bi < bg.points.length; bi++) { var bp = bg.points[bi]; if (bi) xc.lineTo(bp.x, bp.y); else xc.moveTo(bp.x, bp.y); }
                        xc.closePath();
                    } else {
                        xc.arc(bg.x, bg.y, bg.size, 0, Math.PI * 2);
                    }
                    if (cfg.contour) { xc.lineWidth = 20; xc.strokeStyle = bg.color; xc.stroke(); }
                    else { xc.fillStyle = bg.color; xc.fill(); }
                };
                drawBg2d(cCells[0]);
                drawLive2d(xc, Rc, cCells[1]);
                drawBg2d(cCells[2]);
                var id2 = xc.getImageData(0, 0, pw, ph).data, pc = new Uint8Array(pw * ph * 4);
                for (var yy = 0; yy < ph; yy++) for (var xx = 0; xx < pw; xx++) {
                    var si = (yy * pw + xx) * 4, di = ((ph - 1 - yy) * pw + xx) * 4, a2 = id2[si + 3];
                    pc[di] = Math.round(id2[si] * a2 / 255); pc[di + 1] = Math.round(id2[si + 1] * a2 / 255); pc[di + 2] = Math.round(id2[si + 2] * a2 / 255); pc[di + 3] = a2;
                }
                // 2) PixiJS ordered live suffix scene
                var envP = makeEnv(defaults, Object.assign({}, cfg, { map: Object.assign({ showGrid: false, noNames: true, showMass: false, showCellShadows: false, cellContours: !!cfg.contour, jellyPhisycs: !!cfg.jelly, transparentViruses: false }, cfg.map || {}) }));
                envP.window.PIXI = window.PIXI;
                envP.window.LM_DPR = dp;
                var Rb = (0, eval)('(' + newSrc + ')')(envP);
                var host = document.createElement('div'); document.body.appendChild(host);
                var main = document.createElement('canvas'); main.width = pw; main.height = ph; host.appendChild(main);
                Rb.canvas = main; Rb.canvasWidth = W; Rb.canvasHeight = H; Rb.dpr = dp;
                Rb.scale = s; Rb.camX = 0; Rb.camY = 0; Rb._skinHalf = false; Rb.cellsColored = {};
                if (!Rb._lmPixiSetCanvas || !Rb._lmPixiSetCanvas()) { host.remove(); return { why: 'no _lmPixiSetCanvas' }; }
                await Rb._lmPixiStart();
                var P = Rb._lmPixi;
                if (!P || P.state !== 'ready') { host.remove(); return { why: 'PixiJS not ready' }; }
                var pCells = mkSceneCells(envP), live = pCells[1];
                var origCellPack = Rb._lmCellPack, origJellyPack = Rb._lmJellyPack;
                Rb._lmCellPack = function (cells, data, max, noSkin) {
                    var sub = [pCells[0], pCells[2]];
                    var r = origCellPack.call(this, sub, data, max, noSkin);
                    live._webglRendered = false; live._webglCellIdx = undefined; live._webglZ = undefined;
                    return r;
                };
                Rb._lmJellyPack = function (cells) {
                    Rb._jellyFrameId = (Rb._jellyFrameId || 0) + 1;
                    if (live.points && live.points.length >= 3) {
                        var jp = live._lmJp && live._lmJp.length >= live.points.length * 3 ? live._lmJp : new Float64Array(live.points.length * 3);
                        for (var pk = 0; pk < live.points.length; pk++) {
                            var pt = live.points[pk];
                            jp[pk * 3] = pt.x; jp[pk * 3 + 1] = pt.y; jp[pk * 3 + 2] = Math.hypot(pt.x - live.x, pt.y - live.y);
                        }
                        live._lmJp = jp; live._lmJa = live.points; live._lmJn = live.points.length; live._jellyFrameId = Rb._jellyFrameId;
                    }
                    live._webglRendered = false; live._webglCellIdx = undefined; live._webglZ = undefined; live._lmJellyI = undefined;
                    var jr = origJellyPack.call(this, [pCells[0], pCells[2]]);
                    live._webglRendered = false;
                    return jr;
                };
                var slotRef = null, slotUploads = 0;
                for (var framePass = 0; framePass < 2; framePass++) {
                    slotUploads = 0;
                    Rb._glSkinFrame = (Rb._glSkinFrame || 0) + 1;
                    Rb._lmPixiFrameStart();
                    Rb._lmPxOrd = true;
                    Rb.ctx = main.getContext('2d');
                    Rb.ctx.setTransform(1, 0, 0, 1, 0, 0);
                    Rb.ctx.clearRect(0, 0, pw, ph);
                    Rb.ctx.setTransform(s * dp, 0, 0, s * dp, pw / 2, ph / 2);
                    live._lmFgLab = Rb._glSkinFrame;
                    var okScene = false;
                    try { okScene = Rb.drawPixiCellScene(pCells); } finally { Rb._lmPxOrd = false; }
                    var st = okScene ? Rb._lmPixiSlotOf(live) : null;
                    if (st && !st._wrappedUpdate && P.slots && live._lmPxSlotK >= 0) {
                        slotRef = P.slots[live._lmPxSlotK];
                        if (slotRef && slotRef.src && !slotRef.src._wrappedUp) {
                            var origUp = slotRef.src.update.bind(slotRef.src);
                            slotRef.src.update = function () { slotUploads++; return origUp(); };
                            slotRef.src._wrappedUp = true;
                        }
                    }
                    if (st) {
                        st.save();
                        if (cfg.cellAlpha != null && cfg.cellAlpha !== 1) st.globalAlpha *= cfg.cellAlpha;
                        if (cfg.band) {
                            st.save(); st.globalAlpha *= 0.45;
                            if (!Rb._lmPixiSuffixBand(live, st, live.x, live.y, live.size + 10, '#cc2288')) {
                                st.beginPath(); st.arc(live.x, live.y, live.size + 10, 0, Math.PI * 2); st.fillStyle = '#cc2288'; st.fill();
                            }
                            st.restore();
                        }
                        if (cfg.shadow) {
                            st.shadowColor = 'rgba(0,0,0,0.5)'; st.shadowBlur = 20; st.shadowOffsetX = 6; st.shadowOffsetY = 8;
                        }
                        if (cfg.jelly) {
                            if (cfg.contour) {
                                st.lineWidth = 20; st.strokeStyle = live.color;
                                if (!Rb._lmPixiSuffixJelly(live, st, 20, live.color, true, true)) {
                                    Rb._lmPixiSuffixBarrier(live);
                                    st.beginPath();
                                    for (var j2 = 0; j2 < live.points.length; j2++) { var p2 = live.points[j2]; if (j2) st.lineTo(p2.x, p2.y); else st.moveTo(p2.x, p2.y); }
                                    st.closePath(); st.stroke();
                                }
                            } else {
                                st.fillStyle = live.color;
                                if (!Rb._lmPixiSuffixJelly(live, st, 0, live.color, false, true)) {
                                    Rb._lmPixiSuffixBarrier(live);
                                    st.beginPath();
                                    for (var j3 = 0; j3 < live.points.length; j3++) { var p3 = live.points[j3]; if (j3) st.lineTo(p3.x, p3.y); else st.moveTo(p3.x, p3.y); }
                                    st.closePath(); st.fill();
                                }
                            }
                        } else if (cfg.contour) {
                            st.lineWidth = 20; st.strokeStyle = live.color;
                            if (!Rb._lmPixiSuffixContour(live, st, live.x, live.y, live.size, 20, live.color, true)) {
                                Rb._lmPixiSuffixBarrier(live);
                                st.beginPath(); st.arc(live.x, live.y, live.size, 0, Math.PI * 2); st.stroke();
                            }
                        } else {
                            if (!Rb.cellsColored[live.color]) Rb.preDrawCellsColors(live.color);
                            var bodyTex = Rb.cellsColored[live.color];
                            if (!Rb._lmPixiSuffixBody(live, st, bodyTex, live.x, live.y, live.size, live.color, true)) {
                                Rb._lmPixiSuffixBarrier(live);
                                st.drawImage(bodyTex, live.x - live.size, live.y - live.size, live.size * 2, live.size * 2);
                            }
                        }
                        st.shadowBlur = 0; st.shadowColor = 'rgba(0,0,0,0)'; st.shadowOffsetX = 0; st.shadowOffsetY = 0;
                        if (cfg.skin === 'circle') {
                            if (!Rb._lmPixiSuffixSkin(live, st, circSkin, live.x - live.size, live.y - live.size, live.size * 2, live.size * 2)) {
                                Rb._lmPixiSuffixBarrier(live);
                                st.drawImage(circSkin, live.x - live.size, live.y - live.size, live.size * 2, live.size * 2);
                            }
                        } else if (cfg.skin === 'clipped') {
                            Rb._lmPixiSuffixBarrier(live);
                            st.save();
                            st.beginPath(); st.arc(live.x, live.y, live.size, 0, Math.PI * 2); st.closePath(); st.clip();
                            st.drawImage(rawSkin, live.x - live.size, live.y - live.size, live.size * 2, live.size * 2);
                            st.restore();
                        }
                        if (cfg.ring) {
                            var mr2 = cfg.jelly ? 82 : live.size;
                            if (!Rb._lmPixiSuffixRing(live, st, live.x, live.y, mr2, { player: 1, color: '#00ffaa', width: 6 })) {
                                Rb._lmPixiSuffixBarrier(live);
                                st.beginPath(); st.arc(live.x, live.y, mr2 - 3, 0, Math.PI * 2); st.lineWidth = 6; st.strokeStyle = '#00ffaa'; st.stroke();
                            }
                        }
                        if (cfg.labels) {
                            if (!Rb._lmPixiSuffixLabel(live, st, 'nick', nickPic, -48, -14, 96, 26)) { Rb._lmPixiSuffixBarrier(live); st.drawImage(nickPic, -48, -14, 96, 26); }
                            if (!Rb._lmPixiSuffixLabel(live, st, 'mass', massPic, -36, 18, 72, 22)) { Rb._lmPixiSuffixBarrier(live); st.drawImage(massPic, -36, 18, 72, 22); }
                            if (!Rb._lmPixiSuffixLabel(live, st, 'chat', chatPic, -42, -46, 84, 24)) { Rb._lmPixiSuffixBarrier(live); st.drawImage(chatPic, -42, -46, 84, 24); }
                        }
                        Rb._lmPixiSuffixFinish(live);
                        st.restore();
                    }
                    Rb._lmPixiPresent();
                }
                var g2 = P.renderer.gl, pb = new Uint8Array(pw * ph * 4);
                g2.readPixels(0, 0, pw, ph, g2.RGBA, g2.UNSIGNED_BYTE, pb);
                var n = 0, bad32 = 0, max = 0, inkA = 0, inkB = 0, blk = 0, blkBad = 0;
                for (var q = 0; q < pb.length; q += 4) {
                    inkA += pc[q + 3]; inkB += pb[q + 3];
                    if (pb[q + 3] <= 16 && pc[q + 3] <= 16) continue;
                    n++;
                    var dv = Math.max(Math.abs(pb[q] - pc[q]), Math.abs(pb[q + 1] - pc[q + 1]), Math.abs(pb[q + 2] - pc[q + 2]), Math.abs(pb[q + 3] - pc[q + 3]));
                    if (dv > max) max = dv;
                    if (dv > 32) bad32++;
                }
                for (var by = 0; by + 4 <= ph; by += 4) for (var bx = 0; bx + 4 <= pw; bx += 4) {
                    var sa = [0, 0, 0, 0], sb = [0, 0, 0, 0];
                    for (var iy = 0; iy < 4; iy++) for (var ix = 0; ix < 4; ix++) {
                        var o4 = ((by + iy) * pw + bx + ix) * 4;
                        for (var ch = 0; ch < 4; ch++) { sa[ch] += pc[o4 + ch]; sb[ch] += pb[o4 + ch]; }
                    }
                    if (sa[3] <= 16 * 8 && sb[3] <= 16 * 8) continue;
                    blk++;
                    if (Math.max(Math.abs(sa[0] - sb[0]), Math.abs(sa[1] - sb[1]), Math.abs(sa[2] - sb[2]), Math.abs(sa[3] - sb[3])) > 16 * 24) blkBad++;
                }
                var out = {
                    ok: !!okScene,
                    nativeBodyMatch: !!(slotRef && slotRef.nativeBodyF === P.frameN),
                    placeholderVisible: !!(slotRef && slotRef.sprite && slotRef.sprite.visible),
                    slotUploads: slotUploads,
                    ink: P.ink || 0,
                    linkFail: P.linkFail || '',
                    pixiGlError: g2.getError(),
                    n: n, bad32: bad32, max: max,
                    inkRatio: inkA ? inkB / inkA : 0,
                    blocks: blk, blocksBad: blkBad
                };
                try { P.renderer.destroy(); } catch (e) { }
                host.remove();
                return out;
            } finally {
                window.__glbSkinned = keep;
            }
        },
        /* --pixi (P9, the Chrome counterpart of fullmapgpu.js): Full Map on and off in rounds on the PixiJS
         * scene: on, 1500 new cells over the whole map (600 nicks and 300 skins never seen before, mass
         * texts changing) and 10000 food for 30 frames, every other round in the ordered mode (transparent
         * cells); off, the 30 own cells for 60 frames. After every round the live GL objects of PixiJS's
         * context (textures, buffers, vertex arrays, framebuffers, renderbuffers), the meshes and canvases
         * of the LM pools, the label atlas, the skin arrays and caches are counted */
        pixiFullMap: async function (newSrc, defaults, cfg) {
            var keep = window.__glbSkinned;
            window.__glbSkinned = {};
            var env = makeEnv(defaults, cfg);
            env.window.PIXI = window.PIXI;
            var R = (0, eval)('(' + newSrc + ')')(env);
            var host = document.createElement('div');
            document.body.appendChild(host);
            var main = document.createElement('canvas');
            main.width = W; main.height = H;
            host.appendChild(main);
            R.canvas = main;
            R.canvasWidth = W; R.canvasHeight = H; R.dpr = 1;
            R._skinHalf = false;
            try {
                if (!R._lmPixiSetCanvas()) return { why: 'no PixiJS canvas' };
                await R._lmPixiStart();
                var P = R._lmPixi;
                if (!P || P.state !== 'ready') return { why: 'PixiJS not ready' };
                var g = P.renderer.gl, live = {};
                /* the live GL objects of the context: every create adds, every delete removes */
                ['Texture', 'Buffer', 'VertexArray', 'Framebuffer', 'Renderbuffer'].forEach(function (k) {
                    var set = live[k] = new Set(), c = g['create' + k].bind(g), d = g['delete' + k].bind(g);
                    g['create' + k] = function () { var o = c(); if (o) set.add(o); return o; };
                    g['delete' + k] = function (o) { set.delete(o); return d(o); };
                });
                var rnd = (function (a) { return function () { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }; })(12345);
                var pos = [], fpos = [];
                for (var i = 0; i < 1500; i++) pos.push([(rnd() * 2 - 1) * 6900, (rnd() * 2 - 1) * 6900, 40 + Math.pow(rnd(), 3) * 500]);
                for (i = 0; i < 10000; i++) fpos.push([(rnd() * 2 - 1) * 7000, (rnd() * 2 - 1) * 7000]);
                var COL = ['#ff4040', '#40a0ff', '#50dc78', '#ffc828', '#be5aff', '#ff8228'];
                var cell = function (id, x, y, size, nick) {
                    return { id: id, x: x, y: y, size: size, isVirus: false, isFood: false, isEjected: false, invisible: false, removed: false, points: [], color: COL[id % 6],
                        targetNick: nick, skin: '', alpha: 1, isPlayerCell: false, isPlayerCellMulti: false, spectator: 0, mass: 0, isInView: function () { return true; } };
                };
                var own = [];
                for (i = 0; i < 30; i++) own.push(cell(i + 1, (i % 6) * 150 - 400, Math.floor(i / 6) * 150 - 300, 60 + i * 3, 'own' + (i % 20)));
                var food = fpos.map(function (p, k) { return { id: 900000 + k, x: p[0], y: p[1], size: 10, isFood: true, color: COL[k % 6], invisible: false, removed: false }; });
                var frame = function (cells, fm, ord) {
                    R._glSkinFrame = (R._glSkinFrame || 0) + 1;
                    R._lmPixiFrameStart();
                    R.scale = fm ? 0.13 : 0.35; R.camX = 0; R.camY = 0;
                    env.LM.cells = cells;
                    env.defaultmapsettings.transparentCells = !!ord;
                    env.defaultSettings.cellsAlpha = ord ? 0.6 : 1;
                    R._lmPxOrd = !!ord;
                    var ok;
                    try { ok = R.drawPixiCellScene(cells); } finally { R._lmPxOrd = false; }
                    if (fm) R.drawPixiFood(food);
                    R._lmPixiPresent();
                    for (var c = 0; c < cells.length; c++) cells[c].mass++;
                    return ok;
                };
                var count = function () {
                    var n = function (a) { return a ? a.length : 0; }, fxm = 0;
                    (P.fx || []).forEach(function (L) { for (var k in L.pools) fxm += L.pools[k].length; fxm += L.tgt.segs.length + L.groups.length; });
                    var a = R._lmTextAtlas, layers = 0, ok = true, keys = 0;
                    for (var k in R.glSkinMap) { var l = R.glSkinMap[k]; if (l < 0) continue; keys++; var o = R._glSkinLayers && R._glSkinLayers.owner[l]; if (!o || o.keys.indexOf(k) < 0) ok = false; }
                    return { tex: live.Texture.size, buf: live.Buffer.size, vao: live.VertexArray.size, fb: live.Framebuffer.size, rb: live.Renderbuffer.size,
                        managed: P.renderer.texture.managedTextures ? P.renderer.texture.managedTextures.length : -1,
                        meshes: n(P.textSegs) + n(P.ordSegs) + n(P.ordSh) + n(P.ringOne) + fxm, slots: n(P.slots), banks: a ? a.banks.length : 0, pages: a ? a.layers : 0,
                        nicks: R.glTextCache.size, mass: R._lmMassTex ? R._lmMassTex.size : 0, skinArrays: (R.glSkinArray ? 1 : 0) + (R.glSkinArray2 ? 1 : 0), skinKeys: keys, skinOk: ok,
                        /* the body runs of the last ordered frame (_lmPixiOrdEmit) */
                        runs: R._lmPxO ? R._lmPxO.segN : 0 };
                };
                var on = [], off = [], drawn = 0, frames = 0, nodes = [];
                for (var r = 0; r < cfg.rounds; r++) {
                    var fm = own.slice();
                    for (i = 0; i < 1500; i++) {
                        var nk = 'r' + r + 'p' + (i % 600), url = 'https://skins.test/r' + r + 's' + (i % 300) + '.png';
                        fm.push(cell(100000 * (r + 1) + i, pos[i][0], pos[i][1], pos[i][2], nk));
                        if (!env.application.customSkinsCache[url]) {
                            var cv = nodes[i % 300] || (nodes[i % 300] = document.createElement('canvas'));
                            cv.width = cv.height = 64;
                            var x = cv.getContext('2d');
                            x.fillStyle = COL[(i + r) % 6]; x.fillRect(0, 0, 64, 64); x.fillStyle = '#fff'; x.fillRect(16, 16, 32, 32);
                            var copy = document.createElement('canvas');
                            copy.width = copy.height = 64;
                            copy.getContext('2d').drawImage(cv, 0, 0);
                            env.application.customSkinsCache[url] = copy;
                        }
                        env.application.customSkinsMap[nk] = url;
                    }
                    /* (a task between frames: the skin upload queue runs as in the page) */
                    for (var q = 0; q < 30; q++) { frames++; if (frame(fm, true, r % 2 === 1)) drawn++; await new Promise(function (d) { setTimeout(d, 0); }); }
                    on.push(count());
                    /* the skins of the round are forgotten by the page (new ones next round) */
                    env.application.customSkinsCache = {};
                    for (q = 0; q < 60; q++) { frames++; if (frame(own, false, false)) drawn++; await new Promise(function (d) { setTimeout(d, 0); }); }
                    off.push(count());
                }
                var ge = g.getError();
                try { P.renderer.destroy(); } catch (e) { }
                return { on: on, off: off, drawn: drawn, frames: frames, ordFrames: P.ordFrames || 0, glError: ge };
            } finally {
                window.__glbSkinned = keep;
                host.remove();
            }
        },
        /* --pixi: the grid and the food of the working copy on gridGl (drawWebGLGridShader,
         * drawFoodWebGL) and on its PixiJS layers (drawPixiGrid, drawPixiFood), premultiplied */
        pixiWorldCompare: async function (newSrc, defaults, cfg) {
            var seed = 12345, rnd = function () { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
            var cols = ['#ff3b3b', '#33ff66', '#3388ff', '#ffcc00', '#cc33ff', '#00e5ff'], food = [];
            for (var i = 0; i < 3000; i++) food.push({ id: i + 1, x: (rnd() - 0.5) * 6000, y: (rnd() - 0.5) * 3400, size: 10 + rnd() * 3, color: cols[i % cols.length], invisible: false, isFood: true });
            var mk = function () {
                var env = makeEnv(defaults, Object.assign({}, cfg, { map: Object.assign({ showGrid: true, rainbowFood: true }, cfg.map || {}) }));
                env.window.PIXI = window.PIXI;
                env.LM.mapMinX = -7071; env.LM.mapMinY = -7071; env.LM.mapMaxX = 7071; env.LM.mapMaxY = 7071;
                var R = (0, eval)('(' + newSrc + ')')(env);
                var host = document.createElement('div');
                document.body.appendChild(host);
                var main = document.createElement('canvas');
                main.width = W; main.height = H;
                host.appendChild(main);
                R.canvas = main;
                R.canvasWidth = W; R.canvasHeight = H; R.dpr = 1;
                R.scale = cfg.scale; R.camX = cfg.camX || 0; R.camY = cfg.camY || 0;
                return { R: R, env: env, host: host };
            };
            var A = mk(), Ra = A.R;
            Ra.initGridWebGL();
            if (!Ra.gridGl || !Ra.ensureLegendWorldMapMaterialWebGL()) return { why: 'no gridGl / food program' };
            Ra.gridCanvas.width = W; Ra.gridCanvas.height = H;
            Ra._lmGlViewport(Ra.gridGl, W, H);
            var noGrid = !!(cfg.map && cfg.map.showGrid === false);
            /* rings: helper rings (solid, dashed, threat alpha) between the grid and the food, as drawHelpers */
            var ringRecs = [];
            for (var ri = 0; ri < 60; ri++) ringRecs.push({ x: (rnd() - 0.5) * 5000, y: (rnd() - 0.5) * 3000, size: 60 + rnd() * 300, threatLevel: ri % 3, motionConfidence: 0.5 });
            var rings = function (R) {
                if (!cfg.rings) return true;
                return R.drawWebGLRingsBatch(ringRecs.slice(0, 30), 0, '#ff4040', 0.75, 1, 4) && R.drawWebGLDashedRingsBatch(ringRecs.slice(30), 0, '#40c0ff', 0.6, 1.5, 8) &&
                    R.drawWebGLRingsBatch(ringRecs, 10, '#ffffff', 0.4, 1, 6, true);
            };
            var okG = (noGrid || Ra.drawWebGLGridShader()) && rings(Ra), okF = !!cfg.nofood || Ra.drawFoodWebGL(food);
            var g = Ra.gridGl, pa = new Uint8Array(W * H * 4);
            g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, pa);
            /* (gridGl is premultiplied: the page composites what it holds) */
            var B = mk(), Rb = B.R;
            if (!Rb._lmPixiSetCanvas()) return { why: 'no PixiJS canvas' };
            await Rb._lmPixiStart();
            var P = Rb._lmPixi;
            if (!P || P.state !== 'ready') return { why: 'PixiJS not ready' };
            /* ringRtAt: the helper ring pixels (canvases) from which they go through the render texture */
            if (cfg.ringRtAt !== undefined) Rb._lmPixiRingRtAt = cfg.ringRtAt;
            /* two frames in a row, the second one read (it must look as the first: the sprite of
             * these layers once flipped back every other frame) */
            var okG2, okF2;
            for (var fr = 0; fr < 2; fr++) {
                Rb._lmPixiFrameStart();
                okG2 = (noGrid || Rb.drawPixiGrid()) && rings(Rb);
                okF2 = !!cfg.nofood || Rb.drawPixiFood(food);
                Rb._lmPixiPresent();
            }
            var g2 = P.renderer.gl, pb = new Uint8Array(W * H * 4);
            g2.readPixels(0, 0, W, H, g2.RGBA, g2.UNSIGNED_BYTE, pb);
            /* the Canvas2D reference (drawGrid, drawCachedFood) in GL row order, premultiplied */
            var C = mk(), Rc = C.R, c2 = document.createElement('canvas');
            c2.width = W; c2.height = H;
            var x2 = c2.getContext('2d'), s2 = cfg.scale;
            x2.setTransform(s2, 0, 0, s2, W / 2 - Rc.camX * s2, H / 2 - Rc.camY * s2);
            if (!noGrid) Rc.drawGrid(x2);
            x2.setTransform(s2, 0, 0, s2, W / 2 - Rc.camX * s2, H / 2 - Rc.camY * s2);
            if (!cfg.nofood) Rc.drawCachedFood(x2, food, s2);
            var id2 = x2.getImageData(0, 0, W, H).data, pc = new Uint8Array(W * H * 4);
            for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) {
                var si = (yy * W + xx) * 4, di = ((H - 1 - yy) * W + xx) * 4, a2 = id2[si + 3];
                pc[di] = Math.round(id2[si] * a2 / 255); pc[di + 1] = Math.round(id2[si + 1] * a2 / 255); pc[di + 2] = Math.round(id2[si + 2] * a2 / 255); pc[di + 3] = a2;
            }
            C.host.remove();
            /* pixels with alpha > 32 in either picture, and how many of them differ by more than 8 */
            var cmp = function (u, v) {
                var n = 0, bad = 0, max = 0;
                for (var q = 0; q < u.length; q += 4) {
                    if (u[q + 3] <= 32 && v[q + 3] <= 32) continue;
                    n++;
                    var d = Math.max(Math.abs(u[q] - v[q]), Math.abs(u[q + 1] - v[q + 1]), Math.abs(u[q + 2] - v[q + 2]), Math.abs(u[q + 3] - v[q + 3]));
                    if (d > max) max = d;
                    if (d > 8) bad++;
                }
                return { n: n, bad: bad, max: max };
            };
            var c1 = cmp(pa, pb), cg = cmp(pa, pc), cp = cmp(pb, pc);
            var res = { ok: okG && okF && okG2 && okF2, okParts: [okG, okF, okG2, okF2], n: c1.n, bad: c1.bad, max: c1.max, gl2d: cg, pixi2d: cp, glError: g.getError(), pixiGlError: g2.getError(),
                rtFrames: P.gridRTFrames || 0, msaa: !!P.msaa, ringViaRT: P.ringPx > Rb._lmPixiRingRtAt * W * H };
            if (cfg.dump) { res.pngGl = png(pa); res.pngPixi = png(pb); }
            try { P.renderer.destroy(); } catch (e) { }
            g.getExtension('WEBGL_lose_context').loseContext();
            A.host.remove(); B.host.remove();
            return res;
        },
        /* --pixi (P5 / P8): what Canvas2D draws around the cells, drawn by the real drawing code once on a
         * Canvas2D canvas (the reference, as #canvas / the overlay show it) and once on the PixiJS
         * stand-in context of render-pixi-fx.js (scene: the source of a function (ctx, R, LM, kind)) */
        pixiFxCompare: async function (newSrc, defaults, cfg, sceneSrc) {
            var dp=cfg.dpr||1,pw=W*dp,ph=H*dp;
            var scene = (0, eval)('(' + sceneSrc + ')');
            var fixture=null, fixtureStream=null, fixturePaint=null, rawImage=null;
            if(cfg.imageFixture){
                var ic=document.createElement('canvas');ic.width=320;ic.height=160;
                var ix=ic.getContext('2d');ix.fillStyle='rgba(220,70,30,.8)';ix.fillRect(0,0,320,160);ix.fillStyle='#1530f0';ix.fillRect(0,0,150,80);
                rawImage=new Image();rawImage.src=ic.toDataURL();await rawImage.decode();rawImage.width=80;rawImage.height=40;
            }
            if(cfg.videoFixture){
                var fc=document.createElement('canvas');
                fc.width=cfg.videoFixture==='portrait'?160:320;fc.height=cfg.videoFixture==='portrait'?320:160;
                var fx=fc.getContext('2d');
                fixturePaint=function(col){
                    fx.fillStyle=col;fx.fillRect(0,0,fc.width,fc.height);
                    fx.fillStyle='#1530f0';fx.fillRect(0,0,fc.width*.5,fc.height*.4);
                    fx.fillStyle='#30ff90';fx.fillRect(fc.width*.65,fc.height*.3,fc.width*.35,fc.height*.7);
                };
                fixturePaint('#d4a521');
                fixtureStream=fc.captureStream(0);fixture=document.createElement('video');fixture.muted=true;fixture.playsInline=true;
                fixture.srcObject=fixtureStream;
                var play=fixture.play();fixtureStream.getVideoTracks()[0].requestFrame();
                await Promise.race([play,new Promise((_,reject)=>setTimeout(()=>reject(Error('local video frame timeout')),4000))]);
                fixture.pause();
            }
            try {
            var mk = function () {
                var env = makeEnv(defaults, Object.assign({}, cfg, { map: Object.assign({ showGrid: false }, cfg.map || {}) }));
                env.window.PIXI = window.PIXI;
                if(fixture)env.window.videoSkinPlayer={'fixture.webm':fixture};
                if(rawImage)env.window._testRawImage=rawImage;
                env.LM.mapMinX = -7071; env.LM.mapMinY = -7071; env.LM.mapMaxX = 7071; env.LM.mapMaxY = 7071; env.LM.mapOffsetFixed = true;
                var R = (0, eval)('(' + newSrc + ')')(env);
                var host = document.createElement('div');
                document.body.appendChild(host);
                var main = document.createElement('canvas');
                main.width = pw; main.height = ph;
                host.appendChild(main);
                R.canvas = main;
                R.canvasWidth = W; R.canvasHeight = H; R.dpr = dp; env.window.LM_DPR=dp;
                R.scale = cfg.scale; R.camX = cfg.camX || 0; R.camY = cfg.camY || 0;
                R._elMapPointA = { x: 0, y: 0 }; R._elMapPointB = { x: 0, y: 0 }; R._elMapScratch = { x: 0, y: 0 };
                return { R: R, env: env, host: host };
            };
            /* the Canvas2D reference, premultiplied, in GL row order */
            var C = mk(), c2 = document.createElement('canvas');
            c2.width = pw; c2.height = ph;
            var x2 = c2.getContext('2d'), s2 = cfg.scale;
            C.R._textCanvas = document.createElement('canvas');
            C.R._textCtx = C.R._textCanvas.getContext('2d');
            x2.setTransform(s2*dp, 0, 0, s2*dp, pw / 2 - C.R.camX * s2*dp, ph / 2 - C.R.camY * s2*dp);
            C.R.ctx = x2;
            scene(x2, C.R, C.env.LM, '2d', C.env.application, C.env.window);
            C.R.ctx = null;
            var id2 = x2.getImageData(0, 0, pw, ph).data, pc = new Uint8Array(pw * ph * 4);
            for (var yy = 0; yy < ph; yy++) for (var xx = 0; xx < pw; xx++) {
                var si = (yy * pw + xx) * 4, di = ((ph - 1 - yy) * pw + xx) * 4, a2 = id2[si + 3];
                pc[di] = Math.round(id2[si] * a2 / 255); pc[di + 1] = Math.round(id2[si + 1] * a2 / 255); pc[di + 2] = Math.round(id2[si + 2] * a2 / 255); pc[di + 3] = a2;
            }
            C.host.remove();
            var B = mk(), Rb = B.R;
            if (!Rb._lmPixiSetCanvas()) return { why: 'no PixiJS canvas' };
            await Rb._lmPixiStart();
            var P = Rb._lmPixi;
            if (!P || P.state !== 'ready') return { why: 'PixiJS not ready' };
            var draw = function () {
                Rb._glSkinFrame = (Rb._glSkinFrame || 0) + 1;
                Rb._lmPixiFrameStart();
                var c = Rb._lmPixiCtxFor(cfg.layer || 1);
                if (!c) return false;
                var prevCtx = Rb.ctx;
                Rb.ctx = cfg.route ? Rb.canvas.getContext('2d') : c;
                if (cfg.route) {
                    Rb.ctx.setTransform(1,0,0,1,0,0); Rb.ctx.clearRect(0,0,pw,ph);
                    Rb.ctx.setTransform(s2*dp,0,0,s2*dp,pw/2-Rb.camX*s2*dp,ph/2-Rb.camY*s2*dp);
                }
                try { scene(c, Rb, B.env.LM, 'pixi', B.env.application, B.env.window); } finally { Rb.ctx = prevCtx; }
                Rb._lmPixiFxClose();
                if (P.rawGl) { P.renderer.resetState(); P.rawGl = false; }
                Rb._lmPixiPresent();
                return true;
            };
            /* Change a real decoded frame without changing the source identity.
             * The second draw must upload the new frame, not reuse stale video pixels. */
            async function changeFixture(col){
                var old=fixture.currentTime;
                var ready=new Promise(resolve=>fixture.requestVideoFrameCallback(resolve));
                var playing=fixture.play();
                fixturePaint(col);fixtureStream.getVideoTracks()[0].requestFrame();
                await Promise.race([Promise.all([playing,ready]),new Promise((_,reject)=>setTimeout(()=>reject(Error('video refresh timeout')),4000))]);
                fixture.pause();
                if(fixture.currentTime===old)throw Error('video frame did not advance');
            }
            if(cfg.videoRefresh)await changeFixture('#d020b0');
            /* twice: the label atlas uploads of the first frame are in place for the second */
            draw();
            if(cfg.videoRefresh)await changeFixture('#d4a521');
            var ok = draw(), g2 = P.renderer.gl, pb = new Uint8Array(pw * ph * 4);
            g2.readPixels(0, 0, pw, ph, g2.RGBA, g2.UNSIGNED_BYTE, pb);
            var n = 0, bad8 = 0, bad32 = 0, max = 0, sum = 0;
            var lit = cfg.litMin || 32;
            for (var q = 0; q < pb.length; q += 4) {
                if (pb[q + 3] <= lit && pc[q + 3] <= lit) continue;
                n++;
                var d = Math.max(Math.abs(pb[q] - pc[q]), Math.abs(pb[q + 1] - pc[q + 1]), Math.abs(pb[q + 2] - pc[q + 2]), Math.abs(pb[q + 3] - pc[q + 3]));
                if (d > max) max = d;
                sum += d;
                if (d > 8) bad8++;
                if (d > 32) bad32++;
            }
            /* labels (atlas rasters, resampled as in the WebGL label pass, against glyphs Canvas2D
             * draws at the transformed size): their ink, and the two pictures in 4 x 4 pixel blocks
             * (block means): glyph edges average out, a label out of place does not */
            var ink = [0, 0], blk = 0, blkBad = 0;
            for (var q2 = 0; q2 < pb.length; q2 += 4) { ink[0] += pc[q2 + 3]; ink[1] += pb[q2 + 3]; }
            for (var by = 0; by + 4 <= ph; by += 4) for (var bx = 0; bx + 4 <= pw; bx += 4) {
                var sa = [0, 0, 0, 0], sb = [0, 0, 0, 0];
                for (var iy = 0; iy < 4; iy++) for (var ix = 0; ix < 4; ix++) {
                    var o4 = ((by + iy) * pw + bx + ix) * 4;
                    for (var ch = 0; ch < 4; ch++) { sa[ch] += pc[o4 + ch]; sb[ch] += pb[o4 + ch]; }
                }
                if (sa[3] <= 16 * 8 && sb[3] <= 16 * 8) continue;
                blk++;
                if (Math.max(Math.abs(sa[0] - sb[0]), Math.abs(sa[1] - sb[1]), Math.abs(sa[2] - sb[2]), Math.abs(sa[3] - sb[3])) > 16 * 24) blkBad++;
            }
            var res = { ok: ok, n: n, bad8: bad8, bad32: bad32, max: max, mean: n ? sum / n : 0, inkRatio: ink[0] ? ink[1] / ink[0] : 0,
                blocks: blk, blocksBad: blkBad, miss: P.fxMiss || 0, missWhy: P.fxMissWhy || '', ink: P.ink || 0, linkFail: P.linkFail || '', pixiGlError: g2.getError() };
            if (cfg.dump && dp===1) { res.pngGl = png(pc); res.pngPixi = png(pb); }
            try { P.renderer.destroy(); } catch (e) { }
            B.host.remove();
            return res;
            } finally { if(fixtureStream)fixtureStream.getTracks().forEach(t=>t.stop()); if(fixture)fixture.srcObject=null; }
        },
        /* --pixi (P6): the Expanding Land map material (deformed grid, sectors, border) and debris on
         * gridGl (ensureLegendWorldMapMaterialWebGL, _flushLegendWorldMapTriangleBatch) and on the
         * PixiJS land meshes: the same triangles, premultiplied as the page composites gridGl */
        pixiLandCompare: async function (newSrc, defaults, cfg) {
            var mk = function () {
                var env = makeEnv(defaults, Object.assign({}, cfg, { map: Object.assign({ showGrid: true, showBgSectors: true, showMapBorders: true }, cfg.map || {}) }));
                env.window.PIXI = window.PIXI;
                var LM = env.LM;
                LM.isLegendWorld = true; LM.serverType = 'expandingland';
                LM.mapMinX = -7071; LM.mapMinY = -7071; LM.mapMaxX = 7071; LM.mapMaxY = 7071; LM.mapOffsetFixed = true;
                var R = (0, eval)('(' + newSrc + ')')(env);
                var host = document.createElement('div');
                document.body.appendChild(host);
                var main = document.createElement('canvas');
                main.width = W; main.height = H;
                host.appendChild(main);
                R.canvas = main;
                R.canvasWidth = W; R.canvasHeight = H; R.dpr = 1;
                R.scale = cfg.scale; R.camX = cfg.camX || 0; R.camY = cfg.camY || 0;
                R._elMapPointA = { x: 0, y: 0 }; R._elMapPointB = { x: 0, y: 0 }; R._elMapScratch = { x: 0, y: 0 };
                R._elMapDeform = { visible: true, centerX: 0, centerY: 0, halfW: 7071, halfH: 7071, strain: cfg.strain || 160, waveEnergy: 0.4, wavePhase: 1.3, direction: 1,
                    phase: 1, filteredVelocity: 0, strainVelocity: 0, targetStrain: 0, lastFrameTime: 0, lastMapSize: 14142 };
                if (cfg.debris) {
                    var seed = 777, rnd = function () { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
                    R._elMapDebris = [];
                    for (var i = 0; i < 160; i++) R._elMapDebris.push({ x: (rnd() - 0.5) * 9000, y: (rnd() - 0.5) * 9000, vx: (rnd() - 0.5) * 300, vy: (rnd() - 0.5) * 300, life: 0.5 + rnd() * 0.5, maxLife: 1, size: 4 + rnd() * 10, alpha: 0.8, born: Date.now(), color: '#ffcc66' });
                }
                return { R: R, env: env, host: host };
            };
            var A = mk(), Ra = A.R;
            Ra.initGridWebGL();
            if (!Ra.gridGl || !Ra.ensureLegendWorldMapMaterialWebGL()) return { why: 'no gridGl / land program' };
            Ra.gridCanvas.width = W; Ra.gridCanvas.height = H;
            Ra._lmGlViewport(Ra.gridGl, W, H);
            Ra.clearWebGLGrid();
            var okA = Ra.drawLegendWorldMapMaterialWebGL(), okAd = !cfg.debris || Ra.drawLegendWorldMapDebrisWebGL();
            var g = Ra.gridGl, pa = new Uint8Array(W * H * 4);
            g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, pa);
            /* (gridGl is premultiplied: the page composites what it holds) */
            var B = mk(), Rb = B.R;
            if (!Rb._lmPixiSetCanvas()) return { why: 'no PixiJS canvas' };
            await Rb._lmPixiStart();
            var P = Rb._lmPixi;
            if (!P || P.state !== 'ready') return { why: 'PixiJS not ready' };
            Rb._lmPixiFrameStart();
            Rb.clearWebGLGrid();
            var okB = Rb.drawLegendWorldMapMaterialWebGL(), okBd = !cfg.debris || Rb.drawLegendWorldMapDebrisWebGL();
            Rb._lmPixiPresent();
            var g2 = P.renderer.gl, pb = new Uint8Array(W * H * 4);
            g2.readPixels(0, 0, W, H, g2.RGBA, g2.UNSIGNED_BYTE, pb);
            var n = 0, bad = 0, max = 0;
            for (var q = 0; q < pa.length; q += 4) {
                if (pa[q + 3] <= 32 && pb[q + 3] <= 32) continue;
                n++;
                var d = Math.max(Math.abs(pa[q] - pb[q]), Math.abs(pa[q + 1] - pb[q + 1]), Math.abs(pa[q + 2] - pb[q + 2]), Math.abs(pa[q + 3] - pb[q + 3]));
                if (d > max) max = d;
                if (d > 8) bad++;
            }
            var res = { ok: okA && okAd && okB && okBd, okParts: [okA, okAd, okB, okBd], n: n, bad: bad, max: max, meshes: P.landN.slice(), glError: g.getError(), pixiGlError: g2.getError(),
                rtFrames: P.gridRTFrames || 0, msaa: !!P.msaa };
            if (cfg.dump) { res.pngGl = png(pa); res.pngPixi = png(pb); }
            try { P.renderer.destroy(); } catch (e) { }
            g.getExtension('WEBGL_lose_context').loseContext();
            A.host.remove(); B.host.remove();
            return res;
        },
        /* for other page tests (developers/tests/skinbanks.js) */
        setup: setup,
        frame: frame,
        pixels: pixels,
        compare: async function (oldSrc, newSrc, defaults, cfg, scene) {
            var a = setup(oldSrc, defaults, cfg, scene), b = setup(newSrc, defaults, cfg, scene);
            /* two frames: textures are made in the first, the second is the steady state */
            frame(a); frame(b);
            if (cfg.restore) {
                await loseAndRestore(a);
                await loseAndRestore(b);
                frame(a); frame(b);
            }
            var okA = frame(a), okB = frame(b);
            var pa = pixels(a.R), pb = pixels(b.R);
            var mask = outerBorderMask(b, cfg) || circleEdgeMask(b, cfg);
            var r = diff(pa, pb, mask);
            r.maskPx = maskCount(mask);
            r.okOld = okA; r.okNew = okB;
            r.glError = b.R.gl.getError();
            if (cfg.dump) { r.pngOld = png(pa); r.pngNew = png(pb); }
            a.R.gl.getExtension('WEBGL_lose_context').loseContext();
            b.R.gl.getExtension('WEBGL_lose_context').loseContext();
            return r;
        },
        bench: function (src, defaults, cfg, scene, frames) {
            var o = setup(src, defaults, cfg, scene), gl = o.R.gl;
            /* spect: the other players' cells seen through another connection (Simplified cell colors) */
            if (cfg.spect) o.env.LM.cells.forEach(function (c) { if (!c.isPlayerCell && !c.isPlayerCellMulti) c.spectator = 2; });
            /* churn: the smallest body loses or gets back a point in every frame, so the point
             * counts of the whole frame change (the worst case for reusing index lists) */
            var c0 = o.env.LM.cells[0], spare = null;
            var churn = function () {
                if (!cfg.churn) return;
                if (spare) { c0.points.push(spare); spare = null; } else spare = c0.points.pop();
            };
            for (var w = 0; w < 5; w++) { churn(); frame(o); }
            var ins = instrument(gl);
            churn();
            frame(o);
            var st = ins.st;
            ins.remove();
            var px = new Uint8Array(4), submit = [], sync = [], tc = [], tt = [];
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            for (var f = 0; f < frames; f++) {
                churn();
                var t0 = performance.now();
                frame(o);
                var t1 = performance.now();
                gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
                var t2 = performance.now();
                submit.push(t1 - t0);
                sync.push(t2 - t0);
                tc.push(o.tCells);
                tt.push(o.tText);
            }
            var e = gl.getExtension('WEBGL_debug_renderer_info');
            var res = { draws: st.draws, calls: st.calls, bytes: st.bytes, submit: median(submit), sync: median(sync), cells: median(tc), text: median(tt),
                renderer: gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER) };
            gl.getExtension('WEBGL_lose_context').loseContext();
            return res;
        }
    };
}

async function main() {
    const chrome = findChrome();
    if (!chrome) { console.log('glbatch: skipped (Chrome not found; set CHROME_PATH)'); return; }
    let oldText;
    try { oldText = readOld(); } catch (e) { console.log('glbatch: skipped (reference version not available: ' + e.message.split('\n')[0] + ')'); return; }
    const NEW = rendererFactory(_lmReadSource('ogario/ogario.v4.js'));
    const fxSource=_lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g,'\n');
    const fxMethods=['drawSpecialSkin','drawImageSpecialSkin','lmDrawSpecialArrow'].map(n=>{
        const i=fxSource.indexOf('this.'+n+' = function');
        if(i<0)throw Error('special method '+n);
        return n+':'+block(fxSource,fxSource.indexOf('function',i));
    }).join(',');
    const specialFactory='function(window,drawRender,SpecialEffectPlayers){function loadIconSpecialSkins(){throw Error("unexpected asset load");}return {'+fxMethods+'};}';
    const OLD = labelsAsNow(rendererFactory(oldText), NEW);

    const J = bench.loadJelly();
    await J.initWasm();
    J.setEngine('wasm');

    const port = 9300 + Math.floor(Math.random() * 500);
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-glbatch-'));
    const guard = offline.guard('glbatch');
    const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--no-first-run',
        '--no-default-browser-check', '--ignore-gpu-blocklist', '--window-size=1920,1080',
        ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader'] : []), ...guard.args, 'about:blank'], { stdio: 'ignore' });
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let ws;
    const done = (code) => { if (ws) console.log(guard.summary()); try { ws && ws.close(); } catch (e) { } proc.kill(); setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { } process.exit(code); }, 300); };
    try {
        let ver;
        for (let i = 0; i < 50 && !ver; i++) { try { ver = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json(); } catch (e) { await sleep(200); } }
        if (!ver) { console.log('glbatch: skipped (Chrome did not start)'); return done(0); }
        const page = (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).find((t) => t.type === 'page');
        ws = new WebSocket(page.webSocketDebuggerUrl);
        let id = 0;
        const pending = new Map(), errors = [];
        ws.onmessage = (ev) => {
            const m = JSON.parse(ev.data);
            if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
            guard.event(m);
            if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception ? m.params.exceptionDetails.exception.description : m.params.exceptionDetails.text);
        };
        await new Promise((r) => (ws.onopen = r));
        const send = (method, params, sessionId) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify(sessionId ? { id: i, method, params: params || {}, sessionId } : { id: i, method, params: params || {} })); });
        await guard.install(send, { sessions: true });
        const evaluate = async (expr) => {
            const m = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
            if (m.error) throw new Error(m.error.message);
            if (m.result.exceptionDetails) throw new Error((m.result.exceptionDetails.exception && m.result.exceptionDetails.exception.description) || m.result.exceptionDetails.text);
            return m.result.result.value;
        };
        await send('Runtime.enable');
        await evaluate('window.__glbSkinned = ' + JSON.stringify(SKINNED) + '; window.__glb = (' + pageLib.toString() + ')(); ' +
            'window.__glbSpecialFactory = ('+specialFactory+'); window.__glbOld = ' + JSON.stringify(OLD.factory) + '; window.__glbNew = ' + JSON.stringify(NEW.factory) + '; ' +
            'window.__glbDefaults = ' + NEW.defaults + '; true');

        /* nick and mass where Cell.draw's Canvas2D puts them (c2d: cellLabels of the working copy): the
         * GPU text pass, or (pixi) the PixiJS scene's labels; returns the failed checks */
        const labelChecks = async (c2d, pixi) => {
            await evaluate('window.__glbC2d = ' + JSON.stringify(c2d) + '; true');
            let nf = 0;
            for (const lc of [{ scale: 0.35, dpr: 1, sizes: [100, 300, 800, 1500] }, { scale: 1, dpr: 1, sizes: [45, 120, 300, 600] }, { scale: 1, dpr: 2, sizes: [45, 120, 300] },
                { scale: 0.6, dpr: 3, sizes: [45, 120, 300] }, { scale: 2, dpr: 1, sizes: [45, 150, 300] }, { scale: 1, dpr: 1, sizes: [60, 250], map: { namesStroke: false, massStroke: false } },
                { scale: 1, dpr: 2, sizes: [60, 250], settings: { namesScale: 1.5, massScale: 4, strokeScale: 2 } }, { scale: 1, dpr: 1, sizes: [60, 250], settings: { namesFontFamily: 'Arial', massFontFamily: 'Arial' } },
                { scale: 1, dpr: 1, sizes: [60, 250], map: { noNames: true } }, { scale: 0.8, dpr: 1.25, sizes: [45, 140, 400] }, { scale: 0.7, dpr: 1.5, sizes: [45, 140, 400] },
                { scale: 1, dpr: 1, sizes: [100, 150], virus: true }, { scale: 0.5, dpr: 2, sizes: [100, 150], virus: true }]) {
                const la = await evaluate('__glb.labelAlign(__glbNew, __glbDefaults, ' + JSON.stringify(Object.assign({ pixi: pixi }, lc)) + ', __glbC2d)');
                const nm = (pixi ? 'PixiJS ' : '') + 'labels where Canvas2D has them ' + JSON.stringify(Object.assign({}, lc, { sizes: undefined }));
                if (la.why) { console.log('FAIL ' + nm + ': ' + la.why); nf++; continue; }
                let worst = 0, drawn = la.glError === 0;
                for (const r of la.rows) {
                    console.log('     ' + nm + ' size ' + r.size + ' (nick ' + r.font + ' px): nick ink centre GPU ' + r.nickGl + ' / Canvas2D ' + r.nick2d + ' (dy ' + r.nickDy + ', ink rows ' + r.nickH.join('/') +
                        '), mass GPU ' + r.massGl + ' / Canvas2D ' + r.mass2d + ' (dy ' + r.massDy + ', ink rows ' + r.massH.join('/') + ')');
                    if (!lc.virus && !(lc.map && lc.map.noNames)) { if (r.nickDy == null) drawn = false; else worst = Math.max(worst, Math.abs(r.nickDy)); }
                    if (r.massDy == null) drawn = false; else worst = Math.max(worst, Math.abs(r.massDy));
                }
                /* 1 px; when a world unit is more than a pixel, a world unit and a half pixel more:
                 * Canvas2D (layoutNick) cuts the nick box and its half to whole world units */
                const wu = lc.scale * lc.dpr, tol = wu > 1 ? +(wu + 0.5).toFixed(2) : 1;
                const okl = drawn && worst <= tol;
                if (!okl) nf++;
                console.log((okl ? 'ok   ' : 'FAIL ') + nm + ': drawn by both, nick and mass at most ' + tol + ' px above or below the Canvas2D ones (worst ' + worst.toFixed(2) + ' px)');
            }
            return nf;
        };
        /* ---- --pixi [FILE] (PixiJS): the PixiJS cell bodies against the WebGL batch ---- */
        if (PIXI) {
            const pf = (args[args.indexOf('--pixi') + 1] && !args[args.indexOf('--pixi') + 1].startsWith('--')) ? args[args.indexOf('--pixi') + 1] :
                path.join(root, 'LMexpress', 'vendor', 'pixi-8.23.0.min.js');
            await evaluate(fs.readFileSync(pf, 'utf8') + '\n;typeof PIXI');
            let pf2 = 0;
            /* the PixiJS labels where Cell.draw's Canvas2D has them (--pixi --labels: only these) */
            const pixiLabels = async () => {
                const c2dp = cellLabels(_lmReadSource('ogario/ogario.v4.js'));
                if (c2dp) return labelChecks(c2dp, true);
                console.log('FAIL PixiJS label alignment: irenderfromagario or a cell label method could not be cut out of the source');
                return 1;
            };
            if (LABELS) {
                pf2 += await pixiLabels();
                if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); pf2++; }
                console.log(pf2 ? pf2 + ' check(s) failed (--pixi --labels)' : 'glbatch ok (--pixi --labels)');
                return done(pf2 ? 1 : 0);
            }
            const pcases = [
                { name: 'jelly off, labels off', jelly: false, map: { noNames: true, showMass: false } },
                { name: 'jelly off, labels off, zoomed in', jelly: false, scale: 1.1, camX: 300, camY: -200, map: { noNames: true, showMass: false } },
                { name: 'jelly off, labels off, cell contours', jelly: false, map: { noNames: true, showMass: false, cellContours: true } },
                { name: 'jelly off, labels off, no virus glow / spikes', jelly: false, map: { noNames: true, showMass: false, virusGlow: false, virusSpikes: false } },
                { name: 'jelly off, labels off, transparent viruses', jelly: false, map: { noNames: true, showMass: false, transparentViruses: true }, settings: { virusAlpha: 0.4 } },
                { name: 'jelly off, labels on', jelly: false, labels: true },
                { name: 'jelly off, labels on, zoomed in (large labels), short mass, no strokes', jelly: false, labels: true, scale: 1.1, camX: 300, camY: -200, map: { shortMass: true, namesStroke: false, massStroke: false } },
                { name: 'jelly off, labels on, text alpha 0.7', jelly: false, labels: true, settings: { textAlpha: 0.7 } },
                { name: 'jelly off, skins, labels off', jelly: false, skins: true, map: { noNames: true, showMass: false } },
                { name: 'jelly off, skins and labels', jelly: false, skins: true, labels: true },
                { name: 'jelly off, skins, transparent cells / skins', jelly: false, skins: true, map: { noNames: true, showMass: false, transparentSkins: true }, settings: { skinsAlpha: 0.5 } },
                { name: 'jelly off, skins, zoomed in', jelly: false, skins: true, scale: 1.1, camX: 300, camY: -200, map: { noNames: true, showMass: false } },
                { name: 'jelly on, labels off', jelly: true, map: { noNames: true, showMass: false } },
                { name: 'jelly on, labels on', jelly: true, labels: true },
                { name: 'jelly on, skins and labels', jelly: true, skins: true, labels: true },
                { name: 'jelly on, cell contours', jelly: true, map: { noNames: true, showMass: false, cellContours: true } },
                { name: 'jelly on, transparent cells / skins / viruses', jelly: true, skins: true, map: { noNames: true, showMass: false, transparentCells: true, transparentSkins: true, transparentViruses: true }, settings: { cellsAlpha: 0.6, skinsAlpha: 0.5, virusAlpha: 0.4 } },
                { name: 'jelly on, zoomed in', jelly: true, skins: true, labels: true, scale: 1.1, camX: 300, camY: -200 },
                /* multibox ring colours are theme colours (lmMbSlotColor): PixiJS takes them from the
                 * same ring writer (_lmMbRingPut), no copy of the fixed defaults */
                { name: 'jelly off, multibox rings, P2 colour set in the theme (mbRingColorP2 magenta)', jelly: false, map: { noNames: true, showMass: false }, settings: { mbRingColorP2: '#ff00ff' }, magenta: true }
            ];
            for (const c of pcases) {
                if (ONLY && c.name.indexOf(ONLY) < 0) continue;
                const cfg = Object.assign({ scale: 0.35, dump: !!opt('--dump', null) }, c);
                const sc = await buildScene(J, 500, 777);
                const r = await evaluate('__glb.pixiCompare(__glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ', ' + JSON.stringify(sc) + ')');
                if (r.pngGl) {
                    for (const k of ['pngGl', 'pngPixi']) {
                        fs.writeFileSync(path.join(opt('--dump'), 'pixi' + pcases.indexOf(c) + '-' + k.slice(3).toLowerCase() + '.png'), Buffer.from(r[k].split(',')[1], 'base64'));
                        delete r[k];
                    }
                }
                if (r.why) { console.log('FAIL ' + c.name + ': ' + r.why); pf2++; continue; }
                const pct = (100 * r.differing / (1920 * 1080 * 4)).toFixed(3);
                console.log('     ' + c.name + ': ' + r.bodies + ' GPU bodies, max diff ' + r.max + ', mean ' + r.mean.toFixed(5) + ', channels differing ' + r.differing + ' (' + pct + '%), >8: ' + r.over8 + ', lit pixels ' + r.litPixels);
                const okDraw = r.okGl && r.okPixi && r.glError === 0 && r.pixiGlError === 0 && r.bodies > 0;
                const okPx = r.max <= 8 || r.over8 < 1920 * 1080 * 4 * 0.0005;
                console.log((okDraw ? 'ok   ' : 'FAIL ') + c.name + ': WebGL and PixiJS both draw the bodies, no GL error');
                console.log((okPx ? 'ok   ' : 'FAIL ') + c.name + ': PixiJS picture = WebGL picture (max channel diff <= 8, < 0.05% channels over 8)');
                if (!okDraw || !okPx) pf2++;
                if (c.magenta) {
                    const okMag = r.magPixi > 100 && Math.abs(r.magPixi - r.magGl) <= Math.max(8, r.magGl * 0.02);
                    console.log((okMag ? 'ok   ' : 'FAIL ') + c.name + ': the P2 rings in the theme colour on PixiJS as on WebGL (magenta pixels ' + r.magPixi + ' / ' + r.magGl + ')');
                    if (!okMag) pf2++;
                }
            }
            /* P9: Full Map rounds on PixiJS (the GPU objects and pools do not grow from round to round) */
            if (!ONLY || 'Full Map rounds'.indexOf(ONLY) >= 0) {
                const fmName = 'Full Map rounds on PixiJS: 1500 new cells, 600 nicks, 300 skins, 10000 food on, 30 cells off (every other round ordered)';
                const r = await evaluate('__glb.pixiFullMap(__glbNew, __glbDefaults, ' + JSON.stringify({ scale: 0.13, rounds: 6, labels: true }) + ')');
                if (r.why) { console.log('FAIL ' + fmName + ': ' + r.why); pf2++; }
                else {
                    const show = (c) => 'GL textures ' + c.tex + ', buffers ' + c.buf + ', vertex arrays ' + c.vao + ', framebuffers ' + c.fb + ', renderbuffers ' + c.rb + ', PixiJS textures ' + c.managed +
                        ', meshes ' + c.meshes + ', canvases ' + c.slots + ', atlas banks ' + c.banks + ' (' + c.pages + ' pages), nicks ' + c.nicks + ', mass ' + c.mass + ', skin arrays ' + c.skinArrays + ', skin keys ' + c.skinKeys;
                    r.on.forEach((c, i) => console.log('     round ' + (i + 1) + ' on:  ' + show(c) + (i % 2 ? ', ordered runs ' + c.runs : '') + '\n     round ' + (i + 1) + ' off: ' + show(r.off[i])));
                    const GPU = ['tex', 'buf', 'vao', 'fb', 'rb', 'managed', 'meshes', 'slots', 'banks', 'pages', 'skinArrays'];
                    /* rounds 1 and 2 (plain, ordered) set the pools; from round 3 on nothing grows */
                    const okDraw = r.drawn === r.frames && r.glError === 0 && r.ordFrames > 0;
                    const okOff = r.off.slice(2).every((c) => GPU.every((k) => c[k] <= r.off[1][k]));
                    const okOn = r.on.slice(2).every((c, i) => GPU.every((k) => c[k] <= Math.max(r.on[0][k], r.on[1][k])));
                    const okSk = r.on.concat(r.off).every((c) => c.skinArrays <= 2 && c.skinOk && c.skinKeys <= 256) && r.off.every((c) => c.nicks <= 500);
                    console.log((okDraw ? 'ok   ' : 'FAIL ') + fmName + ': every frame drawn by PixiJS (' + r.drawn + ' / ' + r.frames + ', ' + r.ordFrames + ' ordered), no GL error');
                    console.log((okOff && okOn ? 'ok   ' : 'FAIL ') + fmName + ': from round 3 on no more GL objects, PixiJS textures, meshes, canvases or atlas pages than in rounds 1 and 2');
                    console.log((okSk ? 'ok   ' : 'FAIL ') + fmName + ': at most the two skin arrays (256 layers), every skin key on a layer that holds it, the nick cache back to 500 when off');
                    /* the runs of the ordered mode draw from one instance buffer per kind (_lmPxArena): the
                     * ordered round has its runs but at most 4 GL buffers and vertex arrays more than the plain one */
                    const okRuns = r.on[1].runs >= 20 && r.on[1].buf <= r.on[0].buf + 4 && r.on[1].vao <= r.on[0].vao + 4;
                    console.log((okRuns ? 'ok   ' : 'FAIL ') + fmName + ': ' + r.on[1].runs + ' ordered runs drawn from ' + r.on[1].buf + ' GL buffers and ' + r.on[1].vao +
                        ' vertex arrays (the plain round: ' + r.on[0].buf + ' and ' + r.on[0].vao + '; at most 4 more, not one per run)');
                    if (!okDraw || !okOff || !okOn || !okSk || !okRuns) pf2++;
                }
            }
            /* P7: the ordered mode */
            const ocases = [
                /* (with labels or rings the normal frame differs where a later body's soft edge meets an earlier
                 * label or ring: its depth hides them there, the ordered frame blends over them as Canvas2D) */
                { name: 'ordered = depth (opaque, no labels, no rings)', kind: 'depth', map: { transparentViruses: false, noNames: true, showMass: false, mbRingsP1: false, mbRingsP2: false } },
                { name: 'ordered runs = one run per cell (opaque, labels, rings)', kind: 'strict', labels: true, map: { transparentViruses: false } },
                { name: 'ordered runs = one run per cell (opaque, zoomed in)', kind: 'strict', labels: true, scale: 1.1, camX: 300, camY: -200 },
                { name: 'ordered runs = one run per cell (transparent cells, labels)', kind: 'strict', labels: true, map: { transparentCells: true }, settings: { cellsAlpha: 0.6 } },
                { name: 'ordered runs = one run per cell (transparent, zoomed in)', kind: 'strict', labels: true, scale: 1.1, camX: 300, camY: -200, map: { transparentCells: true, transparentViruses: true }, settings: { cellsAlpha: 0.5, virusAlpha: 0.4 } },
                { name: 'ordered runs = one run per cell (cell shadows, labels)', kind: 'strict', labels: true, map: { showCellShadows: true }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                { name: 'ordered: the canvas of a cell Cell.draw draws over the cells, in its place (later cells cover it)', kind: 'slot', labels: true, map: { transparentViruses: false } },
                { name: 'ordered: the replay grayscale filter over the cells = the cells in grey', kind: 'replay', labels: true },
                { name: 'ordered cell shadows = Canvas2D shadows', kind: 'shadow', map: { noNames: true, showMass: false, showCellShadows: true, mbRingsP1: false, mbRingsP2: false }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                /* jelly (the runs are ranges of the jelly index lists) */
                { name: 'ordered runs = one run per cell (jelly, transparent cells, labels)', kind: 'strict', jelly: true, labels: true, map: { transparentCells: true }, settings: { cellsAlpha: 0.6 } },
                { name: 'ordered runs = one run per cell (jelly, cell shadows, labels, zoomed in)', kind: 'strict', jelly: true, labels: true, scale: 1.1, camX: 300, camY: -200, map: { showCellShadows: true }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                { name: 'ordered: the replay grayscale filter over the cells = the cells in grey (jelly)', kind: 'replay', jelly: true, labels: true },
                { name: 'ordered cell shadows = Canvas2D shadows (jelly)', kind: 'shadow', jelly: true, map: { noNames: true, showMass: false, showCellShadows: true, mbRingsP1: false, mbRingsP2: false }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                /* cell contours: the shadows of the stroked rings, also inside them */
                { name: 'ordered cell shadows = Canvas2D shadows (cell contours)', kind: 'shadow', map: { noNames: true, showMass: false, showCellShadows: true, cellContours: true, mbRingsP1: false, mbRingsP2: false }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                /* a hard shadow of a fill: Chrome's GPU canvas rasters it with a one pixel ramp across the edge
                 * or, by where the fill lies on the canvas (Skia's choice, not reproduced), with the pixel
                 * square's coverage: up to 0.15 of the shadow alpha apart at a diagonal edge pixel. The soft
                 * disc takes their mean (half that from either), which the scene's 2 to 4 coincident copies
                 * (split pieces) add up where Chrome took the second: max 40 there; the 0.5 % limit as all */
                { name: 'ordered cell shadows = Canvas2D shadows (zoomed in, hard shadow)', kind: 'shadow', maxDiff: 40, scale: 1.1, camX: 300, camY: -200, map: { noNames: true, showMass: false, showCellShadows: true, mbRingsP1: false, mbRingsP2: false }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 0, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                { name: 'ordered cell shadows = Canvas2D shadows (cell contours, zoomed in, hard shadow)', kind: 'shadow', scale: 1.1, camX: 300, camY: -200, map: { noNames: true, showMass: false, showCellShadows: true, cellContours: true, mbRingsP1: false, mbRingsP2: false }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 0, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                { name: 'ordered cell shadows = Canvas2D shadows (jelly, cell contours)', kind: 'shadow', jelly: true, map: { noNames: true, showMass: false, showCellShadows: true, cellContours: true, mbRingsP1: false, mbRingsP2: false }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                { name: 'ordered runs = one run per cell (cell shadows, cell contours, labels)', kind: 'strict', labels: true, map: { showCellShadows: true, cellContours: true }, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } }
            ];
            for (const c of ocases) {
                if (ONLY && c.name.indexOf(ONLY) < 0) continue;
                const cfg = Object.assign({ scale: 0.35, dump: !!opt('--dump', null) }, c);
                const sc = await buildScene(J, 500, 777);
                const r = await evaluate('__glb.pixiOrdCompare(__glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ', ' + JSON.stringify(sc) + ')');
                if (r.pngGl) {
                    for (const k of ['pngGl', 'pngPixi']) fs.writeFileSync(path.join(opt('--dump'), 'pixiord' + ocases.indexOf(c) + '-' + (k === 'pngGl' ? 'ref' : 'ord') + '.png'), Buffer.from(r[k].split(',')[1], 'base64'));
                    delete r.pngGl; delete r.pngPixi;
                }
                if (r.why) { console.log('FAIL ' + c.name + ': ' + r.why); pf2++; continue; }
                if (r.slot) {
                    const okS = r.okB && r.lastRed && !r.hidRed && r.slots === 2 && r.ordFrames > 0 && r.pixiGlError === 0;
                    console.log('     ' + c.name + ': ' + r.slots + ' canvases (drawn ' + r.okB + ', GL error ' + r.pixiGlError + '), the last cell ' + JSON.stringify(r.pl) + ', the covered one ' + JSON.stringify(r.ph));
                    console.log((okS ? 'ok   ' : 'FAIL ') + c.name);
                    if (!okS) pf2++;
                    continue;
                }
                const lim = c.kind === 'shadow' ? 1920 * 1080 * 4 * 0.01 : 1920 * 1080 * 4 * 0.0005;
                console.log('     ' + c.name + ': runs ' + r.runsB + ' (reference ' + r.runsA + '), max diff ' + r.max + ', channels > 8: ' + r.over8 + ', lit pixels ' + r.litPixels);
                const okO = r.okA && r.okB && r.pixiGlError === 0 && r.litPixels > 0 && r.ordFrames > 0 &&
                    (c.kind === 'shadow' ? r.max <= (c.maxDiff || 24) && r.over8 < r.litPixels * 4 * 0.005 : r.max <= 8 || r.over8 < lim);
                console.log((okO ? 'ok   ' : 'FAIL ') + c.name + (c.kind === 'shadow' ? ' (outside the bodies: max channel diff <= ' + (c.maxDiff || 24) + ', under 0.5 % of the shadow channels differ by more than 8)' : ' (max channel diff <= 8, < 0.05% channels over 8)'));
                if (!okO) pf2++;
            }
            for (const ls of [
                { name: 'ordered live suffix: band, body, circular skin, MB ring, nick, mass, chat under later cell', scale: 1, band: true, skin: 'circle', ring: true, labels: true, nativeExpected: true },
                { name: 'ordered live suffix: transparent cell contour, shadow, MB ring and nick', scale: 1, contour: true, shadow: true, cellAlpha: 0.65, ring: true, labels: true, nativeExpected: true, settings: { cellShadowColor: 'rgba(0,0,0,0.5)', cellShadowBlur: 20, cellShadowOffsetX: 6, cellShadowOffsetY: 8 } },
                { name: 'ordered live suffix: dynamic jelly fill and MB ring (unskinned)', scale: 1, jelly: true, ring: true, nativeExpected: true },
                { name: 'ordered live suffix barrier: jelly and clipped non-circular skin fallback', scale: 1, jelly: true, skin: 'clipped', ring: true, nativeExpected: false }
            ]) {
                if (ONLY && ls.name.indexOf(ONLY) < 0) continue;
                const r = await evaluate('__glb.pixiLiveSuffixCompare(__glbNew, __glbDefaults, ' + JSON.stringify(ls) + ')');
                if (r.why) { console.log('FAIL ' + ls.name + ': ' + r.why); pf2++; continue; }
                const nativeStateOk = ls.nativeExpected
                    ? (r.nativeBodyMatch && !r.placeholderVisible && r.slotUploads === 0)
                    : (!r.nativeBodyMatch && r.placeholderVisible && r.slotUploads > 0);
                const pixOk = r.ok && !r.linkFail && r.pixiGlError === 0 && r.ink === 0 && r.n > 0 &&
                    Math.abs(r.inkRatio - 1) < 0.05 && r.blocksBad < Math.max(1, r.blocks * 0.02) &&
                    (!ls.labels ? r.bad32 < r.n * 0.05 : true);
                const okLs = nativeStateOk && pixOk;
                console.log('     ' + ls.name + ': ' + r.n + ' px, bad32 ' + r.bad32 + ', max ' + r.max + ', ink ' + r.inkRatio.toFixed(3) + 'x, blocksBad ' + r.blocksBad + ' / ' + r.blocks +
                    ', nativeBodyMatch ' + r.nativeBodyMatch + ', placeholderVisible ' + r.placeholderVisible + ', slotUploads ' + r.slotUploads + ', 2D ink ' + r.ink + (r.linkFail ? ', linkFail ' + r.linkFail : ''));
                console.log((okLs ? 'ok   ' : 'FAIL ') + ls.name);
                if (!okLs) pf2++;
            }
            for (const wc of [{ name: 'food', scale: 0.35, map: { showGrid: false } }, { name: 'food, zoomed in', scale: 1.2, camX: 200, camY: 100, map: { showGrid: false } }, { name: 'grid and food', scale: 0.35, grid: true }, { name: 'grid and food, zoomed out', scale: 0.12, grid: true }, { name: 'helper rings', scale: 0.35, rings: true, nofood: true, map: { showGrid: false } }, { name: 'helper rings and food', scale: 0.35, rings: true, map: { showGrid: false } }, { name: 'grid, helper rings and food', scale: 0.35, rings: true }, { name: 'grid, helper rings and food, canvas without multisampling', scale: 0.35, rings: true, map: { glAntialias: false } }, { name: 'grid, helper rings and food, through the render texture', scale: 0.35, rings: true, ringRtAt: 0 }]) {
                if (ONLY && wc.name.indexOf(ONLY) < 0) continue;
                const cfg = Object.assign({ dump: !!opt('--dump', null) }, wc);
                const r = await evaluate('__glb.pixiWorldCompare(__glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ')');
                if (r.pngGl) {
                    for (const k of ['pngGl', 'pngPixi']) fs.writeFileSync(path.join(opt('--dump'), 'pixiworld-' + wc.scale + '-' + k.slice(3).toLowerCase() + '.png'), Buffer.from(r[k].split(',')[1], 'base64'));
                    delete r.pngGl; delete r.pngPixi;
                }
                if (r.why) { console.log('FAIL ' + wc.name + ': ' + r.why); pf2++; continue; }
                console.log('     ' + wc.name + ': ' + r.n + ' px with alpha > 32, ' + r.bad + ' differ by more than 8 (' + (100 * r.bad / Math.max(1, r.n)).toFixed(3) + '%), max ' + r.max + ', drawn ' + JSON.stringify(r.okParts) + '; against Canvas2D (drawGrid / drawCachedFood): gridGl ' + r.gl2d.bad + ' / ' + r.gl2d.n + ', PixiJS ' + r.pixi2d.bad + ' / ' + r.pixi2d.n +
                    '; render texture frames ' + r.rtFrames + (r.msaa ? ' (multisampled canvas)' : ''));
                /* grid and food: straight on the canvas, multisampled or not; with enough helper rings (P.ringPx) on a multisampled
                 * canvas through the render texture (_lmPixiGridGroup) */
                const viaRT = r.msaa && !!wc.rings && r.ringViaRT;
                const okW = r.ok && r.glError === 0 && r.pixiGlError === 0 && r.n > 0 && r.bad < r.n * 0.01 && (r.rtFrames > 0) === viaRT;
                console.log((okW ? 'ok   ' : 'FAIL ') + wc.name + ': PixiJS grid + food = gridGl (alpha > 32: under 1 % of the pixels differ by more than 8), ' +
                    (viaRT ? 'through the render texture' : 'straight on the canvas'));
                if (!okW) pf2++;
            }
            /* P5 / P8: the Canvas2D drawing code on the PixiJS stand-in context against Canvas2D itself
             * (no GPU path draws these on WebGL: Canvas2D is the reference) */
            /* P8: the death cinematic's own drawing code (theme-presets.js), in the scene's source */
            const tp = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'settings', 'theme-presets.js'), 'utf8');
            const fnSrc = (name) => {
                const a = tp.indexOf('function ' + name + '(');
                if (a < 0) throw new Error(name + ' not found');
                let i = tp.indexOf('{', a), depth = 0;
                for (; i < tp.length; i++) { if (tp[i] === '{') depth++; else if (tp[i] === '}' && --depth === 0) break; }
                return tp.slice(a, i + 1);
            };
            const deathSrc = 'function (ctx, R, LM, kind) {\n' + fnSrc('_elCanDrawImageNode') + '\n' + 'var _particleBlobCache = {};\n' + fnSrc('_getParticleBlob') + '\n' + fnSrc('_drawExpandingLandDeathSnapshotCell') + '\n' +
                '(' + function (ctx, R, kind, snap, blob) {
                    /* screen space (CSS pixels): the overlay's transform, or the stand-in moved there */
                    if (kind === '2d') ctx.setTransform(1, 0, 0, 1, 0, 0);
                    else { ctx.restore(); ctx = R._lmPixiScreen(); }
                    var sk = window.__glbDeathSkin;
                    if (!sk) {
                        sk = window.__glbDeathSkin = document.createElement('canvas');
                        sk.width = sk.height = 256;
                        var x = sk.getContext('2d');
                        for (var i = 0; i < 8; i++) { x.fillStyle = i & 1 ? '#fd3' : '#d33'; x.beginPath(); x.moveTo(128, 128); x.arc(128, 128, 128, i * Math.PI / 4, (i + 1) * Math.PI / 4); x.fill(); }
                    }
                    var pieces = [{ color: '#33aaff', skinNode: sk, x: 700, y: 400, r: 140 }, { color: '#ff5533', skinNode: null, x: 1150, y: 560, r: 90 }, { color: '#55ee77', skinNode: sk, x: 900, y: 700, r: 60 }];
                    pieces.forEach(function (p, k) { snap(ctx, p, p.x, p.y, p.r, k === 1 ? 0.6 : 1); });
                    for (var q = 0; q < 24; q++) {
                        ctx.save();
                        ctx.globalAlpha = 0.4 + 0.6 * ((q * 7) % 10) / 10;
                        var pr = 6 + (q % 5) * 3, px = 600 + (q * 37) % 700, py = 300 + (q * 53) % 450;
                        ctx.drawImage(blob(q & 1 ? '#ffcc00' : '#66ddff'), px - pr, py - pr, pr * 2, pr * 2);
                        ctx.restore();
                    }
                    if (kind !== '2d') { ctx.restore(); ctx.save(); }
                }.toString() + ')(ctx, R, kind, _drawExpandingLandDeathSnapshotCell, _getParticleBlob);\n}';
            const FXS = [
                { name: 'map border and sector lines', scale: 0.12, camX: 1500, camY: 1000, layer: 1, scene: function (ctx, R) {
                    R.drawSectors(ctx, true, 5, 5, -7071, -7071, 7071, 7071, '#6a6a6a', 'rgba(0,0,0,0)', 6, true);
                    R.drawMapBorders(ctx, true, -7081, -7081, 7081, 7081, '#ff3030', 20);
                } },
                { name: 'spawn burst: rings, rays and the radial flash (drawSpawnEffect)', scale: 0.35, layer: 4, scene: function (ctx, R) {
                    var dn = Date.now;
                    Date.now = function () { return 1e12 + 150; };
                    R._spawnEffect = { active: true, startTime: 1e12, duration: 1200, x: 200, y: -100, color: '#33ccff', numRays: 12, el: false };
                    try { R.drawSpawnEffect(ctx); } finally { Date.now = dn; }
                } },
                { name: 'death cinematic: snapshot discs, skins cut to them, particles (screen space)', scale: 0.35, layer: 4, sceneSrc: deathSrc },
                { name: 'sector labels', text: true, scale: 0.12, layer: 1, scene: function (ctx, R) {
                    R.drawSectors(ctx, true, 5, 5, -7071, -7071, 7071, 7071, 'rgba(0,0,0,0)', '#e6e6e6', 6, true);
                } },
                { name: 'background picture over the map, Dying Light grade and fog (as drawCustomBackgrounds draws them)', scale: 0.12, layer: 0, scene: function (ctx) {
                    var pic = window.__glbBg, fog = window.__glbFog;
                    if (!pic) {
                        pic = window.__glbBg = document.createElement('canvas');
                        pic.width = pic.height = 1100;
                        var x = pic.getContext('2d'), g = x.createLinearGradient(0, 0, 1100, 1100);
                        g.addColorStop(0, '#203060'); g.addColorStop(1, '#a04020');
                        x.fillStyle = g; x.fillRect(0, 0, 1100, 1100);
                        x.fillStyle = '#ffffff';
                        for (var i = 0; i < 40; i++) x.fillRect(i * 27, (i * 53) % 1100, 12, 12);
                        fog = window.__glbFog = document.createElement('canvas');
                        fog.width = fog.height = 64;
                        var f = fog.getContext('2d');
                        f.fillStyle = 'rgba(200,220,255,0.5)'; f.fillRect(0, 0, 32, 32); f.fillRect(32, 32, 32, 32);
                    }
                    ctx.save();
                    ctx.globalAlpha = 0.8;
                    ctx.drawImage(pic, -7071, -7071, 14142, 14142);
                    ctx.globalAlpha = 0.25; ctx.fillStyle = '#ff8800'; ctx.fillRect(-7071, -7071, 14142, 14142);
                    var pat = ctx.createPattern(fog, 'repeat'), k = 9, ox = 170, oy = 70;
                    ctx.globalAlpha = 0.6; ctx.fillStyle = pat; ctx.translate(-7071 + ox, -7071 + oy); ctx.scale(k, k);
                    ctx.fillRect(-ox / k, -oy / k, 14142 / k, 14142 / k);
                    ctx.restore();
                } },
                { name: 'map border corner, zoomed in', scale: 0.6, camX: 6600, camY: 6700, layer: 1, scene: function (ctx, R) {
                    R.drawMapBorders(ctx, true, -7081, -7081, 7081, 7081, '#ff3030', 20);
                } },
                { name: 'virus ranges (one fill of every circle at alpha 0.1)', scale: 0.2, layer: 1, litMin: 8, scene: function (ctx, R) {
                    R.drawVirusesRange(ctx, [{ x: -1500, y: -500, size: 100 }, { x: -700, y: -300, size: 110 }, { x: 900, y: 600, size: 130 }, { x: 2600, y: -1600, size: 100 }]);
                } },
                { name: 'ghosts (fill with its glow, names along the arc)', scale: 0.35, layer: 3, scene: function (ctx, R, LM, kind) {
                    var G = [[-1100, -300, 320], [800, 350, 230], [100, -800, 160]];
                    ctx.beginPath();
                    G.forEach(function (g) { ctx.moveTo(g[0], g[1]); ctx.arc(g[0], g[1], g[2], 0, 2 * Math.PI, false); });
                    ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.3; ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 40; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
                    if (typeof ctx._lmGhostFill === 'function') ctx._lmGhostFill(); else ctx.fill();
                    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
                    ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#000000'; ctx.lineWidth = 4;
                    var arc = kind === 'pixi' ? function (c, s, x, y, r, a, st) { return R._lmPixiArcText(R.drawTextAlongArc, c, s, x, y, r, a, st); } : R.drawTextAlongArc.bind(R);
                    G.forEach(function (g) { ctx.font = '700 ' + ~~Math.max(g[2] * 0.3, 26) + 'px Ubuntu'; arc(ctx, 'Ghost', g[0], g[1], g[2] * Math.PI * 2 / 6, Math.PI * 0.8, true); });
                } },
                { name: 'over the cells, labels: ping, viewport', text: true, scale: 0.35, layer: 4, scene: function (ctx, R, LM) {
                    LM._lmPings = [{ x: 900, y: 500, time: Date.now(), color: '#ff00ff', label: 'Help!' }];
                    R.drawLmPings(ctx);
                    R.drawViewport(ctx, 'Viewport# 3', -2400, -1300, 2000, 1200, '#ffffff', 15);
                } },
                { name: 'over the cells: selected ring, split guide, gradient bubbles, particles, HUD arrow', scale: 0.35, layer: 4, scene: function (ctx, R, LM) {
                    R.drawRing(ctx, 0, 0, 400, 0.75, '#ffffff');
                    LM.cursorX = 1500; LM.cursorY = -600; R._lmSplitPred = false;
                    R.drawSplitVectorGuide(ctx, [{ x: -600, y: 300, size: 200, isInView: function () { return true; } }]);
                    R._lmDrawGradBubble(ctx, { x: -1500, y: -400, size: 240 }, 0.7, '#00e6ff', 0.75);
                    R._lmDrawGradBubble(ctx, { x: 1500, y: 700, size: 180 }, 2.5, '#ff4040', 0.35);
                    var b = window.__glbBlob;
                    if (!b) {
                        b = window.__glbBlob = document.createElement('canvas');
                        b.width = b.height = 64;
                        var bx = b.getContext('2d'), gr = bx.createRadialGradient(32, 32, 0, 32, 32, 32);
                        gr.addColorStop(0, 'rgba(255,200,0,1)'); gr.addColorStop(1, 'rgba(255,200,0,0)');
                        bx.fillStyle = gr; bx.fillRect(0, 0, 64, 64);
                    }
                    for (var i = 0; i < 12; i++) { ctx.save(); ctx.globalAlpha *= 0.3 + i * 0.05; ctx.drawImage(b, -2000 + i * 300 - 40, 1000 - 40, 80, 80); ctx.restore(); }
                    ctx.save(); ctx.lineCap = 'round'; ctx.globalAlpha = 0.6; ctx.strokeStyle = ctx.fillStyle = 'rgba(255, 214, 64, 1)'; ctx.lineWidth = 8;
                    ctx.beginPath(); ctx.moveTo(-300, -900); ctx.lineTo(300, -900); ctx.stroke();
                    ctx.beginPath(); ctx.moveTo(400, -900); ctx.lineTo(280, -970); ctx.lineTo(280, -830); ctx.closePath(); ctx.fill(); ctx.restore();
                } },
                { name: 'waves annulus shader (_lmGlslWaveAnnulus vs Canvas2D)', scale: 0.35, layer: 1, litMin: 8, scene: function (ctx, R, LM, kind) {
                    var t0 = 1700000000000;
                    LM.Waves = [
                        { x: -600, y: 200, time: t0 - 800, wavelength: 1000, color: '#00e6ff', moreAnimation: false },
                        { x: 900, y: -250, time: t0 - 2500, wavelength: 2000, color: '#ff8800', moreAnimation: true }
                    ];
                    var origNow = Date.now;
                    Date.now = function () { return t0; };
                    try { R.drawWaves(); } finally { Date.now = origNow; }
                    void kind;
                } },
                { name: 'battle royale danger + safe area (_lmGlslDangerRect vs Canvas2D)', scale: 0.2, layer: 1, litMin: 8, scene: function (ctx, R, LM, kind) {
                    LM.battleRoyale = { state: 1, x: -300, y: 150, radius: 1800, maxRadius: 7071, targetX: -200, targetY: 100, targetRadius: 1100 };
                    var brCtx = kind === 'pixi' ? R._lmPixiBattleCtx() : ctx;
                    R.drawBattleArea(brCtx);
                } },
                { name: 'overlapping translucent ghosts (_lmGhostFill union mask vs Canvas2D)', scale: 0.35, layer: 3, litMin: 8, scene: function (ctx) {
                    var G = [[-120, -40, 260], [120, 40, 260], [0, -140, 180]];
                    ctx.beginPath();
                    G.forEach(function (g) { ctx.moveTo(g[0], g[1]); ctx.arc(g[0], g[1], g[2], 0, 2 * Math.PI, false); });
                    ctx.fillStyle = '#ffffff'; ctx.globalAlpha = 0.3; ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 40; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
                    if (typeof ctx._lmGhostFill === 'function') ctx._lmGhostFill(); else ctx.fill();
                    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
                } },
                ...[0, 1, 15, 20, 25, 30, 35, 40, 50].flatMap(blur => [false, true].map(corner => ({
                    name: 'native border glow ' + blur + (corner ? ' corner' : ' edge'),
                    scale: corner ? 0.6 : 0.35, camX: corner ? 6600 : 7081, camY: corner ? 6700 : 0,
                    layer: 3, litMin: 8, route: true, fallback: blur > 40,
                    map: { borderGlow: true }, settings: { borderGlowSize: blur, borderGlowColor: '#00d0ff' },
                    scene: function (ctx, R, LM, kind) {
                        var c = kind === 'pixi' ? R._lmPixiBorderCtx(-7081,-7081,7081,7081,'#ff3030',20) || R.ctx : ctx;
                        R.drawMapBorders(c,true,-7081,-7081,7081,7081,'#ff3030',20);
                    }
                }))),
                ...[
                    {name:'thin low zoom edge',scale:.09,camX:7081,camY:0},
                    {name:'thin low zoom corner',scale:.09,camX:7081,camY:7081},
                    {name:'DPR2 translucent edge',scale:.35,dpr:2,camX:7081,camY:0,alpha:true},
                    {name:'DPR2 translucent corner',scale:.6,dpr:2,camX:6600,camY:6700,alpha:true},
                    {name:'circle edge',scale:.35,camX:7081,camY:0,circle:true},
                    {name:'circle full map',scale:.03,camX:0,camY:0,circle:true},
                    {name:'circle DPR2',scale:.5,dpr:2,camX:7081,camY:0,circle:true},
                    {name:'circle low zoom',scale:.08,camX:7081,camY:0,circle:true},
                    {name:'imported value fallback',scale:.35,camX:7081,camY:0,blur:50}
                ].map(q=>({
                    name:'native border glow stress '+q.name,scale:q.scale,dpr:q.dpr,camX:q.camX,camY:q.camY,
                    layer:1,litMin:8,route:true,fallback:q.blur>40,
                    map:{borderGlow:true},settings:{borderGlowSize:q.blur||40,borderGlowColor:q.alpha?'rgba(0,208,255,.55)':'#00d0ff'},
                    sceneSrc:'function(ctx,R,LM,kind){return ('+function(ctx,R,LM,kind,q){
                        LM.isLegendWorld=!!q.circle;
                        R.isLegendWorldMapDeformationVisible=function(){return false;};
                        var color=q.alpha?'rgba(255,48,48,.65)':'#ff3030';
                        var c=kind==='pixi'?R._lmPixiBorderCtx(-7081,-7081,7081,7081,color,20)||R.ctx:ctx;
                        R.drawMapBorders(c,true,-7081,-7081,7081,7081,color,20);
                    }.toString()+')(ctx,R,LM,kind,'+JSON.stringify(q)+');}'
                })),
                ...[0.35, 1, 2].map(scale => ({
                    name: 'native removed solid fades scale ' + scale, scale, layer: 3, litMin: 8, route: true,
                    map: {customSkins:false, vanillaSkins:false, ownVanillaSkin:false, showCellShadows:false, multiBoxShadow:false, cellContours:false, teammatesInd:false, oppColors:false},
                    scene: function(ctx,R,LM,kind) {
                        R.cellsColored = {};
                        var s = R.scale, rows = [[-45,-20,110,.75,'#ff3030'],[25,10,75,.5,'#00bbff'],[55,30,30,.25,'#ff3030']];
                        var cells = rows.map(function(d) { return {x:d[0]/s,y:d[1]/s,size:d[2]/s,targetSize:0,removed:true,nick:'',targetNick:'Enemy',color:d[4]}; });
                        var target = kind === 'pixi' ? R._lmPixiRemovedCtx(cells) : ctx;
                        if (!target) throw new Error('ordinary fades rejected');
                        for (var i=cells.length-1;i>=0;i--) {
                            var c=cells[i], alpha=rows[i][3];
                            target.globalAlpha=alpha;
                            if(kind==='pixi') {
                                if(!target._lmRemovedBody(c.x,c.y,c.size,c.color,false)) throw new Error('native body veto');
                            } else {
                                if(!R.cellsColored[c.color]) R.preDrawCellsColors(c.color);
                                target.drawImage(R.cellsColored[c.color],c.x-c.size,c.y-c.size,c.size*2,c.size*2);
                            }
                        }
                        target.globalAlpha=1;
                    }
                })),
                ...[
                    {name:'large raster body', scale:1, large:true, blur:-1},
                    {name:'large raster body zoom 0.5', scale:.5, large:true, blur:-1},
                    {name:'cached skin overlap', scale:1, skin:true, blur:-1},
                    {name:'cached skin and large body overlap', scale:.65, skin:true, large:true, blur:-1},
                    {name:'hard offset shadow', scale:1, blur:0},
                    {name:'soft offset shadow 5', scale:.5, blur:5},
                    {name:'soft offset shadow 15', scale:1, blur:15},
                    {name:'skin and shadow', scale:1, skin:true, blur:15},
                    {name:'default blur 20', scale:1, blur:20},
                    {name:'small partial-alpha disc blur 20', scale:1, blur:20, small:true, alpha:true},
                    {name:'contours overlapping', scale:1, blur:-1, contour:true, f4:true},
                    {name:'contours at zoom 0.1', scale:.1, blur:-1, contour:true, f4:true},
                    {name:'contours at zoom 2', scale:2, blur:-1, contour:true, f4:true},
                    {name:'small contours', scale:1, blur:-1, contour:true, small:true, alpha:true, f4:true},
                    {name:'contour and hard offset shadow', scale:1, blur:0, contour:true, f4:true},
                    {name:'contour and soft offset shadow', scale:1, blur:20, contour:true, f4:true},
                    {name:'contour and cached skin', scale:1, blur:-1, contour:true, skin:true, f4:true},
                    {name:'contour shadow and skin', scale:.5, blur:20, contour:true, skin:true, f4:true},
                    {name:'large contours', scale:1, blur:-1, contour:true, large:true, f4:true},
                    {name:'opponent bands', scale:1, blur:-1, band:true, f4:true},
                    {name:'opponent band and shadow', scale:.5, blur:20, band:true, f4:true},
                    {name:'opponent band shadow and skin', scale:1, blur:20, band:true, skin:true, f4:true},
                    {name:'opponent band large raster body', scale:1, blur:-1, band:true, large:true, f4:true},
                    {name:'own body color and skin', scale:1, blur:-1, own:true, skin:true, f4:true},
                    {name:'own large raster body', scale:1, blur:-1, own:true, large:true, f4:true},
                    {name:'normal teammate indicator', scale:1, blur:-1, mark:'normal', f5:true},
                    {name:'heart teammate indicator', scale:.65, blur:-1, mark:'heart', skin:true, f5:true},
                    {name:'smile teammate indicator', scale:1, blur:20, mark:'smile', skin:true, f5:true},
                    {name:'friend badge on skin', scale:1, blur:-1, skin:true, badge:true, f5:true},
                    {name:'badge, contour, shadow and teammate', scale:.5, blur:20, skin:true, badge:true, contour:true, mark:'normal', f5:true},
                    {name:'badge and large skinned body', scale:1, blur:-1, skin:true, badge:true, large:true, mark:'heart', f5:true},
                    {name:'raw wide image',scale:1,blur:-1,skin:true,raw:true,f7:true},
                    {name:'raw tall image',scale:.5,blur:-1,skin:true,raw:true,tall:true,f7:true},
                    {name:'raw image with marks and shadow',scale:1,blur:15,skin:true,raw:true,badge:true,mark:'smile',f7:true},
                    {name:'raw large body contour',scale:1,blur:-1,skin:true,raw:true,large:true,contour:true,f7:true},
                    {name:'raw small cell',scale:1,blur:-1,skin:true,raw:true,small:true,f7:true},
                    {name:'raw high DPI',scale:.5,dpr:2,blur:-1,skin:true,raw:true,f7:true},
                    {name:'raw changed raster version',scale:1,blur:-1,skin:true,raw:true,animate:true,f7:true},
                    {name:'video stretched landscape',scale:1,blur:-1,skin:true,video:true,f7:true},
                    {name:'video cover landscape',scale:1,blur:-1,skin:true,video:true,cover:true,f7:true},
                    {name:'video cover portrait',scale:.5,blur:-1,skin:true,video:true,cover:true,tall:true,f7:true},
                    {name:'video with contour and mark DPR2',scale:.5,dpr:2,blur:-1,skin:true,video:true,cover:true,contour:true,mark:'heart',f7:true},
                    {name:'video decoded frame refresh',scale:1,blur:-1,skin:true,video:true,cover:true,refresh:true,f7:true},
                    {name:'raw unversioned canvas update',scale:1,blur:-1,skin:true,raw:true,animate:true,unversioned:true,f7:true},
                    {name:'raw no MSAA',scale:1,blur:-1,skin:true,raw:true,aa:false,f7:true},
                    {name:'raw small no MSAA',scale:1,blur:-1,skin:true,raw:true,small:true,aa:false,f7:true},
                    {name:'raw loaded HTMLImageElement',scale:1,blur:-1,skin:true,raw:true,image:true,f7:true},
                    {name:'raw mask reuse as teammate sprite',scale:1,blur:-1,skin:true,raw:true,mark:'heart',switchToMark:true,f7:true},
                    {name:'skin alpha silhouette',scale:1,blur:-1,skin:true,own:true,glow:'#00e9ff',f9:true},
                    {name:'skin and badge glow',scale:1,blur:-1,skin:true,badge:true,own:true,glow:'rgba(250,20,180,.7)',f9:true},
                    {name:'skin glow and body shadow',scale:1,blur:15,skin:true,own:true,glow:'#ffff00',f9:true},
                    {name:'skin glow DPR2',scale:.5,dpr:2,blur:-1,skin:true,own:true,glow:'#22ff80',f9:true},
                    {name:'small fading skin glow',scale:1,blur:-1,skin:true,own:true,small:true,glow:'#ff2080',f9:true},
                    {name:'two overlapping glowing own fades',scale:1,blur:-1,skin:true,own:true,allOwn:true,glow:'#ff9020',f9:true},
                    {name:'no-skin own cell',scale:1,blur:-1,own:true,glow:'#aa33ff',f9:true},
                    {name:'raw clipped skin glow',scale:1,blur:-1,skin:true,raw:true,own:true,glow:'#ff2080',f9:true},
                    {name:'raw clipped tall glow DPR2',scale:.5,dpr:2,blur:-1,skin:true,raw:true,tall:true,own:true,glow:'#20eaff',f9:true},
                    {name:'video clipped stretch glow',scale:1,blur:-1,skin:true,video:true,own:true,glow:'#ff2080',f9:true},
                    {name:'video clipped cover glow',scale:.65,blur:-1,skin:true,video:true,cover:true,own:true,glow:'#20eaff',f9:true},
                    {name:'video glow decoded frame refresh',scale:.65,blur:-1,skin:true,video:true,cover:true,refresh:true,own:true,glow:'#20eaff',f9:true},
                    {name:'raw sparse silhouette no MSAA',scale:1,blur:-1,skin:true,raw:true,own:true,glow:'#f01fff',sparse:true,aa:false,f9:true},
                    {name:'offscreen skin casts visible glow',scale:1,blur:-1,skin:true,own:true,glow:'#ffffff',offscreen:true,f9:true},
                    {name:'masked glow sprite reused after glow disabled',scale:1,blur:-1,skin:true,raw:true,own:true,glow:'#ff2080',glowOffAfterFirst:true,f9:true},
                    ...[30,40,60,80,100].flatMap(blur=>[
                        {name:'body blur '+blur,scale:1,blur,f10:true},
                        {name:'tiny translucent body blur '+blur,scale:1,blur,small:true,alpha:true,f10:true,fallback:true},
                        {name:'contour blur '+blur,scale:1,blur,contour:true,f10:true},
                        {name:'large raster blur '+blur,scale:1,blur,large:true,f10:true}
                    ]),
                    {name:'wide shadow DPR2',scale:.5,dpr:2,blur:40,f10:true},
                    {name:'wide shadow minimum radius and low alpha',scale:1,blur:100,f10:true,minAlpha:true},
                    {name:'wide shadow opponent bands and skins',scale:1,blur:60,band:true,skin:true,f10:true},
                    {name:'large body blur 20',scale:1,blur:20,large:true,f10:true}
                ].map(q => ({
                    name:'native removed '+(q.f10?'F10 ':q.f9?'F9 ':q.f7?'F7 ':q.f5?'F5 ':q.f4?'F4 ':'F3 ')+q.name, scale:q.scale, dpr:q.dpr, videoFixture:q.video?(q.tall?'portrait':'landscape'):null, videoRefresh:!!q.refresh, imageFixture:!!q.image, layer:3, litMin:8, route:true,fallback:!!q.fallback,
                    map:{customSkins:!!q.skin,vanillaSkins:false,ownVanillaSkin:false,
                        glAntialias:q.aa!==false,showCellShadows:q.blur>=0,multiBoxShadow:!!q.glow,cellContours:!!q.contour,teammatesInd:!!q.mark,oppColors:!!q.band,oppRings:false,myCustomColor:!!q.own,FBTracking:!!q.badge,videoSkins:!!q.video,videoDestorted:!!q.cover},
                    settings:{indicators:q.mark||'normal',cellShadowColor:'rgba(15,35,90,0.65)',cellShadowBlur:Math.max(0,q.blur),cellShadowOffsetX:13,cellShadowOffsetY:-7},
                    sceneSrc: 'function(ctx,R,LM,kind,app,win){return (' + function(ctx,R,LM,kind,app,win,q) {
                        R.cellsColored={};
                        if(q.band||q.own)LM.play=true;
                        var oldProfiles=window.profiles;
                        if(q.glow){window.profiles=[{color:q.glow}];app.selectedProfile=0;LM.playerCellsMulti=[{}];}
                        R._testSceneFrame=(R._testSceneFrame||0)+1;
                        if(q.glowOffAfterFirst&&(kind!=='pixi'||R._testSceneFrame>1))LM.playerCellsMulti=[];
                        var hasSkin=q.skin&&(!q.switchToMark||kind==='pixi'&&R._testSceneFrame===1);
                        var s=R.scale, rows=[[-65,-25,q.large?230:q.small?12:95,.78,q.alpha?'#ff303080':'#ff3030'],[25,10,q.small?5:75,.5,'#00bbff'],[55,30,q.small?2:30,.25,'#f53070']];
                        if(q.offscreen)rows[0][0]=-R.canvasWidth/2-rows[0][2]-12;
                        var skin=q.animate?(R._testRawSkin||(R._testRawSkin=document.createElement('canvas'))):document.createElement('canvas');
                        skin.width=q.raw&&!q.tall?320:256;skin.height=q.raw&&q.tall?384:256;
                        skin._lmCircle=!q.raw;
                        var k=skin.getContext('2d');
                        if(!q.raw){k.beginPath();k.arc(128,128,128,0,Math.PI*2);k.clip();}
                        if(!q.sparse){k.fillStyle='rgba(240,190,20,.75)';k.fillRect(0,0,skin.width,skin.height);}
                        k.fillStyle='#1530f0';k.fillRect(0,0,128,96);
                        k.fillStyle='#30ff90';k.fillRect(140,90,70,130);
                        if(q.animate){R._testRawRevision=(R._testRawRevision||0)+1;if(!q.unversioned)skin._lmDrawn=R._testRawRevision;k.fillStyle=kind==='pixi'&&R._testRawRevision===1?'#a500d2':'#d2ff30';k.fillRect(65,40,120,100);}
                        if(q.minAlpha){rows.forEach(function(d){d[2]=30;d[3]=.1;});}
                        var cells=rows.map(function(d,i){return {x:d[0]/s,y:d[1]/s,size:d[2]/s,targetSize:q.f10?d[2]/s:0,removed:true,nick:'',
                            targetNick:q.skin||q.mark?'Enemy'+i:'',color:d[4],oppColor:q.band?'rgba(75,230,30,.8)':null,isPlayerCell:!!q.own&&(i===0||q.allOwn&&i===1),_deathSlowMo:!!q.own&&i===0,lmPaintNormalSkinKey:function(){return q.video?'fixture.webm':'static-skin';}};});
                        if(q.image)skin=win._testRawImage;
                        // The renderer factory keeps its page globals in a closure: pass a cached skin
                        // through the actual preflight's existing window.application object.
                        if(kind==='pixi'&&q.skin) app.getCachedSkin=function(){return q.video||!hasSkin?null:skin;};
                        function marker(w,h,col){
                            var c=document.createElement('canvas');c.width=w;c.height=h;
                            var g=c.getContext('2d');g.fillStyle=col;g.fillRect(2,2,w-4,h-4);
                            g.fillStyle='rgba(240,60,120,.7)';g.fillRect(w/4,h/4,w/2,h/2);return c;
                        }
                        var badge=q.badge?marker(128,128,'rgba(40,190,245,.8)'):null;
                        if(q.badge)cells.forEach(function(c){c.lmFbBadge=function(){return badge;};});
                        if(q.mark){
                            R.indicator=marker(90,50,'rgba(255,230,30,.8)');
                            R.heartIndicator=marker(50,50,'#df1530');
                            R.smileIndicator=marker(110,110,'#ffb733');
                            win.teammatenicks=cells.map(function(c){return c.targetNick;});
                            win._lmTeammateNickSet=new Set(win.teammatenicks);
                        }
                        var target=kind==='pixi'?R._lmPixiRemovedCtx(cells):ctx;
                        if(!target){if(!q.fallback)throw new Error('F3 rejected');target=R.ctx;kind='canvas';}
                        for(var i=cells.length-1;i>=0;i--){
                            var c=cells[i],fade=rows[i][3],col=c.isPlayerCell?'#01d9cc':c.color;
                            target.save();target.globalAlpha=fade*.6;
                            if(q.blur>=0){target.shadowColor='rgba(15,35,90,0.65)';target.shadowBlur=q.blur;target.shadowOffsetX=13;target.shadowOffsetY=-7;}
                            if(q.band){
                                var alpha=target.globalAlpha;target.globalAlpha*=.45;
                                if(kind==='pixi'){
                                    if(!target._lmRemovedBand(c.x,c.y,c.size+10,c.oppColor))throw new Error('F4 band veto');
                                }else {
                                    target.beginPath();target.arc(c.x,c.y,c.size+10,0,Math.PI*2);target.fillStyle=c.oppColor;target.fill();
                                }
                                target.globalAlpha=alpha;
                            }
                            if(q.contour){
                                if(kind==='pixi'){
                                    if(!target._lmRemovedContour(c.x,c.y,c.size,20,col))throw new Error('F4 contour veto');
                                }else {
                                    target.beginPath();target.arc(c.x,c.y,c.size,0,Math.PI*2);target.closePath();
                                    target.lineWidth=20;target.strokeStyle=col;target.stroke();
                                }
                            }else if(kind==='pixi'){
                                if(!target._lmRemovedBody(c.x,c.y,c.size,col,false,c))throw new Error('F3/F4 body veto');
                            } else {
                                if(!R.cellsColored[col])R.preDrawCellsColors(col);
                                target.drawImage(R.cellsColored[col],c.x-c.size,c.y-c.size,c.size*2,c.size*2);
                            }
                            target.shadowColor='transparent';target.shadowBlur=0;target.shadowOffsetX=target.shadowOffsetY=0;
                            if(q.glow&&c.isPlayerCell&&LM.playerCellsMulti.length){target.shadowColor=q.glow;target.shadowBlur=40;}
                            if(q.video){
                                var v=win.videoSkinPlayer['fixture.webm'];
                                target.globalAlpha=fade;
                                var ar=v.videoWidth/v.videoHeight,sx=q.cover?Math.max(1,ar):1,sy=q.cover?Math.max(1,1/ar):1;
                                if(kind==='pixi'){if(!target._lmRemovedVideoDraw(c,v,c.x,c.y,c.size,sx,sy))throw Error('video veto');}
                                else {
                                    target.save();target.beginPath();target.arc(c.x,c.y,c.size,0,Math.PI*2);target.clip();
                                    target.drawImage(v,c.x-c.size*sx,c.y-c.size*sy,2*c.size*sx,2*c.size*sy);target.restore();
                                }
                            }else if(hasSkin){
                                target.globalAlpha=fade*.7;
                                if(kind==='pixi'){
                                    if(!target._lmRemovedSkinDraw(c,skin,c.x,c.y,c.size))throw new Error('F3 skin veto');
                                }else {
                                    if(q.raw){target.save();target.beginPath();target.arc(c.x,c.y,c.size,0,Math.PI*2);target.clip();}
                                    target.drawImage(skin,c.x-c.size,c.y-c.size,c.size*2,c.size*2);
                                    if(q.raw)target.restore();
                                }
                                if(q.badge){
                                    var bx=c.x-c.size*.5,by=c.y-c.size;
                                    if(kind==='pixi'){
                                        if(!target._lmRemovedPictureDraw(c,badge,bx,by,c.size,c.size,'badge'))throw new Error('F5 badge veto');
                                    }else target.drawImage(badge,bx,by,c.size,c.size);
                                }
                            }
                            if(q.mark){target.globalAlpha=fade;R.drawTeammatesInd(target,c.x,c.y,c.size,c);}
                            target.restore();
                        }
                        if(kind==='pixi')target._lmRemovedDone();
                        if(q.glow)window.profiles=oldProfiles;
                    }.toString() + ')(ctx,R,LM,kind,app,win,'+JSON.stringify(q)+');}'
                })),
                ...[
                    {name:'circle',scale:1},
                    {name:'circle fractional zoom',scale:.5},
                    {name:'circle large zoom',scale:2},
                    {name:'circle glow',scale:1,glow:14},
                    {name:'circle glow small radius',scale:1,glow:14,small:true},
                    {name:'static jelly polygon',scale:.65,jelly:true},
                    {name:'static jelly polygon zoom 2',scale:2,jelly:true},
                    {name:'static spike stroke',scale:1,spikes:true},
                    {name:'static spike stroke zoom .5',scale:.5,spikes:true},
                    {name:'static jelly and spike stroke',scale:1,jelly:true,spikes:true},
                    {name:'jelly small radius',scale:1,jelly:true,r1:18,r2:14},
                    {name:'spike minimum zoom',scale:.12,spikes:true},
                    {name:'jelly minimum zoom',scale:.12,jelly:true},
                    {name:'jelly width 40',scale:1,jelly:true,width:40},
                    {name:'spike width 40',scale:1,spikes:true,width:40},
                    {name:'spike ratio .8',scale:1,spikes:true,ratio:.8},
                    {name:'spike ratio .03',scale:1,spikes:true,ratio:.03},
                    {name:'spike depth 60',scale:1,spikes:true,depth:60},
                    {name:'spike small radius',scale:1,spikes:true,r1:18,r2:14},
                    {name:'jelly high opacity',scale:1,jelly:true,opaque:true},
                    {name:'spike fractional camera',scale:.8,spikes:true,camX:.37,camY:-.42},
                    {name:'circle thin stroke',scale:.5,width:2},
                    {name:'circle with cell shadow',scale:1,shadow:true},
                    {name:'circle with inherited offset glow',scale:1,shadow:true,glow:14},
                    {name:'circle dynamic danger colours',scale:1,dynamic:true},
                    {name:'circle with mass label',scale:1,mass:true},
                    {name:'jelly and spikes with mass label',scale:.65,jelly:true,spikes:true,mass:true},
                    {name:'jelly and spikes DPR 2',scale:.5,jelly:true,spikes:true,dpr:2},
                    {name:'circle glow DPR 2',scale:.5,glow:14,dpr:2},
                    {name:'circle wide glow 30',scale:1,glow:30,f10:true},
                    {name:'circle wide glow 40',scale:1,glow:40,f10:true},
                    {name:'circle wide glow 40 and body blur 100',scale:1,glow:40,shadow:true,bodyBlur:100,f10:true},
                    {name:'circle large radius wide glow',scale:1,glow:40,r1:230,r2:180,f10:true},
                    {name:'circle wide glow DPR2',scale:.5,glow:40,dpr:2,f10:true},
                    {name:'spikes glow 14',scale:1,spikes:true,glow:14,f11:true},
                    {name:'spikes inherited offset shadow',scale:1,spikes:true,shadow:true,f11:true},
                    {name:'spikes override glow with body shadow',scale:1,spikes:true,shadow:true,glow:14,f11:true},
                    {name:'spikes wide glow 40',scale:1,spikes:true,glow:40,r1:75,r2:45,f11:true},
                    {name:'spikes glow DPR2',scale:.5,spikes:true,glow:14,dpr:2,f11:true},
                    {name:'spikes glow fractional camera',scale:.8,spikes:true,glow:14,camX:.37,camY:-.42,f11:true},
                    {name:'jelly fill and outline shadows',scale:1,jelly:true,shadow:true,r1:70,r2:50,f12:true},
                    {name:'jelly outline glow only',scale:1,jelly:true,glow:14,f12:true},
                    {name:'jelly and custom spikes shadow',scale:1,jelly:true,spikes:true,shadow:true,depth:10,ratio:.3,r1:70,r2:50,f12:true},
                    {name:'jelly fill shadow and override glow',scale:1,jelly:true,shadow:true,glow:14,r1:70,r2:50,f12:true},
                    {name:'jelly shadow DPR2',scale:.5,jelly:true,shadow:true,dpr:2,r1:70,r2:50,f12:true},
                    {name:'jelly shadow fractional camera',scale:.8,jelly:true,shadow:true,camX:.37,camY:-.42,r1:75,r2:55,f12:true},
                    {name:'jelly blur 40',scale:1,jelly:true,shadow:true,bodyBlur:40,width:2,r1:38,r2:34,f12:true},
                    {name:'jelly blur 0 hard offset',scale:1,jelly:true,shadow:true,bodyBlur:0,f12:true}
                ].map(q=>({
                    name:'native removed '+(q.f12?'F12 virus ':q.f11?'F11 virus ':q.f10?'F10 virus ':'F6 ')+q.name,scale:q.scale,dpr:q.dpr,camX:q.camX,camY:q.camY,layer:3,litMin:8,
                    map:{customSkins:false,vanillaSkins:false,ownVanillaSkin:false,jellyPhisycs:!!q.jelly,virusSpikes:!!q.spikes,
                        virusGlow:!!q.glow,showMass:!!q.mass,showCellShadows:!!q.shadow,oppColors:false,virColors:!!q.dynamic},
                    settings:{virusStrokeSize:q.width||11,virusColor:'#33ff33',virusStrokeColor:'#2ca52c',virusGlowColor:'rgba(30,220,90,.7)',virusGlowSize:q.glow||0,virusSpikesSize:q.depth||6,virusSpikesRatio:q.ratio||.46,virMassScale:3,cellShadowColor:'rgba(15,35,90,.65)',cellShadowBlur:q.bodyBlur??15,cellShadowOffsetX:13,cellShadowOffsetY:-7},
                    sceneSrc:'function(ctx,R,LM,kind,app,win){return ('+function(ctx,R,LM,kind,app,win,q){
                        var cells=[{x:-45,y:-25,size:q.r1|| (q.small?12:95),alpha:q.opaque?.02:.4},{x:25,y:10,size:q.r2||(q.small?5:75),alpha:q.opaque?.05:.6}];
                        cells.forEach(function(c){
                            c.removed=c.isVirus=true;c.targetSize=c.startSize=c.size;
                            c.virMassSize=26;
                            if(q.mass){
                                var cv=document.createElement('canvas');cv.width=90;cv.height=40;
                                var g=cv.getContext('2d');g.font='700 30px sans-serif';g.fillStyle='#fff';g.textAlign='center';g.fillText(String(~~(c.size*c.size/100)),45,31);
                                c.massCanvas={txtCanvas:cv};c.drawMass=function(){};
                            }
                            c.lmVirusSpikePath=function(p,x,y,r,w){
                                var count=Math.max(3,~~(r*(q.ratio||.46))||0),step=Math.PI*2/count;
                                for(var i=0,j=step/2;i<=Math.PI*2+step;j=(i+=step)+step/2){
                                    p.lineTo(~~(x+(r-w)*Math.sin(i)),~~(y+(r-w)*Math.cos(i)));
                                    p.lineTo(~~(x+r*Math.sin(j)),~~(y+r*Math.cos(j)));
                                }
                            };
                        });
                        if(q.dynamic){app.setVirusColor=function(){return '#c80000';};app.setVirusStrokeColor=function(){return '#ffdc00';};}
                        var t=kind==='pixi'?R._lmPixiRemovedCtx(cells):ctx;
                        if(!t)throw new Error('F6 rejected');
                        cells.slice().reverse().forEach(function(c){
                            t.save();t.globalAlpha=(1-c.alpha)*.6*.7;
                            if(q.shadow){t.shadowBlur=q.bodyBlur??15;t.shadowColor='rgba(15,35,90,.65)';t.shadowOffsetX=13;t.shadowOffsetY=-7;}
                            t.beginPath();
                            if(q.jelly){
                                for(var k=0;k<120;k++){
                                    var theta=k*Math.PI*2/120,d=c.size+(k%2?-3:3),x=c.x+d*Math.fround(Math.sin(theta)),y=c.y+d*Math.fround(Math.cos(theta));
                                    if(k)t.lineTo(x,y);else t.moveTo(x,y);
                                }
                                t.lineTo(c.x,c.y+c.size+3);
                            }else t.arc(c.x,c.y,c.size,0,Math.PI*2);
                            t.closePath();t.fillStyle=q.dynamic?app.setVirusColor(c.size):'#33ff33';t.strokeStyle=q.dynamic?app.setVirusStrokeColor(c.size):'#2ca52c';
                            if(kind==='pixi'){if(!t._lmRemovedVirusFill(c))throw new Error('F6 fill veto');}else t.fill();
                            t.globalAlpha=1-c.alpha;t.lineWidth=q.width||11;
                            if(q.glow){t.shadowBlur=q.glow;t.shadowColor='rgba(30,220,90,.7)';}
                            if(q.spikes){t.beginPath();c.lmVirusSpikePath(t,c.x,c.y,c.size-2,q.depth||6);}
                            if(kind==='pixi')t._lmRemovedVirusStroke(c);else t.stroke();
                            if(q.mass)t.drawImage(c.massCanvas.txtCanvas,c.x-45/R.scale,c.y-20/R.scale,90/R.scale,40/R.scale);
                            t.restore();
                        });
                        if(kind==='pixi')t._lmRemovedDone();
                    }.toString()+')(ctx,R,LM,kind,app,win,'+JSON.stringify(q)+');}'
                })),
                ...[
                    {name:'hat and smoke',fx:'Hat;Smoke'},
                    {name:'crown and mask',fx:'King;Mask',scale:.65},
                    {name:'priority within first group',fx:'King;Hat'},
                    {name:'first and last distinct effect',fx:'Hat;Smoke;Heart'},
                    {name:'hero opacity ramp up',fx:'Hat;Hero1',sec:12},
                    {name:'hero opacity ramp down',fx:'Hero1;Heart',sec:48},
                    {name:'hero zero opacity',fx:'Hero1',sec:0},
                    {name:'baby boss both masses',fx:'BabyBoss;Smoke'},
                    {name:'large splash and Santa hat',fx:'Splash;SantaHat',scale:.8},
                    {name:'gladiator hue 90',fx:'Gladiator;Hat',sec:15},
                    {name:'gladiator hue 180 DPR2',fx:'Gladiator;Heart',sec:30,dpr:2,scale:.5},
                    {name:'gladiator hue 270',fx:'Gladiator;Smoke',sec:45},
                    {name:'gladiator hue refresh',fx:'Gladiator;Hat',sec:23,refresh:true},
                    {name:'filtered sprite reused unfiltered',fx:'Gladiator;Hat',sec:30,unfilter:true},
                    {name:'unknown string draws only body',fx:'notAnEffect'},
                    {name:'commander red arrow and hat',fx:'RedArrow;Hat',arrow:true},
                    {name:'commander white arrow steady',fx:'WhiteArrow;Smoke',arrow:true,white:true},
                    {name:'gladiator saturated opaque no MSAA',fx:'Gladiator;Hat',sec:30,opaque:true,aa:false},
                    {name:'gladiator small fade',fx:'Gladiator;Hat',sec:43,small:true},
                    {name:'mutable special source refresh',fx:'Hat;Hero1',sec:23,mutable:true},
                    {name:'special hat and hero shadow',fx:'Hat;Hero1',sec:12,glow:'#00eaff'},
                    {name:'special crown and smoke shadow DPR2',fx:'King;Smoke',sec:48,glow:'rgba(250,20,100,.7)',scale:.5,dpr:2},
                    {name:'gladiator hue and shadow',fx:'Gladiator;Hat',sec:30,glow:'#ff2080'},
                    {name:'gladiator hue and shadow DPR2',fx:'Gladiator;Smoke',sec:15,glow:'#20eaff',scale:.5,dpr:2}
                ].map(q=>({
                    name:'native removed F8 '+q.name,scale:q.scale||1,dpr:q.dpr,layer:3,route:true,litMin:8,
                    map:{customSkins:true,vanillaSkins:false,ownVanillaSkin:false,glAntialias:q.aa!==false,multiBoxShadow:!!q.glow,
                        showCellShadows:false,cellContours:false,FBTracking:false,videoSkins:false,oppColors:false,teammatesInd:false},
                    sceneSrc:'function(ctx,R,LM,kind,app,win){return ('+function(ctx,R,LM,kind,app,win,q){
                        var old=window.SpecialEffectPlayers, old2=window.cimg2, old5=window.cimg5, oldProfiles=window.profiles, effects=Object.create(null);
                        window.SpecialEffectPlayers=effects;
                        try {
                            if(q.glow){window.profiles=[{color:q.glow}];app.selectedProfile=0;LM.playerCellsMulti=[{}];}
                            if(q.arrow){
                                var arrow=document.createElement('canvas');arrow.width=128;arrow.height=128;
                                arrow.complete=true;arrow.naturalWidth=128;arrow.naturalHeight=128;
                                var ac=arrow.getContext('2d');ac.fillStyle='rgba(245,30,30,.6)';ac.beginPath();ac.moveTo(64,5);ac.lineTo(120,100);ac.lineTo(10,100);ac.closePath();ac.fill();
                                window.cimg2=window.cimg5=arrow;win.testAnimatCells=!!q.white;
                            }
                            var frame=R._testSpecialFrame=(R._testSpecialFrame||0)+1;
                            R._frameSeconds=q.refresh&&kind==='pixi'&&frame===1?8:(q.sec==null?20:q.sec);
                            var raw=q.unfilter&&(kind!=='pixi'||frame>1)?'Hero;Hat':q.fx;
                            var cells=[{x:-45,y:-25,size:q.small?12:95,mass:2000,alpha:q.opaque?.02:.4},{x:25,y:10,size:q.small?8:75,mass:3500,alpha:q.opaque?.05:.6}];
                            var methods=window.__glbSpecialFactory(win,R,effects);
                            cells.forEach(function(c,i){
                                c.targetNick='Special'+i;c.nick='';c.removed=true;c.color=i?'#30baff':'#f03075';c.isPlayerCell=!!q.glow&&i===0;
                                c.startSize=c.targetSize=c.size;
                                c.lmPaintNormalSkinKey=function(){return null;};
                                c.drawSpecialSkin=methods.drawSpecialSkin;c.drawImageSpecialSkin=methods.drawImageSpecialSkin;c.lmDrawSpecialArrow=methods.lmDrawSpecialArrow;
                                effects[c.targetNick]=raw;
                                // Use the real dispatcher itself to discover the selected fixture images.
                                var stack=[],probe={globalAlpha:1,filter:'none',save:function(){stack.push([this.globalAlpha,this.filter]);},restore:function(){var a=stack.pop();this.globalAlpha=a[0];this.filter=a[1];}};
                                c.drawSpecialSkin(probe,c.size,function(name){
                                    if(!name||win[name]&&!q.mutable)return;
                                    var img=win[name]||document.createElement('canvas');img.width=144;img.height=108;
                                    var g=img.getContext('2d');g.fillStyle=q.mutable&&kind==='pixi'&&frame===1?'rgba(75,10,245,.75)':'rgba(245,120,25,.75)';g.fillRect(4,4,136,100);
                                    g.fillStyle='#1530f0';g.fillRect(0,0,70,42);g.fillStyle='#30ff90';g.fillRect(80,42,58,50);
                                    g.fillStyle='rgba(255,255,255,.4)';g.fillRect(20,25,100,24);
                                    win[name]=img;
                                });
                            });
                            R.cellsColored=R.cellsColored||{};app.getCachedSkin=function(){return null;};
                            var target=kind==='pixi'?R._lmPixiRemovedCtx(cells):ctx;
                            if(!target)throw Error('F8 rejected');
                            cells.slice().reverse().forEach(function(c){
                                target.save();target.globalAlpha=(1-c.alpha)*.6;
                                if(kind==='pixi'){if(!target._lmRemovedBody(c.x,c.y,c.size,c.color,false,c))throw Error('F8 body veto');}
                                else {if(!R.cellsColored[c.color])R.preDrawCellsColors(c.color);target.drawImage(R.cellsColored[c.color],c.x-c.size,c.y-c.size,c.size*2,c.size*2);}
                                target.globalAlpha=1-c.alpha;
                                if(q.glow&&c.isPlayerCell){target.shadowBlur=40;target.shadowColor=q.glow;}
                                c.drawSpecialSkin(target,c.size);
                                target.restore();
                            });
                            if(kind==='pixi')target._lmRemovedDone();
                        } finally {window.SpecialEffectPlayers=old;window.cimg2=old2;window.cimg5=old5;window.profiles=oldProfiles;}
                    }.toString()+')(ctx,R,LM,kind,app,win,'+JSON.stringify(q)+');}'
                })),
                { name: 'map border corner with glow (_lmGlslBorderShadow vs Canvas2D)', scale: 0.6, camX: 6600, camY: 6700, layer: 1, litMin: 8, map: { borderGlow: true }, scene: function (ctx, R, LM, kind) {
                    var bCtx = kind === 'pixi' ? R._lmPixiBorderCtx(-7081, -7081, 7081, 7081, '#ff3030', 20) : ctx;
                    R.drawMapBorders(bCtx, true, -7081, -7081, 7081, 7081, '#ff3030', 20);
                } }
            ];
            for (const fc of FXS) {
                if (ONLY && fc.name.indexOf(ONLY) < 0) continue;
                const cfg = Object.assign({ dump: !!opt('--dump', null) }, fc);
                delete cfg.scene;
                const r = await evaluate('__glb.pixiFxCompare(__glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ', ' + JSON.stringify(fc.sceneSrc || fc.scene.toString()) + ')');
                if (r.pngGl) {
                    for (const k of ['pngGl', 'pngPixi']) fs.writeFileSync(path.join(opt('--dump'), 'pixifx' + FXS.indexOf(fc) + '-' + (k === 'pngGl' ? '2d' : 'pixi') + '.png'), Buffer.from(r[k].split(',')[1], 'base64'));
                    delete r.pngGl; delete r.pngPixi;
                }
                if (r.why) { console.log('FAIL ' + fc.name + ': ' + r.why); pf2++; continue; }
                console.log('     ' + fc.name + ': ' + r.n + ' px with alpha > ' + (fc.litMin || 32) + ', ' + r.bad8 + ' differ by more than 8 (' + (100 * r.bad8 / Math.max(1, r.n)).toFixed(2) + '%), ' + r.bad32 + ' by more than 32 (' +
                    (100 * r.bad32 / Math.max(1, r.n)).toFixed(2) + '%), mean ' + r.mean.toFixed(2) + ', max ' + r.max + ', ink ' + r.inkRatio.toFixed(3) + 'x, 4x4 blocks differing by more than 24: ' + r.blocksBad + ' / ' + r.blocks + '; not drawn by the stand-in: ' + r.miss + (r.missWhy ? ' (' + r.missWhy + ')' : '') + '; 2D calls on #canvas: ' + r.ink + (r.linkFail ? '; linkFail: ' + r.linkFail : ''));
                /* shapes: Canvas2D's own antialiasing is the reference (edges may differ by a fraction of a
                 * pixel's coverage); labels: atlas rasters resampled as in the WebGL label pass */
                const okF = r.ok && !r.linkFail && r.pixiGlError === 0 && r.n > 0 && r.miss === 0 && (fc.fallback ? r.ink > 0 : r.ink === 0) &&
                    (fc.text ? Math.abs(r.inkRatio - 1) < 0.08 && r.blocksBad < r.blocks * 0.02 : r.bad32 < r.n * 0.05 && Math.abs(r.inkRatio - 1) < 0.05);
                console.log((okF ? 'ok   ' : 'FAIL ') + fc.name + ': PixiJS stand-in = Canvas2D (' + (fc.text ? 'labels: ink within 8 %, under 2 % of the 4x4 blocks differ by more than 24' :
                    'alpha > ' + (fc.litMin || 32) + ': under 5 % of the pixels differ by more than 32, ink within 5 %') + '), nothing left out, ' + (fc.fallback ? 'original Canvas fallback' : 'no 2D call'));
                if (!okF) pf2++;
            }
            /* P6: the Expanding Land land on gridGl and on the PixiJS land meshes */
            /* (no MSAA on either: gridGl has none, PixiJS's one context follows the Anti-aliasing setting) */
            for (const lc of [{ name: 'Expanding Land land: deformed grid, sectors, border', scale: 0.08 }, { name: 'Expanding Land land, zoomed in', scale: 0.45, camX: 3000, camY: 500 },
                { name: 'Expanding Land land and debris', scale: 0.15, debris: true }].map((c) => Object.assign(c, { map: { glAntialias: false } })).concat(
                /* a multisampled canvas: the land's triangles through the render texture (_lmPixiGridGroup) */
                [{ name: 'Expanding Land land and debris, multisampled canvas', scale: 0.15, debris: true, map: { glAntialias: true } }])) {
                if (ONLY && lc.name.indexOf(ONLY) < 0) continue;
                const cfg = Object.assign({ dump: !!opt('--dump', null) }, lc);
                const r = await evaluate('__glb.pixiLandCompare(__glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ')');
                if (r.pngGl) {
                    for (const k of ['pngGl', 'pngPixi']) fs.writeFileSync(path.join(opt('--dump'), 'pixiland-' + lc.scale + '-' + k.slice(3).toLowerCase() + '.png'), Buffer.from(r[k].split(',')[1], 'base64'));
                    delete r.pngGl; delete r.pngPixi;
                }
                if (r.why) { console.log('FAIL ' + lc.name + ': ' + r.why); pf2++; continue; }
                console.log('     ' + lc.name + ': ' + r.n + ' px with alpha > 32, ' + r.bad + ' differ by more than 8 (' + (100 * r.bad / Math.max(1, r.n)).toFixed(3) + '%), max ' + r.max + ', drawn ' + JSON.stringify(r.okParts) + ', PixiJS meshes ' + JSON.stringify(r.meshes) +
                    ', render texture frames ' + r.rtFrames + (r.msaa ? ' (multisampled canvas)' : ''));
                const okL = r.ok && r.glError === 0 && r.pixiGlError === 0 && r.n > 0 && r.bad < r.n * 0.01 && (r.rtFrames > 0) === r.msaa;
                console.log((okL ? 'ok   ' : 'FAIL ') + lc.name + ': PixiJS land = gridGl (alpha > 32: under 1 % of the pixels differ by more than 8)');
                if (!okL) pf2++;
            }
            if (!ONLY || 'labels where Canvas2D has them'.indexOf(ONLY) >= 0) pf2 += await pixiLabels();
            if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); pf2++; }
            console.log(pf2 ? pf2 + ' check(s) failed (--pixi)' : 'glbatch ok (--pixi)');
            return done(pf2 ? 1 : 0);
        }

        /* ---- the Dying Light virus picture: WebGL against Canvas2D (--dlvirus: only this) ---- */
        const dlFactory = NEW.factory.replace(/return R;\n\}$/, 'R.__dl = { sync: lmDlSync, draw: lmDlVirusDraw }; return R;\n}');
        let dlFailed = 0;
        if (dlFactory !== NEW.factory) {
            await evaluate('window.__glbNewDl = ' + JSON.stringify(dlFactory) + '; true');
            for (const jelly of [false, true]) {
                for (const tr of [false, true]) {
                    const cfg = { scale: 1, jelly: jelly, map: { virColors: false, virusGlow: false, showMass: false, transparentViruses: tr }, settings: { virusAlpha: 0.4 } };
                    const nm = 'Dying Light virus picture, jelly ' + (jelly ? 'on' : 'off') + (tr ? ', transparent viruses 0.4' : '');
                    if (opt('--dump', null)) cfg.dump = true;
                    const v = await evaluate('__glb.dlVirus(__glbNewDl, __glbDefaults, ' + JSON.stringify(cfg) + ')');
                    if (v.pngGl) { for (const k of ['pngGl', 'pngRef']) { fs.writeFileSync(path.join(opt('--dump'), 'dlvirus-' + (jelly ? 'j' : 'n') + (tr ? 't' : 'o') + '-' + k.slice(3).toLowerCase() + '.png'), Buffer.from(v[k].split(',')[1], 'base64')); delete v[k]; } }
                    console.log('     ' + nm + ': ' + v.n + ' px inside, pictured ' + v.pictured + ' (WebGL ' + v.glPictured + '), differing > 8: ' + v.over8 + ', mean ' + v.mean.toFixed(2) + ', max ' + v.max.toFixed(0));
                    const okv = v.ok && v.glError === 0 && v.pictured > v.n * 0.5 && v.over8 <= v.n * 0.01 && v.mean <= 1.5;
                    if (!okv) dlFailed++;
                    console.log((okv ? 'ok   ' : 'FAIL ') + nm + ': WebGL draws it as Canvas2D (inside the body, over 1 % differing by more than 8 fails)');
                }
            }
            const off = await evaluate('__glb.dlVirus(__glbNewDl, __glbDefaults, ' + JSON.stringify({ scale: 1, jelly: false, off: true, map: { virColors: false, virusGlow: false, showMass: false } }) + ')');
            const okOff = off.ok && off.glError === 0 && off.pictured === 0 && off.glPictured === 0 && off.over8 === 0;
            if (!okOff) dlFailed++;
            console.log((okOff ? 'ok   ' : 'FAIL ') + 'Dying Light off: the virus body is its colour only in both (' + off.glPictured + ' px pictured on WebGL)');
        } else {
            /* the factory's end changed: the virus picture checks would silently not run */
            dlFailed++;
            console.log('FAIL Dying Light virus picture: lmDlSync / lmDlVirusDraw could not be exposed from the renderer factory');
        }
        if (DLVIRUS) {
            if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); dlFailed++; }
            console.log(dlFailed ? dlFailed + ' check(s) failed' : 'glbatch ok (--dlvirus)');
            return done(dlFailed ? 1 : 0);
        }
        /* ---- nick and mass: the GPU text pass where Cell.draw's Canvas2D puts them (--labels: only this) ---- */
        let labelFailed = 0;
        if (!FX) {
            const c2d = cellLabels(_lmReadSource('ogario/ogario.v4.js'));
            if (!c2d) {
                labelFailed++;
                console.log('FAIL label alignment: irenderfromagario or a cell label method could not be cut out of the source');
            } else {
                labelFailed += await labelChecks(c2d, false);
            }
            if (LABELS) {
                if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); labelFailed++; }
                console.log(labelFailed ? labelFailed + ' check(s) failed' : 'glbatch ok (--labels)');
                return done(labelFailed ? 1 : 0);
            }
        }
        const sceneCache = new Map();
        const scene = async (n, seed) => {
            const k = n + ':' + seed;
            if (!sceneCache.has(k)) sceneCache.set(k, await buildScene(J, n, seed));
            return sceneCache.get(k);
        };
        let failed = dlFailed + labelFailed;
        const check = (name, ok) => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) failed++; };

        /* ---- visual comparison ---- */
        const cases = [
            { name: 'jelly on, labels on', jelly: true },
            { name: 'jelly off, labels on', jelly: false },
            { name: 'jelly on, labels off', jelly: true, map: { noNames: true, showMass: false } },
            { name: 'jelly off, labels off', jelly: false, map: { noNames: true, showMass: false } },
            { name: 'jelly on, transparent cells/skins/viruses, text alpha', jelly: true,
                map: { transparentCells: true, transparentSkins: true, transparentViruses: true },
                settings: { cellsAlpha: 0.6, skinsAlpha: 0.5, virusAlpha: 0.4, textAlpha: 0.7 } },
            { name: 'jelly on, zoomed in (large labels), short mass, no strokes', jelly: true, scale: 1.1, camX: 300, camY: -200,
                map: { shortMass: true, namesStroke: false, massStroke: false } },
            { name: 'jelly on, hide own name/mass, hide teammates names', jelly: true, map: { hideMyName: true, hideMyMass: true, hideTeammatesNames: true } },
            { name: 'jelly on, labels on, after WebGL context loss and restore', jelly: true, restore: true },
            { name: 'jelly off, labels on, after WebGL context loss and restore', jelly: false, restore: true }
        ];
        const stats = [];
        for (const c of FX ? [] : cases) {
            const cfg = Object.assign({ scale: 0.35, dump: !!opt('--dump', null) }, c);
            const sc = await scene(500, 777);
            const r = await evaluate('__glb.compare(__glbOld, __glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ', ' + JSON.stringify(sc) + ')');
            if (r.pngOld) {
                for (const k of ['pngOld', 'pngNew']) {
                    fs.writeFileSync(path.join(opt('--dump'), 'case' + cases.indexOf(c) + '-' + k.slice(3).toLowerCase() + '.png'), Buffer.from(r[k].split(',')[1], 'base64'));
                    delete r[k];
                }
            }
            stats.push(Object.assign({ case: c.name }, r));
            const pct = (100 * r.differing / (1920 * 1080 * 4)).toFixed(3);
            console.log('     ' + c.name + ': max diff ' + r.max + ', mean ' + r.mean.toFixed(5) + ', channels differing ' + r.differing + ' (' + pct + '%), >8: ' + r.over8 + ', lit pixels ' + r.litPixels + ', ' + (c.jelly ? 'jelly skin border outside the body' : 'circle cell edge band') + ' left out ' + (r.maskPx || 0) + ' px');
            check(c.name + ': both draw on WebGL, no GL error', r.okOld && r.okNew && r.glError === 0);
            /* identical geometry and textures: only rounding of the sub-texel weights may differ */
            check(c.name + ': same picture as the reference (max channel diff <= 8, < 0.05% channels over 8)', r.max <= 8 || r.over8 < 1920 * 1080 * 4 * 0.0005);
            check(c.name + ': the scene is not empty', r.litPixels > 1920 * 1080 * 0.05);
        }
        /* teammate indicator and chat bubble in the GL text pass (working copy only) */
        if (NEW.factory.indexOf('_lmGlMarks(cell, which)') >= 0) {
            const mm = NEW.factory.indexOf('_lmGlMerge(cell)') >= 0;
            for (const mc of [{ scale: 1, jelly: true }, { scale: 0.6, jelly: false }, { scale: 1.3, jelly: true, dpr: 2 }, { scale: 1, jelly: true, textAlpha: 0.6 }, { scale: 1, jelly: true, restore: true }, { scale: 0.6, jelly: true, noAtlas: true, textAlpha: 0.8 }]
                .concat(mm ? [{ scale: 1, jelly: true, merge: true }, { scale: 0.6, jelly: false, merge: true, textAlpha: 0.7 }, { scale: 1.3, jelly: true, dpr: 2, merge: true }, { scale: 1, jelly: true, merge: true, restore: true, noAtlas: true }] : [])) {
                const mr = await evaluate('__glb.marksGpu(__glbNew, __glbDefaults, ' + JSON.stringify(mc) + ')');
                const nm = 'GL marks ' + JSON.stringify(mc);
                console.log('     ' + nm + ': shown px ' + mr.shown + ' (max diff to Canvas2D ' + mr.shownMax + ', mean ' + mr.shownMean.toFixed(3) + ', >4: ' + mr.over4 + '), covered px ' + mr.covered +
                    ' (changed ' + mr.coveredDiff + '), changed outside the marks ' + mr.outside);
                check(nm + ': drawn on the GL layer, no GL error', mr.ok && mr.marked && mr.glError === 0 && mr.shown > 1000);
                check(nm + ': the later cell covers them (no pixel changed there), nothing else changed', mr.covered > 100 && mr.coveredDiff === 0 && mr.outside === 0);
                check(nm + ': the same pixels as Canvas2D drawing them (max channel diff <= 4)', mr.over4 === 0);
            }
        }
        /* the selected-cell ring drawn by the GL scene (working copy only) */
        if (NEW.factory.indexOf('drawWebGLSelectedRing()') >= 0) {
            for (const rc of [{ scale: 1, jelly: true }, { scale: 0.45, jelly: false }, { scale: 1.6, jelly: true, dpr: 2 }, { scale: 1, jelly: true, size: 16 }, { scale: 1, jelly: true, restore: true }]) {
                const rr = await evaluate('__glb.ringGpu(__glbNew, __glbDefaults, ' + JSON.stringify(rc) + ')');
                const nm = 'GL selected ring ' + JSON.stringify(rc);
                console.log('     ' + nm + ': ring px ' + rr.band + ' (max diff to Canvas2D ' + rr.bandMax + ', >2: ' + rr.bandOver2 + '), edge px ' + rr.edge + ' (max ' + rr.edgeMax + ', mean ' + rr.edgeMean.toFixed(2) + '), changed elsewhere ' + rr.outside);
                check(nm + ': drawn, no GL error', rr.ok && rr.drawn && rr.glError === 0 && rr.band > 200);
                check(nm + ': the same pixels as Canvas2D drawRing inside the ring (max channel diff <= 2), nothing else changed', rr.bandOver2 === 0 && rr.outside === 0);
                check(nm + ': antialiased edges as Canvas2D (max channel diff <= 48, mean <= 10)', rr.edgeMax <= 48 && rr.edgeMean <= 10);
            }
        }
        /* FB badge, special effect and multibox ring in the GL text pass (working copy only) */
        if (NEW.factory.indexOf('_lmGlRingOne(cell)') >= 0) {
            for (const fc of [{ scale: 0.8, jelly: true }, { scale: 0.6, jelly: false }, { scale: 0.6, jelly: true, dpr: 2 }, { scale: 0.8, jelly: true, skinAlpha: 0.6 }, { scale: 0.8, jelly: true, restore: true }]) {
                const fr = await evaluate('__glb.fgGpu(__glbNew, __glbDefaults, ' + JSON.stringify(fc) + ')');
                const nm = 'GL badge + effect ' + JSON.stringify(fc);
                console.log('     ' + nm + ': shown px ' + fr.shown + ' (max diff to Canvas2D ' + fr.shownMax + ', mean ' + fr.shownMean.toFixed(3) + ', >4: ' + fr.over4 + '), covered px ' + fr.covered +
                    ' (changed ' + fr.coveredDiff + '), ring px ' + fr.ringPx + ' (changed ' + fr.ringDiff + '), changed outside them ' + fr.outside);
                check(nm + ': drawn on the GL layer, no GL error', fr.ok && fr.done && fr.ring && fr.glError === 0 && fr.shown > 1000);
                check(nm + ': the later cell covers them, the ring lies over them (no pixel changed there), nothing else changed', fr.covered > 100 && fr.coveredDiff === 0 && fr.ringPx > 50 && fr.ringDiff === 0 && fr.outside === 0);
                check(nm + ': the same pixels as Canvas2D drawing them (max channel diff <= 4)', fr.over4 === 0);
            }
        }
        /* cell contours drawn by the GL batch (working copy only) */
        if (NEW.factory.indexOf('u_cell_contour') >= 0) {
            for (const cc of [{ scale: 1, jelly: true }, { scale: 1, jelly: false }, { scale: 0.55, jelly: true, dpr: 2 }, { scale: 1.4, jelly: false, dpr: 2 },
                { scale: 1, jelly: true, alpha: 0.6 }, { scale: 0.8, jelly: false, alpha: 0.5 }, { scale: 1, jelly: true, labels: true }, { scale: 1, jelly: false, labels: true },
                { scale: 1, jelly: true, fill: true }, { scale: 0.55, jelly: true, fill: true, dpr: 2 }, { scale: 1, jelly: true, fill: true, alpha: 0.6 },
                /* contours off, jelly off: the circle shader's edge (body and skin) over one pixel as Canvas2D's */
                { scale: 1, jelly: false, fill: true }, { scale: 2.2, jelly: false, fill: true }, { scale: 0.55, jelly: false, fill: true, dpr: 2 }]) {
                const cr = await evaluate('__glb.contoursGpu(__glbNew, __glbDefaults, ' + JSON.stringify(cc) + ')');
                const nm = 'GL contours ' + JSON.stringify(cc);
                if (cc.labels) {
                    console.log('     ' + nm + ': nick pixels of the earlier cell seen through the later one ' + cr.labelPx);
                    check(nm + ': drawn, no GL error, the nick of the earlier cell shows through the empty inside of the later one', cr.ok && cr.glError === 0 && cr.labelPx > 100);
                    continue;
                }
                const a = cc.alpha || 1, want = [51, 136, 255].map((v) => Math.round(v * a)).concat([Math.round(255 * a)]);
                console.log('     ' + nm + ': px ' + cr.strict + ' (max diff to Canvas2D ' + cr.strictMax + ', >2: ' + cr.over2 + '), skin px ' + cr.skin + ' (mean ' + cr.skinMean.toFixed(2) + ', >24: ' + cr.skinOver24 +
                    '), edge px ' + cr.edge + ' (max ' + cr.edgeMax + ', mean ' + cr.edgeMean.toFixed(2) + '), skin border rim px left out ' + cr.rim + ', ring seen through ' + cr.hollow);
                check(nm + ': drawn, no GL error', cr.ok && cr.glError === 0 && cr.strict > 100000);
                check(nm + ': the same pixels as Canvas2D (rings, empty insides, cells seen through; max channel diff <= 2)', cr.over2 === 0);
                check(nm + ': skins over the rings as Canvas2D (mean diff <= 3, < 1% over 24)', cr.skinMean <= 3 && cr.skinOver24 < cr.skin * 0.01);
                check(nm + ': antialiased edges as Canvas2D (mean diff <= 16)', cr.edgeMean <= 16);
                if (cc.fill) continue;
                check(nm + ': the earlier cell shows through the empty inside of the later one', cr.hollow.split(',').every((v, k) => Math.abs(+v - want[k]) <= 2));
            }
        }
        /* --fx: only the marks / timer / ring / contour checks above (a few seconds) */
        if (FX) {
            if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); failed++; }
            if (failed) { console.log(failed + ' check(s) failed'); return done(1); }
            console.log('glbatch ok (--fx: GL marks, FB badge / effects, merge timer, selected ring and cell contours only)');
            return done(0);
        }
        /* the labels are really drawn: labels on and off give different pictures */
        check('labels are drawn (labels on and off differ)', stats[0].hashNew !== stats[2].hashNew && stats[1].hashNew !== stats[3].hashNew);
        const au = await evaluate('__glb.atlasUploads(__glbNew, __glbDefaults)');
        console.log('     label atlas: ' + au.inAtlas + '/' + au.labels + ' labels in the atlas, texels differing from their own texture ' + au.differing + ' (max ' + au.max + '), canvas reads by texSubImage3D ' + au.canvasReads + (au.stagedOwn != null ? '; half of them made in the text pass (staged), a staged label without a slot in its own texture: ' + au.stagedOwn : ''));
        check('label atlas: every label in the atlas, the same texels as its own texture, no GL error', au.inAtlas === au.labels && au.differing === 0 && au.glError === 0);
        const capOld = await evaluate('__glb.atlasCapacity(__glbNew, __glbDefaults, 16)');
        const cap = await evaluate('__glb.atlasCapacity(__glbNew, __glbDefaults, 0)');
        if (cap) {
            console.log('     dense labels: ' + cap.labels + ' labels, ' + cap.own + ' with their own texture, ' + cap.pages + ' pages used (' + cap.layers + ' allocated, limit ' + cap.maxPages + '), ' + (cap.texels / 2097152).toFixed(1) + ' pages of label texels' +
                (capOld ? '; held to 16 pages: ' + capOld.own + ' with their own texture' : ''));
            check('label atlas: a dense world\'s labels all get a slot (more than 16 pages, within the memory budget), no GL error',
                cap.own === 0 && cap.pages > 16 && cap.layers <= cap.maxPages && cap.glError === 0);
        }
        if (au.adoptFallback !== undefined) {
            console.log('     full atlas: a new label kept its own texture ' + au.adoptFallback + ', moved into the atlas once slots were freed ' + au.adopted + ', texels differing ' + au.adoptDiffering);
            check('label atlas full: the label keeps its own texture, then goes into a freed slot with the same texels', au.adoptFallback && au.adopted && au.adoptDiffering === 0 && au.glError === 0);
        }
        check('label atlas: no texSubImage3D from a canvas (a GPU wait per label)', au.canvasReads === 0);
        /* the label atlas in banks against the version before them (one texture array): the
         * same frame to the bit, labels in the same place, spread over several banks */
        let bankRef = null;
        try { bankRef = labelsAsNow(rendererFactory(execFileSync('git', ['-C', root, 'show', opt('--atlas-ref', '2c6f70ad') + ':ogario/ogario.v4.js'], { encoding: 'utf8', maxBuffer: 64 * 1048576 })), NEW); } catch (e) { }
        if (bankRef) {
            await evaluate('window.__glbBankRef = ' + JSON.stringify(bankRef.factory) + '; true');
            const ao = await evaluate('__glb.atlasOracle(__glbBankRef, __glbNew, __glbDefaults, ' + JSON.stringify({ scale: 0.35, jelly: true }) + ', ' + JSON.stringify(await scene(500, 777)) + ')');
            console.log('     atlas banks: ' + ao.labels + ' nicks + ' + ao.mass + ' mass texts on pages ' + ao.pages + ' in ' + ao.banks + ' banks (' + ao.bankCount + ' banks, ' + ao.layers + ' pages made); same place as before ' +
                ao.pagesSame + '/' + ao.labels + ' + ' + ao.massSame + '/' + ao.mass + '; frame differs in ' + ao.differing + ' channels (max ' + ao.max + '), jelly skin border outside the body left out ' + ao.maskPx + ' px');
            check('label atlas in banks: the same frame to the bit as one texture array, labels in the same places, over 4+ banks, no GL error',
                ao.prefilled && ao.okOld && ao.okNew && ao.differing === 0 && ao.lit > 1920 * 1080 * 0.05 && ao.banks >= 4 && ao.pagesSame === ao.labels && ao.massSame === ao.mass && ao.labels > 20 && ao.glError === 0);
        } else console.log('     atlas banks: reference ' + opt('--atlas-ref', '2c6f70ad') + ' not available, comparison skipped');
        /* the virus colour of the Theme tab in every format it accepts (and Canvas2D draws): WebGL
         * read only #rgb and #rrggbb and drew the others grey (a green virus turned grey whenever
         * no skin made the frame fall back to Canvas2D) */
        const VCOLS = [['green', [0, 128, 0]], ['#00ff00ff', [0, 255, 0]], ['rgb(0, 255, 0)', [0, 255, 0]], ['rgba(0,200,0,1)', [0, 200, 0]], ['#0f0', [0, 255, 0]], ['#33ff33', [51, 255, 51]]];
        for (const jelly of [false, true]) {
            for (const [col, want] of VCOLS) {
                const cfg = { scale: 1, jelly: jelly, map: { virColors: false, virusGlow: false, transparentViruses: false }, settings: { virusColor: col, virusStrokeColor: col } };
                const nw = await evaluate('__glb.virusPixel(__glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ')');
                let ref = null;
                try { ref = await evaluate('__glb.virusPixel(__glbOld, __glbDefaults, ' + JSON.stringify(cfg) + ')'); } catch (e) { }
                const near = nw.px.slice(0, 3).every((v, i) => Math.abs(v - want[i]) <= 3);
                console.log('     virus colour ' + col + ', jelly ' + (jelly ? 'on' : 'off') + ': body ' + nw.px.join(',') + (ref ? ' (reference ' + ref.px.join(',') + ')' : ''));
                check('jelly ' + (jelly ? 'on' : 'off') + ': a virus coloured ' + col + ' is drawn in that colour on WebGL', nw.ok && nw.glError === 0 && near);
            }
        }
        /* "Simplified cell colors" (setting oneColoredSpectator): another player's cell seen through
         * another connection in the food colour, in both WebGL paths (jelly on / off); the main
         * connection's cells, a unit's own cells, viruses, teammates and Teams keep their colour,
         * and the cell's colour is not changed (Canvas2D: cellcolors.js) */
        const FOODC = [0x50, 0x00, 0xff], REDC = [255, 59, 59], VIRC = [0x33, 0xff, 0x33], OWNC = [0x01, 0xd9, 0xcc];
        const SCOL = [['another player\'s cell of a unit', true, ':ffa', { spectator: 2, targetNick: 'Foe' }, FOODC],
            ['another player\'s cell of a Full Map tile', true, ':ffa', { spectator: 17 }, FOODC],
            ['the main connection\'s cell', true, ':ffa', { spectator: 0, targetNick: 'Foe' }, REDC],
            ['a unit\'s own cell (my custom colour)', true, ':ffa', { spectator: 2, isPlayerCell: true, isPlayerCellMulti: true }, OWNC],
            ['a virus of a unit', true, ':ffa', { spectator: 2, isVirus: true, color: '#33ff33' }, VIRC],
            ['a teammate of a unit', true, ':ffa', { spectator: 2, targetNick: 'Mate' }, REDC],
            ['another player\'s cell of a unit in Teams', true, ':teams', { spectator: 2, targetNick: 'Foe' }, REDC],
            ['another player\'s cell of a unit, setting off', false, ':ffa', { spectator: 2, targetNick: 'Foe' }, REDC]];
        for (const jelly of [false, true]) {
            for (const [nm0, on, mode, cl, want] of SCOL) {
                const cfg = { scale: 1, jelly: jelly, mode: mode, cell: cl, mates: ['Mate'],
                    map: { oneColoredSpectator: on, noNames: true, showMass: false, virColors: false, virusGlow: false, transparentViruses: false, transparentCells: false, customSkins: false },
                    settings: { foodColor: '#5000ff', virusColor: '#33ff33', virusStrokeColor: '#33ff33' } };
                const r = await evaluate('__glb.cellPixel(__glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ')');
                const near = r.px.slice(0, 3).every((v, i) => Math.abs(v - want[i]) <= 3);
                check('jelly ' + (jelly ? 'on' : 'off') + ', simplified cell colours ' + (on ? 'on' : 'off') + ': ' + nm0 + ' drawn ' + JSON.stringify(want) + ' on WebGL, its colour unchanged',
                    r.ok && r.glError === 0 && near && r.color === (cl.color || '#ff3b3b'));
                if (!near) console.log('     got ' + r.px.join(','));
            }
        }
        const su = await evaluate('__glb.skinUploads(__glbOld, __glbNew, __glbDefaults)');
        console.log('     skin layers: ' + su.uploadedNew + '/' + su.skins + ' uploaded (reference ' + su.uploadedOld + '), texels differing from the reference ' + su.differing + ' (max ' + su.max + ', ' +
            su.partial + ' semi-transparent texels) [' + su.perSkin.join(' ') + '], uploads from a CPU canvas: reference ' + su.cpuReadsOld + ', now ' + su.cpuReadsNew +
            ', texSubImage3D from a canvas now ' + su.canvasReads3DNew);
        check('skin layers: every skin uploaded, the same texels as the reference upload, no GL error', su.uploadedNew === su.skins && su.uploadedOld === su.skins && su.differing === 0 && su.glError === 0);
        check('skin layers: no upload from a CPU canvas and no texSubImage3D from a canvas (a GPU wait of 20-70 ms per new skin)', su.cpuReadsNew === 0 && su.canvasReads3DNew === 0);
        const sw = su.sweep;
        console.log('     GPU skin upload, every colour value at every alpha: texels differing from the canvas upload ' + sw.differing + ' (max ' + sw.max + '), GL state kept ' + sw.stateKept +
            (sw.stateKept ? '' : ' (' + sw.state.join(' -> ') + ')'));
        check('GPU skin upload: the same texels as texSubImage3D from the canvas for every premultiplied value, GL state as before, no GL error',
            sw.available && sw.differing === 0 && sw.stateKept && sw.glError === 0);
        console.log('     GPU skin upload into a layer that cannot be drawn into: ' + JSON.stringify(sw.incomplete));
        check('GPU skin upload: a layer that cannot be drawn into gives false (the canvas upload runs), GL state as before; the real layers still go on the GPU',
            !!sw.incomplete && sw.incomplete.result === false && sw.incomplete.stateKept && sw.incomplete.realAgain === true);
        if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); failed++; }
        if (opt('--out', null)) fs.writeFileSync(path.join(opt('--out'), 'glbatch-diff.json'), JSON.stringify(stats, null, 2));

        /* ---- CPU profile of the working copy's frames (--profile N bodies, --jelly off) ---- */
        if (opt('--profile', null)) {
            const n = parseInt(opt('--profile'), 10);
            const sc = await scene(n, 4242 + n);
            const cfg = { scale: 0.35, jelly: opt('--jelly', 'on') !== 'off' };
            await send('Profiler.enable');
            await send('Profiler.setSamplingInterval', { interval: 100 });
            await send('Profiler.start');
            await evaluate('__glb.bench(__glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ', ' + JSON.stringify(sc) + ', 40)');
            const prof = (await send('Profiler.stop')).result.profile;
            const self = new Map();
            const dt = prof.timeDeltas, byId = new Map(prof.nodes.map((nd) => [nd.id, nd]));
            const hits = new Map();
            prof.samples.forEach((sid, i) => hits.set(sid, (hits.get(sid) || 0) + (dt[i] || 0)));
            hits.forEach((us, sid) => {
                const cf = byId.get(sid).callFrame;
                const k = (cf.functionName || '(anon)') + ' :' + cf.lineNumber;
                self.set(k, (self.get(k) || 0) + us);
            });
            const total = [...self.values()].reduce((a, b) => a + b, 0);
            console.log('\nself time, ' + n + ' bodies, jelly ' + (cfg.jelly ? 'on' : 'off') + ' (45 frames incl. setup):');
            [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).forEach(([k, us]) => console.log('  ' + (us / 1000).toFixed(1).padStart(8) + ' ms ' + (100 * us / total).toFixed(1).padStart(5) + '%  ' + k));
        }

        /* ---- benchmark ---- */
        if (BENCH) {
            const bodies = opt('--bodies', '100,500,1000,2000').split(',').map(Number);
            const frames = parseInt(opt('--frames', '30'), 10);
            const rows = [];
            const repeats = parseInt(opt('--repeat', '3'), 10);
            /* the lower median of several alternating runs: background load on the machine only
             * ever adds time */
            const best = (a, b) => { if (!a) return b; for (const k of ['submit', 'sync', 'cells', 'text']) a[k] = Math.min(a[k], b[k]); return a; };
            const modes = [{ label: 'on ', jelly: true }, { label: 'on*', jelly: true, churn: true }, { label: 'off', jelly: false }];
            for (const m of modes) {
                for (const n of bodies) {
                    const sc = await scene(n, 4242 + n);
                    const cfg = { scale: 0.35, jelly: m.jelly, churn: !!m.churn };
                    let o = null, nw = null;
                    for (let r = 0; r < repeats; r++) {
                        o = best(o, await evaluate('__glb.bench(__glbOld, __glbDefaults, ' + JSON.stringify(cfg) + ', ' + JSON.stringify(sc) + ', ' + frames + ')'));
                        nw = best(nw, await evaluate('__glb.bench(__glbNew, __glbDefaults, ' + JSON.stringify(cfg) + ', ' + JSON.stringify(sc) + ', ' + frames + ')'));
                    }
                    rows.push({ jelly: m.label, n, cells: sc.length, o, nw });
                }
            }
            console.log('\nrenderer: ' + rows[0].o.renderer);
            console.log('per frame, labels on (reference -> working copy; on* = point counts change every frame); CPU ms = median JS time of cell batch + rings + text pass; sync = until a 1-pixel readPixels returns');
            console.log('jelly bodies cells | draw calls     | GL calls        | upload KB         | CPU ms        | (bodies / labels)          | sync ms');
            for (const r of rows) {
                const f = (a, b, d) => (d !== undefined ? a.toFixed(d) : a) + ' -> ' + (d !== undefined ? b.toFixed(d) : b);
                console.log([r.jelly.padEnd(5), String(r.n).padStart(6), String(r.cells).padStart(5), '|',
                    f(r.o.draws, r.nw.draws).padEnd(14), '|', f(r.o.calls, r.nw.calls).padEnd(15), '|', f(r.o.bytes / 1024, r.nw.bytes / 1024, 0).padEnd(17), '|',
                    f(r.o.submit, r.nw.submit, 2).padEnd(13), '|', (f(r.o.cells, r.nw.cells, 2) + ' / ' + f(r.o.text, r.nw.text, 2)).padEnd(26), '|', f(r.o.sync, r.nw.sync, 2)].join(' '));
            }
            if (args.indexOf('--json') >= 0) console.log(JSON.stringify(rows));
            /* --simplified: the working copy with "Simplified cell colors" off -> on, the other
             * players' cells seen through another connection (the most it can change) */
            if (args.indexOf('--simplified') >= 0) {
                const srows = [];
                for (const jelly of [true, false]) {
                    for (const n of bodies) {
                        const sc = await scene(n, 4242 + n);
                        const base = { scale: 0.35, jelly: jelly, spect: true, settings: { foodColor: '#5000ff' } };
                        let o = null, nw = null;
                        for (let r = 0; r < repeats; r++) {
                            o = best(o, await evaluate('__glb.bench(__glbNew, __glbDefaults, ' + JSON.stringify(Object.assign({ map: { oneColoredSpectator: false } }, base)) + ', ' + JSON.stringify(sc) + ', ' + frames + ')'));
                            nw = best(nw, await evaluate('__glb.bench(__glbNew, __glbDefaults, ' + JSON.stringify(Object.assign({ map: { oneColoredSpectator: true } }, base)) + ', ' + JSON.stringify(sc) + ', ' + frames + ')'));
                        }
                        srows.push({ jelly: jelly ? 'on ' : 'off', n, cells: sc.length, o, nw });
                    }
                }
                console.log('\nSimplified cell colors off -> on (working copy, other players\' cells from another connection), per frame, labels on');
                console.log('jelly bodies cells | draw calls     | GL calls        | upload KB         | CPU ms        | (bodies / labels)          | sync ms');
                for (const r of srows) {
                    const f = (a, b, d) => (d !== undefined ? a.toFixed(d) : a) + ' -> ' + (d !== undefined ? b.toFixed(d) : b);
                    console.log([r.jelly.padEnd(5), String(r.n).padStart(6), String(r.cells).padStart(5), '|',
                        f(r.o.draws, r.nw.draws).padEnd(14), '|', f(r.o.calls, r.nw.calls).padEnd(15), '|', f(r.o.bytes / 1024, r.nw.bytes / 1024, 0).padEnd(17), '|',
                        f(r.o.submit, r.nw.submit, 2).padEnd(13), '|', (f(r.o.cells, r.nw.cells, 2) + ' / ' + f(r.o.text, r.nw.text, 2)).padEnd(26), '|', f(r.o.sync, r.nw.sync, 2)].join(' '));
                }
                if (args.indexOf('--json') >= 0) console.log(JSON.stringify(srows));
            }
        }
        if (failed) { console.log(failed + ' check(s) failed'); return done(1); }
        console.log('glbatch ok' + (BENCH ? '' : ' (run with --bench for draw calls, upload bytes and CPU time)'));
        return done(0);
    } catch (e) {
        console.log('glbatch error:', e && e.stack || e);
        return done(1);
    }
}

module.exports = { rendererFactory, findChrome, pageLib };

if (require.main === module) main();
