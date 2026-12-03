/* Malformed packets of the private-server protocols: Senpa (onMessage, its own reader),
 * Imsolo / Agar2 (handleMessage opcode 252, minimap ghost cells; 251, party friend) and delt.io
 * (53, Delta's leaderboard). Replays play their packets through the same handlers (Replay Studio
 * handle -> handleMessage, the protocol stored with the replay). The real handlers are taken
 * from ogario/ogario.v4.js and run in a vm with a small world (cells with removeCell, the
 * index helpers, a WASM stand-in that records what it is given).
 *
 * Golden packets are built from the documented layouts (Delta ProtocolSenpa for Senpa, the
 * comments of handleMessage for 252); GOLDEN below is the world they gave with the handlers as
 * they were before the checks (and --old FILE compares with such a file directly). Then:
 * every truncation boundary of every golden packet, malformed counts / types / lengths /
 * terminators, a bounded seeded fuzz, and the cost of valid packets.
 * A packet that is cut short or malformed must never throw out of the handler, must not count
 * in packets/s, and must keep the previous ghost list. A Senpa world update is all or nothing
 * (NET-03, _lmSenpaWorldWalk): when any section or record does not fit, nothing of it is applied
 * (no eat, cell, move, removal, anti-cheat array or own death) and it is counted once
 * (invalidPackets); a seeded corpus of valid ones (2b) leaves the world it left before.
 * node developers/tests/privatepackets.js [--src FILE] [--old FILE] [--bench] */
'use strict';
import sourcePaths = require('./lib/source-paths');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
import senpaWorld = require('./lib/senpa-world'); /* the Senpa world and its packet builders */
const { makeWorld, W, world } = senpaWorld;

interface SenpaCellStub {
    id: number;
    x?: number;
    y?: number;
    size?: number;
    color?: unknown;
    isFood?: boolean;
    isVirus?: boolean;
    isPlayerCell?: boolean;
    imsoloOwnerID?: number;
    name?: string;
    targetNick?: string;
    startX?: number;
    startY?: number;
    startSize?: number;
    targetX?: number;
    targetY?: number;
    targetSize?: number;
    updateTime?: number;
    accID?: number;
}

interface SenpaLbRow {
    nick?: string;
    id: number | string;
    isBot?: boolean;
}

interface PrivateApp {
    serverType: string;
    indexedCells: Record<string, SenpaCellStub>;
    cells: SenpaCellStub[];
    food: SenpaCellStub[];
    viruses: SenpaCellStub[];
    playerCells: SenpaCellStub[];
    playerCellIDs: number[];
    _playerCellIDSet: Set<number>;
    _senpaClients: Record<string, { name?: string; color?: number }>;
    _senpaPlayers: Record<string, unknown>;
    _senpaMyClientID: number;
    _senpaAuthSent: boolean;
    _lmServerBorder?: { maxX?: number; maxY?: number };
    _lmLbAt?: number | undefined;
    _lmLbSeq?: number | undefined;
    _lmLife?: unknown;
    _connectSeq: number;
    play: boolean;
    playerNick: string;
    playerColor?: unknown;
    removePlayerCell?: boolean;
    time?: unknown;
    pps: number;
    mega?: number;
    mapMinX?: number;
    mapMinY?: number;
    mapMaxX?: number;
    mapMaxY?: number;
    mapOffset?: number;
    mapOffsetX?: number;
    mapOffsetY?: number;
    mapSize?: number;
    mapSizeW?: number;
    mapSizeH?: number;
    viewX?: number;
    viewY?: number;
    leaderboard: SenpaLbRow[];
    playerPosition?: number;
    friends?: number;
    lbShown?: number;
    fbOnline: unknown[];
    sent: number[][];
    imsoloGhostCells?: unknown[];
    imsoloPlayersByID?: Map<unknown, unknown>;
    imsoloPlayerID?: unknown;
    imsoloPartyFriend?: { x: number; y: number; nick: string; skin: string } | null;
    sigHandshakeDone?: boolean;
    sigOpcodeMap?: Uint8Array;
    sigOpcodeMapInverse?: Uint8Array;
    flushCellsData(): void;
    handleLeaderboard(): void;
    onMessage(msg: { data: ArrayBuffer }): void;
    handleMessage(view: DataView): void;
}

interface PrivateCtx {
    warns: string[];
    clock: number;
    allocs: [unknown, unknown[]][];
    counts: Record<string, number>;
    deaths: number;
    spawns: number;
    menus: number;
    toasts: number;
    ogario: { mapMaxX?: number; ghostCells?: unknown };
    legendmod: { vector: number[][]; vnr: number };
}

interface PrivateWorld {
    app: PrivateApp;
    ctx: PrivateCtx;
}

interface SenpaAddCell {
    id: number;
    x: number;
    y: number;
    size: number;
    type: number;
    pid?: number;
    color?: number;
    ac?: readonly number[];
}

interface SenpaWorldSpec {
    eat: readonly [number, number][];
    add: readonly SenpaAddCell[];
    move: readonly [number, number, number, number][];
    rem: readonly number[];
    remZero?: boolean;
    extra?: readonly number[];
}

const args = process.argv.slice(2);
const opt = (k: string): string | null => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const read = (p: string): string => _lmReadSource(p).replace(/\r\n/g, '\n');
const SRC = read(opt('--src') || _lmResolvePath('ogario/' + ('ogario.v4.js')));
const oldOpt = opt('--old');
const OLD = oldOpt ? read(oldOpt) : null;
let fail = 0;
const check = (n: string, c: unknown): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

