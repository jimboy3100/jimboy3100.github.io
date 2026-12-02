/* Differential checks of consolidations: the inputs, stand-ins and runners shared by the tests and
 * by the one-off recording of the old implementation's outputs. The old code is read once with
 * git show <commit>^:<file> and its outputs are kept in developers/tests/fixtures/diff-*.json; the
 * tests run only the current code against those fixtures (no git at test time, no old code kept).
 *   mergetimer.js  diff-mergetime.json   DUP-12 merge time (49de81f1a)
 *   renderbatch.js diff-ringbatch.json   DUP-07 gridGl ring batch instance data (39dab0b86)
 *   sendbounds.js  diff-sendbuffer.json  DUP-02/NET-01 sendBuffer / sendMessage bytes (1bed4d57f)
 *   skinresolver.js diff-skinkinds.json  DUP-06 skin kinds (dd11c2e1c)
 *   jelly.js       diff-jelly.json       PERF-JELLY packed jelly point storage (0e2bc9166)
 *   cellparsers.js / fullmapfood.js diff-worldwalk.json DUP-03/NET-03 spect.js lmWorldUpdateEnd ends and
 *                  Spect.updateCells worlds (the parent of the commit that removed lmWorldUpdateEnd)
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
            return (...a) => {
                if (k === 'bufferSubData' && a.length > 3) {
                    a = [a[0], a[1], a[2].subarray(a[3], a[4] ? a[3] + a[4] : undefined)];
                }
                log.push([k].concat(a.map(plain)));
            };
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

/* ---- DUP-03 / NET-03: the world update walk (LM._lmWorldWalk) and spect.js's world updates ---- */
/* LM._lmWuLay and LM._lmWorldWalk cut out of the core (world-cell-updates.js), as an object literal
 * source to merge into a fake legendmod: spect.js walks its world updates with them (a fake LM
 * without them takes the path of a core without the walker: read unchecked) */
function worldWalk(core) {
    core = core.replace(/\r\n/g, '\n');
    const lay = block(core, '        _lmWuLay: {'), walk = block(core, '        _lmWorldWalk(view, offset, onRec, lay) {');
    if (!lay || !walk) throw new Error('_lmWuLay / _lmWorldWalk not found');
    return '({' + lay.trim() + ',\n' + walk.trim() + '})';
}
/* World update bodies (after the opcode) of each family, from records { id, x, y, size, flags,
 * ext, rgb, skin, name, z }: agar (agar.io / Expanding Land: extended flags byte, account id after
 * the name), legacy (protocol 6-10: owner id if 0x40, cell type + party if 0x80, no extended flags;
 * legacy6 the MultiOgar protocol 6 records without those two flags), garix (account id and nick
 * colour before the colour, two record sections, removes), sigmally (16-bit position, three bytes
 * and a string after the flags, an eater id 0 ends the eats) */
