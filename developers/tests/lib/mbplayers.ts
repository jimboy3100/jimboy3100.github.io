/* Multibox scene for the Node tests: the main player (source 0) and K - 1 playing spect.js units
 * (player: true, sparse source numbers 1, 2, 18, 5, 9 by default), optionally Full Map tiles
 * (player: false, numbers 3, 4, 20, 21, each with its own raw -> world transform), over the real
 * code cut out of ogario/ogario.v4.js and ogario/spect.js and run in one vm context. */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import sourcePaths = require('./source-paths');
import testHelpers = require('./test-helpers');
const { readEngineCore, readSource: _lmReadSource } = sourcePaths;
const { braceBlock: block } = testHelpers;

interface Transform2D {
    sx: number;
    sy: number;
    ox: number;
    oy: number;
    dx: number;
    dy: number;
}
interface LoadedBundle {
    events: string;
    twin: string;
    frame: string;
    methods: string;
    threshFn: string;
    slotsPackFn: string;
    gap: string;
    deathSwitch: string;
    idx: string;
    app: string;
    addBox: string;
    flush: string;
    script?: vm.Script;
    scriptApp?: vm.Script;
}
interface SceneOpts {
    players?: number | undefined;
    fullMap?: boolean | undefined;
    ids?: readonly number[] | undefined;
    tileIds?: readonly number[] | undefined;
    v4?: string | undefined;
    sp?: string | undefined;
    app?: boolean | undefined;
}
interface SceneUnit {
    number: number;
    player: boolean;
    active: boolean | null;
    playerCellIDs: number[];
    _lmOwn?: SceneCell[];
    _lmLife?: number;
    _lmDeadIdle?: boolean;
    _lmUnitState?: number;
    socket: object | null;
    reconnectTimer?: unknown;
    connectionGeneration: number;
    connectionOpened: boolean;
    playerMass?: number;
    playerSize?: number;
    playerMinMass?: number;
    playerMaxMass?: number;
    getOwnPlayerCells(): SceneCell[];
    beforecalculation(): void;
    terminate(reason?: string, why?: string): void;
    respawn(): void;
    _lmUnitSync(why: string): void;
    [key: string]: unknown;
}
interface SceneCell {
    id: number;
    _lmRawId: number;
    _lmSrc: number;
    _lmGen: number;
    _lmLife: number;
    spectator: number | false;
    x: number;
    y: number;
    targetX: number;
    targetY: number;
    _lmRawX: number;
    _lmRawY: number;
    size: number;
    targetSize: number;
    color: string;
    _lmRawColor: string;
    _lmSrvName: string | undefined;
    targetNick: string;
    isFood: boolean;
    isVirus: boolean;
    isEjected: boolean;
    isPlayerCell: boolean;
    isPlayerCellMulti: boolean;
    removed: boolean;
    invisible: boolean;
    _lmMbPosDup?: boolean;
    _ent: SceneEntity;
}
interface SceneEntity {
    key: number;
    kind: string;
    owner: number | null;
    x: number;
    y: number;
    size: number;
    name: string;
    seenBy: number[];
    copies: Map<number, SceneCell>;
    gone: boolean;
}
interface SceneSource {
    src: number;
    unit: SceneUnit | null;
    slot: number | null;
    tf: Transform2D;
    socketGeneration: number;
    lifeGeneration: number;
    nextRaw: number;
    observing: boolean;
    alive?: boolean;
    _wasDead?: boolean;
    lastSeenBy?: number[];
}
interface SceneLM {
    play: boolean;
    multiBoxPlayerExists: boolean;
    cells: SceneCell[];
    playerCells: SceneCell[];
    playerCellsMulti: SceneCell[];
    food: SceneCell[];
    foodMulti: SceneCell[];
    viruses: SceneCell[];
    removedCells: SceneCell[];
    indexedCells: Record<number, SceneCell>;
    time: number;
}
interface SceneContext extends vm.Context {
    defaultmapsettings: { multiboxAmount: number; [k: string]: unknown };
    legendmod: SceneLM;
    spects: (SceneUnit | null)[];
    Unit: new (n: number, player: boolean, op?: unknown) => SceneUnit;
    lmMbPlayers: {
        reserve(): unknown;
        attach(u: SceneUnit): void;
        unitState?(u: SceneUnit): number;
        unitTo(u: SceneUnit, st: number, why: string): void;
        ST: { RESPAWN_REQUESTED: number; SPAWN_REQUESTED: number; DEAD_IDLE: number; RECONNECTING: number; CONNECTING: number };
        activeSlot: number;
    };
    application: { onPlayerDeath(): void; [k: string]: unknown };
    mainPlayerDeadMbActive?: boolean;
    multiboxPlayerEnabled?: number | null;
    _lmFrame(): void;
    window: SceneContext;
}
interface SceneAuditResult {
    dup: string[];
    missing: string[];
    hiddenOwn: string[];
    wrongRep: string[];
    mass: { slot: number | null; src: number; got: number; want: number; cells: number }[];
    massErr: string[];
    doubleOwned: string[];
    stats: string[];
    food: string[];
    drawn: number;
    ok: boolean;
    text: string;
}
interface MbScene {
    ctx: SceneContext;
    LM: SceneLM;
    K: number;
    fullMap: boolean;
    players: (SceneSource | null)[];
    tiles: SceneSource[];
    sources: Map<number, SceneSource>;
    ents: SceneEntity[];
    player(slot: number): SceneSource | null;
    playingSources(): number[];
    allSources(): number[];
    own(slot: number, o2?: { x?: number; y?: number; size?: number; name?: string; seenBy?: number[] }): SceneEntity;
    enemy(o2?: { kind?: string; x?: number; y?: number; size?: number; name?: string; seenBy?: number[] }): SceneEntity;
    food(o2?: { x?: number; y?: number; size?: number; seenBy?: number[] }): SceneEntity;
    gone(ent: SceneEntity): void;
    unobserve(ent: SceneEntity, src: number): void;
    reobserve(src: number): void;
    kill(slot: number): void;
    respawn(slot: number, cells?: { x?: number; y?: number; size?: number; seenBy?: number[] }[], o3?: { background?: boolean }): void;
    reconnect(slot: number, o2?: { respawn?: boolean }): void;
    remove(slot: number): void;
    step(n?: number): MbScene;
    focus(): number;
    useMenu(): void;
    focusSlot(): number;
    audit(): SceneAuditResult;
}

