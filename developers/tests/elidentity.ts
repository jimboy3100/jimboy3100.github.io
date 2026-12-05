/* Expanding Land cell identities: the server sends a cell's colour, skin and name only in the
 * record that adds it; later records for it are plain updates. The client wipes its cells when
 * the player presses Play / respawns (flushCellsData(true), the onPlay transit gate), but the
 * server still counts those cells as known and keeps sending plain updates, so they came back
 * with no nick, no skin and no colour (grey) until they left the view. The real handleMessage,
 * updateCells, _lmCellIdentityScan and flushCellsData of ogario/ogario.v4.js run in a vm with
 * stubs and are fed Expanding Land packets. Also the multibox death switch (a spectator is no
 * living unit, lmMbAlive) and the main player's life count at opcode 32.
 * node developers/tests/elidentity.js [ogario.v4.js] */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import sourceAst = require('./lib/source-ast');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js'))).replace(/\r\n/g, '\n');
/* the code of ogario.v4.js by symbol name (lib/source-ast.ts) */
const srcAst = sourceAst.symbols(src, 'ogario.v4.js');
let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };
function block(from: string): string | null {
    const a = src.indexOf(from);
    if (a < 0) return null;
    let i = src.indexOf('{', a), depth = 0;
    for (; i < src.length; i++) {
        const ch = src[i], nx = src[i + 1];
        if (ch === '/' && nx === '/') { i = src.indexOf('\n', i); continue; }
        if (ch === '/' && nx === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
        if (ch === '"' || ch === "'" || ch === '`') { for (i++; src[i] !== ch; i++) if (src[i] === '\\') i++; continue; }
        if (ch === '{') depth++;
        else if (ch === '}' && --depth === 0) return src.slice(a, i + 1);
    }
    return null;
}

const hm = srcAst.members('LM/handleMessage', 'countPps');
/* from the identity scan (when present) through updateCells */
const uc = srcAst.members(/_lmCellIdentityScan\s*\(view, offset\)/.test(src) ? '_lmCellIdentityScan' : 'updateCells', 'sortCells');
const fl = srcAst.members('flushCellsData', '_lmSpecSetMode');
/* the compressed path (opcode 255 -> inner 16), when present */
const sub = srcAst.members('handleSubmessage', 'handleLeaderboard');
const isEl = block('function _isExpandingLandClient(');
/* the world update reader _lmWorldWalk wraps (protocols/world-reader.js, #80 C3; versions before it: none) */
const reader = block('function lmWalkWorldLayout(view, offset, onRec, lay) {');
/* the byte readers of the shared opcodes (protocols/opcode-readers.js, ARCH-A13; versions before it: none) */
const opReaders = block('var lmOpcodeReaders = {');
const helpers = srcAst.members('quickSwapDelete', 'ogarCellPool');
if (!hm || !uc || !fl || !isEl || !helpers) { console.log('FAIL game handler not found in ogario.v4.js'); process.exit(1); }

interface SimCell {
    id: number;
    x: number;
    y: number;
    size: number;
    color: string;
    isFood: boolean;
    isVirus: boolean;
    targetX: number;
    targetY: number;
    targetSize: number;
    isPlayerCell: boolean;
    targetNick: string;
    skin: string | null;
    removed?: boolean;
    _lmServerColor?: string;
    accID?: number;
    fbID?: string;
    _playerIdx?: number;
    isEjected?: boolean;
    spectator?: number;
    removeCell(): void;
}
interface HandleObj {
    serverType: string;
    isLegendWorld: boolean;
    connectionIntegrity: boolean;
    integrity: boolean;
    gameMode: string;
    playerNick: string;
    leaderboard: unknown[];
    fbOnline: Array<{ id: number; fbId: string }>;
    cells: SimCell[];
    food: SimCell[];
    viruses: SimCell[];
    removedCells: SimCell[];
    playerCells: SimCell[];
    playerCellIDs: number[];
    indexedCells: Record<number, SimCell>;
    cellcolors: Record<string, string>;
    playerCellsMulti: SimCell[];
    vector: number[][];
    vnr: number;
    play: boolean;
    time: number;
    mapEvent: Record<string, unknown>;
    decayInfo: Record<string, unknown>;
    _spawnTransitGate?: boolean;
    _lmCellIdentity?: Map<number, unknown> | undefined;
    _lmLife?: number | undefined;
    _lmKeepMainSuppressed: () => boolean;
    handleMessage(dv: DataView): void;
    handleSubmessage(dv: DataView): void;
    decompressMessage?: (dv: DataView) => Buffer;
    flushCellsData(preserve?: boolean): void;
    _lmSpawnEndsSpectate?: () => void;
    [k: string]: unknown;
}
interface ElCtx {
    errors: string[];
    LM?: HandleObj;
    legendmod?: HandleObj;
    __h: HandleObj | null;
    __env: Record<string, unknown>;
    __death?: (() => void) | null;
    defaultmapsettings: Record<string, unknown>;
    userBots: { startedBots: boolean; isAlive?: boolean };
    spects?: Array<{ number: number; player: boolean; active?: boolean }>;
    multiboxPlayerEnabled?: number | null;
    mainPlayerDeadMbActive?: boolean;
    _lmFbFriend?: (list: Array<{ id: number; fbId: string }>, id: number) => { id: number; fbId: string } | undefined;
    lmMbAlive?: (p: unknown) => boolean;
    lmSetMbUnit?: (n: number) => void;
    lmMbPlayers?: { selectPlayer(p: { number?: number } | null): boolean };
    getActiveSpect?: (n: number) => unknown;
    lmMbUnits?: () => unknown[];
    lmMbCanSteer?: (p: unknown) => boolean;
    lmTimeAlive?: (p: unknown, n: unknown) => void;
    [k: string]: unknown;
}

const noop = function () { };
const g: ElCtx = {
    console: { log: noop, warn: noop, error: (...a: unknown[]) => { g.errors.push(a.join(' ')); } }, errors: [], Math, Date, JSON, Object, Array, Map, Set, Number, String, Boolean, Uint8Array, DataView, ArrayBuffer, TextDecoder, RangeError, Error, isFinite, escape, unescape, decodeURIComponent, encodeURIComponent, parseInt, parseFloat, Infinity, NaN, undefined, performance, setTimeout, clearTimeout,
    window: null, LMEvents: { _has: () => false, emit: noop, on: noop, off: noop },
    buffer: { Buffer: function (ab: ArrayBuffer) { return Buffer.from(ab); } },
    defaultmapsettings: {},
    $: () => ({ val: () => '' }),
    application: new Proxy({ teamPlayers: [], customSkinsMap: {}, deaths: 0 }, { get: (t, k: string) => k in t ? (t as Record<string, unknown>)[k] : noop }),
    drawRender: new Proxy({}, { get: () => noop }),
    userBots: { startedBots: false },
    profiles: [],
    __h: null,
    __env: {}
};
g.window = g;
g.ogarbasicassembly = class implements SimCell {
    id: number; x: number; y: number; size: number; color: string; isFood: boolean; isVirus: boolean;
    targetX: number; targetY: number; targetSize: number; isPlayerCell = false; targetNick = ''; skin: string | null = null;
    removed?: boolean;
    constructor(id: number, x: number, y: number, size: number, color: string, isFood: boolean, isVirus: boolean) {
        this.id = id; this.x = x; this.y = y; this.size = size; this.color = color; this.isFood = isFood; this.isVirus = isVirus;
        this.targetX = x; this.targetY = y; this.targetSize = size;
    }
    removeCell(): void {
        this.removed = true;
        const L = g.LM!;
        let i = L.cells.indexOf(this); if (i !== -1) L.cells.splice(i, 1);
        i = L.food.indexOf(this); if (i !== -1) L.food.splice(i, 1);
        delete L.indexedCells[this.id];
    }
};
vm.createContext(g);
vm.runInContext(helpers + '\n' + srcAst.functions('quickSwapDelete', 'ogarCellPool').map(f => 'this.' + f + ' = ' + f + ';').join(' ') + '\n' + isEl + '\nthis._isExpandingLandClient = _isExpandingLandClient;', g);
if (reader) vm.runInContext(reader, g);
if (opReaders) vm.runInContext(opReaders + ';', g);
g.__env = new Proxy({}, { has: (_t, k) => typeof k === 'string' && !(k in g), get: (t: Record<string, unknown>, k: string) => k in t ? t[k] : noop });
vm.runInContext('with (__env) { __h = ({' + hm + ',\n' + uc + ',\n' + fl + (sub ? ',\n' + sub : '') + '}); }', g);
const L = g.__h!;
Object.assign(L, {
    serverType: 'expandingland', isLegendWorld: true, connectionIntegrity: false, integrity: false, gameMode: ':ffa', playerNick: 'Me', leaderboard: [], fbOnline: [],
    cells: [], food: [], viruses: [], removedCells: [], playerCells: [], playerCellIDs: [], indexedCells: {}, cellcolors: {}, playerCellsMulti: [],
    vector: [[0, 0]], vnr: 0, play: true, time: 0, mapEvent: {}, decayInfo: {},
    countPps: noop, megaFFAscore: noop, vanillaskins: noop, handleLeaderboard: noop, setMapOffset: noop, _lmOnServerBorder: noop, flushSpecsData: noop,
    rgb2Hex: (r: number, gg: number, b: number) => '#' + [r, gg, b].map(v => (v | 0).toString(16).padStart(2, '0')).join(''), _lmKeepMainSuppressed: () => false
});
g.legendmod = g.LM = L;

interface RecInput { id: number; x?: number; y?: number; size?: number; color?: number[]; skin?: string; name?: string; food?: boolean; acc?: number }
/* an Expanding Land world update (opcode 16): eats [eater, victim], records, removes. A record
 * with color / skin / name is what the server writes when it adds a cell (packet.c), without
 * them a plain update; food has extended flag 1. */
function packet(eats: Array<[number, number]>, recs: RecInput[], removes: number[]): DataView {
    const b: number[] = [];
    const u8 = (v: number) => b.push(v & 255), u16 = (v: number) => { u8(v); u8(v >>> 8); }, u32 = (v: number) => { for (let i = 0; i < 4; i++) u8(v >>> (8 * i)); };
    const str = (s: string) => { for (const ch of Buffer.from(s, 'utf8')) u8(ch); u8(0); };
    u8(16); u16(eats.length);
    eats.forEach(e => { u32(e[0]); u32(e[1]); });
    recs.forEach(r => {
        const ext = (r.food ? 1 : 0) | (r.acc != null ? 4 : 0);
        const flags = (ext ? 0x80 : 0) | (r.color ? 2 : 0) | (r.skin != null ? 4 : 0) | (r.name != null ? 8 : 0);
        u32(r.id); u32(r.x || 0); u32(r.y || 0); u16(r.size || 100); u8(flags);
        if (ext) u8(ext);
        if (r.color) r.color.forEach(u8);
        if (r.skin != null) str(r.skin);
        if (r.name != null) str(r.name);
        if (r.acc != null) u32(r.acc);
    });
    u32(0); u16(removes.length); removes.forEach(u32);
    return new DataView(new Uint8Array(b).buffer);
}
const feed = (eats: Array<[number, number]>, recs: RecInput[], removes: number[]) => L.handleMessage(packet(eats, recs, removes));
const cell = (id: number): SimCell | undefined => L.indexedCells[id];

/* the world before Play: two bots, an orphaned piece (empty name and skin), food */
feed([], [
    { id: 101, size: 120, color: [200, 50, 50], skin: 'https://jimboy3000.github.io/vanillaskins/a.png', name: 'Bot ★ A' },
    { id: 102, size: 90, color: [50, 200, 50], skin: '', name: 'Bot B' },
    { id: 103, size: 150, color: [50, 50, 200], skin: '', name: '' },
    { id: 900, size: 12, color: [10, 20, 30], food: true }
], []);
const before = { a: Object.assign({}, cell(101)), b: Object.assign({}, cell(102)) };
check('add records: cells with nick, skin and colour', before.a.targetNick === 'Bot ★ A' && before.a.skin === 'https://jimboy3000.github.io/vanillaskins/a.png' && !!before.a.color && before.b.targetNick === 'Bot B');

/* Play: the client wipes its cells, the server keeps them and sends plain updates */
L.flushCellsData(true);
check('respawn wipe empties the world', L.cells.length === 0 && !cell(101));
feed([], [{ id: 101, size: 121 }, { id: 102, size: 91 }, { id: 103, size: 150 }, { id: 900, size: 12, food: true }], []);
const a = cell(101), b2 = cell(102), o = cell(103);
check('after the wipe a plain update brings the cell back with its nick, skin and colour (was nameless and grey)',
    !!a && a.targetNick === before.a.targetNick && a.skin === before.a.skin && a.color === before.a.color && a.targetSize === 121);
check('a second cell gets its own nick and colour back', !!b2 && b2.targetNick === 'Bot B' && b2.color === before.b.color);
check('an orphaned piece (sent with an empty name) stays without a name', !!o && o.targetNick === '' && !!o.color);
check('food stays food', !!cell(900) && cell(900)!.isFood && L.food.length === 1);

/* a name refresh (bot respawned with a new identity) replaces what is kept */
feed([], [{ id: 102, skin: 'https://jimboy3000.github.io/vanillaskins/b.png', name: 'Bot B2' }], []);
L.flushCellsData(true);
feed([], [{ id: 102 }], []);
check('a refreshed name and skin are the ones that come back', !!cell(102) && cell(102)!.targetNick === 'Bot B2' && cell(102)!.skin === 'https://jimboy3000.github.io/vanillaskins/b.png' && cell(102)!.color === before.b.color);

/* the onPlay transit gate drops world updates until the spawn: the cells those updates add
 * still get their identity when plain updates follow */
L._spawnTransitGate = true;
feed([], [{ id: 104, size: 80, color: [220, 220, 20], skin: '', name: 'Gate C' }], [102]);
check('while the transit gate is on, no cell is added', !cell(104));
L._spawnTransitGate = false;
feed([], [{ id: 104, size: 81 }], []);
check('a cell added during the transit gate shows its nick and colour later', !!cell(104) && cell(104)!.targetNick === 'Gate C' && !!cell(104)!.color);
check('and its unscaled server colour (_lmServerColor) with it', !!cell(104) && cell(104)!._lmServerColor === '#dcdc14');

/* Expanding Land compresses every world packet of 64 bytes or more (opcode 255 -> inner 16): the
 * transit gate holds there too, and the cells such an update adds keep their identity */
if (sub) {
    L.decompressMessage = (dv) => Buffer.from(dv.buffer, dv.byteOffset + 1, dv.byteLength - 1);
    const z = (eats: Array<[number, number]>, recs: RecInput[], removes: number[]) => { const p = packet(eats, recs, removes), b = new Uint8Array(p.byteLength + 1); b[0] = 255; b.set(new Uint8Array(p.buffer), 1); L.handleSubmessage(new DataView(b.buffer)); };
    z([], [{ id: 700, size: 90, color: [1, 2, 3], skin: '', name: 'Plain Z' }], []);
    check('compressed world update outside the gate: its cell is added', !!cell(700) && cell(700)!.targetNick === 'Plain Z');
    L._spawnTransitGate = true;
    z([], [{ id: 701, size: 80, color: [20, 220, 220], skin: '', name: 'Gate Z' }], []);
    check('compressed world update under the transit gate: no cell is added', !cell(701));
    L._spawnTransitGate = false;
    z([], [{ id: 701, size: 81 }], []);
    check('    ... the cell it added shows its nick and colour with the next compressed plain update', !!cell(701) && cell(701)!.targetNick === 'Gate Z' && !!cell(701)!.color);
}
/* the server removes and eats: nothing is kept for those ids */
feed([[101, 104]], [], [103]);
const mem = L._lmCellIdentity;
check('removed, eaten and gate-removed cells are forgotten', !!mem && !mem.has(103) && !mem.has(104) && !mem.has(102) && mem.has(101) && !mem.has(900));
check('a removed id seen again in a plain update has nothing to restore', !!(feed([], [{ id: 103 }], []), cell(103) && cell(103)!.targetNick === '' && !cell(103)!.color));

/* the account id (extended flag 4) is kept too: a wiped cell gets it back (its Facebook friend
 * lookup, fbID, runs on it as for a sent account id) */
feed([], [{ id: 401, size: 100, color: [200, 50, 50], name: 'Friend', acc: 7001 }], []);
L.flushCellsData(true);
feed([], [{ id: 401, size: 101 }], []);
check('after the wipe a plain update brings the account id back', !!cell(401) && cell(401)!.accID === 7001 && cell(401)!.targetNick === 'Friend');

/* AP-05: the account id of a cell changes to one without a Facebook friend: the old friend's
 * fbID went with it (it stayed); a removed id added again for another player starts clean */
g._lmFbFriend = (list, id) => list.find((f) => f.id === id);
L.fbOnline = [{ id: 7101, fbId: 'fb7101' }];
feed([], [{ id: 402, size: 100, color: [60, 60, 200], name: 'Fb', acc: 7101 }], []);
check('AP-05: an account id with a Facebook friend sets fbID', !!cell(402) && cell(402)!.accID === 7101 && cell(402)!.fbID === 'fb7101');
feed([], [{ id: 402, size: 101, acc: 7102 }], []);
check('    ... a new account id without a friend: accID follows, the old fbID is cleared', cell(402)!.accID === 7102 && cell(402)!.fbID === undefined);
feed([], [{ id: 402, size: 102 }], []);
check('    ... a record without an account id keeps the account id and sets no fbID', cell(402)!.accID === 7102 && cell(402)!.fbID === undefined);
feed([], [{ id: 402, size: 103, acc: 7101 }], []);
check('    ... the friend\'s account id again: fbID again', cell(402)!.accID === 7101 && cell(402)!.fbID === 'fb7101');
feed([], [], [402]);
feed([], [{ id: 402, size: 90, color: [10, 200, 10], name: 'Other' }], []);
check('    ... removed, then added again for another player: no account id and no fbID of the old one', !!cell(402) && cell(402)!.accID === undefined && cell(402)!.fbID === undefined && cell(402)!.targetNick === 'Other');
feed([], [], [402]);
feed([], [{ id: 402, size: 91 }], []);
check('    ... removed, then a plain update: the identity cache gives it no account id back', !!cell(402) && cell(402)!.accID === undefined && cell(402)!.fbID === undefined);
L.fbOnline = [];

/* another connection: everything kept is dropped */
L.flushCellsData();
check('a connection-level flush forgets every identity', !!L._lmCellIdentity && L._lmCellIdentity.size === 0);

/* other servers: nothing is kept */
L._lmCellIdentity = undefined;
Object.assign(L, { serverType: 'private', isLegendWorld: false, gameMode: ':ffa' });
L.flushCellsData();
feed([], [{ id: 201, size: 120, color: [200, 50, 50], name: 'Other' }], []);
check('other servers: no identities kept', L._lmCellIdentity === undefined && !!cell(201) && cell(201)!.targetNick === 'Other');

/* agar.io (same record format): the multibox death switch (onPlayerDeath, main player dead, a unit
 * plays) wipes the cells of the main socket, which stays open and drops its updates meanwhile.
 * Its pellets and viruses went out of the index but stayed in LM.food / LM.viruses: the server's
 * remove records could not find them (ghosts for good) and a pellet sent again was there twice.
 * The players came back from plain updates without colour or name. */
const deathSwitch = block("if ((defaultmapsettings.mbSwitchAfterDeath || (typeof lmMbSteersLiving === 'function' && lmMbSteersLiving())) && typeof spects !== 'undefined' && spects && spects.length > 0) {");
if (!deathSwitch) { console.log('FAIL onPlayerDeath multibox switch not found'); process.exit(1); }
g.__death = null;
vm.runInContext('with (__env) { __death = function () { ' + deathSwitch + ' }; }', g);
Object.assign(L, { serverType: 'agario', isLegendWorld: false, connectionIntegrity: true, gameMode: ':ffa' });
L.flushCellsData();
L.cells = []; L.food = []; L.viruses = []; L.indexedCells = {};
feed([], [
    { id: 301, size: 140, color: [200, 40, 40], skin: '', name: 'Enemy' },
    { id: 951, size: 12, color: [10, 20, 30], food: true }
], []);
const enemyColor = cell(301) && cell(301)!.color;
g.defaultmapsettings.mbSwitchAfterDeath = true;
/* the alive test it picks the unit with (lmMbAlive): a passive spectator, even with active set, never */
const aliveFn = block('function lmMbAlive(');
if (!aliveFn) { console.log('FAIL lmMbAlive not found'); process.exit(1); }
vm.runInContext(aliveFn + '\nthis.lmMbAlive = lmMbAlive;', g);
g.lmSetMbUnit = (n) => { g.multiboxPlayerEnabled = n; };
/* the selection operation's automatic kind (mb-players.js lmMbPlayers.selectPlayer: never a spawn, lmSetMbUnit) */
g.lmMbPlayers = { selectPlayer: (p) => { g.lmSetMbUnit!(p && p !== L ? (p.number || 0) : 0); return true; } };
g.getActiveSpect = (n) => (n && g.spects!.find((x) => x && x.number === n && x.player !== false)) || null;
/* the units in slot order (ogario.v4.js lmMbUnits; here the units of spects in their order) */
g.lmMbUnits = () => g.spects!.filter((x) => x && x.player === true);
/* lmMbCanSteer (ogario.v4.js): these units have no orientation to verify, so a living one can be steered */
g.lmMbCanSteer = (p) => g.lmMbAlive!(p);
g.spects = [{ number: 2, player: false, active: true }];
g.multiboxPlayerEnabled = null; g.mainPlayerDeadMbActive = false;
g.__death!();
check('death switch: a spectator with active set is no living unit (no focus, the main world stays)',
    !g.multiboxPlayerEnabled && g.mainPlayerDeadMbActive === false && !!cell(301));
check('lmMbAlive: the main client by play, a unit by player and active, a spectator never',
    g.lmMbAlive!(L) === true && g.lmMbAlive!({ player: true, active: true }) === true && g.lmMbAlive!({ player: true, active: false }) === false &&
    g.lmMbAlive!({ player: true, active: null }) === false && g.lmMbAlive!({ player: false, active: true }) === false && g.lmMbAlive!(null) === false);
g.spects = [{ number: 2, player: false, active: true }, { number: 1, player: true, active: true }];
const pellet = L.food[0];
g.__death!();
check('death switch: the focus goes to the living unit', g.multiboxPlayerEnabled === 1 && (g.mainPlayerDeadMbActive as boolean) === true);
check('death switch: the main socket pellets leave the food list with the index (were ghosts)', L.food.length === 0 && !cell(951) && !cell(301));
/* dropped while held: only the identities are kept current */
L._lmKeepMainSuppressed = () => true;
feed([], [{ id: 302, size: 100, color: [40, 200, 40], skin: '', name: 'Newcomer' }], []);
check('held: no cell is added', !cell(302));
g.mainPlayerDeadMbActive = false;
L._lmKeepMainSuppressed = () => false;
feed([], [{ id: 301, size: 141 }, { id: 302, size: 101 }, { id: 951, size: 12, color: [10, 20, 30], food: true }], []);
check('after the hold a plain update brings the wiped player back with its name and colour (was grey)', !!cell(301) && cell(301)!.targetNick === 'Enemy' && cell(301)!.color === enemyColor);
check('a player added while held comes back with its name', !!cell(302) && cell(302)!.targetNick === 'Newcomer' && !!cell(302)!.color);
check('and its unscaled server colour (_lmServerColor)', !!cell(302) && cell(302)!._lmServerColor === '#28c828');
check('a pellet sent again is there once', L.food.length === 1 && L.food[0] !== pellet);
feed([], [], [951, 301]);
check('the server removes it: gone (was a ghost that could not be removed)', L.food.length === 0 && !cell(301));
L.flushCellsData();
check('agar.io: another connection drops the identities', L._lmCellIdentity == null);
/* opcode 32: each spawn of the main player is one life (_lmLife); more own ids of that life (a
 * split) are not */
{
    const own = (id: number) => { const v = new DataView(new ArrayBuffer(5)); v.setUint8(0, 32); v.setUint32(1, id, true); L.handleMessage(v); };
    L._lmSpawnEndsSpectate = noop;
    L.play = false; L._lmLife = undefined;
    own(501);
    const first = L._lmLife;
    own(502);
    const split = L._lmLife;
    L.play = false;
    own(503);
    check('main player: a spawn counts one life, an own id of the same life none, the next spawn the next life',
        first === 1 && split === 1 && L._lmLife === 2 && (L.play as boolean) === true);
}
/* opcode 32 after the record of its cell: the cell becomes the player's own then (it stayed a
 * stranger's cell for its whole life: no own mass, camera or time alive), once; food, a virus, an
 * ejected cell and a multibox unit's cell never do; the id before the record still makes the cell
 * own when it is created (one helper for both) */
{
    const own = (id: number) => { const v = new DataView(new ArrayBuffer(5)); v.setUint8(0, 32); v.setUint32(1, id, true); L.handleMessage(v); };
    const alive: unknown[] = [];
    g.lmTimeAlive = (_p, n) => { alive.push(n); };
    L.flushCellsData();
    L.playerCells = []; L.playerCellIDs = []; L.play = true; L._spawnTransitGate = false; alive.length = 0;
    feed([], [{ id: 601, size: 120, color: [90, 90, 200], skin: '', name: 'Me' }, { id: 602, size: 80, color: [9, 9, 9], skin: '', name: 'Virus' },
        { id: 603, size: 30, color: [7, 7, 7] }, { id: 604, size: 90, color: [8, 8, 8], skin: '', name: 'Unit' }, { id: 962, size: 12, color: [1, 2, 3], food: true }], []);
    const c = cell(601)!, stranger = !!c && !c.isPlayerCell && L.playerCells.length === 0;
    own(601);
    check('opcode 32 after its cell\'s record: the cell is the player\'s own (was never adopted), its time alive starts',
        stranger && c.isPlayerCell === true && L.playerCells.length === 1 && L.playerCells[0] === c && c._playerIdx === 0 && alive.join() === '1');
    own(601);
    check('    ... a second opcode 32 for it lists it once (its cell and its id)', L.playerCells.length === 1 && L.playerCellIDs.filter((x) => x === 601).length === 1);
    cell(602)!.isVirus = true; cell(603)!.isEjected = true; cell(604)!.spectator = 2;
    [602, 603, 604, 962].forEach(own);
    check('    ... food, a virus, an ejected cell and a unit\'s cell are never adopted', L.playerCells.length === 1 &&
        ![602, 603, 604, 962].some((id) => cell(id)!.isPlayerCell));
    own(605);
    feed([], [{ id: 605, size: 100, color: [90, 90, 200], skin: '', name: 'Me' }], []);
    check('    ... the id before the record: own at its creation', !!cell(605) && cell(605)!.isPlayerCell === true && L.playerCells.length === 2 && cell(605)!._playerIdx === 1);
    delete g.lmTimeAlive;
}
/* the remove loop keeps its cell in a local (window.cell held the last removed cell) */
check('updateCells: no implicit global cell', !Object.keys(g.__env).includes('cell'));
/* updateCells keeps its cell in a local (it was an implicit global, written for every record) */
check('updateCells: no implicit global cellUpdateCells', !Object.keys(g.__env).includes('cellUpdateCells'));
check('nothing logged as an error', g.errors.length === 0);

console.log(fail ? fail + ' FAILED' : 'all passed');
process.exit(fail ? 1 : 0);