const wu16 = (v) => [v & 255, v >> 8 & 255], wu32 = (v) => [v & 255, v >> 8 & 255, v >> 16 & 255, v >>> 24 & 255];
const wuStr = (s) => [...Buffer.from(s, 'utf8'), 0];
function wuRecord(fam, r) {
    const out = wu32(r.id), legacy = fam === 'legacy' || fam === 'legacy6', fl = r.flags;
    if (fam === 'sigmally') out.push(...wu16(r.x & 0xffff), ...wu16(r.y & 0xffff), ...wu16(r.size), fl, 1, 2, 3, ...wuStr(r.z || ''));
    else out.push(...wu32(r.x >>> 0), ...wu32(r.y >>> 0), ...wu16(r.size), fl);
    if (!legacy && fl & 128) out.push(r.ext);
    if (fam === 'garix' && fl & 128) { if (r.ext & 4) out.push(...wu32(r.acc || 777)); if (r.ext & 8) out.push(9, 8, 7); }
    if (fl & 2) out.push(...(r.rgb || [10, 200, 30]));
    if (fl & 4) out.push(...wuStr(r.skin || 'sk'));
    if (fl & 8) out.push(...wuStr(r.name || 'Bob'));
    if (legacy) {
        if (fl & 0x40) out.push(...wu16(5));
        if (fl & 0x80) out.push(...wu16(1), ...wuStr('party'));
    } else if (fam !== 'garix' && fl & 128 && r.ext & 4) out.push(...wu32(r.acc || 4242));
    return out;
}
function wuBody(fam, p) {
    const out = wu16(p.eats.length);
    for (const e of p.eats) out.push(...wu32(e[0]), ...wu32(e[1]));
    for (const r of p.recs) out.push(...wuRecord(fam, r));
    out.push(...wu32(0));
    if (fam === 'garix') { for (const r of p.recs2 || []) out.push(...wuRecord(fam, r)); out.push(...wu32(0)); }
    out.push(...wu16(p.rems.length));
    for (const id of p.rems) out.push(...wu32(id));
    return Buffer.from(out);
}
function wuRand(seed) {
    let s = seed >>> 0;
    const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
    return { rnd, ri: (n) => Math.floor(rnd() * n) };
}
function wuRandRec(fam, R, ids) {
    let flags = 0;
    for (const f of [1, 2, 4, 8, 16, 32, 64, 128]) if (R.rnd() < 0.35) flags |= f;
    if (fam === 'legacy6') flags &= ~0xC0;
    return { id: ids ? ids[R.ri(ids.length)] : 1 + R.ri(1e6), x: R.ri(14000) - 7000, y: R.ri(14000) - 7000, size: 10 + R.ri(300), flags,
        ext: [0, 1, 2, 4, 8, 6, 13][R.ri(7)], name: ['', 'a', 'Bob', 'ναμε'][R.ri(4)], skin: ['', 'x', '%gold'][R.ri(3)], z: ['', 'zz'][R.ri(2)] };
}
/* malformed variants of a whole body: every cut, the eat and the remove count + 1, bytes after the end */
function wuVariants(b, R, nRem) {
    const v = [{ kind: 'whole', b }, { kind: 'trail', b: Buffer.concat([b, Buffer.from([1, 2, 3])]) }];
    for (let n = 0; n < b.length; n++) v.push({ kind: 'cut', b: b.slice(0, n) });
    const e = Buffer.from(b); e[0] = (e[0] + 1) & 255; v.push({ kind: 'eat+1', b: e });
    const r = Buffer.from(b), k = b.length - 2 - 4 * nRem;
    if (k >= 0) { r[k] = (r[k] + 1) & 255; v.push({ kind: 'rem+1', b: r }); }
    const f = Buffer.from(b), i = R.ri(b.length); f[i] = R.ri(256); v.push({ kind: 'flip', b: f });
    return v;
}
/* The walk corpus: per family 60 seeded bodies (0-2 eats, 0-3 records, Garix's second section, 0-2
 * removes) and one record per flags byte (x 3 extended flags), each with its variants. b: the
 * packet with opcode 16 at 0, the body from 1. */
const WU_FAMS = ['agar', 'legacy6', 'legacy', 'garix', 'sigmally'];
function walkCorpus() {
    const list = [];
    WU_FAMS.forEach((fam, fi) => {
        const R = wuRand(1000 + fi), bodies = [];
        for (let i = 0; i < 60; i++) {
            const p = { eats: [], recs: [], recs2: [], rems: [] };
            for (let n = R.ri(3); n--;) p.eats.push([1 + R.ri(999), 1 + R.ri(999)]);
            for (let n = R.ri(4); n--;) p.recs.push(wuRandRec(fam, R));
            if (fam === 'garix') for (let n = R.ri(3); n--;) p.recs2.push(wuRandRec(fam, R));
            for (let n = R.ri(3); n--;) p.rems.push(1 + R.ri(999));
            bodies.push(p);
        }
        for (let f = 0; f < 256; f++) {
            if (fam === 'legacy6' && f & 0xC0) continue;
            for (const ext of [0, 4, 13]) bodies.push({ eats: [[3, 4]], recs: [{ id: 7, x: 1, y: -1, size: 50, flags: f, ext, name: 'N', skin: 's', z: 'q' }], recs2: [], rems: [9] });
        }
        for (const p of bodies) for (const v of wuVariants(wuBody(fam, p), R, p.rems.length)) list.push({ fam, kind: v.kind, b: Buffer.concat([Buffer.from([16]), v.b]) });
    });
    return list;
}
/* end offset of the walk (the remove list's end) or -1; the shape lmWorldUpdateEnd returned */
function walkEnd(walker, lay, u8, offset) {
    const r = walker._lmWorldWalk(u8, offset, null, lay);
    return r < 0 ? -1 : r + 2 + 4 * (u8[r] | u8[r + 1] << 8);
}
/* sha1 per family of the end offsets of the corpus (end(b) -> number) */
function walkDigest(corpus, end) {
    const out = {};
    for (const fam of WU_FAMS) {
        const items = corpus.filter((c) => c.fam === fam), v = Int32Array.from(items.map((c) => end(c.b)));
        out[fam] = { n: items.length, accepted: v.filter((x) => x >= 0).length, sha1: crypto.createHash('sha1').update(Buffer.from(v.buffer)).digest('hex') };
    }
    return out;
}

