/* Connection-role baseline (handoff 2026-11-30 GP-04/05): the main-thread cost of the world
 * updates of single, 2P, 6P, single + Full Map, 2P + Full Map and 6P + Full Map, on matched
 * synthetic workloads, with the real code (plain Node, no browser, no server).
 *
 * Loads the multibox block and the cell class of ogario/ogario.v4.js, the whole of
 * ogario/spect.js and core/world/profiler.js (clientProfiler.net, the role timing) into one
 * function scope (as ghostbench.js: vm contexts time 10-15x high) with a simulated clock for
 * Date (throttles behave as live) and the real performance.now() for every duration. Each
 * connection is a real Spect fed through its real socket path, onmessage: protocol shift,
 * opcode 255 (LZ4 block, JS decoder), updateCells (check + apply), own-cell handling and the
 * player's beforecalculation. Every connection gets the same seeded workload profile, 25 updates
 * a second: a snapshot of 250 pellets, 60 player cells and 10 viruses, then per update every
 * player cell moved, 3 pellets eaten, 3 new, 2 players leaving and 2 coming (with names); a
 * player connection also 6 own cells.
 *
 * Connections per scenario (the main socket's handler lives in ws-client.js, outside this
 * harness: its stand-in is a playing Spect on the same workload, number 1, the player in control):
 *   single 1   2p 2   6p 6   single-fm 16   2p-fm 17   6p-fm 21 (Full Map: 15 tiles)
 *   single-sp 2 (P1 + the in-game spectator)   spect 2 (the main connection spectating: no own
 *   cell, its stand-in a Spect with player false; + the in-game spectator)   fm-spect 16 (spectating
 *   + the 15 tiles). clientProfiler.net counts a spectating stand-in as role spect.
 * Reported per scenario, from the rounds with the role timing off: per role (main stand-in,
 * unit, tile) the message callback ms (mean, p50 / p95 / p99 / max, exact from the harness), the
 * round (all connections' callbacks of one 40 ms update round: what a cursor timer or input event
 * queued behind them waits, worst case), main-thread ms per simulated second; then the role
 * timing's own overhead (clientProfiler.net on every other round) and its report (it must count
 * what the harness fed). Not covered: the main socket's own decoder, the input path (the cursor
 * timers: measured live, clientProfiler.net cursorLate / inputToSend), rendering and the
 * per-frame multibox hide step (GQ-D), the render frame's list compaction (removed cells stay
 * listed; no packet path scans them: the cost per round shows no trend over 1200 rounds), Full
 * Map calibration (no anchors: _lmCalibrate is skipped), the WASM LZ4 decoder, real network
 * arrival (every round arrives at once: the rounds are the worst case).
 *
 *   node developers/bench/netbench.js [--runs N (3)] [--warm N (150)] [--ticks N (500)]
 *        [--scenarios a,b] [--root DIR] [--json FILE]
 *   node developers/bench/netbench.js --check   every scenario plain and --loop, a few rounds (seconds)
 *     --root DIR   another checkout (e.g. a worktree of the revision before) for BEFORE numbers;
 *                  without clientProfiler.net every round runs off
 *   node developers/bench/netbench.js --loop [--budgets 0,2 (0,2,3,4)] [--cpu K (1)] [--render MS (4)] [--model MS]
 *     the simulated event loop around the real handlers (runLoop below): input delay, cursor
 *     lateness, frame delay and apply lag with the Full Map tile queue off (0) and per slice time
 * One child process per scenario and run, interleaved; medians over the runs.
 * Live capture (the browser console of the game): clientProfiler.net.start(), play the case
 * 30-60 s, clientProfiler.net.report() (printClientProfile() shows it too), clientProfiler.net.stop(). */
'use strict';
const { readSource, ROOT } = require('../tests/lib/source-paths');
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { performance: realPerf } = require('perf_hooks');

/* [units, Full Map tiles, in-game spectators, main plays (default true)]. The spectate cases of the
 * handoff's matrix (section 15): B single-sp (P1 playing + the in-game spectator), H spect (the main
 * connection spectating, no own cell, + the in-game spectator), I fm-spect (the main connection
 * spectating + the 15 tiles, no playing unit). */
const SCENARIOS = { single: [0, 0], '2p': [1, 0], '6p': [5, 0], 'single-fm': [0, 15], '2p-fm': [1, 15], '6p-fm': [5, 15],
    'single-sp': [0, 0, 1], spect: [0, 0, 1, false], 'fm-spect': [0, 15, 0, false] };
/* the connections of a scenario in socket order: main, units, in-game spectators, tiles (the
 * scenarios without spectators get the centres and seeds they always had) */
