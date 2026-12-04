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
 *   lcarchive.js   diff-lcarchive.json  #114 AG archived Legend Clan players.js, chrome/background.js, web/client.js
 *                  (the Git blobs of the JavaScript before their TypeScript sources)
 * A fixture records what the old code did; where a consolidation corrected a defect on purpose,
 * the test names the case and checks the corrected value instead. */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..', '..');

interface RingSceneView {
    scale: number;
    canvasWidth: number;
    canvasHeight: number;
    camX: number;
    camY: number;
}
interface RingPlayer {
    x: number | string;
    y: number | string;
    size: number | string;
}
interface RingScene {
    name: string;
    dashed: boolean;
    players: (RingPlayer | null)[];
    args: unknown[];
    view: RingSceneView;
    ready?: boolean;
}
interface RingProto {
    drawWebGLDashedRingsBatch(players: (RingPlayer | null)[], ...args: unknown[]): unknown;
    drawWebGLRingsBatch(players: (RingPlayer | null)[], ...args: unknown[]): unknown;
    [key: string]: unknown;
}
interface SendStep {
    name: string;
    state: {
        disableIntegrity?: boolean;
        connectionOpened?: boolean;
        connectionIntegrity?: boolean;
        clientKey?: number;
        serverType?: string;
        readyState?: number;
        socket?: null;
    };
    bytes: number[];
    changed?: string;
    sub?: boolean;
}
interface SkinKindsOpts {
    stubSrc?: string;
    resolverSrc?: string;
}
interface JellyCell {
    isFood?: boolean;
    x: number;
    y: number;
    size: number;
    spectator?: number;
    _lmGen?: number;
    _lmRawId?: number;
    invisible?: boolean;
    _lmMbTwin?: JellyCell | null;
    points?: { x: number; y: number; rl: number }[];
    pointsVel?: number[];
    maxPointRad?: number;
    _lmJellyCX: number;
    _lmJellyCY: number;
    movePoints(): void;
}
interface JellyHarness {
    setEngine(engine: string): void;
    setRandomSeed(seed: number): void;
    drawRender: { scale: number; _jellyFrameId: number };
    LM: {
        cells: JellyCell[];
        prepareJellyCells(cells: JellyCell[], scratch: JellyCell[], hold: boolean, zero: number): JellyCell[];
        holdJellyCells(jc: JellyCell[]): void;
        updateQuadtree(jc: JellyCell[]): void;
        clearJellyIndex(): void;
    };
}
interface BenchDenseMod {
    makeScene(J: JellyHarness, n: number, m: number, seed: number): JellyCell[];
    stepWorld(J: JellyHarness, cells: JellyCell[]): void;
}
interface WuRecordSpec {
    id: number;
    x: number;
    y: number;
    size: number;
    flags: number;
    ext: number;
    rgb?: number[];
    skin?: string;
    name?: string;
    z?: string;
    acc?: number;
}
interface WuBodySpec {
    eats: [number, number][];
    recs: WuRecordSpec[];
    recs2?: WuRecordSpec[];
    rems: number[];
}
interface WuCorpusItem {
    fam: string;
    kind: string;
    b: Buffer;
}
interface WuWalkDigest {
    n: number;
    accepted: number;
    sha1: string;
}
interface SpectKind {
    name: string;
    serverType: string | undefined;
    integrity: boolean;
    fam: string;
}
interface SpectScene {
    name: string;
    kind: SpectKind;
    base: Buffer;
    pkt: Buffer;
    whole: boolean;
}
interface SpectWorldContext extends vm.Context {
    LM: {
        serverType: string | undefined;
        indexedCells: Record<string, {
            targetX: number;
            targetY: number;
            targetSize: number;
            removed?: boolean;
            accID?: unknown;
            targetNick?: string;
            color?: string;
            skin?: string;
            isFood?: boolean;
            isVirus?: boolean;
            isEjected?: boolean;
            _lmRawColor?: unknown;
            _lmServerColor?: unknown;
        }>;
        cells: unknown[];
        foodMulti: unknown[];
        removedCells: unknown[];
        viruses: unknown[];
        cellcolors: Record<string, unknown>;
    };
    Spect: { prototype: Record<string, unknown> };
    spects: unknown[];
}