/* spect.js world updates on a fake page: the real cell class, unit ids, observation, food list and
 * look registry of the core (as fullmapfood.js loads them) and the real spect.js; LM gets the core's
 * walker when withWalk */
function spectWorldEnv(core, spectSrc, withWalk) {
    core = core.replace(/\r\n/g, '\n');
    const slice = (from, to, plus) => {
        const a = core.indexOf(from), b = core.indexOf(to, a + 1);
        if (a < 0 || b < 0) throw new Error('not found in ogario.v4.js: ' + (a < 0 ? from : to));
        return core.slice(a, b + (plus ? to.length : 0));
    };
    const g = { console: { log() { }, warn() { }, error() { } }, Date, Math, JSON, Buffer, Map, Set, Array, Float64Array, Int32Array, RangeError, Uint8Array, DataView, ArrayBuffer };
    g.window = g;
    vm.createContext(g);
    vm.runInContext([
        slice('var LM_UNIT_ID_STEP = ', 'var _lmMbGridTime = -1;'),
        slice('function _lmMbStalled(sp, now) {', '/* the speed taken for a copy with one packet so far'),
        slice('var _lmSrcObs = new Map();', 'var LM_MB_RING_MIN_SCREEN_PX'),
        'var _lmMbBuildT = 0;',
        slice('function _lmMbCellRadius(', '/* Bucket size of the search index'),
        slice('function _lmMbSrvName(', '/* How far apart two copies'),
        slice('function _lmMbIndexNew() {', '/* A main-connection cell can only be hidden'),
        slice('/*\n * One look for the copies of one cell', '/* Nearest copy to `cell` in idx'),
        'var _DEATH_SLOWMO_ANIM = 600;',
        'var defaultmapsettings = { virusesRange: true, animation: 120, shortMass: false, virMassShots: false, rainbowFood: true };',
        'var defaultSettings = { foodColor: "#5000ff", foodSize: 0 };',
        'var application = { mbSlots: [], selectedOldProfile: 0, teamPlayers: [] }, profiles = [];',
        'function lmMultiboxPositionTwin() { return null; }',
        slice('    function quickSwapDelete(', '    }).call(ogarbasicassembly.prototype);\n', true),
        'window.legendmod1 = ogarbasicassembly;',
        'window.lmCellIdx = { push: indexedPush, of: lmIdxOf, remove: lmIdxRemove, filter: lmIdxFilter };',
        'var LM = { cells: [], food: [], viruses: [], foodMulti: [], playerCells: [], playerCellIDs: [], playerCellsMulti: [], removedCells: [], indexedCells: {}, fbOnline: [], cellcolors: {}, time: 0, showFood: true,',
        '  rgb2Hex: function (r, g, b) { return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1); }, vanillaskins: function () { } };',
        'window.legendmod = LM; var legendmod = LM; this.LM = LM; window.spects = [];'
    ].join('\n'), g);
    if (withWalk) Object.assign(g.LM, vm.runInContext(worldWalk(core), g));
    vm.runInContext(spectSrc.replace(/\r\n/g, '\n') + '\nthis.Spect = Spect;', g);
    return g;
}
/* The Spect scenes: per server kind a first world both layouts take (a named coloured player, a
 * pellet, a virus; for Garix in its first section, the one spect.js reads), then one update: 8 seeded whole ones (eats, moves, new
 * records of random flags, removes), and of two of them every cut and the eat / remove count + 1.
 * Sigmally is no spect.js server (ws-client.js decodes its protocol). */