/* what the packets left: the world, the stores, the map, what was sent / given to WASM */
function snap(w: PrivateWorld): string {
    const a = w.app, c = w.ctx;
    const cells = Object.keys(a.indexedCells).sort((x, y) => Number(x) - Number(y)).map(k => {
        const e = a.indexedCells[k];
        return [e.id, e.x, e.y, e.size, e.color, e.isFood, e.isVirus, e.isPlayerCell, e.targetNick, e.startX, e.startY, e.startSize, e.targetX, e.targetY, e.targetSize, e.updateTime];
    });
    const ids = (l: SenpaCellStub[]): number[] => l.map(e => e.id);
    return JSON.stringify({
        cells, list: ids(a.cells), food: ids(a.food), viruses: ids(a.viruses), own: ids(a.playerCells), ownIds: a.playerCellIDs.slice(), ownSet: [...a._playerCellIDSet],
        clients: a._senpaClients, players: a._senpaPlayers, me: a._senpaMyClientID, auth: a._senpaAuthSent,
        map: [a.mapMinX, a.mapMinY, a.mapMaxX, a.mapMaxY, a.mapOffsetX, a.mapSize, a.mapSizeW], view: [a.viewX, a.viewY],
        og: [c.ogario.mapMaxX, c.ogario.ghostCells], lb: [a.leaderboard, a.playerPosition], pps: a.pps, mega: a.mega || 0, play: a.play,
        sent: a.sent, allocs: c.allocs, deaths: c.deaths, spawns: c.spawns, menus: c.menus, toasts: c.toasts,
        ghosts: a.imsoloGhostCells, byId: a.imsoloPlayersByID ? [...a.imsoloPlayersByID.keys()] : null, pid: a.imsoloPlayerID,
    });
}

/* ---------- Senpa packets (Delta ProtocolSenpa; u24 colours big-endian) ---------- */
const init = new W().u8(0).u32(14142).u16(7).u8(2).u16(1).u16(2).bytes;
const resize = new W().u8(1).u32(9000).bytes;
const clients = new W().u8(10)
    .u8(2).u16(7).u8(0).s16('Me').s16('T').u24(0x112233).u8(0).s16('LC').u16(8).u8(1).s16('Bot').s16('').u24(0x445566).u8(1).s16('')
    .u8(1).u16(8).u8(1 | 4 | 8).s16('Bot2').u24(0x778899).u8(0).s16('X')
    .u8(0).bytes;
const players = new W().u8(11)
    .u8(2).u16(1).u16(7).u24(0xaabbcc).s8('skin1').u32(3).u16(2).u16(8).u24(0x010203).s8('').u32(0)
    .u8(1).u16(2).u8(1 | 2 | 4).u24(0x0a0b0c).s8('s2').u32(9)
    .u8(0).bytes;
const w1 = world({ eat: [], add: [
    { id: 101, x: 500, y: 600, size: 40, type: 0, pid: 1, color: 0xff0000 },
    { id: 102, x: -20, y: 30, size: 10, type: 3 },
    { id: 103, x: 700, y: 700, size: 100, type: 1 },
    { id: 104, x: 650, y: 610, size: 15, type: 2, color: 0x00ff00 },
    { id: 105, x: 1, y: 2, size: 3, type: 5, ac: [9, 8, 7, 6] },
    { id: 5024, x: 0, y: 0, size: 1, type: 4 },
    { id: 106, x: 900, y: 100, size: 60, type: 0, pid: 2, color: 0x0000ff },
], move: [], rem: [] });
const w2 = world({ eat: [[101, 102], [999, 104]], add: [{ id: 107, x: 10, y: 20, size: 30, type: 2, color: 0x123456 }],
    move: [[101, 510, 605, 44], [103, 700, 690, 101], [4242, 1, 1, 1]], rem: [106, 777], remZero: true, extra: [0, 0, 0, 0, 1, 0x10, 0x27, 0, 0] });
const w3 = world({ eat: [[106, 101]], add: [], move: [[103, 1, 2, 3]], rem: [], extra: [] });
const lb = new W().u8(21).u8(2).u16(7).u32(500).u16(8).u32(20).bytes;
const mini = new W().u8(22).u8(2).u16(1).i32(10).i32(20).u16(30).u16(2).i32(-5).i32(7).u16(9).bytes;
const spectPt = new W().u8(23).i32(400).i32(300).bytes;
const captcha = new W().u8(7).u8(0).u8(2).bytes;
const timeLeft = new W().u8(5).u32(77).bytes;
const SENPA: readonly [string, number[]][] = [['init', init], ['resize', resize], ['clients', clients], ['players', players], ['world add', w1.bytes], ['world eat/move/remove', w2.bytes],
    ['world own death', w3.bytes], ['leaderboard', lb], ['minimap', mini], ['spectate point', spectPt], ['captcha', captcha], ['time left', timeLeft]];

/* ---------- Imsolo / Agar2 ghost cells (252): u16 n x {u16 player, i32 x, i32 y, i32 mass, color\0, name\0} ---------- */
const ghost = (recs: [number, number, number, number, string, string][], count?: number): number[] => {
    const w = new W().u8(252).u16(count == null ? recs.length : count);
    recs.forEach(r => w.u16(r[0]).i32(r[1]).i32(r[2]).i32(r[3]).z(r[4]).z(r[5]));
    return w.bytes;
};
const g1 = ghost([[3, 100, 200, 5000, '#ff0000', 'alpha'], [4, -50, 60, 70, '#00ff00', 'beta']]);
const g2 = ghost([[5, 1, 2, 3, '#0000ff', 'gamma']]);

