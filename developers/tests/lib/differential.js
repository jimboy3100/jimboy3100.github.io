/* Differential checks of consolidations: the inputs, stand-ins and runners shared by the tests and
 * by the one-off recording of the old implementation's outputs. The old code is read once with
 * git show <commit>^:<file> and its outputs are kept in developers/tests/fixtures/diff-*.json; the
 * tests run only the current code against those fixtures (no git at test time, no old code kept).
 *   mergetimer.js  diff-mergetime.json   DUP-12 merge time (49de81f1a)
 *   renderbatch.js diff-ringbatch.json   DUP-07 gridGl ring batch instance data (39dab0b86)
 *   sendbounds.js  diff-sendbuffer.json  DUP-02/NET-01 sendBuffer / sendMessage bytes (1bed4d57f)
 *   skinresolver.js diff-skinkinds.json  DUP-06 skin kinds (dd11c2e1c)
 *   jelly.js       diff-jelly.json       PERF-JELLY packed jelly point storage (0e2bc9166)
 * A fixture records what the old code did; where a consolidation corrected a defect on purpose,
 * the test names the case and checks the corrected value instead. */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..', '..', '..');

/* the block starting at `start`, up to its closing brace (braces in comments and strings skipped) */
function block(text, start, from) {
    const i = text.indexOf(start, from || 0);
    if (i < 0) return null;
    let d = 0;
    for (let k = text.indexOf('{', i); k < text.length; k++) {
        const c = text[k];
        if (c === '/' && text[k + 1] === '/') k = text.indexOf('\n', k);
        else if (c === '/' && text[k + 1] === '*') k = text.indexOf('*/', k + 2) + 1;
        else if (c === "'" || c === '"' || c === '`') { for (k++; k < text.length && text[k] !== c; k++) if (text[k] === '\\') k++; }
        else if (c === '{') d++;
        else if (c === '}' && !--d) return text.slice(i, k + 1);
        if (k < 0) return null;
    }
    return null;
}
/* an object-literal method of a module file (8-space indent), for new Function('return {...}') */
function method(text, name, sig) {
    const b = block(text, '\n        ' + name + (sig || '('));
    if (!b) throw new Error(name + ' not found');
    return b.slice(1);
}
const fixture = (name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'developers', 'tests', 'fixtures', name), 'utf8'));

