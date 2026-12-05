/* Records the OLD implementations' outputs (git show <commit>^:<file>) into developers/tests/fixtures/diff-*.json,
 * once per consolidation; the tests never read git. node developers/tests/fixtures/record-differential.js */
'use strict';
import cp = require('child_process');
import fs = require('fs');
import path = require('path');
import os = require('os');
import lib = require('../lib/differential');
import sp = require('../lib/source-paths');
import B = require('../bench-dense');

const ROOT = path.join(__dirname, '..', '..', '..');
const OUT = path.join(ROOT, 'developers', 'tests', 'fixtures');
fs.mkdirSync(OUT, { recursive: true });
const show = (rev: string, file: string): string => cp.execFileSync('git', ['-C', ROOT, 'show', rev + ':' + file], { encoding: 'utf8', maxBuffer: 1 << 28 }).replace(/\r\n/g, '\n');
const write = (name: string, obj: unknown): void => fs.writeFileSync(path.join(OUT, name), JSON.stringify(obj, null, 1) + '\n');

/* ---------- A. merge time (49de81f1a) ---------- */
{
    const rev = '49de81f1a^';
    const ov = show(rev, 'LMexpress/engine/core/render/render-2d-overlays.js');
    const hh = show(rev, 'LMexpress/modules/hudhelpers.js');
    const mt = show(rev, 'LMexpress/engine/mergetimer.js');
    const ringA = 'var mass = cell.mass || ~~(cell.size * cell.size / 100);', ringB = 'var duration = 30 + (mass * 0.02);';
    if (ov.indexOf(ringA) < 0 || ov.indexOf(ringB) < 0) throw Error('old ring rule not found');
    const ring = new Function('cell', ringA + ringB + 'return duration;') as (cell: unknown) => number;
    const md = lib.block(hh, 'function mergeDuration(mass) {');
    if (hh.indexOf('s = c.targetSize || c.size || 0;\n            m = s * s / 100;') < 0 || !md) throw Error('old sound rule not found');
    const sound = new Function('c', md + 'var s = c.targetSize || c.size || 0, m = s * s / 100; return mergeDuration(m);') as (c: unknown) => number;
    if (mt.indexOf('var mass = Number(cell.mass);') < 0 || mt.indexOf('29 + (8 / 300) * mass;') < 0) throw Error('old timer rule not found');
    const timer = (c: { mass?: number }): number | null => { const mass = Number(c.mass); return Number.isFinite(mass) && mass > 0 ? 29 + (8 / 300) * mass : null; };
    const cells = [
        { size: 100, targetSize: 100, mass: 100 }, { size: 141.42, targetSize: 141.42, mass: 200 }, { size: 300, targetSize: 300, mass: 900 },
        { size: 80, targetSize: 212.13, mass: 64 }, { size: 500, targetSize: 500 }, { size: 707.1, targetSize: 707.1, mass: 5000 },
        { size: 1000, targetSize: 1000, mass: 10000 }, { size: 32, targetSize: 32, mass: 10.24 }, { size: 250, mass: 625 }, { size: 1414.2, targetSize: 1414.2, mass: 20000 }
    ];
    write('diff-mergetime.json', {
        about: 'DUP-12 (49de81f1a): outputs of the old merge-time rules, recorded from git show 49de81f1a^ (render-2d-overlays.js drawMergeProgressRings, modules/hudhelpers.js mergeDuration + trackMerge mass, engine/mergetimer.js armCellMergeTimer). ring = 30 s + 0.02 s per mass (cell.mass first), sound = 29 s + 8/300 s per mass of targetSize, timer = 29 s + 8/300 s per cell.mass.',
        cases: cells.map((c) => ({ cell: c, ring: ring(c), sound: sound(c), timer: timer(c) }))
    });
}

/* ---------- B. ring batch instance data (39dab0b86) ---------- */
{
    const rev = '39dab0b86^';
    const shapes = show(rev, 'LMexpress/engine/core/render/render-webgl-shapes.js');
    const methods = [lib.method(shapes, 'drawWebGLRingsBatch'), lib.method(shapes, 'drawWebGLDashedRingsBatch')];
    const proto = (new Function('return {' + methods.join(',\n') + '};') as () => Parameters<typeof lib.runRingScene>[0])();
    const scenes = lib.ringScenes();
    write('diff-ringbatch.json', {
        about: 'DUP-07 (39dab0b86): the GL calls (instance data included) of the old drawWebGLRingsBatch / drawWebGLDashedRingsBatch on gridGl, recorded from git show 39dab0b86^ (render-webgl-shapes.js) with the mock GL and colour parser of developers/tests/lib/differential.js.',
        scenes: scenes.map((s) => ({ name: s.name, result: lib.runRingScene(proto, s) }))
    });
}

