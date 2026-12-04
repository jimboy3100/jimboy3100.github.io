/* Records the OLD implementations' outputs (git show <commit>^:<file>) into developers/tests/fixtures/diff-*.json,
 * once per consolidation; the tests never read git. node developers/tests/fixtures/record-differential.js */
'use strict';
import cp = require('child_process');
import fs = require('fs');
import path = require('path');
import os = require('os');
import crypto = require('crypto');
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
/* ---------- F. archived Legend Clan sources (#114 AG): the JavaScript before the TypeScript sources ---------- */
{
    const blob = (hash: string): string => {
        const b = cp.execFileSync('git', ['-C', ROOT, 'cat-file', 'blob', hash], { maxBuffer: 1 << 20 });
        const got = crypto.createHash('sha1').update('blob ' + b.length + '\0').update(b).digest('hex');
        if (got !== hash) throw Error('unexpected Git blob ' + got + ' for ' + hash);
        return b.toString('utf8');
    };
    const blobs = {
        'quarantine/server-side/server-side/lc/node/modules/players.js': '865351b56dd2aaa716d7cc032e245f94d24580f7',
        'quarantine/server-side/server-side/lc/chrome/background.js': '24150767af0430c26c4632e03c53ceedde356516',
        'quarantine/server-side/server-side/lc/web/client.js': 'b4d91e88a32d6a854052e23858c9fea5835bcbe6'
    };
    const [players, background, client] = Object.values(blobs).map(blob);
    write('diff-lcarchive.json', {
        about: '#114 AG: observations of the archived Legend Clan JavaScript before its TypeScript sources (the Git blobs below), with the synthetic stand-ins of lib/differential.js: players = lcPlayersObservations (each id with each record, id sequences, the empty list; updated_at fixed to 2026-01-01), background = lcBackgroundObservations (both callback orders, installed 0 to 3 times), client = lcClientObservations (calls before connect, socket events, reconnects, a server change, payloads). JSON-normalised values.',
        blobs: blobs,
        players: lib.lcPlayersObservations(players),
        background: lib.lcBackgroundObservations(background),
        client: lib.lcClientObservations(client)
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