/* ---- DUP-07: gridGl ring batch on a recording GL ---- */
function plain(v) {
    if (ArrayBuffer.isView(v)) {
        const a = Array.from(v);
        return a.length > 64 ? { n: a.length, sha1: crypto.createHash('sha1').update(Buffer.from(v.buffer, v.byteOffset, v.byteLength)).digest('hex') } : a;
    }
    return v;
}
function ringScenes() {
    const view = { scale: 0.5, canvasWidth: 1920, canvasHeight: 1080, camX: 1000, camY: 2000 };
    const few = [{ x: 1000, y: 2000, size: 100 }, { x: 1500, y: 1700, size: 37.5 }, { x: 200, y: 2600, size: 420 }, { x: 3100, y: 2900, size: 12 }];
    const odd = [null, { x: NaN, y: 1, size: 5 }, { x: 1000, y: 2000, size: 0 }, { x: 1000, y: 2000, size: -4 }, { x: 9000, y: 2000, size: 50 },
        { x: 1000, y: -900, size: 60 }, { x: 3419, y: 2000, size: 1 }, { x: 3425, y: 2000, size: 10 }, { x: '1200', y: '2100', size: '80' }];
    const many = [];
    for (let i = 0; i < 5003; i++) many.push({ x: 1000 + (i % 71) * 13, y: 2000 - (i % 53) * 11, size: 20 + (i % 17) });
    const s = [];
    for (const dashed of [false, true]) {
        const k = dashed ? 'dashed ' : 'solid ';
        s.push({ name: k + 'default style', dashed, players: few, args: [0, '#00ff00'], view });
        s.push({ name: k + 'styled (offset, colour, alpha, size multiplier, line width)', dashed, players: few, args: [20, '#ff8000', 0.4, 1.5, 6], view });
        s.push({ name: k + 'culling and invalid entries', dashed, players: odd, args: [0, '#123456', 1, 1, 4], view });
        s.push({ name: k + 'invalid parameters fall back', dashed, players: few, args: ['x', 'zzz', 'a', -1, 0], view });
        s.push({ name: k + 'alpha above 1 and a negative offset', dashed, players: few, args: [-30, '#ffffff', 2, 0.5, 2], view });
        s.push({ name: k + 'empty list', dashed, players: [], args: [0, '#ffffff'], view });
        s.push({ name: k + 'gridGl not ready: canvas fallback', dashed, players: few, args: [0, '#ffffff'], view, ready: false });
        s.push({ name: k + 'no usable view', dashed, players: few, args: [0, '#ffffff'], view: Object.assign({}, view, { scale: 0 }) });
    }
    s.push({ name: 'solid more than 5000 rings: the first 5000', dashed: false, players: many, args: [0, '#ff00ff', 0.9, 1, 4], view });
    return s;
}
function runRingScene(proto, scene) {
    const log = [];
    const gl = new Proxy({}, {
        get(t, k) {
            if (typeof k !== 'string') return undefined;
            if (/^[A-Z][A-Z0-9_]*$/.test(k)) return 'GL_' + k;
            return (...a) => { log.push([k].concat(a.map(plain))); };
        }
    });
    const own = Object.assign({
        gridGl: gl,
        gridGlSolidRingData: new Float32Array(5000 * 8),
        gridGlDashedRingData: new Float32Array(5000 * 8),
        _elMapPointA: {},
        /* a fixed colour parser (not part of the consolidation): #rrggbb, else the fallback */
        parseWebGLOverlayColor(hex, fallback) {
            const m = /^#([0-9a-f]{6})$/i.exec(hex) || /^#([0-9a-f]{6})$/i.exec(fallback);
            const n = parseInt(m[1], 16);
            return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, 1];
        },
        ensureGridHelperRings() { return scene.ready !== false; },
        _drawCanvasRingsFallback(players, so, c, a, sm, lw, dashed) { log.push(['canvasFallback', players.length, so, c, dashed]); return 'canvas'; },
        /* a deformed map: the render point is not the cell point */
        getLegendWorldAttachedRenderPoint(x, y, out) { out = out || {}; out.x = x + 0.5; out.y = y - 0.25; return out; }
    }, scene.view);
    /* programs, uniforms, buffers and VAOs of gridGl: named tokens */
    const self = new Proxy(own, {
        get(t, k) {
            if (k in t) return t[k];
            if (k in proto) return proto[k];
            if (typeof k === 'string' && /^grid/.test(k)) return 'T_' + k;
            return undefined;
        },
        set(t, k, v) { t[k] = v; return true; }
    });
    const fn = scene.dashed ? proto.drawWebGLDashedRingsBatch : proto.drawWebGLRingsBatch;
    const ret = fn.apply(self, [scene.players].concat(scene.args));
    return { ret: ret, log: log };
}