/* the block starting at `start`, up to its closing brace (braces in comments and strings skipped) */
function block(text: string, start: string, from?: number): string | null {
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
function method(text: string, name: string, sig?: string): string {
    const b = block(text, '\n        ' + name + (sig || '('));
    if (!b) throw new Error(name + ' not found');
    return b.slice(1);
}
const fixture = <T = unknown>(name: string): T => JSON.parse(fs.readFileSync(path.join(ROOT, 'developers', 'tests', 'fixtures', name), 'utf8')) as T;

/* ---- DUP-07: gridGl ring batch on a recording GL ---- */
function plain(v: unknown): unknown {
    if (ArrayBuffer.isView(v)) {
        const numView = v as unknown as ArrayLike<number>;
        const a = Array.from(numView);
        return a.length > 64 ? { n: a.length, sha1: crypto.createHash('sha1').update(Buffer.from(v.buffer, v.byteOffset, v.byteLength)).digest('hex') } : a;
    }
    return v;
}
function ringScenes(): RingScene[] {
    const view: RingSceneView = { scale: 0.5, canvasWidth: 1920, canvasHeight: 1080, camX: 1000, camY: 2000 };
    const few: RingPlayer[] = [{ x: 1000, y: 2000, size: 100 }, { x: 1500, y: 1700, size: 37.5 }, { x: 200, y: 2600, size: 420 }, { x: 3100, y: 2900, size: 12 }];
    const odd: (RingPlayer | null)[] = [null, { x: NaN, y: 1, size: 5 }, { x: 1000, y: 2000, size: 0 }, { x: 1000, y: 2000, size: -4 }, { x: 9000, y: 2000, size: 50 },
        { x: 1000, y: -900, size: 60 }, { x: 3419, y: 2000, size: 1 }, { x: 3425, y: 2000, size: 10 }, { x: '1200', y: '2100', size: '80' }];
    const many: RingPlayer[] = [];
    for (let i = 0; i < 5003; i++) many.push({ x: 1000 + (i % 71) * 13, y: 2000 - (i % 53) * 11, size: 20 + (i % 17) });
    const s: RingScene[] = [];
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
function runRingScene(proto: RingProto, scene: RingScene): { ret: unknown; log: unknown[][] } {
    const log: unknown[][] = [];
    const gl = new Proxy({} as Record<string, unknown>, {
        get(_t, k) {
            if (typeof k !== 'string') return undefined;
            if (/^[A-Z][A-Z0-9_]*$/.test(k)) return 'GL_' + k;
            return (...a: unknown[]) => {
                if (k === 'bufferSubData' && a.length > 3) {
                    const typed = a[2] as { subarray(start: number, end?: number): unknown };
                    a = [a[0], a[1], typed.subarray(a[3] as number, a[4] ? (a[3] as number) + (a[4] as number) : undefined)];
                }
                log.push(([k] as unknown[]).concat(a.map(plain)));
            };
        }
    });
    const own = Object.assign({
        gridGl: gl,
        gridGlSolidRingData: new Float32Array(5000 * 8),
        gridGlDashedRingData: new Float32Array(5000 * 8),
        _elMapPointA: {},
        /* a fixed colour parser (not part of the consolidation): #rrggbb, else the fallback */
        parseWebGLOverlayColor(hex: string, fallback: string) {
            const m = (/^#([0-9a-f]{6})$/i.exec(hex) || /^#([0-9a-f]{6})$/i.exec(fallback))!;
            const n = parseInt(m[1], 16);
            return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, 1];
        },
        ensureGridHelperRings() { return scene.ready !== false; },
        _drawCanvasRingsFallback(players: unknown[], so: unknown, c: unknown, _a: unknown, _sm: unknown, _lw: unknown, dashed: unknown) { log.push(['canvasFallback', players.length, so, c, dashed]); return 'canvas'; },
        /* a deformed map: the render point is not the cell point */
        getLegendWorldAttachedRenderPoint(x: number, y: number, out?: { x?: number; y?: number }) { const o = out || {}; o.x = x + 0.5; o.y = y - 0.25; return o; }
    } as Record<string, unknown>, scene.view);
    /* programs, uniforms, buffers and VAOs of gridGl: named tokens */
    const self = new Proxy(own, {
        get(t, k) {
            if (typeof k === 'string' && k in t) return t[k];
            if (typeof k === 'string' && k in proto) return proto[k];
            if (typeof k === 'string' && /^grid/.test(k)) return 'T_' + k;
            return undefined;
        },
        set(t, k, v) { if (typeof k === 'string') t[k] = v; return true; }
    });
    const fn = scene.dashed ? proto.drawWebGLDashedRingsBatch : proto.drawWebGLRingsBatch;
    const ret = fn.apply(self, ([scene.players] as unknown[]).concat(scene.args) as [players: (RingPlayer | null)[], ...args: unknown[]]);
    return { ret: ret, log: log };
}

/* ---- DUP-02/NET-01: LM.sendBuffer / sendMessage ---- */
function sendSteps(): SendStep[] {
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
function runSendSteps(parts: readonly string[], steps: readonly SendStep[], prelude?: string): { name: string; sent: string[]; key: number; error: string }[] {
    const out: { name: string; sent: string[]; key: number; error: string }[] = [];
    for (const st of steps) {
        const win = { disableIntegrity: !!st.state.disableIntegrity };
        const ctx = { window: win, console: { log() { }, warn() { }, error() { } }, DataView, ArrayBuffer, Uint8Array, Math, Number };
        vm.createContext(ctx);
        if (prelude) vm.runInContext(prelude, ctx);
        const lm = vm.runInContext('({' + parts.join(',\n') + '})', ctx) as {
            clientKey: number;
            sendMessage(view: DataView): void;
        };
        const sent: string[] = [];
        const sock = { readyState: st.state.readyState === undefined ? 1 : st.state.readyState, OPEN: 1, send(d: ArrayBuffer | ArrayBufferView) { sent.push(Buffer.from(d as ArrayBuffer).toString('hex')); } };
        Object.assign(lm, { socket: 'socket' in st.state ? st.state.socket : sock, serverType: st.state.serverType || '', connectionOpened: !!st.state.connectionOpened,
            connectionIntegrity: st.state.connectionIntegrity !== false, clientKey: st.state.clientKey || 0 });
        let view: DataView;
        if (st.sub) {
            const big = new ArrayBuffer(st.bytes.length + 3);
            new Uint8Array(big).set([0xaa].concat(st.bytes, [0xbb, 0xbb]));
            view = new DataView(big, 1, st.bytes.length);
        } else {
            view = new DataView(new ArrayBuffer(st.bytes.length));
            st.bytes.forEach((b, i) => view.setUint8(i, b));
        }
        let error = '';
        try { lm.sendMessage(view); } catch (e: unknown) { error = String(e && e instanceof Error ? e.message : e); }
        out.push({ name: st.name, sent: sent, key: lm.clientKey, error: error });
    }
    return out;
}

/* ---- DUP-06: skin kinds ---- */
function skinIds(): (string | null)[] {
    return ['', null, '%empty', 'skin_empty', 'https://i.imgur.com/a.png', 'https://x.test/a.webm', 'data:image/png;base64,AA', '12345', '%custom_ab', 'custom_ab',
        'skin_custom_ab_cd', '%alien_kid_level_2', 'skin_choco_golem_level_1', '%doge', 'skin_doge', 'doge', 'Doge', '%Doge', '%kraken', 'skin_kraken',
        '%fungi_warlord', 'skin_unknown_thing', 'mycustomthing', 'unknown'];
}
const SKIN_CONFIG = [{ productId: 'skin_doge', image: 'Doge.png' }, { productId: 'skin_kraken', image: 'uses_spine' }, { productId: 'skin_fungi_warlord', image: 'fungi_warlord .png' }];
const SKIN_SPINE = { skin_kraken: 'Kraken' };
/* o.stubSrc: source defining _lmSkinRes() (the engine stand-in, resolver absent);
 * o.resolverSrc: a skinresolver.js source (loaded after the registry of this tree) */
function runSkinKinds(o: SkinKindsOpts, ids: readonly (string | null)[]): { kind: unknown; url: unknown }[] {
    const ctx: Record<string, unknown> = { console, URL, Map, Set, LM_CUSTOM_SKINS_CDN: 'https://cdn.test/custom', _lmSkinResAsked: 1, document: { currentScript: null } };
    ctx.window = ctx;
    vm.createContext(ctx);
    let R: {
        buildVanillaMap(cfg: unknown, spine: unknown): unknown;
        classify(id: string | null): unknown;
        idUrl(id: string | null): string;
    };
    if (o.resolverSrc) {
        vm.runInContext(fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'skinregistry.js'), 'utf8'), ctx);
        vm.runInContext(o.resolverSrc, ctx);
        R = ctx.LMSkinResolver as typeof R;
    } else {
        vm.runInContext(o.stubSrc || '', ctx);
        R = vm.runInContext('_lmSkinRes()', ctx) as typeof R;
    }
    ctx.VanillaSkinUrlMap = R.buildVanillaMap(SKIN_CONFIG, SKIN_SPINE);
    const safe = (f: () => unknown): unknown => { try { return f(); } catch (_e) { return 'throws'; } };
    return ids.map((id) => ({ kind: safe(() => R.classify(id)), url: safe(() => R.idUrl(id) || '') }));
}

/* ---- PERF-JELLY: jelly perimeters after N frames (packed point storage) ---- */
function runJellyFrames(J: JellyHarness, B: BenchDenseMod, engine: string, frames: number): { engine: string; frames: number; points: number; values: number; sha1: string; head: number[] } {
    J.setEngine(engine);
    J.setRandomSeed(29);
    const cells = B.makeScene(J, 400, 150, 4242);
    const pairs: [JellyCell, JellyCell][] = [];
    for (let i = 0; i + 1 < cells.length && pairs.length < 12; i++) {
        const a = cells[i], b = cells[i + 1];
        if (!a.isFood && !b.isFood && a.x === b.x && a.y === b.y && a.size === b.size) { pairs.push([a, b]); i++; }
    }
    pairs.forEach((p, k) => p.forEach((c) => { c.spectator = 1 + (k & 1); c._lmGen = 1; c._lmRawId = 500 + k; }));
    const scales = [0.35, 0.3, 0.42, 0.5, 0.33];
    const scratch: JellyCell[] = [];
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
    const v: number[] = [];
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
function worldWalk(core: string): string {
    core = core.replace(/\r\n/g, '\n');
    const lay = block(core, '        _lmWuLay: {'), walk = block(core, '        _lmWorldWalk(view, offset, onRec, lay) {');
    if (!lay || !walk) throw new Error('_lmWuLay / _lmWorldWalk not found');
    /* the reader _lmWorldWalk wraps (protocols/world-reader.js), from the same rebuilt core */
    const reader = block(core, 'function lmWalkWorldLayout(view, offset, onRec, lay) {');
    if (!reader) throw new Error('lmWalkWorldLayout not found');
    return '(function () {\n' + reader + '\nreturn ({' + lay.trim() + ',\n' + walk.trim() + '});\n})()';
}
const wu16 = (v: number): number[] => [v & 255, v >> 8 & 255], wu32 = (v: number): number[] => [v & 255, v >> 8 & 255, v >> 16 & 255, v >>> 24 & 255];
const wuStr = (s: string): number[] => [...Buffer.from(s, 'utf8'), 0];
function wuRecord(fam: string, r: WuRecordSpec): number[] {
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
function wuBody(fam: string, p: WuBodySpec): Buffer {
    const out = wu16(p.eats.length);
    for (const e of p.eats) out.push(...wu32(e[0]), ...wu32(e[1]));
    for (const r of p.recs) out.push(...wuRecord(fam, r));
    out.push(...wu32(0));
    if (fam === 'garix') { for (const r of p.recs2 || []) out.push(...wuRecord(fam, r)); out.push(...wu32(0)); }
    out.push(...wu16(p.rems.length));
    for (const id of p.rems) out.push(...wu32(id));
    return Buffer.from(out);
}
function wuRand(seed: number): { rnd: () => number; ri: (n: number) => number } {
    let s = seed >>> 0;
    const rnd = (): number => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
    return { rnd, ri: (n: number) => Math.floor(rnd() * n) };
}
function wuRandRec(fam: string, R: { rnd: () => number; ri: (n: number) => number }, ids?: readonly number[]): WuRecordSpec {
    let flags = 0;
    for (const f of [1, 2, 4, 8, 16, 32, 64, 128]) if (R.rnd() < 0.35) flags |= f;
    if (fam === 'legacy6') flags &= ~0xC0;
    return { id: ids ? ids[R.ri(ids.length)] : 1 + R.ri(1e6), x: R.ri(14000) - 7000, y: R.ri(14000) - 7000, size: 10 + R.ri(300), flags,
        ext: [0, 1, 2, 4, 8, 6, 13][R.ri(7)], name: ['', 'a', 'Bob', 'ναμε'][R.ri(4)], skin: ['', 'x', '%gold'][R.ri(3)], z: ['', 'zz'][R.ri(2)] };
}
/* malformed variants of a whole body: every cut, the eat and the remove count + 1, bytes after the end */
function wuVariants(b: Buffer, R: { rnd: () => number; ri: (n: number) => number }, nRem: number): { kind: string; b: Buffer }[] {
    const v: { kind: string; b: Buffer }[] = [{ kind: 'whole', b }, { kind: 'trail', b: Buffer.concat([b, Buffer.from([1, 2, 3])]) }];
    for (let n = 0; n < b.length; n++) v.push({ kind: 'cut', b: b.slice(0, n) });
    const e = Buffer.from(b); e[0] = (e[0] + 1) & 255; v.push({ kind: 'eat+1', b: e });
    const r = Buffer.from(b), k = b.length - 2 - 4 * nRem;
    if (k >= 0) { r[k] = (r[k] + 1) & 255; v.push({ kind: 'rem+1', b: r }); }
    const f = Buffer.from(b), i = R.ri(b.length); f[i] = R.ri(256); v.push({ kind: 'flip', b: f });
    return v;
}
const WU_FAMS = ['agar', 'legacy6', 'legacy', 'garix', 'sigmally'] as const;
function walkCorpus(): WuCorpusItem[] {
    const list: WuCorpusItem[] = [];
    WU_FAMS.forEach((fam, fi) => {
        const R = wuRand(1000 + fi), bodies: WuBodySpec[] = [];
        for (let i = 0; i < 60; i++) {
            const p: WuBodySpec = { eats: [], recs: [], recs2: [], rems: [] };
            for (let n = R.ri(3); n--;) p.eats.push([1 + R.ri(999), 1 + R.ri(999)]);
            for (let n = R.ri(4); n--;) p.recs.push(wuRandRec(fam, R));
            if (fam === 'garix') for (let n = R.ri(3); n--;) p.recs2!.push(wuRandRec(fam, R));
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
function walkEnd(walker: { _lmWorldWalk(u8: Uint8Array, offset: number, onRec: null, lay: unknown): number }, lay: unknown, u8: Uint8Array, offset: number): number {
    const r = walker._lmWorldWalk(u8, offset, null, lay);
    return r < 0 ? -1 : r + 2 + 4 * (u8[r] | u8[r + 1] << 8);
}
function walkDigest(corpus: readonly WuCorpusItem[], end: (b: Buffer) => number): Record<string, WuWalkDigest> {
    const out: Record<string, WuWalkDigest> = {};
    for (const fam of WU_FAMS) {
        const items = corpus.filter((c) => c.fam === fam), v = Int32Array.from(items.map((c) => end(c.b)));
        out[fam] = { n: items.length, accepted: v.filter((x) => x >= 0).length, sha1: crypto.createHash('sha1').update(Buffer.from(v.buffer)).digest('hex') };
    }
    return out;
}

function spectWorldEnv(core: string, spectSrc: string, withWalk?: boolean): SpectWorldContext {
    core = core.replace(/\r\n/g, '\n');
    const slice = (from: string, to: string, plus?: boolean): string => {
        const a = core.indexOf(from), b = core.indexOf(to, a + 1);
        if (a < 0 || b < 0) throw new Error('not found in ogario.v4.js: ' + (a < 0 ? from : to));
        return core.slice(a, b + (plus ? to.length : 0));
    };
    const g: Record<string, unknown> = { console: { log() { }, warn() { }, error() { } }, Date, Math, JSON, Buffer, Map, Set, Array, Float64Array, Int32Array, RangeError, Uint8Array, DataView, ArrayBuffer };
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
    if (withWalk) Object.assign(g.LM as Record<string, unknown>, vm.runInContext(worldWalk(core), g) as Record<string, unknown>);
    vm.runInContext(spectSrc.replace(/\r\n/g, '\n') + '\nthis.Spect = Spect;', g);
    return g as unknown as SpectWorldContext;
}
const WU_SPECT: SpectKind[] = [
    { name: 'agar.io', serverType: 'agario', integrity: true, fam: 'agar' },
    { name: 'Expanding Land', serverType: 'expandingland', integrity: false, fam: 'agar' },
    { name: 'MultiOgar (no integrity)', serverType: undefined, integrity: false, fam: 'legacy6' },
    { name: 'private', serverType: 'private', integrity: false, fam: 'legacy6' },
    { name: 'imsolo (owner / party records)', serverType: 'imsolo', integrity: false, fam: 'legacy' },
    { name: 'Garix', serverType: 'garix', integrity: false, fam: 'garix' }
];
function spectScenes(): SpectScene[] {
    const list: SpectScene[] = [];
    WU_SPECT.forEach((k, ki) => {
        const R = wuRand(77 + ki), fam = k.fam;
        const ext = fam === 'agar' ? 128 : 0;
        const first: WuRecordSpec[] = [{ id: 100, x: 1000, y: 1000, size: 60, flags: 2 | 8 | ext, ext: 0, rgb: [200, 40, 40], name: 'alice' },
            { id: 101, x: 1500, y: 900, size: 12, flags: 2 | ext, ext: 1, rgb: [40, 200, 40] },
            { id: 102, x: 2000, y: 2000, size: 100, flags: 1 | 2, ext: 0, rgb: [30, 255, 30] }];
        const base = wuBody(fam, { eats: [], recs: first, recs2: [], rems: [] });
        for (let i = 0; i < 8; i++) {
            const p: WuBodySpec = { eats: [], recs: [], recs2: [], rems: [] };
            if (R.rnd() < 0.5) p.eats.push([100, 101]);
            for (let n = R.ri(4); n--;) p.recs.push(wuRandRec(fam, R, [100, 101, 102, 103 + i]));
            if (fam === 'garix') for (let n = R.ri(2); n--;) p.recs2!.push(wuRandRec(fam, R, [200 + i]));
            if (R.rnd() < 0.5) p.rems.push(102);
            const b = wuBody(fam, p);
            const vs = i < 2 ? wuVariants(b, R, p.rems.length) : [{ kind: 'whole', b }];
            for (const v of vs) list.push({ name: k.name + ' #' + i + ' ' + v.kind, kind: k, base, pkt: v.b, whole: v.kind === 'whole' || v.kind === 'trail' });
        }
    });
    return list;
}
function runSpectScene(g: SpectWorldContext, sc: SpectScene, gen: number): { ret: boolean; threw: boolean; changed: boolean; bad: number; sha1: string } {
    const LM = g.LM;
    vm.runInContext('if (typeof lmObsResetAll === "function") lmObsResetAll(); LM.cells = []; LM.food = []; LM.viruses = []; LM.foodMulti = []; LM.playerCells = []; LM.playerCellsMulti = []; LM.removedCells = []; LM.indexedCells = {}; LM.cellcolors = {}; window.spects = [];', g);
    LM.serverType = sc.kind.serverType;
    const sp = Object.create(g.Spect.prototype) as {
        updateCells(buf: Buffer, off: number): boolean;
        _lmFeedOk(): boolean;
        _lmTileSync(): void;
        _lmBadUpdates?: number;
    };
    Object.assign(sp, { number: 1, player: false, integrity: sc.kind.integrity, active: false, foodCalibrated: true, nick: '', playerCellIDs: [], time: 0, connectionGeneration: gen, _lmAnchors: [] });
    sp._lmFeedOk = function () { return true; };
    sp._lmTileSync = function () { };
    g.spects.push(sp);
    try { sp.updateCells(sc.base, 0); } catch (_e) { /* (the first world of a kind this parser cannot read) */ }
    const world = (): string => {
        const ic = LM.indexedCells, cells = Object.keys(ic).sort().map((k) => {
            const c = ic[k];
            return [k, c.targetX, c.targetY, c.targetSize, !!c.removed, c.accID, c.targetNick, c.color, c.skin, !!c.isFood, !!c.isVirus, !!c.isEjected, c._lmRawColor, c._lmServerColor];
        });
        return JSON.stringify({ cells, n: [LM.cells.length, LM.foodMulti.length, LM.removedCells.length, LM.viruses.length], colors: LM.cellcolors });
    };
    const before = world(), bad0 = sp._lmBadUpdates || 0;
    let ret: unknown, threw = false;
    try { ret = sp.updateCells(sc.pkt, 0); } catch (_e) { threw = true; }
    const after = world();
    return { ret: ret === true, threw, changed: after !== before, bad: (sp._lmBadUpdates || 0) - bad0, sha1: crypto.createHash('sha1').update(after).digest('hex').slice(0, 12) };
}

/* ---------- archived Legend Clan sources (#114 AG): players registry, Manifest V2 background page, web client ----------
 * Synthetic stand-ins only: no network, no extension API, no archived server. Every observation is
 * JSON-normalised (what JSON.stringify keeps), not a descriptor or prototype comparison. */
type LcFn = () => void;
interface LcEvent { data: unknown }
interface LcRegistry { update(state: unknown): void; list(): string }
interface LcClientApi {
    server: string;
    isOpen: boolean;
    connect(onOpen: LcFn, onClose: LcFn, onMessage: (evt: LcEvent) => void): void;
    onOpen(): void;
    onClose(): void;
    onMessage(evt: LcEvent): void;
    send(data: unknown): void;
}
interface LcSocket { onopen?: LcFn; onclose?: LcFn; onmessage?: (evt: LcEvent) => void; send(data: string): void }
interface LcClientScene { c: LcClientApi; sockets: LcSocket[]; connect(label: string): void; err(fn: LcFn): void }
const lcNorm = (x: unknown): unknown => JSON.parse(JSON.stringify(x)) as unknown;
function lcRun(src: string, context: Record<string, unknown>): vm.Context {
    const ctx = vm.createContext(context);
    vm.runInContext(src, ctx);
    return ctx;
}
/* updated_at is always 2026-01-01 */
class LcClock extends Date { constructor() { super('2026-01-01T00:00:00Z'); } }
function lcRegistry(src: string): LcRegistry {
    const module: { exports: unknown } = { exports: {} };
    lcRun(src, { module, exports: module.exports, Date: LcClock });
    return module.exports as LcRegistry;
}
const LC_KEYS: readonly (string | number)[] = ['a', 'b', 'constructor', 'toString', '0', '2', '10', '', 0, 1, -1, '\u00e9', '\u03b1'];
const LC_DATA: readonly Record<string, unknown>[] = [{}, { nickname: 'fixture', tag: 'demo' }, { updated_at: 'old', nested: { x: 1 } }, { n: null, a: [1, 2] }];
const LC_SEQUENCES: readonly (readonly (string | number)[])[] = [[1, 2, 1], ['x', 'y', 'x'], ['10', '2', '1'], ['constructor', 'toString', 'a']];
/* each id with each record (list, the record as mutated, the export names), id sequences, the empty list */
function lcPlayersObservations(src: string): unknown[] {
    const out: unknown[] = [];
    for (const id of LC_KEYS) for (const data of LC_DATA) {
        const r = lcRegistry(src), d = JSON.parse(JSON.stringify(data)) as Record<string, unknown>;
        r.update({ id, data: d });
        out.push(lcNorm([r.list(), d, Object.keys(r)]));
    }
    for (const ids of LC_SEQUENCES) {
        const r = lcRegistry(src), snap: string[] = [];
        for (let i = 0; i < ids.length; i++) { r.update({ id: ids[i], data: { n: i } }); snap.push(r.list()); }
        out.push(lcNorm(snap));
    }
    out.push(lcNorm(lcRegistry(src).list()));
    return out;
}
/* inputs the TypeScript registry rejects with a TypeError (the old one wrote or threw unpredictably) */
function lcRejectedStates(): unknown[] {
    return [{ id: '__proto__', data: {} }, { id: 'a', data: null }, { id: 'a', data: [] }, { id: {}, data: {} }, null];
}
function lcBackground(src: string, order: readonly string[], repeat: number): unknown {
    const hook: { install: LcFn | null } = { install: null };
    const queue: [string, LcFn][] = [], trace: unknown[] = [];
    function PageStateMatcher(this: { value?: unknown }, v: unknown): void { this.value = v; trace.push(['matcher', v]); }
    function ShowPageAction(): void { trace.push('action'); }
    const chrome = {
        runtime: { onInstalled: { addListener(fn: LcFn): void { trace.push('registered'); hook.install = fn; } } },
        storage: { sync: { set(v: unknown, fn: LcFn): void { trace.push(['set', v]); queue.push(['storage', fn]); } } },
        declarativeContent: {
            PageStateMatcher, ShowPageAction,
            onPageChanged: {
                removeRules(ids: unknown, fn: LcFn): void { trace.push(['remove', ids]); queue.push(['remove', fn]); },
                addRules(r: unknown): void { trace.push(['rules', r]); }
            }
        }
    };
    lcRun(src, { chrome, console: { log: (...v: unknown[]) => trace.push(['log', ...v]) } });
    for (let i = 0; i < repeat; i++) {
        if (!hook.install) throw Error('background page registered no onInstalled listener');
        hook.install();
        for (const name of order) {
            const at = queue.findIndex(e => e[0] === name);
            if (at < 0) throw Error('no pending ' + name + ' callback');
            queue.splice(at, 1)[0][1]();
        }
    }
    return lcNorm(trace);
}
/* both callback orders (storage first, rule removal first), installed 0 to 3 times */
function lcBackgroundObservations(src: string): unknown[] {
    const out: unknown[] = [];
    for (const order of [['storage', 'remove'], ['remove', 'storage']]) for (const repeat of [0, 1, 2, 3]) out.push(lcBackground(src, order, repeat));
    return out;
}
function lcClient(src: string, scenario: (s: LcClientScene) => void): unknown {
    const trace: unknown[] = [], sockets: LcSocket[] = [];
    class WS implements LcSocket {
        constructor(url: string) { trace.push(['new', url]); sockets.push(this); }
        send(data: string): void { trace.push(['send', data]); }
    }
    const ctx = lcRun(src, { WebSocket: WS, console: { log: (...v: unknown[]) => trace.push(['log', ...v]) } });
    const c = (ctx as { client: LcClientApi }).client;
    const connect = (label: string): void => c.connect(
        function (this: unknown): void { trace.push([label, 'open', this === c, c.isOpen]); },
        function (this: unknown): void { trace.push([label, 'close', this === c, c.isOpen]); },
        function (this: unknown, e: LcEvent): void { trace.push([label, 'message', this === c, e.data]); });
    const err = (fn: LcFn): void => { try { fn(); } catch (e: unknown) { trace.push(['error', (e as Error).name]); } };
    scenario({ c, sockets, connect, err });
    return lcNorm([trace, c.isOpen, c.server, Object.keys(c), (ctx as { ws: unknown }).ws === null]);
}
const LC_CLIENT_SCENES: readonly ((s: LcClientScene) => void)[] = [
    ({ c, err }) => err(() => c.send('before')),
    ({ c, err }) => err(() => c.onOpen()),
    ({ c, err }) => err(() => c.onClose()),
    ({ c, err }) => err(() => c.onMessage({ data: 'x' })),
    ({ connect }) => connect('a'),
    ({ connect, sockets }) => { connect('a'); sockets[0].onopen!(); sockets[0].onmessage!({ data: 'x' }); sockets[0].onclose!(); },
    ({ connect, sockets, c }) => { connect('a'); sockets[0].onopen!(); connect('b'); sockets[0].onclose!(); sockets[1].onopen!(); c.send({ n: 1 }); },
    ({ connect, c }) => { c.server = 'ws://fixture.invalid/'; connect('a'); c.send(undefined); },
    ({ connect, sockets }) => { connect('a'); sockets[0].onclose!(); sockets[0].onopen!(); },
    ({ connect, c, err }) => { connect('a'); const circular: { ref?: unknown } = {}; circular.ref = circular; err(() => c.send(circular)); }
];
const LC_SEND_DATA: readonly unknown[] = [null, undefined, false, true, 0, 42, '', 'hello', [], [1, 2], {}, { x: '\u03b1' }];
/* calls before connect, socket events (stale ones included), reconnects, a server change and payloads */
function lcClientObservations(src: string): unknown[] {
    const out: unknown[] = LC_CLIENT_SCENES.map(s => lcClient(src, s));
    for (const data of LC_SEND_DATA) out.push(lcClient(src, ({ connect, c }) => { connect('a'); c.send(data); }));
    return out;
}

const api = { block, method, fixture, ringScenes, runRingScene, sendSteps, runSendSteps, skinIds, runSkinKinds, runJellyFrames,
    worldWalk, wuBody, walkCorpus, walkEnd, walkDigest, spectWorldEnv, spectScenes, runSpectScene,
    lcRegistry, lcPlayersObservations, lcRejectedStates, lcBackgroundObservations, lcClientObservations };
export = api;