/* ---------- C. sendBuffer / sendMessage bytes (1bed4d57f) ---------- */
{
    const rev = '1bed4d57f^';
    const ws = show(rev, 'LMexpress/engine/core/world/ws-client.js');
    const parts = [lib.method(ws, 'sendBuffer', '(data)'), lib.method(ws, 'sendMessage', '(message)'),
        lib.block(ws, '"shiftMessage": function (view, key, write) {'), lib.block(ws, '"shiftKey": function (key) {')];
    const steps = lib.sendSteps();
    const res = lib.runSendSteps(parts.filter((x): x is string => !!x), steps);
    write('diff-sendbuffer.json', {
        about: 'DUP-02/NET-01 (1bed4d57f; 03564db2c only removed commented-out code): the bytes the old LM.sendBuffer / sendMessage (shiftMessage, shiftKey) handed to the socket and the client key after each step, recorded from git show 1bed4d57f^:LMexpress/engine/core/world/ws-client.js.',
        steps: res
    });
}

/* ---------- D. skin kinds (dd11c2e1c) ---------- */
{
    const rev = 'dd11c2e1c^';
    const rg = show(rev, 'LMexpress/engine/core/boot/runtime-globals.js');
    const res = show(rev, 'LMexpress/engine/skinresolver.js');
    const ids = lib.skinIds();
    const stubOut = lib.runSkinKinds({ stubSrc: (lib.block(rg, 'function makeUpperCaseAfterUnderline(str) {') || '') + '\n' + (lib.block(rg, 'function _lmSkinRes() {') || '').replace(/var s = document.createElement[\s\S]*?appendChild\(s\);/, '') + '\nvar _lmSkinResStub = null;' }, ids);
    const resOut = lib.runSkinKinds({ resolverSrc: res }, ids);
    write('diff-skinkinds.json', {
        about: 'DUP-06 (dd11c2e1c): classify / idUrl of the removed engine stand-in (runtime-globals.js _lmSkinRes stub) and of the skin resolver of that time, recorded from git show dd11c2e1c^. The resolver of that time named vanilla files LMexpress/skins/vanilla/ on the mirror (fixed later: the mirror has vanillaskins/), so vanilla URLs are compared by file name.',
        ids: ids, stub: stubOut, resolver: resOut
    });
}
/* ---------- F. GameConfiguration index (cf79cd21a: the last single-function rebuildAgarConfigIndex, ARCH-A9) ---------- */
{
    const rev = 'cf79cd21a';
    const old = show(rev, 'LMexpress/engine/core/agar-config/config-index.js');
    const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v)) : {});
    const live = record(record(JSON.parse(show(rev, 'agario/live/GameConfiguration.json'))).gameConfig);
    /* every branch of a section: last wins, groups, null rows, missing / blank / padded / falsy keys, __proto__,
     * the sort orders and their ties; fresh objects per section (a row is identified by its section and place) */
    const keyValue = (): unknown[] => [{ key: 0, value: false }, { key: false }, { key: ' ' }, { key: '  x  ', n: 1 }, { key: 'x', n: 2 },
        { key: null }, { value: 1 }, { key: '__proto__' }];
    const twice = (field: string): unknown[] => [{ [field]: 'dup', n: 1 }, { [field]: 'dup', n: 2 }, { [field]: '' }, { [field]: 0 }, { [field]: 7 }];
    const edge: Record<string, () => unknown[]> = {
        'Wallet - Soft Purchases': () => twice('id').concat([{ id: '__proto__' }, { currencyAmount: 5 }]),
        'Wallet - Amount Variable Prices': () => [{ referencePurchaseId: 'ref', from: 1 }, { referencePurchaseId: 'ref', from: 2 }, { referencePurchaseId: '' }, { referencePurchaseId: 3 }],
        'Gameplay - Boosts': () => twice('productId'),
        'Shop - Boost Items': () => twice('productIdToQuantify'),
        'Shop - Boost Categories': () => [{ shopId: 'edge', position: 3 }, { shopId: 'edge', position: '1' }, { shopId: 'edge' }, { shopId: 'edge', position: 3, n: 2 },
            { shopId: 'edge', position: 'x' }, { shopId: 'edge', position: -1 }, { position: 1 }],
        'Potions - Timers': () => twice('potionId'),
        'Potions - Purchase For Slot': () => [{ potionId: 'p', slot: 2, n: 1 }, { potionId: 'p', slot: 2, n: 2 }, { potionId: 'p', slot: 0 }, { potionId: 'p' }, { slot: 1 }, { potionId: 5, slot: '3' }],
        'Potions - Types': () => twice('potionId').concat([{ potionId: '__proto__' }]),
        'Shop - Potions': () => twice('productIdToQuantify'),
        'Visual - Potion Help': () => twice('potionId'),
        'Wallet - Time-Variable Prices': () => [{ purchaseIdForTimedEvent: 'pp', timedEventId: 'ev' }, { timedEventId: 'ev', n: 2 }, { purchaseIdForTimedEvent: 'pp', n: 3 }, {}, { timedEventId: 4 }],
        'Timed Events': () => twice('id'),
        'Wallet - Bonuses and Rewards': () => twice('bonusId'),
        'Wallet - Product Bundles': () => [{ id: 'bundle', productId: 'coin' }, { id: 'bundle', productId: 'dna' }, { id: '' }, { id: 3 }],
        'Visual - Quests': () => twice('questType'),
        'Gameplay - Rush Boosts': () => twice('productId'),
        'Shop - Rush Boosts': () => twice('productIdToQuantify'),
        'Subscriptions': () => twice('type'),
        'Subscriptions - Visual Rules': () => twice('ruleId'),
        'Default Settings - Party Mode': () => twice('key').concat([{ key: false }, { key: ' ' }, { key: '  x  ' }]),
        'Achievements': () => [{ type: 'top_position', goal: 10 }, { type: 'top_position', goal: 30 }, { type: 'top_position', goal: 1 }, { type: 'final_position', goal: 1 },
            { type: 'final_position', goal: 10 }, { type: 'edge_goal', goal: 50 }, { type: 'edge_goal', goal: '1' }, { type: 'edge_goal' }, { type: 'edge_goal', goal: 10 }, { goal: 1 }],
        'Battle Royale - Kill Reasons': () => [{ reason: 'r', tag: 'a' }, { reason: 'r', tag: 'b' }, { tag: 'c' }],
        'Visual - Leagues': () => [{ leagueName: '  Gold ' }, { leagueName: 'gold', n: 2 }, { leagueName: '   ' }, { leagueName: '' }, { leagueName: 7 }],
        'Visual - Minimap': keyValue,
        'Visual - Reward Pop-Ups': keyValue,
        'Visual - Popup Priorities': () => [{ popupId: 0, stateId: 0 }, { popupId: 'p', stateId: 1, n: 1 }, { popupId: 'p', stateId: 1, n: 2 }, { popupId: 'p', stateId: 13 },
            { popupId: 'q' }, { stateId: 2 }, { popupId: null, stateId: 1 }],
        'Visual - Help Settings': keyValue,
        'Visual - Prod. Spine Animations': () => [{ productId: '  sp ', action: ' idle ', spineFileName: 'a.json' }, { productId: 'sp', action: 'idle', spineFileName: 'b.json' },
            { productId: 'sp', action: '' }, { productId: 'sp', action: null }, { productId: 'sp2' }, { productId: '   ' }, { productId: 0, action: 'x' },
            { productId: 'sp3', action: 0, spineFileName: '' }, { productId: 'sp3', action: '  ', spineFileName: 'c.json' }],
        'Default Settings - Gameplay': keyValue,
        'Default Settings - User': keyValue,
        'Default Settings - Controls': keyValue,
        'Default Settings - Cell Color': () => [{ origin: 0 }, { origin: null }, {}, { origin: -1 }],
        'Default Settings - Leagues': keyValue,
        'Default Settings - Comm.': keyValue,
        'Gameplay - Free Skins': () => [{ id: 'ABC' }, { id: 'abc', n: 2 }, { id: 0 }, { id: '  ' }, { name: 'no id' }, { id: null }, { id: ' Pad ' }],
        'Mystery Skins - Types': () => [{ productIdForGrouping: 'Grp', type: ' RARE ' }, { productIdForGrouping: 'grp2' }, { productIdForGrouping: '   ', type: 'x' }, { type: 'y' },
            { productIdForGrouping: 'G3', type: 'rare' }, { productIdForGrouping: 4, type: 5 }],
        'Leagues - Tiers': () => [{ leagueName: 'country' }, { level: 1 }, { leagueName: '' }],
        'Localization - Overrides': () => [{ origin: 'o' }, { origin: 'o2', override: 'v' }, { origin: 1, override: 2 }, { override: 'z' }, { origin: 'o2', override: 'w' }],
        'Wallet - Products': () => twice('id').concat([{ id: '__proto__' }]),
        'Visual - Products': () => twice('productId'),
        'Gameplay - Equippable Skins': () => twice('productId'),
        'Shop - Skins': () => twice('productIdToQuantify'),
        'Shop - Skin Groups': () => [{ productIdForGrouping: 'g', productIdSkinFrom: 'a', productIdSkinTo: 'a' }, { productIdForGrouping: 'g', productIdSkinFrom: 'b' }, { productIdSkinTo: 'c' }, {},
            { productIdForGrouping: 0, productIdSkinFrom: 3, productIdSkinTo: '' }],
        'Visual - Shop Skins Tabs': () => [{ tabDescription: 'B', tabOrder: '3' }, { tabDescription: 'A', tabOrder: 3 }, { tabDescription: 'C', tabOrder: 'x' }, { tabDescription: 'D' },
            { tabDescription: 'E', tabOrder: -1 }, { tabOrder: 1 }, { tabDescription: 'A', tabOrder: 0, n: 2 }, { tabDescription: 9, tabOrder: null }],
        'Visual - Tabs Associations': () => [{ skinType: 'XMAS', tabDescription: 'PREMIUM' }, { skinType: 'XMAS', tabDescription: 'XMAS' }, { tabDescription: 'X' }],
        'Wallet - Product Bundles Cond.': () => [{ bundleId: 'bc', productId: 'a' }, { bundleId: 'bc', productId: 'b' }, { productId: 'c' }],
        'Default Settings - Custom Skins': () => twice('key').concat([{ key: 'exp', value: { experiment: true } }]),
        'Visual - Skin Editor Colors': () => [{ colorPositionId: 5 }, { colorPositionId: '0' }, { colorPositionId: null }, { colorPositionId: 'abc' }, { colorPositionId: 0, n: 2 }, { colorPositionId: -2 }]
    };
    /* the sections the old code asks for: 12 rows of the official configuration of that time, a null row and the
     * edge rows; Default Settings - Battle R. is left out (getAgarConfigSection returns null) */
    const sections: Record<string, unknown> = {};
    for (const name of lib.runConfigIndex(old, {}).calls) {
        if (name === 'Default Settings - Battle R.' || Object.prototype.hasOwnProperty.call(sections, name)) continue;
        const rows = live[name];
        sections[name] = (Array.isArray(rows) ? rows.slice(0, 12) : []).concat([null], edge[name] ? edge[name]() : []);
    }
    const input = record(JSON.parse(JSON.stringify(sections)));
    write('diff-configindex.json', {
        about: 'ARCH-A9 (the section builders of config-index.js): window.rebuildAgarConfigIndex of git show cf79cd21a:LMexpress/engine/core/agar-config/config-index.js, the last single-function version, run on `sections` (12 rows per section of that revision\'s agario/live/GameConfiguration.json, a null row and edge rows; Default Settings - Battle R. missing) by lib/differential.js runConfigIndex: the sections asked for in order, the index (a served row as "@<section>#<n>", "$plain" on an object with a prototype), whether it was stored as window._agarConfigIndex with its source, and the result without getAgarConfigSection.',
        sections: input,
        result: lib.runConfigIndex(old, input)
    });
}