const ROOT = path.join(__dirname, '..', '..', '..');
const PLAYER_IDS = [1, 2, 18, 5, 9];
const TILE_IDS = [3, 4, 20, 21];
const STEP = 4294967296;
const MAX_PLAYERS = 6;
/* Full Map tiles: raw -> world xw = sx * (xr - ox) + dx (Rotate Map / mirrored connections) */
const TILE_TF: Transform2D[] = [{ sx: 1, sy: 1, ox: 3000, oy: 0, dx: 0, dy: 0 }, { sx: -1, sy: 1, ox: 0, oy: 0, dx: 0, dy: 0 },
    { sx: 1, sy: 1, ox: 0, oy: -2500, dx: 0, dy: 0 }, { sx: 1, sy: -1, ox: 0, oy: 0, dx: 400, dy: 0 }];
const IDENT: Transform2D = { sx: 1, sy: 1, ox: 0, oy: 0, dx: 0, dy: 0 };
const toWorld = (t: Transform2D, xr: number, yr: number): [number, number] => [t.sx * (xr - t.ox) + t.dx, t.sy * (yr - t.oy) + t.dy];
const toRaw = (t: Transform2D, xw: number, yw: number): [number, number] => [(xw - t.dx) / t.sx + t.ox, (yw - t.dy) / t.sy + t.oy];