function plan(name) {
    const [units, tiles, specs = 0, mainPlays = true] = SCENARIOS[name], out = [];
    for (let k = 0; k < 1 + units + specs + tiles; k++) {
        const player = k === 0 ? mainPlays : k <= units, spec = k > units && k <= units + specs, tile = k > units + specs ? k - 1 - units - specs : null;
        /* the in-game spectator follows the cursor: its view overlaps the main one */
        const cx = tile === null ? 600 + 900 * (spec ? 0.5 : k) : -5656 + 2828 * (tile % 5), cy = tile === null ? -400 : -4714 + 4714 * ((tile / 5) | 0);
        out.push({ player, tile, role: k === 0 ? 'main' : player ? 'unit' : spec ? 'spect' : 'tile', cx, cy, own: player ? 6 : 0 });
    }
    return out;
}

function parseArgs(argv) {
    const o = { runs: 3, warm: 150, ticks: 500, scenarios: Object.keys(SCENARIOS).join(','), json: '', child: '', root: '', loop: false, check: false, budget: 0, budgets: '0,2,3,4', render: 4, cpu: 1, model: 0 };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i], v = argv[i + 1];
        if (a === '--runs') { o.runs = +v; i++; } else if (a === '--warm') { o.warm = +v; i++; } else if (a === '--ticks') { o.ticks = +v; i++; }
        else if (a === '--scenarios') { o.scenarios = v; i++; } else if (a === '--json') { o.json = v; i++; }
        else if (a === '--check') o.check = true; else if (a === '--loop') o.loop = true; else if (a === '--budget') { o.budget = +v; i++; } else if (a === '--budgets') { o.budgets = v; i++; }
        else if (a === '--render') { o.render = +v; i++; } else if (a === '--cpu') { o.cpu = +v; i++; } else if (a === '--model') { o.model = +v; i++; }
        else if (a === '--child') { o.child = v; i++; } else if (a === '--root') { o.root = path.resolve(v); i++; }
        else if (a === '--help' || a === '-h') { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]); process.exit(0); }
        else throw new Error('unknown argument ' + a);
    }
    return o;
}

/* ---------------------------------------------------------------- source */
function between(src, a, b, inclB) {
    const i = src.indexOf(a);
    if (i < 0) return null;
    const j = src.indexOf(b, i + a.length);
    if (j < 0) return null;
    return src.slice(i, inclB ? j + b.length : j);
}
const PRELUDE = [
    'var window = __W, Date = __Date, performance = __perf, console = __console;',
    'var setTimeout = function () { return 0; }, clearTimeout = function () { }, setInterval = function () { return 0; }, clearInterval = function () { };',
    'var WebSocket = { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 }, toastr = { info: function () { }, warning: function () { }, error: function () { }, success: function () { } };',
    'var $ = function () { return { val: function () { return ""; }, on: function () { }, each: function () { } }; };',
    'var document = { getElementById: function () { return null; }, body: null };',
    'var LM = __W.legendmod, legendmod = LM, application = __W.application, profiles = __W.profiles;',
    'var defaultmapsettings = __W.defaultmapsettings, defaultSettings = __W.defaultSettings, spects = __W.spects;',
    'var _DEATH_SLOWMO_ANIM = 600;',
    'function lmTimeAlive() { } function lmSkinsShown() { return false; } function removeEmojis(s) { return s; } function lmT(k) { return k; }',
    'function lmDlSync() { } function escape(s) { return s; } function lmSetMbUnit() { }'
].join('\n');
function loadSource(root) {
    const read = (p) => readSource(p, root).replace(/\r\n/g, '\n');
    const core = read('ogario/ogario.v4.js'), spect = read('ogario/spect.js');
    const prof = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'profiler.js'), 'utf8').replace(/\r\n/g, '\n');
    const b = between(core, 'var LM_UNIT_ID_STEP', '\n(function installOfficialAgarIdentityCapture');
    const c = between(core, '    function quickSwapDelete(', '    }).call(ogarbasicassembly.prototype);\n', true);
    if (!b || !c) throw new Error('the multibox block or the cell class was not found in ogario.v4.js');
    /* DUP-03 / JS-C04: shared cipher & send helpers (runtime-globals.js) that Spect calls */
    const topFn = (start) => { const i = core.indexOf(start); if (i < 0) throw new Error(start + ' not found'); return core.slice(i, core.indexOf('\n}', i) + 2); };
    const shift = topFn('function lmShiftKey(') + '\n' + topFn('function lmShiftMessage(') + '\n' + topFn('function lmSendViewBytes(');
    /* DUP-03: Spect.decompressMessage calls the main client's decompressMessage (its own JS LZ4 copy is gone) */
    const dmA = core.indexOf('        decompressMessage(message) {\n'), dmB = core.indexOf('        /* ── Expanding Land: Handle map resize', dmA);
    if (dmA < 0 || dmB < 0) throw new Error('decompressMessage not found in ogario.v4.js');
    const dm = '({' + core.slice(dmA, dmB).trim().replace(/,$/, '') + '})';
    const body = [b, c, 'window.legendmod1 = ogarbasicassembly;', prof, shift, spect,
        'return { Spect: Spect, unitId: typeof lmUnitCellId === "function" ? lmUnitCellId : null, decompress: (' + dm + ').decompressMessage };'].join('\n');
    return new Function('__W', '__Date', '__perf', '__console', PRELUDE + '\n' + body);
}