const feedSenpa = (w: PrivateWorld, bytes: number[]): void => w.app.onMessage({ data: new Uint8Array(bytes).buffer });
const feed252 = (w: PrivateWorld, bytes: number[]): void => w.app.handleMessage(new DataView(new Uint8Array(bytes).buffer));
const openWorld = (src: string): PrivateWorld => makeWorld(src) as unknown as PrivateWorld;
function senpaSession(src: string, upto?: number): PrivateWorld {
    const w = openWorld(src);
    for (let i = 0; i < SENPA.length && i < (upto == null ? SENPA.length : upto); i++) { w.ctx.clock += 40; feedSenpa(w, SENPA[i][1]); }
    return w;
}
function ghostSession(src: string, extra?: number[][]): PrivateWorld {
    const w = openWorld(src);
    w.app.serverType = 'imsolo';
    /* a nameless cell of player 4: the ghost list names it */
    w.app.cells.push({ id: 1, imsoloOwnerID: 4, name: '' }, { id: 2, imsoloOwnerID: 9, name: '' });
    [g1].concat(extra || []).forEach(p => feed252(w, p));
    return w;
}
const ghostSnap = (w: PrivateWorld): string => snap(w) + JSON.stringify(w.app.cells.map(c => c.name));

/* ---------- 1. golden: the same world as before the checks ---------- */
/* Each step's snapshot hashed (FNV-1a) with the handlers before the checks (6c9f13cf).
 * REVISED 2026-11-28 (FM-02): each Senpa minimap ghost also carries cid (its player's client, the id
 * of his leaderboard row): from 'minimap' on the hashes are of that one added field (the same
 * world as 6f6513a8 / 5b2dfb59 / f4635dbc with the line taken out).
 * REVISED 2026-11-30 (Senpa board): case 21 fills the connection's own board (leaderboard,
 * playerPosition) instead of a separate ogario object: the snapshot holds those two in place of
 * ogario.leaderboard; without them the world of every step is the one before, byte for byte.
 * REVISED 2026-11-30 (Senpa border): Init and Map resize take the one border path (_lmOnServerBorder /
 * setMapOffset): the same bounds, offsets and sizes; new are the first border's view centre (viewX/Y)
 * and no copies on this test's separate ogario object (in the page ogario is legendmod). */
const fnv = (s: string): string => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
function goldenTrace(src: string): string[] {
    const w = openWorld(src), out: string[] = [];
    SENPA.forEach(([n, b]) => { w.ctx.clock += 40; feedSenpa(w, b); out.push(n + ':' + fnv(snap(w))); });
    const g = ghostSession(src, [g2]);
    out.push('ghosts:' + fnv(ghostSnap(g)));
    return out;
}
const GOLDEN = ['init:f4b9b9d', 'resize:b609e041', 'clients:a6478439', 'players:6dc96556', 'world add:227d9d07', 'world eat/move/remove:4e4050b2',
    'world own death:52e4a802', 'leaderboard:8c57b957', 'minimap:7c7e7e70', 'spectate point:d495b44b', 'captcha:c3e40366', 'time left:c3e40366', 'ghosts:b6fc3ab3'];