const cache = new Map<string, LoadedBundle>();
/* the real code for one pair of files, cut once */
function load(o?: SceneOpts): LoadedBundle {
    const opts = o || {};
    const v4Key = opts.v4 || 'ENGINE_CORE_BUNDLE', spp = opts.sp || path.join(ROOT, 'LMexpress', 'engine', 'spect.js');
    const key = v4Key + '|' + spp;
    const hit = cache.get(key);
    if (hit) return hit;
    const read = (p: string): string => _lmReadSource(p, ROOT);
    const v4 = opts.v4 ? read(opts.v4) : readEngineCore(ROOT), sp = read(spp);
    const need = <T>(v: T, what: string): NonNullable<T> => { if (!v) throw new Error('mbplayers: ' + what + ' not found'); return v as NonNullable<T>; };
    const ea = v4.indexOf('/* LMEvents: hooks'), eb = v4.indexOf('window.OgVer', ea);
    const ta = v4.indexOf('var LM_UNIT_ID_STEP'), tm = v4.indexOf('function lmMultiboxPositionTwin('), tb = v4.indexOf('\n}\n', tm);
    /* the frame compaction: renderFrame's _lmFrameCompact from var _cW = 0 to the end of its body */
    const ca = v4.indexOf('var _cW = 0;'), cb = v4.indexOf('\n        },', ca);
    need(ea >= 0 && eb >= 0, 'LMEvents .. window.OgVer');
    need(ta >= 0 && tm >= 0 && tb >= 0, 'multibox hide step');
    need(ca >= 0 && cb >= 0, 'frame compaction');
    const compact = v4.slice(ca, cb);
    const methods = ['getOwnPlayerCells() {', '_lmFocusWithOwnCells() {', '_lmReadyFocusDue() {', '_lmScheduleReadyFocus() {', 'beforecalculation() {', 'terminate(reason, why) {', 'respawn() {', '_lmElInitialPending(now) {', '_lmSpawnReady() {', '_lmSpawn(kind) {', '_lmSpawnWait(now) {', '_lmPendBound() {', '_lmCancelAutoResp() {', '_lmSelectionObsolete() {', '_lmCancelSelectionResp() {',
        '_lmSpawnOk(kind) {', '_lmLoginWaits() {', '_lmRecovered() {', '_lmArmAutoResp(delay, kind) {', '_lmManualPend() {', '_lmFocusDrop() {', '_lmLifeMark() {', '_lmOwnsLife(mark, living) {', '_lmDeadWait(why, dead) {',
        '_lmUnitSync(why) {', '_lmTileSync(now) {', '_lmFocusTo(target, why) {', 'calculatePlayerMassAndPosition(ownCells) {', 'recalculatePlayerMass(ownCells) {'].map((m) => need(block(sp, '    ' + m), 'spect.js ' + m));
    const deathSwitch = need(block(v4, "if ((defaultmapsettings.mbSwitchAfterDeath || (typeof lmMbSteersLiving === 'function' && lmMbSteersLiving())) && typeof spects !== 'undefined' && spects && spects.length > 0) {"), 'onPlayerDeath switch');
    const idx = ['    function lmIdxFilter(', '    function lmIdxClear('].map((m) => need(block(v4, m), m.trim()));
    const app = ['        multiboxchange() {', '        multiboxback() {', '        _lmMbStep(dir) {', '        _lmMbStart() {', '        mbEnable() {', '        mbDisable() {', '        mbAddPlayer() {',
        '        mbRemovePlayer(slot) {', '        mbSelectPlayer(slot) {', '        mbSelectAdjacent(dir) {', '        _lmMbFocus(sp) {',
        '        ensureMbSlots(stageOnly) {', '        _lmPublishMbAllocation(was) {', '        _lmCommitProfileSelection() {', '        _lmReadProfileValue(key, fallback) {', '        _lmProfileStorageFailed() {', '        syncFromMbSlots() {', '        assignMbSlot(slot, value) {', '        _lmMbSetProfileAs(was) {', '        _lmRefreshP1ProfileSkin() {', '        _lmPromoteProfile(value) {', '        prevProfile() {', '        nextProfile() {', '        selectProfile(value) {', '        _lmMbAskFirst() {', '        _lmMbSlotState(sl) {', '        _lmMbAskTargetCurrent(slot) {', '        _lmMbAskPick(idx) {', '        _lmMbAskEnd(open) {', '        _lmMbMenuByHand() {'].map((m) => need(block(v4, m), m.trim()))
        /* #146 LM-B02: the start with its outcome (optional, so an older engine core still loads and its checks fail) */
        .concat([block(v4, '        _lmMbStartResult() {')].filter((x): x is string => Boolean(x)));
    const addBox = need(block(sp, 'function addBox() {'), 'spect.js addBox');
    const threshFn = need(block(v4, 'function lmApplyMassThresholds('), 'lmApplyMassThresholds');
    const slotsPackFn = need(block(v4, 'function lmMbSlotsPack('), 'lmMbSlotsPack');
    const flush = need(block(v4, '        flushSpecsData(carry) {'), 'flushSpecsData') + ',\n' + need(block(v4, '        _lmMbStop() {'), '_lmMbStop') +
        /* the world reset the death switch empties the main connection's world through (scope 'main-only') */
        ',\n' + need(block(v4, '        _lmWorldReset(scope, why) {'), '_lmWorldReset');
    const r: LoadedBundle = {
        events: v4.slice(ea, eb), twin: v4.slice(ta, tb + 3),
        frame: 'function _lmFrame() { var LM = window.legendmod, i, cell;\nlmMbFrameHide();\n' + compact + '\n}',
        methods: methods.join('\n'), threshFn, slotsPackFn, gap: need((sp.match(/^var LM_MB_SPAWN_GAP_MS = .*;$/m) || [])[0], 'spect.js LM_MB_SPAWN_GAP_MS'), deathSwitch, idx: idx.join('\n'), app: app.join(',\n'), addBox, flush
    };
    cache.set(key, r);
    return r;
}