/* ---- DUP-02/NET-01: LM.sendBuffer / sendMessage ---- */
function sendSteps() {
    const move = [16, 0xe8, 0x03, 0, 0, 0x30, 0xf8, 0xff, 0xff, 0, 0, 0, 0];
    const k1 = 0x5a5aa5a5 | 0, k2 = 0x12345678 | 0;
    return [
        { name: 'plain movement (no cipher yet)', state: {}, bytes: move },
        { name: 'plain split', state: {}, bytes: [17] },
        { name: 'enciphered movement', state: { connectionOpened: true, clientKey: k1 }, bytes: move },
        { name: 'enciphered feed', state: { connectionOpened: true, clientKey: k2 }, bytes: [21] },
        { name: 'enciphered chat-sized message', state: { connectionOpened: true, clientKey: k1 }, bytes: [99, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17] },
        { name: 'integrity off on this connection', state: { connectionOpened: true, connectionIntegrity: false, clientKey: k1 }, bytes: move },
        { name: 'no client key yet: nothing sent', state: { connectionOpened: true, clientKey: 0 }, bytes: [17] },
        { name: 'window.disableIntegrity: bytes as they are, key steps', state: { connectionOpened: true, clientKey: k1, disableIntegrity: true }, bytes: [17, 1] },
        { name: 'delt.io: an opcode it does not read is dropped', state: { serverType: 'deltio' }, bytes: [99, 1, 2] },
        { name: 'delt.io: movement goes out', state: { serverType: 'deltio' }, bytes: move },
        { name: 'socket connecting: nothing sent', state: { readyState: 0 }, bytes: [17] },
        { name: 'socket closed while enciphered', state: { readyState: 3, connectionOpened: true, clientKey: k1 }, bytes: [17], changed: 'NET-01: the key steps only for a message that went out' },
        { name: 'no socket', state: { socket: null }, bytes: [17] },
        { name: 'a view on part of a bigger buffer', state: {}, bytes: [16, 1, 2], sub: true, changed: 'NET-01: only the view\'s own bytes are sent' }
    ];
}
/* prelude: top-level code the parts call (the cipher helpers of runtime-globals.js, DUP-03) */
function runSendSteps(parts, steps, prelude) {
    const out = [];
    for (const st of steps) {
        const win = { disableIntegrity: !!st.state.disableIntegrity };
        const ctx = { window: win, console: { log() { }, warn() { }, error() { } }, DataView, ArrayBuffer, Uint8Array, Math, Number };
        vm.createContext(ctx);
        if (prelude) vm.runInContext(prelude, ctx);
        const lm = vm.runInContext('({' + parts.join(',\n') + '})', ctx);
        const sent = [];
        const sock = { readyState: st.state.readyState === undefined ? 1 : st.state.readyState, OPEN: 1, send(d) { sent.push(Buffer.from(d).toString('hex')); } };
        Object.assign(lm, { socket: 'socket' in st.state ? st.state.socket : sock, serverType: st.state.serverType || '', connectionOpened: !!st.state.connectionOpened,
            connectionIntegrity: st.state.connectionIntegrity !== false, clientKey: st.state.clientKey || 0 });
        let view;
        if (st.sub) {
            const big = new ArrayBuffer(st.bytes.length + 3);
            new Uint8Array(big).set([0xaa].concat(st.bytes, [0xbb, 0xbb]));
            view = new DataView(big, 1, st.bytes.length);
        } else {
            view = new DataView(new ArrayBuffer(st.bytes.length));
            st.bytes.forEach((b, i) => view.setUint8(i, b));
        }
        let error = '';
        try { lm.sendMessage(view); } catch (e) { error = String(e && e.message || e); }
        out.push({ name: st.name, sent: sent, key: lm.clientKey, error: error });
    }
    return out;
}

/* ---- DUP-06: skin kinds ---- */
function skinIds() {
    return ['', null, '%empty', 'skin_empty', 'https://i.imgur.com/a.png', 'https://x.test/a.webm', 'data:image/png;base64,AA', '12345', '%custom_ab', 'custom_ab',
        'skin_custom_ab_cd', '%alien_kid_level_2', 'skin_choco_golem_level_1', '%doge', 'skin_doge', 'doge', 'Doge', '%Doge', '%kraken', 'skin_kraken',
        '%fungi_warlord', 'skin_unknown_thing', 'mycustomthing', 'unknown'];
}
const SKIN_CONFIG = [{ productId: 'skin_doge', image: 'Doge.png' }, { productId: 'skin_kraken', image: 'uses_spine' }, { productId: 'skin_fungi_warlord', image: 'fungi_warlord .png' }];
const SKIN_SPINE = { skin_kraken: 'Kraken' };
/* o.stubSrc: source defining _lmSkinRes() (the engine stand-in, resolver absent);
 * o.resolverSrc: a skinresolver.js source (loaded after the registry of this tree) */