const trace = goldenTrace(SRC);
if (args.includes('--print-golden')) console.log(JSON.stringify(trace));
check('golden: every valid Senpa and ghost-cell packet leaves the same world as before (' + trace.length + ' steps)', JSON.stringify(trace) === JSON.stringify(GOLDEN));
if (OLD) check('golden: the same world as --old step by step', JSON.stringify(goldenTrace(OLD)) === JSON.stringify(trace));
{
    /* Senpa Init / Map resize and Sigmally opcode 64: the one border path (the border snapshot of the
     * connection, setMapOffset's private-server map); an invalid Sigmally border changes nothing */
    const w = senpaSession(SRC, 2), a = w.app;
    const b0 = a._lmServerBorder;
    const sig = openWorld(SRC), g = sig.app;
    const inv = new Uint8Array(256); for (let i = 0; i < 256; i++) inv[i] = i;
    Object.assign(g, { serverType: 'sigmally', sigHandshakeDone: true, sigOpcodeMap: inv, sigOpcodeMapInverse: inv });
    const f64 = (op: number, v: number[]): ArrayBuffer => { const d = new DataView(new ArrayBuffer(33)); d.setUint8(0, op); v.forEach((x, i) => d.setFloat64(1 + 8 * i, x, true)); return d.buffer; };
    let sigErr = '';
    try { g.onMessage({ data: f64(64, [0, 0, 14142, 10000]) }); } catch (e) { sigErr = String(e); }
    const gm = [g.mapMinX, g.mapMaxX, g.mapMaxY, g.mapOffsetX, g.mapOffsetY, g.mapSize, g.mapOffset, g.mapSizeW, g.mapSizeH].join();
    g.onMessage({ data: f64(64, [5, 5, 5, NaN]) });
    check('borders: Senpa Init and Sigmally 64 set the connection border snapshot and the private-server map (mapOffsetX -(min+max)/2); an invalid 64 changes nothing',
        !!b0 && b0.maxX === 9000 && a.mapMaxX === 9000 && a.mapOffsetX === -4500 && a.mapSizeW === 9000 && !sigErr &&
        gm === '0,14142,10000,-7071,-5000,14142,7071,14142,10000' && g._lmServerBorder && g._lmServerBorder.maxY === 10000 && g.mapMaxY === 10000);
}
{
    /* Sigmally 18 (ClearAll) flushes the world; 20 (ClearOwned) only forgets which cells are ours
     * (_lmClearOwned, as agar.io's 20): the cells stay, no flush */
    const sig = openWorld(SRC), g = sig.app;
    const inv = new Uint8Array(256); for (let i = 0; i < 256; i++) inv[i] = i;
    let flushes = 0;
    Object.assign(g, { serverType: 'sigmally', sigHandshakeDone: true, sigOpcodeMap: inv, sigOpcodeMapInverse: inv, flushCellsData() { flushes++; } });
    const own: SenpaCellStub = { id: 5, isPlayerCell: true };
    g.cells.push(own); g.playerCells.push(own); g.playerCellIDs.push(5); g._playerCellIDSet.add(5);
    g.onMessage({ data: new Uint8Array([20]).buffer });
    const co = flushes === 0 && g.cells.length === 1 && g.playerCells.length === 0 && g.playerCellIDs.length === 0 && g._playerCellIDSet.size === 0 && own.isPlayerCell === false;
    g.onMessage({ data: new Uint8Array([18]).buffer });
    check('Sigmally: ClearOwned (20) keeps the world and drops only the own cells; ClearAll (18) flushes', co && flushes === 1);
}
{
    /* the board (case 21): own row 'isPlayer' with its rank, the others by client id, then the board is drawn */
    const w = senpaSession(SRC, SENPA.findIndex(([n]) => n === 'leaderboard')), a = w.app;
    let drawn = 0;
    a.handleLeaderboard = () => { drawn++; };
    a.leaderboard = [{ nick: 'old', id: 1 }];
    const old = a.leaderboard;
    a._connectSeq = 3; a._lmLbAt = undefined; a._lmLbSeq = undefined;
    feedSenpa(w, lb.slice(0, lb.length - 1));
    const cutKept = a.leaderboard === old && drawn === 0 && a._lmLbAt === undefined && a._lmLbSeq === undefined;
    feedSenpa(w, lb);
    const rows = JSON.stringify(a.leaderboard.map((r) => [r.nick, r.id, r.isBot]));
    /* a whole board is stamped as opcodes 49 / 53: its time (server list) and connection (Full Map count) */
    check('Senpa board: a whole board stamps _lmLbAt and _lmLbSeq (the connection), a cut one neither', typeof a._lmLbAt === 'number' && a._lmLbAt > 0 && a._lmLbSeq === 3 && cutKept,);
    check('Senpa board: own row id "isPlayer" (rank 1), the others their client id, handleLeaderboard draws it; a cut board keeps the old one',
        rows === JSON.stringify([['me', 'isPlayer', false], ['Bot2', 8, true]]) && a.playerPosition === 1 && drawn === 1 && cutKept);
}
{
    const w = senpaSession(SRC);
    const a = w.app;
    check('golden: cells added with their types, the sentinel skipped, own cell tracked, moves and removals applied',
        !a.indexedCells[5024] && !a.indexedCells[106] && !a.indexedCells[102] && !a.indexedCells[101] && a.indexedCells[103].targetY === 2 && !!a.indexedCells[107] && w.ctx.deaths === 1 && w.ctx.spawns === 1);
    check('golden: anti-cheat array given whole, packets/s counted once per world update', JSON.stringify(w.ctx.allocs) === JSON.stringify([[8, [9, 8, 7, 6]]]) && a.pps === 3);
    check('golden: no truncation warning for valid packets', !w.ctx.warns.some(s => /truncated/.test(s)));
}

/* ---------- 2. every truncation boundary ---------- */
{
    let thrown = 0, changed = 0, counted = 0, cases = 0, wuCut = 0, wuCounted = 0;
    SENPA.forEach(([name, bytes], idx) => {
        const base = senpaSession(SRC, idx);
        const before = snap(base);
        for (let L = 1; L < bytes.length; L++) {
            const w = senpaSession(SRC, idx);
            const pps0 = w.app.pps, inv0 = w.ctx.counts.invalidPackets || 0;
            try { feedSenpa(w, bytes.slice(0, L)); } catch (e) { thrown++; continue; }
            cases++;
            /* a world update is whole once its removals are (what follows is optional) */
            const spec0 = bytes[0] !== 20 ? null : name === 'world add' ? w1 : name === 'world own death' ? w3 : w2;
            const remMark = spec0 ? spec0.marks.find(m => m.kind === 'remsec') : undefined;
            const whole = !!remMark && L >= remMark.end;
            if ((w.app.pps !== pps0) !== whole) counted++;
            if (whole) continue;
            /* any cut world update (NET-03, all or nothing) and any other cut packet but 10/11 changes nothing */
            if (snap(w) !== before && !(bytes[0] === 10 || bytes[0] === 11)) changed++;
            if (spec0) { wuCut++; if ((w.ctx.counts.invalidPackets || 0) === inv0 + 1) wuCounted++; }
        }
    });
    check('truncation: no cut packet throws out of the Senpa handler (' + cases + ' cuts)', thrown === 0);
    check('truncation: a cut packet is not counted in packets/s (a world update cut only in its optional extras is whole and counted)', counted === 0);
    check('truncation: a cut world update (cut anywhere: no eat, cell, move, removal or anti-cheat array of it) and any other cut packet but 10/11 change nothing', changed === 0);
    check('truncation: each cut world update is counted once in invalidPackets (' + wuCut + ')', wuCut > 0 && wuCounted === wuCut);
}
/* client / player store updates (10 / 11) are records applied one by one; a cut keeps whole ones only */
{
    let bad = 0;
    for (let L = 1; L < clients.length; L++) {
        const w = senpaSession(SRC, 2);
        try { feedSenpa(w, clients.slice(0, L)); } catch (e) { bad++; continue; }
        for (const k in w.app._senpaClients) { const c = w.app._senpaClients[k]; if (typeof c.name !== 'string' || typeof c.color !== 'number') bad++; }
    }
    check('truncation: a cut clients update stores whole records only', bad === 0);
}
/* an own cell eaten in a packet cut after the eat: nothing of it applies (all or nothing, NET-03),
 * so no death is seen from it; the same packet whole then gives the death */
{
    const w = senpaSession(SRC, 6);
    const own = w.app.playerCells.length;
    const cut = w3.bytes.slice(0, w3.marks[0].end + 1);
    let threw = false;
    try { feedSenpa(w, cut); } catch (e) { threw = true; }
    const kept = w.app.playerCells.length === 1 && w.ctx.deaths === 0 && w.app.play === true;
    feedSenpa(w, w3.bytes);
    check('truncation: own cell eaten, packet cut after it: the cell stays, no death; the whole packet then gives it', !threw && own === 1 && kept && w.ctx.deaths === 1 && w.app.play === false);
}