const noop = (): void => { };
function scene(o?: SceneOpts): MbScene {
    const opts = o || {};
    const K = opts.players || 2;
    if (!(K >= 1 && K <= MAX_PLAYERS)) throw new Error('mbplayers: players 1..' + MAX_PLAYERS);
    const C = load(opts);
    const ids = (opts.ids || PLAYER_IDS).slice(0, K - 1), tileIds = opts.fullMap ? (opts.tileIds || TILE_IDS) : [];
    const listeners: { type: string; fn: (ev: unknown) => void }[] = [];
    const ctx = { console: { log: noop, warn: noop, error: noop }, Date, toastr: {}, lmT: (k: string) => k, setTimeout: () => 1, clearTimeout: noop, clearInterval: noop,
        localStorage: { _d: Object.create(null) as Record<string, string>, getItem(k: string) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; }, setItem(k: string, v: string) { this._d[k] = String(v); }, removeItem(k: string) { delete this._d[k]; } },
        document: { activeElement: null, addEventListener: (type: string, fn: (ev: unknown) => void) => listeners.push({ type, fn }) } } as unknown as SceneContext;
    ctx.window = ctx;
    vm.createContext(ctx);
    const sk = opts.app ? 'scriptApp' : 'script';
    C[sk] = C[sk] || new vm.Script(sourcePaths.NET_TICK_PER_ENTRY + C.events + '\n' + C.twin + '\n' + C.frame + '\n' + C.idx + '\n' + C.gap + '\n' + C.threshFn + '\n' + C.slotsPackFn + '\n' +
        'var defaultmapsettings = window.defaultmapsettings = { mbSwitchAfterDeath: true, mbAutoRespawn: false, showStatsSTE: true, dominationRate: 4 / 3, dominatedRate: 3 / 4, multiboxAmount: 2 };\n' +
        'var legendmod = window.legendmod = { play: true, multiBoxPlayerExists: false, cells: [], playerCells: [], playerCellsMulti: [], food: [], foodMulti: [],\n' +
        ' viruses: [], removedCells: [], indexedCells: {}, time: 0, selectBiggestCell: false, calls: [],\n' +
        ' _lmSpecSetMode(m) { this.calls.push("specMode:" + m); },\n' + C.flush + ' }, LM = legendmod;\n' +
        'var profiles = [0, 1, 2, 3, 4, 5].map(function (i) { return { nick: "prof" + i, color: "#00000" + i, skinURL: "skin" + i }; }), ogarcopythelb = {};\n' +
        'function play() { legendmod.play = true; }\n' +
        'var application = window.application = { menuShown: 0, menuHidden: 0, autoResps: 0, mbSlots: [0, 1], selectedProfile: 0, selectedOldProfile: 1, skins: [], preloaded: [],\n' +
        ' showMenu() { this.menuShown++; }, hideMenu() { this.menuHidden++; }, autoResp() { this.autoResps++; }, cacheCustomSkin(nick) { this.skins.push(nick); },\n' +
        ' setPlayerSettings() { }, saveProfileFields() { }, setProfile() { this.ensureMbSlots(); }, setProfileboxShadow() { }, eraseProfileboxShadow() { },\n' +
        ' onPlayerDeath(late) {\n' + C.deathSwitch + '\nif (!late) this.autoResp();\n}' + (opts.app ? ',\n' + C.app : '') + ' };\n' +
        'window.Unit = class Unit { constructor(n, player, op) { this.number = n; this.player = player === true; this.active = null; this.playerCellIDs = [];\n' +
        ' this.slotId = this.player && op && op.slotId >= 2 ? op.slotId : 0; this.slotEpoch = this.slotId ? op.slotEpoch : 0;\n' +
        ' this.connectionGeneration = 1; this.openSecond = false; this.playerScore = 0; this.open = true; this.spawnRequests = 0; this.connects = 0; this.socket = {}; this.connectionOpened = true; }\n' +
        ' isSocketOpen() { return this.open; } handleSendNick() { this.spawnRequests++; return true; } connect() { this.connects++; } closeConnection() { this.open = false; this.closed = true; this.closedByUser = true; this.socket = null; }\n' +
        /* #137 gap 1: the server change of LM.flushSpecsData(\'move\') counted (unit-socket.js _lmServerMove drops the socket as a lost one) */
        ' _lmServerMove() { this.moves = (this.moves || 0) + 1; return this.player === true; }\n' + C.methods + '\n};\n' +
        'window.Spect = class Spect extends Unit { constructor(op) { if (window.spectThrows) { window.spectThrows = false; throw new Error("socket refused"); }\n' +
        ' super(spects.reduce(function (m, s) { return s && s.number > m ? s.number : m; }, 0) + 1, !!(op && op.player === true), op);\n' +
        ' if (window.spectHook) { var h = window.spectHook; window.spectHook = null; h(this); }\n' +
        ' if (this.player && lmMbPlayers.unitState) this._lmUnitState = lmMbPlayers.unitState(this); } };\n' +
        'function lmPreloadUnitSkin(url) { application.preloaded.push(url); }\n' +
        C.addBox, { filename: 'mbplayers-scene.js' });
    C[sk]!.runInContext(ctx);
    ctx.defaultmapsettings.multiboxAmount = K;
    const LM = ctx.legendmod;
    const s = { ctx, LM, K, fullMap: !!opts.fullMap, players: [] as (SceneSource | null)[], tiles: [] as SceneSource[], sources: new Map<number, SceneSource>(), ents: [] as SceneEntity[] } as unknown as MbScene;
    let nextKey = 1;
    const addSource = (src: number, unit: SceneUnit | null, slot: number | null, tf: Transform2D): SceneSource => {
        const so: SceneSource = { src, unit, slot, tf, socketGeneration: 1, lifeGeneration: 0, nextRaw: 1000 + src * 100, observing: true };
        s.sources.set(src, so);
        return so;
    };
    s.players.push(Object.assign(addSource(0, null, 1, IDENT), { alive: true, lifeGeneration: 1 }));
    ids.forEach((id, i) => {
        const r = ctx.lmMbPlayers.reserve();
        const u = new ctx.Unit(id, true, r);
        ctx.spects.push(u);
        ctx.lmMbPlayers.attach(u);
        if (ctx.lmMbPlayers.unitState) u._lmUnitState = ctx.lmMbPlayers.unitState(u);
        s.players.push(Object.assign(addSource(id, u, i + 2, IDENT), { alive: true, lifeGeneration: 1 }));
    });
    tileIds.forEach((id, i) => {
        const u = new ctx.Unit(id, false);
        ctx.spects.push(u);
        s.tiles.push(addSource(id, u, null, TILE_TF[i % TILE_TF.length]));
    });
    LM.multiBoxPlayerExists = K > 1;
    s.player = (slot: number) => s.players.find((p) => p && p.slot === slot) || null;
    s.playingSources = () => s.players.filter((p): p is SceneSource => Boolean(p)).map((p) => p.src);
    s.allSources = () => s.playingSources().concat(s.tiles.map((t) => t.src));

    function observe(ent: SceneEntity, src: number): SceneCell | null {
        const so = s.sources.get(src);
        if (!so || !so.observing || ent.gone || ent.copies.has(src)) return null;
        const own = ent.owner === src;
        const raw = so.nextRaw++;
        const j = ((ent.key * 7 + src * 3) % 5) - 2;
        const r = toRaw(so.tf, ent.x + j, ent.y - j), w = toWorld(so.tf, r[0], r[1]);
        const srvColor = '#' + ((0x123456 + src * 0x0a0b0c + ent.key * 0x010203) & 0xffffff).toString(16).padStart(6, '0');
        const c: SceneCell = {
            id: src ? raw + src * STEP : raw, _lmRawId: raw, _lmSrc: src, _lmGen: so.socketGeneration, _lmLife: own ? so.lifeGeneration : 0,
            spectator: src ? src : false, x: w[0], y: w[1], targetX: w[0], targetY: w[1], _lmRawX: r[0], _lmRawY: r[1],
            size: ent.size, targetSize: ent.size, color: own ? '#01d9cc' : srvColor, _lmRawColor: srvColor,
            _lmSrvName: ent.name || undefined, targetNick: own ? 'Prof' + so.slot : (ent.name || ''),
            isFood: ent.kind === 'food', isVirus: ent.kind === 'virus', isEjected: ent.kind === 'ejected',
            isPlayerCell: own, isPlayerCellMulti: own && src > 0, removed: false, invisible: false, _ent: ent
        };
        ent.copies.set(src, c);
        if (c.isFood) { (src ? LM.foodMulti : LM.food).push(c); return c; }
        LM.cells.push(c);
        LM.indexedCells[c.id] = c;
        if (own && !src) LM.playerCells.push(c);
        else if (own && so.unit) {
            so.unit.playerCellIDs.push(c.id);
            so.unit.getOwnPlayerCells().push(c);
            LM.playerCellsMulti.push(c);
            if (!so.unit.active) { so.unit.active = true; so.unit._lmLife = (so.unit._lmLife || 0) + 1; so.unit._lmDeadIdle = false; so.unit._lmUnitSync('own cell'); }
        }
        return c;
    }
    function unobserve(ent: SceneEntity, src: number): void {
        const c = ent.copies.get(src);
        if (!c) return;
        ent.copies.delete(src);
        c.removed = true;
        delete LM.indexedCells[c.id];
        const drop = (k: 'foodMulti' | 'food' | 'playerCellsMulti' | 'playerCells'): void => { const a = LM[k], i = a.indexOf(c); if (i >= 0) a.splice(i, 1); };
        if (c.isFood) drop(src ? 'foodMulti' : 'food');
        else if (c.isPlayerCellMulti) {
            drop('playerCellsMulti');
            const u = (ctx.spects || []).find((x) => x && x.number === src), own = u && u._lmOwn, i = own ? own.indexOf(c) : -1;
            if (i >= 0 && own) own.splice(i, 1);
        }
        else if (c.isPlayerCell) drop('playerCells');
    }
    function entity(kind: string, o2: { x?: number; y?: number; size?: number; name?: string; seenBy?: number[] }, owner?: number | null): SceneEntity {
        const ent: SceneEntity = { key: nextKey++, kind, owner: owner === undefined ? null : owner, x: o2.x || 0, y: o2.y || 0, size: o2.size || 50,
            name: o2.name || '', seenBy: (o2.seenBy || s.playingSources()).slice(), copies: new Map(), gone: false };
        if (owner != null && ent.seenBy.indexOf(owner) < 0) ent.seenBy.unshift(owner);
        s.ents.push(ent);
        for (const src of ent.seenBy) observe(ent, src);
        return ent;
    }
    s.own = (slot, o2) => {
        const p = s.player(slot);
        if (!p) throw new Error('mbplayers: no player in slot ' + slot);
        return entity('own', Object.assign({ name: 'P' + slot, seenBy: [] as number[] }, o2), p.src);
    };
    s.enemy = (o2) => entity((o2 && o2.kind) || 'enemy', o2 || {});
    s.food = (o2) => entity('food', Object.assign({ size: 10 }, o2));
    s.gone = (ent) => { for (const src of [...ent.copies.keys()]) unobserve(ent, src); ent.gone = true; };
    s.unobserve = unobserve;
    s.reobserve = (src) => { for (const e of s.ents) if (!e.gone && e.owner !== src && e.seenBy.indexOf(src) >= 0) observe(e, src); };
    const ownOf = (p: SceneSource): SceneEntity[] => s.ents.filter((e) => !e.gone && e.owner === p.src);

    s.kill = (slot) => {
        const p = s.player(slot);
        if (!p || !p.alive) return;
        for (const e of ownOf(p)) s.gone(e);
        p.alive = false;
        if (p.unit) { p.unit.playerCellIDs = []; if (p.unit._lmOwn) p.unit._lmOwn.length = 0; p.unit._lmDeadIdle = true; p.unit.terminate('death', 'world update'); p.unit._lmUnitSync('world update'); return; }
        LM.play = false;
        ctx.application.onPlayerDeath();
        if (ctx.mainPlayerDeadMbActive) {
            p.observing = false;
            for (const e of s.ents) { const c = e.copies.get(0); if (c && LM.cells.indexOf(c) < 0) { e.copies.delete(0); delete LM.indexedCells[c.id]; } }
        }
    };
    s.respawn = (slot, cells, o3) => {
        const p = s.player(slot);
        if (!p || p.alive) return;
        p.lifeGeneration++;
        p.alive = true;
        if (p.unit) {
            if (!(o3 && o3.background)) p.unit.respawn();
            else {
                const R = ctx.lmMbPlayers, u = p.unit, ST = R.ST;
                R.unitTo(u, (u._lmLife || 0) > 0 ? ST.RESPAWN_REQUESTED : ST.SPAWN_REQUESTED, u._lmUnitState === ST.DEAD_IDLE ? 'auto-respawn' : 'hello');
            }
        } else { LM.play = true; ctx.mainPlayerDeadMbActive = false; p.observing = true; s.reobserve(0); }
        (cells || [{}]).forEach((c, i) => s.own(slot, Object.assign({ x: slot * 900 + i * 150, y: 0, size: 60, seenBy: p.lastSeenBy || [] }, c)));
    };
    s.reconnect = (slot, o2) => {
        const p = s.player(slot);
        if (!p || !p.unit) throw new Error('mbplayers: only a unit reconnects (main socket loss is a server change)');
        const own = ownOf(p).map((e) => ({ x: e.x, y: e.y, size: e.size }));
        for (const e of s.ents) if (e.copies.has(p.src)) { if (e.owner === p.src) s.gone(e); else unobserve(e, p.src); }
        p.socketGeneration++;
        p.unit.connectionGeneration++;
        p.unit.playerCellIDs = [];
        if (p.unit._lmOwn) p.unit._lmOwn.length = 0;
        if (p.unit.active) p.unit.terminate('disconnect');
        p.alive = false;
        const R = ctx.lmMbPlayers;
        if (!p.unit.socket) { p.unit.socket = {}; p.unit.reconnectTimer = null; }
        if (!o2 || o2.respawn !== false) p.unit.connectionOpened = true;
        R.unitTo(p.unit, R.ST.RECONNECTING, 'socket close');
        R.unitTo(p.unit, R.ST.CONNECTING, 'retry timer');
        p.unit._lmUnitSync('socket open');
        s.reobserve(p.src);
        if (!o2 || o2.respawn !== false) s.respawn(slot, own.length ? own : undefined, { background: true });
    };
    s.remove = (slot) => {
        const p = s.player(slot);
        if (!p || !p.unit) throw new Error('mbplayers: only a unit is removed');
        for (const e of s.ents) if (e.copies.has(p.src)) { if (e.owner === p.src) s.gone(e); else unobserve(e, p.src); }
        for (const e of s.ents) { const i = e.seenBy.indexOf(p.src); if (i >= 0) e.seenBy.splice(i, 1); }
        if (p.unit.active) p.unit.terminate();
        const i = ctx.spects.indexOf(p.unit);
        if (i >= 0) ctx.spects.splice(i, 1);
        s.sources.delete(p.src);
        s.players[s.players.indexOf(p)] = null;
    };
    s.step = (n) => {
        for (let f = 0; f < (n || 1); f++) {
            LM.time += 40;
            for (const u of ctx.spects.slice()) if (u && u.player) u.beforecalculation();
            ctx._lmFrame();
        }
        return s;
    };
    s.focus = () => +(ctx.multiboxPlayerEnabled || 0) || 0;
    s.useMenu = () => { for (const l of listeners) if (l.type === 'mousedown') l.fn({ target: { closest: () => true } }); };
    s.focusSlot = () => ctx.lmMbPlayers.activeSlot;

    s.audit = () => {
        const listed = new Set(LM.cells.filter((c) => c && !c.removed));
        const r: SceneAuditResult = { dup: [], missing: [], hiddenOwn: [], wrongRep: [], mass: [], massErr: [], doubleOwned: [], stats: [], food: [], drawn: 0, ok: false, text: '' };
        const deadSources = new Set<number>();
        const justRevivedSources = new Set<number>();
        for (const p of s.players) {
            if (!p) continue;
            if (!p.alive) deadSources.add(p.src);
            else if (p.unit && p._wasDead) justRevivedSources.add(p.src);
            p._wasDead = !p.alive;
        }
        const mainP = s.players.find((p) => p && p.src === 0);
        if (mainP && !mainP.alive && !mainP.unit) deadSources.add(0);
        for (const e of s.ents) {
            if (e.gone || e.kind === 'food') continue;
            const copies = [...e.copies.values()].filter((c) => listed.has(c));
            const vis = copies.filter((c) => !c.invisible);
            r.drawn += vis.length;
            if (vis.length > 1) r.dup.push(e.kind + e.key + ' x' + vis.length + ' (' + vis.map((c) => c._lmSrc).join(',') + ')');
            if (!vis.length && copies.length) {
                const allFromDead = copies.every((c) => deadSources.has(c._lmSrc));
                if (!allFromDead) r.missing.push(e.kind + e.key + ' (' + copies.map((c) => c._lmSrc).join(',') + ')');
            }
            if (e.owner != null) for (const c of copies) if (c._lmSrc === e.owner && c.invisible) {
                if (!deadSources.has(c._lmSrc)) r.hiddenOwn.push(e.kind + e.key + '@' + c._lmSrc);
            }
            if (vis.length === 1 && copies.length > 1) {
                let want: number;
                const fo = s.focus();
                if (e.owner != null && copies.some((c) => c._lmSrc === e.owner)) want = e.owner;
                else if (fo && !deadSources.has(fo) && copies.some((c) => c._lmSrc === fo)) want = fo;
                else if (copies.some((c) => c._lmSrc === 0)) want = 0;
                else want = Math.min(...copies.map((c) => c._lmSrc));
                if (vis[0]._lmSrc !== want && !deadSources.has(want) && !justRevivedSources.has(want)) r.wrongRep.push(e.kind + e.key + ' drawn by ' + vis[0]._lmSrc + ', rule ' + want);
            }
        }
        const owners = new Map<SceneCell, number | null>();
        for (const p of s.players) {
            if (!p) continue;
            const want = ownOf(p).reduce((m, e) => m + e.size * e.size, 0);
            let list: SceneCell[], got: number;
            if (p.unit) { list = p.unit.getOwnPlayerCells(); got = p.unit.playerMass || 0; }
            else { list = LM.playerCells.filter((c) => c && !c.removed); got = ~~(list.reduce((m, c) => m + c.targetSize * c.targetSize, 0) / 100); }
            for (const c of list) {
                if (owners.has(c) || c._lmSrc !== p.src || c._ent.owner !== p.src) r.doubleOwned.push('cell ' + c.id + ' in P' + p.slot + (owners.has(c) ? ' and P' + owners.get(c) : ''));
                owners.set(c, p.slot);
            }
            const m = { slot: p.slot, src: p.src, got, want: ~~(want / 100), cells: list.length };
            r.mass.push(m);
            if (m.got !== m.want) r.massErr.push('P' + p.slot + ' (source ' + p.src + ') mass ' + m.got + ', its cells ' + m.want);
            if (p.unit) {
                const u = p.unit, bad = (['playerMass', 'playerSize', 'playerMinMass', 'playerMaxMass'] as const).filter((k) => !(Number.isFinite(u[k]) && (u[k] as number) >= 0));
                if (bad.length) r.stats.push('P' + p.slot + ' ' + bad.map((k) => k + ' ' + u[k]).join(', '));
                else if ((u.playerMinMass || 0) > (u.playerMaxMass || 0)) r.stats.push('P' + p.slot + ' min ' + u.playerMinMass + ' > max ' + u.playerMaxMass);
            }
        }
        for (const so of s.sources.values()) {
            const lst = so.src ? LM.foodMulti.filter((c) => c._lmSrc === so.src) : LM.food;
            const want = s.ents.filter((e) => !e.gone && e.kind === 'food' && e.copies.has(so.src)).length;
            if (lst.length !== want || lst.some((c) => c.invisible || c._lmMbPosDup)) r.food.push('source ' + so.src + ': ' + lst.length + ' pellets listed, ' + want + ' seen');
        }
        r.ok = !r.dup.length && !r.missing.length && !r.hiddenOwn.length && !r.wrongRep.length && !r.massErr.length && !r.doubleOwned.length && !r.stats.length && !r.food.length;
        r.text = (['dup', 'missing', 'hiddenOwn', 'wrongRep', 'massErr', 'doubleOwned', 'stats', 'food'] as const).filter((k) => r[k].length).map((k) => k + ': ' + r[k].join('; ')).join(' | ');
        return r;
    };
    return s;
}

