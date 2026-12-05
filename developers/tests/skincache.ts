/* Skin cache checks: the WebGL skin layer reuse (least recently drawn layer, never one drawn in
 * this or the previous frame), the CPU skin cache eviction (URL count and byte budget, only
 * entries that hold images), the download queue cap and the one skin lookup of the GPU cell
 * packer and jelly resolver (the real renderer, no GPU context). The helpers are taken from
 * ogario/ogario.v4.js.
 * node developers/tests/skincache.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import differential = require('./lib/differential');
import vm = require('vm');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const glbatch = require('./glbatch.js') as {
    rendererFactory(src: string): { factory: string; defaults: string };
};

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js')));
/* per skin canvas purpose the customSkinsCache suffix and the bit in a job's want (app-skin-jobs.js
 * lmSkinSuffix, lmSkinWant; #74 PX-SKIN-VARIANT-DEMAND), for the sandboxes the skin canvas methods run in */
const skinJobsJs = _lmReadSource('LMexpress/engine/core/app/app-skin-jobs.js');
const skinTable = <T>(name: string): T => {
    const m = new RegExp('const ' + name + '\\s*=\\s*(\\{[\\s\\S]*?\\});').exec(skinJobsJs);
    if (!m) throw Error(name + ' not found');
    return new Function('return ' + m[1])() as T;
};
const lmSkinSuffix = skinTable<Record<string, string>>('lmSkinSuffix'), lmSkinWant = skinTable<Record<string, number>>('lmSkinWant');
function grab(name: string): string {
    const m = new RegExp('^(?:    )?function ' + name + '\\(', 'm').exec(src);
    if (!m) throw Error(name + ' not found');
    const j = src.indexOf('{', m.index);
    let d = 0;
    for (let k = j; k < src.length; k++) {
        if (src[k] === '{') d++;
        else if (src[k] === '}' && !--d) return src.slice(m.index, k + 1);
    }
    throw Error(name + ' unclosed');
}
interface LayerOwner { keys: string[] }
interface LayerState { next: number; max: number; used: number[]; owner: Array<LayerOwner | null> }
interface QueueJob { id?: string; prio: boolean }
interface SkinCacheCtx {
    lmSkinLayersNew?(n: number): LayerState;
    lmSkinLayerPick?(st: LayerState, frame: number): number;
    lmSkinLayerTake?(st: LayerState, l: number, owner: LayerOwner, frame: number): LayerOwner | null;
    lmSkinLayerTouch?(st: LayerState | null, l: number, frame: number): void;
    lmSkinCachePickEvict?(entries: Array<[string, number, number]>, now: number, maxUrls: number, maxBytes: number, activeWindow: number): string[];
    lmSkinBytes?(imgs: Array<{ width?: number; height?: number; naturalWidth?: number; naturalHeight?: number } | null>): number;
    lmSkinByteBudget?(mem: number | undefined): number;
    lmSkinQueueTrim?(q: QueueJob[], max: number): QueueJob[];
    lmSkinUnpremulLut?(): Uint8Array;
}
const C: SkinCacheCtx = {};
vm.createContext(C);
vm.runInContext(['lmSkinLayersNew', 'lmSkinLayerPick', 'lmSkinLayerTake', 'lmSkinLayerTouch',
    'lmSkinCachePickEvict', 'lmSkinBytes', 'lmSkinByteBudget', 'lmSkinQueueTrim', 'lmSkinUnpremulLut'].map(grab).join('\n'), C);
let failed = 0;
/* checks that wait for promises: run in order before the summary */
const asyncChecks: Array<() => Promise<void>> = [];
const check = (name: string, ok: boolean, extra?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || extra === undefined ? '' : '  [' + extra + ']'));
    if (!ok) failed++;
};

/* ---- GPU layers ---- */
let st = C.lmSkinLayersNew!(4);
const order: number[] = [];
for (let f = 1; f <= 4; f++) {
    const l = C.lmSkinLayerPick!(st, f);
    order.push(l);
    C.lmSkinLayerTake!(st, l, { keys: ['s' + f] }, f);
}
check('free layers are handed out in order 0..n-1 (as before)', order.join() === '0,1,2,3' && st.next === 4);
/* frame 5: skins 1..4 were drawn in frames 1..4; layer 0 (frame 1) is the oldest */
check('full: the least recently drawn layer is reused', C.lmSkinLayerPick!(st, 5) === 0);
C.lmSkinLayerTouch!(st, 0, 5);
check('a layer drawn again is no longer the oldest', C.lmSkinLayerPick!(st, 6) === 1);
const prev = C.lmSkinLayerTake!(st, 1, { keys: ['s5'] }, 6);
check('taking a used layer returns the previous owner (only its keys are forgotten)', !!(prev && prev.keys[0] === 's2' && st.owner[1]!.keys[0] === 's5'));
check('pick does not change anything by itself', C.lmSkinLayerPick!(st, 6) === C.lmSkinLayerPick!(st, 6));

/* every layer drawn in this or the previous frame: nothing is reused */
st = C.lmSkinLayersNew!(3);
for (let i = 0; i < 3; i++) C.lmSkinLayerTake!(st, C.lmSkinLayerPick!(st, 10), { keys: [] }, 10);
C.lmSkinLayerTouch!(st, 0, 11); C.lmSkinLayerTouch!(st, 1, 11);
check('layers drawn in the previous frame are kept', C.lmSkinLayerPick!(st, 11) === -1);
check('...and in the current frame', C.lmSkinLayerPick!(st, 11) === -1);
check('a layer last drawn two frames ago can be reused', C.lmSkinLayerPick!(st, 12) === 2);
check('touch never moves a layer back in time', (C.lmSkinLayerTouch!(st, 0, 3), st.used[0] === 11));
check('touch ignores -1 and a missing state', (C.lmSkinLayerTouch!(st, -1, 20), C.lmSkinLayerTouch!(null, 0, 20), true));

/* rotating more skins than layers: one upload per new skin, never a full reset */
st = C.lmSkinLayersNew!(128);
let uploads = 0, frame = 0, resets = 0;
const where: Record<string, number> = {};
for (let round = 0; round < 3; round++) {
    for (let s = 0; s < 200; s++) {
        frame++;
        const key = 'skin' + s;
        if (where[key] === undefined) {
            const l = C.lmSkinLayerPick!(st, frame);
            if (l < 0) continue;
            const old = C.lmSkinLayerTake!(st, l, { keys: [key] }, frame);
            if (old) old.keys.forEach(k => { if (where[k] === l) delete where[k]; });
            where[key] = l;
            uploads++;
        } else C.lmSkinLayerTouch!(st, where[key], frame);
    }
}
const layersInUse = new Set(Object.values(where));
check('200 rotating skins: 128 mapped, each to its own layer', Object.keys(where).length === 128 && layersInUse.size === 128 && resets === 0);
check('200 rotating skins: one upload per skin shown again (600), no mass re-upload', uploads === 600);
/* fewer skins than layers: nothing is ever evicted */
st = C.lmSkinLayersNew!(128);
let evicted = 0;
for (let f = 1; f <= 1000; f++) {
    const l = C.lmSkinLayerPick!(st, f);
    if (st.next < 100 && C.lmSkinLayerTake!(st, l, { keys: ['k' + f] }, f)) evicted++;
    for (let i = 0; i < st.next; i++) C.lmSkinLayerTouch!(st, i, f);
}
check('under 128 skins: no layer is ever reused', evicted === 0 && st.next === 100);

/* ---- CPU skin cache ---- */
const MB = 1048576;
const ent = (n: number, t0: number, bytes: number): Array<[string, number, number]> => Array.from({ length: n }, (_, i) => ['u' + i, t0 + i, bytes]);
check('within both limits: nothing dropped', C.lmSkinCachePickEvict!(ent(400, 0, MB), 100000, 400, 1024 * MB, 1000).length === 0);
let drop = C.lmSkinCachePickEvict!(ent(450, 0, MB), 100000, 400, 1024 * MB, 1000);
check('over the URL limit: oldest dropped down to 90% (360 left)', drop.length === 90 && drop[0] === 'u0' && drop[89] === 'u89');
drop = C.lmSkinCachePickEvict!(ent(450, 99500, MB), 100000, 400, 1024 * MB, 1000);
check('entries used in the last second (on screen) are never dropped', drop.length === 0);
drop = C.lmSkinCachePickEvict!(ent(450, 98940, MB), 100000, 400, 1024 * MB, 1000);
check('...only the ones idle longer than that', drop.length === 61 && drop.every(u => +u.slice(1) <= 60));
drop = C.lmSkinCachePickEvict!(ent(200, 0, 3 * MB), 100000, 400, 384 * MB, 1000);
check('over the byte budget with fewer URLs: dropped until under 90% of it', drop.length === 85 && (200 - 85) * 3 * MB <= 384 * MB * 0.9);
const mixed: Array<[string, number, number]> = [['old', 10, MB], ['new', 900, MB], ['mid', 500, MB]];
check('least recently used first, whatever the input order', C.lmSkinCachePickEvict!(mixed, 100000, 2, 1e12, 1000).join() === 'old,mid');
const protectedMix: Array<[string, number, number]> = [['recent', 901, MB], ['tieB', 100, MB], ['boundary', 900, MB], ['tieA', 100, MB], ['future', 1100, MB]];
check('idle selection preserves ties and exact idle boundary', C.lmSkinCachePickEvict!(protectedMix, 1000, 1, 1e12, 100).join() === 'tieB,tieA,boundary');
check('eviction selection does not reorder input', protectedMix.map(e => e[0]).join() === 'recent,tieB,boundary,tieA,future');
const invalidTimes: Array<[string, number, number]> = [['first', NaN, MB], ['protected', 950, MB], ['old', 100, MB]];
check('invalid timestamps retain legacy sort and eviction semantics', C.lmSkinCachePickEvict!(invalidTimes, 1000, 1, 1e12, 100).join() === 'first,old');
const crowded = ent(400, 900, MB);
for (let i = 0; i < 20; i++) crowded[i][1] = i;
check('mostly protected cache evicts only 20 eligible entries', C.lmSkinCachePickEvict!(crowded, 1000, 350, 1e12, 200).join() === crowded.slice(0, 20).map(e => e[0]).join());
const shared = { width: 512, height: 512 };
check('byte estimate: an object stored under two keys counts once', C.lmSkinBytes!([shared, shared, { naturalWidth: 256, naturalHeight: 256 }, null]) === (512 * 512 + 256 * 256) * 4);
check('byte estimate: an image not decoded yet counts 0', C.lmSkinBytes!([{ width: 0, height: 0 }]) === 0);
check('budget from deviceMemory, clamped', C.lmSkinByteBudget!(4) === 384 * MB && C.lmSkinByteBudget!(0.5) === 256 * MB && C.lmSkinByteBudget!(32) === 768 * MB);
check('budget without deviceMemory: 384 MB', C.lmSkinByteBudget!(undefined) === 384 * MB && C.lmSkinByteBudget!(NaN) === 384 * MB);

/* ---- download queue ---- */
const q: QueueJob[] = [];
for (let i = 0; i < 5; i++) q.push({ id: 'p' + i, prio: true });
for (let i = 0; i < 300; i++) q.push({ id: 'n' + i, prio: false });
const dropped = C.lmSkinQueueTrim!(q, 200);
check('queue cap: trimmed to the cap', q.length === 200 && dropped.length === 105);
check('queue cap: oldest normal tasks dropped first, priority kept', dropped[0].id === 'n0' && dropped[104].id === 'n104' && q.filter(t => t.prio).length === 5);
check('queue cap: newest tasks kept in order', q[q.length - 1].id === 'n299' && q[5].id === 'n105');
const all = C.lmSkinQueueTrim!(q, 0);
check('server change: every waiting normal task dropped, priority ones kept', all.length === 195 && q.length === 5 && q.every(t => t.prio));
check('under the cap: nothing dropped', C.lmSkinQueueTrim!([{ prio: false }], 200).length === 0);

/* colour table of the GPU skin upload (the browser's CPU conversion of premultiplied pixels; every
 * value is checked against the browser in developers/tests/glbatch.js): opaque pixels keep their
 * colour, transparent ones are black, and colours grow with the premultiplied value */
const lut = C.lmSkinUnpremulLut!();
let lutOk = lut.length === 65536, lutMono = true;
for (let p = 0; p < 256; p++) lutOk = lutOk && lut[255 * 256 + p] === p && lut[p] === 0;
for (let a = 1; a < 256; a++) for (let p = 1; p < 256; p++) if (lut[a * 256 + p] < lut[a * 256 + p - 1]) lutMono = false;
check('unpremultiply table: alpha 255 keeps the colour, alpha 0 gives 0, 255 at p >= a', lutOk && lut[128 * 256 + 128] === 255 && lut[200 * 256 + 255] === 255);
check('unpremultiply table: rises with the premultiplied value', lutMono);
check('unpremultiply table: rounds half to even in 32-bit floats (p 5 at alpha 6 gives 212, half up would give 213)', lut[6 * 256 + 5] === 212 && lut[6 * 256 + 1] === 42 && lut[2 * 256 + 1] === 128);

interface RendererStub {
    glCellInstanceData: Float32Array; glCellMaxInstances: number;
    _lmPixi?: { skins: boolean; lost: boolean; gl: unknown };
    glSkinArray: unknown; glSkinMap: Record<string, number>;
    _glSkinLayers: LayerState; _glSkinFrame: number; _skinHalf: boolean; _lmGlGen: number;
    _lmSkinPend: { keys: Record<string, unknown> };
    scale: number; camX: number; camY: number; canvasWidth: number; canvasHeight: number;
    __dlSync(): void;
    _lmCellPack(cells: unknown[], data: Float32Array, max: number, noSkins: boolean): number;
    _resolveWebGLJellySkin(c: unknown, f: boolean, arr: unknown): { requested: boolean; layer: number; video?: boolean };
    _lmSkinLayerFree(): number;
    _lmUploadSkinJob(job: { keys: string[] }, bmp: { close(): void } | null): void;
    _lmDropSkinJob(job: { keys: string[] }): void;
    _lmSkinLayerUsed(l: number): unknown;
    uploadSkinTexture(key: string, canvas: unknown): number;
}
/* the circle cells packed as the PixiJS body mesh packs them (drawPixiCellScene): true unless the frame goes to Canvas2D */
const pack = (R: RendererStub, cells: unknown[]): boolean => R._lmCellPack(cells, R.glCellInstanceData, R.glCellMaxInstances, false) >= 0;