/* ---------- 2b. NET-03 corpus: Senpa world updates all or nothing ---------- */
/* Seeded valid world updates (every record type: player with known / unknown / own player,
 * virus, ejected, food, anti-cheat, unknown types, the 5024 sentinel; eats, moves and removals of
 * known and unknown ids, removals ended by id 0, extras, the empty update; both map rotations,
 * with and without a nick). CORPUS_GOLDEN: each session's world hashed step by step with the
 * handler before it was all or nothing (--print-golden with --src of that source prints it).
 * Then every cut of some of them and seeded corruptions of all, fed to one world: each is valid
 * exactly when the documented layout fits (senpaFits, read independently here), a valid one is
 * applied and counted in packets/s, an invalid one changes nothing and is counted once
 * (invalidPackets). */
function senpaFits(b: number[]): boolean {
    let o = 1;
    const need = (n: number): number => { if (o + n > b.length) throw new RangeError('cut'); o += n; return o - n; };
    const u16 = (): number => { const i = need(2); return b[i] | b[i + 1] << 8; };
    try {
        for (let n = u16(); n--;) need(8);
        for (let n = u16(); n--;) { const t = b[need(15) + 14]; if (t === 0) need(5); else if (t === 2) need(3); else if (t === 5) need(u16()); }
        for (let n = u16(); n--;) need(14);
        for (let n = u16(); n--;) { const i = need(4); if (!(b[i] | b[i + 1] | b[i + 2] | b[i + 3])) break; }
        return true;
    } catch (e) { return false; }
}
function corpusPackets(): number[][] {
    let seed = 0x5e9a03;
    const rnd = (): number => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
    const ri = (n: number): number => (rnd() * n) | 0;
    const pick = <T>(a: readonly T[]): T => a[ri(a.length)];
    const IDS = [101, 102, 103, 104, 105, 106, 107, 108, 5024, 70000, 0x80000001];
    const out: number[][] = [];
    for (let k = 0; k < 120; k++) {
        const eat: [number, number][] = [];
        const add: SenpaAddCell[] = [];
        const move: [number, number, number, number][] = [];
        const rem: number[] = [];
        const spec: SenpaWorldSpec = { eat, add, move, rem, remZero: rnd() < 0.3, extra: rnd() < 0.3 ? [1, 0, 0, 0, 0] : [] };
        if (k % 30) {
            for (let i = ri(3); i--;) eat.push([pick(IDS), pick(IDS)]);
            for (let i = ri(5); i--;) {
                const type = pick([0, 0, 0, 1, 2, 3, 3, 4, 5, 6, 255]);
                add.push({ id: pick(IDS), x: ri(20000) - 3000, y: ri(20000) - 3000, size: ri(65536), type, pid: pick([1, 1, 2, 3, 9]), color: ri(0x1000000), ac: Array.from({ length: ri(5) }, () => ri(256)) });
            }
            for (let i = ri(4); i--;) move.push([pick(IDS), ri(20000) - 3000, ri(20000) - 3000, ri(65536)]);
            for (let i = ri(3); i--;) rem.push(pick(IDS));
        }
        out.push(world(spec).bytes);
    }
    return out;
}
const CORPUS = corpusPackets();
function corpusTrace(src: string): string[] {
    const out: string[] = [];
    for (let s = 0; s < 4; s++) {
        const w = senpaSession(src, 4);
        w.ctx.legendmod.vnr = s & 1;
        if (s & 2) w.app.playerNick = '';
        let h = '';
        CORPUS.slice(s * 30, s * 30 + 30).forEach(b => {
            w.ctx.clock += 40;
            feedSenpa(w, b);
            h = fnv(h + snap(w) + JSON.stringify([w.app.time, w.app.removePlayerCell, w.app.playerColor, w.app._lmLife, w.ctx.counts]));
        });
        out.push(h);
    }
    return out;
}
const CORPUS_GOLDEN = ['ffb18f39', '9bf9bf8', '9cce4cb4', '5091c127']; /* REVISED 2026-11-30: the snapshot's board field and the Init border path (see 1.), the same worlds */
{
    const t = corpusTrace(SRC);
    if (args.includes('--print-golden')) console.log('corpus: ' + JSON.stringify(t));
    check('corpus: ' + CORPUS.length + ' valid world updates (4 sessions) leave the same world, step by step, as before NET-03', JSON.stringify(t) === JSON.stringify(CORPUS_GOLDEN));
    if (OLD) check('corpus: the same world as --old step by step', JSON.stringify(corpusTrace(OLD)) === JSON.stringify(t));
    let seed = 0x0e03, trials = 0, valid = 0, verdict = 0, changed = 0, miscount = 0;
    const rnd = (): number => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296, ri = (n: number): number => (rnd() * n) | 0;
    const w = senpaSession(SRC, 4);
    CORPUS.forEach((pkt, k) => {
        const tries: number[][] = [];
        if (k % 4 === 1) for (let L = 1; L < pkt.length; L++) tries.push(pkt.slice(0, L));
        for (let m = 0; m < 6; m++) {
            let b = pkt.slice();
            if (m < 3) { for (let f = 1 + ri(2); f--;) b[1 + ri(b.length - 1)] = ri(256); }
            else if (m < 5) { const i = 1 + ri(b.length - 1); b[i] = (b[i] + 1 + ri(3)) & 255; }
            else b = b.slice(0, 1 + ri(b.length)).concat(Array.from({ length: ri(16) }, () => ri(256)));
            tries.push(b);
        }
        tries.push(pkt);
        tries.forEach(b => {
            const before = snap(w), pps = w.app.pps, inv = w.ctx.counts.invalidPackets || 0, fits = senpaFits(b);
            w.ctx.clock += 40;
            feedSenpa(w, b);
            trials++;
            if ((w.ctx.counts.invalidPackets || 0) - inv !== (fits ? 0 : 1)) verdict++;
            if (fits) { valid++; if (w.app.pps !== pps + 1) miscount++; } else if (snap(w) !== before || w.app.pps !== pps) changed++;
        });
    });
    check('corpus: ' + trials + ' cut or corrupt world updates (' + valid + ' still valid): rejected exactly when the layout does not fit', verdict === 0 && valid > 0 && valid < trials);
    check('corpus: a rejected one changes nothing and is not counted in packets/s, a valid one is', changed === 0 && miscount === 0);
}