function populate(s: MbScene): MbScene {
    const play = s.playingSources(), all = s.allSources(), tiles = s.tiles.map((t) => t.src);
    for (const p of s.players) {
        if (!p) continue;
        const next = play[(play.indexOf(p.src) + 1) % play.length];
        const seen = [0, next].filter((src, i, a) => src !== p.src && a.indexOf(src) === i).concat(tiles.slice(0, 1));
        p.lastSeenBy = seen;
        if (p.slot != null) {
            s.own(p.slot, { x: p.slot * 900, y: 0, size: 60, seenBy: all });
            s.own(p.slot, { x: p.slot * 900 + 150, y: 0, size: 45, seenBy: seen });
        }
    }
    for (let i = 0; i < 6; i++) s.enemy({ x: i * 700, y: 1500, size: 50 + i * 10, name: i % 2 ? 'e' + i : '', seenBy: all });
    s.enemy({ kind: 'virus', x: 0, y: 2500, size: 100, seenBy: all });
    s.enemy({ kind: 'ejected', x: 700, y: 2500, size: 38, seenBy: all.slice(0, 2) });
    s.enemy({ x: 1400, y: 2500, size: 80, name: 'far', seenBy: [play[play.length - 1]] });
    if (tiles.length) s.enemy({ x: 2100, y: 2500, size: 90, seenBy: tiles });
    for (let i = 0; i < 4; i++) s.food({ x: 3000 + i * 40, y: 3000, seenBy: all });
    return s;
}