/* one skin lookup, with the real renderer (window.drawRender, no GPU context): the
 * cell packer of the PixiJS body mesh (_lmCellPack) and the jelly skin resolver ask application.customSkinKey (the lookup of
 * getCustomSkin, which follows loadSkin's URL aliases and a cell's own skin URL) with the cell's
 * name, colour, skin and own flag, and draw the key it gives; a copy of their own drew chat-socket
 * skins only in frames that fell back to Canvas2D. No own skin: the Dying Light skin while it is
 * on (lmWorldSkinKey, as Cell.draw), never over an own skin. */
{
    const F = glbatch.rendererFactory(src);
    const D = new Function('return ' + F.defaults)() as { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> };
    const asked: string[] = [], touched: string[] = [];
    const LMs = { cells: [], playerCells: [], playerCellsMulti: [], play: false, showCustomSkins: true, gameMode: ':ffa' };
    const app: {
        gameMode: string; customSkinsCache: Record<string, unknown>; customSkinsMap: Record<string, string>;
        customSkinKey(nick: string, color: string, skin: string, nameOnly: boolean, own: boolean): string | null;
        loadSkin(): void; _lmTouchSkin(k: string): void; _lmSkinCacheKey(u: string): string;
        setVirusColor(): string; setVirusStrokeColor(): string; playSound(): void;
        _lmActiveSkinKeys?: () => string[];
    } = {
        gameMode: ':ffa', customSkinsCache: { 'key:own': { width: 64 }, 'key:dl': { width: 64 } },
        /* a nick map the batch must not read by itself: only customSkinKey decides */
        customSkinsMap: { plain: 'key:map-only' },
        customSkinKey(nick, color, skin, nameOnly, own) { asked.push([nick, color, skin, nameOnly, own].join('|')); return nick === 'skinned' ? 'key:own' : null; },
        loadSkin() { }, _lmTouchSkin(k) { touched.push(k); }, _lmSkinCacheKey(u) { return u; },
        setVirusColor() { return '#33ff33'; }, setVirusStrokeColor() { return '#33ff33'; }, playSound() { }
    };
    const win: { legendmod: typeof LMs; application: typeof app; LMDyingLight?: { isEnabled(): boolean; getFallbackSkinKey(): string } } = { legendmod: LMs, application: app };
    const env = { window: win, LM: LMs, application: app, defaultSettings: Object.assign({}, D.defaultSettings),
        defaultmapsettings: Object.assign({}, D.defaultmapsettings, { jellyPhisycs: false, customSkins: true }),
        ogarcopythelb: { color: '#01d9cc' }, ogario: { viewScale: 1 } };
    const factory = new Function('return (' + F.factory.replace(/return R;\n\}$/, 'R.__dlSync = lmDlSync; return R;\n}') + ')') as () => (e: typeof env) => RendererStub;
    const R = factory()(env);
    /* the instances of the PixiJS body mesh (_lmCellPack, as drawPixiCellScene packs them) */
    R.glCellInstanceData = new Float32Array(64 * 32); R.glCellMaxInstances = 64;
    R.glSkinArray = {}; R.glSkinMap = { 'key:own': 3, 'key:dl': 4 };
    R._glSkinLayers = { max: 128, next: 0, used: new Array<number>(128).fill(-1), owner: new Array<LayerOwner | null>(128).fill(null) };
    R.scale = 1; R.camX = 0; R.camY = 0; R.canvasWidth = 1920; R.canvasHeight = 1080;
    const mk = (o: Record<string, unknown>) => Object.assign({ x: 0, y: 0, size: 60, color: '#3388ff', targetNick: 'enemy', skin: '', isPlayerCell: false, isPlayerCellMulti: false,
        isFood: false, isEjected: false, isVirus: false, removed: false, invisible: false, isInView() { return true; } }, o);
    const cells = [mk({ targetNick: 'skinned', skin: 'sk1' }), mk({ targetNick: 'plain' }), mk({ targetNick: 'me', isPlayerCell: true }), mk({ targetNick: 'unit', isPlayerCellMulti: true })];
    R.__dlSync();
    let drawn = pack(R, cells);
    check('cell packer (PixiJS body mesh) asks customSkinKey with name, colour, skin and own flag', drawn === true && asked.join() === ['skinned|#3388ff|sk1|false|false', 'plain|#3388ff||false|false', 'me|#3388ff||false|true', 'unit|#3388ff||false|true'].join(), asked.join());
    check('  and draws the key it gives, nothing for the others (no lookup of its own)', touched.join() === 'key:own', touched.join());
    asked.length = 0; touched.length = 0;
    /* the resolver reuses one scratch result: copy it before resolving the next cell */
    const jr = Object.assign({}, R._resolveWebGLJellySkin(cells[0], false, R.glSkinArray)), jn = Object.assign({}, R._resolveWebGLJellySkin(cells[1], false, R.glSkinArray));
    check('jelly skin resolver: the same lookup and key', asked[0] === 'skinned|#3388ff|sk1|false|false' && jr.requested && jr.layer === 3 && !jn.requested && touched.join() === 'key:own', JSON.stringify([asked, jr, jn, touched]));
    /* #95: a provisional proxy has the effective owner's appearance even
     * when the observing connection has not yet supplied its nickname. */
    const owner = mk({ targetNick: 'skinned', skin: 'sk1', isPlayerCell: true, isPlayerCellMulti: true, _lmProfileSkin: true });
    const blankOwner = mk({ targetNick: ' ', skin: 'sk1', isPlayerCell: true, isPlayerCellMulti: true, _lmProfileSkin: true });
    const skinlessOwner = mk({ targetNick: 'skinned', skin: '', isPlayerCell: true, isPlayerCellMulti: true, _lmProfileSkin: true });
    const proxyCases: Array<[string, Record<string, unknown>, boolean]> = [
        ['empty observing name', mk({ targetNick: '', _lmOwnProxy: owner }), true],
        ['whitespace observing name', mk({ targetNick: '  ', _lmOwnProxy: owner }), true],
        ['named observing copy', mk({ targetNick: 'other', _lmOwnProxy: owner }), true],
        ['empty effective owner name', mk({ targetNick: 'skinned', _lmOwnProxy: blankOwner }), false],
        ['explicit skinless owner', mk({ targetNick: 'skinned', skin: 'sk1', _lmOwnProxy: skinlessOwner }), false],
        ['ordinary unnamed cell', mk({ targetNick: '', skin: 'sk1' }), false]
    ];
    for (const [label, c, expected] of proxyCases) {
        asked.length = 0; touched.length = 0;
        drawn = pack(R, [c]);
        check('#95 circle ' + label, drawn === true && touched.join() === (expected ? 'key:own' : '') && R.glCellInstanceData[7] === (expected ? 3 : -1), JSON.stringify({ asked, touched, layer: R.glCellInstanceData[7] }));
        asked.length = 0; touched.length = 0;
        const j = Object.assign({}, R._resolveWebGLJellySkin(c, false, R.glSkinArray));
        check('#95 jelly ' + label, j.requested === expected && j.layer === (expected ? 3 : -1) && touched.join() === (expected ? 'key:own' : ''), JSON.stringify({ asked, touched, j }));
    }
    win.LMDyingLight = { isEnabled() { return true; }, getFallbackSkinKey() { return 'key:dl'; } };
    R.__dlSync();
    asked.length = 0; touched.length = 0;
    drawn = pack(R, cells);
    check('Dying Light on: another player without a skin gets its skin in the batch, the own skin wins, own cells none', drawn === true && touched.join() === 'key:own,key:dl', touched.join());
    touched.length = 0;
    const jd = R._resolveWebGLJellySkin(cells[1], false, R.glSkinArray);
    check('  and in the jelly resolver', jd.requested && jd.layer === 4 && touched.join() === 'key:dl', JSON.stringify(jd));
    /* every layer taken, the least recently drawn one (3) holds the skin of one of our players
     * (application._lmActiveSkinKeys, e.g. an off-screen unit): another layer is reused */
    R._glSkinFrame = 50;
    R._glSkinLayers = { max: 128, next: 128, used: new Array<number>(128).fill(10), owner: new Array<LayerOwner | null>(128).fill(null) };
    R._glSkinLayers.used[3] = 2; R._glSkinLayers.used[7] = 5;
    const freeNoAct = R._lmSkinLayerFree();
    app._lmActiveSkinKeys = () => ['key:own'];
    const freeAct = R._lmSkinLayerFree();
    delete app._lmActiveSkinKeys;
    check('GPU layer reuse: the skin of one of our players keeps its layer while not drawn', freeNoAct === 3 && freeAct === 7, freeNoAct + ',' + freeAct);
    /* Disabled videoSkins must not mark jelly cell as requested video (would abort GPU batch to Canvas2D) */
    const vidCell = mk({ targetNick: 'vid', skin: 'clip.mp4' });
    const origKey = app.customSkinKey;
    app.customSkinKey = (_nick, _color, skin) => skin || null;
    env.defaultmapsettings.videoSkins = false;
    const jvOff = Object.assign({}, R._resolveWebGLJellySkin(vidCell, false, R.glSkinArray));
    env.defaultmapsettings.videoSkins = true;
    const jvOn = Object.assign({}, R._resolveWebGLJellySkin(vidCell, false, R.glSkinArray));
    app.customSkinKey = origKey;
    check('jelly skin resolver ignores video URL when videoSkins is disabled',
        !jvOff.requested && !jvOff.video && jvOff.layer === -1 && jvOn.requested && !!jvOn.video,
        JSON.stringify({ jvOff, jvOn }));
}
check('getCustomSkin goes through customSkinKey', /getCustomSkin\(nick, color, skinKey, nameOnly, own\) \{\s*var key = this\.customSkinKey\(nick, color, skinKey, nameOnly, own\);/.test(src));


/* the second frame of an animated skin ('url_cached3', drawn for 30 s of every minute) and the
 * GPU upload queue, with the real renderer (no GPU context): cacheSkin3 queues its upload at
 * once, but no draw asks for it while the first frame shows, so a decode that takes longer than
 * 60 frames is closed as stale (_lmSkinPurge / _lmSkinStale). When the frame switches, the draw
 * asks for it again and shows the first frame's layer until the second one is up: never
 * body-only. Also: the upload frame callback is the same function every time (no new closures
 * per frame while uploads wait). */
async function secondFrame(): Promise<void> {
    const F = glbatch.rendererFactory(src), D = new Function('return ' + F.defaults)() as { defaultSettings: Record<string, unknown>; defaultmapsettings: Record<string, unknown> };
    const LMs = { cells: [], playerCells: [], playerCellsMulti: [], play: false, showCustomSkins: true, gameMode: ':ffa' };
    const app = {
        gameMode: ':ffa', customSkinsCache: { 'key:anim': { width: 64 } } as Record<string, unknown>, customSkinsMap: {},
        customSkinKey(nick: string) { return nick === 'anim' ? 'key:anim' : null; },
        loadSkin() { }, _lmTouchSkin() { }, _lmSkinCacheKey(u: string) { return u; },
        setVirusColor() { return '#33ff33'; }, setVirusStrokeColor() { return '#33ff33'; }, playSound() { }
    };
    const env = { window: { legendmod: LMs, application: app }, LM: LMs, application: app, defaultSettings: Object.assign({}, D.defaultSettings),
        defaultmapsettings: Object.assign({}, D.defaultmapsettings, { jellyPhisycs: false, customSkins: true }),
        ogarcopythelb: { color: '#01d9cc' }, ogario: { viewScale: 1 } };
    class HTMLImageElement { }
    class HTMLCanvasElement { }
    const raf: Array<(t: number) => void> = [], rafFns = new Set<unknown>(), decodes: Array<{ bmp: { closed: boolean; close(): void }; args: unknown[]; done(): void }> = [], saved: Record<string, unknown> = {};
    const globals: Record<string, unknown> = {
        HTMLImageElement, HTMLCanvasElement,
        requestAnimationFrame(f: (t: number) => void) { raf.push(f); rafFns.add(f); return raf.length; },
        createImageBitmap(...args: unknown[]) {
            let res!: (b: { closed: boolean; close(): void }) => void;
            const p = new Promise<{ closed: boolean; close(): void }>((r) => { res = r; });
            const bmp = { closed: false, close() { this.closed = true; } };
            decodes.push({ bmp, args, done: () => res(bmp) });
            return p;
        }
    };
    const gRec = globalThis as Record<string, unknown>;
    for (const k in globals) { saved[k] = gRec[k]; gRec[k] = globals[k]; }
    try {
        const factory = new Function('return (' + F.factory + ')') as () => (e: typeof env) => RendererStub;
        const R = factory()(env);
        R.glCellInstanceData = new Float32Array(64 * 32); R.glCellMaxInstances = 64;
        /* the skin arrays live in the PixiJS renderer's raw context (_lmSkinGl); any GL call is a no-op, constants are 1 */
        R._lmPixi = { skins: true, lost: false, gl: new Proxy({}, { get: (_t, k) => typeof k === 'string' && /^[A-Z0-9_]+$/.test(k) ? 1 : function () { return {}; } }) };
        R.glSkinArray = {}; R.glSkinMap = { 'key:anim': 3 };
        R.scale = 1; R.camX = 0; R.camY = 0; R.canvasWidth = 1920; R.canvasHeight = 1080;
        /* the GL upload itself is not what is checked here: the job gets layer 9 */
        R._lmUploadSkinJob = function (job, bmp) { this._lmDropSkinJob(job); for (const k of job.keys) this.glSkinMap[k] = 9; if (bmp) bmp.close(); };
        const used: number[] = [], realUsed = R._lmSkinLayerUsed;
        R._lmSkinLayerUsed = function (l: number) { used.push(l); return realUsed.call(this, l); };
        const src3 = Object.assign(new HTMLImageElement(), { complete: true, naturalWidth: 128, naturalHeight: 64 });
        const c3 = Object.assign(new HTMLCanvasElement(), { width: 512, height: 512, _lmCircle: true,
            _lmVariant: { purpose: 'cell-second', src: src3, crop: [64, 0, 64, 64], depth: 512, rev: 512, sheet: true } });
        app.customSkinsCache['key:anim_cached3'] = c3;
        const cell = { x: 0, y: 0, size: 60, color: '#3388ff', targetNick: 'anim', skin: '', isPlayerCell: false, isPlayerCellMulti: false,
            isFood: false, isEjected: false, isVirus: false, removed: false, invisible: false, isInView() { return true; } };
        const flush = () => new Promise<void>((r) => setImmediate(r));
        const runRaf = (): void => { for (const f of raf.splice(0)) f(16); };
        /* frame 1: cacheSkin3 made the second frame and queues its upload (window.drawRender.uploadSkinTexture) */
        R._glSkinFrame = 1; R._skinHalf = false;
        const q0 = R.uploadSkinTexture('key:anim_cached3', c3);
        const layers: number[] = [];
        for (let f = 2; f <= 80; f++) { R._glSkinFrame = f; layers.push(R._resolveWebGLJellySkin(cell, false, R.glSkinArray).layer); }
        check('second frame queued by cacheSkin3; the first frame is drawn while the first half shows', q0 === -1 && decodes.length === 1 && layers.every((l) => l === 3));
        decodes[0].done(); await flush(); runRaf();
        check('  its decode, done 79 frames later with no draw asking for it, is closed as stale',
            decodes[0].bmp.closed && !R._lmSkinPend.keys['key:anim_cached3'] && R.glSkinMap['key:anim_cached3'] === undefined);
        /* frame 100: the 30 s switch to the second frame */
        R._glSkinFrame = 100; R._skinHalf = true; used.length = 0;
        const atSwitch = R._resolveWebGLJellySkin(cell, false, R.glSkinArray).layer;
        const batch = pack(R, [cell]);
        check('  at the switch: the jelly resolver and the cell packer draw the first frame\'s layer while the second decodes, not body-only',
            atSwitch === 3 && batch === true && used.length === 2 && used.every((l) => l === 3) && decodes.length === 2, JSON.stringify([atSwitch, batch, used, decodes.length]));
        decodes[1].done(); await flush(); runRaf();
        R._glSkinFrame = 101;
        const after = R._resolveWebGLJellySkin(cell, false, R.glSkinArray).layer;
        check('  the frame after its upload: the second frame\'s layer', after === 9 && R.glSkinMap['key:anim_cached3'] === 9);
        /* uploads in later frames: the same frame callback each time */
        for (let i = 0; i < 3; i++) {
            R._glSkinFrame = 102 + i;
            R.uploadSkinTexture('key:c' + i, Object.assign(new HTMLCanvasElement(), { width: 64, height: 64 }));
            runRaf();
        }
        check('upload frame callback: one function for every frame (no closures made per frame)', rafFns.size === 1 && R.glSkinMap['key:c2'] === 9, rafFns.size);
        /* a decode that ends after a context loss and restore (the same gl object): closed, not queued for the new context */
        R._glSkinFrame = 110;
        const nDec = decodes.length, lostImg = Object.assign(new HTMLImageElement(), { complete: true, naturalWidth: 64, naturalHeight: 64 });
        R.uploadSkinTexture('key:lost', Object.assign(new HTMLCanvasElement(), { width: 64, height: 64,
            _lmVariant: { purpose: 'cell-first', src: lostImg, crop: null, depth: 64, rev: 64, sheet: false } }));
        const gen0 = R._lmGlGen;
        R._lmGlGen = gen0 + 2;
        decodes[nDec].done(); await flush(); runRaf();
        check('context generation: a skin decoded across a context loss and restore is closed and not uploaded (the next draw asks again)',
            gen0 === 0 && decodes.length === nDec + 1 && decodes[nDec].bmp.closed && !R._lmSkinPend.keys['key:lost'] && R.glSkinMap['key:lost'] === undefined);
        /* #74 PX-SKIN-VARIANT-DEMAND 4: the GPU upload builds from the variant (picture, crop, size), one decode per variant */
        const sheetImg = Object.assign(new HTMLImageElement(), { complete: true, naturalWidth: 128, naturalHeight: 64 });
        const variant = (purpose: string, crop: number[] | null, depth: number) => Object.assign(new HTMLCanvasElement(), { width: depth, height: depth, _lmCircle: true,
            _lmVariant: { purpose, src: sheetImg, crop, depth, rev: depth, sheet: true } });
        const argsOf = (d: { args: unknown[] }): string => JSON.stringify(d.args.map((a) => a === sheetImg ? 'sheet' : a));
        const first = variant('cell-first', [0, 0, 64, 64], 256), second = variant('cell-second', [64, 0, 64, 64], 256), nV = decodes.length;
        R._glSkinFrame = 120;
        R.uploadSkinTexture('key:v', first); R.uploadSkinTexture('key:v', first); R.uploadSkinTexture('key:v_cached3', second);
        R._glSkinFrame = 121;
        R.uploadSkinTexture('key:v', first); R.uploadSkinTexture('key:v_cached3', second);
        check('one source decode per variant upload: its picture, crop and size come from the variant, asked again it is not decoded again',
            decodes.length === nV + 2 && argsOf(decodes[nV]) === '["sheet",0,0,64,64,{"resizeWidth":256,"resizeHeight":256,"resizeQuality":"high"}]' &&
            argsOf(decodes[nV + 1]) === '["sheet",64,0,64,64,{"resizeWidth":256,"resizeHeight":256,"resizeQuality":"high"}]' &&
            !!R._lmSkinPend.keys['key:v'] && (R._lmSkinPend.keys['key:v'] as { clip?: boolean }).clip === true, decodes.slice(nV).map(argsOf).join(' '));
        decodes[nV].done(); decodes[nV + 1].done(); await flush(); runRaf();
        const swap = variant('cell-first', [0, 0, 64, 64], 512);
        R._glSkinFrame = 122; R.uploadSkinTexture('key:v@512', swap);
        R._glSkinFrame = 123; R.uploadSkinTexture('key:v@512', swap);
        check('  a variant made again at another quality: one more decode, at its own size',
            R.glSkinMap['key:v'] === 9 && R.glSkinMap['key:v_cached3'] === 9 && decodes.length === nV + 3 &&
            argsOf(decodes[nV + 2]) === '["sheet",0,0,64,64,{"resizeWidth":512,"resizeHeight":512,"resizeQuality":"high"}]', decodes.slice(nV).map(argsOf).join(' '));
        const whole = Object.assign(new HTMLCanvasElement(), { width: 64, height: 64, _lmVariant: { purpose: 'legacy-whole', src: sheetImg, crop: null, depth: 64, rev: 64, sheet: false } });
        R.uploadSkinTexture('key:whole', whole);
        check('  a canvas that is not a cell frame is uploaded itself, not decoded from its picture', decodes.length === nV + 3);
    } finally {
        for (const k in saved) { if (saved[k] === undefined) delete gRec[k]; else gRec[k] = saved[k]; }
    }
}
/* FB-1: the Facebook friend badge (cell.lmFbBadge, the one lookup of both renderers) is touched while it
 * is drawn, so the skin cache trim keeps it, and a picture the trim dropped is loaded again once */
{
    const at = src.indexOf('this.lmFbBadge = function () {');
    let d = 0, j = src.indexOf('{', at), e = -1;
    for (; at >= 0 && j < src.length; j++) {
        if (src[j] === '{') d++;
        else if (src[j] === '}' && --d === 0) { e = j + 1; break; }
    }
    check('lmFbBadge found', at >= 0 && e > at);
    const key = 'https://graph.facebook.com/1/picture', cache: Record<string, unknown> = {}, touched: string[] = [], loads: string[] = [];
    const app = {
        customSkinsMap: { 'pfacebookskin': key }, customSkinsCache: cache, _pendingSkinLoads: new Set<string>(), _failedSkinURLs: {} as Record<string, number>,
        getCustomSkin: () => ({ width: 512 }), _lmTouchSkin: (u: string) => touched.push(u),
        loadSkin: (_c: unknown, u: string, a: string) => { loads.push(a); app._pendingSkinLoads.add(u); }
    };
    const fctx: {
        application: typeof app; defaultmapsettings: { FBTracking: boolean; customSkins: boolean };
        LM: { showCustomSkins: boolean; gameMode: string };
        cell: { targetNick: string; color: string; skin: string; lmFbBadge?: () => unknown };
        nfCell?: unknown; fCell?: unknown;
    } = vm.createContext({ application: app, defaultmapsettings: { FBTracking: true, customSkins: true },
        LM: { showCustomSkins: true, gameMode: ':ffa' }, cell: { targetNick: 'p', color: '#fff', skin: '' } }) as never;
    const fbCtx: typeof fctx = { application: app, defaultmapsettings: { FBTracking: true, customSkins: true },
        LM: { showCustomSkins: true, gameMode: ':ffa' }, cell: { targetNick: 'p', color: '#fff', skin: '' } };
    vm.createContext(fbCtx);
    vm.runInContext('(function () { ' + src.slice(at, e) + ' }).call(cell)', fbCtx);
    const badge = () => vm.runInContext('cell.lmFbBadge()', fbCtx) as unknown;
    const pic = { naturalWidth: 720 };
    cache[key] = pic; cache[key + '_cached4'] = pic;
    check('FB badge drawn: its picture is touched for the cache trim', badge() === pic && touched.join() === key && loads.length === 0);
    delete cache[key]; delete cache[key + '_cached4'];
    const miss = [badge(), badge(), badge()];
    check('FB badge the trim dropped: loaded again once as an fbSkin (not again while pending)',
        miss.every((x) => x === null) && loads.join() === 'fbSkin', loads.join());
    app._pendingSkinLoads.clear(); app._failedSkinURLs[key] = 1;
    badge();
    check('  a picture that failed is not asked for every frame', loads.length === 1);
    check('Canvas2D draws the badge lmFbBadge gives (no copy of its lookup)', /var nodeFB = prepared \? prepared\.badge : this\.lmFbBadge\(\);/.test(src) && /look\.badge = cell\.lmFbBadge\(\);/.test(src) && !/customSkinsCache\[\s*nodeFb/.test(src));
    /* #51 duplicate-nick safety: a cell whose accID proved it is not a friend must not borrow nick badge;
     * a cell with fbID resolves directly by its own fbID even on duplicate nicknames */
    const nonFriendCell = Object.assign({ targetNick: 'p', color: '#fff', skin: '', accID: 99, lmFbBadge: fbCtx.cell.lmFbBadge });
    fbCtx.nfCell = nonFriendCell;
    const friendCell = Object.assign({ targetNick: 'p', color: '#fff', skin: '', accID: 7, fbID: '42', lmFbBadge: fbCtx.cell.lmFbBadge });
    fbCtx.fCell = friendCell;
    const fb42Key = 'https://graph.facebook.com/42/picture?type=square&width=720&height=720';
    cache[fb42Key] = pic; cache[fb42Key + '_cached4'] = pic;
    check('FB badge ID check: non-friend with accID gets null; friend fbID resolves its own picture',
        vm.runInContext('nfCell.lmFbBadge()', fbCtx) === null && vm.runInContext('fCell.lmFbBadge()', fbCtx) === pic);
    /* #74 PX-SKIN-VARIANT-DEMAND B/C: the picture loaded (as a cell skin) without its badge canvas: the
     * canvas is asked for from it (no download); a failed picture is asked again after 5 s (loadSkin keeps
     * its cooldown), not never; an aliased spelling reads the canonical key */
    let t = 1000000;
    (fbCtx as unknown as { Date: { now(): number } }).Date = { now: () => t };
    const asks: string[] = [];
    Object.assign(app, { _lmSkinVariantAsk: (u: string, a: string) => { asks.push(u + ':' + a); } });
    delete app._failedSkinURLs[key];
    loads.length = 0;
    cache[key] = pic;
    const vb = [badge(), badge()];
    check('PX-SKIN-VARIANT-DEMAND B: a badge picture loaded without its badge canvas asks for the canvas from it (no download), not null for good',
        vb.every((x) => x === null) && loads.length === 0 && asks.join() === key + ':badge,' + key + ':badge', asks.join() + ' / ' + loads.join());
    delete cache[key];
    app._failedSkinURLs[key] = t;
    const tries: number[] = [];
    for (const dt of [0, 4999, 5000, 5001, 9999, 10000]) { t = 1000000 + dt; app._pendingSkinLoads.clear(); badge(); tries.push(loads.length); }
    check('PX-SKIN-VARIANT-DEMAND C: a failed badge picture is asked again every 5 s (loadSkin decides by its cooldown), not in every frame and not never',
        tries.join() === '0,0,1,1,1,2', tries.join());
    delete app._failedSkinURLs[key];
    const canon = 'https://graph.facebook.com/1/picture?canonical';
    Object.assign(app, { _lmSkinCacheKey: (u: string) => u === key ? canon : u });
    cache[canon + '_cached4'] = pic;
    touched.length = 0;
    check('PX-SKIN-VARIANT-DEMAND C: the badge reads and touches the canonical key of an aliased spelling', badge() === pic && touched.join() === canon, touched.join());
}
/* SE-1: the edge of a GPU circle cell (body and skin) is antialiased over one screen pixel
 * centred on the radius at every size, as Canvas2D's (glbatch.js: GL contours with fill, jelly
 * off). It faded over the outer 2.5 % of the radius inside it (smoothstep 0.95-1.0 of the squared
 * distance): 5 px of blur at a radius of 200 px, 12 px at 500 px, and a hard edge under 40 px. The
 * declarations and the discard of the ordinary cell part of the cell fragment shader run here
 * along one axis (vec2 as a number, fwidth = world units per screen pixel). */
{
    /* the cell GLSL: the getter _lmGlslCell (the PixiJS body mesh) whose vs / fs follow it */
    const gat = src.indexOf('_lmGlslCell() {');
    const tpl = (key: string): string => {
        const a = gat >= 0 ? src.indexOf(key + ': `', gat) : -1;
        return a < 0 ? '' : src.slice(a, src.indexOf('`', src.indexOf('`', a) + 1)).replace(/\s+/g, ' ');
    };
    const fs = tpl('fs');
    const u = fs.indexOf('vec2 unitPos ='), sec = u < 0 ? '' : fs.slice(u, fs.indexOf('float bodyAlpha =', u));
    check('cell shader: the ordinary cell part found', fs.length > 0 && sec.length > 0 && sec.indexOf('float edgeAlpha =') >= 0);
    const decl: string[] = [];
    sec.replace(/\b(?:float|vec2) (\w+) = ([^;]+);/g, (m, k, e) => { decl.push('var ' + k + ' = ' + e + ';'); return m; });
    const disc = sec.indexOf('discard;'), cut = /if \( ([^{]+) \) \{ discard; \}/.exec(sec);
    check('  its derivatives are taken before the discard (fwidth in uniform control flow)', disc > 0 && sec.indexOf('fwidth(') >= 0 && sec.lastIndexOf('fwidth(') < disc);
    let edge: ((lw: number, r: number, px: number) => number) | null = null;
    try {
        edge = new Function('v_localWorld', 'v_radius', 'px',
            'var length = Math.abs, max = Math.max, min = Math.min, dot = function (a, b) { return a * b; },' +
            ' clamp = function (x, a, b) { return Math.min(Math.max(x, a), b); },' +
            ' smoothstep = function (a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); },' +
            ' fwidth = function () { return px; };\n' + decl.join('\n') + '\nreturn ' + (cut ? '(' + cut[1] + ') ? 0 : ' : '') + 'edgeAlpha;') as (lw: number, r: number, px: number) => number;
    } catch (_e) { edge = null; }
    check('  its declarations run', typeof edge === 'function');
    /* screen radius rPx at one screen pixel = px world units; the cell radius in world units is 100 */
    const band = (rPx: number) => {
        const px = 100 / rPx, out = { band: 0, atEdge: 1, inside: 0, outside: 0 };
        let lo = -1, hi = -1;
        for (let s = 0; s <= (rPx + 2) * 20; s++) {
            const a = edge!(s * px / 20, 100, px);
            if (a > 0.002 && a < 0.998) { if (lo < 0) lo = s; hi = s; }
        }
        out.band = lo < 0 ? 0 : (hi - lo + 1) / 20;
        out.atEdge = edge!(100, 100, px);
        out.inside = edge!(100 - 0.5 * px, 100, px);
        out.outside = edge!(100 + 0.55 * px, 100, px);
        return out;
    };
    if (typeof edge === 'function') {
        let r: Array<[number, ReturnType<typeof band>]> = [];
        try { r = [8, 40, 200, 500, 2000].map((p) => [p, band(p)]); } catch (err) { console.log('     ' + err); }
        check('  the edge fades over 0.5-1.05 screen px at a radius of 8 to 2000 px (body and skin alike)',
            r.length === 5 && r.every(([, b]) => b.band >= 0.5 && b.band <= 1.05));
        console.log('     fade width in screen px at radius 8/40/200/500/2000 px: ' + r.map(([, b]) => b.band).join(' / '));
        check('  half covered at the radius, opaque half a pixel inside it, transparent past half a pixel outside it',
            r.length === 5 && r.every(([, b]) => Math.abs(b.atEdge - 0.5) <= 0.01 && b.inside >= 0.999 && b.outside <= 0.001));
    }
    /* the outer half pixel is drawn: the quad of a filled body (contours off) reaches 1.5 px past its radius */
    const vs = tpl('vs');
    /* (from the shared uniforms of the cell packer, U.contour, into the PixiJS body mesh) */
    check('  the quad of an ordinary cell grows by u_contour.y, 1.5 px also with contours off',
        /\(\s?1\.0 - isVirus\s?\) \* u_contour\.y/.test(vs) && /U\.contour\[1\] = _contourHW \+ 1\.5 \/ viewScale;/.test(src) &&
            /u\.u_contour\[1\] = U\.contour\[1\];/.test(src));
}
/* SE-2: the skin canvases (_lmSkinCircle: cacheSkin at 512 / graphics, cacheSkin2 at 64, cacheSkin3
 * and the whole-picture ones) draw the picture scaled with imageSmoothingQuality 'high', as the
 * WebGL upload's createImageBitmap resize; the default 'low' is plain bilinear (jagged past 2x) */
{
    const at = src.indexOf('_lmSkinCircle(depth) {');
    let d = 0, j = src.indexOf('{', at), e = -1;
    for (; at >= 0 && j < src.length; j++) {
        if (src[j] === '{') d++;
        else if (src[j] === '}' && --d === 0) { e = j + 1; break; }
    }
    check('_lmSkinCircle found', at >= 0 && e > at);
    const log: Array<[string, unknown, unknown?]> = [];
    const sctx = {
        document: {
            createElement: () => ({
                getContext: () => new Proxy({ imageSmoothingQuality: 'low' } as Record<string, unknown>, {
                    get: (t, k: string) => k in t ? t[k] : (...a: unknown[]) => log.push([k, t.imageSmoothingQuality, a[2]]),
                    set: (t, k: string, v: unknown) => { t[k] = v; return true; }
                })
            })
        }
    };
    vm.createContext(sctx);
    let c: { width: number; height: number } | null = null;
    try { c = vm.runInContext('({ ' + src.slice(at, e) + ' })._lmSkinCircle(128)', sctx) as { width: number; height: number } | null; } catch (err) { log.push(['error', String(err)]); }
    const q = log.length ? log[log.length - 1][1] : '';
    check('  a 128 px canvas cut to a circle, its context set to imageSmoothingQuality high before the picture is drawn',
        !!c && c.width === 128 && c.height === 128 && log.some((l) => l[0] === 'arc' && l[2] === 64) && log.some((l) => l[0] === 'clip') && q === 'high', JSON.stringify(log));
}
/* #74: a backwards wall-clock change must not retain stale profile-skin cache pins. */
{
    const m = differential.method(src, '_lmActiveSkinKeys');
    let time = 10000;
    const p1 = {}, p2 = { player: true };
    const profiles = [{ skinURL: 'p1-old' }, { skinURL: 'p2' }];
    const win = { legendmod: p1, spects: [p2], lmMbProfileIdx: (p: unknown) => p === p1 ? 0 : 1 };
    const app = (new Function('Date', 'window', 'profiles', 'return ({' + m + '});') as (d: { now(): number }, w: unknown, p: unknown) => {
        _lmSkinCacheKey(u: string): string;
        _lmActiveSkinKeys(): string[];
        _lmActKeysAt?: number;
    })({ now: () => time }, win, profiles);
    app._lmSkinCacheKey = (u: string) => u;
    const first = app._lmActiveSkinKeys();
    check('#74: assigned skin keys include both P1 and P2', first.join() === 'p1-old,p2');
    profiles[0].skinURL = 'p1-new'; time = 10100;
    check('#74: positive cache age keeps the existing 500ms cache contract', app._lmActiveSkinKeys() === first);
    time = 5000;
    const updated = app._lmActiveSkinKeys();
    check('#74: backwards clock rebuilds assigned keys and drops the stale P1 pin', updated !== first && updated.join() === 'p1-new,p2' && app._lmActKeysAt === 5000);
    time = 5499;
    check('#74: cache reuse resumes after backwards clock correction', app._lmActiveSkinKeys() === updated);
    time = 5500;
    check('#74: exact 500ms boundary refreshes assigned keys', app._lmActiveSkinKeys() !== updated);
}
/* #74 PX-SKIN-RASTER-PUBLICATION: a skin canvas is published only when it was made and drawn from the current source;
 * the GPU warm-up runs apart, its failure keeps the drawn canvas; crops and keys as before */
{
    interface Cv { width: number; height: number; draws: unknown[][]; _lmVariant?: { src: unknown; crop: number[] | null }; _lmCircle?: boolean; _lmDrawn?: number }
    let failAt = '';
    const uploads: string[] = [], finished: unknown[] = [];
    const sb = { Date, lmSkinSuffix, lmFinishedGameSkinCanvases: { add: (c: unknown) => finished.push(c) },
        window: { drawRender: { _lmGlSceneAt: Date.now(), uploadSkinTexture(k: string) { uploads.push(k); if (failAt === 'gpu') throw new Error('gpu'); } } } };
    const RS = vm.runInNewContext('({' + ['_lmCacheGameSkin', '_lmSkinVariantOf', '_lmBuildSkinRaster', 'cacheSkin', 'cacheSkin2', 'cacheSkin3', 'cacheSkin4', 'cacheSkinAnimated', '_lmCacheWholeSkin']
        .map((n) => differential.method(src, n)).join(',') + '})', sb) as Record<string, unknown> & {
        customSkinsCache: Record<string, unknown>; cacheQueue: string[]; cacheQueue2: string[]; cacheQueue3: string[]; cacheQueue4: string[]; cacheQueueSkinAnimated: string[];
        cacheSkin(c: unknown, a?: boolean): void; cacheSkin2(c: unknown): void; cacheSkin3(c: unknown): void; cacheSkin4(c: unknown): void; cacheSkinAnimated(c: unknown, a: unknown): void;
    };
    Object.assign(RS, { _lmSkinDepth: () => 512, _lmSkinCircle(depth: number): Cv {
        if (failAt === 'alloc') throw new Error('alloc');
        const cv: Cv = { width: depth, height: depth, draws: [] };
        (cv as unknown as { getContext(): unknown }).getContext = () => failAt === 'ctx' ? null : {
            drawImage(...a: unknown[]) {
                if (failAt === 'draw') { failAt = ''; throw new Error('draw'); }
                if (failAt === 'replace') RS.customSkinsCache.a = { width: 1, height: 1 };
                cv.draws.push(a.slice(1));
            }
        };
        return cv;
    } });
    const sheet = { width: 1024, height: 512 };
    const variants: Array<[string, () => void, string]> = [
        ['primary half', () => { RS.cacheQueue.push('a', 'b'); RS.cacheSkin(RS.customSkinsCache, true); }, '_cached'],
        ['thumbnail', () => { RS.cacheQueue2.push('a', 'b'); RS.cacheSkin2(RS.customSkinsCache); }, '_cached2'],
        ['second half', () => { RS.cacheQueue3.push('a', 'b'); RS.cacheSkin3(RS.customSkinsCache); }, '_cached3'],
        ['whole', () => { RS.cacheQueue4.push('a', 'b'); RS.cacheSkin4(RS.customSkinsCache); }, '_cached4'],
        ['animated whole', () => { RS.cacheQueueSkinAnimated.push('a', 'b'); RS.cacheSkinAnimated(RS.customSkinsCache, 'animatedSkins'); }, '_cached[object Object]']
    ];
    const bad: string[] = [], crops: Record<string, string> = {};
    for (const [name, run, suffix] of variants) {
        for (const fail of ['', 'draw', 'alloc', 'ctx', 'absent', 'failed', 'replace']) {
            Object.assign(RS, { customSkinsCache: { a: fail === 'absent' ? undefined : fail === 'failed' ? { ...sheet, _failed: true } : sheet, b: sheet },
                cacheQueue: [], cacheQueue2: [], cacheQueue3: [], cacheQueue4: [], cacheQueueSkinAnimated: [] });
            failAt = fail; uploads.length = 0;
            let threw = false;
            try { run(); } catch (e) { threw = true; }
            failAt = '';
            const a = RS.customSkinsCache['a' + suffix] as Cv | undefined, b = RS.customSkinsCache['b' + suffix] as Cv | undefined;
            /* alloc / ctx fail every canvas of the drain; the others only the first */
            const bDrawn = fail === 'alloc' || fail === 'ctx' ? !b : !!b && b.draws.length === 1;
            if (threw || (fail ? !!a || !bDrawn : !a || a.draws.length !== 1 || !b)) bad.push(name + '/' + (fail || 'healthy'));
            if (!fail && a) crops[name] = JSON.stringify(a.draws[0]) + (a._lmVariant && a._lmVariant.crop ? ' rect ' + a._lmVariant.crop.join() : '') + (a._lmVariant && a._lmVariant.src === sheet && a._lmCircle ? ' src' : '') + ' up ' + uploads.join('|');
        }
    }
    check('PX-SKIN-RASTER-PUBLICATION: a failed draw, canvas, context, absent / rejected / replaced source publishes nothing for any variant, and the next queued skin is still drawn',
        bad.length === 0, bad.join(', '));
    check('PX-SKIN-RASTER-PUBLICATION: crops, metadata and GPU warm-up keys unchanged (first half, 64 px thumbnail, second half, whole pictures without metadata)',
        crops['primary half'] === '[0,0,512,512,0,0,512,512] rect 0,0,512,512 src up a|b' &&
        crops['thumbnail'] === '[0,0,512,512,0,0,64,64] rect 0,0,512,512 up ' && crops['second half'] === '[512,0,512,512,0,0,512,512] rect 512,0,512,512 src up a_cached3|b_cached3' &&
        crops['whole'] === '[0,0,512,512] up ' && crops['animated whole'] === '[0,0,512,512] up ', JSON.stringify(crops));
    const gpu: string[] = [];
    for (const [name, run, suffix] of [variants[0], variants[2]]) {
        Object.assign(RS, { customSkinsCache: { a: sheet, b: sheet }, cacheQueue: [], cacheQueue3: [] });
        failAt = 'gpu';
        run();
        failAt = '';
        const a = RS.customSkinsCache['a' + suffix] as Cv | undefined;
        if (!a || a === (sheet as unknown) || a.draws.length !== 1 || !RS.customSkinsCache['b' + suffix]) gpu.push(name);
    }
    check('PX-SKIN-RASTER-PUBLICATION: a GPU warm-up that throws keeps the drawn circle (not the raw picture) and the queue goes on',
        gpu.length === 0 && finished.length > 0, gpu.join(', '));
    /* the graphics size (_lmSkinDepth) is read inside the guarded build: a throw or a size that is not a
     * finite positive number publishes nothing for that skin, and the next queued skin is drawn at 512 */
    const depthBad: string[] = [];
    for (const [name, run, suffix] of [variants[0], variants[2], variants[3], variants[4]]) {
        for (const bad of ['throw', NaN, Infinity, 0, -64, '512']) {
            Object.assign(RS, { customSkinsCache: { a: sheet, b: sheet }, cacheQueue: [], cacheQueue3: [], cacheQueue4: [], cacheQueueSkinAnimated: [] });
            let calls = 0;
            RS._lmSkinDepth = () => { if (calls++) return 512; if (bad === 'throw') throw new Error('depth'); return bad as never; };
            let threw = false;
            try { run(); } catch (e) { threw = true; }
            const a = RS.customSkinsCache['a' + suffix] as Cv | undefined, b = RS.customSkinsCache['b' + suffix] as Cv | undefined;
            if (threw || a || !b || b.width !== 512 || b.draws.length !== 1) depthBad.push(name + '/' + String(bad));
        }
    }
    RS._lmSkinDepth = () => { throw new Error('not for the thumbnail'); };
    Object.assign(RS, { customSkinsCache: { a: sheet }, cacheQueue2: [] });
    RS.cacheQueue2.push('a'); RS.cacheSkin2(RS.customSkinsCache);
    const thumb = RS.customSkinsCache.a_cached2 as Cv | undefined;
    RS._lmSkinDepth = () => 512;
    check('PX-SKIN-RASTER-PUBLICATION: a graphics size that throws or is not a finite positive number publishes nothing and the queue goes on (the 64 px thumbnail does not read it)',
        depthBad.length === 0 && !!thumb && thumb.width === 64, depthBad.join(', '));
}
/* #74 PX-SKIN-MEMORY-BOUNDS 1: a decode() that never settles gives its slot back after 8 s (fake timers),
 * its job goes to the canvases once, and no decode() is started again in this session; a late
 * settling is counted once and queues nothing twice */
{
    interface DJob { url: string; obj: { decode(): unknown }; seen?: number }
    interface DApp {
        _lmSkinJobMap: Map<string, DJob>; _lmSkinDecodeWait: DJob[]; _lmSkinJobs: DJob[];
        _lmSkinDecoding?: number; _lmSkinDecodeLive?: number; _lmSkinDecodeOff?: boolean; _lmSkinDecodeMax: number; _lmSkinDecodeMs: number;
        _lmSkinJobAdd(img: unknown, url: string, obj: unknown, animated: unknown, prio: boolean): void;
        _lmSkinDecodeNext(): void; _lmSkinJobsSchedule(): void; _lmSkinJobTrim(): void; _lmSkinJobDropOne(job: DJob): void;
    }
    let now = 0, nextId = 1;
    const timers = new Map<number, { at: number; fn: () => void }>();
    const clock = {
        Date: { now: () => now },
        setTimeout: (fn: () => void, ms: number) => { const id = nextId++; timers.set(id, { at: now + ms, fn }); return id; },
        clearTimeout: (id: number) => { timers.delete(id); },
        lmSkinJobPick: () => 0
    };
    const advance = (ms: number): void => {
        now += ms;
        for (const [id, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
            if (t.at <= now && timers.delete(id)) t.fn();
        }
    };
    const make = (): DApp => {
        const app = vm.runInNewContext('({' + ['_lmSkinJobAdd', '_lmSkinDecodeNext', '_lmSkinJobDropOne'].map((n) => differential.method(src, n)).join(',') + '})', clock) as DApp;
        const max = /_lmSkinDecodeMax: (\d+)/.exec(src), ms = /_lmSkinDecodeMs: (\d+)/.exec(src);
        return Object.assign(app, { _lmSkinDecodeMax: max ? +max[1] : 0, _lmSkinDecodeMs: ms ? +ms[1] : 0, _lmSkinJobsSchedule() { }, _lmSkinJobTrim() { } });
    };
    type Settle = { ok(): void; no(): void };
    const pending: Settle[] = [];
    let decodes = 0;
    const stuck = () => ({ decode() { decodes++; return new Promise<void>((ok, no) => { pending.push({ ok, no: () => no(new Error('late')) }); }); } });
    const tick = () => new Promise<void>((r) => setImmediate(r));
    const jobsOf = (app: DApp) => app._lmSkinJobs.map((j) => j.url).sort().join();
    const run = async (): Promise<void> => {
        const app = make();
        for (let i = 0; i < 7; i++) app._lmSkinJobAdd({}, 'u' + i, stuck(), false, false);
        const six = decodes === 6 && app._lmSkinDecoding === 6 && app._lmSkinDecodeWait.length === 1 && app._lmSkinJobs.length === 0;
        advance(7999);
        const before = app._lmSkinJobs.length === 0 && !app._lmSkinDecodeOff;
        advance(1);
        check('PX-SKIN-MEMORY-BOUNDS 1: six decodes that never settle hold their slots until the 8 s deadline, then every job (the six and the waiting one) goes to the canvases once',
            app._lmSkinDecodeMs === 8000 && six && before && app._lmSkinDecodeOff === true && app._lmSkinDecoding === 0 && app._lmSkinDecodeLive === 6 &&
            decodes === 6 && jobsOf(app) === 'u0,u1,u2,u3,u4,u5,u6' && timers.size === 0, JSON.stringify({ six, before, decodes, d: app._lmSkinDecoding, live: app._lmSkinDecodeLive, jobs: jobsOf(app), t: timers.size }));
        pending[0].ok(); pending[1].no();
        await tick();
        check('PX-SKIN-MEMORY-BOUNDS 1: a late resolution or rejection is counted once and queues nothing again',
            app._lmSkinDecodeLive === 4 && app._lmSkinJobs.length === 7 && app._lmSkinDecoding === 0, JSON.stringify({ live: app._lmSkinDecodeLive, n: app._lmSkinJobs.length }));
        for (let i = 0; i < 100; i++) app._lmSkinJobAdd({}, 'n' + i, stuck(), false, false);
        check('PX-SKIN-MEMORY-BOUNDS 1: after the breaker, 100 new jobs start no decode() and go to the canvases',
            decodes === 6 && app._lmSkinJobs.length === 107 && app._lmSkinDecodeWait.length === 0 && timers.size === 0);
        pending.length = 0;
        /* a healthy session: a decode that settles in time, a synchronous throw, a throwing then getter,
         * a then that throws, a job dropped while it decodes */
        const ok = make();
        let resolveOk: () => void = () => { };
        ok._lmSkinJobAdd({}, 'fast', { decode: () => new Promise<void>((r) => { resolveOk = r; }) }, false, false);
        ok._lmSkinJobAdd({}, 'sync', { decode() { throw new Error('sync'); } }, false, false);
        ok._lmSkinJobAdd({}, 'getter', { decode: () => ({ get then(): never { throw new Error('getter'); } }) }, false, false);
        ok._lmSkinJobAdd({}, 'sub', { decode: () => ({ then() { throw new Error('subscribe'); } }) }, false, false);
        let resolveGone: () => void = () => { };
        ok._lmSkinJobAdd({}, 'gone', { decode: () => new Promise<void>((r) => { resolveGone = r; }) }, false, false);
        ok._lmSkinJobDropOne(ok._lmSkinJobMap.get('gone')!);
        const early = jobsOf(ok);
        resolveOk(); resolveGone();
        await tick();
        advance(10000);
        check('PX-SKIN-MEMORY-BOUNDS 1: a decode settled in time, a synchronous throw, a throwing then getter or subscription each queue their job once; a dropped job is not queued; no slot, timer or breaker is left',
            early === 'getter,sub,sync' && jobsOf(ok) === 'fast,getter,sub,sync' && ok._lmSkinDecoding === 0 && ok._lmSkinDecodeLive === 0 && !ok._lmSkinDecodeOff && timers.size === 0,
            JSON.stringify({ early, jobs: jobsOf(ok), d: ok._lmSkinDecoding, live: ok._lmSkinDecodeLive, off: ok._lmSkinDecodeOff, t: timers.size }));
    };
    asyncChecks.push(run);
}
/* #74 PX-SKIN-MEMORY-BOUNDS 3: a memory-cache hit passes the download's picture test; a valid hit is the
 * most recent entry again and goes to the CPU queue; an unfinished one is never published, only that
 * entry is forgotten and the URL loads as usual (it reaches the download queue, no negative cache) */
{
    const NET = new Error('network');
    const jobs: string[] = [];
    let net = 0;
    const mem = new Map<string, unknown>();
    const win: Record<string, unknown> = { _lmBlankSkins: {}, _skinMemoryCache: mem };
    Object.defineProperty(win, '_skinLoadQueue', { get() { net++; throw NET; } });
    const sb = { window: win, Date, Number, Math, console, _lmSkinRes: () => ({ resolve: (u: string) => ({ key: u, cands: [u] }) }) };
    const L = vm.runInNewContext('({' + differential.method(src, 'loadSkin') + '})', sb) as { loadSkin(img: Record<string, unknown>, url: string, a?: unknown): void };
    const app = Object.assign(L, {
        customSkinsCache: {} as Record<string, unknown>, _pendingSkinLoads: new Set<string>(), _failedSkinURLs: {} as Record<string, number>,
        _lmSkinJobAdd(_i: unknown, u: string, _o: unknown, a: unknown) { jobs.push(u + ':' + a); }, _lmTouchSkin() { }, _lmTrimSkinCache() { }
    });
    const load = (u: string): string => {
        try { app.loadSkin(app.customSkinsCache, u); } catch (e) { if (e !== NET) return String(e); }
        return '';
    };
    const U = (n: string) => 'https://skins.example.test/' + n + '.png';
    const ok = { complete: true, naturalWidth: 512, naturalHeight: 512, width: 512, height: 512 };
    const sheet = { complete: true, naturalWidth: 1024, naturalHeight: 512, width: 1024, height: 512 };
    const loading = { complete: false, naturalWidth: 0, naturalHeight: 0, width: 0, height: 0 };
    const zero = { complete: true, naturalWidth: 0, naturalHeight: 0, width: 0, height: 0 };
    const huge = { complete: true, naturalWidth: 4096, naturalHeight: 4096, width: 4096, height: 4096 };
    mem.set(U('a'), ok); mem.set(U('b'), sheet); mem.set(U('c'), ok);
    const err1 = load(U('a'));
    check('PX-SKIN-MEMORY-BOUNDS 3: a valid memory hit goes to the CPU queue (no download) and becomes the most recent entry',
        !err1 && jobs.join() === U('a') + ':undefined' && net === 0 && [...mem.keys()].join() === [U('b'), U('c'), U('a')].join() && app._pendingSkinLoads.has(U('a')),
        err1 || JSON.stringify({ jobs, net, keys: [...mem.keys()] }));
    load(U('b'));
    check('  a 2:1 sheet from the memory cache is queued as a 2-frame skin', jobs[1] === U('b') + ':true');
    const bad: string[] = [];
    for (const [name, pic] of [['loading', loading], ['zero size', zero], ['over 2048 px', huge]] as Array<[string, typeof ok]>) {
        const u = U(name.replace(/ /g, '-'));
        mem.set(u, pic);
        const n0 = net, j0 = jobs.length, err = load(u);
        if (err || app.customSkinsCache[u] !== undefined || mem.has(u) || net !== n0 + 1 || jobs.length !== j0 || app._failedSkinURLs[u] !== undefined) bad.push(name + (err ? ' ' + err : ''));
    }
    check('PX-SKIN-MEMORY-BOUNDS 3: an unfinished, zero-size or oversized memory entry is not published, is forgotten and the URL loads as usual (no negative cache)',
        bad.length === 0, bad.join(', '));
    /* a newer object stored under the URL while the hit was tested is kept */
    const u2 = U('newer'), newer = { ...ok };
    let reads = 0;
    const racing = new Map<string, unknown>([[u2, loading]]);
    const realGet = racing.get.bind(racing);
    racing.get = (k: string) => { const v = realGet(k); if (k === u2 && ++reads === 1) racing.set(u2, newer); return v; };
    win._skinMemoryCache = racing;
    load(u2);
    check('  only that entry is forgotten: a newer picture stored under the URL meanwhile stays', racing.get(u2) === newer && app.customSkinsCache[u2] === undefined);
}
/* #74 PX-SKIN-MEMORY-BOUNDS 4/5: the cache trim of a finished job runs after its canvases exist (their
 * bytes count; also when making them threw); a trim that leaves the cache over a limit while skins drawn
 * in the last second hold it wakes up once when that second is over (fake timers); a skipped (throttled)
 * pass runs at the end of its second; only assigned skins over the limit set no timer */
{
    const MiB = 1048576;
    let now = 100000, nextId = 1;
    const timers = new Map<number, { at: number; fn: () => void }>();
    const advance = (ms: number): void => {
        now += ms;
        for (const [id, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) if (t.at <= now && timers.delete(id)) t.fn();
    };
    const timerCount = (): number => timers.size;
    interface TApp {
        customSkinsCache: Record<string, unknown>; _lmSkinUse: Map<string, number>; _lmSkinCacheMax: number; _lmSkinBudget: number;
        _lmSkinTrimAt?: number; _lmSkinTrimWake?: unknown; _lmSkinJobMap?: Map<string, unknown>; _pendingSkinLoads?: Set<string>;
        _lmTrimSkinCache(): void; _lmSkinTrimLater(ms: number): void; _lmSkinJobRun(job: unknown): void; _lmActiveSkinKeys(): string[];
        _lmTouchSkin(u: string): void; _lmSkinCanvases(u: string, a: unknown): void;
    }
    let act: string[] = [];
    const make = (budget: number): TApp => {
        const app = vm.runInNewContext('({' + ['_lmTrimSkinCache', '_lmSkinTrimLater', '_lmSkinJobRun'].map((n) => differential.method(src, n)).join(',') + '})', {
            Date: { now: () => now }, window: { navigator: {} },
            setTimeout: (fn: () => void, ms: number) => { const id = nextId++; timers.set(id, { at: now + ms, fn }); return id; },
            lmSkinCachePickEvict: C.lmSkinCachePickEvict, lmSkinBytes: C.lmSkinBytes, lmSkinByteBudget: C.lmSkinByteBudget
        }) as TApp;
        return Object.assign(app, { customSkinsCache: {}, _lmSkinUse: new Map<string, number>(), _lmSkinCacheMax: 400, _lmSkinBudget: budget,
            _lmActiveSkinKeys: () => act, _lmTouchSkin(u: string) { this._lmSkinUse.set(u, now); }, _lmSkinCanvases() { } });
    };
    const pic = (w: number) => ({ width: w, height: w });
    /* 1. order: a 1 px picture whose 512 px canvas is made by the job; budget 1 KiB */
    const order = make(1024);
    let threw = false;
    order._lmSkinCanvases = function (u: string) { this.customSkinsCache[u + '_cached'] = pic(512); };
    order._lmSkinUse.set('old', now - 5000); order.customSkinsCache.old = pic(16);
    order._lmSkinJobRun({ url: 'new', img: order.customSkinsCache, obj: pic(1) });
    const counted = !order.customSkinsCache.old && !!order.customSkinsCache.new_cached;
    const order2 = make(1024);
    order2._lmSkinCanvases = function (u: string) { this.customSkinsCache[u + '_cached'] = pic(512); throw new Error('canvas'); };
    order2._lmSkinUse.set('old', now - 5000); order2.customSkinsCache.old = pic(16);
    try { order2._lmSkinJobRun({ url: 'new', img: order2.customSkinsCache, obj: pic(1) }); } catch (e) { threw = true; }
    check('PX-SKIN-MEMORY-BOUNDS 4: the trim of a finished job counts the canvases it made (an idle skin goes for them), also when making them threw',
        counted && threw && !order2.customSkinsCache.old, JSON.stringify(Object.keys(order.customSkinsCache)));
    /* 2. 30 recently drawn 2048 px pictures (480 MiB) over a 384 MiB budget: nothing can go now; one wake-up */
    timers.clear();
    const big = make(384 * MiB);
    for (let i = 0; i < 30; i++) { big.customSkinsCache['b' + i] = pic(2048); big._lmSkinUse.set('b' + i, now - 30 + i); }
    big._lmTrimSkinCache();
    const kept = Object.keys(big.customSkinsCache).length, oneTimer = timers.size === 1;
    advance(200);
    big._lmTrimSkinCache();
    const throttled = timers.size === 1;
    advance(1000);
    const left = Object.keys(big.customSkinsCache).length;
    check('PX-SKIN-MEMORY-BOUNDS 5: over the byte budget with every skin drawn in the last second: nothing dropped, one wake-up (also after a throttled pass), which drops down to 90 % when that second is over and sets no other timer',
        kept === 30 && oneTimer && throttled && left === 21 && timerCount() === 0 && !big._lmSkinTrimWake, JSON.stringify({ kept, oneTimer, throttled, left, t: timers.size }));
    /* 3. still over after the wake-up (drawn again meanwhile): no polling */
    timers.clear();
    const busy = make(384 * MiB);
    for (let i = 0; i < 30; i++) { busy.customSkinsCache['b' + i] = pic(2048); busy._lmSkinUse.set('b' + i, now); }
    busy._lmTrimSkinCache();
    for (let i = 0; i < 30; i++) busy._lmSkinUse.set('b' + i, now + 1000);
    advance(1001);
    check('  drawn again before the wake-up: kept, and the wake-up sets no other timer (no polling)', Object.keys(busy.customSkinsCache).length === 30 && timers.size === 0);
    /* 4. only our players' assigned skins over the budget: no timer */
    timers.clear();
    const pinned = make(384 * MiB);
    act = [];
    for (let i = 0; i < 30; i++) { pinned.customSkinsCache['p' + i] = pic(2048); pinned._lmSkinUse.set('p' + i, now - 60000); act.push('p' + i); }
    pinned._lmTrimSkinCache();
    check('  only assigned skins over the budget: kept, no timer (the next load looks again)', Object.keys(pinned.customSkinsCache).length === 30 && timers.size === 0);
    act = [];
    /* 5. under every limit: no timer */
    timers.clear();
    const small = make(384 * MiB);
    small.customSkinsCache.a = pic(512); small._lmSkinUse.set('a', now);
    small._lmTrimSkinCache();
    check('  under both limits: no timer', timers.size === 0);
}
/* #74 PX-SKIN-MEMORY-BOUNDS 7: the cache trim counts every picture once by object: published skins, the
 * pictures of skin jobs (kept) and memory-cache pictures nothing else holds (the oldest go first) */
{
    const MiB = 1048576, now = 500000;
    const pic = (w: number) => ({ width: w, height: w });
    interface BApp {
        customSkinsCache: Record<string, unknown>; _lmSkinUse: Map<string, number>; _lmSkinCacheMax: number; _lmSkinBudget: number;
        _lmSkinJobMap?: Map<string, { url: string; obj: unknown }>; _lmTrimSkinCache(): void; _lmActiveSkinKeys(): string[]; _lmSkinTrimLater(): void;
    }
    const make = (budget: number, mem: Map<string, unknown>): BApp => {
        const app = vm.runInNewContext('({' + differential.method(src, '_lmTrimSkinCache') + '})', {
            Date: { now: () => now }, window: { navigator: {}, _skinMemoryCache: mem }, Set, Math,
            lmSkinCachePickEvict: C.lmSkinCachePickEvict, lmSkinBytes: C.lmSkinBytes, lmSkinByteBudget: C.lmSkinByteBudget
        }) as BApp;
        return Object.assign(app, { customSkinsCache: {}, _lmSkinUse: new Map<string, number>(), _lmSkinCacheMax: 400, _lmSkinBudget: budget,
            _lmActiveSkinKeys: () => [], _lmSkinTrimLater() { } });
    };
    /* 1. two idle published 4 MiB skins (8 MiB) and three memory-only 16 MiB pictures, budget 40 MiB */
    const mem1 = new Map<string, unknown>();
    const a1 = make(40 * MiB, mem1);
    for (const u of ['p0', 'p1']) { a1.customSkinsCache[u] = pic(1024); a1._lmSkinUse.set(u, now - 5000); mem1.set(u, a1.customSkinsCache[u]); }
    for (const u of ['m0', 'm1', 'm2']) mem1.set(u, pic(2048));
    a1._lmTrimSkinCache();
    check('PX-SKIN-MEMORY-BOUNDS 7: memory-cache pictures nothing else holds are counted; over the budget the oldest of them go first, the published skins stay',
        [...mem1.keys()].join() === 'p0,p1,m2' && !!a1.customSkinsCache.p0 && !!a1.customSkinsCache.p1, [...mem1.keys()].join());
    /* 2. a 16 MiB job picture (also in the memory cache) and two idle published 8 MiB skins, budget 28 MiB:
     *    the job is counted once and kept, the oldest published skin goes */
    const mem2 = new Map<string, unknown>();
    const a2 = make(28 * MiB, mem2);
    const jobPic = pic(2048);
    a2._lmSkinJobMap = new Map([['j', { url: 'j', obj: jobPic }]]);
    mem2.set('j', jobPic);
    a2.customSkinsCache.old = pic(1448); a2._lmSkinUse.set('old', now - 9000);
    a2.customSkinsCache.newer = pic(1448); a2._lmSkinUse.set('newer', now - 5000);
    a2._lmTrimSkinCache();
    check('PX-SKIN-MEMORY-BOUNDS 7: the picture of a skin job counts once (job and memory cache) and is never dropped; the oldest idle published skin makes room',
        mem2.get('j') === jobPic && a2._lmSkinJobMap.has('j') && !a2.customSkinsCache.old && !!a2.customSkinsCache.newer, JSON.stringify(Object.keys(a2.customSkinsCache)));
    /* 3. one object under a published URL, its memory-cache entry and a second URL: counted once */
    const mem3 = new Map<string, unknown>();
    const a3 = make(20 * MiB, mem3);
    const shared = pic(2048);
    a3.customSkinsCache.x = shared; a3.customSkinsCache.y = shared; mem3.set('x', shared);
    a3._lmSkinUse.set('x', now - 5000); a3._lmSkinUse.set('y', now - 4000);
    a3._lmTrimSkinCache();
    check('  one picture under two URLs and in the memory cache is counted once (16 MiB under a 20 MiB budget: nothing dropped)',
        !!a3.customSkinsCache.x && !!a3.customSkinsCache.y && mem3.get('x') === shared);
}
/* #74 PX-SKIN-VARIANT-DEMAND A: a skin canvas records the graphics size it was made at; a lookup of one
 * made at another size asks once for its URL's canvases again (the job queue, no download) and draws the
 * old one until the new one is published; the 64 px thumbnail is kept; changeGraphics reads the size again */
{
    interface Cv { width: number; height: number; _lmVariant?: { rev: number; sheet: boolean; purpose: string }; _lmDepthAsk?: number; getContext(): unknown }
    let depth = 64, failDraw = false;
    const jobs: string[] = [], wants: number[] = [];
    const ds = { graphics: 'very_low' };
    /* the one frame lookup of Canvas2D and the packers (drawRender._lmSkinFrame), as in the game */
    const dr = vm.runInNewContext('({ _skinHalf: false, ' + differential.method(src, '_lmSkinFrame') + '})', {}) as { _skinHalf: boolean };
    const sb = { Date, isFinite, defaultSettings: ds, drawRender: dr, lmSkinSuffix, lmSkinWant, lmFinishedGameSkinCanvases: { add() { } }, window: {} };
    const A = vm.runInNewContext('({' + ['_lmCacheGameSkin', '_lmSkinVariantOf', '_lmBuildSkinRaster', 'cacheSkin', 'cacheSkin2', 'cacheSkin3', 'getCachedSkin', '_lmSkinDepthNow', '_lmSkinRedepth', '_lmSkinFrameNeed', '_lmUrlKeys']
        .map((n) => differential.method(src, n)).join(',') + '})', sb) as Record<string, unknown> & {
        customSkinsCache: Record<string, unknown>; cacheQueue: string[]; cacheQueue2: string[]; cacheQueue3: string[];
        cacheSkin(c: unknown, a?: unknown): void; cacheSkin2(c: unknown): void; getCachedSkin(c: unknown, u: string): unknown; _lmSkinDepthNow(force?: boolean): number;
    };
    Object.assign(A, { customSkinsCache: {}, cacheQueue: [], cacheQueue2: [], cacheQueue3: [], _lmSkinJobMap: new Map(),
        _lmSkinDepth: () => depth, _lmTouchSkin() { },
        _lmSkinJobAdd(_c: unknown, u: string, _o: unknown, a: unknown, prio: boolean, want: number) { jobs.push(u + ':' + a + ':' + prio); wants.push(want); },
        _lmSkinCircle(d: number): Cv { return { width: d, height: d, getContext: () => ({ drawImage() { if (failDraw) throw new Error('draw'); } }) }; } });
    const sheet = { width: 1024, height: 512 }, sq = { width: 512, height: 512 };
    A.customSkinsCache.a = sq; A.customSkinsCache.s = sheet;
    const make = (): void => { A.cacheQueue.push('a', 's'); A.cacheSkin(A.customSkinsCache); A.cacheQueue2.push('a'); A.cacheSkin2(A.customSkinsCache); };
    make();
    const low = A.customSkinsCache.a_cached as Cv, thumb = A.customSkinsCache.a_cached2 as Cv;
    /* the user picks high: the next lookup asks once, the low canvas is drawn until then */
    ds.graphics = 'high'; depth = 512;
    const drawn1 = A.getCachedSkin(A.customSkinsCache, 'a'), drawn2 = A.getCachedSkin(A.customSkinsCache, 'a');
    check('PX-SKIN-VARIANT-DEMAND A: a canvas made at another graphics size is still drawn, and its canvases are asked for again once (job queue, on-screen, no download)',
        low.width === 64 && low._lmVariant!.rev === 64 && drawn1 === low && drawn2 === low && jobs.join() === 'a:undefined:true', jobs.join());
    failDraw = true;
    make();
    failDraw = false;
    const keptOnFail = A.customSkinsCache.a_cached === low;
    make();
    const high = A.customSkinsCache.a_cached as Cv;
    check('  the job makes it again at the new size (a draw that fails keeps the old one); the 64 px thumbnail is kept; same size again: nothing made',
        keptOnFail && high !== low && high.width === 512 && high._lmVariant!.rev === 512 && A.customSkinsCache.a_cached2 === thumb && thumb._lmVariant!.rev === 0 &&
        (make(), A.customSkinsCache.a_cached === high));
    jobs.length = 0;
    A.getCachedSkin(A.customSkinsCache, 'a');
    check('  a canvas of the current size asks for nothing', jobs.length === 0);
    /* the ask names only this canvas (its want bit): a job of the URL that waits (its badge's, say) makes
     * it too (_lmSkinJobAdd merges it, checked with PX-SKIN-VARIANT-DEMAND 3 below) */
    ds.graphics = 'medium'; depth = 256; wants.length = 0;
    A.getCachedSkin(A.customSkinsCache, 'a');
    check('  the ask names only this canvas (the cell\'s first frame) for the job queue', jobs.join() === 'a:undefined:true' && wants.join() === '1', jobs.join() + ' / ' + wants.join());
    jobs.length = 0; wants.length = 0;
    /* a 2-frame sheet asks again as a sheet (both halves); a source without canvases asks nothing */
    (A.customSkinsCache.s_cached as Cv)._lmVariant!.sheet = true;
    ds.graphics = 'low'; depth = 128;
    A.getCachedSkin(A.customSkinsCache, 's');
    A.customSkinsCache.plain = sq;
    A.getCachedSkin(A.customSkinsCache, 'plain');
    check('  a 2-frame sheet is asked again as a sheet; a picture with no canvas asks nothing', jobs.join() === 's:true:true', jobs.join());
    /* import or preset: the size is read per graphics value, without changeGraphics */
    check('  the size follows the graphics value (import, preset) and changeGraphics reads it again',
        A._lmSkinDepthNow() === 128 && (depth = 256, A._lmSkinDepthNow() === 128) && A._lmSkinDepthNow(true) === 256);
    const cg = differential.method(src, 'changeGraphics');
    let forced = 0;
    (new Function('application', 'return ({' + cg + '});') as (a: unknown) => { changeGraphics(v: string): void })({ _lmSkinDepthNow: (f: boolean) => { if (f) forced++; return 0; } }).changeGraphics('high');
    check('  changeGraphics asks the skin canvas size again', forced === 1);
}
/* #74 PX-SKIN-VARIANT-DEMAND 2: every skin canvas carries its variant (purpose, picture, part, size,
 * quality revision); a quality change revalidates every live variant when it is next looked up: the
 * first and the second frame of a cell through the one frame lookup (drawRender._lmSkinFrame), the
 * badge through lmFbBadge's _lmSkinRedepth; each is made again from its picture at the new size by the
 * job its own kind asks for (no download), the old one drawn until then; the fixed-size thumbnail is kept */
{
    interface Var { purpose: string; src: unknown; crop: number[] | null; depth: number; rev: number; sheet: boolean }
    interface Cv { width: number; height: number; _lmVariant?: Var; getContext(): unknown }
    let depth = 128;
    const jobs: Array<[string, unknown, number]> = [];
    const ds = { graphics: 'low' };
    const dr = vm.runInNewContext('({ _skinHalf: false, ' + differential.method(src, '_lmSkinFrame') + '})', {}) as { _skinHalf: boolean };
    const sb = { Date, isFinite, defaultSettings: ds, drawRender: dr, lmSkinSuffix, lmSkinWant, lmFinishedGameSkinCanvases: { add() { } }, window: {} };
    const A = vm.runInNewContext('({' + ['_lmSkinCanvases', '_lmSkinWantOf', '_lmCacheGameSkin', '_lmSkinVariantOf', '_lmBuildSkinRaster', 'cacheSkin', 'cacheSkin2', 'cacheSkin3', 'cacheSkin4',
        'cacheSkinAnimated', '_lmCacheWholeSkin', 'getCachedSkin', '_lmSkinDepthNow', '_lmSkinRedepth', '_lmSkinFrameNeed', '_lmUrlKeys']
        .map((n) => differential.method(src, n)).join(',') + '})', sb) as Record<string, unknown> & {
        customSkinsCache: Record<string, unknown>; _lmSkinCanvases(u: string, a: unknown, w?: number): void; getCachedSkin(c: unknown, u: string): unknown;
        _lmSkinRedepth(u: string, r: unknown): void;
    };
    Object.assign(A, { customSkinsCache: {}, cacheQueue: [], cacheQueue2: [], cacheQueue3: [], cacheQueue4: [], cacheQueueSkinAnimated: [], _lmSkinJobMap: new Map(),
        _lmSkinDepth: () => depth, _lmTouchSkin() { },
        _lmSkinJobAdd(_c: unknown, u: string, _o: unknown, a: unknown, _p: boolean, want: number) { jobs.push([u, a, want]); },
        _lmSkinCircle(d: number): Cv { return { width: d, height: d, getContext: () => ({ drawImage() { } }) }; } });
    const sheet = { width: 1024, height: 512 }, C = A.customSkinsCache;
    C.a = sheet;
    /* what a finished download of a 2-frame sheet and of its badge make (_lmSkinJobRun), and its second frame and thumbnail asked for */
    A._lmSkinCanvases('a', true); A._lmSkinCanvases('a', 'fbSkin'); A._lmSkinCanvases('a', true, lmSkinWant['cell-second']); A._lmSkinCanvases('a', undefined, lmSkinWant.thumbnail);
    const old = { first: C.a_cached as Cv, second: C.a_cached3 as Cv, badge: C.a_cached4 as Cv, thumb: C.a_cached2 as Cv };
    const desc = (c: Cv) => c && c._lmVariant ? [c._lmVariant.purpose, c._lmVariant.src === sheet, JSON.stringify(c._lmVariant.crop), c._lmVariant.depth, c._lmVariant.rev, c._lmVariant.sheet].join(':') : 'none';
    check('PX-SKIN-VARIANT-DEMAND 2: each skin canvas carries its variant: purpose, picture, part (sheet halves, the thumbnail\'s first half, the whole badge), size, quality revision (0: the fixed thumbnail)',
        desc(old.first) === 'cell-first:true:[0,0,512,512]:128:128:true' && desc(old.second) === 'cell-second:true:[512,0,512,512]:128:128:true' &&
        desc(old.badge) === 'badge:true:null:128:128:false' && desc(old.thumb) === 'thumbnail:true:[0,0,512,512]:64:0:false',
        [old.first, old.second, old.badge, old.thumb].map(desc).join(' '));
    /* the user picks high: the cell is drawn in the first half minute, then in the second; its badge is drawn */
    ds.graphics = 'high'; depth = 512;
    const f1 = A.getCachedSkin(C, 'a');
    dr._skinHalf = true;
    const f2 = A.getCachedSkin(C, 'a');
    A._lmSkinRedepth('a', C.a_cached4);
    check('  after a quality change each live variant is still drawn and asks once for its kind again (the cell frames as a sheet, the badge as a badge); the thumbnail asks nothing',
        f1 === old.first && f2 === old.second && jobs.map((j) => j.join(':')).join() === 'a:true:1,a:true:2,a:fbSkin:8', jobs.map((j) => j.join(':')).join());
    for (const [u, a, w] of jobs.splice(0)) A._lmSkinCanvases(u, a, w);
    const now = { first: C.a_cached as Cv, second: C.a_cached3 as Cv, badge: C.a_cached4 as Cv, thumb: C.a_cached2 as Cv };
    check('  their jobs make every one of them again at the new size from the same picture (no download); the thumbnail is the same canvas',
        now.first !== old.first && now.second !== old.second && now.badge !== old.badge && now.thumb === old.thumb &&
        [now.first, now.second, now.badge].every((c) => c.width === 512 && c._lmVariant!.rev === 512 && c._lmVariant!.src === sheet) &&
        A.getCachedSkin(C, 'a') === now.second && (dr._skinHalf = false, A.getCachedSkin(C, 'a') === now.first) && jobs.length === 0, jobs.join());
    /* a square picture used as a cell skin and as a badge (or a legacy animated skin): a cell frame asked
     * while the URL's badge (or whole-picture) job waits is merged into that job (_lmSkinJobAdd), which
     * keeps its kind; the cell frame is still the whole picture, not the first half of a sheet */
    const sq = { width: 512, height: 512 };
    C.b = sq; C.w = sq;
    A._lmSkinCanvases('b', 'fbSkin', lmSkinWant.badge | lmSkinWant['cell-first']);
    A._lmSkinCanvases('w', 'animatedSkins', lmSkinWant['legacy-whole'] | lmSkinWant['cell-first']);
    check('  a cell frame made by a merged badge or whole-picture job of a square picture is the whole picture (not half of a sheet)',
        desc(C.b_cached as Cv) === 'cell-first:false:null:512:512:false' && desc(C.w_cached as Cv) === 'cell-first:false:null:512:512:false' &&
        desc(C.b_cached4 as Cv) === 'badge:false:null:512:512:false', [C.b_cached, C.w_cached, C.b_cached4].map((c) => desc(c as Cv)).join(' '));
}
/* #74 PX-SKIN-VARIANT-DEMAND 2: the GPU side of a quality change. A key whose layer holds an older canvas of
 * the same variant uploads the new canvas on its own (_lmSkinLayerOf): the old layer is drawn until the new one
 * is up, then the key takes the new layer; a picture without a variant, a key that cannot be uploaded (-1) and
 * a canvas already on its layer keep what they have */
{
    const F = glbatch.rendererFactory(src);
    const R = (new Function('return (' + F.factory + ')') as () => (e: unknown) => RendererStub)()({ window: {}, LM: {}, application: {}, defaultSettings: {}, defaultmapsettings: {}, ogarcopythelb: {}, ogario: {} });
    const ups: unknown[][] = [], keyed: string[] = [];
    let ready = -1;
    const oldCv = { width: 128, height: 128, _lmVariant: { rev: 128 } }, newCv = { width: 512, height: 512, _lmVariant: { rev: 512 } }, raw = { naturalWidth: 64, width: 64 };
    Object.assign(R, { glSkinMap: { k: 3, r: 4, t: -1 } as Record<string, number>, glSkinNodeMap: new WeakMap<object, number>([[oldCv, 3]]),
        uploadSkinTexture(a: unknown, b: unknown) { ups.push([a, b]); return ready; }, _lmSkinLayerKey(l: number, k: string) { keyed.push(l + ':' + k); } });
    const lo = (k: string, n: unknown) => (R as unknown as { _lmSkinLayerOf(k: string, n: unknown, own: boolean): number })._lmSkinLayerOf(k, n, false);
    const same = lo('k', oldCv), pending = lo('k', newCv), rawKept = lo('r', raw), tainted = lo('t', newCv);
    ready = 7;
    const up = lo('k', newCv);
    check('PX-SKIN-VARIANT-DEMAND 2: a key whose layer holds an older canvas of its variant: the old layer is drawn while the new canvas uploads on its own, then the key takes the new layer',
        same === 3 && pending === 3 && up === 7 && R.glSkinMap.k === 7 && keyed.join() === '7:k' && ups.length === 2 && ups.every((a) => a[0] === newCv && a[1] === null),
        JSON.stringify({ same, pending, up, ups: ups.length, keyed }));
    check('  a picture without a variant and a key that cannot be uploaded (-1) keep their layer, nothing uploaded for them', rawKept === 4 && tainted === -1);
}
/* #74 PX-SKIN-VARIANT-DEMAND 3: the 64 px thumbnail is made only on demand. A skin used only as a cell (its
 * download job, its draws in both renderers, the teamboard and the target panel, which show its URL) never
 * makes one; asking for it (_lmSkinThumb) makes it once from the loaded picture (no download), and an ask while
 * a job of the URL waits is merged into that job (one job makes both) */
{
    interface Cv { width: number; height: number; _lmVariant?: { purpose: string }; getContext(): unknown }
    const made: number[] = [];
    const ds = { graphics: 'high' };
    const dr = vm.runInNewContext('({ _skinHalf: false, ' + differential.method(src, '_lmSkinFrame') + '})', {}) as { _skinHalf: boolean };
    const sb = { Date, isFinite, Map, WeakMap, String, defaultSettings: ds, drawRender: dr, lmSkinSuffix, lmSkinWant, lmFinishedGameSkinCanvases: { add() { } }, window: {} };
    const A = vm.runInNewContext('({' + ['_lmSkinJobAdd', '_lmSkinJobRun', '_lmSkinWantOf', '_lmSkinCanvases', '_lmCacheGameSkin', '_lmSkinVariantOf', '_lmBuildSkinRaster',
        'cacheSkin', 'cacheSkin2', 'cacheSkin3', 'cacheSkin4', 'cacheSkinAnimated', '_lmCacheWholeSkin', '_lmSkinVariantAsk', '_lmSkinThumb', '_lmSkinShown', 'getCachedSkin',
        '_lmSkinDepthNow', '_lmSkinRedepth', '_lmSkinFrameNeed', '_lmUrlKeys', '_lmTeamboardSkinSrc']
        .map((n) => differential.method(src, n)).join(',') + '})', sb) as Record<string, unknown> & {
        customSkinsCache: Record<string, unknown>; _lmSkinJobs: Array<{ url: string; want: number }>; _pendingSkinLoads: Set<string>;
        _lmSkinJobAdd(c: unknown, u: string, o: unknown, a: unknown, p: boolean, w?: number): void; _lmSkinJobRun(j: unknown): void;
        _lmSkinThumb(u: string): unknown; _lmSkinShown(u: string): unknown; getCachedSkin(c: unknown, u: string): unknown; _lmTeamboardSkinSrc(u: string, k: string): string;
    };
    Object.assign(A, { customSkinsCache: {}, cacheQueue: [], cacheQueue2: [], cacheQueue3: [], cacheQueue4: [], cacheQueueSkinAnimated: [], _pendingSkinLoads: new Set<string>(),
        _lmSkinDepth: () => 512, _lmTouchSkin() { }, _lmTrimSkinCache() { }, _lmSkinJobTrim() { }, _lmSkinDecodeNext() { }, _lmSkinJobsSchedule() { },
        _lmSkinJobs: [], _lmSkinDecodeWait: [],
        _lmSkinCircle(d: number): Cv { made.push(d); return { width: d, height: d, getContext: () => ({ drawImage() { } }) }; } });
    const run = (): number => { const js = A._lmSkinJobs.splice(0); for (const j of js) A._lmSkinJobRun(j); return js.length; };
    const C = A.customSkinsCache, pic = { width: 512, height: 512, src: 'https://skins.example.test/a.png' }, sheet = { width: 1024, height: 512 };
    /* a finished download of a skin, then its draws, the teamboard and the target panel */
    A._pendingSkinLoads.add('a');
    A._lmSkinJobAdd(C, 'a', pic, undefined, true);
    run();
    const drawn = A.getCachedSkin(C, 'a');
    const board = A._lmTeamboardSkinSrc('https://skins.example.test/A.png', 'a'), ready = A._lmSkinShown('a');
    check('PX-SKIN-VARIANT-DEMAND 3: a skin used only as a cell (download, draws, teamboard, target panel) never makes its 64 px thumbnail',
        drawn === C.a_cached && board === pic.src && ready === C.a_cached && !C.a_cached2 && made.join() === '512' && A._lmSkinJobs.length === 0,
        JSON.stringify({ made, board, thumb: !!C.a_cached2 }));
    /* asked for (twice before its job ran, then again) */
    const t1 = A._lmSkinThumb('a'), t2 = A._lmSkinThumb('a'), jobs1 = run();
    const thumb = C.a_cached2 as Cv | undefined, t3 = A._lmSkinThumb('a'), jobs2 = run();
    check('  asking for the thumbnail makes it once (one job, no download), then gives the same canvas; the cell canvas is not made again',
        t1 === null && t2 === null && jobs1 === 1 && !!thumb && thumb.width === 64 && thumb._lmVariant!.purpose === 'thumbnail' && t3 === thumb && jobs2 === 0 &&
        made.join() === '512,64' && A._lmSkinShown('a') === thumb, JSON.stringify({ jobs1, jobs2, made }));
    /* a download of a 2-frame sheet still waiting for its canvases: the thumbnail ask goes into its job */
    C.s = sheet;
    A._lmSkinJobAdd(C, 's', sheet, true, false);
    A._lmSkinThumb('s');
    const waiting = A._lmSkinJobs.length, want = A._lmSkinJobs[0] && A._lmSkinJobs[0].want;
    run();
    check('  an ask while a job of the URL waits is merged into it: one job makes the cell frame and the thumbnail',
        waiting === 1 && want === (lmSkinWant['cell-first'] | lmSkinWant.thumbnail) && !!C.s_cached && !!C.s_cached2 && !C.s_cached3,
        JSON.stringify({ waiting, want }));
    check('  the teamboard and the target panel ask for a ready picture through _lmSkinShown (no thumbnail key of their own)',
        ['_lmTeamboardSkinSrc', 'updateTarget'].every((n) => { const m = differential.method(src, n); return /this\._lmSkinShown\(/.test(m) && m.indexOf('_cached2') < 0; }));
}
/* #74 PX-SKIN-VARIANT-DEMAND 5: the second frame of a 2-frame sheet ('url_cached3') is made only when a cell
 * draws it (the second half minute, _skinHalf), through the one frame lookup of Canvas2D (getCachedSkin) and both
 * PixiJS packers (drawRender._lmSkinFrame), from the loaded picture (no download); a skin that is not a sheet never
 * makes one, and neither does a sheet that is drawn only in the first half minute */
{
    interface Cv { width: number; height: number; _lmVariant?: { purpose: string; sheet: boolean }; getContext(): unknown }
    const made: string[] = [];
    const dr = vm.runInNewContext('({ _skinHalf: false, ' + differential.method(src, '_lmSkinFrame') + '})', {}) as { _skinHalf: boolean };
    const sb = { Date, isFinite, Map, WeakMap, String, defaultSettings: { graphics: 'high' }, drawRender: dr, lmSkinSuffix, lmSkinWant, lmFinishedGameSkinCanvases: { add() { } }, window: {} };
    const A = vm.runInNewContext('({' + ['_lmSkinJobAdd', '_lmSkinJobRun', '_lmSkinWantOf', '_lmSkinCanvases', '_lmCacheGameSkin', '_lmSkinVariantOf', '_lmBuildSkinRaster',
        'cacheSkin', 'cacheSkin2', 'cacheSkin3', 'cacheSkin4', 'cacheSkinAnimated', '_lmCacheWholeSkin', '_lmSkinVariantAsk', 'getCachedSkin',
        '_lmSkinDepthNow', '_lmSkinRedepth', '_lmSkinFrameNeed', '_lmUrlKeys']
        .map((n) => differential.method(src, n)).join(',') + '})', sb) as Record<string, unknown> & {
        customSkinsCache: Record<string, unknown>; _lmSkinJobs: unknown[]; _pendingSkinLoads: Set<string>;
        _lmSkinJobAdd(c: unknown, u: string, o: unknown, a: unknown, p: boolean, w?: number): void; _lmSkinJobRun(j: unknown): void; getCachedSkin(c: unknown, u: string): unknown;
    };
    Object.assign(A, { customSkinsCache: {}, cacheQueue: [], cacheQueue2: [], cacheQueue3: [], cacheQueue4: [], cacheQueueSkinAnimated: [], _pendingSkinLoads: new Set<string>(),
        _lmSkinDepth: () => 512, _lmTouchSkin() { }, _lmTrimSkinCache() { }, _lmSkinJobTrim() { }, _lmSkinDecodeNext() { }, _lmSkinJobsSchedule() { },
        _lmSkinJobs: [], _lmSkinDecodeWait: [],
        _lmSkinCircle(d: number): Cv { return { width: d, height: d, getContext: () => ({ drawImage() { } }) }; } });
    const build = A._lmBuildSkinRaster as (e: string, p: string, s: boolean, k: string | null) => void;
    A._lmBuildSkinRaster = function (e: string, p: string, s: boolean, k: string | null) { made.push(e + ':' + p); return build.call(this, e, p, s, k); };
    const run = (): number => { const js = A._lmSkinJobs.splice(0); for (const j of js) A._lmSkinJobRun(j); return js.length; };
    const C = A.customSkinsCache, pic = { width: 512, height: 512 }, sheet = { width: 1024, height: 512 };
    /* finished downloads: a plain skin and a 2-frame sheet, drawn for a whole minute */
    C.p = pic; C.s = sheet;
    A._lmSkinJobAdd(C, 'p', pic, undefined, true); A._lmSkinJobAdd(C, 's', sheet, true, true);
    run();
    const first = [A.getCachedSkin(C, 'p'), A.getCachedSkin(C, 's')], askedFirst = run();
    dr._skinHalf = true;
    const plain = A.getCachedSkin(C, 'p'), askedPlain = run();
    check('PX-SKIN-VARIANT-DEMAND 5: a skin that is not a 2-frame sheet never makes a second frame (download, both half minutes)',
        plain === C.p_cached && !C.p_cached3 && askedPlain === 0 && made.filter((m) => m.indexOf('p:') === 0).join() === 'p:cell-first', made.join());
    check('  a 2-frame sheet makes only its first frame at download, and nothing more while the first half minute is drawn',
        first[0] === C.p_cached && first[1] === C.s_cached && !C.s_cached3 && askedFirst === 0 && (C.s_cached as Cv)._lmVariant!.sheet === true, made.join());
    dr._skinHalf = true;
    const atSwitch = A.getCachedSkin(C, 's'), again = A.getCachedSkin(C, 's'), jobs = A._lmSkinJobs.length;
    run();
    const second = A.getCachedSkin(C, 's'), later = run();
    check('  drawn in the second half minute: its first frame is drawn while one job (no download) makes the second frame once, which is drawn from then on',
        atSwitch === C.s_cached && again === C.s_cached && jobs === 1 && !!second && second === C.s_cached3 && (second as Cv)._lmVariant!.purpose === 'cell-second' &&
        later === 0 && made.filter((m) => m === 's:cell-second').length === 1, JSON.stringify({ jobs, later, made }));
    /* the PixiJS packers' frame lookup (the real renderer) tells the application the same */
    const F = glbatch.rendererFactory(src);
    const R = (new Function('return (' + F.factory + ')') as () => (e: unknown) => RendererStub)()({ window: {}, LM: {}, application: {}, defaultSettings: {}, defaultmapsettings: {}, ogarcopythelb: {}, ogario: {} }) as RendererStub & {
        _skinHalf: boolean; _lmSkinFrame(u: string, c: unknown, a: unknown): string };
    const needs: string[] = [], spy = { _lmSkinFrameNeed(u: string, n: unknown, s: boolean) { needs.push(u + ':' + (n === C.s_cached ? 'first' : n === C.s_cached3 ? 'second' : 'other') + ':' + s); } };
    const C2 = { s: sheet, s_cached: C.s_cached };
    R._skinHalf = false; R._lmSkinFrame('s', C2, spy);
    R._skinHalf = true; R._lmSkinFrame('s', C2, spy);
    R._lmSkinFrame('s', C, spy);
    check('  the PixiJS frame lookup (_lmSkinFrame, both packers) asks for the second frame only in the second half minute and only while it is not made',
        needs.join() === 's:first:false,s:first:true,s:second:false', needs.join());
}
/* #74 PX-SKIN-VARIANT-DEMAND B: a canvas wanted while its picture is loaded is made from it through the job
 * queue (no download), at most every 30 s per picture and purpose, at once for a new picture; a job of the
 * URL that waits takes the ask (merged by _lmSkinJobAdd); loadSkin of a loaded picture for a badge asks for
 * that canvas */
{
    let now = 0;
    const jobs: string[] = [];
    const V = vm.runInNewContext('({' + differential.method(src, '_lmSkinVariantAsk') + '})', { Date: { now: () => now }, WeakMap, String, lmSkinWant }) as {
        customSkinsCache: Record<string, unknown>; _pendingSkinLoads: Set<string>; _lmSkinJobMap: Map<string, unknown>;
        _lmSkinVariantAsk(u: string, a: unknown): void; _lmSkinJobAdd(c: unknown, u: string, o: unknown, a: unknown, p: boolean, w: number): void;
    };
    const pic1 = { width: 512, height: 512 }, pic2 = { width: 512, height: 512 };
    Object.assign(V, { customSkinsCache: { u: pic1 }, _pendingSkinLoads: new Set<string>(), _lmSkinJobMap: new Map(),
        _lmSkinJobAdd(_c: unknown, u: string, o: unknown, a: unknown, p: boolean, w: number) { jobs.push(u + ':' + a + ':' + p + ':' + (o === pic1 ? 1 : 2) + ':' + w); } });
    const seq: number[] = [];
    for (const dt of [0, 100, 29999, 30000]) { now = dt; V._lmSkinVariantAsk('u', 'badge'); seq.push(jobs.length); }
    V.customSkinsCache.u = pic2; V._lmSkinVariantAsk('u', 'badge');
    V._pendingSkinLoads.add('u'); now = 90000; V._lmSkinVariantAsk('u', 'badge'); V._pendingSkinLoads.clear();
    const beforeJob = jobs.length;
    V._lmSkinJobMap.set('u', {}); V._lmSkinVariantAsk('u', 'badge'); V._lmSkinJobMap.clear();
    V.customSkinsCache.f = { width: 1, height: 1, _failed: true }; V._lmSkinVariantAsk('f', 'badge'); V._lmSkinVariantAsk('none', 'badge');
    V._lmSkinVariantAsk('u', 'thumbnail');
    check('PX-SKIN-VARIANT-DEMAND B: a canvas of a loaded picture is made from it through the job queue (on-screen), again only after 30 s per purpose, at once for a new picture; nothing while it downloads, nor for a failed or absent picture; a waiting job of the URL takes the ask',
        seq.join() === '1,1,1,2' && beforeJob === 3 && jobs.length === 5 && jobs[0] === 'u:fbSkin:true:1:8' && jobs[2] === 'u:fbSkin:true:2:8' && jobs[3] === 'u:fbSkin:true:2:8' &&
        jobs[4] === 'u:undefined:true:2:4', seq.join() + ' / ' + jobs.join());
    /* loadSkin: a loaded picture asked for as a badge */
    const asked: string[] = [];
    const sb = { window: { _lmBlankSkins: {} }, Date, Number, Math, console, _lmSkinRes: () => ({ resolve: (u: string) => ({ key: u, cands: [u] }) }) };
    const L = vm.runInNewContext('({' + differential.method(src, 'loadSkin') + '})', sb) as { loadSkin(img: Record<string, unknown>, url: string, a?: unknown): void; customSkinsCache: Record<string, unknown> };
    const u = 'https://graph.facebook.com/7/picture';
    Object.assign(L, { customSkinsCache: { [u]: pic1 }, _pendingSkinLoads: new Set<string>(), _failedSkinURLs: {}, _lmSkinVariantAsk: (x: string, a: string) => { asked.push(x + ':' + a); } });
    L.loadSkin(L.customSkinsCache, u, 'fbSkin');
    L.loadSkin(L.customSkinsCache, u);
    L.customSkinsCache[u + '_cached4'] = pic2;
    L.loadSkin(L.customSkinsCache, u, 'fbSkin');
    check('  loadSkin of a loaded picture asks for its missing badge canvas (only for a badge, only when missing)', asked.join() === u + ':badge', asked.join());
}
/* #74 PX-SKIN-VARIANT-DEMAND D: the teamboard shows a ready skin by a URL: its picture's own http(s) or data:
 * URL, else the canonical key (a canvas has no complete / src; a picture read from a Blob has a revoked
 * blob: URL); before it is ready, the URL as given */
{
    const T = vm.runInNewContext('({' + ['_lmTeamboardSkinSrc', '_lmSkinShown'].map((n) => differential.method(src, n)).join(',') + '})', {}) as {
        customSkinsCache: Record<string, unknown>; _lmTeamboardSkinSrc(u: string, k: string): string;
    };
    const K = 'https://skins.example.test/k.png', given = 'https://skins.example.test/K.png';
    const cv = (w: number) => ({ width: w, height: w });
    const img = (src: string, done = true) => ({ complete: done, naturalWidth: done ? 512 : 0, width: done ? 512 : 0, src });
    const at = (cache: Record<string, unknown>) => { T.customSkinsCache = cache; return T._lmTeamboardSkinSrc(given, K); };
    const got = [
        at({ [K]: img('blob:https://www.legendmod.ml/1'), [K + '_cached2']: cv(64), [K + '_cached']: cv(512) }),
        at({ [K]: img('https://cdn.example.test/k.png'), [K + '_cached2']: cv(64) }),
        at({ [K]: img('data:image/png;base64,AAAA') }),
        at({ [K + '_cached']: cv(512) }),
        at({ [K]: img('https://cdn.example.test/k.png', false) }),
        at({ [K]: { ...img('https://cdn.example.test/k.png'), _failed: true } }),
        at({})
    ];
    check('PX-SKIN-VARIANT-DEMAND D: the teamboard shows a ready thumbnail canvas by the canonical key (not a revoked blob: URL), a picture by its own http(s) / data: URL, nothing ready by the URL as given',
        got.join('|') === [K, 'https://cdn.example.test/k.png', 'data:image/png;base64,AAAA', K, given, given, given].join('|'), got.join(' | '));
    check('  displayTop5 takes the teamboard skin URL from it (no .complete / .src of a canvas)',
        /var teamboardImgSrc = isValidSkinUrl \? this\._lmTeamboardSkinSrc\(/.test(src) && !/teamboardskin\.complete/.test(src));
}
secondFrame().catch((e) => { console.log('FAIL second frame: ' + (e && (e as Error).stack || e)); failed++; })
    .then(async () => { for (const fn of asyncChecks) await fn().catch((e) => { console.log('FAIL ' + (e && (e as Error).stack || e)); failed++; }); }).then(() => {
    console.log(failed ? failed + ' check(s) failed' : 'all skin cache checks passed');
    process.exit(failed ? 1 : 0);
});