/* ---------- 3. malformed counts, types, lengths ---------- */
{
    const cases: readonly [string, number[], boolean][] = [
        ['eat count 65535 in a small packet', new W().u8(20).u16(65535).u32(101).u32(102).u16(0).u16(0).u16(0).bytes, true],
        ['added count 65535, one record', new W().u8(20).u16(0).u16(65535).u32(300).i32(1).i32(1).u16(5).u8(1).u16(0).u16(0).bytes, true],
        ['moved count larger than its records', new W().u8(20).u16(0).u16(0).u16(9).u32(103).i32(5).i32(5).u16(5).u16(0).bytes, true],
        ['anti-cheat length past the end', new W().u8(20).u16(0).u16(1).u32(301).i32(1).i32(1).u16(5).u8(5).u16(500).u8(1).u8(2).bytes, true],
        ['player cell without its colour', new W().u8(20).u16(0).u16(1).u32(302).i32(1).i32(1).u16(5).u8(0).u16(1).bytes, true],
        ['removed count without records and no 0', new W().u8(20).u16(0).u16(0).u16(0).u16(3).u32(103).bytes, true],
        ['init with a player count past the end', new W().u8(0).u32(5000).u16(1).u8(9).u16(1).bytes, true],
        ['clients with a nick length past the end', new W().u8(10).u8(1).u16(30).u8(0).u8(200).u16(65).bytes, true],
        ['leaderboard count past the end', new W().u8(21).u8(50).u16(7).u32(1).bytes, true],
        ['minimap count past the end', new W().u8(22).u8(9).u16(1).i32(1).i32(1).u16(1).bytes, true],
    ];
    cases.forEach(([n, b, same]) => {
        const w = senpaSession(SRC, 5), before = snap(w), pps = w.app.pps;
        let threw = false;
        try { feedSenpa(w, b); } catch (e) { threw = true; }
        const after = snap(w);
        let ok = !threw && w.app.pps === pps && (!same || after === before);
        if (b[0] === 20) ok = ok && w.ctx.counts.invalidPackets === 1; /* a world update that does not fit: counted once, nothing applied (NET-03) */
        if (n.startsWith('added count')) ok = ok && !w.app.indexedCells[300];
        if (n.startsWith('moved count')) ok = ok && w.app.indexedCells[103].targetSize !== 5;
        if (n.startsWith('anti-cheat')) ok = ok && !w.ctx.allocs.some(x => x[1].length === 2) && !w.app.indexedCells[301];
        if (n.startsWith('player cell')) ok = ok && !w.app.indexedCells[302];
        if (n.startsWith('removed count')) ok = ok && !!w.app.indexedCells[103];
        check('malformed: ' + n, ok);
    });
    /* a removal list ended by 0 before its count is valid (Delta reads it the same way) */
    const w = senpaSession(SRC, 5), pps = w.app.pps;
    try { feedSenpa(w, new W().u8(20).u16(0).u16(0).u16(0).u16(5).u32(103).u32(0).bytes); } catch (e) { }
    check('valid: a removal list ended early by id 0 is applied and counted', !w.app.indexedCells[103] && w.app.pps === pps + 1);
    const w4 = senpaSession(SRC, 5), pps4 = w4.app.pps;
    try { feedSenpa(w4, new W().u8(20).u16(0).u16(0).u16(0).u16(0).u8(1).u32(9000).bytes); } catch (e) { }
    check('valid: extra bytes after the removals (active tab, border) are ignored, the update counted', w4.app.pps === pps4 + 1 && w4.ctx.warns.length === 0);
}