const WU_SPECT = [
    { name: 'agar.io', serverType: 'agario', integrity: true, fam: 'agar' },
    { name: 'Expanding Land', serverType: 'expandingland', integrity: false, fam: 'agar' },
    { name: 'MultiOgar (no integrity)', serverType: undefined, integrity: false, fam: 'legacy6' },
    { name: 'private', serverType: 'private', integrity: false, fam: 'legacy6' },
    { name: 'imsolo (owner / party records)', serverType: 'imsolo', integrity: false, fam: 'legacy' },
    { name: 'Garix', serverType: 'garix', integrity: false, fam: 'garix' }
];
function spectScenes() {
    const list = [];
    WU_SPECT.forEach((k, ki) => {
        const R = wuRand(77 + ki), fam = k.fam;
        const ext = fam === 'agar' ? 128 : 0;
        const first = [{ id: 100, x: 1000, y: 1000, size: 60, flags: 2 | 8 | ext, ext: 0, rgb: [200, 40, 40], name: 'alice' },
            { id: 101, x: 1500, y: 900, size: 12, flags: 2 | ext, ext: 1, rgb: [40, 200, 40] },
            { id: 102, x: 2000, y: 2000, size: 100, flags: 1 | 2, ext: 0, rgb: [30, 255, 30] }];
        const base = wuBody(fam, { eats: [], recs: first, recs2: [], rems: [] });
        for (let i = 0; i < 8; i++) {
            const p = { eats: [], recs: [], recs2: [], rems: [] };
            if (R.rnd() < 0.5) p.eats.push([100, 101]);
            for (let n = R.ri(4); n--;) p.recs.push(wuRandRec(fam, R, [100, 101, 102, 103 + i]));
            if (fam === 'garix') for (let n = R.ri(2); n--;) p.recs2.push(wuRandRec(fam, R, [200 + i]));
            if (R.rnd() < 0.5) p.rems.push(102);
            const b = wuBody(fam, p);
            const vs = i < 2 ? wuVariants(b, R, p.rems.length) : [{ kind: 'whole', b }];
            for (const v of vs) list.push({ name: k.name + ' #' + i + ' ' + v.kind, kind: k, base, pkt: v.b, whole: v.kind === 'whole' || v.kind === 'trail' });
        }
    });
    return list;
}
/* One scene on a new connection (its own generation): the first world, then the update. ret / threw:
 * what updateCells did with the update; changed: whether the world (cells, their state, nick
 * colours, lists) changed; sha1 of the world after it. Time stamps are left out. */
function runSpectScene(g, sc, gen) {
    const LM = g.LM;
    vm.runInContext('if (typeof lmObsResetAll === "function") lmObsResetAll(); LM.cells = []; LM.food = []; LM.viruses = []; LM.foodMulti = []; LM.playerCells = []; LM.playerCellsMulti = []; LM.removedCells = []; LM.indexedCells = {}; LM.cellcolors = {}; window.spects = [];', g);
    LM.serverType = sc.kind.serverType;
    const sp = Object.create(g.Spect.prototype);
    Object.assign(sp, { number: 1, player: false, integrity: sc.kind.integrity, active: false, foodCalibrated: true, nick: '', playerCellIDs: [], time: 0, connectionGeneration: gen, _lmAnchors: [] });
    sp._lmFeedOk = function () { return true; };
    /* AUTH-3 (9c3994600): updateCells writes a spectator's tile state (_lmTileSync); these scenes compare
     * the world only, so the tile lifecycle (with its Full Map grid state) stays out of them */
    sp._lmTileSync = function () { };
    g.spects.push(sp);
    try { sp.updateCells(sc.base, 0); } catch (e) { /* (the first world of a kind this parser cannot read) */ }
    const world = () => {
        const ic = LM.indexedCells, cells = Object.keys(ic).sort().map((k) => {
            const c = ic[k];
            return [k, c.targetX, c.targetY, c.targetSize, !!c.removed, c.accID, c.targetNick, c.color, c.skin, !!c.isFood, !!c.isVirus, !!c.isEjected, c._lmRawColor, c._lmServerColor];
        });
        return JSON.stringify({ cells, n: [LM.cells.length, LM.foodMulti.length, LM.removedCells.length, LM.viruses.length], colors: LM.cellcolors });
    };
    const before = world(), bad0 = sp._lmBadUpdates || 0;
    let ret, threw = false;
    try { ret = sp.updateCells(sc.pkt, 0); } catch (e) { threw = true; }
    const after = world();
    return { ret: ret === true, threw, changed: after !== before, bad: (sp._lmBadUpdates || 0) - bad0, sha1: crypto.createHash('sha1').update(after).digest('hex').slice(0, 12) };
}

module.exports = { block, method, fixture, ringScenes, runRingScene, sendSteps, runSendSteps, skinIds, runSkinKinds, runJellyFrames,
    worldWalk, wuBody, walkCorpus, walkEnd, walkDigest, spectWorldEnv, spectScenes, runSpectScene };