/* ---------------------------------------------------------------- environment */
const T0 = 1764300000000;
function makeEnv(factory, perf) {
    const clock = { t: T0 };
    class SimDate extends Date { constructor(...a) { super(...(a.length ? a : [clock.t])); } static now() { return clock.t; } }
    const errors = [];
    const quiet = { log() { }, warn() { }, info() { }, debug() { }, error: (...a) => { if (errors.length < 20) errors.push(a.map(String).join(' ').slice(0, 300)); } };
    const LM = {
        cells: [], food: [], viruses: [], playerCells: [], playerCellIDs: [], playerCellsMulti: [], foodMulti: [], removedCells: [], indexedCells: {}, fbOnline: [], cellcolors: {},
        time: 0, gameMode: ':ffa', integrity: true, serverType: 'agario', ws: 'wss://bench.invalid', ghostCells: [], ghostCellsTime: 0, leaderboard: [], play: true, viewX: 0, viewY: 0,
        srvViewMinX: NaN, srvViewMinY: NaN, srvViewMaxX: NaN, srvViewMaxY: NaN, _lmLastWorldUpdate: 0, camMinX: NaN, camMinY: NaN, camMaxX: NaN, camMaxY: NaN, showFood: true,
        vector: [[0, 0]], vnr: 0, cursorX: 0, cursorY: 0,
        rgb2Hex: function (r, g, b) { return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1); }, vanillaskins: function () { }
    };
    const W = {
        legendmod: LM, spects: [], profiles: [], multiboxPlayerEnabled: 1, _lz4wasmLoading: true,
        LMEvents: { _has: () => false, emit() { } }, addEventListener() { },
        buffer: { Buffer: function (ab, o, l) { return Buffer.from(ab, o, l); } },
        decodeURIComponent: decodeURIComponent, master: { clientVersion: 31116, protocolVersion: 23 },
        application: { mbSlots: [0, 1, 2, 3, 4, 5, 6], selectedOldProfile: 0, selectedProfile: 0, teamPlayers: [], customSkinsCache: {}, loadSkin() { }, checkSkinURL: (u) => u, writeUint32() { }, hideMenu() { }, getCustomSkin() { return null; } },
        defaultmapsettings: { animation: 120, virusesRange: true, shortMass: false, virMassShots: false, rainbowFood: true, myCustomColor: false, oneColoredSpectator: false,
            showGhostCells: true, middleMultiView: false, middleMultiViewWhenClose: true, cameraSmoothLerp: true, namesStroke: true, mbFreeze: false, multiKeepMoving: false, showDevConsole: false },
        defaultSettings: { foodColor: '#5000ff', foodSize: 0, ghostCellsColor: '#ffffff', ghostCellsAlpha: 0.3, namesColor: '#ffffff', namesStrokeColor: '#000000', namesFontWeight: 700, namesFontFamily: 'Ubuntu' }
    };
    W.window = W;
    for (let k = 0; k <= 6; k++) W.profiles.push({ nick: k ? 'Unit' + k : 'Main', color: '#ffffff', skinURL: '' });
    W._lz4wasmLoading = true; /* the JS LZ4 decoder (no WASM here) */
    const api = factory(W, SimDate, perf || realPerf, quiet);
    LM.decompressMessage = api.decompress;
    return { clock, W, LM, api, errors };
}