function verdict(check: (name: string, ok: boolean, info?: unknown) => void, name: string, ok: boolean, info?: unknown, known?: string): void {
    if (!known) return check(name, ok, info);
    if (ok) return check(name + ' (listed as known, passes now: take it off the list)', false, known);
    console.log('known ' + name + '  [' + known + ']' + (info === undefined || info === '' ? '' : '  [' + info + ']'));
}

function living(g: vm.Context & { lmMbLiving?: unknown }): unknown {
    const src = fs.readFileSync(path.join(ROOT, 'LMexpress', 'engine', 'core', 'multibox', 'mb-players.js'), 'utf8');
    const fns = ['function lmMbAlive(', 'function lmMbUnits(', 'function lmMbLiving('].map(n => block(src, n));
    if (fns.some(x => !x)) throw new Error('mbplayers: lmMbAlive / lmMbUnits / lmMbLiving not found');
    /* setMainHeld: the owner's write of mainPlayerDeadMbActive (STATE-13), as the flag write it is */
    vm.runInContext('var lmMbPlayers = { ordered: [], isCurrent: function () { return false; }, setMainHeld: function (on) { window.mainPlayerDeadMbActive = !!on; } }, _lmMbList = [];\n' + fns.join('\n') + '\nwindow.lmMbLiving = lmMbLiving;', g);
    return g.lmMbLiving;
}

const api = { verdict, load, scene, populate, living, PLAYER_IDS, TILE_IDS, MAX_PLAYERS, toWorld, toRaw };
export = api;
