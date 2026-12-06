/* Team positions (relay opcode 30) and waves (opcode 45) between two agar.io connections with
 * their own map scale, offset and mirror, with real code cut out of ogario/ogario.v4.js:
 * getPlayerX/Y, sendPlayerPosition, updateTeamPlayerPosition, the lmTeam* helpers, the wave
 * send/receive path (sendTeamWave, sendWavePing, readWavePing...), readMessage, minimapCell,
 * and LM.setMapOffset / _lmApplyFullBorder / translateX/Y (the Rotate Map flip that matches a
 * mirrored connection to the team frame, as the cell parser applies it).
 * A point of the shared world W is raw = C + s * W / k on a connection (C its border centre,
 * k = 14142.1 / its border width, s its mirror); every client must put a teammate there.
 * Checked: borders 14098.493 and 14189.596 wide, all 4 mirror cases on both sides, the
 * teammate marker and the wave within 2 units of the true spot; the op30 packet stays 17
 * bytes with the same fields; an older build's positions and waves placed exactly as before;
 * private servers and Expanding Land unchanged (scale 1); a Delta wave on such a border.
 * With multibox the position sent (and LMEvents.api.getPosition, the Socket3 "pos" message) is the
 * player you control (lmMyPosition), not the camera centre, with that player's mass.
 * node developers/tests/teamscale.js [ogario.v4.js] */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import sourceAst = require('./lib/source-ast');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
const srcAst = sourceAst.symbols(src, 'ogario.v4.js');
let failed = 0;
const check = (name: string, ok: boolean, info?: unknown): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + info + ']')); if (!ok) failed++; };
const safe = (name: string, fn: () => void): void => { try { fn(); } catch (e) { check(name, false, 'threw ' + (e && (e as Error).message)); } };

function block(i: number): string | null {
    if (i < 0) return null;
    let d = 0, k = src.indexOf('{', i);
    for (; k < src.length; k++) {
        if (src[k] === '{') d++;
        else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1);
    }
    return null;
}
/* a method from its header to the matching closing brace; null when the source has none */
function method(header: string): string | null {
    const i = src.indexOf('\n        ' + header);
    return i < 0 ? null : block(i + 1);
}
const need = (s: string | null, what: string): string => { if (!s) { console.log('FAIL source marker not found: ' + what); process.exit(1); } return s; };
/* the lmTeam* helpers are new: an older source runs without them (its own behaviour) */
const APP = ['getPlayerX()', 'getPlayerY()', 'sendPlayerPosition()', 'updateTeamPlayerPosition(message)', 'checkPlayerID(id)',
    'isSocketOpen()', 'createView(value)', 'sendBuffer(value)', 'readMessage(message)',
    'lmWaveStats()', 'lmWaveOffsetX()', 'lmWaveOffsetY()', 'lmWaveSeen(', 'lmWaveSenderIndex(', 'readWavePing(view)',
    'lmPingLabel(type)', 'lmMarkerPoint()', 'sendTeamWave()', 'lmWaveRoute()', 'sendWavePing(', 'updateTarget('];
const appSrc = APP.map(h => need(method(h), h));
const OPT = ['lmTeamScale(', 'lmTeamWorldOut(', 'lmTeamWorldIn('].map(h => method(h)).filter((x): x is string => Boolean(x));
const LMSRC = ['sendWaves(', 'setMapOffset(', '_lmBorderValid(', '_lmApplyFullBorder(', '_lmFullBorderNow()', 'translateX(x)', 'translateY(x)']
    .map(h => need(method(h), h));
const cellSrc = need(block(src.indexOf('function minimapCell(')), 'minimapCell');
/* "my position" (the player you control, else the main player, else the camera); an older source has none */
const myPosSrc = [block(src.indexOf('function getActiveSpect(')), block(src.indexOf('function lmMyPosition() {')), block(src.indexOf('function lmPlayerPoint('))].filter((x): x is string => Boolean(x)).join('\n');

const W = 14142.135623730952;
const VNR: Record<string, number> = { '1,1': 0, '-1,1': 1, '-1,-1': 2, '1,-1': 3 }; /* vnr of a mirror [sx, sy] */

interface ConnSpec { kind?: string; s: [number, number]; w: number; h: number; cx: number; cy: number }
interface WaveObj { x: number; y: number; sender?: string }
interface LmScaleObj {
    Waves: WaveObj[]; _lmPings: unknown[]; mapSize: number; mapOffset: number;
    mapOffsetX: number; mapOffsetY: number; mapOffsetFixed: boolean;
    connectionIntegrity: boolean; serverType: string; isLegendWorld: boolean;
    cursorX: number; cursorY: number; play: boolean; playerCells?: unknown[];
    playerCellsMulti: unknown[]; playerMass: number; vnr: number; vector: number[][];
    playerX?: number; playerY?: number; viewXTrue?: number; viewYTrue?: number;
    setMapOffset(l: number, t: number, r: number, b: number): void;
    translateX(x: number): number;
    translateY(y: number): number;
}
interface TeamPlayer { id?: number; x: number; y: number }
interface RelaySocket {
    isFake?: boolean; readyState: number; OPEN: number; sockets?: Array<{ readyState: number }>;
    sent: DataView[]; send(b: ArrayBuffer): void;
}
interface TeamAppObj {
    playerID: number; teamPlayers: TeamPlayer[]; socket: RelaySocket; targeting: boolean;
    sendPlayerPosition(): void; sendTeamWave(): void; readMessage(v: DataView): void;
    getPlayerX(): number; getPlayerY(): number;
    lmWaveOffsetX(): number; lmWaveOffsetY(): number;
    lmTeamScale?(axis: number): number;
}
interface SpectUnit { number: number; player: boolean; playerCellIDs?: number[]; playerX?: number; playerY?: number; playerMass?: number }