/* ---------------------------------------------------------------- workload */
function rng(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s = (Math.imul(s, 48271) % 2147483647 + 2147483647) % 2147483647; return (s - 1) / 2147483646; };
}
const KEY = 0x5a17c3e1;
/* one agar.io world update body (fullmapfood.js layout): eats, records, 0, removes */
function body(eats, recs, removes) {
    let n = 2 + eats.length * 8 + 4 + 2 + removes.length * 4;
    for (const r of recs) n += 19 + (r.name ? Buffer.byteLength(r.name, 'latin1') + 1 : 0);
    const b = Buffer.alloc(1 + n);
    let o = 0;
    b.writeUInt8(16, o++);
    b.writeUInt16LE(eats.length, o); o += 2;
    for (const [a, v] of eats) { b.writeUInt32LE(a, o); b.writeUInt32LE(v, o + 4); o += 8; }
    for (const c of recs) {
        b.writeUInt32LE(c.id, o); b.writeInt32LE(c.x, o + 4); b.writeInt32LE(c.y, o + 8); b.writeUInt16LE(c.r, o + 12); o += 14;
        b.writeUInt8(128 | 2 | (c.virus ? 1 : 0) | (c.name ? 8 : 0), o++); b.writeUInt8(c.food ? 1 : 0, o++);
        b.writeUInt8((c.col >> 16) & 255, o++); b.writeUInt8((c.col >> 8) & 255, o++); b.writeUInt8(c.col & 255, o++);
        if (c.name) { o += b.write(c.name, o, 'latin1'); b.writeUInt8(0, o++); }
    }
    b.writeUInt32LE(0, o); o += 4;
    b.writeUInt16LE(removes.length, o); o += 2;
    for (const id of removes) { b.writeUInt32LE(id, o); o += 4; }
    return b.subarray(0, o);
}
/* opcode 255: the size, then an LZ4 block of literals only; then the socket's protocol shift */
function wire(inner, key) {
    let lit = inner.length - 15;
    const ext = [];
    while (lit >= 255) { ext.push(255); lit -= 255; }
    ext.push(lit);
    const out = Buffer.alloc(5 + 1 + ext.length + inner.length);
    out.writeUInt8(255, 0); out.writeUInt32LE(inner.length, 1); out.writeUInt8(0xf0, 5);
    Buffer.from(ext).copy(out, 6); inner.copy(out, 6 + ext.length);
    for (let i = 0; i < out.length; i++) out[i] ^= (key >>> (i % 4 * 8)) & 255;
    const ab = new ArrayBuffer(out.length);
    new Uint8Array(ab).set(out);
    return ab;
}
/* the updates of one connection: centre (cx, cy), own cells when it plays */
function stream(seed, cx, cy, own, ticks) {
    const rnd = rng(seed), col = () => (rnd() * 0xffffff) | 0;
    let id = seed * 100000 + 1;
    const near = (s) => ({ x: Math.round(cx + (rnd() - 0.5) * s), y: Math.round(cy + (rnd() - 0.5) * s * 0.56) });
    const bodies = [], food = [], vir = [], mine = [];
    const newBody = () => { const p = near(4000); return { id: id++, x: p.x, y: p.y, r: 40 + ((rnd() * 200) | 0), col: col(), name: 'P' + ((rnd() * 900) | 0), vx: (rnd() - 0.5) * 30, vy: (rnd() - 0.5) * 30 }; };
    const newFood = () => { const p = near(4200); return { id: id++, x: p.x, y: p.y, r: 11, col: col(), food: true }; };
    for (let i = 0; i < 60; i++) bodies.push(newBody());
    for (let i = 0; i < 250; i++) food.push(newFood());
    for (let i = 0; i < 10; i++) { const p = near(4000); vir.push({ id: id++, x: p.x, y: p.y, r: 100, col: 0x33ff33, virus: true }); }
    for (let i = 0; i < own; i++) mine.push({ id: id++, x: cx + i * 40, y: cy, r: 80, col: 0xff3030, name: 'Me', vx: 6, vy: 2 });
    const out = [];
    for (let t = 0; t < ticks; t++) {
        if (t === 0) { out.push(body([], bodies.concat(food, vir, mine), [])); bodies.concat(mine).forEach((b) => { b.named = true; }); continue; }
        const eats = [], recs = [], removes = [];
        for (let k = 0; k < 3 && food.length; k++) { const f = food.splice((rnd() * food.length) | 0, 1)[0]; eats.push([bodies[(rnd() * bodies.length) | 0].id, f.id]); }
        for (let k = 0; k < 3; k++) { const f = newFood(); food.push(f); recs.push(f); }
        for (let k = 0; k < 2; k++) removes.push(bodies.shift().id);
        for (let k = 0; k < 2; k++) bodies.push(newBody());
        for (const b of bodies.concat(mine)) {
            b.x = Math.round(b.x + b.vx); b.y = Math.round(b.y + b.vy);
            recs.push({ id: b.id, x: b.x, y: b.y, r: b.r, col: b.col, name: b.named ? '' : b.name });
            b.named = true;
        }
        out.push(body(eats, recs, removes));
    }
    return { packets: out, own: mine.map((m) => m.id) };
}