/* ---------- 4. Imsolo / Agar2 ghost cells (252) ---------- */
{
    const ref = ghostSession(SRC);
    const refSnap = ghostSnap(ref);
    check('ghosts: the whole list is used and names a nameless cell of its player', ref.app.imsoloGhostCells && ref.app.imsoloGhostCells.length === 2 && ref.app.cells[0].name === 'beta' && ref.app.cells[1].name === '');
    let bad = 0, thrown = 0;
    for (let L = 1; L < g2.length; L++) {
        const w = ghostSession(SRC);
        try { feed252(w, g2.slice(0, L)); } catch (e) { thrown++; continue; }
        if (ghostSnap(w) !== refSnap) bad++;
    }
    check('ghosts: every cut of a ghost packet keeps the previous list and names, nothing thrown', bad === 0 && thrown === 0);
    const w = ghostSession(SRC, [ghost([[5, 1, 2, 3, '#0000ff', 'gamma']], 3)]);
    check('ghosts: a count larger than its records keeps the previous list', ghostSnap(w) === refSnap);
    const named = ghostSession(SRC);
    named.app.cells[0].name = '';
    feed252(named, ghost([[4, 1, 2, 3, '#0000ff', 'del']]).slice(0, -1));
    check('ghosts: a name without its terminator is not given to a cell', named.app.cells[0].name === '');
    const w0 = ghostSession(SRC, [ghost([])]);
    check('ghosts: an empty list is valid and clears the list', w0.app.imsoloGhostCells && w0.app.imsoloGhostCells.length === 0 && w0.app.imsoloPlayersByID && w0.app.imsoloPlayersByID.size === 0);
    const other = openWorld(SRC);
    other.app.serverType = 'agario';
    feed252(other, g1);
    check('ghosts: other servers ignore opcode 252 as before', other.app.imsoloGhostCells === undefined);
}

/* ---------- 4b. delt.io leaderboard (53) and Imsolo / Agar2 party friend (251) ---------- */
/* 53 (Delta ProtocolLegacy.writeLeaderboard): records until the end {u8 flags 2|4, name\0, u32 player id};
 * our own row is the one whose id is the account id of our cell. 251: u8 has, [i32 x, i32 y, nick\0, skin\0]. */
const lb53 = (rows: [string, number][]): number[] => { const w = new W().u8(53); rows.forEach(r => w.u8(6).z(r[0]).u32(r[1])); return w.bytes; };
const lbA = lb53([['Alpha', 11], ['Me', 22], ['Gamma', 33]]);
const pf = (x: number, y: number, nick: string, skin: string): number[] => new W().u8(251).u8(1).i32(x).i32(y).z(nick).z(skin).bytes;
const pfA = pf(120, -40, 'Buddy', 'sk1');
function lbSession(src: string): PrivateWorld {
    const w = openWorld(src);
    Object.assign(w.app, { serverType: 'deltio', playerNick: 'me', playerCellIDs: [5], fbOnline: [], leaderboard: [{ nick: 'old', id: 1 }], friends: 0, playerPosition: 7, lbShown: 0 });
    w.app.indexedCells[5] = { id: 5, accID: 22 };
    w.app.handleLeaderboard = function (this: PrivateApp) { this.lbShown = (this.lbShown || 0) + 1; };
    return w;
}
const lbSnap = (w: PrivateWorld): string => JSON.stringify([w.app.leaderboard, w.app.friends, w.app.playerPosition, w.app.lbShown]);
function pfSession(src: string, first?: number[]): PrivateWorld {
    const w = openWorld(src);
    w.app.serverType = 'agar2';
    if (first) feed252(w, first);
    return w;
}
{
    const w = lbSession(SRC);
    feed252(w, lbA);
    const l = w.app.leaderboard;
    check('delt.io board: the whole board is shown, our row found by its account id', l.length === 3 && l[1].id === 'isPlayer' && l[1].nick === 'me' && l[0].nick === 'Alpha' && l[2].id === 33 && w.app.playerPosition === 2 && w.app.lbShown === 1);
    if (OLD) { const o = lbSession(OLD); feed252(o, lbA); check('delt.io board: a valid board gives the same as --old', lbSnap(o) === lbSnap(w)); }
    const ref = lbSnap(lbSession(SRC));
    let bad = 0, thrown = 0, nameCut = 0;
    for (let L = 2; L < lbA.length; L++) {
        const c = lbSession(SRC);
        try { feed252(c, lbA.slice(0, L)); } catch (e) { thrown++; continue; }
        /* cut just after a whole record: a shorter board that is still whole */
        const whole = L === 1 + 11 || L === 1 + 11 + 8;
        if (!whole && lbSnap(c) !== ref) bad++;
        if (c.app.leaderboard.some(r => r.nick && ['Alpha', 'Me', 'Gamma', 'me', 'old'].indexOf(r.nick) === -1)) nameCut++;
    }
    check('delt.io board: every cut keeps the previous board, nothing thrown, no name shown cut short', bad === 0 && thrown === 0 && nameCut === 0);
    const e0 = lbSession(SRC); feed252(e0, [53]);
    check('delt.io board: an empty board is valid', e0.app.leaderboard.length === 0 && e0.app.lbShown === 1);
    const ag = lbSession(SRC); ag.app.serverType = 'agario'; feed252(ag, lbA);
    check('agar.io board: the same layout reads the same (no own row without flag 8)', ag.app.leaderboard.length === 3 && ag.app.leaderboard[1].id === 22);
    /* rows with a name only (flag 2, no id after it): a cut inside the last name is not caught
     * by a missing id (delt.io always sends the id, so its boards were already kept whole) */
    const nameOnly = new W().u8(53).u8(2).z('Alpha').u8(2).z('Beta').bytes;
    let shown = 0;
    for (let L = 9; L < nameOnly.length; L++) {
        const c = lbSession(SRC); c.app.serverType = 'agario';
        feed252(c, nameOnly.slice(0, L));
        if (c.app.leaderboard.some(r => r.nick && r.nick !== 'Beta' && r.nick.length < 4 && r.nick !== 'old')) shown++;
    }
    const full = lbSession(SRC); full.app.serverType = 'agario'; feed252(full, nameOnly);
    check('agar.io board: a name cut at the end of the packet is not shown, the previous board stays (was: "B", "Be", "Bet" shown)', shown === 0 && full.app.leaderboard.map(r => r.nick).join() === 'Alpha,Beta');
}
{
    const w = pfSession(SRC, pfA);
    const f = w.app.imsoloPartyFriend;
    check('party friend: a whole record is stored', !!f && f.x === 120 && f.y === -40 && f.nick === 'Buddy' && f.skin === 'sk1');
    if (OLD) { const o = pfSession(OLD, pfA); check('party friend: a valid record gives the same as --old', JSON.stringify(o.app.imsoloPartyFriend) === JSON.stringify(f)); }
    const pfB = pf(7, 8, 'Other', 'sk2');
    let bad = 0, thrown = 0;
    for (let L = 1; L < pfB.length; L++) {
        const c = pfSession(SRC, pfA);
        try { feed252(c, pfB.slice(0, L)); } catch (e) { thrown++; continue; }
        if (JSON.stringify(c.app.imsoloPartyFriend) !== JSON.stringify(f)) bad++;
    }
    check('party friend: every cut keeps the previous friend, nothing thrown (was: a cut nick or skin was stored)', bad === 0 && thrown === 0);
    const off = pfSession(SRC, pfA); feed252(off, [251, 0]);
    check('party friend: has 0 clears the friend', off.app.imsoloPartyFriend === null);
    const empty = pfSession(SRC, pf(1, 2, '', ''));
    check('party friend: empty nick and skin are valid', !!empty.app.imsoloPartyFriend && empty.app.imsoloPartyFriend.nick === '');
}