/* ---------- E. jelly perimeters with point objects (0e2bc9166, before the packed point storage) ---------- */
(async function () {
    const rev = '0e2bc9166';
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-diff-jelly-'));
    try {
        /* the engine of that commit (its module files rebuilt into ogario.v4.js like the tests do) */
        fs.writeFileSync(path.join(dir, 'old.tar'), cp.execFileSync('git', ['-C', ROOT, 'archive', '--format=tar', rev, 'LMexpress/engine'], { maxBuffer: 1 << 28 }));
        cp.execFileSync('tar', ['-xf', 'old.tar'], { cwd: dir });
        const src = path.join(dir, 'ogario.v4.js'), qt = path.join(dir, 'wasm_quadtree.js');
        fs.writeFileSync(src, sp.readSource('ogario/ogario.v4.js', dir));
        fs.writeFileSync(qt, fs.readFileSync(path.join(dir, 'LMexpress', 'engine', 'wasm_quadtree.js')));
        const runs: unknown[] = [];
        for (const [engine, frames] of [['wasm', 40], ['js', 15]] as const) {
            const J = B.loadJelly({ src: src, qt: qt });
            await J.initWasm();
            runs.push(lib.runJellyFrames(J as unknown as Parameters<typeof lib.runJellyFrames>[0], B as unknown as Parameters<typeof lib.runJellyFrames>[1], engine, frames));
        }
        write('diff-jelly.json', {
            about: 'PERF-JELLY: jelly perimeters of the point-object code (git show 0e2bc9166, LMexpress/engine rebuilt into ogario.v4.js) after N frames of lib/differential.js runJellyFrames (seeded dense scene, zoom changes, hold frames, copies handed over): sha1 of every body point count, maxPointRad, step centre and x, y, rl, velocity per point as float64, on the point grid (wasm) and on the JS PointQuadTree fallback (js).',
            runs: runs
        });
    } finally {
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_e) { }
    }
    console.log('fixtures written to ' + OUT);
})().catch((e: unknown) => { console.error(e); process.exit(1); });