/* ---------------------------------------------------------------- one run (child) */
function quantiles(a) {
    const s = Float64Array.from(a).sort(), q = (p) => s.length ? s[Math.min(s.length - 1, Math.ceil(s.length * p) - 1)] : 0;
    let sum = 0;
    for (const v of s) sum += v;
    return { n: s.length, mean: s.length ? sum / s.length : 0, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: s.length ? s[s.length - 1] : 0, sum };
}
function runChild(o) {
    const cs = plan(o.child);
    const env = makeEnv(loadSource(o.root || ROOT));
    const { W, LM, api, clock } = env;
    const conns = [];
    const total = o.warm + o.ticks;
    for (let k = 0; k < cs.length; k++) {
        const { player, tile, role, cx, cy, own } = cs[k];
        const st = stream(17 + k, cx, cy, own, total);
        const sp = Object.create(api.Spect.prototype);
        sp.resetConnectionState();
        Object.assign(sp, {
            number: k + 1, player, tile, slotId: player && k ? k + 1 : 0, integrity: true, connectionGeneration: 1, active: player ? true : null, nick: player ? 'Unit' + (k + 1) : '',
            socket: { readyState: 1, send() { } }, connectionOpened: true, clientKey: 7, protocolKey: KEY ^ 31116, clientVersion: 31116,
            mapOffsetFixed: true, _lmOri: 'VERIFIED', foodCalibrated: true, _lmOwn: [], _lmLife: 1, closedByUser: false, ws: LM.ws,
            playerCellIDs: player && api.unitId ? st.own.map((id) => api.unitId(id, k + 1)) : []
        });
        W.spects.push(sp);
        conns.push({ sp, role, packets: st.packets.map((p) => wire(p, KEY)) });
    }
    /* the role timing on every even update round, off on every odd one (one process, one JIT
     * state): its overhead is the even rounds' cost against the odd ones'. A checkout without it
     * (--root of an older revision) runs every round off; the role numbers are the odd rounds'. */
    const P = W.clientProfiler, hasNet = !!(P && P.net);
    const roles = { main: [], unit: [], spect: [], tile: [] }, burstOff = [], burstOn = [];
    let errs = 0;
    for (let t = 0; t < total; t++) {
        const measure = t >= o.warm, on = measure && (t & 1) === 0;
        if (hasNet && t === o.warm) P.net.start();
        if (hasNet && measure) P.netOn = on;
        clock.t += 40;
        let sum = 0;
        for (const c of conns) {
            const t0 = realPerf.now();
            c.sp.onmessage({ data: c.packets[t] });
            const dt = realPerf.now() - t0;
            sum += dt;
            if (measure && !on) roles[c.role].push(dt);
        }
        if (measure) (on ? burstOn : burstOff).push(sum);
    }
    for (const c of conns) errs += c.sp._lmDecodeErrors || 0;
    const res = { scenario: o.child, conns: conns.length, ticks: o.ticks, errors: errs, consoleErrors: env.errors, roles: {}, burst: quantiles(burstOff), burstOn: quantiles(burstOn), hasNet,
        cells: LM.cells.length, foodMulti: LM.foodMulti.length };
    for (const k in roles) if (roles[k].length) res.roles[k] = quantiles(roles[k]);
    /* main-thread ms per simulated second (each round is 40 ms) */
    res.msPerSimSecond = res.burst.mean / 0.04;
    res.overheadPct = hasNet ? (res.burstOn.mean / res.burst.mean - 1) * 100 : null;
    if (hasNet) res.net = P.net.report();
    return res;
}

/* ---------------------------------------------------------------- event loop (--loop) */
/* The page's event loop simulated around the real handlers, for the Full Map tile queue (spect.js
 * Spect#_lmTQPut / Spect._lmTQRun; --budgets: Spect.LM_TILE_Q_MS per run, 0 off). Every task runs
 * the real code; the simulated clock (performance.now(), Date) advances by the task's real duration
 * and jumps over idle time. Tasks in Chrome's order: input first (its high-priority queue), then the
 * oldest: a socket message from its arrival (through the socket's real onmessage wrapper of
 * connect()), a frame from its vsync, a posted message (MessageChannel) from its post, a timer from
 * the first task boundary after it is due. Each 40 ms round every connection's world update arrives
 * within 4 ms (one server tick); a mouse move every 4-12 ms (handler 0.02 ms), the controlled
 * player's cursor timer (0.05 ms; 40.1 ms apart, so its phase against the server tick goes once
 * round the 40 ms in 400 rounds: every phase a session may have), a frame per 16.7 ms vsync
 * (--render ms, default 4; one pending at most, a vsync with a frame still waiting is a dropped
 * frame), clientProfiler.net's 50 ms loop probe. --cpu k: the real code's time counts k times (a
 * slower machine; the fixed costs stay). --model MS: every connection message costs MS ms of simulated
 * time and its handler is not run (deterministic: the queue policy alone, as the GQ-R01 probe; the
 * real-time runs vary with the machine's load). Reported: inputDelay (event to handler), cursorLate (due to
 * run), frameDelay (vsync to frame), loopLag, applyLag per role (arrival to the start of its
 * handling: main is the controlled player's packets), dropped frames, busy ms per simulated second.
 * Not modelled: Chrome's boost of a frame waiting > 100 ms, the main socket's own handler (its
 * stand-in is the playing Spect, number 1, not queued). */