function runSkinKinds(o, ids) {
    const ctx = { console, URL, Map, Set, LM_CUSTOM_SKINS_CDN: 'https://cdn.test/custom', _lmSkinResAsked: 1, document: { currentScript: null } };
    ctx.window = ctx;
    vm.createContext(ctx);
    let R;
    if (o.resolverSrc) {
        vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'skinregistry.js'), 'utf8'), ctx);
        vm.runInContext(o.resolverSrc, ctx);
        R = ctx.LMSkinResolver;
    } else {
        vm.runInContext(o.stubSrc, ctx);
        R = vm.runInContext('_lmSkinRes()', ctx);
    }
    ctx.VanillaSkinUrlMap = R.buildVanillaMap(SKIN_CONFIG, SKIN_SPINE);
    const safe = (f) => { try { return f(); } catch (e) { return 'throws'; } };
    return ids.map((id) => ({ kind: safe(() => R.classify(id)), url: safe(() => R.idUrl(id) || '') }));
}

/* ---- PERF-JELLY: jelly perimeters after N frames (packed point storage) ----
 * J: a developers/tests/bench-dense.js loadJelly() of the code to run, B: bench-dense.js. A seeded
 * dense scene runs `frames` frames of the real passes (prepareJellyCells, updateQuadtree,
 * movePoints; every third frame a hold frame with holdJellyCells; the zoom changes every 6
 * frames, so point counts change; coincident copies hide and show behind each other, so
 * perimeters are dropped and handed over). Returns the point count, the sha1 of every body's
 * count, maxPointRad, step centre and x, y, rl, velocity of each point (float64) and the first
 * values in clear. */
function runJellyFrames(J, B, engine, frames) {
    J.setEngine(engine);
    J.setRandomSeed(29);
    const cells = B.makeScene(J, 400, 150, 4242);
    const pairs = [];
    for (let i = 0; i + 1 < cells.length && pairs.length < 12; i++) {
        const a = cells[i], b = cells[i + 1];
        if (!a.isFood && !b.isFood && a.x === b.x && a.y === b.y && a.size === b.size) { pairs.push([a, b]); i++; }
    }
    pairs.forEach((p, k) => p.forEach((c) => { c.spectator = 1 + (k & 1); c._lmGen = 1; c._lmRawId = 500 + k; }));
    const scales = [0.35, 0.3, 0.42, 0.5, 0.33];
    const scratch = [];
    for (let f = 0; f < frames; f++) {
        J.drawRender.scale = scales[((f / 6) | 0) % scales.length];
        B.stepWorld(J, cells);
        if (f % 5 === 2) pairs.forEach((p, k) => {
            const show = p[((f / 5) + k) & 1], hide = show === p[0] ? p[1] : p[0];
            hide.invisible = true; hide._lmMbTwin = show; show.invisible = false; show._lmMbTwin = null;
        });
        J.drawRender._jellyFrameId++;
        const hold = f % 3 === 1;
        const jc = J.LM.prepareJellyCells(J.LM.cells, scratch, hold, 0);
        if (hold) { J.LM.holdJellyCells(jc); continue; }
        if (jc.length) J.LM.updateQuadtree(jc); else J.LM.clearJellyIndex();
        for (const c of jc) c.movePoints();
    }
    const v = [];
    let points = 0;
    for (const c of cells) {
        if (c.isFood) continue;
        const pts = c.points || [], vel = c.pointsVel || [];
        v.push(pts.length, c.maxPointRad || 0, c._lmJellyCX, c._lmJellyCY);
        for (let i = 0; i < pts.length; i++) v.push(pts[i].x, pts[i].y, pts[i].rl, vel[i]);
        points += pts.length;
    }
    const f64 = Float64Array.from(v);
    return { engine, frames, points, values: v.length, sha1: crypto.createHash('sha1').update(Buffer.from(f64.buffer)).digest('hex'), head: v.slice(0, 24) };
}

module.exports = { block, method, fixture, ringScenes, runRingScene, sendSteps, runSendSteps, skinIds, runSkinKinds, runJellyFrames };