/* ---------- 5. bounded fuzz (seeded): no throw, bounded memory ---------- */
{
    let seed = 12345;
    const rnd = (): number => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
    const w = senpaSession(SRC);
    const g = ghostSession(SRC);
    let thrown = 0, n = 0;
    const heap0 = process.memoryUsage().heapUsed;
    const pool = SENPA.map(x => x[1]).concat([g1, g2]);
    for (let i = 0; i < 20000; i++) {
        const src = pool[(rnd() * pool.length) | 0];
        let b = src.slice(0, 1 + ((rnd() * src.length) | 0));
        const flips = (rnd() * 4) | 0;
        for (let f = 0; f < flips; f++) b[1 + ((rnd() * (b.length - 1)) | 0)] = (rnd() * 256) | 0;
        if (rnd() < 0.2) b = [b[0]].concat(Array.from({ length: (rnd() * 64) | 0 }, () => (rnd() * 256) | 0));
        try { if (b[0] === 252) feed252(g, b); else feedSenpa(w, b); n++; } catch (e) { thrown++; }
    }
    /* the handleMessage records of 4b, mutated and cut */
    const lbW = lbSession(SRC), pfW = pfSession(SRC, pfA);
    let thrown2 = 0;
    for (let i = 0; i < 5000; i++) {
        const src = (i & 1) ? pfA : lbA;
        const b = src.slice(0, 1 + ((rnd() * src.length) | 0));
        const flips = (rnd() * 4) | 0;
        for (let f = 0; f < flips; f++) b[1 + ((rnd() * (b.length - 1)) | 0)] = (rnd() * 256) | 0;
        try { feed252((i & 1) ? pfW : lbW, b); } catch (e) { thrown2++; }
    }
    check('fuzz: 5000 mutated and cut delt.io boards / party friend packets, none throws', thrown2 === 0);
    const cellsN = Object.keys(w.app.indexedCells).length;
    const grow = (process.memoryUsage().heapUsed - heap0) / 1048576;
    check('fuzz: 20000 mutated and cut packets, none throws out of a handler', thrown === 0 && n === 20000);
    check('fuzz: memory stays bounded (' + cellsN + ' cells, ' + grow.toFixed(1) + ' MB heap change)', cellsN < 70000 && grow < 200);
    check('fuzz: no error logged besides the truncation warnings', !w.ctx.warns.concat(g.ctx.warns).some(s => s.startsWith('ERROR')));
}

/* ---------- 6. cost on valid packets ---------- */
function bench(src: string): number {
    const w = senpaSession(src, 6);
    /* a busy update: 200 moves of known cells, 50 adds, 20 eats, 20 removals */
    const add: SenpaAddCell[] = [], move: [number, number, number, number][] = [], eat: [number, number][] = [], rem: number[] = [];
    for (let i = 0; i < 50; i++) add.push({ id: 2000 + i, x: i, y: i, size: 20, type: i % 3 === 0 ? 0 : 3, pid: 1, color: 0x334455 });
    for (let i = 0; i < 200; i++) move.push([2000 + (i % 50), i, i, 21]);
    for (let i = 0; i < 20; i++) eat.push([2000 + i, 3000 + i]);
    for (let i = 0; i < 20; i++) rem.push(4000 + i);
    const p = new Uint8Array(world({ eat, add, move, rem }).bytes).buffer;
    const t = process.hrtime.bigint();
    for (let i = 0; i < 1500; i++) w.app.onMessage({ data: p });
    return Number(process.hrtime.bigint() - t) / 1500 / 1000;
}
if (args.includes('--bench') && OLD) {
    const r: { old: number[]; neu: number[] } = { old: [], neu: [] };
    /* alternating, the order switched each round */
    for (let k = 0; k < 11; k++) {
        if (k & 1) { r.neu.push(bench(SRC)); r.old.push(bench(OLD)); } else { r.old.push(bench(OLD)); r.neu.push(bench(SRC)); }
    }
    const med = (a: number[]): number => a.slice().sort((x, y) => x - y)[a.length >> 1];
    console.log('bench: busy Senpa world update (290 records), median of 11 alternating runs: before ' + med(r.old).toFixed(2) + ' us, after ' + med(r.neu).toFixed(2) + ' us per packet');
}

console.log(fail ? fail + ' check(s) failed' : 'all private-server packet checks passed');
process.exit(fail ? 1 : 0);