function runLoop(o) {
    const cs = plan(o.child);
    const S = { t: 0, base: 0, real: 0, acc: 0, inTask: false }, cpu = o.cpu, model = o.model > 0 ? o.model : 0;
    /* --model: a task's time is the modelled cost of what it handled (deterministic), not the real one */
    const spent = () => model ? S.acc : (realPerf.now() - S.real) * cpu;
    const perf = { now: () => S.inTask ? S.base + spent() : S.t };
    const env = makeEnv(loadSource(o.root || ROOT), perf);
    const { W, LM, api, clock } = env;
    const Spect = api.Spect, hasQ = 'LM_TILE_Q_MS' in Spect;
    if (hasQ) Spect.LM_TILE_Q_MS = o.budget;
    const ready = [];
    let seq = 0;
    /* the ready tasks, oldest key first (equal keys: posted first) */
    const enqueue = (key, task) => {
        task.key = key; task.seq = seq++;
        let i = ready.length;
        ready.push(task);
        while (i > 0 && (ready[i - 1].key > key)) { ready[i] = ready[i - 1]; i--; }
        ready[i] = task;
    };
    W.MessageChannel = function () {
        const p1 = { onmessage: null };
        this.port1 = p1;
        this.port2 = { postMessage() { enqueue(perf.now(), { kind: 'post', cost: 0, fn: () => p1.onmessage({ data: 0 }) }); } };
    };
    const total = o.warm + o.ticks, warmT = o.warm * 40, endT = total * 40;
    const lag = { main: [], unit: [], spect: [], tile: [] }, conns = [];
    const protoMsg = Spect.prototype.onmessage;
    for (let k = 0; k < cs.length; k++) {
        const { player, tile, role, cx, cy, own } = cs[k];
        const st = stream(17 + k, cx, cy, own, total);
        const sp = Object.create(Spect.prototype);
        sp.resetConnectionState();
        Object.assign(sp, { number: k + 1, player, tile, slotId: player && k ? k + 1 : 0, nick: player ? 'Unit' + (k + 1) : '', _lmOwn: [], _lmLife: 1 });
        const sock = { readyState: 1, send() { }, close() { } };
        W.createLegendWebSocket = () => sock;
        sp.connect();
        Object.assign(sp, {
            integrity: true, active: player ? true : null, connectionOpened: true, clientKey: 7, protocolKey: KEY ^ 31116, clientVersion: 31116,
            mapOffsetFixed: true, _lmOri: 'VERIFIED', foodCalibrated: true, closedByUser: false, ws: LM.ws,
            playerCellIDs: player && api.unitId ? st.own.map((id) => api.unitId(id, k + 1)) : []
        });
        /* the arrival-to-handling lag, at the start of the real onmessage */
        sp.onmessage = function (m) { if (m.at >= warmT) lag[role].push(perf.now() - m.at); if (model) { S.acc += model; return; } return protoMsg.call(this, m); };
        W.spects.push(sp);
        conns.push({ sp, sock, role, packets: st.packets.map((p) => wire(p, KEY)) });
    }
    /* the events, by time */
    const rnd = rng(991), ev = [];
    for (let r = 0; r < total; r++) for (const c of conns) ev.push({ t: r * 40 + rnd() * 4, kind: 'msg', c, r });
    for (let t = 2; t < endT; t += 4 + rnd() * 8) ev.push({ t, kind: 'input' });
    for (let t = 17; t < endT; t += 40.1) ev.push({ t, kind: 'cursor' });
    for (let t = 16.67; t < endT; t += 16.67) ev.push({ t, kind: 'vsync' });
    for (let t = 50; t < endT; t += 50) ev.push({ t, kind: 'probe' });
    ev.sort((a, b) => a.t - b.t);
    const m = { inputDelay: [], cursorLate: [], frameDelay: [], loopLag: [] }, input = [];
    let framePending = false, dropped = 0, busy = 0, ei = 0, sliceMax = 0;
    const sliceMs = [];
    const rec = (name, t, v) => { if (t >= warmT) m[name].push(v); };
    while (ei < ev.length || ready.length || input.length) {
        /* the task boundary: what arrived or fell due is queued */
        while (ei < ev.length && ev[ei].t <= S.t) {
            const e = ev[ei++];
            if (e.kind === 'input') input.push(e);
            else if (e.kind === 'msg') enqueue(e.t, { kind: 'msg', cost: 0, fn: () => e.c.sock.onmessage({ data: e.c.packets[e.r], at: e.t }) });
            else if (e.kind === 'vsync') {
                if (framePending) { if (e.t >= warmT) dropped++; continue; }
                framePending = true;
                enqueue(e.t, { kind: 'frame', cost: o.render, fn: () => { framePending = false; rec('frameDelay', e.t, S.t - e.t); } });
            } else if (e.kind === 'cursor') enqueue(S.t, { kind: 'timer', cost: 0.05, fn: () => rec('cursorLate', e.t, S.t - e.t) });
            else enqueue(S.t, { kind: 'timer', cost: 0, fn: () => rec('loopLag', e.t, S.t - e.t) });
        }
        let task;
        if (input.length) { const e = input.shift(); task = { cost: 0.02, fn: () => rec('inputDelay', e.t, S.t - e.t) }; }
        else if (ready.length) task = ready.shift();
        else { S.t = ev[ei].t; continue; }
        S.base = S.t; S.real = realPerf.now(); S.acc = 0; S.inTask = true; clock.t = T0 + Math.floor(S.t);
        task.fn();
        const dt = spent() + task.cost;
        S.inTask = false;
        S.t += dt;
        if (S.t >= warmT) busy += dt;
        /* the longest tile queue slice (GQ-R01: bounded by LM_TILE_Q_HARD_MS plus one message) */
        if (S.t >= warmT && task.kind === 'post') { sliceMs.push(dt); if (dt > sliceMax) sliceMax = dt; }
    }
    let errs = 0;
    for (const c of conns) errs += c.sp._lmDecodeErrors || 0;
    const res = { scenario: o.child, budget: hasQ ? o.budget : null, conns: conns.length, errors: errs, consoleErrors: env.errors, dropped, busyMsPerSec: busy / (o.ticks * 0.04), m: {}, lag: {},
        q: hasQ ? { n: Spect._lmTQ.n, slices: Spect._lmTQ.slices, late: Spect._lmTQ.late, dropped: Spect._lmTQ.dropped, renewed: Spect._lmTQ.renewed || 0, shed: Spect._lmTQ.shed || 0, lagMax: Spect._lmTQ.lagMax, sliceMax, sliceP99: sliceMs.length ? quantiles(sliceMs).p99 : 0 } : null,
        cells: LM.cells.length };
    for (const k in m) res.m[k] = quantiles(m[k]);
    for (const k in lag) if (lag[k].length) res.lag[k] = quantiles(lag[k]);
    return res;
}
function loopMain(o, list) {
    const budgets = o.budgets.split(',').map(Number), raw = {};
    for (let r = 0; r < o.runs; r++) for (const s of list) for (const b of budgets) {
        const args = [__filename, '--child', s, '--loop', '--budget', String(b), '--render', String(o.render), '--cpu', String(o.cpu), '--model', String(o.model), '--warm', String(o.warm), '--ticks', String(o.ticks)]
            .concat(o.root ? ['--root', o.root] : []);
        (raw[s + ' ' + b] || (raw[s + ' ' + b] = [])).push(JSON.parse(String(cp.execFileSync(process.execPath, args, { maxBuffer: 1 << 26 }))));
    }
    /* a role the scenario has not (no tile without Full Map, no unit in single): '-' */
    const f = (v) => (v === v ? v.toFixed(2) : '-').padStart(6), rows = [];
    console.log('netbench --loop' + (o.root ? ' (' + o.root + ')' : '') + ': ' + o.runs + ' runs x ' + o.ticks + ' rounds, render ' + o.render + ' ms/frame, ' + (o.model ? 'model ' + o.model + ' ms/message' : 'cpu x' + o.cpu) +
        ', medians of p95 / p99 / max, ms; budget = Spect.LM_TILE_Q_MS (0: off); main = the controlled player\'s packets');
    console.log('scenario  budget |    input p95 p99 max  |   cursor p95 p99 max  |    frame p95 p99 max  | main lag p95 p99 max  | tile lag p50 p95 max  | drop | busy/s | q late renewed slice p99 max');
    for (const s of list) for (const b of budgets) {
        const runs = raw[s + ' ' + b], med = (get) => median(runs.map(get));
        const row = { scenario: s, budget: b, errors: runs.reduce((n, x) => n + x.errors, 0), consoleErrors: runs[0].consoleErrors, q: runs[0].q };
        for (const k of ['inputDelay', 'cursorLate', 'frameDelay', 'loopLag']) row[k] = { p95: med((x) => x.m[k].p95), p99: med((x) => x.m[k].p99), max: med((x) => x.m[k].max) };
        const lq = (k, q) => med((x) => x.lag[k] ? x.lag[k][q] : NaN);
        for (const k of ['main', 'unit', 'spect', 'tile']) row[k] = { p50: lq(k, 'p50'), p95: lq(k, 'p95'), p99: lq(k, 'p99'), max: lq(k, 'max') };
        row.dropped = med((x) => x.dropped); row.busy = med((x) => x.busyMsPerSec);
        rows.push(row);
        console.log(s.padEnd(9) + ' ' + String(b).padStart(6) + ' |' + [row.inputDelay, row.cursorLate, row.frameDelay, row.main].map((q) => f(q.p95) + f(q.p99) + f(q.max)).join('  |') +
            '  |' + f(row.tile.p50) + f(row.tile.p95) + f(row.tile.max) + '  | ' + String(row.dropped).padStart(4) + ' | ' + row.busy.toFixed(0).padStart(6) +
            ' | ' + (row.q ? row.q.late + ' ' + row.q.renewed + ' ' + (row.q.sliceP99 || 0).toFixed(1) + ' ' + row.q.sliceMax.toFixed(1) : '-') + (row.errors ? ' errors ' + row.errors : ''));
        if (row.consoleErrors.length) console.log('   console errors: ' + row.consoleErrors.join(' | '));
    }
    if (o.json) fs.writeFileSync(o.json, JSON.stringify({ args: o, node: process.version, rows }, null, 1));
    return rows;
}