function page(conn: ConnSpec, opts?: { playerID?: number }) {
    const o = opts || {};
    let clock = 1000000;
    const ctx: {
        console: { log(): void; warn(): void; debug(): void; error(): void };
        Date: { now(): number }; Math: Math; Number: NumberConstructor; Array: ArrayConstructor;
        Object: ObjectConstructor; String: StringConstructor; DataView: DataViewConstructor;
        ArrayBuffer: ArrayBufferConstructor; Uint8Array: Uint8ArrayConstructor; RangeError: RangeErrorConstructor; JSON: JSON;
        defaultSettings: { splitRangeColor: string; miniMapTeammatesColor: string };
        defaultmapsettings: Record<string, unknown>; lmT: (k: string) => string;
        $: () => { val(): string; includes(): boolean }; setTimeout(): number;
        toastr: { info(): void; error(): void }; ogarcopythelb: { color: string }; WebSocket: { OPEN: number };
        window?: typeof ctx;
        LM?: LmScaleObj; ogario?: LmScaleObj; legendmod?: LmScaleObj;
        ogarioWS?: RelaySocket; application?: TeamAppObj & Record<string, unknown>;
        Socket3?: { readyState: number; send(t: string): void };
        unescape?: (s: string) => string; encodeURIComponent?: (s: string) => string;
        spects?: SpectUnit[]; multiboxPlayerEnabled?: number | null;
    } = {
        console: { log() { }, warn() { }, debug() { }, error() { } },
        Date: { now: () => clock }, Math, Number, Array, Object, String, DataView, ArrayBuffer, Uint8Array, RangeError, JSON,
        defaultSettings: { splitRangeColor: '#00e6ff', miniMapTeammatesColor: '#ffffff' },
        defaultmapsettings: {},
        lmT: (k) => k,
        $: () => ({ val: () => '', includes: () => false }),
        setTimeout: () => 0,
        toastr: { info() { }, error() { } },
        ogarcopythelb: { color: '#123456' },
        WebSocket: { OPEN: 1 }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(myPosSrc, ctx);
    const LM = vm.runInContext('({' + LMSRC.join(',\n') + ', addSpect() { } })', ctx) as LmScaleObj;
    Object.assign(LM, {
        Waves: [], _lmPings: [], mapSize: 14142, mapOffset: 7071, mapOffsetX: 0, mapOffsetY: 0, mapOffsetFixed: false,
        connectionIntegrity: false, serverType: '', isLegendWorld: false, cursorX: 0, cursorY: 0,
        play: true, playerCellsMulti: [], playerMass: 1234, vnr: 0, vector: [[0, 0], [1, 0], [1, 1], [0, 1]]
    });
    ctx.LM = ctx.ogario = ctx.legendmod = LM;
    const app = vm.runInContext('({' + appSrc.concat(OPT).join(',\n') + '})', ctx) as TeamAppObj & Record<string, unknown>;
    const relay: RelaySocket = { isFake: true, readyState: 1, OPEN: 1, sockets: [{ readyState: 1 }], sent: [], send(b) { this.sent.push(new DataView(b)); } };
    Object.assign(app, { playerID: o.playerID || 7, teamPlayers: [], socket: relay, targeting: false });
    ctx.ogarioWS = relay;
    ctx.application = app;
    vm.runInContext(cellSrc, ctx);
    /* the connection: border edges from centre C and width per axis */
    const kind = conn.kind || 'agar';
    LM.isLegendWorld = kind === 'el'; LM.connectionIntegrity = kind === 'agar'; LM.serverType = kind === 'agar' ? 'agario' : '';
    if (kind === 'el') LM.mapOffset = 0;
    LM.setMapOffset(conn.cx - conn.w / 2, conn.cy - conn.h / 2, conn.cx + conn.w / 2, conn.cy + conn.h / 2);
    LM.vnr = VNR[conn.s.join()];
    const kx = kind === 'agar' ? W / conn.w : 1, ky = kind === 'agar' ? W / conn.h : 1;
    /* a world point on this connection: raw as the server sends it, local as the cells keep it */
    const local = (wx: number, wy: number) => {
        let x = conn.cx + conn.s[0] * wx / kx, y = conn.cy + conn.s[1] * wy / ky;
        if (LM.vector[LM.vnr][0]) x = LM.translateX(x);
        if (LM.vector[LM.vnr][1]) y = LM.translateY(y);
        return { x, y };
    };
    return {
        ctx, LM, app, relay, kx, ky, local,
        tick(ms: number) { clock += ms; },
        at(wx: number, wy: number) { const p = local(wx, wy); LM.playerX = p.x; LM.playerY = p.y; },
        addMate(id: number): TeamPlayer { const m = vm.runInContext('new minimapCell(' + id + ', "mate", "mate", "")', ctx) as TeamPlayer; app.teamPlayers.push(m); return m; },
        recv(v: DataView) { app.readMessage(v); }
    };
}
/* where this client shows a teammate (minimap, edge arrows: x - mapOffsetX in the cells' frame) */
const shown = (p: ReturnType<typeof page>, m: TeamPlayer) => ({ x: m.x - p.LM.mapOffsetX, y: m.y - p.LM.mapOffsetY });
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

const A0 = { w: 14098.493, h: 14080.25, cx: 1234.5, cy: -876.25 };
const B0 = { w: 14189.596, h: 14197.75, cx: -2222.75, cy: 3333.5 };
const MIRRORS: Array<[number, number]> = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
/* points near the edges and the centre (the error grows with the distance from the centre) */
const PTS: Array<[number, number]> = [[7000, -6990], [-6995, 7005], [3561.4, 2048.7], [-7020.2, -7011.9], [6.3, -4.8], [6990.6, 6999.1], [-12.5, 7030.3]];

/* ---------- 1. new build to new build: marker and wave on the true spot ---------- */
let worstPos = 0, worstWave = 0, layoutOk = true, layoutInfo = '';
for (const sa of MIRRORS) for (const sb of MIRRORS) safe('mirror ' + sa + ' / ' + sb, () => {
    const A = page(Object.assign({ s: sa }, A0), { playerID: 7001 });
    const B = page(Object.assign({ s: sb }, B0), { playerID: 7002 });
    const mate = B.addMate(7001);
    for (const [wx, wy] of PTS) {
        A.at(wx, wy);
        A.app.sendPlayerPosition();
        const pkt = A.relay.sent[A.relay.sent.length - 1];
        if (!pkt || pkt.byteLength !== 17 || pkt.getUint8(0) !== 30 || pkt.getUint32(1, true) !== 7001 || pkt.getUint32(13, true) !== 1234) {
            layoutOk = false; layoutInfo = pkt ? pkt.byteLength + ' bytes' : 'not sent';
        }
        B.recv(pkt);
    }
    /* the last point again (positions are classified once several have come) */
    for (const [wx, wy] of PTS) {
        A.at(wx, wy);
        A.app.sendPlayerPosition();
        B.recv(A.relay.sent[A.relay.sent.length - 1]);
        const truth = B.local(wx, wy);
        worstPos = Math.max(worstPos, dist(shown(B, mate), truth));
        /* wave at the same spot (A's cursor there) */
        const c = A.local(wx, wy);
        A.LM.cursorX = c.x; A.LM.cursorY = c.y;
        A.tick(400); B.tick(400);
        A.app.sendTeamWave();
        B.recv(A.relay.sent[A.relay.sent.length - 1]);
        const w = B.LM.Waves[B.LM.Waves.length - 1];
        worstWave = Math.max(worstWave, w && w.sender !== 'wave:self' ? dist(w, truth) : Infinity);
    }
});
check('teammate marker within 2 units of the true spot (2 borders, 16 mirror pairs): worst ' + worstPos.toFixed(2), worstPos < 2, 'worst ' + worstPos.toFixed(2));
check('wave within 2 units of the true spot (2 borders, 16 mirror pairs): worst ' + worstWave.toFixed(2), worstWave < 2, 'worst ' + worstWave.toFixed(2));
check('op30 layout unchanged: 17 bytes, u8 30, u32 id, i32 x, i32 y, u32 mass', layoutOk, layoutInfo);

/* ---------- 2. an older build (centred units of its own connection, truncated) ---------- */
safe('older build', () => {
    const B = page(Object.assign({ s: [1, 1] as [number, number] }, B0), { playerID: 7002 });
    const mate = B.addMate(5);
    const packet = (x: number, y: number) => { const v = new DataView(new ArrayBuffer(17)); v.setUint8(0, 30); v.setUint32(1, 5, true); v.setInt32(5, x, true); v.setInt32(9, y, true); v.setUint32(13, 500, true); return v; };
    /* three even sums first, then odd ones: every position as it came (as before) */
    const seq = [[6900, -6900], [6902, -6900], [6904, -6898], [6905, -6898], [-7003, 7001], [12, 13], [-5, 2]];
    let asBefore = true;
    for (const [x, y] of seq) {
        B.recv(packet(x, y));
        if (mate.x !== x || mate.y !== y) asBefore = false;
    }
    check('older build: every position placed exactly as before', asBefore, mate.x + ',' + mate.y);
    /* stays an older build: even sums later are still taken as they come */
    for (let i = 0; i < 10; i++) B.recv(packet(1000 + 2 * i, 2000));
    check('older build: still placed as before after many even sums', mate.x === 1018 && mate.y === 2000, mate.x + ',' + mate.y);
    /* its wave: in its own units, as before */
    const wv = new DataView(new ArrayBuffer(14));
    wv.setUint8(0, 45); wv.setUint16(1, 5, true); wv.setUint16(3, 5, true); wv.setUint8(5, 4); wv.setInt32(6, 6800, true); wv.setInt32(10, -6700, true);
    B.recv(wv);
    const w = B.LM.Waves[B.LM.Waves.length - 1];
    check('older build: its wave placed as before', !!w && w.x === 6800 - B.LM.mapOffsetX && w.y === -6700 - B.LM.mapOffsetY, w && w.x + ',' + w.y);
});

/* ---------- 3. an older receiver of the new packet: no worse than the scale difference ---------- */
safe('older receiver', () => {
    const A = page(Object.assign({ s: [1, 1] as [number, number] }, A0));
    const B = page(Object.assign({ s: [1, 1] as [number, number] }, B0));
    let worst = 0;
    for (const [wx, wy] of PTS) {
        A.at(wx, wy);
        A.app.sendPlayerPosition();
        const v = A.relay.sent[A.relay.sent.length - 1];
        /* the older updateTeamPlayerPosition: the values as they come */
        const t = B.local(wx, wy);
        worst = Math.max(worst, Math.hypot(v.getInt32(5, true) - B.LM.mapOffsetX - t.x, v.getInt32(9, true) - B.LM.mapOffsetY - t.y));
    }
    check('older receiver: within the scale difference of its own map (< 50 units): ' + worst.toFixed(1), worst < 50, worst.toFixed(1));
});

/* ---------- 4. scale 1: private servers and Expanding Land as before ---------- */
const scaleOneCases: Array<[string, Omit<ConnSpec, 's'>]> = [['private server', { kind: 'private', w: 12000, h: 10000, cx: 3000, cy: -3000 }], ['Expanding Land', { kind: 'el', w: 14142, h: 14142, cx: 0, cy: 0 }]];
for (const [name, conn] of scaleOneCases) safe(name, () => {
    const A = page(Object.assign({ s: [1, 1] as [number, number] }, conn), { playerID: 31 });
    check(name + ': scale 1', !A.app.lmTeamScale || (A.app.lmTeamScale(0) === 1 && A.app.lmTeamScale(1) === 1));
    let worst = 0;
    for (const [px, py] of [[1234.7, -2345.2], [-4000.4, 3999.6], [10.5, 11.5]]) {
        A.LM.playerX = px; A.LM.playerY = py;
        A.app.sendPlayerPosition();
        const v = A.relay.sent[A.relay.sent.length - 1];
        worst = Math.max(worst, Math.abs(v.getInt32(5, true) - A.app.getPlayerX()), Math.abs(v.getInt32(9, true) - A.app.getPlayerY()));
    }
    check(name + ': positions sent as before (less than 1 unit)', worst < 1, worst);
    A.LM.cursorX = 1500; A.LM.cursorY = -1500;
    A.app.sendTeamWave();
    const v = A.relay.sent[A.relay.sent.length - 1];
    check(name + ': wave sent as before', v.getInt32(6, true) === Math.round(1500 + A.app.lmWaveOffsetX()) && v.getInt32(10, true) === Math.round(-1500 + A.app.lmWaveOffsetY()));
});

/* ---------- 5. Delta's wave (its stage: the map scaled to 14142 and centred) ---------- */
safe('Delta wave', () => {
    const B = page(Object.assign({ s: [1, 1] as [number, number] }, B0));
    const wv = new DataView(new ArrayBuffer(14));
    const [wx, wy] = [6950.2, -7001.7];
    wv.setUint8(0, 45); wv.setUint16(1, 99, true); wv.setUint16(3, 42, true); wv.setUint8(5, 4);
    wv.setInt32(6, Math.round(wx * 14142 / W), true); wv.setInt32(10, Math.round(wy * 14142 / W), true);
    B.recv(wv);
    const w = B.LM.Waves[B.LM.Waves.length - 1];
    const d = w ? dist(w, B.local(wx, wy)) : Infinity;
    check('a Delta wave on a 14189.6 wide border: within 2 units of its spot', d < 2, d.toFixed(2));
});

/* ---------- 6. multibox: the team position is where you are (the player you control), not the camera ---------- */
safe('multibox position', () => {
    const A = page({ kind: 'private', s: [1, 1], w: 12000, h: 10000, cx: 3000, cy: -3000 }, { playerID: 41 });
    const sent = (): number[] => { A.app.sendPlayerPosition(); const v = A.relay.sent[A.relay.sent.length - 1]; return [v.getInt32(5, true) - A.LM.mapOffsetX, v.getInt32(9, true) - A.LM.mapOffsetY, v.getUint32(13, true)]; };
    const near = (p: number[], x: number, y: number) => Math.abs(p[0] - x) < 1.01 && Math.abs(p[1] - y) < 1.01;
    /* the camera between both players (middle view), the main player and a unit elsewhere */
    Object.assign(A.LM, { playerX: 0, playerY: 0, playerCells: [{}], viewXTrue: 1234.7, viewYTrue: -2345.2 });
    A.ctx.spects = [{ number: 1, player: false }, { number: 2, player: true, playerCellIDs: [3], playerX: -4000.4, playerY: 3999.6, playerMass: 777 }];
    let p = sent();
    check('multibox: main player controlled: its own cells, not the camera', near(p, 1234.7, -2345.2), p);
    check('multibox: main player controlled: its mass', p[2] === 1234, p);
    A.ctx.multiboxPlayerEnabled = 2;
    p = sent();
    check('multibox: a unit controlled: that unit', near(p, -4000.4, 3999.6), p);
    check('multibox: a unit controlled: the unit\'s mass, not the main player\'s', p[2] === 777, p);
    A.ctx.spects[1].playerCellIDs = [];
    p = sent();
    check('multibox: the controlled unit dead: the main player', near(p, 1234.7, -2345.2), p);
    check('multibox: the controlled unit dead: the main player\'s mass', p[2] === 1234, p);
});

/* ---------- 6b. Socket3 "pos": the same position and mass, in the getPlayerX/Y frame ---------- */
safe('Socket3 position', () => {
    const A = page({ kind: 'private', s: [1, 1], w: 12000, h: 10000, cx: 3000, cy: -3000 }, { playerID: 42 });
    const s3 = need(method('sendSocket3Position()'), 'sendSocket3Position()');
    const msgs: Array<{ x: number; y: number; mass: number }> = [];
    Object.assign(A.ctx, { Socket3: { readyState: 1, send(t: string) { msgs.push((JSON.parse(t) as { msg: { x: number; y: number; mass: number } }).msg); } }, unescape: (s: string) => s, encodeURIComponent: (s: string) => s });
    const app = vm.runInContext('({' + [s3, need(method('getMass()'), 'getMass()')].join(',\n') + ', sendChatInvisibleData() { } })', A.ctx) as { getMass(): number; sendSocket3Position(): void };
    A.ctx.application = Object.assign(A.app, { lastSentNick: 'me', getMass: app.getMass });
    const sent = () => { app.sendSocket3Position(); const m = msgs[msgs.length - 1]; return [m.x - A.LM.mapOffsetX, m.y - A.LM.mapOffsetY, m.mass].map(v => Math.round(v * 10) / 10); };
    Object.assign(A.LM, { playerX: 10, playerY: 20, playerCells: [{}], viewXTrue: 1234.7, viewYTrue: -2345.2 });
    A.ctx.spects = [{ number: 3, player: true, playerCellIDs: [3], playerX: -4000.4, playerY: 3999.6, playerMass: 555 }];
    let p = sent();
    check('Socket3 pos: main player: its own cells and mass, not the camera', p.join() === '1234.7,-2345.2,1234', p);
    A.ctx.multiboxPlayerEnabled = 3;
    p = sent();
    check('Socket3 pos: a unit controlled: that unit and its mass', p.join() === '-4000.4,3999.6,555', p);
    A.ctx.multiboxPlayerEnabled = null; A.LM.playerCells = [];
    p = sent();
    check('Socket3 pos: no own cells: the camera and the main player\'s mass, as before', p.join() === '10,20,1234', p);
});

/* ---------- 7. LMEvents.api.getPosition: the same position (map offset added as before) ---------- */
safe('LMEvents getPosition', () => {
    const evSrc = '(function () {' + srcAst.block('if(window.LMEvents&&window.LMEvents._lm===1)') + '})();';
    const ctx: {
        console: Console; Object: ObjectConstructor; Math: Math; Number: NumberConstructor;
        String: StringConstructor; Array: ArrayConstructor; Date: DateConstructor; WeakSet: WeakSetConstructor;
        window?: typeof ctx;
        legendmod?: Record<string, unknown>;
        spects?: SpectUnit[];
        multiboxPlayerEnabled?: number | null;
        LMEvents?: { api: { getPosition(): { x: number; y: number }; getMass(): number } };
    } = { console, Object, Math, Number, String, Array, Date, WeakSet };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(evSrc + '\n' + myPosSrc, ctx);
    ctx.legendmod = { mapOffsetX: 7000, mapOffsetY: -7000, play: true, playerX: 0, playerY: 0, playerCells: [{}], viewXTrue: 100.4, viewYTrue: 200.6 };
    ctx.spects = [{ number: 5, player: true, playerCellIDs: [1], playerX: -300, playerY: 400 }];
    const g = () => { const q = ctx.LMEvents!.api.getPosition(); return q.x + ',' + q.y; };
    /* getMass: the mass of the same player (the unit you control while it lives, else the main one) */
    ctx.legendmod.playerMass = 1500.4; ctx.spects[0].playerMass = 820.6;
    const m = () => ctx.LMEvents!.api.getMass();
    check('getPosition: the main player\'s own cells, not the camera', g() === '7100,-6799', g());
    check('getMass: the main player\'s mass', m() === 1500, m());
    ctx.multiboxPlayerEnabled = 5;
    check('getPosition: the multibox unit you control', g() === '6700,-6600', g());
    check('getMass: the mass of the multibox unit you control (as getPosition)', m() === 821, m());
    ctx.legendmod.play = false; ctx.legendmod.playerMass = 0;
    check('getMass: the main player dead, the unit you control alive: its mass', m() === 821, m());
    ctx.spects[0].playerCellIDs = []; ctx.legendmod.play = true; ctx.legendmod.playerMass = 1500;
    check('getMass: the unit you control dead: the main player\'s mass', m() === 1500, m());
    ctx.spects[0].playerCellIDs = [1];
    ctx.multiboxPlayerEnabled = null; ctx.legendmod.play = false; ctx.legendmod.playerX = 50;
    check('getPosition: not playing: the camera, as before', g() === '7050,-7000', g());
});

/* the 250 cap counts present teammates: at the cap the oldest dead one unseen for 60 s makes room */
safe('teammate cap', () => {
    const roomSrc = method('_lmTeamRoom()');
    if (!roomSrc) { check('teammate cap: an older source has no _lmTeamRoom (skipped)', true); return; }
    const now = 1e7, ctx = { Date: { now: () => now } };
    vm.createContext(ctx);
    const app = vm.runInContext('({' + roomSrc + '})', ctx) as { teamPlayers: Array<{ id: number; alive: boolean; updateTime: number }>; targetID?: number; _lmTeamRoom(): boolean };
    const mk = (id: number, alive: boolean, at: number) => ({ id, alive, updateTime: at });
    app.teamPlayers = [];
    for (let i = 0; i < 250; i++) app.teamPlayers.push(mk(i + 1, true, now));
    check('teammate cap: 250 present: a new one is refused', app._lmTeamRoom() === false && app.teamPlayers.length === 250);
    app.teamPlayers[10] = mk(11, false, now - 30000);
    check('teammate cap: dead for only 30 s: still refused', app._lmTeamRoom() === false && app.teamPlayers.length === 250);
    app.teamPlayers[20] = mk(21, false, now - 90000); app.teamPlayers[30] = mk(31, false, now - 120000); app.targetID = 31;
    check('teammate cap: the oldest dead one unseen for 60 s (not the target) makes room',
        app._lmTeamRoom() === true && app.teamPlayers.length === 249 && !app.teamPlayers.some(p => p.id === 21) && app.teamPlayers.some(p => p.id === 31));
});

/* ---------- 8. relay slow poll: a tick that finds the previous attempt still connecting keeps the game ---------- */
safe('relay slow poll', () => {
    const conn = block(src.indexOf('\n        connect() {\n            /* A socket to the same relay') + 1);
    if (!conn) { check('relay slow poll: an older source has no relay connect() (skipped)', true); return; }
    class FakeWS {
        url: string; readyState = 0;
        static CONNECTING = 0; static OPEN = 1;
        onopen?: () => void; onclose?: ((e: Record<string, unknown>) => void) | undefined;
        constructor(url: string) { this.url = url; sockets.push(this); }
    }
    const sockets: FakeWS[] = [], timers: Array<{ f: () => void; ms: number; iv?: boolean }> = [];
    const ogario: { play: boolean; playerColor: string | null } = { play: true, playerColor: '#ff0000' };
    const ctx: Record<string, unknown> = {
        console: { log() { } }, Math, WebSocket: FakeWS, ogario, consoleMsgLM: '',
        setTimeout: (f: () => void, ms: number) => (timers.push({ f, ms }), timers.length), clearTimeout() { },
        setInterval: (f: () => void, ms: number) => (timers.push({ f, ms, iv: true }), timers.length), clearInterval() { }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    const app = vm.runInContext('({' + conn + '})', ctx) as {
        publicIP: string; customSkinsMap: Record<string, string>; socket?: FakeWS; _lmRelayRetries?: number; _lmRelayReconnecting?: boolean;
        connect(): void;
    };
    let flushed = 0, spawns = 0;
    Object.assign(app, {
        publicIP: 'wss://relay.example/', customSkinsMap: { Bob: 'x' } as Record<string, string>,
        closeConnection() { if (app.socket) app.socket.onclose = undefined; },
        flushData() { flushed++; app.customSkinsMap = {}; ogario.play = false; ogario.playerColor = null; },
        flushPartyData() { (app as unknown as { teamPlayers: unknown[] }).teamPlayers = []; }, setParty() { }, _lmResetSentPartyData() { }, sendPartyData() { },
        createView: (n: number) => new DataView(new ArrayBuffer(n)), sendBuffer() { }, sendPlayerSpawn() { spawns++; }
    });
    app.connect();                              /* the join: a fresh start (flushData), then you play */
    flushed = 0; ogario.play = true; ogario.playerColor = '#ff0000'; app.customSkinsMap = { Bob: 'x' };
    /* 20 failed reconnects: the next drop starts the 60 s slow poll */
    app._lmRelayRetries = 20;
    sockets[0].readyState = 3; sockets[0].onclose!({});
    const poll = timers.find(t => t.iv && t.ms === 60000)!;
    poll.f();                                   /* this tick's attempt to a dead host ... */
    poll.f();                                   /* ... still connects at the next tick (TCP connect: 75-127 s) */
    check('relay slow poll: a tick during a pending attempt keeps play, colour and skins (no flushData)',
        flushed === 0 && (ogario.play as boolean) === true && ogario.playerColor === '#ff0000' && app.customSkinsMap.Bob === 'x' && sockets.length === 2 && !app._lmRelayReconnecting,
        'flushData ' + flushed + ', play ' + ogario.play + ', sockets ' + sockets.length + ', reconnecting ' + app._lmRelayReconnecting);
    sockets[1].readyState = 1; sockets[1].onopen!();
    check('relay slow poll: the reopened relay is told you are playing (spawn sent)', spawns === 1, 'spawns ' + spawns);
    /* a join (not a reconnect) while the same relay still connects: a fresh start, as before */
    sockets.push(app.socket = new FakeWS('wss://relay.example/'));
    app.connect();
    check('relay connect: a join while the relay still connects flushes as before', flushed === 1 && (ogario.play as boolean) === false, 'flushData ' + flushed);
});

/* Real standby wrapper plus app connect/close: an intentional replacement must
 * stop the old relay, keep the same relay adapter and never retry the old socket,
 * keep caches/queues safe and preserve protocol order (CE-04 + CE-10). */
safe('standby relay lifecycle and packet ownership', () => {
    const standby = fs.readFileSync(path.join(__dirname, '..', '..', 'LMexpress', 'standby-server.js'), 'utf8');
    const start = standby.indexOf('if (!window.recovery) {');
    const conn = method('connect() {'), close = method('closeConnection(keepRecovery) {') || method('closeConnection() {');
    if (start < 0 || !conn || !close) throw new Error('missing relay source');
    interface StandbyWS {
        url: string; protocol: string; readyState: number; OPEN: number; sent: unknown[];
        queue: unknown[]; playerID: number; onopen?: () => void; onclose?: () => void; onmessage: ((e: { data: ArrayBuffer }) => void) | null;
        send(data: ArrayBuffer | unknown): void; close(): void;
    }
    const sockets: StandbyWS[] = [], timers = new Map<number, { fn: () => void; ms: number }>();
    let timerId = 0;
    class FakeWS implements StandbyWS {
        url: string; protocol: string; readyState = 0; OPEN = 1; sent: unknown[] = [];
        queue: unknown[] = []; playerID = 0; onmessage: ((e: { data: ArrayBuffer }) => void) | null = null; onclose?: () => void;
        static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
        constructor(url: string, protocol: string) {
            this.url = url; this.protocol = protocol; sockets.push(this);
        }
        send(data: ArrayBuffer | unknown) { if (this.readyState !== 1) throw new Error('send on closed socket'); this.sent.push(data instanceof ArrayBuffer ? data.slice(0) : data); }
        close() { this.readyState = 3; if (this.onclose) this.onclose(); }
    }
    const ctx: {
        WebSocket: typeof FakeWS; document: { body: { innerText: string; innerHTML: string } };
        weirdoitem: string; ogario: { play: boolean }; console: Console; DataView: DataViewConstructor; ArrayBuffer: ArrayBufferConstructor;
        setTimeout(fn: () => void, ms: number): number; clearTimeout(id: number): void;
        window?: typeof ctx; ogarioWS?: unknown;
    } = {
        WebSocket: FakeWS, document: { body: { innerText: 'legendmod.ml', innerHTML: '' } },
        weirdoitem: 'test-fingerprint', ogario: { play: false }, console, DataView, ArrayBuffer,
        setTimeout(fn, ms) { timers.set(++timerId, { fn, ms }); return timerId; },
        clearTimeout(id) { timers.delete(id); }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(standby.slice(start), ctx);
    interface AdapterSocket {
        isFake?: boolean; readyState: number; cached: Record<number, DataView>; sockets: StandbyWS[];
        onmessage?: ((ev: { data: ArrayBuffer }) => void) | null;
        send(b: ArrayBuffer): void; close(): void;
    }
    const app = vm.runInContext('({' + conn + ',' + close + '})', ctx) as {
        publicIP: string; socket: AdapterSocket | null;
        connect(): void; closeConnection(): void;
    };
    Object.assign(app, {
        publicIP: 'wss://wss.ogario.eu:3443',
        flushData() {}, flushPartyData() {}, setParty() {}, _lmResetSentPartyData() {}, sendPartyData() {},
        createView(n: number) { return new DataView(new ArrayBuffer(n)); },
        sendBuffer(v: { buffer: ArrayBuffer }) { app.socket && app.socket.send(v.buffer); }
    });
    app.connect();
    const first = app.socket!, a = sockets[0];
    check('standby initial: expected Delta relay and native constructor restored', !!first.isFake && /chat\.delt\.io/.test(a.url) && ctx.WebSocket === FakeWS);
    /* Disconnected burst: 10,000 position (op 30) and chat (op 100) calls stay bounded */
    const posBuf = new ArrayBuffer(17); new DataView(posBuf).setUint8(0, 30);
    for (let i = 0; i < 10000; i++) first.send(posBuf);
    const chatBuf = new ArrayBuffer(10); new DataView(chatBuf).setUint8(0, 100);
    first.send(chatBuf);
    check('standby CE-10: disconnected position burst & ephemeral chat do not bloat queue', a.queue.length === 0, 'queue ' + a.queue.length);

    /* Immutable opcode 20 cache and single opcode 0 dispatch */
    const recvOps: number[] = [];
    first.onmessage = (ev) => recvOps.push(new DataView(ev.data).getUint8(0));
    a.readyState = 1; a.onopen!();
    check('standby initial: one heartbeat and handshake 0/5 sent on open', timers.size === 1 && [...timers.values()][0].ms === 25000 &&
        (a.sent.slice(0, 2) as ArrayBuffer[]).map((b) => new DataView(b).getUint8(0)).join(',') === '0,5');
    a.onmessage!({ data: new ArrayBuffer(2) }); /* truncated op 0 ignored */
    const idPkt = new DataView(new ArrayBuffer(5)); idPkt.setUint8(0, 0); idPkt.setUint32(1, 0x11223344, true);
    a.onmessage!({ data: idPkt.buffer });
    check('standby CE-10: truncated op 0 ignored, valid op 0 dispatches once', a.playerID === 0x11223344 && recvOps.join(',') === '0', recvOps.join(','));
    const metaBuf = new ArrayBuffer(9);
    const metaView = new DataView(metaBuf); metaView.setUint8(0, 20); metaView.setUint32(1, 0xdeadbeef, true);
    first.send(metaBuf);
    const sentMeta = a.sent[a.sent.length - 1] as ArrayBuffer;
    check('standby CE-10: opcode 20 rewrites socket ID on copy without mutating caller/cached buffer',
        new DataView(metaBuf).getUint32(1, true) === 0xdeadbeef &&
        first.cached[20].getUint32(1, true) === 0xdeadbeef &&
        new DataView(sentMeta).getUint32(1, true) === 0x11223344);

    a.readyState = 3; a.onclose!();
    const pending = [...timers.values()][0];
    check('standby unexpected drop: one retry after 5s', timers.size === 1 && pending.ms === 5000);
    const aOnmsg = a.onmessage!;
    app.connect();
    const second = app.socket!, b = sockets[1];
    check('standby replace: same adapter, new Delta socket, old retry cancelled, cached cleared',
        second !== first && !!second.isFake && /chat\.delt\.io/.test(b.url) && ctx.ogarioWS === second &&
        first.readyState === 3 && Object.keys(first.cached).length === 0 && timers.size === 0);
    pending.fn();
    first.close();
    const oldRecv = recvOps.length;
    aOnmsg.call(a, { data: idPkt.buffer });
    check('standby stale timer, repeat close, and stale onmessage ignored', sockets.length === 2 && ctx.ogarioWS === second && a.onmessage === null && recvOps.length === oldRecv);
    b.readyState = 1; b.onopen!();
    /* Cached op 10 sent only AFTER handshake 0/5 on inner socket reconnect */
    const stateBuf = new ArrayBuffer(6); new DataView(stateBuf).setUint8(0, 10);
    second.send(stateBuf);
    b.readyState = 3; b.onclose!();
    const [key, retry] = [...timers.entries()][0]; timers.delete(key); retry.fn();
    const c = sockets[2];
    c.readyState = 1; c.onopen!();
    const openOps = c.sent.filter((x): x is ArrayBuffer => x instanceof ArrayBuffer).map((x) => new DataView(x).getUint8(0));
    check('standby reconnect: handshake 0/5 sent before cached op 10 and heartbeat armed',
        second.sockets[0] === c && openOps.slice(0, 3).join(',') === '0,5,10' && timers.size === 1, openOps.join(','));
    app.closeConnection();
    check('standby explicit close ends native socket, heartbeat, cached state and global reference',
        c.readyState === 3 && timers.size === 0 && ctx.ogarioWS === null && app.socket === null && Object.keys(second.cached).length === 0);
    app.publicIP = 'wss://other.example/'; app.connect();
    check('standby different relay remains native', app.socket instanceof FakeWS && (app.socket as unknown as FakeWS).url === app.publicIP);
    app.closeConnection();
    app.publicIP = 'wss://wss.ogario.eu:3443'; app.connect();
    check('standby original relay selected again uses retained adapter', !!app.socket!.isFake && /chat\.delt\.io/.test(sockets[sockets.length - 1].url));
    app.closeConnection();
    const direct = new ctx.WebSocket('wss://live-arena-test.agar.io/', '');
    check('standby official game connection unaffected', direct instanceof FakeWS && direct.protocol === '');
});

/* Retained relay callbacks must never mutate or reopen a replacement socket. */
safe('relay callback ownership', () => {
    const conn = method('connect() {');
    const close = method('closeConnection(keepRecovery) {');
    const reconnect = method('reconnect() {');
    class FakeWS {
        url: string; readyState = 0;
        static CONNECTING = 0; static OPEN = 1;
        onopen?: () => void; onmessage?: (e: unknown) => void; onerror?: (e: unknown) => void; onclose?: (e: Record<string, unknown>) => void;
        constructor(url: string) { this.url = url; sockets.push(this); }
        close() { this.readyState = 3; }
    }
    const sockets: FakeWS[] = [], timers = new Map<number, number>(), callbacks = new Map<number, () => void>();
    let next = 0, sends = 0, received = 0, flushes = 0;
    const arm = (fn: () => void, ms: number) => { const id = ++next; timers.set(id, ms); callbacks.set(id, fn); return id; };
    const clear = (id: number) => timers.delete(id);
    const ctx: Record<string, unknown> = { WebSocket: FakeWS, console: { log() {} }, consoleMsgLM: '', ogario: { play: false },
        setTimeout: arm, setInterval: arm, clearTimeout: clear, clearInterval: clear };
    ctx.window = ctx; vm.createContext(ctx);
    const app = vm.runInContext('({' + [conn, close, reconnect].join(',') + '})', ctx) as {
        publicIP: string; socket: FakeWS | null; _lmRelayRetryTimer: number; _lmRelaySlowPoll: number; _lmRelayRetries: number; _lmRelayReconnecting?: boolean;
        connect(): void; closeConnection(): void; reconnect(): void;
    };
    Object.assign(app, {
        publicIP: 'wss://relay-a.example/', flushData() { flushes++; }, flushPartyData() {}, setParty() {},
        _lmResetSentPartyData() {}, sendPartyData() {}, createView: (n: number) => new DataView(new ArrayBuffer(n)),
        sendBuffer() { sends++; }, handleMessage() { received++; }
    });
    app.connect(); const first = app.socket!;
    const oldOpen = first.onopen!, oldMessage = first.onmessage!, oldError = first.onerror!, oldClose = first.onclose!;
    first.readyState = 3; oldClose({});
    const firstRetry = app._lmRelayRetryTimer;
    app.publicIP = 'wss://relay-b.example/'; app.connect();
    const second = app.socket!;
    second.readyState = 3; second.onclose!({});
    const secondRetry = app._lmRelayRetryTimer;
    oldOpen(); oldMessage({}); oldError({}); oldClose({}); callbacks.get(firstRetry)!();
    check('relay: old open/message/error/close/retry callbacks cannot affect replacement',
        sends === 0 && received === 0 && !ctx.noOgarioSocket && app._lmRelayRetryTimer === secondRetry &&
        timers.has(secondRetry) && sockets.length === 2);
    app.closeConnection(); callbacks.get(secondRetry)!();
    check('relay: explicit close cancels retry and prevents retained callback reconnect',
        app.socket === null && timers.size === 0 && sockets.length === 2);
    app.connect(); const third = app.socket!;
    app._lmRelayRetries = 20; third.readyState = 3; third.onclose!({});
    const poll = app._lmRelaySlowPoll;
    check('relay: existing slow-poll delay unchanged', timers.get(poll) === 60000);
    app.closeConnection(); callbacks.get(poll)!();
    check('relay: explicit close cancels slow poll and prevents reopening',
        app.socket === null && timers.size === 0 && sockets.length === 3);
    app.connect(); app.reconnect(); const manual = app._lmRelayRetryTimer;
    app.closeConnection(); callbacks.get(manual)!();
    check('relay: delayed manual reconnect is cancelled by explicit close',
        app.socket === null && timers.size === 0 && sockets.length === 4);
    app.connect(); const live = app.socket!; live.readyState = 1; live.onopen!(); live.onmessage!({});
    check('relay: current socket still runs handshake and message handler', sends === 2 && received === 1);
    live.readyState = 3; live.onclose!({});
    const retry = app._lmRelayRetryTimer; timers.delete(retry); callbacks.get(retry)!();
    check('relay: same-relay retry preserves existing no-flush behavior',
        app.socket !== live && flushes === 5 && sockets.length === 6 && !app._lmRelayReconnecting);
    app.closeConnection();
});
console.log(failed ? 'RESULT: FAIL (' + failed + ')' : 'RESULT: PASS');
process.exit(failed ? 1 : 0);