/* ---------------------------------------------------------------- driver */
function median(a) { const s = a.slice().sort((x, y) => x - y); return s[(s.length - 1) >> 1]; }
function main() {
    const o = parseArgs(process.argv.slice(2));
    if (o.child) { process.stdout.write(JSON.stringify(o.loop ? runLoop(o) : runChild(o))); return; }
    const list = o.scenarios.split(',').filter(Boolean);
    for (const s of list) if (!SCENARIOS[s]) throw new Error('unknown scenario ' + s);
    if (o.check) { selfCheck(o, list); return; }
    if (o.loop) { loopMain(o, list); return; }
    plainMain(o, list);
}
/* --check: every scenario once, plain and --loop (budgets 0 and 2), a few rounds each (seconds):
 * each runs without an error, every connection's messages are handled and each role it has is
 * reported (plain --loop read the tile lag of scenarios without Full Map and threw) */
function selfCheck(o, list) {
    const q = Object.assign({}, o, { runs: 1, warm: 10, ticks: 25, json: '' });
    let bad = 0;
    const ok = (name, c) => { console.log((c ? 'ok   ' : 'FAIL ') + name); if (!c) bad++; };
    const plain = plainMain(q, list), loop = loopMain(Object.assign({}, q, { budgets: '0,2' }), list);
    for (const s of list) {
        const want = new Set(plan(s).map((c) => c.role)), p = plain.find((r) => r.scenario === s);
        ok('plain ' + s + ': roles ' + [...want].join(',') + ', no error', !!p && !p.errors && !p.consoleErrors.length && [...want].every((k) => p.roles[k] && p.roles[k].n > 0 && p.roles[k].n % plan(s).filter((c) => c.role === k).length === 0));
        for (const r of loop.filter((x) => x.scenario === s)) {
            ok('--loop ' + s + ' budget ' + r.budget + ': input, frame and every role\'s lag measured, no error', !r.errors && !r.consoleErrors.length && r.inputDelay.p95 >= 0 && r.frameDelay.p95 >= 0 &&
                ['main', 'unit', 'spect', 'tile'].every((k) => want.has(k) === (r[k].p95 >= 0)));
        }
    }
    console.log(bad ? bad + ' FAILED' : 'all passed');
    process.exitCode = bad ? 1 : 0;
}
function plainMain(o, list) {
    const raw = {};
    for (let r = 0; r < o.runs; r++) for (const s of list) {
        const args = [__filename, '--child', s, '--warm', String(o.warm), '--ticks', String(o.ticks)].concat(o.root ? ['--root', o.root] : []);
        (raw[s] || (raw[s] = [])).push(JSON.parse(String(cp.execFileSync(process.execPath, args, { maxBuffer: 1 << 26 }))));
    }
    const f = (v) => v.toFixed(3), rows = [];
    console.log('netbench' + (o.root ? ' (' + o.root + ')' : '') + ': ' + o.runs + ' runs x ' + o.ticks + ' update rounds (' + (o.ticks * 0.04) + ' s simulated, 25 / s per connection), medians, ms');
    console.log('scenario   conns  role   n/run   mean   p50    p95    p99    max   | round p50  p95    p99    max   | ms/s    | net on +%  | errors');
    for (const s of list) {
        const runs = raw[s], med = (get) => median(runs.map(get));
        const row = { scenario: s, conns: runs[0].conns, roles: {}, burst: {}, msPerSimSecond: med((x) => x.msPerSimSecond), overheadPct: runs[0].hasNet ? med((x) => x.overheadPct) : null,
            errors: runs.reduce((n, x) => n + x.errors, 0), consoleErrors: runs[0].consoleErrors, net: runs[0].net || null };
        ['p50', 'p95', 'p99', 'max'].forEach((k) => { row.burst[k] = med((x) => x.burst[k]); });
        for (const role of Object.keys(runs[0].roles)) {
            row.roles[role] = {};
            ['n', 'mean', 'p50', 'p95', 'p99', 'max'].forEach((k) => { row.roles[role][k] = med((x) => x.roles[role][k]); });
        }
        rows.push(row);
        let first = true;
        for (const role of Object.keys(row.roles)) {
            const q = row.roles[role];
            console.log((first ? s.padEnd(10) + ' ' + String(row.conns).padStart(5) : ' '.repeat(16)) + '  ' + role.padEnd(5) + ' ' + String(q.n).padStart(6) + '  ' + [q.mean, q.p50, q.p95, q.p99, q.max].map(f).join(' ') +
                (first ? ' | ' + [row.burst.p50, row.burst.p95, row.burst.p99, row.burst.max].map(f).join(' ') + ' | ' + row.msPerSimSecond.toFixed(2).padStart(7) +
                    ' | ' + (row.overheadPct === null ? '  -' : row.overheadPct.toFixed(1).padStart(5)) + '      | ' + row.errors : ''));
            first = false;
        }
        if (row.consoleErrors.length) console.log('   console errors: ' + row.consoleErrors.join(' | '));
        const nr = row.net && row.net.roles;
        if (nr) console.log('   clientProfiler.net (run 1, on rounds): ' + Object.keys(nr).map((k) => k + ' ' + (nr[k].cb ? nr[k].cb.n : 0) + ' msgs / ' + (nr[k].apply ? nr[k].apply.n : 0) + ' applied, cb p95 ' + (nr[k].cb ? nr[k].cb.p95 : 0) +
            (nr[k].shift ? ', mean shift ' + nr[k].shift.mean + ' lz4 ' + (nr[k].lz4 ? nr[k].lz4.mean : 0) + ' check ' + (nr[k].check ? nr[k].check.mean : 0) + ' apply ' + (nr[k].apply ? nr[k].apply.mean : 0) : '')).join('; '));
    }
    if (o.json) fs.writeFileSync(o.json, JSON.stringify({ args: o, node: process.version, rows }, null, 1));
    return rows;
}
main();
